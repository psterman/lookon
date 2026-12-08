/** node tests/test-saved-date-filter.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'sidepanel.html'), 'utf8');
const css = readFileSync(join(root, 'src/saved/saved-panel.css'), 'utf8');
const panel = readFileSync(join(root, 'src/saved/saved-panel.js'), 'utf8');
const core = readFileSync(join(root, 'src/saved/saved-core.js'), 'utf8');

assert.match(html, /id="savedDatePop"/);
assert.match(html, /id="btnSavedDateRange"/);
assert.match(html, /id="savedDateRangePanel"/);
assert.match(html, /id="savedDateCalGrid"/);
assert.match(html, /id="btnSavedCalDone"/);
assert.match(html, /id="savedDateCalYear"/);
assert.match(html, /id="savedDateCalMonthSel"/);
assert.match(html, /id="savedDateCalWeek"/);
assert.match(html, /data-preset="1d"/);
assert.match(html, /data-preset="7d"/);
assert.match(html, /data-preset="30d"/);
assert.match(html, /id="chkSavedSortDesc"/);
assert.match(html, /id="savedRoleFilter"/);
assert.match(html, /data-role="user"/);
assert.match(html, /data-role="assistant"/);
assert.match(html, /id="savedSourceKindFilter"/);
assert.match(html, /data-source-kind="local"/);
assert.match(html, /data-source-kind="web"/);
assert.match(html, /id="btnSavedDateApply"/);
assert.match(html, /id="btnSavedDateClear"/);
assert.match(html, /id="btnSavedDateClear"[\s\S]*?id="btnSavedDateApply"/);
assert.match(panel, /openConnectGuide\(type, \{ autoPick: true \}\)/);
assert.match(html, /id="savedAgentFilterBlock"/);
assert.match(html, /id="savedAgentFilterGrid"/);
assert.match(html, /id="btnSavedAgentFilterClear"/);
assert.match(html, /savedAgentFilterBlock[\s\S]*?btnSavedDateRange/);
assert.doesNotMatch(html, /id="savedDateFrom"/);
assert.doesNotMatch(html, /id="savedDateTo"/);
assert.doesNotMatch(html, /id="savedSince"/);

assert.match(css, /\.saved-date-pop/);
assert.match(css, /\.saved-date-chip/);
assert.match(css, /\.saved-date-switch/);
assert.match(css, /\.saved-date-agent-grid/);
assert.match(css, /\.saved-date-agent-ico/);
assert.match(css, /\.saved-date-range-trigger/);
assert.match(css, /\.saved-date-range-panel/);
assert.match(css, /\.saved-date-cal-grid/);
assert.match(css, /background:\s*var\(--card\)/);
assert.doesNotMatch(css, /backdrop-filter:\s*saturate\(180%\)\s*blur\(22px\)/);
assert.match(css, /#34c759/);
assert.match(css, /#007aff/);

assert.match(panel, /let until = ''/);
assert.match(panel, /let sortNewestFirst = true/);
assert.match(panel, /function applyDatePreset/);
assert.match(panel, /function inDateRange/);
assert.match(panel, /function sortByTime/);
assert.match(panel, /newestFirst:\s*sortNewestFirst/);
assert.match(panel, /cal\.hidden = drillOpen/);
assert.match(panel, /toggleDatePop/);
assert.match(panel, /btnSavedDateApply/);
assert.match(panel, /applyDatePreset/);
assert.match(panel, /let roleFilter = ''/);
assert.match(panel, /let sourceKindFilter = ''/);
assert.match(panel, /let memoryAgentFilters = \[\]/);
assert.match(panel, /let draftAgentFilters = \[\]/);
assert.match(panel, /function bookmarkRole/);
assert.match(panel, /function matchesRoleFilter/);
assert.match(panel, /paintRoleFilterChips/);
assert.match(panel, /function matchesSourceKindFilter/);
assert.match(panel, /paintSourceKindFilterChips/);
assert.match(panel, /paintAgentFilterPop/);
assert.match(panel, /toggleDraftAgentFilter/);
assert.match(panel, /setMemoryAgentFilters/);
assert.match(panel, /paintDateRangePanel/);
assert.match(panel, /pickDateOnCalendar/);
assert.match(panel, /sourceKindFilter/);

assert.match(core, /until\s*=\s*0/);
assert.match(core, /newestFirst\s*=\s*true/);
assert.match(core, /r\.savedAt\s*<=\s*end/);

const require = createRequire(import.meta.url);
require('../src/saved/saved-i18n.js');
const strings = globalThis.LookonSavedStrings;
assert.ok(strings?.zh?.dateFilter);
const langs = Object.keys(strings);
const expected = [
  'dateFilter',
  'dateRange',
  'dateFrom',
  'dateTo',
  'datePreset1d',
  'datePreset7d',
  'datePreset30d',
  'dateSortDesc',
  'dateApply',
  'dateClear',
  'roleFilter',
  'roleFilterUser',
  'roleFilterAi',
  'roleFilterEmpty',
  'source',
  'filterLibraryLocal',
  'filterLibraryWeb',
  'agentFilter',
  'agentFilterClear',
  'agentFilterHint',
  'agentFilterSelected',
  'dateAny',
  'dateToday',
];
for (const lang of langs) {
  for (const key of expected) {
    assert.equal(typeof strings[lang][key], 'string', `${lang}.${key}`);
  }
}
// Strict copy for primary packs; other locales may lag on parallel-array inserts.
for (const lang of ['zh', 'en']) {
  for (const key of expected) {
    assert.ok(strings[lang][key].length, `${lang}.${key} empty`);
  }
}
assert.equal(strings.zh.datePreset1d, '最近一天');
assert.equal(strings.zh.dateSortDesc, '时间倒序');
assert.equal(strings.zh.roleFilterUser, '用户提问');
assert.equal(strings.zh.roleFilterAi, 'AI回复');
assert.equal(strings.zh.source, '来源');
assert.equal(strings.zh.filterLibraryLocal, '本地');
assert.equal(strings.zh.filterLibraryWeb, '网页');
assert.equal(strings.zh.agentFilter, '选AI');
assert.equal(strings.zh.agentFilterClear, '清除多选');
assert.equal(strings.zh.dateAny, '不限');
assert.equal(strings.zh.dateToday, '今天');
assert.equal(strings.en.filterLibraryLocal, 'Local');
assert.equal(strings.en.filterLibraryWeb, 'Web');
assert.equal(strings.en.agentFilter, 'Select AI');
assert.equal(strings.en.agentFilterClear, 'Clear multi-select');
assert.equal(strings.en.dateAny, 'Any');
assert.equal(strings.en.dateToday, 'Today');
assert.match(panel, /function placeDatePop/);
assert.match(panel, /presentBookmarkFamilies/);
assert.match(panel, /memoryAgentFilters\.length/);
assert.match(css, /min\(360px/);

console.log('saved date filter: compact date-range panel + agent multi + i18n ok');
