/**
 * Phase 2 — confirm memory + local-only metrics (no network telemetry).
 */

import { privacyAckKey, shouldConfirm as shouldConfirmCore } from './request-privacy.js';

export const PRIVACY_ACK_KEY = 'lookon_privacy_ack_v1';
export const PRIVACY_METRICS_KEY = 'lookon_privacy_metrics_v1';

/** @typedef {{
 *  attempts: number,
 *  completes: number,
 *  confirmShown: number,
 *  confirmContinue: number,
 *  confirmCancel: number,
 *  detailExpand: number,
 *  fallbackShown: number,
 *  fallbackContinue: number,
 *  fallbackCancel: number,
 *  cancelByReason: Record<string, number>,
 *  providerPairs: Record<string, number>,
 * }} PrivacyMetrics */

export function emptyMetrics() {
  return {
    attempts: 0,
    completes: 0,
    confirmShown: 0,
    confirmContinue: 0,
    confirmCancel: 0,
    detailExpand: 0,
    fallbackShown: 0,
    fallbackContinue: 0,
    fallbackCancel: 0,
    cancelByReason: {},
    providerPairs: {},
  };
}

/**
 * @param {unknown} raw
 * @returns {Record<string, true>}
 */
export function normalizeAckMap(raw) {
  /** @type {Record<string, true>} */
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (v) out[String(k)] = true;
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {PrivacyMetrics}
 */
export function normalizeMetrics(raw) {
  const base = emptyMetrics();
  if (!raw || typeof raw !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (k === 'cancelByReason' || k === 'providerPairs') {
      const src = raw[k];
      if (src && typeof src === 'object') {
        for (const [rk, rv] of Object.entries(src)) {
          const n = Number(rv) || 0;
          if (n > 0) base[k][String(rk)] = n;
        }
      }
      continue;
    }
    const n = Number(raw[k]);
    if (Number.isFinite(n) && n >= 0) base[k] = Math.floor(n);
  }
  return base;
}

/** In-memory fallback when chrome.storage is unavailable (tests / SSR). */
let memAck = /** @type {Record<string, true>} */ ({});
let memMetrics = emptyMetrics();

function chromeLocal() {
  try {
    return globalThis.chrome?.storage?.local || null;
  } catch {
    return null;
  }
}

/**
 * @returns {Promise<Record<string, true>>}
 */
export async function loadPrivacyAcks() {
  const store = chromeLocal();
  if (!store) return { ...memAck };
  try {
    const data = await store.get(PRIVACY_ACK_KEY);
    return normalizeAckMap(data?.[PRIVACY_ACK_KEY]);
  } catch {
    return { ...memAck };
  }
}

/**
 * @param {string} ackKey
 * @returns {Promise<void>}
 */
export async function rememberPrivacyAck(ackKey) {
  const key = String(ackKey || '').trim();
  if (!key) return;
  const store = chromeLocal();
  if (!store) {
    memAck[key] = true;
    return;
  }
  try {
    const cur = await loadPrivacyAcks();
    cur[key] = true;
    await store.set({ [PRIVACY_ACK_KEY]: cur });
  } catch {
    memAck[key] = true;
  }
}

/**
 * @param {object} privacy
 * @returns {Promise<void>}
 */
export async function rememberPrivacyFromState(privacy) {
  const key = privacy?.ackKey || privacyAckKey(privacy?.providerId, privacy?.contentScope);
  await rememberPrivacyAck(key);
}

/**
 * Forget all "don't ask again" mode-tier consents (cloud / public).
 * Does not touch chat history, provider logins, follow/failover toggles, or metrics.
 * @returns {Promise<number>} how many ack keys were cleared
 */
export async function clearPrivacyAcks() {
  /** @type {Record<string, true>} */
  let before = { ...memAck };
  const store = chromeLocal();
  if (store) {
    try {
      const data = await store.get(PRIVACY_ACK_KEY);
      before = { ...before, ...normalizeAckMap(data?.[PRIVACY_ACK_KEY]) };
    } catch {
      /* keep mem */
    }
  }
  const n = Object.keys(before).length;
  memAck = {};
  if (store) {
    try {
      await store.remove(PRIVACY_ACK_KEY);
    } catch {
      try {
        await store.set({ [PRIVACY_ACK_KEY]: {} });
      } catch {
        /* ignore */
      }
    }
  }
  return n;
}

/**
 * @returns {Promise<PrivacyMetrics>}
 */
export async function loadPrivacyMetrics() {
  const store = chromeLocal();
  if (!store) return { ...emptyMetrics(), ...structuredCloneSafe(memMetrics) };
  try {
    const data = await store.get(PRIVACY_METRICS_KEY);
    return normalizeMetrics(data?.[PRIVACY_METRICS_KEY]);
  } catch {
    return structuredCloneSafe(memMetrics);
  }
}

/**
 * @param {keyof PrivacyMetrics | string} field
 * @param {{ cancelReason?: string, requestedProviderId?: string, actualProviderId?: string }} [extra]
 */
export async function bumpPrivacyMetric(field, extra = {}) {
  const store = chromeLocal();
  let m = store ? await loadPrivacyMetrics() : structuredCloneSafe(memMetrics);
  m = normalizeMetrics(m);
  if (field in m && typeof m[field] === 'number') {
    m[field] += 1;
  }
  if (extra.cancelReason) {
    const r = String(extra.cancelReason);
    m.cancelByReason[r] = (m.cancelByReason[r] || 0) + 1;
  }
  if (extra.requestedProviderId || extra.actualProviderId) {
    const pair = `${String(extra.requestedProviderId || '')}>${String(extra.actualProviderId || '')}`;
    if (pair !== '>') m.providerPairs[pair] = (m.providerPairs[pair] || 0) + 1;
  }
  if (!store) {
    memMetrics = m;
    return m;
  }
  try {
    await store.set({ [PRIVACY_METRICS_KEY]: m });
  } catch {
    memMetrics = m;
  }
  return m;
}

/**
 * @param {object} privacy
 * @param {Record<string, true>|null|undefined} [ackMap]
 * @param {{ isAuto?: boolean, autoFollowConsented?: boolean }} [ctx]
 */
export function shouldConfirm(privacy, ackMap, ctx) {
  return shouldConfirmCore(privacy, ackMap, ctx);
}

/** Test helper — reset in-memory stores. */
export function __resetPrivacyStateForTests() {
  memAck = {};
  memMetrics = emptyMetrics();
}

function structuredCloneSafe(obj) {
  try {
    return structuredClone(obj);
  } catch {
    return JSON.parse(JSON.stringify(obj));
  }
}

export default {
  PRIVACY_ACK_KEY,
  PRIVACY_METRICS_KEY,
  emptyMetrics,
  normalizeAckMap,
  normalizeMetrics,
  loadPrivacyAcks,
  rememberPrivacyAck,
  rememberPrivacyFromState,
  clearPrivacyAcks,
  loadPrivacyMetrics,
  bumpPrivacyMetric,
  shouldConfirm,
  __resetPrivacyStateForTests,
};
