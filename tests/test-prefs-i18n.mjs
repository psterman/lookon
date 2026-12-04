import fs from 'fs';
import { setUiLang, t } from '../src/i18n/i18n.js';

const html = fs.readFileSync(new URL('../sidepanel.html', import.meta.url), 'utf8');
const js = fs.readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8');
const htmlKeys = [
  ...html.matchAll(/data-i18n(?:-placeholder|-title|-aria)?="([^"]+)"/g),
].map((m) => m[1]);
const jsKeys = [...js.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_]+)['"]/g)].map((m) => m[1]);
const uniq = [...new Set([...htmlKeys, ...jsKeys])];

setUiLang('en');
const enVals = Object.fromEntries(uniq.map((k) => [k, t(k)]));
setUiLang('zh');
const zhVals = Object.fromEntries(uniq.map((k) => [k, t(k)]));

let fail = 0;
for (const lang of ['ja', 'ko', 'es', 'ru']) {
  setUiLang(lang);
  const drip = [];
  for (const k of uniq) {
    const v = t(k);
    // Skip brand / technical tokens that stay Latin on purpose.
    // Brand / technical tokens that stay Latin on purpose (incl. Doubao / Yuanbao).
    if (/^(brandName|TXT|MD|Enter|Ctrl|Shift|prov_|catalogAgentDoubao|catalogAgentYuanbao)/.test(k)) continue;
    if (v === enVals[k] && /[A-Za-z]{4}/.test(v)) drip.push(k);
  }
  if (drip.length) {
    fail = 1;
    console.error(`fail ${lang} still EN (${drip.length}):`, drip.join(','));
  } else {
    console.log(`ok ${lang} html+js t() keys`);
  }
}

setUiLang('zh-TW');
const mustTrad = [
  'prefGroupNewPage',
  'newPageActionTitle',
  'pageFabTitle',
  'prefGroupSelBar',
  'appearanceTitle',
  'msgFontTitle',
  'selDemoHi',
];
for (const k of mustTrad) {
  if (t(k) === zhVals[k]) {
    fail = 1;
    console.error(`fail zh-TW still simp for ${k}:`, t(k));
  }
}
if (!fail) console.log('ok zh-TW prefs traditional');
process.exit(fail);
