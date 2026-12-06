/** node tests/test-saved-favorites-ui.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'sidepanel.html'), 'utf8');
const css = readFileSync(join(root, 'src/saved/saved-panel.css'), 'utf8');
const panel = readFileSync(join(root, 'src/saved/saved-panel.js'), 'utf8');
const page = readFileSync(join(root, 'src/saved/saved-page.js'), 'utf8');

assert.match(html, /id="savedTitle">收藏</);
assert.match(html, /id="savedTabs"/);
assert.match(html, /class="saved-body"/);
assert.match(html, /id="btnSavedSince"/);
assert.match(html, /id="savedDatePop"/);
assert.match(html, /id="savedDateFrom"/);
assert.match(html, /id="savedDateTo"/);
assert.match(html, /id="savedExportPop"/);
assert.match(html, /name="savedExportFmt" value="txt"/);
assert.match(panel, /formatExportTxt/);
assert.doesNotMatch(html, /id="savedScope"/);
assert.doesNotMatch(html, /id="savedPrivacy"/);
assert.doesNotMatch(html, /id="savedPlatform"/);
assert.doesNotMatch(html, /saved-tools|btnSavedEnable|btnSavedExportMd|btnSavedRestoreMirror/);

assert.match(css, /#sheetSaved\s*\{[^}]*align-items:\s*stretch/s);
assert.match(css, /\.saved-tabs/);
assert.match(css, /\.saved-tabs\[hidden\]/);
assert.match(css, /\.saved-cal-btn/);
assert.match(css, /\.saved-export-pop/);
assert.match(panel, /viewMode !== 'bookmarks'/);
assert.match(panel, /Bookmarks-only rail|never paint both/i);

assert.match(panel, /paintTabs/);
assert.match(panel, /presentPlatforms/);
assert.match(panel, /Only agents that already have bookmarks/);
assert.doesNotMatch(panel, /Always show web-adapter platforms/);
assert.match(panel, /resolvePlatform/);
assert.match(panel, /openExportPop/);
assert.match(panel, /showSaveFilePicker/);
assert.match(panel, /paintFolderRow/);
assert.match(panel, /paintFolderStage/);
assert.match(panel, /leaveFolder/);
assert.match(panel, /recordWhen/);
assert.match(panel, /bindAutoScrollbar/);
assert.match(panel, /moveRecords/);
assert.match(panel, /providerIconHtml\('(kimi|yuanbao)'\)|PROVIDER_ICON_FILE/);
assert.match(panel, /paintFolderStage|paintFolderRow/);
assert.doesNotMatch(panel, /primary \? 'saved-jump'/);
assert.match(css, /\.saved-card-when/);
assert.match(css, /\.saved-card-row/);
assert.match(css, /\.saved-card-agent/);
assert.match(panel, /Always exactly 2 lines|saved-card-row is-title/);
assert.match(panel, /saved-card-agent/);
assert.match(panel, /openBookmarkId = record\.id/);
assert.match(panel, /function paintBookmarkDetail/);
assert.match(panel, /saved-bookmark-detail/);
assert.match(css, /\.saved-bookmark-detail/);
assert.doesNotMatch(
  panel.match(/function paintRecordCard[\s\S]*?function mkEntryActBtn/)?.[0] || '',
  /saved-card-body|appendFoldableBlock|appendClosedDetail/,
);
assert.doesNotMatch(
  panel.match(/function paintRecordCard[\s\S]*?function paintBookmarkRail/)?.[0] || '',
  /faceBar\.append\(toggle\)|mkBtn\('saved-toggle'/,
);
assert.match(css, /\.is-folder-open|#sheetSaved\.is-folder-open|\.saved-folder/);
assert.match(html, /id="savedResults"[^>]*saved-scroll|class="sheet-list saved-scroll"/);
assert.match(panel, /bindAutoScrollbar\(document\.getElementById\('savedResults'\)\)/);
assert.match(html, /html\[data-theme="light"\][^{]*\{[^}]*color-scheme:\s*light/s);
assert.match(css, /saved-date-input[^{]*\{[^}]*color-scheme:\s*light/s);

assert.doesNotMatch(page, /tip-save-all/);
assert.doesNotMatch(page, /type: 'saved:saveBatch'/);
assert.match(page, /Per-reply bookmarks only/);
assert.match(page, /function wireRecord/);
assert.match(page, /resolveLiveCandidate\(c\)/);
assert.match(page, /tip-side, \.tip-head, \.tip-catalog/);
assert.match(html, /id="btnSavedModeBookmarks"[^>]*>收藏</);
assert.match(page, /cmdSummarize|总结/);
assert.doesNotMatch(page, /tip-tabs|tip-commands/);
assert.match(page, /runtimeFab\('summarize'\)/);
assert.match(page, /runtimeFab\('translate'\)/);
assert.match(page, /runtimeFab\('screenshot'\)/);
assert.match(page, /runtimeFab\('ask'\)/);
assert.match(panel, /if \(!id\) \{\s*openFolderId = null;\s*openBookmarkId = null;/);
assert.match(panel, /PANEL_CACHE_KEY|lookon_saved_panel_cache_v1/);
assert.match(panel, /hydrateFromCache/);
assert.match(panel, /schedulePanelSync/);
assert.match(panel, /persistPanelCache/);
assert.match(panel, /refresh\(\{ soft: true \}\)/);
assert.match(panel, /memoryListFingerprint|bookmarkListFingerprint/);
assert.match(panel, /document\.getElementById\('savedSearch'\)\?\.focus\(\)/);
assert.match(panel, /schedulePanelSync\(\{ focusBookmarkId: id/);
const i18n = readFileSync(join(root, 'src/saved/saved-i18n.js'), 'utf8');
assert.match(i18n, /'memoryBookmarks'/);
assert.match(i18n, /'dateFilter'/);
assert.match(i18n, /暂无收藏/);
assert.match(i18n, /只收藏这一条回复/);

console.log('saved favorites ui: chrome + folders + catalog markers passed');
