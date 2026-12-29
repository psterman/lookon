import { chatOnce, refreshAccessToken, createChat, purgeChatsNamed } from './src/providers/kimi-core.js';
import { openaiChatOnce, normalizeChatMessages } from './src/providers/openai-core.js';
import { listProviders, providerById as builtinProviderById } from './src/providers/providers.js';
import {
  CUSTOM_PROVIDERS_KEY,
  isCustomProviderId,
  loadCustomProviders,
  upsertCustomProvider,
  removeCustomProvider,
  toLaneShape,
  toRuntimeProvider,
  isCustomProviderReady,
  originPatternFromBaseUrl,
  normalizeCustomBaseUrl,
} from './src/providers/custom-providers.js';
import {
  allowPublicFallback,
  makeFallbackConfirmationError,
} from './src/privacy/privacy-fallback.js';
import { sanitizeUrlForJina } from './src/providers/jina-url.js';
import { UI_LANG_KEY, detectUiLang, normalizeUiLang, tIn } from './src/i18n/i18n.js';
import './src/saved/saved-background.js';
import {
  ensureBiliHosts,
  hasBiliHostAccess,
  loadActiveBiliTranscript,
  seekBiliTab,
  nowBiliTab,
  packageMarkdownFromState,
  categoryFolderTitle,
  BILI_HOST_ORIGINS,
} from './src/video/bili-fetch.js';
import {
  ensureYtHosts,
  hasYtHostAccess,
  loadActiveYtTranscript,
  seekYtTab,
  nowYtTab,
  packageMarkdownFromState as packageYtMarkdownFromState,
  categoryFolderTitle as ytCategoryFolderTitle,
  YT_HOST_ORIGINS,
} from './src/video/yt-fetch.js';
import {
  ensureOpenvidHosts,
  hasOpenvidHostAccess,
  loadActiveOpenvidTranscript,
  seekOpenvidTab,
  readOpenvidTabTime,
  packageMarkdownFromState as packageOpenvidMarkdownFromState,
  categoryFolderTitle as openvidCategoryFolderTitle,
  OPENVID_HOST_ORIGINS,
} from './src/video/openvid-fetch.js';
import { createFolder, listFolders, listRecords, saveRecord } from './src/saved/saved-store.js';
import {
  listConversations,
  listMessages,
  conversationActivityMs,
  summarizeMemoryStats,
  MEMORY_SCHEMA_VERSION,
  MEMORY_MIGRATION_VERSION,
} from './src/saved/saved-memory-store.js';
import {
  buildDomainsInventory,
  getDomain,
  EXPORTABLE_DOMAINS,
  stripSecrets,
} from './src/sync/lookon-data-domains.js';
import { normalizeOverview } from './src/video/bili-core.js';
import { bootForumVdirBackground } from './src/forum-vdir/forum-vdir-background.js';
import { bootForumVideoBackground } from './src/forum-video/forum-video-background.js';

async function resolveUiLang(payload) {
  const fromPayload = normalizeUiLang(payload && payload.uiLang);
  if (fromPayload) return fromPayload;
  try {
    const data = await chrome.storage.local.get(UI_LANG_KEY);
    const stored = normalizeUiLang(data[UI_LANG_KEY]);
    if (stored) return stored;
  } catch {
    /* ignore */
  }
  return detectUiLang();
}
import {
  raccoonOauthStart,
  raccoonOauthPoll,
  raccoonOauthCancel,
  raccoonConfirmIam,
  raccoonChatHeaders,
  isIamConfirmRequired,
  RACCOON_LLM_BASE,
} from './src/providers/raccoon-core.js';
import { zenOauthStart, zenOauthPoll, ZEN_CHAT_BASE } from './src/providers/zen-core.js';
import {
  workbuddyOauthStart,
  workbuddyOauthPoll,
  workbuddyOauthRefresh,
  workbuddyFetchModels,
  workbuddyChatHeaders,
  WB_CHAT_BASE,
  WB_DEFAULT_MODEL,
  WB_UA,
} from './src/providers/workbuddy-core.js';
import { chromeAiAvailability } from './src/providers/chrome-ai-core.js';
import {
  isGoogleChromeBrowser,
  chromeAiLaneVisibility,
  applyChromeAiLane,
  CHROME_DOWNLOAD_URL,
} from './src/providers/chrome-ai-gate.js';
import { zenOauthRefresh } from './src/providers/zen-core.js';
import {
  UPDATE_PENDING_KEY,
  normalizePending,
  pendingFromDetails,
} from './src/shared/update-core.js';
import {
  ANNOUNCE_URL,
  BUNDLED_ANNOUNCE_PATH,
  ANNOUNCE_CACHE_KEY,
  ANNOUNCE_FETCHED_AT_KEY,
  ANNOUNCE_TTL_MS,
  UPDATE_CHECK_AT_KEY,
  UPDATE_CHECK_TTL_MS,
  JUST_UPDATED_KEY,
  normalizeAnnounce,
  normalizeJustUpdated,
  preferNewerAnnounce,
} from './src/shared/announce-core.js';
import {
  PENDING_ASK_KEY,
  SELECTION_BAR_PREF_KEY,
  SEL_BAR_DENY_KEY,
  buildPendingAskPayload,
  listBarTemplates,
  selectionBarEnabled,
  isSelectionBarHostDenied,
} from './src/page/selection-ask-core.js';
import {
  AUTO_QUOTE_KEY,
  QUOTE_SELECTION_KEY,
  QUOTE_SELECTION_META_KEY,
  MAX_OUT_TOKENS_KEY,
  autoQuoteEnabled,
  normalizeMaxOutTokens,
} from './src/shared/chat-prefs-core.js';

async function resolveMaxOutTokens() {
  try {
    const data = await chrome.storage.local.get(MAX_OUT_TOKENS_KEY);
    return normalizeMaxOutTokens(data[MAX_OUT_TOKENS_KEY]);
  } catch {
    return normalizeMaxOutTokens(undefined);
  }
}
import {
  PAGE_FAB_PREF_KEY,
  PAGE_FAB_DENY_KEY,
  pageFabEnabled,
  isPageFabPageDenied,
  buildScreenshotAskText,
  SCREENSHOT_DEFAULT_QUESTION,
  providerVisionNote,
  normalizeCropRect,
  cropSourceRect,
} from './src/page/page-tools-core.js';

const KIMI_TAB_URLS = ['https://www.kimi.com/*', 'https://*.kimi.com/*', 'https://kimi.moonshot.cn/*'];
/** Kimi SPA white-screens if generic page scripts mount on home/chat — never auto-inject. */
const KIMI_EXCLUDE_MATCHES = [
  'https://kimi.com/*',
  'https://*.kimi.com/*',
  'https://kimi.moonshot.cn/*',
  'https://chatgpt.com/*',
  'https://*.chatgpt.com/*',
  'https://chat.openai.com/*',
  'https://*.chat.openai.com/*',
  'https://gemini.google.com/*',
];
const LOGIN_URL = 'https://www.kimi.com/';

function isKimiSiteUrl(url) {
  try {
    return /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$|^(www\.)?(chatgpt\.com|chat\.openai\.com)$|^gemini\.google\.com$/.test(
      new URL(String(url || '')).hostname,
    );
  } catch {
    return false;
  }
}
const STORE_KEY = 'kimi_refresh_token';
/** One reusable Kimi chat for Lookon — TTL recreate flooded the left history with 过目阅读. */
const KIMI_CHAT_ID_KEY = 'kimi_lookon_chat_id';
const KIMI_PURGE_BLANK_KEY = 'kimi_lookon_purge_blank_v1';
const LOOKON_CHAT_NAMES = ['过目阅读', 'Lookon', 'OneTone 阅读'];
const ACTIVE_PROVIDER_KEY = 'active_provider';
const ACTIVE_MODEL_KEY = 'active_model';
const READY_KEY = 'provider_ready';
const RACCOON_CREDS_KEY = 'raccoon_creds';
const RACCOON_PENDING_KEY = 'raccoon_pending';
const ZEN_CREDS_KEY = 'zen_creds';
const ZEN_PENDING_KEY = 'zen_pending';
const WB_CREDS_KEY = 'workbuddy_creds';
const WB_PENDING_KEY = 'workbuddy_pending';
const WB_MODELS_KEY = 'workbuddy_models';
/** Chrome sync：仅偏好，不含 Token / API Key */
const GUOMU_PREF_KEY = 'guomuPref';
const CLIPS_KEY = 'guomu_clips';
const CLIP_PREFS_KEY = 'guomu_clip_prefs';
const GUOMU_PORTAL_URL = 'https://my.onetone.app/';
const MAX_CLIPS = 40;
/** 过目站联动总开关：默认关；开启后才申请官网权限 / 注入桥 / 剪藏菜单 */
  const PORTAL_INTEGRATION_KEY = 'lookon_portal_integration';
  const PORTAL_INTEGRATION_MIGRATED_KEY = 'lookon_portal_integration_migrated_v1';
  const PORTAL_IDENTITY_KEY = 'lookon_portal_identity';
  const PORTAL_ORIGINS = ['https://my.onetone.app/*', 'https://onetone.pages.dev/*'];
  const PORTAL_BRIDGE_SCRIPT_ID = 'lookon-portal-bridge';
  const PENDING_PAGE_INTERPRET_KEY = 'lookon_pending_page_interpret';

async function hasPortalIntegration() {
  try {
    const data = await chrome.storage.local.get(PORTAL_INTEGRATION_KEY);
    return data[PORTAL_INTEGRATION_KEY] === true;
  } catch {
    return false;
  }
}

async function readPortalIdentity() {
  try {
    const data = await chrome.storage.local.get(PORTAL_IDENTITY_KEY);
    const raw = data[PORTAL_IDENTITY_KEY];
    if (!raw || typeof raw !== 'object') return null;
    return {
      userId: String(raw.userId || '').trim(),
      email: String(raw.email || '').trim(),
      displayName: String(raw.displayName || '').trim(),
      avatarUrl: String(raw.avatarUrl || '').trim(),
      updatedAt: Number(raw.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

async function savePortalIdentity(payload = {}) {
  if (!(await hasPortalIntegration())) {
    return { ok: false, code: 'portal_integration_off' };
  }
  const next = {
    userId: String(payload.userId || '').trim().slice(0, 80),
    email: String(payload.email || '').trim().slice(0, 160),
    displayName: String(payload.displayName || '').trim().slice(0, 40),
    avatarUrl: String(payload.avatarUrl || '').trim().slice(0, 220000),
    updatedAt: Date.now(),
  };
  if (!next.userId && !next.email && !next.displayName) {
    return { ok: false, error: 'empty_identity' };
  }
  // 仅允许 http(s) 或 data:image 头像，避免任意脚本串
  if (
    next.avatarUrl &&
    !/^(https?:\/\/|data:image\/(jpeg|jpg|png|webp|gif);base64,)/i.test(next.avatarUrl)
  ) {
    next.avatarUrl = '';
  }
  await chrome.storage.local.set({ [PORTAL_IDENTITY_KEY]: next });
  return { ok: true, identity: next };
}

async function hasPortalOriginsGranted() {
  try {
    return !!(await chrome.permissions.contains({ origins: PORTAL_ORIGINS }));
  } catch {
    return false;
  }
}

async function requestPortalOrigins() {
  try {
    if (await hasPortalOriginsGranted()) return true;
    return !!(await chrome.permissions.request({ origins: PORTAL_ORIGINS }));
  } catch {
    return false;
  }
}

/** 开关为开但未持有官网权限 → 回退关闭，避免「开着却无桥」 */
async function reconcilePortalIntegrationPermission() {
  if (!(await hasPortalIntegration())) return false;
  if (await hasPortalOriginsGranted()) return true;
  await setPortalIntegration(false);
  return false;
}

async function registerPortalContentScript() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [PORTAL_BRIDGE_SCRIPT_ID] }).catch(() => {});
    await chrome.scripting.registerContentScripts([
      {
        id: PORTAL_BRIDGE_SCRIPT_ID,
        matches: PORTAL_ORIGINS,
        js: ['src/page/content-bridge.js'],
        runAt: 'document_start',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
}

async function unregisterPortalContentScript() {
  if (!chrome.scripting || !chrome.scripting.unregisterContentScripts) return;
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [PORTAL_BRIDGE_SCRIPT_ID] });
  } catch {
    /* ignore */
  }
}

/**
 * 开启/关闭过目站联动。开启须用户手势下 request 官网权限。
 * @returns {{ ok:boolean, enabled:boolean, code?:string, error?:string }}
 */
/** 刷新已开过目站标签，清掉关联动后仍残留的旧 content-bridge。不检查联动开关。 */
async function reloadOpenPortalTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: PORTAL_TAB_URLS });
  } catch {
    return { reloaded: 0 };
  }
  let n = 0;
  for (const tab of tabs) {
    if (!tab || tab.id == null || !isPortalTabUrl(tab.url)) continue;
    try {
      await chrome.tabs.reload(tab.id);
      n += 1;
    } catch {
      /* ignore */
    }
  }
  return { reloaded: n };
}

async function setPortalIntegration(enable) {
  if (!enable) {
    await chrome.storage.local.set({ [PORTAL_INTEGRATION_KEY]: false });
    try {
      await chrome.storage.local.remove(PORTAL_IDENTITY_KEY);
    } catch {
      /* ignore */
    }
    await unregisterPortalContentScript();
    try {
      await chrome.permissions.remove({ origins: PORTAL_ORIGINS });
    } catch {
      /* ignore */
    }
    await reloadOpenPortalTabs().catch(() => {});
    await ensureContextMenus();
    await refreshClipBadge(0);
    return { ok: true, enabled: false };
  }
  const granted = await requestPortalOrigins();
  if (!granted) {
    return {
      ok: false,
      enabled: false,
      code: 'portal_permission_denied',
      error: '未授予过目站权限，无法开启联动',
    };
  }
  await chrome.storage.local.set({ [PORTAL_INTEGRATION_KEY]: true });
  await registerPortalContentScript();
  await ensureContextMenus();
  await ensurePortalBridges().catch(() => {});
  await refreshClipBadge();
  return { ok: true, enabled: true };
}

/** 升级时：已有剪藏队列或栏目偏好 → 一次性打开联动，避免丢功能 */
async function migratePortalIntegrationIfNeeded(details) {
  try {
    const mark = await chrome.storage.local.get(PORTAL_INTEGRATION_MIGRATED_KEY);
    if (mark[PORTAL_INTEGRATION_MIGRATED_KEY] === true) return;
    const reason = details && details.reason;
    if (reason === 'update') {
      const store = await chrome.storage.local.get([CLIPS_KEY, CLIP_PREFS_KEY, PORTAL_INTEGRATION_KEY]);
      if (store[PORTAL_INTEGRATION_KEY] === true) {
        await chrome.storage.local.set({ [PORTAL_INTEGRATION_MIGRATED_KEY]: true });
        return;
      }
      const clips = Array.isArray(store[CLIPS_KEY]) ? store[CLIPS_KEY] : [];
      const prefs = store[CLIP_PREFS_KEY];
      const hasPrefs =
        prefs &&
        typeof prefs === 'object' &&
        (prefs.columnKey || (Array.isArray(prefs.columns) && prefs.columns.length));
      if (clips.length || hasPrefs) {
        await chrome.storage.local.set({
          [PORTAL_INTEGRATION_KEY]: true,
          [PORTAL_INTEGRATION_MIGRATED_KEY]: true,
        });
        await registerPortalContentScript().catch(() => {});
        return;
      }
    }
    await chrome.storage.local.set({ [PORTAL_INTEGRATION_MIGRATED_KEY]: true });
  } catch {
    /* ignore */
  }
}

async function readGuomuSyncPref() {
  try {
    if (!(await hasPortalIntegration())) return null;
    const data = await chrome.storage.sync.get(GUOMU_PREF_KEY);
    const p = data[GUOMU_PREF_KEY];
    if (!p || typeof p !== 'object') return null;
    return {
      preferExtension: !!p.preferExtension,
      providerId: typeof p.providerId === 'string' ? p.providerId : '',
      columnKey: typeof p.columnKey === 'string' ? p.columnKey : '',
      openPortalOnClip: p.openPortalOnClip === true,
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : '',
    };
  } catch {
    return null;
  }
}

async function writeGuomuSyncPref({
  providerId,
  preferExtension = true,
  columnKey,
  openPortalOnClip,
} = {}) {
  const clipPrefs = await getClipPrefs().catch(() => ({
    columnKey: '',
    openPortalOnClip: false,
  }));
  const next = {
    preferExtension: preferExtension !== false,
    providerId: providerId || (await getActiveProviderId()),
    columnKey:
      columnKey != null ? String(columnKey) : String(clipPrefs.columnKey || ''),
    openPortalOnClip:
      openPortalOnClip != null ? !!openPortalOnClip : !!clipPrefs.openPortalOnClip,
    updatedAt: new Date().toISOString(),
  };
  if (!(await hasPortalIntegration())) {
    return { ...next, skipped: true };
  }
  try {
    await chrome.storage.sync.set({ [GUOMU_PREF_KEY]: next });
  } catch {
    /* sync unavailable / quota */
  }
  return next;
}

async function storedRefresh() {
  const data = await chrome.storage.local.get(STORE_KEY);
  return data[STORE_KEY] || '';
}

async function saveRefresh(token) {
  if (!token) {
    await chrome.storage.local.remove(STORE_KEY);
    return;
  }
  await chrome.storage.local.set({ [STORE_KEY]: token });
}

async function getReadyMap() {
  const data = await chrome.storage.local.get(READY_KEY);
  return data[READY_KEY] && typeof data[READY_KEY] === 'object' ? data[READY_KEY] : {};
}

async function setProviderReady(id, ready) {
  const map = await getReadyMap();
  if (ready) map[id] = true;
  else delete map[id];
  await chrome.storage.local.set({ [READY_KEY]: map });
  if (ready) await writeGuomuSyncPref({ providerId: id, preferExtension: true });
}

async function getRaccoonCreds() {
  const data = await chrome.storage.local.get(RACCOON_CREDS_KEY);
  return data[RACCOON_CREDS_KEY] || null;
}

async function saveRaccoonCreds(creds) {
  if (!creds || !creds.accessToken) {
    await chrome.storage.local.remove(RACCOON_CREDS_KEY);
    await setProviderReady('raccoon', false);
    return;
  }
  await chrome.storage.local.set({ [RACCOON_CREDS_KEY]: creds });
  await setProviderReady('raccoon', true);
}

async function getZenCreds() {
  const data = await chrome.storage.local.get(ZEN_CREDS_KEY);
  return data[ZEN_CREDS_KEY] || null;
}

async function saveZenCreds(creds) {
  if (!creds || !creds.accessToken) {
    await chrome.storage.local.remove([ZEN_CREDS_KEY, ZEN_PENDING_KEY]);
    await setProviderReady('opencode_zen', false);
    return;
  }
  await chrome.storage.local.set({ [ZEN_CREDS_KEY]: creds });
  await setProviderReady('opencode_zen', true);
}

async function getWorkbuddyCreds() {
  const data = await chrome.storage.local.get(WB_CREDS_KEY);
  return data[WB_CREDS_KEY] || null;
}

async function saveWorkbuddyCreds(creds) {
  if (!creds || !creds.accessToken) {
    await chrome.storage.local.remove([WB_CREDS_KEY, WB_PENDING_KEY, WB_MODELS_KEY]);
    await setProviderReady('workbuddy', false);
    return;
  }
  await chrome.storage.local.set({ [WB_CREDS_KEY]: creds });
  await setProviderReady('workbuddy', true);
}

async function getWorkbuddyModels() {
  const data = await chrome.storage.local.get(WB_MODELS_KEY);
  const list = data[WB_MODELS_KEY];
  return Array.isArray(list) ? list : [];
}

/** Chrome 禁止扩展 fetch 自定义 User-Agent；CodeBuddy /v3/config 缺 UA 会 12403。 */
const WB_UA_RULE = 77202;
async function ensureWorkbuddyUaRule() {
  const dnr = chrome.declarativeNetRequest;
  if (!dnr || !dnr.updateSessionRules) return false;
  try {
    await dnr.updateSessionRules({
      removeRuleIds: [WB_UA_RULE],
      addRules: [
        {
          id: WB_UA_RULE,
          priority: 100,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'user-agent', operation: 'set', value: WB_UA }],
          },
          condition: {
            urlFilter: '||copilot.tencent.com/',
            resourceTypes: ['xmlhttprequest', 'other'],
          },
        },
      ],
    });
    return true;
  } catch (e) {
    console.warn('[lookon] workbuddy UA DNR failed', e && e.message);
    return false;
  }
}

async function workbuddyFetch(url, opts) {
  await ensureWorkbuddyUaRule();
  const next = { ...(opts || {}) };
  if (next.headers && typeof next.headers === 'object' && !(next.headers instanceof Headers)) {
    const h = { ...next.headers };
    delete h['User-Agent'];
    delete h['user-agent'];
    next.headers = h;
  }
  return fetch(url, next);
}

async function refreshWorkbuddyModels(creds) {
  await ensureWorkbuddyUaRule();
  const r = await workbuddyFetchModels(creds, workbuddyFetch);
  if (!r.ok || !r.models.length) {
    await chrome.storage.local.set({
      workbuddy_models_error: String(r.error || 'empty_models').slice(0, 160),
    });
    return getWorkbuddyModels();
  }
  const models = r.models.map((m) => ({
    id: m.id,
    label: m.label || m.id,
  }));
  await chrome.storage.local.set({
    [WB_MODELS_KEY]: models,
    workbuddy_models_at: Date.now(),
    workbuddy_models_error: '',
  });
  return models;
}

/** Refresh WorkBuddy access before expiry / on 401. */
async function ensureFreshWorkbuddyCreds(force = false) {
  let creds = await getWorkbuddyCreds();
  if (!creds || !creds.accessToken) return null;
  const skew = 5 * 60 * 1000;
  const exp = Number(creds.accessExpiresAt) || 0;
  const need = force || (exp > 0 && exp <= Date.now() + skew);
  if (!need) return creds;
  if (!String(creds.refreshToken || '').trim()) return creds;
  await ensureWorkbuddyUaRule();
  const r = await workbuddyOauthRefresh(creds, workbuddyFetch);
  if (r.status === 'ok' && r.creds && r.creds.accessToken) {
    const next = {
      ...creds,
      ...r.creds,
      refreshToken: r.creds.refreshToken || creds.refreshToken,
      uid: r.creds.uid || creds.uid || '',
      nickname: r.creds.nickname || creds.nickname || '',
      enterpriseId: r.creds.enterpriseId || creds.enterpriseId || '',
      domain: r.creds.domain || creds.domain || '',
    };
    await saveWorkbuddyCreds(next);
    return next;
  }
  if (r.error === 'auth_expired') {
    await saveWorkbuddyCreds(null);
    return null;
  }
  return creds;
}

async function ensureFreshZenCreds(force = false) {
  let creds = await getZenCreds();
  if (!creds || !creds.accessToken) return null;
  const skew = 5 * 60 * 1000;
  const exp = Number(creds.accessExpiresAt) || 0;
  const need = force || (exp > 0 && exp <= Date.now() + skew);
  if (!need) return creds;
  if (!String(creds.refreshToken || '').trim()) return creds;
  const r = await zenOauthRefresh(creds);
  if (r.status === 'ok' && r.creds && r.creds.accessToken) {
    const next = {
      ...creds,
      ...r.creds,
      refreshToken: r.creds.refreshToken || creds.refreshToken,
    };
    await saveZenCreds(next);
    return next;
  }
  if (r.error === 'auth_expired') {
    await saveZenCreds(null);
    return null;
  }
  return creds;
}

/** Cached custom OpenAI-compatible lanes (with apiKey). */
let customProviderRecords = [];
let customProvidersReady = false;

async function refreshCustomProviders() {
  customProviderRecords = await loadCustomProviders();
  customProvidersReady = true;
  return customProviderRecords;
}

async function ensureCustomProviders() {
  if (!customProvidersReady) await refreshCustomProviders();
  return customProviderRecords;
}

function providerById(id) {
  const builtin = builtinProviderById(id);
  if (builtin) return builtin;
  const row = customProviderRecords.find((p) => p.id === id);
  return row ? toRuntimeProvider(row) : null;
}

function listProvidersPublic() {
  const builtins = listProviders();
  const customs = customProviderRecords.map((row) => toLaneShape(row));
  return builtins.concat(customs);
}

async function getActiveProviderId() {
  await ensureCustomProviders();
  const data = await chrome.storage.local.get(ACTIVE_PROVIDER_KEY);
  const id = data[ACTIVE_PROVIDER_KEY] || 'kilo';
  return providerById(id) ? id : 'kilo';
}

async function providerModelIds(providerId) {
  await ensureCustomProviders();
  const p = providerById(providerId);
  const ids = new Set((p && p.models ? p.models : []).map((m) => m.id));
  if (p && p.defaultModel) ids.add(p.defaultModel);
  if (providerId === 'workbuddy') {
    for (const m of await getWorkbuddyModels()) {
      if (m && m.id) ids.add(m.id);
    }
  }
  return { p, ids };
}

async function getActiveModel(providerId) {
  const { p, ids } = await providerModelIds(providerId);
  const data = await chrome.storage.local.get(ACTIVE_MODEL_KEY);
  const stored = data[ACTIVE_MODEL_KEY] || '';
  if (stored && ids.has(stored)) return stored;
  return (p && p.defaultModel) || '';
}

async function setActiveProvider(providerId, modelId) {
  const { p, ids } = await providerModelIds(providerId);
  if (!p) throw Object.assign(new Error('unknown_provider'), { code: 'unknown_provider' });
  const model = modelId && ids.has(modelId) ? modelId : p.defaultModel;
  await chrome.storage.local.set({
    [ACTIVE_PROVIDER_KEY]: p.id,
    [ACTIVE_MODEL_KEY]: model,
  });
  return { ok: true, providerId: p.id, model };
}

async function findKimiTabs() {
  const tabs = await chrome.tabs.query({ url: KIMI_TAB_URLS });
  return tabs.filter((t) => t.id != null);
}

async function readRefreshFromTab(tabId) {
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      try {
        return localStorage.getItem('refresh_token') || '';
      } catch {
        return '';
      }
    },
  });
  return result || '';
}

async function syncRefreshFromOpenTabs() {
  const tabs = await findKimiTabs();
  for (const tab of tabs) {
    try {
      const token = await readRefreshFromTab(tab.id);
      if (token) {
        await saveRefresh(token);
        await setProviderReady('kimi_web', true);
        return token;
      }
    } catch {
      /* tab may be restricted */
    }
  }
  return '';
}

async function ensureRefreshToken() {
  // 不自动从已开 Kimi 标签偷读；须用户点「开通/同步」或 sync 消息
  const token = await storedRefresh();
  if (token) {
    await setProviderReady('kimi_web', true);
    return token;
  }
  return '';
}

async function isProviderReady(id) {
  if (id === 'kimi_web') return !!(await ensureRefreshToken());
  if (id === 'raccoon') {
    const c = await getRaccoonCreds();
    return !!(c && c.accessToken);
  }
  if (id === 'opencode_zen') {
    const c = await ensureFreshZenCreds();
    return !!(c && c.accessToken);
  }
  if (id === 'workbuddy') {
    const c = await ensureFreshWorkbuddyCreds();
    return !!(c && c.accessToken);
  }
  if (isCustomProviderId(id)) {
    await ensureCustomProviders();
    const row = customProviderRecords.find((p) => p.id === id);
    return isCustomProviderReady(row);
  }
  const map = await getReadyMap();
  return !!map[id];
}

