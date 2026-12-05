import assert from 'node:assert/strict';
import {
  findSegmentMatches,
  nextMatch,
  highlightRangesHtml,
  segmentsToSrt,
  segmentsToTxt,
  normalizeLangMode,
  mergeZhOntoSegments,
  segmentDisplayText,
  parseTranslateBatchAnswer,
  translationBatches,
  buildTranslateBatchPrompt,
  upsertVideoNote,
  removeVideoNote,
  normalizeNotesBag,
  exportFilenameStem,
  translationCacheKey,
  readTranslationCacheEntry,
  writeTranslationCacheEntry,
  parseSubtitleImport,
  parseSubtitleClock,
} from '../src/video/video-transcript-core.js';

assert.equal(normalizeLangMode('zh'), 'zh');
assert.equal(normalizeLangMode('bi'), 'bi');
assert.equal(normalizeLangMode(''), 'orig');
assert.equal(translationCacheKey('yt', 'abc'), 'yt:abc');

const segs = [
  { from: 0, to: 2, content: 'Hello world' },
  { from: 5, to: 8, content: 'Learning Chinese 字幕' },
  { from: 10, to: 12, content: 'Another line', contentZh: '另一行' },
];

const m1 = findSegmentMatches(segs, 'hello');
assert.equal(m1.length, 1);
assert.equal(m1[0].index, 0);
assert.ok(m1[0].ranges.length >= 1);

const m2 = findSegmentMatches(segs, '字幕');
assert.equal(m2.length, 1);
assert.equal(m2[0].index, 1);

const m3 = findSegmentMatches(segs, 'hello missing');
assert.equal(m3.length, 0);

const m4 = findSegmentMatches(segs, '另一行');
assert.equal(m4.length, 1);
assert.equal(m4[0].index, 2);

assert.equal(nextMatch(m1, -1, 1), 0);
assert.equal(nextMatch([{ index: 0 }, { index: 1 }], 0, 1), 1);
assert.equal(nextMatch([{ index: 0 }, { index: 1 }], 1, 1), 0);
assert.equal(nextMatch([{ index: 0 }, { index: 1 }], 0, -1), 1);

const html = highlightRangesHtml('Hello world', [{ start: 0, end: 5 }]);
assert.match(html, /<mark>Hello<\/mark>/);
assert.match(html, /world/);

const srt = segmentsToSrt(segs, { mode: 'orig' });
assert.match(srt, /1\n00:00:00,000 -->/);
assert.match(srt, /Hello world/);

const srtBi = segmentsToSrt(
  mergeZhOntoSegments(segs, { 0: '你好世界' }),
  { mode: 'bi' },
);
assert.match(srtBi, /Hello world\n你好世界/);

const txt = segmentsToTxt(segs, { mode: 'orig' });
assert.match(txt, /\[00:00\] Hello world/);

assert.equal(segmentDisplayText(segs[0], 'orig'), 'Hello world');
assert.equal(
  segmentDisplayText({ content: 'Hi', contentZh: '嗨' }, 'zh'),
  '嗨',
);
assert.match(segmentDisplayText({ content: 'Hi', contentZh: '嗨' }, 'bi'), /嗨/);

const merged = mergeZhOntoSegments(segs, [{ i: 0, zh: '你好' }]);
assert.equal(merged[0].contentZh, '你好');

const parsed = parseTranslateBatchAnswer('```json\n[{"i":0,"zh":"甲"},{"i":1,"zh":"乙"}]\n```');
assert.deepEqual(parsed, [
  { i: 0, zh: '甲' },
  { i: 1, zh: '乙' },
]);

const batches = translationBatches(
  [
    { content: 'a' },
    { content: 'b', contentZh: '已有' },
    { content: 'c' },
  ],
  1,
);
assert.equal(batches.length, 2);
assert.equal(batches[0][0].index, 0);
assert.equal(batches[1][0].index, 2);

const near = translationBatches(
  [
    { content: 'a' },
    { content: 'b' },
    { content: 'c' },
    { content: 'd' },
  ],
  2,
  { aroundIndex: 3 },
);
assert.equal(near[0][0].index, 3);
assert.equal(near[0][1].index, 2);

const prompt = buildTranslateBatchPrompt([{ index: 3, content: 'hello' }]);
assert.match(prompt, /3\thello/);
assert.match(prompt, /JSON/);

let bag = {};
bag = upsertVideoNote(bag, 'yt:x', { t: 12, text: 'note one' });
assert.equal(bag['yt:x'].length, 1);
const nid = bag['yt:x'][0].id;
bag = upsertVideoNote(bag, 'yt:x', { t: 20, text: 'note two' });
assert.equal(bag['yt:x'].length, 2);
bag = removeVideoNote(bag, 'yt:x', nid);
assert.equal(bag['yt:x'].length, 1);
assert.equal(normalizeNotesBag(null)['missing'], undefined);

assert.equal(exportFilenameStem('a/b:c'), 'abc');
assert.equal(exportFilenameStem(''), 'subtitles');

let cache = {};
cache = writeTranslationCacheEntry(cache, 'yt:1', { 0: '译' });
assert.equal(readTranslationCacheEntry(cache, 'yt:1')['0'], '译');

assert.equal(parseSubtitleClock('00:01:02,500'), 62.5);
assert.equal(parseSubtitleClock('1:02.5'), 62.5);
assert.equal(parseSubtitleClock('bad'), null);

const srtIn = parseSubtitleImport(`1
00:00:01,000 --> 00:00:03,000
Hello there

2
00:00:04,000 --> 00:00:06,500
Second line`);
assert.equal(srtIn.length, 2);
assert.equal(srtIn[0].from, 1);
assert.equal(srtIn[0].content, 'Hello there');
assert.equal(srtIn[1].to, 6.5);

const vttIn = parseSubtitleImport(`WEBVTT

00:00:01.000 --> 00:00:02.500
Cue one`);
assert.equal(vttIn.length, 1);
assert.equal(vttIn[0].content, 'Cue one');

const bracketIn = parseSubtitleImport(`[00:12] First\n[00:18] Second`);
assert.equal(bracketIn.length, 2);
assert.equal(bracketIn[0].from, 12);
assert.equal(bracketIn[1].from, 18);

const plainIn = parseSubtitleImport('Alpha line\nBeta line');
assert.equal(plainIn.length, 2);
assert.equal(plainIn[0].content, 'Alpha line');
assert.ok(plainIn[1].from > plainIn[0].from);

assert.deepEqual(parseSubtitleImport(''), []);
assert.deepEqual(parseSubtitleImport('   '), []);

console.log('test-video-transcript-core: ok');
