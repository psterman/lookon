import assert from 'node:assert/strict';
import '../src/saved/saved-core.js';
import '../src/saved/saved-i18n.js';
import { makeRecord, POINTER_QUOTE_MAX, POINTER_PLATFORMS } from '../src/saved/saved-store.js';
const {
  match,
  search,
  buildExportBundle,
  parseImportBundle,
  formatExportMarkdown,
  formatExportTxt,
  locateStrength,
  batchFolderTitle,
  sameChatUrl,
} = LookonSavedCore;
assert.ok(POINTER_PLATFORMS.has('chatgpt') && POINTER_PLATFORMS.has('gemini'));
assert.ok(POINTER_PLATFORMS.has('deepseek') && POINTER_PLATFORMS.has('doubao') && POINTER_PLATFORMS.has('yuanbao'));
assert.ok(POINTER_PLATFORMS.has('claude'));
assert.ok(POINTER_PLATFORMS.has('qwen'));
assert.ok(!POINTER_PLATFORMS.has('codebuddy'));
const { platformFromUrl, resolvePlatform } = LookonSavedCore;
assert.equal(platformFromUrl('https://chat.deepseek.com/a/chat/s/x'), 'deepseek');
assert.equal(platformFromUrl('https://www.doubao.com/chat/x'), 'doubao');
assert.equal(platformFromUrl('https://claude.ai/chat/x'), 'claude');
assert.equal(platformFromUrl('https://chat.qwen.ai/c/x'), 'qwen');
assert.equal(platformFromUrl('https://www.youtube.com/watch?v=x'), 'youtube');
assert.equal(platformFromUrl('https://music.youtube.com/watch?v=x'), 'youtube');
assert.equal(platformFromUrl('https://www.bilibili.com/video/BVxxxxx'), 'bilibili');
assert.equal(platformFromUrl('https://live.bilibili.com/1'), 'bilibili');
assert.equal(platformFromUrl('https://b23.tv/abc'), 'bilibili');
assert.equal(platformFromUrl('https://www.ted.com/talks/foo'), 'ted');
assert.equal(platformFromUrl('https://www.khanacademy.org/math/v/x'), 'khan');
assert.ok(LookonSavedCore.AGENT_PLATFORMS.includes('youtube'));
assert.ok(LookonSavedCore.AGENT_PLATFORMS.includes('bilibili'));
assert.ok(LookonSavedCore.AGENT_PLATFORMS.includes('ted'));
assert.ok(LookonSavedCore.AGENT_PLATFORMS.includes('khan'));
assert.equal(platformFromUrl('http://127.0.0.1:7890/'), null);
assert.equal(resolvePlatform({ platform: 'youtube', url: 'https://www.youtube.com/watch?v=x' }), 'youtube');
assert.equal(resolvePlatform({ platform: 'bilibili', url: 'https://www.bilibili.com/video/BVxxxxx' }), 'bilibili');
assert.equal(resolvePlatform({ platform: 'ted', url: 'https://www.ted.com/talks/foo' }), 'ted');
assert.equal(resolvePlatform({ platform: 'khan', url: 'https://www.khanacademy.org/math/v/x' }), 'khan');
assert.equal(
  resolvePlatform({ platform: 'selection', kind: 'pointer', url: 'https://yuanbao.tencent.com/chat/x' }),
  'yuanbao',
);
assert.equal(resolvePlatform({ platform: 'selection', kind: 'text', url: 'https://www.kimi.com/chat/x' }), 'selection');

const longBody = `中文连续关键词 Rust 123\nconst x = 42;\nHello WORLD\n${'段落'.repeat(200)}`;
const raw = {
  answer: longBody,
  question: '怎样写代码？'.repeat(40),
  title: '编程',
  url: 'https://www.kimi.com/chat/test',
  platform: 'kimi',
  messageId: 'real-dom-id',
  locator: { order: 0, before: 'prev', after: 'next' },
};
const record = await makeRecord({
  ...raw,
  dims: { chars: longBody.length, turn: 1, hasCode: true, hasTable: true },
});
assert.equal(record.kind, 'pointer');
assert.equal(record.schemaVersion, 2);
assert.equal(record.platform, 'kimi');
const gptRec = await makeRecord({ ...raw, platform: 'chatgpt', messageId: 'gpt-1' });
assert.equal(gptRec.platform, 'chatgpt');
assert.equal(gptRec.kind, 'pointer');
const gemRec = await makeRecord({ ...raw, platform: 'gemini', messageId: 'gem-1' });
assert.equal(gemRec.platform, 'gemini');
assert.equal(gemRec.kind, 'pointer');
const dsRec = await makeRecord({
  ...raw,
  platform: 'deepseek',
  url: 'https://chat.deepseek.com/a/chat/s/x',
  messageId: 'ds-1',
});
assert.equal(dsRec.platform, 'deepseek');
assert.equal(dsRec.kind, 'pointer');
assert.equal(LookonSavedStrings.zh.saved, '对话');
assert.equal(LookonSavedStrings.en.saved, 'Conversations');
assert.ok(record.answer.length <= POINTER_QUOTE_MAX);
assert.ok(record.question.length <= 500);
assert.match(record.answer, /Rust/);
assert.equal(record.dims.chars, longBody.length);
assert.equal(record.dims.turn, 1);
assert.equal(record.dims.hasCode, true);
assert.equal(record.dims.hasTable, true);
assert.equal(locateStrength(record), 'strong');
assert.equal(locateStrength({ ...record, messageId: null }), 'medium');
assert.equal(locateStrength({ answer: '短', question: null }), 'weak');

