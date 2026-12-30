/** Forum vdir preview cache / scheduler / snapshot gate helpers. */
import assert from 'node:assert/strict';
import '../src/forum-vdir/forum-vdir-preview.js';

const P = globalThis.LookonForumVdirPreview;
assert.ok(P, 'LookonForumVdirPreview');

// --- LRU + TTL ---
{
  const cache = P.createPreviewCache({ max: 3, ttl: 1000, errorCooldown: 500 });
  cache.set('1', { status: 'ok', excerpt: 'a', at: Date.now() });
  cache.set('2', { status: 'ok', excerpt: 'b', at: Date.now() });
  cache.set('3', { status: 'ok', excerpt: 'c', at: Date.now() });
  assert.equal(cache.size(), 3);
  cache.set('4', { status: 'ok', excerpt: 'd', at: Date.now() });
  assert.equal(cache.size(), 3);
  assert.equal(cache.peek('1'), null); // LRU evicted
  assert.ok(cache.peek('2'));
  // peek must not refresh LRU — hit 2 via peek then add 5 should still prefer 2 if get wasn't called
  cache.get('2'); // touch 2 as most-recent
  cache.set('5', { status: 'ok', excerpt: 'e', at: Date.now() });
  assert.equal(cache.peek('3'), null); // oldest after touch(2)
  assert.ok(cache.peek('2'));
}

// TTL expiry on get (explicit now — avoid clock edge flakiness)
{
  const cache = P.createPreviewCache({ max: 10, ttl: 50, errorCooldown: 20 });
  const t0 = 1_000_000;
  cache.set('x', { status: 'ok', excerpt: 'old', at: t0 });
  assert.equal(cache.get('x', t0 + 49), cache.peek('x')); // still fresh
  assert.equal(cache.get('x', t0 + 51), null); // expired
}

// Abort/error cooldown vs ok empty hot
{
  assert.equal(
    P.needsViewportPrefetch({ kind: 'thread', tid: '1', previewStatus: 'ok', previewAt: Date.now(), excerpt: '', hotComments: [] }),
    false,
  );
  assert.equal(
    P.needsViewportPrefetch({ kind: 'thread', tid: '1', previewStatus: 'idle' }),
    true,
  );
  assert.equal(
    P.needsViewportPrefetch({ kind: 'thread', tid: '1', previewStatus: 'loading' }),
    false,
  );
}

// pickViewportTids
{
  const tids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
  const picked = P.pickViewportTids({
    tids,
    visibleIndexes: [4],
    radius: 2,
    cap: 4,
    needFn: () => true,
  });
  assert.deepEqual(picked, ['c', 'd', 'e', 'f']);
  const filtered = P.pickViewportTids({
    tids,
    visibleIndexes: [0],
    radius: 4,
    cap: 4,
    needFn: (tid) => tid !== 'a' && tid !== 'b',
  });
  // visible 0 ±4 → indexes 0..4; skip a,b → c,d,e only
  assert.deepEqual(filtered, ['c', 'd', 'e']);
}

// decideSnapshotAccept — source isolation + focus
{
  const d1 = P.decideSnapshotAccept(
    { sourceId: 'A', rev: 5, at: 1 },
    { sourceId: 'A', rev: 5, at: 1, focus: true },
  );
  assert.equal(d1.accept, true);
  assert.equal(d1.paint, false);
  assert.equal(d1.focusOnly, true);

  const d2 = P.decideSnapshotAccept(
    { sourceId: 'A', rev: 5, at: 1 },
    { sourceId: 'A', rev: 4, at: 2, focus: false },
  );
  assert.equal(d2.accept, false);

  const d3 = P.decideSnapshotAccept(
    { sourceId: 'A', rev: 5, at: 1 },
    { sourceId: 'B', rev: 1, at: 3, focus: false },
  );
  assert.equal(d3.accept, true);
  assert.equal(d3.paint, true);

  const d4 = P.decideSnapshotAccept(
    { sourceId: 'A', rev: 5, at: 1 },
    { sourceId: 'A', rev: 6, at: 4, focus: false },
  );
  assert.equal(d4.paint, true);
}

// mergeThreadPreview — newer ok wins; late older ok does not clobber
{
  const prev = {
    tid: '1',
    previewStatus: 'ok',
    previewAt: 200,
    excerpt: 'new body',
    hotComments: [{ text: 'hot' }],
  };
  const late = {
    tid: '1',
    previewStatus: 'ok',
    previewAt: 100,
    excerpt: 'old body',
    hotComments: [],
  };
  const merged = P.mergeThreadPreview(prev, late);
  assert.equal(merged.excerpt, 'new body');

  const loading = P.mergeThreadPreview(prev, {
    previewStatus: 'loading',
    previewAt: 0,
    excerpt: '',
    hotComments: [],
  });
  assert.equal(loading.previewStatus, 'loading');
  assert.equal(loading.excerpt, 'new body', 'loading patch must not wipe excerpt');
}

