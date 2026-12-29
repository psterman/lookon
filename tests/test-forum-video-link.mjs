/** Forum video link parse — Douyin / Bilibili / XHS / YouTube. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/forum-video/forum-video-link.js';

const V = globalThis.LookonForumVideo;
assert.ok(V);

const yt = V.extract('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
assert.equal(yt.platform, 'youtube');
assert.equal(yt.videoId, 'dQw4w9WgXcQ');
assert.equal(V.needsResolve(yt), false);
assert.match(V.playerUrl(yt), /youtube\.com\/embed\/dQw4w9WgXcQ/);

const ytShort = V.extract('https://youtu.be/dQw4w9WgXcQ');
assert.equal(ytShort.videoId, 'dQw4w9WgXcQ');

const ytShorts = V.extract('https://www.youtube.com/shorts/abcDEF12345');
assert.equal(ytShorts.videoId, 'abcDEF12345');

const bili = V.extract('https://www.bilibili.com/video/BV1xx411c7mD?p=2');
assert.equal(bili.platform, 'bilibili');
assert.equal(bili.bvid, 'BV1xx411c7mD');
assert.equal(bili.page, 2);
assert.equal(V.needsResolve(bili), false);

const biliShort = V.extract('https://b23.tv/abcdef');
assert.equal(biliShort.kind, 'short');
assert.equal(V.needsResolve(biliShort), true);

const dy = V.extract('https://www.douyin.com/video/7123456789012345678');
assert.equal(dy.platform, 'douyin');
assert.equal(dy.id, '7123456789012345678');
// open.douyin.com/player returns unknown_type — playback uses resolved videoUrl + <video>.
assert.equal(V.playerUrl(dy), null);
assert.equal(V.needsResolve(dy), true);

const dyShort = V.extract('https://v.douyin.com/AbCdEf/');
assert.equal(dyShort.short, true);
assert.equal(V.needsResolve(dyShort), true);

const dyLive = V.extract('https://www.douyin.com/live/7710592823841934122');
assert.equal(dyLive.kind, 'live');
assert.equal(V.needsResolve(dyLive), false);
assert.equal(V.playerUrl(dyLive), null);
assert.ok(V.isDouyinLiveUrl('https://webcast.amemv.com/douyin/webcast/reflow/7710592823841934122'));
assert.ok(V.isDouyinLiveUrl('https://v.douyin.com/xXHrXHVL7sc/') === false);

const xhs = V.extract('https://www.xiaohongshu.com/explore/abcdef0123456789abcdef01');
assert.equal(xhs.platform, 'xhs');
assert.equal(xhs.noteId, 'abcdef0123456789abcdef01');
assert.equal(V.needsResolve(xhs), true);
assert.equal(V.playerUrl(xhs), null);

const text = [
  '看这个 https://youtu.be/dQw4w9WgXcQ 还有',
  'https://www.bilibili.com/video/BV1xx411c7mD',
  '以及 https://www.douyin.com/video/7123456789012345678',
  '笔记 https://www.xiaohongshu.com/explore/abcdef0123456789abcdef01',
].join(' ');
const found = V.findInText(text);
assert.equal(found.length, 4);
assert.deepEqual(
  found.map((x) => x.platform),
  ['youtube', 'bilibili', 'douyin', 'xhs'],
);

assert.equal(V.platformLabel(yt), 'YouTube');
assert.equal(V.platformLabel(bili), 'B站');
assert.equal(V.platformLabel(xhs), '小红书');
assert.equal(V.platformLabel(dy), '抖音');

assert.equal(V.dedupeKey(yt), V.dedupeKey(ytShort));
assert.equal(V.dedupeKey(dy), 'dy:7123456789012345678');
assert.notEqual(V.dedupeKey(yt), V.dedupeKey(dy));
const dyShortA = V.extract('https://v.douyin.com/j75GJok61Is/');
const dyShortB = V.extract('https://v.douyin.com/j75GJok61Is');
assert.equal(V.dedupeKey(dyShortA), 'dy:short:j75gjok61is');
assert.equal(V.dedupeKey(dyShortA), V.dedupeKey(dyShortB));
// Short + full must not share a key until resolve — sidepanel collapses to one Douyin.
assert.notEqual(V.dedupeKey(dyShortA), V.dedupeKey(dy));

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, '..');
const bg = readFileSync(join(root, 'background.js'), 'utf8');
assert.match(bg, /bootForumVideoBackground/);
assert.match(bg, /forum-video-background/);

const side = readFileSync(join(root, 'src/ui/sidepanel.js'), 'utf8');
assert.match(side, /forum-video:set-enabled/);
assert.match(side, /chkForumVideoEnabled/);

const html = readFileSync(join(root, 'sidepanel.html'), 'utf8');
assert.match(html, /chkForumVideoEnabled/);

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
assert.ok(manifest.optional_host_permissions.some((o) => /douyin/i.test(o)));
assert.ok(manifest.optional_host_permissions.some((o) => /youtube/i.test(o)));
assert.ok(manifest.permissions.includes('declarativeNetRequestWithHostAccess'));

console.log('test-forum-video-link: ok');
