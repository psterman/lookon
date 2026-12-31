/** Regression tests for XHS CDN path rotation, MAIN-world signing and offscreen fetch. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../src/forum-vdir/xhs-cdn.js';
import '../src/forum-vdir/forum-sites.js';
import '../src/forum-vdir/forum-vdir-parse.js';

const Cdn = globalThis.LookonXhsCdn;
const Parse = globalThis.LookonForumVdirParse;
assert.ok(Cdn?.xhsCdnCandidates && Parse?.xhsCdnCandidates);

const root = new URL('../', import.meta.url).pathname;
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// 1. Signed URLs are reduced to pathnames and fanned out across the CDN pool.
{
  const signed = 'http://sns-video-v4.xhscdn.com/stream/1/110/259/abc_259.mp4?sign=expired&t=1';
  const backup = 'http://sns-bak-v1.xhscdn.com/stream/79/110/538/abc_538.mp4?trid=x';
  const note = {
    title: 'demo',
    video: {
      media: {
        stream: {
          EF7: [],
          EF4: [{ masterUrl: signed, size: 5641627, videoCodec: 'EF4' }],
          EF5: [{ masterUrl: backup, size: 4927274, videoCodec: 'EF5' }],
        },
      },
    },
  };
  const media = Parse.extractXhsMediaFromNote(note);
  assert.equal(media.videoKeys.length, 2);
  assert.equal(media.videoKeys[0].codec, 'EF4');
  const candidates = Parse.xhsCdnCandidates(media);
  assert.ok(candidates.length >= Cdn.XHS_VIDEO_CDNS.length);
  assert.ok(candidates[0].startsWith('https://sns-video-ak.xhscdn.com/stream/1/110/259/abc_259.mp4'));
  const signedPos = candidates.findIndex((u) => u.includes('sign=expired'));
  assert.ok(signedPos >= Cdn.XHS_VIDEO_CDNS.length * 2, 'signed originals must be last-resort fallbacks');
  assert.ok(candidates.some((u) => u.includes('stream/79/110/538/abc_538.mp4')));
  assert.equal(new Set(candidates).size, candidates.length);
  assert.equal(Cdn.xhsPathname('blob:https://www.xiaohongshu.com/xyz'), '');
}

// 2. State extraction preserves videoKeys for snapshot -> rail handoff.
{
  const tid = '6b30b835000000002a006eb4';
  const state = {
    note: {
      noteDetailMap: {
        [tid]: {
          note: {
            noteId: tid,
            type: 'video',
            video: { media: { stream: {
              EF4: [{ masterUrl: 'http://sns-video-v4.xhscdn.com/stream/a_259.mp4?sign=s', size: 5000 }],
              EF5: [{ masterUrl: 'http://sns-video-v4.xhscdn.com/stream/a_538.mp4?sign=s', size: 9000 }],
            } } },
          },
        },
      },
    },
  };
  const media = Parse.extractXhsMedia(
    '<script>window.__INITIAL_STATE__=' + JSON.stringify(state) + '</script>',
    `https://www.xiaohongshu.com/explore/${tid}`,
    'blob:https://www.xiaohongshu.com/xyz',
  );
  assert.equal(media.videoKeys.length, 2);
  assert.equal(media.videoKeys[0].codec, 'EF4');
  assert.ok(Parse.xhsCdnCandidates(media)[0].startsWith('https://sns-video-ak.xhscdn.com/stream/a_259.mp4'));
}

// 3. MAIN-world signer: MD5 vectors, fresh headers, X-S-Common counter.
{
  const store = { b1: 'device-b1', b1b1: '7', a1: 'fingerprint' };
  const sessions = { sc: '3' };
  const calls = [];
  /** Mutable backend so the document_start fetch wrapper stays valid. */
  let fetchBackend = async () => ({ ok: true, status: 200, json: async () => ({}) });
  const baseFetch = (...args) => fetchBackend(...args);
  const ctx = vm.createContext({
    TextEncoder, TextDecoder, DataView, Uint8Array, Array, Math, Date, String, Number, Object, JSON, Error, URLSearchParams,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    sessionStorage: { getItem: (k) => sessions[k] ?? null, setItem: (k, v) => { sessions[k] = v; } },
    location: { origin: 'https://www.xiaohongshu.com', pathname: '/explore/6b30b835000000002a006eb4', search: '' },
    XMLHttpRequest: function () {},
    fetch: baseFetch,
  });
  // Wire host globals used by the signer (vm free-vars + globalThis).
  Object.assign(ctx, { AbortController, setTimeout, clearTimeout, WeakSet, WeakMap, Map, Set });
  ctx.XMLHttpRequest.prototype.setRequestHeader = function () {};
  ctx.window = {
    xsecplatform: 'PC',
    mnsv2: (o, a, b) => `sig:${o.length}:${a.slice(0, 4)}:${b.slice(0, 4)}`,
    fetch: baseFetch,
  };
  vm.runInContext(read('src/forum-vdir/xhs-signer.js'), ctx);
  const api = ctx.window.__lookonXhsApi;
  assert.ok(api);
  assert.equal(api.md5(''), 'd41d8cd98f00b204e9800998ecf8427e');
  assert.equal(api.md5('abc'), '900150983cd24fb0d6963f7d28e17f72');
  // Without captured x1, mnsv2 path cannot mint X-s.
  assert.equal(api.makeXs('/api/sns/web/v1/feed', { source_note_id: 'abc' }), '');
  {
    const blocked = await api.call('/api/sns/web/v1/feed', 'POST', { source_note_id: 'abc' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.error, 'headers_not_captured');
  }
  // Simulate the site's first request so x1/x4 are captured (fetch path).
  await ctx.window.fetch('https://edith.xiaohongshu.com/api/sns/web/v1/homefeed', {
    method: 'POST',
    headers: {
      'X-S-Common': Buffer.from(JSON.stringify({ x1: 'algo-v1', x4: 'build' }), 'utf8').toString('base64'),
      'xy-direction': '1',
    },
  });
  assert.equal(api.getState().x1, 'algo-v1');
  assert.ok(api.makeXs('/api/sns/web/v1/feed', { source_note_id: 'abc' }).startsWith('XYS_'));
  const common1 = JSON.parse(Buffer.from(api.makeCommon(), 'base64').toString('utf8'));
  const common2 = JSON.parse(Buffer.from(api.makeCommon(), 'base64').toString('utf8'));
  assert.equal(common1.x8, 'device-b1');
  assert.equal(common1.x1, 'algo-v1');
  assert.equal(common1.x10, 3);
  assert.equal(common2.x10, 3, 'must not mutate sessionStorage.sc');
  assert.equal(sessions.sc, '3');
  assert.equal(api.guessXsecSource(), 'pc_browse');
  fetchBackend = async (url, opts) => {
    calls.push({ url, headers: opts.headers });
    return { ok: true, status: 200, json: async () => ({ code: 0, data: { items: [{ note_card: { title: 'ok' } }] } }) };
  };
  const res = await api.call('/api/sns/web/v1/feed', 'POST', { source_note_id: 'abc' });
  assert.equal(res.ok, true);
  assert.equal(calls[0].url, 'https://edith.xiaohongshu.com/api/sns/web/v1/feed');
  assert.ok(calls[0].headers['X-s'].startsWith('XYS_'));
  assert.ok(calls[0].headers['X-S-Common']);
  assert.equal(calls[0].headers['xy-direction'], '1');

  // resolveToken reads MAIN __INITIAL_STATE__ (SPA tokens never hit isolated world).
  const tid = '6b30b835000000002a006eb4';
  const cycle = { id: tid, modelType: 'note', noteCard: { type: 'video' }, xsecToken: 'LIVE_TOKEN' };
  cycle.self = cycle; // Vue-like cycle must not hang resolveToken
  ctx.window.__INITIAL_STATE__ = { feed: { feeds: [cycle] } };
  assert.equal(api.resolveToken(tid), 'LIVE_TOKEN');
  assert.equal(api.resolveToken('000000000000000000000000', 'FALLBACK'), 'FALLBACK');

  // findNote prefers live MAIN detail map (download without feed API / x1).
  const streamNote = {
    noteId: tid,
    type: 'video',
    title: 'live-note',
    video: {
      media: {
        stream: {
          EF4: [{ masterUrl: 'https://sns-video-v4.xhscdn.com/stream/live.mp4', size: 100 }],
        },
      },
    },
  };
  ctx.window.__INITIAL_STATE__ = {
    note: { noteDetailMap: { [tid]: { note: streamNote } } },
  };
  const found = api.findNote(tid);
  assert.equal(found?.noteId, tid);
  assert.equal(found?.title, 'live-note');
  assert.ok(found?.video?.media?.stream?.EF4?.[0]?.masterUrl.includes('live.mp4'));
  assert.equal(api.findNote('000000000000000000000000'), null);

  // sessionStorage restores x1 across reinject (cold executeScript path).
  assert.equal(sessions.lookon_xhs_sign_v1 && JSON.parse(sessions.lookon_xhs_sign_v1).x1, 'algo-v1');
  const ctx2 = vm.createContext({
    TextEncoder, TextDecoder, DataView, Uint8Array, Array, Math, Date, String, Number, Object, JSON, Error, URLSearchParams,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    sessionStorage: { getItem: (k) => sessions[k] ?? null, setItem: (k, v) => { sessions[k] = v; } },
    location: { origin: 'https://www.xiaohongshu.com', pathname: '/explore/' + tid, search: '' },
    XMLHttpRequest: function () {},
    fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
  });
  Object.assign(ctx2, { AbortController, setTimeout, clearTimeout, WeakSet, WeakMap, Map, Set });
  ctx2.XMLHttpRequest.prototype.setRequestHeader = function () {};
  ctx2.window = {
    xsecplatform: 'PC',
    mnsv2: () => 'sig',
    fetch: ctx2.fetch,
  };
  vm.runInContext(read('src/forum-vdir/xhs-signer.js'), ctx2);
  assert.equal(ctx2.window.__lookonXhsApi.getState().x1, 'algo-v1');
}

