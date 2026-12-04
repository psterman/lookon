import assert from 'node:assert/strict';
import {
  parseOpenvidUrl,
  isOpenvidUrl,
  overviewToMarkdown,
  categoryFolderTitle,
} from '../src/video/openvid-core.js';
import { normalizeOverview } from '../src/video/bili-core.js';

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

console.log('openvid-core: passed');
