/**
 * Custom session schemes — separate from SOURCE_ADAPTERS / memorySources builtins.
 * Identity: parserId (how to read) | platform (dedupe, frozen) | family (sidebar, mutable).
 */
import { PARSER_META, suggestCustomSchemeName } from './saved-custom-detect.js';
import { loadMemorySources, saveMemorySources } from './saved-memory-sources.js';

export const CUSTOM_SCHEMES_KEY = 'lookon_custom_session_schemes_v1';
export const SCHEME_CONV_LINKS_KEY = 'lookon_scheme_conversation_links_v1';
export const CUSTOM_SCHEMES_MIGRATED_KEY = 'lookon_custom_schemes_migrated_v1';

/**
 * @typedef {{
 *   kind: 'preset' | 'upload' | 'detected',
 *   presetId?: string,
 *   dataUrl?: string,
 *   source?: string,
 * }} SchemeIcon
 *
 * @typedef {{
 *   id: string,
 *   name: string,
 *   icon: SchemeIcon,
 *   parserId: string | null,
 *   platform: string,
 *   family: string,
 *   pickMode: 'directory' | 'files',
 *   handleKey: string,
 *   rootPath: string,
 *   displayName: string,
 *   status: 'draft' | 'connected' | 'need_auth' | 'needs_parser_confirm' | 'error' | 'disconnected',
 *   autoSync: boolean,
 *   stampKey: string,
 *   fpBucket: string,
 *   lastSyncAt: number,
 *   lastResult: object | null,
 *   permission?: string,
 *   needsReauth?: boolean,
 *   error?: string | null,
 *   createdAt: number,
 *   updatedAt: number,
 * }} CustomSessionScheme
 *
 * @typedef {{ schemeId: string, conversationId: string }} SchemeConversationLink
 */

export function customStampKey(schemeId) {
  return `lookon_memory_auto_${String(schemeId || '').replace(/[^a-z0-9_-]/gi, '_')}_at`;
}

export function customFpBucket(schemeId) {
  return `custom:${String(schemeId || '').replace(/[^a-z0-9_:-]/gi, '_')}`;
}

/**
 * Sidebar family from a frozen import platform (does not mutate platform).
 * @param {string} platform
 */
export function familyFromPlatform(platform) {
  const plat = String(platform || '').trim();
  if (!plat || plat === 'custom') return 'custom';
  if (plat === 'codex') return 'chatgpt';
  const meta = PARSER_META[plat];
  if (meta?.family) return meta.family;
  return plat;
}

/**
 * Default platform for a parser (import identity).
 * @param {string | null | undefined} parserId
 */
export function platformForParser(parserId) {
  const id = String(parserId || '').trim();
  if (!id) return 'custom';
  return PARSER_META[id]?.platform || id;
}

/**
 * @param {unknown} raw
 * @returns {SchemeIcon}
 */
export function normalizeSchemeIcon(raw) {
  if (!raw || typeof raw !== 'object') {
    return { kind: 'preset', presetId: 'codex' };
  }
  const kind = ['preset', 'upload', 'detected'].includes(raw.kind) ? raw.kind : 'preset';
  const presetId = String(raw.presetId || raw.icon || 'codex').slice(0, 40);
  const dataUrl =
    typeof raw.dataUrl === 'string' && raw.dataUrl.startsWith('data:image/')
      ? raw.dataUrl.slice(0, 120_000)
      : undefined;
  return {
    kind,
    presetId,
    ...(dataUrl ? { dataUrl } : {}),
    ...(raw.source ? { source: String(raw.source).slice(0, 40) } : {}),
  };
}

/**
 * @param {unknown} raw
 * @returns {CustomSessionScheme | null}
 */