// 4. Offscreen fetch retries across CDN nodes and verifies Content-Length.
{
  let listener = null;
  const tried = [];
  const ctx = vm.createContext({
    URL, URLSearchParams, Map, Set, Array, String, Number, Object, JSON, Error, Promise, AbortController,
    setTimeout, clearTimeout, console,
    fetch: async (url) => {
      tried.push(url);
      if (url.includes('bad403')) return { ok: false, status: 403 };
      if (url.includes('short')) {
        return { ok: true, status: 200, headers: new Map([['content-length', '100']]), blob: async () => ({ size: 10, type: 'video/mp4' }) };
      }
      return { ok: true, status: 200, headers: new Map([['content-length', '20']]), blob: async () => ({ size: 20, type: 'video/mp4' }) };
    },
    URL_createObjectURL: () => 'blob:offscreen/ok',
    chrome: { runtime: { onMessage: { addListener: (fn) => { listener = fn; } } } },
  });
  ctx.URL.createObjectURL = () => 'blob:offscreen/ok';
  vm.runInContext(read('src/forum-vdir/xhs-offscreen.js'), ctx);
  let reply;
  listener({ channel: 'lookon-xhs-offscreen', action: 'fetch-media', urls: [
    'https://cdn.test/bad403.mp4',
    'https://cdn.test/short.mp4',
    'https://cdn.test/good.mp4',
  ], rounds: 1 }, {}, (r) => { reply = r; });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(reply.ok, true);
  assert.equal(reply.size, 20);
  assert.equal(reply.source, 'https://cdn.test/good.mp4');
  assert.equal(tried.length, 3);
}

console.log('test-xhs-cdn-signer: ok');
