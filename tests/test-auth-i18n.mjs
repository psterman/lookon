import { setUiLang, t } from '../src/i18n/i18n.js';

const keys = [
  'authTitleDefault',
  'authReady',
  'authQrTitle',
  'authZenTitle',
  'authWbTitle',
  'kimiLoginTitle',
  'laneErrBusy',
  'authChromeAiFail',
  'errRestrictedPage',
  'errNoActiveTab',
  'errRestrictedPageHead',
  'errRestrictedClip',
  'customLaneAdd',
  'customLaneSave',
  'customLaneReady',
  'customLanePreset',
  'customLanePresetManual',
  'customLaneGroup_cn',
  'customLaneGroup_intl',
  'customLaneGroup_fast',
  'customLaneGroupCustom',
  'customLaneGroupOther',
  'customLaneAdvanced',
  'customLaneNeedKey',
];

setUiLang('en');
const en = Object.fromEntries(keys.map((k) => [k, t(k)]));
if (/[\u4e00-\u9fff]/.test(en.authReady)) {
  console.error('fail en auth still zh', en.authReady);
  process.exit(1);
}

for (const lang of ['ja', 'ko', 'es', 'ru', 'zh-TW']) {
  setUiLang(lang);
  for (const k of keys) {
    const v = t(k);
    if (!v || v === k) {
      console.error(`fail ${lang} missing ${k}`);
      process.exit(1);
    }
  }
  if (lang !== 'zh-TW' && t('authReady') === en.authReady) {
    console.error(`fail ${lang} authReady still EN`);
    process.exit(1);
  }
}

setUiLang('zh');
if (!t('authReady').includes('页面解读')) {
  console.error('fail zh authReady', t('authReady'));
  process.exit(1);
}

setUiLang('en');
const tip = t('laneErrQuota', { lane: 'Kilo' });
if (!tip.includes('Kilo') || /额度/.test(tip)) {
  console.error('fail en laneErrQuota', tip);
  process.exit(1);
}

setUiLang('zh');
const zhRestricted = t('errRestrictedPage');
if (!/扩展商店|普通网页|页面解读/.test(zhRestricted) || /cannot be scripted/i.test(zhRestricted)) {
  console.error('fail zh errRestrictedPage', zhRestricted);
  process.exit(1);
}
setUiLang('en');
const enRestricted = t('errRestrictedPage');
if (!/extension store|Page interpret/i.test(enRestricted) || /[\u4e00-\u9fff]/.test(enRestricted)) {
  console.error('fail en errRestrictedPage', enRestricted);
  process.exit(1);
}

console.log('ok auth-i18n');