function withTimeout(promise, ms, fallback) {
  let timer = 0;
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function status() {
  // 网页已登录成功时，侧栏关闭/刷新也可能漏掉 token：每次 status 顺带试一次
  // 网络挂起不能拖死整份 providers（否则侧栏「通道与模型」空白）
  let wbPending = null;
  try {
    const store = await chrome.storage.local.get(WB_PENDING_KEY);
    wbPending = store[WB_PENDING_KEY] || null;
    if (wbPending) {
      if (!wbBgPollTimer) startWorkbuddyBgPoll();
      const polled = await withTimeout(pollWorkbuddy({}), 2500, { status: 'pending' });
      if (polled.status === 'ok') wbPending = null;
      else if (polled.status === 'pending') {
        const again = await chrome.storage.local.get(WB_PENDING_KEY);
        wbPending = again[WB_PENDING_KEY] || null;
      } else {
        wbPending = null;
      }
    }
  } catch {
    /* ignore poll errors in status */
  }
  // OpenCode：同 WorkBuddy，status 顺带捞一次，避免授权页回来侧栏已停轮询
  try {
    const store = await chrome.storage.local.get(ZEN_PENDING_KEY);
    if (store[ZEN_PENDING_KEY]) {
      if (!zenBgPollTimer) startZenBgPoll();
      await withTimeout(pollZen({}), 2500, { status: 'pending' });
    }
  } catch {
    /* ignore */
  }
  // 商汤：同 Zen，status 顺带捞一次；侧栏 showQr 曾误清 pendingId 时后台仍能完成开通
  let raccoonPending = null;
  try {
    const store = await chrome.storage.local.get(RACCOON_PENDING_KEY);
    raccoonPending = store[RACCOON_PENDING_KEY] || null;
    if (raccoonPending) {
      if (!raccoonBgPollTimer) startRaccoonBgPoll();
      const polled = await withTimeout(pollRaccoon({}), 2500, { status: 'pending' });
      if (polled.status === 'ok') raccoonPending = null;
      else if (polled.status === 'pending') {
        const again = await chrome.storage.local.get(RACCOON_PENDING_KEY);
        raccoonPending = again[RACCOON_PENDING_KEY] || null;
      } else {
        raccoonPending = null;
      }
    }
  } catch {
    /* ignore */
  }

  const providerId = await getActiveProviderId();
  const model = await getActiveModel(providerId);
  const kimiReady = !!(await withTimeout(ensureRefreshToken(), 2000, ''));
  const raccoonReady = !!(await withTimeout(isProviderReady('raccoon'), 1500, false));
  const zenReady = !!(await withTimeout(isProviderReady('opencode_zen'), 2000, false));
  let wbReady = !!(await withTimeout(isProviderReady('workbuddy'), 2500, false));
  let wbModels = await getWorkbuddyModels();
  let wbModelsError = '';
  if (wbReady) {
    const at = Number((await chrome.storage.local.get('workbuddy_models_at')).workbuddy_models_at) || 0;
    const stale = !wbModels.length || Date.now() - at > 10 * 60 * 1000;
    if (stale) {
      try {
        const creds = await withTimeout(ensureFreshWorkbuddyCreds(), 2500, null);
        if (creds && creds.accessToken) {
          const next = await withTimeout(refreshWorkbuddyModels(creds), 4000, []);
          if (next.length) wbModels = next;
        }
      } catch (e) {
        wbModelsError = String((e && e.message) || e).slice(0, 120);
      }
    }
    if (!wbModelsError) {
      wbModelsError =
        String(
          (await chrome.storage.local.get('workbuddy_models_error')).workbuddy_models_error || ''
        ).trim();
    }
  }
  const readyMap = await getReadyMap();
  await ensureCustomProviders();
  const chromeAvail = await chromeAiAvailability().catch(() => ({ ready: false }));
  const chromeDevice =
    (await chrome.storage.local.get('lookon_chrome_ai_device')).lookon_chrome_ai_device || null;
  const chromeProgress =
    (await chrome.storage.local.get('lookon_chrome_ai_progress')).lookon_chrome_ai_progress || null;
  // 仅在明确 unavailable 且非进行中时标不支持；避免一次失败锁死「未开通」
  const chromeBusy = !!(
    chromeProgress &&
    /^(checking|downloading|need_gesture)$/.test(String(chromeProgress.phase || ''))
  );
  const isChrome = isGoogleChromeBrowser();
  const chromeAiVisibility = chromeAiLaneVisibility({
    isChrome,
    device: chromeDevice,
    busy: chromeBusy,
  });
  let providers = listProvidersPublic().map((p) => {
    let ready = !!readyMap[p.id];
    if (p.id === 'kimi_web') ready = kimiReady;
    if (p.id === 'raccoon') ready = raccoonReady;
    if (p.id === 'opencode_zen') ready = zenReady;
    if (p.id === 'workbuddy') ready = wbReady;
    if (p.id === 'kilo' || p.id === 'pollinations') ready = !!readyMap[p.id];
    // Gemini 本机由侧栏探测后写入 readyMap（SW 里 LanguageModel 通常不可用）
    if (p.id === 'chrome_ai') ready = !!readyMap.chrome_ai;
    if (p.custom) {
      ready = isCustomProviderReady(p);
    }
    let models = p.models.slice();
    if (p.id === 'workbuddy') {
      // 未开通不展示占位模型，避免「能选但不能发」
      models = ready && wbModels.length ? wbModels.slice() : [];
    }
    const out = { ...p, ready, models };
    return out;
  });
  providers = applyChromeAiLane(providers, chromeAiVisibility);
  const active = providers.find((p) => p.id === providerId) || providers[0];
  const syncPref = await readGuomuSyncPref();
  const silentRead = await hasSilentReadAccess();
  const [jinaOn, bgTabOn, followStore] = await Promise.all([
    hasJinaConsent(),
    hasBgTabExtract(),
    chrome.storage.local.get([AUTO_FOLLOW_KEY]),
  ]);
  const followOn = followStore[AUTO_FOLLOW_KEY] === true;
  // 总开关与侧栏一致：跟随 + Jina + 后台抽文；公共备用单独开关
  const readingBoost = !!(followOn && jinaOn && bgTabOn);
  const portalIntegration = await hasPortalIntegration();
  return {
    ok: true,
    providerId,
    model,
    loggedIn: !!(active && active.ready),
    hasKimiTab: (await findKimiTabs()).length > 0,
    chromeAi: chromeAvail,
    chromeAiProgress: chromeProgress,
    chromeAiGate: {
      isChrome,
      visibility: chromeAiVisibility,
      downloadUrl: CHROME_DOWNLOAD_URL,
    },
    providers,
    wbPending: wbPending
      ? {
          pendingId: wbPending.pendingId,
          authUrl: wbPending.authUrl || '',
          expiresAt: wbPending.expiresAt || 0,
        }
      : null,
    raccoonPending: raccoonPending
      ? {
          pendingId: raccoonPending.pendingId,
          authUrl: raccoonPending.authUrl || '',
          expiresAt: raccoonPending.expiresAt || 0,
        }
      : null,
    wbModelsError: wbModelsError || '',
    syncPref,
    silentRead,
    readingBoost,
    portalIntegration,
    updatePending: await readUpdatePending(),
    version: chrome.runtime.getManifest().version,
    extensionId: chrome.runtime.id,
  };
}

async function readUpdatePending() {
  try {
    const data = await chrome.storage.local.get(UPDATE_PENDING_KEY);
    return normalizePending(data[UPDATE_PENDING_KEY]);
  } catch {
    return null;
  }
}

async function setUpdatePending(details) {
  const pending = pendingFromDetails(details);
  if (!pending) return null;
  await chrome.storage.local.set({ [UPDATE_PENDING_KEY]: pending });
  try {
    await chrome.action.setBadgeText({ text: '↑' });
    await chrome.action.setBadgeBackgroundColor({ color: '#E11D48' });
  } catch {
    /* ignore */
  }
  return pending;
}

async function clearUpdatePending() {
  try {
    await chrome.storage.local.remove(UPDATE_PENDING_KEY);
  } catch {
    /* ignore */
  }
  try {
    await chrome.action.setBadgeText({ text: '' });
  } catch {
    /* ignore */
  }
}

function localExtensionVersion() {
  try {
    return String(chrome.runtime.getManifest().version || '').trim();
  } catch {
    return '';
  }
}

/** @type {ReturnType<typeof normalizeAnnounce> | null | undefined} */
let bundledAnnounceMemo;

async function readBundledAnnounce() {
  if (bundledAnnounceMemo !== undefined) return bundledAnnounceMemo;
  try {
    const url = chrome.runtime.getURL(BUNDLED_ANNOUNCE_PATH);
    const res = await fetch(url, { method: 'GET', cache: 'force-cache', credentials: 'omit' });
    if (!res.ok) throw new Error(`bundled_announce_http_${res.status}`);
    bundledAnnounceMemo = normalizeAnnounce(await res.json());
  } catch {
    bundledAnnounceMemo = null;
  }
  return bundledAnnounceMemo;
}

async function resolveAnnounce(stored) {
  return preferNewerAnnounce(stored, await readBundledAnnounce());
}

async function readAnnounceCache() {
  try {
    const data = await chrome.storage.local.get([
      ANNOUNCE_CACHE_KEY,
      ANNOUNCE_FETCHED_AT_KEY,
      JUST_UPDATED_KEY,
    ]);
    const stored = normalizeAnnounce(data[ANNOUNCE_CACHE_KEY]);
    return {
      announce: await resolveAnnounce(stored),
      stored,
      fetchedAt: Number(data[ANNOUNCE_FETCHED_AT_KEY]) || 0,
      justUpdated: normalizeJustUpdated(data[JUST_UPDATED_KEY]),
    };
  } catch {
    return {
      announce: await resolveAnnounce(null),
      stored: null,
      fetchedAt: 0,
      justUpdated: null,
    };
  }
}

/**
 * Fetch remote announce JSON (data only). Throttled unless force.
 * Always merge with the bundled copy so “本版” cannot lag behind the installed build
 * when www.onetone.app/lookon-announce.json has not been published yet.
 * @param {{ force?: boolean }} [opts]
 */
async function refreshAnnounce(opts = {}) {
  const force = !!(opts && opts.force);
  const cached = await readAnnounceCache();
  const now = Date.now();
  if (!force && cached.stored && now - cached.fetchedAt < ANNOUNCE_TTL_MS) {
    return {
      ok: true,
      cached: true,
      announce: cached.announce,
      fetchedAt: cached.fetchedAt,
      justUpdated: cached.justUpdated,
      version: localExtensionVersion(),
      pending: await readUpdatePending(),
    };
  }
  try {
    const res = await fetch(`${ANNOUNCE_URL}?v=${encodeURIComponent(localExtensionVersion())}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
    });
    if (!res.ok) throw new Error(`announce_http_${res.status}`);
    const json = await res.json();
    const remote = normalizeAnnounce(json);
    if (!remote) throw new Error('announce_invalid');
    const announce = await resolveAnnounce(remote);
    if (compareVersions(announce.latest, localExtensionVersion()) < 0) {
      console.warn('[announce] OneTone is behind installed version', {
        installed: localExtensionVersion(),
        remote: announce.latest,
      });
    }
    await chrome.storage.local.set({
      [ANNOUNCE_CACHE_KEY]: announce,
      [ANNOUNCE_FETCHED_AT_KEY]: now,
    });
    return {
      ok: true,
      cached: false,
      announce,
      fetchedAt: now,
      justUpdated: cached.justUpdated,
      version: localExtensionVersion(),
      pending: await readUpdatePending(),
    };
  } catch (e) {
    return {
      ok: false,
      error: String((e && e.message) || e || 'announce_fetch_failed'),
      announce: cached.announce,
      fetchedAt: cached.fetchedAt,
      justUpdated: cached.justUpdated,
      version: localExtensionVersion(),
      pending: await readUpdatePending(),
    };
  }
}

/**
 * Ask Chrome whether a store update is available (throttled).
 * @param {{ force?: boolean }} [opts]
 */
async function probeStoreUpdate(opts = {}) {
  const force = !!(opts && opts.force);
  const now = Date.now();
  try {
    const prev = Number((await chrome.storage.local.get(UPDATE_CHECK_AT_KEY))[UPDATE_CHECK_AT_KEY]) || 0;
    if (!force && now - prev < UPDATE_CHECK_TTL_MS) {
      return {
        ok: true,
        skipped: true,
        pending: await readUpdatePending(),
        version: localExtensionVersion(),
      };
    }
    await chrome.storage.local.set({ [UPDATE_CHECK_AT_KEY]: now });
  } catch {
    /* ignore throttle write */
  }

  if (typeof chrome.runtime.requestUpdateCheck !== 'function') {
    return {
      ok: false,
      error: 'requestUpdateCheck_unavailable',
      pending: await readUpdatePending(),
      version: localExtensionVersion(),
    };
  }

  try {
    const result = await new Promise((resolve) => {
      try {
        chrome.runtime.requestUpdateCheck((status, details) => {
          resolve({
            status: String(status || ''),
            details: details && typeof details === 'object' ? details : null,
            lastError: chrome.runtime.lastError
              ? String(chrome.runtime.lastError.message || chrome.runtime.lastError)
              : '',
          });
        });
      } catch (e) {
        resolve({
          status: 'error',
          details: null,
          lastError: String((e && e.message) || e),
        });
      }
    });
    if (result.lastError) {
      return {
        ok: false,
        error: result.lastError,
        status: result.status,
        pending: await readUpdatePending(),
        version: localExtensionVersion(),
      };
    }
    if (result.status === 'update_available' && result.details) {
      await setUpdatePending(result.details);
    }
    return {
      ok: true,
      status: result.status,
      pending: await readUpdatePending(),
      version: localExtensionVersion(),
    };
  } catch (e) {
    return {
      ok: false,
      error: String((e && e.message) || e || 'update_check_failed'),
      pending: await readUpdatePending(),
      version: localExtensionVersion(),
    };
  }
}

async function loginKimi() {
  const existing = await findKimiTabs();
  if (existing.length) {
    await chrome.tabs.update(existing[0].id, { active: true });
    if (existing[0].windowId != null) {
      await chrome.windows.update(existing[0].windowId, { focused: true });
    }
  } else {
    await chrome.tabs.create({ url: LOGIN_URL, active: true });
  }
  return { ok: true, opened: true };
}

let raccoonBgPollTimer = 0;

function stopRaccoonBgPoll() {
  if (raccoonBgPollTimer) {
    clearInterval(raccoonBgPollTimer);
    raccoonBgPollTimer = 0;
  }
}

function startRaccoonBgPoll() {
  stopRaccoonBgPoll();
  // 同 Zen/WorkBuddy：侧栏关 overlay / showQr 误清 UI 时，靠后台捞 token
  raccoonBgPollTimer = setInterval(() => {
    pollRaccoon({}).catch(() => {});
  }, 1800);
}

async function connectRaccoon() {
  const existing = await getRaccoonCreds();
  if (existing && existing.accessToken) {
    await setProviderReady('raccoon', true);
    await setActiveProvider('raccoon');
    return { ok: true, providerId: 'raccoon', ready: true, action: 'already_ready' };
  }
  const prev = (await chrome.storage.local.get(RACCOON_PENDING_KEY))[RACCOON_PENDING_KEY];
  // 未过期 pending：复用，别把用户刚扫完的那次清掉
  if (prev && prev.qrcodeCode && prev.expiresAt && prev.expiresAt > Date.now()) {
    startRaccoonBgPoll();
    return {
      ok: true,
      providerId: 'raccoon',
      ready: false,
      action: 'wechat_qr',
      pendingId: prev.pendingId,
      authUrl: prev.authUrl,
      expiresAt: prev.expiresAt,
    };
  }
  if (prev && prev.qrcodeCode) await raccoonOauthCancel(prev.qrcodeCode);
  const started = await raccoonOauthStart();
  await chrome.storage.local.set({ [RACCOON_PENDING_KEY]: started });
  startRaccoonBgPoll();
  return {
    ok: true,
    providerId: 'raccoon',
    ready: false,
    action: 'wechat_qr',
    pendingId: started.pendingId,
    authUrl: started.authUrl,
    expiresAt: started.expiresAt,
  };
}

async function pollRaccoon(payload) {
  const store = await chrome.storage.local.get(RACCOON_PENDING_KEY);
  let pending = store[RACCOON_PENDING_KEY];
  if (payload && payload.pendingId && pending && pending.pendingId !== payload.pendingId) {
    return { ok: true, status: 'expired', error: 'stale_pending' };
  }
  if (!pending) {
    stopRaccoonBgPoll();
    return { ok: true, status: 'expired', error: 'no_pending' };
  }
  const result = await raccoonOauthPoll(pending);
  if (result.status === 'ok' && result.creds) {
    stopRaccoonBgPoll();
    await raccoonConfirmIam(result.creds.accessToken).catch(() => {});
    await saveRaccoonCreds(result.creds);
    await chrome.storage.local.remove(RACCOON_PENDING_KEY);
    await setActiveProvider('raccoon');
    return { ok: true, status: 'ok', providerId: 'raccoon', ready: true };
  }
  if (result.status === 'expired' || result.status === 'fail') {
    stopRaccoonBgPoll();
    if (pending.qrcodeCode) await raccoonOauthCancel(pending.qrcodeCode);
    await chrome.storage.local.remove(RACCOON_PENDING_KEY);
  }
  return {
    ok: true,
    status: result.status,
    error: result.error || '',
    pendingId: pending.pendingId,
  };
}

async function connect(payload) {
  await ensureCustomProviders();
  const providerId = (payload && payload.providerId) || (await getActiveProviderId());
  const p = providerById(providerId);
  if (!p) throw Object.assign(new Error('unknown_provider'), { code: 'unknown_provider' });
  await setActiveProvider(p.id);

  if (p.connectKind === 'custom_api' || isCustomProviderId(p.id)) {
    const row = customProviderRecords.find((x) => x.id === p.id);
    if (!isCustomProviderReady(row)) {
      return {
        ok: true,
        providerId: p.id,
        ready: false,
        action: 'custom_form',
      };
    }
    await setProviderReady(p.id, true);
    return {
      ok: true,
      providerId: p.id,
      ready: true,
      action: 'already_ready',
    };
  }

  if (p.connectKind === 'one_tap') {
    await setProviderReady(p.id, true);
    // 两个免 Key 公共通道互通：Kilo 空/超时时可自动落到 Pollinations
    if (p.id === 'kilo' || p.id === 'pollinations') {
      await setProviderReady('kilo', true);
      await setProviderReady('pollinations', true);
    }
    return { ok: true, providerId: p.id, ready: true, action: 'one_tap' };
  }
  if (p.connectKind === 'chrome_ai') {
    if (!isGoogleChromeBrowser()) {
      return {
        ok: false,
        providerId: p.id,
        ready: false,
        action: 'chrome_ai_need_chrome',
        error: 'chrome_ai_need_chrome',
        downloadUrl: CHROME_DOWNLOAD_URL,
      };
    }
    const chromeDeviceCached =
      (await chrome.storage.local.get('lookon_chrome_ai_device')).lookon_chrome_ai_device || null;
    const chromeProgressCached =
      (await chrome.storage.local.get('lookon_chrome_ai_progress')).lookon_chrome_ai_progress || null;
    const chromeBusyCached = !!(
      chromeProgressCached &&
      /^(checking|downloading|need_gesture)$/.test(String(chromeProgressCached.phase || ''))
    );
    if (
      chromeAiLaneVisibility({
        isChrome: true,
        device: chromeDeviceCached,
        busy: chromeBusyCached,
      }) === 'unsupported' &&
      !(payload && payload.forceRetry)
    ) {
      return {
        ok: false,
        providerId: p.id,
        ready: false,
        action: 'chrome_ai_unsupported',
        error: 'chrome_ai_unsupported',
        downloadUrl: CHROME_DOWNLOAD_URL,
      };
    }
    // 不弹独立开通页：侧栏后台检测/下载，进度写入 storage 供门户展示
    const PENDING_CHROME_AI = 'lookon_pending_chrome_ai';
    const model =
      (payload && payload.model) ||
      (await getActiveModel(p.id)) ||
      p.defaultModel ||
      'nano-auto';
    // 清掉「此机不支持」缓存，允许再次自动检测
    await chrome.storage.local.remove('lookon_chrome_ai_device');
    await chrome.storage.local.set({
      [PENDING_CHROME_AI]: { at: Date.now(), model },
      lookon_chrome_ai_progress: {
        phase: 'checking',
        pct: 0,
        message: '正在准备 Gemini（本机）…',
        at: Date.now(),
      },
    });
    await setActiveProvider(p.id, model);
    // 侧栏若已打开：靠 storage 监听 + 消息立刻开通；否则拉开侧栏
    try {
      chrome.runtime.sendMessage({ type: 'chrome_ai_enable_now' }).catch(() => {});
    } catch {
      /* ignore */
    }
    let opened = false;
    let openSetup = false;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.windowId != null) {
        await chrome.sidePanel.open({ windowId: tab.windowId, tabId: tab.id });
        opened = true;
      }
    } catch {
      /* 无用户手势时 open 会失败 */
    }
    const preferEmbed = !!(payload && payload.preferEmbed);
    // 过目内嵌开通页时不另开标签；否则侧栏失败再开专用页
    if (!preferEmbed && !opened) {
      try {
        await chrome.tabs.create({
          url: chrome.runtime.getURL('gemini-setup.html'),
          active: true,
        });
        openSetup = true;
      } catch {
        /* ignore */
      }
    }
    return {
      ok: true,
      providerId: p.id,
      ready: false,
      action: 'chrome_ai_probe',
      openSidepanel: opened,
      openSetup,
      preferEmbed,
      extensionId: chrome.runtime.id,
      setupPath: 'gemini-setup.html',
    };
  }
  if (p.connectKind === 'kimi_login') {
    await loginKimi();
    const token = await syncRefreshFromOpenTabs();
    return {
      ok: true,
      providerId: p.id,
      ready: !!token,
      action: token ? 'synced' : 'opened_login',
    };
  }
  if (p.connectKind === 'wechat_qr') return connectRaccoon();
  if (p.connectKind === 'device_oauth') return connectZen();
  if (p.connectKind === 'browser_oauth') return connectWorkbuddy();
  throw Object.assign(new Error('unsupported_connect'), { code: 'unsupported_connect' });
}

/** 侧栏开通 / OAuth 仅允许已知通道域名，禁止页面桥任意 tabs.create。 */
const AUTH_URL_HOST_ALLOW = [
  'kimi.com',
  'kimi.moonshot.cn',
  'copilot.tencent.com',
  'opencode.ai',
  'console.opencode.ai',
  'xiaohuanxiong.com',
  'accounts.google.com',
  'gemini.google.com',
];

function isAllowedAuthUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return AUTH_URL_HOST_ALLOW.some((h) => host === h || host.endsWith('.' + h));
  } catch {
    return false;
  }
}

async function openAuthTab(url) {
  const u = String(url || '').trim();
  if (!u) return { opened: false, error: 'empty_auth_url' };
  if (!isAllowedAuthUrl(u)) return { opened: false, error: 'auth_url_not_allowed' };
  try {
    await chrome.tabs.create({ url: u, active: true });
    return { opened: true };
  } catch (e) {
    return { opened: false, error: String((e && e.message) || e).slice(0, 160) };
  }
}

let wbBgPollTimer = 0;

function stopWorkbuddyBgPoll() {
  if (wbBgPollTimer) {
    clearInterval(wbBgPollTimer);
    wbBgPollTimer = 0;
  }
}

function startWorkbuddyBgPoll() {
  stopWorkbuddyBgPoll();
  // SW 可能被挂起；status/chat 也会顺带 poll。这里尽量在开通窗口内多捞几次
  wbBgPollTimer = setInterval(() => {
    pollWorkbuddy({}).catch(() => {});
  }, 2000);
}

async function connectWorkbuddy() {
  await ensureWorkbuddyUaRule();
  // 已开通：只同步模型，不要重新走登录页
  const existing = await ensureFreshWorkbuddyCreds();
  if (existing && existing.accessToken) {
    const models = await refreshWorkbuddyModels(existing);
    if (models.length) {
      const modelId = models[0].id;
      await setActiveProvider('workbuddy', modelId);
      return {
        ok: true,
        providerId: 'workbuddy',
        ready: true,
        action: 'models_synced',
        models,
        model: modelId,
      };
    }
    const err =
      (await chrome.storage.local.get('workbuddy_models_error')).workbuddy_models_error ||
      'models_sync_failed';
    return {
      ok: true,
      providerId: 'workbuddy',
      ready: true,
      action: 'models_sync_failed',
      error: err,
    };
  }
  await chrome.storage.local.remove(WB_PENDING_KEY);
  const started = await workbuddyOauthStart(workbuddyFetch);
  await chrome.storage.local.set({ [WB_PENDING_KEY]: started });
  startWorkbuddyBgPoll();
  const tab = await openAuthTab(started.authUrl);
  return {
    ok: true,
    providerId: 'workbuddy',
    ready: false,
    action: 'browser_oauth',
    pendingId: started.pendingId,
    authUrl: started.authUrl,
    expiresAt: started.expiresAt,
    opened: !!tab.opened,
    openError: tab.error || '',
  };
}

async function pollWorkbuddy(payload) {
  const store = await chrome.storage.local.get(WB_PENDING_KEY);
  const pending = store[WB_PENDING_KEY];
  if (payload && payload.pendingId && pending && pending.pendingId !== payload.pendingId) {
    return { ok: true, status: 'expired', error: 'stale_pending' };
  }
  if (!pending) {
    stopWorkbuddyBgPoll();
    return { ok: true, status: 'expired', error: 'no_pending' };
  }
  const result = await workbuddyOauthPoll(pending, workbuddyFetch);
  if (result.status === 'ok' && result.creds) {
    stopWorkbuddyBgPoll();
    await saveWorkbuddyCreds(result.creds);
    await chrome.storage.local.remove(WB_PENDING_KEY);
    let models = [];
    try {
      models = await refreshWorkbuddyModels(result.creds);
    } catch {
      models = [];
    }
    const modelId =
      (models[0] && models[0].id) || WB_DEFAULT_MODEL || 'deepseek-v4-flash';
    await setActiveProvider('workbuddy', modelId);
    return {
      ok: true,
      status: 'ok',
      providerId: 'workbuddy',
      ready: true,
      models,
      model: modelId,
    };
  }
  if (result.status === 'expired' || result.status === 'fail') {
    stopWorkbuddyBgPoll();
    await chrome.storage.local.remove(WB_PENDING_KEY);
  }
  return { ok: true, status: result.status, error: result.error || '', pendingId: pending.pendingId };
}

let zenBgPollTimer = 0;

function stopZenBgPoll() {
  if (zenBgPollTimer) {
    clearInterval(zenBgPollTimer);
    zenBgPollTimer = 0;
  }
}

function startZenBgPoll() {
  stopZenBgPoll();
  // 同 WorkBuddy：侧栏关 overlay / 门户不轮询时，靠后台捞 token
  zenBgPollTimer = setInterval(() => {
    pollZen({}).catch(() => {});
  }, 2000);
}

async function connectZen() {
  const existing = (await chrome.storage.local.get(ZEN_CREDS_KEY))[ZEN_CREDS_KEY];
  if (existing && existing.accessToken) {
    await setProviderReady('opencode_zen', true);
    await setActiveProvider('opencode_zen');
    return { ok: true, providerId: 'opencode_zen', ready: true, action: 'already_ready' };
  }
  const prev = (await chrome.storage.local.get(ZEN_PENDING_KEY))[ZEN_PENDING_KEY];
  // 已有未过期 pending：复用，别清掉用户刚授权完的那次
  if (prev && prev.deviceCode && prev.expiresAt && prev.expiresAt > Date.now()) {
    startZenBgPoll();
    const tab = await openAuthTab(prev.authUrl);
    return {
      ok: true,
      providerId: 'opencode_zen',
      ready: false,
      action: 'device_oauth',
      pendingId: prev.pendingId,
      authUrl: prev.authUrl,
      userCode: prev.userCode,
      expiresAt: prev.expiresAt,
      opened: !!tab.opened,
      openError: tab.error || '',
      resumed: true,
    };
  }
  await chrome.storage.local.remove(ZEN_PENDING_KEY);
  const started = await zenOauthStart();
  await chrome.storage.local.set({ [ZEN_PENDING_KEY]: started });
  startZenBgPoll();
  const tab = await openAuthTab(started.authUrl);
  return {
    ok: true,
    providerId: 'opencode_zen',
    ready: false,
    action: 'device_oauth',
    pendingId: started.pendingId,
    authUrl: started.authUrl,
    userCode: started.userCode,
    expiresAt: started.expiresAt,
    opened: !!tab.opened,
    openError: tab.error || '',
  };
}

async function pollZen(payload) {
  const store = await chrome.storage.local.get(ZEN_PENDING_KEY);
  let pending = store[ZEN_PENDING_KEY];
  if (payload && payload.pendingId && pending && pending.pendingId !== payload.pendingId) {
    return { ok: true, status: 'expired', error: 'stale_pending' };
  }
  if (!pending) {
    stopZenBgPoll();
    return { ok: true, status: 'expired', error: 'no_pending' };
  }
  const result = await zenOauthPoll(pending);
  if (result.lastPollAt) {
    pending = { ...pending, lastPollAt: result.lastPollAt };
    if (result.intervalSecs) pending.intervalSecs = result.intervalSecs;
    await chrome.storage.local.set({ [ZEN_PENDING_KEY]: pending });
  }
  if (result.status === 'ok' && result.creds) {
    stopZenBgPoll();
    await saveZenCreds(result.creds);
    await chrome.storage.local.remove(ZEN_PENDING_KEY);
    await setActiveProvider('opencode_zen');
    return { ok: true, status: 'ok', providerId: 'opencode_zen', ready: true };
  }
  if (result.status === 'expired' || result.status === 'fail') {
    stopZenBgPoll();
    await chrome.storage.local.remove(ZEN_PENDING_KEY);
  }
  return { ok: true, status: result.status, error: result.error || '', pendingId: pending.pendingId };
}

async function logout() {
  const providerId = await getActiveProviderId();
  if (providerId === 'kimi_web') {
    clearKimiSession();
    await saveRefresh('');
  }
  if (providerId === 'raccoon') {
    stopRaccoonBgPoll();
    const pend = (await chrome.storage.local.get(RACCOON_PENDING_KEY))[RACCOON_PENDING_KEY];
    if (pend && pend.qrcodeCode) await raccoonOauthCancel(pend.qrcodeCode);
    await chrome.storage.local.remove(RACCOON_PENDING_KEY);
    await saveRaccoonCreds(null);
  }
  if (providerId === 'opencode_zen') await saveZenCreds(null);
  if (providerId === 'workbuddy') await saveWorkbuddyCreds(null);
  await setProviderReady(providerId, false);
  return { ok: true };
}

async function activePageMeta() {
  // Prefer last-focused normal browser window; skip side-panel-only edge cases.
  let tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tabs[0] || !/^https?:\/\//i.test(String(tabs[0].url || ''))) {
    const wins = await chrome.windows.getAll({ populate: false, windowTypes: ['normal'] });
    for (const win of wins) {
      if (win.id == null) continue;
      const found = await chrome.tabs.query({ active: true, windowId: win.id });
      if (found[0] && /^https?:\/\//i.test(String(found[0].url || ''))) {
        tabs = found;
        break;
      }
    }
  }
  if (!tabs[0]) tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab || tab.id == null) {
    throw Object.assign(new Error('no_active_tab'), { code: 'no_active_tab' });
  }
  assertReadableTabUrl(tab.url);
  return {
    ok: true,
    title: String(tab.title || ''),
    url: String(tab.url || ''),
    favIconUrl: String(tab.favIconUrl || ''),
  };
}

function isHostPermissionError(err) {
  const msg = String((err && err.message) || err || '');
  // Gallery / chrome: pages are restricted, not missing host permission.
  if (isRestrictedScriptError(msg)) return false;
  return /Cannot access contents|must request permission|Missing host permission/i.test(msg);
}

/** Chrome/Edge 扩展商店等 https 保护页：浏览器禁止扩展注入脚本。 */
function isBrowserProtectedUrl(url) {
  const s = String(url || '').toLowerCase();
  if (/chrome\.google\.com\/webstore|chromewebstore\.google\.com/.test(s)) return true;
  if (/microsoftedge\.microsoft\.com\/addons/.test(s)) return true;
  if (/addons\.mozilla\.org/.test(s)) return true;
  return false;
}

/** 浏览器原生报错：扩展商店 / chrome: 等页不可脚本化。 */
function isRestrictedScriptError(err) {
  const msg = String((err && err.message) || err || '');
  return /extensions gallery cannot be scripted|Cannot access a chrome:|Cannot access contents of url ["']?(chrome|edge|devtools|chrome-extension):/i.test(
    msg
  );
}

function assertReadableTabUrl(url) {
  const s = String(url || '');
  if (!/^https?:\/\//i.test(s) || isBrowserProtectedUrl(s)) {
    throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
  }
}

async function activePage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) {
    throw Object.assign(new Error('no_active_tab'), { code: 'no_active_tab' });
  }
  assertReadableTabUrl(tab.url);
  // 与静默抽取同源：带图 HTML，避免侧栏/过目只拿到纯文本
  let page;
  try {
    page = await readTabArticle(tab.id);
  } catch (e) {
    if (isRestrictedScriptError(e)) {
      throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
    }
    if (isHostPermissionError(e)) {
      throw Object.assign(new Error('needs_host_permission'), {
        code: 'needs_host_permission',
        url: String(tab.url || ''),
        host: hostFromUrl(tab.url),
      });
    }
    throw e;
  }
  if (!page || !String(page.text || '').trim()) {
    throw Object.assign(new Error('empty_article'), { code: 'empty_article' });
  }
  return {
    ok: true,
    ...page,
    favIconUrl: String(tab.favIconUrl || ''),
  };
}

/** Open http(s) tabs for @ mention picker (current + other normal windows). */
async function listOpenTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ windowType: 'normal' });
  } catch {
    tabs = await chrome.tabs.query({});
  }
  const out = [];
  for (const tab of tabs || []) {
    if (!tab || tab.id == null) continue;
    const url = String(tab.url || '');
    if (!/^https?:\/\//i.test(url) || isBrowserProtectedUrl(url)) continue;
    out.push({
      id: tab.id,
      title: String(tab.title || ''),
      url,
      favIconUrl: String(tab.favIconUrl || ''),
      active: !!tab.active,
      windowId: tab.windowId != null ? tab.windowId : null,
    });
  }
  return { ok: true, tabs: out };
}

/** Extract article text for a specific tab (used by @quoted tabs). */
async function pageByTab(tabId) {
  const id = Number(tabId);
  if (!Number.isFinite(id)) {
    return { ok: false, error: 'no_tab', code: 'no_tab' };
  }
  let tab = null;
  try {
    tab = await chrome.tabs.get(id);
  } catch {
    tab = null;
  }
  if (!tab || tab.id == null) {
    return { ok: false, error: 'no_tab', code: 'no_tab' };
  }
  try {
    assertReadableTabUrl(tab.url);
  } catch (e) {
    return {
      ok: false,
      error: (e && e.message) || 'restricted_page',
      code: (e && e.code) || 'restricted_page',
      url: String(tab.url || ''),
      host: hostFromUrl(tab.url),
    };
  }
  let page;
  try {
    page = await readTabArticle(tab.id);
  } catch (e) {
    if (isRestrictedScriptError(e)) {
      return { ok: false, error: 'restricted_page', code: 'restricted_page', url: String(tab.url || '') };
    }
    if (isHostPermissionError(e)) {
      return {
        ok: false,
        error: 'needs_host_permission',
        code: 'needs_host_permission',
        url: String(tab.url || ''),
        host: hostFromUrl(tab.url),
      };
    }
    return { ok: false, error: String((e && e.message) || e || 'read_failed') };
  }
  if (!page || !String(page.text || '').trim()) {
    return {
      ok: false,
      error: 'empty_article',
      code: 'empty_article',
      title: String((page && page.title) || tab.title || ''),
      url: String((page && page.url) || tab.url || ''),
      favIconUrl: String(tab.favIconUrl || ''),
    };
  }
  return {
    ok: true,
    ...page,
    favIconUrl: String(tab.favIconUrl || ''),
    tabId: tab.id,
  };
}

function normalizeClipUrl(url) {
  return String(url || '')
    .trim()
    .replace(/\/+$/, '');
}

async function listClips() {
  const data = await chrome.storage.local.get(CLIPS_KEY);
  const list = Array.isArray(data[CLIPS_KEY]) ? data[CLIPS_KEY] : [];
  return list.filter((c) => c && c.url);
}

async function saveClips(list) {
  await chrome.storage.local.set({ [CLIPS_KEY]: list.slice(0, MAX_CLIPS) });
  await refreshClipBadge(list.length);
}

async function getClipPrefs() {
  const data = await chrome.storage.local.get(CLIP_PREFS_KEY);
  const p = data[CLIP_PREFS_KEY] && typeof data[CLIP_PREFS_KEY] === 'object' ? data[CLIP_PREFS_KEY] : {};
  return {
    columnKey: typeof p.columnKey === 'string' ? p.columnKey : '',
    openPortalOnClip: p.openPortalOnClip === true,
    columns: Array.isArray(p.columns) ? p.columns : [],
  };
}

async function setClipPrefs(patch) {
  const prev = await getClipPrefs();
  const next = {
    columnKey:
      patch && patch.columnKey != null ? String(patch.columnKey) : prev.columnKey,
    openPortalOnClip:
      patch && patch.openPortalOnClip != null
        ? !!patch.openPortalOnClip
        : prev.openPortalOnClip,
    columns: Array.isArray(patch && patch.columns) ? patch.columns : prev.columns,
  };
  await chrome.storage.local.set({ [CLIP_PREFS_KEY]: next });
  // Mirror non-sensitive clip prefs into chrome.storage.sync when portal linkage is on.
  try {
    await writeGuomuSyncPref({
      columnKey: next.columnKey,
      openPortalOnClip: next.openPortalOnClip,
    });
  } catch {
    /* ignore */
  }
  return { ok: true, prefs: next };
}

async function refreshClipBadge(n) {
  if (!(await hasPortalIntegration())) {
    try {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({ title: '帮你过目' });
    } catch {
      /* ignore */
    }
    return;
  }
  const count = n != null ? n : (await listClips()).length;
  try {
    if (count > 0) {
      await chrome.action.setBadgeText({ text: count > 9 ? '9+' : String(count) });
      await chrome.action.setBadgeBackgroundColor({ color: '#0a5c36' });
      await chrome.action.setTitle({
        title: `过目 · ${count} 条剪藏待同步（登录过目站后自动入库）`,
      });
    } else {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({ title: '帮你过目' });
    }
  } catch {
    /* ignore */
  }
}

/** Normalize clip kind for portal / export. */
function normalizeClipKind(raw, mode) {
  const k = String(raw || '').trim().toLowerCase();
  if (
    k === 'page_summary' ||
    k === 'link' ||
    k === 'subtitle_note' ||
    k === 'bookmark' ||
    k === 'page_interpret'
  ) {
    return k;
  }
  return mode === 'link' ? 'link' : 'page_summary';
}

/** 把标题+短摘要+链接加入本地队列（待过目站拉取入库）。mode: summary|link；可附带 kind/body/notes */
async function clipActivePage(payload) {
  if (!(await hasPortalIntegration())) {
    throw Object.assign(new Error('请先开启「过目站联动」'), {
      code: 'portal_integration_off',
    });
  }
  const prefs = await getClipPrefs();
  const mode = payload && payload.mode === 'link' ? 'link' : 'summary';
  const kind = normalizeClipKind(payload && payload.kind, mode);
  const columnKey =
    (payload && payload.columnKey != null ? String(payload.columnKey) : '') ||
    prefs.columnKey ||
    '';
  let page;
  if (payload && payload.url) {
    page = {
      title: payload.title || '',
      url: payload.url,
      text: payload.text || payload.summary || '',
    };
  } else if (mode === 'link' || kind === 'link') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
    }
    assertReadableTabUrl(tab.url);
    page = { title: tab.title || '', url: tab.url, text: '' };
  } else {
    page = await activePage();
  }
  const url = String(page.url || '').trim();
  assertReadableTabUrl(url);
  const title = String(page.title || '').trim() || '（无标题）';
  const bodyRaw = String(
    (payload && (payload.body || payload.answer)) || '',
  ).trim();
  const summarySeed =
    mode === 'link' || kind === 'link'
      ? ''
      : String(payload && payload.summary != null ? payload.summary : page.text || page.summary || '')
          .replace(/\s+/g, ' ')
          .trim();
  const summary = summarySeed.slice(0, 200);
  const body = bodyRaw.slice(0, 12000);
  const notes = Array.isArray(payload && payload.notes)
    ? payload.notes
        .filter((n) => n && String(n.text || '').trim())
        .slice(0, 40)
        .map((n) => ({
          t: Number(n.t) || 0,
          text: String(n.text || '').trim().slice(0, 2000),
          createdAt: Number(n.createdAt) || Date.now(),
        }))
    : [];
  const sourceMeta =
    payload && payload.sourceMeta && typeof payload.sourceMeta === 'object'
      ? payload.sourceMeta
      : undefined;
  const list = await listClips();
  const key = normalizeClipUrl(url) + (kind === 'subtitle_note' ? `#notes` : '');
  const existing = list.findIndex((c) => {
    const ck =
      normalizeClipUrl(c.url) + (c.kind === 'subtitle_note' ? `#notes` : '');
    return ck === key;
  });
  const clip = {
    id:
      existing >= 0
        ? list[existing].id
        : `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    url,
    summary,
    mode: kind === 'link' ? 'link' : 'summary',
    kind,
    columnKey,
    at: new Date().toISOString(),
  };
  if (body) clip.body = body;
  if (notes.length) clip.notes = notes;
  if (sourceMeta) clip.sourceMeta = sourceMeta;
  if (existing >= 0) list.splice(existing, 1);
  list.unshift(clip);
  await saveClips(list);
  const openPortal = !!(payload && payload.openPortal) || prefs.openPortalOnClip;
  if (openPortal) {
    try {
      await openGuomuPortal();
    } catch {
      /* ignore */
    }
  }
  return {
    ok: true,
    clip,
    pending: list.length,
    portalUrl: GUOMU_PORTAL_URL,
    openedPortal: openPortal,
  };
}

async function clipsPending() {
  if (!(await hasPortalIntegration())) {
    await refreshClipBadge(0);
    return { ok: false, code: 'portal_integration_off', clips: [], pending: 0 };
  }
  const clips = await listClips();
  await refreshClipBadge(clips.length);
  return { ok: true, clips, pending: clips.length };
}

async function clipsAck(payload) {
  if (!(await hasPortalIntegration())) {
    return { ok: false, code: 'portal_integration_off', pending: 0, removed: 0 };
  }
  const ids = new Set(
    (Array.isArray(payload && payload.ids) ? payload.ids : []).map((x) => String(x))
  );
  const urls = new Set(
    (Array.isArray(payload && payload.urls) ? payload.urls : []).map(normalizeClipUrl)
  );
  let list = await listClips();
  if (!ids.size && !urls.size && payload && payload.all) {
    await saveClips([]);
    return { ok: true, pending: 0, removed: list.length };
  }
  const before = list.length;
  list = list.filter((c) => {
    if (ids.has(String(c.id))) return false;
    if (urls.has(normalizeClipUrl(c.url))) return false;
    return true;
  });
  await saveClips(list);
  return { ok: true, pending: list.length, removed: before - list.length };
}

const BOOKMARKS_SYNCED_KEY = 'guomu_bookmarks_synced';
const BOOKMARKS_EXPORT_MAX = 200;

async function readSyncedBookmarkIds() {
  try {
    const data = await chrome.storage.local.get(BOOKMARKS_SYNCED_KEY);
    const list = data[BOOKMARKS_SYNCED_KEY];
    return Array.isArray(list) ? list.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function bookmarksExport(payload = {}) {
  if (!(await hasPortalIntegration())) {
    return {
      ok: false,
      code: 'portal_integration_off',
      bookmarks: [],
      folders: [],
      total: 0,
      totalAll: 0,
      pending: 0,
      syncedCount: 0,
    };
  }
  const excludeSynced = payload && payload.excludeSynced !== false;
  const syncedIds = await readSyncedBookmarkIds();
  const synced = new Set(syncedIds);
  let records = [];
  let folders = [];
  try {
    [records, folders] = await Promise.all([listRecords(), listFolders()]);
  } catch (e) {
    return {
      ok: false,
      error: (e && e.message) || String(e) || 'idb_failed',
      bookmarks: [],
      folders: [],
      total: 0,
      totalAll: 0,
      pending: 0,
      syncedCount: 0,
    };
  }
  const folderTitle = new Map(
    (Array.isArray(folders) ? folders : []).map((f) => [String(f.id), String(f.title || '')])
  );
  const all = (Array.isArray(records) ? records : []).filter((r) => r && r.id);
  const totalAll = all.length;
  const syncedCount = all.filter((r) => synced.has(String(r.id))).length;
  const pendingRows = all.filter((r) => !synced.has(String(r.id)));
  const pending = pendingRows.length;
  const sourceRows = excludeSynced ? pendingRows : all;
  const rows = sourceRows
    .sort((a, b) => Number(b.savedAt || 0) - Number(a.savedAt || 0))
    .slice(0, BOOKMARKS_EXPORT_MAX)
    .map((r) => {
      const title = String(r.question || r.title || '').trim().slice(0, 200);
      const answer = String(r.answer || r.locator?.quote || r.quote || '')
        .trim()
        .slice(0, 4000);
      const quote = String(r.quote || r.locator?.quote || '')
        .trim()
        .slice(0, 280);
      const id = String(r.id);
      return {
        id,
        title,
        question: title,
        url: String(r.url || '').trim().slice(0, 2000),
        answer,
        quote,
        summary: (quote || answer).replace(/\s+/g, ' ').slice(0, 200),
        folderId: r.folderId ? String(r.folderId) : '',
        folderTitle: r.folderId ? folderTitle.get(String(r.folderId)) || '' : '',
        platform: String(r.platform || ''),
        kind: String(r.kind || ''),
        role: String(r.role || ''),
        messageId: r.messageId ? String(r.messageId) : '',
        savedAt: r.savedAt || null,
        synced: synced.has(id),
      };
    });
  return {
    ok: true,
    bookmarks: rows,
    folders: (Array.isArray(folders) ? folders : []).map((f) => ({
      id: String(f.id),
      title: String(f.title || '').slice(0, 200),
    })),
    /** @deprecated use pending; kept as pending length for older portals */
    total: pending,
    totalAll,
    pending,
    syncedCount,
  };
}

/** 过目站加密保险库：导出会话记忆子集（明文仅经本机桥交接，站端加密后再入库）。 */
const MEMORY_EXPORT_MAX_CONV = 30;
const MEMORY_EXPORT_MAX_MSG = 1500;
const MEMORY_EXPORT_MAX_CHARS = 750000;
const MEMORY_EXPORT_MSG_CHARS = 12000;

async function memoryExport(payload = {}) {
  if (!(await hasPortalIntegration())) {
    return {
      ok: false,
      code: 'portal_integration_off',
      bundle: null,
      totalConversations: 0,
      totalMessages: 0,
      exportedConversations: 0,
      exportedMessages: 0,
    };
  }
  const maxConv = Math.min(
    MEMORY_EXPORT_MAX_CONV,
    Math.max(1, Number(payload.maxConversations) || MEMORY_EXPORT_MAX_CONV),
  );
  const maxMsg = Math.min(
    MEMORY_EXPORT_MAX_MSG,
    Math.max(1, Number(payload.maxMessages) || MEMORY_EXPORT_MAX_MSG),
  );
  const maxChars = Math.min(
    MEMORY_EXPORT_MAX_CHARS,
    Math.max(50_000, Number(payload.maxChars) || MEMORY_EXPORT_MAX_CHARS),
  );
  let conversations = [];
  try {
    conversations = await listConversations();
  } catch (e) {
    return {
      ok: false,
      error: (e && e.message) || String(e) || 'idb_failed',
      bundle: null,
      totalConversations: 0,
      totalMessages: 0,
      exportedConversations: 0,
      exportedMessages: 0,
    };
  }
  const sorted = (Array.isArray(conversations) ? conversations : [])
    .filter((c) => c && c.id)
    .sort((a, b) => conversationActivityMs(b) - conversationActivityMs(a));
  const totalConversations = sorted.length;
  const picked = sorted.slice(0, maxConv);
  const outConvs = [];
  const outMsgs = [];
  let chars = 0;
  let truncated = false;
  let totalMessagesApprox = 0;
  for (const conv of picked) {
    let msgs = [];
    try {
      msgs = await listMessages(conv.id);
    } catch {
      msgs = [];
    }
    totalMessagesApprox += msgs.length;
    const slimConv = {
      id: String(conv.id),
      platform: String(conv.platform || ''),
      source: String(conv.source || ''),
      externalId: conv.externalId != null ? String(conv.externalId) : '',
      title: String(conv.title || '').slice(0, 240),
      sourceUrl: String(conv.sourceUrl || '').slice(0, 2000),
      createdAt: conv.createdAt || null,
      updatedAt: conv.updatedAt || null,
      lastMessageAt: conv.lastMessageAt || null,
    };
    const convJson = JSON.stringify(slimConv);
    if (chars + convJson.length > maxChars) {
      truncated = true;
      break;
    }
    chars += convJson.length;
    outConvs.push(slimConv);
    const ordered = (Array.isArray(msgs) ? msgs : [])
      .filter((m) => m && m.id)
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
    for (const m of ordered) {
      if (outMsgs.length >= maxMsg) {
        truncated = true;
        break;
      }
      const content = String(m.content || '').slice(0, MEMORY_EXPORT_MSG_CHARS);
      const slimMsg = {
        id: String(m.id),
        conversationId: String(conv.id),
        role: String(m.role || ''),
        content,
        createdAt: m.createdAt || null,
        externalId: m.externalId != null ? String(m.externalId) : '',
        turnIndex: m.turnIndex != null ? m.turnIndex : null,
      };
      const msgJson = JSON.stringify(slimMsg);
      if (chars + msgJson.length > maxChars) {
        truncated = true;
        break;
      }
      chars += msgJson.length;
      outMsgs.push(slimMsg);
    }
    if (truncated) break;
  }
  return {
    ok: true,
    bundle: {
      kind: 'lookon-memory',
      schemaVersion: MEMORY_SCHEMA_VERSION,
      migrationVersion: MEMORY_MIGRATION_VERSION,
      exportedAt: new Date().toISOString(),
      truncated,
      limits: {
        maxConversations: maxConv,
        maxMessages: maxMsg,
        maxChars,
        approxChars: chars,
      },
      conversations: outConvs,
      messages: outMsgs,
    },
    totalConversations,
    totalMessages: totalMessagesApprox,
    exportedConversations: outConvs.length,
    exportedMessages: outMsgs.length,
    truncated,
  };
}

/** 域目录只读盘点：计数 + 策略，无正文 / 无凭据。 */
async function domainsInventory() {
  const portalOn = await hasPortalIntegration();
  let clipsCount = 0;
  let bookmarksTotal = 0;
  let bookmarksPending = 0;
  let bookmarksSynced = 0;
  let foldersCount = 0;
  let memorySessions = 0;
  let memoryMessages = 0;
  let memoryPlatforms = 0;
  try {
    const clips = await listClips();
    clipsCount = Array.isArray(clips) ? clips.length : 0;
  } catch {
    /* ignore */
  }
  try {
    const [records, folders] = await Promise.all([listRecords(), listFolders()]);
    const synced = new Set(await readSyncedBookmarkIds());
    const all = Array.isArray(records) ? records.filter((r) => r && r.id) : [];
    bookmarksTotal = all.length;
    bookmarksSynced = all.filter((r) => synced.has(String(r.id))).length;
    bookmarksPending = Math.max(0, bookmarksTotal - bookmarksSynced);
    foldersCount = Array.isArray(folders) ? folders.length : 0;
  } catch {
    /* ignore */
  }
  try {
    const stats = await summarizeMemoryStats();
    memorySessions = Number(stats?.sessions) || 0;
    memoryMessages = Number(stats?.messages) || 0;
    memoryPlatforms = Number(stats?.platforms) || 0;
  } catch {
    /* ignore */
  }

  let readyMap = {};
  try {
    readyMap = await getReadyMap();
  } catch {
    readyMap = {};
  }
  const readyProviders = Object.keys(readyMap || {}).filter((k) => readyMap[k]);
  let activeProvider = '';
  try {
    activeProvider = String((await getActiveProviderId()) || '');
  } catch {
    activeProvider = '';
  }

  let agentFilter = '';
  try {
    const data = await chrome.storage.local.get('lookon_memory_agent_filter');
    agentFilter = data.lookon_memory_agent_filter != null ? String(data.lookon_memory_agent_filter) : '';
  } catch {
    /* ignore */
  }

  let autoFollow = false;
  let jina = false;
  let selectionBar = false;
  let pageFab = false;
  let templatesCount = 0;
  try {
    const data = await chrome.storage.local.get([
      'lookon_auto_follow',
      'lookon_jina_consent',
      'lookon_templates',
    ]);
    autoFollow = data.lookon_auto_follow === true;
    jina = data.lookon_jina_consent === true;
    templatesCount = Array.isArray(data.lookon_templates) ? data.lookon_templates.length : 0;
  } catch {
    /* ignore */
  }
  try {
    selectionBar = await hasSelectionBarPref();
  } catch {
    /* ignore */
  }
  try {
    pageFab = await hasPageFabPref();
  } catch {
    /* ignore */
  }

  const clipPrefs = await getClipPrefs().catch(() => ({ columns: [], columnKey: '' }));

  const inv = buildDomainsInventory({
    clips: { count: clipsCount },
    bookmarks: {
      count: bookmarksTotal,
      extra: { pending: bookmarksPending, synced: bookmarksSynced },
    },
    memory: {
      count: memorySessions,
      extra: { messages: memoryMessages, platforms: memoryPlatforms },
    },
    folders: { count: foldersCount },
    platform_filters: {
      count: agentFilter ? 1 : 0,
      extra: { filter: agentFilter || null },
    },
    providers: {
      count: readyProviders.length,
      extra: { ready: readyProviders, activeProvider: activeProvider || null },
    },
    web_agents: {
      count: memoryPlatforms,
      extra: { platforms: memoryPlatforms },
    },
    local_agents: { count: 0, extra: { note: 'handles stay on device' } },
    portal_link: {
      count: portalOn ? 1 : 0,
      extra: { enabled: portalOn },
    },
    clip_routing: {
      count: Array.isArray(clipPrefs.columns) ? clipPrefs.columns.length : 0,
      extra: {
        columnKey: clipPrefs.columnKey || '',
        openPortalOnClip: !!clipPrefs.openPortalOnClip,
      },
    },
    reading_behavior: {
      count: [autoFollow, jina, selectionBar, pageFab].filter(Boolean).length,
      extra: { autoFollow, jina, selectionBar, pageFab },
    },
    templates: { count: templatesCount },
  });
  return inv;
}

/**
 * 域级导出：收编 clips / bookmarks / memory；元数据域仅脱敏摘要。
 * @param {{ domain?: string, excludeSynced?: boolean, maxConversations?: number, maxMessages?: number, maxChars?: number }} payload
 */
async function domainExport(payload = {}) {
  const domainId = String(payload.domain || '').trim();
  const meta = getDomain(domainId);
  if (!meta) {
    return { ok: false, error: 'unknown_domain', domain: domainId };
  }
  if (!EXPORTABLE_DOMAINS.includes(domainId)) {
    return {
      ok: false,
      error: 'domain_not_exportable',
      domain: domainId,
      syncPolicy: meta.syncPolicy,
    };
  }
  if (domainId === 'clips') {
    const pending = await clipsPending();
    return {
      ok: !!pending.ok,
      domain: domainId,
      syncPolicy: meta.syncPolicy,
      destination: 'reading_library',
      clips: pending.clips || [],
      total: pending.total != null ? pending.total : (pending.clips || []).length,
      code: pending.code,
      error: pending.error,
    };
  }
  if (domainId === 'bookmarks' || domainId === 'folders') {
    const bm = await bookmarksExport({
      excludeSynced: payload.excludeSynced !== false,
    });
    return {
      ok: !!bm.ok,
      domain: domainId,
      syncPolicy: meta.syncPolicy,
      destination: 'reading_library',
      bookmarks: domainId === 'bookmarks' ? bm.bookmarks || [] : [],
      folders: bm.folders || [],
      totalAll: bm.totalAll,
      pending: bm.pending,
      syncedCount: bm.syncedCount,
      code: bm.code,
      error: bm.error,
    };
  }
  if (domainId === 'memory') {
    const mem = await memoryExport(payload);
    return {
      ...mem,
      domain: domainId,
      syncPolicy: meta.syncPolicy,
      destination: 'encrypted_vault',
    };
  }
  if (domainId === 'providers' || domainId === 'web_agents') {
    const inv = await domainsInventory();
    const row = (inv.domains || []).find((d) => d.id === domainId);
    return {
      ok: true,
      domain: domainId,
      syncPolicy: meta.syncPolicy,
      destination: 'metadata_only',
      metadata: stripSecrets(row?.extra || {}),
      count: row?.count || 0,
    };
  }
  if (domainId === 'portal_link' || domainId === 'clip_routing') {
    const inv = await domainsInventory();
    const row = (inv.domains || []).find((d) => d.id === domainId);
    return {
      ok: true,
      domain: domainId,
      syncPolicy: meta.syncPolicy,
      destination: 'metadata_only',
      metadata: stripSecrets(row?.extra || {}),
      count: row?.count || 0,
    };
  }
  return { ok: false, error: 'domain_not_exportable', domain: domainId };
}

async function bookmarksAck(payload = {}) {
  if (!(await hasPortalIntegration())) {
    return { ok: false, code: 'portal_integration_off', synced: 0 };
  }
  const ids = (Array.isArray(payload.ids) ? payload.ids : [])
    .map((x) => String(x || '').trim())
    .filter(Boolean);
  if (!ids.length) return { ok: true, synced: 0 };
  const prev = await readSyncedBookmarkIds();
  const next = [...new Set([...prev, ...ids])].slice(-2000);
  await chrome.storage.local.set({ [BOOKMARKS_SYNCED_KEY]: next });
  return { ok: true, synced: ids.length, total: next.length };
}

const PORTAL_TAB_URLS = [
  'https://my.onetone.app/*',
  'https://onetone.pages.dev/*',
  'http://127.0.0.1/*',
  'http://localhost/*',
];

function isPortalTabUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const h = u.hostname.toLowerCase();
    if (h === 'my.onetone.app' || h === 'onetone.pages.dev') return true;
    if (h === 'localhost' || h === '127.0.0.1') {
      return /portal|digest|reader|site\//i.test(u.pathname + u.hash);
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** 已打开的过目页若没挂上 content-bridge（扩展重载后常见），主动注入。 */
async function injectPortalBridge(tabId) {
  if (tabId == null) return { ok: false, error: 'no_tab' };
  const ver = chrome.runtime.getManifest().version;
  try {
    // 同版本已挂桥：绝不再 bump gen（否则 status 轮询会掐死进行中的 chat，干等 210s）
    const [{ result: probe } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      func: (wantVer) => {
        try {
          return {
            installed: !!globalThis.__lookonBridgeInstalled,
            ver: String(globalThis.__lookonBridgeVer || ''),
            gen: Number(globalThis.__lookonBridgeGen) || 0,
            fresh:
              !!globalThis.__lookonBridgeInstalled &&
              String(globalThis.__lookonBridgeVer || '') === String(wantVer || ''),
          };
        } catch (_) {
          return { installed: false, ver: '', gen: 0, fresh: false };
        }
      },
      args: [ver],
    });
    if (probe && probe.fresh) return { ok: true, skipped: true, version: ver };

    // 抬高代数，让旧失效脚本的 handler 停手，再装新桥
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        try {
          globalThis.__lookonBridgeGen = (globalThis.__lookonBridgeGen || 0) + 1;
          globalThis.__lookonBridgeInstalled = false;
        } catch (_) {
          /* ignore */
        }
      },
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['src/page/content-bridge.js'],
    });
    return { ok: true, skipped: false, version: ver };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  }
}

async function ensurePortalBridges() {
  if (!(await hasPortalIntegration())) {
    return { ok: false, code: 'portal_integration_off', injected: 0 };
  }
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: PORTAL_TAB_URLS });
  } catch {
    tabs = [];
  }
  const results = [];
  for (const tab of tabs) {
    if (!tab || tab.id == null || !isPortalTabUrl(tab.url)) continue;
    results.push(await injectPortalBridge(tab.id));
  }
  return { ok: true, injected: results.filter((r) => r && r.ok).length };
}

/** 扩展更新后旧 content-script 已废：刷新过目页清掉 Uncaught. */
async function reloadPortalTabs() {
  if (!(await hasPortalIntegration())) {
    return { ok: false, code: 'portal_integration_off', reloaded: 0 };
  }
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: PORTAL_TAB_URLS });
  } catch {
    return { ok: true, reloaded: 0 };
  }
  let n = 0;
  for (const tab of tabs) {
    if (!tab || tab.id == null || !isPortalTabUrl(tab.url)) continue;
    try {
      await chrome.tabs.reload(tab.id);
      n += 1;
    } catch {
      /* ignore */
    }
  }
  return { ok: true, reloaded: n };
}

/**
 * 打开过目站。payload.view=extsync 进同步页；forceNavigate 时即使用已有标签也带目标 URL。
 * @param {{ view?: string, path?: string, forceNavigate?: boolean, requireIntegration?: boolean }} [payload]
 */
async function openGuomuPortal(payload = {}) {
  const requireIntegration = payload.requireIntegration !== false;
  if (requireIntegration && !(await hasPortalIntegration())) {
    return {
      ok: false,
      code: 'portal_integration_off',
      error: '请先在侧栏设置开启「过目站联动」',
    };
  }
  const path = String(payload.path || '/portal').trim() || '/portal';
  const view = payload.view != null ? String(payload.view).trim() : '';
  const base = String(GUOMU_PORTAL_URL || 'https://my.onetone.app/').replace(/\/+$/, '');
  let target = base + (path.startsWith('/') ? path : '/' + path);
  if (view) {
    target += (target.includes('?') ? '&' : '?') + 'view=' + encodeURIComponent(view);
  }
  const forceNavigate = !!payload.forceNavigate || !!view;
  const tabs = await chrome.tabs.query({ url: PORTAL_TAB_URLS });
  if (tabs[0] && tabs[0].id != null) {
    await injectPortalBridge(tabs[0].id).catch(() => {});
    if (forceNavigate) {
      await chrome.tabs.update(tabs[0].id, { active: true, url: target });
    } else {
      // 勿带 url：同 URL 的 tabs.update 也会整页刷新，丢掉阅读进度
      await chrome.tabs.update(tabs[0].id, { active: true });
    }
    if (tabs[0].windowId != null) {
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    }
    return { ok: true, action: forceNavigate ? 'navigated' : 'focused', url: target };
  }
  await chrome.tabs.create({ url: target, active: true });
  return { ok: true, action: 'opened', url: target };
}

const CTX_PAGE_INTERPRET = 'lookon_page_interpret';
const CTX_SEL_TRANSLATE = 'lookon_sel_translate';
const CTX_SEL_EXPLAIN = 'lookon_sel_explain';
const CTX_SEL_ASK = 'lookon_sel_ask';
const CTX_CLIP_PAGE_SUMMARY = 'guomu_clip_page_summary';
const CTX_CLIP_PAGE_LINK = 'guomu_clip_page_link';
const CTX_CLIP_LINK_ONLY = 'guomu_clip_link_only';
const SELECTION_BAR_SCRIPT_ID = 'lookon-selection-bar';
const PAGE_FAB_SCRIPT_ID = 'lookon-page-fab';
let selectionBarPanelAlive = false;

/** Serialize menu rebuilds — overlapping removeAll/create races → duplicate id errors. */
let contextMenusRebuild = Promise.resolve();

function contextMenusRemoveAll() {
  return new Promise((resolve) => {
    try {
      chrome.contextMenus.removeAll(() => {
        void chrome.runtime.lastError;
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

function contextMenusCreate(item) {
  return new Promise((resolve) => {
    try {
      chrome.contextMenus.create(item, () => {
        // Swallow duplicate-id if a prior run partially applied; next rebuild is clean.
        void chrome.runtime.lastError;
        resolve();
      });
    } catch {
      resolve();
    }
  });
}

async function ensureContextMenus() {
  if (!chrome.contextMenus) return;
  const run = contextMenusRebuild.then(() => rebuildContextMenus());
  // Keep the chain alive even when a rebuild fails.
  contextMenusRebuild = run.catch(() => {});
  await run;
}

async function rebuildContextMenus() {
  if (!chrome.contextMenus) return;
  const portalOn = await hasPortalIntegration();
  const lang = await resolveUiLang();
  const brand = lang === 'zh' || lang === 'zh-TW' ? '过目' : 'Lookon';
  const sep = lang === 'en' || lang === 'es' || lang === 'ru' ? ': ' : '：';
  await contextMenusRemoveAll();
  await contextMenusCreate({
    id: CTX_PAGE_INTERPRET,
    title: brand + sep + tIn(lang, 'qPage'),
    contexts: ['page', 'selection'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  await contextMenusCreate({
    id: CTX_SEL_TRANSLATE,
    title: brand + sep + tIn(lang, 'qZh'),
    contexts: ['selection'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  await contextMenusCreate({
    id: CTX_SEL_EXPLAIN,
    title: brand + sep + tIn(lang, 'qEli5'),
    contexts: ['selection'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  await contextMenusCreate({
    id: CTX_SEL_ASK,
    title: brand + sep + tIn(lang, 'selAsk'),
    contexts: ['selection'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  if (!portalOn) return;
  await contextMenusCreate({
    id: CTX_CLIP_PAGE_SUMMARY,
    title: '加入过目（本页摘要）',
    contexts: ['page', 'selection', 'frame'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  await contextMenusCreate({
    id: CTX_CLIP_PAGE_LINK,
    title: '加入过目（仅链接）',
    contexts: ['page', 'frame'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
  await contextMenusCreate({
    id: CTX_CLIP_LINK_ONLY,
    title: '将链接加入过目',
    contexts: ['link'],
    targetUrlPatterns: ['http://*/*', 'https://*/*'],
  });
}

/** Side panel presence via long-lived port from sidepanel.js */
let sidePanelPortCount = 0;
const sidePanelPorts = new Set();

async function pushActiveTabToSidepanels() {
  if (!sidePanelPorts.size) return;
  try {
    let tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tabs[0]) tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    const msg = {
      type: 'lookon_active_tab',
      url: String(tab?.url || ''),
      title: String(tab?.title || ''),
      tabId: tab?.id ?? null,
    };
    for (const port of sidePanelPorts) {
      try {
        port.postMessage(msg);
      } catch {
        /* port died */
      }
    }
  } catch {
    /* ignore */
  }
}

try {
  chrome.runtime.onConnect.addListener((port) => {
    if (!port || port.name !== 'lookon_sidepanel') return;
    sidePanelPorts.add(port);
    sidePanelPortCount += 1;
    selectionBarPanelAlive = true;
    pushActiveTabToSidepanels().catch(() => {});
    port.onDisconnect.addListener(() => {
      sidePanelPorts.delete(port);
      sidePanelPortCount = Math.max(0, sidePanelPortCount - 1);
      if (sidePanelPortCount === 0) selectionBarPanelAlive = false;
    });
  });
  chrome.tabs.onActivated.addListener(() => {
    pushActiveTabToSidepanels().catch(() => {});
  });
  chrome.tabs.onUpdated.addListener((_tabId, info, tab) => {
    if (!info.url && info.status !== 'complete') return;
    if (tab && tab.active) pushActiveTabToSidepanels().catch(() => {});
  });
} catch {
  /* ignore */
}

/** Drop disconnected ports so toggle does not stuck on the close path. */
function pruneDeadSidePanelPorts() {
  for (const port of [...sidePanelPorts]) {
    try {
      port.postMessage({ type: 'lookon_port_probe' });
    } catch {
      sidePanelPorts.delete(port);
      sidePanelPortCount = Math.max(0, sidePanelPortCount - 1);
    }
  }
  if (!sidePanelPorts.size) {
    sidePanelPortCount = 0;
    selectionBarPanelAlive = false;
  } else {
    sidePanelPortCount = sidePanelPorts.size;
  }
}

function sidePanelOpenOptions(tab) {
  if (!tab) return null;
  const opts = {};
  if (tab.windowId != null) opts.windowId = tab.windowId;
  if (tab.id != null) opts.tabId = tab.id;
  if (opts.windowId == null && opts.tabId == null) return null;
  return opts;
}

/**
 * Invoke sidePanel.open in the same turn as a user gesture (no await before this).
 * When no live lookon_sidepanel port exists, also fire close first: after extension
 * reload Chrome may keep a dead shell where open() alone is a no-op.
 * Skip that close when a live port exists — panel is already a real document.
 */
function openSidePanelForTab(tab) {
  const opts = sidePanelOpenOptions(tab);
  if (!opts) return Promise.resolve({ ok: false, error: 'no_tab' });
  pruneDeadSidePanelPorts();
  if (
    !sidePanelPorts.size &&
    chrome.sidePanel &&
    typeof chrome.sidePanel.close === 'function'
  ) {
    const closeOpts =
      opts.windowId != null ? { windowId: opts.windowId } : { tabId: opts.tabId };
    try {
      chrome.sidePanel.close(closeOpts).catch(() => {});
    } catch {
      /* ignore */
    }
  }
  selectionBarPanelAlive = true;
  try {
    return chrome.sidePanel
      .open(opts)
      .then(() => ({ ok: true, opened: true }))
      .catch((e) => ({
        ok: false,
        error: String((e && e.message) || e || 'sidepanel_open_failed'),
      }));
  } catch (e) {
    return Promise.resolve({
      ok: false,
      error: String((e && e.message) || e || 'sidepanel_open_failed'),
    });
  }
}

/** Tell live sidepanel documents to close themselves (works without sidePanel.close). */
function askSidePanelPortsToClose() {
  let n = 0;
  for (const port of [...sidePanelPorts]) {
    try {
      port.postMessage({ type: 'lookon_close_panel' });
      n += 1;
    } catch {
      sidePanelPorts.delete(port);
      sidePanelPortCount = Math.max(0, sidePanelPortCount - 1);
    }
  }
  return n;
}

function markSidePanelClosedLocally() {
  selectionBarPanelAlive = false;
  sidePanelPortCount = 0;
  // Drop port refs now so the next FAB click can open immediately; onDisconnect
  // may arrive a tick later after window.close() / sidePanel.close().
  sidePanelPorts.clear();
}

/** Close side panel. Prefer sidePanel.close (Chrome 141+); always also poke ports. */
function closeSidePanelForTab(tab) {
  const opts = sidePanelOpenOptions(tab);
  if (!opts) return Promise.resolve({ ok: false, error: 'no_tab' });
  const viaPorts = askSidePanelPortsToClose();
  if (chrome.sidePanel && typeof chrome.sidePanel.close === 'function') {
    try {
      const closeOpts =
        opts.windowId != null ? { windowId: opts.windowId } : { tabId: opts.tabId };
      return chrome.sidePanel
        .close(closeOpts)
        .then(() => {
          markSidePanelClosedLocally();
          return { ok: true, closed: true };
        })
        .catch(async (e) => {
          // Chrome 145+: windowId close can miss some panel modes — try tabId.
          if (opts.tabId != null && closeOpts.windowId != null) {
            try {
              await chrome.sidePanel.close({ tabId: opts.tabId });
              markSidePanelClosedLocally();
              return { ok: true, closed: true };
            } catch {
              /* fall through to port fallback */
            }
          }
          if (viaPorts > 0) {
            markSidePanelClosedLocally();
            return { ok: true, closed: true, via: 'port' };
          }
          return {
            ok: false,
            error: String((e && e.message) || e || 'sidepanel_close_failed'),
          };
        });
    } catch (e) {
      if (viaPorts > 0) {
        markSidePanelClosedLocally();
        return Promise.resolve({ ok: true, closed: true, via: 'port' });
      }
      return Promise.resolve({
        ok: false,
        error: String((e && e.message) || e || 'sidepanel_close_failed'),
      });
    }
  }
  if (viaPorts > 0) {
    markSidePanelClosedLocally();
    return Promise.resolve({ ok: true, closed: true, via: 'port' });
  }
  return Promise.resolve({ ok: false, error: 'no_close_api' });
}

/** Toggle: open if closed, close if open. Must run before any await (gesture). */
function toggleSidePanelForTab(tab) {
  pruneDeadSidePanelPorts();
  // Trust live ports only — a stale count with an empty set used to block open forever.
  if (sidePanelPorts.size > 0) return closeSidePanelForTab(tab);
  // openSidePanelForTab ghost-busts (close+open) when ports are empty.
  return openSidePanelForTab(tab);
}

async function interpretFromContextMenu(tab) {
  await openSidePanelForTab(tab);
  try {
    await chrome.storage.local.set({
      [PENDING_PAGE_INTERPRET_KEY]: {
        at: Date.now(),
        tabId: tab && tab.id != null ? tab.id : null,
      },
    });
  } catch {
    /* ignore */
  }
}

async function queuePendingAsk(opts) {
  const tab = opts && opts.tab;
  // Critical: call sidePanel.open BEFORE any await — content-script clicks lose
  // the user gesture as soon as the SW awaits (storage/network).
  const openP = openSidePanelForTab(tab);
  const payload = buildPendingAskPayload({
    prompt: opts && opts.prompt,
    selection: opts && opts.selection,
    label: opts && opts.label,
    tabId: tab && tab.id != null ? tab.id : opts && opts.tabId,
    draft: !!(opts && opts.draft),
  });
  try {
    await chrome.storage.local.set({ [PENDING_ASK_KEY]: payload });
  } catch {
    /* ignore */
  }
  const opened = await openP;
  if (tab && tab.id != null) injectSelectionBar(tab.id).catch(() => {});
  if (!opened || !opened.ok) {
    try {
      await chrome.action.setBadgeText({ text: '!' });
      await chrome.action.setBadgeBackgroundColor({ color: '#0a5c36' });
    } catch {
      /* ignore */
    }
  }
  return { ok: true, pending: payload, panelOpened: !!(opened && opened.ok), panelError: opened && opened.error };
}

async function hasSelectionBarPref() {
  try {
    const data = await chrome.storage.local.get(SELECTION_BAR_PREF_KEY);
    return selectionBarEnabled(data[SELECTION_BAR_PREF_KEY]);
  } catch {
    return false;
  }
}

async function hasAutoQuotePref() {
  try {
    const data = await chrome.storage.local.get(AUTO_QUOTE_KEY);
    return autoQuoteEnabled(data[AUTO_QUOTE_KEY]);
  } catch {
    return false;
  }
}

async function needsSelectionScript() {
  return (await hasSelectionBarPref()) || (await hasAutoQuotePref());
}

/** Read current page selection into quote storage (auto-quote). */
  async function captureTabSelectionQuote(tabId) {
  if (tabId == null || !(await hasAutoQuotePref())) return { ok: false, error: 'off' };
  try {
    const injected = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        try {
          const sel = window.getSelection && window.getSelection();
          let text = '';
          if (sel && !sel.isCollapsed && sel.rangeCount) {
            text = String(sel.toString() || '')
              .replace(/\s+/g, ' ')
              .trim();
          }
          // Toolbar click often clears the live selection; fall back to last publish.
          if (text.length < 2) {
            text = String(
              (typeof window.__lookonLastSel === 'string' && window.__lookonLastSel) || ''
            )
              .replace(/\s+/g, ' ')
              .trim();
          }
          return text.slice(0, 2000);
        } catch (_) {
          return '';
        }
      },
    });
    const text = String((injected && injected[0] && injected[0].result) || '').trim();
    if (text.length < 2) return { ok: false, error: 'empty' };
    let meta = { title: '', url: '', favIconUrl: '' };
    try {
      const tab = await chrome.tabs.get(tabId);
      meta = {
        title: String((tab && tab.title) || '').trim(),
        url: String((tab && tab.url) || '').trim(),
        favIconUrl: String((tab && tab.favIconUrl) || '').trim(),
      };
    } catch {
      /* ignore */
    }
    await chrome.storage.local.set({
      [QUOTE_SELECTION_KEY]: text,
      [QUOTE_SELECTION_META_KEY]: meta,
    });
    return { ok: true, text, meta };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e || 'capture_failed') };
  }
}

async function hasPageFabPref() {
  try {
    const data = await chrome.storage.local.get(PAGE_FAB_PREF_KEY);
    return pageFabEnabled(data[PAGE_FAB_PREF_KEY]);
  } catch {
    return false;
  }
}

async function injectPageFab(tabId) {
  if (tabId == null || !(await hasPageFabPref())) return { ok: false };
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = String((tab && tab.url) || '');
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'bad_url' };
    if (/^(chrome|edge|about|devtools|chrome-extension):/i.test(url) || isBrowserProtectedUrl(url)) {
      return { ok: false, error: 'restricted' };
    }
    // Kimi is a fragile SPA; page FAB previously contributed to blank home/chat.
    if (isKimiSiteUrl(url)) return { ok: false, error: 'kimi_excluded' };
    try {
      const denyData = await chrome.storage.local.get(PAGE_FAB_DENY_KEY);
      if (isPageFabPageDenied(url, denyData[PAGE_FAB_DENY_KEY])) {
        return { ok: false, error: 'denied_page' };
      }
    } catch {
      /* ignore deny read errors */
    }
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['src/page/page-fab.js'],
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e || 'inject_failed') };
  }
}

async function registerPageFabContentScript() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;
  if (!(await hasPageFabPref())) {
    try {
      await chrome.scripting.unregisterContentScripts({ ids: [PAGE_FAB_SCRIPT_ID] });
    } catch {
      /* ignore */
    }
    return;
  }
  const allOk = await hasSilentReadAccess().catch(() => false);
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [PAGE_FAB_SCRIPT_ID] }).catch(() => {});
    if (!allOk) return;
    await chrome.scripting.registerContentScripts([
      {
        id: PAGE_FAB_SCRIPT_ID,
        matches: ['https://*/*', 'http://*/*'],
        excludeMatches: KIMI_EXCLUDE_MATCHES,
        js: ['src/page/page-fab.js'],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
}

const BILI_RAIL_SCRIPT_ID = 'lookon_bili_rail';
const YT_RAIL_SCRIPT_ID = 'lookon_yt_rail';
const OPENVID_RAIL_SCRIPT_ID = 'lookon_openvid_rail';
const YT_RAIL_MATCHES = [
  'https://www.youtube.com/watch*',
  'https://youtube.com/watch*',
  'https://www.youtube.com/shorts/*',
  'https://m.youtube.com/watch*',
  'https://youtu.be/*',
];
const YT_RAIL_TAB_URLS = [
  '*://www.youtube.com/watch*',
  '*://youtube.com/watch*',
  '*://www.youtube.com/shorts/*',
  '*://m.youtube.com/watch*',
  '*://youtu.be/*',
];
const OPENVID_RAIL_MATCHES = [
  'https://www.ted.com/talks/*',
  'https://ted.com/talks/*',
  'https://www.khanacademy.org/*',
  'https://khanacademy.org/*',
];
const OPENVID_RAIL_TAB_URLS = [
  '*://www.ted.com/talks/*',
  '*://ted.com/talks/*',
  '*://www.khanacademy.org/*',
  '*://khanacademy.org/*',
];

function slimRailSegments(segments) {
  return (Array.isArray(segments) ? segments : [])
    .filter((s) => s && typeof s.from === 'number')
    .map((s) => ({
      from: s.from,
      to: typeof s.to === 'number' ? s.to : undefined,
      content: String(s.content || '').trim(),
    }))
    .filter((s) => s.content)
    .slice(0, 400);
}

/** Free gtx endpoint — no key; used for page-rail subtitle translation. */
function parseGoogleTranslatePayload(data) {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return '';
  return data[0]
    .map((part) => (Array.isArray(part) && part[0] != null ? String(part[0]) : ''))
    .join('')
    .trim();
}

function railTextLikelyTarget(text, target) {
  const t = String(text || '').trim();
  if (!t) return true;
  const han = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  const hiraKata = (t.match(/[\u3040-\u30ff]/g) || []).length;
  const hangul = (t.match(/[\uac00-\ud7af]/g) || []).length;
  const cyr = (t.match(/[\u0400-\u04ff]/g) || []).length;
  const latin = (t.match(/[A-Za-z]/g) || []).length;
  const tl = String(target || '').toLowerCase();
  if (tl.startsWith('zh')) return han >= 2 && han >= Math.max(1, latin);
  if (tl === 'ja') return han + hiraKata >= 2 && latin < han + hiraKata;
  if (tl === 'ko') return hangul >= 2 && latin < hangul;
  if (tl === 'ru') return cyr >= 2 && latin < cyr;
  if (tl === 'en' || tl === 'es') return latin >= 4 && han === 0 && hangul === 0 && cyr === 0;
  return false;
}

/** Drop same-language / Chinese-as-English fakes that would hide the bilingual line. */
function railTranslationUsable(src, out, target) {
  const s = String(src || '').trim();
  const o = String(out || '').trim();
  if (!o || o === s) return false;
  const tl = String(target || '').toLowerCase();
  const han = (o.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (o.match(/[A-Za-z]/g) || []).length;
  if (tl === 'en' || tl.startsWith('en')) {
    if (han >= 2 && han >= latin) return false;
  }
  if (tl.startsWith('zh')) {
    if (latin >= 4 && latin > han) return false;
  }
  return true;
}

function filterRailTranslateRows(rows, srcByIndex, target) {
  const list = Array.isArray(rows) ? rows : [];
  return list.filter((row) => {
    const i = Number(row?.i);
    const zh = String(row?.zh || '').trim();
    if (!Number.isFinite(i) || !zh) return false;
    const src = srcByIndex instanceof Map ? srcByIndex.get(i) : '';
    return railTranslationUsable(src, zh, target);
  });
}

/** Timed fetch for free translators — hanging Google/Lingva was freezing「翻译字幕 n/m…」. */
async function railFetch(url, timeoutMs = 7000) {
  const ms = Math.max(1500, Number(timeoutMs) || 7000);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } catch (e) {
    if (e?.name === 'AbortError') {
      throw Object.assign(new Error('rail_fetch_timeout'), { code: 'timeout', status: 408 });
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function railHardFail(err) {
  const code = String(err?.code || '');
  const status = Number(err?.status) || 0;
  return (
    code === 'gtx_blocked' ||
    code === 'mm_quota' ||
    code === 'timeout' ||
    status === 429 ||
    status === 503
  );
}

async function translateTextGoogleGtx(text, target) {
  const q = String(text || '').trim();
  if (!q) return '';
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=' +
    encodeURIComponent(target) +
    '&dt=t&q=' +
    encodeURIComponent(q.slice(0, 1800));
  const res = await railFetch(url, 7000);
  const raw = await res.text();
  if (!res.ok) throw Object.assign(new Error(`gtx_${res.status}`), { status: res.status });
  // Captcha / HTML interstitial — treat as hard failure so we fall back.
  if (!raw || /^\s*</.test(raw) || /sorry\/index|traffic|captcha/i.test(raw)) {
    throw Object.assign(new Error('gtx_blocked'), { code: 'gtx_blocked', status: 429 });
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('gtx_bad_json');
  }
  const out = parseGoogleTranslatePayload(data);
  if (!out) throw new Error('gtx_empty');
  return out;
}

async function translateTextMyMemory(text, target) {
  const q = String(text || '').trim();
  if (!q) return '';
  // 500-byte cap on q
  const clipped = q.slice(0, 450);
  const langpair = `Autodetect|${target}`;
  const url =
    'https://api.mymemory.translated.net/get?q=' +
    encodeURIComponent(clipped) +
    '&langpair=' +
    encodeURIComponent(langpair);
  const res = await railFetch(url, 7000);
  if (!res.ok) throw Object.assign(new Error(`mm_${res.status}`), { status: res.status });
  const data = await res.json();
  const out = String(data?.responseData?.translatedText || '').trim();
  if (Number(data?.responseStatus) === 429 || /MYMEMORY WARNING|QUOTA/i.test(out)) {
    throw Object.assign(new Error('mm_quota'), { code: 'mm_quota', status: 429 });
  }
  if (Number(data?.responseStatus) !== 200 || !out) throw new Error('mm_empty');
  return out;
}

const LINGVA_HOSTS = ['https://lingva.ml', 'https://lingva.lunar.icu'];

/** Public Lingva instances — tertiary free rail when Google/MyMemory are blocked. */
async function translateTextLingva(text, target) {
  const q = String(text || '').trim();
  if (!q) return '';
  const tl = String(target || 'en').split('-')[0] || 'en';
  const path =
    '/api/v1/auto/' + encodeURIComponent(tl) + '/' + encodeURIComponent(q.slice(0, 500));
  let lastErr = new Error('lingva_empty');
  for (const host of LINGVA_HOSTS) {
    try {
      const res = await railFetch(host + path, 5000);
      if (!res.ok) {
        lastErr = Object.assign(new Error(`lingva_${res.status}`), { status: res.status });
        continue;
      }
      const data = await res.json();
      const out = String(data?.translation || '').trim();
      if (out && !/unavailable|error/i.test(out)) return out;
      lastErr = new Error('lingva_empty');
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e || 'lingva_fail'));
      if (railHardFail(lastErr)) break;
    }
  }
  throw lastErr;
}

async function translateTextFree(text, target, provider = 'auto') {
  const pref = String(provider || 'auto').toLowerCase();
  if (pref === 'mymemory') return translateTextMyMemory(text, target);
  if (pref === 'google') return translateTextGoogleGtx(text, target);
  if (pref === 'lingva') return translateTextLingva(text, target);
  try {
    return await translateTextGoogleGtx(text, target);
  } catch {
    try {
      return await translateTextMyMemory(text, target);
    } catch {
      return translateTextLingva(text, target);
    }
  }
}

/** Pack many cues into one Google request; markers keep line alignment. */
function packRailTranslateMarked(items) {
  return items.map((it) => `[${it.i}] ${it.text}`).join('\n');
}

function unpackRailTranslateMarked(translated, fallbackItems) {
  const text = String(translated || '');
  /** @type {Map<number, string>} */
  const map = new Map();
  const re = /\[\s*(\d+)\s*\]\s*([^\[]*)/g;
  let m;
  while ((m = re.exec(text))) {
    const i = Number(m[1]);
    const zh = String(m[2] || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (Number.isFinite(i) && zh) map.set(i, zh);
  }
  if (map.size >= Math.max(1, Math.floor(fallbackItems.length * 0.5))) {
    return [...map.entries()].map(([i, zh]) => ({ i, zh }));
  }
  // Fallback: plain line count match when markers were stripped.
  const lines = text
    .split(/\n+/)
    .map((s) => s.replace(/^\s*\[?\d+\]?[.)、:：\-\]]\s*/, '').trim())
    .filter(Boolean);
  if (lines.length === fallbackItems.length) {
    return fallbackItems.map((it, idx) => ({ i: it.i, zh: lines[idx] }));
  }
  return [];
}

async function translateRailItemsConcurrent(items, target, provider, concurrency) {
  /** @type {{ i: number, zh: string }[]} */
  const out = [];
  let cursor = 0;
  /** @type {Error | null} */
  let hardFail = null;
  let softFails = 0;
  const n = Math.min(Math.max(1, concurrency), Math.max(1, items.length));
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (cursor < items.length) {
        if (hardFail) return;
        const idx = cursor;
        cursor += 1;
        const item = items[idx];
        try {
          const zh = await translateTextFree(item.text, target, provider);
          if (zh && railTranslationUsable(item.text, zh, target)) {
            out.push({ i: item.i, zh });
            softFails = 0;
          } else {
            softFails += 1;
            if (softFails >= 4 && !out.length) {
              hardFail = Object.assign(new Error('provider_empty'), { code: 'blocked' });
              return;
            }
          }
        } catch (e) {
          softFails += 1;
          if (railHardFail(e) || (softFails >= 3 && !out.length)) {
            hardFail = e instanceof Error ? e : new Error(String(e || 'provider_fail'));
            return;
          }
        }
      }
    }),
  );
  if (hardFail && !out.length) throw hardFail;
  return out;
}

async function translateRailPackGoogle(items, target) {
  if (!items.length) return [];
  // Prefer small packs: better marker survival + less captcha risk.
  if (items.length > 10) {
    /** @type {{ i: number, zh: string }[]} */
    const all = [];
    for (let i = 0; i < items.length; i += 10) {
      const part = await translateRailPackGoogle(items.slice(i, i + 10), target);
      all.push(...part);
    }
    return all;
  }
  const packed = packRailTranslateMarked(items);
  if (packed.length > 1600) {
    const mid = Math.ceil(items.length / 2);
    const left = await translateRailPackGoogle(items.slice(0, mid), target);
    const right = await translateRailPackGoogle(items.slice(mid), target);
    return [...left, ...right];
  }
  const srcByIndex = new Map(items.map((it) => [it.i, it.text]));
  try {
    const out = await translateTextGoogleGtx(packed, target);
    const rows = filterRailTranslateRows(unpackRailTranslateMarked(out, items), srcByIndex, target);
    if (rows.length) return rows;
  } catch (e) {
    // Hard block / rate-limit / timeout: skip concurrent Google singles, let auto fall through.
    if (railHardFail(e)) return [];
    /* soft fail → concurrent singles */
  }
  try {
    const singles = await translateRailItemsConcurrent(items, target, 'google', 3);
    return filterRailTranslateRows(singles, srcByIndex, target);
  } catch {
    return [];
  }
}

async function railTranslateBatchInner(payload) {
  const target = String((payload && payload.target) || 'zh-CN').trim() || 'zh-CN';
  const provider = String((payload && payload.provider) || 'auto').toLowerCase() || 'auto';
  const items = Array.isArray(payload && payload.items) ? payload.items : [];
  /** @type {{ i: number, zh: string }[]} */
  const rows = [];
  const need = [];
  /** @type {Map<number, string>} */
  const srcByIndex = new Map();
  let lastFailCode = '';
  for (const it of items) {
    const i = Number(it?.i);
    const text = String(it?.text || '').replace(/\s+/g, ' ').trim();
    if (!Number.isFinite(i) || i < 0 || !text) continue;
    srcByIndex.set(i, text);
    if (railTextLikelyTarget(text, target)) {
      rows.push({ i, zh: text });
      continue;
    }
    need.push({ i, text });
  }
  if (!need.length) {
    rows.sort((a, b) => a.i - b.i);
    return { ok: true, rows, target, provider };
  }

  // llm is handled in railTranslateBatch (quiet public-model path).
  if (provider === 'llm') {
    return { ok: false, rows: [], target, provider, code: 'use_llm' };
  }

  const pushFiltered = (list) => {
    for (const row of filterRailTranslateRows(list, srcByIndex, target)) rows.push(row);
  };

  if (provider === 'google' || provider === 'auto') {
    try {
      const packedRows = await translateRailPackGoogle(need, target);
      pushFiltered(packedRows);
      // If auto and Google got nothing useful, fall through to MyMemory / Lingva.
      if (packedRows.length || provider === 'google') {
        rows.sort((a, b) => a.i - b.i);
        return {
          ok: !!rows.length,
          rows,
          target,
          provider: packedRows.length ? 'google' : provider,
          code: rows.length ? '' : lastFailCode || 'blocked',
        };
      }
    } catch (e) {
      lastFailCode =
        e?.code === 'gtx_blocked' || e?.status === 429
          ? 'blocked'
          : e?.code === 'timeout'
            ? 'timeout'
            : lastFailCode;
      if (provider === 'google') {
        rows.sort((a, b) => a.i - b.i);
        return { ok: false, rows, target, provider, code: lastFailCode || 'blocked' };
      }
    }
  }

  if (provider === 'mymemory' || provider === 'auto') {
    try {
      const mm = await translateRailItemsConcurrent(need, target, 'mymemory', 4);
      pushFiltered(mm);
      if (mm.length || provider === 'mymemory') {
        rows.sort((a, b) => a.i - b.i);
        return {
          ok: !!rows.length,
          rows,
          target,
          provider: 'mymemory',
          code: rows.length ? '' : 'quota',
        };
      }
    } catch (e) {
      lastFailCode =
        e?.code === 'mm_quota' ? 'quota' : e?.code === 'timeout' ? 'timeout' : lastFailCode || 'quota';
      if (provider === 'mymemory') {
        rows.sort((a, b) => a.i - b.i);
        return { ok: false, rows, target, provider, code: lastFailCode || 'quota' };
      }
    }
  }

  // Tertiary free rail when Google + MyMemory are dead — keep concurrency low + short.
  if (provider === 'auto' || provider === 'lingva') {
    try {
      const lv = await translateRailItemsConcurrent(need, target, 'lingva', 2);
      pushFiltered(lv);
      rows.sort((a, b) => a.i - b.i);
      return {
        ok: !!rows.length,
        rows,
        target,
        provider: 'lingva',
        code: rows.length ? '' : lastFailCode || 'blocked',
      };
    } catch (e) {
      lastFailCode = e?.code === 'timeout' ? 'timeout' : lastFailCode || 'blocked';
    }
  }

  rows.sort((a, b) => a.i - b.i);
  return { ok: !!rows.length, rows, target, provider, code: lastFailCode || 'blocked' };
}

function buildRailTranslateLlmPrompt(items, target) {
  const t = String(target || 'zh-CN').toLowerCase();
  const dest =
    t === 'en' || t.startsWith('en')
      ? 'English'
      : t === 'zh-tw'
        ? '繁體中文'
        : t.startsWith('zh')
          ? '简体中文'
          : t === 'ja'
            ? '日本語'
            : t === 'ko'
              ? '한국어'
              : t === 'es'
                ? 'español'
                : t === 'ru'
                  ? 'русский'
                  : String(target || 'zh-CN');
  const lines = (Array.isArray(items) ? items : []).map(
    (it) => `${it.i}\t${String(it.text || '').replace(/\s+/g, ' ').trim()}`,
  );
  return `Translate the following subtitles into ${dest}. Output JSON array only — no markdown, no explanation. Format: [{"i":number,"zh":"translation"}]. Keep each i identical to the left index.\n\n${lines.join('\n')}`;
}

function parseRailTranslateLlmAnswer(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  let jsonText = text;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fence) jsonText = fence[1].trim();
  const start = jsonText.indexOf('[');
  const end = jsonText.lastIndexOf(']');
  if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  /** @type {{ i: number, zh: string }[]} */
  const out = [];
  for (const row of parsed) {
    const i = Number(row?.i ?? row?.index);
    const zh = String(row?.zh ?? row?.text ?? '').trim();
    if (!Number.isFinite(i) || i < 0 || !zh) continue;
    out.push({ i, zh });
  }
  return out;
}

/** Prefer public OpenAI-compatible lanes — avoid kimi_web so subtitle batches don't mint sidebar chats. */
async function pickRailTranslateLlmProviderId() {
  const prefer = ['kilo', 'pollinations', 'raccoon', 'opencode_zen', 'workbuddy'];
  for (const id of prefer) {
    if (await isProviderReady(id)) return id;
  }
  const active = await getActiveProviderId();
  if (
    active &&
    active !== 'kimi_web' &&
    (await isProviderReady(active))
  ) {
    return active;
  }
  if (await isProviderReady('chrome_ai')) return 'chrome_ai';
  return '';
}

/**
 * Quiet subtitle translate via the user's ready public model.
 * Returns rows only — never opens sidepanel chat bubbles.
 */
async function railTranslateViaLlm(need, target) {
  const items = Array.isArray(need) ? need : [];
  if (!items.length) return { ok: true, rows: [], target, provider: 'llm' };
  const providerId = await pickRailTranslateLlmProviderId();
  if (!providerId) {
    return { ok: false, rows: [], target, provider: 'llm', code: 'no_llm' };
  }
  const srcByIndex = new Map(items.map((it) => [it.i, it.text]));
  try {
    // quietInternal: no streamToken → no sidepanel bubbles /「未完成」chips.
    const res = await chat({
      freeAsk: true,
      question: buildRailTranslateLlmPrompt(items, target),
      title: '字幕翻译',
      text: '',
      providerId,
      allowPublicFallback: true,
      quietInternal: true,
    });
    const parsed = parseRailTranslateLlmAnswer(res?.answer || res?.content || '');
    const rows = filterRailTranslateRows(parsed, srcByIndex, target);
    rows.sort((a, b) => a.i - b.i);
    return {
      ok: !!rows.length,
      rows,
      target,
      provider: 'llm',
      llmProviderId: providerId,
      code: rows.length ? '' : 'llm_empty',
    };
  } catch (e) {
    return {
      ok: false,
      rows: [],
      target,
      provider: 'llm',
      llmProviderId: providerId,
      code: e?.code || 'llm_fail',
    };
  }
}

/**
 * Free translators first (short cap); auto/llm fall back to quiet public-model translate.
 * Avoids sidepanel「未完成」spam — chat() runs in SW only.
 */
async function railTranslateBatch(payload) {
  const target = String((payload && payload.target) || 'zh-CN').trim() || 'zh-CN';
  const provider = String((payload && payload.provider) || 'auto').toLowerCase() || 'auto';
  const items = Array.isArray(payload && payload.items) ? payload.items : [];
  const need = [];
  for (const it of items) {
    const i = Number(it?.i);
    const text = String(it?.text || '').replace(/\s+/g, ' ').trim();
    if (!Number.isFinite(i) || i < 0 || !text) continue;
    if (!railTextLikelyTarget(text, target)) need.push({ i, text });
  }

  if (provider === 'llm') {
    try {
      return await raceTimeout(railTranslateViaLlm(need, target), 55000, 'llm_timeout');
    } catch (e) {
      return {
        ok: false,
        rows: [],
        target,
        provider: 'llm',
        code: e?.code === 'llm_timeout' ? 'timeout' : 'llm_fail',
      };
    }
  }

  let freeResult;
  try {
    freeResult = await raceTimeout(railTranslateBatchInner(payload), 10000, 'rail_translate_timeout');
  } catch (e) {
    freeResult = {
      ok: false,
      rows: [],
      target,
      provider,
      code: e?.code === 'rail_translate_timeout' || e?.code === 'timeout' ? 'timeout' : 'blocked',
    };
  }

  const freeRows = Array.isArray(freeResult?.rows) ? freeResult.rows : [];
  if (freeRows.length) return freeResult;

  // Internalize public LLM as bilingual capability when free rails are dead.
  if (provider === 'auto') {
    try {
      const llm = await raceTimeout(railTranslateViaLlm(need, target), 55000, 'llm_timeout');
      if (llm && Array.isArray(llm.rows) && llm.rows.length) return llm;
      return {
        ok: false,
        rows: [],
        target,
        provider: 'auto',
        code: llm?.code || freeResult?.code || 'blocked',
      };
    } catch (e) {
      return {
        ok: false,
        rows: [],
        target,
        provider: 'auto',
        code:
          e?.code === 'llm_timeout'
            ? 'timeout'
            : freeResult?.code || 'blocked',
      };
    }
  }

  return freeResult;
}

function slimRailChapters(chapters) {
  return (Array.isArray(chapters) ? chapters : [])
    .map((c) => {
      if (!c || typeof c !== 'object') return null;
      const title = String(c.title || c.name || c.content || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      const time = Number(c.time ?? c.from ?? c.start);
      if (!Number.isFinite(time) || time < 0) return null;
      return { title: title || `§`, time };
    })
    .filter(Boolean)
    .slice(0, 80);
}

async function pushBiliRailToTab(tabId, segments, chapters) {
  if (tabId == null) return;
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: 'bili_rail_push',
      payload: {
        segments: slimRailSegments(segments),
        chapters: slimRailChapters(chapters),
      },
    });
  } catch {
    /* content script may not be injected yet */
  }
}

async function pushYtRailToTab(tabId, segments, chapters) {
  if (tabId == null) return;
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: 'yt_rail_push',
      payload: {
        segments: slimRailSegments(segments),
        chapters: slimRailChapters(chapters),
      },
    });
  } catch {
    /* content script may not be injected yet */
  }
}

async function pushOpenvidRailToTab(tabId, segments, pageKey, chapters) {
  if (tabId == null) return;
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: 'openvid_rail_push',
      payload: {
        segments: slimRailSegments(segments),
        chapters: slimRailChapters(chapters),
        pageKey: pageKey ? String(pageKey) : '',
      },
    });
  } catch {
    /* content script may not be injected yet */
  }
}

async function registerBiliRailContentScript() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;
  const granted = await hasBiliHostAccess().catch(() => false);
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [BILI_RAIL_SCRIPT_ID] }).catch(() => {});
  } catch {
    /* ignore */
  }
  if (!granted) return;
  try {
    await chrome.scripting.registerContentScripts([
      {
        id: BILI_RAIL_SCRIPT_ID,
        matches: ['https://www.bilibili.com/video/*', 'https://bilibili.com/video/*'],
        js: [
          'src/shared/lookon-export.js',
          'src/video/video-rail-i18n.js',
          'src/video/video-rail-translate.js',
          'src/video/video-rail-tip-ux.js',
          'src/video/bili-rail.js',
        ],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
  // Inject into already-open B站 tabs (register alone only hits future loads).
  try {
    const tabs = await chrome.tabs.query({ url: ['*://www.bilibili.com/video/*', '*://bilibili.com/video/*'] });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: [
            'src/shared/lookon-export.js',
            'src/video/video-rail-i18n.js',
            'src/video/video-rail-translate.js',
            'src/video/video-rail-tip-ux.js',
            'src/video/bili-rail.js',
          ],
        });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

async function registerYtRailContentScript() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;
  const granted = await hasYtHostAccess().catch(() => false);
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [YT_RAIL_SCRIPT_ID] }).catch(() => {});
  } catch {
    /* ignore */
  }
  if (!granted) return;
  try {
    await chrome.scripting.registerContentScripts([
      {
        id: YT_RAIL_SCRIPT_ID,
        matches: YT_RAIL_MATCHES,
        js: [
          'src/shared/lookon-export.js',
          'src/video/video-rail-i18n.js',
          'src/video/video-rail-translate.js',
          'src/video/video-rail-tip-ux.js',
          'src/video/yt-rail.js',
        ],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
  try {
    const tabs = await chrome.tabs.query({ url: YT_RAIL_TAB_URLS });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: [
            'src/shared/lookon-export.js',
            'src/video/video-rail-i18n.js',
            'src/video/video-rail-translate.js',
            'src/video/video-rail-tip-ux.js',
            'src/video/yt-rail.js',
          ],
        });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

const OPENVID_BRIDGE_SCRIPT_ID = 'lookon_openvid_player_bridge';

async function registerOpenvidRailContentScript() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;
  const granted = await hasOpenvidHostAccess().catch(() => false);
  try {
    await chrome.scripting
      .unregisterContentScripts({ ids: [OPENVID_RAIL_SCRIPT_ID, OPENVID_BRIDGE_SCRIPT_ID] })
      .catch(() => {});
  } catch {
    /* ignore */
  }
  if (!granted) return;
  try {
    await chrome.scripting.registerContentScripts([
      {
        id: OPENVID_BRIDGE_SCRIPT_ID,
        matches: OPENVID_RAIL_MATCHES,
        js: ['src/video/openvid-player-bridge.js'],
        runAt: 'document_idle',
        world: 'MAIN',
        persistAcrossSessions: true,
      },
      {
        id: OPENVID_RAIL_SCRIPT_ID,
        matches: OPENVID_RAIL_MATCHES,
        js: [
          'src/shared/lookon-export.js',
          'src/video/video-rail-i18n.js',
          'src/video/video-rail-translate.js',
          'src/video/video-rail-tip-ux.js',
          'src/video/openvid-rail.js',
        ],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
  try {
    const tabs = await chrome.tabs.query({ url: OPENVID_RAIL_TAB_URLS });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: 'MAIN',
          files: ['src/video/openvid-player-bridge.js'],
        });
      } catch {
        /* ignore */
      }
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: [
            'src/shared/lookon-export.js',
            'src/video/video-rail-i18n.js',
            'src/video/video-rail-translate.js',
            'src/video/video-rail-tip-ux.js',
            'src/video/openvid-rail.js',
          ],
        });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

async function readVisiblePageText(tabId) {
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const title = document.title || '';
        const raw = (document.body && document.body.innerText) || '';
        const text = String(raw || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 12000);
        return { title, text, url: location.href };
      },
    });
    return result || null;
  } catch {
    return null;
  }
}

const REGION_CAPTURE_Q_KEY = 'lookon_region_capture_q';

// Chrome captureVisibleTab effectively needs <all_urls> or activeTab (site-only often fails).
async function hasCaptureHostAccess(_tabUrl) {
  try {
    if (await chrome.permissions.contains({ origins: ['<all_urls>'] })) return true;
    if (await chrome.permissions.contains({ origins: ['*://*/*'] })) return true;
  } catch {
    /* ignore */
  }
  return false;
}

async function cropDataUrlToRegion(dataUrl, cssRect, dpr, viewW, viewH) {
  const norm = normalizeCropRect(cssRect, viewW, viewH);
  if (norm.w < 8 || norm.h < 8) return dataUrl;
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob);
  const src = cropSourceRect(norm, dpr, bmp.width, bmp.height);
  const canvas = new OffscreenCanvas(src.w, src.h);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bmp, src.x, src.y, src.w, src.h, 0, 0, src.w, src.h);
  try {
    bmp.close();
  } catch {
    /* ignore */
  }
  const outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  const buf = await outBlob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:image/jpeg;base64,${btoa(bin)}`;
}

async function resolveCaptureTab(opts) {
  opts = opts || {};
  if (opts.tabId != null) {
    try {
      const tab = await chrome.tabs.get(opts.tabId);
      if (tab && tab.id != null) return tab;
    } catch {
      /* fall through */
    }
  }
  // Side panel focus often makes currentWindow unreliable — prefer last focused.
  try {
    const [focused] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (focused && focused.id != null) return focused;
  } catch {
    /* ignore */
  }
  try {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (active && active.id != null) return active;
  } catch {
    /* ignore */
  }
  return null;
}

function isCaptureInjectDenied(msg) {
  return /Cannot access|must request permission|host permission|Cannot script|The extensions gallery|chrome:\/\/|edge:\/\/|about:/i.test(
    String(msg || ''),
  );
}

async function beginRegionCapture(opts) {
  opts = opts || {};
  const tab = await resolveCaptureTab(opts);
  if (!tab || tab.id == null) return { ok: false, error: 'no_active_tab', code: 'no_active_tab' };
  const tabUrl = String(tab.url || '');
  if (!/^https?:\/\//i.test(tabUrl)) {
    return { ok: false, error: 'unsupported_url', code: 'unsupported_url' };
  }
  if (isKimiSiteUrl(tabUrl)) {
    return { ok: false, error: 'kimi_excluded', code: 'kimi_excluded' };
  }
  if (!(await hasCaptureHostAccess(tabUrl))) {
    return { ok: false, error: 'need_https_all', code: 'need_https_all' };
  }
  try {
    await chrome.storage.local.set({
      [REGION_CAPTURE_Q_KEY]: {
        question: String(opts.question || SCREENSHOT_DEFAULT_QUESTION),
        tabId: tab.id,
        at: Date.now(),
      },
    });
  } catch {
    /* ignore */
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['src/page/page-shot-region.js'],
    });
  } catch (e) {
    const msg = String((e && e.message) || e || 'inject_failed');
    if (isCaptureInjectDenied(msg)) {
      return { ok: false, error: 'capture_denied', code: 'capture_denied', detail: msg };
    }
    return {
      ok: false,
      error: msg,
      code: 'inject_failed',
    };
  }
  return { ok: true, tabId: tab.id };
}

async function finishRegionCapture(payload, sender) {
  payload = payload || {};
  if (payload.cancel) {
    try {
      await chrome.storage.local.remove(REGION_CAPTURE_Q_KEY);
    } catch {
      /* ignore */
    }
    return { ok: true, cancelled: true };
  }
  const tab = (sender && sender.tab) || null;
  if (!tab || tab.id == null || tab.windowId == null) {
    return { ok: false, error: 'no_active_tab' };
  }
  let question = SCREENSHOT_DEFAULT_QUESTION;
  try {
    const data = await chrome.storage.local.get(REGION_CAPTURE_Q_KEY);
    const q = data[REGION_CAPTURE_Q_KEY];
    if (q && q.question) question = String(q.question);
    await chrome.storage.local.remove(REGION_CAPTURE_Q_KEY);
  } catch {
    /* ignore */
  }
  if (!(await hasCaptureHostAccess(tab.url || ''))) {
    return { ok: false, error: 'need_https_all', code: 'need_https_all' };
  }
  let dataUrl = '';
  try {
    dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'jpeg',
      quality: 82,
    });
  } catch (e) {
    const msg = String((e && e.message) || e || 'capture_failed');
    return {
      ok: false,
      error: /activeTab|<all_urls>|permission/i.test(msg) ? 'capture_denied' : msg,
      code: /activeTab|<all_urls>|permission/i.test(msg) ? 'capture_denied' : undefined,
      detail: msg,
    };
  }
  try {
    dataUrl = await cropDataUrlToRegion(
      dataUrl,
      { x: payload.x, y: payload.y, w: payload.w, h: payload.h },
      payload.dpr,
      payload.viewW || 1,
      payload.viewH || 1
    );
  } catch {
    /* keep full frame if crop fails */
  }
  const draft = String(payload.mode || '') === 'stash';
  const out = await captureVisibleAsk({
    openPanel: true,
    tabId: tab.id,
    dataUrl,
    question,
    draft,
  });
  return out;
}

