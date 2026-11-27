/** Fab onboard sheet + manifest loadability. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const js = readFileSync(join(dir, 'sidepanel.js'), 'utf8');
const i18n = readFileSync(join(dir, 'i18n.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

assert.equal(manifest.version, '0.10.95');
assert.equal(manifest.name, '过目');
assert.ok(!/\uFFFD/.test(JSON.stringify(manifest)));

assert.match(html, /id="sheetFabOnboard"/);
assert.match(html, /id="sheetWelcome"/);
assert.match(html, /id="btnFabOnboardEnable"/);
assert.match(html, /id="fabOnboardDemo"/);
assert.match(html, /id="pageFabDemo"/);
assert.match(html, /pfab-stage/);
assert.match(html, /data-fab-demo-view="catalog"/);
assert.match(html, /data-fab-demo-view="commands"/);
assert.doesNotMatch(html, /data-fab-demo-tab/);
assert.doesNotMatch(html, /fabOnboardGuides/);
assert.match(html, /fab-catalog-stage/);
assert.doesNotMatch(html, /fab-catalog-tip/);
assert.doesNotMatch(html, /fab-tip-row/);
assert.match(html, /data-fab-rail/);
assert.match(html, /fab-rail/);
assert.match(html, /fabOnboardLg/);
assert.match(html, /总结此页/);
assert.match(js, /focusTurn/);
assert.match(js, /runCatalogCycle/);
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
console.log('test-fab-onboard: ok');
