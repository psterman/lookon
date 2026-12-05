/**
 * Local-only memory search metrics (no query text, no snippets, no network).
 * Separate from privacy confirm counters — event-shaped aggregates, not bump+=1.
 */

export const SEARCH_METRICS_KEY = 'lookon_search_metrics_v1';

/**
 * @typedef {{
 *   searches: number,
 *   titleOnlyRescue: number,
 *   trulyEmpty: number,
 *   panelClientFallback: number,
 *   relaxed: number,
 *   expanded: number,
 *   usedSemantic: number,
 *   usedQueryRewrite: number,
 *   resultCountSum: number,
 *   latencyMsSum: number,
 *   latencyMsMax: number,
 *   lastSearchId: string,
 * }} SearchMetrics
 */

export function emptySearchMetrics() {
  return {
    searches: 0,
    titleOnlyRescue: 0,
    trulyEmpty: 0,
    panelClientFallback: 0,
    relaxed: 0,
    expanded: 0,
    usedSemantic: 0,
    usedQueryRewrite: 0,
    resultCountSum: 0,
    latencyMsSum: 0,
    latencyMsMax: 0,
    lastSearchId: '',
  };
}

/**
 * @param {unknown} raw
 * @returns {SearchMetrics}
 */
export function normalizeSearchMetrics(raw) {
  const base = emptySearchMetrics();
  if (!raw || typeof raw !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (k === 'lastSearchId') {
      base.lastSearchId = String(raw.lastSearchId || '').slice(0, 64);
      continue;
    }
    const n = Number(raw[k]);
    if (Number.isFinite(n) && n >= 0) base[k] = Math.floor(n);
  }
  return base;
}

/** @type {SearchMetrics} */
let memSearch = emptySearchMetrics();

function chromeLocal() {
  try {
    return globalThis.chrome?.storage?.local || null;
  } catch {
    return null;
  }
}

function structuredCloneSafe(obj) {
  try {
    return structuredClone(obj);
  } catch {
    return JSON.parse(JSON.stringify(obj));
  }
}

/**
 * Summarize a search response into metric flags (never includes query/snippet).
 * @param {{
 *   hits?: Array<{ kind?: string, messageId?: string|null, conversationId?: string }>,
 *   conversations?: Array<{ id?: string }>,
 *   panelClientFallback?: boolean,
 *   relaxed?: boolean,
 *   usedSemantic?: boolean,
 *   usedQueryRewrite?: boolean,
 *   latencyMs?: number,
 * }} out
 */
export function summarizeSearchOutcome(out = {}) {
  const hits = Array.isArray(out.hits) ? out.hits : [];
  let messageHits = 0;
  let titleHits = 0;
  const convFromHits = new Set();
  for (const h of hits) {
    const cid = String(h?.conversationId || '');
    if (cid) convFromHits.add(cid);
    if (h?.kind === 'title' || !h?.messageId) titleHits += 1;
    else messageHits += 1;
  }
  const convIds = new Set([
    ...convFromHits,
    ...(Array.isArray(out.conversations) ? out.conversations.map((c) => String(c?.id || '')).filter(Boolean) : []),
  ]);
  const conversationHits = convIds.size;
  const panelClientFallback = !!out.panelClientFallback;
  const trulyEmpty = !panelClientFallback && conversationHits === 0;
  const titleOnlyRescue = !panelClientFallback && messageHits === 0 && conversationHits > 0;
  return {
    messageHits,
    titleHits,
    conversationHits,
    titleOnlyRescue,
    panelClientFallback,
    trulyEmpty,
    relaxed: !!out.relaxed,
    usedSemantic: !!out.usedSemantic,
    usedQueryRewrite: !!out.usedQueryRewrite,
    resultCount: conversationHits,
    latencyMs: Math.max(0, Math.floor(Number(out.latencyMs) || 0)),
  };
}

export async function loadSearchMetrics() {
  const store = chromeLocal();
  if (!store) return { ...emptySearchMetrics(), ...structuredCloneSafe(memSearch) };
  try {
    const data = await store.get(SEARCH_METRICS_KEY);
    return normalizeSearchMetrics(data?.[SEARCH_METRICS_KEY]);
  } catch {
    return structuredCloneSafe(memSearch);
  }
}

/**
 * Record one search outcome. Must not receive or persist query/snippet text.
 * @param {ReturnType<typeof summarizeSearchOutcome>} summary
 * @returns {Promise<SearchMetrics & { searchId: string }>}
 */
export async function recordSearchQuery(summary) {
  const s = summary && typeof summary === 'object' ? summary : {};
  const store = chromeLocal();
  let m = store ? await loadSearchMetrics() : structuredCloneSafe(memSearch);
  m = normalizeSearchMetrics(m);
  const searchId = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  m.searches += 1;
  m.lastSearchId = searchId;
  if (s.titleOnlyRescue) m.titleOnlyRescue += 1;
  if (s.trulyEmpty) m.trulyEmpty += 1;
  if (s.panelClientFallback) m.panelClientFallback += 1;
  if (s.relaxed) m.relaxed += 1;
  if (s.usedSemantic) m.usedSemantic += 1;
  if (s.usedQueryRewrite) m.usedQueryRewrite += 1;
  m.resultCountSum += Math.max(0, Number(s.resultCount) || 0);
  const lat = Math.max(0, Math.floor(Number(s.latencyMs) || 0));
  m.latencyMsSum += lat;
  if (lat > m.latencyMsMax) m.latencyMsMax = lat;
  if (!store) {
    memSearch = m;
    return { ...m, searchId };
  }
  try {
    await store.set({ [SEARCH_METRICS_KEY]: m });
  } catch {
    memSearch = m;
  }
  return { ...m, searchId };
}

/** Bump expand counter when user opens a conversation after a search. */
export async function recordSearchExpand(searchId) {
  const id = String(searchId || '').trim();
  if (!id) return null;
  const store = chromeLocal();
  let m = store ? await loadSearchMetrics() : structuredCloneSafe(memSearch);
  m = normalizeSearchMetrics(m);
  // Only count expand for the most recent search id (avoids stale attribution).
  if (m.lastSearchId && m.lastSearchId !== id) return m;
  m.expanded += 1;
  if (!store) {
    memSearch = m;
    return m;
  }
  try {
    await store.set({ [SEARCH_METRICS_KEY]: m });
  } catch {
    memSearch = m;
  }
  return m;
}

export function __resetSearchMetricsForTests() {
  memSearch = emptySearchMetrics();
}

export default {
  SEARCH_METRICS_KEY,
  emptySearchMetrics,
  normalizeSearchMetrics,
  summarizeSearchOutcome,
  loadSearchMetrics,
  recordSearchQuery,
  recordSearchExpand,
  __resetSearchMetricsForTests,
};
