import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  REOPEN_AUTO_MS,
  REOPEN_COMMON_PAGES,
  normalizeReopenPage,
  reopenMode,
  scrollMode,
  streamFxMode,
  autoQuoteEnabled,
  shouldRestoreSession,
  isNearBottom,
  normalizeSessionMsgs,
  msgFontMode,
  msgFontPx,
  appearanceMode,
  normalizeTplLayout,
  TPL_SIDEBAR_MAX,
  normalizeMaxOutTokens,
  nextMaxOutTokens,
  formatMaxOutLabel,
  MAX_OUT_TOKENS_DEFAULT,
} from '../src/shared/chat-prefs-core.js';
import { ttsRateValue } from '../src/shared/tts-core.js';

assert.equal(reopenMode('always'), 'always');
assert.equal(reopenMode('new'), 'new');
assert.equal(reopenMode(''), 'auto');
// Default home includes 记忆会话 (saved) next to 会话库管理 (memory).
{
  const ids = REOPEN_COMMON_PAGES.map((p) => p.id);
  assert.ok(ids.includes('saved'));
  assert.ok(ids.includes('memory'));
  assert.ok(ids.indexOf('saved') < ids.indexOf('memory'));
  assert.equal(normalizeReopenPage('saved').id, 'saved');
  assert.equal(normalizeReopenPage('memory').id, 'memory');
}
assert.match(
  fs.readFileSync(new URL('../src/i18n/i18n.js', import.meta.url), 'utf8'),
  /reopenPageSaved:\s*'记忆会话'/,
);
assert.match(
  fs.readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8'),
  /setViewMode\('memory'\)/,
);
assert.equal(scrollMode('follow'), 'follow');
assert.equal(scrollMode(''), 'pause');
assert.equal(streamFxMode('plain'), 'plain');
assert.equal(streamFxMode(''), 'classic');
assert.equal(autoQuoteEnabled(true), true);
assert.equal(autoQuoteEnabled(false), false);

const now = 1_000_000;
assert.equal(shouldRestoreSession(now - 60_000, now, 'auto'), true);
assert.equal(shouldRestoreSession(now - REOPEN_AUTO_MS - 1, now, 'auto'), false);
assert.equal(shouldRestoreSession(now - REOPEN_AUTO_MS - 1, now, 'always'), true);
assert.equal(shouldRestoreSession(now, now, 'new'), false);
assert.equal(shouldRestoreSession(0, now, 'auto'), false);

assert.equal(isNearBottom({ scrollTop: 900, scrollHeight: 1000, clientHeight: 100 }, 80), true);
assert.equal(isNearBottom({ scrollTop: 0, scrollHeight: 1000, clientHeight: 100 }, 80), false);

assert.equal(normalizeSessionMsgs(null).length, 0);
{
  const msgs = normalizeSessionMsgs({
    at: 1_700_000_000_000,
    msgs: [
      { role: 'user', text: 'hi', at: 1_700_000_000_100 },
      { role: 'sys', text: 'x' },
      { role: 'assistant', text: 'yo', at: 1_700_000_000_200 },
    ],
  });
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].role, 'user');
  assert.equal(msgs[0].text, 'hi');
  assert.equal(msgs[0].at, 1_700_000_000_100);
  assert.equal(msgs[1].role, 'assistant');
  assert.equal(msgs[1].text, 'yo');
  assert.equal(msgs[1].at, 1_700_000_000_200);
}
{
  const msgs = normalizeSessionMsgs({
    at: 1_700_000_000_000,
    msgs: [{ role: 'user', text: '效果怎么样?', quote: '【问】x\n\n【答】y', at: 1 }],
  });
  assert.equal(msgs[0].quote, '【问】x\n\n【答】y');
}

assert.equal(msgFontMode('lg'), 'lg');
assert.equal(msgFontMode(''), 'md');
assert.equal(msgFontPx('sm'), 13);
assert.equal(msgFontPx('xl'), 19);
assert.equal(appearanceMode('dark'), 'dark');
assert.equal(appearanceMode(''), 'light');
assert.equal(appearanceMode('weird'), 'light');
assert.equal(ttsRateValue(1.25), 1.3);
assert.equal(ttsRateValue(0.2), 0.5);
assert.equal(ttsRateValue(9), 2);
assert.equal(ttsRateValue(undefined), 1);
assert.equal(MAX_OUT_TOKENS_DEFAULT, 8192);
assert.equal(normalizeMaxOutTokens(undefined), MAX_OUT_TOKENS_DEFAULT);
assert.equal(normalizeMaxOutTokens(4096), 4096);
assert.equal(normalizeMaxOutTokens(999), MAX_OUT_TOKENS_DEFAULT);
assert.equal(nextMaxOutTokens(1024), 2048);
assert.equal(nextMaxOutTokens(8192), 16384);
assert.equal(nextMaxOutTokens(32768), 32768);
assert.equal(formatMaxOutLabel(4096), '4K');
assert.equal(formatMaxOutLabel(8192), '8K');
assert.equal(formatMaxOutLabel(16384), '16K');