const folder = { id: 'f1', title: '会话A', createdAt: 1 };
const withFolder = await makeRecord({ ...raw, folderId: 'f1', messageId: 'in-folder' });
assert.equal(withFolder.folderId, 'f1');
const bundle = buildExportBundle([record, withFolder], [folder]);
assert.equal(bundle.kind, 'lookon-saved');
assert.equal(bundle.schemaVersion, 3);
assert.equal(bundle.folders.length, 1);
const parsed = parseImportBundle(JSON.stringify(bundle));
assert.equal(parsed.records.length, 2);
assert.equal(parsed.folders.length, 1);
assert.equal(parseImportBundle({ records: [{ url: 'https://x', answer: '' }] }).records.length, 0);
assert.equal(batchFolderTitle('  Hello  '), 'Hello');
assert.equal(batchFolderTitle(''), '未命名对话');
assert.equal(
  sameChatUrl('https://www.doubao.com/chat/abc#x', 'https://www.doubao.com/chat/abc'),
  true,
);
assert.equal(
  sameChatUrl('https://www.doubao.com/chat/abc', 'https://www.doubao.com/chat/xyz'),
  false,
);
assert.match(formatExportMarkdown([record]), /Rust|连续关键词|messageId/);
assert.match(formatExportTxt([record]), /Rust|连续关键词|messageId/);
assert.doesNotMatch(formatExportTxt([record]), /^# |^## /m);

const candidate = {
  text: longBody,
  messageId: raw.messageId,
  question: '怎样写代码？'.repeat(40).slice(0, 500),
  order: 0,
  before: 'prev',
  after: 'next',
};
// Pointer: message id alone is enough to jump the timeline.
assert.equal(match(record, [candidate]).status, 'located');
assert.equal(match(record, [{ ...candidate, text: '正文已大幅改写但仍是同一条消息' }]).status, 'located');
assert.equal(match(record, [candidate, { ...candidate, order: 1 }]).status, 'ambiguous');

const noIdRaw = { ...raw, messageId: undefined };
const noId = await makeRecord(noIdRaw);
assert.equal(match(noId, [{ ...candidate, messageId: null }]).status, 'located');
assert.equal(match(noId, []).status, 'missing');

for (const query of ['连续关键词', 'Rust 123', '怎样写', '编程']) {
  assert.equal(search([record], { query }).length, 1, query);
}
assert.equal(search([record], { query: 'never saved' }).length, 0);
assert.equal((await makeRecord(raw)).dedupe, record.dedupe);
assert.equal(
  (await makeRecord({ ...raw, answer: longBody + '尾部再加字但不改 messageId' })).dedupe,
  record.dedupe,
);
assert.notEqual((await makeRecord({ ...raw, messageId: 'other-id' })).dedupe, record.dedupe);

const selection = await makeRecord({
  answer: '选中的一段文字 '.repeat(20),
  url: 'https://example.com/page',
  platform: 'selection',
});
assert.equal(selection.kind, 'text');
assert.equal(selection.schemaVersion, 1);

const badUrl = await makeRecord({ ...raw, url: 'javascript:alert(1)' });
assert.equal(badUrl.url, '');
await assert.rejects(makeRecord({ ...raw, answer: '' }));

for (const [lang, strings] of Object.entries(LookonSavedStrings)) {
  assert.equal(Object.keys(strings).length, Object.keys(LookonSavedStrings.en).length);
  for (const [key, text] of Object.entries(strings)) assert.ok(text?.trim(), `${lang}:${key}`);
  assert.ok(strings.back?.trim(), `${lang}:back`);
  assert.ok(strings.jumping?.trim(), `${lang}:jumping`);
  assert.ok(strings.stale?.trim(), `${lang}:stale`);
  assert.notEqual(strings.locateMedium, '定位中');
  assert.ok(!/定位中|Locating|…$|正在/.test(strings.locateMedium), `${lang}:locateMedium looks static`);
}
console.log('saved core: pointer schema, id locate, quote search, dedupe, seven languages passed');
