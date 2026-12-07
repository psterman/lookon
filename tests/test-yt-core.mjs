import assert from 'node:assert/strict';
import {
  isYouTubeVideoUrl,
  parseYouTubeVideoUrl,
  categoryFolderTitle,
  watchUrlForVideoId,
  overviewToMarkdown,
  buildYtPackageMarkdown,
  normalizeOverview,
  YT_DIGEST_TOKEN,
} from '../src/video/yt-core.js';
import {
  forceTimedtextJson3,
  parseTimedtextJson3,
  pickCaptionTrack,
  pickCaptionTracksOrdered,
  secondsToTimestamp,
} from '../src/video/yt-subtitle.js';

assert.equal(isYouTubeVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), true);
assert.equal(isYouTubeVideoUrl('https://youtu.be/dQw4w9WgXcQ'), true);
assert.equal(isYouTubeVideoUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ'), true);
assert.equal(isYouTubeVideoUrl('https://www.youtube.com/embed/dQw4w9WgXcQ'), true);
assert.equal(isYouTubeVideoUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ'), true);
assert.equal(isYouTubeVideoUrl('https://www.bilibili.com/video/BV1xx411c7mD'), false);
assert.equal(isYouTubeVideoUrl('https://www.youtube.com/feed/subscriptions'), false);

assert.equal(parseYouTubeVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=65s').videoId, 'dQw4w9WgXcQ');
assert.equal(parseYouTubeVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=12').videoId, 'dQw4w9WgXcQ');
assert.equal(parseYouTubeVideoUrl('https://www.youtube.com/live/dQw4w9WgXcQ').videoId, 'dQw4w9WgXcQ');

assert.equal(categoryFolderTitle('Tech'), 'YouTube · Tech');
assert.equal(categoryFolderTitle(''), 'YouTube · 未分类');
assert.equal(YT_DIGEST_TOKEN, '__yt_digest__');
assert.equal(watchUrlForVideoId('dQw4w9WgXcQ', 65), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=65s');

const url = forceTimedtextJson3('https://www.youtube.com/api/timedtext?v=x&fmt=srv3&lang=en');
assert.match(url, /fmt=json3/);
assert.equal(url.includes('fmt=srv3'), false);

const segs = parseTimedtextJson3({
  events: [
    { tStartMs: 0, dDurationMs: 1000 },
    {
      tStartMs: 1200,
      dDurationMs: 1800,
      segs: [{ utf8: 'Hello ' }, { utf8: 'world' }],
    },
    {
      tStartMs: 1200,
      dDurationMs: 1800,
      segs: [{ utf8: 'Hello world' }],
    },
    {
      tStartMs: 5000,
      dDurationMs: 2000,
      segs: [{ utf8: '  ' }],
    },
    {
      tStartMs: 0,
      dDurationMs: 2000,
      segs: [{ utf8: '\u200b\u200b 我刚买下 \u200b' }],
    },
    {
      tStartMs: 7000,
      dDurationMs: 1500,
      segs: [{ utf8: 'Next' }],
    },
  ],
});
assert.equal(segs.length, 3);
assert.equal(segs[0].content, '我刚买下');
assert.equal(segs[0].from, 0);
assert.equal(segs[1].content, 'Hello world');
assert.equal(segs[1].from, 1.2);
assert.equal(segs[2].content, 'Next');

const track = pickCaptionTrack([
  { languageCode: 'en', kind: 'asr', baseUrl: 'https://a' },
  { languageCode: 'zh-Hans', baseUrl: 'https://b' },
  { languageCode: 'zh-CN', kind: 'asr', baseUrl: 'https://c' },
]);
// EN-first so bilingual can attach ZH as contentZh.
assert.equal(track.languageCode, 'en');
assert.equal(track.baseUrl, 'https://a');
assert.equal(
  pickCaptionTracksOrdered([
    { languageCode: 'en', kind: 'asr', baseUrl: 'https://a' },
    { languageCode: 'zh-Hans', baseUrl: 'https://b' },
  ])[0].languageCode,
  'en',
);
assert.equal(
  pickCaptionTracksOrdered([
    { languageCode: 'en', kind: 'asr', baseUrl: 'https://a' },
    { languageCode: 'zh-Hans', baseUrl: 'https://b' },
  ])[1].languageCode,
  'zh-Hans',
);

assert.equal(secondsToTimestamp(65), '01:05');

const overview = normalizeOverview(
  {
    summary: '概要',
    chapters: [{ title: '开场', time: '00:01' }],
    key_points: ['点1'],
    key_quotes: [{ text: 'Hello world', time: '00:01' }],
    mindmap: [{ level: 0, text: '主题' }, { level: 1, text: '分支' }],
    flashcards: [{ q: 'What?', a: 'That', time: '00:01' }],
  },
  segs,
);
assert.equal(overview.summary, '概要');
assert.equal(overview.chapters[0].time, 1.2);
assert.equal(overview.mindmap[0].text, '主题');
assert.equal(overview.flashcards[0].a, 'That');

const md = overviewToMarkdown(overview, { videoId: 'dQw4w9WgXcQ' });
assert.match(md, /## 概要/);
assert.match(md, /youtube\.com\/watch\?v=dQw4w9WgXcQ&t=/);
assert.match(md, /## 思维导图/);
assert.match(md, /## 闪卡/);

const pack = buildYtPackageMarkdown({
  video: {
    videoId: 'dQw4w9WgXcQ',
    title: 'Test',
    author: 'Channel',
    categoryName: 'Tech',
  },
  segments: segs,
  overview,
});
assert.match(pack, /# Test/);
assert.match(pack, /频道：Channel/);
assert.match(pack, /## 字幕/);

console.log('yt-core / subtitle: passed');
