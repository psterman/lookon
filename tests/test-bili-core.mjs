import assert from 'node:assert/strict';
import {
  isBiliVideoUrl,
  parseBiliVideoUrl,
  categoryFolderTitle,
  parseLooseJson,
  normalizeOverview,
  buildBiliPackageMarkdown,
  overviewToMarkdown,
  BILI_DIGEST_TOKEN,
} from '../src/video/bili-core.js';
import {
  parseSubtitleJson,
  pickChineseTrack,
  pickSourceTrack,
  isZhBiliLan,
  secondsToTimestamp,
  parseTimeToSeconds,
  snapToNearestSegment,
  segmentsToTranscriptText,
} from '../src/video/bili-subtitle.js';
import { mergeZhByTime } from '../src/video/video-transcript-core.js';
import { getMixinKey, extractWbiKey, encWbi, md5Hex } from '../src/video/bili-wbi.js';

assert.equal(isBiliVideoUrl('https://www.bilibili.com/video/BV1xx411c7mD'), true);
assert.equal(isBiliVideoUrl('https://www.bilibili.com/video/BV1xx411c7mD?p=2'), true);
assert.equal(isBiliVideoUrl('https://example.com/video/BV1xx411c7mD'), false);

const parsed = parseBiliVideoUrl('https://www.bilibili.com/video/BV1xx411c7mD/?p=3&t=12');
assert.equal(parsed.bvid, 'BV1xx411c7mD');
assert.equal(parsed.page, 3);

assert.equal(categoryFolderTitle('知识'), 'B站 · 知识');
assert.equal(categoryFolderTitle(''), 'B站 · 未分类');
assert.equal(BILI_DIGEST_TOKEN, '__bili_digest__');

const segs = parseSubtitleJson({
  body: [
    { from: 1.2, to: 2.5, content: '你好' },
    { from: 3, to: 4, content: '  ' },
    { from: 5, to: 6.5, content: '世界' },
  ],
});
assert.equal(segs.length, 2);
assert.equal(segs[0].content, '你好');

const track = pickChineseTrack([
  { lan: 'en', subtitle_url: '//a' },
  { lan: 'zh-CN', subtitle_url: '//b' },
]);
assert.equal(track.lan, 'zh-CN');
assert.equal(isZhBiliLan('ai-zh'), true);
assert.equal(isZhBiliLan('en'), false);
// Dual-track: foreign as original, Chinese kept for contentZh merge.
assert.equal(
  pickSourceTrack([
    { lan: 'en', subtitle_url: '//a' },
    { lan: 'zh-CN', subtitle_url: '//b' },
  ]).lan,
  'en',
);
assert.equal(
  pickSourceTrack([{ lan: 'zh-CN', subtitle_url: '//b' }, { lan: 'ai-zh', subtitle_url: '//c' }])
    .lan,
  'zh-CN',
);
const merged = mergeZhByTime(
  [
    { from: 1, content: 'Hello' },
    { from: 3, content: 'World' },
  ],
  [
    { from: 1.1, content: '你好' },
    { from: 3.2, content: '世界' },
  ],
);
assert.equal(merged[0].contentZh, '你好');
assert.equal(merged[1].contentZh, '世界');

assert.equal(secondsToTimestamp(65), '01:05');
assert.equal(secondsToTimestamp(3661), '1:01:01');
assert.equal(parseTimeToSeconds('01:05'), 65);
assert.equal(parseTimeToSeconds('[00:04]'), 4);
assert.equal(parseTimeToSeconds(12.9), 12);

assert.equal(snapToNearestSegment(6, segs, 60), 5);
assert.match(segmentsToTranscriptText(segs), /\[00:01\] 你好/);

const overview = normalizeOverview(
  {
    summary: '这是概要',
    chapters: [{ title: '开场', time: '00:01' }, { title: '结尾', time: 5 }],
    key_points: ['点1', '点2'],
    key_quotes: [{ text: '你好', time: '00:01' }],
    mindmap: [
      { level: 0, text: '中心' },
      { level: 1, text: '分支', time: '00:05' },
      { level: 2, text: '细节' },
    ],
    flashcards: [{ q: '问？', a: '答', time: 1.2 }],
  },
  segs,
);
assert.equal(overview.summary, '这是概要');
assert.equal(overview.chapters[0].time, 1.2);
assert.equal(overview.keyPoints.length, 2);
assert.equal(overview.keyQuotes[0].text, '你好');
assert.equal(overview.mindmap.length, 3);
assert.equal(overview.mindmap[0].level, 0);
assert.equal(overview.mindmap[1].time, 5);
assert.equal(overview.flashcards[0].q, '问？');
assert.equal(overview.flashcards[0].time, 1.2);

const fenced = parseLooseJson('```json\n{"summary":"x","chapters":[],"key_points":["a"]}\n```');
assert.equal(fenced.summary, 'x');

const md = overviewToMarkdown(overview, { bvid: 'BV1xx411c7mD' });
assert.match(md, /## 概要/);
assert.match(md, /BV1xx411c7mD\?t=/);
assert.match(md, /## 思维导图/);
assert.match(md, /## 闪卡/);
assert.match(md, /问？/);

const pack = buildBiliPackageMarkdown({
  video: {
    bvid: 'BV1xx411c7mD',
    title: '测试视频',
    author: 'UP主',
    categoryName: '知识',
    desc: '简介',
  },
  segments: segs,
  overview,
});
assert.match(pack, /# 测试视频/);
assert.match(pack, /分区：知识/);
assert.match(pack, /## 字幕/);

// WBI sample: mixin from known keys + md5 deterministic
const mixin = getMixinKey('7cd084941338484aae1ad9425b84077c', '4932caff0ff746eab6f01fd31dc48013');
assert.equal(mixin.length, 32);
assert.equal(extractWbiKey('https://i0.hdslb.com/bfs/wbi/abc.png'), 'abc');
assert.equal(md5Hex('hello').length, 32);
const signed = await encWbi({ foo: '1', bar: '2' }, mixin, 1700000000);
assert.equal(typeof signed.w_rid, 'string');
assert.equal(signed.w_rid.length, 32);
assert.equal(signed.wts, 1700000000);

console.log('bili-core / subtitle / wbi: passed');
