import {
  saveRecord,
  listRecords,
  getRecord,
  deleteRecord,
  importRecords,
  listFolders,
  createFolder,
  renameFolder,
  deleteFolder,
  moveRecords,
  saveBatch,
} from './saved-store.js';
import './saved-core.js';

const FILES = [
  'saved-core.js',
  'saved-i18n.js',
  'saved-kimi.js',
  'saved-chatgpt.js',
  'saved-gemini.js',
  'saved-cn-chats.js',
  'saved-page.js',
];
const scriptId = 'lookon-saved-kimi';
const CONTRAST_SCRIPT_ID = 'lookon-chatgpt-contrast';
const ENABLED_KEY = 'lookon_saved_enabled';
/** One-shot: Voyager-like default ON (older builds force-disabled on every update). */
const DEFAULT_ON_KEY = 'lookon_saved_default_on_v1';
const MIRROR_KEY = 'lookon_saved_mirror';
const CHANGED_KEY = 'lookon_saved_changed';

async function isSavedEnabled() {
  const data = await chrome.storage.local.get(ENABLED_KEY).catch(() => ({}));
  // Explicit false stays off; missing key counts as on after migration.
  return data?.[ENABLED_KEY] !== false;
}

async function ensureDefaultEnabled() {
  const data = await chrome.storage.local.get([ENABLED_KEY, DEFAULT_ON_KEY]).catch(() => ({}));
  if (data?.[DEFAULT_ON_KEY]) return;
  // First run of this build: turn the page timeline on like Voyager.
  await chrome.storage.local
    .set({ [ENABLED_KEY]: true, [DEFAULT_ON_KEY]: 1 })
    .catch(() => {});
}

const POINTER_HOSTS =
  /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$|^(www\.)?(chatgpt\.com|chat\.openai\.com)$|^gemini\.google\.com$|^chat\.deepseek\.com$|^(www\.)?doubao\.com$|^yuanbao\.tencent\.com$/;
const CHAT_TAB_URLS = [
  'https://kimi.com/*',
  'https://*.kimi.com/*',
  'https://kimi.moonshot.cn/*',
  'https://chatgpt.com/*',
  'https://chat.openai.com/*',
  'https://gemini.google.com/*',
  'https://chat.deepseek.com/*',
  'https://doubao.com/*',
  'https://*.doubao.com/*',
  'https://yuanbao.tencent.com/*',
];

async function touchChanged() {
  await chrome.storage.local.set({ [CHANGED_KEY]: Date.now() });
}

/** Snapshot after growth paths only — deletes must not shrink the recovery mirror. */
async function writeMirror() {
  const [records, folders] = await Promise.all([listRecords(), listFolders()]);
  await chrome.storage.local.set({
    [MIRROR_KEY]: {
      at: Date.now(),
      schemaVersion: 3,
      kind: 'lookon-saved',
      folders,
      records,
    },
    [CHANGED_KEY]: Date.now(),
  });
}

const panelSender = (sender) =>
  sender.id === chrome.runtime.id && sender.url?.startsWith(chrome.runtime.getURL('sidepanel.html'));

const chatHost = (value) => {
  try {
    return POINTER_HOSTS.test(new URL(value).hostname);
  } catch {
    return false;
  }
};

/** Only inject on concrete chat routes — never home / landing. */
const chatPage = (value) => {
  try {
    const u = new URL(value);
    const host = u.hostname;
    if (/^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$/.test(host)) return /^\/chat\/[^/]+/.test(u.pathname);
    if (/^(www\.)?(chatgpt\.com|chat\.openai\.com)$/.test(host)) {
      return /\/c\/[^/]+/.test(u.pathname) || /^\/g\/[^/]+\/c\/[^/]+/.test(u.pathname);
    }
    if (host === 'gemini.google.com') return /^\/app\/[^/]+/.test(u.pathname);
    if (host === 'chat.deepseek.com') return /^\/a\/chat\/s\/[^/]+/.test(u.pathname);
    if (/^(www\.)?doubao\.com$/.test(host)) return /^\/chat\/[^/]+/.test(u.pathname);
    if (host === 'yuanbao.tencent.com') return /^\/chat\/[^/]+/.test(u.pathname);
    return false;
  } catch {
    return false;
  }
};

