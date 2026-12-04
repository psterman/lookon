/** Fab onboard sheet + manifest loadability. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const js = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const i18n = readFileSync(join(dir, 'src/i18n/i18n.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

assert.match(String(manifest.version || ''), /^\d+\.\d+\.\d+/);
assert.match(String(manifest.name || ''), /过目|__MSG_extName__/);
assert.ok(!/\uFFFD/.test(JSON.stringify(manifest)));

assert.match(html, /id="sheetFabOnboard"/);
assert.match(html, /id="sheetWelcome"/);
assert.match(html, /id="btnFabOnboardEnable"/);
assert.match(html, /id="fabOnboardDemo"/);
assert.match(html, /id="pageFabDemo"/);
assert.match(html, /pfab-stage/);
assert.match(html, /data-fab-demo-view="catalog"/);
assert.match(html, /data-fab-demo-view="commands"/);
assert.match(html, /id="fabOnboardHd"/);
assert.match(html, /id="fabOnboardNote"/);
assert.match(html, /id="fabOnboardPages"/);
assert.match(html, /data-fab-page="commands"/);
assert.match(html, /data-fab-page="catalog"/);
assert.doesNotMatch(html, /data-fab-demo-tab/);
assert.doesNotMatch(html, /fabOnboardGuides/);
assert.match(html, /fab-catalog-stage/);
assert.match(html, /fab-catalog-peek/);
assert.match(html, /data-fab-catalog-peek/);
assert.match(html, /data-fab-catalog-cursor/);
assert.doesNotMatch(html, /fab-tip-row/);
assert.match(html, /data-fab-rail/);
assert.match(html, /fab-rail/);
assert.match(html, /fabOnboardLg/);
assert.match(html, /总结此页/);
// 两屏分开展示：悬浮球画面在前，AI目录在后
const commandsAt = html.indexOf('data-fab-demo-view="commands"');
const catalogAt = html.indexOf('data-fab-demo-view="catalog"');
assert.ok(commandsAt > 0 && catalogAt > commandsAt, 'commands screen before catalog screen');
assert.match(js, /focusTurn/);
assert.match(js, /runCatalogCycle/);
assert.match(js, /paintPeek/);
assert.match(js, /placeCursorOnRail/);
assert.match(js, /withPeek/);
assert.match(js, /paintSheetCopy/);
assert.match(js, /fabOnboardCatalogTitle/);
assert.match(js, /画面 1：悬浮球/);
assert.match(js, /画面 2：AI/);
assert.equal((html.match(/\uFFFD/g) || []).length, 0);
assert.doesNotMatch(html, /<\/\s/, 'malformed closing tag can swallow the onboarding DOM');
assert.match(html, /id="log"/);
assert.match(html, /id="historyList"/);

const textareaOpenTags = html.match(/<textarea\b[^>]*>/g) || [];
assert.equal(textareaOpenTags.length, (html.match(/<\/textarea>/g) || []).length);
for (const tag of textareaOpenTags) {
  assert.equal((tag.match(/"/g) || []).length % 2, 0, `unbalanced textarea attribute: ${tag}`);
}
assert.ok(
  html.indexOf('<script type="module" src="sidepanel.js') > html.lastIndexOf('</textarea>'),
  'sidepanel entry must not be swallowed by a textarea',
);

assert.match(js, /FAB_ONBOARD_KEY/);
assert.match(js, /maybeOfferFabOnboard/);
assert.match(js, /btnFabOnboardEnable/);
assert.match(js, /finishFabOnboard/);
assert.match(js, /bootFabOnboardDemo/);
assert.match(js, /await maybeOfferFabOnboard\(\)/);
assert.match(js, /if \(sheetWelcome\) openSheet\(sheetWelcome\)/);
assert.doesNotMatch(
  js.match(/async function maybeShowWelcome[\s\S]*?\n}/)?.[0] || '',
  /active\s*&&\s*active\.ready/,
  'a default-ready channel must not skip first-install onboarding',
);
assert.match(js, /首次安装必须先出启动引导页/);

for (const k of [
  'fabOnboardTitle',
  'fabOnboardHint',
  'fabOnboardCatalogTitle',
  'fabOnboardCatalogHint',
  'fabOnboardFabDemoTitle',
  'fabOnboardFabDemoBody',
  'fabOnboardCatalogDemoTitle',
  'fabOnboardCatalogDemoBody',
  'fabOnboardEnable',
  'fabOnboardFoot',
]) {
  assert.match(i18n, new RegExp(k + ':'));
}

assert.match(js, /async function bootUi/);
assert.match(js, /send_timeout/);
assert.match(js, /function bindClick/);
assert.match(js, /__lookonSidepanelBoot/);
assert.match(js, /async function bootUi/);
// Prefer early ready before slow paintStatus so boot banner does not false-alarm.
assert.match(js, /Mark ready as soon as prefs|earlyBanner/);
assert.match(js, /__lookonSidepanelBoot = 'ready'/);
assert.match(readFileSync(join(dir, 'src/ui/sidepanel-boot.js'), 'utf8'), /4500/);
console.log('test-fab-onboard: ok');
