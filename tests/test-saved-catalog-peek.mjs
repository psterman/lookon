/** Catalog helpers + 过目 fab coexist with rail (no hover text tip). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/saved/saved-page.js'), 'utf8');
const fab = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/page/page-fab.js'), 'utf8');
const bg = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'background.js'), 'utf8');

assert.match(page, /function showCatalogPeek/);
assert.match(page, /function openCatalogPeek/);
assert.match(page, /function focusCatalogPeek/);
assert.match(page, /function pointerInRailOrTip/);
assert.match(page, /function cancelTipHide/);
assert.match(page, /function catalogIsOpen/);
assert.match(page, /function firstSentence/);
assert.match(page, /function answerPreview/);
assert.match(page, /function fillCatalogRowBody/);
assert.match(page, /function quoteTurnText/);
assert.match(page, /function quoteTurnToAi/);
assert.match(page, /selection_ask/);
assert.ok(page.includes('LOOKON_FAB_SVG'), 'agent page uses 过目 fab svg');
assert.ok(page.includes('fab-menu'), '过目 fab has hover menu');
assert.ok(page.includes("width: 40px"), 'agent fab is 40px');
assert.ok(page.includes('AI目录') || page.includes('timeline'), 'agent menu keeps AI目录/timeline');
assert.ok(
  page.includes("showFabFloatAsk") || page.includes('ask_submit') || page.includes("runtimeFab('ask')"),
  'agent keeps template 提问 (float ask)',
);
assert.ok(page.includes("runtimeFab('summarize')") || page.includes("action: 'summarize'"), 'agent keeps 总结');
assert.ok(
  !/mk\(L\.saveLatest[\s\S]*?mk\(L\.askQuote/.test(page),
  'old duplicate 时间线+提问-only menu removed'
);
assert.ok(page.includes('lookon_fab_shortcuts'), 'agent fab reads shared shortcuts');
assert.ok(page.includes("L.askQuote || '提问'"), 'panel rows expose quote-ask');
assert.ok(!/showTipFor\(i, 'browse'\)/.test(page), 'rail hover must not open browse tip');
assert.ok(page.includes('showCatalogPeek(i)'), 'linger/focus still opens catalog list');
assert.doesNotMatch(page, /全部会话|管理全部/);
assert.match(page, /lookon_fab_pos/);
assert.match(page, /wireSavedFabDrag/);
assert.match(page, /runtimeFab\('configure'\)/);
assert.ok(page.includes('tip-detail'), 'catalog opens a left detail pane for full Q&A');
assert.ok(page.includes('tip-side'), 'directory list sits in tip-side next to detail');
assert.ok(!page.includes('tip-save-all'), 'catalog no longer has 全部收藏');
assert.ok(!page.includes("type: 'saved:saveBatch'"), 'no auto/batch save into bookmarks tab');
assert.ok(page.includes('Per-reply bookmarks only'), 'bookmarks are per-reply');
assert.ok(page.includes('function wireRecord'), 'save strips DOM before messaging');
assert.ok(page.includes('saveCandidate'), 'row bookmark saves one reply');
assert.ok(!page.includes('tip-tabs'), 'no AI目录/常用命令 tabs');
assert.ok(page.includes("runtimeFab('summarize')"), 'commands live on tip-acts');
assert.ok(page.includes('bindLightScroll'), 'light scrollbars share one helper');
assert.ok(page.includes('.tip-detail.is-scrolling'), 'detail pane uses scroll-reveal scrollbar');
assert.ok(
  page.includes("row.removeAttribute('title')") || !/row\.title\s*=/.test(page),
  'catalog rows must not set native title tooltips',
);
assert.ok(!/fab\.textContent\s*=\s*['"]☰['"]/.test(page), '☰ timeline button replaced by 过目 fab');

// Hover stability: no auto-open from bootRail; shared rail+tip leave zone; soft silent paint.
assert.ok(
  !/autoCatalogShown/.test(page),
  'bootRail must not auto-open catalog without hover',
);
assert.ok(
  /Paint dots only|never auto-open catalog/i.test(page),
  'bootRail documents no auto catalog open',
);
assert.ok(
  !/live\?\.id === 'dsh' && opts\.silent[\s\S]{0,120}showCatalogPeek/.test(page),
  'dsh silent boot must not force-open catalog preview',
);
assert.ok(
  /Silent boot paints rail dots only|catalog preview opens on rail hover/i.test(page),
  'openTimeline documents hover-only catalog preview',
);
assert.ok(page.includes('pointerInRailOrTip(e.relatedTarget)'), 'leave uses combined rail+tip zone');
assert.ok(page.includes('focusCatalogPeek(index)'), 'click switch refocuses open catalog');
assert.ok(
  /silent && railRows\.length > 0/.test(page),
  'silent empty paintRail keeps last good rail',
);
assert.ok(
  /tipWasOpen/.test(page) && /focusCatalogPeek\(idx\)/.test(page),
  'soft paintRail preserves open catalog',
);

assert.ok(fab.includes("data-act=\"ask\"") || fab.includes("'ask'"), 'page fab menu has 提问');
assert.ok(fab.includes('width:40px') || fab.includes('width: 40px'), 'page fab is 40px');
assert.ok(/EDGE\s*=\s*2/.test(fab), 'page fab snaps closer to edge');
assert.ok(fab.includes('configure') || fab.includes('tpl_new'), 'page fab has + / tpl_new entry');
assert.ok(fab.includes("configure: '+'"), 'customize label is +');
assert.ok(fab.includes('lookon_fab_shortcuts'), 'page fab reads shortcuts pref');
assert.ok(fab.includes('ask_submit') || fab.includes('showFloatAsk'), 'ask opens float composer');
assert.match(bg, /action === 'ask'/);
assert.match(bg, /action === 'ask_submit'/);
assert.match(bg, /action === 'configure'|action === 'tpl_new'/);
assert.match(bg, /action === 'list_prompts'/);
assert.match(bg, /action === 'prompt'/);

function firstSentence(text, max = 72) {
  const raw = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  const cut = raw.search(/[。！？.!?\n]/);
  if (cut >= 0 && cut < max) {
    return raw.slice(0, cut + (/[。！？.!?]/.test(raw[cut]) ? 1 : 0));
  }
  if (raw.length <= max) return raw;
  return `${raw.slice(0, max).replace(/\s+$/, '')}…`;
}

assert.equal(firstSentence('Hello world. More text here.'), 'Hello world.');
assert.equal(firstSentence('Short'), 'Short');
const long = 'x'.repeat(90);
assert.equal(firstSentence(long), `${'x'.repeat(72)}…`);

console.log('saved catalog peek: ok');