export function normalizeCustomScheme(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim().slice(0, 80);
  if (!id) return null;
  const parserId =
    raw.parserId == null || raw.parserId === ''
      ? null
      : String(raw.parserId).trim().slice(0, 40);
  // Import identity — never derive from mutable family.
  let platform = String(raw.platform || '').trim().slice(0, 40);
  if (!platform) platform = parserId ? platformForParser(parserId) : 'custom';
  let family = String(raw.family || '').trim().slice(0, 40);
  if (!family) family = familyFromPlatform(platform);
  const pickMode = raw.pickMode === 'files' ? 'files' : 'directory';
  const statusAllow = [
    'draft',
    'connected',
    'need_auth',
    'needs_parser_confirm',
    'error',
    'disconnected',
  ];
  const status = statusAllow.includes(raw.status) ? raw.status : 'disconnected';
  const handleKey = String(raw.handleKey || `custom-${id}`).slice(0, 120);
  const stampKey = String(raw.stampKey || customStampKey(id)).slice(0, 160);
  const fpBucket = String(raw.fpBucket || customFpBucket(id)).slice(0, 160);
  const now = Date.now();
  const icon =
    typeof raw.icon === 'string'
      ? normalizeSchemeIcon({ kind: 'preset', presetId: raw.icon })
      : normalizeSchemeIcon(raw.icon);

  return {
    id,
    name: String(raw.name || '自定义会话').trim().slice(0, 120) || '自定义会话',
    icon,
    parserId,
    platform,
    family,
    pickMode,
    handleKey,
    rootPath: String(raw.rootPath || '').slice(0, 400),
    displayName: String(raw.displayName || '').slice(0, 200),
    status,
    autoSync: raw.autoSync !== false,
    stampKey,
    fpBucket,
    lastSyncAt: Number(raw.lastSyncAt) || 0,
    lastResult: raw.lastResult && typeof raw.lastResult === 'object' ? raw.lastResult : null,
    permission: raw.permission ? String(raw.permission) : undefined,
    needsReauth: !!raw.needsReauth,
    error: raw.error != null ? String(raw.error).slice(0, 400) : null,
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now,
  };
}

/**
 * @param {unknown} list
 * @returns {CustomSessionScheme[]}
 */
