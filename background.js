import { chatOnce, refreshAccessToken, createChat } from './kimi-core.js';
import { openaiChatOnce, normalizeChatMessages } from './openai-core.js';
import { listProviders, providerById } from './providers.js';
import { sanitizeUrlForJina } from './jina-url.js';
import {
  raccoonOauthStart,
  raccoonOauthPoll,
  raccoonOauthCancel,
  raccoonConfirmIam,
  raccoonChatHeaders,
  isIamConfirmRequired,
  RACCOON_LLM_BASE,
} from './raccoon-core.js';
import { zenOauthStart, zenOauthPoll, ZEN_CHAT_BASE } from './zen-core.js';
import {
  workbuddyOauthStart,
  workbuddyOauthPoll,
  workbuddyOauthRefresh,
  workbuddyFetchModels,
  workbuddyChatHeaders,
  WB_CHAT_BASE,
  WB_DEFAULT_MODEL,
  WB_UA,
} from './workbuddy-core.js';
import { chromeAiAvailability } from './chrome-ai-core.js';
import { zenOauthRefresh } from './zen-core.js';

const KIMI_TAB_URLS = ['https://www.kimi.com/*', 'https://*.kimi.com/*', 'https://kimi.moonshot.cn/*'];
const LOGIN_URL = 'https://www.kimi.com/';
const STORE_KEY = 'kimi_refresh_token';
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
        js: ['content-bridge.js'],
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
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : '',
    };
  } catch {
    return null;
  }
}

