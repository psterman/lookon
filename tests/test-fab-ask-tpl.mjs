/** FAB float-ask, + → configure/settings, template list de-carded. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const fab = readFileSync(join(dir, 'src/page/page-fab.js'), 'utf8');
const bg = readFileSync(join(dir, 'background.js'), 'utf8');
const side = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const saved = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');

assert.match(fab, /configure:\s*'\+'/);
assert.match(fab, /showFloatAsk/);
assert.match(fab, /ask_submit/);
assert.match(fab, /float-ask/);
assert.match(fab, /action:\s*'configure'/);

assert.match(bg, /action === 'ask_submit'/);
assert.match(bg, /lookon_fab_open_settings/);
assert.match(bg, /action === 'configure'/);
assert.match(bg, /lookon_fab_open_tpl_new/);
assert.match(bg, /action === 'tpl_new'/);
assert.doesNotMatch(
  bg.match(/if \(action === 'ask'\)[\s\S]*?(?=\n  if \(action ===)/)?.[0] || '',
  /draft:\s*true/,
  'bare ask must not open a draft pending anymore',
);

assert.match(side, /lookon_fab_open_settings/);
assert.match(side, /openFabShortcutSettings/);
assert.match(side, /lookon_fab_open_tpl_new/);
assert.match(side, /openFabTplNew/);
assert.match(side, /maybeOpenFabTplNew/);
assert.match(side, /await maybeOpenFabTplNew\(\)/);
assert.match(side, /openTplEditor\(''\)/);
assert.match(side, /quoteTitle/);
assert.match(side, /TPL_TAGS_KEY/);
assert.match(side, /lookon_tpl_tags/);
assert.match(side, /tpl-row\.is-open|classList\.toggle\('is-open'/);

assert.match(html, /id="tplTagBar"/);
assert.match(html, /id="tplTagSelect"/);
assert.match(html, /id="fabTplImport"/);
assert.match(html, /id="fabShortcutPoolOff"/);
assert.doesNotMatch(html, /id="prefTplMenu"/);
assert.doesNotMatch(
  html.match(/data-pref-page="tpl"[\s\S]*?(?=<div class="pref-page"|<\/div>\s*<nav)/)?.[0] || '',
  /<details[\s\S]*tplMenu/,
  'tpl page must not wrap content in a duplicate details card',
);
assert.match(html, /\.tpl-row\s*\{[^}]*border-bottom:\s*1px solid/);
assert.doesNotMatch(
  html.match(/\.tpl-row\s*\{[^}]+\}/)?.[0] || '',
  /border:\s*1px solid var\(--line\);\s*border-radius:\s*10px/,
  'tpl-row must not keep card border+radius chrome',
);
assert.match(html, /\.tpl-row\.is-open \.acts/);

assert.match(saved, /ask_submit/);
assert.match(saved, /showFabFloatAsk/);
assert.match(saved, /runtimeFab\('configure'\)/);
assert.match(saved, /return '\+'/);
assert.match(saved, /tip-detail/);
assert.match(saved, /tip-side/);
assert.match(saved, /paintDetail/);
assert.match(saved, /width: min\(760px/);

console.log('test-fab-ask-tpl: ok');