export function normalizeCustomSchemeList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const row = normalizeCustomScheme(raw);
    if (!row || seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

export async function loadCustomSchemes(storage = chrome.storage.local) {
  try {
    const data = await storage.get(CUSTOM_SCHEMES_KEY);
    return normalizeCustomSchemeList(data?.[CUSTOM_SCHEMES_KEY]);
  } catch {
    return [];
  }
}

export async function saveCustomSchemes(list, storage = chrome.storage.local) {
  const next = normalizeCustomSchemeList(list);
  await storage.set({ [CUSTOM_SCHEMES_KEY]: next });
  return next;
}

export async function upsertCustomScheme(input, storage = chrome.storage.local) {
  const list = await loadCustomSchemes(storage);
  const row = normalizeCustomScheme({
    ...input,
    updatedAt: Date.now(),
    createdAt: input?.createdAt || Date.now(),
  });
  if (!row) throw Object.assign(new Error('invalid_scheme'), { code: 'invalid_scheme' });
  const idx = list.findIndex((s) => s.id === row.id);
  if (idx >= 0) {
    // Freeze platform from existing row — callers must not rewrite import identity.
    list[idx] = normalizeCustomScheme({
      ...list[idx],
      ...row,
      platform: list[idx].platform,
      id: list[idx].id,
      handleKey: list[idx].handleKey || row.handleKey,
      stampKey: list[idx].stampKey || row.stampKey,
      fpBucket: list[idx].fpBucket || row.fpBucket,
      createdAt: list[idx].createdAt,
      updatedAt: Date.now(),
    });
  } else {
    list.push(row);
  }
  return saveCustomSchemes(list, storage);
}

/**
 * Patch mutable display fields (family / name / icon / sync meta / parserId).
 * Never changes id, handleKey, stampKey, fpBucket.
 * platform is frozen once set to a non-`custom` value; may be set once when still `custom`.
 */
export async function patchCustomSchemeDisplay(id, patch = {}, storage = chrome.storage.local) {
  const list = await loadCustomSchemes(storage);
  const idx = list.findIndex((s) => s.id === String(id || ''));
  if (idx < 0) return list;
  const prev = list[idx];
  let platform = prev.platform;
  if (
    (!platform || platform === 'custom') &&
    patch.platform &&
    String(patch.platform) !== 'custom'
  ) {
    platform = String(patch.platform).slice(0, 40);
  }
  const next = normalizeCustomScheme({
    ...prev,
    name: patch.name ?? prev.name,
    icon: patch.icon ?? prev.icon,
    family: patch.family ?? prev.family,
    autoSync: patch.autoSync ?? prev.autoSync,
    status: patch.status ?? prev.status,
    displayName: patch.displayName ?? prev.displayName,
    rootPath: patch.rootPath ?? prev.rootPath,
    lastSyncAt: patch.lastSyncAt ?? prev.lastSyncAt,
    lastResult: patch.lastResult !== undefined ? patch.lastResult : prev.lastResult,
    permission: patch.permission ?? prev.permission,
    needsReauth: patch.needsReauth ?? prev.needsReauth,
    error: patch.error !== undefined ? patch.error : prev.error,
    parserId: patch.parserId !== undefined ? patch.parserId : prev.parserId,
    pickMode: patch.pickMode ?? prev.pickMode,
    platform,
    id: prev.id,
    handleKey: prev.handleKey,
    stampKey: prev.stampKey,
    fpBucket: prev.fpBucket,
    createdAt: prev.createdAt,
    updatedAt: Date.now(),
  });
  list[idx] = next;
  return saveCustomSchemes(list, storage);
}

export async function removeCustomScheme(id, storage = chrome.storage.local) {
  const sid = String(id || '');
  const list = await loadCustomSchemes(storage);
  const next = list.filter((s) => s.id !== sid);
  await saveCustomSchemes(next, storage);
  const links = await loadSchemeConversationLinks(storage);
  await saveSchemeConversationLinks(
    links.filter((l) => l.schemeId !== sid),
    storage,
  );
  return next;
}

export async function getCustomScheme(id, storage = chrome.storage.local) {
  const list = await loadCustomSchemes(storage);
  return list.find((s) => s.id === String(id || '')) || null;
}

/** @param {unknown} list */
export function normalizeSchemeLinks(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const schemeId = String(raw?.schemeId || '').slice(0, 80);
    const conversationId = String(raw?.conversationId || '').slice(0, 120);
    if (!schemeId || !conversationId) continue;
    const key = `${schemeId}\0${conversationId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ schemeId, conversationId });
  }
  return out;
}

export async function loadSchemeConversationLinks(storage = chrome.storage.local) {
  try {
    const data = await storage.get(SCHEME_CONV_LINKS_KEY);
    return normalizeSchemeLinks(data?.[SCHEME_CONV_LINKS_KEY]);
  } catch {
    return [];
  }
}

export async function saveSchemeConversationLinks(list, storage = chrome.storage.local) {
  const next = normalizeSchemeLinks(list);
  await storage.set({ [SCHEME_CONV_LINKS_KEY]: next });
  return next;
}

/**
 * Link conversation to scheme (many-to-many). Idempotent.
 */
export async function linkConversationToScheme(schemeId, conversationId, storage = chrome.storage.local) {
  const links = await loadSchemeConversationLinks(storage);
  const sid = String(schemeId || '');
  const cid = String(conversationId || '');
  if (!sid || !cid) return links;
  if (links.some((l) => l.schemeId === sid && l.conversationId === cid)) return links;
  links.push({ schemeId: sid, conversationId: cid });
  return saveSchemeConversationLinks(links, storage);
}

/**
 * Conversations visible for a sidebar family via scheme links ∪ platform fallback.
 * @param {string} family
 * @param {Array<{ id: string, platform?: string }>} conversations
 * @param {CustomSessionScheme[]} schemes
 * @param {SchemeConversationLink[]} links
 */
export function filterConversationsForFamily(family, conversations, schemes, links) {
  const fam = String(family || '');
  if (!fam || fam === 'all') return conversations || [];
  const schemeIds = new Set(
    (schemes || []).filter((s) => s.family === fam).map((s) => s.id),
  );
  const linkedConvIds = new Set(
    (links || []).filter((l) => schemeIds.has(l.schemeId)).map((l) => l.conversationId),
  );
  const platforms = new Set(
    (schemes || []).filter((s) => s.family === fam).map((s) => s.platform),
  );
  // Also match builtin family platforms when no custom schemes own the family.
  return (conversations || []).filter((c) => {
    if (linkedConvIds.has(c.id)) return true;
    if (platforms.has(String(c.platform || ''))) return true;
    return false;
  });
}

/**
 * Dedupe conversations for aggregate lists (one row per conversation id).
 * @param {Array<{ id: string }>} conversations
 */
export function dedupeConversationsById(conversations) {
  const out = [];
  const seen = new Set();
  for (const c of conversations || []) {
    const id = String(c?.id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(c);
  }
  return out;
}

/**
 * Map legacy memorySources type=custom → schemes. Idempotent / re-runnable.
 * Keeps id, handleKey, platform, stamp/fp keys. Leaves custom rows in memorySources
 * marked migrated via scheme presence (same id) — optional prune later.
 *
 * @param {{ detectParserId?: (source: object) => string | null | Promise<string | null> }} [opts]
 */
export async function migrateCustomSourcesToSchemes(opts = {}, storage = chrome.storage.local) {
  const existing = await loadCustomSchemes(storage);
  const byId = new Map(existing.map((s) => [s.id, s]));
  let sources = [];
  try {
    sources = await loadMemorySources();
  } catch {
    sources = [];
  }
  const customs = (sources || []).filter((s) => s.type === 'custom' && s.id);
  let changed = false;

  for (const src of customs) {
    if (byId.has(src.id)) continue;
    let parserId = null;
    if (typeof opts.detectParserId === 'function') {
      try {
        parserId = await opts.detectParserId(src);
      } catch {
        parserId = null;
      }
    }
    // Prefer frozen platform from legacy source; do not rewrite from family guess.
    const platform = String(src.platform || '').trim() || (parserId ? platformForParser(parserId) : 'custom');
    const family = familyFromPlatform(platform);
    const needsConfirm = !parserId;
    const name =
      String(src.name || '').trim() ||
      suggestCustomSchemeName({
        folderName: src.displayName || src.rootPath,
        parserLabel: parserId ? PARSER_META[parserId]?.label : '',
        existingNames: [...byId.values()].map((s) => s.name),
      });

    const scheme = normalizeCustomScheme({
      id: src.id,
      name,
      icon: { kind: 'preset', presetId: String(src.icon || platform || 'codex') },
      parserId,
      platform,
      family,
      pickMode: src.displayName || src.rootPath ? 'directory' : 'files',
      handleKey: src.handleKey || `custom-${src.id}`,
      rootPath: src.rootPath || '',
      displayName: src.displayName || '',
      status: needsConfirm
        ? 'needs_parser_confirm'
        : src.status === 'connected'
          ? 'connected'
          : src.status === 'need_auth'
            ? 'need_auth'
            : 'disconnected',
      autoSync: src.autoSync !== false,
      stampKey: customStampKey(src.id),
      fpBucket: customFpBucket(src.id),
      lastSyncAt: src.lastSyncAt || 0,
      lastResult: src.lastResult || null,
      permission: src.permission,
      needsReauth: src.needsReauth,
      error: src.error,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    if (scheme) {
      byId.set(scheme.id, scheme);
      changed = true;
    }
  }

  const next = [...byId.values()];
  if (changed) await saveCustomSchemes(next, storage);
  try {
    await storage.set({ [CUSTOM_SCHEMES_MIGRATED_KEY]: Date.now() });
  } catch {
    /* ignore */
  }
  return next;
}

/**
 * Ensure migration ran at least once this session / install.
 */
export async function ensureCustomSchemesMigrated(opts = {}, storage = chrome.storage.local) {
  // Always re-run migrate (idempotent) so new custom sources created before
  // scheme UI still land in the scheme store.
  return migrateCustomSourcesToSchemes(opts, storage);
}

/**
 * Platforms that belong to custom scheme stamps (for incremental local-session checks).
 * @param {CustomSessionScheme[]} schemes
 */
export function platformsForCustomSchemes(schemes) {
  return [...new Set((schemes || []).map((s) => s.platform).filter(Boolean))];
}

/**
 * Resolve stamp key → platforms including custom schemes.
 * @param {string} stampKey
 * @param {CustomSessionScheme[]} schemes
 */
export function platformsForCustomStampKey(stampKey, schemes) {
  const key = String(stampKey || '');
  const hit = (schemes || []).find((s) => s.stampKey === key);
  return hit?.platform ? [hit.platform] : null;
}

const api = {
  CUSTOM_SCHEMES_KEY,
  SCHEME_CONV_LINKS_KEY,
  CUSTOM_SCHEMES_MIGRATED_KEY,
  customStampKey,
  customFpBucket,
  familyFromPlatform,
  platformForParser,
  normalizeSchemeIcon,
  normalizeCustomScheme,
  normalizeCustomSchemeList,
  loadCustomSchemes,
  saveCustomSchemes,
  upsertCustomScheme,
  patchCustomSchemeDisplay,
  removeCustomScheme,
  getCustomScheme,
  normalizeSchemeLinks,
  loadSchemeConversationLinks,
  saveSchemeConversationLinks,
  linkConversationToScheme,
  filterConversationsForFamily,
  dedupeConversationsById,
  migrateCustomSourcesToSchemes,
  ensureCustomSchemesMigrated,
  platformsForCustomSchemes,
  platformsForCustomStampKey,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonCustomSchemes = api;
}