const ids = ['a', 'b', 'c', 'd', 'e'];
const def = normalizeTplLayout(null, ids);
assert.equal(def.filter((x) => x.pinned).length, TPL_SIDEBAR_MAX);
assert.deepEqual(
  def.map((x) => x.id),
  ids
);
const capped = normalizeTplLayout(
  [
    { id: 'a', pinned: true },
    { id: 'b', pinned: true },
    { id: 'c', pinned: true },
    { id: 'd', pinned: true },
    { id: 'e', pinned: true },
    { id: 'f', pinned: true },
  ],
  [...ids, 'f']
);
assert.equal(capped.filter((x) => x.pinned).length, TPL_SIDEBAR_MAX);
assert.ok(capped.some((x) => x.id === 'f' && !x.pinned));

{
  const html = fs.readFileSync(new URL('../sidepanel.html', import.meta.url), 'utf8');
  // stream caret must be a real glyph (was broken: content: ';)
  assert.match(html, /\.msg\.is-streaming::after\s*\{[^}]*content:\s*'[^']+'/s);
  assert.match(html, /stream-fx-type/);
  assert.match(html, /id="autoQuoteDemo"[\s\S]*aq-demo-panel/);
  assert.match(html, /id="newPageDemo"[\s\S]*np-demo-urlbar[\s\S]*np-demo-panel[\s\S]*np-demo-tip/);
  // New-page demo brand mark is the real Lookon SVG (not a CSS green disc).
  assert.match(html, /class="np-demo-logo"[\s\S]*?<svg[\s\S]*?#22c55e[\s\S]*?<\/svg>/);
  // Appearance picks: distinct sun / moon icons (not text-only).
  assert.match(html, /class="appearance-pick"[\s\S]*data-appearance="light"[\s\S]*ap-ico/);
  assert.match(html, /class="appearance-pick"[\s\S]*data-appearance="dark"[\s\S]*ap-ico/);
  // Reading-boost cards: demos with step captions, cursor, result strip, loop ctrl.
  assert.match(html, /data-boost-demo="follow"[\s\S]*boost-demo-cap[\s\S]*boostDemoFollowCap1/);
  assert.match(html, /data-boost-demo="follow"[\s\S]*bd-cursor[\s\S]*boostDemoFollowResult/);
  assert.match(html, /data-boost-demo="jina"[\s\S]*boostDemoJinaCap2[\s\S]*boostDemoJinaResult/);
  assert.match(html, /data-boost-demo="bgtab"[\s\S]*boostDemoBgCap3[\s\S]*boostDemoBgResult/);
  assert.match(html, /data-boost-demo="failover"[\s\S]*boostDemoFailCap3[\s\S]*boostDemoFailResult/);
  assert.match(html, /bd-tag is-hi|class="bd-tag is-hi"/);
  assert.match(html, /class="bd-cursor"/);
  assert.match(html, /class="bd-result"/);
  {
    const js = fs.readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8');
    assert.match(js, /const boostDemoCtrl/);
    assert.match(js, /prefsPage === 'boost'\) boostDemoCtrl\.start/);
    assert.doesNotMatch(js, /function playBoostDemosOnce/);
  }
  // page tip card: opaque theme fill (demo + live), never hardcode dark green
  assert.match(html, /\.page-tip\s*\{[^}]*background:\s*var\(--card\)/s);
  assert.match(html, /\.np-demo-tip\s*\{[^}]*background:\s*var\(--card\)/s);
  assert.doesNotMatch(html, /\.page-tip\s*\{[^}]*background:\s*#294536/s);
  // fab + selbar are rail pages under AI catalog, not buried in page
  const rail = html.match(/id="prefsRail"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.match(rail, /data-pref-page="catalog"/);
  assert.match(rail, /data-pref-page="fab"/);
  assert.match(rail, /data-pref-page="selbar"/);
  assert.ok(rail.indexOf('data-pref-page="catalog"') < rail.indexOf('data-pref-page="fab"'));
  assert.ok(rail.indexOf('data-pref-page="fab"') < rail.indexOf('data-pref-page="selbar"'));
  // 数据统计 sits directly under 管理 AI.
  assert.ok(rail.indexOf('data-pref-page="memory"') < rail.indexOf('data-pref-page="page"'));
  assert.ok(rail.indexOf('data-pref-page="page"') < rail.indexOf('data-pref-page="boost"'));
  // Chat owns page-interaction demos; former page slot is data stats.
  const chatSec = html.match(/data-pref-page="chat"[\s\S]*?(?=<div class="pref-page")/)?.[0] || '';
  assert.match(chatSec, /id="newPageActionPrefs"/);
  assert.match(chatSec, /id="newPageDemo"/);
  assert.match(chatSec, /id="autoQuoteDemo"/);
  const pageSec = html.match(/data-pref-page="page"[\s\S]*?(?=<div class="pref-page"|$)/)?.[0] || '';
  assert.match(pageSec, /id="prefsMemoryStats"/);
  assert.match(pageSec, /id="btnMemoryClearAll"/);
  assert.doesNotMatch(pageSec, /id="newPageDemo"|id="newPageActionPrefs"/);
  assert.doesNotMatch(pageSec, /id="pageFabDemo"|id="selBarDemo"|id="chkPageFab"|id="chkSelectionBar"/);
  const memorySec = html.match(/data-pref-page="memory"[\s\S]*?(?=<div class="pref-page")/)?.[0] || '';
  assert.match(memorySec, /id="prefsMemoryHub"/);
  assert.match(memorySec, /id="savedManageStatus"/);
  assert.doesNotMatch(memorySec, /id="prefsMemoryStats"|id="btnMemoryClearAll"/);
}

console.log('lookon chat-prefs: ok');
