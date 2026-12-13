import assert from 'node:assert/strict';
import {
  makePrivacyT,
  privacyChipText,
  privacyDetailRows,
  privacyConfirmSummary,
  PRIVACY_COPY_KEYS,
  ZH,
  EN,
} from '../src/privacy/privacy-copy.js';
import { buildRequestPrivacy } from '../src/privacy/request-privacy.js';
import { setUiLang, t } from '../src/i18n/i18n.js';

assert.ok(PRIVACY_COPY_KEYS.length > 10);
for (const k of PRIVACY_COPY_KEYS) {
  assert.ok(ZH[k], `zh missing ${k}`);
  assert.ok(EN[k], `en missing ${k}`);
  assert.notEqual(String(EN[k]).trim(), '', `en empty ${k}`);
  assert.ok(!/[\u4e00-\u9fff]/.test(String(EN[k])), `en has CJK for ${k}`);
}

const trZh = makePrivacyT(null, 'zh');
const trEn = makePrivacyT(null, 'en');

{
  const p = buildRequestPrivacy({ providerId: 'chrome_ai', freeAsk: true, groundPage: false });
  const line = privacyChipText(p, trZh);
  assert.match(line, /本机|Gemini/);
}

{
  const p = buildRequestPrivacy({
    providerId: 'kilo',
    selectionText: 'hi',
    groundPage: false,
    freeAsk: false,
  });
  const line = privacyChipText(p, trEn);
  assert.match(line, /selection|Kilo|public|on device/i);
}

{
  const p = buildRequestPrivacy({ providerId: 'kimi_web', groundPage: true });
  const rows = privacyDetailRows(p, trZh);
  assert.ok(rows.length <= 4, 'chip details must stay short');
  const sum = privacyConfirmSummary(p, trZh);
  assert.ok(sum.line);
  assert.match(sum.line, /Kimi|网页|本机/);
  assert.ok(!/传输路径|页面来源|会话存储/.test(sum.line));
}

// Locale overlays: Korean chip must not drip Chinese provider labels / EN-only scope.
{
  setUiLang('ko');
  const trKo = makePrivacyT(t, 'en');
  const p = buildRequestPrivacy({
    providerId: 'pollinations',
    providerLabel: t('prov_pollinations'),
    transcript: true,
    groundPage: false,
    freeAsk: false,
  });
  const line = privacyChipText(p, trKo);
  assert.match(line, /Pollinations/);
  assert.ok(!/波利|公共/.test(line), line);
  assert.match(line, /자막/);
  assert.match(line, /기기에 저장/);
  setUiLang('zh');
}

console.log('test-privacy-copy: ok');
