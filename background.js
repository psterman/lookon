import { chatOnce } from './kimi-core.js';
import { openaiChatOnce, normalizeChatMessages } from './openai-core.js';
import { listProviders, providerById } from './providers.js';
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

async function readGuomuSyncPref() {
  try {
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
  let token = await storedRefresh();
  if (token) {
    await setProviderReady('kimi_web', true);
    return token;
  }
  return (await syncRefreshFromOpenTabs()) || '';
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

async function status() {
  // 网页已登录成功时，侧栏关闭/刷新也可能漏掉 token：每次 status 顺带试一次
  let wbPending = null;
  try {
    const store = await chrome.storage.local.get(WB_PENDING_KEY);
    wbPending = store[WB_PENDING_KEY] || null;
    if (wbPending) {
      if (!wbBgPollTimer) startWorkbuddyBgPoll();
      const polled = await pollWorkbuddy({});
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

  const providerId = await getActiveProviderId();
  const model = await getActiveModel(providerId);
  const kimiReady = !!(await ensureRefreshToken());
  const raccoonReady = await isProviderReady('raccoon');
  const zenReady = await isProviderReady('opencode_zen');
  let wbReady = await isProviderReady('workbuddy');
  let wbModels = await getWorkbuddyModels();
  let wbModelsError = '';
  if (wbReady) {
    const at = Number((await chrome.storage.local.get('workbuddy_models_at')).workbuddy_models_at) || 0;
    const stale = !wbModels.length || Date.now() - at > 10 * 60 * 1000;
    if (stale) {
      try {
        const creds = await ensureFreshWorkbuddyCreds();
        if (creds && creds.accessToken) {
          const next = await refreshWorkbuddyModels(creds);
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
  const providers = listProviders().map((p) => {
    let ready = !!readyMap[p.id];
    if (p.id === 'kimi_web') ready = kimiReady;
    if (p.id === 'raccoon') ready = raccoonReady;
    if (p.id === 'opencode_zen') ready = zenReady;
    if (p.id === 'workbuddy') ready = wbReady;
    if (p.id === 'kilo' || p.id === 'pollinations') ready = !!readyMap[p.id];
    // 本机 AI 由侧栏探测后写入 readyMap（SW 里 LanguageModel 通常不可用）
    if (p.id === 'chrome_ai') ready = !!readyMap.chrome_ai;
    let models = p.models.slice();
    if (p.id === 'workbuddy') {
      // 未开通不展示占位模型，避免「能选但不能发」
      models = ready && wbModels.length ? wbModels.slice() : [];
    }
    return { ...p, ready, models };
  });
  const active = providers.find((p) => p.id === providerId) || providers[0];
  const syncPref = await readGuomuSyncPref();
  return {
    ok: true,
    providerId,
    model,
    loggedIn: !!(active && active.ready),
    hasKimiTab: (await findKimiTabs()).length > 0,
    chromeAi: chromeAvail,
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
    version: chrome.runtime.getManifest().version,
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
    // LanguageModel 在 service worker 里通常不可用，交由侧栏页面探测
    return {
      ok: true,
      providerId: p.id,
      ready: false,
      action: 'chrome_ai_probe',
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

async function connectZen() {
  await chrome.storage.local.remove(ZEN_PENDING_KEY);
  const started = await zenOauthStart();
  await chrome.storage.local.set({ [ZEN_PENDING_KEY]: started });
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
  if (!pending) return { ok: true, status: 'expired', error: 'no_pending' };
  const result = await zenOauthPoll(pending);
  if (result.lastPollAt) {
    pending = { ...pending, lastPollAt: result.lastPollAt };
    if (result.intervalSecs) pending.intervalSecs = result.intervalSecs;
    await chrome.storage.local.set({ [ZEN_PENDING_KEY]: pending });
  }
  if (result.status === 'ok' && result.creds) {
    await saveZenCreds(result.creds);
    await chrome.storage.local.remove(ZEN_PENDING_KEY);
    await setActiveProvider('opencode_zen');
    return { ok: true, status: 'ok', providerId: 'opencode_zen', ready: true };
  }
  if (result.status === 'expired' || result.status === 'fail') {
    await chrome.storage.local.remove(ZEN_PENDING_KEY);
  }
  return { ok: true, status: result.status, error: result.error || '' };
}

async function logout() {
  const providerId = await getActiveProviderId();
  if (providerId === 'kimi_web') await saveRefresh('');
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

async function activePage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) {
    throw Object.assign(new Error('no_active_tab'), { code: 'no_active_tab' });
  }
  if (!/^https?:\/\//i.test(String(tab.url || ''))) {
    throw Object.assign(new Error('restricted_page'), { code: 'restricted_page' });
  }
  const [{ result } = {}] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => ({
      title: document.title || '',
      text: (document.body && document.body.innerText) || '',
      url: location.href,
    }),
  });
  if (!result || !String(result.text || '').trim()) {
    throw Object.assign(new Error('empty_article'), { code: 'empty_article' });
  }
  return { ok: true, ...result };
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
  const clips = await listClips();
  await refreshClipBadge(clips.length);
  return { ok: true, clips, pending: clips.length };
}

async function clipsAck(payload) {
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
  try {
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
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e && e.message) || String(e) };
  }
}

async function ensurePortalBridges() {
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
  const tabs = await chrome.tabs.query({ url: PORTAL_TAB_URLS });
  if (tabs[0] && tabs[0].id != null) {
    await injectPortalBridge(tabs[0].id);
    await chrome.tabs.update(tabs[0].id, { active: true, url: tabs[0].url || GUOMU_PORTAL_URL });
    if (tabs[0].windowId != null) {
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    }
    return { ok: true, action: 'focused' };
  }
  await chrome.tabs.create({ url: GUOMU_PORTAL_URL, active: true });
  return { ok: true, action: 'opened' };
}

const CTX_CLIP_PAGE_SUMMARY = 'guomu_clip_page_summary';
const CTX_CLIP_PAGE_LINK = 'guomu_clip_page_link';
const CTX_CLIP_LINK_ONLY = 'guomu_clip_link_only';

function ensureContextMenus() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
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
  });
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

/** 打开真实原文链接，在用户浏览器里抽正文（绕过服务端全文 502）。 */
async function fetchPageText(payload) {
  const url = String((payload && payload.url) || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    throw Object.assign(new Error('invalid_url'), { code: 'invalid_url' });
  }
  const tab = await chrome.tabs.create({ url, active: false });
  try {
    await waitTabComplete(tab.id);
    await new Promise((r) => setTimeout(r, 1200));
    let page = await readTabSnippet(tab.id);
    let text = String((page && page.text) || '')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (text.length < 120) {
      await new Promise((r) => setTimeout(r, 1600));
      page = await readTabSnippet(tab.id);
      text = String((page && page.text) || '')
        .replace(/\r/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    text = text.slice(0, 48_000);
    if (text.length < 80) {
      return {
        ok: false,
        error: '原文页正文过短或未加载完，请点「打开原文」后在 Lookon 侧栏解读',
        title: (page && page.title) || '',
        url: (page && page.url) || url,
      };
    }
    return {
      ok: true,
      title: (page && page.title) || '',
      text,
      url: (page && page.url) || url,
      chars: text.length,
    };
  } finally {
    try {
      if (tab && tab.id != null) await chrome.tabs.remove(tab.id);
    } catch {
      /* ignore */
    }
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

chrome.runtime.onInstalled.addListener((details) => {
  ensureContextMenus();
  refreshClipBadge();
  ensureWorkbuddyUaRule().catch(() => {});
  // update/install：旧桥已废，直接刷新过目页；再注入一次兜底
  const soft = details && details.reason === 'chrome_update';
  const boot = soft
    ? ensurePortalBridges()
    : reloadPortalTabs().then(() => ensurePortalBridges());
  boot.catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  ensureContextMenus();
  refreshClipBadge();
  ensureWorkbuddyUaRule().catch(() => {});
  ensurePortalBridges().catch(() => {});
});
ensureContextMenus();
refreshClipBadge();
ensurePortalBridges().catch(() => {});
ensureWorkbuddyUaRule().catch(() => {});
// SW 醒来时若还有未完成的 WorkBuddy 登录，继续捞 token
chrome.storage.local.get(WB_PENDING_KEY).then((store) => {
  if (store[WB_PENDING_KEY]) startWorkbuddyBgPoll();
}).catch(() => {});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status !== 'complete') return;
  if (!isPortalTabUrl(tab && tab.url)) return;
  injectPortalBridge(tabId).catch(() => {});
});

if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    clipFromContextMenu(info, tab).catch((e) => {
      console.warn('[guomu] context clip failed', e && (e.message || e));
    });
  });
}

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

async function chatKimi(payload) {
  let refreshToken = await ensureRefreshToken();
  if (!refreshToken) refreshToken = await syncRefreshFromOpenTabs();
  if (!refreshToken) {
    throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
  }
  try {
    const result = await chatOnce({
      refreshToken,
      title: payload && payload.title,
      text: payload && payload.text,
      question: (payload && payload.question) || '__summarize__',
    });
    if (result.refreshToken) await saveRefresh(result.refreshToken);
    return { ok: true, answer: result.answer, providerId: 'kimi_web' };
  } catch (e) {
    if (e && (e.status === 401 || String(e.message || '').includes('401'))) {
      await saveRefresh('');
      const synced = await syncRefreshFromOpenTabs();
      if (synced && synced !== refreshToken) {
        const retry = await chatOnce({
          refreshToken: synced,
          title: payload && payload.title,
          text: payload && payload.text,
          question: (payload && payload.question) || '__summarize__',
        });
        if (retry.refreshToken) await saveRefresh(retry.refreshToken);
        return { ok: true, answer: retry.answer, providerId: 'kimi_web' };
      }
      throw Object.assign(new Error('not_logged_in'), { code: 'not_logged_in' });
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

function emitChatDelta(streamToken, text) {
  if (!streamToken) return;
  const payload = {
    type: 'chat_delta',
    streamToken,
    text: String(text || ''),
  };
  try {
    if (chrome && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
      const p = chrome.runtime.sendMessage(payload);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {
    /* no receiver / invalidated */
  }
  const tabId = streamTabByToken.get(streamToken);
  if (tabId != null && chrome.tabs && typeof chrome.tabs.sendMessage === 'function') {
    chrome.tabs.sendMessage(tabId, payload).catch(() => {});
  }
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
  const token = payload && payload.streamToken;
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
  const baseOpts = {
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: model || provider.defaultModel,
    title: payload && payload.title,
    text: payload && payload.text,
    question: (payload && payload.question) || '__summarize__',
    messages: msgs.length ? msgs : undefined,
    maxTokens: freeLane ? 1024 : 2048,
    timeoutMs: freeLane ? 50000 : 90000,
    onDelta,
  };
  try {
    let result;
    try {
      result = await openaiChatOnce({ ...baseOpts, stream: !!onDelta });
    } catch (e1) {
      const m1 = String((e1 && e1.message) || e1);
      // 空响应 / 超时：改走 SSE 再试一次
      if (!/empty|timeout/i.test(m1)) throw e1;
      result = await openaiChatOnce({ ...baseOpts, stream: true });
    }
    return {
      ok: true,
      answer: result.answer,
      content: result.answer,
      providerId: provider.id,
      model: model || provider.defaultModel,
    };
  } catch (e) {
    // Kilo 空/超时 → 自动切 Pollinations（免 Key，不必事先单独开通）
    if (
      depth === 0 &&
      provider.id === 'kilo' &&
      /empty|timeout|openai_chat_/i.test(String((e && e.message) || e))
    ) {
      const alt = providerById('pollinations');
      if (alt) {
        await setProviderReady('pollinations', true);
        return chatOpenai(alt, alt.defaultModel, payload, depth + 1);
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
  // messages[] from portal → prefer OpenAI-compatible / ready freemodel lane
  if (hasMessages) {
    const p0 = providerById(providerId);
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
  const p = providerById(providerId);
  if (!p) throw Object.assign(new Error('unknown_provider'), { code: 'unknown_provider' });
  const model = (payload && payload.model) || (await getActiveModel(p.id));
  const withMsgs = hasMessages ? { ...payload, messages: msgs } : payload;
  if (p.id === 'kimi_web') {
    if (hasMessages) {
      // Kimi web 无 messages API：用 freemodel 更合适；此处仅在主动选 kimi 时降级
      const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
      return chatKimi({
        title: (payload && payload.title) || '过目',
        text: (payload && payload.text) || lastUser?.content || '',
        question: '__summarize__',
      });
    }
    return chatKimi(payload);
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
        ensurePortalBridges().catch(() => {});
        return { id, ...(await status()) };
      }
      if (type === 'login' || type === 'connect') {
        const out = await connect(msg.payload || {});
        await ensurePortalBridges().catch(() => {});
        return { id, ...out };
      }
      if (type === 'ensure_bridge') return { id, ...(await ensurePortalBridges()) };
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
        try {
          return { id, ...(await chat(payload)) };
        } finally {
          clearStreamTab(token);
        }
      }
      if (type === 'page_text') return { id, ...(await fetchPageText(msg.payload || {})) };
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
