/** FAB menu: no breathe ring, neutral light menu, top import-tpl button. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const fab = readFileSync(join(dir, 'page-fab.js'), 'utf8');
const saved = readFileSync(join(dir, 'saved-page.js'), 'utf8');
const bg = readFileSync(join(dir, 'background.js'), 'utf8');
const side = readFileSync(join(dir, 'sidepanel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');

assert.doesNotMatch(fab, /lookon-fab-breathe|fab-ring|::after/);
assert.doesNotMatch(saved, /lookon-fab-breathe|\.fab::after/);
assert.doesNotMatch(html, /@keyframes fab-ring|fab-orbit::after/);

assert.doesNotMatch(fab, /prefers-color-scheme:light/);
assert.match(fab, /lookon_appearance/);
assert.match(fab, /wrap\.is-light \.menu/);
assert.match(fab, /background:#fff/);
assert.doesNotMatch(fab, /#f0fdf4|#dcfce7|#bbf7d0/);
assert.match(fab, /is-import/);
assert.match(fab, /data-act',\s*'import_tpl'/);
assert.match(fab, /importTpl:\s*'导入模板'/);

assert.match(saved, /:host\(\.is-fab-light\)\s*\.fab-menu/);
assert.match(saved, /syncFabAppearance/);
assert.match(saved, /cls:\s*'is-import'/);
assert.match(saved, /import_tpl/);
assert.doesNotMatch(saved, /#f0fdf4|#dcfce7/);

assert.match(bg, /action === 'import_tpl'/);
assert.match(bg, /lookon_fab_open_import/);
assert.match(side, /openFabTplImportFromFab/);
assert.match(side, /maybeOpenFabTplImport/);
assert.match(html, /class="is-import"[^>]*data-i18n="fabTplImport"/);
assert.match(html, /html\[data-theme="light"\] \.pfab-menu \{\s*background: #fff/);
assert.doesNotMatch(
  html,
  /html\[data-theme="light"\] \.pfab-menu \{[^}]*#f0fdf4/
);
assert.doesNotMatch(
  html,
  /html\[data-theme="light"\] \.pfab-menu span \{[^}]*#dcfce7/
);

console.log('test-fab-menu-import: ok');