const platformOf = (value) => {
  try {
    const host = new URL(value).hostname;
    if (/^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$/.test(host)) return 'kimi';
    if (/^(www\.)?(chatgpt\.com|chat\.openai\.com)$/.test(host)) return 'chatgpt';
    if (host === 'gemini.google.com') return 'gemini';
    if (host === 'chat.deepseek.com') return 'deepseek';
    if (/^(www\.)?doubao\.com$/.test(host)) return 'doubao';
    if (host === 'yuanbao.tencent.com') return 'yuanbao';
  } catch {
    /* ignore */
  }
  return null;
};

const errorCode = (e) => {
  const text = `${e?.name || ''} ${e?.message || e || ''}`;
  if (/quota/i.test(text)) return 'quota';
  if (/context invalidated|receiving end|extension context/i.test(text)) return 'stale';
  if (/cannot access|permission|not allowed|Missing host/i.test(text)) return 'permission';
  if (['empty', 'tooLarge', 'unsupported', 'stale'].includes(e?.message)) return e.message;
  return 'failed';
};

async function disarmPersistentScripts() {
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [scriptId] });
  } catch {
    /* ignore */
  }
}

/** Strip leftover Lookon hosts that cover / break chat SPAs. */
async function scrubChatHosts() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: CHAT_TAB_URLS });
  } catch {
    return;
  }
  await Promise.allSettled(
    tabs
      .filter((t) => t?.id != null)
      .map((t) =>
        chrome.scripting.executeScript({
          target: { tabId: t.id },
          func: () => {
            // Doubao/DeepSeek/Yuanbao keep the draggable page-fab — never scrub it here
            // (and never leave __lookonPageFab=true with a missing host).
            const fragile =
              /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$|^(www\.)?(chatgpt\.com|chat\.openai\.com)$|^gemini\.google\.com$/.test(
                location.hostname,
              );
            const sels = [
              '.lookon-saved-host',
              '[data-lookon-saved]',
              '#lookon-selection-bar-host',
              '#lookon-shot-region-host',
            ];
            if (fragile) sels.push('#lookon-page-fab-host');
            document.querySelectorAll(sels.join(',')).forEach((n) => {
              try {
                if (n.id === 'lookon-page-fab-host') globalThis.__lookonPageFab = false;
                n.remove();
              } catch {
                /* ignore */
              }
            });
          },
        }),
      ),
  );
}

/** Tear down page hosts without clearing the user enable flag. */
async function scrubSavedRuntime() {
  await disarmPersistentScripts();
  const tabs = await chrome.tabs.query({}).catch(() => []);
  await Promise.allSettled(
    (tabs || [])
      .filter((t) => chatHost(t.url))
      .map((t) => chrome.tabs.sendMessage(t.id, { type: 'saved:disable' })),
  );
  await scrubChatHosts().catch(() => {});
}

/** Explicit user/disable path — turns the feature off. */
async function forceDisableSaved() {
  await chrome.storage.local.set({ [ENABLED_KEY]: false }).catch(() => {});
  await scrubSavedRuntime();
}

/** Always-on CSS only — fixes ChatGPT washed text; no hosts / no JS on the page. */
async function registerChatgptContrast() {
  if (!chrome.scripting?.registerContentScripts) return;
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [CONTRAST_SCRIPT_ID] }).catch(() => {});
    await chrome.scripting.registerContentScripts([
      {
        id: CONTRAST_SCRIPT_ID,
        matches: [
          'https://chatgpt.com/*',
          'https://*.chatgpt.com/*',
          'https://chat.openai.com/*',
          'https://*.chat.openai.com/*',
        ],
        css: ['chatgpt-contrast.css'],
        runAt: 'document_start',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
}

async function paintChatgptContrast(tabId) {
  if (tabId == null || !chrome.scripting?.insertCSS) return;
  // remove first — repeated insertCSS stacks copies; old html:not(.dark) rules
  // forced black ink onto ChatGPT dark canvas.
  try {
    await chrome.scripting.removeCSS({
      target: { tabId },
      files: ['chatgpt-contrast.css'],
    });
  } catch {
    /* ignore */
  }
  try {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ['chatgpt-contrast.css'],
    });
  } catch {
    /* ignore */
  }
}

