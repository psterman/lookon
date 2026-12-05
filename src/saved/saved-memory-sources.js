/**
 * Unified local session sources (memorySources).
 * One list replaces per-platform connect/sync/folder cards.
 */
import {
  SOURCE_ADAPTERS,
  BUILTIN_SOURCE_TYPES,
  defaultSourceId,
  getSourceAdapter,
} from './saved-source-adapters.js';

export const MEMORY_SOURCES_KEY = 'lookon_memory_sources_v1';
export const CODEX_SOURCE_LEGACY_KEY = 'lookon_memory_source_codex';

/** Local types removed from the product (Trae: Chrome cannot unlock ModularData). */
export const RETIRED_SOURCE_TYPES = new Set(['trae']);

/**
 * @typedef {{
 *   id: string,
 *   type: string,
 *   name: string,
 *   rootPath: string,
 *   displayName: string,
 *   status: 'connected'|'disconnected'|'need_auth'|'error'|'syncing',
 *   autoSync: boolean,
 *   lastSyncAt: number,
 *   conversationCount: number,
 *   error: string|null,
 *   handleKey: string,
 *   permission?: string,
 *   needsReauth?: boolean,
 *   lastResult?: object|null,
 * }} MemorySource
 */

export function isRetiredSourceType(type) {
  return RETIRED_SOURCE_TYPES.has(String(type || ''));
}

export function withoutRetiredSources(list) {
  return (Array.isArray(list) ? list : []).filter((s) => !isRetiredSourceType(s?.type));
}

export function normalizeSource(raw = {}, fallbackType = 'custom') {
  const type = String(raw?.type || fallbackType || 'custom');
  const adapter = getSourceAdapter(type);
  const id = String(raw?.id || defaultSourceId(type)).slice(0, 80);
  const displayName = String(raw?.displayName || raw?.rootPath || '').slice(0, 200);
  let name = String(raw?.name || adapter?.defaultName || type).slice(0, 120);
  // Drop legacy "MiniMax / Mavis" product suffix from stored source titles.
  if (type === 'minimax' || /minimax/i.test(name)) {
    name = name.replace(/\s*\/\s*Mavis\b/gi, '').replace(/\s{2,}/g, ' ').trim() || 'MiniMax';
  }
  const status = ['connected', 'disconnected', 'need_auth', 'error', 'syncing'].includes(raw?.status)
    ? raw.status
    : displayName
      ? 'connected'
      : 'disconnected';
  const platform = String(
    raw?.platform || (type === 'custom' ? '' : adapter?.platform || ''),
  ).slice(0, 40);
  const icon = String(raw?.icon || adapter?.icon || (platform || type) || 'codex').slice(0, 40);
  return {
    id,
    type,
    name,
    rootPath: String(raw?.rootPath || displayName || adapter?.pathHintDisplay || '').slice(0, 400),
    displayName,
    status,
    autoSync: raw?.autoSync !== false,
    lastSyncAt: Number(raw?.lastSyncAt) || 0,
    conversationCount: Math.max(0, Number(raw?.conversationCount) || 0),
    error: raw?.error != null ? String(raw.error).slice(0, 400) : null,
    handleKey: String(raw?.handleKey || adapter?.handleKey || `custom-${id}`).slice(0, 120),
    permission: raw?.permission ? String(raw.permission) : undefined,
    needsReauth: !!raw?.needsReauth,
    lastResult: raw?.lastResult && typeof raw.lastResult === 'object' ? raw.lastResult : null,
    platform,
    icon,
  };
}

export async function loadMemorySources() {
  try {
    const data = await chrome.storage.local.get(MEMORY_SOURCES_KEY);
    const list = data?.[MEMORY_SOURCES_KEY];
    if (Array.isArray(list) && list.length) {
      const normalized = list.map((row) => normalizeSource(row));
      const kept = withoutRetiredSources(normalized);
      if (kept.length !== normalized.length) {
        try {
          await chrome.storage.local.set({ [MEMORY_SOURCES_KEY]: kept });
        } catch {
          /* ignore */
        }
      }
      return kept;
    }
  } catch {
    /* migrate */
  }
  return migrateLegacySources();
}

export async function saveMemorySources(list) {
  const next = withoutRetiredSources(
    (Array.isArray(list) ? list : []).map((row) => normalizeSource(row)),
  );
  await chrome.storage.local.set({ [MEMORY_SOURCES_KEY]: next });
  return next;
}

export async function patchMemorySource(id, patch = {}) {
  const list = await loadMemorySources();
  const idx = list.findIndex((s) => s.id === id);
  if (idx < 0) return list;
  if (isRetiredSourceType(list[idx].type) || isRetiredSourceType(patch?.type)) {
    return saveMemorySources(list.filter((s) => s.id !== id));
  }
  list[idx] = normalizeSource({ ...list[idx], ...patch }, list[idx].type);
  return saveMemorySources(list);
}