async function captureVisibleAsk(opts) {
  opts = opts || {};
  const question = String(opts.question || SCREENSHOT_DEFAULT_QUESTION).trim();
  let tab = null;
  if (opts.tabId != null) {
    try {
      tab = await chrome.tabs.get(opts.tabId);
    } catch {
      tab = null;
    }
  }
  if (!tab) {
    const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = active || null;
  }
  if (!tab || tab.id == null || tab.windowId == null) {
    return { ok: false, error: 'no_active_tab' };
  }
  const tabUrl = String(tab.url || '');
  let dataUrl = String(opts.dataUrl || '');
  if (!dataUrl) {
    // captureVisibleTab needs host access for this tab (or activeTab — sidepanel/FAB 没有).
    if (!(await hasCaptureHostAccess(tabUrl))) {
      return {
        ok: false,
        error: 'need_https_all',
        code: 'need_https_all',
      };
    }
    try {
      dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: 'jpeg',
        quality: 72,
      });
    } catch (e) {
      const msg = String((e && e.message) || e || 'capture_failed');
      if (/activeTab|<all_urls>|permission/i.test(msg)) {
        return {
          ok: false,
          error: 'capture_denied',
          code: 'capture_denied',
          detail: msg,
        };
      }
      return { ok: false, error: msg };
    }
  }
  const snip = await readVisiblePageText(tab.id);
  const text = buildScreenshotAskText({
    title: (snip && snip.title) || tab.title || '',
    url: (snip && snip.url) || tab.url || '',
    text: (snip && snip.text) || '',
    question,
  });
  const providerId = await getActiveProviderId().catch(() => '');
  const activeModel = providerId
    ? await getActiveModel(providerId).catch(() => '')
    : '';
  const visionNote = providerVisionNote(providerId, undefined, activeModel);
  if (opts.openPanel !== false) {
    const openP = openSidePanelForTab(tab);
    const asDraft = !!opts.draft;
    const payload = buildPendingAskPayload({
      prompt: '',
      selection: text,
      label: '截图提问',
      tabId: tab.id,
      draft: asDraft,
    });
    // Store image separately for sidepanel preview (best-effort).
    try {
      await chrome.storage.local.set({
        [PENDING_ASK_KEY]: {
          ...payload,
          prompt: asDraft ? '' : '__eli5__',
          screenshotDataUrl: dataUrl,
          visionNote,
        },
      });
    } catch {
      /* ignore */
    }
    const opened = await openP;
    return {
      ok: true,
      panelOpened: !!(opened && opened.ok),
      visionNote,
      text,
      dataUrl: dataUrl ? dataUrl.slice(0, 48) + '…' : '',
    };
  }
  return { ok: true, text, dataUrl, visionNote, title: tab.title || '', url: tab.url || '' };
}