/** SW wake: scrub strays, keep enable, auto-inject on open chat routes. */
async function bootSaved() {
  await disarmPersistentScripts();
  await scrubChatHosts().catch(() => {});
  await registerChatgptContrast().catch(() => {});
  await ensureDefaultEnabled();
  const tabs = await chrome.tabs.query({ url: CHAT_TAB_URLS }).catch(() => []);
  for (const tab of tabs || []) {
    if (tab?.id == null) continue;
    if (/chatgpt\.com|chat\.openai\.com/i.test(String(tab.url || ''))) {
      await paintChatgptContrast(tab.id);
    }
  }
  if (!(await isSavedEnabled())) return;
  for (const tab of tabs || []) {
    if (tab?.id == null) continue;
    if (chatPage(tab.url)) {
      await inject(tab.id).catch(() => {});
      await pingEnable(tab.id);
      continue;
    }
    // Host home: install SPA watcher so entering /chat shows the right rail.
    if (chatHost(tab.url)) {
      await inject(tab.id, { hostOk: true }).catch(() => {});
    }
  }
}

bootSaved();
chrome.runtime.onInstalled.addListener(() => {
  // Scrub leftover hosts that white-screen chat SPAs — do NOT wipe enable
  // (that blocked Voyager-like auto timeline after every reload/update).
  scrubSavedRuntime()
    .then(() => ensureDefaultEnabled())
    .then(() => bootSaved())
    .catch(() => {});
});

async function inject(tabId, { hostOk = false } = {}) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!chatPage(tab?.url) && !(hostOk && chatHost(tab?.url))) return;
  } catch {
    return;
  }
  // Idempotent: re-running page IIFE stacks intervals/listeners and can upset SPA themes.
  let ready = false;
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => !!globalThis.__lookonSavedPage,
    });
    ready = !!result;
  } catch {
    ready = false;
  }
  if (!ready) {
    await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
  }
}

async function pingEnable(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'saved:enable' });
  } catch {
    /* ignore */
  }
}

const injectSoon = Object.create(null);
async function scheduleInject(tabId) {
  if (tabId == null) return;
  clearTimeout(injectSoon[tabId]);
  injectSoon[tabId] = setTimeout(async () => {
    delete injectSoon[tabId];
    try {
      if (!(await isSavedEnabled())) return;
      const tab = await chrome.tabs.get(tabId);
      if (!chatPage(tab?.url)) {
        if (chatHost(tab?.url)) {
          // Keep the page script on Kimi/ChatGPT home so SPA → /chat recovers the rail.
          await inject(tabId, { hostOk: true }).catch(() => {});
          chrome.tabs.sendMessage(tabId, { type: 'saved:disable' }).catch(() => {});
        }
        return;
      }
      await inject(tabId);
      await new Promise((r) => setTimeout(r, 600));
      await pingEnable(tabId);
    } catch {
      /* ignore */
    }
  }, 400);
}

// Enter / SPA-switch ChatGPT·Kimi·Gemini chat routes → auto expand FAB when enabled.
// Contrast CSS is registered once at document_start — do not re-insertCSS on every
// SPA nav (that stacked outdated rules and broke dark mode ink).
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'complete' || info.url) scheduleInject(tabId);
});

async function chatTab() {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (active?.id && chatPage(active.url)) return active;
  if (active?.id && chatHost(active.url)) return active;
  const tabs = await chrome.tabs.query({});
  const found = tabs.find((t) => chatPage(t.url)) || tabs.find((t) => chatHost(t.url));
  if (found?.id) return found;
  throw Error('unsupported');
}

async function activeFallback() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw Error('unsupported');
  return tab;
}

