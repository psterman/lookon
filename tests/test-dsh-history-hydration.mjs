import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/saved/saved-page.js', import.meta.url), 'utf8');
const start = source.indexOf('  let dshGrowGen = 0;');
const end = source.indexOf('  function doubaoCatalogQuestion', start);
assert.ok(start >= 0 && end > start);

async function run({ ghosts = false, cancel = false, fail = false, paginated = false } = {}) {
  const sc = { scrollTop: 450, clientHeight: 600, scrollHeight: 1950 };
  const node = { isConnected: true };
  const rows = Array.from({ length: 4 }, () => ({ node, outlineSlot: ghosts, text: '' }));
  const visited = [];
  const adapter = { id: 'dsh', scrollContainer: () => sc };
  let pages = 0;
  adapter.loadEarlierHistory = async () => {
    if (!paginated || pages) return false;
    pages++;
    return true;
  };
  let jumped = false;
  const context = vm.createContext({
    railRows: rows, jumpGen: 0, document: {},
    adapterFor: () => adapter,
    timelineSessionKey: () => 'session-a',
    findScrollContainer: () => sc,
    readScrollOffset: () => sc.scrollTop,
    scrollRange: () => sc.scrollHeight - sc.clientHeight,
    answerMissing: (row) => !row.text,
    paintRailFromLiveDom: () => {
      const i = Math.round(sc.scrollTop / 450);
      if (paginated && i === 0 && !pages) return;
      rows[i].text = `answer ${i}`;
      rows[i].outlineSlot = false;
    },
    softHydrateRailAnswer: () => {}, refreshCatalogRowBodies: () => {},
    catalogIsOpen: () => false,
    forceScrollTo: async (_, top) => {
      visited.push(top);
      sc.scrollTop = top;
      if (cancel && !jumped) {
        jumped = true;
        context.jumpGen++;
        sc.scrollTop = 777;
      }
      if (fail && visited.length === 1) throw new Error('host scroll failed');
    },
  });
  vm.runInContext(source.slice(start, end), context);
  if (fail) await assert.rejects(vm.runInContext('dshGrowHistory()', context), /host scroll failed/);
  else await vm.runInContext('dshGrowHistory()', context);
  return { rows, visited, sc, pages };
}

for (const ghosts of [true, false]) {
  const result = await run({ ghosts });
  assert.ok(result.rows.every((row) => row.text && !row.outlineSlot),
    'hydrate earlier and later turns, including cached prompts missing only answers');
  assert.equal(result.sc.scrollTop, 450, 'restore initial viewport after remount settles');
}
const cancelled = await run({ cancel: true });
assert.equal(cancelled.sc.scrollTop, 777, 'user jump must not be undone by history hydration');
assert.equal(cancelled.visited.length, 1, 'stop scanning after a user jump');
assert.equal((await run({ fail: true })).sc.scrollTop, 450, 'restore viewport on failure');
const paginated = await run({ paginated: true });
assert.equal(paginated.pages, 1, 'load older server history at top of the mounted window');
assert.ok(paginated.rows.every((row) => row.text), 'older page content reaches the catalog');

const openStart = source.indexOf('  function showCatalogPeek(');
const openEnd = source.indexOf('  /**', openStart + 2);
let opened = false;
let grown = 0;
const openContext = vm.createContext({
  railRows: [{ outlineSlot: true }],
  catalogIsOpen: () => opened,
  focusCatalogPeek: () => {},
  openCatalogPeek: () => { opened = true; },
  adapterFor: () => ({ id: 'dsh' }),
  answerMissing: () => true,
  setTimeout: (fn) => fn(),
  dshGrowHistory: async () => { grown++; },
});
vm.runInContext(source.slice(openStart, openEnd), openContext);
vm.runInContext('showCatalogPeek(0)', openContext);
assert.equal(grown, 0, 'opening the DSH catalog must not scan the transcript');
vm.runInContext('showCatalogPeek(0)', openContext);
assert.equal(grown, 0, 'refocusing the catalog must not scan history');

const adapterSource = readFileSync(new URL('../src/saved/saved-cn-chats.js', import.meta.url), 'utf8');
const nativeStart = adapterSource.indexOf('  function dshTurnNavigator(');
const nativeEnd = adapterSource.indexOf('  const dsh = {', nativeStart);
assert.ok(nativeStart >= 0 && nativeEnd > nativeStart);
const scroller = { scrollTop: 0, clientHeight: 100 };
const marks = [0, 1].map((i) => ({
  parentElement: { parentElement: scroller },
  getAttribute: () => 'turn-preview',
  dispatchEvent: () => { activeTip = i; },
  click: () => { clicked = i; },
}));
let activeTip = -1;
let clicked = -1;
const tooltip = { id: 'turn-preview', get children() {
  return [
    { innerText: `real question ${activeTip}` },
    { innerText: `response preview ${activeTip}` },
  ];
} };
const nav = {
  querySelector: (sel) => sel === '[role="tooltip"]' ? tooltip
    : sel === 'button[data-index]' ? marks[0]
      : marks[Number(sel.match(/data-index="(\d+)"/)?.[1])] || null,
  dispatchEvent: () => {},
};
const host = { parentElement: null, querySelectorAll: () => [nav] };
const flow = { parentElement: host };
const nativeContext = vm.createContext({
  dshChatScope: () => flow,
  requestAnimationFrame: (fn) => fn(),
  PointerEvent: class PointerEvent {},
  Date,
});
vm.runInContext(adapterSource.slice(nativeStart, nativeEnd), nativeContext);
const nativeRows = await vm.runInContext('dshReadTurnOutline({}, 2)', nativeContext);
assert.equal(nativeRows.length, 2);
assert.equal(nativeRows[0].question, 'real question 0');
assert.equal(nativeRows[1].answer, 'response preview 1');
assert.equal(nativeRows[0].contentCompleteness, 'partial');
assert.equal(await vm.runInContext('dshNavigateToTurn(1, {})', nativeContext), true);
assert.equal(clicked, 1, 'jump delegates to the host turn navigator');