/** Panel already opened by the message listener (gesture). Only write pending / capture. */
async function handlePageFabAction(payload, sender) {
  const tab = (sender && sender.tab) || null;
  const action = String((payload && payload.action) || '');
  if (action === 'open') return { ok: true };
  if (action === 'configure') {
    try {
      await chrome.storage.local.set({ lookon_fab_open_settings: Date.now() });
    } catch {
      /* ignore */
    }
    return { ok: true, settings: true };
  }
  if (action === 'tpl_new') {
    try {
      await chrome.storage.local.set({ lookon_fab_open_tpl_new: Date.now() });
    } catch {
      /* ignore */
    }
    return { ok: true, tplNew: true };
  }
  if (action === 'tpl_manage') {
    try {
      await chrome.storage.local.set({ lookon_fab_open_tpl_manage: Date.now() });
    } catch {
      /* ignore */
    }
    return { ok: true, tplManage: true };
  }
  if (action === 'import_tpl') {
    try {
      await chrome.storage.local.set({ lookon_fab_open_import: Date.now() });
    } catch {
      /* ignore */
    }
    return { ok: true, importTpl: true };
  }
  if (action === 'list_prompts') {
    try {
      const prompts = await listSelectionBarSkills();
      return { ok: true, prompts };
    } catch {
      return { ok: true, prompts: [] };
    }
  }
  if (action === 'list_tabs') {
    try {
      return await listOpenTabs();
    } catch {
      return { ok: true, tabs: [] };
    }
  }
  if (action === 'prompt' || action === 'prompt_by_id') {
    const lang = await resolveUiLang();
    let prompt = String((payload && payload.prompt) || '').trim();
    let label = String((payload && payload.label) || '').trim();
    if (action === 'prompt_by_id' || (!prompt && payload && payload.tplId)) {
      const tplId = String((payload && payload.tplId) || '').trim();
      if (!tplId) return { ok: false, error: 'empty_tpl' };
      try {
        const prompts = await listSelectionBarSkills();
        const hit = (prompts || []).find((p) => p && String(p.id) === tplId);
        if (!hit || !String(hit.prompt || '').trim()) {
          return { ok: false, error: 'tpl_missing' };
        }
        prompt = String(hit.prompt || '').trim();
        if (!label) label = String(hit.label || '').trim();
      } catch {
        return { ok: false, error: 'tpl_missing' };
      }
    }
    label = label || tIn(lang, 'ask') || '提问';
    if (!prompt) return { ok: false, error: 'empty_prompt' };
    const pending = buildPendingAskPayload({
      prompt,
      selection: '',
      label,
      tabId: tab && tab.id,
      draft: false,
    });
    try {
      await chrome.storage.local.set({ [PENDING_ASK_KEY]: pending });
    } catch {
      /* ignore */
    }
    return { ok: true, pending };
  }
  // ask: page FAB shows a local float composer; no pending / no draft sidepanel.
  if (action === 'ask') {
    return { ok: true, local: true };
  }
  if (action === 'ask_submit') {
    const prompt = String((payload && payload.prompt) || '').trim();
    if (!prompt) return { ok: false, error: 'empty_prompt' };
    const title = String((payload && payload.quoteTitle) || '').trim();
    const shortTitle = title ? (title.length > 28 ? title.slice(0, 28) + '…' : title) : '';
    const label = String((payload && payload.label) || '').trim() || shortTitle || prompt;
    const quoteTabIds = Array.isArray(payload && payload.quoteTabIds) ? payload.quoteTabIds : [];
    const quoteFiles = Array.isArray(payload && payload.quoteFiles) ? payload.quoteFiles : [];
    const pending = buildPendingAskPayload({
      prompt,
      selection: '',
      label,
      quoteTitle: title,
      tabId: tab && tab.id,
      quoteTabIds,
      quoteFiles,
      draft: false,
    });
    try {
      await chrome.storage.local.set({ [PENDING_ASK_KEY]: pending });
    } catch {
      /* ignore */
    }
    return { ok: true, pending };
  }
  if (action === 'summarize' || action === 'translate') {
    const lang = await resolveUiLang();
    const prompt = action === 'translate' ? '__translate_zh__' : '__page_interpret__';
    const label = action === 'translate' ? tIn(lang, 'pageTipZh') : tIn(lang, 'pageTipSum');
    const pending = buildPendingAskPayload({
      prompt,
      selection: '',
      label,
      tabId: tab && tab.id,
      draft: false,
    });
    try {
      await chrome.storage.local.set({ [PENDING_ASK_KEY]: pending });
    } catch {
      /* ignore */
    }
    return { ok: true, pending };
  }
  if (action === 'screenshot') {
    const out = await beginRegionCapture({ tabId: tab && tab.id });
    if (!out.ok) {
      if (
        out.code === 'need_https_all' ||
        out.error === 'need_https_all' ||
        out.code === 'capture_denied' ||
        out.error === 'capture_denied'
      ) {
        try {
          await chrome.storage.local.set({
            [PENDING_ASK_KEY]: {
              ...buildPendingAskPayload({
                prompt: '',
                selection: '',
                label: '截图提问',
                tabId: tab && tab.id,
                draft: true,
              }),
              needAllUrls: true,
            },
          });
        } catch {
          /* ignore */
        }
      }
      return out;
    }
    return { ok: true, region: true };
  }
  return { ok: false, error: 'unknown_action' };
}