async function returnTo(record) {
  if (!record) throw Error('empty');
  const want = LookonSavedCore.canonicalUrl(record.url);
  const tabs = await chrome.tabs.query({});
  let tab = tabs.find((t) => {
    try {
      return LookonSavedCore.canonicalUrl(t.url) === want;
    } catch {
      return false;
    }
  });
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  // Same AI host, different thread: navigate current tab (smoother than spawning another).
  if (
    !tab &&
    active?.id != null &&
    chatHost(active.url) &&
    chatHost(record.url) &&
    platformOf(active.url) === platformOf(record.url)
  ) {
    await chrome.tabs.update(active.id, { url: record.url, active: true });
    tab = active;
  } else if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    tab = await chrome.tabs.create({ url: record.url });
  }
  for (let attempt = 0; attempt < 16; attempt++) {
    const current = await chrome.tabs.get(tab.id);
    if (current.status === 'complete' && chatPage(current.url)) break;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  try {
    await chrome.storage.local.set({ [ENABLED_KEY]: true });
    await inject(tab.id);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await pingEnable(tab.id);
    return await chrome.tabs.sendMessage(tab.id, { type: 'saved:locate', record });
  } catch {
    return { status: 'permission' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg?.type?.startsWith('saved:')) return;
  const panel = panelSender(sender);
  const tabUrl = sender.tab?.url || sender.url || '';
  const page =
    sender.id === chrome.runtime.id &&
    !!sender.tab?.id &&
    (sender.frameId == null || sender.frameId === 0) &&
    chatHost(tabUrl);
  if (
    !panel &&
    !(page && ['saved:save', 'saved:saveBatch', 'saved:view'].includes(msg.type))
  ) {
    reply({ ok: false, error: 'permission' });
    return true;
  }
  (async () => {
    if (msg.type === 'saved:save') {
      const raw = { ...(msg.record || {}) };
      if (page) {
        raw.url = tabUrl || raw.url;
        raw.platform = platformOf(tabUrl) || raw.platform || 'kimi';
        // Join the conversation folder created by 全部收藏 when present.
        if (!raw.folderId) {
          const folders = await listFolders();
          const hit = folders.find((f) => LookonSavedCore.sameChatUrl(f.sourceUrl, tabUrl));
          if (hit) raw.folderId = hit.id;
        }
      }
      const out = await saveRecord(raw);
      await writeMirror().catch(() => {});
      return {
        duplicate: !!out.duplicate,
        id: out.record?.id || null,
        folderId: out.record?.folderId || null,
        record: page ? { id: out.record?.id, platform: out.record?.platform } : out.record,
      };
    }
    if (msg.type === 'saved:saveBatch') {
      let folderId = msg.folderId || null;
      let folder = null;
      const sourceUrl = page ? tabUrl : msg.sourceUrl || null;
      if (msg.createFolder) {
        const folders = await listFolders();
        folder =
          (sourceUrl && folders.find((f) => LookonSavedCore.sameChatUrl(f.sourceUrl, sourceUrl))) ||
          null;
        if (!folder) {
          const title = LookonSavedCore.batchFolderTitle(
            msg.folderTitle || (page ? sender.tab?.title : '') || '',
          );
          folder = await createFolder({ title, sourceUrl });
        }
        folderId = folder.id;
      }
      const list = Array.isArray(msg.records) ? msg.records : [];
      const prepared = list.map((raw) => {
        const row = { ...(raw || {}) };
        if (page) {
          row.url = tabUrl || row.url;
          row.platform = platformOf(tabUrl) || row.platform || 'kimi';
        }
        return row;
      });
      const out = await saveBatch(prepared, { folderId });
      await writeMirror().catch(() => {});
      return { ...out, folder, folderId };
    }
    if (msg.type === 'saved:list') {
      const [records, folders] = await Promise.all([listRecords(), listFolders()]);
      return { records, folders };
    }
    if (msg.type === 'saved:listFolders') return { folders: await listFolders() };
    if (msg.type === 'saved:createFolder') {
      const folder = await createFolder(msg.folder || msg);
      await writeMirror().catch(() => {});
      return { folder };
    }
    if (msg.type === 'saved:renameFolder') {
      const folder = await renameFolder(msg.id, msg.title);
      await touchChanged().catch(() => {});
      return { folder };
    }
    if (msg.type === 'saved:deleteFolder') {
      await deleteFolder(msg.id);
      await touchChanged().catch(() => {});
      return {};
    }
    if (msg.type === 'saved:moveRecords') {
      const out = await moveRecords({
        ids: msg.ids,
        folderId: msg.folderId ?? null,
        copy: !!msg.copy,
      });
      await writeMirror().catch(() => {});
      return out;
    }
    if (msg.type === 'saved:delete') {
      await deleteRecord(msg.id);
      await touchChanged().catch(() => {});
      return {};
    }
    if (msg.type === 'saved:import') {
      const parsed = LookonSavedCore.parseImportBundle(msg.bundle ?? msg);
      const rows = Array.isArray(parsed) ? parsed : parsed.records;
      const folders = Array.isArray(parsed) ? [] : parsed.folders;
      const out = await importRecords(rows, { folders });
      await writeMirror().catch(() => {});
      return out;
    }
    if (msg.type === 'saved:mirrorStatus') {
      const data = await chrome.storage.local.get(MIRROR_KEY);
      const mirror = data[MIRROR_KEY];
      const n = Array.isArray(mirror?.records) ? mirror.records.length : 0;
      return { count: n, at: mirror?.at || 0 };
    }
    if (msg.type === 'saved:restoreMirror') {
      const data = await chrome.storage.local.get(MIRROR_KEY);
      const rows = data[MIRROR_KEY]?.records;
      if (!Array.isArray(rows) || !rows.length) throw Error('empty');
      const folders = data[MIRROR_KEY]?.folders || [];
      const out = await importRecords(rows, { folders });
      await writeMirror().catch(() => {});
      return out;
    }
    if (msg.type === 'saved:return') return returnTo(await getRecord(msg.id));
    if (msg.type === 'saved:view') {
      await chrome.storage.local.set({ lookon_saved_view: { id: msg.id, at: Date.now() } });
      return {};
    }
    if (msg.type === 'saved:status') {
      const data = await chrome.storage.local.get([ENABLED_KEY, MIRROR_KEY]);
      const n = Array.isArray(data[MIRROR_KEY]?.records) ? data[MIRROR_KEY].records.length : 0;
      return {
        enabled: data[ENABLED_KEY] !== false,
        mirrorCount: n,
        mirrorAt: data[MIRROR_KEY]?.at || 0,
      };
    }
    if (msg.type === 'saved:enable') {
      await disarmPersistentScripts();
      const tab = await chatTab();
      if (!chatPage(tab.url)) throw Error('unsupported');
      await chrome.storage.local.set({ [ENABLED_KEY]: true });
      await inject(tab.id);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await pingEnable(tab.id);
      return { enabled: true, platform: platformOf(tab.url) };
    }
    if (msg.type === 'saved:disable') {
      await forceDisableSaved();
      const tabs = await chrome.tabs.query({});
      await Promise.allSettled(
        tabs
          .filter((t) => chatHost(t.url))
          .map((t) => chrome.tabs.sendMessage(t.id, { type: 'saved:disable' })),
      );
      return { enabled: false };
    }
    if (msg.type === 'saved:selection') {
      const tab = await activeFallback();
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const element = document.activeElement;
          if (element?.matches('input,textarea,[contenteditable="true"]')) return null;
          const selection = getSelection();
          if (!selection?.rangeCount || !selection.toString().trim()) return null;
          const answer = selection.toString();
          const parent = selection.anchorNode?.parentElement;
          if (parent?.closest('input,textarea,[contenteditable="true"]')) return null;
          const surrounding = parent?.innerText || '';
          const start = surrounding.indexOf(answer);
          return {
            answer,
            url: location.href,
            title: document.title,
            platform: 'selection',
            completeness: 'possibly-incomplete',
            locator: {
              before: start >= 0 ? surrounding.slice(Math.max(0, start - 240), start) : null,
              after:
                start >= 0
                  ? surrounding.slice(start + answer.length, start + answer.length + 240)
                  : null,
            },
          };
        },
      });
      if (!result) throw Error('empty');
      const out = await saveRecord(result);
      await writeMirror().catch(() => {});
      return out;
    }
    throw Error('unsupported');
  })()
    .then((out) => reply({ ok: true, ...out }))
    .catch((e) => reply({ ok: false, error: errorCode(e) }));
  if (msg.type === 'saved:view' && page) chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
  return true;
});