async function writeGuomuSyncPref({ providerId, preferExtension = true } = {}) {
  if (!(await hasPortalIntegration())) {
    return {
      preferExtension: preferExtension !== false,
      providerId: providerId || (await getActiveProviderId()),
      updatedAt: new Date().toISOString(),
      skipped: true,
    };
  }
  const next = {
    preferExtension: preferExtension !== false,
    providerId: providerId || (await getActiveProviderId()),
    updatedAt: new Date().toISOString(),
  };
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

async function getActiveProviderId() {
  const data = await chrome.storage.local.get(ACTIVE_PROVIDER_KEY);
  const id = data[ACTIVE_PROVIDER_KEY] || 'kilo';
  return providerById(id) ? id : 'kilo';
}

async function providerModelIds(providerId) {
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
  const chromeAvail = await chromeAiAvailability().catch(() => ({ ready: false }));
  const chromeDevice =
    (await chrome.storage.local.get('lookon_chrome_ai_device')).lookon_chrome_ai_device || null;
  const providers = listProviders().map((p) => {
    let ready = !!readyMap[p.id];
    if (p.id === 'kimi_web') ready = kimiReady;
    if (p.id === 'raccoon') ready = raccoonReady;
    if (p.id === 'opencode_zen') ready = zenReady;
    if (p.id === 'workbuddy') ready = wbReady;
    if (p.id === 'kilo' || p.id === 'pollinations') ready = !!readyMap[p.id];
    // Gemini 本机由侧栏探测后写入 readyMap（SW 里 LanguageModel 通常不可用）
    if (p.id === 'chrome_ai') ready = !!readyMap.chrome_ai;
    let models = p.models.slice();
    if (p.id === 'workbuddy') {
      // 未开通不展示占位模型，避免「能选但不能发」
      models = ready && wbModels.length ? wbModels.slice() : [];
    }
    const out = { ...p, ready, models };
    return out;
  });
  const chromeProgress =
    (await chrome.storage.local.get('lookon_chrome_ai_progress')).lookon_chrome_ai_progress || null;
  // 仅在明确 unavailable 且非进行中时标不支持；避免一次失败锁死「未开通」
  const chromeBusy =
    chromeProgress &&
    /^(checking|downloading|need_gesture)$/.test(String(chromeProgress.phase || ''));
  if (
    chromeDevice &&
    chromeDevice.ok === false &&
    !chromeBusy &&
    String(chromeDevice.prompt || '') === 'unavailable' &&
    String(chromeDevice.summarizer || '') === 'unavailable'
  ) {
    for (const p of providers) {
      if (p.id !== 'chrome_ai') continue;
      p.unsupported = true;
      p.deviceUnsupported = true;
      p.ready = false;
    }
  }
  const active = providers.find((p) => p.id === providerId) || providers[0];
  const syncPref = await readGuomuSyncPref();
  const silentRead = await hasSilentReadAccess();
  const [jinaOn, bgTabOn, failoverOn, followStore] = await Promise.all([
    hasJinaConsent(),
    hasBgTabExtract(),
    hasPublicFailover(),
    chrome.storage.local.get([AUTO_FOLLOW_KEY]),
  ]);
  const followOn = followStore[AUTO_FOLLOW_KEY] === true;
  const readingBoost = !!(followOn && jinaOn && bgTabOn && failoverOn);
  const portalIntegration = await hasPortalIntegration();
  return {
    ok: true,
    providerId,
    model,
    loggedIn: !!(active && active.ready),
    hasKimiTab: (await findKimiTabs()).length > 0,
    chromeAi: chromeAvail,
    chromeAiProgress: chromeProgress,
    providers,
    wbPending: wbPending
      ? {
          pendingId: wbPending.pendingId,
          authUrl: wbPending.authUrl || '',
          expiresAt: wbPending.expiresAt || 0,
        }
      : null,
    wbModelsError: wbModelsError || '',
    syncPref,
    silentRead,
    readingBoost,
    portalIntegration,
    version: chrome.runtime.getManifest().version,
    extensionId: chrome.runtime.id,
  };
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

async function connectRaccoon() {
  const prev = (await chrome.storage.local.get(RACCOON_PENDING_KEY))[RACCOON_PENDING_KEY];
  if (prev && prev.qrcodeCode) await raccoonOauthCancel(prev.qrcodeCode);
  const started = await raccoonOauthStart();
  await chrome.storage.local.set({ [RACCOON_PENDING_KEY]: started });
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
  if (!pending) return { ok: true, status: 'expired', error: 'no_pending' };
  const result = await raccoonOauthPoll(pending);
  if (result.status === 'ok' && result.creds) {
    await raccoonConfirmIam(result.creds.accessToken).catch(() => {});
    await saveRaccoonCreds(result.creds);
    await chrome.storage.local.remove(RACCOON_PENDING_KEY);
    await setActiveProvider('raccoon');
    return { ok: true, status: 'ok', providerId: 'raccoon', ready: true };
  }
  if (result.status === 'expired' || result.status === 'fail') {
    if (pending.qrcodeCode) await raccoonOauthCancel(pending.qrcodeCode);
    await chrome.storage.local.remove(RACCOON_PENDING_KEY);
  }
  return { ok: true, status: result.status, error: result.error || '' };
}

async function connect(payload) {
  const providerId = (payload && payload.providerId) || (await getActiveProviderId());
  const p = providerById(providerId);
  if (!p) throw Object.assign(new Error('unknown_provider'), { code: 'unknown_provider' });
  await setActiveProvider(p.id);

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

async function openAuthTab(url) {
  const u = String(url || '').trim();
  if (!u) return { opened: false, error: 'empty_auth_url' };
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
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) {
    throw Object.assign(new Error('no_active_tab'), { code: 'no_active_tab' });
  }
  if (!/^https?:\/\//i.test(String(tab.url || ''))) {
    throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
  }
  return {
    ok: true,
    title: String(tab.title || ''),
    url: String(tab.url || ''),
  };
}

async function activePage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) {
    throw Object.assign(new Error('no_active_tab'), { code: 'no_active_tab' });
  }
  if (!/^https?:\/\//i.test(String(tab.url || ''))) {
    throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
  }
  // 与静默抽取同源：带图 HTML，避免侧栏/过目只拿到纯文本
  const page = await readTabArticle(tab.id);
  if (!page || !String(page.text || '').trim()) {
    throw Object.assign(new Error('empty_article'), { code: 'empty_article' });
  }
  return { ok: true, ...page };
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
  return { ok: true, prefs: next };
}