async function listSelectionBarSkills() {
  try {
    const lang = await resolveUiLang();
    const data = await chrome.storage.local.get([
      'lookon_templates',
      'lookon_hidden_templates',
    ]);
    const custom = Array.isArray(data.lookon_templates) ? data.lookon_templates : [];
    const hidden = new Set(
      Array.isArray(data.lookon_hidden_templates)
        ? data.lookon_hidden_templates.map(String)
        : []
    );
    const builtins = [
      { id: '__page_interpret__', label: tIn(lang, 'tplPage'), prompt: '__page_interpret__' },
      { id: '__mindmap__', label: tIn(lang, 'tplMind'), prompt: '__mindmap__' },
      { id: '__summarize__', label: tIn(lang, 'qSummarize'), prompt: '__summarize__' },
    ].filter((t) => !hidden.has(t.id));
    const extras = custom.filter((t) => t && !hidden.has(String(t.id)));
    return listBarTemplates(builtins.concat(extras));
  } catch {
    return [];
  }
}

async function injectSelectionBar(tabId) {
  if (tabId == null || !(await needsSelectionScript())) return { ok: false };
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = String((tab && tab.url) || '');
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'bad_url' };
    if (/^(chrome|edge|about|devtools|chrome-extension):/i.test(url) || isBrowserProtectedUrl(url)) {
      return { ok: false, error: 'restricted' };
    }
    if (isKimiSiteUrl(url)) return { ok: false, error: 'kimi_excluded' };
    // Deny list only hides the floating bar (canShowBar); auto-quote still needs the script.
    if (await hasSelectionBarPref()) {
      try {
        const denyData = await chrome.storage.local.get(SEL_BAR_DENY_KEY);
        if (
          isSelectionBarHostDenied(url, denyData[SEL_BAR_DENY_KEY]) &&
          !(await hasAutoQuotePref())
        ) {
          return { ok: false, error: 'denied_host' };
        }
      } catch {
        /* ignore deny read errors */
      }
    }
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['src/page/selection-bar.js'],
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e || 'inject_failed') };
  }
}

async function registerSelectionBarContentScript() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;
  if (!(await needsSelectionScript())) {
    try {
      await chrome.scripting.unregisterContentScripts({ ids: [SELECTION_BAR_SCRIPT_ID] });
    } catch {
      /* ignore */
    }
    return;
  }
  // Persist only when all-HTTPS (or broad) silent read is already granted.
  const allOk = await hasSilentReadAccess().catch(() => false);
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [SELECTION_BAR_SCRIPT_ID] }).catch(() => {});
    if (!allOk) return;
    await chrome.scripting.registerContentScripts([
      {
        id: SELECTION_BAR_SCRIPT_ID,
        matches: ['https://*/*', 'http://*/*'],
        excludeMatches: KIMI_EXCLUDE_MATCHES,
        js: ['src/page/selection-bar.js'],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
}

async function handleSelectionAskMessage(payload, sender) {
  const tab = (sender && sender.tab) || (payload && payload.tab) || null;
  const selection = String((payload && payload.selection) || '').trim();
  if (!selection) return { ok: false, error: 'empty_selection' };
  const draft = !!(payload && payload.draft);
  const prompt = draft ? '' : String((payload && payload.prompt) || '');
  const label = String((payload && payload.label) || '').trim();
  const quoteTitle = String((payload && payload.quoteTitle) || '').trim();
  const quoteTabIds = Array.isArray(payload && payload.quoteTabIds) ? payload.quoteTabIds : [];
  const quoteFiles = Array.isArray(payload && payload.quoteFiles) ? payload.quoteFiles : [];
  // Panel already opened by the onMessage branch for content-script clicks;
  // still write pending + inject. Skip a second open to avoid double work.
  const payloadAsk = buildPendingAskPayload({
    prompt,
    selection,
    label,
    quoteTitle,
    tabId: tab && tab.id != null ? tab.id : null,
    quoteTabIds,
    quoteFiles,
    draft,
  });
  try {
    await chrome.storage.local.set({ [PENDING_ASK_KEY]: payloadAsk });
  } catch {
    /* ignore */
  }
  if (tab && tab.id != null) injectSelectionBar(tab.id).catch(() => {});
  return { ok: true, pending: payloadAsk };
}

async function readTabSnippet(tabId) {
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({
        title: document.title || '',
        text: (document.body && document.body.innerText) || '',
        url: location.href,
      }),
    });
    return result || null;
  } catch {
    return null;
  }
}

function waitTabComplete(tabId, ms = 20000) {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(onUpdated);
      reject(Object.assign(new Error('page_load_timeout'), { code: 'page_load_timeout' }));
    }, ms);
    function finish() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    }
    function onUpdated(id, info) {
      if (id === tabId && info.status === 'complete') finish();
    }
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.tabs.get(tabId).then((tab) => {
      if (tab && tab.status === 'complete') finish();
    }).catch(() => {});
  });
}

const PENDING_PAGE_TEXT_KEY = 'lookon_pending_page_text';
const PAGE_TEXT_RESULT_KEY = 'lookon_page_text_result';
const PAGE_TEXT_WAIT_MS = 75_000;
const PROMPT_SILENT_KEY = 'lookon_prompt_silent';
const SILENT_READ_ALL = ['https://*/*'];
const SILENT_GRANT_WAIT_MS = 90_000;

function normalizePageTextUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    u.hash = '';
    let path = u.pathname || '/';
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    u.pathname = path;
    return u.toString();
  } catch {
    return String(url || '')
      .trim()
      .replace(/\/+$/, '')
      .split('#')[0];
  }
}

function pageTextUrlsMatch(a, b) {
  return normalizePageTextUrl(a) === normalizePageTextUrl(b);
}

/** 文章 URL → 仅该主机的 optional 匹配式，如 https://www.36kr.com/* */
function originPatternFromUrl(url) {
  const u = new URL(String(url || '').trim());
  if (!/^https?:$/i.test(u.protocol)) {
    throw Object.assign(new Error('invalid_url'), { code: 'invalid_url' });
  }
  return `${u.protocol}//${u.hostname}/*`;
}

function hostFromUrl(url) {
  try {
    return new URL(String(url || '').trim()).hostname || '';
  } catch {
    return '';
  }
}

function isWeixinArticleUrl(url) {
  try {
    return /(^|\.)mp\.weixin\.qq\.com$/i.test(new URL(String(url || '').trim()).hostname);
  } catch {
    return /mp\.weixin\.qq\.com/i.test(String(url || ''));
  }
}

/** 微信文 URL 常带一堆追踪参数；用 sn / __biz+mid 对齐已开标签，避免反复新开后台页 */
function weixinArticleKey(url) {
  try {
    const u = new URL(String(url || '').trim());
    const sn = u.searchParams.get('sn') || '';
    const biz = u.searchParams.get('__biz') || '';
    const mid = u.searchParams.get('mid') || '';
    const idx = u.searchParams.get('idx') || '';
    if (sn) return `sn:${sn}`;
    if (biz && mid) return `biz:${biz}|${mid}|${idx}`;
  } catch {
    /* fall through */
  }
  return normalizePageTextUrl(url);
}

function findOpenArticleTab(url, tabs) {
  const list = Array.isArray(tabs) ? tabs : [];
  const want = normalizePageTextUrl(url);
  const wx = isWeixinArticleUrl(url);
  const wxKey = wx ? weixinArticleKey(url) : '';
  return (
    list.find((t) => {
      if (t.id == null || !t.url) return false;
      if (normalizePageTextUrl(t.url) === want) return true;
      if (wx && wxKey && isWeixinArticleUrl(t.url) && weixinArticleKey(t.url) === wxKey) {
        return true;
      }
      return false;
    }) || null
  );
}

/** 并行取第一个 ok；都失败则回最后一份失败结果 */
function firstOkResult(promises) {
  const list = Array.isArray(promises) ? promises : [];
  return new Promise((resolve) => {
    let left = list.length;
    let lastFail = null;
    if (!left) {
      resolve(null);
      return;
    }
    list.forEach((p) => {
      Promise.resolve(p)
        .then((r) => {
          if (r && r.ok) {
            resolve(r);
            return;
          }
          lastFail = r || lastFail;
          if (--left <= 0) resolve(lastFail);
        })
        .catch(() => {
          if (--left <= 0) resolve(lastFail);
        });
    });
  });
}

function packPageTextResult(page, requestId) {
  const text = String((page && page.text) || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 48_000);
  const html = String((page && page.html) || '').slice(0, 200_000);
  return {
    ok: text.length >= 80,
    requestId: requestId || '',
    title: (page && page.title) || '',
    text,
    html,
    url: (page && page.url) || '',
    chars: text.length,
    error:
      text.length >= 80
        ? undefined
        : '正文过短或未加载完（常见于反爬/需登录站）。可点「打开原文」后在 Lookon 点「页面解读」',
  };
}

/** 已授权读该文章站（单站或历史上的 HTTPS 全站 optional）。无 url 时表示是否已授过任意站。 */
async function hasSilentReadAccess(url) {
  try {
    if (url) {
      const u = new URL(String(url || '').trim());
      if (u.protocol !== 'https:') return false;
      const pattern = originPatternFromUrl(url);
      if (await chrome.permissions.contains({ origins: [pattern] })) return true;
      if (await chrome.permissions.contains({ origins: SILENT_READ_ALL })) return true;
      // 兼容旧版曾授予的 *://*/*
      if (await chrome.permissions.contains({ origins: ['*://*/*'] })) return true;
      return false;
    }
    const all = await chrome.permissions.getAll();
    const origins = Array.isArray(all.origins) ? all.origins : [];
    return origins.some(
      (o) =>
        o === '*://*/*' ||
        o === 'https://*/*' ||
        /^https:\/\/[^*/]+\/\*$/i.test(o)
    );
  } catch {
    return false;
  }
}

async function readSilentPrompt() {
  const store = await chrome.storage.local.get(PROMPT_SILENT_KEY);
  const raw = store[PROMPT_SILENT_KEY];
  if (!raw) return null;
  if (typeof raw === 'object' && raw.url) return raw;
  return null;
}

async function clearSilentPrompt() {
  try {
    await chrome.storage.local.remove(PROMPT_SILENT_KEY);
  } catch {
    /* ignore */
  }
  try {
    await chrome.action.setBadgeText({ text: '' });
  } catch {
    /* ignore */
  }
}

/**
 * 按文章域名申请 optional 权限（默认，仅 HTTPS）；payload.all 才申请全部 HTTPS 站。
 * 须在扩展页用户手势下调用。
 */
async function enableSilentRead(payload) {
  const wantAll = !!(payload && payload.all);
  const already = !!(payload && payload.alreadyGranted);
  if (wantAll) {
    let granted = already
      ? await chrome.permissions.contains({ origins: SILENT_READ_ALL }).catch(() => false)
      : await chrome.permissions.request({ origins: SILENT_READ_ALL });
    if (granted) {
      await clearSilentPrompt();
      registerSelectionBarContentScript().catch(() => {});
      registerPageFabContentScript().catch(() => {});
    }
    return { ok: !!granted, granted: !!granted, scope: 'all', host: '所有 HTTPS 网站' };
  }
  let url = String((payload && payload.url) || '').trim();
  if (!url) {
    const pending = await readSilentPrompt();
    url = (pending && pending.url) || '';
  }
  if (!/^https:\/\//i.test(url)) {
    return { ok: false, granted: false, error: url ? 'https_only' : 'missing_url' };
  }
  const pattern = originPatternFromUrl(url);
  const host = hostFromUrl(url);
  let granted = already
    ? await chrome.permissions.contains({ origins: [pattern] }).catch(() => false)
    : await chrome.permissions.request({ origins: [pattern] });
  if (granted) {
    await clearSilentPrompt();
    registerSelectionBarContentScript().catch(() => {});
    registerPageFabContentScript().catch(() => {});
  }
  return { ok: !!granted, granted: !!granted, scope: 'origin', origin: pattern, host };
}

async function disableSilentRead() {
  try {
    const all = await chrome.permissions.getAll();
    const origins = (all.origins || []).filter(
      (o) =>
        o === '*://*/*' ||
        o === 'https://*/*' ||
        o === 'http://*/*' ||
        /^https?:\/\/[^*/]+\/\*$/i.test(o)
    );
    // 勿动通道/门户必需 host_permissions 里的固定站
    const required = new Set(
      (chrome.runtime.getManifest().host_permissions || []).map(String)
    );
    const removable = origins.filter((o) => !required.has(o));
    if (removable.length) await chrome.permissions.remove({ origins: removable });
  } catch {
    /* ignore */
  }
  await clearSilentPrompt();
  registerSelectionBarContentScript().catch(() => {});
  return { ok: true, granted: false };
}

async function silentReadStatus(payload) {
  const url = String((payload && payload.url) || '').trim();
  const pending = await readSilentPrompt();
  const checkUrl = url || (pending && pending.url) || '';
  const granted = checkUrl
    ? await hasSilentReadAccess(checkUrl)
    : await hasSilentReadAccess();
  return {
    ok: true,
    granted,
    host: checkUrl ? hostFromUrl(checkUrl) : (pending && pending.host) || '',
    origin: checkUrl
      ? (() => {
          try {
            return originPatternFromUrl(checkUrl);
          } catch {
            return '';
          }
        })()
      : (pending && pending.origin) || '',
    pendingUrl: (pending && pending.url) || '',
    pendingHost: (pending && pending.host) || '',
  };
}

const ARTICLE_SELECTORS = [
  '#js_content',
  '.rich_media_content',
  '.articleDetailContent',
  '.article-content',
  '.article-holder',
  '.read-article',
  '.article-wrapper',
  '.kr-article',
  '[class*="articleDetail"]',
  '[class*="articleContent"]',
  '[class*="ArticleContent"]',
  '[class*="article-content"]',
  '.post-content',
  '.entry-content',
  'article',
  '[role="main"]',
  'main',
];

