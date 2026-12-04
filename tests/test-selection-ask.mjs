import assert from 'node:assert/strict';
import {
  PENDING_ASK_KEY,
  SELECTION_BAR_PREF_KEY,
  applySelectionPlaceholder,
  buildPendingAskPayload,
  isPendingAskFresh,
  selectionAskDisplayLabel,
  selectionChatTitle,
  followupChips,
  pickSelectionSkills,
  selectionBarEnabled,
  selectionBarTriggerMode,
  selectionBarDenyHosts,
  normalizeDenyHost,
  isSelectionBarHostDenied,
  hostFromPageUrl,
  normalizeSelBarLayout,
  listBarTemplates,
  SEL_BAR_TRIGGER_KEY,
  SEL_BAR_DENY_KEY,
  SEL_BAR_LAYOUT_KEY,
  SEL_BAR_DEFAULT_LAYOUT,
} from '../src/page/selection-ask-core.js';

assert.equal(PENDING_ASK_KEY, 'lookon_pending_ask');
assert.equal(SELECTION_BAR_PREF_KEY, 'lookon_selection_bar');

assert.equal(
  applySelectionPlaceholder('把 {selection} 改成小红书', 'hello world'),
  '把 hello world 改成小红书'
);
assert.equal(applySelectionPlaceholder('无占位', 'x'), '无占位');
assert.equal(applySelectionPlaceholder('{selection}{selection}', 'a'), 'aa');

const payload = buildPendingAskPayload({
  prompt: '__translate_zh__',
  selection: '  foo   bar  ',
  label: '译成中文',
  tabId: 3,
  draft: false,
  at: 1000,
});
assert.equal(payload.selection, 'foo bar');
assert.equal(payload.prompt, '__translate_zh__');
assert.equal(payload.label, '译成中文');
assert.equal(payload.tabId, 3);
assert.equal(payload.draft, false);
assert.equal(payload.at, 1000);
assert.equal(payload.quoteTitle, '');
const withQuote = buildPendingAskPayload({
  prompt: '这页讲什么',
  quoteTitle: '  Hello World Title  ',
  draft: false,
});
assert.equal(withQuote.quoteTitle, 'Hello World Title');

assert.equal(isPendingAskFresh(payload, 1000 + 30_000), true);
assert.equal(isPendingAskFresh(payload, 1000 + 90_000), false);
assert.equal(isPendingAskFresh(null), false);
assert.equal(isPendingAskFresh({}), false);

assert.equal(
  selectionAskDisplayLabel({ label: '译成中文', selection: 'long', prompt: '__translate_zh__' }),
  '译成中文'
);
assert.equal(
  selectionAskDisplayLabel({
    selection: 'abc',
    prompt: '__eli5__',
    qLabel: (id) => (id === '__eli5__' ? '通俗讲' : ''),
  }),
  '通俗讲'
);
assert.match(selectionAskDisplayLabel({ selection: 'x'.repeat(80) }), /…$/);

assert.equal(selectionChatTitle('标题', 'example.com'), '选区 · 标题');
assert.equal(selectionChatTitle('', 'example.com'), '选区 · example.com');

const tr = followupChips('__translate_zh__');
assert.equal(tr.length, 3);
assert.ok(tr.every((c) => c.label && c.prompt));
const sel = followupChips('anything', { selection: true });
assert.ok(sel.some((c) => /全文/.test(c.label)));
const page = followupChips('__page_interpret__');
assert.ok(page.some((c) => /风险|争议/.test(c.label)));
const pageEn = followupChips('__page_interpret__', {
  t: (key) =>
    ({
      fuRisk: 'Risks & debates',
      fuRiskPrompt: 'What risks need checking?',
      fuKeyNums: 'Key numbers',
      fuKeyNumsPrompt: 'List key numbers.',
      fuPlain: 'Plain talk',
      fuPlainPrompt: 'Explain simply.',
    })[key],
});
assert.equal(pageEn[0].label, 'Risks & debates');
assert.match(pageEn[0].prompt, /risks/i);
assert.equal(pageEn[2].label, 'Plain talk');

const skills = pickSelectionSkills([
  { id: 'b', label: '内置', prompt: '__x__', builtin: true },
  { id: 'c1', label: '小红书', prompt: '改写 {selection}' },
  { id: 'c2', label: '二', prompt: 'p2' },
  { id: 'c3', label: '三', prompt: 'p3' },
  { id: 'c4', label: '四', prompt: 'p4' },
]);
assert.equal(skills.length, 3);
assert.equal(skills[0].id, 'c1');

assert.equal(selectionBarEnabled(undefined), false);
assert.equal(selectionBarEnabled(true), true);
assert.equal(selectionBarEnabled(false), false);

assert.equal(SEL_BAR_TRIGGER_KEY, 'lookon_selection_bar_trigger');
assert.equal(SEL_BAR_DENY_KEY, 'lookon_selection_bar_deny');
assert.equal(selectionBarTriggerMode(undefined), 'select');
assert.equal(selectionBarTriggerMode('alt'), 'alt');
assert.equal(selectionBarTriggerMode('nope'), 'select');
assert.deepEqual(selectionBarDenyHosts(['POE.com', 'https://www.ChatGPT.com/x', 'poe.com', '']), [
  'poe.com',
  'chatgpt.com',
]);
assert.equal(normalizeDenyHost('https://www.Example.com/path'), 'example.com');
assert.equal(hostFromPageUrl('https://www.poe.com/chat'), 'poe.com');
assert.equal(isSelectionBarHostDenied('https://www.poe.com/a', ['poe.com']), true);
assert.equal(isSelectionBarHostDenied('https://chat.openai.com', ['poe.com']), false);
assert.equal(isSelectionBarHostDenied('https://sub.poe.com', ['poe.com']), true);

assert.equal(SEL_BAR_LAYOUT_KEY, 'lookon_selection_bar_layout');
assert.deepEqual(
  normalizeSelBarLayout(null).map((x) => x.id),
  SEL_BAR_DEFAULT_LAYOUT.map((x) => x.id)
);
assert.ok(normalizeSelBarLayout(null).every((x) => x.visible === true));
const laid = normalizeSelBarLayout([
  { id: 'input', visible: false },
  { id: 'ask', visible: true },
  { id: 'tpl:c1', visible: true },
  { id: 'nope', visible: true },
  { id: 'tr', visible: true },
]);
// Custom list: do not force-fill missing builtins (user may have removed them).
assert.deepEqual(
  laid.map((x) => [x.id, x.visible]),
  [
    ['input', false],
    ['ask', true],
    ['tpl:c1', true],
    ['tr', true],
  ]
);
assert.deepEqual(normalizeSelBarLayout([]), []);
assert.deepEqual(
  normalizeSelBarLayout([{ id: 'ask', visible: true }]).map((x) => x.id),
  ['ask']
);
const barTpls = listBarTemplates([
  { id: 'a', label: 'A', prompt: 'p' },
  { id: '', label: 'bad', prompt: 'p' },
  { id: 'b', label: 'B', prompt: '' },
  { id: 'c', label: 'C', prompt: 'pc' },
]);
assert.equal(barTpls.length, 2);
assert.equal(barTpls[0].id, 'a');
assert.equal(barTpls[1].id, 'c');

console.log('lookon selection-ask: ok');
