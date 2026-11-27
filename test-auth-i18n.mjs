import { setUiLang, t } from './i18n.js';

const keys = [
  'authTitleDefault',
  'authReady',
  'authQrTitle',
  'authZenTitle',
  'authWbTitle',
  'kimiLoginTitle',
  'laneErrBusy',
  'authChromeAiFail',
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

console.log('ok auth-i18n');
