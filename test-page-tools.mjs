import assert from 'node:assert/strict';
import {
  PAGE_TIP_PREF_KEY,
  PAGE_FAB_PREF_KEY,
  PAGE_FAB_DENY_KEY,
  FAB_SHORTCUTS_KEY,
  FAB_BUILTIN_IDS,
  NEW_PAGE_ACTION_KEY,
  pageTipEnabled,
  pageFabEnabled,
  normalizeFabDenyPageKey,
  pageFabDenyPages,
  isPageFabPageDenied,
  newPageAction,
  pageTipShouldShow,
  providerVisionMode,
  providerVisionNote,
  buildScreenshotAskText,
  SCREENSHOT_DEFAULT_QUESTION,
  normalizeCropRect,
  cropSourceRect,
  normalizeFabShortcuts,
  visibleFabShortcutIds,
  isFabTplId,
  fabTplTemplateId,
} from './page-tools-core.js';

assert.equal(PAGE_TIP_PREF_KEY, 'lookon_page_tip');
assert.equal(PAGE_FAB_PREF_KEY, 'lookon_page_fab');
assert.equal(PAGE_FAB_DENY_KEY, 'lookon_page_fab_deny');
assert.equal(FAB_SHORTCUTS_KEY, 'lookon_fab_shortcuts');
assert.equal(NEW_PAGE_ACTION_KEY, 'lookon_newpage_action');
assert.ok(FAB_BUILTIN_IDS.includes('timeline'));
assert.ok(FAB_BUILTIN_IDS.includes('prompts'));
assert.equal(isFabTplId('tpl:c_1'), true);
assert.equal(isFabTplId('ask'), false);
assert.equal(fabTplTemplateId('tpl:c_1'), 'c_1');

const fabDef = normalizeFabShortcuts(null);
assert.deepEqual(
  fabDef.filter((x) => x.visible).map((x) => x.id),
  ['ask', 'summarize', 'translate', 'shot', 'timeline']
);
const withTpl = normalizeFabShortcuts([
  { id: 'ask', visible: true },
  { id: 'tpl:c_9', visible: true, label: '提问' },
  { id: 'tpl:bad space', visible: true },
]);
assert.ok(withTpl.some((x) => x.id === 'tpl:c_9' && x.label === '提问' && x.visible));
assert.ok(!withTpl.some((x) => String(x.id).includes(' ')));
assert.deepEqual(visibleFabShortcutIds(null, { agent: false }), [
  'ask',
  'summarize',
  'translate',
  'shot',
]);
assert.ok(visibleFabShortcutIds(null, { agent: true }).includes('timeline'));
assert.deepEqual(
  visibleFabShortcutIds(
    [
      { id: 'shot', visible: true },
      { id: 'open', visible: true },
      { id: 'ask', visible: false },
    ],
    { agent: false }
  ),
  ['shot', 'open']
);

assert.equal(pageTipEnabled(undefined), true);
assert.equal(pageTipEnabled(false), false);
assert.equal(pageTipEnabled(true), true);

assert.equal(newPageAction(undefined), 'tip');
assert.equal(newPageAction('auto'), 'auto');
assert.equal(newPageAction('tip'), 'tip');
assert.equal(newPageAction(undefined, { pageTip: false, followOn: true }), 'auto');
assert.equal(newPageAction(undefined, { pageTip: true, followOn: true }), 'tip');

assert.equal(pageFabEnabled(undefined), false);
assert.equal(pageFabEnabled(true), true);
assert.equal(pageFabEnabled(false), false);

assert.equal(
  normalizeFabDenyPageKey('https://www.example.com/a/b/?q=1#hash'),
  'https://www.example.com/a/b'
);
assert.equal(normalizeFabDenyPageKey('https://www.example.com/a/b/'), 'https://www.example.com/a/b');
assert.equal(normalizeFabDenyPageKey('chrome://extensions'), '');
assert.deepEqual(
  pageFabDenyPages(['https://a.com/x/', 'https://a.com/x?y=1', 'https://b.com/']),
  ['https://a.com/x', 'https://b.com/']
);
assert.equal(isPageFabPageDenied('https://a.com/x?z=1', ['https://a.com/x']), true);
assert.equal(isPageFabPageDenied('https://a.com/y', ['https://a.com/x']), false);

assert.equal(pageTipShouldShow({ key: '1|https://a.com', dismissedAt: 0 }), true);
assert.equal(
  pageTipShouldShow({ key: '1|https://a.com', dismissedAt: 1000, now: 2000, cooldownMs: 5000 }),
  false
);
assert.equal(
  pageTipShouldShow({ key: '1|https://a.com', dismissedAt: 1000, now: 8000, cooldownMs: 5000 }),
  true
);
assert.equal(pageTipShouldShow({ key: '' }), false);

assert.equal(providerVisionMode('kilo'), 'text_only');
assert.equal(providerVisionMode('kimi_vision'), 'vision');
assert.match(providerVisionNote('kilo'), /文字/);
assert.match(providerVisionNote('kimi_vision'), /看图/);

const body = buildScreenshotAskText({
  title: 'IT之家',
  url: 'https://example.com',
  text: '  hello   world  ',
  question: '讲什么？',
});
assert.match(body, /截图提问/);
assert.match(body, /hello world/);
assert.match(body, /讲什么？/);
assert.ok(SCREENSHOT_DEFAULT_QUESTION.length > 4);

assert.deepEqual(normalizeCropRect({ x: 10, y: 20, w: 30, h: 40 }, 100, 100), {
  x: 10,
  y: 20,
  w: 30,
  h: 40,
});
assert.deepEqual(normalizeCropRect({ x: 90, y: 90, w: 50, h: 50 }, 100, 100), {
  x: 90,
  y: 90,
  w: 10,
  h: 10,
});
assert.deepEqual(cropSourceRect({ x: 10, y: 20, w: 30, h: 40 }, 2, 200, 200), {
  x: 20,
  y: 40,
  w: 60,
  h: 80,
});

console.log('lookon page-tools: ok');
