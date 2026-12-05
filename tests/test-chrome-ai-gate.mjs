/** Chrome / Gemini Nano lane visibility gate. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHROME_DOWNLOAD_URL,
  isGoogleChromeBrowser,
  chromeAiLaneVisibility,
  applyChromeAiLane,
} from '../src/providers/chrome-ai-gate.js';
import { listProviders, providerById } from '../src/providers/providers.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');

assert.equal(CHROME_DOWNLOAD_URL, 'https://www.google.com/chrome/');
assert.ok(providerById('chrome_ai'), 'chrome_ai must be in PROVIDERS for local testing');
assert.equal(providerById('chrome_ai').shortLabel, '谷歌本机');

// Browser detection
assert.equal(
  isGoogleChromeBrowser({
    navigator: {
      userAgentData: { brands: [{ brand: 'Google Chrome', version: '158' }, { brand: 'Chromium', version: '158' }] },
    },
  }),
  true
);
assert.equal(
  isGoogleChromeBrowser({
    navigator: {
      userAgentData: { brands: [{ brand: 'Microsoft Edge', version: '131' }, { brand: 'Chromium', version: '131' }] },
    },
  }),
  false
);
assert.equal(
  isGoogleChromeBrowser({
    navigator: { userAgent: 'Mozilla/5.0 Edg/131.0.0.0 Chrome/131.0.0.0' },
  }),
  false
);
assert.equal(
  isGoogleChromeBrowser({
    navigator: { userAgent: 'Mozilla/5.0 Chrome/158.0.0.0 Safari/537.36' },
  }),
  true
);
assert.equal(
  isGoogleChromeBrowser({
    navigator: { userAgent: 'Mozilla/5.0 Chromium/158.0.0.0 Safari/537.36' },
  }),
  false
);

// Visibility policy
assert.equal(chromeAiLaneVisibility({ isChrome: false }), 'hide');
assert.equal(chromeAiLaneVisibility({ isChrome: true }), 'show');
assert.equal(
  chromeAiLaneVisibility({
    isChrome: true,
    device: { ok: false, prompt: 'unavailable', summarizer: 'unavailable' },
    busy: false,
  }),
  'unsupported'
);
assert.equal(
  chromeAiLaneVisibility({
    isChrome: true,
    device: { ok: false, prompt: 'unavailable', summarizer: 'unavailable' },
    busy: true,
  }),
  'show',
  'busy probe must not lock unsupported'
);
assert.equal(
  chromeAiLaneVisibility({
    isChrome: true,
    device: { ok: false, prompt: 'downloadable', summarizer: 'unavailable' },
  }),
  'show'
);
assert.equal(
  chromeAiLaneVisibility({
    isChrome: true,
    device: {
      ok: false,
      prompt: 'unavailable',
      summarizer: 'unavailable',
      apiMissing: true,
    },
  }),
  'show',
  'missing API must stay retryable'
);
assert.equal(
  chromeAiLaneVisibility({
    isChrome: true,
    device: {
      ok: false,
      prompt: 'unavailable',
      summarizer: 'unavailable',
      reason: 'disk_full',
    },
  }),
  'show',
  'disk full must stay retryable'
);

const base = listProviders();
const hidden = applyChromeAiLane(base, 'hide');
assert.ok(!hidden.some((p) => p.id === 'chrome_ai'));
assert.ok(hidden.some((p) => p.id === 'kilo'));

const unsupported = applyChromeAiLane(base, 'unsupported');
const lane = unsupported.find((p) => p.id === 'chrome_ai');
assert.ok(lane);
assert.equal(lane.unsupported, true);
assert.equal(lane.deviceUnsupported, true);
assert.equal(lane.ready, false);
assert.equal(lane.installHint, true);
assert.equal(lane.downloadUrl, CHROME_DOWNLOAD_URL);

const shown = applyChromeAiLane(base, 'show');
assert.ok(shown.some((p) => p.id === 'chrome_ai'));
assert.equal(shown.find((p) => p.id === 'chrome_ai').unsupported, undefined);

// Wiring smoke
const bg = readFileSync(join(dir, 'background.js'), 'utf8');
const sp = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const auth = readFileSync(join(dir, 'src/i18n/i18n-auth-extra.js'), 'utf8');
assert.match(bg, /chrome-ai-gate\.js/);
assert.match(bg, /chromeAiGate:/);
assert.match(bg, /applyChromeAiLane/);
assert.match(bg, /chrome_ai_need_chrome/);
assert.match(bg, /chrome_ai_unsupported/);
assert.match(sp, /CHROME_DOWNLOAD_URL/);
assert.match(sp, /chromeAiGetChrome/);
assert.match(sp, /chromeAiUnsupportedTip/);
assert.match(sp, /forceRetry/);
assert.match(sp, /chromeAiRetryHint/);
assert.match(sp, /chrome_ai_need_chrome/);
assert.match(auth, /chromeAiNeedChrome:/);
assert.match(auth, /chromeAiGetChrome:/);
assert.match(auth, /chromeAiUnsupportedTip:/);
assert.match(auth, /chromeAiRetryHint:/);

console.log('test-chrome-ai-gate: ok');