export async function upsertMemorySource(source) {
  if (isRetiredSourceType(source?.type)) {
    return loadMemorySources();
  }
  const list = await loadMemorySources();
  const row = normalizeSource(source);
  if (isRetiredSourceType(row.type)) return list;
  const idx = list.findIndex((s) => s.id === row.id);
  if (idx >= 0) list[idx] = normalizeSource({ ...list[idx], ...row }, row.type);
  else list.push(row);
  return saveMemorySources(list);
}

export async function removeMemorySource(id) {
  const list = await loadMemorySources();
  return saveMemorySources(list.filter((s) => s.id !== id));
}

export function findSourceByType(list, type) {
  return (list || []).find((s) => s.type === type) || null;
}

export function connectedSources(list) {
  return withoutRetiredSources(list).filter(
    (s) => s.displayName || s.status === 'connected' || s.status === 'need_auth',
  );
}

export function latestSyncAt(list) {
  let max = 0;
  for (const s of list || []) {
    const t = Number(s.lastSyncAt) || 0;
    if (t > max) max = t;
  }
  return max;
}

/** Build memorySources from pre-unified per-platform keys (one-shot). */
export async function migrateLegacySources() {
  const keys = [
    CODEX_SOURCE_LEGACY_KEY,
    'lookon_codex_dir_name',
    'lookon_wb_dir_name',
    'lookon_dsh_dir_name',
    'lookon_mm_dir_name',
    'lookon_memory_auto_local_jsonl',
    'lookon_memory_auto_workbuddy_jsonl',
    'lookon_memory_auto_dsh_jsonl',
    'lookon_memory_auto_minimax_jsonl',
    'lookon_memory_auto_local_jsonl_at',
    'lookon_memory_auto_workbuddy_jsonl_at',
    'lookon_memory_auto_dsh_jsonl_at',
    'lookon_memory_auto_minimax_jsonl_at',
  ];
  let data = {};
  try {
    data = await chrome.storage.local.get(keys);
  } catch {
    data = {};
  }
  const out = [];
  const legacyCodex = data?.[CODEX_SOURCE_LEGACY_KEY];

  for (const type of BUILTIN_SOURCE_TYPES) {
    const adapter = SOURCE_ADAPTERS[type];
    const dirName = String(data?.[adapter.dirNameKey] || '').trim();
    if (!dirName && type !== 'codex') continue;
    if (!dirName && type === 'codex' && !(legacyCodex && typeof legacyCodex === 'object')) continue;
    if (!dirName) continue;

    const autoSync = data?.[adapter.autoKey] !== false;
    const lastSyncAt = Number(data?.[adapter.stampKey]) || 0;
    let status = 'connected';
    let needsReauth = false;
    let permission;
    let error = null;
    let lastResult = null;
    let name = adapter.defaultName;

    if (type === 'codex' && legacyCodex && typeof legacyCodex === 'object') {
      // Only hard deny counts — permission:'prompt' was a false positive after
      // side-panel reload (needs a click gesture, not a new folder pick).
      needsReauth = !!legacyCodex.needsReauth && legacyCodex.permission === 'denied';
      permission = needsReauth ? 'denied' : 'granted';
      if (needsReauth) status = 'need_auth';
      if (legacyCodex.lastResult?.error) {
        status = 'error';
        error = String(legacyCodex.lastResult.error);
      }
      lastResult = legacyCodex.lastResult || null;
      if (legacyCodex.displayName) name = adapter.defaultName;
    }

    out.push(
      normalizeSource({
        id: defaultSourceId(type),
        type,
        name,
        rootPath: adapter.pathHintDisplay || dirName,
        displayName: dirName,
        status,
        autoSync,
        lastSyncAt: lastSyncAt || Number(legacyCodex?.lastSyncAt) || 0,
        conversationCount: 0,
        error,
        handleKey: adapter.handleKey,
        permission,
        needsReauth,
        lastResult,
      }),
    );
  }

  if (out.length) {
    try {
      await chrome.storage.local.set({ [MEMORY_SOURCES_KEY]: out });
    } catch {
      /* ignore */
    }
  }
  return out;
}

const api = {
  MEMORY_SOURCES_KEY,
  RETIRED_SOURCE_TYPES,
  isRetiredSourceType,
  withoutRetiredSources,
  normalizeSource,
  loadMemorySources,
  saveMemorySources,
  patchMemorySource,
  upsertMemorySource,
  removeMemorySource,
  findSourceByType,
  connectedSources,
  latestSyncAt,
  migrateLegacySources,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonMemorySources = api;
}
