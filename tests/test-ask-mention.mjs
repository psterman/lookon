/** @ mention helpers for composer tabs/templates. */
import assert from 'node:assert/strict';
import {
  findAtQuery,
  replaceAtRange,
  normalizeMentionTabs,
  normalizeMentionTemplates,
  mentionTplSubtitle,
  groupTemplatesByFolder,
  filterMentionItems,
  joinQuotedTabTexts,
  quoteTabsLabel,
  isTextMentionFile,
  isImageMentionFile,
  joinQuotedFileTexts,
  quoteFilesLabel,
  quoteImagesLabel,
  MENTION_IMAGE_MAX_COUNT,
  MENTION_IMAGE_MAX_BYTES,
} from '../src/shared/ask-mention-core.js';

assert.deepEqual(findAtQuery('hello @tab', 10), { start: 6, end: 10, query: 'tab' });
assert.equal(findAtQuery('hello@tab', 9), null);
assert.equal(findAtQuery('say @foo bar', 12), null);
assert.deepEqual(findAtQuery('@', 1), { start: 0, end: 1, query: '' });

const replaced = replaceAtRange('ask @fo', { start: 4, end: 7 }, '总结');
assert.equal(replaced.text, 'ask 总结');
assert.equal(replaced.caret, 6);

const tabs = normalizeMentionTabs([
  { id: 1, title: 'A', url: 'https://a.test', active: false },
  { id: 2, title: 'B', url: 'chrome://settings', active: true },
  { id: 3, title: 'C', url: 'https://c.test', active: true, favIconUrl: 'https://c.test/i.png' },
  { id: 1, title: 'dup', url: 'https://a.test' },
]);
assert.equal(tabs.length, 2);
assert.equal(tabs[0].id, 3);
assert.equal(tabs[0].kind, 'tab');

const tpls = normalizeMentionTemplates([
  { id: '__eli5__', label: '通俗', prompt: '__eli5__', builtin: true },
  { id: 'x', label: '', prompt: '' },
  {
    id: 'c1',
    label: '自定义',
    prompt: '请用三条要点总结',
    preview: '请用三条要点总结',
    tagId: 'tag_work',
  },
]);
assert.equal(tpls.length, 2);
assert.equal(tpls[0].kind, 'tpl');
assert.equal(tpls[1].tagId, 'tag_work');

assert.equal(mentionTplSubtitle({ prompt: '__page_interpret__' }), '');
assert.equal(mentionTplSubtitle({ prompt: '__eli5__', preview: '__eli5__' }), '');
assert.match(mentionTplSubtitle({ prompt: '请用三条要点总结本文内容并输出' }), /请用三条/);
assert.equal(
  mentionTplSubtitle({ prompt: '__page_interpret__', preview: '解读当前页面要点' }),
  '解读当前页面要点',
);

const grouped = groupTemplatesByFolder(
  [
    { id: '__eli5__', builtin: true },
    { id: 'c0', builtin: false },
    { id: 'c1', builtin: false, tagId: 'tag_work' },
  ],
  [{ id: 'tag_work', label: '工作' }],
);
assert.equal(grouped.builtin.length, 1);
assert.equal(grouped.mine.length, 1);
assert.equal(grouped.tags.length, 1);
assert.equal(grouped.tags[0].items.length, 1);

assert.equal(filterMentionItems(tabs, 'c.test').length, 1);
assert.equal(filterMentionItems(tpls, 'eli').length, 1);

const joined = joinQuotedTabTexts([
  { title: 'One', url: 'https://one.test', text: 'alpha' },
  { title: 'Two', url: 'https://two.test', text: 'beta' },
]);
assert.match(joined, /【One】/);
assert.match(joined, /alpha/);
assert.match(joined, /beta/);

assert.equal(quoteTabsLabel([{ title: 'Only' }]), 'Only');
assert.match(quoteTabsLabel([{ title: 'First' }, { title: 'Second' }]), /\+1$/);

assert.equal(isTextMentionFile('notes.md', ''), true);
assert.equal(isTextMentionFile('a.pdf', 'application/pdf'), false);
assert.equal(isTextMentionFile('x.txt', 'text/plain'), true);
assert.equal(isImageMentionFile('shot.png', 'image/png'), true);
assert.equal(isImageMentionFile('photo.JPEG', ''), true);
assert.equal(isImageMentionFile('a.pdf', 'application/pdf'), false);
assert.equal(isImageMentionFile('notes.md', 'text/markdown'), false);
assert.ok(MENTION_IMAGE_MAX_COUNT >= 1);
assert.ok(MENTION_IMAGE_MAX_BYTES >= 100_000);
assert.match(joinQuotedFileTexts([{ name: 'a.txt', text: 'hello' }]), /【文件 a\.txt】/);
assert.equal(quoteFilesLabel([{ name: 'a.txt' }, { name: 'b.txt' }]), 'a.txt +1');
assert.equal(quoteImagesLabel([{ name: 'a.png' }, { name: 'b.jpg' }]), 'a.png +1');

console.log('ask-mention ok');
