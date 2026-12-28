/** Forum virtual directory — classify / encode / release FSM. */
import assert from 'node:assert/strict';
import '../src/forum-vdir/forum-vdir-core.js';

const C = globalThis.LookonForumVdirCore;
assert.ok(C, 'LookonForumVdirCore');

assert.equal(C.ENABLED_KEY, 'lookon_forum_vdir_enabled');
assert.equal(C.ALPHA.digest, 1);
assert.equal(C.ALPHA.grave, 0.28);

const th = C.normalizeThresholds({ popularReplies: 50, newHours: 12 });
assert.equal(th.popularReplies, 50);
assert.equal(th.newHours, 12);
assert.equal(C.normalizeThresholds(null).popularReplies, 100);

assert.ok(Number.isFinite(C.parseForumTime('2022-6-13')));
assert.ok(Number.isFinite(C.parseForumTime('2026-11-25 19:00')));
assert.ok(Number.isNaN(C.parseForumTime('昨天')));

const now = Date.UTC(2026, 11, 28, 12, 0, 0); // 2026-12-28

const digest = C.classifyThread(
  {
    tid: '1',
    isDigest: true,
    isNew: true,
    replies: 5,
    views: 10,
    timeCreate: '2026-12-28',
    timeUpdate: '2026-12-28 10:00',
  },
  { nowMs: now },
);
assert.equal(digest.primary, 'digest');
assert.ok(digest.tags.includes('digest'));
assert.ok(digest.tags.includes('neu'));
assert.equal(digest.depth, 'digest');

const popular = C.classifyThread(
  {
    tid: '2',
    replies: 120,
    views: 6000,
    timeCreate: '2025-01-01',
    timeUpdate: '2026-12-27 12:00',
  },
  { nowMs: now },
);
assert.ok(popular.isPopular);
assert.equal(popular.primary, 'popular');

const grave = C.classifyThread(
  {
    tid: '3',
    replies: 3,
    views: 200,
    timeCreate: '2020-01-01',
    timeUpdate: '2026-12-26 08:00',
  },
  { nowMs: now },
);
assert.ok(grave.isGrave);
assert.equal(grave.primary, 'grave');

const noUpdate = C.classifyThread(
  { tid: '4', timeCreate: '2020-01-01', timeUpdate: null, replies: 1 },
  { nowMs: now, graveEnabled: true },
);
assert.equal(noUpdate.graveAvailable, false);
assert.equal(noUpdate.isGrave, false);

const markD = C.markStyle(digest, { thresholds: th });
const markG = C.markStyle(grave, { thresholds: th });
assert.ok(markD.alpha > markG.alpha);
assert.ok(markD.width >= th.markMinWidth);

assert.equal(C.releaseTier(0, th), 0);
assert.equal(C.releaseTier(44, th), 1);
assert.equal(C.releaseTier(104, th), 2);
assert.equal(C.RELEASE_VISUAL[1].purpleFrame, true);
assert.equal(C.RELEASE_VISUAL[2].strike, true);

const threads = [
  { tid: 'a', isDigest: true, replies: 1, timeCreate: '2026-12-28', timeUpdate: '2026-12-28 1:00' },
  { tid: 'b', replies: 200, views: 9000, timeCreate: '2025-01-01', timeUpdate: '2026-12-20' },
  { tid: 'c', replies: 1, timeCreate: '2020-01-01', timeUpdate: '2026-12-27' },
];
const counts = C.countTags(threads, { nowMs: now });
assert.ok(counts.digest >= 1);
assert.ok(counts.popular >= 1);
assert.ok(counts.grave >= 1);

const filtered = C.filterThreads(threads, 'digest', { nowMs: now });
assert.equal(filtered.matched, 1);
assert.equal(filtered.total, 3);

assert.ok(C.fisheyeGain(0) > C.fisheyeGain(5));

console.log('test-forum-vdir-core: ok');