function htmlToPlainText(html, baseUrl) {
  try {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    for (const sel of ['script', 'style', 'noscript', 'iframe', 'svg', 'nav', 'footer', 'header']) {
      doc.querySelectorAll(sel).forEach((n) => n.remove());
    }
    const title = String(
      (doc.querySelector('title') && doc.querySelector('title').textContent) || ''
    ).trim();
    let best = '';
    let bestNode = null;
    for (const sel of ARTICLE_SELECTORS) {
      doc.querySelectorAll(sel).forEach((n) => {
        const t = String(n.textContent || '')
          .replace(/\r/g, '')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        if (t.length > best.length) {
          best = t;
          bestNode = n;
        }
      });
    }
    if (best.length < 80) {
      const body = String((doc.body && doc.body.textContent) || '')
        .replace(/\r/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
      if (body.length > best.length) {
        best = body;
        bestNode = doc.body;
      }
    }
    let htmlOut = '';
    if (bestNode) {
      const clone = bestNode.cloneNode(true);
      clone.querySelectorAll('script,style,noscript,iframe').forEach((n) => n.remove());
      clone.querySelectorAll('img').forEach((img) => {
        const raw =
          img.getAttribute('data-src') ||
          img.getAttribute('data-original') ||
          img.getAttribute('data-lazy-src') ||
          img.getAttribute('data-actualsrc') ||
          img.getAttribute('src') ||
          '';
        try {
          const abs = new URL(raw, baseUrl || undefined).href;
          if (/^https?:\/\//i.test(abs)) img.setAttribute('src', abs);
        } catch {
          /* keep */
        }
        img.removeAttribute('srcset');
      });
      htmlOut = clone.innerHTML || '';
    }
    return { title, text: best, html: htmlOut };
  } catch {
    return { title: '', text: '', html: '' };
  }
}

/** 在页面上下文里挑最长正文节点（覆盖 36氪/微信等常见壳），并保留图片 HTML。 */
async function readTabArticle(tabId) {
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (selectors) => {
      let best = '';
      let bestEl = null;
      for (const sel of selectors) {
        document.querySelectorAll(sel).forEach((n) => {
          const t = String((n && n.innerText) || '').trim();
          if (t.length > best.length) {
            best = t;
            bestEl = n;
          }
        });
      }
      if (best.length < 80) {
        const body = String((document.body && document.body.innerText) || '').trim();
        if (body.length > best.length) {
          best = body;
          bestEl = document.body;
        }
      }
      let html = '';
      if (bestEl) {
        const clone = bestEl.cloneNode(true);
        clone.querySelectorAll('script,style,noscript,iframe').forEach((n) => n.remove());
        clone.querySelectorAll('img').forEach((img) => {
          const raw =
            img.getAttribute('data-src') ||
            img.getAttribute('data-original') ||
            img.getAttribute('data-lazy-src') ||
            img.getAttribute('data-actualsrc') ||
            img.getAttribute('src') ||
            '';
          try {
            const abs = new URL(raw, location.href).href;
            if (/^https?:\/\//i.test(abs)) img.setAttribute('src', abs);
          } catch {
            /* keep */
          }
          img.removeAttribute('srcset');
        });
        html = clone.innerHTML || '';
      }
      return {
        title: document.title || '',
        text: best,
        html,
        url: location.href,
      };
    },
    args: [ARTICLE_SELECTORS],
  });
  return result || null;
}

/** ponytail: SPA/反爬站 complete 后才灌正文；轮询到够长或超时。 */
async function pollTabArticle(tabId, minChars = 120, timeoutMs = 18_000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    try {
      last = await readTabArticle(tabId);
      if (last && String(last.text || '').trim().length >= minChars) return last;
      // DOM 短时顺带抠内嵌 JSON，避免干等到超时
      const emb = await readTabEmbeddedArticle(tabId);
      if (emb && String(emb.text || '').trim().length >= minChars) return emb;
    } catch {
      break;
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  return last;
}

/** 从壳页抠 JSON-LD / 内嵌 content 字段（36氪等 SPA 常有，DOM 却是空的）。 */
function extractEmbeddedFromHtml(html) {
  const raw = String(html || '');
  let best = '';
  let bestHtml = '';
  const consider = (rawVal) => {
    const s = String(rawVal || '');
    if (!s || s.length < 80) return;
    const asText = s
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (asText.length > best.length) {
      best = asText;
      bestHtml = /<[a-z]/i.test(s)
        ? s
        : asText
            .split(/\n{2,}/)
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`)
            .join('');
    }
  };
  const walk = (node, depth = 0) => {
    if (!node || depth > 10) return;
    if (typeof node === 'string') {
      consider(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((x) => walk(x, depth + 1));
      return;
    }
    if (typeof node !== 'object') return;
    for (const key of [
      'articleBody',
      'widgetContent',
      'articleContent',
      'article_content',
      'content',
      'text',
      'description',
    ]) {
      if (typeof node[key] === 'string') consider(node[key]);
    }
    for (const v of Object.values(node)) walk(v, depth + 1);
  };
  const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRe.exec(raw))) {
    try {
      walk(JSON.parse(m[1].trim()));
    } catch {
      /* ignore */
    }
  }
  const nextRe = /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i;
  const next = nextRe.exec(raw);
  if (next) {
    try {
      walk(JSON.parse(next[1].trim()));
    } catch {
      /* ignore */
    }
  }
  // 兜底：脚本里 "widgetContent":"<p>..." 这类转义串
  const contentRe =
    /"(?:widgetContent|articleContent|articleBody|article_content)"\s*:\s*"((?:\\.|[^"\\]){120,})"/g;
  while ((m = contentRe.exec(raw))) {
    try {
      consider(JSON.parse(`"${m[1]}"`));
    } catch {
      /* ignore */
    }
  }
  return { text: best, html: bestHtml };
}

async function fetchPageTextByNetworkOnce(url) {
  const res = await fetch(url, {
    credentials: 'include',
    redirect: 'follow',
    headers: {
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    },
  });
  if (!res.ok) {
    throw Object.assign(new Error(`http_${res.status}`), { code: 'fetch_http' });
  }
  const html = await res.text();
  const finalUrl = res.url || url;
  const parsed = htmlToPlainText(html, finalUrl);
  const embedded = extractEmbeddedFromHtml(html);
  let text = parsed.text || '';
  let htmlOut = parsed.html || '';
  if (String(embedded.text || '').length > String(text).length) {
    text = embedded.text;
    htmlOut = embedded.html || htmlOut;
  }
  return {
    title: parsed.title,
    text,
    html: htmlOut,
    url: finalUrl,
  };
}

/** ponytail: 反爬偶发空壳；连试 2 次（再多只拖慢「抽取中」）。 */
async function fetchPageTextByNetwork(url) {
  let last = null;
  let lastErr = null;
  for (let i = 0; i < 2; i++) {
    try {
      const page = await fetchPageTextByNetworkOnce(url);
      last = page;
      if (String((page && page.text) || '').trim().length >= 80) return page;
    } catch (e) {
      lastErr = e;
    }
    if (i === 0) await new Promise((r) => setTimeout(r, 280));
  }
  if (last) return last;
  throw lastErr || Object.assign(new Error('fetch_failed'), { code: 'fetch_failed' });
}

/** Markdown 图 → img；允许 URL 被换行拆开（Jina 常见）。 */
function markdownImagesToHtml(md) {
  return String(md || '').replace(
    /!\[([^\]]*)\]\(\s*(https?:\/\/[\s\S]*?)\s*\)/g,
    (_, alt, src) => {
      const href = String(src).replace(/\s+/g, '');
      if (!/^https?:\/\//i.test(href)) return '';
      const a = String(alt || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;');
      const h = href.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
      return `<img src="${h}" alt="${a}" loading="lazy" referrerpolicy="no-referrer">`;
    }
  );
}

function jinaMarkdownToReading(md) {
  let body = String(md || '')
    .replace(/\r/g, '')
    .replace(/^(?:Title|URL|Published Time|Markdown Content):.*$/gim, '')
    .trim();
  // 先抽图，避免进 <p> 后被转义成字面量
  const imgs = [];
  body = body.replace(/!\[([^\]]*)\]\(\s*(https?:\/\/[\s\S]*?)\s*\)/g, (_, alt, src) => {
    const token = `\n\n@@IMG${imgs.length}@@\n\n`;
    imgs.push(markdownImagesToHtml(`![${alt}](${String(src).replace(/\s+/g, '')})`));
    return token;
  });
  const paras = body
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, ' ').replace(/^#{1,6}\s+/, '').trim())
    .filter((p) => p.length >= 1);
  const htmlParts = [];
  const textParts = [];
  for (const p of paras) {
    const m = /^@@IMG(\d+)@@$/.exec(p);
    if (m) {
      htmlParts.push(imgs[Number(m[1])] || '');
      continue;
    }
    if (p.length < 8) continue;
    textParts.push(p);
    htmlParts.push(
      `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`
    );
  }
  return {
    text: textParts.join('\n\n'),
    html: htmlParts.filter(Boolean).join('\n'),
  };
}

const JINA_CONSENT_KEY = 'lookon_jina_consent';
const PUBLIC_FAILOVER_KEY = 'lookon_public_failover';
/** 静默抽文失败时，是否允许后台短暂打开原文标签渲染 DOM。默认关。 */
const BG_TAB_EXTRACT_KEY = 'lookon_bg_tab_extract';
const AUTO_FOLLOW_KEY = 'lookon_auto_follow';
const AUTO_FOLLOW_CONSENT_V2_KEY = 'lookon_auto_follow_consent_v2';

async function hasJinaConsent() {
  const data = await chrome.storage.local.get(JINA_CONSENT_KEY);
  return data[JINA_CONSENT_KEY] === true;
}

async function hasPublicFailover() {
  // 默认关：须设置里显式开启「公共通道自动备用」
  const data = await chrome.storage.local.get(PUBLIC_FAILOVER_KEY);
  return data[PUBLIC_FAILOVER_KEY] === true;
}

async function hasBgTabExtract() {
  const data = await chrome.storage.local.get(BG_TAB_EXTRACT_KEY);
  return data[BG_TAB_EXTRACT_KEY] === true;
}

/** Jina Reader 兜底：固定域名，不打开原文标签。须用户同意。 */
async function fetchPageTextViaJina(url) {
  if (!(await hasJinaConsent())) {
    throw Object.assign(new Error('jina_consent_required'), { code: 'jina_consent_required' });
  }
  const safeUrl = sanitizeUrlForJina(url);
  const res = await fetch('https://r.jina.ai/' + safeUrl, {
    redirect: 'follow',
    headers: {
      Accept: 'text/plain',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    },
  });
  if (!res.ok) {
    throw Object.assign(new Error(`jina_${res.status}`), { code: 'jina_http' });
  }
  const raw = String((await res.text()) || '').trim();
  const converted = jinaMarkdownToReading(raw);
  return {
    title: '',
    text: converted.text,
    html: converted.html,
    url: safeUrl,
  };
}

function raceTimeout(promise, ms, code = 'timeout') {
  let timer = 0;
  return Promise.race([
    Promise.resolve(promise).finally(() => {
      if (timer) clearTimeout(timer);
    }),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error(code), { code }));
      }, ms);
    }),
  ]);
}

/** 丢掉 Jina 的站点壳/404 导航页，避免当「正文」又拖慢后续。 */
function jinaBodyLooksReal(text) {
  const t = String(text || '').trim();
  if (t.length < 80) return false;
  if (/returned error 404|页面不存在|Not Found/i.test(t) && t.length < 2500) return false;
  if (/账号设置|我的关注|我的收藏/.test(t) && /申请的项目|账号设置/.test(t) && t.length < 3000) {
    return false;
  }
  return true;
}

// 抽取成功条件（完整版）：
// 1) 对该文章 origin 有 host 权限（optional 单站或 all-urls），且
// 2) 下列任一拿到 >=80 字正文：已开标签 DOM / fetch HTML / Jina / 后台开页渲染后读 DOM
// 登录墙/强反爬：后台标签仍可能短；需用户打开已登录原文再「页面解读」。
/** 从已渲染标签的 HTML 抠 JSON-LD / __NEXT_DATA__ / widgetContent（36氪等 DOM 空壳时）。 */
async function readTabEmbeddedArticle(tabId) {
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({
        html: document.documentElement ? document.documentElement.outerHTML : '',
        title: document.title || '',
        url: location.href,
      }),
    });
    if (!result || !result.html) return null;
    const embedded = extractEmbeddedFromHtml(result.html);
    const text = String((embedded && embedded.text) || '').trim();
    if (text.length < 80) return null;
    return {
      title: result.title || '',
      text,
      html: (embedded && embedded.html) || '',
      url: result.url || '',
    };
  } catch {
    return null;
  }
}

async function nudgeTabForSpa(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        try {
          window.scrollTo(0, Math.max(document.body.scrollHeight, 2400));
        } catch {
          /* ignore */
        }
      },
    });
  } catch {
    /* 无 host 权限时注入失败，上层会走其它兜底 */
  }
  await new Promise((r) => setTimeout(r, 500));
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        try {
          window.scrollTo(0, 0);
        } catch {
          /* ignore */
        }
      },
    });
  } catch {
    /* ignore */
  }
}

/** 后台开页落到验证码/人机页时，勿静默关掉标签。 */
function pageLooksLikeCaptcha(page) {
  const title = String((page && page.title) || '');
  const text = String((page && page.text) || '').slice(0, 2500);
  const html = String((page && page.html) || '').slice(0, 12000);
  const blob = `${title}\n${text}\n${html}`;
  return (
    /验证码|人机验证|滑动验证|安全验证|请完成验证|访问验证|阿里云验证|腾讯验证|点选|拖动滑块|环境异常|去验证|完成验证后即可继续访问|当前环境异常/.test(
      blob
    ) ||
    /captcha|challenge-platform|cf-turnstile|cf-challenge|geetest|hcaptcha|recaptcha|are you a robot|unusual traffic|just a moment|checking your browser|verify you are human|security check/i.test(
      blob
    )
  );
}

/** 微信文：点开「展开全文」并解除 #js_content 高度限制 */
async function prepareWeixinTab(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const js = document.getElementById('js_content');
        if (js) {
          js.style.maxHeight = 'none';
          js.style.overflow = 'visible';
        }
        document.querySelectorAll('a, button, span, div').forEach((el) => {
          const t = String((el.innerText || el.textContent || '')).trim();
          if (!/^(展开全文|阅读全文|查看全文|继续阅读|点击阅读全文|剩余全文)$/.test(t)) return;
          try {
            el.click();
          } catch {
            /* ignore */
          }
        });
        try {
          window.scrollTo(0, Math.min((document.body && document.body.scrollHeight) || 0, 5000));
        } catch {
          /* ignore */
        }
      },
    });
  } catch {
    /* 无 host 权限时跳过 */
  }
  await new Promise((r) => setTimeout(r, 700));
}

async function fetchPageTextViaBackgroundTab(url, requestId, progressId, opts) {
  let tabId = null;
  let keepTab = false;
  const prog = progressId || requestId || '';
  const weixin = !!(opts && opts.weixin) || isWeixinArticleUrl(url);
  try {
    // 微信：优先复用已开原文标签，避免反复 tabs.create 又被节流
    if (weixin) {
      let openTabs = [];
      try {
        openTabs = await chrome.tabs.query({});
      } catch {
        openTabs = [];
      }
      const existing = findOpenArticleTab(url, openTabs);
      if (existing && existing.id != null) {
        tabId = existing.id;
        emitPageTextProgress(prog, 'bg_reuse', '复用已开的微信文标签…', 52);
        try {
          await chrome.tabs.update(tabId, { autoDiscardable: false });
        } catch {
          /* ignore */
        }
        await prepareWeixinTab(tabId);
        await nudgeTabForSpa(tabId);
        emitPageTextProgress(prog, 'bg_read', '正在读取微信正文…', 78);
        const reused = await pollTabArticle(tabId, 160, 36_000);
        const packedReuse = packPageTextResult(reused, requestId);
        if (packedReuse && packedReuse.ok) {
          keepTab = true; // 用户原本就开着，别关
          return { ...packedReuse, via: 'background_tab_reuse' };
        }
        tabId = null; // 复用失败再新开；勿在 finally 关掉用户标签
      }
    }

    emitPageTextProgress(
      prog,
      'bg_open',
      weixin ? '正在后台打开微信文…' : '正在后台打开原文…',
      48
    );
    const tab = await chrome.tabs.create({ url, active: false });
    tabId = tab && tab.id;
    if (tabId == null) return null;
    try {
      await chrome.tabs.update(tabId, { autoDiscardable: false });
    } catch {
      /* ignore */
    }
    emitPageTextProgress(prog, 'bg_load', '原文标签加载中…', 55);
    try {
      await waitTabComplete(tabId, weixin ? 35_000 : 25_000);
    } catch {
      /* complete 超时仍试读：SPA 可能已有部分 DOM */
    }
    // SPA / 微信灌水常在 complete 之后
    emitPageTextProgress(prog, 'bg_render', weixin ? '等待微信正文渲染…' : '等待页面渲染正文…', 68);
    await new Promise((r) => setTimeout(r, weixin ? 2200 : 1200));
    if (weixin) await prepareWeixinTab(tabId);
    await nudgeTabForSpa(tabId);
    if (weixin) await prepareWeixinTab(tabId);
    emitPageTextProgress(prog, 'bg_read', weixin ? '正在读取微信正文…' : '正在读取渲染后的正文…', 82);
    const page = await pollTabArticle(tabId, weixin ? 160 : 120, weixin ? 40_000 : 28_000);
    let packed = packPageTextResult(page, requestId);
    if (packed && packed.ok) return { ...packed, via: 'background_tab' };
    // DOM 仍短：从页面源码抠内嵌 JSON（36氪 widgetContent 等）
    emitPageTextProgress(prog, 'bg_embed', '正在从页面数据中提取正文…', 90);
    const embeddedPage = await readTabEmbeddedArticle(tabId);
    packed = packPageTextResult(embeddedPage, requestId);
    if (packed && packed.ok) return { ...packed, via: 'background_tab_embedded' };

    const probe = embeddedPage || page || { title: '', text: '', html: '', url };
    if (pageLooksLikeCaptcha(probe) || pageLooksLikeCaptcha(page)) {
      keepTab = true;
      try {
        await chrome.tabs.update(tabId, { active: true });
        if (tab.windowId != null) {
          await chrome.windows.update(tab.windowId, { focused: true });
        }
      } catch {
        /* ignore */
      }
      return {
        ok: false,
        requestId,
        code: 'needs_captcha',
        title: (probe && probe.title) || '',
        text: '',
        html: '',
        url: (probe && probe.url) || url,
        chars: 0,
        via: 'background_tab_captcha',
        error:
          '站点弹出了验证码。请在刚打开的标签页完成验证后，回到过目再点「增强」或「按需抽取全文」。',
      };
    }
    return packed || null;
  } catch {
    return null;
  } finally {
    if (tabId != null && !keepTab) {
      try {
        await chrome.tabs.remove(tabId);
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * 微信公众号：网络 fetch 几乎无效，串行「网络→Jina→再开后台」又慢又会连开多次。
 * 快路径：复用已开标签 → Jina 与后台开页并行（同一次最多新开 1 个标签）。
 */
async function fetchWeixinPageTextSilent(url, requestId, prog, existing) {
  emitPageTextProgress(prog, 'silent', '正在抓取微信公众号正文…', 12);

  // 早开 Jina，与后续复用标签/后台开页并行
  const jinaP = tryJinaPageText(url, requestId, 14_000);

  if (existing && existing.id != null) {
    emitPageTextProgress(prog, 'tab', '读取已开的微信文…', 22);
    try {
      await chrome.tabs.update(existing.id, { autoDiscardable: false });
    } catch {
      /* ignore */
    }
    await prepareWeixinTab(existing.id);
    await nudgeTabForSpa(existing.id);
    try {
      const page = await pollTabArticle(existing.id, 160, 14_000);
      const packed = packPageTextResult(page, requestId);
      if (packed && packed.ok) {
        emitPageTextProgress(prog, 'done', '已从已开标签读取正文', 100);
        return packed;
      }
    } catch {
      /* 继续并行路径 */
    }
  }

  const bgOn = await hasBgTabExtract();
  emitPageTextProgress(
    prog,
    'weixin',
    bgOn ? '微信文：Jina 与后台开页并行…' : '微信文：通过 Jina 提取…',
    35
  );

  const bgP = bgOn
    ? fetchPageTextViaBackgroundTab(url, requestId, prog, { weixin: true })
    : Promise.resolve(null);

  const raced = await firstOkResult([jinaP, bgP]);
  if (raced && raced.ok) {
    emitPageTextProgress(prog, 'done', '正文已就绪', 100);
    return raced;
  }
  if (raced && raced.code === 'needs_captcha') return raced;

  if (!bgOn) {
    return {
      ok: false,
      requestId,
      title: (raced && raced.title) || '',
      text: '',
      html: '',
      url,
      chars: 0,
      code: 'bg_tab_extract_off',
      error: '静默抓取正文不足',
    };
  }

  // 同一次静默抽取里 bg 已跑过，勿再 tabs.create（避免「开几次后台」）
  return {
    ok: false,
    requestId,
    title: (raced && raced.title) || '',
    text: '',
    html: '',
    url,
    chars: 0,
    code: (raced && raced.code) || 'bg_tab_short',
    error:
      (raced && raced.error) ||
      '微信公众号正文仍过短（环境验证/未展开全文）。请打开原文完成验证后，再开增强重试或在 Lookon 点「页面解读」',
  };
}

/**
 * 已授权该站 optional：静默读正文。
 * 通用：已开标签 → 网络+Jina 竞速 →（须用户开启）后台开页渲染。
 * 微信：走快路径，跳过无效网络串行。
 */
async function fetchPageTextSilent(url, requestId, progressId) {
  const prog = progressId || requestId || '';
  let openTabs = [];
  try {
    openTabs = await chrome.tabs.query({});
  } catch {
    openTabs = [];
  }
  const existing = findOpenArticleTab(url, openTabs);

  if (isWeixinArticleUrl(url)) {
    return fetchWeixinPageTextSilent(url, requestId, prog, existing);
  }

  emitPageTextProgress(prog, 'silent', '正在静默抓取正文…', 12);

  const tabP = existing
    ? pollTabArticle(existing.id, 120, 8_000)
        .then((page) => {
          const packed = packPageTextResult(page, requestId);
          return packed.ok ? packed : null;
        })
        .catch(() => null)
    : Promise.resolve(null);

  const networkP = fetchPageTextByNetwork(url)
    .then((page) => {
      const packed = packPageTextResult(page, requestId);
      return packed.ok ? { ...packed, via: 'network' } : packed;
    })
    .catch(() => null);

  const jinaP = tryJinaPageText(url, requestId, 8_000);

  // 先看已开标签（常最快）；同时跑网络+Jina，取第一个够长的
  const tabHit = await tabP;
  if (tabHit) {
    emitPageTextProgress(prog, 'done', '已从已开标签读取正文', 100);
    return tabHit;
  }

  emitPageTextProgress(prog, 'network', '网络抓取与 Jina 提取中…', 28);

  const firstOk = await new Promise((resolve) => {
    let pending = 2;
    let networkPacked = null;
    const settle = (hit) => {
      if (hit && hit.ok) resolve(hit);
      else if (--pending <= 0) resolve(networkPacked);
    };
    networkP.then((r) => {
      if (r && r.ok) settle(r);
      else {
        networkPacked = r;
        settle(null);
      }
    });
    jinaP.then((r) => settle(r && r.ok ? r : null));
  });

  if (firstOk && firstOk.ok) {
    emitPageTextProgress(prog, 'done', '正文已就绪', 100);
    return firstOk;
  }

  // 默认不后台开页（商店审核更友好）；用户在设置/失败提示里显式开启后再用
  if (!(await hasBgTabExtract())) {
    return {
      ok: false,
      requestId,
      title: (firstOk && firstOk.title) || '',
      text: '',
      html: '',
      url,
      chars: 0,
      code: 'bg_tab_extract_off',
      error: '静默抓取正文不足',
    };
  }

  // fetch/Jina 过短：后台渲染原文（36氪等 SPA）
  const rendered = await fetchPageTextViaBackgroundTab(url, requestId, prog);
  if (rendered && rendered.ok) {
    emitPageTextProgress(prog, 'done', '后台打开原文后已读到正文', 100);
    return rendered;
  }

  // 后台仍短：再给 Jina 一次更长窗口（阅读增强已开同意时）
  emitPageTextProgress(prog, 'jina_retry', '后台正文不足，正在重试 Jina…', 94);
  const lateJina = await tryJinaPageText(url, requestId, 15_000);
  if (lateJina) {
    emitPageTextProgress(prog, 'done', '正文已就绪', 100);
    return lateJina;
  }

  if (rendered && !rendered.ok) {
    if (rendered.code === 'needs_captcha') return rendered;
    return {
      ...rendered,
      code: rendered.code || 'bg_tab_short',
      error:
        '后台打开原文后正文仍过短（反爬/需登录）。请点「打开原文」登录该站后，再开增强重试或在 Lookon 点「页面解读」',
    };
  }

  if (firstOk && !firstOk.ok) {
    return {
      ...firstOk,
      error:
        firstOk.error ||
        '该站反爬或不稳定，静默抓取过短。可再点一次抽取，或「打开原文」后在 Lookon 点「页面解读」',
    };
  }
  return {
    ok: false,
    requestId,
    title: '',
    text: '',
    html: '',
    url,
    chars: 0,
    error: '静默抓取失败。可再点一次抽取，或打开原文后在 Lookon 点「页面解读」',
  };
}

/** 侧栏手势后：若仍有旧 pending，用当前页兑现（兼容手动打开原文）。 */
async function fulfillPendingPageText() {
  const data = await chrome.storage.local.get(PENDING_PAGE_TEXT_KEY);
  const pending = data[PENDING_PAGE_TEXT_KEY];
  if (!pending || !pending.url) return { ok: false, error: 'no_pending' };
  if (Date.now() - (Number(pending.at) || 0) > PAGE_TEXT_WAIT_MS + 15_000) {
    await chrome.storage.local.remove(PENDING_PAGE_TEXT_KEY);
    return { ok: false, error: 'pending_expired' };
  }
  let page;
  try {
    page = await activePage();
  } catch (e) {
    return {
      ok: false,
      error: (e && (e.code || e.message)) || 'read_failed',
      needsActionClick: true,
    };
  }
  if (!pageTextUrlsMatch(page.url, pending.url)) {
    return {
      ok: false,
      error: '请回到原文标签再点 Lookon，或重新加载扩展后再试静默抽取',
      needsActionClick: true,
      pendingUrl: pending.url,
      activeUrl: page.url,
    };
  }
  const result = packPageTextResult(page, pending.requestId);
  await chrome.storage.local.set({ [PAGE_TEXT_RESULT_KEY]: result });
  if (result.ok) await chrome.storage.local.remove(PENDING_PAGE_TEXT_KEY);
  return result;
}

async function runSilentExtract(url, requestId, progressId) {
  try {
    const silent = await fetchPageTextSilent(url, requestId, progressId);
    if (silent && silent.ok) return silent;
    return {
      ok: false,
      code: 'empty_article',
      error:
        (silent && silent.error) ||
        '静默读取未拿到足够正文（站点可能需登录或反爬）',
      title: (silent && silent.title) || '',
      url,
    };
  } catch (e) {
    return {
      ok: false,
      code: (e && e.code) || 'silent_failed',
      error: '静默读取失败：' + ((e && (e.message || e.code)) || e),
      url,
    };
  }
}

/** Jina 走已声明的 r.jina.ai；带短超时，避免拖死整条抽文。 */
async function tryJinaPageText(url, requestId, timeoutMs = 8_000) {
  try {
    const page = await raceTimeout(fetchPageTextViaJina(url), timeoutMs, 'jina_timeout');
    const packed = packPageTextResult(page, requestId);
    if (packed.ok && jinaBodyLooksReal(packed.text)) return { ...packed, via: 'jina' };
  } catch {
    /* ignore */
  }
  return null;
}

// 过目站全文：已授权 → 网络/Jina 竞速；未授权 → 短超时 Jina，再要站点权限。
async function fetchPageText(payload) {
  const url = String((payload && payload.url) || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    throw Object.assign(new Error('invalid_url'), { code: 'invalid_url' });
  }
  const requestId = `pt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const progressId = String((payload && payload.progressId) || requestId);
  const host = hostFromUrl(url);
  emitPageTextProgress(progressId, 'start', '开始抽取原文…', 5);

  try {
    const existing = await activePage();
    if (pageTextUrlsMatch(existing.url, url)) {
      const direct = packPageTextResult(existing, requestId);
      if (direct.ok) {
        emitPageTextProgress(progressId, 'done', '正文已就绪', 100);
        return direct;
      }
    }
  } catch {
    /* not on that page / no inject */
  }

  // 已授权：直接静默竞速（网络通常比 Jina 快），别先串行干等 Reader
  if (await hasSilentReadAccess(url)) {
    return runSilentExtract(url, requestId, progressId);
  }

  emitPageTextProgress(progressId, 'jina', '站点未授权，先试 Jina 提取…', 20);
  const jinaHit = await tryJinaPageText(url, requestId, 8_000);
  if (jinaHit) {
    emitPageTextProgress(progressId, 'done', '正文已就绪', 100);
    return jinaHit;
  }

  emitPageTextProgress(progressId, 'permission', '请在 Lookon 侧栏允许读取该站…', 30);
  await promptSilentReadUi(url);
  const deadline = Date.now() + SILENT_GRANT_WAIT_MS;
  let nextJinaAt = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (await hasSilentReadAccess(url)) {
      await clearSilentPrompt();
      return runSilentExtract(url, requestId, progressId);
    }
    if (Date.now() >= nextJinaAt) {
      nextJinaAt = Date.now() + 25_000;
      const midJina = await tryJinaPageText(url, requestId, 8_000);
      if (midJina) {
        await clearSilentPrompt();
        return midJina;
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  const lastJina = await tryJinaPageText(url, requestId, 8_000);
  if (lastJina) return lastJina;

  return {
    ok: false,
    code: 'needs_silent_permission',
    host,
    origin: (() => {
      try {
        return originPatternFromUrl(url);
      } catch {
        return '';
      }
    })(),
    error: host
      ? `云端抽不出正文。请点击工具栏 Lookon，在侧栏点「允许读取 ${host}」后再抽全文。`
      : '云端抽不出正文。请点击工具栏 Lookon，在侧栏允许读取该站后再抽全文。',
  };
}

/** 记下待授权文章域名，尽量打开侧栏；真正 request 须用户在侧栏手势触发。 */
async function promptSilentReadUi(url) {
  const host = hostFromUrl(url);
  let origin = '';
  try {
    origin = originPatternFromUrl(url);
  } catch {
    origin = '';
  }
  await chrome.storage.local.set({
    [PROMPT_SILENT_KEY]: {
      url: String(url || ''),
      host,
      origin,
      at: Date.now(),
    },
  });
  try {
    await chrome.action.setBadgeText({ text: '!' });
    await chrome.action.setBadgeBackgroundColor({ color: '#0a5c36' });
  } catch {
    /* ignore */
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.windowId != null) {
      await chrome.sidePanel.open({ windowId: tab.windowId, tabId: tab.id });
    }
  } catch {
    /* 无用户手势时 open 会失败；靠工具栏点开侧栏 */
  }
}

async function clipFromContextMenu(info, tab) {
  const id = info && info.menuItemId;
  if (id === CTX_CLIP_LINK_ONLY) {
    const url = String((info && info.linkUrl) || '').trim();
    const title =
      String((info && info.selectionText) || '').trim() ||
      String((info && info.linkUrl) || '')
        .replace(/^https?:\/\//, '')
        .slice(0, 80) ||
      '（链接）';
    return clipActivePage({ title, url, summary: '', mode: 'link' });
  }
  if (id === CTX_CLIP_PAGE_LINK) {
    return clipActivePage({
      title: (tab && tab.title) || '（无标题）',
      url: (tab && tab.url) || '',
      summary: '',
      mode: 'link',
    });
  }
  // 本页摘要 / 选中文本当摘要
  let page = null;
  if (tab && tab.id != null && /^https?:\/\//i.test(String(tab.url || ''))) {
    page = await readTabSnippet(tab.id);
  }
  const selection = String((info && info.selectionText) || '').trim();
  return clipActivePage({
    title: (page && page.title) || (tab && tab.title) || '（无标题）',
    url: (page && page.url) || (tab && tab.url) || '',
    text: selection || (page && page.text) || '',
    mode: 'summary',
  });
}

/**
 * 安装/扩展「重新加载」时刷新过目页换新桥。
 * SW 日常冷启动（如 page_text）只注入、不 reload——否则点「按需抽取全文」会整页刷掉阅读态。
 */
async function syncPortalClients({ reload = true } = {}) {
  if (!(await hasPortalIntegration())) {
    return { ok: false, code: 'portal_integration_off', reloaded: 0, injected: 0 };
  }
  if (reload) {
    const re = await reloadPortalTabs();
    const inj = await ensurePortalBridges();
    return { ok: true, reloaded: (re && re.reloaded) || 0, injected: inj };
  }
  const inj = await ensurePortalBridges();
  return { ok: true, reloaded: 0, injected: inj };
}

async function bootPortalIntegration(details) {
  await migratePortalIntegrationIfNeeded(details);
  const on = await reconcilePortalIntegrationPermission();
  await ensureContextMenus();
  if (!on) {
    await refreshClipBadge(0);
    return;
  }
  await registerPortalContentScript().catch(() => {});
  await refreshClipBadge();
  // DNR UA 规则仅在 connect/chat WorkBuddy 时按需写入，不在安装/启动时预挂
  // chrome 大版本升级：只注入；本扩展重载/安装：刷新过目页换新桥
  const soft = details && details.reason === 'chrome_update';
  const boot = soft ? ensurePortalBridges() : syncPortalClients({ reload: true });
  await boot.catch(() => {});
}

chrome.runtime.onInstalled.addListener((details) => {
  ensureSidePanelActionToggle();
  // Drop any in-memory port belief from a previous SW generation (reload/update).
  markSidePanelClosedLocally();
  if (details && details.reason === 'update') {
    clearUpdatePending().catch(() => {});
    const to = localExtensionVersion();
    const from = String((details && details.previousVersion) || '').trim();
    chrome.storage.local
      .set({
        [JUST_UPDATED_KEY]: { from, to, at: Date.now() },
      })
      .catch(() => {});
  }
  bootPortalIntegration(details).catch(() => {});
});

/** Store package downloaded; install waits until extension goes idle — prompt via settings red-dot. */
chrome.runtime.onUpdateAvailable.addListener((details) => {
  setUpdatePending(details).catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  ensureSidePanelActionToggle();
  markSidePanelClosedLocally();
  reconcilePortalIntegrationPermission()
    .then(async (on) => {
      await ensureContextMenus();
      if (!on) {
        await refreshClipBadge(0);
        return;
      }
      await registerPortalContentScript().catch(() => {});
      await refreshClipBadge();
      await ensurePortalBridges().catch(() => {});
    })
    .catch(() => {});
});
ensureContextMenus().catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes || !changes[UI_LANG_KEY]) return;
  ensureContextMenus().catch(() => {});
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes || !changes[CUSTOM_PROVIDERS_KEY]) return;
  refreshCustomProviders().catch(() => {});
});

refreshCustomProviders().catch(() => {});

reconcilePortalIntegrationPermission()
  .then(async (on) => {
    if (!on) {
      await refreshClipBadge(0);
      return;
    }
    await registerPortalContentScript().catch(() => {});
    await refreshClipBadge();
    await ensurePortalBridges().catch(() => {});
  })
  .catch(() => {});
// SW 醒来时若还有未完成的登录，继续捞 token
chrome.storage.local.get([WB_PENDING_KEY, ZEN_PENDING_KEY]).then((store) => {
  if (store[WB_PENDING_KEY]) startWorkbuddyBgPoll();
  if (store[ZEN_PENDING_KEY]) startZenBgPoll();
}).catch(() => {});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status !== 'complete') return;
  if (!isPortalTabUrl(tab && tab.url)) return;
  hasPortalIntegration()
    .then((on) => {
      if (!on) return;
      return injectPortalBridge(tabId);
    })
    .catch(() => {});
});

