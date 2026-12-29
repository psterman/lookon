/** Announce / version helpers + settings chat promo wiring. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  compareVersions,
  normalizeAnnounce,
  normalizeJustUpdated,
  isBehindRemote,
  resolveAnnounceCopy,
  ANNOUNCE_URL,
  JUST_UPDATED_TTL_MS,
} from '../src/shared/announce-core.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const bg = readFileSync(join(dir, 'background.js'), 'utf8');
const sp = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const i18n = readFileSync(join(dir, 'src/i18n/i18n.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const sample = JSON.parse(readFileSync(join(dir, 'docs/lookon-announce.json'), 'utf8'));

assert.equal(compareVersions('0.11.40', '0.11.41'), -1);
assert.equal(compareVersions('0.11.41', '0.11.41'), 0);
assert.equal(compareVersions('0.12.0', '0.11.41'), 1);
assert.equal(compareVersions('0.11.41', '0.11.41-beta'), 0);

assert.equal(normalizeAnnounce(null), null);
assert.equal(normalizeAnnounce({}), null);
assert.deepEqual(
  normalizeAnnounce({
    latest: '0.11.42',
    title: 'x',
    body: 'y',
    url: 'https://a',
    releaseUrl: 'https://b',
  }),
  {
    latest: '0.11.42',
    title: 'x',
    body: 'y',
    ctaUrl: 'https://a',
    releaseUrl: 'https://b',
    highlight: '',
    badge: '',
    locales: {},
  },
);

assert.ok(isBehindRemote('0.11.40', { latest: '0.11.41' }));
assert.equal(isBehindRemote('0.11.41', { latest: '0.11.41' }), false);

const fresh = normalizeJustUpdated({ to: '0.11.41', from: '0.11.40', at: Date.now() });
assert.equal(fresh.to, '0.11.41');
assert.equal(
  normalizeJustUpdated({ to: '0.11.41', at: Date.now() - JUST_UPDATED_TTL_MS - 1000 }),
  null,
);

const normSample = normalizeAnnounce(sample);
assert.equal(normSample.latest, sample.latest);
assert.ok(normSample.locales.en?.highlight);
assert.ok(normSample.locales['zh-TW']?.highlight);
assert.ok(normSample.locales.ja?.highlight);
assert.ok(normSample.locales.ko?.highlight);
assert.ok(normSample.locales.es?.highlight);
assert.ok(normSample.locales.ru?.highlight);

assert.equal(resolveAnnounceCopy(normSample, 'en').highlight, normSample.locales.en.highlight);
assert.equal(resolveAnnounceCopy(normSample, 'ja').highlight, normSample.locales.ja.highlight);
assert.equal(resolveAnnounceCopy(normSample, 'zh').highlight, normSample.highlight);
assert.equal(
  resolveAnnounceCopy(normSample, 'zh-TW').highlight,
  normSample.locales['zh-TW'].highlight,
);
assert.match(ANNOUNCE_URL, /onetone\.app\/lookon-announce\.json/);

assert.match(sp, /resolveAnnounceCopy/);
assert.match(i18n, /chatPromoFeatureCopy:/);

assert.ok(manifest.host_permissions.includes('https://www.onetone.app/*'));

assert.match(bg, /ext_update_probe/);
assert.match(bg, /ext_announce_refresh/);
assert.match(bg, /requestUpdateCheck/);
assert.match(bg, /JUST_UPDATED_KEY/);
assert.match(bg, /ANNOUNCE_URL/);

assert.match(sp, /paintChatPromo/);
assert.match(sp, /refreshChatPromoRemote/);
assert.match(sp, /ext_announce_refresh/);
assert.match(sp, /chatPromo/);

assert.match(html, /id="chatPromo"/);
assert.match(html, /id="chatPromoRate"/);
assert.match(html, /chat-promo-rate/);
assert.match(html, /is-expanded/);
assert.match(html, /chatPromoUpdate/);

assert.match(i18n, /chatPromoRate:/);
assert.match(i18n, /chatPromoFeatureCollapse:/);
assert.match(i18n, /chatPromoUpdateTitle:/);

assert.match(sp, /chatPromoFeaturesOpen/);
assert.match(sp, /chatPromoFeatureCollapse/);
assert.match(sp, /async function paintForumPrefsEntry/);
assert.match(sp, /function setPrefsPage/);
// Forum prefs painters must stay outside the bind try{} (strict block scope).
{
  const tryBind = sp.search(/try \{\r?\nif \(btnModelPick\)/);
  const paintFn = sp.indexOf('async function paintForumPrefsEntry');
  assert.ok(tryBind > 0 && paintFn > 0 && paintFn < tryBind, 'paintForumPrefsEntry before bind try');
}

console.log('test-announce-core: ok');