async function refreshClipBadge(n) {
  if (!(await hasPortalIntegration())) {
    try {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({ title: 'Open Lookon' });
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
        title: `Lookon · ${count} clips pending (open Lookon / 过目 while logged in to sync)`,
      });
    } else {
      await chrome.action.setBadgeText({ text: '' });
      await chrome.action.setTitle({ title: 'Open Lookon' });
    }
  } catch {
    /* ignore */
  }
}

/** 把标题+短摘要+链接加入本地队列（待过目站拉取入库）。mode: summary|link */
async function clipActivePage(payload) {
  if (!(await hasPortalIntegration())) {
    throw Object.assign(new Error('请先开启「过目站联动」'), {
      code: 'portal_integration_off',
    });
  }
  const prefs = await getClipPrefs();
  const mode = payload && payload.mode === 'link' ? 'link' : 'summary';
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
  } else if (mode === 'link') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !/^https?:\/\//i.test(String(tab.url || ''))) {
      throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
    }
    page = { title: tab.title || '', url: tab.url, text: '' };
  } else {
    page = await activePage();
  }
  const url = String(page.url || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
  }
  const title = String(page.title || '').trim() || '（无标题）';
  const summary =
    mode === 'link'
      ? ''
      : String(page.text || page.summary || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 200);
  const list = await listClips();
  const key = normalizeClipUrl(url);
  const existing = list.findIndex((c) => normalizeClipUrl(c.url) === key);
  const clip = {
    id:
      existing >= 0
        ? list[existing].id
        : `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title,
    url,
    summary,
    mode,
    columnKey,
    at: new Date().toISOString(),
  };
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

const PORTAL_TAB_URLS = [
  'https://my.onetone.app/*',
  'https://*.pages.dev/*',
  'http://127.0.0.1/*',
  'http://localhost/*',
];

function isPortalTabUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const h = u.hostname.toLowerCase();
    if (h === 'my.onetone.app' || h.endsWith('.pages.dev')) return true;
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
      files: ['content-bridge.js'],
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

async function openGuomuPortal() {
  if (!(await hasPortalIntegration())) {
    return {
      ok: false,
      code: 'portal_integration_off',
      error: '请先在侧栏设置开启「过目站联动」',
    };
  }
  const tabs = await chrome.tabs.query({ url: PORTAL_TAB_URLS });
  if (tabs[0] && tabs[0].id != null) {
    await injectPortalBridge(tabs[0].id);
    // 勿带 url：同 URL 的 tabs.update 也会整页刷新，丢掉阅读进度
    await chrome.tabs.update(tabs[0].id, { active: true });
    if (tabs[0].windowId != null) {
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    }
    return { ok: true, action: 'focused' };
  }
  await chrome.tabs.create({ url: GUOMU_PORTAL_URL, active: true });
  return { ok: true, action: 'opened' };
}

const CTX_PAGE_INTERPRET = 'lookon_page_interpret';
const CTX_CLIP_PAGE_SUMMARY = 'guomu_clip_page_summary';
const CTX_CLIP_PAGE_LINK = 'guomu_clip_page_link';
const CTX_CLIP_LINK_ONLY = 'guomu_clip_link_only';

async function ensureContextMenus() {
  if (!chrome.contextMenus) return;
  const portalOn = await hasPortalIntegration();
  await new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      try {
        chrome.contextMenus.create({
          id: CTX_PAGE_INTERPRET,
          title: '用 Lookon 解读此页',
          contexts: ['page', 'selection'],
          documentUrlPatterns: ['http://*/*', 'https://*/*'],
        });
        if (portalOn) {
          chrome.contextMenus.create({
            id: CTX_CLIP_PAGE_SUMMARY,
            title: '加入过目（本页摘要）',
            contexts: ['page', 'selection', 'frame'],
            documentUrlPatterns: ['http://*/*', 'https://*/*'],
          });
          chrome.contextMenus.create({
            id: CTX_CLIP_PAGE_LINK,
            title: '加入过目（仅链接）',
            contexts: ['page', 'frame'],
            documentUrlPatterns: ['http://*/*', 'https://*/*'],
          });
          chrome.contextMenus.create({
            id: CTX_CLIP_LINK_ONLY,
            title: '将链接加入过目',
            contexts: ['link'],
            targetUrlPatterns: ['http://*/*', 'https://*/*'],
          });
        }
      } catch {
        /* ignore */
      }
      resolve();
    });
  });
}

async function interpretFromContextMenu(tab) {
  if (tab && tab.windowId != null) {
    try {
      await chrome.sidePanel.open({ windowId: tab.windowId, tabId: tab.id });
    } catch {
      /* ignore */
    }
  }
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
  if (wantAll) {
    const granted = await chrome.permissions.request({ origins: SILENT_READ_ALL });
    if (granted) await clearSilentPrompt();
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
  const granted = await chrome.permissions.request({ origins: [pattern] });
  if (granted) await clearSilentPrompt();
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
  bootPortalIntegration(details).catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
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
    if (info && info.menuItemId === CTX_PAGE_INTERPRET) {
      interpretFromContextMenu(tab).catch((e) => {
        console.warn('[lookon] context interpret failed', e && (e.message || e));
      });
      return;
    }
    clipFromContextMenu(info, tab).catch((e) => {
      console.warn('[guomu] context clip failed', e && (e.message || e));
    });
  });
}

// 点图标只开侧栏（不在此申请全站权限）；按站授权在侧栏「允许读取该站」手势里完成
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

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
const KIMI_CHAT_TTL_MS = 20 * 60 * 1000;
const KIMI_SYNC_TTL_MS = 2 * 60 * 1000;

function clearKimiSession() {
  kimiSession.refreshToken = '';
  kimiSession.accessToken = '';
  kimiSession.accessAt = 0;
  kimiSession.chatId = '';
  kimiSession.chatAt = 0;
  kimiSession.syncAt = 0;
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

    let chatId = kimiSession.chatId;
    const chatFresh = chatId && now - kimiSession.chatAt < KIMI_CHAT_TTL_MS;
    if (!chatFresh) {
      chatId = await createChat(accessToken, '过目阅读');
      kimiSession.chatId = chatId;
      kimiSession.chatAt = Date.now();
    }

    await setProviderReady('kimi_web', true);
    return {
      ok: true,
      refreshToken: nextRefresh,
      accessToken,
      chatId,
    };
  })().finally(() => {
    kimiWarmInflight = null;
  });
  return kimiWarmInflight;
}

async function chatKimi(payload) {
  const msgs = normalizeChatMessages(payload && payload.messages);
  const onDelta = streamOnDelta(payload);
  const base = {
    title: (payload && payload.title) || '过目阅读',
    text: payload && payload.text,
    question: (payload && payload.question) || '__summarize__',
    messages: msgs.length ? msgs : undefined,
    onDelta,
  };

  async function once(forceSync) {
    const warm = await warmKimiSession({ forceSync });
    if (!warm.ok) {
      throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
    }
    const result = await chatOnce({
      refreshToken: warm.refreshToken,
      accessToken: warm.accessToken,
      chatId: warm.chatId,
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
      kimiSession.chatId = result.chatId;
      kimiSession.chatAt = Date.now();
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
      /401|token_refresh_/i.test(msg);
    if (authFail) {
      clearKimiSession();
      await saveRefresh('');
      try {
        return await once(true);
      } catch {
        throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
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
  const run = () =>
    openaiChatOnce({
      baseUrl: RACCOON_LLM_BASE,
      apiKey: creds.accessToken,
      model: model || 'sn-sensenova-6-8-flash-lite',
      title: payload && payload.title,
      text: payload && payload.text,
      question: (payload && payload.question) || '__summarize__',
      messages: msgs.length ? msgs : undefined,
      extraHeaders: raccoonChatHeaders(creds.officeIdentity),
      stream: !!onDelta,
      onDelta,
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
  // 免费通道一律非流式；过目「首包」靠 bridge 本地 delta + 结束时一次 onDelta。
  const onDelta = streamOnDelta(payload);
  if (onDelta) {
    try {
      onDelta('（正在生成…）');
    } catch {
      /* ignore */
    }
  }
  const baseOpts = {
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: model || provider.defaultModel,
    title: payload && payload.title,
    text: payload && payload.text,
    question: (payload && payload.question) || '__summarize__',
    messages: msgs.length ? msgs : undefined,
    maxTokens: freeLane ? 1024 : 2048,
    timeoutMs: freeLane ? 18000 : 90000,
    firstContentTimeoutMs: 0,
    // 竞速时先不推 delta，避免两路交错；胜出后再推全文
    onDelta: freeLane && provider.id === 'kilo' && depth === 0 ? undefined : onDelta,
  };

  // 仅用户勾选「公共通道自动备用」时：Kilo 慢/挂 6s 后并行 Pollinations
  if (depth === 0 && provider.id === 'kilo' && (await hasPublicFailover())) {
    const alt = providerById('pollinations');
    if (alt) {
      await setProviderReady('pollinations', true);
      const runJson = (p, mid) =>
        openaiChatOnce({
          baseUrl: p.baseUrl,
          apiKey: p.apiKey,
          model: mid || p.defaultModel,
          title: baseOpts.title,
          text: baseOpts.text,
          question: baseOpts.question,
          messages: baseOpts.messages,
          maxTokens: 1024,
          timeoutMs: 18000,
          stream: false,
        }).then((r) => ({
          answer: r.answer,
          providerId: p.id,
          model: mid || p.defaultModel,
        }));
      const kiloP = runJson(provider, model);
      const polP = new Promise((resolve, reject) => {
        setTimeout(() => {
          runJson(alt, alt.defaultModel).then(resolve, reject);
        }, 6000);
      });
      try {
        const won = await Promise.any([kiloP, polP]);
        if (onDelta) onDelta(String(won.answer || ''));
        return {
          ok: true,
          answer: won.answer,
          content: won.answer,
          providerId: won.providerId,
          model: won.model,
        };
      } catch {
        return chatOpenai(alt, alt.defaultModel || 'gpt-oss-20b', payload, depth + 1);
      }
    }
  }

  try {
    let result;
    try {
      result = await openaiChatOnce({
        ...baseOpts,
        stream: !!onDelta && !freeLane,
        onDelta,
      });
    } catch (e1) {
      const m1 = String((e1 && e1.message) || e1) + ' ' + String((e1 && e1.code) || '');
      if (freeLane || !/empty|timeout/i.test(m1)) throw e1;
      result = await openaiChatOnce({
        ...baseOpts,
        stream: false,
        onDelta,
        timeoutMs: 35000,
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
    // Kilo 被拒（401/403）：勾了备用才串行落到 Pollinations（不做静默竞速）
    if (
      depth === 0 &&
      provider.id === 'kilo' &&
      /openai_chat_401|openai_chat_403|\b401\b|\b403\b/i.test(m) &&
      (await hasPublicFailover())
    ) {
      const alt = providerById('pollinations');
      if (alt) {
        await setProviderReady('pollinations', true);
        return chatOpenai(alt, alt.defaultModel || 'openai', payload, depth + 1);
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
  const msgs = normalizeChatMessages(payload && payload.messages);
  const hasMessages = msgs.length > 0;
  if (!hasMessages && !String((payload && payload.text) || '').trim()) {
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
    return openaiChatOnce({
      baseUrl: WB_CHAT_BASE,
      apiKey: token,
      model: model || 'deepseek-v4-flash',
      title: payload && payload.title,
      text: payload && payload.text,
      question: (payload && payload.question) || '__summarize__',
      messages: msgs.length ? msgs : undefined,
      extraHeaders: extra,
      stream: true,
      onDelta,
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
    return openaiChatOnce({
      baseUrl: ZEN_CHAT_BASE,
      apiKey: token,
      model: model || 'big-pickle',
      title: payload && payload.title,
      text: payload && payload.text,
      question: (payload && payload.question) || '__summarize__',
      messages: msgs.length ? msgs : undefined,
      stream: !!onDelta,
      onDelta,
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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const type = msg && msg.type;
  const id = msg && msg.id;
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
      if (type === 'warm_kimi') {
        const out = await warmKimiSession({ forceSync: !!(msg.payload && msg.payload.forceSync) });
        return { id, ...out };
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
      if (type === 'chat') {
        const payload = msg.payload || {};
        const token = payload.streamToken ? String(payload.streamToken) : '';
        if (token && sender && sender.tab && sender.tab.id != null) {
          bindStreamTab(token, sender.tab.id);
        }
        // 进模型前先推一包，避免 SW/fetch 卡住时过目页空白干等
        if (token) emitChatDelta(token, '（正在生成…）');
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
        if (enable) {
          await chrome.storage.local.set({
            [AUTO_FOLLOW_KEY]: true,
            [AUTO_FOLLOW_CONSENT_V2_KEY]: true,
            [JINA_CONSENT_KEY]: true,
            [BG_TAB_EXTRACT_KEY]: true,
            [PUBLIC_FAILOVER_KEY]: true,
          });
        } else {
          await chrome.storage.local.set({
            [AUTO_FOLLOW_KEY]: false,
            [JINA_CONSENT_KEY]: false,
            [BG_TAB_EXTRACT_KEY]: false,
            [PUBLIC_FAILOVER_KEY]: false,
          });
        }
        return { id, ok: true, enabled: enable };
      }
      if (type === 'fulfill_pending_page_text') {
        return { id, ...(await fulfillPendingPageText()) };
      }
      if (type === 'sync') {
        const token = await syncRefreshFromOpenTabs();
        return { id, ok: true, loggedIn: !!token };
      }
      if (type === 'pref' || type === 'sync_pref') {
        const pref = await writeGuomuSyncPref({
          providerId: (msg.payload && msg.payload.providerId) || undefined,
          preferExtension:
            !msg.payload || msg.payload.preferExtension === undefined
              ? true
              : !!msg.payload.preferExtension,
        });
        return { id, ok: true, syncPref: pref };
      }
      if (type === 'active_page_meta') return { id, ...(await activePageMeta()) };
      if (type === 'active_page') return { id, ...(await activePage()) };
      if (type === 'clip_page') return { id, ...(await clipActivePage(msg.payload || {})) };
      if (type === 'clips_pending') return { id, ...(await clipsPending()) };
      if (type === 'clips_ack') return { id, ...(await clipsAck(msg.payload || {})) };
      if (type === 'open_portal') return { id, ...(await openGuomuPortal()) };
      if (type === 'clip_prefs') {
        if (msg.payload && (msg.payload.columns || msg.payload.columnKey != null || msg.payload.openPortalOnClip != null)) {
          return { id, ...(await setClipPrefs(msg.payload)) };
        }
        return { id, ok: true, prefs: await getClipPrefs() };
      }
      return { id, ok: false, error: 'unknown_type' };
    } catch (e) {
      return { id, ok: false, error: (e && (e.code || e.message)) || String(e) };
    }
  };
  run().then(sendResponse);
  return true;
});
