/** Catalog acts prefs: normalize + sidepanel wiring + style. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATALOG_ENABLED_KEY,
  CATALOG_ACTS_KEY,
  CATALOG_ACTS_BY_AGENT_KEY,
  CATALOG_STYLE_KEY,
  CATALOG_ACT_IDS,
  catalogEnabled,
  normalizeCatalogActs,
  normalizeCatalogActsByAgent,
  normalizeCatalogStyle,
  normalizeCatalogStyleSurface,
  catalogActsForAgent,
  visibleCatalogActIds,
  isCatalogTplId,
} from '../src/shared/catalog-acts-core.js';
import { setUiLang, t } from '../src/i18n/i18n.js';

assert.equal(CATALOG_ENABLED_KEY, 'lookon_saved_enabled');
assert.equal(CATALOG_STYLE_KEY, 'lookon_catalog_style');
assert.equal(catalogEnabled(undefined), true);
assert.equal(catalogEnabled(false), false);

const def = normalizeCatalogActs(null);
assert.deepEqual(
  def.map((x) => x.id),
  CATALOG_ACT_IDS
);

const withTpl = normalizeCatalogActs([
  { id: 'bookmark', visible: true },
  { id: 'tpl:hello', visible: true, label: '模板' },
  { id: 'ask', visible: false },
]);
assert.ok(isCatalogTplId('tpl:hello'));
assert.equal(withTpl.find((x) => x.id === 'tpl:hello').label, '模板');
assert.deepEqual(visibleCatalogActIds(withTpl), ['bookmark', 'tpl:hello']);

const style = normalizeCatalogStyle({ fontSize: 19, pad: 12, display: 'detail' });
assert.equal(style.page.fontSize, 19);
assert.equal(style.page.pad, 12);
assert.equal(style.page.display, 'detail');
assert.equal(style.bar.fontSize, 19);
assert.equal(style.bar.display, 'detail');
assert.equal(style.railPos, 'mid');
assert.equal(normalizeCatalogStyle({ display: 'nope' }).page.display, 'normal');
assert.equal(normalizeCatalogStyle({ railPos: 'top' }).railPos, 'top');
assert.equal(normalizeCatalogStyle({ railPos: 'bottom' }).railPos, 'bottom');
assert.equal(normalizeCatalogStyle({ railPos: 'nope' }).railPos, 'mid');
const split = normalizeCatalogStyle({
  bar: { fontSize: 11, display: 'compact' },
  page: { fontSize: 16, display: 'detail' },
  railPos: 'bottom',
});
assert.equal(split.bar.fontSize, 11);
assert.equal(split.bar.display, 'compact');
assert.equal(split.page.fontSize, 16);
assert.equal(split.page.display, 'detail');
assert.equal(split.railPos, 'bottom');
assert.equal(normalizeCatalogStyleSurface({ display: 'nope' }).display, 'normal');

const by = normalizeCatalogActsByAgent({
  kimi: [{ id: 'copy', visible: true }],
});
assert.deepEqual(visibleCatalogActIds(catalogActsForAgent(def, by, 'kimi')), ['copy']);

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const side = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const i18n = readFileSync(join(dir, 'src/i18n/i18n.js'), 'utf8');
const saved = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');

assert.match(side, /paintCatalogPreview/);
assert.match(side, /moveCatalogAct/);
assert.match(side, /openCatalogTplImport/);
assert.match(side, /CATALOG_STYLE_KEY/);
assert.match(side, /catalogPreviewMode/);
assert.match(side, /activeCatalogStyle/);
assert.match(side, /patchActiveCatalogStyle/);
assert.match(side, /catalogActsPageHint/);
assert.match(side, /bindCatalogPreviewScroll/);
assert.match(html, /id="catalogPreview"/);
assert.match(html, /id="catalogPreviewTabs"/);
assert.match(html, /catalog-ios-range/);
assert.match(html, /catalog-edit-row/);
assert.match(html, /catalog-page-detail/);
assert.match(html, /is-scroll-grab/);
assert.match(html, /is-bar-compact/);
assert.match(html, /is-page-detail/);
assert.match(html, /--cat-bar-fs/);
assert.match(html, /--cat-sb/);
assert.match(html, /catalogActsTitle">按钮编辑/);
assert.match(html, /M12 8V4H8/);
assert.match(html, /id="catalogRailPos"/);
assert.match(html, /data-catalog-rail-pos="top"/);
assert.match(html, /data-catalog-rail-pos="mid"/);
assert.match(html, /data-catalog-rail-pos="bottom"/);
assert.match(html, /is-rail-top/);
assert.doesNotMatch(html, /catalogEnableHint/);
assert.doesNotMatch(html, /catalog-style-thumb-lab/);
assert.match(i18n, /catalogPreviewBar:/);
assert.match(i18n, /catalogActsPageHint:/);
assert.match(i18n, /catalogActsTitle: '按钮编辑'/);
assert.match(i18n, /catalogSampleQ1:/);
assert.match(i18n, /catalogAgentDoubao:/);
assert.match(i18n, /catalogAgentYuanbao:/);
assert.match(i18n, /catalogRailPos:/);
assert.match(i18n, /catalogRailPosTop:/);
assert.match(side, /catalogDemoCtrl/);
assert.match(side, /applyCatalogPreviewActive/);
assert.match(side, /isStockCatalogActLabel/);
assert.match(side, /paintCatalogPrefs\(\)/);
assert.match(side, /catalogAgentLabel/);
assert.match(side, /catalogRailPosEl/);
assert.match(side, /is-rail-\$\{pos\}/);
assert.match(html, /catalog-demo-acts/);
assert.match(saved, /lookon_catalog_style/);
assert.match(saved, /applyCatalogStyle/);
assert.match(saved, /data-rail-pos/);
assert.match(saved, /normalizeCatalogRailPosLocal/);
assert.match(saved, /isCatalogTplIdLocal/);
assert.match(saved, /is-scroll-grab/);
assert.match(saved, /Right question directory/);
assert.match(saved, /data-cat-bar-display/);
assert.match(saved, /--cat-bar-sb/);
assert.match(saved, /--cat-page-sb/);
assert.match(saved, /data-rail-pos="top"/);
assert.match(saved, /\.tip-detail-q/);
assert.match(saved, /isStockActLabel/);
assert.match(saved, /applySavedUiLang/);
assert.match(saved, /font: 650 var\(--cat-bar-fs/);
assert.doesNotMatch(saved, /tip-row-q \{\s*margin: 0; font: 650 var\(--cat-fs/);

// Live i18n: samples + agent names flip with UI lang; stock act labels stay in sync.
setUiLang('zh');
assert.equal(t('catalogActCopy'), '复制');
assert.equal(t('catalogAgentDoubao'), '豆包');
assert.match(t('catalogSampleQ1'), /对话/);
setUiLang('ru');
assert.equal(t('catalogActCopy'), 'Копия');
assert.equal(t('catalogAgentDoubao'), 'Doubao');
assert.match(t('catalogSampleQ1'), /диалог|О чём/i);
setUiLang('en');
assert.equal(t('catalogActCopy'), 'Copy');
assert.equal(t('catalogSampleQ2'), 'How do I jump to a key answer?');

console.log('test-catalog-acts: ok');