// Viewport re-enqueue must not abort an in-flight sibling via shared batch id
{
  const started = [];
  const finished = [];
  const scheduler = P.createPreviewScheduler({
    cache: P.createPreviewCache({ max: 50, ttl: 60_000, errorCooldown: 1000 }),
    async fetchPreview(tid, signal) {
      started.push(tid);
      await new Promise((r) => setTimeout(r, 40));
      if (signal?.aborted) {
        throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      }
      finished.push(tid);
      return { excerpt: `body-${tid}`, hotComments: [{ text: 'h' }], rateSummary: '', threadTitle: tid };
    },
    applyPack() {},
    emitPatch() {},
    isLoadingMore: () => false,
  });
  scheduler.enqueue({ tids: ['a', 'b'], priority: 'viewport', requestId: 'batch1' });
  await new Promise((r) => setTimeout(r, 15));
  // New batch while first tid still in flight — must not poison sibling request ids
  scheduler.enqueue({ tids: ['c', 'd'], priority: 'viewport', requestId: 'batch2' });
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(finished.includes('a'), `in-flight a should complete, got finished=${finished}`);
  assert.ok(finished.includes('c') || finished.includes('d'), 'new batch should run');
}

// Scheduler: serial + cancel does not write error + same tid merge
{
  const fetches = [];
  let inflight = 0;
  let maxInflight = 0;
  const patches = [];
  const scheduler = P.createPreviewScheduler({
    cache: P.createPreviewCache({ max: 50, ttl: 60_000, errorCooldown: 1000 }),
    async fetchPreview(tid, signal) {
      inflight += 1;
      maxInflight = Math.max(maxInflight, inflight);
      fetches.push(tid);
      await new Promise((r) => setTimeout(r, 30));
      if (signal?.aborted) {
        inflight -= 1;
        throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      }
      inflight -= 1;
      return { excerpt: `body-${tid}`, hotComments: [], rateSummary: '', threadTitle: tid };
    },
    applyPack() {},
    emitPatch(u) {
      patches.push(u);
    },
    isLoadingMore: () => false,
  });

  const r1 = scheduler.enqueue({ tids: ['10', '11', '12'], priority: 'viewport', requestId: 'vp1' });
  assert.equal(r1.ok, true);
  const r2 = scheduler.enqueue({ tids: ['20'], priority: 'focus', requestId: 'f1' });
  assert.equal(r2.ok, true);

  await new Promise((r) => setTimeout(r, 250));
  assert.ok(maxInflight <= 1, `expected serial fetch, got maxInflight=${maxInflight}`);
  assert.ok(fetches.includes('20'), 'focus tid should run');

  // Cancel mid-flight viewport
  const r3 = scheduler.enqueue({ tids: ['30'], priority: 'viewport', requestId: 'vp2' });
  scheduler.cancelRequest(r3.requestId);
  await new Promise((r) => setTimeout(r, 80));
  const errPack = scheduler.cache.peek('30');
  assert.ok(!errPack || errPack.status !== 'error', 'abort must not write error cache');
}

// Cache-hit must not re-enqueue forever when emitPatch triggers another enqueue
{
  const cache = P.createPreviewCache({ max: 50, ttl: 60_000, errorCooldown: 1000 });
  cache.set('loop', {
    status: 'ok',
    excerpt: 'cached',
    hotComments: [],
    rateSummary: '',
    threadTitle: 't',
    at: Date.now(),
  });
  let enqueues = 0;
  let patches = 0;
  const scheduler = P.createPreviewScheduler({
    cache,
    async fetchPreview() {
      throw new Error('should_not_fetch');
    },
    applyPack() {},
    emitPatch() {
      patches += 1;
      // Mimic buggy rail: every ok patch re-asks for the same tid.
      if (enqueues < 40) {
        enqueues += 1;
        scheduler.enqueue({ tids: ['loop'], priority: 'focus', requestId: `re-${enqueues}` });
      }
    },
    isLoadingMore: () => false,
  });
  enqueues = 1;
  scheduler.enqueue({ tids: ['loop'], priority: 'focus', requestId: 're-0' });
  await new Promise((r) => setTimeout(r, 80));
  assert.ok(patches >= 1, 'cache hit should still patch sidepanel once');
  assert.ok(enqueues < 40, `re-enqueue storm expected to stop early, enqueues=${enqueues}`);
}

// Per-pack cooldownMs (429) must outlast default errorCooldown
{
  const cache = P.createPreviewCache({ max: 10, ttl: 60_000, errorCooldown: 100 });
  const t0 = 2_000_000;
  cache.set('rl', { status: 'error', errorAt: t0, cooldownMs: 5_000 });
  assert.ok(cache.isErrorCooling('rl', t0 + 200), '429 cooldown still active after default errCooldown');
  assert.equal(cache.get('rl', t0 + 200)?.status, 'error');
  assert.equal(cache.get('rl', t0 + 5_100), null, 'cleared after cooldownMs');
}

console.log('test-forum-vdir-preview: ok');
