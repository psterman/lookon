import assert from 'node:assert/strict';
import {
  parseOpenvidUrl,
  isOpenvidUrl,
  overviewToMarkdown,
  categoryFolderTitle,
} from '../src/video/openvid-core.js';
import { normalizeOverview } from '../src/video/bili-core.js';
import { mergeTedZhByTime, parseTedPageProps } from '../src/video/openvid-fetch.js';

assert.equal(isOpenvidUrl('https://www.ted.com/talks/foo_bar'), true);
assert.equal(parseOpenvidUrl('https://www.ted.com/talks/foo_bar')?.site, 'ted');
assert.equal(parseOpenvidUrl('https://www.ted.com/talks/foo_bar')?.id, 'foo_bar');
assert.equal(isOpenvidUrl('https://www.khanacademy.org/math/algebra/v/intro'), true);
assert.equal(parseOpenvidUrl('https://www.khanacademy.org/math/algebra/v/intro')?.site, 'khan');
assert.equal(
  isOpenvidUrl(
    'https://www.khanacademy.org/computing/computer-programming/programming/animation-basics/pt/making-animations',
  ),
  true,
);
assert.equal(
  parseOpenvidUrl(
    'https://www.khanacademy.org/computing/computer-programming/programming/animation-basics/pt/making-animations',
  )?.site,
  'khan',
);
assert.equal(isOpenvidUrl('https://www.khanacademy.org/'), false);
assert.equal(isOpenvidUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), false);
assert.equal(isOpenvidUrl('https://www.ted.com/'), false);

assert.match(categoryFolderTitle('ted', 'Science'), /^TED · /);
assert.match(categoryFolderTitle('khan', 'Algebra'), /^Khan · /);

const segs = [
  { from: 1.2, content: 'Hello' },
  { from: 5, content: 'World' },
];
const overview = normalizeOverview(
  {
    summary: 'A talk',
    chapters: [{ title: 'Start', time: '00:01' }],
    key_points: ['p1'],
    mindmap: [{ level: 0, text: 'Center' }, { level: 1, text: 'Branch', time: 5 }],
    flashcards: [{ q: 'Q?', a: 'A', time: '00:01' }],
  },
  segs,
);
assert.equal(overview.mindmap.length, 2);
assert.equal(overview.flashcards[0].q, 'Q?');

const md = overviewToMarkdown(overview, {
  pageUrl: 'https://www.ted.com/talks/foo_bar',
  includeLinks: true,
});
assert.match(md, /## 概要/);
assert.match(md, /## 思维导图/);
assert.match(md, /## 闪卡/);
assert.match(md, /ted\.com\/talks\/foo_bar#t=/);

const merged = mergeTedZhByTime(
  [
    { from: 1, content: 'Hello world' },
    { from: 5, content: 'Next line' },
  ],
  [
    { from: 1.1, content: '你好世界' },
    { from: 5.2, content: '下一句' },
  ],
);
assert.equal(merged[0].content, 'Hello world');
assert.equal(merged[0].contentZh, '你好世界');
assert.equal(merged[1].contentZh, '下一句');

const tedPage = {
  videoData: { slug: 'foo_bar', title: 'Foo' },
  transcriptData: {
    translation: {
      language: { internalLanguageCode: 'en' },
      paragraphs: [{ cues: [{ time: 1000, text: 'Hello' }, { time: 5000, text: 'World' }] }],
    },
    translations: [
      {
        language: { internalLanguageCode: 'zh-cn' },
        paragraphs: [{ cues: [{ time: 1000, text: '你好' }, { time: 5000, text: '世界' }] }],
      },
      {
        language: { internalLanguageCode: 'en' },
        paragraphs: [{ cues: [{ time: 1000, text: 'Hello' }, { time: 5000, text: 'World' }] }],
      },
    ],
  },
};
const tedParsed = parseTedPageProps(tedPage, 'foo_bar');
assert.equal(tedParsed.ok, true);
assert.equal(tedParsed.segments[0].content, 'Hello');
assert.equal(tedParsed.segments[0].contentZh, '你好');
assert.equal(tedParsed.segments[1].contentZh, '世界');

const zhOnly = parseTedPageProps(
  {
    videoData: { slug: 'foo_bar' },
    transcriptData: {
      translation: {
        language: { internalLanguageCode: 'zh-cn' },
        paragraphs: [{ cues: [{ time: 2000, text: '仅中文' }] }],
      },
    },
  },
  'foo_bar',
);
assert.equal(zhOnly.segments[0].content, '仅中文');
assert.equal(zhOnly.segments[0].contentZh, undefined);

console.log('openvid-core: passed');