const identityStart = source.indexOf('  function railIdentityShift(');
const identityEnd = source.indexOf('  function forceRailSessionReset(', identityStart);
const identity = vm.createContext({ adapterFor: () => ({ id: 'dsh' }) });
vm.runInContext(source.slice(identityStart, identityEnd), identity);
const row = (turnIndex, messageId) => ({ turnIndex, messageId });
identity.prev = [row(20, 'user20'), row(21, 'user21')];
identity.next = [row(10, 'user10'), row(11, 'user11')];
assert.equal(vm.runInContext('railIdentityShift(prev, next)', identity), false,
  'nonoverlapping history windows must not clear the directory');
identity.next = [row(20, 'another-session20'), row(21, 'another-session21')];
assert.equal(vm.runInContext('railIdentityShift(prev, next)', identity), true,
  'conflicting durable messages at shared turns still detect a session switch');
const history = vm.createContext({
  normBlob: (s) => String(s || '').trim(),
  sourceTimeMs: Number,
  adapterFor: () => null,
  // Equality short-circuits in mergeDshHistory; keep a permissive fallback for safety.
  questionMatches: (a, b) => {
    const x = String(a || '').trim();
    const y = String(b || '').trim();
    return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
  },
});
// fillDshSlotsFromOutline → preferCatalogQuestion → doubaoCatalogQuestion
{
  const preferStart = source.indexOf('  function doubaoCatalogQuestion(');
  const preferEnd = source.indexOf('  function doubaoQuestionScore(', preferStart);
  assert.ok(preferStart >= 0 && preferEnd > preferStart, 'preferCatalogQuestion deps present');
  vm.runInContext(source.slice(preferStart, preferEnd), history);
}
for (const [name, next] of [
  ['memoryMessagesToOutlinePrompts', 'async function fetchMemoryPlatformOutline'],
  ['mergeDshHistory', 'function mergeOutlineWithLive'],
  // preferDshRow is a dependency of dedupeTimelineByQuestion (same slice).
  ['preferDshRow', 'function filterTimelineQuestions'],
]) {
  const pos = source.indexOf('function ' + name + '(');
  vm.runInContext(source.slice(pos, source.indexOf(next, pos)), history);
}
const messages = Array.from({ length: 27 }, (_, i) => [
  { role: 'user', content: i === 14 || i === 15 ? '继续' : 'Repeated long question', turnIndex: i * 2 },
  { role: 'assistant', content: 'answer ' + i, turnIndex: i * 2 + 1 },
]).flat();
const outline = history.memoryMessagesToOutlinePrompts(messages);
const nativeMerged = history.mergeDshHistory(nativeRows, [0, 1].map((i) => ({
  platform: 'dsh', turnIndex: i, outlineSlot: true, question: null, text: '',
})));
assert.equal(nativeMerged[0].question, 'real question 0', 'native previews replace all-ghost rails');
assert.equal(nativeMerged[1].text, 'response preview 1');
const sparse = outline.map((p, i) => ({
  platform: 'dsh', turnIndex: i, question: i >= 14 ? p.question : null, outlineSlot: i < 14,
}));
// Suffix outline is not aligned → soft-fill by turnIndex only (no reorder).
// Ghosts 0–13 stay empty; mounted 14+ can pick up missing answers from the suffix.
const soft = history.mergeDshHistory(outline.slice(14), sparse);
assert.equal(soft.length, sparse.length);
for (let i = 0; i < 14; i++) {
  assert.equal(soft[i].question, null, 'suffix outline must not invent early turns');
  assert.equal(soft[i].outlineSlot, true);
}
for (let i = 14; i < 27; i++) {
  assert.equal(soft[i].question, outline[i].question);
  assert.equal(soft[i].text, 'answer ' + i, 'soft-fill stamps answers onto matching turnIndex');
}
const merged = history.mergeDshHistory(outline, sparse);
const catalog = history.dedupeTimelineByQuestion([...merged, sparse[14]]);
assert.equal(catalog.length, 27);
catalog.forEach((row, i) => {
  assert.equal(outline[i].turnIndex, i);
  assert.equal(row.question, messages[2 * i].content);
  assert.equal(row.text, 'answer ' + i);
  assert.equal(row.dims.turn, i + 1);
});
console.log('DSH history hydration tests passed');
