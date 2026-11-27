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
  catalogActsForAgent,
  visibleCatalogActIds,
  isCatalogTplId,
} from './catalog-acts-core.js';
import { setUiLang, t } from './i18n.js';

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
assert.equal(style.fontSize, 19);
assert.equal(style.pad, 12);
assert.equal(style.display, 'detail');
assert.equal(normalizeCatalogStyle({ display: 'nope' }).display, 'normal');

const by = normalizeCatalogActsByAgent({
  kimi: [{ id: 'copy', visible: true }],
});
assert.deepEqual(visibleCatalogActIds(catalogActsForAgent(def, by, 'kimi')), ['copy']);

const dir = dirname(fileURLToPath(import.meta.url));
const side = readFileSync(join(dir, 'sidepanel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const i18n = readFileSync(join(dir, 'i18n.js'), 'utf8');
const saved = readFileSync(join(dir, 'saved-page.js'), 'utf8');

assert.match(side, /paintCatalogPreview/);
assert.match(side, /moveCatalogAct/);
assert.match(side, /openCatalogTplImport/);
assert.match(side, /CATALOG_STYLE_KEY/);
assert.match(side, /catalogPreviewMode/);
assert.match(side, /catalogActsPageHint/);
assert.match(side, /bindCatalogPreviewScroll/);
assert.match(html, /id="catalogPreview"/);
assert.match(html, /id="catalogPreviewTabs"/);
assert.match(html, /catalog-ios-range/);
assert.match(html, /catalog-edit-row/);
assert.match(html, /catalog-page-detail/);
assert.match(html, /is-scroll-grab/);
assert.match(html, /catalogActsTitle">按钮编辑/);
assert.match(html, /M12 8V4H8/);
assert.doesNotMatch(html, /catalogEnableHint/);
assert.doesNotMatch(html, /catalog-style-thumb-lab/);
assert.match(i18n, /catalogPreviewBar:/);
assert.match(i18n, /catalogActsPageHint:/);
assert.match(i18n, /catalogActsTitle: '按钮编辑'/);
assert.match(i18n, /catalogSampleQ1:/);
assert.match(i18n, /catalogAgentDoubao:/);
assert.match(i18n, /catalogAgentYuanbao:/);
assert.match(side, /catalogDemoCtrl/);
assert.match(side, /applyCatalogPreviewActive/);
assert.match(side, /isStockCatalogActLabel/);
assert.match(side, /paintCatalogPrefs\(\)/);
assert.match(side, /catalogAgentLabel/);
assert.match(html, /catalog-demo-acts/);
assert.match(saved, /lookon_catalog_style/);
assert.match(saved, /applyCatalogStyle/);
assert.match(saved, /isCatalogTplIdLocal/);
assert.match(saved, /is-scroll-grab/);
assert.match(saved, /Floating-bar rows/);
assert.match(saved, /\.tip-detail-q/);
assert.match(saved, /isStockActLabel/);
assert.match(saved, /applySavedUiLang/);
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