if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const id = info && info.menuItemId;
    if (id === CTX_PAGE_INTERPRET) {
      interpretFromContextMenu(tab).catch((e) => {
        console.warn('[lookon] context interpret failed', e && (e.message || e));
      });
      return;
    }
    if (id === CTX_SEL_TRANSLATE) {
      resolveUiLang()
        .then((lang) =>
          queuePendingAsk({
            prompt: '__translate_zh__',
            selection: info && info.selectionText,
            label: tIn(lang, 'qZh'),
            tab,
          })
        )
        .catch(() => {});
      return;
    }
    if (id === CTX_SEL_EXPLAIN) {
      resolveUiLang()
        .then((lang) =>
          queuePendingAsk({
            prompt: '__eli5__',
            selection: info && info.selectionText,
            label: tIn(lang, 'qEli5'),
            tab,
          })
        )
        .catch(() => {});
      return;
    }
    if (id === CTX_SEL_ASK) {
      resolveUiLang()
        .then((lang) =>
          queuePendingAsk({
            prompt: '',
            selection: info && info.selectionText,
            label: tIn(lang, 'selAsk'),
            tab,
            draft: true,
          })
        )
        .catch(() => {});
      return;
    }
    clipFromContextMenu(info, tab).catch((e) => {
      console.warn('[guomu] context clip failed', e && (e.message || e));
    });
  });
}

if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener((command) => {
    // open_side_panel: resolve tab via callback (not await) so sidePanel.open
    // stays in the user-gesture turn whenever Chrome preserves it.
    if (command === 'open_side_panel') {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs && tabs[0];
        toggleSidePanelForTab(tab);
        if (tab && tab.id != null) injectSelectionBar(tab.id).catch(() => {});
      });
      return;
    }
    (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (command === 'summarize_page') {
        await interpretFromContextMenu(tab);
        return;
      }
      if (command === 'translate_page') {
        const lang = await resolveUiLang();
        await queuePendingAsk({
          prompt: '__translate_zh__',
          selection: '',
          label: tIn(lang, 'qZh'),
          tab,
          draft: false,
        });
      }
    })().catch((e) => {
      console.warn('[lookon] command failed', command, e && (e.message || e));
    });
  });
}

chrome.tabs.onActivated.addListener((activeInfo) => {
  if (!activeInfo || activeInfo.tabId == null) return;
  // Prefer prefs over panelAlive — SW restart must still inject after bar is enabled.
  needsSelectionScript()
    .then((need) => {
      if (need) injectSelectionBar(activeInfo.tabId).catch(() => {});
    })
    .catch(() => {});
  injectPageFab(activeInfo.tabId).catch(() => {});
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== 'complete') return;
  needsSelectionScript()
    .then((need) => {
      if (need) injectSelectionBar(tabId).catch(() => {});
    })
    .catch(() => {});
  injectPageFab(tabId).catch(() => {});
});

registerSelectionBarContentScript().catch(() => {});
registerPageFabContentScript().catch(() => {});
registerBiliRailContentScript().catch(() => {});
registerYtRailContentScript().catch(() => {});
registerOpenvidRailContentScript().catch(() => {});
bootForumVdirBackground();
bootForumVideoBackground();

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.lookon_bili_sub_catalog) {
      registerBiliRailContentScript()
        .then(async () => {
          const tabs = await chrome.tabs.query({
            url: ['*://www.bilibili.com/video/*', '*://bilibili.com/video/*'],
          });
          for (const tab of tabs) {
            if (tab.id == null) continue;
            try {
              await chrome.tabs.sendMessage(tab.id, { type: 'bili_rail_refresh' });
            } catch {
              /* ignore */
            }
          }
        })
        .catch(() => {});
    }
    if (changes.lookon_yt_sub_catalog) {
      registerYtRailContentScript()
        .then(async () => {
          const tabs = await chrome.tabs.query({ url: YT_RAIL_TAB_URLS });
          for (const tab of tabs) {
            if (tab.id == null) continue;
            try {
              await chrome.tabs.sendMessage(tab.id, { type: 'yt_rail_refresh' });
            } catch {
              /* ignore */
            }
          }
        })
        .catch(() => {});
    }
    if (changes.lookon_openvid_sub_catalog) {
      registerOpenvidRailContentScript()
        .then(async () => {
          const tabs = await chrome.tabs.query({ url: OPENVID_RAIL_TAB_URLS });
          for (const tab of tabs) {
            if (tab.id == null) continue;
            try {
              await chrome.tabs.sendMessage(tab.id, { type: 'openvid_rail_refresh' });
            } catch {
              /* ignore */
            }
          }
        })
        .catch(() => {});
    }
  });
} catch {
  /* ignore */
}

// SW wake / after saved scrub: remount draggable FAB on open Doubao/DeepSeek/Yuanbao tabs.
(async () => {
  if (!(await hasPageFabPref().catch(() => false))) return;
  const tabs = await chrome.tabs
    .query({
      url: [
        'https://chat.deepseek.com/*',
        'https://doubao.com/*',
        'https://*.doubao.com/*',
        'https://yuanbao.tencent.com/*',
      ],
    })
    .catch(() => []);
  for (const tab of tabs || []) {
    if (tab?.id != null) injectPageFab(tab.id).catch(() => {});
  }
})().catch(() => {});

// 工具栏图标开⇄关侧栏（需关掉 openPanelOnActionClick 才能收到 onClicked）。
// Behavior persists across reload — set on every SW boot AND onInstalled so a
// stale true from an older build cannot swallow onClicked (Chrome opens natively
// and our toggle never runs → feels like a random open/close conflict).
function ensureSidePanelActionToggle() {
  return chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: false })
    .catch(() => {});
}
ensureSidePanelActionToggle();
try {
  chrome.action.onClicked.addListener((tab) => {
    // 同回合内 toggle，保留用户手势。tab 在部分受限页可能缺 windowId——open 仍可走 tabId。
    toggleSidePanelForTab(tab);
    if (tab && tab.id != null) {
      injectSelectionBar(tab.id).catch(() => {});
      injectPageFab(tab.id).catch(() => {});
    }
  });
} catch {
  /* ignore */
}

/** Catalog long-jump finished while the user was on another tab/window. */
const jumpNotifyTabById = new Map();

async function notifyJumpLanded(payload, sender) {
  if (!chrome.notifications?.create) return { ok: false, error: 'no_notifications' };
  const tab = sender && sender.tab;
  const tabId = tab && tab.id != null ? tab.id : null;
  const title = String((payload && payload.title) || '过目 · 跳转完成').slice(0, 64);
  const message = String((payload && payload.message) || '已跳到目标对话').slice(0, 180);
  const nid = `lookon-jump-${tabId != null ? tabId : Date.now()}`;
  try {
    await chrome.notifications.clear(nid);
  } catch {
    /* ignore */
  }
  try {
    await chrome.notifications.create(nid, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 2,
      requireInteraction: false,
    });
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e || 'notify_failed') };
  }
  if (tabId != null) {
    jumpNotifyTabById.set(nid, {
      tabId,
      windowId: tab.windowId != null ? tab.windowId : null,
    });
  }
  return { ok: true, id: nid };
}

try {
  if (chrome.notifications?.onClicked) {
    chrome.notifications.onClicked.addListener((nid) => {
      const hit = jumpNotifyTabById.get(nid);
      jumpNotifyTabById.delete(nid);
      try {
        chrome.notifications.clear(nid);
      } catch {
        /* ignore */
      }
      if (!hit || hit.tabId == null) return;
      (async () => {
        try {
          if (hit.windowId != null) {
            await chrome.windows.update(hit.windowId, { focused: true });
          }
          await chrome.tabs.update(hit.tabId, { active: true });
        } catch {
          /* tab closed */
        }
      })();
    });
  }
} catch {
  /* ignore */
}

/** 预热缓存：抽文时可并行 warm，解读时直接开流 */
const kimiSession = {
  refreshToken: '',
  accessToken: '',
  accessAt: 0,
  chatId: '',
  chatAt: 0,
  syncAt: 0,
};
let kimiWarmInflight = null;
const KIMI_ACCESS_TTL_MS = 8 * 60 * 1000;
const KIMI_SYNC_TTL_MS = 2 * 60 * 1000;

function clearKimiSession() {
  kimiSession.refreshToken = '';
  kimiSession.accessToken = '';
  kimiSession.accessAt = 0;
  // Keep chatId — clearing it made every re-auth mint another 过目阅读 in the sidebar.
  kimiSession.syncAt = 0;
}

async function loadPersistedKimiChatId() {
  if (kimiSession.chatId) return kimiSession.chatId;
  try {
    const data = await chrome.storage.local.get(KIMI_CHAT_ID_KEY);
    const id = String(data[KIMI_CHAT_ID_KEY] || '').trim();
    if (id) {
      kimiSession.chatId = id;
      kimiSession.chatAt = Date.now();
    }
    return id;
  } catch {
    return '';
  }
}

async function persistKimiChatId(id) {
  const chatId = String(id || '').trim();
  if (!chatId) return;
  kimiSession.chatId = chatId;
  kimiSession.chatAt = Date.now();
  try {
    await chrome.storage.local.set({ [KIMI_CHAT_ID_KEY]: chatId });
  } catch {
    /* ignore */
  }
}

async function forgetKimiChatId() {
  kimiSession.chatId = '';
  kimiSession.chatAt = 0;
  try {
    await chrome.storage.local.remove(KIMI_CHAT_ID_KEY);
  } catch {
    /* ignore */
  }
}

/** Create only when actually chatting — warm must never mint blank sidebar rows. */
async function ensureLookonChatId(accessToken, title) {
  let chatId = await loadPersistedKimiChatId();
  if (chatId) return chatId;
  chatId = await createChat(accessToken, title || '过目阅读');
  await persistKimiChatId(chatId);
  return chatId;
}

/** One-shot scrub of Lookon-titled chats that polluted Kimi's left history. */
async function scrubBlankLookonChats(accessToken, { force = false } = {}) {
  if (!accessToken) return { deleted: 0, skipped: true };
  try {
    if (!force) {
      const data = await chrome.storage.local.get(KIMI_PURGE_BLANK_KEY);
      if (data[KIMI_PURGE_BLANK_KEY]) return { deleted: 0, skipped: true };
    }
    const out = await purgeChatsNamed(accessToken, LOOKON_CHAT_NAMES);
    await forgetKimiChatId();
    await chrome.storage.local.set({ [KIMI_PURGE_BLANK_KEY]: Date.now() });
    return out;
  } catch (e) {
    return { deleted: 0, error: String((e && e.message) || e || 'purge_failed') };
  }
}

async function warmKimiSession(opts = {}) {
  if (kimiWarmInflight) return kimiWarmInflight;
  kimiWarmInflight = (async () => {
    const forceSync = !!opts.forceSync;
    const now = Date.now();
    let refreshToken = await ensureRefreshToken();
    // 仅显式 forceSync（开通/同步）才从已开标签读 refresh；后台预热不偷读
    if (forceSync) {
      const fromTab = await syncRefreshFromOpenTabs();
      if (fromTab) refreshToken = fromTab;
      kimiSession.syncAt = Date.now();
    }
    if (!refreshToken) return { ok: false, error: 'not_logged_in' };

    let accessToken = kimiSession.accessToken;
    let nextRefresh = refreshToken;
    const accessFresh =
      accessToken &&
      kimiSession.refreshToken === refreshToken &&
      now - kimiSession.accessAt < KIMI_ACCESS_TTL_MS;
    if (!accessFresh) {
      const tokens = await refreshAccessToken(refreshToken);
      accessToken = tokens.accessToken;
      nextRefresh = tokens.refreshToken || refreshToken;
      await saveRefresh(nextRefresh);
      kimiSession.accessToken = accessToken;
      kimiSession.refreshToken = nextRefresh;
      kimiSession.accessAt = Date.now();
    }

    // Tokens only — do not createChat here (that left empty 过目阅读 in the sidebar).
    const chatId = await loadPersistedKimiChatId();
    // Scrub legacy blanks once (or when user force-syncs).
    scrubBlankLookonChats(accessToken, { force: forceSync }).catch(() => {});

    await setProviderReady('kimi_web', true);
    return {
      ok: true,
      refreshToken: nextRefresh,
      accessToken,
      chatId: chatId || '',
    };
  })().finally(() => {
    kimiWarmInflight = null;
  });
  return kimiWarmInflight;
}

async function chatKimi(payload) {
  const msgs = normalizeChatMessages(payload && payload.messages);
  const onDelta = streamOnDelta(payload);
  const lang = (payload && payload.uiLang) || (await resolveUiLang(payload));
  const base = {
    title: (payload && payload.title) || (lang === 'en' ? 'Lookon' : '过目阅读'),
    text: payload && payload.text,
    question: (payload && payload.question) || '__summarize__',
    messages: msgs.length ? msgs : undefined,
    lang,
    freeAsk: !!(payload && payload.freeAsk),
    onDelta,
  };

  async function once(forceSync) {
    const warm = await warmKimiSession({ forceSync });
    if (!warm.ok) {
      throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
    }
    // Create the Lookon chat lazily on first real message, never during warm.
    const chatId = await ensureLookonChatId(warm.accessToken, base.title);
    const result = await chatOnce({
      refreshToken: warm.refreshToken,
      accessToken: warm.accessToken,
      chatId,
      ...base,
    });
    if (result.refreshToken) {
      await saveRefresh(result.refreshToken);
      kimiSession.refreshToken = result.refreshToken;
    }
    if (result.accessToken) {
      kimiSession.accessToken = result.accessToken;
      kimiSession.accessAt = Date.now();
    }
    if (result.chatId) {
      await persistKimiChatId(result.chatId);
    }
    return {
      ok: true,
      answer: result.answer,
      content: result.answer,
      providerId: 'kimi_web',
    };
  }

  try {
    return await once(false);
  } catch (e) {
    const msg = String((e && e.message) || e);
    const authFail =
      (e && (e.status === 401 || e.code === 'not_logged_in')) ||
      /401|token_refresh_|unauth|未登录|登录|鉴权|过期/i.test(msg);
    if (authFail) {
      clearKimiSession();
      await saveRefresh('');
      try {
        return await once(true);
      } catch {
        throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
      }
    }
    // Deleted / stale Lookon chat → mint one replacement, not a new one every warm.
    // Empty / opaque stream errors are often the same class of failure.
    const streamSoftFail =
      (e && (e.status === 404 || e.status === 410)) ||
      (e && (e.code === 'chat_stream_empty' || e.code === 'kimi_stream_error')) ||
      /chat_.*_(404|410)|not.?found|chat_create_|chat_stream_empty|kimi_stream_error/i.test(msg);
    if (streamSoftFail) {
      await forgetKimiChatId();
      try {
        return await once(false);
      } catch (e2) {
        // Still broken — force re-sync tokens; if that fails, ask the user to log in again.
        clearKimiSession();
        try {
          return await once(true);
        } catch {
          throw Object.assign(new Error('not_logged_in'), {
            code: 'not_logged_in',
            cause: e2,
          });
        }
      }
    }
    throw e;
  }
}

async function chatRaccoon(model, payload) {
  const creds = await getRaccoonCreds();
  if (!creds || !creds.accessToken) {
    throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
  }
  const msgs = normalizeChatMessages(payload && payload.messages);
  const onDelta = streamOnDelta(payload);
  const lang = (payload && payload.uiLang) || (await resolveUiLang(payload));
  const maxTokens = await resolveMaxOutTokens();
  const run = () =>
    openaiChatOnce({
      baseUrl: RACCOON_LLM_BASE,
      apiKey: creds.accessToken,
      model: model || 'sn-sensenova-6-8-flash-lite',
      title: payload && payload.title,
      text: payload && payload.text,
      question: (payload && payload.question) || '__summarize__',
      messages: msgs.length ? msgs : undefined,
      lang,
      freeAsk: !!(payload && payload.freeAsk),
      maxTokens,
      extraHeaders: raccoonChatHeaders(creds.officeIdentity),
      stream: !!onDelta,
      onDelta,
      signal: payload && payload._abortSignal,
    });
  try {
    const result = await run();
    return { ok: true, answer: result.answer, content: result.answer, providerId: 'raccoon', model };
  } catch (e) {
    if (isIamConfirmRequired(e.status, e.body)) {
      await raccoonConfirmIam(creds.accessToken);
      const retry = await run();
      return {
        ok: true,
        answer: retry.answer,
        content: retry.answer,
        providerId: 'raccoon',
        model,
      };
    }
    if (e.status === 401 || e.status === 403) {
      await saveRaccoonCreds(null);
      throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
    }
    throw e;
  }
}

/** streamToken → portal tabId（content-bridge 发起的 chat） */
const streamTabByToken = new Map();
/** streamToken → AbortController（侧栏停止解读） */
const chatAbortByToken = new Map();

function registerChatAbort(streamToken) {
  const token = String(streamToken || '');
  if (!token || typeof AbortController === 'undefined') return null;
  const prev = chatAbortByToken.get(token);
  if (prev) {
    try {
      prev.abort();
    } catch {
      /* ignore */
    }
  }
  const ctrl = new AbortController();
  chatAbortByToken.set(token, ctrl);
  return ctrl;
}

function clearChatAbort(streamToken) {
  const token = String(streamToken || '');
  if (!token) return;
  chatAbortByToken.delete(token);
}

function abortChatByToken(streamToken) {
  const token = String(streamToken || '');
  const ctrl = chatAbortByToken.get(token);
  if (!ctrl) return false;
  try {
    ctrl.abort();
  } catch {
    /* ignore */
  }
  chatAbortByToken.delete(token);
  return true;
}

function emitToPortalTabs(payload) {
  try {
    if (chrome && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      const p = chrome.runtime.sendMessage(payload);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {
    /* no receiver / invalidated */
  }
  const sendTab = (tabId) => {
    if (tabId == null || !chrome.tabs || typeof chrome.tabs.sendMessage !== 'function') return;
    chrome.tabs.sendMessage(tabId, payload).catch(() => {});
  };
  const token = String(
    (payload && (payload.streamToken || payload.progressId)) || ''
  );
  const bound = token ? streamTabByToken.get(token) : null;
  if (bound != null) {
    sendTab(bound);
    return;
  }
  if (chrome.tabs && typeof chrome.tabs.query === 'function') {
    chrome.tabs
      .query({ url: PORTAL_TAB_URLS })
      .then((tabs) => {
        for (const t of tabs || []) sendTab(t.id);
      })
      .catch(() => {});
  }
}

function emitChatDelta(streamToken, text) {
  const token = String(streamToken || '');
  if (!token) return;
  emitToPortalTabs({
    type: 'chat_delta',
    streamToken: token,
    text: String(text || ''),
  });
}

/** 过目抽文进度：后台开页等慢步骤要让用户看见在干啥 */
function emitPageTextProgress(progressId, stage, label, pct) {
  const id = String(progressId || '');
  if (!id) return;
  emitToPortalTabs({
    type: 'page_text_progress',
    progressId: id,
    stage: String(stage || ''),
    label: String(label || ''),
    pct: Math.max(0, Math.min(100, Number(pct) || 0)),
  });
}

function bindStreamTab(streamToken, tabId) {
  if (!streamToken || tabId == null) return;
  streamTabByToken.set(String(streamToken), tabId);
}

function clearStreamTab(streamToken) {
  if (!streamToken) return;
  streamTabByToken.delete(String(streamToken));
}

function streamOnDelta(payload) {
  const token = payload && payload.streamToken ? String(payload.streamToken) : '';
  if (!token) return undefined;
  return (text) => emitChatDelta(token, text);
}

async function chatOpenai(provider, model, payload, depth = 0) {
  if (!(await isProviderReady(provider.id))) {
    throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
  }
  const msgs = normalizeChatMessages(payload && payload.messages);
  const freeLane = provider.id === 'kilo' || provider.id === 'pollinations';
  const onDelta = streamOnDelta(payload);
  const abortSignal = payload && payload._abortSignal;
  if (onDelta) {
    try {
      onDelta(tIn((payload && payload.uiLang) || 'zh', 'generating'));
    } catch {
      /* ignore */
    }
  }
  const lang = (payload && payload.uiLang) || (await resolveUiLang(payload));
  const maxTokens = await resolveMaxOutTokens();
  const baseOpts = {
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: model || provider.defaultModel,
    title: payload && payload.title,
    text: payload && payload.text,
    question: (payload && payload.question) || '__summarize__',
    messages: msgs.length ? msgs : undefined,
    lang,
    freeAsk: !!(payload && payload.freeAsk),
    maxTokens,
    timeoutMs: freeLane ? 60000 : 90000,
    firstContentTimeoutMs: freeLane ? 20000 : 0,
    idleTimeoutMs: freeLane ? 12000 : 0,
    onDelta,
    signal: abortSignal,
  };

  // 先流式跑当前通道；失败再落到 Pollinations（避免竞速把流式关掉）
  try {
    let result;
    try {
      result = await openaiChatOnce({
        ...baseOpts,
        stream: !!onDelta,
        onDelta,
      });
    } catch (e1) {
      const m1 = String((e1 && e1.message) || e1) + ' ' + String((e1 && e1.code) || '');
      if (e1 && e1.code === 'chat_aborted') throw e1;
      if (!/empty|timeout|stream/i.test(m1)) throw e1;
      result = await openaiChatOnce({
        ...baseOpts,
        stream: false,
        onDelta,
        timeoutMs: freeLane ? 45000 : 35000,
      });
    }
    return {
      ok: true,
      answer: result.answer,
      content: result.answer,
      providerId: provider.id,
      model: model || provider.defaultModel,
    };
  } catch (e) {
    const m = String((e && e.message) || e) + ' ' + String((e && e.code) || '');
    // Kilo 失败 / 拒答：需面板确认后再改用 Pollinations（禁止静默公网回落）
    if (e && e.code === 'chat_aborted') throw e;
    if (
      depth === 0 &&
      provider.id === 'kilo' &&
      (await hasPublicFailover()) &&
      /openai_chat_401|openai_chat_403|empty|timeout|stream|\b401\b|\b403\b/i.test(m)
    ) {
      const alt = providerById('pollinations');
      if (alt) {
        if (!allowPublicFallback(payload)) {
          throw makeFallbackConfirmationError({
            requestedProviderId: 'kilo',
            fallbackProviderId: 'pollinations',
            reason: 'kilo_unavailable',
          });
        }
        await setProviderReady('pollinations', true);
        if (onDelta) {
          try {
            onDelta('（Kilo 暂不可用，改用波利公共…）');
          } catch {
            /* ignore */
          }
        }
        return chatOpenai(alt, alt.defaultModel || 'gpt-oss-20b', payload, depth + 1);
      }
    }
    if (
      depth <= 1 &&
      provider.id === 'pollinations' &&
      /empty|timeout|openai_chat_|aborted|402/i.test(m)
    ) {
      // openai 路由常 402；一律回落到 gpt-oss
      const cur = model || provider.defaultModel;
      if (cur !== 'gpt-oss-20b') {
        return chatOpenai(provider, 'gpt-oss-20b', payload, depth + 1);
      }
    }
    throw e;
  }
}

async function chat(payload) {
  payload = payload || {};
  payload.uiLang = await resolveUiLang(payload);
  await ensureCustomProviders();
  const msgs = normalizeChatMessages(payload.messages);
  const hasMessages = msgs.length > 0;
  const freeAsk = !!(payload && payload.freeAsk);
  const hasQuestion = !!String((payload && payload.question) || '').trim();
  if (!hasMessages && !String(payload.text || '').trim() && !(freeAsk && hasQuestion)) {
    throw Object.assign(new Error('empty_article'), { code: 'empty_article' });
  }
  let providerId = (payload && payload.providerId) || (await getActiveProviderId());
  // messages[]：用户已选并开通的 kimi/chrome_ai 必须尊重；否则才落到 freemodel
  if (hasMessages) {
    const p0 = providerById(providerId);
    const honorSpecial =
      p0 &&
      (p0.id === 'kimi_web' || p0.id === 'chrome_ai') &&
      (await isProviderReady(p0.id));
    if (!honorSpecial) {
      const openaiOk =
        p0 &&
        p0.baseUrl &&
        (await isProviderReady(p0.id)) &&
        p0.id !== 'kimi_web' &&
        p0.id !== 'chrome_ai';
      if (!openaiOk) {
        const prefer = ['kilo', 'pollinations', 'raccoon', 'opencode_zen', 'workbuddy'];
        let picked = '';
        for (const id of prefer) {
          if (await isProviderReady(id)) {
            picked = id;
            break;
          }
        }
        if (picked) providerId = picked;
        else if (!(await isProviderReady('kimi_web')) && !(await isProviderReady('chrome_ai'))) {
          // 避免挂在未登录的 Kimi 网页通道上空等
          throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
        }
      }
    }
  }
  const p = providerById(providerId);
  if (!p) throw Object.assign(new Error('unknown_provider'), { code: 'unknown_provider' });
  const model = (payload && payload.model) || (await getActiveModel(p.id));
  const withMsgs = hasMessages ? { ...payload, messages: msgs } : payload;
  if (p.id === 'kimi_web') {
    try {
      return await chatKimi(withMsgs);
    } catch (e) {
      // 自动解读挂在过期 Kimi 上时，落到已开通公共通道，避免整页空白
      if (
        !payload?._kimiFallback &&
        e &&
        (e.code === 'not_logged_in' || /not_logged_in/i.test(String(e.message || e)))
      ) {
        for (const id of ['kilo', 'pollinations', 'raccoon', 'opencode_zen', 'workbuddy']) {
          if (await isProviderReady(id)) {
            // Public lanes require panel confirmation before silent failover.
            if (
              (id === 'kilo' || id === 'pollinations') &&
              !allowPublicFallback(payload)
            ) {
              throw makeFallbackConfirmationError({
                requestedProviderId: 'kimi_web',
                fallbackProviderId: id,
                reason: 'kimi_not_logged_in',
              });
            }
            return chat({ ...payload, providerId: id, _kimiFallback: true });
          }
        }
      }
      throw e;
    }
  }
  if (p.id === 'raccoon') return chatRaccoon(model, withMsgs);
  if (p.id === 'opencode_zen') return chatZen(model, withMsgs);
  if (p.id === 'workbuddy') return chatWorkbuddy(model, withMsgs);
  if (p.id === 'chrome_ai') {
    if (hasMessages) {
      const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
      return chatChromeAi({
        title: (payload && payload.title) || '过目',
        text: (payload && payload.text) || '',
        question: lastUser?.content || '__summarize__',
      });
    }
    return chatChromeAi(payload);
  }
  if (p.baseUrl) return chatOpenai(p, model, withMsgs);
  throw Object.assign(new Error('unsupported_provider'), { code: 'unsupported_provider' });
}

async function chatWorkbuddy(model, payload) {
  await ensureWorkbuddyUaRule();
  let creds = await ensureFreshWorkbuddyCreds();
  if (!creds || !creds.accessToken) {
    // 用户可能刚在浏览器点完「登录成功」，token 还在 pending 里
    const polled = await pollWorkbuddy({}).catch(() => null);
    if (polled && polled.status === 'ok') {
      creds = await ensureFreshWorkbuddyCreds();
    }
  }
  if (!creds || !creds.accessToken) {
    throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
  }
  const run = async (token) => {
    const msgs = normalizeChatMessages(payload && payload.messages);
    const onDelta = streamOnDelta(payload);
    const extra = { ...workbuddyChatHeaders() };
    delete extra['User-Agent'];
    delete extra['user-agent'];
    const lang = (payload && payload.uiLang) || (await resolveUiLang(payload));
    const maxTokens = await resolveMaxOutTokens();
    return openaiChatOnce({
      baseUrl: WB_CHAT_BASE,
      apiKey: token,
      model: model || 'deepseek-v4-flash',
      title: payload && payload.title,
      text: payload && payload.text,
      question: (payload && payload.question) || '__summarize__',
      messages: msgs.length ? msgs : undefined,
      lang,
      freeAsk: !!(payload && payload.freeAsk),
      maxTokens,
      extraHeaders: extra,
      stream: true,
      onDelta,
      signal: payload && payload._abortSignal,
      fetchImpl: workbuddyFetch,
    });
  };
  try {
    const result = await run(creds.accessToken);
    return { ok: true, answer: result.answer, content: result.answer, providerId: 'workbuddy', model };
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      const fresh = await ensureFreshWorkbuddyCreds(true);
      if (fresh && fresh.accessToken && fresh.accessToken !== creds.accessToken) {
        try {
          const result = await run(fresh.accessToken);
          return {
            ok: true,
            answer: result.answer,
            content: result.answer,
            providerId: 'workbuddy',
            model,
          };
        } catch (e2) {
          if (e2.status === 401 || e2.status === 403) {
            await saveWorkbuddyCreds(null);
            throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
          }
          throw e2;
        }
      }
      await saveWorkbuddyCreds(null);
      throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
    }
    throw e;
  }
}

async function chatChromeAi(payload) {
  // SW 无 LanguageModel：交给侧栏跑
  throw Object.assign(new Error('chrome_ai_use_panel'), { code: 'chrome_ai_use_panel' });
}

async function chatZen(model, payload) {
  let creds = await ensureFreshZenCreds();
  if (!creds || !creds.accessToken) {
    throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
  }
  const run = async (token) => {
    const msgs = normalizeChatMessages(payload && payload.messages);
    const onDelta = streamOnDelta(payload);
    const lang = (payload && payload.uiLang) || (await resolveUiLang(payload));
    const maxTokens = await resolveMaxOutTokens();
    return openaiChatOnce({
      baseUrl: ZEN_CHAT_BASE,
      apiKey: token,
      model: model || 'big-pickle',
      title: payload && payload.title,
      text: payload && payload.text,
      question: (payload && payload.question) || '__summarize__',
      messages: msgs.length ? msgs : undefined,
      lang,
      freeAsk: !!(payload && payload.freeAsk),
      maxTokens,
      stream: !!onDelta,
      onDelta,
      signal: payload && payload._abortSignal,
    });
  };
  try {
    const result = await run(creds.accessToken);
    return {
      ok: true,
      answer: result.answer,
      content: result.answer,
      providerId: 'opencode_zen',
      model,
    };
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      const fresh = await ensureFreshZenCreds(true);
      if (fresh && fresh.accessToken && fresh.accessToken !== creds.accessToken) {
        try {
          const result = await run(fresh.accessToken);
          return {
            ok: true,
            answer: result.answer,
            content: result.answer,
            providerId: 'opencode_zen',
            model,
          };
        } catch (e2) {
          if (e2.status === 401 || e2.status === 403) {
            await saveZenCreds(null);
            throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
          }
          throw e2;
        }
      }
      await saveZenCreds(null);
      throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
    }
    throw e;
  }
}

