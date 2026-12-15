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
import {
  memoryUpsert,
  upsertConversation,
  listConversations,
  listMessages,
  getConversation,
  searchMemory,
  deleteConversation,
  clearConversationMessages,
  clearAllMemory,
  exportMemoryBundle,
  patchMemoryMessage,
  summarizeMemoryStats,
  ensureMemoryIndex,
  getQualityStats,
} from './saved-memory-store.js';
import { claudeApiToPayload, filterSummariesNeedingFetch } from './saved-claude-api.js';
import {
  GEMINI_RPC,
  accountKeyFromPage,
  assertBodyIntegrity,
  filterGeminiNeedingFetch,
  geminiImportedUpdatedAtMap,
  computeGeminiRateCoolMs,
  geminiImportWakeDelayMs,
  geminiRpcToPayload,
  isGeminiHardStopPause,
  normalizeGeminiExternalId,
  parseBatchExecute,
  parseGeminiConversationPage,
  parseGeminiListPage,
  parseGeminiTurns,
  shouldFetchGeminiBodiesAfterList,
  toGeminiRpcCid,
} from './saved-gemini-api.js';
import './saved-core.js';
import './saved-import-codex.js';
import './saved-import-workbuddy.js';
import './saved-import-dsh.js';
import './saved-import-minimax.js';
import './saved-import-claude.js';
import './saved-import-cursor.js';
import './saved-import-codebuddy.js';
import './saved-import-qwen.js';

// Paths are relative to the extension root (manifest), not this module.
const FILES = [
  'src/saved/saved-core.js',
  'src/saved/saved-i18n.js',
  'src/shared/md-lite.js',
  'src/saved/content-fidelity.js',
  'src/saved/dom-to-md.js',
  'src/saved/saved-kimi.js',
  'src/saved/saved-chatgpt.js',
  'src/saved/saved-gemini.js',
  'src/saved/saved-cn-chats.js',
  'src/saved/saved-web-extra.js',
  'src/saved/saved-timeline-nav.js',
  'src/saved/saved-page.js',
];
const scriptId = 'lookon-saved-kimi';
const CONTRAST_SCRIPT_ID = 'lookon-chatgpt-contrast';
const ENABLED_KEY = 'lookon_saved_enabled';
/** One-shot: Voyager-like default ON (older builds force-disabled on every update). */
const DEFAULT_ON_KEY = 'lookon_saved_default_on_v1';
const MIRROR_KEY = 'lookon_saved_mirror';
const CHANGED_KEY = 'lookon_saved_changed';
/** Slim conversation list for cache-first 收藏 open (no messages). */
const MEMORY_MIRROR_KEY = 'lookon_memory_list_mirror';
/** Web DOM memory auto-ingest. Always on (no user toggle); bookmarks unaffected. */
const AUTO_WEB_KEY = 'lookon_memory_auto_web';
const MEMORY_AGENT_FILTER_KEY = 'lookon_memory_agent_filter';
const MEMORY_OPEN_MANAGE_KEY = 'lookon_memory_open_manage';
let memoryMirrorTimer = 0;

function isAutoWebMemoryEnabled() {
  return true;
}

/** Clear any legacy off preference so content scripts stay always-on. */
async function ensureAutoWebMemoryOn() {
  await chrome.storage.local.set({ [AUTO_WEB_KEY]: true }).catch(() => {});
}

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
  /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$|^(www\.)?(chatgpt\.com|chat\.openai\.com)$|^gemini\.google\.com$|^chat\.deepseek\.com$|^(www\.)?doubao\.com$|^yuanbao\.tencent\.com$|^(www\.)?workbuddy\.(ai|cn)$|^(www\.)?agent\.minimax\.(io|cn)$|^(www\.)?agent\.minimaxi\.com$|^(www\.)?chat\.minimax(i)?\.(io|com|cn)$|^(www\.)?claude\.ai$|^(www\.)?chat\.qwen\.ai$|^(www\.)?perplexity\.ai$|^(localhost|127\.0\.0\.1)$/;
const CHAT_TAB_URLS = [
  'https://kimi.com/*',
  'https://*.kimi.com/*',
  'https://kimi.moonshot.cn/*',
  'https://chatgpt.com/*',
  'https://*.chatgpt.com/*',
  'https://chat.openai.com/*',
  'https://*.chat.openai.com/*',
  'https://gemini.google.com/*',
  'https://chat.deepseek.com/*',
  'https://doubao.com/*',
  'https://*.doubao.com/*',
  'https://yuanbao.tencent.com/*',
  'https://workbuddy.ai/*',
  'https://*.workbuddy.ai/*',
  'https://workbuddy.cn/*',
  'https://*.workbuddy.cn/*',
  'https://agent.minimax.io/*',
  'https://*.agent.minimax.io/*',
  'https://agent.minimax.cn/*',
  'https://*.agent.minimax.cn/*',
  'https://agent.minimaxi.com/*',
  'https://*.agent.minimaxi.com/*',
  'https://chat.minimax.io/*',
  'https://chat.minimaxi.com/*',
  'https://claude.ai/*',
  'https://*.claude.ai/*',
  'https://chat.qwen.ai/*',
  'https://*.chat.qwen.ai/*',
  'https://perplexity.ai/*',
  'https://*.perplexity.ai/*',
  'http://127.0.0.1:3080/*',
  'http://localhost:3080/*',
];

async function touchChanged() {
  await chrome.storage.local.set({ [CHANGED_KEY]: Date.now() });
}

async function touchMemoryChanged() {
  await touchChanged();
  scheduleMemoryMirror();
}

/** Debounced slim list for panel cache-first open (avoids thrash during streaming upserts). */
function scheduleMemoryMirror() {
  clearTimeout(memoryMirrorTimer);
  memoryMirrorTimer = setTimeout(() => {
    writeMemoryMirror().catch(() => {});
  }, 900);
}

async function writeMemoryMirror() {
  const conversations = await listConversations({});
  const slim = (conversations || []).map((c) => ({
    id: c.id,
    source: c.source,
    platform: c.platform,
    externalId: c.externalId,
    title: c.title,
    sourceUrl: c.sourceUrl || null,
    updatedAt: c.updatedAt || 0,
    messageCount: c.messageCount ?? 0,
    dedupeKey: c.dedupeKey,
  }));
  await chrome.storage.local.set({
    [MEMORY_MIRROR_KEY]: { at: Date.now(), conversations: slim },
  });
}

