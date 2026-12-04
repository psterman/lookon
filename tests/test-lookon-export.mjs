import assert from 'node:assert/strict';
import '../src/shared/lookon-export.js';

const Exp = globalThis.LookonExport;
assert.ok(Exp, 'LookonExport global');

const md = Exp.formatClipMarkdown({
  title: '测试标题',
  url: 'https://example.com/a',
  kind: 'page_interpret',
  summary: '短摘要',
  answer: 'AI 解读正文',
  body: '补充笔记',
  notes: [{ t: 65, text: '时间戳备注' }],
});
assert.match(md, /# 测试标题/);
assert.match(md, /https:\/\/example\.com\/a/);
assert.match(md, /短摘要/);
assert.match(md, /AI 解读正文/);
assert.match(md, /补充笔记/);
assert.match(md, /1:05/);
assert.match(md, /时间戳备注/);
assert.match(md, /kind: "page_interpret"/);

const json = JSON.parse(
  Exp.formatClipJson({
    title: 'J',
    url: 'https://example.com/j',
    kind: 'bookmark',
    summary: 's',
    body: 'b',
  }),
);
assert.equal(json.schema, 'lookon-export/v1');
assert.equal(json.kind, 'bookmark');
assert.equal(json.title, 'J');
assert.equal(json.body, 'b');

const notesMd = Exp.formatSubtitleNotesMarkdown({
  title: '视频',
  url: 'https://www.bilibili.com/video/BVtest',
  notes: [
    { t: 0, text: '开头' },
    { t: 120, text: '两分钟' },
  ],
});
assert.match(notesMd, /字幕笔记|开头|两分钟|2:00/);
assert.match(notesMd, /kind: "subtitle_note"/);

const savedMd = Exp.formatSavedMarkdown([
  {
    question: '问什么',
    answer: '答什么',
    platform: 'kimi',
    url: 'https://www.kimi.com/chat/x',
  },
]);
assert.match(savedMd, /# Lookon saved/);
assert.match(savedMd, /问什么/);
assert.match(savedMd, /答什么/);

const savedJson = JSON.parse(
  Exp.formatSavedJson([{ question: 'q', answer: 'a', platform: 'chatgpt' }]),
);
assert.equal(savedJson.schema, 'lookon-saved-export/v1');
assert.equal(savedJson.count, 1);

const interpret = Exp.formatInterpretMarkdown({
  title: '页',
  url: 'https://example.com',
  answer: '解读结果',
  summary: '问',
});
assert.match(interpret, /解读结果/);
assert.match(interpret, /kind: "page_interpret"/);

const uri = Exp.obsidianUri('Hello/World', '# hi');
assert.ok(uri.startsWith('obsidian://new?'));
assert.match(uri, /name=/);
assert.match(uri, /content=/);

assert.equal(Exp.safeFilename('a/b:c*.md', 'x'), 'a_b_c_.md');
assert.equal(Exp.ts(65), '01:05');
assert.equal(Exp.ts(3723), '1:02:03');

console.log('test-lookon-export: ok');