/** 仅扩展页（侧栏等）可调；内容脚本 / 页面桥不得触达。 */
const EXTENSION_UI_ONLY_TYPES = new Set([
  'open_auth_url',
  'ext_update_apply',
  'ext_update_status',
  'portal_integration',
  'ensure_bridge',
  'silent_read_enable',
  'silent_read_disable',
  'silent_read_status',
  'set_ready',
  'purge_lookon_kimi_chats',
  'fulfill_pending_page_text',
  'selection_bar_pref',
  'selection_bar_ping',
  // selection_bar_skills is used by selection-bar.js (content script)
  'auto_quote_pref',
  'page_fab_pref',
  'capture_ask',
  'capture_selection_quote',
  'custom_provider_upsert',
  'custom_provider_remove',
  'custom_provider_test',
]);

function isWebContentScriptSender(sender) {
  if (!sender || !sender.tab) return false;
  const url = String(sender.url || sender.tab.url || '');
  if (!url || url.startsWith('chrome-extension://')) return false;
  return /^https?:\/\//i.test(url);
}

function rejectContentScriptType(type, sender) {
  if (!type || !isWebContentScriptSender(sender)) return null;
  // 页面桥已白名单；此处只挡住侧栏特权 RPC，避免误伤门户页上的悬浮球／划词
  if (EXTENSION_UI_ONLY_TYPES.has(type)) {
    return { ok: false, error: 'forbidden_from_content_script' };
  }
  return null;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const type = msg && msg.type;
  const id = msg && msg.id;
  // saved:* is owned by saved-background.js — do not answer unknown_type here
  // or the first sendResponse wins and page save always looks like "操作失败".
  if (type && String(type).startsWith('saved:')) return;
  // forum-vdir:* is owned by forum-vdir-background.js
  if (type && String(type).startsWith('forum-vdir:')) return;
  // forum-video:* is owned by forum-video-background.js (Douyin/B站/XHS/YT resolve).
  // Without this skip, resolve gets { error: 'unknown_type' } and the card never plays.
  if (type && String(type).startsWith('forum-video:')) return;
  const denied = rejectContentScriptType(type, sender);
  if (denied) {
    sendResponse({ id, ...denied });
    return;
  }
  if (type === 'page_fab_action') {
    const tab = sender && sender.tab;
    const action = String((msg.payload && msg.payload.action) || '');
    const tabUrl = String((tab && tab.url) || '');
    const onForumList =
      /(^|\.)(hipda\.com|4d4y\.com)$/i.test((() => {
        try {
          return new URL(tabUrl).hostname;
        } catch {
          return '';
        }
      })()) &&
      (/forumdisplay\.php/i.test(tabUrl) ||
        /\/forum[-_]\d+/i.test(tabUrl) ||
        (/forum\.php/i.test(tabUrl) && /mod=forumdisplay/i.test(tabUrl)));
    // Always toggle — forum list used to force-open only, so FAB could never close.
    let panelP = Promise.resolve({ ok: true });
    if (action === 'open') {
      pruneDeadSidePanelPorts();
      const closing = sidePanelPorts.size > 0;
      panelP = toggleSidePanelForTab(tab);
      if (!closing && onForumList) {
        try {
          chrome.storage.local.set({ lookon_forum_vdir_focus: Date.now() }).catch(() => {});
        } catch {
          /* ignore */
        }
      }
    } else if (action === 'list_prompts' || action === 'list_tabs' || action === 'ask') {
      panelP = Promise.resolve({ ok: true });
    } else if (tab && tab.windowId != null) {
      panelP = openSidePanelForTab(tab);
    } else {
      panelP = Promise.resolve({ ok: false });
    }
    (async () => {
      const out = await handlePageFabAction(msg.payload || {}, sender);
      const panel = await panelP;
      sendResponse({ id, ...out, panel });
    })().catch((e) => {
      sendResponse({
        id,
        ok: false,
        error: String((e && e.message) || e || 'page_fab_failed'),
      });
    });
    return true;
  }
  if (type === 'region_capture_begin') {
    (async () => {
      const out = await beginRegionCapture(msg.payload || {});
      sendResponse({ id, ...out });
    })().catch((e) => {
      sendResponse({
        id,
        ok: false,
        error: String((e && e.message) || e || 'region_begin_failed'),
      });
    });
    return true;
  }
  if (type === 'region_capture_result') {
    (async () => {
      const out = await finishRegionCapture(msg.payload || {}, sender);
      sendResponse({ id, ...out });
    })().catch((e) => {
      sendResponse({
        id,
        ok: false,
        error: String((e && e.message) || e || 'region_result_failed'),
      });
    });
    return true;
  }
  // selection_ask: open panel in this turn before any await (keeps user gesture).
  if (type === 'selection_ask') {
    const tab = sender && sender.tab;
    const openP = openSidePanelForTab(tab);
    (async () => {
      // Write pending BEFORE awaiting open so an already-open panel's
      // storage listener can consume it even if open() is a no-op.
      const out = await handleSelectionAskMessage(msg.payload || {}, sender);
      const opened = await openP;
      if (!opened || !opened.ok) {
        try {
          await chrome.action.setBadgeText({ text: '!' });
          await chrome.action.setBadgeBackgroundColor({ color: '#0a5c36' });
        } catch {
          /* ignore */
        }
      } else {
        try {
          await chrome.action.setBadgeText({ text: '' });
        } catch {
          /* ignore */
        }
      }
      sendResponse({
        id,
        ...out,
        panelOpened: !!(opened && opened.ok),
        panelError: opened && opened.error,
      });
    })().catch((e) => {
      sendResponse({
        id,
        ok: false,
        error: String((e && e.message) || e || 'selection_ask_failed'),
      });
    });
    return true;
  }
  const run = async () => {
    try {
      if (type === 'status') {
        if (await hasPortalIntegration()) ensurePortalBridges().catch(() => {});
        const st = await status();
        // 门户探测时顺带预热 Kimi，抽文阶段就能并行完成 refresh+建会话
        if (st && st.providerId === 'kimi_web' && st.loggedIn) {
          warmKimiSession().catch(() => {});
        }
        return { id, ...st };
      }
      if (type === 'ext_update_status') {
        return { id, ok: true, pending: await readUpdatePending() };
      }
      if (type === 'ext_update_probe') {
        const out = await probeStoreUpdate(msg.payload || {});
        return { id, ...out };
      }
      if (type === 'ext_announce_status') {
        const cached = await readAnnounceCache();
        return {
          id,
          ok: true,
          announce: cached.announce,
          fetchedAt: cached.fetchedAt,
          justUpdated: cached.justUpdated,
          version: localExtensionVersion(),
          pending: await readUpdatePending(),
        };
      }
      if (type === 'ext_announce_refresh') {
        const out = await refreshAnnounce(msg.payload || {});
        return { id, ...out };
      }
      if (type === 'ext_update_apply') {
        const pending = await readUpdatePending();
        if (!pending) return { id, ok: false, error: 'no_update' };
        // Respond first — reload tears down the SW mid-flight otherwise.
        setTimeout(() => {
          try {
            chrome.runtime.reload();
          } catch {
            /* ignore */
          }
        }, 40);
        return { id, ok: true, pending };
      }
      if (type === 'warm_kimi') {
        const out = await warmKimiSession({ forceSync: !!(msg.payload && msg.payload.forceSync) });
        return { id, ...out };
      }
      if (type === 'purge_lookon_kimi_chats') {
        const warm = await warmKimiSession({ forceSync: true });
        if (!warm.ok) return { id, ok: false, error: warm.error || 'not_logged_in' };
        const out = await scrubBlankLookonChats(warm.accessToken, { force: true });
        return { id, ok: true, ...out };
      }
      if (type === 'login' || type === 'connect') {
        const out = await connect(msg.payload || {});
        if (await hasPortalIntegration()) await ensurePortalBridges().catch(() => {});
        return { id, ...out };
      }
      if (type === 'ensure_bridge') return { id, ...(await ensurePortalBridges()) };
      if (type === 'portal_integration') {
        if (msg.payload && msg.payload.enable != null) {
          return { id, ...(await setPortalIntegration(!!msg.payload.enable)) };
        }
        return { id, ok: true, enabled: await hasPortalIntegration() };
      }
      if (type === 'raccoon_poll') return { id, ...(await pollRaccoon(msg.payload || {})) };
      if (type === 'zen_poll') return { id, ...(await pollZen(msg.payload || {})) };
      if (type === 'workbuddy_poll') return { id, ...(await pollWorkbuddy(msg.payload || {})) };
      if (type === 'logout') return { id, ...(await logout()) };
      if (type === 'set_provider') {
        return { id, ...(await setActiveProvider(msg.payload?.providerId, msg.payload?.model)) };
      }
      if (type === 'custom_provider_test') {
        await ensureCustomProviders();
        const payload = msg.payload || {};
        const baseUrl = normalizeCustomBaseUrl(payload.baseUrl);
        const model = String(payload.model || payload.defaultModel || '').trim();
        const existingId = String(payload.existingId || '').trim();
        let apiKey = String(payload.apiKey || '').trim();
        if (!apiKey && isCustomProviderId(existingId)) {
          const prev = customProviderRecords.find((p) => p.id === existingId);
          apiKey = String(prev?.apiKey || '').trim();
        }
        if (!baseUrl) return { id, ok: false, error: 'custom_base_url_required' };
        if (!model) return { id, ok: false, error: 'custom_model_required' };
        if (!apiKey) return { id, ok: false, error: 'custom_api_key_required' };
        try {
          await openaiChatOnce({
            baseUrl,
            apiKey,
            model,
            messages: [{ role: 'user', content: 'ping' }],
            maxTokens: 8,
            timeoutMs: 20000,
            stream: false,
          });
          return { id, ok: true };
        } catch (e) {
          let err = String((e && (e.code || e.message)) || e || 'test_failed');
          if (/ISO-8859-1|non ISO|code point|api_key_non_ascii/i.test(err)) {
            err = 'api_key_non_ascii';
          }
          const detail = e && e.body ? String(e.body).slice(0, 160) : '';
          return { id, ok: false, error: err, detail };
        }
      }
      if (type === 'custom_provider_upsert') {
        await ensureCustomProviders();
        const payload = msg.payload || {};
        const existingId = String(payload.existingId || payload.id || '').trim();
        const row = await upsertCustomProvider(payload, {
          existingId: isCustomProviderId(existingId) ? existingId : '',
        });
        await refreshCustomProviders();
        await setProviderReady(row.id, true);
        const model = payload.model || row.defaultModel;
        await setActiveProvider(row.id, model);
        return {
          id,
          ok: true,
          providerId: row.id,
          model: model || row.defaultModel,
          provider: toLaneShape(row),
          hostPattern: originPatternFromBaseUrl(row.baseUrl),
        };
      }
      if (type === 'custom_provider_remove') {
        await ensureCustomProviders();
        const pid = String((msg.payload && msg.payload.providerId) || '').trim();
        if (!isCustomProviderId(pid)) {
          return { id, ok: false, error: 'not_custom_provider' };
        }
        await removeCustomProvider(pid);
        await setProviderReady(pid, false);
        await refreshCustomProviders();
        const active = await getActiveProviderId();
        if (active === pid) {
          await setActiveProvider('kilo');
        }
        return { id, ok: true, providerId: pid, activeProviderId: await getActiveProviderId() };
      }
      if (type === 'set_ready') {
        const pid = String((msg.payload && msg.payload.providerId) || '');
        if (!pid) return { id, ok: false, error: 'missing_provider' };
        await setProviderReady(pid, !!(msg.payload && msg.payload.ready));
        if (msg.payload && msg.payload.ready) await setActiveProvider(pid);
        return { id, ok: true, providerId: pid, ready: !!(msg.payload && msg.payload.ready) };
      }
      if (type === 'open_auth_url') {
        return { id, ok: true, ...(await openAuthTab(msg.payload && msg.payload.url)) };
      }
      if (type === 'chat_abort') {
        const token = msg.payload && msg.payload.streamToken;
        return { id, ok: abortChatByToken(token) };
      }
      if (type === 'rail_translate') {
        return { id, ...(await railTranslateBatch(msg.payload || {})) };
      }
      if (type === 'chat') {
        const payload = msg.payload || {};
        const token = payload.streamToken ? String(payload.streamToken) : '';
        if (token && sender && sender.tab && sender.tab.id != null) {
          bindStreamTab(token, sender.tab.id);
        }
        const abortCtrl = registerChatAbort(token);
        if (abortCtrl) payload._abortSignal = abortCtrl.signal;
        // 进模型前先推一包，避免 SW/fetch 卡住时过目页空白干等
        if (token) {
          const lang = await resolveUiLang(payload);
          payload.uiLang = lang;
          emitChatDelta(token, tIn(lang, 'generating'));
        }
        const chatMs = 55000;
        try {
          const out = await Promise.race([
            chat(payload),
            new Promise((_, reject) => {
              setTimeout(() => {
                reject(Object.assign(new Error('openai_chat_timeout'), { code: 'openai_chat_timeout' }));
              }, chatMs);
            }),
          ]);
          return { id, ...out };
        } finally {
          clearStreamTab(token);
          clearChatAbort(token);
        }
      }
      if (type === 'page_text') {
        const payload = msg.payload || {};
        const progressId = String(payload.progressId || id || '');
        if (progressId && sender && sender.tab && sender.tab.id != null) {
          bindStreamTab(progressId, sender.tab.id);
        }
        try {
          return { id, ...(await fetchPageText({ ...payload, progressId })) };
        } finally {
          clearStreamTab(progressId);
        }
      }
      if (type === 'silent_read_status') {
        return { id, ...(await silentReadStatus(msg.payload || {})) };
      }
      if (type === 'silent_read_enable') {
        return { id, ...(await enableSilentRead(msg.payload || {})) };
      }
      if (type === 'silent_read_disable') {
        return { id, ...(await disableSilentRead()) };
      }
      if (type === 'bg_tab_extract') {
        const enable = !!(msg.payload && msg.payload.enable);
        await chrome.storage.local.set({ [BG_TAB_EXTRACT_KEY]: enable });
        return { id, ok: true, enabled: enable };
      }
      if (type === 'reading_boost') {
        const enable = !!(msg.payload && msg.payload.enable);
        // 公共备用单独同意，不随阅读增强总开关强开/强关
        if (enable) {
          await chrome.storage.local.set({
            [AUTO_FOLLOW_KEY]: true,
            [AUTO_FOLLOW_CONSENT_V2_KEY]: true,
            [JINA_CONSENT_KEY]: true,
            [BG_TAB_EXTRACT_KEY]: true,
          });
        } else {
          await chrome.storage.local.set({
            [AUTO_FOLLOW_KEY]: false,
            [JINA_CONSENT_KEY]: false,
            [BG_TAB_EXTRACT_KEY]: false,
          });
        }
        return { id, ok: true, enabled: enable };
      }
      if (type === 'fulfill_pending_page_text') {
        return { id, ...(await fulfillPendingPageText()) };
      }
      if (type === 'selection_bar_skills') {
        return { id, ok: true, skills: await listSelectionBarSkills() };
      }
      if (type === 'selection_bar_ping') {
        selectionBarPanelAlive = true;
        const tabId =
          (msg.payload && msg.payload.tabId != null && msg.payload.tabId) ||
          (sender && sender.tab && sender.tab.id) ||
          null;
        let tid = tabId;
        if (tid == null) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tid = tab && tab.id;
        }
        if (tid != null) {
          await injectSelectionBar(tid);
          await injectPageFab(tid);
          await captureTabSelectionQuote(tid);
        }
        registerSelectionBarContentScript().catch(() => {});
        registerPageFabContentScript().catch(() => {});
        return { id, ok: true };
      }
      if (type === 'capture_selection_quote') {
        selectionBarPanelAlive = true;
        let tid =
          (msg.payload && msg.payload.tabId != null && msg.payload.tabId) ||
          (sender && sender.tab && sender.tab.id) ||
          null;
        if (tid == null) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tid = tab && tab.id;
        }
        if (tid != null) {
          await injectSelectionBar(tid);
          const out = await captureTabSelectionQuote(tid);
          return { id, ...out };
        }
        return { id, ok: false, error: 'no_tab' };
      }
      if (type === 'selection_bar_pref') {
        const enable = !!(msg.payload && msg.payload.enable);
        await chrome.storage.local.set({ [SELECTION_BAR_PREF_KEY]: enable });
        if (!(await needsSelectionScript())) {
          try {
            await chrome.scripting.unregisterContentScripts({ ids: [SELECTION_BAR_SCRIPT_ID] });
          } catch {
            /* ignore */
          }
        } else {
          selectionBarPanelAlive = true;
          registerSelectionBarContentScript().catch(() => {});
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab && tab.id != null) injectSelectionBar(tab.id).catch(() => {});
        }
        return { id, ok: true, enabled: enable };
      }
      if (type === 'auto_quote_pref') {
        const enable = !!(msg.payload && msg.payload.enable);
        await chrome.storage.local.set({ [AUTO_QUOTE_KEY]: enable });
        if (!(await needsSelectionScript())) {
          try {
            await chrome.scripting.unregisterContentScripts({ ids: [SELECTION_BAR_SCRIPT_ID] });
          } catch {
            /* ignore */
          }
        } else {
          selectionBarPanelAlive = true;
          registerSelectionBarContentScript().catch(() => {});
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab && tab.id != null) {
            await injectSelectionBar(tab.id);
            if (enable) await captureTabSelectionQuote(tab.id);
          }
        }
        return { id, ok: true, enabled: enable };
      }
      if (type === 'page_fab_pref') {
        const enable = !!(msg.payload && msg.payload.enable);
        await chrome.storage.local.set({ [PAGE_FAB_PREF_KEY]: enable });
        if (!enable) {
          try {
            await chrome.scripting.unregisterContentScripts({ ids: [PAGE_FAB_SCRIPT_ID] });
          } catch {
            /* ignore */
          }
        } else {
          selectionBarPanelAlive = true;
          registerPageFabContentScript().catch(() => {});
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab && tab.id != null) injectPageFab(tab.id).catch(() => {});
        }
        return { id, ok: true, enabled: enable };
      }
      if (type === 'capture_ask') {
        return { id, ...(await captureVisibleAsk(msg.payload || {})) };
      }
      if (type === 'sync') {
        const token = await syncRefreshFromOpenTabs();
        return { id, ok: true, loggedIn: !!token };
      }
      if (type === 'pref' || type === 'sync_pref') {
        const payload = msg.payload || {};
        if (payload.columnKey != null || payload.openPortalOnClip != null) {
          await setClipPrefs({
            columnKey: payload.columnKey,
            openPortalOnClip: payload.openPortalOnClip,
          });
        }
        const pref = await writeGuomuSyncPref({
          providerId: payload.providerId || undefined,
          preferExtension:
            payload.preferExtension === undefined ? true : !!payload.preferExtension,
          columnKey: payload.columnKey,
          openPortalOnClip: payload.openPortalOnClip,
        });
        return { id, ok: true, syncPref: pref };
      }
      if (type === 'bili_hosts_status') {
        const granted = await hasBiliHostAccess();
        return { id, ok: true, granted, origins: BILI_HOST_ORIGINS };
      }
      if (type === 'bili_hosts_enable') {
        const out = await ensureBiliHosts({
          alreadyGranted: !!(msg.payload && msg.payload.alreadyGranted),
        });
        if (out && out.ok) registerBiliRailContentScript().catch(() => {});
        return { id, ...out };
      }
      if (type === 'bili_rail_load') {
        const tabId = sender && sender.tab && sender.tab.id;
        const out = await loadActiveBiliTranscript({
          ...(msg.payload || {}),
          tabId: tabId != null ? tabId : msg.payload && msg.payload.tabId,
          url: (msg.payload && msg.payload.url) || (sender && sender.tab && sender.tab.url),
          alreadyGranted: true,
        });
        if (out && out.ok && out.tabId != null) {
          pushBiliRailToTab(out.tabId, out.segments, out.chapters).catch(() => {});
        }
        return {
          id,
          ok: !!(out && out.ok),
          segments: (out && out.segments) || [],
          chapters: (out && out.chapters) || [],
          error: out && out.error,
          code: out && out.code,
        };
      }
      if (type === 'bili_load') {
        const out = await loadActiveBiliTranscript(msg.payload || {});
        if (out && out.ok && out.tabId != null) {
          pushBiliRailToTab(out.tabId, out.segments, out.chapters).catch(() => {});
        }
        return { id, ...out };
      }
      if (type === 'bili_seek' || type === 'bili_seek_active') {
        const tabId =
          (msg.payload && msg.payload.tabId) != null
            ? msg.payload.tabId
            : sender && sender.tab
              ? sender.tab.id
              : null;
        const seconds = msg.payload && msg.payload.seconds;
        return { id, ...(await seekBiliTab(tabId, seconds)) };
      }
      if (type === 'bili_now' || type === 'bili_probe_time') {
        const tabId =
          (msg.payload && msg.payload.tabId) != null
            ? msg.payload.tabId
            : sender && sender.tab
              ? sender.tab.id
              : null;
        return { id, ...(await nowBiliTab(tabId)) };
      }
      if (type === 'bili_archive') {
        const payload = msg.payload || {};
        const video = payload.video || {};
        const segments = Array.isArray(payload.segments) ? payload.segments : [];
        const overview = normalizeOverview(payload.overview, segments);
        if (!segments.length && !overview) {
          return { id, ok: false, error: 'empty_pack', code: 'empty_pack' };
        }
        const cat = String(video.categoryName || '').trim() || '未分类';
        const folderTitle = categoryFolderTitle(cat);
        const folders = await listFolders();
        let folder =
          folders.find((f) => String(f.title || '') === folderTitle) || null;
        if (!folder) {
          folder = await createFolder({
            title: folderTitle,
            sourceUrl: video.bvid
              ? `https://www.bilibili.com/video/${video.bvid}`
              : null,
          });
        }
        const md = packageMarkdownFromState({ video, segments, overview });
        const out = await saveRecord({
          answer: md,
          question: `[B站·${cat}] ${String(video.title || video.bvid || '视频').slice(0, 160)}`,
          title: String(video.title || ''),
          url: video.bvid
            ? `https://www.bilibili.com/video/${video.bvid}`
            : String(payload.url || ''),
          platform: 'selection',
          kind: 'text',
          folderId: folder.id,
          completeness: 'stable',
        });
        return {
          id,
          ok: true,
          folder,
          folderId: folder.id,
          record: out.record,
          duplicate: !!out.duplicate,
          markdown: md,
        };
      }
      if (type === 'yt_hosts_status') {
        const granted = await hasYtHostAccess();
        return { id, ok: true, granted, origins: YT_HOST_ORIGINS };
      }
      if (type === 'yt_hosts_enable') {
        const out = await ensureYtHosts({
          alreadyGranted: !!(msg.payload && msg.payload.alreadyGranted),
        });
        if (out && out.ok) registerYtRailContentScript().catch(() => {});
        return { id, ...out };
      }
      if (type === 'yt_rail_load') {
        const tabId = sender && sender.tab && sender.tab.id;
        const out = await loadActiveYtTranscript({
          ...(msg.payload || {}),
          tabId: tabId != null ? tabId : msg.payload && msg.payload.tabId,
          url: (msg.payload && msg.payload.url) || (sender && sender.tab && sender.tab.url),
          alreadyGranted: true,
        });
        if (out && out.ok && out.tabId != null) {
          pushYtRailToTab(out.tabId, out.segments, out.chapters).catch(() => {});
        }
        return {
          id,
          ok: !!(out && out.ok),
          segments: (out && out.segments) || [],
          chapters: (out && out.chapters) || [],
          error: out && out.error,
          code: out && out.code,
        };
      }
      if (type === 'yt_load') {
        const out = await loadActiveYtTranscript(msg.payload || {});
        if (out && out.ok && out.tabId != null) {
          pushYtRailToTab(out.tabId, out.segments, out.chapters).catch(() => {});
        }
        return { id, ...out };
      }
      if (type === 'yt_seek' || type === 'yt_seek_active') {
        const tabId =
          (msg.payload && msg.payload.tabId) != null
            ? msg.payload.tabId
            : sender && sender.tab
              ? sender.tab.id
              : null;
        const seconds = msg.payload && msg.payload.seconds;
        return { id, ...(await seekYtTab(tabId, seconds)) };
      }
      if (type === 'yt_now' || type === 'yt_probe_time') {
        const tabId =
          (msg.payload && msg.payload.tabId) != null
            ? msg.payload.tabId
            : sender && sender.tab
              ? sender.tab.id
              : null;
        return { id, ...(await nowYtTab(tabId)) };
      }
      if (type === 'yt_archive') {
        const payload = msg.payload || {};
        const video = payload.video || {};
        const segments = Array.isArray(payload.segments) ? payload.segments : [];
        const overview = normalizeOverview(payload.overview, segments);
        if (!segments.length && !overview) {
          return { id, ok: false, error: 'empty_pack', code: 'empty_pack' };
        }
        const cat =
          String(video.categoryName || video.author || '').trim() || '未分类';
        const folderTitle = ytCategoryFolderTitle(cat);
        const folders = await listFolders();
        let folder =
          folders.find((f) => String(f.title || '') === folderTitle) || null;
        if (!folder) {
          folder = await createFolder({
            title: folderTitle,
            sourceUrl: video.videoId
              ? `https://www.youtube.com/watch?v=${video.videoId}`
              : null,
          });
        }
        const md = packageYtMarkdownFromState({ video, segments, overview });
        const out = await saveRecord({
          answer: md,
          question: `[YouTube·${cat}] ${String(video.title || video.videoId || '视频').slice(0, 160)}`,
          title: String(video.title || ''),
          url: video.videoId
            ? `https://www.youtube.com/watch?v=${video.videoId}`
            : String(payload.url || ''),
          platform: 'selection',
          kind: 'text',
          folderId: folder.id,
          completeness: 'stable',
        });
        return {
          id,
          ok: true,
          folder,
          folderId: folder.id,
          record: out.record,
          duplicate: !!out.duplicate,
          markdown: md,
        };
      }
      if (type === 'openvid_hosts_status') {
        const granted = await hasOpenvidHostAccess();
        return { id, ok: true, granted, origins: OPENVID_HOST_ORIGINS };
      }
      if (type === 'openvid_hosts_ensure') {
        const out = await ensureOpenvidHosts({
          alreadyGranted: !!(msg.payload && msg.payload.alreadyGranted),
        });
        if (out && out.ok) registerOpenvidRailContentScript().catch(() => {});
        return { id, ...out };
      }
      if (type === 'openvid_rail_load') {
        const tabId = sender && sender.tab && sender.tab.id;
        const out = await loadActiveOpenvidTranscript({
          ...(msg.payload || {}),
          tabId: tabId != null ? tabId : msg.payload && msg.payload.tabId,
          url: (msg.payload && msg.payload.url) || (sender && sender.tab && sender.tab.url),
        });
        if (out && out.ok && out.tabId != null) {
          const pk =
            out.site && out.id
              ? `${out.site}:${out.id}`
              : out.video && out.video.site && out.video.id
                ? `${out.video.site}:${out.video.id}`
                : '';
          pushOpenvidRailToTab(out.tabId, out.segments, pk, out.chapters).catch(() => {});
        }
        return {
          id,
          ok: !!(out && out.ok),
          segments: (out && out.segments) || [],
          chapters: (out && out.chapters) || [],
          error: out && out.error,
          code: out && out.code,
        };
      }
      if (type === 'openvid_load') {
        const out = await loadActiveOpenvidTranscript(msg.payload || {});
        if (out && out.ok && out.tabId != null) {
          const pk =
            out.site && out.id
              ? `${out.site}:${out.id}`
              : out.video && out.video.site && out.video.id
                ? `${out.video.site}:${out.video.id}`
                : '';
          pushOpenvidRailToTab(out.tabId, out.segments, pk, out.chapters).catch(() => {});
        }
        return { id, ...out };
      }
      if (type === 'openvid_seek' || type === 'openvid_seek_active') {
        const tabId =
          (msg.payload && msg.payload.tabId) != null
            ? msg.payload.tabId
            : sender && sender.tab
              ? sender.tab.id
              : null;
        const seconds = msg.payload && msg.payload.seconds;
        return { id, ...(await seekOpenvidTab(tabId, seconds)) };
      }
      if (type === 'openvid_probe_time') {
        const tabId =
          (msg.payload && msg.payload.tabId) != null
            ? msg.payload.tabId
            : sender && sender.tab
              ? sender.tab.id
              : null;
        return { id, ...(await readOpenvidTabTime(tabId)) };
      }
      if (type === 'openvid_archive') {
        const payload = msg.payload || {};
        const video = payload.video || {};
        const segments = Array.isArray(payload.segments) ? payload.segments : [];
        const overview = normalizeOverview(payload.overview, segments);
        if (!segments.length && !overview) {
          return { id, ok: false, error: 'empty_pack', code: 'empty_pack' };
        }
        const site = String(video.site || 'open');
        const cat = String(video.author || video.title || '').trim() || '未分类';
        const folderTitle = openvidCategoryFolderTitle(site, cat);
        const folders = await listFolders();
        let folder =
          folders.find((f) => String(f.title || '') === folderTitle) || null;
        if (!folder) {
          folder = await createFolder({
            title: folderTitle,
            sourceUrl: video.url || null,
          });
        }
        const md = packageOpenvidMarkdownFromState({ video, segments, overview });
        const plat = site === 'ted' || site === 'khan' ? site : 'selection';
        const out = await saveRecord({
          answer: md,
          question: `[${site === 'ted' ? 'TED' : site === 'khan' ? 'Khan' : site}] ${String(video.title || video.id || '视频').slice(0, 160)}`,
          title: String(video.title || ''),
          url: String(video.url || payload.url || ''),
          platform: plat,
          kind: 'text',
          folderId: folder.id,
          completeness: 'stable',
        });
        return {
          id,
          ok: true,
          folder,
          folderId: folder.id,
          record: out.record,
          duplicate: !!out.duplicate,
          markdown: md,
        };
      }
      if (type === 'active_page_meta') return { id, ...(await activePageMeta()) };
      if (type === 'active_page') return { id, ...(await activePage()) };
      if (type === 'list_open_tabs') return { id, ...(await listOpenTabs()) };
      if (type === 'page_by_tab') {
        return { id, ...(await pageByTab(msg.payload && msg.payload.tabId)) };
      }
      if (type === 'clip_page') return { id, ...(await clipActivePage(msg.payload || {})) };
      if (type === 'clips_pending') return { id, ...(await clipsPending()) };
      if (type === 'clips_ack') return { id, ...(await clipsAck(msg.payload || {})) };
      if (type === 'bookmarks_export') {
        return { id, ...(await bookmarksExport(msg.payload || {})) };
      }
      if (type === 'bookmarks_ack') {
        return { id, ...(await bookmarksAck(msg.payload || {})) };
      }
      if (type === 'memory_export') {
        return { id, ...(await memoryExport(msg.payload || {})) };
      }
      if (type === 'domains_inventory') {
        return { id, ...(await domainsInventory()) };
      }
      if (type === 'domain_export') {
        return { id, ...(await domainExport(msg.payload || {})) };
      }
      if (type === 'portal_identity') {
        if (msg.payload && (msg.payload.userId || msg.payload.email || msg.payload.displayName)) {
          return { id, ...(await savePortalIdentity(msg.payload || {})) };
        }
        return { id, ok: true, identity: await readPortalIdentity() };
      }
      if (type === 'open_portal') {
        return { id, ...(await openGuomuPortal(msg.payload || {})) };
      }
      if (type === 'clip_prefs') {
        if (msg.payload && (msg.payload.columns || msg.payload.columnKey != null || msg.payload.openPortalOnClip != null)) {
          return { id, ...(await setClipPrefs(msg.payload)) };
        }
        return { id, ok: true, prefs: await getClipPrefs() };
      }
      if (type === 'jump_landed_notify') {
        return { id, ...(await notifyJumpLanded(msg.payload || {}, sender)) };
      }
      return { id, ok: false, error: 'unknown_type' };
    } catch (e) {
      return {
        id,
        ok: false,
        error: (e && (e.code || e.message)) || String(e),
        code: e && e.code,
        url: e && e.url,
        host: e && e.host,
        requestedProviderId: e && e.requestedProviderId,
        fallbackProviderId: e && e.fallbackProviderId,
        reason: e && e.reason,
      };
    }
  };
  run().then(sendResponse);
  return true;
});
