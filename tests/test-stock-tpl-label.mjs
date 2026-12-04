/** Stock builtin labels rotate with UI lang; real renames stick. */
import { setUiLang, t, tIn, UI_LANGS } from '../src/i18n/i18n.js';

function isStockTplLabel(labelKey, label) {
  const s = String(label || '').trim();
  if (!s || !labelKey) return false;
  return UI_LANGS.some((L) => tIn(L.id, labelKey) === s);
}

if (!isStockTplLabel('tplPage', '页面解读')) {
  console.error('fail: zh stock tplPage not recognized');
  process.exit(1);
}
if (!isStockTplLabel('tplMind', 'Mind map')) {
  console.error('fail: en stock tplMind not recognized');
  process.exit(1);
}
if (isStockTplLabel('tplPage', 'My custom brief')) {
  console.error('fail: custom label treated as stock');
  process.exit(1);
}

setUiLang('ru');
const base = t('tplPage');
const ovZh = '页面解读';
const label = isStockTplLabel('tplPage', ovZh) ? base : ovZh;
if (label !== 'Разбор страницы') {
  console.error('fail: stock zh override should become ru', label);
  process.exit(1);
}

console.log('ok stock-tpl-label');