/** Keep recovery mirror small — full answer bodies blow chrome.storage quota. */
function slimMirrorRecord(r) {
  if (!r || typeof r !== 'object') return r;
  return {
    id: r.id,
    schemaVersion: r.schemaVersion,
    kind: r.kind,
    platform: r.platform,
    url: r.url || '',
    title: String(r.title || '').slice(0, 200),
    conversationId: r.conversationId || null,
    messageId: r.messageId || null,
    role: r.role === 'user' || r.role === 'assistant' ? r.role : null,
    question: String(r.question || '').slice(0, 500),
    answer: String(r.answer || '').slice(0, 280),
    questionStatus: r.questionStatus || null,
    savedAt: r.savedAt || 0,
    folderId: r.folderId || null,
    locator: {
      quote: String(r.locator?.quote || r.answer || '').slice(0, 240),
      before: String(r.locator?.before || '').slice(0, 120) || null,
      after: String(r.locator?.after || '').slice(0, 120) || null,
      order: Number.isInteger(r.locator?.order) ? r.locator.order : null,
    },
    dims: r.dims || null,
    contentHash: r.contentHash || null,
    completeness: r.completeness || null,
    attachments: r.attachments || null,
    dedupe: r.dedupe,
  };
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
      records: (records || []).map(slimMirrorRecord),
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
      // /c/<id>, GPT store chats /g/.../c/<id>, and Dots threads /dots/<token>.
      return (
        /\/c\/[^/]+/.test(u.pathname) ||
        /^\/g\/[^/]+\/c\/[^/]+/.test(u.pathname) ||
        /^\/dots\/[^/]+/.test(u.pathname)
      );
    }
    // /app home shell + /app/<conversationId> — users start chats on /app.
    if (host === 'gemini.google.com') return /^\/app(\/|$)/.test(u.pathname);
    if (host === 'chat.deepseek.com') return /^\/a\/chat\/s\/[^/]+/.test(u.pathname);
    if (/^(www\.)?doubao\.com$/.test(host)) return /^\/chat\/[^/]+/.test(u.pathname);
    if (host === 'yuanbao.tencent.com') return /^\/chat\/[^/]+/.test(u.pathname);
    if (/^(www\.)?workbuddy\.(ai|cn)$/.test(host)) {
      return /^\/app(\/|$)/.test(u.pathname) || /^\/chat(\/|$)/.test(u.pathname);
    }
    if (
      /^(www\.)?agent\.minimax\.(io|cn)$/.test(host) ||
      /^(www\.)?agent\.minimaxi\.com$/.test(host) ||
      /^(www\.)?chat\.minimax(i)?\.(io|com|cn)$/.test(host)
    ) {
      // Mavis: /mavis?id=… · share · legacy chat shells.
      if (/^\/mavis(\/|$)/.test(u.pathname) || /^\/share(\/|$)/.test(u.pathname)) return true;
      if (u.searchParams.get('id') || u.searchParams.get('chatID') || u.searchParams.get('chatId')) {
        return true;
      }
      if (/legacy-chat|\/chat|\/task|\/session/i.test(u.pathname)) return true;
      return u.pathname === '/' || u.pathname === '';
    }
    if (/^(www\.)?claude\.ai$/.test(host)) return /^\/chat\/[^/]+/.test(u.pathname);
    if (/^(www\.)?chat\.qwen\.ai$/.test(host)) return /^\/c\/[^/]+/.test(u.pathname);
    if (/^(www\.)?perplexity\.ai$/.test(host)) {
      // Thread pages + /search/new + /session/*; home shell for SPA watcher.
      if (/^\/(?:search|chat|library|page|thread|session)(\/|$)/.test(u.pathname)) return true;
      return u.pathname === '/' || u.pathname === '';
    }
    if ((host === '127.0.0.1' || host === 'localhost') && u.port === '3080') {
      // DSH local app route shape is not stable across versions.
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

const platformOf = globalThis.LookonSavedCore.platformFromUrl;

/** Conversation id from chat URL — mirrors page adapters. */
const externalIdOf = (value, platform) => {
  try {
    const u = new URL(value);
    const p = platform || platformOf(value);
    if (p === 'chatgpt') {
      const fromC =
        u.pathname.match(/\/c\/([^/]+)/)?.[1] ||
        u.pathname.match(/\/g\/[^/]+\/c\/([^/]+)/)?.[1] ||
        null;
      if (fromC) return fromC;
      const dots = u.pathname.match(/^\/dots\/([^/]+)/)?.[1] || null;
      if (!dots) return null;
      // Dots tokens look like <64hex>~<32hex>; the 32-hex side is usually the convo UUID.
      try {
        const raw = decodeURIComponent(dots);
        const right = raw.includes('~') ? raw.slice(raw.indexOf('~') + 1) : raw;
        const h = String(right || '')
          .replace(/-/g, '')
          .toLowerCase();
        if (/^[0-9a-f]{32}$/.test(h)) {
          return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
        }
      } catch {
        /* ignore */
      }
      return dots;
    }
    if (p === 'kimi' || p === 'doubao' || p === 'yuanbao') {
      return u.pathname.match(/^\/chat\/([^/]+)/)?.[1] || null;
    }
    if (p === 'deepseek') {
      return u.pathname.match(/^\/a\/chat\/s\/([^/]+)/)?.[1] || null;
    }
    if (p === 'gemini') {
      return u.pathname.match(/^\/app\/([^/]+)/)?.[1] || null;
    }
    if (p === 'workbuddy') {
      const explicit =
        u.pathname.match(/^\/app\/(?:chat|conversation)\/([^/?#]+)/)?.[1] ||
        u.pathname.match(/^\/chat\/([^/?#]+)/)?.[1] ||
        null;
      if (explicit && !/^(new|home|index)$/i.test(explicit)) return explicit;
      const loose = u.pathname.match(/^\/app\/([^/?#]+)/)?.[1] || null;
      if (
        loose &&
        !/^(app|chat|conversation|login|settings|docs|home|projects|share|workspace)$/i.test(
          loose,
        )
      ) {
        return loose;
      }
      return (
        u.searchParams.get('conversationId') ||
        u.searchParams.get('conversation_id') ||
        u.searchParams.get('cid') ||
        u.searchParams.get('id') ||
        null
      );
    }
    if (p === 'minimax') {
      const id = String(u.searchParams.get('id') || '').trim();
      if (id && id.length >= 4) return id;
      return (
        u.searchParams.get('chatID') ||
        u.searchParams.get('chatId') ||
        u.searchParams.get('chat_id') ||
        u.searchParams.get('sessionId') ||
        u.pathname.match(/\/(?:chat|session|task|c|share)\/([^/?#]+)/)?.[1] ||
        null
      );
    }
    if (p === 'perplexity') {
      const slug = u.pathname.match(
        /^\/(?:search|chat|library|page|thread|session)\/([^/?#]+)/,
      )?.[1];
      if (slug && !/^(new|home|index)$/i.test(slug)) {
        try {
          return decodeURIComponent(slug);
        } catch {
          return slug;
        }
      }
      return null;
    }
    if (p === 'dsh') {
      return (
        u.searchParams.get('session') ||
        u.searchParams.get('sessionId') ||
        u.searchParams.get('conversationId') ||
        u.searchParams.get('chatId') ||
        u.searchParams.get('id') ||
        u.pathname.match(/\/(?:chat|conversation|session|c)\/([^/?#]+)/)?.[1] ||
        null
      );
    }
    if (p === 'claude') {
      const id = u.pathname.match(/^\/chat\/([^/?#]+)/)?.[1] || null;
      if (id && !/^(new|home|index)$/i.test(id)) return id;
      return null;
    }
    if (p === 'qwen') {
      const id = u.pathname.match(/^\/c\/([^/?#]+)/)?.[1] || null;
      if (id && !/^(new|home|index)$/i.test(id)) return id;
      return null;
    }
  } catch {
    /* ignore */
  }
  return null;
};

/** Web DOM auto-ingest targets for 会话 (memory). Must match MEMORY_AUTO_PLATFORMS. */
const PAGE_MEMORY_PLATFORMS = new Set([
  'chatgpt',
  'kimi',
  'deepseek',
  'dsh',
  'gemini',
  'doubao',
  'yuanbao',
  'workbuddy',
  'minimax',
  'claude',
  'qwen',
  'perplexity',
]);

/** Product family → web platforms (local jsonl ids like codex/dsh excluded). */
const FAMILY_WEB_PLATFORMS = {
  chatgpt: ['chatgpt'],
  workbuddy: ['workbuddy'],
  minimax: ['minimax'],
  kimi: ['kimi'],
  deepseek: ['deepseek'],
  gemini: ['gemini'],
  doubao: ['doubao'],
  yuanbao: ['yuanbao'],
  perplexity: ['perplexity'],
  dsh: ['dsh'],
  claude: ['claude'],
  qwen: ['qwen'],
};

/** Platforms whose connected local folder is the source of truth (skip auto web DOM).
 * Keep in sync with LOCAL_TRUTH_TYPES in saved-panel.js (includes marvis/opencode). */
const LOCAL_TRUTH_PLATFORMS = new Set(['workbuddy', 'minimax', 'dsh', 'marvis', 'opencode', 'orca']);
const MEMORY_SOURCES_KEY = 'lookon_memory_sources_v1';
/** Map web platform → local source type that owns localTruth. */
const LOCAL_TRUTH_SOURCE_TYPE = {
  workbuddy: 'workbuddy',
  minimax: 'minimax',
  dsh: 'dsh',
  marvis: 'marvis',
  opencode: 'opencode',
  orca: 'orca',
};

async function isLocalTruthPlatformConnected(platform) {
  const p = String(platform || '');
  if (!LOCAL_TRUTH_PLATFORMS.has(p)) return false;
  const type = LOCAL_TRUTH_SOURCE_TYPE[p];
  if (!type) return false;
  try {
    const data = await chrome.storage.local.get(MEMORY_SOURCES_KEY);
    const list = data?.[MEMORY_SOURCES_KEY];
    if (!Array.isArray(list)) return false;
    return list.some(
      (s) => s?.type === type && (s.displayName || s.status === 'connected' || s.status === 'need_auth'),
    );
  } catch {
    return false;
  }
}

/**
 * Ask open chat tabs to push their DOM into 会话.
 * @param {{ family?: string, platforms?: string[] }} opts
 */
async function syncWebMemoryTabs({ family = '', platforms = null } = {}) {
  let want = null;
  if (Array.isArray(platforms) && platforms.length) {
    want = new Set(platforms.filter((p) => PAGE_MEMORY_PLATFORMS.has(p)));
  } else if (family && FAMILY_WEB_PLATFORMS[family]) {
    want = new Set(FAMILY_WEB_PLATFORMS[family]);
  }
  const tabs = await chrome.tabs.query({ url: CHAT_TAB_URLS }).catch(() => []);
  let synced = 0;
  let tried = 0;
  for (const tab of tabs || []) {
    if (!tab?.id || !chatHost(tab.url)) continue;
    const plat = platformOf(tab.url);
    if (!plat || !PAGE_MEMORY_PLATFORMS.has(plat)) continue;
    if (want && !want.has(plat)) continue;
    // Sync-all / family sync: respect localTruth (same as auto-ingest).
    if (await isLocalTruthPlatformConnected(plat)) continue;
    tried += 1;
    try {
      if (chatPage(tab.url)) {
        await inject(tab.id);
        await pingEnable(tab.id);
      } else {
        await inject(tab.id, { hostOk: true });
        await pingEnable(tab.id);
      }
      const out = await chrome.tabs.sendMessage(tab.id, { type: 'saved:memoryForceSnapshot' });
      if (out?.ok) synced += 1;
    } catch {
      /* tab may lack content script / not a chat route */
    }
  }
  return { synced, tried };
}

const CLAUDE_API_META_KEY = 'lookon_claude_api_sync_meta_v1';
const CLAUDE_API_PAGE = 30;
const CLAUDE_API_CONCURRENCY = 3;

async function loadClaudeApiMeta() {
  try {
    const data = await chrome.storage.local.get(CLAUDE_API_META_KEY);
    const raw = data?.[CLAUDE_API_META_KEY];
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

async function saveClaudeApiMeta(meta) {
  try {
    await chrome.storage.local.set({ [CLAUDE_API_META_KEY]: meta || {} });
  } catch {
    /* ignore */
  }
}

/**
 * Find (or optionally open) a claude.ai tab — API uses same-origin cookies.
 * Quiet paths must pass createIfMissing:false so silence never pops a tab.
 */
async function ensureClaudeAiTab({ createIfMissing = true } = {}) {
  const tabs = await chrome.tabs
    .query({ url: ['https://claude.ai/*', 'https://*.claude.ai/*'] })
    .catch(() => []);
  let tab = (tabs || []).find((t) => t?.id != null) || null;
  if (!tab) {
    if (!createIfMissing) return null;
    tab = await chrome.tabs.create({ url: 'https://claude.ai/', active: false });
  }
  for (let i = 0; i < 40; i++) {
    const cur = await chrome.tabs.get(tab.id).catch(() => null);
    if (!cur) break;
    tab = cur;
    if (cur.status === 'complete') break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return tab;
}

async function runInClaudeTab(tabId, func, args = []) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    args,
    func,
  });
  return result;
}

/** Page MAIN: list orgs + paginated conversation summaries. */
async function claudeFetchSummariesInPage(tabId) {
  return runInClaudeTab(tabId, async (pageSize) => {
    const get = async (path) => {
      const res = await fetch(path, { credentials: 'include', headers: { accept: 'application/json' } });
      return { status: res.status, ok: res.ok, body: res.ok ? await res.json() : null };
    };
    const orgsRes = await get('/api/organizations');
    if (orgsRes.status === 401 || orgsRes.status === 403) {
      return { ok: false, error: 'not_logged_in' };
    }
    if (!orgsRes.ok) return { ok: false, error: `orgs_${orgsRes.status}` };
    const orgs = Array.isArray(orgsRes.body) ? orgsRes.body : [];
    const chatOrg =
      orgs.find((o) => Array.isArray(o?.capabilities) && o.capabilities.includes('chat') && o?.uuid) ||
      orgs.find((o) => o?.uuid) ||
      null;
    if (!chatOrg?.uuid) return { ok: false, error: 'no_org' };
    const summaries = [];
    let offset = 0;
    for (let page = 0; page < 200; page++) {
      const url =
        `/api/organizations/${encodeURIComponent(chatOrg.uuid)}/chat_conversations` +
        `?limit=${pageSize}&offset=${offset}`;
      const listRes = await get(url);
      if (listRes.status === 401 || listRes.status === 403) {
        return { ok: false, error: 'not_logged_in' };
      }
      if (!listRes.ok) return { ok: false, error: `list_${listRes.status}`, orgId: chatOrg.uuid, summaries };
      const batch = Array.isArray(listRes.body)
        ? listRes.body
        : Array.isArray(listRes.body?.data)
          ? listRes.body.data
          : Array.isArray(listRes.body?.chat_conversations)
            ? listRes.body.chat_conversations
            : [];
      summaries.push(...batch);
      if (batch.length < pageSize) break;
      offset += batch.length;
    }
    return { ok: true, orgId: chatOrg.uuid, summaries };
  }, [CLAUDE_API_PAGE]);
}

/** Page MAIN: fetch one conversation detail. */
async function claudeFetchDetailInPage(tabId, orgId, conversationId) {
  return runInClaudeTab(
    tabId,
    async (org, id) => {
      const url =
        `/api/organizations/${encodeURIComponent(org)}/chat_conversations/${encodeURIComponent(id)}` +
        `?tree=True&rendering_mode=messages&render_all_tools=true`;
      const res = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
      if (res.status === 401 || res.status === 403) return { ok: false, error: 'not_logged_in' };
      if (!res.ok) return { ok: false, error: `detail_${res.status}` };
      return { ok: true, detail: await res.json() };
    },
    [orgId, conversationId],
  );
}

/**
 * Miyo-style: pull Claude.ai history via session cookies into 会话.
 * @param {{ quiet?: boolean }} [opts] quiet=true never opens a Claude tab.
 * @returns {{ listed, fetched, added, updated, skipped, errors, sessions, partial?, noTab?, fallback? }}
 */
async function syncClaudeApiSessions({ quiet = false } = {}) {
  const stats = {
    listed: 0,
    fetched: 0,
    added: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    sessions: 0,
    partial: false,
  };
  const tab = await ensureClaudeAiTab({ createIfMissing: !quiet });
  if (!tab?.id) {
    // Quiet + no open Claude tab: record state only — never tabs.create.
    if (quiet) return { ...stats, ok: false, noTab: true, error: 'no_tab' };
    throw Error('permission');
  }

  const listed = await claudeFetchSummariesInPage(tab.id);
  if (!listed?.ok) {
    const err = listed?.error || 'failed';
    if (err === 'not_logged_in' || err === 'no_org') {
      return { ...stats, error: err, needLogin: err === 'not_logged_in' };
    }
    throw Error(err);
  }

  const orgId = listed.orgId;
  const summaries = Array.isArray(listed.summaries) ? listed.summaries : [];
  stats.listed = summaries.length;

  const meta = await loadClaudeApiMeta();
  const need = filterSummariesNeedingFetch(summaries, meta);
  stats.skipped = Math.max(0, summaries.length - need.length);

  // Stamp unchanged rows so meta stays warm even when we skip detail.
  for (const row of summaries) {
    const id = String(row?.uuid || '').trim();
    const at = String(row?.updated_at || '').trim();
    if (id && at && !need.some((n) => n.uuid === id)) meta[id] = at;
  }

  const queue = need.map((s) => String(s.uuid || '').trim()).filter(Boolean);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(CLAUDE_API_CONCURRENCY, Math.max(1, queue.length)) }, async () => {
    while (cursor < queue.length) {
      const i = cursor++;
      const id = queue[i];
      try {
        const hit = await claudeFetchDetailInPage(tab.id, orgId, id);
        if (!hit?.ok) {
          if (hit?.error === 'not_logged_in') throw Error('not_logged_in');
          stats.errors += 1;
          continue;
        }
        stats.fetched += 1;
        const payload = claudeApiToPayload(hit.detail);
        if (!payload) {
          stats.errors += 1;
          continue;
        }
        const out = await memoryUpsert({
          conversation: payload.conversation,
          messages: payload.messages,
          replaceMessages: true,
        });
        stats.sessions += 1;
        if (out?.created) stats.added += 1;
        else stats.updated += 1;
        const stamp = payload.remoteUpdatedAt || String(hit.detail?.updated_at || '').trim();
        if (stamp) meta[id] = stamp;
      } catch (e) {
        if (String(e?.message || e) === 'not_logged_in') throw e;
        if (/quota|QuotaExceeded/i.test(`${e?.name || ''} ${e?.message || e || ''}`)) {
          stats.quota = true;
          throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
        }
        stats.errors += 1;
      }
    }
  });

  try {
    await Promise.all(workers);
  } catch (e) {
    const code = String(e?.message || e);
    if (code === 'not_logged_in') {
      return { ...stats, error: 'not_logged_in', needLogin: true };
    }
    if (code === 'quota' || /QuotaExceeded/i.test(`${e?.name || ''} ${code}`)) {
      return { ...stats, ok: false, error: 'quota', quota: true };
    }
    throw e;
  }

  await saveClaudeApiMeta(meta);
  await touchMemoryChanged().catch(() => {});
  // Partial = real fetch/upsert failures among rows we attempted — not incremental skips.
  stats.partial = stats.errors > 0 && stats.sessions > 0;
  // Nothing to fetch (or every listed row already stamped) — success, not failure.
  stats.upToDate =
    stats.errors === 0 &&
    stats.sessions === 0 &&
    !stats.quota &&
    (stats.skipped > 0 || stats.listed === 0 || queue.length === 0);
  if (stats.quota && stats.sessions === 0) {
    return { ...stats, ok: false, error: 'quota' };
  }
  return stats;
}

/** Durable Gemini history RPC import — user starts once; SW alarms continue in background. */
const GEMINI_RPC_META_KEY = 'lookon_gemini_rpc_import_meta_v1';
const GEMINI_IMPORT_ALARM = 'lookon_gemini_rpc_import_wake';
const GEMINI_LIST_PAGE = 20;
const GEMINI_BODY_PAGE = 100;
// Tiny body batches + long gaps — Gemini bard_1096 kicks in if we hammer hNvQHb.
// After ~500 imports Google often needs 10–15 min quiet; 1–3 min cool is too short.
const GEMINI_BODY_BATCH = 1;
const GEMINI_BODY_BATCH_SLOW = 1;
const GEMINI_BODY_GAP_MS = 8_000;
const GEMINI_BODY_GAP_SLOW_MS = 15_000;
// Keep wakes short so the panel chip can refresh often (was 8 → long 0/0 stalls).
const GEMINI_LIST_PAGES_PER_WAKE = 2;
const GEMINI_LOCK_MS = 90_000;
const GEMINI_UNKNOWN_BUCKET = '__ephemeral__';
/** After bard_1096, refuse new body RPCs until this cool-down elapses.
 * gemini-exporter: wait 5–10+ min; zero-progress resumes need even longer. */
const GEMINI_RATE_COOL_BASE_MS = 180_000; // 3 min
const GEMINI_RATE_COOL_MAX_MS = 900_000; // 15 min
const GEMINI_ZERO_PROGRESS_FLOOR_MS = 600_000; // ≥10 min after resume→instant 1096
/** Stop autoRun after N wakes that hit 1096 with zero bodies — avoid endless 15m loops. */
const GEMINI_ZERO_PROGRESS_STOP = 3;
/** Gap between successful SW wakes when not rate-limited (panel may be closed). */
const GEMINI_WAKE_GAP_MS = 20_000;
const GEMINI_WAKE_BUSY_MS = 25_000;
const GEMINI_WAKE_NO_TAB_MS = 45_000;
/** Extra settle after a long cool before the first probe RPC. */
const GEMINI_POST_COOL_SETTLE_MS = 8_000;

async function loadGeminiRpcMeta() {
  try {
    const data = await chrome.storage.local.get(GEMINI_RPC_META_KEY);
    const raw = data?.[GEMINI_RPC_META_KEY];
    return raw && typeof raw === 'object' ? raw : { buckets: {} };
  } catch {
    return { buckets: {} };
  }
}

async function saveGeminiRpcMeta(meta) {
  try {
    await chrome.storage.local.set({ [GEMINI_RPC_META_KEY]: meta || { buckets: {} } });
  } catch {
    /* ignore */
  }
}

function geminiBucketKey(accountKey, ephemeral) {
  if (ephemeral || !accountKey) return GEMINI_UNKNOWN_BUCKET;
  return String(accountKey);
}

function emptyGeminiBucket(accountKey, ephemeral) {
  return {
    accountKey: accountKey || null,
    ephemeral: !!ephemeral,
    phase: 'idle',
    pauseReason: null,
    listCursor: null,
    listDone: false,
    discovered: {},
    imported: {},
    queue: [],
    retry: [],
    failed: {},
    discoveredCount: 0,
    importedCount: 0,
    retryCount: 0,
    /** Consecutive body rate-limit strikes (decay on success). */
    rateStrikes: 0,
    /** Wakes that hit 1096 with zero bodies imported — drives long cool floors. */
    zeroProgressStrikes: 0,
    /** Epoch ms — do not call body RPC before this. */
    coolUntil: 0,
    /** SW chrome.alarms keep draining queue after the panel closes. */
    autoRun: false,
    lock: null,
    updatedAt: Date.now(),
  };
}

function geminiBucketHasWork(bucket) {
  if (!bucket) return false;
  if (!bucket.listDone) return true;
  if ((bucket.queue || []).length > 0) return true;
  if ((bucket.retry || []).length > 0) return true;
  if (Object.keys(bucket.failed || {}).length > 0) return true;
  return false;
}

async function clearGeminiImportAlarm() {
  try {
    await chrome.alarms.clear(GEMINI_IMPORT_ALARM);
  } catch {
    /* ignore */
  }
}

async function scheduleGeminiImportWake(delayMs) {
  const ms = Math.max(
    5_000,
    Math.min(GEMINI_RATE_COOL_MAX_MS + 30_000, Number(delayMs) || GEMINI_WAKE_GAP_MS),
  );
  try {
    await chrome.alarms.clear(GEMINI_IMPORT_ALARM);
    await chrome.alarms.create(GEMINI_IMPORT_ALARM, { when: Date.now() + ms });
  } catch {
    /* ignore */
  }
}

/**
 * After one batch: keep autoRun armed via chrome.alarms so import survives
 * panel close / SW sleep. Hard stops and done clear the alarm.
 */
async function armGeminiImportAfterBatch(out = {}) {
  const root = await loadGeminiRpcMeta();
  const key =
    (out?.accountKey && String(out.accountKey)) ||
    root.activeAccountKey ||
    GEMINI_UNKNOWN_BUCKET;
  const bucket = root.buckets?.[key];
  if (!bucket?.autoRun) {
    await clearGeminiImportAlarm();
    return out;
  }

  const reason = out?.pauseReason || bucket.pauseReason || '';
  if (
    out?.needLogin ||
    out?.error === 'no_tokens' ||
    isGeminiHardStopPause(reason)
  ) {
    bucket.autoRun = false;
    bucket.updatedAt = Date.now();
    await saveGeminiRpcMeta(root);
    await clearGeminiImportAlarm();
    return out;
  }

  if (out?.phase === 'done') {
    bucket.autoRun = false;
    bucket.phase = 'done';
    bucket.updatedAt = Date.now();
    await saveGeminiRpcMeta(root);
    await clearGeminiImportAlarm();
    return out;
  }

  if (out?.error === 'busy' || out?.locked) {
    // Never cut ahead of coolUntil — early wakes just burn another 1096.
    const delay = geminiImportWakeDelayMs({
      coolUntil: out?.coolUntil || bucket.coolUntil,
      busyMs: GEMINI_WAKE_BUSY_MS,
      gapMs: GEMINI_WAKE_GAP_MS,
      minPausedMs: GEMINI_RATE_COOL_BASE_MS,
    });
    await scheduleGeminiImportWake(delay);
    return out;
  }

  if (out?.noTab || out?.error === 'no_tab') {
    const delay = geminiImportWakeDelayMs({
      coolUntil: out?.coolUntil || bucket.coolUntil,
      busyMs: GEMINI_WAKE_NO_TAB_MS,
      gapMs: GEMINI_WAKE_GAP_MS,
      minPausedMs: GEMINI_RATE_COOL_BASE_MS,
    });
    await scheduleGeminiImportWake(delay);
    return out;
  }

  const workLeft =
    geminiBucketHasWork(bucket) ||
    Number(out?.queueLeft) > 0 ||
    Number(out?.pending) > 0 ||
    !out?.listDone ||
    !!out?.continue;

  if (!workLeft) {
    bucket.autoRun = false;
    if (bucket.listDone) bucket.phase = 'done';
    bucket.updatedAt = Date.now();
    await saveGeminiRpcMeta(root);
    await clearGeminiImportAlarm();
    return out;
  }

  const delay = geminiImportWakeDelayMs({
    paused: !!(out?.paused || out?.phase === 'paused'),
    waitMs: out?.waitMs,
    coolUntil: out?.coolUntil || bucket.coolUntil,
    continue: !!out?.continue,
    gapMs: GEMINI_WAKE_GAP_MS,
    minPausedMs: GEMINI_RATE_COOL_BASE_MS,
  });
  await scheduleGeminiImportWake(delay);
  return out;
}

/** Alarm / boot entry — one batch, then re-arm. */
async function wakeGeminiImportBackground() {
  const out = await importGeminiRpcHistoryBatch({
    resume: true,
    createIfMissing: true,
    autoRun: true,
  });
  return armGeminiImportAfterBatch(out);
}

/** SW restart / install — resume unfinished autoRun imports. */
async function resumeGeminiImportIfNeeded() {
  const root = await loadGeminiRpcMeta();
  let dirty = false;
  let scheduled = false;
  for (const bucket of Object.values(root.buckets || {})) {
    if (!bucket || typeof bucket !== 'object') continue;
    if (!bucket.autoRun) continue;
    if (bucket.phase === 'done' && !geminiBucketHasWork(bucket)) {
      bucket.autoRun = false;
      dirty = true;
      continue;
    }
    // Hard stops (incl. rate_exhausted) never keep alarming — even with queue left.
    if (isGeminiHardStopPause(bucket.pauseReason)) {
      bucket.autoRun = false;
      dirty = true;
      continue;
    }
    if (scheduled) continue;
    const wait = Math.max(0, (Number(bucket.coolUntil) || 0) - Date.now());
    await scheduleGeminiImportWake(wait > 0 ? wait : GEMINI_WAKE_GAP_MS);
    scheduled = true;
  }
  if (dirty) await saveGeminiRpcMeta(root);
  if (!scheduled) {
    // No autoRun bucket — drop stale alarm if any.
    const all = await chrome.alarms.getAll().catch(() => []);
    if ((all || []).some((a) => a?.name === GEMINI_IMPORT_ALARM)) {
      await clearGeminiImportAlarm();
    }
  }
}

function geminiBodyRateLimited(bucket) {
  return Date.now() < (Number(bucket?.coolUntil) || 0);
}

function markGeminiBodyRateLimit(bucket, reason = 'bard_1096', { fetchedThisWake = 0 } = {}) {
  const strikes = Math.min(12, (Number(bucket.rateStrikes) || 0) + 1);
  bucket.rateStrikes = strikes;
  if ((Number(fetchedThisWake) || 0) <= 0) {
    bucket.zeroProgressStrikes = Math.min(
      8,
      (Number(bucket.zeroProgressStrikes) || 0) + 1,
    );
  } else {
    bucket.zeroProgressStrikes = 0;
  }
  // Resume → instant 1096 a few times in a row: stop the 15‑minute auto loop.
  // User can tap「更新」later; do not keep burning alarms overnight.
  if ((Number(bucket.zeroProgressStrikes) || 0) >= GEMINI_ZERO_PROGRESS_STOP) {
    bucket.coolUntil = 0;
    bucket.phase = 'paused';
    bucket.pauseReason = 'rate_exhausted';
    bucket.autoRun = false;
    return 0;
  }
  const cool = computeGeminiRateCoolMs({
    strikes,
    zeroProgressStreak: Number(bucket.zeroProgressStrikes) || 0,
    baseMs: GEMINI_RATE_COOL_BASE_MS,
    maxMs: GEMINI_RATE_COOL_MAX_MS,
    zeroProgressFloorMs: GEMINI_ZERO_PROGRESS_FLOOR_MS,
  });
  bucket.coolUntil = Date.now() + cool;
  bucket.phase = 'paused';
  bucket.pauseReason = reason;
  return cool;
}

function noteGeminiBodySuccess(bucket) {
  const strikes = Number(bucket.rateStrikes) || 0;
  // Decay slowly — one success must not unlock burst mode after a deep limit.
  bucket.rateStrikes = Math.max(0, strikes - 1);
  bucket.zeroProgressStrikes = 0;
  if (bucket.rateStrikes === 0) bucket.coolUntil = 0;
}

function tryAcquireGeminiLock(bucket, owner) {
  const now = Date.now();
  const lock = bucket.lock;
  if (lock?.owner && lock.owner !== owner && Number(lock.expiresAt) > now) {
    return false;
  }
  bucket.lock = { owner, expiresAt: now + GEMINI_LOCK_MS };
  return true;
}

function touchGeminiLock(bucket, owner) {
  if (bucket.lock?.owner === owner) {
    bucket.lock.expiresAt = Date.now() + GEMINI_LOCK_MS;
  }
}

function releaseGeminiLock(bucket, owner) {
  if (bucket.lock?.owner === owner) bucket.lock = null;
}

/**
 * Quiet paths must pass createIfMissing:false so silence never pops a tab.
 * Explicit import may create one inactive Gemini work tab.
 */
async function ensureGeminiTab({ createIfMissing = true } = {}) {
  const tabs = await chrome.tabs
    .query({ url: ['https://gemini.google.com/*'] })
    .catch(() => []);
  let tab = (tabs || []).find((t) => t?.id != null) || null;
  if (!tab) {
    if (!createIfMissing) return null;
    tab = await chrome.tabs.create({ url: 'https://gemini.google.com/app', active: false });
  }
  for (let i = 0; i < 40; i++) {
    const cur = await chrome.tabs.get(tab.id).catch(() => null);
    if (!cur) break;
    tab = cur;
    if (cur.status === 'complete') break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return tab;
}

async function runInGeminiTab(tabId, func, args = []) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    world: 'MAIN',
    args,
    func,
  });
  return result;
}

/** Page MAIN: WIZ tokens + account candidates. */
async function geminiReadTokensInPage(tabId) {
  return runInGeminiTab(tabId, () => {
    const wiz = globalThis.WIZ_global_data || {};
    const at = String(wiz.SNlM0e || '');
    const bl = String(wiz.cfb2h || '');
    const sid = String(wiz.FdrFJe || '');
    if (!at || !bl || !sid) return { ok: false, error: 'no_tokens' };
    const emailEl =
      document.querySelector('[data-email]') ||
      document.querySelector('a[aria-label*="@"]') ||
      document.querySelector('[aria-label*="@"]');
    const al =
      emailEl?.getAttribute?.('data-email') ||
      emailEl?.getAttribute?.('aria-label') ||
      emailEl?.alt ||
      '';
    const m = String(al).match(/[\w.+-]+@[\w.-]+\.\w+/);
    return {
      ok: true,
      at,
      bl,
      sid,
      wiz: {
        S06Grb: wiz.S06Grb ?? null,
        oPEP7c: wiz.oPEP7c ?? null,
      },
      email: m ? m[0] : null,
    };
  });
}

/** Page MAIN: one list page. */
async function geminiListPageInTab(tabId, { pageSize, cursor, pinned, at, bl, sid }) {
  return runInGeminiTab(
    tabId,
    async (opts) => {
      const rpcId = 'MaZiqc';
      const flag = opts.pinned ? [1, null, 1] : [0, null, 1];
      const inner = opts.cursor
        ? [opts.pageSize, opts.cursor, flag]
        : [opts.pageSize, null, flag];
      const reqId = Math.floor(100000 + (Date.now() % 900000));
      const fReq = JSON.stringify([[[rpcId, JSON.stringify(inner), null, 'generic']]]);
      const qs = [
        `rpcids=${rpcId}`,
        `source-path=${encodeURIComponent(location.pathname || '/app')}`,
        `bl=${encodeURIComponent(opts.bl)}`,
        `f.sid=${encodeURIComponent(opts.sid)}`,
        'hl=zh',
        `_reqid=${reqId}`,
        'rt=c',
      ].join('&');
      const res = await fetch(`/_/BardChatUi/data/batchexecute?${qs}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/x-www-form-urlencoded;charset=utf-8',
          'x-same-domain': '1',
        },
        body: `f.req=${encodeURIComponent(fReq)}&at=${encodeURIComponent(opts.at)}`,
      });
      const text = await res.text();
      if (/google\.com\/sorry/i.test(res.url) || /sorry|captcha/i.test(text.slice(0, 500))) {
        return { ok: false, error: 'captcha', status: res.status };
      }
      if (!res.ok) return { ok: false, error: `http_${res.status}`, status: res.status };
      return { ok: true, text, status: res.status };
    },
    [{ pageSize, cursor, pinned: !!pinned, at, bl, sid }],
  );
}

/** Page MAIN: one body page. */
async function geminiBodyPageInTab(tabId, { cid, pageSize, cursor, at, bl, sid }) {
  return runInGeminiTab(
    tabId,
    async (opts) => {
      const rpcId = 'hNvQHb';
      const inner = [opts.cid, opts.pageSize, opts.cursor, 1, [0], [4], null, 1];
      const reqId = Math.floor(100000 + (Date.now() % 900000));
      const fReq = JSON.stringify([[[rpcId, JSON.stringify(inner), null, 'generic']]]);
      const qs = [
        `rpcids=${rpcId}`,
        `source-path=${encodeURIComponent(location.pathname || '/app')}`,
        `bl=${encodeURIComponent(opts.bl)}`,
        `f.sid=${encodeURIComponent(opts.sid)}`,
        'hl=zh',
        `_reqid=${reqId}`,
        'rt=c',
      ].join('&');
      const res = await fetch(`/_/BardChatUi/data/batchexecute?${qs}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/x-www-form-urlencoded;charset=utf-8',
          'x-same-domain': '1',
        },
        body: `f.req=${encodeURIComponent(fReq)}&at=${encodeURIComponent(opts.at)}`,
      });
      const text = await res.text();
      if (/google\.com\/sorry/i.test(res.url) || /sorry|captcha/i.test(text.slice(0, 500))) {
        return { ok: false, error: 'captcha', status: res.status };
      }
      if (!res.ok) return { ok: false, error: `http_${res.status}`, status: res.status };
      return { ok: true, text, status: res.status };
    },
    [{ cid, pageSize, cursor, at, bl, sid }],
  );
}

async function upsertGeminiShell(item, { accountKey, existing } = {}) {
  const id = normalizeGeminiExternalId(item?.id);
  if (!id) return null;
  const discovered = Number(item?.discoveredRemoteUpdatedAt) || undefined;
  const importedPrev = existing?.importedRemoteUpdatedAt != null
    ? Number(existing.importedRemoteUpdatedAt)
    : NaN;
  const hasBody =
    existing &&
    (Number(existing.messageCount) > 0 ||
      existing.importedRemoteUpdatedAt != null ||
      existing.importStatus === 'awaiting_update');

  if (!existing) {
    return upsertConversation({
      source: 'web',
      platform: 'gemini',
      externalId: id,
      title: item.title || 'Gemini',
      sourceUrl: `https://gemini.google.com/app/${id}`,
      accountKey: accountKey || undefined,
      discoveredRemoteUpdatedAt: discovered,
      remoteUpdatedAt: discovered != null ? String(discovered) : undefined,
      importStatus: 'pending',
      messageCount: 0,
      timeSource: discovered ? 'list' : undefined,
      lastActivityAt: discovered || undefined,
      createdAt: discovered || undefined,
    });
  }

  // Existing: title + discovered only — never zero messages / never force pending.
  let importStatus;
  if (
    Number.isFinite(discovered) &&
    Number.isFinite(importedPrev) &&
    discovered > importedPrev
  ) {
    importStatus = 'awaiting_update';
  } else if (
    Number.isFinite(discovered) &&
    !Number.isFinite(importedPrev) &&
    hasBody
  ) {
    importStatus = 'awaiting_update';
  }
  // If still pending shell with no body, keep pending.
  if (!hasBody && existing.importStatus === 'pending') importStatus = 'pending';

  return upsertConversation({
    source: 'web',
    platform: 'gemini',
    externalId: id,
    title: item.title || existing.title || 'Gemini',
    sourceUrl: existing.sourceUrl || `https://gemini.google.com/app/${id}`,
    accountKey: accountKey || existing.accountKey || undefined,
    discoveredRemoteUpdatedAt: discovered,
    remoteUpdatedAt: discovered != null ? String(discovered) : undefined,
    importStatus,
    // intentionally omit messageCount
  });
}

async function fetchGeminiBodyComplete(tabId, tokens, externalId) {
  const cid = toGeminiRpcCid(externalId);
  const allTurns = [];
  const seen = new Set();
  let cursor = null;
  let pageSize = GEMINI_BODY_PAGE;
  let stopReason = 'cursor_empty';

  for (let page = 1; page <= 40; page++) {
    const raw = await geminiBodyPageInTab(tabId, {
      cid,
      pageSize,
      cursor,
      at: tokens.at,
      bl: tokens.bl,
      sid: tokens.sid,
    });
    if (!raw?.ok) {
      if (page === 1 && pageSize > 20 && raw?.error?.startsWith?.('http_')) {
        pageSize = 20;
        page = 0;
        continue;
      }
      return { ok: false, error: raw?.error || 'body_failed', turns: allTurns };
    }
    const parsed = parseBatchExecute(raw.text, GEMINI_RPC.body);
    if (!parsed.ok) {
      return {
        ok: false,
        error: parsed.error,
        bardError: parsed.bardError,
        turns: allTurns,
      };
    }
    const pageParsed = parseGeminiConversationPage(parsed.inner);
    let added = 0;
    for (const turn of pageParsed.turns) {
      const sid =
        (Array.isArray(turn?.[0]) && String(turn[0][1] || '')) ||
        JSON.stringify(turn?.[0] || '');
      if (!sid || seen.has(sid)) continue;
      seen.add(sid);
      allTurns.push(turn);
      added += 1;
    }
    if (!pageParsed.cursor) {
      stopReason = allTurns.length ? 'cursor_empty' : 'empty_no_cursor';
      break;
    }
    if (pageParsed.cursor === cursor) {
      stopReason = 'repeat_cursor';
      break;
    }
    cursor = pageParsed.cursor;
    if (page === 40) stopReason = 'page_cap';
    void added;
  }

  const merged = parseGeminiTurns(allTurns);
  const complete = stopReason === 'cursor_empty';
  return {
    ok: true,
    turns: allTurns,
    messages: merged.messages,
    stableIds: merged.stableIds,
    unknownStructure: merged.unknownStructure,
    paging: { complete, reason: stopReason },
    integrity: { ok: true, unknownStructure: merged.unknownStructure },
  };
}

/**
 * One wake of Gemini history import: limited list pages + limited body fetches.
 * Persists queue/phase; safe across SW restarts via meta + lock.
 */
async function importGeminiRpcHistoryBatch({
  resume = true,
  createIfMissing = true,
  preferExternalIds = [],
  autoRun = null,
} = {}) {
  const owner = `sw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const stats = {
    discovered: 0,
    imported: 0,
    retry: 0,
    fetched: 0,
    shells: 0,
    errors: 0,
    phase: 'idle',
    paused: false,
    pauseReason: null,
  };
  const preferIds = [
    ...new Set(
      (Array.isArray(preferExternalIds) ? preferExternalIds : [])
        .map((id) => normalizeGeminiExternalId(id))
        .filter(Boolean),
    ),
  ];

  const tab = await ensureGeminiTab({ createIfMissing });
  if (!tab?.id) {
    // Keep autoRun so the next alarm can create/find a Gemini tab.
    if (autoRun === true) {
      const root0 = await loadGeminiRpcMeta();
      if (!root0.buckets || typeof root0.buckets !== 'object') root0.buckets = {};
      const k0 = root0.activeAccountKey || GEMINI_UNKNOWN_BUCKET;
      if (!root0.buckets[k0]) {
        root0.buckets[k0] = emptyGeminiBucket(
          root0.activeAccountKey || null,
          k0 === GEMINI_UNKNOWN_BUCKET,
        );
      }
      root0.buckets[k0].autoRun = true;
      root0.buckets[k0].phase = 'paused';
      root0.buckets[k0].pauseReason = 'no_tab';
      root0.buckets[k0].updatedAt = Date.now();
      await saveGeminiRpcMeta(root0);
    }
    return { ok: false, noTab: true, error: 'no_tab', ...stats };
  }

  const tok = await geminiReadTokensInPage(tab.id);
  if (!tok?.ok) {
    // Auth hard-stop — do not keep alarming until the user logs in again.
    return { ok: false, error: tok?.error || 'no_tokens', needLogin: true, ...stats };
  }

  const accountKey = accountKeyFromPage(tok.wiz || {}, { email: tok.email });
  const ephemeral = !accountKey;
  const bKey = geminiBucketKey(accountKey, ephemeral);

  const root = await loadGeminiRpcMeta();
  if (!root.buckets || typeof root.buckets !== 'object') root.buckets = {};

  // Ephemeral: never resume across tasks — always fresh bucket.
  if (ephemeral || !resume) {
    root.buckets[bKey] = emptyGeminiBucket(accountKey, ephemeral);
  } else if (!root.buckets[bKey]) {
    root.buckets[bKey] = emptyGeminiBucket(accountKey, false);
  }

  const bucket = root.buckets[bKey];
  // Panel / alarm start: keep draining after the side panel closes.
  if (autoRun === true) {
    const wasOff = !bucket.autoRun;
    bucket.autoRun = true;
    // Explicit re-arm after rate_exhausted — reset the zero-progress budget.
    if (
      wasOff &&
      (bucket.pauseReason === 'rate_exhausted' ||
        (Number(bucket.zeroProgressStrikes) || 0) >= GEMINI_ZERO_PROGRESS_STOP)
    ) {
      bucket.zeroProgressStrikes = 0;
      if (bucket.pauseReason === 'rate_exhausted') bucket.pauseReason = null;
      bucket.coolUntil = 0;
    }
  }
  if (autoRun === false) bucket.autoRun = false;
  if (autoRun === true || autoRun === false) {
    bucket.updatedAt = Date.now();
    await saveGeminiRpcMeta(root);
  }
  if (!tryAcquireGeminiLock(bucket, owner)) {
    // Return live watermarks so the panel chip is not stuck at 0/0 while locked.
    const discovered =
      bucket.discoveredCount || Object.keys(bucket.discovered || {}).length || 0;
    const imported =
      bucket.importedCount || Object.keys(bucket.imported || {}).length || 0;
    const retry =
      bucket.retryCount ||
      (bucket.retry || []).length + Object.keys(bucket.failed || {}).length ||
      0;
    return {
      ok: false,
      error: 'busy',
      locked: true,
      ...stats,
      discovered,
      imported,
      retry,
      phase: bucket.phase || 'busy',
      listDone: !!bucket.listDone,
      queueLeft: (bucket.queue || []).length,
      accountKey,
      autoRun: !!bucket.autoRun,
      coolUntil: Number(bucket.coolUntil) || 0,
      waitMs: Math.max(0, (Number(bucket.coolUntil) || 0) - Date.now()),
    };
  }

  // Account switch: if another non-ephemeral bucket was active, pause it (keep progress).
  if (accountKey && root.activeAccountKey && root.activeAccountKey !== accountKey) {
    const prev = root.buckets[root.activeAccountKey];
    if (prev && prev.phase !== 'done' && prev.phase !== 'idle') {
      prev.phase = 'paused';
      prev.pauseReason = 'account_switch';
      prev.updatedAt = Date.now();
    }
  }
  if (accountKey) root.activeAccountKey = accountKey;

  const tokens = { at: tok.at, bl: tok.bl, sid: tok.sid };

  try {
    // ——— List phase (limited pages per wake) ———
    if (!bucket.listDone) {
      bucket.phase = 'listing';
      stats.phase = 'listing';
      const known = await listConversations({ platform: 'gemini', source: 'web' }).catch(() => []);
      const byExt = new Map(
        (known || []).map((c) => [normalizeGeminiExternalId(c.externalId), c]),
      );

      for (let i = 0; i < GEMINI_LIST_PAGES_PER_WAKE; i++) {
        touchGeminiLock(bucket, owner);
        const raw = await geminiListPageInTab(tab.id, {
          pageSize: GEMINI_LIST_PAGE,
          cursor: bucket.listCursor,
          pinned: false,
          ...tokens,
        });
        if (!raw?.ok) {
          bucket.phase = 'paused';
          bucket.pauseReason = raw?.error || 'list_failed';
          stats.paused = true;
          stats.pauseReason = bucket.pauseReason;
          break;
        }
        const parsed = parseBatchExecute(raw.text, GEMINI_RPC.list);
        if (!parsed.ok) {
          bucket.phase = 'paused';
          bucket.pauseReason = parsed.error || 'list_parse';
          stats.paused = true;
          stats.pauseReason = bucket.pauseReason;
          // 1096 etc. — pause after this request (already finished)
          break;
        }
        const page = parseGeminiListPage(parsed.inner);
        for (const item of page.items) {
          const id = item.id;
          const prevDisc = bucket.discovered[id];
          bucket.discovered[id] = item.discoveredRemoteUpdatedAt || prevDisc || 0;
          const existing = byExt.get(id) || null;
          await upsertGeminiShell(item, { accountKey, existing });
          stats.shells += 1;
          byExt.set(id, { ...(existing || {}), externalId: id, importStatus: 'pending' });
        }
        if (!page.cursor) {
          bucket.listDone = true;
          bucket.listCursor = null;
          break;
        }
        if (page.cursor === bucket.listCursor) {
          bucket.phase = 'paused';
          bucket.pauseReason = 'repeat_cursor';
          stats.paused = true;
          stats.pauseReason = 'repeat_cursor';
          break;
        }
        bucket.listCursor = page.cursor;
      }
      bucket.discoveredCount = Object.keys(bucket.discovered).length;
      stats.discovered = bucket.discoveredCount;

      // Build / refresh fetch queue from discovered vs imported stamps.
      const summaries = Object.keys(bucket.discovered).map((id) => ({
        id,
        discoveredRemoteUpdatedAt: bucket.discovered[id],
      }));
      // Merge imported map from IDB for skip correctness.
      const convs = await listConversations({ platform: 'gemini', source: 'web' }).catch(() => []);
      const importedMap = {
        ...geminiImportedUpdatedAtMap(convs),
        ...bucket.imported,
      };
      bucket.imported = importedMap;
      const need = filterGeminiNeedingFetch(summaries, importedMap);
      const needIds = need.map((n) => n.id);
      const qset = new Set([...(bucket.queue || []), ...(bucket.retry || []), ...needIds]);
      // Prefer recent discovered times
      bucket.queue = [...qset].sort(
        (a, b) => (bucket.discovered[b] || 0) - (bucket.discovered[a] || 0),
      );
      bucket.retry = [];
    }

    // List rate-limit (bard_1096 etc.) must not strand pending shells: drain
    // bodies when the queue is nonempty. Only skip body for hard auth failures.
    const listPauseReason = stats.paused ? stats.pauseReason || bucket.pauseReason : null;
    const fetchBodies = shouldFetchGeminiBodiesAfterList({
      paused: !!stats.paused,
      pauseReason: listPauseReason,
      queueLength: (bucket.queue || []).length,
    });
    if (stats.paused && !fetchBodies) {
      bucket.updatedAt = Date.now();
      await saveGeminiRpcMeta(root);
      stats.discovered = bucket.discoveredCount;
      stats.imported = Object.keys(bucket.imported || {}).length;
      stats.retry = (bucket.retry || []).length + Object.keys(bucket.failed || {}).length;
      return { ok: true, ...stats, accountKey, ephemeral };
    }

    // ——— Body phase (limited batch) ———
    // Clear list-pause flag for the body loop; re-apply after if list not done.
    if (stats.paused && fetchBodies) {
      stats.paused = false;
      stats.pauseReason = null;
    }

    // listDone but queue drained while IDB still has pending shells (meta loss /
    // older builds): rebuild from conversations that still need a body.
    if (bucket.listDone && !(bucket.queue || []).length) {
      const convs = await listConversations({ platform: 'gemini', source: 'web' }).catch(() => []);
      const importedMap = {
        ...geminiImportedUpdatedAtMap(convs),
        ...bucket.imported,
      };
      bucket.imported = importedMap;
      const pending = (convs || []).filter((c) => {
        const id = normalizeGeminiExternalId(c?.externalId);
        if (!id) return false;
        if (c.importStatus === 'pending' || c.importStatus === 'failed') return true;
        // Title-only shell with no body and no import stamp.
        const stamp = importedMap[id];
        return (
          (Number(c.messageCount) || 0) === 0 && (stamp == null || stamp === '')
        );
      });
      if (pending.length) {
        for (const c of pending) {
          const id = normalizeGeminiExternalId(c.externalId);
          if (id && bucket.discovered[id] == null) {
            bucket.discovered[id] =
              Number(c.discoveredRemoteUpdatedAt) || Number(c.remoteUpdatedAt) || 0;
          }
        }
        bucket.discoveredCount = Object.keys(bucket.discovered).length;
        const need = filterGeminiNeedingFetch(
          pending.map((c) => ({
            id: normalizeGeminiExternalId(c.externalId),
            discoveredRemoteUpdatedAt:
              bucket.discovered[normalizeGeminiExternalId(c.externalId)] ||
              Number(c.discoveredRemoteUpdatedAt) ||
              0,
          })),
          importedMap,
        );
        bucket.queue = need.map((n) => n.id);
      }
    }

    // Prefer the conversation the user currently has open (panel passes ids).
    if (preferIds.length && (bucket.queue || []).length) {
      const qset = new Set(bucket.queue);
      const head = preferIds.filter((id) => qset.has(id));
      if (head.length) {
        const headSet = new Set(head);
        bucket.queue = [...head, ...bucket.queue.filter((id) => !headSet.has(id))];
      }
    }

    // Still in cool-down from a prior bard_1096 — do not burn another RPC.
    if (geminiBodyRateLimited(bucket) && (bucket.queue || []).length) {
      const waitMs = Math.max(0, (Number(bucket.coolUntil) || 0) - Date.now());
      bucket.phase = 'paused';
      bucket.pauseReason = bucket.pauseReason || 'bard_1096';
      bucket.updatedAt = Date.now();
      await saveGeminiRpcMeta(root);
      stats.paused = true;
      stats.pauseReason = bucket.pauseReason;
      stats.phase = 'paused';
      stats.discovered = bucket.discoveredCount || Object.keys(bucket.discovered || {}).length;
      stats.imported = bucket.importedCount || Object.keys(bucket.imported || {}).length;
      stats.pending = (bucket.queue || []).length;
      stats.retry = Object.keys(bucket.failed || {}).length;
      return {
        ok: true,
        ...stats,
        accountKey,
        ephemeral,
        continue: false,
        listDone: !!bucket.listDone,
        queueLeft: bucket.queue.length,
        pending: stats.pending,
        waitMs,
        rateStrikes: Number(bucket.rateStrikes) || 0,
        coolUntil: Number(bucket.coolUntil) || 0,
        autoRun: !!bucket.autoRun,
      };
    }

    const slowMode =
      (Number(bucket.rateStrikes) || 0) > 0 || (Number(bucket.zeroProgressStrikes) || 0) > 0;
    const bodyBatch = slowMode ? GEMINI_BODY_BATCH_SLOW : GEMINI_BODY_BATCH;
    const bodyGap = slowMode ? GEMINI_BODY_GAP_SLOW_MS : GEMINI_BODY_GAP_MS;

    bucket.phase = 'fetching';
    stats.phase = 'fetching';
    // After a long cool, wait a bit before the probe RPC — immediate fire often
    // re-triggers bard_1096 and the UI jumps straight back to a 10–15 min wait.
    if (slowMode && GEMINI_POST_COOL_SETTLE_MS > 0) {
      await new Promise((r) => setTimeout(r, GEMINI_POST_COOL_SETTLE_MS));
      touchGeminiLock(bucket, owner);
      if (geminiBodyRateLimited(bucket)) {
        const waitMs = Math.max(0, (Number(bucket.coolUntil) || 0) - Date.now());
        bucket.phase = 'paused';
        stats.paused = true;
        stats.pauseReason = bucket.pauseReason || 'bard_1096';
        stats.phase = 'paused';
        stats.discovered = bucket.discoveredCount || Object.keys(bucket.discovered || {}).length;
        stats.imported = bucket.importedCount || Object.keys(bucket.imported || {}).length;
        stats.pending = (bucket.queue || []).length;
        stats.retry = Object.keys(bucket.failed || {}).length;
        bucket.updatedAt = Date.now();
        await saveGeminiRpcMeta(root);
        return {
          ok: true,
          ...stats,
          accountKey,
          ephemeral,
          continue: false,
          listDone: !!bucket.listDone,
          queueLeft: bucket.queue.length,
          pending: stats.pending,
          waitMs,
          rateStrikes: Number(bucket.rateStrikes) || 0,
          zeroProgressStrikes: Number(bucket.zeroProgressStrikes) || 0,
          coolUntil: Number(bucket.coolUntil) || 0,
          autoRun: !!bucket.autoRun,
        };
      }
    }
    let processed = 0;
    while (processed < bodyBatch && bucket.queue.length) {
      touchGeminiLock(bucket, owner);
      const id = bucket.queue.shift();
      if (!id) break;
      processed += 1;
      if (processed > 1 && bodyGap > 0) {
        await new Promise((r) => setTimeout(r, bodyGap));
        touchGeminiLock(bucket, owner);
      }

      const knownList = await listConversations({ platform: 'gemini', source: 'web' }).catch(() => []);
      const existing = (knownList || []).find(
        (c) => normalizeGeminiExternalId(c.externalId) === id,
      );
      const summary = {
        id,
        title: existing?.title || 'Gemini',
        discoveredRemoteUpdatedAt: bucket.discovered[id],
        accountKey,
      };

      // Probe only — never soft-retry hNvQHb in the same wake after 1096.
      const body = await fetchGeminiBodyComplete(tab.id, tokens, id);
      if (!body.ok) {
        stats.errors += 1;
        if (body.error === 'captcha' || body.error === 'bard_1096' || body.bardError?.retryable) {
          bucket.queue.unshift(id);
          const coolMs = markGeminiBodyRateLimit(bucket, body.error || 'bard_retry', {
            fetchedThisWake: stats.fetched,
          });
          stats.paused = true;
          stats.pauseReason = bucket.pauseReason;
          stats.waitMs = coolMs;
          break;
        }
        bucket.failed[id] = body.error || 'body_failed';
        if (existing?.importStatus !== 'awaiting_update') {
          await upsertConversation({
            source: 'web',
            platform: 'gemini',
            externalId: id,
            title: summary.title,
            importStatus: existing?.messageCount > 0 ? 'awaiting_update' : 'failed',
            accountKey: accountKey || undefined,
          }).catch(() => {});
        }
        continue;
      }

      const gate = assertBodyIntegrity(
        {
          messages: body.messages,
          paging: body.paging,
          integrity: body.integrity,
        },
        { emptyOk: body.messages.length === 0 && body.paging?.complete },
      );
      if (!gate.ok) {
        stats.errors += 1;
        bucket.failed[id] = gate.reason;
        // Keep old body — do not replaceMessages
        await upsertConversation({
          source: 'web',
          platform: 'gemini',
          externalId: id,
          title: summary.title,
          importStatus: existing?.messageCount > 0 ? 'awaiting_update' : 'failed',
          accountKey: accountKey || undefined,
        }).catch(() => {});
        continue;
      }

      const payload = geminiRpcToPayload(
        {
          externalId: id,
          messages: body.messages,
          paging: body.paging,
          integrity: body.integrity,
          emptyOk: body.messages.length === 0,
        },
        summary,
        { accountKey },
      );
      if (!payload) {
        stats.errors += 1;
        bucket.failed[id] = 'payload';
        continue;
      }

      const discovered = Number(bucket.discovered[id]) || undefined;
      payload.conversation.discoveredRemoteUpdatedAt = discovered;
      payload.conversation.importedRemoteUpdatedAt = discovered;
      payload.conversation.importStatusClear = true;
      payload.conversation.accountKey = accountKey || undefined;

      await memoryUpsert({
        conversation: payload.conversation,
        messages: payload.messages,
        replaceMessages: true,
      });
      if (discovered != null) bucket.imported[id] = discovered;
      delete bucket.failed[id];
      noteGeminiBodySuccess(bucket);
      stats.fetched += 1;
      stats.imported += 1;
    }

    bucket.importedCount = Object.keys(bucket.imported || {}).length;
    bucket.retryCount = Object.keys(bucket.failed || {}).length;
    stats.discovered = bucket.discoveredCount || Object.keys(bucket.discovered).length;
    stats.imported = bucket.importedCount;
    stats.retry = bucket.retryCount;
    stats.pending = (bucket.queue || []).length;

    if (!stats.paused) {
      if (bucket.listDone && !bucket.queue.length) {
        // Move failed → retry for next wake if any
        const failedIds = Object.keys(bucket.failed || {});
        if (failedIds.length) {
          bucket.retry = failedIds;
          bucket.queue = failedIds.slice();
          bucket.failed = {};
          bucket.phase = 'paused';
          bucket.pauseReason = 'retry_pending';
          stats.paused = true;
          stats.pauseReason = 'retry_pending';
          stats.pending = bucket.queue.length;
        } else {
          bucket.phase = 'done';
          stats.phase = 'done';
        }
      } else if (listPauseReason && !bucket.listDone) {
        // List hit rate-limit earlier; we drained some bodies — pause so the
        // panel backs off instead of tight-looping MaZiqc 1096.
        bucket.phase = 'paused';
        bucket.pauseReason = listPauseReason;
        stats.paused = true;
        stats.pauseReason = listPauseReason;
        stats.phase = 'paused';
      } else {
        bucket.phase = bucket.listDone ? 'fetching' : 'listing';
        stats.phase = bucket.phase;
      }
    }

    bucket.updatedAt = Date.now();
    await saveGeminiRpcMeta(root);
    await touchMemoryChanged().catch(() => {});
    const waitMs = stats.paused
      ? Math.max(0, (Number(bucket.coolUntil) || 0) - Date.now()) || Number(stats.waitMs) || 0
      : 0;
    return {
      ok: true,
      ...stats,
      accountKey,
      ephemeral,
      continue: bucket.phase !== 'done' && !stats.paused,
      listDone: !!bucket.listDone,
      queueLeft: bucket.queue.length,
      pending: stats.pending ?? bucket.queue.length,
      waitMs,
      rateStrikes: Number(bucket.rateStrikes) || 0,
      zeroProgressStrikes: Number(bucket.zeroProgressStrikes) || 0,
      coolUntil: Number(bucket.coolUntil) || 0,
      autoRun: !!bucket.autoRun,
    };
  } finally {
    const latest = await loadGeminiRpcMeta();
    const b = latest.buckets?.[bKey];
    if (b) {
      releaseGeminiLock(b, owner);
      b.updatedAt = Date.now();
      await saveGeminiRpcMeta(latest);
    }
  }
}

async function pauseGeminiRpcImport({ reason = 'user' } = {}) {
  const root = await loadGeminiRpcMeta();
  const key = root.activeAccountKey || GEMINI_UNKNOWN_BUCKET;
  const bucket = root.buckets?.[key];
  if (!bucket) return { ok: false, error: 'no_task' };
  // Pause takes effect after in-flight RPC (caller should await current batch).
  bucket.phase = 'paused';
  bucket.pauseReason = reason;
  bucket.autoRun = false;
  bucket.updatedAt = Date.now();
  await saveGeminiRpcMeta(root);
  await clearGeminiImportAlarm();
  return { ok: true, accountKey: bucket.accountKey, pauseReason: reason, autoRun: false };
}

async function geminiRpcImportStatus() {
  const root = await loadGeminiRpcMeta();
  const key = root.activeAccountKey;
  const bucket =
    (key && root.buckets?.[key]) ||
    root.buckets?.[GEMINI_UNKNOWN_BUCKET] ||
    null;
  if (!bucket) {
    return {
      ok: true,
      phase: 'idle',
      discovered: 0,
      imported: 0,
      pending: 0,
      retry: 0,
      autoRun: false,
    };
  }
  const queueLeft = (bucket.queue || []).length;
  const failedN = Object.keys(bucket.failed || {}).length;
  const coolUntil = Number(bucket.coolUntil) || 0;
  return {
    ok: true,
    phase: bucket.phase,
    pauseReason: bucket.pauseReason,
    accountKey: bucket.accountKey,
    ephemeral: !!bucket.ephemeral,
    discovered: bucket.discoveredCount || Object.keys(bucket.discovered || {}).length,
    imported: bucket.importedCount || Object.keys(bucket.imported || {}).length,
    pending: queueLeft,
    // Hard failures only — pending queue is not "retry".
    retry: failedN + (bucket.retry || []).length,
    listDone: !!bucket.listDone,
    queueLeft,
    rateStrikes: Number(bucket.rateStrikes) || 0,
    zeroProgressStrikes: Number(bucket.zeroProgressStrikes) || 0,
    coolUntil,
    waitMs: Math.max(0, coolUntil - Date.now()),
    autoRun: !!bucket.autoRun,
  };
}

const errorCode = (e) => {
  const text = `${e?.name || ''} ${e?.message || e || ''}`;
  if (/quota|QuotaExceeded/i.test(text)) return 'quota';
  if (/context invalidated|receiving end|extension context/i.test(text)) return 'stale';
  if (/cannot access|permission|not allowed|Missing host/i.test(text)) return 'permission';
  if (['empty', 'tooLarge', 'unsupported', 'stale', 'quota'].includes(e?.message)) return e.message;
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
        css: ['src/page/chatgpt-contrast.css'],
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
      files: ['src/page/chatgpt-contrast.css'],
    });
  } catch {
    /* ignore */
  }
  try {
    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ['src/page/chatgpt-contrast.css'],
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
  await ensureAutoWebMemoryOn();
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
    .then(() => resumeGeminiImportIfNeeded())
    .catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  resumeGeminiImportIfNeeded().catch(() => {});
});
// Also re-arm after SW cold start (import may outlive the panel).
resumeGeminiImportIfNeeded().catch(() => {});

// alarms is required in production manifests; guard so stripped test harnesses
// still register onMessage instead of dying mid-module.
if (chrome.alarms?.onAlarm) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm?.name !== GEMINI_IMPORT_ALARM) return;
    wakeGeminiImportBackground().catch(() => {});
  });
}

async function inject(tabId, { hostOk = false } = {}) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!chatPage(tab?.url) && !(hostOk && chatHost(tab?.url))) return;
  } catch {
    return;
  }
  // Always re-exec FILES: adapter modules refresh LookonSavedAdapters in place;
  // saved-page.js no-ops when its BUILD stamp already matches (see __lookonSavedBuild).
  await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
  // Cache /rest/thread payloads in the page world — session pages virtualize DOM.
  try {
    const tab = await chrome.tabs.get(tabId);
    if (/perplexity\.ai/i.test(String(tab?.url || ''))) {
      await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: () => {
          if (window.__lookonPplxFetchHooked) return;
          window.__lookonPplxFetchHooked = true;
          window.__lookonPplxThreadCache = window.__lookonPplxThreadCache || {
            at: 0,
            path: '',
            data: null,
          };
          const cacheThread = (url, data) => {
            try {
              if (!data || !Array.isArray(data.entries) || !data.entries.length) return;
              // MERGE — SPA often fetches limit=1/10 first; never replace a richer set.
              const prev = window.__lookonPplxThreadCache?.data?.entries || [];
              const byKey = new Map();
              const push = (e) => {
                if (!e || typeof e !== 'object') return;
                const key = String(
                  e.backend_uuid || e.entry_uuid || e.uuid || e.id || e.query_str || '',
                ).trim();
                if (!key) return;
                const old = byKey.get(key);
                if (!old) {
                  byKey.set(key, e);
                  return;
                }
                const oldBlocks = Array.isArray(old.blocks) ? old.blocks.length : 0;
                const newBlocks = Array.isArray(e.blocks) ? e.blocks.length : 0;
                if (newBlocks >= oldBlocks) byKey.set(key, { ...old, ...e });
              };
              prev.forEach(push);
              data.entries.forEach(push);
              window.__lookonPplxThreadCache = {
                at: Date.now(),
                path: String(url || location.pathname),
                data: { ...data, entries: Array.from(byKey.values()) },
              };
            } catch {
              /* ignore */
            }
          };
          const wrap = (fn) =>
            async function (...args) {
              const res = await fn.apply(this, args);
              try {
                const req = args[0];
                const url = typeof req === 'string' ? req : req?.url || '';
                if (/\/rest\/thread\//i.test(url) && !/list_/i.test(url)) {
                  const clone = res.clone();
                  clone
                    .json()
                    .then((data) => cacheThread(url, data))
                    .catch(() => {});
                }
              } catch {
                /* ignore */
              }
              return res;
            };
          try {
            window.fetch = wrap(window.fetch.bind(window));
          } catch {
            /* ignore */
          }
        },
      });
    }
  } catch {
    /* ignore */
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
  const rawUrl = String(record.url || '').trim();
  // Local Codex / agent bookmarks have no https link — don't throw Invalid URL.
  if (!/^https?:\/\//i.test(rawUrl)) throw Error('missing');
  let want = '';
  try {
    want = LookonSavedCore.canonicalUrl(rawUrl);
  } catch {
    throw Error('missing');
  }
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
    chatHost(rawUrl) &&
    platformOf(active.url) === platformOf(rawUrl)
  ) {
    await chrome.tabs.update(active.id, { url: rawUrl, active: true });
    tab = active;
  } else if (tab) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    tab = await chrome.tabs.create({ url: rawUrl });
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
  const pageMemoryOk =
    page &&
    [
      'saved:save',
      'saved:saveBatch',
      'saved:view',
      'saved:memoryUpsert',
      'saved:memoryAutoStatus',
      'saved:memoryAgentFilterGet',
      'saved:memoryAgentFilterSet',
      'saved:openMemoryManage',
      'saved:markAgentVisited',
      // MAIN-world thread outline for virtualized Perplexity /session pages.
      'saved:perplexityOutline',
    ].includes(msg.type);
  if (!panel && !pageMemoryOk) {
    reply({ ok: false, error: 'permission' });
    return true;
  }
  (async () => {
    if (msg.type === 'saved:memoryAgentFilterGet') {
      const data = await chrome.storage.local.get(MEMORY_AGENT_FILTER_KEY).catch(() => ({}));
      const filter = data?.[MEMORY_AGENT_FILTER_KEY] ?? 'all';
      return { filter };
    }
    if (msg.type === 'saved:memoryAgentFilterSet') {
      const raw = msg.filter;
      const list = Array.isArray(raw)
        ? [...new Set(raw.map(String).filter((v) => v && v !== 'all'))]
        : String(raw || 'all') === 'all'
          ? []
          : [String(raw)];
      const filter = !list.length ? 'all' : list.length === 1 ? list[0] : list;
      const patch = { [MEMORY_AGENT_FILTER_KEY]: filter };
      if (list.length) {
        const KEY = 'lookon_memory_visited_agents_v2';
        const data = await chrome.storage.local.get(KEY).catch(() => ({}));
        const prev = Array.isArray(data?.[KEY]) ? data[KEY] : [];
        const next = [...prev];
        for (const id of list) {
          if (!next.includes(id)) next.push(id);
        }
        if (next.length !== prev.length) patch[KEY] = next;
      }
      await chrome.storage.local.set(patch);
      return { filter };
    }
    if (msg.type === 'saved:openMemoryManage') {
      const focusFamily = String(msg.focusFamily || '').trim();
      const patch = { [MEMORY_OPEN_MANAGE_KEY]: Date.now() };
      if (focusFamily) patch.lookon_memory_manage_focus = focusFamily;
      else await chrome.storage.local.remove('lookon_memory_manage_focus').catch(() => {});
      await chrome.storage.local.set(patch);
      if (sender.tab?.id) {
        try {
          await chrome.sidePanel.open({ tabId: sender.tab.id });
        } catch {
          /* ignore — panel may already be open */
        }
      }
      return { opened: true };
    }
    if (msg.type === 'saved:markAgentVisited') {
      let fam = String(msg.family || msg.agent || '').trim();
      if (fam === 'codex' || fam === 'web' || fam === 'local' || fam === 'agent') fam = 'chatgpt';
      if (fam === 'doubao_agent') fam = 'doubao';
      // dsh is its own visited family (not DeepSeek web).
      if (!fam || fam === 'all') return { ok: false };
      const KEY = 'lookon_memory_visited_agents_v2';
      const data = await chrome.storage.local.get(KEY).catch(() => ({}));
      const prev = Array.isArray(data?.[KEY]) ? data[KEY] : [];
      if (!prev.includes(fam)) {
        await chrome.storage.local.set({ [KEY]: [...prev, fam] });
      }
      return { ok: true, family: fam };
    }
    if (msg.type === 'saved:memorySyncWeb') {
      if (!panel) throw Error('permission');
      const family = String(msg.family || '').trim();
      const platforms = Array.isArray(msg.platforms) ? msg.platforms.map(String) : null;
      const out = await syncWebMemoryTabs({ family, platforms });
      await touchMemoryChanged().catch(() => {});
      return { ok: true, ...out };
    }
    if (msg.type === 'saved:memorySyncClaudeApi') {
      if (!panel) throw Error('permission');
      const quiet = !!msg.quiet;
      const out = await syncClaudeApiSessions({ quiet });
      // Keep ok:true so panel can read needLogin / stats without request() throwing.
      if (out?.needLogin || out?.error === 'not_logged_in') {
        return { needLogin: true, error: 'not_logged_in', ...out };
      }
      if (out?.noTab || out?.error === 'no_tab') {
        return { ok: false, noTab: true, error: 'no_tab', ...out };
      }
      if (out?.error) return { error: out.error, ...out };
      return { ok: true, ...out };
    }
    /** Explicit Gemini history RPC import — one batch; SW alarms continue in background. */
    if (msg.type === 'saved:memoryImportGeminiHistory') {
      if (!panel) throw Error('permission');
      const resume = msg.resume !== false;
      const createIfMissing = msg.createIfMissing !== false;
      const preferExternalIds = Array.isArray(msg.preferExternalIds)
        ? msg.preferExternalIds
        : msg.preferExternalId
          ? [msg.preferExternalId]
          : [];
      // Default on: user kicked import — keep going after panel closes.
      const autoRun = msg.autoRun !== false;
      const out = await importGeminiRpcHistoryBatch({
        resume,
        createIfMissing,
        preferExternalIds,
        autoRun,
      });
      const armed = await armGeminiImportAfterBatch(out);
      if (armed?.needLogin) return { needLogin: true, error: 'no_tokens', ...armed };
      if (armed?.noTab || armed?.error === 'no_tab') {
        return { ok: false, noTab: true, error: 'no_tab', ...armed };
      }
      if (armed?.error === 'busy') return { ok: false, error: 'busy', ...armed };
      if (armed?.error && !armed.ok) return { error: armed.error, ...armed };
      return { ok: true, ...armed };
    }
    if (msg.type === 'saved:memoryImportGeminiPause') {
      if (!panel) throw Error('permission');
      return pauseGeminiRpcImport({ reason: String(msg.reason || 'user') });
    }
    if (msg.type === 'saved:memoryImportGeminiStatus') {
      if (!panel) throw Error('permission');
      return geminiRpcImportStatus();
    }
    /** MAIN-world Perplexity outline — page cookies + React fiber (isolated fetch often 400/empty). */
    if (msg.type === 'saved:perplexityOutline') {
      if (!page) throw Error('permission');
      const tabId = sender.tab?.id;
      if (tabId == null) throw Error('no_tab');
      const threadId = String(msg.threadId || '').trim();
      if (!threadId || threadId.length < 4) throw Error('invalid');
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        args: [threadId],
        func: async (id) => {
          const clean = (raw) =>
            String(raw || '')
              .replace(/^\d{1,2}:\d{2}\s*[AP]M\s*/i, '')
              .replace(/^\d{1,2}:\d{2}\s+/, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 2000);

          const answerOf = (entry) => {
            const root = entry?._entry && typeof entry._entry === 'object' ? entry._entry : entry;
            const blockText = (b) => {
              const mb = b?.markdown_block || b?.markdown || null;
              if (!mb || typeof mb !== 'object') {
                return String(b?.answer || '').trim();
              }
              const direct = String(mb.answer || '').trim();
              if (direct) return direct;
              if (Array.isArray(mb.chunks) && mb.chunks.length) {
                return mb.chunks.map((c) => String(c || '')).join('').trim();
              }
              return '';
            };
            const blocks = Array.isArray(root?.blocks) ? root.blocks : [];
            let fallback = '';
            for (const b of blocks) {
              const usage = String(b?.intended_usage || '').toLowerCase();
              const md = blockText(b);
              if (!md) continue;
              if (
                usage === 'ask_text' ||
                usage.includes('ask_text') ||
                usage.includes('markdown')
              ) {
                return md;
              }
              if (!fallback || md.length > fallback.length) fallback = md;
            }
            if (fallback) return fallback;
            // Non-schematized /rest/thread: entries[].text holds step texts.
            const stepText = (step) => {
              if (typeof step === 'string') return step;
              if (!step || typeof step !== 'object') return '';
              return (
                step.content ||
                step.text ||
                step.markdown ||
                step.output ||
                step.answer ||
                (Array.isArray(step.chunks) ? step.chunks.join('') : '') ||
                ''
              );
            };
            const plain = root?.text;
            if (typeof plain === 'string' && plain.trim().length >= 2) {
              // Sometimes a JSON-encoded step array is stringified into text.
              if (plain.trim().startsWith('[')) {
                try {
                  const parsed = JSON.parse(plain);
                  if (Array.isArray(parsed)) {
                    const joined = parsed.map(stepText).filter((s) => String(s).trim()).join('\n').trim();
                    if (joined.length >= 2) return joined;
                  }
                } catch {
                  /* use raw */
                }
              }
              return plain.trim();
            }
            if (Array.isArray(plain) && plain.length) {
              const joined = plain
                .map(stepText)
                .filter((s) => String(s).trim())
                .join('\n')
                .trim();
              if (joined) return joined;
            }
            return clean(
              root?.answer || root?.final_answer || entry?.answer || '',
            );
          };

          const parseExportMarkdown = (md) => {
            const raw = String(md || '').replace(/\r\n/g, '\n').trim();
            if (raw.length < 8) return [];
            const lines = raw.split('\n');
            const out = [];
            let question = '';
            let answerLines = [];
            const flush = () => {
              const answer = answerLines.join('\n').trim();
              const q = clean(question);
              if (q.length >= 2) {
                out.push({
                  question: q,
                  answer: answer,
                  messageId: `pplx-export-${out.length}`,
                  outlineIndex: out.length,
                });
              }
              question = '';
              answerLines = [];
            };
            for (const line of lines) {
              const t = line.trim();
              if (/^#{1,3}\s+/.test(t) && !/^#{1,3}\s*\[/.test(t)) {
                const nextQ = t.replace(/^#{1,3}\s+/, '').trim();
                if (question && answerLines.length) flush();
                else if (question && !answerLines.length) question = nextQ || question;
                else question = nextQ;
                continue;
              }
              if (/^\*\*(?:human|user|you|问)\*\*[:：]?\s*/i.test(t)) {
                if (question && answerLines.length) flush();
                question = t.replace(/^\*\*(?:human|user|you|问)\*\*[:：]?\s*/i, '');
                continue;
              }
              if (/^\*\*(?:assistant|ai|perplexity|答)\*\*[:：]?\s*/i.test(t)) {
                answerLines.push(t.replace(/^\*\*(?:assistant|ai|perplexity|答)\*\*[:：]?\s*/i, ''));
                continue;
              }
              if (/^\[\^\d/.test(t) || /^---+$/.test(t)) continue;
              if (!question) {
                if (t && !t.startsWith('[')) question = t;
                continue;
              }
              answerLines.push(line);
            }
            flush();
            return out.filter((p) => p.question);
          };

          const fromExport = async () => {
            // Separate cool — /rest/thread 403 on session uuid must not block export.
            const coolUntil = Number(window.__lookonPplxExportCoolUntil || 0);
            if (Date.now() < coolUntil) return null;
            const sess = location.pathname.match(/\/session\/([^/?#]+)/)?.[1];
            const slug = idCandidates().find(looksLikeSearchSlug);
            const threadUuid = sess || slug;
            if (!threadUuid) return null;
            try {
              const res = await fetch('/rest/thread/export?version=2.18&source=default', {
                method: 'POST',
                credentials: 'include',
                headers: {
                  accept: 'application/json, text/markdown, text/plain, */*',
                  'content-type': 'application/json',
                  'x-app-apiversion': '2.18',
                },
                body: JSON.stringify({
                  thread_uuid: threadUuid,
                  format: 'md',
                  filename: 'lookon-export.md',
                }),
              });
              if (res.status === 429 || res.status === 403) {
                window.__lookonPplxExportCoolUntil = Date.now() + 90_000;
                return { prompts: null, source: 'export', status: res.status };
              }
              if (!res.ok) return { prompts: null, source: 'export', status: res.status };
              const ctype = String(res.headers.get('content-type') || '');
              let md = '';
              if (/json/i.test(ctype)) {
                const data = await res.json();
                md =
                  data?.markdown ||
                  data?.content ||
                  data?.text ||
                  data?.file_content ||
                  data?.md ||
                  '';
                if (!md && data?.url) {
                  try {
                    const file = await fetch(String(data.url), { credentials: 'include' });
                    if (file.ok) md = await file.text();
                  } catch {
                    /* ignore */
                  }
                }
              } else {
                md = await res.text();
              }
              const prompts = parseExportMarkdown(md);
              return prompts.length
                ? { prompts, source: `export:${prompts.length}`, status: res.status }
                : { prompts: null, source: 'export-empty', status: res.status };
            } catch {
              return null;
            }
          };

          const isSessionPath = () => /^\/session\//i.test(location.pathname || '');
          const looksLikeSearchSlug = (s) => {
            const t = String(s || '').trim();
            if (!t || t.length < 4) return false;
            // /session/{uuid} is NOT a valid /rest/thread id (returns 403).
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) {
              return false;
            }
            return true;
          };

          const idCandidates = () => {
            const out = [];
            const push = (v, { allowUuid = false } = {}) => {
              const s = String(v || '').trim();
              if (!s || s.length < 4 || out.includes(s)) return;
              if (!allowUuid && !looksLikeSearchSlug(s) && isSessionPath()) return;
              out.push(s);
            };
            // Prefer real search slugs ahead of the raw /session uuid.
            try {
              document.querySelectorAll('a[href*="/search/"]').forEach((a) => {
                push(a.getAttribute('href')?.match(/\/search\/([^/?#]+)/)?.[1]);
              });
              push(
                document
                  .querySelector('link[rel="canonical"]')
                  ?.href?.match(/\/search\/([^/?#]+)/)?.[1],
              );
              const cachedEntries = window.__lookonPplxThreadCache?.data?.entries || [];
              for (const e of cachedEntries) {
                push(e?.thread_url_slug);
                push(e?.slug);
                push(e?.backend_uuid, { allowUuid: true });
              }
              const mapped = window.__lookonPplxSlugMap;
              const sess = location.pathname.match(/\/session\/([^/?#]+)/)?.[1];
              if (mapped && sess && mapped[sess]) push(mapped[sess]);
              const next = document.getElementById('__NEXT_DATA__')?.textContent;
              if (next) {
                const m = next.match(/"thread_url_slug"\s*:\s*"([^"]+)"/g);
                (m || []).forEach((hit) => push(hit.match(/:\s*"([^"]+)"/)?.[1]));
              }
              // React fiber often carries thread_url_slug even on /session/ routes.
              const seeds = [
                document.querySelector('main'),
                document.querySelector('[data-workflow-entry]'),
                document.body,
              ].filter(Boolean);
              for (const el of seeds) {
                const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
                let f = fk ? el[fk] : null;
                for (let d = 0; f && d < 60; d++, f = f.return) {
                  const props = f.memoizedProps;
                  if (!props || typeof props !== 'object') continue;
                  push(props.thread_url_slug || props.threadUrlSlug || props.slug);
                  const meta = props.thread_metadata || props.threadMetadata || props.thread;
                  if (meta && typeof meta === 'object') {
                    push(meta.thread_url_slug || meta.slug || meta.url_slug);
                  }
                }
              }
              push(location.pathname.match(/\/search\/([^/?#]+)/)?.[1]);
            } catch {
              /* ignore */
            }
            // Only use the caller id when it looks like a search slug (not session uuid).
            if (looksLikeSearchSlug(id) || !isSessionPath()) push(id, { allowUuid: true });
            return out;
          };

          /** Map /session/{context_uuid} → search slug via recent-thread list (once). */
          const resolveSlugFromSessionList = async () => {
            const uuid = location.pathname.match(/\/session\/([^/?#]+)/)?.[1];
            if (!uuid) return null;
            window.__lookonPplxSlugMap = window.__lookonPplxSlugMap || {};
            if (window.__lookonPplxSlugMap[uuid]) return window.__lookonPplxSlugMap[uuid];
            const cool = Number(window.__lookonPplxListCoolUntil || 0);
            if (Date.now() < cool) return null;
            try {
              const res = await fetch(
                '/rest/thread/list_ask_threads?version=2.18&source=default',
                {
                  method: 'POST',
                  credentials: 'include',
                  headers: {
                    accept: 'application/json',
                    'content-type': 'application/json',
                    'x-app-apiversion': '2.18',
                  },
                  body: JSON.stringify({
                    limit: 40,
                    ascending: false,
                    offset: 0,
                    search_term: '',
                    exclude_asi: false,
                  }),
                },
              );
              if (res.status === 429 || res.status === 403) {
                window.__lookonPplxListCoolUntil = Date.now() + 90_000;
                return null;
              }
              if (!res.ok) return null;
              const data = await res.json();
              const threads = Array.isArray(data)
                ? data
                : Array.isArray(data?.threads)
                  ? data.threads
                  : [];
              for (const t of threads) {
                if (!t || typeof t !== 'object') continue;
                const slug = String(t.slug || t.thread_url_slug || '').trim();
                if (!slug || !looksLikeSearchSlug(slug)) continue;
                const keys = [
                  t.context_uuid,
                  t.uuid,
                  t.frontend_context_uuid,
                  t.entry_uuid,
                ]
                  .map((x) => String(x || '').trim())
                  .filter(Boolean);
                for (const k of keys) window.__lookonPplxSlugMap[k] = slug;
              }
              return window.__lookonPplxSlugMap[uuid] || null;
            } catch {
              return null;
            }
          };

          const entryTimeMs = (e) => {
            const raw =
              e?.created_us ??
              e?.created_at ??
              e?.createdAt ??
              e?.created_datetime ??
              e?.last_query_datetime ??
              e?.updated_datetime ??
              e?.updated_at ??
              e?._entry?.created_at ??
              e?._entry?.createdAt;
            if (raw == null || raw === '') return 0;
            if (typeof raw === 'number') {
              if (!Number.isFinite(raw) || raw <= 0) return 0;
              if (raw > 1e14) return Math.round(raw / 1000); // µs → ms
              if (raw >= 1e12) return Math.round(raw);
              if (raw >= 1e9) return Math.round(raw * 1000);
              return 0;
            }
            const t = Date.parse(String(raw));
            return Number.isFinite(t) && t > 1e11 ? t : 0;
          };

          const fromReact = () => {
            try {
              const seeds = [
                document.querySelector('main [data-workflow-entry], [data-workflow-entry]'),
                document.querySelector('[data-workflow-final-text]'),
                document.querySelector('[class*="group/user-bubble"]'),
                document.querySelector('main'),
              ].filter(Boolean);
              let best = [];
              for (const el of seeds) {
                const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
                let f = fk ? el[fk] : null;
                for (let d = 0; f && d < 100; d++, f = f.return) {
                  const props = f.memoizedProps;
                  if (!props || typeof props !== 'object') continue;
                  for (const key of Object.keys(props)) {
                    const v = props[key];
                    if (!Array.isArray(v) || v.length < 1) continue;
                    const hasEntry = v.some(
                      (i) =>
                        i &&
                        ((i._entry && typeof i._entry.query === 'string') ||
                          typeof i.query_str === 'string' ||
                          typeof i.query === 'string'),
                    );
                    if (!hasEntry) continue;
                    const seen = new Set();
                    const out = [];
                    v.forEach((item, i) => {
                      if (!item || typeof item !== 'object') return;
                      const sender = String(item.sender || item.role || '').toLowerCase();
                      const raw =
                        item._entry?.query ||
                        item.query_str ||
                        item.query ||
                        item.prompt ||
                        '';
                      const question = clean(raw);
                      const ans = clean(
                        answerOf(item._entry || item) ||
                          item.answer ||
                          item.text ||
                          item.markdown ||
                          item._entry?.answer ||
                          '',
                      );
                      // Assistant / model turns: attach to the previous user prompt.
                      if (
                        (sender === 'assistant' ||
                          sender === 'ai' ||
                          sender === 'model' ||
                          sender === 'bot') &&
                        !question
                      ) {
                        if (ans && out.length) {
                          const last = out[out.length - 1];
                          if (!last.answer || ans.length > last.answer.length) last.answer = ans;
                        }
                        return;
                      }
                      if (sender && sender !== 'user' && sender !== 'human' && !question) return;
                      if (question.length < 2) return;
                      const idx = item._entry?.idx ?? item.idx ?? i;
                      const mid = String(
                        item._entry?.entryUuid ||
                          item.backend_uuid ||
                          item.uuid ||
                          item.id ||
                          `pplx-${idx}`,
                      );
                      if (seen.has(mid) || seen.has(question)) {
                        // Same user turn again — keep the richer answer.
                        const prev = out.find((p) => p.messageId === mid || p.question === question);
                        if (prev && ans && ans.length > String(prev.answer || '').length) {
                          prev.answer = ans;
                        }
                        return;
                      }
                      seen.add(mid);
                      seen.add(question);
                      const userCreatedAt = entryTimeMs(item._entry || item);
                      out.push({
                        question,
                        answer: ans,
                        messageId: mid,
                        outlineIndex: out.length,
                        turnIndex: Number.isFinite(Number(idx)) ? Number(idx) : i,
                        ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
                      });
                    });
                    if (out.length > best.length) {
                      best = out.sort((a, b) => (a.turnIndex ?? 0) - (b.turnIndex ?? 0));
                    }
                  }
                }
              }
              return best.length
                ? {
                    prompts: best.map((p, i) => ({ ...p, outlineIndex: i })),
                    source: `react:${best.length}`,
                  }
                : null;
            } catch {
              return null;
            }
          };

          const fromCache = () => {
            try {
              const bag = window.__lookonPplxThreadCache;
              if (!bag?.data?.entries?.length) return null;
              if (Date.now() - (bag.at || 0) > 120000) return null;
              const out = [];
              for (const e of bag.data.entries) {
                const question = clean(
                  e?.query_str || e?.query || e?.question || e?._entry?.query || '',
                );
                if (question.length < 2) continue;
                const messageId = String(
                  e?.backend_uuid || e?.entry_uuid || e?.uuid || e?.id || '',
                );
                const userCreatedAt = entryTimeMs(e);
                out.push({
                  question,
                  answer: answerOf(e),
                  messageId: messageId || `pplx-cache-${out.length}`,
                  outlineIndex: out.length,
                  ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
                });
              }
              return out.length ? { prompts: out, source: 'cache', status: 200 } : null;
            } catch {
              return null;
            }
          };

          const entriesToPrompts = (entries) => {
            const out = [];
            for (const e of entries || []) {
              const question = clean(
                e?.query_str || e?.query || e?.question || e?._entry?.query || '',
              );
              if (question.length < 2) continue;
              const messageId = String(
                e?.backend_uuid || e?.entry_uuid || e?.uuid || e?.id || '',
              );
              const userCreatedAt = entryTimeMs(e);
              out.push({
                question,
                answer: answerOf(e),
                messageId: messageId || `pplx-${out.length}`,
                outlineIndex: out.length,
                ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
              });
            }
            return out;
          };

          const mergePrompts = (...lists) => {
            const byQ = new Map();
            for (const list of lists) {
              for (const p of list || []) {
                const q = clean(p?.question);
                if (q.length < 2) continue;
                const prev = byQ.get(q);
                if (
                  !prev ||
                  String(p.answer || '').length > String(prev.answer || '').length ||
                  (p.messageId && !prev.messageId)
                ) {
                  byQ.set(q, {
                    question: q,
                    answer: String(p.answer || prev?.answer || ''),
                    messageId: String(p.messageId || prev?.messageId || ''),
                    turnIndex: Number.isFinite(p.turnIndex) ? p.turnIndex : prev?.turnIndex,
                    userCreatedAt: p.userCreatedAt || prev?.userCreatedAt,
                    createdAt: p.createdAt || prev?.createdAt || p.userCreatedAt || prev?.userCreatedAt,
                    answerCreatedAt: p.answerCreatedAt || prev?.answerCreatedAt,
                  });
                }
              }
            }
            return Array.from(byQ.values()).map((p, i) => ({
              ...p,
              messageId: p.messageId || `pplx-m-${i}`,
              outlineIndex: i,
            }));
          };

          const fromApi = async () => {
            // Cool down after 429 — bootRail retries must not keep hammering.
            // Prior 403s were often schematized+wrong-id; allow one plain retry after cool.
            const coolUntil = Number(window.__lookonPplxApiCoolUntil || 0);
            let lastStatus = Number(window.__lookonPplxApiLastStatus || 0);
            if (Date.now() < coolUntil) {
              if (!(lastStatus === 403 && !window.__lookonPplxPlainRetry)) {
                return {
                  prompts: null,
                  source: 'api-cool',
                  status: lastStatus || 429,
                };
              }
              window.__lookonPplxPlainRetry = 1;
              window.__lookonPplxApiCoolUntil = 0;
            }
            const headers = {
              accept: 'application/json',
              'x-app-apiversion': '2.18',
            };
            // Greasyfork TOC proves /session/{uuid} works on the PLAIN endpoint
            // (no with_schematized_response). Prefer pathname id, then search slug.
            const pathId = String(location.pathname.split('/').pop() || '').trim();
            let tid =
              idCandidates().find(looksLikeSearchSlug) ||
              (pathId.length >= 4 ? pathId : '') ||
              idCandidates()[0];
            if (!tid) tid = (await resolveSlugFromSessionList()) || '';
            if (!tid) return { prompts: null, source: 'api-noid', status: 0 };

            const fetchAll = async (base) => {
              const out = [];
              let cursor = '';
              for (let page = 0; page < 12; page++) {
                const res = await fetch(`${base}${cursor}`, {
                  credentials: 'include',
                  headers,
                });
                lastStatus = res.status;
                window.__lookonPplxApiLastStatus = lastStatus;
                if (res.status === 429 || res.status === 403) {
                  window.__lookonPplxApiCoolUntil = Date.now() + 90_000;
                  break;
                }
                if (!res.ok) break;
                const data = await res.json();
                const entries = Array.isArray(data?.entries)
                  ? data.entries
                  : Array.isArray(data?.thread?.entries)
                    ? data.thread.entries
                    : [];
                try {
                  if (entries.length) {
                    const prev = window.__lookonPplxThreadCache?.data?.entries || [];
                    const byKey = new Map();
                    for (const e of prev.concat(entries)) {
                      const key = String(
                        e?.backend_uuid || e?.entry_uuid || e?.uuid || e?.id || e?.query_str || '',
                      ).trim();
                      if (key) byKey.set(key, e);
                    }
                    window.__lookonPplxThreadCache = {
                      at: Date.now(),
                      path: base,
                      data: { ...data, entries: Array.from(byKey.values()) },
                    };
                  }
                } catch {
                  /* ignore */
                }
                out.push(...entriesToPrompts(entries));
                if (!data?.has_next_page || !data?.next_cursor) break;
                const next =
                  typeof data.next_cursor === 'string'
                    ? data.next_cursor
                    : JSON.stringify(data.next_cursor);
                cursor = `&cursor=${encodeURIComponent(next)}`;
              }
              return out;
            };

            try {
              // 1) Plain first — works with session uuid; often includes entries[].text.
              const plainBase =
                `/rest/thread/${encodeURIComponent(tid)}?version=2.18&source=default` +
                `&limit=100&offset=0&from_first=true`;
              let out = await fetchAll(plainBase);
              let answered = out.filter((p) => String(p.answer || '').trim().length >= 2).length;
              // 2) Schematized only when plain has questions but empty answers, and we
              //    have a search slug (schematized + session uuid historically 403'd).
              if (
                out.length &&
                answered < Math.max(1, Math.ceil(out.length * 0.5)) &&
                looksLikeSearchSlug(tid) &&
                Date.now() >= Number(window.__lookonPplxApiCoolUntil || 0)
              ) {
                const richBase =
                  `/rest/thread/${encodeURIComponent(tid)}?version=2.18&source=default` +
                  `&limit=100&offset=0&from_first=true&with_schematized_response=true&with_parent_info=true`;
                const rich = await fetchAll(richBase);
                if (rich.length) out = mergePrompts(out, rich);
                answered = out.filter((p) => String(p.answer || '').trim().length >= 2).length;
              }
              if (out.length) {
                return {
                  prompts: out,
                  source: `api:${tid.slice(0, 8)}/${answered}a`,
                  status: lastStatus,
                };
              }
            } catch {
              /* ignore */
            }
            return { prompts: null, source: 'api', status: lastStatus };
          };

          // Prefer passive sources. Still call API when questions exist but answers are empty
          // (React TOC alone used to short-circuit and leave tip-detail blank).
          const react = fromReact();
          const cached = fromCache();
          let merged = mergePrompts(react?.prompts, cached?.prompts);
          let status = 0;
          let src = merged.length ? `passive:${merged.length}` : '';
          // Session uuid is a valid plain /rest/thread id (TOC userscript uses it).
          const coolUntil = Number(window.__lookonPplxApiCoolUntil || 0);
          const canApi = Date.now() >= coolUntil;
          const answered = merged.filter((p) => String(p?.answer || '').trim().length >= 2).length;
          const needsAnswers = merged.length > 0 && answered < Math.max(1, Math.ceil(merged.length * 0.5));
          const cacheHasAnswers = (cached?.prompts || []).some(
            (p) => String(p?.answer || '').trim().length >= 2,
          );
          if (canApi && (merged.length < 2 || (needsAnswers && !cacheHasAnswers))) {
            const api = await fromApi();
            status = api?.status || 0;
            merged = mergePrompts(merged, api?.prompts);
            const nowAns = merged.filter((p) => String(p?.answer || '').trim().length >= 2).length;
            src = nowAns
              ? `merge:${merged.length}/${nowAns}a`
              : api?.source || src || 'api';
          }
          const slugReady = idCandidates().some(looksLikeSearchSlug);
          // Session uuid often cannot hit /rest/thread/{slug}; official export may still work.
          const stillNeeds =
            merged.filter((p) => String(p?.answer || '').trim().length >= 2).length <
            Math.max(1, Math.ceil((merged.length || 1) * 0.5));
          if (stillNeeds || merged.length < 2) {
            const exp = await fromExport();
            if (exp?.status) status = exp.status || status;
            if (exp?.prompts?.length) {
              merged = mergePrompts(merged, exp.prompts);
              const nowAns = merged.filter((p) => String(p?.answer || '').trim().length >= 2).length;
              src = nowAns
                ? `export:${merged.length}/${nowAns}a`
                : exp.source || src || 'export';
            } else if (!slugReady && isSessionPath() && !String(src).includes('noslug')) {
              src = (src || 'passive') + '+noslug';
            }
          } else if (!slugReady && isSessionPath()) {
            src = (src || 'passive') + '+noslug';
          } else if (!canApi && Date.now() < coolUntil) {
            src = (src || 'passive') + '+cool';
            status = Number(window.__lookonPplxApiLastStatus || 0);
          } else if (needsAnswers) {
            src = (src || 'passive') + '+noans';
          }
          if (merged.length) {
            return { prompts: merged, source: src || 'merge', status };
          }
          return { prompts: null, source: src || 'none', status };
        },
      });
      return {
        prompts: Array.isArray(result?.prompts) ? result.prompts : null,
        source: result?.source || 'none',
        status: result?.status || 0,
      };
    }
    if (msg.type === 'saved:contentFidelityStats') {
      return { ok: true, stats: getQualityStats() };
    }
    if (msg.type === 'saved:memoryUpsert') {
      if (page) {
        // Web DOM → sessions is always on; `force` kept for panel sync callers.
        if (!isAutoWebMemoryEnabled() && !msg.force) return { skipped: true, reason: 'auto_off' };
        // Page may upsert web DOM snapshots for any supported chat host.
        const conv = { ...(msg.conversation || {}) };
        conv.source = 'web';
        conv.platform = platformOf(tabUrl) || conv.platform || 'chatgpt';
        if (!PAGE_MEMORY_PLATFORMS.has(conv.platform)) throw Error('unsupported');
        // localTruth: when a desktop folder is connected for this product, skip
        // web DOM ingest entirely (unstable ids create duplicates) — including
        // force snapshots. Sync-all / family update also skip at the tab loop.
        if (await isLocalTruthPlatformConnected(conv.platform)) {
          return { skipped: true, reason: 'local_truth' };
        }
        try {
          const ext = externalIdOf(tabUrl, conv.platform);
          if (ext) conv.externalId = ext;
          conv.sourceUrl = tabUrl;
          if (!conv.title) conv.title = sender.tab?.title || '';
        } catch {
          /* keep payload */
        }
        if (!conv.externalId) throw Error('invalid');
        const out = await memoryUpsert({ conversation: conv, messages: msg.messages });
        await touchMemoryChanged().catch(() => {});
        return out;
      }
      const out = await memoryUpsert({
        conversation: msg.conversation,
        messages: msg.messages,
        replaceMessages: !!msg.replaceMessages,
      });
      await touchMemoryChanged().catch(() => {});
      return out;
    }
    if (msg.type === 'saved:memoryList') {
      const conversations = await listConversations({
        platform: msg.platform || '',
        source: msg.source || '',
        query: msg.query || '',
      });
      // Warm inverted index in background so first keyword search stays snappy.
      ensureMemoryIndex().catch(() => {});
      return { conversations };
    }
    if (msg.type === 'saved:memoryStats') {
      const [memory, bookmarks, bytes] = await Promise.all([
        summarizeMemoryStats(),
        listRecords().then((rows) => (Array.isArray(rows) ? rows.length : 0)).catch(() => 0),
        chrome.storage.local.getBytesInUse(null).catch(() => 0),
      ]);
      return {
        ...memory,
        bookmarks,
        bytes,
      };
    }
    if (msg.type === 'saved:memoryMessages') {
      const conversation = await getConversation(msg.id);
      const messages = await listMessages(msg.id);
      return { conversation, messages };
    }
    if (msg.type === 'saved:memorySearch') {
      return searchMemory(msg.query || '', {
        platform: msg.platform || '',
        source: msg.source || '',
        limit: msg.limit || 100,
        mode: msg.mode || 'strict',
        expand: msg.expand !== false,
        roleBoost: msg.roleBoost !== false,
      });
    }
    if (msg.type === 'saved:memoryDelete') {
      await deleteConversation(msg.id);
      await touchMemoryChanged().catch(() => {});
      return {};
    }
    if (msg.type === 'saved:memoryPatchMessage') {
      const row = await patchMemoryMessage(msg.id, {
        hiddenAt: msg.hiddenAt,
      });
      await touchMemoryChanged().catch(() => {});
      return { message: row };
    }
    if (msg.type === 'saved:memoryClearMessages') {
      const removed = await clearConversationMessages(msg.id);
      await touchMemoryChanged().catch(() => {});
      return { removed };
    }
    if (msg.type === 'saved:memoryClearAll') {
      const out = await clearAllMemory();
      // Write empty mirror now — do not leave a stale ChatGPT list for cache-first open.
      clearTimeout(memoryMirrorTimer);
      await writeMemoryMirror().catch(() => {});
      await touchChanged().catch(() => {});
      return out;
    }
    if (msg.type === 'saved:memoryExport') {
      return { bundle: await exportMemoryBundle() };
    }
    if (msg.type === 'saved:importCodex') {
      const files = Array.isArray(msg.files) ? msg.files : [];
      const { payloads, stats } = LookonCodexImport.buildCodexImportPayloads(files);
      let addedMessages = 0;
      let updatedMessages = 0;
      let sessionsOk = 0;
      for (const payload of payloads) {
        const out = await memoryUpsert(payload);
        sessionsOk += 1;
        addedMessages += out.added || 0;
        updatedMessages += out.updated || 0;
      }
      await touchMemoryChanged().catch(() => {});
      return {
        files: stats.files,
        sessions: sessionsOk,
        added: addedMessages,
        updated: updatedMessages,
        skippedLines: stats.skippedLines,
        errorLines: stats.errorLines,
        scannedLines: stats.scannedLines,
      };
    }
    if (msg.type === 'saved:memoryAutoStatus') {
      return { enabled: true };
    }
    if (msg.type === 'saved:memoryAutoSet') {
      // Preference removed: web DOM → sessions is always on.
      await ensureAutoWebMemoryOn();
      return { enabled: true };
    }
    if (msg.type === 'saved:save') {
      const raw = { ...(msg.record || {}) };
      if (page) {
        raw.url = tabUrl || raw.url;
        raw.platform = platformOf(tabUrl) || raw.platform || 'kimi';
        // If user already has a folder for this chat URL, drop the reply bookmark there.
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
        autoWebMemory: true,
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
  if ((msg.type === 'saved:view' || msg.type === 'saved:openMemoryManage') && page) {
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
  }
  return true;
});
