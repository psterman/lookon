/** node extensions/lookon/test-saved-favorites-ui.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(root, 'sidepanel.html'), 'utf8');
const css = readFileSync(join(root, 'saved-panel.css'), 'utf8');
const panel = readFileSync(join(root, 'saved-panel.js'), 'utf8');
const page = readFileSync(join(root, 'saved-page.js'), 'utf8');

assert.match(html, /id="savedTitle">收藏</);
assert.match(html, /id="savedTabs"/);
assert.match(html, /class="saved-body"/);
assert.match(html, /id="btnSavedSince"/);
assert.match(html, /id="savedExportPop"/);
assert.doesNotMatch(html, /id="savedScope"/);
assert.doesNotMatch(html, /id="savedPrivacy"/);
assert.doesNotMatch(html, /id="savedPlatform"/);
assert.doesNotMatch(html, /saved-tools|btnSavedEnable|btnSavedExportMd|btnSavedRestoreMirror/);

assert.match(css, /#sheetSaved\s*\{[^}]*align-items:\s*stretch/s);
assert.match(css, /\.saved-tabs/);
assert.match(css, /\.saved-cal-btn/);
assert.match(css, /\.saved-export-pop/);

assert.match(panel, /paintTabs/);
assert.match(panel, /presentPlatforms/);
assert.match(panel, /resolvePlatform/);
assert.match(panel, /openExportPop/);
assert.match(panel, /showSaveFilePicker/);
assert.match(panel, /paintFolderRow/);
assert.match(panel, /paintFolderChrome/);
assert.match(panel, /leaveFolder/);
assert.match(panel, /recordWhen/);
assert.match(panel, /bindAutoScrollbar/);
assert.match(panel, /moveRecords/);
assert.match(panel, /SVG\.(kimi|yuanbao)/);
assert.match(panel, /className = 'ghost ' \+ cls/);
assert.doesNotMatch(panel, /primary \? 'saved-jump'/);
assert.match(css, /\.saved-card-when/);
assert.match(css, /\.saved-folder\.is-open/);
assert.match(html, /id="savedResults"[^>]*scroll-auto|scroll-auto[^>]*id="savedResults"/);
assert.match(html, /html\[data-theme="light"\][^{]*\{[^}]*color-scheme:\s*light/s);
assert.match(css, /saved-since-input[^{]*\{[^}]*color-scheme:\s*light/s);

assert.match(page, /tip-save-all/);
assert.match(page, /saved:saveBatch/);
assert.match(page, /function wireRecord/);
assert.match(page, /resolveLiveCandidate\(c\)/);
assert.match(page, /tip-side, \.tip-head, \.tip-save-all/);
assert.match(page, /cmdSummarize|总结/);
assert.doesNotMatch(page, /tip-tabs|tip-commands/);
assert.match(page, /runtimeFab\('summarize'\)/);
assert.match(page, /runtimeFab\('translate'\)/);
assert.match(page, /runtimeFab\('screenshot'\)/);
assert.match(page, /runtimeFab\('ask'\)/);
assert.match(panel, /if \(!id\) openFolderId = null/);

console.log('saved favorites ui: chrome + folders + catalog markers passed');
