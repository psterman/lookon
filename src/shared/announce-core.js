/** Remote announce JSON (data only — no executable logic). */

/** Flat path (alongside lookon-privacy.html) — Cloudflare serves this reliably. */
export const ANNOUNCE_URL = 'https://www.onetone.app/lookon-announce.json';
export const UPDATES_URL = 'https://www.onetone.app/lookon-updates.json';
/** Shipped with the extension — used when remote announce lags the installed build. */
export const BUNDLED_ANNOUNCE_PATH = 'src/shared/lookon-announce.bundled.json';
export const ANNOUNCE_CACHE_KEY = 'lookon_announce_cache';
export const ANNOUNCE_FETCHED_AT_KEY = 'lookon_announce_fetched_at';
export const UPDATE_CHECK_AT_KEY = 'lookon_update_check_at';
export const JUST_UPDATED_KEY = 'lookon_just_updated';

export const LOOKON_STORE_URL =
  'https://chromewebstore.google.com/detail/%E8%BF%87%E7%9B%AE/pinbbhdoegcoacbkhghjnfdfjipkhbfh';
export const LOOKON_GITHUB_URL = 'https://github.com/psterman/lookon';
export const LOOKON_DOCS_URL = 'https://www.onetone.app/lookon-privacy.html';
export const LOOKON_RELEASES_URL = 'https://github.com/psterman/lookon/releases/latest';

/** Min interval between remote announce fetches. */
export const ANNOUNCE_TTL_MS = 30 * 60 * 1000;
/** Min interval between chrome.runtime.requestUpdateCheck calls. */
export const UPDATE_CHECK_TTL_MS = 6 * 60 * 60 * 1000;
/** Show “what’s new” rate copy after an update. */
export const JUST_UPDATED_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Compare dotted versions (0.11.41). Non-numeric segments → 0.
 * @returns {-1|0|1} negative if a < b
 */
export function compareVersions(a, b) {
  const pa = String(a || '')
    .trim()
    .split(/[.+-]/)
    .map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
  const pb = String(b || '')
    .trim()
    .split(/[.+-]/)
    .map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) ? n : 0;
    });
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d < 0) return -1;
    if (d > 0) return 1;
  }
  return 0;
}

/** @typedef {{ title?: string, body?: string, highlight?: string, badge?: string }} AnnounceLocaleCopy */

/**
 * @param {unknown} raw
 * @returns {Record<string, AnnounceLocaleCopy>}
 */
export function normalizeAnnounceLocales(raw) {
  if (!raw || typeof raw !== 'object') return {};
  /** @type {Record<string, AnnounceLocaleCopy>} */
  const out = {};
  for (const [lang, row] of Object.entries(/** @type {Record<string, unknown>} */ (raw))) {
    const id = String(lang || '').trim();
    if (!id || !row || typeof row !== 'object') continue;
    const r = /** @type {Record<string, unknown>} */ (row);
    const title = String(r.title || '').trim();
    const body = String(r.body || '').trim();
    const highlight = String(r.highlight || '').trim();
    const badge = String(r.badge || '').trim();
    if (!title && !body && !highlight && !badge) continue;
    out[id] = { title, body, highlight, badge };
  }
  return out;
}

/**
 * Pick title/body/highlight/badge for UI language.
 * Root fields are the default (zh); `locales` override per lang.
 * @param {{
 *   title?: string,
 *   body?: string,
 *   highlight?: string,
 *   badge?: string,
 *   locales?: Record<string, AnnounceLocaleCopy>,
 * } | null | undefined} announce
 * @param {string} [lang]
 */
export function resolveAnnounceCopy(announce, lang = 'zh') {
  if (!announce) {
    return { title: '', body: '', highlight: '', badge: '' };
  }
  const id = String(lang || 'zh').trim() || 'zh';
  const locales = announce.locales || {};
  const loc =
    locales[id] ||
    (id === 'zh-TW' ? locales.zh || null : null) ||
    (id.includes('-') ? locales[id.split('-')[0]] || null : null);
  return {
    title: String(loc?.title || announce.title || '').trim(),
    body: String(loc?.body || announce.body || '').trim(),
    highlight: String(loc?.highlight || announce.highlight || '').trim(),
    badge: String(loc?.badge || announce.badge || '').trim(),
  };
}

/**
 * @param {unknown} raw
 * @returns {{
 *   latest: string,
 *   title: string,
 *   body: string,
 *   ctaUrl: string,
 *   releaseUrl: string,
 *   highlight: string,
 *   badge: string,
 *   locales: Record<string, AnnounceLocaleCopy>,
 * } | null}
 */
export function normalizeAnnounce(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const latest = String(/** @type {{ latest?: unknown }} */ (raw).latest || '').trim();
  if (!latest) return null;
  const title = String(/** @type {{ title?: unknown }} */ (raw).title || '').trim();
  const body = String(/** @type {{ body?: unknown }} */ (raw).body || '').trim();
  const ctaUrl = String(
    /** @type {{ ctaUrl?: unknown, url?: unknown }} */ (raw).ctaUrl ||
      /** @type {{ url?: unknown }} */ (raw).url ||
      '',
  ).trim();
  const releaseUrl = String(
    /** @type {{ releaseUrl?: unknown, zipUrl?: unknown }} */ (raw).releaseUrl ||
      /** @type {{ zipUrl?: unknown }} */ (raw).zipUrl ||
      '',
  ).trim();
  const highlight = String(/** @type {{ highlight?: unknown }} */ (raw).highlight || '').trim();
  const badge = String(/** @type {{ badge?: unknown }} */ (raw).badge || '').trim();
  const locales = normalizeAnnounceLocales(
    /** @type {{ locales?: unknown }} */ (raw).locales,
  );
  return { latest, title, body, ctaUrl, releaseUrl, highlight, badge, locales };
}

/**
 * @param {{ version?: unknown, from?: unknown, to?: unknown, at?: unknown } | null | undefined} raw
 * @param {number} [now]
 */
export function normalizeJustUpdated(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null;
  const to = String(raw.to || raw.version || '').trim();
  if (!to) return null;
  const at = Number(raw.at);
  const stamp = Number.isFinite(at) && at > 0 ? at : 0;
  if (!stamp || now - stamp > JUST_UPDATED_TTL_MS) return null;
  return {
    from: String(raw.from || '').trim(),
    to,
    at: stamp,
  };
}

/**
 * @param {string} localVersion
 * @param {{ latest?: string } | null | undefined} announce
 */
export function isBehindRemote(localVersion, announce) {
  const latest = announce && announce.latest;
  if (!latest) return false;
  return compareVersions(localVersion, latest) < 0;
}

/**
 * Prefer the announce with the higher `latest` version.
 * When equal, prefer `primary` (typically the remote/cached copy).
 * @param {unknown} primary
 * @param {unknown} secondary
 */
export function preferNewerAnnounce(primary, secondary) {
  const a = normalizeAnnounce(primary);
  const b = normalizeAnnounce(secondary);
  if (!a) return b;
  if (!b) return a;
  return compareVersions(a.latest, b.latest) >= 0 ? a : b;
}

/**
 * “本版” feature copy should describe the installed build, not a stale remote
 * announce that still points at an older release.
 * @param {string} localVersion
 * @param {{ latest?: string } | null | undefined} announce
 */
export function announceMatchesInstalled(localVersion, announce) {
  const latest = announce && announce.latest;
  if (!localVersion || !latest) return false;
  return compareVersions(localVersion, latest) === 0;
}
