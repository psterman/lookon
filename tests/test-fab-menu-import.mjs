/** FAB menu: no breathe ring, iOS-style light menu, import_tpl via shortcuts pool. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const fab = readFileSync(join(dir, 'src/page/page-fab.js'), 'utf8');
const saved = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');
const bg = readFileSync(join(dir, 'background.js'), 'utf8');
const side = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const core = readFileSync(join(dir, 'src/page/page-tools-core.js'), 'utf8');

assert.doesNotMatch(fab, /lookon-fab-breathe|fab-ring/);
assert.doesNotMatch(fab, /\.fab::after|fab::after/);
assert.doesNotMatch(saved, /lookon-fab-breathe|\.fab::after/);
assert.doesNotMatch(html, /@keyframes fab-ring|fab-orbit::after/);
assert.match(fab, /data-tip|menu-hide button\.is-icon\[data-tip\]::after/);
assert.match(fab, /rgba\(247,249,247/);
assert.match(saved, /rgba\(247,249,247/);

assert.doesNotMatch(fab, /prefers-color-scheme:light/);
assert.match(fab, /lookon_appearance/);
assert.match(fab, /wrap\.is-light \.menu/);
assert.match(fab, /rgba\(255,255,255,\.82\)|backdrop-filter:blur/);
assert.doesNotMatch(fab, /#f0fdf4|#dcfce7|#bbf7d0/);
assert.match(fab, /is-import/);
assert.match(fab, /data-act',\s*'import_tpl'/);
assert.match(fab, /importTpl:\s*'导入模板'/);
assert.match(fab, /import_tpl:\s*1/);
assert.match(fab, /action:\s*'configure'/);
assert.doesNotMatch(fab, /configure'\)[\s\S]{0,80}tpl_new/);

assert.match(saved, /:host\(\.is-fab-light\)\s*\.fab-menu/);
assert.match(saved, /syncFabAppearance/);
assert.match(saved, /import_tpl/);
assert.match(saved, /is-import/);
assert.match(saved, /runtimeFab\('configure'\)/);
assert.doesNotMatch(saved, /全部会话|管理全部|fab-sep/);
assert.doesNotMatch(saved, /dsh' && !menuActs\.includes\('timeline'\)/);
assert.doesNotMatch(saved, /#f0fdf4|#dcfce7/);
assert.match(saved, /lookon_fab_pos/);
assert.match(saved, /wireSavedFabDrag|applySavedFabPos/);
assert.match(saved, /backdrop-filter:\s*blur\(20px\)/);

assert.match(core, /'import_tpl'/);
assert.match(bg, /action === 'import_tpl'/);
assert.match(bg, /lookon_fab_open_import/);
assert.match(bg, /action === 'configure'/);
assert.match(bg, /lookon_fab_open_settings/);
assert.match(side, /openFabTplImportFromFab/);
assert.match(side, /maybeOpenFabTplImport/);
assert.match(side, /moveFabShortcut|bindFabShortcutChipDrag/);
assert.match(side, /openFabShortcutSettings/);
assert.match(html, /class="is-import"[^>]*data-i18n="fabTplImport"/);
assert.match(html, /html\[data-theme="light"\] \.pfab-menu \{\s*background: #fff/);
assert.doesNotMatch(
  html,
  /html\[data-theme="light"\] \.pfab-menu \{[^}]*#f0fdf4/,
);
assert.doesNotMatch(
  html,
  /html\[data-theme="light"\] \.pfab-menu span \{[^}]*#dcfce7/,
);

console.log('test-fab-menu-import: ok');
