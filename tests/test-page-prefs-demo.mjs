/** Prefs page demos: L→R selection sweep + fab click/menu/snap (no copy). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const js = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');

assert.match(html, /id="selBarDemo"/);
assert.match(html, /sel-demo-hi-wrap/);
assert.match(html, /sel-demo-hi-fill/);
assert.match(html, /sel-demo-cursor/);
assert.match(html, /@keyframes sel-demo-sweep/);
assert.match(html, /@keyframes sel-demo-cursor/);

assert.match(html, /id="pageFabDemo"/);
assert.match(html, /pageFabLg/);
assert.match(html, /pfab-stage/);
assert.match(html, /pfab-menu/);
assert.match(html, /data-pfab-unit/);
assert.match(html, /data-pfab-cursor/);
assert.doesNotMatch(html, /data-i18n="pageFabDemoTitle"/);
assert.doesNotMatch(html, /data-i18n="pageFabDemoHint"/);

const fabPrefs = html.match(
  /id="pageFabDemo"[\s\S]*?(?=<div class="sel-layout-block" id="fabShortcutBlock")/,
);
assert.ok(fabPrefs, 'pageFabDemo block missing');
assert.doesNotMatch(fabPrefs[0], /data-fab-demo-view="catalog"/);
assert.doesNotMatch(fabPrefs[0], /fab-catalog-stage/);
assert.doesNotMatch(fabPrefs[0], /data-fab-rail/);
assert.doesNotMatch(fabPrefs[0], /fab-demo-copy/);
assert.match(fabPrefs[0], /pfab-menu/);
assert.match(html, /\.pfab-menu\s*\{[\s\S]*?background:\s*rgba\(24,29,24/);

assert.match(js, /selBarDemoCtrl/);
assert.match(js, /pageFabDemoCtrl/);
assert.match(js, /boostDemoCtrl/);
assert.match(js, /syncPagePrefsDemos/);
assert.match(js, /prefsPage === 'boost'\) boostDemoCtrl\.start/);
assert.match(js, /setEdge/);
assert.match(js, /placeCursorOn/);
assert.doesNotMatch(js, /playSelBarDemoOnce/);
assert.doesNotMatch(js, /playBoostDemosOnce/);

const toggle = js.match(
  /chkSelectionBar\.addEventListener\('change'[\s\S]*?\n\}\);/,
);
assert.ok(toggle, 'selection bar toggle missing');
assert.doesNotMatch(toggle[0], /if \(selectionBarOn\)/);
assert.match(toggle[0], /selBarDemoCtrl\.stop/);

console.log('test-page-prefs-demo: ok');
