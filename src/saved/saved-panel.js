import './saved-core.js';
import './saved-i18n.js';
import '../shared/lookon-export.js';
import './saved-import-codex.js';
import './saved-import-workbuddy.js';
import './saved-import-dsh.js';
import './saved-import-minimax.js';
import './saved-import-claude.js';
import './saved-import-qwen.js';
import './saved-import-cursor.js';
import './saved-import-codebuddy.js';
import './saved-import-marvis.js';
import './saved-import-chatgpt.js';
import {
  openMarvisDbFromBlobs,
  iterateMarvisPayloads,
  closeMarvisDb,
} from './marvis-wa-sqlite.js';
import {
  openCursorDbFromBlobs,
  iterateCursorPayloads,
  closeCursorDb,
} from './cursor-wa-sqlite.js';
import {
  openOpencodeDbFromBlobs,
  iterateOpencodePayloads,
  closeOpencodeDb,
  resolveOpencodeDbBundle,
  looksLikeOpencodeDbName,
  looksLikeOpencodeWalName,
  looksLikeOpencodeShmName,
} from './opencode-wa-sqlite.js';
import {
  openOrcaDbFromBlobs,
  iterateOrcaPayloads,
  closeOrcaDb,
  resolveOrcaDbBundle,
  looksLikeOrcaDbName,
  looksLikeOrcaWalName,
  looksLikeOrcaShmName,
  ORCA_PARSER_VERSION,
} from './orca-wa-sqlite.js';
import '../shared/md-lite.js';
const renderMarkdownLite = (...args) => globalThis.LookonMdLite.renderMarkdownLite(...args);
const renderMarkdownLiteInto = (el, src) => {
  if (globalThis.LookonMdLite?.renderMarkdownLiteInto) {
    globalThis.LookonMdLite.renderMarkdownLiteInto(el, src);
    return;
  }
  if (el) el.innerHTML = renderMarkdownLite(src);
};
import {
  summarizeSearchOutcome,
  recordSearchQuery,
  recordSearchExpand,
} from '../privacy/search-metrics.js';
import { resolveCodexSessionsRoot } from './saved-codex-resolve.js';
import { acceptPickedSessionDir, pickedDirStatusKey } from './saved-dir-pick.js';
import {
  SOURCE_ADAPTERS,
  BUILTIN_SOURCE_TYPES,
  defaultSourceId,
  getSourceAdapter,
  listBuiltinAddableAdapters,
} from './saved-source-adapters.js';
import {
  loadMemorySources,
  saveMemorySources,
  upsertMemorySource,
  patchMemorySource,
  removeMemorySource,
  findSourceByType,
  connectedSources,
  latestSyncAt,
  normalizeSource,
  isRetiredSourceType,
} from './saved-memory-sources.js';
import {
  detectCustomSessionFiles,
  buildImportFilePlan,
  reconcileImportFilePlan,
  suggestCustomSchemeName,
  PARSER_META,
} from './saved-custom-detect.js';
import {
  loadCustomSchemes,
  ensureCustomSchemesMigrated,
  upsertCustomScheme,
  patchCustomSchemeDisplay,
  customStampKey as schemeStampKey,
  platformsForCustomStampKey,
  familyFromPlatform,
} from './saved-custom-schemes.js';
import {
  WEB_AGENT_REGISTRY,
  LOCAL_CONNECT_RETIRED,
  LOCAL_ONLY_FAMILIES,
  isAddableChatFamily,
  isVideoFamily,
  loadWebAgentRuntime,
  patchWebAgentRuntime,
  loadPinnedAgents,
  pinAgent,
  buildFamilySourcesView,
  formatAgentSummaryText,
  formatLastResultSummary,
  primaryActionLabel,
  familyOfPlatform,
  localTypesForFamily,
  splitCatalogBySyncLane,
} from './saved-family-sources.js';
import { decompress as zstdDecompress } from '../shared/fzstd.mjs';
import { loadUiLang, getUiLang, t as uiT } from '../i18n/i18n.js';
import {
  CATALOG_STYLE_KEY,
  normalizeCatalogStyle,
} from '../shared/catalog-acts-core.js';
import {
  conversationActivityMs,
  conversationFilterMs,
} from './saved-memory-time.js';
import {
  canJumpSourceUrl,
  resolveStorageBadge,
  STORAGE_BADGE,
} from './saved-memory-ux.js';
import {
  geminiImportChipRatio,
  geminiLocalImportProgress,
  isGeminiHardStopPause,
  isGeminiRetryablePause,
  mergeGeminiImportProgress,
} from './saved-gemini-api.js';
import {
  resolveSqliteSource,
  filterFilesForSqliteProduct,
  filePathLabel,
} from './sqlite-source-resolver.js';
import { applyOpenConsistency, DB_PARSER_VERSION, JSONL_PARSER_VERSION } from './sync-payload.js';
import {
  checkDbBundleUnchanged,
  saveDbFingerprint,
  resolveJsonlFileFingerprint,
} from './sync-fingerprint.js';
import { resolveUiSourceKind } from './session-identity.js';

const panel = document.getElementById('sheetSaved');
const entry = document.getElementById('btnSaved');
let records = [];
let folders = [];
let conversations = [];
let conversationMessages = [];
let query = '';
let platform = '';
/** Inclusive start date YYYY-MM-DD (empty = no lower bound). */
let since = '';
/** Inclusive end date YYYY-MM-DD (empty = no upper bound). */
let until = '';
/** Active quick preset: '' | '1d' | '7d' | '30d'. */
let datePreset = '';
/** Month shown in the compact date-range calendar (1st of month). */
let dateCalCursor = new Date();
dateCalCursor = new Date(dateCalCursor.getFullYear(), dateCalCursor.getMonth(), 1);
/** Newest → oldest when true. */
let sortNewestFirst = true;
/** '' | 'user' | 'assistant' — filter bookmarks / transcript by role. */
let roleFilter = '';
/** '' | 'local' | 'web' — filter memory sessions by source kind. */
let sourceKindFilter = '';
let focusId = null;
let openFolderId = null;
/** Bookmark detail drill-in (list cards stay 2 lines; click opens this). */
let openBookmarkId = null;
let openConversationId = null;
/** Show soft-hidden messages in the open transcript. */
let showHiddenMessages = false;
let exportRecord = null;
let renderVersion = 0;
/** 'memory' | 'bookmarks' */
let viewMode = 'memory';
let autoWebMemory = true;
/** Background Codex import — user can keep browsing. */
let importBusy = false;
/** Gemini RPC history import in flight (panel loop) — blocks stacked Update/导入历史. */
let geminiImportRunning = false;
/** While Gemini is rate-limited, quietly sync other rail agents once per cool window. */
let geminiWaitOtherSyncBusy = false;
/** @type {string} */
let geminiWaitOtherSyncCoolKey = '';
let importChipHidden = false;
let importChipTimer = 0;
/** Shared with ChatGPT page FAB: 'all' | platform id */
const MEMORY_AGENT_FILTER_KEY = 'lookon_memory_agent_filter';
const MEMORY_OPEN_MANAGE_KEY = 'lookon_memory_open_manage';
/** Families whose chat pages the user has opened (icons appear only after visit). */
const MEMORY_VISITED_AGENTS_KEY = 'lookon_memory_visited_agents_v2';
/** Optional: open manage focused on a family / source type. */
const MEMORY_MANAGE_FOCUS_KEY = 'lookon_memory_manage_focus';
/** First-visit guide to add a local session folder (会话库). */
const MEMORY_ONBOARD_KEY = 'lookon_memory_onboarded_v1';
/** Shared with sidepanel: entry tip → inside saved → done. */
const SAVED_COACH_KEY = 'lookon_saved_coach_v1';
/** @type {boolean} */
let memoryOnboarded = false;
/** @type {string} */
let savedCoachStage = '';
/** Open library → silent sync authorized ChatGPT local jsonl folder (Codex sessions). */
const AUTO_LOCAL_JSONL_KEY = 'lookon_memory_auto_local_jsonl';
const AUTO_LOCAL_JSONL_AT_KEY = 'lookon_memory_auto_local_jsonl_at';
const AUTO_LOCAL_JSONL_MIN_MS = 90_000;
const AUTO_WB_JSONL_KEY = 'lookon_memory_auto_workbuddy_jsonl';
const AUTO_WB_JSONL_AT_KEY = 'lookon_memory_auto_workbuddy_jsonl_at';
const AUTO_DSH_JSONL_KEY = 'lookon_memory_auto_dsh_jsonl';
const AUTO_DSH_JSONL_AT_KEY = 'lookon_memory_auto_dsh_jsonl_at';
const AUTO_MM_JSONL_KEY = 'lookon_memory_auto_minimax_jsonl';
const AUTO_MM_JSONL_AT_KEY = 'lookon_memory_auto_minimax_jsonl_at';
const AUTO_CLAUDE_JSONL_KEY = 'lookon_memory_auto_claude_jsonl';
const AUTO_CLAUDE_JSONL_AT_KEY = 'lookon_memory_auto_claude_jsonl_at';
const AUTO_QWEN_JSONL_KEY = 'lookon_memory_auto_qwen_jsonl';
const AUTO_QWEN_JSONL_AT_KEY = 'lookon_memory_auto_qwen_jsonl_at';
const AUTO_CURSOR_JSONL_KEY = 'lookon_memory_auto_cursor_jsonl';
const AUTO_CURSOR_JSONL_AT_KEY = 'lookon_memory_auto_cursor_jsonl_at';
const AUTO_CODEBUDDY_JSONL_KEY = 'lookon_memory_auto_codebuddy_jsonl';
const AUTO_CODEBUDDY_JSONL_AT_KEY = 'lookon_memory_auto_codebuddy_jsonl_at';
const AUTO_MARVIS_JSONL_KEY = 'lookon_memory_auto_marvis_jsonl';
const AUTO_MARVIS_JSONL_AT_KEY = 'lookon_memory_auto_marvis_jsonl_at';
const AUTO_OPENCODE_JSONL_KEY = 'lookon_memory_auto_opencode_jsonl';
const AUTO_OPENCODE_JSONL_AT_KEY = 'lookon_memory_auto_opencode_jsonl_at';
const AUTO_ORCA_JSONL_KEY = 'lookon_memory_auto_orca_jsonl';
const AUTO_ORCA_JSONL_AT_KEY = 'lookon_memory_auto_orca_jsonl_at';
/** Per-file size:mtime map so quiet/manual jsonl sync only re-reads changed sessions. */
const JSONL_FP_KEY = 'lookon_jsonl_import_fp_v1';
/** Lightweight Codex connection summary (not a full memorySources store). */
const CODEX_SOURCE_KEY = 'lookon_memory_source_codex';
/** Last painted snapshot — open paints this first; IDB refresh runs in background. */
const PANEL_CACHE_KEY = 'lookon_saved_panel_cache_v1';
const BOOKMARK_MIRROR_KEY = 'lookon_saved_mirror';
const MEMORY_MIRROR_KEY = 'lookon_memory_list_mirror';
/** After「清空记忆」, skip quiet auto-sync until the user explicitly syncs. */
const MEMORY_CLEAR_HOLD_KEY = 'lookon_memory_clear_hold_v1';
/**
 * Once per browser session: quiet folder→DB sync after restart.
 * chrome.storage.session clears when the browser quits — everyday panel opens stay quiet.
 */
const STARTUP_SYNC_DONE_KEY = 'lookon_memory_startup_sync_v1';
/** Keep transcript cache small enough for chrome.storage.local. */
const MAX_CACHED_MESSAGES = 80;
let listFingerprint = '';
let openConvMsgFp = '';
let panelSyncBusy = false;
let panelSyncQueued = false;
/** Selected agent families; empty = all. Multi-select from the filter pop. */
let memoryAgentFilters = [];
/** Draft agent multi-select inside the date pop (committed on Apply). */
let draftAgentFilters = [];
/** @type {Set<string>} */
let visitedAgents = new Set();
let autoLocalJsonl = true;
let autoWbJsonl = true;
let autoDshJsonl = true;
let autoMmJsonl = true;
let autoClaudeJsonl = true;
/** Family that owns the current #savedStatus FS-reauth copy (only when actually written). */
let statusOwnerFamily = '';
let autoQwenJsonl = true;
let autoCursorJsonl = true;
let autoCodebuddyJsonl = true;
let autoMarvisJsonl = true;
let autoOpencodeJsonl = true;
let autoOrcaJsonl = true;
/** @type {{ connected?: boolean, displayName?: string, permission?: string, lastSyncAt?: number, lastResult?: object, autoEnabled?: boolean, needsReauth?: boolean }} */
let codexSource = {};
/**
 * In-document only: FS Access often returns queryPermission 'prompt' until
 * requestPermission runs with a user gesture. Quiet probes must not persist
 * needsReauth for that — only show the banner until revive succeeds.
 */
let codexAwaitingGesture = false;
/** @type {import('./saved-memory-sources.js').MemorySource[]} */
let memorySources = [];
/** @type {import('./saved-custom-schemes.js').CustomSessionScheme[]} */
let customSchemes = [];
/** Source id whose overflow menu is open. */
let activeSourceMenuId = '';
/** @type {Record<string, object>} */
let webAgentRuntime = {};
/** @type {string[]} */
let pinnedAgents = [];
/** Expanded agent family id in 「管理 AI」. */
let expandedAgentFamily = '';
/** Families whose local folder is the sync source of truth (skip web DOM on update). */
const LOCAL_TRUTH_TYPES = new Set(['dsh', 'minimax', 'workbuddy', 'marvis', 'opencode', 'orca']);

const tr = (key) => {
  const raw = String(getUiLang() || 'en');
  const base = raw.split(/[-_]/)[0];
  const pack = LookonSavedStrings[raw] || LookonSavedStrings[base] || LookonSavedStrings.en;
  if (pack && pack[key] != null && pack[key] !== '') return pack[key];
  // Fall back to main UI i18n (Doubao / Yuanbao agent names, etc.).
  try {
    const v = uiT(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return key;
};

/** Like tr(), but never returns the raw key (so `tr(k) || fallback` works). */
const trOr = (key, fallback) => {
  const v = tr(key);
  if (v && v !== key) return v;
  return fallback;
};

const SVG = {
  all: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  sourceWeb:
    '<svg class="saved-source-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18"/><path d="M12 3a15 15 0 0 0 0 18"/></svg>',
  sourceLocal:
    '<svg class="saved-source-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  kimi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/></svg>',
  chatgpt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 3 5 7v5c0 4 3 7 7 9 4-2 7-5 7-9V7l-7-4Z"/></svg>',
  gemini: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 3v6M12 15v6M3 12h6M15 12h6M6.5 6.5l4 4M13.5 13.5l4 4M17.5 6.5l-4 4M10.5 13.5l-4 4"/></svg>',
  deepseek: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 16c4-8 12-8 16 0"/><path d="M7 12c3-5 7-5 10 0"/><circle cx="12" cy="18" r="1.5"/></svg>',
  doubao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><ellipse cx="12" cy="13" rx="7" ry="8"/><path d="M9 7c1-2 5-2 6 0"/></svg>',
  yuanbao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M8 12h8M10 9h4M10 15h4"/></svg>',
  codex: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 7h8v10H8z"/><path d="M10 4h4M10 20h4M7 10H5M7 14H5M19 10h-2M19 14h-2"/></svg>',
  workbuddy:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 8h16v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8z"/><path d="M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M9 13h6"/></svg>',
  minimax:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 18 8 6l4 8 4-8 4 12"/><path d="M6 18h12"/></svg>',
  perplexity:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M8 12h8M9.5 8.5 14.5 15.5M14.5 8.5 9.5 15.5"/></svg>',
  selection: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5h6v6H5zM13 13h6v6h-6z"/><path d="M9 15H7a2 2 0 0 1-2-2V7"/></svg>',
  youtube:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="3"/><path d="m10 9 6 3-6 3V9z"/></svg>',
  bilibili:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="12" rx="2"/><path d="m8 4 2 3M16 4l-2 3M8 12h.01M16 12h.01"/></svg>',
  folder:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',
  /** Fallback only — PROVIDER_ICON_FILE.custom → agent.png (never Codex.png). */
  custom:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><path d="M6.5 6.5 8.5 8.5M15.5 15.5l2 2M17.5 6.5 15.5 8.5M8.5 15.5l-2 2"/><circle cx="12" cy="12" r="3.5"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M15 6 9 12l6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
};

/** Brand marks under icons/providers/ — same files as sidepanel providers. */
const PROVIDER_ICON_FILE = {
  ...Object.fromEntries(globalThis.LookonSavedCore.AGENTS.map(({ id, icon }) => [id, icon])),
  // Knocked-out black orca; CSS .is-mono-ink inverts on dark theme.
  dsh: 'Dsh.png',
  doubao_agent: '豆包.png',
  codex: 'Codex.png',
  claude: 'Claude.png',
  qwen: 'Qwen.png',
  cursor: 'Cursor.png',
  // CodeBuddy brand mark (not WorkBuddy — separate product / provider).
  codebuddy: 'CodeBuddy.png',
  marvis: 'Marvis.png',
  opencode: 'opencode.png',
  orca: 'orca.png',
  // Distinct robot mark — never Codex.png cloud (>_).
  custom: 'agent.png',
};

function providerIconHtml(id) {
  const file = PROVIDER_ICON_FILE[id];
  if (file) {
    // Monochrome ink logos (black body) need invert under dark theme.
    const mono = id === 'dsh' ? ' is-mono-ink' : '';
    return `<img class="saved-provider-ico${mono}" src="icons/providers/${file}" alt="" draggable="false" />`;
  }
  return SVG[id] || SVG.selection;
}

const PLATFORM_META = {
  kimi: { label: 'Kimi', icon: () => providerIconHtml('kimi') },
  chatgpt: { label: 'ChatGPT', icon: () => providerIconHtml('chatgpt') },
  gemini: { label: 'Gemini', icon: () => providerIconHtml('gemini') },
  deepseek: { label: 'DeepSeek', icon: () => providerIconHtml('deepseek') },
  dsh: { label: 'DeepSeek Harness', icon: () => providerIconHtml('dsh') },
  doubao: {
    labelKey: 'catalogAgentDoubao',
    label: '豆包',
    icon: () => providerIconHtml('doubao'),
  },
  doubao_agent: {
    labelKey: 'catalogAgentDoubaoAgent',
    label: '豆包客户端',
    icon: () => providerIconHtml('doubao_agent'),
  },
  yuanbao: {
    labelKey: 'catalogAgentYuanbao',
    label: '元宝',
    icon: () => providerIconHtml('yuanbao'),
  },
  codex: { label: 'Codex', icon: () => providerIconHtml('codex') },
  workbuddy: { label: 'WorkBuddy', icon: () => providerIconHtml('workbuddy') },
  marvis: { label: 'Marvis', icon: () => providerIconHtml('marvis') },
  opencode: { label: 'OpenCode', icon: () => providerIconHtml('opencode') },
  orca: { label: 'Orca', icon: () => providerIconHtml('orca') },
  minimax: { label: 'MiniMax', icon: () => providerIconHtml('minimax') },
  claude: { label: 'Claude', icon: () => providerIconHtml('claude') },
  qwen: { label: 'Qwen Code', icon: () => providerIconHtml('qwen') },
  cursor: { label: 'Cursor', icon: () => providerIconHtml('cursor') },
  codebuddy: { label: 'CodeBuddy', icon: () => providerIconHtml('codebuddy') },
  perplexity: { label: 'Perplexity', icon: () => providerIconHtml('perplexity') },
  custom: { labelKey: 'customAgentCustom', icon: () => providerIconHtml('custom') },
  selection: { labelKey: 'selection', icon: () => SVG.selection },
  youtube: { label: 'YouTube', icon: () => providerIconHtml('youtube') },
  bilibili: { label: 'Bilibili', icon: () => providerIconHtml('bilibili') },
  ted: { label: 'TED', icon: () => providerIconHtml('ted') },
  khan: { label: 'Khan Academy', icon: () => providerIconHtml('khan') },
};

async function request(type, payload = {}) {
  const out = await chrome.runtime.sendMessage({ type: `saved:${type}`, ...payload });
  if (!out?.ok) throw Error(out?.error || 'failed');
  return out;
}

function isImportProgressChipVisible() {
  const chip = document.getElementById('savedImportChip');
  return !!(chip && !chip.hidden && !chip.classList.contains('is-done'));
}

function looksLikeReauthStatus(text) {
  return /需要重新授权|re-?auth|电脑版需要|desktop needs reauth/i.test(String(text || ''));
}

/** Hide #savedStatus card (progress chip is the single surface). */
function clearSavedStatusCard() {
  const s = document.getElementById('savedStatus');
  if (!s) return;
  s.textContent = '';
  s.hidden = true;
  s.classList.remove('is-on', 'is-reauth');
  s.removeAttribute('role');
  s.removeAttribute('tabindex');
  s.title = '';
  statusOwnerFamily = '';
}

function paintStatusReauthAffordances(el, value) {
  if (!el) return;
  const reauth = !!value && looksLikeReauthStatus(value);
  el.classList.toggle('is-reauth', reauth);
  if (reauth) {
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.title = tr('agentActionReauth') || '点此重新授权';
  } else {
    el.removeAttribute('role');
    el.removeAttribute('tabindex');
    el.title = '';
  }
}

function status(text, { force = false, family = '' } = {}) {
  const value = String(text || '').trim();
  const s = document.getElementById('savedStatus');
  // Keep main status quiet while background import chip is showing progress,
  // unless the caller forces an update (explicit user sync / clear).
  // Ownership tracks only what is actually painted — never update when importBusy blocks.
  // Progress chip owns the single card — skip twin interim status (keep reauth / clear).
  const chipBusy = isImportProgressChipVisible();
  const paintMain = !chipBusy || !value || looksLikeReauthStatus(value);
  if (s && (force || !importBusy)) {
    if (!paintMain) {
      clearSavedStatusCard();
    } else {
      s.textContent = value;
      s.hidden = !value;
      s.classList.toggle('is-on', !!value);
      statusOwnerFamily = value ? String(family || '') : '';
      paintStatusReauthAffordances(s, value);
    }
  }
  // Mirror into manage / stats status lines — never scrollIntoView.
  // #savedManageStatus sits below「添加 AI」; Sync Now used to jump the page
  // there instead of looking like a sync started.
  const m = document.getElementById('savedManageStatus');
  if (m && isManageOpen()) {
    m.textContent = value;
  }
  const stats = document.getElementById('savedStatsStatus');
  if (stats && isStatsOpen()) {
    stats.textContent = value;
  }
}

/** Wait out a quiet/background import so an explicit Sync Now is not a no-op. */
async function waitForImportIdle({ timeoutMs = 120_000 } = {}) {
  const start = Date.now();
  while (importBusy && Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 200));
  }
  return !importBusy;
}

async function armMemoryClearHold() {
  try {
    await chrome.storage.local.set({ [MEMORY_CLEAR_HOLD_KEY]: Date.now() });
  } catch {
    /* ignore */
  }
}

async function releaseMemoryClearHold() {
  try {
    await chrome.storage.local.remove(MEMORY_CLEAR_HOLD_KEY);
  } catch {
    /* ignore */
  }
}

async function isMemoryClearHoldActive() {
  try {
    const data = await chrome.storage.local.get(MEMORY_CLEAR_HOLD_KEY);
    return !!data?.[MEMORY_CLEAR_HOLD_KEY];
  } catch {
    return false;
  }
}

/** Drop in-memory + chrome.storage snapshots so ChatGPT cannot flash back after clear. */
async function wipeMemoryUiCaches() {
  conversations = [];
  conversationMessages = [];
  openConversationId = null;
  openConvMsgFp = '';
  listFingerprint = '';
  try {
    const prev = (await chrome.storage.local.get(PANEL_CACHE_KEY))[PANEL_CACHE_KEY] || {};
    await chrome.storage.local.set({
      [PANEL_CACHE_KEY]: {
        at: Date.now(),
        memory: { conversations: [], openConversationId: null, messages: [] },
        bookmarks: prev.bookmarks || { records: [], folders: [] },
      },
      [MEMORY_MIRROR_KEY]: { at: Date.now(), conversations: [] },
    });
  } catch {
    /* ignore */
  }
}

function isPrefsPageOpen(pageId) {
  const prefs = document.getElementById('sheetPrefs');
  const page = document.querySelector(
    `#prefsBody .pref-page[data-pref-page="${String(pageId || '')}"]`,
  );
  return !!(prefs && !prefs.hidden && page && !page.hidden);
}

function isManageOpen() {
  return isPrefsPageOpen('memory');
}

function isStatsOpen() {
  // Prefs rail id stays "page"; label is 数据统计.
  return isPrefsPageOpen('page');
}

/** Scroll to the inline「添加 AI」catalog on the manage page (no popup sheet). */
function scrollToAddAgents() {
  closeAgentAddSheet();
  const view = currentFamilySourcesView();
  if (!view.catalog.length) {
    status(tr('agentAddEmpty') || '可添加的 AI 都在「我的 Agent」里了', { force: true });
  }
  const target =
    document.getElementById('lblAgentAdd') ||
    document.getElementById('savedAgentAddInline') ||
    document.getElementById('savedSourcesList');
  target?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
}

/** Full source manager lives in Settings → 会话库管理. */
function openManage({ focusFamily = '', openPicker = false } = {}) {
  paintLabels();
  // sheetSaved stacks above sheetPrefs (same z-index, later in DOM) — hide it or
  // the gear click looks like a no-op.
  if (panel && !panel.hidden) {
    closeExportPop();
    closeSourcePicker();
    closeSourceMenu();
    panel.hidden = true;
  }
  const openPrefs = globalThis.LookonOpenPrefsPage;
  if (typeof openPrefs === 'function') {
    openPrefs('memory');
  } else {
    chrome.storage.local.set({ lookon_prefs_open_memory: Date.now() }).catch(() => {});
  }
  const fam = familyOfAgentId(focusFamily);
  if (fam) expandedAgentFamily = fam;
  paintSourcesCenter();
  requestAnimationFrame(() => {
    if (openPicker) {
      scrollToAddAgents();
    }
    if (!fam) return;
    const card = document.querySelector(
      `#savedSourcesList [data-agent-family="${CSS.escape(fam)}"]`,
    );
    const target =
      card || document.getElementById('lblAgentMine') || document.getElementById('savedSourcesList');
    target?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  });
}

function closeManage() {
  closeSourcePicker();
  closeConnectGuide();
  closeCustomSetup();
  closeSourceMenu();
  closeAgentAddSheet();
  closeAgentAddConfirm(false);
  const m = document.getElementById('savedManageStatus');
  if (m) m.textContent = '';
  const stats = document.getElementById('savedStatsStatus');
  if (stats) stats.textContent = '';
}

/** Open the sync/pause/… menu for a linked local source (agent header). */
function openAgentSourceMenu() {
  const memoryAgentFilter = primaryMemoryAgent();
  if (viewMode !== 'memory' || memoryAgentFilter === 'all') return;
  const sourceType = sourceTypeForFamily(memoryAgentFilter);
  if (!sourceType) return;
  const source = findSourceByType(memorySources, sourceType);
  if (!source?.displayName) return;
  const anchor = document.getElementById('btnTranscriptManage') || null;
  openSourceMenu(source.id, { anchorEl: anchor });
}

/** Clear #savedStatus when it mirrors the import chip (avoids twin cards). */
function clearStatusIfMatches(text) {
  const value = String(text || '').trim();
  if (!value) return;
  const s = document.getElementById('savedStatus');
  if (s && String(s.textContent || '').trim() === value) clearSavedStatusCard();
}

function setImportChip({ text, ratio = null, done = false, forceShow = false } = {}) {
  const chip = document.getElementById('savedImportChip');
  const label = document.getElementById('savedImportChipText');
  const bar = document.getElementById('savedImportBar');
  if (!chip || !label) return;
  if (forceShow) importChipHidden = false;
  if (importChipHidden && !done) {
    chip.hidden = true;
    return;
  }
  chip.hidden = false;
  chip.classList.toggle('is-done', !!done);
  label.textContent = text || '';
  // One card only: progress chip always replaces the interim status strip
  // (locate / loading / sync text must not stack as twins).
  clearSavedStatusCard();
  if (done) {
    // Web sync / chip done clears the bar; restore local FS reauth from need_auth truth.
    restoreLocalReauthStatusForCurrentRail();
  }
  if (bar) {
    if (ratio == null) bar.style.width = done ? '100%' : bar.style.width || '0%';
    else bar.style.width = `${Math.max(0, Math.min(100, Math.round(ratio * 100)))}%`;
  }
  clearTimeout(importChipTimer);
  if (done) {
    importChipTimer = setTimeout(() => {
      chip.hidden = true;
      chip.classList.remove('is-done');
      restoreLocalReauthStatusForCurrentRail();
    }, 3200);
  }
}

function hideImportChip() {
  importChipHidden = true;
  const chip = document.getElementById('savedImportChip');
  if (chip) chip.hidden = true;
  clearTimeout(importChipTimer);
  clearSavedStatusCard();
}

function displayTitle(conv) {
  let t = String(conv?.title || '').trim();
  if (/environment_context/i.test(t.slice(0, 48))) {
    t = t
      .replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (!t || /^</.test(t)) {
    const ms = conversationActivityMs(conv);
    const when = ms ? new Date(ms).toLocaleDateString() : '';
    return [platformLabel(conv?.platform) || conv?.platform || 'Session', when].filter(Boolean).join(' · ');
  }
  return clipText(t, 72);
}

/** List/transcript time — source activity; annotate first_seen / unknown. */
function conversationWhenLabel(conv) {
  const src = String(conv?.timeSource || '');
  const ms = conversationActivityMs(conv);
  if (!ms) return tr('timeUnknown') || '时间未知';
  const base = shortWhen(ms) || formatRelativeShort(ms);
  if (src === 'first_seen' || src === 'unknown') {
    const prefix = tr('timeFirstSeen') || '首次收录';
    return base ? `${prefix} · ${base}` : prefix;
  }
  return base;
}

function shortWhen(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function isOpen() {
  return !!(panel && !panel.hidden);
}

function close() {
  if (!panel) return;
  const wasOpen = !panel.hidden;
  closeDatePop();
  closeExportPop();
  closeManage();
  panel.hidden = true;
  // Only reclaim focus when we actually closed the sheet — ensureChatViewForAsk
  // calls close() on every #q click/focus and must not yank focus to the entry btn.
  if (wasOpen) entry?.focus();
}

function platformLabel(id) {
  // Retired sources: no product branding (e.g. removed Trae).
  if (LOCAL_CONNECT_RETIRED.has(id)) return 'AI';
  const meta = PLATFORM_META[id];
  if (!meta) return id;
  return meta.labelKey ? tr(meta.labelKey) : meta.label;
}

function paintLabels() {
  const bookmarkOpen = viewMode === 'bookmarks' && !!openBookmarkId;
  const folderOpen = viewMode === 'bookmarks' && !!openFolderId && !bookmarkOpen;
  const drillOpen = viewMode === 'bookmarks' && (!!openFolderId || !!openBookmarkId);
  const openBm = bookmarkOpen ? records.find((r) => r.id === openBookmarkId) : null;
  const title =
    viewMode === 'memory'
      ? tr('memorySessions')
      : bookmarkOpen
        ? cardHeadline(openBm || { title: tr('saved') })
        : folderOpen
          ? folderById(openFolderId)?.title || tr('saved')
          : tr('saved');
  setText('savedTitle', title);
  document.getElementById('sheetSaved')?.classList.toggle('is-folder-open', drillOpen);
  document.querySelector('#sheetSaved .saved-body')?.classList.toggle('is-folder-open', drillOpen);
  const chipHide = document.getElementById('btnImportChipHide');
  if (chipHide) {
    const hideLbl = tr('collapseDetail') || '…';
    chipHide.textContent = hideLbl;
    chipHide.setAttribute('aria-label', hideLbl);
  }
  const chipIdle = document.getElementById('savedImportChipText');
  // Only refresh placeholder when chip is idle/hidden (don't clobber live Syncing {i}/{n}).
  if (chipIdle && document.getElementById('savedImportChip')?.hidden) {
    chipIdle.textContent = tr('codexStatusSyncing') || '…';
  }
  const closeBtn = document.getElementById('btnSavedClose');
  if (closeBtn) closeBtn.setAttribute('aria-label', tr('close'));
  const back = document.getElementById('btnSavedBack');
  if (back) {
    // Memory uses left rail — no drill-in back. Bookmarks nest folder / detail.
    back.hidden = !drillOpen;
    back.setAttribute('aria-label', tr('folderBack'));
  }
  const search = document.getElementById('savedSearch');
  if (search) search.placeholder = tr('search');
  const cal = document.getElementById('btnSavedSince');
  if (cal) {
    cal.title = tr('dateFilter') || tr('since');
    cal.setAttribute('aria-label', tr('dateFilter') || tr('since'));
    cal.hidden = drillOpen;
    cal.classList.toggle(
      'is-on',
      !!(since || until) ||
        !sortNewestFirst ||
        !!roleFilter ||
        !!sourceKindFilter ||
        memoryAgentFilters.length > 0,
    );
  }
  setText('savedDatePopTitle', tr('dateFilter') || tr('dateRange'));
  setText('lblSavedDateRangeTitle', tr('dateRange'));
  setText('lblSavedSortDesc', tr('dateSortDesc'));
  setText('lblSavedAgentFilter', tr('agentFilter') || '选AI');
  setText('btnSavedAgentFilterClear', tr('agentFilterClear') || '清除多选');
  setText('lblSavedRoleFilter', tr('roleFilter'));
  setText('lblSavedSourceKindFilter', tr('source'));
  setText('btnSavedDateApply', tr('dateApply'));
  setText('btnSavedDateClear', tr('dateClear'));
  setText('btnSavedCalClear', tr('dateClear') || '清除');
  {
    const uiBase = String(getUiLang() || 'zh').split(/[-_]/)[0];
    setText('btnSavedCalDone', uiBase === 'zh' ? '确定' : tr('confirm') || 'Done');
    const calPrev = document.getElementById('btnSavedCalPrev');
    const calNext = document.getElementById('btnSavedCalNext');
    if (calPrev) calPrev.setAttribute('aria-label', uiBase === 'zh' ? '上个月' : 'Previous month');
    if (calNext) calNext.setAttribute('aria-label', uiBase === 'zh' ? '下个月' : 'Next month');
  }
  const agentBlock = document.getElementById('savedAgentFilterBlock');
  if (agentBlock) agentBlock.hidden = false;
  const agentGrid = document.getElementById('savedAgentFilterGrid');
  if (agentGrid) agentGrid.setAttribute('aria-label', tr('agentFilter') || '选AI');
  const sourceBlock = document.getElementById('savedSourceKindBlock');
  if (sourceBlock) sourceBlock.hidden = viewMode !== 'memory';
  const sourceGroup = document.getElementById('savedSourceKindFilter');
  if (sourceGroup) sourceGroup.setAttribute('aria-label', tr('source') || 'Source');
  paintAgentFilterPop();
  paintDateRangePanel();
  paintRoleFilterChips();
  paintSourceKindFilterChips();
  const sortEl = document.getElementById('chkSavedSortDesc');
  if (sortEl) sortEl.checked = sortNewestFirst;
  const tabs = document.getElementById('savedTabs');
  if (tabs) {
    tabs.setAttribute('aria-label', tr('saved'));
    tabs.hidden = viewMode === 'memory' || drillOpen;
  }
  const modeRow = document.getElementById('savedModeRow');
  if (modeRow) modeRow.hidden = drillOpen;
  const searchRow = document.querySelector('#sheetSaved .saved-search-row');
  if (searchRow) searchRow.hidden = drillOpen;
  const split = document.getElementById('savedMemorySplit');
  const results = document.getElementById('savedResults');
  const agentTabs = document.getElementById('savedAgentTabs');
  if (split) split.hidden = viewMode !== 'memory';
  if (results) results.hidden = viewMode === 'memory';
  if (agentTabs) agentTabs.hidden = viewMode !== 'memory' || drillOpen;
  document.getElementById('btnSavedModeMemory')?.classList.toggle('is-on', viewMode === 'memory');
  document.getElementById('btnSavedModeBookmarks')?.classList.toggle('is-on', viewMode === 'bookmarks');
  document.getElementById('btnSavedModeMemory')?.setAttribute('aria-selected', String(viewMode === 'memory'));
  document
    .getElementById('btnSavedModeBookmarks')
    ?.setAttribute('aria-selected', String(viewMode === 'bookmarks'));
  setText('btnSavedModeMemory', tr('memorySessionsTab') || tr('memorySessions'));
  setText('btnSavedModeBookmarks', tr('memoryBookmarks'));
  {
    const memTab = document.getElementById('btnSavedModeMemory');
    if (memTab) {
      memTab.setAttribute('aria-label', tr('memorySessions') || '会话记忆');
      memTab.title = tr('memorySessions') || '会话记忆';
    }
  }
  {
    const modeRow = document.getElementById('savedModeRow');
    if (modeRow) {
      modeRow.setAttribute(
        'aria-label',
        `${tr('memorySessions') || '会话记忆'} / ${tr('memoryBookmarks') || '收藏'}`,
      );
    }
  }
  {
    const hint = document.getElementById('savedStorageHint');
    if (hint) {
      const show = viewMode === 'memory' && !drillOpen;
      hint.hidden = !show;
      if (show) hint.textContent = tr('storageHint') || '';
    }
  }
  setText('lblManageAiTitle', tr('agentManageTitle') || tr('manageSectionSources'));
  setText('lblManageSources', tr('agentMineSection') || tr('manageSectionSources'));
  setText('lblSourcesImportFiles', tr('sourcesImportFiles'));
  setText('lblSourcesImportFilesSub', tr('sourcesImportFilesSub'));
  // Picker is「手动导入 / 自定义」advanced path — not a second「添加 AI」screen.
  setText('savedSourcePickerTitle', tr('sourcesAddTitle') || tr('agentActionConnect'));
  setText('savedSourcePickerLead', tr('sourcesAddLead') || tr('agentConnectDedupHint'));
  setText('btnSourcePickerBack', tr('folderBack'));
  setText('lblSourceManualSep', tr('sourcesOr'));
  setText('lblSourcePickerManual', tr('sourcesImportFiles'));
  setText('lblSourcePickerManualSub', tr('sourcesImportFilesSub'));
  if (connectGuideType && !document.getElementById('savedConnectGuide')?.hidden) {
    paintConnectGuide();
  }
  setText('lblSrcActSync', tr('sourcesSyncNow'));
  setText('lblSrcActChange', tr('codexChangeDir'));
  setText('lblSrcActChatgptExport', tr('chatgptImportExport') || '导入 ChatGPT 导出');
  setText('lblSrcActCopy', tr('copyCodexPath'));
  setText('lblSrcActFiles', tr('sourcesImportFiles'));
  setText('lblSrcActRename', tr('sourcesRename'));
  setText('lblSrcActDisconnect', tr('sourcesDisconnect'));
  // P-DOM: 「网页 DOM → 会话」manage card removed from this page.
  setText('lblManageData', tr('manageSectionData'));
  setText('btnCodexReauthBanner', tr('codexReauthBanner'));
  setText('btnClaudeSyncBanner', tr('claudeSyncBanner') || tr('sourcesSyncNow'));
  setText('btnGeminiImportBanner', tr('geminiImportBanner') || tr('geminiImportHistory') || '导入 Gemini 历史');
  setText('lblMemoryClearAll', tr('clearAllMemory'));
  {
    const setIco = (id, label) => {
      const el = document.getElementById(id);
      if (!el || !label) return;
      el.title = label;
      el.setAttribute('aria-label', label);
    };
    setIco('btnTranscriptDelete', tr('remove'));
    setIco('btnTranscriptManage', tr('agentHeroManage'));
    setIco('btnTranscriptRename', tr('editTitle'));
    setIco(
      'btnTranscriptJump',
      openConversationId &&
        canJumpSourceUrl(conversations.find((c) => c.id === openConversationId)?.sourceUrl)
        ? tr('openOriginal')
        : tr('viewLocalFull') || tr('openOriginal'),
    );
    setIco('btnTranscriptCopy', tr('copyThread'));
    setIco('btnTranscriptBookmark', tr('bookmark'));
  }
  paintHeroSourceActions();
  paintTranscriptManage();
  const empty = document.getElementById('savedTranscriptEmpty');
  if (empty && !openConversationId) empty.textContent = tr('pickSession');
  paintCodexSourceStatus();
  paintCodexReauthBanner();
  paintSourcesCenter();
  paintMemoryStats().catch(() => {});
  const clearBtnRow = document.getElementById('btnMemoryClearAll');
  if (clearBtnRow) clearBtnRow.hidden = !conversations.length;
  const manualRow = document.getElementById('savedSourcesManual');
  if (manualRow) manualRow.hidden = typeof showDirectoryPicker === 'function';
  // Entry affordance: always full "会话记忆" for title / aria (icon-only button).
  if (entry) {
    const lab = tr('memorySessions') || '会话记忆';
    entry.title = lab;
    entry.setAttribute('aria-label', lab);
  }
  setText('savedExportTitle', tr('exportOne'));
  setText('savedExportFmtLabel', tr('exportFormat'));
  setText('savedExportNameLabel', tr('exportName'));
  setText('btnSavedExportCancel', tr('close'));
  setText('btnSavedExportSave', tr('exportSave'));
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function formatStorageBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Usage tip on the manage icon (card UI removed). */
async function paintStorageUsage() {
  const manageBtn = document.getElementById('btnSavedHeroManage');
  if (!manageBtn) return;
  const manageLabel = tr('agentHeroManage') || '管理';
  try {
    const bytes = await chrome.storage.local.getBytesInUse(null);
    const sess = tr('memorySessions') || '会话';
    const marks = tr('memoryBookmarks') || '收藏';
    const tip = `${manageLabel} · ${formatStorageBytes(bytes)} · ${conversations.length} ${sess} · ${records.length} ${marks}`;
    manageBtn.title = tip;
    manageBtn.setAttribute('aria-label', manageLabel);
  } catch {
    const sess = tr('memorySessions') || '会话';
    const marks = tr('memoryBookmarks') || '收藏';
    manageBtn.title = `${manageLabel} · ${conversations.length} ${sess} · ${records.length} ${marks}`;
    manageBtn.setAttribute('aria-label', manageLabel);
  }
  paintMemoryStats().catch(() => {});
}

const STATS_BAR_COLORS = {
  codex: '#2563eb',
  chatgpt: '#10a37f',
  workbuddy: '#7c3aed',
  marvis: '#e11d48',
  dsh: '#0d9488',
  deepseek: '#4f46e5',
  minimax: '#111827',
  kimi: '#0ea5e9',
  gemini: '#4285f4',
  doubao: '#6366f1',
  doubao_agent: '#8b5cf6',
  yuanbao: '#eab308',
  perplexity: '#22d3ee',
  selection: '#94a3b8',
};

function platformStatsLabel(platform) {
  const meta = PLATFORM_META[platform];
  if (!meta) return platform || 'AI';
  if (meta.labelKey) return tr(meta.labelKey) || meta.labelKey;
  return meta.label || platform;
}

/** Settings → 数据统计: full IDB stats (not the side-panel filtered list). */
async function paintMemoryStats() {
  const summaryEl = document.getElementById('savedStatsSummary');
  const distEl = document.getElementById('savedStatsDist');
  if (!summaryEl && !distEl) return;

  let stats;
  try {
    stats = await request('memoryStats');
  } catch {
    stats = null;
  }
  if (!stats) {
    if (summaryEl) {
      summaryEl.innerHTML = `<p class="saved-stats-empty">${escapeHtml(tr('statsDistEmpty'))}</p>`;
    }
    if (distEl) distEl.replaceChildren();
    return;
  }

  const sessions = Number(stats.sessions) || 0;
  const msgTotal = Number(stats.messages) || 0;
  const bookmarks = Number(stats.bookmarks) || 0;
  const bytes = Number(stats.bytes) || 0;
  const byRows = Array.isArray(stats.byPlatform) ? stats.byPlatform : [];
  // Prefer listed platforms length so summary never drifts from the distribution rows.
  const platformCount = byRows.length || Number(stats.platforms) || 0;

  if (summaryEl) {
    const cells = [
      { label: tr('statsSessions'), value: String(sessions) },
      { label: tr('statsMessages'), value: msgTotal.toLocaleString() },
      { label: tr('statsBookmarks'), value: String(bookmarks) },
      { label: tr('statsPlatforms'), value: String(platformCount) },
      { label: tr('statsStorage'), value: formatStorageBytes(bytes) },
    ];
    summaryEl.innerHTML = cells
      .map(
        (cell) => `<div class="saved-stats-cell">
        <strong>${escapeHtml(cell.value)}</strong>
        <span>${escapeHtml(cell.label)}</span>
      </div>`,
      )
      .join('');
  }

  if (!distEl) return;
  if (!byRows.length) {
    distEl.innerHTML = `<p class="saved-stats-empty">${escapeHtml(tr('statsDistEmpty'))}</p>`;
    return;
  }
  const weightTotal = Math.max(
    1,
    byRows.reduce((n, x) => n + Math.max(Number(x.messages) || 0, Number(x.sessions) || 0), 0),
  );
  const rows = byRows.map((info) => {
    const sessionsN = Number(info.sessions) || 0;
    const messagesN = Number(info.messages) || 0;
    const weight = Math.max(messagesN, sessionsN);
    const pct = Math.round((weight / weightTotal) * 100);
    return {
      plat: String(info.platform || 'selection'),
      sessions: sessionsN,
      messages: messagesN,
      web: !!info.web,
      weight,
      pct,
    };
  });
  const sumSessions = rows.reduce((n, r) => n + r.sessions, 0);
  const sumMessages = rows.reduce((n, r) => n + r.messages, 0);

  distEl.innerHTML =
    rows
      .map((row) => {
        const ico = PLATFORM_META[row.plat]?.icon?.() || providerIconHtml(row.plat);
        const name = platformStatsLabel(row.plat);
        const meta = fillTpl(tr('statsSessionsMsgs'), {
          sessions: row.sessions,
          messages: row.messages.toLocaleString(),
        });
        const share = fillTpl(tr('statsMsgShare') || '消息占比 {pct}%', { pct: row.pct });
        const web = row.web
          ? `<span class="saved-stats-web">${escapeHtml(tr('statsWebBadge'))}</span>`
          : '';
        const color = STATS_BAR_COLORS[row.plat] || '#64748b';
        const barPct = Math.max(row.pct > 0 ? row.pct : row.sessions ? 1 : 0, 0);
        return `<div class="saved-stats-row">
        <span class="saved-stats-ico" aria-hidden="true">${ico}</span>
        <div class="saved-stats-main">
          <div class="saved-stats-top">
            <span class="saved-stats-name">${escapeHtml(name)}${web}</span>
            <span class="saved-stats-pct" title="${escapeHtml(share)}">${escapeHtml(share)}</span>
          </div>
          <div class="saved-stats-meta">${escapeHtml(meta)}</div>
          <div class="saved-stats-bar" aria-hidden="true"><i style="width:${barPct}%;background:${color}"></i></div>
        </div>
      </div>`;
      })
      .join('') +
    `<p class="saved-stats-empty">${escapeHtml(
      fillTpl(tr('statsDistTotal') || '以上合计 {platforms} 个平台 · {sessions} 会话 · {messages} 消息', {
        platforms: rows.length,
        sessions: sumSessions,
        messages: sumMessages.toLocaleString(),
      }),
    )}</p>`;
}

/** Top-level product families (not web/local). Sources stay as row badges. */
const MEMORY_AGENT_FAMILIES = {
  chatgpt: {
    id: 'chatgpt',
    platforms: ['chatgpt', 'codex'],
    icon: () => providerIconHtml('chatgpt'),
    label: () => PLATFORM_META.chatgpt.label,
  },
  workbuddy: {
    id: 'workbuddy',
    platforms: ['workbuddy'],
    icon: () => providerIconHtml('workbuddy'),
    label: () => PLATFORM_META.workbuddy.label,
  },
  marvis: {
    id: 'marvis',
    platforms: ['marvis'],
    icon: () => providerIconHtml('marvis'),
    label: () => PLATFORM_META.marvis.label,
  },
  minimax: {
    id: 'minimax',
    platforms: ['minimax'],
    icon: () => providerIconHtml('minimax'),
    label: () => PLATFORM_META.minimax.label,
  },
  claude: {
    id: 'claude',
    platforms: ['claude'],
    icon: () => providerIconHtml('claude'),
    label: () => PLATFORM_META.claude.label,
  },
  qwen: {
    id: 'qwen',
    platforms: ['qwen'],
    icon: () => providerIconHtml('qwen'),
    label: () => PLATFORM_META.qwen.label,
  },
  cursor: {
    id: 'cursor',
    platforms: ['cursor'],
    icon: () => providerIconHtml('cursor'),
    label: () => PLATFORM_META.cursor.label,
  },
  opencode: {
    id: 'opencode',
    platforms: ['opencode'],
    icon: () => providerIconHtml('opencode'),
    label: () => PLATFORM_META.opencode.label,
  },
  orca: {
    id: 'orca',
    platforms: ['orca'],
    icon: () => providerIconHtml('orca'),
    label: () => PLATFORM_META.orca.label,
  },
  codebuddy: {
    id: 'codebuddy',
    platforms: ['codebuddy'],
    icon: () => providerIconHtml('codebuddy'),
    label: () => PLATFORM_META.codebuddy.label,
  },
  kimi: {
    id: 'kimi',
    platforms: ['kimi'],
    icon: () => providerIconHtml('kimi'),
    label: () => PLATFORM_META.kimi.label,
  },
  deepseek: {
    id: 'deepseek',
    platforms: ['deepseek'],
    icon: () => providerIconHtml('deepseek'),
    label: () => PLATFORM_META.deepseek.label,
  },
  dsh: {
    id: 'dsh',
    platforms: ['dsh'],
    icon: () => providerIconHtml('dsh'),
    label: () => PLATFORM_META.dsh.label,
  },
  gemini: {
    id: 'gemini',
    platforms: ['gemini'],
    icon: () => providerIconHtml('gemini'),
    label: () => PLATFORM_META.gemini.label,
  },
  doubao: {
    id: 'doubao',
    platforms: ['doubao', 'doubao_agent'],
    icon: () => providerIconHtml('doubao'),
    label: () => platformLabel('doubao'),
  },
  yuanbao: {
    id: 'yuanbao',
    platforms: ['yuanbao'],
    icon: () => providerIconHtml('yuanbao'),
    label: () => platformLabel('yuanbao'),
  },
  perplexity: {
    id: 'perplexity',
    platforms: ['perplexity'],
    icon: () => providerIconHtml('perplexity'),
    label: () => PLATFORM_META.perplexity.label,
  },
  youtube: {
    id: 'youtube',
    platforms: ['youtube'],
    icon: () => providerIconHtml('youtube'),
    label: () => PLATFORM_META.youtube.label,
  },
  bilibili: {
    id: 'bilibili',
    platforms: ['bilibili'],
    icon: () => providerIconHtml('bilibili'),
    label: () => PLATFORM_META.bilibili.label,
  },
  custom: {
    id: 'custom',
    platforms: ['custom'],
    icon: () => {
      const hit = (memorySources || []).find((s) => s.type === 'custom' && s.icon);
      const icon = hit?.icon && hit.icon !== 'codex' ? hit.icon : 'custom';
      return providerIconHtml(icon);
    },
    label: () => {
      const hit = (memorySources || []).find((s) => s.type === 'custom' && s.name);
      return hit?.name || tr('customAgentCustom') || '自定义';
    },
  },
};

/** Agents a custom JSONL source can bind to (platform written on import). */
const CUSTOM_AGENT_BINDINGS = [
  { id: 'codex', platform: 'codex', family: 'chatgpt', label: 'ChatGPT / Codex', icon: 'codex' },
  { id: 'workbuddy', platform: 'workbuddy', family: 'workbuddy', label: 'WorkBuddy', icon: 'workbuddy' },
  { id: 'dsh', platform: 'dsh', family: 'dsh', label: 'DeepSeek Harness', icon: 'dsh' },
  { id: 'minimax', platform: 'minimax', family: 'minimax', label: 'MiniMax', icon: 'minimax' },
  { id: 'claude', platform: 'claude', family: 'claude', label: 'Claude', icon: 'claude' },
  { id: 'qwen', platform: 'qwen', family: 'qwen', label: 'Qwen Code', icon: 'qwen' },
  { id: 'cursor', platform: 'cursor', family: 'cursor', label: 'Cursor', icon: 'cursor' },
  { id: 'codebuddy', platform: 'codebuddy', family: 'codebuddy', label: 'CodeBuddy', icon: 'codebuddy' },
  { id: 'marvis', platform: 'marvis', family: 'marvis', label: 'Marvis', icon: 'marvis' },
  { id: 'kimi', platform: 'kimi', family: 'kimi', label: 'Kimi', icon: 'kimi' },
  { id: 'chatgpt', platform: 'chatgpt', family: 'chatgpt', label: 'ChatGPT', icon: 'chatgpt' },
  { id: 'gemini', platform: 'gemini', family: 'gemini', label: 'Gemini', icon: 'gemini' },
  { id: 'deepseek', platform: 'deepseek', family: 'deepseek', label: 'DeepSeek', icon: 'deepseek' },
  {
    id: 'doubao',
    platform: 'doubao',
    family: 'doubao',
    labelKey: 'catalogAgentDoubao',
    label: '豆包',
    icon: 'doubao',
  },
  {
    id: 'yuanbao',
    platform: 'yuanbao',
    family: 'yuanbao',
    labelKey: 'catalogAgentYuanbao',
    label: '元宝',
    icon: 'yuanbao',
  },
  { id: 'perplexity', platform: 'perplexity', family: 'perplexity', label: 'Perplexity', icon: 'perplexity' },
  { id: 'custom', platform: 'custom', family: 'custom', labelKey: 'customAgentCustom', subKey: 'customAgentCustomSub', icon: 'custom' },
];

const CUSTOM_ICON_CANDIDATES = [
  'custom',
  'chatgpt',
  'codex',
  'workbuddy',
  'dsh',
  'minimax',
  'claude',
  'qwen',
  'cursor',
  'codebuddy',
  'marvis',
  'kimi',
  'gemini',
  'deepseek',
  'doubao',
  'yuanbao',
  'perplexity',
];

/** @type {{ agentId: string, icon: string, name: string }} */
let customSetupDraft = { agentId: 'custom', icon: 'custom', name: '' };

function normalizeMemoryFilter(raw) {
  const v = String(raw || 'all');
  // Legacy web/local chips → ChatGPT family (OpenAI web + Codex client).
  if (v === 'web' || v === 'local' || v === 'codex' || v === 'agent') return 'chatgpt';
  // dsh stays its own family (not DeepSeek web).
  if (v === 'doubao_agent') return 'doubao';
  if (v === 'all' || MEMORY_AGENT_FAMILIES[v]) return v;
  if (PLATFORM_META[v]) return v;
  return 'all';
}

/** Normalize storage / API value → family id list (empty = all). */
function normalizeMemoryFilterList(raw) {
  if (raw == null || raw === '' || raw === 'all') return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const v = normalizeMemoryFilter(item);
    if (!v || v === 'all' || seen.has(v)) continue;
    const fam = MEMORY_AGENT_FAMILIES[v]
      ? v
      : familyOfAgentId(v) || (PLATFORM_META[v] ? v : '');
    if (!fam || seen.has(fam)) continue;
    seen.add(fam);
    out.push(fam);
  }
  return out;
}

/** Single-family actions (sync / manage / banners): one id or 'all'. */
function primaryMemoryAgent(filters = memoryAgentFilters) {
  return filters.length === 1 ? filters[0] : 'all';
}

function serializeMemoryAgentFilters(filters = memoryAgentFilters) {
  if (!filters.length) return 'all';
  if (filters.length === 1) return filters[0];
  return filters.slice();
}

function copyAgentFilters(filters = memoryAgentFilters) {
  return filters.slice();
}

/** True when the rail shows all agents, or the given family is in the multi-select. */
function railIncludesFamily(family, filters = memoryAgentFilters) {
  const fam = familyOfAgentId(family) || String(family || '');
  if (!fam) return !filters.length;
  return !filters.length || filters.includes(fam);
}

/** Map platform / adapter id → product family used in the agent rail. */
function familyOfAgentId(raw) {
  const v = normalizeMemoryFilter(raw);
  return MEMORY_AGENT_FAMILIES[v] ? v : '';
}

/** Active browser tab → product family (shared LookonSavedCore.platformFromUrl). */
function familyFromTabUrl(url) {
  return LookonSavedCore.platformFromUrl(url) || '';
}

/** Prefer the agent the user is currently browsing when opening 会话库. */
async function preferActiveTabAgentFilter() {
  try {
    // Match toolbar icon: prefer last-focused window's active tab.
    let tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tabs[0]) tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const fam = familyFromTabUrl(tabs[0]?.url);
    if (!fam || !MEMORY_AGENT_FAMILIES[fam]) return;
    await markAgentVisited(fam);
    if (memoryAgentFilters.length === 1 && memoryAgentFilters[0] === fam) return;
    memoryAgentFilters = [fam];
    try {
      await chrome.storage.local.set({ [MEMORY_AGENT_FILTER_KEY]: serializeMemoryAgentFilters() });
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

/** Local jsonl source type for a product family (if any). */
function sourceTypeForFamily(family) {
  if (family === 'chatgpt') return 'codex';
  if (family === 'workbuddy') return 'workbuddy';
  if (family === 'dsh') return 'dsh';
  if (family === 'minimax') return 'minimax';
  if (family === 'claude') return 'claude';
  if (family === 'qwen') return 'qwen';
  if (family === 'cursor') return 'cursor';
  if (family === 'codebuddy') return 'codebuddy';
  if (family === 'marvis') return 'marvis';
  if (family === 'opencode') return 'opencode';
  if (family === 'orca') return 'orca';
  if (family === 'custom') return 'custom';
  return '';
}

/** Product family for a local source type. */
function familyForSourceType(type) {
  if (type === 'codex') return 'chatgpt';
  if (type === 'workbuddy') return 'workbuddy';
  if (type === 'dsh') return 'dsh';
  if (type === 'minimax') return 'minimax';
  if (type === 'claude') return 'claude';
  if (type === 'qwen') return 'qwen';
  if (type === 'cursor') return 'cursor';
  if (type === 'codebuddy') return 'codebuddy';
  if (type === 'marvis') return 'marvis';
  if (type === 'opencode') return 'opencode';
  if (type === 'orca') return 'orca';
  if (type === 'custom') return 'custom';
  return '';
}

/** Family for a custom source's bound platform (or custom). */
function familyForCustomSource(source) {
  const plat = String(source?.platform || '').trim();
  if (!plat || plat === 'custom') return 'custom';
  if (plat === 'codex') return 'chatgpt';
  return familyOfAgentId(plat) || 'custom';
}

/** Web DOM platforms for a product family (excludes pure local-only ids like codex). */
function webPlatformsForFamily(family) {
  const fam = MEMORY_AGENT_FAMILIES[family];
  if (!fam) return null;
  const WEB = new Set([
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
  return fam.platforms.filter((p) => WEB.has(p));
}

/**
 * Miyo-style: pull Claude.ai history via session API into 会话.
 * Opens/uses a claude.ai tab; falls back to DOM sync when API fails.
 */
async function syncClaudeSessionApi({ quiet = false, fallbackDom = true } = {}) {
  if (!quiet) {
    // One progress surface only — hide status + CTA so they don't stack with the chip.
    status('', { force: true });
    const banner = document.getElementById('savedClaudeSyncBanner');
    if (banner) banner.hidden = true;
    setImportChip({
      text: fillTpl(tr('importRunning') || '同步 {i}/{n}', { i: 0, n: '…' }),
      ratio: 0.12,
      forceShow: true,
    });
  }
  let out = null;
  try {
    out = await chrome.runtime.sendMessage({ type: 'saved:memorySyncClaudeApi', quiet: !!quiet });
  } catch (err) {
    out = { ok: false, error: String(err?.message || err || 'failed') };
  }
  // Quiet + no Claude tab: background must not have opened one; just record state.
  if (out?.noTab || out?.error === 'no_tab') {
    await patchWebAgentRuntime('claude', {
      status: 'no_tabs',
      noTabs: true,
      lastError: 'no_tab',
    }).catch(() => {});
    webAgentRuntime = {
      ...webAgentRuntime,
      claude: { ...(webAgentRuntime.claude || {}), status: 'no_tabs', noTabs: true },
    };
    paintClaudeSyncBanner();
    paintSourcesCenter();
    restoreLocalReauthStatusForCurrentRail();
    return { ...out, noTab: true };
  }
  if (
    out?.needLogin ||
    out?.error === 'not_logged_in' ||
    out?.error === 'permission' ||
    out?.error === 'no_org'
  ) {
    await patchWebAgentRuntime('claude', {
      status: 'need_login',
      needLogin: true,
      lastError: 'need_login',
    }).catch(() => {});
    webAgentRuntime = { ...webAgentRuntime, claude: { ...(webAgentRuntime.claude || {}), status: 'need_login', needLogin: true } };
    if (!quiet) {
      hideImportChip();
      status('', { force: true });
      paintClaudeSyncBanner({ forceShow: true });
      restoreLocalReauthStatusForCurrentRail();
      // Explicit user update may open the site; quiet auto paths never pop a tab.
      try {
        await chrome.tabs.create({ url: 'https://claude.ai/', active: true });
      } catch {
        /* ignore */
      }
    } else {
      paintClaudeSyncBanner();
    }
    paintSourcesCenter();
    restoreLocalReauthStatusForCurrentRail();
    return { ...out, needLogin: true };
  }
  if (out?.ok && !out?.needLogin && !out?.error) {
    await markAgentVisited('claude').catch(() => {});
    // Partial = real detail/upsert errors among attempted rows — never treat
    // incremental skips (sessions < listed) as partial failure.
    const errN = Number(out.errors) || 0;
    const sessN = Number(out.sessions) || 0;
    const listedN = Number(out.listed) || 0;
    const skippedN = Number(out.skipped) || 0;
    // Partial only when some rows saved and others failed — never sessions < listed.
    const partial = !!(out.partial || (errN > 0 && sessN > 0));
    // All listed rows already stamped / nothing new — success, never「同步失败」.
    const upToDate = !!(
      out.upToDate ||
      (errN === 0 && sessN === 0 && (skippedN > 0 || listedN === 0))
    );
    const allAttemptFailed =
      errN > 0 && sessN === 0 && listedN > skippedN;
    if (allAttemptFailed) {
      // Library already has Claude rows → soft keep, not a scary hard fail.
      const hasLocal = (conversations || []).some(
        (c) => familyOfAgentId(c?.platform) === 'claude',
      );
      await patchWebAgentRuntime('claude', {
        status: hasLocal ? 'ok' : 'error',
        lastError: hasLocal ? 'keep_local' : 'partial_all_failed',
        lastSyncAt: hasLocal ? Date.now() : Number(webAgentRuntime.claude?.lastSyncAt) || 0,
      }).catch(() => {});
      if (!quiet) {
        const msg = out?.error === 'quota'
          ? tr('quota')
          : hasLocal
            ? tr('agentSyncUpToDate') || '已是最新，无需更新'
            : tr('agentSyncFailed') || '同步失败，请确认已登录后重试';
        setImportChip({ text: msg, ratio: 1, done: true, forceShow: true });
      }
      paintClaudeSyncBanner();
      paintSourcesCenter();
      return {
        ...out,
        ok: hasLocal,
        upToDate: hasLocal,
        error: out?.error === 'quota' ? 'quota' : hasLocal ? null : 'failed',
      };
    }
    await patchWebAgentRuntime('claude', {
      status: partial ? 'partial' : 'ok',
      needLogin: false,
      partial,
      noTabs: false,
      lastSyncAt: Date.now(),
      lastError: partial ? 'partial' : null,
    }).catch(() => {});
    webAgentRuntime = {
      ...webAgentRuntime,
      claude: {
        ...(webAgentRuntime.claude || {}),
        status: partial ? 'partial' : 'ok',
        needLogin: false,
        partial,
        lastSyncAt: Date.now(),
      },
    };
    if (!quiet) {
      let summary;
      if (partial) {
        summary = tr('agentSummaryPartial') || '已保存部分会话，部分历史未更新';
        if (errN) summary += ` · ${errN}`;
      } else if (upToDate) {
        summary = tr('agentSyncUpToDate') || '已是最新，无需更新';
      } else {
        summary =
          fillTpl(tr('importDoneShort') || '已同步 {sessions} 个会话', {
            sessions: sessN,
          }) + (listedN ? ` · ${listedN}` : '');
      }
      // Chip only (auto-hides); never twin with #savedStatus.
      setImportChip({ text: summary, ratio: 1, done: true, forceShow: true });
    }
    paintClaudeSyncBanner();
    paintSourcesCenter();
    return { ...out, upToDate };
  }
  // API failed — optional DOM fallback for open Claude tabs (never on quiet).
  // DOM success after API failure is partial (some history via open tabs only).
  if (fallbackDom && !quiet) {
    const dom = await syncWebDomTabsOnly('claude');
    const domOk = Number(dom?.synced) > 0;
    if (domOk) {
      await markAgentVisited('claude').catch(() => {});
      await patchWebAgentRuntime('claude', {
        status: 'partial',
        partial: true,
        needLogin: false,
        lastSyncAt: Date.now(),
        lastError: String(out?.error || 'api_failed_dom_ok'),
      }).catch(() => {});
      webAgentRuntime = {
        ...webAgentRuntime,
        claude: {
          ...(webAgentRuntime.claude || {}),
          status: 'partial',
          partial: true,
          lastSyncAt: Date.now(),
        },
      };
      setImportChip({
        text: tr('agentSummaryPartial') || '已保存部分会话，部分历史未更新',
        ratio: 1,
        done: true,
        forceShow: true,
      });
      paintClaudeSyncBanner();
      paintSourcesCenter();
      return { ...(out || {}), fallback: dom, partial: true, ok: true };
    }
    // API miss + DOM added nothing: if we already have Claude sessions, treat as up-to-date
    // (common when history was synced earlier and open tabs have nothing new).
    const hasLocal = (conversations || []).some(
      (c) => familyOfAgentId(c?.platform) === 'claude',
    );
    if (hasLocal && out?.error !== 'quota') {
      await patchWebAgentRuntime('claude', {
        status: 'ok',
        lastError: null,
        lastSyncAt: Date.now(),
      }).catch(() => {});
      setImportChip({
        text: tr('agentSyncUpToDate') || '已是最新，无需更新',
        ratio: 1,
        done: true,
        forceShow: true,
      });
      paintClaudeSyncBanner();
      paintSourcesCenter();
      return { ...(out || {}), fallback: dom, ok: true, upToDate: true };
    }
    const failMsg =
      out?.error === 'quota'
        ? tr('quota')
        : out?.error === 'permission'
          ? tr('permission') || tr('agentSyncFailed')
          : tr('agentSyncFailed') || '同步失败，请确认已登录后重试';
    setImportChip({ text: failMsg, ratio: 1, done: true, forceShow: true });
    paintClaudeSyncBanner({ forceShow: true });
    await patchWebAgentRuntime('claude', {
      status: 'error',
      lastError: String(out?.error || 'failed'),
    }).catch(() => {});
    paintSourcesCenter();
    return { ...(out || {}), fallback: dom, ok: false };
  }
  // Quiet / no-DOM path: keep local library — don't scare with「同步失败」when sessions exist.
  {
    const hasLocal = (conversations || []).some(
      (c) => familyOfAgentId(c?.platform) === 'claude',
    );
    if (hasLocal && out?.error !== 'quota') {
      await patchWebAgentRuntime('claude', {
        status: 'ok',
        lastError: null,
        lastSyncAt: Date.now(),
      }).catch(() => {});
      if (!quiet) {
        setImportChip({
          text: tr('agentSyncUpToDate') || '已是最新，无需更新',
          ratio: 1,
          done: true,
          forceShow: true,
        });
      }
      paintClaudeSyncBanner();
      paintSourcesCenter();
      return { ...(out || {}), ok: true, upToDate: true };
    }
  }
  await patchWebAgentRuntime('claude', {
    status: 'error',
    lastError: String(out?.error || 'failed'),
  }).catch(() => {});
  if (!quiet) {
    const msg =
      out?.error === 'quota'
        ? tr('quota')
        : tr('agentSyncFailed') || '同步失败，请确认已登录后重试';
    setImportChip({ text: msg, ratio: 1, done: true, forceShow: true });
  }
  paintClaudeSyncBanner();
  paintSourcesCenter();
  return out || { ok: false };
}

/** DOM-only web sync (no Claude API). */
async function syncWebDomTabsOnly(family = '') {
  const fam = family ? familyOfAgentId(family) : '';
  if (fam) {
    const webs = webPlatformsForFamily(fam);
    if (!webs?.length) return { ok: true, synced: 0, skipped: 'no_web' };
  }
  const platforms = fam ? webPlatformsForFamily(fam) : null;
  try {
    const out = await chrome.runtime.sendMessage({
      type: 'saved:memorySyncWeb',
      family: fam || '',
      platforms,
    });
    return out || { ok: false, synced: 0 };
  } catch {
    return { ok: false, synced: 0 };
  }
}

/** Push open chat-tab DOM into 会话 for one family (or all when empty). */
async function syncWebDomForFamily(family = '') {
  const fam = family ? familyOfAgentId(family) : '';
  // Claude: prefer session API (full sidebar history), then DOM for open tabs.
  if (fam === 'claude') {
    const api = await syncClaudeSessionApi({ quiet: false, fallbackDom: true });
    if (api?.ok && !api?.needLogin && !api?.error) {
      await syncWebDomTabsOnly('claude').catch(() => {});
    }
    return api;
  }
  if (!fam) {
    // Sync-all: Claude API quiet (no tab pop), then every open chat DOM tab.
    // Skip web DOM for families whose connected local folder is localTruth.
    await syncClaudeSessionApi({ quiet: true, fallbackDom: false }).catch(() => {});
    const skip = new Set();
    for (const s of connectedSources(memorySources)) {
      if (LOCAL_TRUTH_TYPES.has(s.type) && s.displayName) {
        const f = familyForSourceType(s.type);
        for (const p of webPlatformsForFamily(f) || []) skip.add(p);
      }
    }
    if (!skip.size) return syncWebDomTabsOnly('');
    const allWeb = Object.values(WEB_AGENT_REGISTRY).flatMap((r) => r.platforms);
    const platforms = allWeb.filter((p) => !skip.has(p));
    try {
      return (
        (await chrome.runtime.sendMessage({
          type: 'saved:memorySyncWeb',
          family: '',
          platforms,
        })) || { ok: false, synced: 0 }
      );
    } catch {
      return { ok: false, synced: 0 };
    }
  }
  return syncWebDomTabsOnly(fam);
}

async function loadVisitedAgents() {
  try {
    const data = await chrome.storage.local.get(MEMORY_VISITED_AGENTS_KEY);
    const list = data?.[MEMORY_VISITED_AGENTS_KEY];
    if (Array.isArray(list)) {
      visitedAgents = new Set(list.map((id) => familyOfAgentId(id)).filter(Boolean));
      return;
    }
  } catch {
    /* migrate below */
  }
  // First run: do not preload every product that ever scraped — only linked local sources.
  visitedAgents = new Set();
  for (const s of memorySources || []) {
    const fam = s.type === 'codex' ? 'chatgpt' : familyForSourceType(s.type) || familyOfAgentId(s.type);
    if (fam && s.displayName) visitedAgents.add(fam);
  }
  await persistVisitedAgents();
}

async function persistVisitedAgents() {
  try {
    await chrome.storage.local.set({
      [MEMORY_VISITED_AGENTS_KEY]: [...visitedAgents],
    });
  } catch {
    /* ignore */
  }
}

async function markAgentVisited(raw) {
  const fam = familyOfAgentId(raw);
  if (!fam || visitedAgents.has(fam)) return fam;
  visitedAgents.add(fam);
  await persistVisitedAgents();
  paintAgentTabs();
  paintHeroSourceActions();
  return fam;
}

async function loadMemoryAgentFilter() {
  try {
    const data = await chrome.storage.local.get(MEMORY_AGENT_FILTER_KEY);
    memoryAgentFilters = normalizeMemoryFilterList(data?.[MEMORY_AGENT_FILTER_KEY]);
  } catch {
    memoryAgentFilters = [];
  }
  draftAgentFilters = copyAgentFilters();
  await loadVisitedAgents();
}

async function setMemoryAgentFilters(next, { refreshList = true } = {}) {
  memoryAgentFilters = normalizeMemoryFilterList(next);
  draftAgentFilters = copyAgentFilters();
  // Drop sticky Codex path/import hints when switching library tabs.
  status('');
  clearStaleFsReauthStatus();
  restoreLocalReauthStatusForCurrentRail();
  for (const id of memoryAgentFilters) await markAgentVisited(id);
  try {
    await chrome.storage.local.set({
      [MEMORY_AGENT_FILTER_KEY]: serializeMemoryAgentFilters(),
    });
  } catch {
    /* ignore */
  }
  paintAgentTabs();
  if (viewMode === 'bookmarks') paintTabs();
  paintHeroSourceActions();
  paintAgentFilterPop();
  if (refreshList === 'soft') {
    paintResults();
    return;
  }
  if (refreshList) await refresh();
}

/** Rail single-select shortcut — replaces any multi-select. */
async function setMemoryAgentFilter(next, { refreshList = true } = {}) {
  const v = normalizeMemoryFilter(next);
  return setMemoryAgentFilters(v === 'all' ? [] : [v], { refreshList });
}

function presentMemoryFamilies() {
  const seen = new Set();
  // Visit-driven rail: only products the user opened / synced (plus connected local sources).
  // Do not seed icons from every saved session — that floods the default install.
  for (const id of visitedAgents) {
    if (MEMORY_AGENT_FAMILIES[id]) seen.add(id);
  }
  for (const s of memorySources || []) {
    if (!s?.displayName && s?.type !== 'custom') continue;
    if (s.type === 'custom') {
      if (s.displayName || s.platform) seen.add(familyForCustomSource(s));
      continue;
    }
    const fam = s.type === 'codex' ? 'chatgpt' : familyForSourceType(s.type) || familyOfAgentId(s.type);
    if (fam) seen.add(fam);
  }
  for (const id of memoryAgentFilters) {
    if (MEMORY_AGENT_FAMILIES[id]) seen.add(id);
  }
  const order = [
    'chatgpt',
    'workbuddy',
    'marvis',
    'minimax',
    'claude',
    'qwen',
    'cursor',
    'codebuddy',
    'perplexity',
    'kimi',
    'deepseek',
    'dsh',
    'gemini',
    'doubao',
    'yuanbao',
    'youtube',
    'bilibili',
    'custom',
  ];
  const ranked = order.filter((id) => seen.has(id) && MEMORY_AGENT_FAMILIES[id]);
  // Any family with sessions/sources but missing from `order` still appears
  // (avoids silent drops when a new agent is added to MEMORY_AGENT_FAMILIES).
  for (const id of seen) {
    if (!MEMORY_AGENT_FAMILIES[id] || ranked.includes(id)) continue;
    ranked.push(id);
  }
  return ranked;
}

function paintAgentTabs() {
  const tabs = document.getElementById('savedAgentTabs');
  if (!tabs) return;
  if (viewMode !== 'memory') {
    tabs.hidden = true;
    paintHeroSourceActions();
    return;
  }
  tabs.hidden = false;
  tabs.replaceChildren();
  const mk = (id, label, iconHtml) => {
    const b = document.createElement('button');
    const on =
      id === 'all' ? memoryAgentFilters.length === 0 : memoryAgentFilters.includes(id);
    b.type = 'button';
    b.className = 'saved-agent-tab' + (on ? ' is-on' : '');
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(on));
    b.title = label;
    b.setAttribute('aria-label', label);
    b.dataset.agent = id;
    b.innerHTML = iconHtml;
    b.addEventListener('click', () => setMemoryAgentFilter(id));
    tabs.append(b);
  };
  // Only「全部」+ visited / linked families — never preload every agent icon.
  mk('all', tr('filterLibraryAll') || '全部', SVG.all);
  for (const id of presentMemoryFamilies()) {
    const fam = MEMORY_AGENT_FAMILIES[id];
    mk(id, fam.label(), fam.icon());
  }
  paintHeroSourceActions();
}

async function loadMemoryOnboarded() {
  try {
    const data = await chrome.storage.local.get(MEMORY_ONBOARD_KEY);
    memoryOnboarded = !!data?.[MEMORY_ONBOARD_KEY];
  } catch {
    memoryOnboarded = false;
  }
}

async function loadSavedCoachStage() {
  try {
    const data = await chrome.storage.local.get(SAVED_COACH_KEY);
    savedCoachStage = String(data?.[SAVED_COACH_KEY] || '');
  } catch {
    savedCoachStage = '';
  }
}

async function markSavedCoachDone() {
  if (savedCoachStage === 'done') return;
  savedCoachStage = 'done';
  try {
    await chrome.storage.local.set({ [SAVED_COACH_KEY]: 'done' });
  } catch {
    /* ignore */
  }
}

function coachAwareEmptyHint() {
  if (savedCoachStage === 'inside' || savedCoachStage === 'entry') {
    return (
      tr('savedCoachEmpty') ||
      '还没有收录。去豆包 / ChatGPT 等 AI 对话页逛逛，过目会自动写入这里。'
    );
  }
  return emptyMemoryHint();
}

function coachAwarePickHint() {
  if (savedCoachStage === 'inside' || savedCoachStage === 'entry') {
    return tr('savedCoachPick') || '点左侧会话，查看已收录的内容';
  }
  return tr('pickSession');
}

async function markMemoryOnboarded() {
  memoryOnboarded = true;
  try {
    await chrome.storage.local.set({ [MEMORY_ONBOARD_KEY]: true });
  } catch {
    /* ignore */
  }
  paintMemoryOnboard();
}

function shouldShowMemoryOnboard() {
  return viewMode === 'memory' && !memoryOnboarded && connectedSources(memorySources).length === 0;
}

/** First visit: light guide — browse web / open 管理 AI (no「未连接」pressure). */
function paintMemoryOnboard() {
  const el = document.getElementById('savedMemoryOnboard');
  if (!el) return;
  const show = shouldShowMemoryOnboard();
  el.hidden = !show;
  if (!show) return;
  setText('savedMemoryOnboardTitle', tr('agentManageTitle') || tr('agentHeroSyncConnect'));
  setText('savedMemoryOnboardLead', tr('agentManageLead') || tr('sourcesEmptyHint'));
  setText('btnMemoryOnboardAdd', tr('agentManageTitle') || tr('sourcesAdd'));
  const dismiss = document.getElementById('btnMemoryOnboardDismiss');
  if (dismiss) {
    dismiss.title = tr('close');
    dismiss.setAttribute('aria-label', tr('close'));
  }
}

/** True when hero「更新」should show a visual hint (open chat tabs / partial). */
let heroSyncHintOn = false;
/** After a successful Update, suppress the hint briefly so the dot isn't sticky. */
let heroSyncHintSuppressUntil = 0;
let heroSyncHintTimer = 0;

/** Chat hosts the panel can force-snapshot via「更新」. */
const HERO_SYNC_TAB_URLS = [
  'https://chatgpt.com/*',
  'https://chat.openai.com/*',
  'https://gemini.google.com/*',
  'https://claude.ai/*',
  'https://*.claude.ai/*',
  'https://www.kimi.com/*',
  'https://kimi.com/*',
  'https://*.kimi.com/*',
  'https://kimi.moonshot.cn/*',
  'https://chat.deepseek.com/*',
  'https://www.doubao.com/*',
  'https://*.doubao.com/*',
  'https://yuanbao.tencent.com/*',
  'https://workbuddy.ai/*',
  'https://*.workbuddy.ai/*',
  'https://workbuddy.cn/*',
  'https://*.workbuddy.cn/*',
  'https://agent.minimaxi.com/*',
  'https://*.agent.minimaxi.com/*',
  'https://agent.minimax.io/*',
  'https://chat.qwen.ai/*',
  'https://*.chat.qwen.ai/*',
  'https://www.perplexity.ai/*',
  'https://perplexity.ai/*',
  'https://*.perplexity.ai/*',
  'http://127.0.0.1:3080/*',
  'http://localhost:3080/*',
];

function familyHasPartialRuntime(family) {
  if (!family) {
    return Object.values(webAgentRuntime || {}).some((r) => r?.partial);
  }
  return !!webAgentRuntime?.[family]?.partial;
}

/** Open chat tabs matching the active agent filter (or any when「全部」). */
async function countOpenSyncTabs(family = '') {
  const fam = family ? familyOfAgentId(family) : '';
  const want = fam ? new Set(webPlatformsForFamily(fam) || []) : null;
  if (fam && !want?.size) return 0;
  try {
    const tabs = await chrome.tabs.query({ url: HERO_SYNC_TAB_URLS });
    let n = 0;
    for (const tab of tabs || []) {
      const plat = LookonSavedCore.platformFromUrl(tab?.url);
      if (!plat) continue;
      if (want && !want.has(plat)) continue;
      n += 1;
    }
    return n;
  } catch {
    return 0;
  }
}

async function refreshHeroSyncHint() {
  if (viewMode !== 'memory') {
    heroSyncHintOn = false;
    return false;
  }
  if (Date.now() < heroSyncHintSuppressUntil) {
    heroSyncHintOn = false;
    return false;
  }
  const memoryAgentFilter = primaryMemoryAgent();
  const family = memoryAgentFilter === 'all' ? '' : familyOfAgentId(memoryAgentFilter);
  if (familyHasPartialRuntime(family)) {
    heroSyncHintOn = true;
    return true;
  }
  const openN = await countOpenSyncTabs(family);
  heroSyncHintOn = openN > 0;
  return heroSyncHintOn;
}

function applyHeroSyncHint(syncBtn) {
  if (!syncBtn) return;
  syncBtn.classList.toggle('has-update', !!heroSyncHintOn);
  const updateLabel = tr('agentActionUpdate') || tr('sourcesSyncNow') || '更新';
  const tip = heroSyncHintOn
    ? tr('agentSyncHintAvailable') || `${updateLabel} · 有可同步的在线对话`
    : updateLabel;
  syncBtn.title = tip;
  syncBtn.setAttribute('aria-label', tip);
}

function scheduleHeroSyncHintRefresh() {
  clearTimeout(heroSyncHintTimer);
  heroSyncHintTimer = setTimeout(() => {
    refreshHeroSyncHint()
      .then(() => {
        const syncBtn = document.getElementById('btnSavedHeroSync');
        if (syncBtn && !syncBtn.hidden) applyHeroSyncHint(syncBtn);
      })
      .catch(() => {});
  }, 200);
}

/** Search-row icons: bookmark-all / sync / manage. Hero sync =「更新」, never「连接电脑版」. */
function paintHeroSourceActions() {
  const syncBtn = document.getElementById('btnSavedHeroSync');
  const manageBtn = document.getElementById('btnSavedHeroManage');
  const bookmarkAllBtn = document.getElementById('btnSavedHeroBookmarkAll');
  if (!syncBtn || !manageBtn) return;
  const hideAll = () => {
    syncBtn.hidden = true;
    syncBtn.classList.remove('has-update');
    manageBtn.hidden = true;
    if (bookmarkAllBtn) bookmarkAllBtn.hidden = true;
  };
  if (viewMode !== 'memory') {
    hideAll();
    paintMemoryOnboard();
    return;
  }
  const listCount = filteredConversations().length;
  if (bookmarkAllBtn) {
    bookmarkAllBtn.hidden = listCount < 1;
    const label = tr('saveAll') || '收藏全部';
    bookmarkAllBtn.title = listCount > 0 ? `${label} (${listCount})` : label;
    bookmarkAllBtn.setAttribute('aria-label', bookmarkAllBtn.title);
  }

  const updateLabel = tr('agentActionUpdate') || tr('sourcesSyncNow') || '更新';
  const manageLabel = tr('agentManageTitle') || tr('agentHeroManage') || '管理 AI';
  const memoryAgentFilter = primaryMemoryAgent();

  if (memoryAgentFilter === 'all') {
    syncBtn.hidden = false;
    syncBtn.title = updateLabel;
    syncBtn.setAttribute('aria-label', syncBtn.title);
    manageBtn.hidden = false;
    manageBtn.title = manageLabel;
    manageBtn.setAttribute('aria-label', manageBtn.title);
    paintStorageUsage().catch(() => {});
    paintMemoryOnboard();
    paintClaudeSyncBanner();
    paintGeminiImportBanner();
    scheduleHeroSyncHintRefresh();
    return;
  }

  const fam = MEMORY_AGENT_FAMILIES[memoryAgentFilter];
  if (!fam) {
    hideAll();
    paintMemoryOnboard();
    return;
  }
  // Always「更新」for the active agent — connect lives in 管理 AI detail.
  syncBtn.hidden = false;
  syncBtn.title = updateLabel;
  syncBtn.setAttribute('aria-label', syncBtn.title);
  manageBtn.hidden = false;
  manageBtn.title = manageLabel;
  manageBtn.setAttribute('aria-label', manageBtn.title);
  paintStorageUsage().catch(() => {});
  paintMemoryOnboard();
  paintClaudeSyncBanner();
  paintGeminiImportBanner();
  scheduleHeroSyncHintRefresh();
}

function geminiAgentName() {
  return PLATFORM_META.gemini?.label || 'Gemini';
}

/** Always name the agent on the chip — "请求有点频繁" alone is opaque. */
function withGeminiAgentLabel(text) {
  const name = geminiAgentName();
  const t = String(text || '').trim();
  if (!t) return name;
  if (t.startsWith(name)) return t;
  return `${name} · ${t}`;
}

/** Plain progress line for Gemini history pull (always fillTpl — never show raw {tokens}). */
function geminiImportProgressText(
  kind,
  { discovered = 0, imported = 0, pending = 0, retry = 0, wait = '', others = false } = {},
) {
  const vars = { discovered, imported, pending, retry, wait };
  if (kind === 'backoff') {
    const base = fillTpl(
      tr('geminiImportBackoff') ||
        '请求有点频繁，{wait}后会自动继续。已保存 {imported} 个，还剩 {pending} 个',
      vars,
    );
    const note = others
      ? tr('geminiImportBackoffOthers') || '先整理其他 Agent 对话'
      : '';
    return withGeminiAgentLabel(note ? `${base} · ${note}` : base);
  }
  if (kind === 'exhausted') {
    return withGeminiAgentLabel(
      fillTpl(
        tr('geminiImportRateExhausted') ||
          '限流较久，已暂停自动拉取。稍后再点「更新」继续（已存 {imported}，剩 {pending}）',
        vars,
      ),
    );
  }
  if (kind === 'stopped') {
    return withGeminiAgentLabel(
      fillTpl(
        tr('geminiImportStoppedPending') ||
          '已暂停。已保存 {imported} 个，还剩 {pending} 个 — 点「更新」或「导入历史」继续',
        vars,
      ),
    );
  }
  if (kind === 'paused') {
    return withGeminiAgentLabel(
      fillTpl(tr('geminiImportPaused') || '已暂停：已保存 {imported} 个，还剩 {pending} 个', vars),
    );
  }
  if (kind === 'done') {
    return withGeminiAgentLabel(
      fillTpl(
        tr('geminiImportDone') || '已拉取完成：共找到 {discovered} 个对话，已保存 {imported} 个',
        vars,
      ),
    );
  }
  // running
  if (pending > 0) {
    return withGeminiAgentLabel(
      fillTpl(
        tr('geminiImportRunning') ||
          '正在后台拉取对话，已保存 {imported} 个，还剩 {pending} 个（可关闭面板）',
        vars,
      ),
    );
  }
  return withGeminiAgentLabel(
    fillTpl(
      tr('geminiImportRunningIdle') ||
        tr('geminiImportRunning') ||
        '正在后台拉取对话，已保存 {imported} 个（可关闭面板）',
      vars,
    ),
  );
}

function paintManageGeminiProgress(text) {
  const summaryEl = document.getElementById('savedSourcesSummary');
  if (summaryEl && text) summaryEl.textContent = text;
}

/** Merge SW/meta + local IDB counts for the Gemini import chip. */
function paintGeminiImportProgressChip(
  sw = {},
  { done = false, paused = false, backoffSec = 0, forceShow = false } = {},
) {
  const local = geminiLocalImportProgress(conversations);
  const merged = mergeGeminiImportProgress(sw, local);
  const { discovered, imported, pending, retry } = merged;
  const ratio = geminiImportChipRatio({ discovered, imported, done: done && !paused });
  const reason = String(sw?.pauseReason || '');
  const rateExhausted = reason === 'rate_exhausted';
  let text = '';
  if (rateExhausted || (paused && !sw?.autoRun && pending > 0 && backoffSec <= 0)) {
    // Stopped auto-loop (e.g. repeated zero-progress 1096) — ask user to resume later.
    text = geminiImportProgressText(rateExhausted ? 'exhausted' : 'stopped', {
      discovered,
      imported,
      pending,
      retry,
    });
    setImportChip({
      text,
      ratio: Math.max(ratio, 0.2),
      done: false,
      // Only pop if the user did not collapse (unless caller forces).
      forceShow,
    });
  } else if (paused && backoffSec > 0) {
    const waitLabel =
      backoffSec >= 60
        ? fillTpl(tr('geminiImportBackoffMin') || '约 {min} 分钟', {
            min: Math.max(1, Math.round(backoffSec / 60)),
          })
        : fillTpl(tr('geminiImportBackoffSec') || '{sec} 秒', { sec: backoffSec });
    text = geminiImportProgressText('backoff', {
      discovered,
      imported,
      pending,
      retry,
      wait: waitLabel,
      others: geminiWaitOtherSyncBusy || !!geminiWaitOtherSyncCoolKey,
    });
    // Poll/backoff must respect「收起」— never forceShow every 2s.
    setImportChip({
      text,
      ratio: Math.max(ratio, 0.15),
      done: false,
      forceShow,
    });
  } else if (paused) {
    // Plain paused chip = autoRun cleared (SW alarms stopped). Not the rate-limit wait state.
    text =
      pending > 0
        ? geminiImportProgressText('stopped', { discovered, imported, pending, retry })
        : geminiImportProgressText('paused', { discovered, imported, pending, retry });
    setImportChip({
      text,
      ratio: Math.max(ratio, 0.2),
      done: false,
      forceShow,
    });
  } else if (done) {
    text = geminiImportProgressText('done', { discovered, imported, pending, retry });
    setImportChip({
      text,
      ratio: 1,
      done: true,
      // Completion may briefly show even after collapse.
      forceShow: true,
    });
  } else {
    text = geminiImportProgressText('running', { discovered, imported, pending, retry });
    setImportChip({
      text,
      ratio,
      forceShow,
    });
  }
  paintManageGeminiProgress(text);
  return merged;
}

async function fetchGeminiImportMetaStatus() {
  try {
    const st = await chrome.runtime.sendMessage({ type: 'saved:memoryImportGeminiStatus' });
    return st && typeof st === 'object' ? st : null;
  } catch {
    return null;
  }
}

/**
 * Gemini is cooling down — use the wait to sync other rail agents (local + network).
 * One pass per cool window so we don't thrash folders every 2s poll.
 */
async function maybeSyncOtherAgentsWhileGeminiWaits(waitSec = 0) {
  const coolUntilMin = Math.ceil((Date.now() + Math.max(0, Number(waitSec) || 0) * 1000) / 60_000);
  const coolKey = `gemini-wait:${coolUntilMin}`;
  if (geminiWaitOtherSyncBusy || geminiWaitOtherSyncCoolKey === coolKey) return;
  if (importBusy) return;
  geminiWaitOtherSyncBusy = true;
  geminiWaitOtherSyncCoolKey = coolKey;
  try {
    // Refresh chip so「先整理其他 Agent」shows while we work.
    const st = await fetchGeminiImportMetaStatus();
    if (st) {
      paintGeminiImportProgressChip(st, {
        paused: true,
        backoffSec: Math.max(1, Number(waitSec) || 1),
      });
    }
    const families = presentMemoryFamilies().filter((id) => id && id !== 'gemini');
    if (!families.length) {
      await syncAllConnectedSources({ quiet: true, withWeb: true });
      return;
    }
    for (const id of families) {
      try {
        await syncAgentFamily(id, { quiet: true, deferPaint: true });
      } catch {
        /* isolate one agent */
      }
    }
    await refresh({ soft: true }).catch(() => {});
  } finally {
    geminiWaitOtherSyncBusy = false;
  }
}

/**
 * Watch SW-owned Gemini import progress (alarms keep running if the panel closes).
 * Does not kick a new batch — only paints the chip until autoRun ends.
 */
async function watchGeminiImportProgress() {
  if (geminiImportRunning) return;
  geminiImportRunning = true;
  let lastPaintedImported = -1;
  let lastPaintedDiscovered = -1;
  try {
    const maxPolls = 9000; // ~5h at 2s — SW alarms own the real work
    for (let i = 0; i < maxPolls; i++) {
      const st = await fetchGeminiImportMetaStatus();
      if (!st) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }
      const local = geminiLocalImportProgress(conversations);
      const merged = mergeGeminiImportProgress(st, local);
      const waitSec = Math.max(
        0,
        Math.ceil(
          Math.max(Number(st.waitMs) || 0, (Number(st.coolUntil) || 0) - Date.now()) / 1000,
        ),
      );
      const workLeft =
        (merged.pending || 0) > 0 ||
        (merged.queueLeft || 0) > 0 ||
        !st.listDone ||
        st.phase === 'listing' ||
        st.phase === 'fetching';
      const auto = !!st.autoRun;
      const reason = st.pauseReason || '';

      if (st.needLogin || st.error === 'no_tokens' || reason === 'need_login' || reason === 'no_tokens') {
        setImportChip({
          text: withGeminiAgentLabel(
            tr('geminiImportNeedLogin') || '请先登录 gemini.google.com',
          ),
          ratio: 1,
          done: true,
          forceShow: true,
        });
        paintGeminiImportBanner({ forceShow: true });
        return st;
      }

      if (st.phase === 'done' || (!auto && !workLeft && st.listDone)) {
        paintGeminiImportProgressChip(st, { done: true });
        await refresh().catch(() => {});
        paintGeminiImportBanner();
        return st;
      }

      // Auto-loop stopped after repeated zero-progress rate limits — leave chip quiet.
      if (!auto && (reason === 'rate_exhausted' || isGeminiHardStopPause(reason))) {
        paintGeminiImportProgressChip(st, { paused: true });
        return st;
      }

      if (auto && (st.phase === 'paused' || waitSec > 0)) {
        paintGeminiImportProgressChip(st, {
          paused: true,
          backoffSec: Math.max(waitSec, 1),
        });
        // Humanized background: don't idle for 9 minutes — tidy other agents first.
        maybeSyncOtherAgentsWhileGeminiWaits(waitSec).catch(() => {});
      } else if (!auto && st.phase === 'paused') {
        paintGeminiImportProgressChip(st, { paused: true });
        return st;
      } else {
        paintGeminiImportProgressChip(st);
      }

      if (
        merged.imported !== lastPaintedImported ||
        merged.discovered !== lastPaintedDiscovered
      ) {
        lastPaintedImported = merged.imported;
        lastPaintedDiscovered = merged.discovered;
        await refresh({ soft: true }).catch(() => {});
        paintGeminiImportProgressChip(st, {
          paused: auto && waitSec > 0,
          backoffSec: auto && waitSec > 0 ? waitSec : 0,
        });
      }

      if (!auto && !workLeft) {
        paintGeminiImportProgressChip(st, { done: st.listDone });
        return st;
      }
      // While collapsed during long cool, poll less often — less wake noise.
      const pollMs = importChipHidden && waitSec > 30 ? 8_000 : 2_000;
      await new Promise((r) => setTimeout(r, pollMs));
    }
  } finally {
    geminiImportRunning = false;
    await refresh().catch(() => {});
  }
}

const CHATGPT_EXPORT_DONE_KEY = 'lookon_chatgpt_export_done_v1';

async function loadChatgptExportDoneMap() {
  try {
    const data = await chrome.storage.local.get(CHATGPT_EXPORT_DONE_KEY);
    const raw = data?.[CHATGPT_EXPORT_DONE_KEY];
    return raw && typeof raw === 'object' ? { ...raw } : {};
  } catch {
    return {};
  }
}

async function saveChatgptExportDoneMap(map) {
  try {
    await chrome.storage.local.set({ [CHATGPT_EXPORT_DONE_KEY]: map || {} });
  } catch {
    /* ignore */
  }
}

/**
 * Official ChatGPT Data Export (conversations.json or ZIP). Chunked + resumable
 * by conversation externalId; merge upsert (never clear-all web rows).
 */
async function importChatgptExportFlow() {
  const api = globalThis.LookonChatgptImport;
  if (!api?.parseConversationsJson) {
    status(tr('failed'), { force: true });
    return { ok: false, error: 'missing_parser' };
  }
  if (importBusy) {
    status(tr('loading'), { force: true });
    return { ok: false, error: 'busy' };
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,.zip,application/json,application/zip';
  input.multiple = false;
  const file = await new Promise((resolve) => {
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
  if (!file) return { ok: false, error: 'cancelled' };

  importBusy = true;
  importChipHidden = false;
  setImportChip({
    text: tr('chatgptImportExport') || '导入 ChatGPT 导出',
    ratio: 0.02,
    done: false,
    forceShow: true,
  });
  try {
    let text = '';
    const name = String(file.name || '').toLowerCase();
    if (name.endsWith('.zip')) {
      const buf = await file.arrayBuffer();
      text = await api.extractConversationsFromZip(buf);
    } else {
      text = await file.text();
    }
    if (!api.looksLikeConversationsJson(text)) {
      status(tr('chatgptImportBadFile') || '未识别为 ChatGPT conversations.json', {
        force: true,
      });
      return { ok: false, error: 'bad_file' };
    }
    const parsed = api.parseConversationsJson(text);
    const payloads = parsed.payloads || [];
    if (!payloads.length) {
      status(tr('chatgptImportEmpty') || '导出中没有可导入的对话', { force: true });
      return { ok: false, error: 'empty' };
    }
    const doneMap = await loadChatgptExportDoneMap();
    let added = 0;
    let updated = 0;
    let skipped = 0;
    for (let i = 0; i < payloads.length; i++) {
      const payload = payloads[i];
      const id = String(payload?.conversation?.externalId || '').trim();
      const revision = api.conversationImportRevision(payload);
      if (id && doneMap[id] === revision) {
        skipped += 1;
        continue;
      }
      const out = await request('memoryUpsert', {
        conversation: payload.conversation,
        messages: payload.messages,
        // Merge only — never wipe web/native branches already in the library.
        replaceMessages: false,
      });
      if (out?.created) added += 1;
      else updated += 1;
      if (id) {
        doneMap[id] = revision;
        if ((added + updated) % 5 === 0) await saveChatgptExportDoneMap(doneMap);
      }
      const ratio = (i + 1) / payloads.length;
      setImportChip({
        text: fillTpl(tr('chatgptImportProgress') || '已导入 {done}/{total}', {
          done: String(added + updated),
          total: String(payloads.length),
        }),
        ratio,
        done: false,
        forceShow: true,
      });
      if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    await saveChatgptExportDoneMap(doneMap);
    await refresh({ soft: true }).catch(() => {});
    const summary = fillTpl(
      tr('chatgptImportDone') || 'ChatGPT 导出完成：新增 {added}，更新 {updated}，跳过 {skipped}',
      { added, updated, skipped },
    );
    setImportChip({ text: summary, ratio: 1, done: true, forceShow: true });
    status(summary, { force: true });
    return { ok: true, added, updated, skipped, total: payloads.length };
  } catch (err) {
    status(syncErrorStatus(err) || tr('failed'), { force: true });
    return { ok: false, error: String(err?.message || err) };
  } finally {
    importBusy = false;
  }
}

/**
 * Explicit Gemini batchexecute history import.
 * Panel kicks one batch + arms SW chrome.alarms; then only watches progress.
 * Hero「更新」for Gemini also uses this (DOM alone cannot fill pending shells).
 * awaitWatch:false — kick + attach watcher without blocking callers (sync-all).
 */
async function importGeminiHistory({ resume = true, watchOnly = false, awaitWatch = true } = {}) {
  if (geminiImportRunning) {
    const st = await fetchGeminiImportMetaStatus();
    paintGeminiImportProgressChip(st || {}, { forceShow: true });
    return { ok: false, error: 'busy', running: true };
  }
  status('', { force: true });
  const banner = document.getElementById('savedGeminiImportBanner');
  if (banner) banner.hidden = true;

  const seed = await fetchGeminiImportMetaStatus();
  // Explicit user kick — show the chip again even if previously collapsed.
  paintGeminiImportProgressChip(seed || {}, { forceShow: true });

  if (watchOnly) {
    if (seed?.autoRun) {
      if (!awaitWatch) {
        watchGeminiImportProgress().catch(() => {});
        return seed;
      }
      return watchGeminiImportProgress();
    }
    return seed;
  }

  const openConv = conversations.find((c) => c.id === openConversationId);
  const preferExternalIds =
    openConv?.platform === 'gemini' && openConv.externalId
      ? [String(openConv.externalId)]
      : [];

  let out = null;
  try {
    out = await chrome.runtime.sendMessage({
      type: 'saved:memoryImportGeminiHistory',
      resume: !!resume,
      createIfMissing: true,
      preferExternalIds,
      autoRun: true,
    });
  } catch (err) {
    out = { ok: false, error: String(err?.message || err || 'failed') };
  }

  if (out?.needLogin || out?.error === 'no_tokens') {
    setImportChip({
      text: withGeminiAgentLabel(tr('geminiImportNeedLogin') || '请先登录 gemini.google.com'),
      ratio: 1,
      done: true,
      forceShow: true,
    });
    paintGeminiImportBanner({ forceShow: true });
    return out;
  }
  if (out?.noTab || out?.error === 'no_tab') {
    // SW will retry via alarm if autoRun was seeded; keep watching.
    paintGeminiImportProgressChip(out || {}, {
      paused: true,
      backoffSec: Math.max(1, Math.round((Number(out?.waitMs) || 30_000) / 1000)),
      forceShow: true,
    });
  } else if (out?.error && out.ok === false && !out.paused && out.error !== 'busy') {
    setImportChip({
      text: withGeminiAgentLabel(syncErrorStatus(out) || tr('agentSyncFailed')),
      ratio: 1,
      done: true,
      forceShow: true,
    });
    return out;
  } else {
    paintGeminiImportProgressChip(out || {}, { forceShow: true });
  }

  // Hand off to SW alarms — panel only mirrors progress (safe to close).
  if (!awaitWatch) {
    watchGeminiImportProgress().catch(() => {});
    return out;
  }
  return watchGeminiImportProgress();
}

/** If SW autoRun is already going, attach the chip watcher without a second kick. */
async function maybeAttachGeminiImportWatcher() {
  if (geminiImportRunning) return;
  const st = await fetchGeminiImportMetaStatus();
  if (!st?.autoRun) return;
  paintGeminiImportProgressChip(st, {
    paused: st.phase === 'paused',
    backoffSec: Math.max(0, Math.ceil((Number(st.waitMs) || 0) / 1000)),
  });
  watchGeminiImportProgress().catch(() => {});
}

/** Custom locals bound to a product family (platform on the source). */
function customSourcesForFamily(family) {
  const fam = familyOfAgentId(family) || String(family || '');
  if (!fam) return [];
  return (memorySources || []).filter(
    (s) => s.type === 'custom' && s.displayName && familyForCustomSource(s) === fam,
  );
}

/** Update channels currently allowed for one Agent (no directory picker). */
async function syncAgentFamily(family, { quiet = false, deferPaint = false } = {}) {
  const fam = familyOfAgentId(family);
  if (!fam) {
    // 「全部」: refresh every rail agent (local + network), same depth as per-agent Update.
    // Gemini history can cool for minutes — sync everyone else first, then kick Gemini
    // without awaiting its multi-hour watch so the rail stays responsive.
    const families = presentMemoryFamilies();
    if (!families.length) {
      await syncAllConnectedSources({ quiet, withWeb: true });
      return;
    }
    const rest = families.filter((id) => id !== 'gemini');
    const hasGemini = families.includes('gemini');
    for (const id of rest) {
      try {
        await syncAgentFamily(id, { quiet, deferPaint: true });
      } catch {
        /* isolate one agent; keep others */
      }
    }
    if (hasGemini) {
      try {
        await syncAgentFamily('gemini', { quiet, deferPaint: true });
      } catch {
        /* Gemini watch continues in background */
      }
    }
    // Catch open chat tabs for agents not yet on the rail.
    await syncWebDomTabsOnly('').catch(() => {});
    if (!deferPaint) {
      await refresh().catch(() => {});
      paintSourcesCenter();
    }
    return;
  }
  const sourceType = sourceTypeForFamily(fam);
  const source = sourceType ? findSourceByType(memorySources, sourceType) : null;
  const customs = customSourcesForFamily(fam);
  const localTruth = !!(sourceType && LOCAL_TRUTH_TYPES.has(sourceType) && source?.displayName);

  if (source?.displayName) {
    // Claude: local JSONL + web API (Codex/ChatGPT-style dual channel).
    // Skip generic DOM withWeb — Claude needs session API, not tab snapshots alone.
    // Local step is isolated: need_auth / throw must not block Session API.
    try {
      await syncSourceById(source.id, {
        quiet,
        withWeb: !localTruth && fam !== 'claude',
      });
    } catch {
      /* local failure already persisted; web step still runs for Claude */
    }
    if (fam === 'claude') {
      await syncClaudeSessionApi({ quiet, fallbackDom: !quiet });
      if (!quiet) await syncWebDomTabsOnly('claude').catch(() => {});
    }
  } else if (fam === 'claude') {
    await syncClaudeSessionApi({ quiet, fallbackDom: !quiet });
    if (!quiet) await syncWebDomTabsOnly('claude').catch(() => {});
  } else if (fam === 'gemini') {
    // RPC history import fills pending shells; DOM only snapshots open /app/{id} tabs.
    // Always stamp webAgentRuntime.lastSyncAt on explicit Update — otherwise the
    // manage card stays stuck on「N 小时前」even when import is already done.
    // deferPaint (sync-all): kick import + watcher without blocking other agents.
    let importOut = null;
    let domOut = null;
    try {
      if (!quiet) {
        importOut = await importGeminiHistory({
          resume: true,
          awaitWatch: !deferPaint,
        });
        domOut = await syncWebDomTabsOnly('gemini').catch(() => null);
      } else {
        domOut = await syncWebDomTabsOnly('gemini').catch(() => null);
      }
    } finally {
      const needLogin = !!(importOut?.needLogin || importOut?.error === 'no_tokens');
      const hardFail =
        importOut?.ok === false &&
        !!importOut?.error &&
        importOut.error !== 'busy' &&
        !importOut?.paused &&
        !importOut?.noTab &&
        !needLogin;
      const shouldStamp = !quiet || !!domOut?.synced;
      if (shouldStamp) {
        await patchWebAgentRuntime('gemini', {
          status: needLogin ? 'need_login' : hardFail ? 'error' : 'ok',
          needLogin,
          noTabs: !!(domOut && !domOut.tried && !domOut.synced),
          lastSyncAt: Date.now(),
          lastError: needLogin ? 'need_login' : hardFail ? String(importOut.error || 'failed') : null,
        }).catch(() => {});
        webAgentRuntime = await loadWebAgentRuntime().catch(() => webAgentRuntime);
        if (!needLogin && !hardFail) await markAgentVisited('gemini').catch(() => {});
      }
    }
  } else {
    const webs = webPlatformsForFamily(fam);
    if (webs?.length) {
      const out = await syncWebDomTabsOnly(fam);
      const noTabs = !out?.tried && !out?.synced;
      await patchWebAgentRuntime(fam, {
        status: out?.synced ? 'ok' : noTabs ? 'no_tabs' : 'idle',
        noTabs,
        lastSyncAt: out?.synced ? Date.now() : Number(webAgentRuntime[fam]?.lastSyncAt) || 0,
        lastError: out?.synced ? null : noTabs ? 'no_tabs' : null,
      }).catch(() => {});
      webAgentRuntime = await loadWebAgentRuntime().catch(() => webAgentRuntime);
      if (out?.synced) await markAgentVisited(fam).catch(() => {});
      if (!quiet && noTabs && !customs.length) {
        setImportChip({
          text: tr('agentSummaryNoTabs') || '打开对话页后，会自动保存',
          ratio: 1,
          done: true,
          forceShow: true,
        });
      }
    }
  }

  // Always sync custom locals for this family — even when no builtin local is linked.
  for (const s of customs) {
    try {
      await syncSourceById(s.id, { quiet, withWeb: false });
    } catch {
      /* keep other customs / refresh */
    }
  }

  if (!deferPaint) {
    await refresh().catch(() => {});
    paintSourcesCenter();
  }
}

async function onHeroSyncClick() {
  const memoryAgentFilter = primaryMemoryAgent();
  const family = memoryAgentFilter === 'all' ? '' : familyOfAgentId(memoryAgentFilter);

  // Quiet startup sync holds importBusy; without waiting, Sync Now no-ops and the
  // previous「操作失败」banner stays forever.
  status(tr('loading'), { force: true });
  const idle = await waitForImportIdle();
  if (!idle) {
    status(tr('loading'), { force: true });
    return;
  }
  // Gemini import loop already running — refresh chip from meta instead of stacking.
  if (geminiImportRunning && (!family || family === 'gemini')) {
    const st = await fetchGeminiImportMetaStatus();
    paintGeminiImportProgressChip(st || {});
    status('', { force: true });
    paintHeroSourceActions();
    return;
  }

  // Hero「更新」never opens a directory picker — connect is only from 管理 AI.
  // Active agent → that family's local + network channels;「全部」→ every rail agent.
  // Gemini family also resumes batchexecute history import (pending shells);
  // lasting feedback lives on #savedImportChip (not the interim status bar).
  status(tr('agentActionUpdate') || tr('sourcesSyncNow'), { force: true });
  await syncAgentFamily(family, { quiet: false });
  heroSyncHintSuppressUntil = Date.now() + 45_000;
  heroSyncHintOn = false;
  const bar = document.getElementById('savedStatus');
  const interim = tr('agentActionUpdate') || tr('sourcesSyncNow');
  if (bar && (bar.textContent === interim || bar.textContent === tr('loading') || bar.textContent === tr('sourcesSyncAll'))) {
    status('', { force: true });
  }
  paintHeroSourceActions();
}

function onHeroManageClick() {
  const memoryAgentFilter = primaryMemoryAgent();
  openManage({ focusFamily: memoryAgentFilter !== 'all' ? memoryAgentFilter : '' });
}

async function handleAgentPrimaryAction(family, action, { syncKind = '' } = {}) {
  const fam = familyOfAgentId(family) || String(family || '');
  if (!fam) return;
  // Catalog「添加」: only the ~17 chat/agent DB batch (never video sites).
  // Local lane / local-only → folder pick; web lane → pin + open so browse backup starts.
  if (action === 'add') {
    if (isVideoFamily(fam) || !isAddableChatFamily(fam)) return;
    if (LOCAL_CONNECT_RETIRED.has(fam) && !WEB_AGENT_REGISTRY[fam]) return;
    const type = sourceTypeForFamily(fam);
    const localOnly = LOCAL_ONLY_FAMILIES.has(fam) || (!WEB_AGENT_REGISTRY[fam] && !!type);
    const preferLocal = syncKind === 'local' || localOnly;
    // The catalog is the add surface. Local lane always opens the connect guide.
    await pinAgent(fam).catch(() => {});
    pinnedAgents = await loadPinnedAgents().catch(() => pinnedAgents);
    if (preferLocal && type) {
      await addSourceOfType(type);
      return;
    }
    const url = WEB_AGENT_REGISTRY[fam]?.openUrl;
    if (url) {
      try {
        await chrome.tabs.create({ url, active: true });
      } catch {
        /* ignore */
      }
    }
    await markAgentVisited(fam).catch(() => {});
    await refreshMemorySourcesUi().catch(() => {});
    closeAgentAddSheet();
    paintSourcesCenter();
    return;
  }
  if (action === 'connect' || action === 'reauth') {
    if (action === 'connect' && LOCAL_CONNECT_RETIRED.has(fam)) return;
    const type = sourceTypeForFamily(fam);
    if (type) {
      await addSourceOfType(type);
      return;
    }
  }
  if (action === 'login' || action === 'open_site') {
    const url = WEB_AGENT_REGISTRY[fam]?.openUrl;
    if (url) {
      try {
        await chrome.tabs.create({ url, active: true });
      } catch {
        /* ignore */
      }
    }
    if (action === 'login' && fam === 'claude') {
      // After opening login, user can tap 更新 again; don't auto-run with tab pop in quiet.
      return;
    }
    if (action === 'open_site') return;
  }

  // Manage AI page cannot see #savedImportChip (lives on the memory panel).
  // Mirror hero Sync: wait for idle + show feedback on #savedSourcesSummary.
  const summaryEl = document.getElementById('savedSourcesSummary');
  const updatingLabel = tr('panelUpdating') || tr('loading') || '正在更新…';
  if (summaryEl) summaryEl.textContent = updatingLabel;
  status(updatingLabel, { force: true });
  const idle = await waitForImportIdle();
  if (!idle) {
    if (summaryEl) summaryEl.textContent = updatingLabel;
    return;
  }
  if (fam === 'gemini' && geminiImportRunning) {
    const st = await fetchGeminiImportMetaStatus();
    paintGeminiImportProgressChip(st || {});
    status('', { force: true });
    return;
  }
  try {
    await syncAgentFamily(fam, { quiet: false });
  } catch (err) {
    const msg = syncErrorStatus(err) || tr('agentSyncFailed');
    status(msg, { force: true });
    if (summaryEl) summaryEl.textContent = msg;
  }
}

function paintTranscriptManage() {
  const btn = document.getElementById('btnTranscriptManage');
  if (!btn) return;
  const memoryAgentFilter = primaryMemoryAgent();
  if (viewMode !== 'memory' || memoryAgentFilter === 'all' || !openConversationId) {
    btn.hidden = true;
    return;
  }
  const sourceType = sourceTypeForFamily(memoryAgentFilter);
  const source = sourceType ? findSourceByType(memorySources, sourceType) : null;
  btn.hidden = !(source?.displayName);
}

function fillTpl(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));
}

function clipText(raw, max) {
  const text = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

/** Prefer AI turn time when adapters stored one; else savedAt. */
function recordWhen(record) {
  const t = Number(record?.answeredAt || record?.dims?.answeredAt || record?.dims?.at || record?.savedAt);
  if (!Number.isFinite(t) || t <= 0) return '';
  return new Date(t).toLocaleString();
}

function leaveBookmarkDetail() {
  openBookmarkId = null;
  focusId = null;
  paintLabels();
  paintResults();
}

function leaveFolder() {
  if (openBookmarkId) {
    leaveBookmarkDetail();
    return;
  }
  openFolderId = null;
  openConversationId = null;
  conversationMessages = [];
  focusId = null;
  paintLabels();
  paintResults();
}

function setViewMode(mode) {
  viewMode = mode === 'bookmarks' ? 'bookmarks' : 'memory';
  openFolderId = null;
  openBookmarkId = null;
  if (mode !== 'memory') {
    openConversationId = null;
    conversationMessages = [];
    openConvMsgFp = '';
  }
  focusId = null;
  memorySearchHitIds = null;
  memorySearchHits = null;
  focusMessageId = null;
  memorySearchGen += 1;
  if (memorySearchTimer) {
    clearTimeout(memorySearchTimer);
    memorySearchTimer = 0;
  }
  listFingerprint = '';
  paintLabels();
  const revive =
    viewMode === 'memory' ? reviveLocalJsonlPermissions().catch(() => {}) : Promise.resolve();
  hydrateFromCache()
    .then((had) => {
      if (had) {
        paintLabels();
        if (viewMode === 'memory') paintAgentTabs();
        else paintTabs();
        paintResults();
      }
      schedulePanelSync({ showProgress: true });
    })
    .catch(() => schedulePanelSync({ showProgress: true }));
  if (viewMode === 'memory') {
    void revive.then(() => maybeRunStartupQuietSyncs());
  }
}

/** Doubao-like: thumb only while user scrolls (matches theme .scroll-auto). */
function bindAutoScrollbar(el) {
  if (!el || el.dataset.scrollAutoBound) return;
  el.dataset.scrollAutoBound = '1';
  let hideTimer = 0;
  const bump = () => {
    el.classList.add('is-scrolling');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => el.classList.remove('is-scrolling'), 900);
  };
  el.addEventListener('wheel', bump, { passive: true });
  el.addEventListener('touchmove', bump, { passive: true });
  el.addEventListener('pointerdown', (e) => {
    const rect = el.getBoundingClientRect();
    if (rect.right - e.clientX < 14) bump();
  });
}

/** Strip markdown noise so card titles stay short and readable. */
function cleanPreviewText(raw) {
  return String(raw || '')
    .replace(/^#+\s+/gm, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*|__/g, '')
    .replace(/`+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cardHeadline(record) {
  const title = cleanPreviewText(record.title || '');
  if (title) return clipText(title, 64);
  return clipText(cleanPreviewText(record.question) || tr('unknownQuestion'), 64);
}

function folderById(id) {
  return folders.find((f) => f.id === id) || null;
}

function presentPlatforms() {
  const order = [...LookonSavedCore.AGENT_PLATFORMS, 'selection'];
  // Only agents that already have bookmarks — never preload every platform icon.
  const seen = new Set(
    records.map((r) => LookonSavedCore.resolvePlatform(r)).filter(Boolean),
  );
  return order.filter((id) => seen.has(id));
}

function bookmarkFamilyOfPlatform(plat) {
  const p = String(plat || '');
  return familyOfAgentId(p) || (MEMORY_AGENT_FAMILIES[p] ? p : p);
}

function presentBookmarkFamilies() {
  const seen = new Set();
  const out = [];
  for (const plat of presentPlatforms()) {
    const fam = bookmarkFamilyOfPlatform(plat);
    if (!fam || seen.has(fam)) continue;
    seen.add(fam);
    out.push(fam);
  }
  for (const id of memoryAgentFilters) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function paintTabs() {
  const host = document.getElementById('savedTabs');
  if (!host) return;
  // Bookmarks-only rail. Memory mode uses #savedAgentTabs — never paint both.
  if (viewMode !== 'bookmarks') {
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  host.hidden = false;
  const ids = presentPlatforms();
  // Keep legacy single `platform` in sync with multi-select (empty = all).
  if (memoryAgentFilters.length === 1) {
    const only = memoryAgentFilters[0];
    platform = ids.includes(only)
      ? only
      : ids.find((p) => bookmarkFamilyOfPlatform(p) === only) || '';
  } else {
    platform = '';
  }
  host.replaceChildren();
  const addTab = (id, label, html) => {
    const fam = id ? bookmarkFamilyOfPlatform(id) : '';
    const on = id
      ? memoryAgentFilters.includes(fam) || memoryAgentFilters.includes(id)
      : memoryAgentFilters.length === 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'saved-tab' + (on ? ' is-on' : '');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(on));
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.dataset.platform = id;
    btn.innerHTML = html;
    btn.onclick = () => {
      focusId = null;
      const next = id ? bookmarkFamilyOfPlatform(id) || id : 'all';
      setMemoryAgentFilter(next, { refreshList: 'soft' }).catch(() => {
        paintTabs();
        paintResults();
      });
    };
    host.append(btn);
  };
  addTab('', tr('all'), SVG.all);
  for (const id of ids) {
    addTab(id, platformLabel(id), providerIconHtml(id));
  }
}

function isDatePopOpen() {
  const pop = document.getElementById('savedDatePop');
  return !!(pop && !pop.hidden);
}

function paintRoleFilterChips() {
  const host = document.getElementById('savedRoleFilter');
  if (!host) return;
  for (const btn of host.querySelectorAll('[data-role]')) {
    const role = btn.getAttribute('data-role') || '';
    btn.textContent =
      role === 'user'
        ? tr('roleFilterUser')
        : role === 'assistant'
          ? tr('roleFilterAi')
          : tr('all');
    btn.classList.toggle('is-on', roleFilter === role);
  }
}

function paintSourceKindFilterChips() {
  const host = document.getElementById('savedSourceKindFilter');
  if (!host) return;
  for (const btn of host.querySelectorAll('[data-source-kind]')) {
    const kind = btn.getAttribute('data-source-kind') || '';
    btn.textContent =
      kind === 'local'
        ? tr('agentBadgeLocal') || tr('filterLibraryLocal') || tr('sourceAgent')
        : kind === 'web'
          ? tr('agentBadgeWeb') || tr('filterLibraryWeb') || tr('sourceWeb')
          : tr('all');
    btn.classList.toggle('is-on', sourceKindFilter === kind);
  }
}

function paintAgentFilterPop() {
  const block = document.getElementById('savedAgentFilterBlock');
  const grid = document.getElementById('savedAgentFilterGrid');
  const hint = document.getElementById('savedAgentFilterHint');
  const clearBtn = document.getElementById('btnSavedAgentFilterClear');
  if (!block || !grid) return;
  block.hidden = false;

  const selected = new Set(draftAgentFilters);
  grid.replaceChildren();
  const mk = (id, label, iconHtml) => {
    const b = document.createElement('button');
    const on = id === 'all' ? selected.size === 0 : selected.has(id);
    b.type = 'button';
    b.className = 'saved-date-agent-ico' + (on ? ' is-on' : '');
    b.dataset.agent = id;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', String(on));
    b.innerHTML = iconHtml;
    grid.append(b);
  };
  mk('all', tr('filterLibraryAll') || tr('all') || '全部', SVG.all);
  const familyIds =
    viewMode === 'bookmarks' ? presentBookmarkFamilies() : presentMemoryFamilies();
  for (const id of familyIds) {
    const fam = MEMORY_AGENT_FAMILIES[id];
    if (fam) {
      mk(id, fam.label(), fam.icon());
      continue;
    }
    mk(id, platformLabel(id), providerIconHtml(id));
  }
  if (clearBtn) clearBtn.hidden = selected.size === 0;
  if (hint) {
    hint.textContent =
      selected.size === 0
        ? tr('agentFilterHint') || '默认「全部」。点图标可多选叠加。'
        : fillTpl(tr('agentFilterSelected') || '已选 {n} 个', { n: selected.size });
  }
}

function toggleDraftAgentFilter(id) {
  const raw = String(id || 'all');
  let next = copyAgentFilters(draftAgentFilters);
  if (raw === 'all') {
    next = [];
  } else {
    const fam =
      familyOfAgentId(raw) ||
      (MEMORY_AGENT_FAMILIES[raw] ? raw : '') ||
      (PLATFORM_META[raw] ? raw : '') ||
      normalizeMemoryFilter(raw);
    if (!fam || fam === 'all') return;
    const set = new Set(next);
    if (set.has(fam)) set.delete(fam);
    else set.add(fam);
    next = [...set];
  }
  draftAgentFilters = next;
  // Live-sync outer hero rail + list filter while the pop is open.
  setMemoryAgentFilters(next, { refreshList: 'soft' }).catch(() => {});
}

function dateRangeSummaryText() {
  if (!since && !until) return tr('dateAny') || '不限';
  if (datePreset === '1d') return tr('datePreset1d') || '最近一天';
  if (datePreset === '7d') return tr('datePreset7d') || '最近一周';
  if (datePreset === '30d') return tr('datePreset30d') || '最近一个月';
  if (since && until && since === until) return since;
  if (since && until) return `${since} ~ ${until}`;
  return since || until;
}

function paintDateRangeSummary() {
  const el = document.getElementById('savedDateRangeSummary');
  if (el) el.textContent = dateRangeSummaryText();
}

function isDateRangePanelOpen() {
  const panel = document.getElementById('savedDateRangePanel');
  return !!(panel && !panel.hidden);
}

function setDateRangePanelOpen(open) {
  const panel = document.getElementById('savedDateRangePanel');
  const btn = document.getElementById('btnSavedDateRange');
  if (!panel || !btn) return;
  panel.hidden = !open;
  btn.setAttribute('aria-expanded', String(!!open));
  if (open) {
    if (since) {
      const [y, m] = since.split('-').map(Number);
      if (y && m) dateCalCursor = new Date(y, m - 1, 1);
    } else {
      const now = new Date();
      dateCalCursor = new Date(now.getFullYear(), now.getMonth(), 1);
    }
    paintDateRangePanel();
    requestAnimationFrame(placeDatePop);
  }
}

function paintDateCalWeekHeader() {
  const week = document.getElementById('savedDateCalWeek');
  if (!week) return;
  const lang = String(getUiLang() || 'zh').split(/[-_]/)[0];
  // Built in JS so HTML file encoding cannot corrupt weekday glyphs.
  const labels =
    lang === 'zh' || lang === 'ja' || lang === 'ko'
      ? ['\u4e00', '\u4e8c', '\u4e09', '\u56db', '\u4e94', '\u516d', '\u65e5']
      : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  week.replaceChildren();
  for (const text of labels) {
    const span = document.createElement('span');
    span.textContent = text;
    week.append(span);
  }
}

function paintDateCalPickers() {
  const yearEl = document.getElementById('savedDateCalYear');
  const monthEl = document.getElementById('savedDateCalMonthSel');
  if (!yearEl || !monthEl) return;
  const lang = String(getUiLang() || 'zh').split(/[-_]/)[0];
  const yNow = dateCalCursor.getFullYear();
  const mNow = dateCalCursor.getMonth();
  const thisYear = new Date().getFullYear();
  const years = [];
  for (let y = thisYear + 1; y >= thisYear - 12; y--) years.push(y);
  if (!years.includes(yNow)) years.push(yNow);
  years.sort((a, b) => b - a);
  yearEl.replaceChildren();
  for (const y of years) {
    const opt = document.createElement('option');
    opt.value = String(y);
    opt.textContent = lang === 'zh' || lang === 'ja' || lang === 'ko' ? `${y}\u5e74` : String(y);
    if (y === yNow) opt.selected = true;
    yearEl.append(opt);
  }
  monthEl.replaceChildren();
  for (let m = 0; m < 12; m++) {
    const opt = document.createElement('option');
    opt.value = String(m);
    opt.textContent =
      lang === 'zh' || lang === 'ja' || lang === 'ko'
        ? `${m + 1}\u6708`
        : String(m + 1).padStart(2, '0');
    if (m === mNow) opt.selected = true;
    monthEl.append(opt);
  }
}

function paintDateCalGrid() {
  const grid = document.getElementById('savedDateCalGrid');
  if (!grid) return;
  grid.replaceChildren();
  const y = dateCalCursor.getFullYear();
  const m = dateCalCursor.getMonth();
  const first = new Date(y, m, 1);
  // Monday-first grid (matches weekday header).
  const startPad = (first.getDay() + 6) % 7;
  const start = addCalendarDays(first, -startPad);
  const today = toYmd(new Date());
  const rangeStart = since || '';
  const rangeEnd = until || since || '';
  const inRangeAt = (ymd) =>
    !!(rangeStart && rangeEnd && ymd >= rangeStart && ymd <= rangeEnd);
  for (let i = 0; i < 42; i++) {
    const day = addCalendarDays(start, i);
    const ymd = toYmd(day);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'saved-date-cal-day';
    btn.dataset.ymd = ymd;
    btn.textContent = String(day.getDate());
    if (day.getMonth() !== m) btn.classList.add('is-muted');
    if (ymd === today) btn.classList.add('is-today');
    const on = inRangeAt(ymd) || (!!rangeStart && !until && ymd === rangeStart);
    if (on) {
      btn.classList.add('is-in-range');
      const col = i % 7;
      const prevOn = col > 0 && inRangeAt(toYmd(addCalendarDays(start, i - 1)));
      const nextOn = col < 6 && inRangeAt(toYmd(addCalendarDays(start, i + 1)));
      if (!prevOn) btn.classList.add('is-seg-start');
      if (!nextOn) btn.classList.add('is-seg-end');
      if (ymd === rangeStart || ymd === rangeEnd || (!until && ymd === rangeStart)) {
        btn.classList.add('is-selected');
      }
    }
    grid.append(btn);
  }
}

function paintDateRangePanel() {
  const presets = document.getElementById('savedDatePresets');
  if (presets) {
    for (const btn of presets.querySelectorAll('[data-preset]')) {
      const key =
        btn.dataset.preset === '1d'
          ? 'datePreset1d'
          : btn.dataset.preset === '7d'
            ? 'datePreset7d'
            : 'datePreset30d';
      btn.textContent = tr(key);
      btn.classList.toggle('is-on', datePreset === btn.dataset.preset);
    }
  }
  paintDateCalWeekHeader();
  paintDateCalPickers();
  paintDateCalGrid();
  paintDateRangeSummary();
}

function pickDateOnCalendar(ymd) {
  if (!ymd) return;
  if (!since || (since && until)) {
    since = ymd;
    until = '';
  } else if (ymd < since) {
    until = since;
    since = ymd;
  } else {
    until = ymd;
  }
  datePreset = matchDatePreset(since, until || since);
  paintDateRangePanel();
}

function syncDatePopFields() {
  const sortEl = document.getElementById('chkSavedSortDesc');
  if (sortEl) sortEl.checked = sortNewestFirst;
  draftAgentFilters = copyAgentFilters();
  paintRoleFilterChips();
  paintSourceKindFilterChips();
  paintAgentFilterPop();
  paintDateRangePanel();
  const sourceBlock = document.getElementById('savedSourceKindBlock');
  if (sourceBlock) sourceBlock.hidden = viewMode !== 'memory';
  const agentBlock = document.getElementById('savedAgentFilterBlock');
  if (agentBlock) agentBlock.hidden = false;
}

/** Resolve bookmark role for filtering (legacy rows use answer/question heuristic). */
function bookmarkRole(record) {
  const explicit = String(record?.role || '').toLowerCase();
  if (explicit === 'user' || explicit === 'assistant') return explicit;
  const q = String(record?.question || '').trim();
  const a = String(record?.answer || record?.locator?.quote || '').trim();
  if (!a) return 'user';
  if (q && a === q) return 'user';
  return 'assistant';
}

function matchesRoleFilter(role) {
  if (!roleFilter) return true;
  return role === roleFilter;
}

function matchDatePreset(from, to) {
  const today = toYmd(new Date());
  if (!from || !to || to !== today) return '';
  if (from === today) return '1d';
  if (from === toYmd(addCalendarDays(new Date(), -6))) return '7d';
  if (from === toYmd(addCalendarDays(new Date(), -29))) return '30d';
  return '';
}

function placeDatePop() {
  const pop = document.getElementById('savedDatePop');
  const btn = document.getElementById('btnSavedSince');
  const card =
    document.querySelector('#sheetSaved .sheet-card') || document.getElementById('sheetSaved');
  if (!pop || !btn || pop.hidden) return;
  const br = btn.getBoundingClientRect();
  const cr = card?.getBoundingClientRect?.() || {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
    width: window.innerWidth,
    height: window.innerHeight,
  };
  const pad = 10;
  // Prefer nearly full panel width so 选AI + filters fit without scrolling.
  const width = Math.max(300, Math.min(360, cr.width - pad * 2));
  let left = br.right - width;
  left = Math.max(cr.left + pad, Math.min(left, cr.right - pad - width));
  let top = br.bottom + 8;
  const roomBelow = Math.max(0, Math.min(window.innerHeight, cr.bottom) - top - pad);
  const roomAbove = Math.max(0, br.top - cr.top - pad);
  let maxHeight = Math.max(280, Math.min(window.innerHeight * 0.92, roomBelow || roomAbove));
  if (roomBelow < 360 && roomAbove > roomBelow + 40) {
    maxHeight = Math.max(280, Math.min(window.innerHeight * 0.92, roomAbove));
    top = Math.max(cr.top + pad, br.top - 8 - maxHeight);
  }
  pop.style.position = 'fixed';
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  pop.style.right = 'auto';
  pop.style.width = `${Math.round(width)}px`;
  pop.style.maxHeight = `${Math.round(maxHeight)}px`;
  pop.style.overflow = 'auto';
  // If content already fits, drop the scrollbar for a one-glance panel.
  const needed = pop.scrollHeight;
  if (needed > 0 && needed <= maxHeight - 2) {
    pop.style.maxHeight = 'none';
    pop.style.overflow = 'visible';
  } else if (needed > maxHeight) {
    // Grow toward viewport limit before accepting a scrollbar.
    const grow = Math.min(
      needed + 4,
      Math.max(maxHeight, window.innerHeight - Math.round(top) - pad),
    );
    pop.style.maxHeight = `${Math.round(grow)}px`;
    if (pop.scrollHeight <= grow - 2) pop.style.overflow = 'visible';
  }
}

function openDatePop() {
  const pop = document.getElementById('savedDatePop');
  const btn = document.getElementById('btnSavedSince');
  if (!pop) return;
  setDateRangePanelOpen(false);
  syncDatePopFields();
  pop.hidden = false;
  btn?.setAttribute('aria-expanded', 'true');
  placeDatePop();
  requestAnimationFrame(() => {
    placeDatePop();
    requestAnimationFrame(placeDatePop);
  });
}

function closeDatePop() {
  const pop = document.getElementById('savedDatePop');
  const btn = document.getElementById('btnSavedSince');
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  btn?.setAttribute('aria-expanded', 'false');
  pop.style.left = '';
  pop.style.top = '';
  pop.style.right = '';
  pop.style.width = '';
  pop.style.maxHeight = '';
  pop.style.overflow = '';
  setDateRangePanelOpen(false);
}

function toggleDatePop() {
  if (isDatePopOpen()) closeDatePop();
  else openDatePop();
}

function dayStartMs(ymd) {
  if (!ymd) return 0;
  const t = new Date(`${ymd}T00:00:00`).getTime();
  return Number.isFinite(t) ? t : 0;
}

function dayEndMs(ymd) {
  if (!ymd) return 0;
  const t = new Date(`${ymd}T23:59:59.999`).getTime();
  return Number.isFinite(t) ? t : 0;
}

function toYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addCalendarDays(date, delta) {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + delta);
  return next;
}

function applyDatePreset(preset) {
  const today = new Date();
  const end = toYmd(today);
  if (preset === '1d') {
    since = end;
    until = end;
  } else if (preset === '7d') {
    since = toYmd(addCalendarDays(today, -6));
    until = end;
  } else if (preset === '30d') {
    since = toYmd(addCalendarDays(today, -29));
    until = end;
  } else {
    return;
  }
  datePreset = preset;
}

function inDateRange(ts) {
  const t = Number(ts) || 0;
  const start = dayStartMs(since);
  const end = dayEndMs(until);
  if (start && t < start) return false;
  if (end && t > end) return false;
  return true;
}

function sortByTime(rows, getTs) {
  const mul = sortNewestFirst ? -1 : 1;
  return rows.slice().sort((a, b) => mul * ((Number(getTs(a)) || 0) - (Number(getTs(b)) || 0)));
}

function filteredRecords() {
  let rows = LookonSavedCore.search(records, {
    query,
    // Agent multi-select lives in memoryAgentFilters; keep legacy platform empty here.
    platform: memoryAgentFilters.length ? '' : platform,
    since: dayStartMs(since),
    until: dayEndMs(until),
    newestFirst: sortNewestFirst,
  });
  if (openFolderId) rows = rows.filter((r) => r.folderId === openFolderId);
  else rows = rows.filter((r) => !r.folderId);
  if (memoryAgentFilters.length) {
    rows = rows.filter((r) =>
      conversationMatchesFilter({
        platform: LookonSavedCore.resolvePlatform(r) || r?.platform,
      }),
    );
  }
  if (roleFilter) rows = rows.filter((r) => matchesRoleFilter(bookmarkRole(r)));
  return rows;
}

function filteredFolders() {
  if (openFolderId) return [];
  const q = LookonSavedCore.normalize(query);
  return sortByTime(
    folders.filter((f) => {
      if (platform) {
        const has = records.some(
          (r) => r.folderId === f.id && LookonSavedCore.resolvePlatform(r) === platform,
        );
        if (!has) return false;
      }
      if (!inDateRange(f.createdAt)) return false;
      if (q && !LookonSavedCore.normalize(f.title).includes(q)) return false;
      return true;
    }),
    (f) => f.createdAt,
  );
}

function folderCount(id) {
  return records.filter((r) => r.folderId === id).length;
}

let locateBusy = false;

function paintLocateBusyChrome() {
  const ids = ['btnSavedSince', 'btnSavedHeroSync', 'btnSavedHeroManage'];
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.disabled = !!locateBusy;
    el.setAttribute('aria-disabled', locateBusy ? 'true' : 'false');
    el.classList.toggle('is-locate-busy', !!locateBusy);
  }
}

async function jumpBack(record, btn) {
  if (locateBusy) return;
  locateBusy = true;
  paintLocateBusyChrome();
  if (btn) {
    btn.disabled = true;
    btn.textContent = tr('jumping');
  }
  status(tr('jumping'));
  try {
    const result = await request('return', { id: record.id });
    status(tr(result.status || 'failed'));
  } catch (err) {
    status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
  } finally {
    locateBusy = false;
    paintLocateBusyChrome();
    if (btn) {
      btn.disabled = false;
      btn.textContent = tr('back');
    }
  }
}

function slugName(record) {
  const base = String(record.title || record.question || LookonSavedCore.resolvePlatform(record) || 'saved')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48);
  const day = new Date(record.savedAt || Date.now()).toISOString().slice(0, 10);
  return `lookon-${base || 'saved'}-${day}`;
}

function closeExportPop() {
  exportRecord = null;
  const pop = document.getElementById('savedExportPop');
  if (pop) pop.hidden = true;
}

function openExportPop(record) {
  exportRecord = record;
  const pop = document.getElementById('savedExportPop');
  const name = document.getElementById('savedExportName');
  const json = pop?.querySelector('input[value="json"]');
  if (json) json.checked = true;
  if (name) name.value = slugName(record);
  paintLabels();
  if (pop) pop.hidden = false;
  name?.focus();
}

function exportPickerType(blob) {
  if (blob.type.includes('markdown')) {
    return { description: 'Markdown', accept: { 'text/markdown': ['.md'] } };
  }
  if (blob.type.includes('json')) {
    return { description: 'JSON', accept: { 'application/json': ['.json'] } };
  }
  return { description: 'Text', accept: { 'text/plain': ['.txt'] } };
}

async function writeExportBlob(filename, blob) {
  if (typeof window.showSaveFilePicker === 'function') {
    const handle = await window.showSaveFilePicker({
      suggestedName: filename,
      types: [exportPickerType(blob)],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function pushBookmarkToPortal(record) {
  if (!record) return;
  const title = String(record.question || record.title || 'saved').slice(0, 200);
  const url = String(record.url || '').trim();
  if (!canJumpSourceUrl(url)) {
    status(tr('failed') || '无可用链接');
    return;
  }
  const answer = String(record.answer || record.locator?.quote || '').trim();
  try {
    const res = await chrome.runtime.sendMessage({
      type: 'clip_page',
      payload: {
        kind: 'bookmark',
        mode: 'summary',
        title,
        url,
        summary: answer.replace(/\s+/g, ' ').slice(0, 200),
        body: answer.slice(0, 12000),
        sourceMeta: {
          platform: LookonSavedCore.resolvePlatform(record) || record.platform || '',
          messageId: record.messageId || '',
          savedAt: record.savedAt || null,
        },
        openPortal: false,
      },
    });
    if (!res || !res.ok) {
      status(
        res && (res.code === 'portal_integration_off' || /联动/.test(String(res.error || '')))
          ? '请先开启过目站联动'
          : tr('failed'),
      );
      return;
    }
    status(`已入队（待同步 ${res.pending || 1}）`);
  } catch {
    status(tr('failed'));
  }
}

async function runExportSave() {
  if (!exportRecord) return;
  const fmt = panel.querySelector('input[name="savedExportFmt"]:checked')?.value || 'json';
  let name = String(document.getElementById('savedExportName')?.value || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '');
  if (!name) name = slugName(exportRecord);
  try {
    if (fmt === 'md') {
      if (!name.endsWith('.md')) name += '.md';
      const Exp = globalThis.LookonExport;
      const md = Exp
        ? Exp.formatSavedMarkdown([exportRecord])
        : LookonSavedCore.formatExportMarkdown([exportRecord]);
      await writeExportBlob(name, new Blob([md], { type: 'text/markdown;charset=utf-8' }));
    } else if (fmt === 'txt') {
      if (!name.endsWith('.txt')) name += '.txt';
      await writeExportBlob(
        name,
        new Blob([LookonSavedCore.formatExportTxt([exportRecord])], {
          type: 'text/plain;charset=utf-8',
        }),
      );
    } else {
      if (!name.endsWith('.json')) name += '.json';
      const Exp = globalThis.LookonExport;
      const data = Exp
        ? Exp.formatSavedJson([exportRecord])
        : JSON.stringify(LookonSavedCore.buildExportBundle([exportRecord], []), null, 2);
      await writeExportBlob(
        name,
        new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], {
          type: 'application/json',
        }),
      );
    }
    status(tr('success'));
    closeExportPop();
  } catch (e) {
    if (e?.name === 'AbortError') return;
    status(tr(e.message in LookonSavedStrings.en ? e.message : 'failed'));
  }
}

function paintMoveMenu(host, record) {
  const existing = host.querySelector('.saved-move-menu');
  if (existing) {
    existing.remove();
    return;
  }
  const menu = document.createElement('div');
  menu.className = 'saved-move-menu';
  const add = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await fn();
        menu.remove();
        await refresh();
      } catch (err) {
        status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
      }
    };
    menu.append(b);
  };
  add(tr('moveToRoot'), () => request('moveRecords', { ids: [record.id], folderId: null, copy: false }));
  for (const folder of folders) {
    if (folder.id === record.folderId) continue;
    add(fillTpl(tr('moveToFolder'), { title: folder.title }), () =>
      request('moveRecords', { ids: [record.id], folderId: folder.id, copy: false }),
    );
    add(fillTpl(tr('copyToFolder'), { title: folder.title }), () =>
      request('moveRecords', { ids: [record.id], folderId: folder.id, copy: true }),
    );
  }
  if (!folders.length) {
    const note = document.createElement('p');
    note.className = 'sheet-note';
    note.textContent = tr('noFolders');
    menu.append(note);
  }
  host.append(menu);
}

function setFolderRailActive(rail, index) {
  if (!rail) return;
  const dots = [...rail.querySelectorAll('.saved-folder-rail-dot')];
  dots.forEach((dot, i) => {
    const isCenter = i === index;
    const dist = Math.abs(i - index);
    dot.classList.toggle('is-on', isCenter);
    dot.classList.toggle('is-near', !isCenter && dist === 1);
    dot.classList.toggle('is-near2', !isCenter && dist === 2);
  });
}

/** Rail hover preview: body lead + answer — not the card title (AI catalog tip-row). */
function bookmarkRailPreview(record) {
  const title = cleanPreviewText(record?.title || '');
  const question = cleanPreviewText(record?.question || '');
  let answer = cleanPreviewText(record?.answer || record?.locator?.quote || '');
  const stripLead = (src, lead) => {
    if (!src || !lead || lead.length < 8) return src;
    if (src === lead) return '';
    if (src.startsWith(lead)) {
      return src.slice(lead.length).replace(/^[\s ·\-—:：]+/, '');
    }
    return src;
  };
  // Drop duplicated title/question prefixes that often pad the stored answer.
  answer = stripLead(answer, title);
  answer = stripLead(answer, question);

  let qLine = question;
  // Prefer real question text; never fall back to title-only for the preview.
  if (!qLine && answer) {
    const cut = answer.search(/[。！？\n]/);
    qLine = cut > 12 && cut < 64 ? answer.slice(0, cut + 1) : clipText(answer, 56);
    answer = answer.slice(qLine.length).replace(/^[\s ·\-—:：]+/, '');
  }
  if (!qLine) qLine = clipText(answer, 56) || '…';
  if (answer === qLine) answer = '';

  return {
    q: clipText(qLine, 72) || '…',
    a: clipText(answer, 140),
  };
}

function showFolderRailTip(tipEl, btn, preview) {
  if (!tipEl || !btn) return;
  const qText = String(preview?.q || '').trim() || '…';
  const aText = String(preview?.a || '').trim();
  tipEl.replaceChildren();
  const q = document.createElement('p');
  q.className = 'tip-row-q';
  q.textContent = qText;
  tipEl.append(q);
  if (aText) {
    const a = document.createElement('p');
    a.className = 'tip-row-a';
    a.textContent = aText;
    tipEl.append(a);
  }
  tipEl.hidden = false;
  const main = tipEl.parentElement;
  if (!main) return;
  const mr = main.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  const tipH = tipEl.offsetHeight || 48;
  const maxTop = Math.max(8, mr.height - tipH - 8);
  const top = Math.min(maxTop, Math.max(8, br.top - mr.top + br.height / 2 - tipH / 2));
  tipEl.style.top = `${top}px`;
  tipEl.style.right = '36px';
  tipEl.style.transform = 'none';
}

/** Shared with settings AI目录 → 绿点 / 长条. */
let catalogRailMark = 'dot';

function applySavedRailMark(root = panel) {
  const mark = catalogRailMark === 'bar' ? 'bar' : 'dot';
  root?.querySelectorAll?.('.saved-folder-rail').forEach((rail) => {
    rail.classList.toggle('is-mark-bar', mark === 'bar');
    rail.classList.toggle('is-mark-dot', mark !== 'bar');
  });
}

async function refreshCatalogRailMark() {
  try {
    const data = await chrome.storage.local.get(CATALOG_STYLE_KEY);
    catalogRailMark = normalizeCatalogStyle(data[CATALOG_STYLE_KEY]).railMark;
  } catch {
    catalogRailMark = 'dot';
  }
  applySavedRailMark();
}

function hideFolderRailTip(tipEl) {
  if (tipEl) tipEl.hidden = true;
}

function bindFolderRailSpy(scroll, rail) {
  if (!scroll || !rail) return;
  let raf = 0;
  const sync = () => {
    raf = 0;
    const cards = [...scroll.querySelectorAll('.saved-item[data-record-id]')];
    const dots = [...rail.querySelectorAll('.saved-folder-rail-dot')];
    if (!cards.length || cards.length !== dots.length) return;
    const focusY = scroll.getBoundingClientRect().top + Math.min(88, scroll.clientHeight * 0.22);
    let best = 0;
    for (let i = 0; i < cards.length; i++) {
      if (cards[i].getBoundingClientRect().top <= focusY + 6) best = i;
      else break;
    }
    if (scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 24) {
      best = cards.length - 1;
    }
    setFolderRailActive(rail, best);
  };
  scroll.addEventListener(
    'scroll',
    () => {
      if (raf) return;
      raf = requestAnimationFrame(sync);
    },
    { passive: true },
  );
  sync();
}

/** Full-screen folder view: header + scroll + right TOC rail. */
function paintFolderStage(list, folder) {
  const stage = document.createElement('div');
  stage.className = 'saved-folder-stage';

  const hd = document.createElement('div');
  hd.className = 'saved-folder-hd';
  hd.dataset.folderId = folder.id;
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'icon-btn saved-folder-back';
  back.setAttribute('aria-label', tr('folderBack'));
  back.innerHTML = SVG.back;
  back.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    leaveFolder();
  };
  const icon = document.createElement('div');
  icon.className = 'saved-folder-icon';
  icon.innerHTML = SVG.folder;
  const meta = document.createElement('div');
  meta.className = 'saved-folder-meta';
  const title = document.createElement('div');
  title.className = 'saved-folder-title';
  title.textContent = folder.title;
  const count = document.createElement('div');
  count.className = 'saved-folder-count';
  count.textContent = fillTpl(tr('folderCount'), { n: folderCount(folder.id) });
  meta.append(title, count);
  hd.append(back, icon, meta);

  const main = document.createElement('div');
  main.className = 'saved-folder-main';
  const scroll = document.createElement('div');
  scroll.className = 'saved-folder-scroll saved-scroll scroll-auto';
  const matches = filteredRecords();
  if (!matches.length) {
    const note = document.createElement('p');
    note.className = 'sheet-note';
    note.textContent = tr('emptyFolder');
    scroll.append(note);
    main.append(scroll);
    bindAutoScrollbar(scroll);
  } else {
    for (const record of matches) paintRecordCard(scroll, record);
    paintBookmarkRail(main, scroll, matches);
  }

  stage.append(hd, main);
  list.append(stage);
}

function paintFolderRow(list, folder) {
  const row = document.createElement('div');
  row.className = 'saved-folder';
  row.dataset.folderId = folder.id;
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  const icon = document.createElement('div');
  icon.className = 'saved-folder-icon';
  icon.innerHTML = SVG.folder;
  const meta = document.createElement('div');
  meta.className = 'saved-folder-meta';
  const title = document.createElement('div');
  title.className = 'saved-folder-title';
  title.textContent = folder.title;
  const count = document.createElement('div');
  count.className = 'saved-folder-count';
  count.textContent = fillTpl(tr('folderCount'), { n: folderCount(folder.id) });
  meta.append(title, count);
  row.append(icon, meta);
  const open = () => {
    openFolderId = folder.id;
    focusId = null;
    paintLabels();
    paintResults();
  };
  row.onclick = open;
  row.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  };
  row.addEventListener('dragover', (e) => {
    e.preventDefault();
    row.classList.add('is-drop');
  });
  row.addEventListener('dragleave', () => row.classList.remove('is-drop'));
  row.addEventListener('drop', async (e) => {
    e.preventDefault();
    row.classList.remove('is-drop');
    const id = e.dataTransfer.getData('text/lookon-saved-id') || e.dataTransfer.getData('text/plain');
    if (!id) return;
    try {
      await request('moveRecords', { ids: [id], folderId: folder.id, copy: false });
      await refresh();
      status(tr('moved'));
    } catch (err) {
      status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
    }
  });
  list.append(row);
}

/** Long text block with fade + expand (no nested scrollbar). */
function paintRecordCard(list, record) {
  const card = document.createElement('article');
  card.className = 'saved-item saved-entry';
  card.dataset.recordId = record.id;
  card.draggable = true;
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/lookon-saved-id', record.id);
    e.dataTransfer.setData('text/plain', record.id);
    e.dataTransfer.effectAllowed = 'move';
  });

  const plat = LookonSavedCore.resolvePlatform(record);
  const answerRaw = String(record.answer || record.locator?.quote || '').trim();
  const questionRaw = String(record.question || '').trim();
  const quoteFlat = cleanPreviewText(answerRaw);
  const questionFlat = cleanPreviewText(questionRaw);

  // Always exactly 2 lines in the list — details open on a separate stage.
  const face = document.createElement('button');
  face.type = 'button';
  face.className = 'saved-card-face';

  const row1 = document.createElement('div');
  row1.className = 'saved-card-row is-title';
  const title = document.createElement('div');
  title.className = 'saved-card-title';
  title.textContent = cardHeadline(record);
  const agent = document.createElement('span');
  agent.className = 'saved-card-agent';
  agent.setAttribute('aria-hidden', 'true');
  const platMeta = plat ? PLATFORM_META[plat] : null;
  const iconHtml = platMeta?.icon
    ? platMeta.icon()
    : plat
      ? providerIconHtml(plat)
      : '';
  if (iconHtml) agent.innerHTML = iconHtml;
  if (plat) agent.title = platformLabel(plat);
  row1.append(title, agent);

  const row2 = document.createElement('div');
  row2.className = 'saved-card-row is-meta';
  const preview = document.createElement('p');
  preview.className = 'saved-sum-quote';
  preview.textContent = clipText(quoteFlat || questionFlat, 64);
  const when = document.createElement('time');
  when.className = 'saved-card-when';
  when.textContent = recordWhen(record);
  row2.append(preview, when);
  face.append(row1, row2);

  face.addEventListener('click', (e) => {
    e.preventDefault();
    openBookmarkId = record.id;
    focusId = record.id;
    paintLabels();
    paintResults();
  });

  card.append(face);
  list.append(card);
}

function mkEntryActBtn(cls, text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'saved-entry-act ' + cls;
  b.textContent = text;
  b.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick(b);
  };
  return b;
}

/** Full bookmark view — list cards stay 2 lines; click drills in here. */
function paintBookmarkDetail(list, record) {
  const stage = document.createElement('div');
  stage.className = 'saved-bookmark-detail';
  stage.dataset.recordId = record.id;

  const plat = LookonSavedCore.resolvePlatform(record);
  const answerRaw = String(record.answer || record.locator?.quote || '').trim();
  const questionRaw = String(record.question || '').trim();
  const quoteFlat = cleanPreviewText(answerRaw);
  const questionFlat = cleanPreviewText(questionRaw);

  const face = document.createElement('div');
  face.className = 'saved-card-face is-static';
  const row1 = document.createElement('div');
  row1.className = 'saved-card-row is-title';
  const title = document.createElement('div');
  title.className = 'saved-card-title';
  title.textContent = cardHeadline(record);
  const agent = document.createElement('span');
  agent.className = 'saved-card-agent';
  agent.setAttribute('aria-hidden', 'true');
  const platMeta = plat ? PLATFORM_META[plat] : null;
  const iconHtml = platMeta?.icon
    ? platMeta.icon()
    : plat
      ? providerIconHtml(plat)
      : '';
  if (iconHtml) agent.innerHTML = iconHtml;
  if (plat) agent.title = platformLabel(plat);
  row1.append(title, agent);
  const row2 = document.createElement('div');
  row2.className = 'saved-card-row is-meta';
  const preview = document.createElement('p');
  preview.className = 'saved-sum-quote';
  preview.textContent = clipText(quoteFlat || questionFlat, 64);
  const when = document.createElement('time');
  when.className = 'saved-card-when';
  when.textContent = recordWhen(record);
  row2.append(preview, when);
  face.append(row1, row2);
  stage.append(face);

  if (questionRaw) {
    const lab = document.createElement('div');
    lab.className = 'saved-card-section-lab';
    lab.textContent = tr('question') || '对应问题';
    const q = document.createElement('p');
    q.className = 'saved-card-question';
    q.textContent = questionFlat;
    stage.append(lab, q);
  }
  if (canJumpSourceUrl(record.url)) {
    const source = document.createElement('a');
    source.className = 'saved-source';
    source.href = record.url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    source.textContent = clipText(record.url.replace(/^https?:\/\//, ''), 72);
    stage.append(source);
  }
  if (answerRaw) {
    const lab = document.createElement('div');
    lab.className = 'saved-card-section-lab';
    lab.textContent = tr('context') || '内容';
    const answer = document.createElement('div');
    answer.className = 'saved-answer md-lite';
    renderMarkdownLiteInto(answer, answerRaw);
    stage.append(lab, answer);
  }

  const acts = document.createElement('div');
  acts.className = 'saved-entry-acts';
  const canJump = canJumpSourceUrl(record.url);
  if (canJump) {
    acts.append(mkEntryActBtn('saved-jump', tr('back'), (btn) => jumpBack(record, btn)));
  }
  acts.append(
    mkEntryActBtn('saved-copy', tr('copy'), async () => {
      const text = [questionRaw, answerRaw].filter(Boolean).join('\n\n');
      try {
        if (!text) throw Error('empty');
        await navigator.clipboard.writeText(text);
        status(tr('copied'));
      } catch {
        status(tr('copyFailed'));
      }
    }),
    mkEntryActBtn('saved-export', tr('exportOne'), () => openExportPop(record)),
    mkEntryActBtn('saved-clip-portal', '推送到过目', () => pushBookmarkToPortal(record)),
    mkEntryActBtn('saved-move', tr('moveFolder'), () => paintMoveMenu(stage, record)),
    mkEntryActBtn('saved-remove', tr('remove'), async (btn) => {
      if (!confirm(tr('confirm'))) return;
      btn.disabled = true;
      try {
        await request('delete', { id: record.id });
        records = records.filter((r) => r.id !== record.id);
        openBookmarkId = null;
        paintTabs();
        paintLabels();
        paintResults();
      } catch (err) {
        status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
      } finally {
        btn.disabled = false;
      }
    }),
  );
  stage.append(acts);
  list.append(stage);
}

/** Shared right-rail TOC for a scroll of .saved-item records. */
function paintBookmarkRail(main, scroll, matches) {
  const rail = document.createElement('nav');
  rail.className = 'saved-folder-rail';
  rail.setAttribute('aria-label', tr('logNavLabel') || '目录');
  const tip = document.createElement('div');
  tip.className = 'saved-folder-rail-tip';
  tip.hidden = true;
  matches.forEach((record, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'saved-folder-rail-dot' + (i === 0 ? ' is-on' : '');
    btn.dataset.railI = String(i);
    const preview = bookmarkRailPreview(record);
    const aria = [preview.q, preview.a].filter(Boolean).join(' — ');
    btn.setAttribute('aria-label', aria || `·${i + 1}`);
    btn.innerHTML = '<i aria-hidden="true"></i>';
    btn.addEventListener('pointerenter', () => showFolderRailTip(tip, btn, preview));
    btn.addEventListener('pointerleave', () => hideFolderRailTip(tip));
    btn.addEventListener('focus', () => showFolderRailTip(tip, btn, preview));
    btn.addEventListener('blur', () => hideFolderRailTip(tip));
    btn.addEventListener('click', () => {
      hideFolderRailTip(tip);
      openBookmarkId = record.id;
      focusId = record.id;
      paintLabels();
      paintResults();
    });
    rail.append(btn);
  });
  rail.classList.toggle('is-mark-bar', catalogRailMark === 'bar');
  rail.classList.toggle('is-mark-dot', catalogRailMark !== 'bar');
  main.append(scroll, rail, tip);
  bindAutoScrollbar(scroll);
  bindFolderRailSpy(scroll, rail);
}

function conversationMatchesFilter(conv, filter = memoryAgentFilters) {
  const ids = normalizeMemoryFilterList(
    Array.isArray(filter) || filter == null || filter === ''
      ? filter
      : filter === 'all'
        ? []
        : [filter],
  );
  if (!ids.length) return true;
  return ids.some((f) => {
    const fam = MEMORY_AGENT_FAMILIES[f];
    if (fam) return fam.platforms.includes(conv?.platform);
    return conv?.platform === f;
  });
}

/** Conversation ids matched by message-body search (null = no active content search). */
let memorySearchHitIds = null;
/** @type {Array<{ conversationId: string, messageId?: string|null, snippet?: string, kind?: string, role?: string, platform?: string, title?: string, sourceUrl?: string }> | null} */
let memorySearchHits = null;
let memorySearchTimer = 0;
let memorySearchGen = 0;
/** Scroll/highlight target after opening a search hit. */
let focusMessageId = null;
/** Last local search metric id (no query text stored). */
let lastMemorySearchId = '';
/** True when the latest search used relaxed / OR matching. */
let lastMemorySearchRelaxed = false;

function matchesSourceKindFilter(conv) {
  if (!sourceKindFilter) return true;
  return sourceKind(conv) === sourceKindFilter;
}

function filteredConversations() {
  let rows = conversations.filter((c) => conversationMatchesFilter(c));
  if (sourceKindFilter) {
    rows = rows.filter((c) => matchesSourceKindFilter(c));
  }
  if (since || until) {
    rows = rows.filter((c) => inDateRange(conversationFilterMs(c)));
  }
  const qRaw = query.trim();
  if (qRaw) {
    if (memorySearchHitIds) {
      rows = rows.filter((c) => memorySearchHitIds.has(c.id));
    } else {
      const q = LookonSavedCore.normalize(qRaw);
      rows = rows.filter((c) =>
        LookonSavedCore.normalize(
          `${displayTitle(c)}\n${c.title}\n${c.platform}\n${sourceLabel(c)}\n${c.externalId}`,
        ).includes(q),
      );
    }
  }
  // Sort by source last activity — never syncedAt / scrape time.
  return sortByTime(rows, (c) => conversationActivityMs(c));
}

function hitsForConversation(conversationId) {
  if (!memorySearchHits || !conversationId) return [];
  return memorySearchHits.filter((h) => h && h.conversationId === conversationId);
}

function highlightSnippetHtml(snippet, qRaw) {
  const text = String(snippet || '');
  if (!text) return '';
  const terms = LookonSavedCore.normalize(qRaw)
    .split(' ')
    .filter((t) => t && t.length >= 1)
    .sort((a, b) => b.length - a.length);
  if (!terms.length) return escapeHtml(text);
  const lower = text.toLowerCase();
  /** @type {Array<{ start: number, end: number }>} */
  const ranges = [];
  for (const term of terms) {
    let from = 0;
    while (from < lower.length) {
      const i = lower.indexOf(term, from);
      if (i < 0) break;
      ranges.push({ start: i, end: i + term.length });
      from = i + Math.max(1, term.length);
    }
  }
  if (!ranges.length) return escapeHtml(text);
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  /** @type {Array<{ start: number, end: number }>} */
  const merged = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  let html = '';
  let cursor = 0;
  for (const r of merged) {
    if (r.start > cursor) html += escapeHtml(text.slice(cursor, r.start));
    html += `<mark>${escapeHtml(text.slice(r.start, r.end))}</mark>`;
    cursor = r.end;
  }
  if (cursor < text.length) html += escapeHtml(text.slice(cursor));
  return html;
}

async function openConversationToMessage(conversationId, messageId) {
  focusMessageId = messageId || null;
  await openConversation(conversationId, { keepFocusMessage: true });
  if (!focusMessageId) return;
  requestAnimationFrame(() => {
    const root = document.getElementById('savedTranscriptMsgs');
    const row = root?.querySelector(
      `.saved-msg[data-msg-id="${CSS.escape(String(focusMessageId))}"]`,
    );
    if (!row) return;
    row.classList.add('is-search-hit');
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const wrap = row.querySelector('.saved-msg-body-wrap');
    if (wrap?.classList.contains('is-collapsed')) {
      wrap.classList.remove('is-collapsed');
      const toggle = wrap.querySelector('.saved-msg-expand');
      if (toggle) toggle.textContent = tr('collapseDetail') || '收起';
    }
  });
}

/** Apply a memorySearch response into panel state + metrics. */
function applyMemorySearchOut(out, { gen, t0, panelClientFallback = false } = {}) {
  if (gen != null && gen !== memorySearchGen) return false;
  if (viewMode !== 'memory') return false;
  if (panelClientFallback) {
    memorySearchHitIds = null;
    memorySearchHits = null;
    lastMemorySearchRelaxed = false;
  } else {
    memorySearchHitIds = new Set((out.conversations || []).map((c) => c.id));
    memorySearchHits = Array.isArray(out.hits) ? out.hits : [];
    lastMemorySearchRelaxed = !!out.relaxed;
  }
  const summary = summarizeSearchOutcome({
    hits: memorySearchHits || [],
    conversations: out?.conversations || [],
    panelClientFallback: !!panelClientFallback,
    relaxed: lastMemorySearchRelaxed,
    latencyMs: Date.now() - (t0 || Date.now()),
  });
  recordSearchQuery(summary)
    .then((m) => {
      if (gen == null || gen === memorySearchGen) lastMemorySearchId = m.searchId || '';
    })
    .catch(() => {});
  paintResults();
  return true;
}

/** Explicit relaxed search (user CTA only — never silent). */
async function runRelaxedMemorySearch() {
  const qRaw = query.trim();
  if (viewMode !== 'memory' || !qRaw) return;
  const gen = ++memorySearchGen;
  if (memorySearchTimer) {
    clearTimeout(memorySearchTimer);
    memorySearchTimer = 0;
  }
  const t0 = Date.now();
  try {
    const out = await request('memorySearch', { query: qRaw, limit: 100, mode: 'relaxed' });
    applyMemorySearchOut(out, { gen, t0 });
  } catch {
    applyMemorySearchOut(null, { gen, t0, panelClientFallback: true });
  }
}

/** Debounced: search titles + message bodies for memory mode (strict by default). */
async function scheduleMemorySearch() {
  if (memorySearchTimer) clearTimeout(memorySearchTimer);
  const qRaw = query.trim();
  if (viewMode !== 'memory' || !qRaw) {
    memorySearchHitIds = null;
    memorySearchHits = null;
    lastMemorySearchId = '';
    lastMemorySearchRelaxed = false;
    memorySearchGen += 1;
    return;
  }
  const gen = ++memorySearchGen;
  memorySearchTimer = setTimeout(async () => {
    memorySearchTimer = 0;
    const t0 = Date.now();
    try {
      const out = await request('memorySearch', { query: qRaw, limit: 100, mode: 'strict' });
      applyMemorySearchOut(out, { gen, t0 });
    } catch {
      applyMemorySearchOut(null, { gen, t0, panelClientFallback: true });
    }
  }, 180);
}

function familyLabel(conv) {
  for (const fam of Object.values(MEMORY_AGENT_FAMILIES)) {
    if (fam.platforms.includes(conv?.platform)) return fam.label();
  }
  return platformLabel(conv?.platform) || conv?.platform || '';
}

function sourceKind(conv) {
  // Persisted sourceKind → legacy source/platform inference → empty
  return resolveUiSourceKind(conv) || '';
}

function sourceLabel(conv) {
  const kind = sourceKind(conv);
  if (kind === 'web') return tr('agentBadgeWeb') || tr('sourceWeb') || '网页';
  if (kind === 'local') return tr('agentBadgeLocal') || tr('sourceAgent') || '电脑版';
  return '';
}

function sourceIconHtml(conv) {
  const kind = sourceKind(conv);
  if (kind === 'web') return SVG.sourceWeb;
  if (kind === 'local') return SVG.sourceLocal;
  return '';
}

/** Lookon-side storage badge — not "content never left the device". */
function storageBadgeKind(conv) {
  return resolveStorageBadge({
    vaultSyncStatus: conv?.vaultSyncStatus,
    vaultSyncProbeFailed: !!conv?.vaultSyncProbeFailed,
  });
}

function storageBadgeLabel(kind) {
  if (kind === STORAGE_BADGE.SYNCED) return tr('storageSynced') || '已开启同步';
  if (kind === STORAGE_BADGE.UNCONFIRMED) {
    return tr('storageUnconfirmed') || '本机保存，未确认同步';
  }
  return tr('storageLocal') || '本机保存';
}

function appendStorageBadge(parent, conv, className = 'saved-storage-badge') {
  if (!parent) return null;
  const kind = storageBadgeKind(conv);
  const el = document.createElement('span');
  el.className = `${className} is-${kind}`;
  el.textContent = storageBadgeLabel(kind);
  el.title = tr('storageHint') || storageBadgeLabel(kind);
  parent.append(el);
  return el;
}

function localSourceExplain(conv) {
  const name =
    familyLabel(conv) ||
    platformLabel(conv?.platform) ||
    String(conv?.displayName || conv?.sourceName || '').trim();
  if (name) {
    return fillTpl(tr('localSourceExplainWithName') || '本机来源：{name}', { name });
  }
  return tr('localSourceExplain') || '本机会话，无网页原链接';
}

function focusLocalTranscript() {
  const msgs = document.getElementById('savedTranscriptMsgs');
  if (msgs && !msgs.hidden) {
    msgs.scrollTop = 0;
    msgs.focus?.();
  }
  const conv = conversations.find((c) => c.id === openConversationId);
  status(localSourceExplain(conv) || tr('viewLocalFull') || '查看本机全文');
}

function sessionPlatformIconHtml(conv) {
  const plat = String(conv?.platform || '');
  const fam = Object.values(MEMORY_AGENT_FAMILIES).find((f) => f.platforms.includes(plat));
  if (fam?.icon) return fam.icon();
  return PLATFORM_META[plat]?.icon?.() || providerIconHtml(plat) || '';
}

function emptyMemoryHint() {
  const f = primaryMemoryAgent();
  if (f === 'chatgpt') return tr('emptyMemoryChatgpt');
  if (f === 'workbuddy') return tr('emptyMemoryWorkbuddy');
  if (f === 'minimax') return tr('emptyMemoryMinimax');
  if (f === 'claude') return tr('emptyMemoryClaude');
  if (f === 'qwen') return tr('emptyMemoryQwen');
  if (f === 'cursor') return tr('emptyMemoryCursor');
  if (f === 'opencode') return tr('emptyMemoryOpencode');
  if (f === 'orca') return tr('emptyMemoryOrca');
  if (f === 'codebuddy') return tr('emptyMemoryCodebuddy');
  if (f === 'marvis') return tr('emptyMemoryMarvis');
  if (f === 'perplexity') return tr('emptyMemoryPerplexity');
  if (f === 'deepseek') return tr('emptyMemoryDeepseek');
  if (f === 'dsh') return tr('emptyMemoryDsh');
  if (f === 'doubao') return tr('emptyMemoryDoubao');
  if (f === 'gemini') return tr('emptyMemoryGemini');
  if (f === 'kimi') return tr('emptyMemoryKimi');
  if (f === 'yuanbao') return tr('emptyMemoryYuanbao');
  if (MEMORY_AGENT_FAMILIES[f]) {
    return fillTpl(tr('emptyMemory') || '', {
      name: MEMORY_AGENT_FAMILIES[f].label(),
    });
  }
  return tr('emptyMemory');
}

function captureScroll(el) {
  if (!el) return null;
  return { top: el.scrollTop, height: el.scrollHeight };
}

function restoreScroll(el, snap) {
  if (!el || !snap) return;
  const max = Math.max(0, el.scrollHeight - el.clientHeight);
  el.scrollTop = Math.max(0, Math.min(max, snap.top));
}

function scrollOpenSessionIntoView({ smooth = false } = {}) {
  if (!openConversationId) return;
  const list = document.getElementById('savedResults');
  const btn = list?.querySelector(
    `.saved-session-item[data-id="${CSS.escape(String(openConversationId))}"]`,
  );
  btn?.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
}

function paintSessionItem(list, conv) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'saved-session-item' + (conv.id === openConversationId ? ' is-on' : '');
  btn.dataset.id = conv.id;

  const row = document.createElement('span');
  row.className = 'saved-session-item-row';
  const ico = document.createElement('span');
  ico.className = 'saved-session-item-ico';
  ico.setAttribute('aria-hidden', 'true');
  ico.innerHTML = sessionPlatformIconHtml(conv) || SVG.selection;

  const body = document.createElement('span');
  body.className = 'saved-session-item-body';
  const title = document.createElement('span');
  title.className = 'saved-session-item-title';
  title.textContent = displayTitle(conv);

  const meta = document.createElement('span');
  meta.className = 'saved-session-item-meta';
  const srcIco = sourceIconHtml(conv);
  const srcLab = sourceLabel(conv);
  if (srcIco) {
    const src = document.createElement('span');
    src.className = 'saved-session-item-src';
    src.setAttribute('aria-hidden', 'true');
    src.title = srcLab;
    src.innerHTML = srcIco;
    meta.append(src);
  }
  appendStorageBadge(meta, conv, 'saved-storage-badge');
  const bits = document.createElement('span');
  bits.className = 'saved-session-item-bits';
  // Waiting state is driven only by explicit importStatus — never messageCount===0.
  const importBit =
    conv.importStatus === 'pending'
      ? tr('geminiAwaitImport') || '等待导入'
      : conv.importStatus === 'awaiting_update' || conv.importStatus === 'stale'
        ? tr('geminiAwaitUpdate') || '等待更新'
        : conv.importStatus === 'failed'
          ? tr('geminiImportFailed') || '导入失败'
          : '';
  // Explainable row: AI · source channel · time (+ import state).
  // Local rows already show「本机保存」— omit「电脑版」text so the two don't stack.
  const channelBit = sourceKind(conv) === 'local' ? '' : srcLab;
  bits.textContent = [
    familyLabel(conv),
    channelBit,
    importBit || (conv.messageCount ? `${conv.messageCount}` : ''),
    conversationWhenLabel(conv),
  ]
    .filter(Boolean)
    .join(' · ');
  bits.title = [
    familyLabel(conv),
    displayTitle(conv),
    srcLab,
    storageBadgeLabel(storageBadgeKind(conv)),
    conversationWhenLabel(conv),
  ]
    .filter(Boolean)
    .join(' · ');
  meta.append(bits);

  body.append(title, meta);

  const convHits = query.trim() ? hitsForConversation(conv.id) : [];
  const snipHits = convHits
    .filter((h) => h.kind !== 'title' && h.snippet)
    .slice(0, 2);
  if (snipHits.length) {
    const snips = document.createElement('span');
    snips.className = 'saved-session-hits';
    for (const hit of snipHits) {
      const line = document.createElement('span');
      line.className = 'saved-session-hit';
      line.innerHTML = highlightSnippetHtml(hit.snippet, query);
      const roleLab =
        hit.role === 'user'
          ? tr('userLabel') || '用户'
          : memoryRoleShort(conv, hit.role || 'assistant');
      line.title = `${roleLab} · ${displayTitle(conv)}`;
      line.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        void openConversationToMessage(conv.id, hit.messageId || null);
      });
      snips.append(line);
    }
    const more = Math.max(0, convHits.filter((h) => h.kind !== 'title').length - snipHits.length);
    if (more > 0) {
      const rest = document.createElement('span');
      rest.className = 'saved-session-hit-more';
      rest.textContent = fillTpl(tr('searchHitsMore') || '另有 {n} 处', { n: more });
      snips.append(rest);
    }
    body.append(snips);
  } else if (convHits.some((h) => h.kind === 'title')) {
    const snips = document.createElement('span');
    snips.className = 'saved-session-hits';
    const line = document.createElement('span');
    line.className = 'saved-session-hit is-title-hit';
    line.textContent = tr('searchHitTitle') || '标题匹配';
    snips.append(line);
    body.append(snips);
  }

  row.append(ico, body);
  btn.append(row);
  btn.onclick = () => {
    const firstMsg = snipHits.find((h) => h.messageId);
    if (firstMsg?.messageId) void openConversationToMessage(conv.id, firstMsg.messageId);
    else void openConversation(conv.id);
  };
  list.append(btn);
}

function isNoiseMemoryUserContent(content) {
  return Boolean(
    globalThis.LookonDshImport?.isNoiseUserContent?.(content) ||
      globalThis.LookonCodexImport?.isNoiseUserContent?.(content) ||
      globalThis.LookonMinimaxImport?.isNoiseUserContent?.(content),
  );
}

function memoryAiLabel(conv) {
  const platform = String(conv?.platform || '');
  const fam = PLATFORM_META[platform];
  const name = fam?.label || 'AI';
  return fillTpl(tr('aiSaid'), { name });
}

function memoryRoleShort(conv, role) {
  if (role === 'user') return tr('userLabel') || tr('youSaid') || '用户';
  const platform = String(conv?.platform || '');
  const fam = PLATFORM_META[platform];
  return fam?.label || tr('aiLabel') || 'AI';
}

function formatMsgTime(ts) {
  const t = Number(ts) || 0;
  if (!t) return '';
  try {
    return new Date(t).toLocaleString();
  } catch {
    return '';
  }
}

function formatRelativeShort(ts) {
  const t = Number(ts) || 0;
  if (!t) return '';
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 90) return tr('codexSyncJustNow') || '刚刚';
  if (sec < 3600) return fillTpl(tr('codexSyncMinutesAgo') || '{n} 分钟前', { n: Math.floor(sec / 60) });
  if (sec < 86400) return fillTpl(tr('codexSyncHoursAgo') || '{n} 小时前', { n: Math.floor(sec / 3600) });
  return fillTpl(tr('codexSyncDaysAgo') || '{n} 天前', { n: Math.floor(sec / 86400) });
}

async function copyText(text) {
  const value = String(text || '');
  if (!value) throw Error('empty');
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/** Build Q/A quote text for one transcript bubble (capped for sidepanel draft). */
function messageQuoteText(msg) {
  const content = String(msg?.content || '').trim();
  if (!content) return '';
  const qMark = tr('quoteQ') || '【问】';
  const aMark = tr('quoteA') || '【答】';
  const cleaned = (conversationMessages || []).filter(
    (m) => !(m.role === 'user' && isNoiseMemoryUserContent(m.content)),
  );
  const idx = cleaned.findIndex((m) => m && msg && m.id && m.id === msg.id);
  let q = '';
  let a = '';
  if (msg.role === 'user') {
    q = content;
    const next = idx >= 0 ? cleaned[idx + 1] : null;
    if (next && next.role !== 'user') a = String(next.content || '').trim();
  } else {
    a = content;
    const prev = idx > 0 ? cleaned[idx - 1] : null;
    if (prev && prev.role === 'user') q = String(prev.content || '').trim();
  }
  const body = [q ? `${qMark}${q}` : '', a ? `${aMark}${a}` : !q ? content : '']
    .filter(Boolean)
    .join('\n\n');
  return body.slice(0, 8000);
}

/** Quote a message card into the sidepanel chat input for a second look (no auto prefix). */
async function quoteMessageToLookon(msg, conv) {
  const selection = messageQuoteText(msg);
  if (!selection) throw Error('noAnswer');
  const aiName =
    PLATFORM_META[conv?.platform]?.label || familyLabel(conv) || conv?.platform || 'AI';
  const quoteTitle = [
    aiName,
    displayTitle(conv),
    storageBadgeLabel(storageBadgeKind(conv)),
  ]
    .filter(Boolean)
    .join(' · ');
  const out = await chrome.runtime.sendMessage({
    type: 'selection_ask',
    payload: {
      selection,
      prompt: '',
      label: tr('reviewQuote') || '继续追问',
      draft: true,
      quoteTitle,
      fromMemory: true,
    },
  });
  if (!out?.ok) throw Error(out?.error || 'failed');
  // Close the library sheet so chat + quote card are visible.
  // Already inside the sidepanel — ignore panelOpened (no sender.tab).
  close();
  status(tr('askQuoteDraft') || '已引用历史回答，可直接编辑后追问。');
  return out;
}

function paintTranscriptMeta(conv, visibleCount, hiddenCount) {
  const meta = document.getElementById('savedTranscriptMeta');
  if (!meta) return;
  if (!conv) {
    meta.hidden = true;
    meta.replaceChildren();
    return;
  }
  meta.hidden = false;
  meta.replaceChildren();
  const badge = document.createElement('span');
  badge.className = 'saved-transcript-badge';
  badge.textContent = PLATFORM_META[conv.platform]?.label || conv.platform || 'AI';
  meta.append(badge);
  const srcLab = sourceLabel(conv);
  if (srcLab) {
    const src = document.createElement('span');
    src.className = 'saved-transcript-meta-item';
    src.textContent = srcLab;
    meta.append(src);
  }
  {
    const completeness = String(conv?.completeness || '').trim();
    const completenessLabel =
      completeness === 'full'
        ? tr('completenessFull') || '完整'
        : completeness === 'partial'
          ? tr('completenessPartial') || '部分'
          : completeness === 'visible_only'
            ? tr('completenessVisibleOnly') || '可见快照'
            : completeness === 'metadata_only'
              ? tr('completenessMetadataOnly') || '仅元数据'
              : '';
    if (completenessLabel) {
      const c = document.createElement('span');
      c.className = 'saved-transcript-meta-item is-completeness';
      c.textContent = completenessLabel;
      if (conv?.consistency === 'wal-fallback' || conv?.consistency === 'main-only') {
        c.title =
          conv.consistency === 'wal-fallback'
            ? tr('agentSyncWalFallback') || 'WAL 回退（可能不完整）'
            : tr('agentSyncMainOnly') || '仅主库';
      }
      meta.append(c);
    }
  }
  appendStorageBadge(meta, conv, 'saved-storage-badge');
  const count = document.createElement('span');
  count.className = 'saved-transcript-meta-item';
  count.textContent = fillTpl(tr('msgCountShort') || '{n}', { n: visibleCount });
  meta.append(count);
  const when = conversationWhenLabel(conv);
  if (when) {
    const time = document.createElement('span');
    time.className = 'saved-transcript-meta-item';
    time.textContent = when;
    meta.append(time);
  }
  if (!canJumpSourceUrl(conv?.sourceUrl)) {
    const local = document.createElement('span');
    local.className = 'saved-transcript-meta-item is-local-source';
    local.textContent = localSourceExplain(conv);
    meta.append(local);
  }
  if (hiddenCount > 0) {
    const tog = document.createElement('button');
    tog.type = 'button';
    tog.className = 'saved-transcript-meta-btn' + (showHiddenMessages ? ' is-on' : '');
    tog.textContent = showHiddenMessages
      ? tr('hide') || '隐藏'
      : `${tr('showHiddenMsgs') || '显示已隐藏'} (${hiddenCount})`;
    tog.addEventListener('click', () => {
      showHiddenMessages = !showHiddenMessages;
      paintTranscript();
    });
    meta.append(tog);
  }
}

function displayMemoryContent(msg) {
  let text = String(msg?.content || '');
  if (msg?.role === 'user' && typeof globalThis.LookonDshImport?.stripEmbeddedHarnessNoise === 'function') {
    text = globalThis.LookonDshImport.stripEmbeddedHarnessNoise(text);
  }
  return text;
}

function paintMessageRow(list, msg, conv) {
  const displayContent = displayMemoryContent(msg);
  if (msg.role === 'user' && isNoiseMemoryUserContent(displayContent || msg.content)) {
    return;
  }
  if (msg.role === 'user' && !String(displayContent || '').trim()) return;
  const hidden = !!msg.hiddenAt;
  const row = document.createElement('article');
  row.className =
    'saved-msg' +
    (msg.role === 'user' ? ' is-user' : ' is-ai') +
    (hidden ? ' is-hidden' : '') +
    (focusMessageId && msg.id === focusMessageId ? ' is-search-hit' : '');
  row.dataset.msgId = msg.id || '';

  const head = document.createElement('div');
  head.className = 'saved-msg-hd';
  const role = document.createElement('span');
  role.className = 'saved-msg-role';
  role.textContent = memoryRoleShort(conv, msg.role);
  const time = document.createElement('time');
  time.className = 'saved-msg-time';
  time.textContent = formatMsgTime(msg.createdAt || conv?.updatedAt);
  head.append(role, time);

  const bodyWrap = document.createElement('div');
  bodyWrap.className = 'saved-msg-body-wrap';
  const body = document.createElement('div');
  body.className = 'saved-msg-body md-lite';
  renderMarkdownLiteInto(body, displayContent || '');
  bodyWrap.append(body);

  const acts = document.createElement('div');
  acts.className = 'saved-msg-acts';
  const mkBtn = (label, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'saved-msg-act';
    b.textContent = label;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  };
  acts.append(
    mkBtn(tr('copy') || '复制', async () => {
      try {
        await copyText(msg.content || '');
        status(tr('copied') || '已复制');
      } catch {
        status(tr('copyFailed') || '复制失败');
      }
    }),
  );
  if (canJumpSourceUrl(conv?.sourceUrl)) {
    acts.append(
      mkBtn(tr('openOriginal') || '打开原对话', () => {
        chrome.tabs
          .create({ url: String(conv.sourceUrl) })
          .catch(() => status(tr('jumpFailed') || '打开失败'));
      }),
    );
  }
  acts.append(
    mkBtn(tr('bookmark') || '收藏', () =>
      bookmarkMemoryMessage(conv, msg).catch((err) => status(bookmarkErrorStatus(err))),
    ),
  );
  acts.append(
    mkBtn(tr('reviewQuote') || '继续追问', () => {
      quoteMessageToLookon(msg, conv).catch((err) =>
        status(tr(err?.message) || tr('failed')),
      );
    }),
  );
  acts.append(
    mkBtn(hidden ? tr('restoreMessage') || '恢复' : tr('hideMessage') || '隐藏', () =>
      toggleMessageHidden(msg).catch(() => status(tr('failed'))),
    ),
  );

  row.append(head, bodyWrap, acts);
  list.append(row);

  // Collapse long bubbles after layout.
  requestAnimationFrame(() => {
    const LIMIT = 240;
    if (body.scrollHeight <= LIMIT + 48) return;
    bodyWrap.classList.add('is-collapsed');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'saved-msg-expand';
    toggle.textContent = tr('expandBubble') || '展开';
    toggle.addEventListener('click', () => {
      bodyWrap.classList.toggle('is-collapsed');
      toggle.textContent = bodyWrap.classList.contains('is-collapsed')
        ? tr('expandBubble') || '展开'
        : tr('collapseDetail') || '收起';
    });
    bodyWrap.append(toggle);
  });
}

function paintTranscript({ preserveScroll = false } = {}) {
  const hd = document.getElementById('savedTranscriptHd');
  const titleEl = document.getElementById('savedTranscriptTitle');
  const empty = document.getElementById('savedTranscriptEmpty');
  const msgs = document.getElementById('savedTranscriptMsgs');
  const jumpBtn = document.getElementById('btnTranscriptJump');
  if (!empty || !msgs) return;
  const snap = preserveScroll ? captureScroll(msgs) : null;
  if (!openConversationId) {
    if (hd) hd.hidden = true;
    paintTranscriptMeta(null, 0, 0);
    empty.hidden = false;
    empty.textContent = filteredConversations().length
      ? coachAwarePickHint()
      : coachAwareEmptyHint();
    msgs.hidden = true;
    msgs.replaceChildren();
    if (jumpBtn) jumpBtn.hidden = true;
    paintTranscriptManage();
    return;
  }
  const conv = conversations.find((c) => c.id === openConversationId);
  if (hd) hd.hidden = false;
  if (titleEl) titleEl.textContent = displayTitle(conv || { title: '' });
  empty.hidden = true;
  msgs.hidden = false;
  msgs.replaceChildren();
  paintTranscriptManage();
  if (jumpBtn) {
    const canJump = canJumpSourceUrl(conv?.sourceUrl);
    jumpBtn.hidden = false;
    jumpBtn.disabled = false;
    const lab = canJump
      ? tr('openOriginal') || '打开原对话'
      : tr('viewLocalFull') || '查看本机全文';
    jumpBtn.title = canJump ? lab : localSourceExplain(conv) || lab;
    jumpBtn.setAttribute('aria-label', lab);
    jumpBtn.dataset.jumpMode = canJump ? 'web' : 'local';
    jumpBtn.classList.toggle('is-disabled', false);
    jumpBtn.classList.toggle('is-local-view', !canJump);
  }
  const cleaned = (conversationMessages || []).filter(
    (m) => !(m.role === 'user' && isNoiseMemoryUserContent(m.content)),
  );
  const hiddenCount = cleaned.filter((m) => m.hiddenAt).length;
  const visible = cleaned.filter(
    (m) =>
      (showHiddenMessages || !m.hiddenAt) &&
      matchesRoleFilter(m.role === 'user' ? 'user' : 'assistant'),
  );
  paintTranscriptMeta(conv, visible.length, hiddenCount);
  if (!visible.length) {
    const note = document.createElement('p');
    note.className = 'saved-session-empty';
    note.textContent = roleFilter ? tr('roleFilterEmpty') || tr('emptySession') : tr('emptySession');
    msgs.append(note);
    restoreScroll(msgs, snap);
    return;
  }
  for (const msg of visible) paintMessageRow(msgs, msg, conv);
  restoreScroll(msgs, snap);
}

async function toggleMessageHidden(msg) {
  if (!msg?.id) return;
  const nextHidden = msg.hiddenAt ? null : Date.now();
  const out = await request('memoryPatchMessage', { id: msg.id, hiddenAt: nextHidden });
  const updated = out?.message || { ...msg, hiddenAt: nextHidden };
  conversationMessages = (conversationMessages || []).map((m) =>
    m.id === msg.id ? { ...m, ...updated } : m,
  );
  status(nextHidden ? tr('messageHidden') || '已隐藏' : tr('messageRestored') || '已恢复');
  paintTranscript();
  persistPanelCache().catch(() => {});
}

async function renameOpenConversation() {
  const conv = conversations.find((c) => c.id === openConversationId);
  if (!conv) return;
  const current = displayTitle(conv);
  const next = window.prompt(tr('editTitle') || '修改标题', current);
  if (next == null) return;
  const title = String(next).trim();
  if (!title || title === current) return;
  try {
    await request('memoryUpsert', {
      conversation: {
        source: conv.source,
        platform: conv.platform,
        externalId: conv.externalId,
        title,
        sourceUrl: conv.sourceUrl || null,
      },
      messages: [],
    });
    conv.title = title;
    status(tr('titleUpdated') || '标题已更新');
    paintTranscript();
    paintMemoryResults();
    persistPanelCache().catch(() => {});
  } catch {
    status(tr('failed'));
  }
}

function bookmarkErrorStatus(err) {
  const key = String(err?.message || 'failed');
  if (key === 'quota') return tr('quota');
  if (key === 'empty') return tr('empty') || tr('noAnswer') || tr('failed');
  if (LookonSavedStrings?.en && key in LookonSavedStrings.en) return tr(key);
  return tr('failed');
}

/** User-facing FS reauth copy — always names 电脑版 (and product when known). */
function localReauthStatus(productLabel = '') {
  const label = String(productLabel || '').trim();
  if (label) {
    return fillTpl(tr('agentSummaryNeedReauthNamed') || '{name} 电脑版需要重新授权', {
      name: label,
    });
  }
  return tr('agentSummaryNeedReauth') || tr('codexStatusNeedAuth') || '电脑版需要重新授权';
}

/**
 * Show FS reauth only on 全部 / matching agent rail.
 * Persist need_auth on the source separately; this only controls the status bar.
 */
function statusLocalReauth(productLabel, family = '') {
  const target = familyOfAgentId(family) || '';
  if (target && !railIncludesFamily(target)) return;
  // Clickable status — user taps to re-grant FS Access (or re-pick the folder).
  status(localReauthStatus(productLabel), {
    force: true,
    family: target || primaryMemoryAgent() || '',
  });
}

/** Status / Codex banner: revive folder permission (user gesture required). */
async function runLocalReauthForFamily(family = '') {
  const fam =
    familyOfAgentId(family) ||
    familyOfAgentId(statusOwnerFamily) ||
    familyOfAgentId(primaryMemoryAgent());
  if (fam) {
    const type = sourceTypeForFamily(fam);
    const source = type ? findSourceByType(memorySources, type) : null;
    if (source?.id) {
      status(tr('loading') || '…', { force: true, family: fam });
      await syncSourceById(source.id, { forcePick: true });
      return;
    }
    openManage({ focusFamily: fam });
    return;
  }
  const codex = findSourceByType(memorySources, 'codex');
  if (codex?.id && (sourceNeedsHardReauth(codex) || codex.status === 'need_auth')) {
    status(tr('loading') || '…', { force: true, family: 'chatgpt' });
    await syncSourceById(codex.id, { forcePick: true });
    return;
  }
  openManage();
}

/** Product label for a local source type when restoring FS reauth copy. */
function localReauthProductForType(type) {
  if (type === 'codex') return 'Codex';
  if (type === 'claude') return 'Claude Code';
  if (type === 'workbuddy') return 'WorkBuddy';
  if (type === 'dsh') return 'DeepSeek Harness';
  if (type === 'minimax') return 'MiniMax';
  if (type === 'qwen') return 'Qwen Code';
  if (type === 'cursor') return 'Cursor';
  if (type === 'codebuddy') return 'CodeBuddy';
  if (type === 'marvis') return 'Marvis';
  if (type === 'opencode') return 'OpenCode';
  if (type === 'orca') return 'Orca';
  return SOURCE_ADAPTERS[type]?.label || type || '';
}

/**
 * After web sync / chip clears #savedStatus, restore local FS reauth from need_auth truth.
 * Only paints when the active rail owns that local source.
 */
function restoreLocalReauthStatusForCurrentRail() {
  const fam = primaryMemoryAgent();
  if (!fam || fam === 'all') return;
  const types = localTypesForFamily(fam);
  for (const type of types) {
    const src = findSourceByType(memorySources, type);
    if (
      !src ||
      !(
        sourceNeedsHardReauth(src) ||
        (src.status === 'need_auth' && src.permission === 'denied')
      )
    ) {
      continue;
    }
    statusLocalReauth(localReauthProductForType(type), fam);
    return;
  }
}

/**
 * Map sync/import failures — avoid labeling FS gesture loss as storage-full.
 * Never use bare「需要重新授权」without naming 电脑版; Claude web permission ≠ FS reauth.
 */
function syncErrorStatus(err, { product = '' } = {}) {
  const name = String(err?.name || '');
  const key = String(err?.message || 'failed');
  if (/QuotaExceeded/i.test(name) || /quota/i.test(key) || key === 'quota') return tr('quota');
  if (
    name === 'NotAllowedError' ||
    name === 'SecurityError' ||
    key === 'need_auth' ||
    key === 'permission' ||
    /user activation|File chooser dialog/i.test(key)
  ) {
    return localReauthStatus(product);
  }
  if (/unable to open database|SQLITE_CANTOPEN|CANTOPEN/i.test(key)) {
    const label = String(product || '').trim() || 'SQLite';
    return `${label} 数据库打开失败，请重选 db（可连同 WAL）后重试`;
  }
  if (LookonSavedStrings?.en && key in LookonSavedStrings.en) return tr(key);
  // Local DB imports: surface the real error — never the web「请确认已登录」copy.
  const label = String(product || '').trim();
  if (label && /opencode|orca|cursor|marvis|sqlite|database|vfs|blob|journal/i.test(`${label} ${key}`)) {
    return `${label}：${key.slice(0, 120)}`;
  }
  // Sync/import default — never the bookmark storage「操作失败」copy.
  return tr('agentSyncFailed') || '同步失败，请确认已登录后重试';
}

/** Drop stale FS「需要重新授权」owned by another rail; keep own-rail / 全部. */
function clearStaleFsReauthStatus() {
  const fam = primaryMemoryAgent();
  if (fam === 'all') return;
  // Owner matches current rail — keep (Codex on chatgpt, Claude Code on claude, …).
  if (statusOwnerFamily && statusOwnerFamily === fam) return;
  const s = document.getElementById('savedStatus');
  if (!s || s.hidden) return;
  const text = String(s.textContent || '').trim();
  if (!text) return;
  const dead = [
    tr('codexStatusNeedAuth'),
    tr('codexReauthBanner'),
    tr('agentSummaryNeedReauth'),
  ].filter(Boolean);
  const namedTpl = tr('agentSummaryNeedReauthNamed') || '';
  const looksNamed =
    !!namedTpl &&
    namedTpl.includes('{name}') &&
    text.includes(namedTpl.split('{name}')[0] || '') &&
    /电脑版需要重新授权|desktop needs reauth/i.test(text);
  const looksFs =
    dead.includes(text) ||
    looksNamed ||
    /需要重新授权|re-?auth|电脑版需要|desktop needs reauth/i.test(text);
  if (looksFs) status('', { force: true });
}

async function loadDirHandleForSourceType(type) {
  if (type === 'codex') return loadCodexDirHandle();
  if (type === 'workbuddy') return loadWbDirHandle();
  if (type === 'dsh') return loadDshDirHandle();
  if (type === 'minimax') return loadMmDirHandle();
  if (type === 'claude') return loadClaudeDirHandle();
  if (type === 'qwen') return loadQwenDirHandle();
  if (type === 'cursor') return loadCursorDirHandle();
  if (type === 'opencode') return loadOpencodeDirHandle();
  if (type === 'orca') return loadOrcaDirHandle();
  if (type === 'codebuddy') return loadCodebuddyDirHandle();
  if (type === 'marvis') return loadMarvisDirHandle();
  return null;
}

/** Revive stored folder permission while a click gesture may still be valid. */
async function revivePermissionForSourceType(type, source = null) {
  try {
    const handle =
      type === 'custom' && source
        ? await loadCustomDirHandle(source)
        : await loadDirHandleForSourceType(type);
    if (!handle || isLikelyDocumentsFolder(handle.name)) return false;
    return ensureDirPermission(handle, {
      interactive: true,
      trackCodex: type === 'codex',
    });
  } catch {
    return false;
  }
}

function threadExportLines(conv, messages) {
  const lines = [];
  if (conv) lines.push(`# ${displayTitle(conv)}`, '');
  for (const msg of messages || []) {
    if (msg.hiddenAt && !showHiddenMessages) continue;
    if (msg.role === 'user' && isNoiseMemoryUserContent(msg.content)) continue;
    lines.push(`## ${memoryRoleShort(conv, msg.role)}`, String(msg.content || '').trim(), '');
  }
  return lines;
}

const POINTER_BOOKMARK_PLATS = new Set([
  'kimi',
  'chatgpt',
  'gemini',
  'deepseek',
  'doubao',
  'yuanbao',
  'workbuddy',
  'minimax',
  'perplexity',
]);

function visibleThreadMessages(messages) {
  return (messages || []).filter(
    (m) => !(m.role === 'user' && isNoiseMemoryUserContent(m.content)) && !m.hiddenAt,
  );
}

/** Split a thread into Q→A turn bookmarks (one record per assistant reply). */
function buildTurnBookmarkRecords(conv, messages) {
  if (!conv) return [];
  const visible = visibleThreadMessages(messages);
  if (!visible.length) return [];
  const url = String(conv.sourceUrl || '').trim();
  const hasWeb = canJumpSourceUrl(url);
  const plat = String(conv.platform || '');
  const pointerOk = hasWeb && POINTER_BOOKMARK_PLATS.has(plat);
  const title = displayTitle(conv);
  const turns = [];
  let pendingQ = '';
  let pendingQId = null;
  for (const msg of visible) {
    if (msg.role === 'user') {
      pendingQ = String(msg.content || '');
      pendingQId = msg.id || null;
      continue;
    }
    if (msg.role !== 'assistant') continue;
    const answer = String(msg.content || '').trim();
    if (!answer) continue;
    const question = String(pendingQ || title).trim();
    turns.push({
      platform: pointerOk ? plat : 'selection',
      kind: pointerOk ? 'pointer' : 'text',
      url: hasWeb ? url : '',
      title,
      conversationId: conv.id || null,
      messageId: msg.id || pendingQId || null,
      question: question.slice(0, 500),
      answer: pointerOk ? answer.slice(0, 280) : answer.slice(0, 8000),
      dims: { turn: turns.length + 1, chars: answer.length },
    });
    pendingQ = '';
    pendingQId = null;
  }
  // User-only thread: still keep one bookmark so the folder is not empty.
  if (!turns.length && pendingQ.trim()) {
    turns.push({
      platform: 'selection',
      kind: 'text',
      url: hasWeb ? url : '',
      title,
      conversationId: conv.id || null,
      messageId: pendingQId,
      question: pendingQ.slice(0, 500),
      answer: pendingQ.slice(0, 8000),
      dims: { turn: 1, chars: pendingQ.length },
    });
  }
  return turns;
}

/** Find or create a folder named after the conversation title. */
async function ensureConversationFolder(conv) {
  const title = clipText(displayTitle(conv), 80) || tr('chatTitle') || '会话';
  const url = String(conv?.sourceUrl || '').trim();
  let folder = null;
  if (url && typeof LookonSavedCore.sameChatUrl === 'function') {
    folder = folders.find((f) => LookonSavedCore.sameChatUrl(f.sourceUrl, url)) || null;
  }
  if (!folder) {
    const want = title.trim().toLowerCase();
    folder =
      folders.find((f) => String(f.title || '').trim().toLowerCase() === want) || null;
  }
  if (folder) return folder;
  const out = await request('createFolder', {
    folder: { title, sourceUrl: canJumpSourceUrl(url) ? url : null },
  });
  folder = out?.folder || null;
  if (folder) folders = [folder, ...folders.filter((f) => f.id !== folder.id)];
  return folder;
}

/** Bookmark one conversation into its own titled folder (one row per turn). */
async function bookmarkConversationIntoFolder(conv, messages) {
  const turns = buildTurnBookmarkRecords(conv, messages);
  if (!turns.length) return { added: 0, skipped: 0, folder: null };
  const folder = await ensureConversationFolder(conv);
  if (!folder?.id) throw Error('failed');
  const out = await request('saveBatch', { records: turns, folderId: folder.id });
  return {
    added: Number(out?.added) || 0,
    skipped: Number(out?.skipped) || 0,
    folder,
    records: out?.records || [],
  };
}

async function afterBookmarkSaved(out) {
  status(out?.duplicate ? tr('duplicate') || '已收藏过' : tr('success') || '已收藏');
  if (out?.record?.id) {
    records = [out.record, ...records.filter((r) => r.id !== out.record.id)];
  }
  try {
    const list = await request('list');
    records = list.records || records;
    folders = list.folders || folders;
    listFingerprint = bookmarkListFingerprint(records, folders);
    await persistPanelCache();
  } catch {
    /* ignore */
  }
  if (viewMode === 'bookmarks') {
    paintLabels();
    paintTabs();
    paintResults();
  }
}

async function copyOpenThread() {
  const conv = conversations.find((c) => c.id === openConversationId);
  const lines = threadExportLines(conv, conversationMessages);
  try {
    await copyText(lines.join('\n').trim());
    status(tr('copied') || '已复制');
  } catch {
    status(tr('copyFailed') || '复制失败');
  }
}

/** Title-bar bookmark: create titled folder + one「单条收藏」per turn. */
async function bookmarkOpenThread() {
  const conv = conversations.find((c) => c.id === openConversationId);
  if (!conv) return;
  const turns = buildTurnBookmarkRecords(conv, conversationMessages);
  if (!turns.length) {
    status(tr('noAnswer') || tr('failed'));
    return;
  }
  try {
    status(tr('saving') || '正在保存…');
    const out = await bookmarkConversationIntoFolder(conv, conversationMessages);
    try {
      const list = await request('list');
      records = list.records || records;
      folders = list.folders || folders;
      listFingerprint = bookmarkListFingerprint(records, folders);
      await persistPanelCache();
    } catch {
      /* ignore */
    }
    const summary = fillTpl(tr('batchSaved') || '已收藏 {added} 条', {
      added: out.added || 0,
    });
    status(
      out.skipped
        ? `${summary} · ${tr('duplicate') || '已收藏过'} ${out.skipped}`
        : summary,
    );
    if (viewMode === 'bookmarks') {
      openFolderId = out.folder?.id || openFolderId;
      paintLabels();
      paintTabs();
      paintResults();
    }
  } catch (err) {
    status(bookmarkErrorStatus(err));
  }
}

/** One-click: each visible session → own folder, turns as rows. */
async function bookmarkAllVisibleConversations() {
  const rows = filteredConversations();
  if (!rows.length) {
    status(tr('emptyMemory') || tr('empty') || '暂无会话');
    return;
  }
  const n = rows.length;
  const tip = fillTpl(tr('saveAll') || '收藏全部', {}) + ` (${n})？`;
  if (!window.confirm(tip)) return;
  const btn = document.getElementById('btnSavedHeroBookmarkAll');
  if (btn) btn.disabled = true;
  status(tr('saving') || '正在保存…');
  setImportChip({
    text: `${tr('saving') || '正在保存…'} 0/${n}`,
    ratio: 0.05,
    forceShow: true,
  });
  let added = 0;
  let skipped = 0;
  let empty = 0;
  let foldersMade = 0;
  try {
    for (let i = 0; i < rows.length; i++) {
      const conv = rows[i];
      try {
        const msgs = await request('memoryMessages', { id: conv.id });
        const before = folders.length;
        const out = await bookmarkConversationIntoFolder(conv, msgs.messages || []);
        if (!out.added && !out.skipped) empty += 1;
        added += out.added;
        skipped += out.skipped;
        if (folders.length > before) foldersMade += 1;
      } catch {
        empty += 1;
      }
      if (i % 2 === 0 || i === rows.length - 1) {
        setImportChip({
          text: `${tr('saving') || '正在保存…'} ${i + 1}/${n}`,
          ratio: (i + 1) / Math.max(1, n),
        });
      }
    }
    try {
      const list = await request('list');
      records = list.records || records;
      folders = list.folders || folders;
      listFingerprint = bookmarkListFingerprint(records, folders);
      await persistPanelCache();
    } catch {
      /* ignore */
    }
    if (!added && !skipped) {
      status(tr('noAnswer') || tr('failed'));
      setImportChip({ text: tr('failed'), ratio: 1, done: true });
      return;
    }
    const summary = fillTpl(tr('batchSaved') || '已收藏 {added} 条', { added });
    const extra = [
      foldersMade ? `文件夹 ${foldersMade}` : '',
      skipped ? `${tr('duplicate') || '已收藏过'} ${skipped}` : '',
      empty ? `空 ${empty}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    status(extra ? `${summary} · ${extra}` : summary);
    setImportChip({ text: summary, ratio: 1, done: true, forceShow: true });
  } catch (err) {
    status(bookmarkErrorStatus(err));
    setImportChip({ text: bookmarkErrorStatus(err), ratio: 1, done: true });
  } finally {
    if (btn) btn.disabled = false;
    paintHeroSourceActions();
  }
}

async function bookmarkMemoryMessage(conv, msg) {
  if (!conv || !msg) return;
  const siblings = conversationMessages || [];
  let question = '';
  if (msg.role === 'assistant') {
    const idx = siblings.findIndex((m) => m.id === msg.id);
    for (let i = idx - 1; i >= 0; i--) {
      if (siblings[i].role === 'user' && !isNoiseMemoryUserContent(siblings[i].content)) {
        question = siblings[i].content;
        break;
      }
    }
  } else {
    question = msg.content;
  }
  const answer = msg.role === 'assistant' ? msg.content : '';
  const url = String(conv.sourceUrl || '').trim();
  const hasWeb = canJumpSourceUrl(url);
  const plat = String(conv.platform || '');
  const pointerOk = hasWeb && POINTER_BOOKMARK_PLATS.has(plat);
  try {
    status(tr('saving') || '正在保存…');
    const folder = await ensureConversationFolder(conv);
    const out = await request('save', {
      record: {
        platform: pointerOk ? plat : 'selection',
        kind: pointerOk ? 'pointer' : 'text',
        role: msg.role === 'user' ? 'user' : 'assistant',
        url: hasWeb ? url : '',
        title: displayTitle(conv),
        conversationId: conv.id || null,
        messageId: msg.id || null,
        question: String(question || displayTitle(conv)).slice(0, 500),
        answer: String(answer || msg.content || '').slice(0, pointerOk ? 280 : 8000),
        quote: String(msg.content || '').slice(0, 280),
        folderId: folder?.id || null,
      },
    });
    await afterBookmarkSaved(out);
  } catch (err) {
    status(bookmarkErrorStatus(err));
  }
}

async function jumpOpenTranscript() {
  const conv = conversations.find((c) => c.id === openConversationId);
  const url = String(conv?.sourceUrl || '');
  if (!canJumpSourceUrl(url)) {
    focusLocalTranscript();
    return;
  }
  try {
    await chrome.tabs.create({ url });
  } catch {
    status(tr('jumpFailed') || '打开失败');
  }
}

function paintSessionList() {
  const list = document.getElementById('savedSessionList');
  if (!list) return;
  const snap = captureScroll(list);
  list.replaceChildren();
  const rows = filteredConversations();
  const qRaw = query.trim();
  const strictEmpty =
    !!qRaw &&
    memorySearchHitIds instanceof Set &&
    memorySearchHitIds.size === 0 &&
    !lastMemorySearchRelaxed;

  if (lastMemorySearchRelaxed && rows.length) {
    const banner = document.createElement('div');
    banner.className = 'saved-search-relaxed-banner';
    banner.setAttribute('role', 'status');
    banner.textContent = tr('searchRelaxedBanner') || '已放宽匹配';
    list.append(banner);
  }

  if (!rows.length) {
    if (shouldShowMemoryOnboard() && !qRaw) {
      // First-visit banner already guides; keep the rail quiet.
    } else if (strictEmpty) {
      const note = document.createElement('p');
      note.className = 'saved-session-empty';
      note.textContent = tr('searchStrictEmpty') || '严格匹配无结果。可放宽为命中任一关键词。';
      list.append(note);
      const cta = document.createElement('button');
      cta.type = 'button';
      cta.className = 'saved-sources-btn is-agent is-primary saved-memory-empty-cta';
      cta.textContent = tr('searchRelaxedTry') || '放宽匹配试试';
      cta.addEventListener('click', () => {
        runRelaxedMemorySearch().catch(() => {});
      });
      list.append(cta);
    } else if (!shouldShowMemoryOnboard()) {
      const note = document.createElement('p');
      note.className = 'saved-session-empty';
      note.textContent = coachAwareEmptyHint();
      list.append(note);
      {
        const cta = document.createElement('button');
        cta.type = 'button';
        cta.className = 'saved-sources-btn is-agent is-primary saved-memory-empty-cta';
        cta.textContent = tr('agentManageTitle') || tr('sourcesAdd');
        cta.addEventListener('click', () => {
          const fam = primaryMemoryAgent();
          const type = sourceTypeForFamily(fam);
          // Local DB agents (e.g. Marvis): copy-path tip + native picker on this click.
          if (type && getSourceAdapter(type)?.connectGuide) {
            void openConnectGuide(type, { autoPick: true });
            void (async () => {
              try {
                await ensureBuiltinSourceRecord(type, {
                  status: 'disconnected',
                  displayName: '',
                });
              } catch {
                /* ignore */
              }
              await pinAgent(fam).catch(() => {});
              pinnedAgents = await loadPinnedAgents().catch(() => pinnedAgents);
            })();
            return;
          }
          openManage({
            focusFamily: fam !== 'all' ? fam : '',
            openPicker: true,
          });
        });
        list.append(cta);
      }
    }
  } else {
    for (const conv of rows) paintSessionItem(list, conv);
  }
  restoreScroll(list, snap);
}

function paintMemoryResults({ preserveTranscript = false } = {}) {
  paintSessionList();
  if (!preserveTranscript) paintTranscript();
  paintHeroSourceActions();
}

async function deleteOpenConversation() {
  if (!openConversationId) return;
  if (!confirm(tr('confirmDeleteSession'))) return;
  try {
    await request('memoryDelete', { id: openConversationId });
    openConversationId = null;
    conversationMessages = [];
    await refresh();
  } catch {
    status(tr('failed'));
  }
}

function paintResults() {
  if (viewMode === 'memory') {
    paintMemoryResults();
    return;
  }
  const list = document.getElementById('savedResults');
  if (!list) return;
  list.replaceChildren();
  const openBm = openBookmarkId ? records.find((r) => r.id === openBookmarkId) : null;
  if (openBookmarkId && !openBm) openBookmarkId = null;
  const openFolder = openFolderId ? folderById(openFolderId) : null;
  const drillOpen = !!(openBm || openFolder);
  document.getElementById('sheetSaved')?.classList.toggle('is-folder-open', drillOpen);
  document.querySelector('#sheetSaved .saved-body')?.classList.toggle('is-folder-open', drillOpen);
  if (openBm) {
    paintBookmarkDetail(list, openBm);
    return;
  }
  if (openFolder) {
    paintFolderStage(list, openFolder);
    return;
  }
  const folderRows = filteredFolders();
  const matches = filteredRecords();
  if (!folderRows.length && !matches.length) {
    const note = document.createElement('p');
    note.className = 'sheet-note';
    note.textContent = tr('empty');
    list.append(note);
    return;
  }
  // Root bookmarks: folders on top, then a reader column + right TOC for entries.
  const stage = document.createElement('div');
  stage.className = 'saved-reader-stage';
  if (folderRows.length) {
    const folderBlock = document.createElement('div');
    folderBlock.className = 'saved-reader-folders';
    for (const folder of folderRows) paintFolderRow(folderBlock, folder);
    stage.append(folderBlock);
  }
  if (matches.length) {
    const main = document.createElement('div');
    main.className = 'saved-folder-main saved-reader-main';
    const scroll = document.createElement('div');
    scroll.className = 'saved-folder-scroll saved-scroll';
    for (const record of matches) paintRecordCard(scroll, record);
    paintBookmarkRail(main, scroll, matches);
    stage.append(main);
  }
  list.append(stage);
}

function memoryListFingerprint(rows) {
  return (rows || [])
    .map(
      (c) =>
        `${c.id}:${c.updatedAt || 0}:${c.messageCount ?? ''}:${c.importStatus || ''}:${c.title || ''}`,
    )
    .join('|');
}

function bookmarkListFingerprint(recs, folds) {
  return `${(folds || []).map((f) => `${f.id}:${f.name || ''}`).join(',')}|${(recs || [])
    .map((r) => `${r.id}:${r.savedAt || 0}:${r.folderId || ''}`)
    .join('|')}`;
}

function convMessagesFingerprint(id, conv) {
  return `${id || ''}:${conv?.updatedAt || 0}:${conv?.messageCount ?? ''}`;
}

async function hydrateFromCache() {
  try {
    const data = await chrome.storage.local.get([
      PANEL_CACHE_KEY,
      BOOKMARK_MIRROR_KEY,
      MEMORY_MIRROR_KEY,
    ]);
    const cache = data[PANEL_CACHE_KEY];
    if (viewMode === 'memory') {
      const panelSnap = Array.isArray(cache?.memory?.conversations) ? cache.memory : null;
      const mirrorSnap = Array.isArray(data[MEMORY_MIRROR_KEY]?.conversations)
        ? { conversations: data[MEMORY_MIRROR_KEY].conversations }
        : null;
      const snap = panelSnap || mirrorSnap;
      if (!snap) return false;
      conversations = snap.conversations;
      listFingerprint = memoryListFingerprint(conversations);
      if (
        panelSnap?.openConversationId &&
        conversations.some((c) => c.id === panelSnap.openConversationId)
      ) {
        openConversationId = panelSnap.openConversationId;
        conversationMessages = Array.isArray(panelSnap.messages) ? panelSnap.messages : [];
        const conv = conversations.find((c) => c.id === openConversationId);
        openConvMsgFp = convMessagesFingerprint(openConversationId, conv);
      }
      return true;
    }
    const mir = data[BOOKMARK_MIRROR_KEY];
    const snap = Array.isArray(cache?.bookmarks?.records) ? cache.bookmarks : mir;
    if (!Array.isArray(snap?.records)) return false;
    records = snap.records;
    folders = Array.isArray(snap.folders) ? snap.folders : [];
    listFingerprint = bookmarkListFingerprint(records, folders);
    return true;
  } catch {
    return false;
  }
}

async function persistPanelCache() {
  try {
    const prev = (await chrome.storage.local.get(PANEL_CACHE_KEY))[PANEL_CACHE_KEY] || {};
    const next = {
      at: Date.now(),
      memory: prev.memory || { conversations: [] },
      bookmarks: prev.bookmarks || { records: [], folders: [] },
    };
    if (viewMode === 'memory') {
      const msgs = openConversationId ? conversationMessages.slice(-MAX_CACHED_MESSAGES) : [];
      next.memory = {
        conversations,
        openConversationId: openConversationId || null,
        messages: msgs,
      };
    } else {
      next.bookmarks = { records, folders };
    }
    await chrome.storage.local.set({ [PANEL_CACHE_KEY]: next });
  } catch {
    /* ignore quota / private mode */
  }
}

function schedulePanelSync({ focusBookmarkId = null, showProgress = false } = {}) {
  if (panelSyncBusy) {
    panelSyncQueued = true;
    return;
  }
  panelSyncBusy = true;
  void (async () => {
    const showChip = showProgress && !importBusy;
    let midTimer = 0;
    try {
      if (showChip) {
        setImportChip({ text: tr('panelUpdating'), ratio: 0.18, forceShow: true });
        midTimer = setTimeout(() => {
          if (!importBusy) setImportChip({ text: tr('panelUpdating'), ratio: 0.55 });
        }, 380);
      }
      await refresh({ soft: true });
      if (focusBookmarkId && viewMode === 'bookmarks') {
        const row = records.find((r) => r.id === focusBookmarkId);
        if (row?.folderId && row.folderId !== openFolderId) {
          openFolderId = row.folderId;
          paintLabels();
          paintResults();
        }
      }
      if (showChip && !importBusy) {
        setImportChip({ text: tr('panelUpdated'), ratio: 1, done: true });
      }
    } catch (e) {
      const msg = syncErrorStatus(e);
      if (showChip && !importBusy) {
        setImportChip({ text: msg, ratio: 1, done: true });
      } else {
        status(msg, { force: true });
      }
    } finally {
      clearTimeout(midTimer);
      panelSyncBusy = false;
      if (panelSyncQueued) {
        panelSyncQueued = false;
        schedulePanelSync({ showProgress: false });
      }
    }
  })();
}

async function openConversation(id, { keepFocusMessage = false } = {}) {
  const reuse = openConvMsgFp.startsWith(`${id}:`) && conversationMessages.length > 0;
  if (openConversationId !== id) showHiddenMessages = false;
  openConversationId = id;
  markSavedCoachDone().catch(() => {});
  focusId = null;
  if (!keepFocusMessage) focusMessageId = null;
  if (!reuse) conversationMessages = [];
  // Search → expand: only when the opened conversation was a search hit.
  if (
    lastMemorySearchId &&
    query.trim() &&
    memorySearchHitIds &&
    memorySearchHitIds.has(id)
  ) {
    recordSearchExpand(lastMemorySearchId).catch(() => {});
  }
  paintLabels();
  paintMemoryResults();
  // Keep the selected row visible in long lists (selection paint alone is easy to lose).
  requestAnimationFrame(() => scrollOpenSessionIntoView({ smooth: true }));
  if (!reuse) status(tr('loading'));
  try {
    const out = await request('memoryMessages', { id });
    conversationMessages = out.messages || [];
    const conv = conversations.find((c) => c.id === id);
    openConvMsgFp = convMessagesFingerprint(id, conv);
    // Repair noisy titles from older imports (environment_context as title).
    const pick = globalThis.LookonCodexImport?.pickSessionTitle;
    if (conv && pick && /environment_context/i.test(String(conv.title || ''))) {
      const nextTitle = pick(conversationMessages, conv.externalId || '');
      if (nextTitle && nextTitle !== conv.title) {
        try {
          await request('memoryUpsert', {
            conversation: {
              source: conv.source,
              platform: conv.platform,
              externalId: conv.externalId,
              title: nextTitle,
              sourceUrl: conv.sourceUrl || null,
            },
            messages: [],
          });
          conv.title = nextTitle;
        } catch {
          /* keep old title */
        }
      }
    }
    status('');
    paintMemoryResults();
    void persistPanelCache();
  } catch (err) {
    // Keep cached transcript visible; don't scare with the storage-quota copy.
    status(syncErrorStatus(err), { force: true });
  }
}

async function refresh({ soft = false } = {}) {
  const version = ++renderVersion;
  if (viewMode === 'memory') {
    const [listOut, st] = await Promise.all([
      request('memoryList', { query: '' }),
      request('status').catch(() => ({})),
    ]);
    if (version !== renderVersion) return;
    conversations = listOut.conversations || [];
    autoWebMemory = true;
    if (openConversationId && !conversations.some((c) => c.id === openConversationId)) {
      openConversationId = null;
      conversationMessages = [];
      openConvMsgFp = '';
    }
    if (
      openConversationId &&
      !conversations.some((c) => c.id === openConversationId && conversationMatchesFilter(c))
    ) {
      openConversationId = null;
      conversationMessages = [];
      openConvMsgFp = '';
    }
    const nextFp = memoryListFingerprint(conversations);
    const listChanged = nextFp !== listFingerprint;
    listFingerprint = nextFp;
    let msgsChanged = false;
    if (openConversationId) {
      const conv = conversations.find((c) => c.id === openConversationId);
      const msgFp = convMessagesFingerprint(openConversationId, conv);
      const needMsgs = !soft || msgFp !== openConvMsgFp || !conversationMessages.length;
      if (needMsgs) {
        const msgs = await request('memoryMessages', { id: openConversationId });
        if (version !== renderVersion) return;
        conversationMessages = msgs.messages || [];
        openConvMsgFp = msgFp;
        msgsChanged = true;
      }
    }
    // soft + unchanged → keep cached paint; only refresh when data actually moved.
    // Soft list growth (import) must not rebuild the open transcript — that reset
    // scrollTop and felt like a locked scrollbar while reading.
    if (!soft || listChanged) {
      await refreshSourceConversationCounts().catch(() => {});
      paintLabels();
      paintAgentTabs();
      if (viewMode === 'memory' && soft && openConversationId && !msgsChanged) {
        paintMemoryResults({ preserveTranscript: true });
      } else {
        paintResults();
      }
    } else if (msgsChanged) {
      paintTranscript({ preserveScroll: soft });
      paintHeroSourceActions();
    }
    if (!soft || listChanged) await paintStorageUsage();
    await persistPanelCache();
    return;
  }
  const out = await request('list');
  if (version !== renderVersion) return;
  records = out.records || [];
  folders = out.folders || [];
  if (openFolderId && !folderById(openFolderId)) openFolderId = null;
  const nextFp = bookmarkListFingerprint(records, folders);
  const listChanged = nextFp !== listFingerprint;
  listFingerprint = nextFp;
  if (!soft || listChanged) {
    paintLabels();
    paintTabs();
    paintResults();
    await paintStorageUsage();
  }
  await persistPanelCache();
}

const CODEX_DIR_DB = 'lookon-fs-handles';
/** Bump key/id whenever Documents gets sticky in Chrome's folder picker memory. */
const CODEX_DIR_KEY = 'codex-sessions-v3';
const CODEX_PICKER_ID = 'lookon-codex-sessions-v3';
const WB_DIR_KEY = 'workbuddy-projects-v1';
const WB_PICKER_ID = 'lookon-workbuddy-projects-v1';
const DSH_DIR_KEY = 'dsh-sessions-v1';
const DSH_PICKER_ID = 'lookon-dsh-sessions-v1';
const MM_DIR_KEY = 'minimax-sessions-v1';
const MM_PICKER_ID = 'lookon-minimax-sessions-v1';
let codexDirName = '';
let wbDirName = '';
let dshDirName = '';
let mmDirName = '';

/** Path hint kept for advanced/debug only — not shown as primary UX. */
function codexSessionsPathHint() {
  return '%USERPROFILE%\\.codex\\sessions';
}

function formatCodexSyncAgo(ts) {
  const t = Number(ts) || 0;
  if (!t) return '';
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 90) return tr('codexSyncJustNow');
  if (sec < 3600) return fillTpl(tr('codexSyncMinutesAgo'), { n: Math.floor(sec / 60) });
  if (sec < 86400) return fillTpl(tr('codexSyncHoursAgo'), { n: Math.floor(sec / 3600) });
  return fillTpl(tr('codexSyncDaysAgo'), { n: Math.floor(sec / 86400) });
}

function paintCodexSourceStatus() {
  /* Unified summary lives in paintSourcesCenter. */
}

function paintCodexReauthBanner() {
  const banner = document.getElementById('savedCodexReauth');
  if (!banner) return;
  // Codex folder reauth only on 全部 / ChatGPT rails.
  if (!railIncludesFamily('chatgpt')) {
    banner.hidden = true;
    paintClaudeSyncBanner();
    return;
  }
  const codex = findSourceByType(memorySources, 'codex');
  const linked = !!(codex?.displayName || codexDirName);
  // Only hard deny / persisted needsReauth. Soft "awaiting click gesture" must NOT
  // show the banner — that was the endless「又要重新授权」false alarm.
  const hard =
    !!codexSource.needsReauth ||
    codexSource.permission === 'denied' ||
    (!!codex?.needsReauth && codex?.permission === 'denied');
  banner.hidden = !(viewMode === 'memory' && linked && hard);
  paintClaudeSyncBanner();
}

/** Claude empty-state CTA (hero sync covers re-sync after sessions exist). */
function paintClaudeSyncBanner({ forceShow = false } = {}) {
  const banner = document.getElementById('savedClaudeSyncBanner');
  const btn = document.getElementById('btnClaudeSyncBanner');
  if (!banner) return;
  const onClaude = viewMode === 'memory' && primaryMemoryAgent() === 'claude';
  const hasClaudeSessions = (conversations || []).some(
    (c) => familyOfAgentId(c?.platform) === 'claude',
  );
  const chip = document.getElementById('savedImportChip');
  const chipBusy = !!(chip && !chip.hidden);
  // Hide after sync / while progress chip is up — avoid stacked twin cards.
  banner.hidden = !onClaude || chipBusy || (!forceShow && hasClaudeSessions);
  if (btn) {
    btn.textContent = tr('claudeSyncBanner') || tr('sourcesSyncNow') || '同步 Claude 会话';
  }
  // Drop foreign FS reauth; restore Claude Code need_auth truth for this rail.
  if (onClaude) {
    clearStaleFsReauthStatus();
    restoreLocalReauthStatusForCurrentRail();
  }
}

/** Gemini empty-state CTA for explicit RPC history import (not quiet DOM sync). */
function paintGeminiImportBanner({ forceShow = false } = {}) {
  const banner = document.getElementById('savedGeminiImportBanner');
  const btn = document.getElementById('btnGeminiImportBanner');
  if (!banner) return;
  const onGemini = viewMode === 'memory' && primaryMemoryAgent() === 'gemini';
  const hasGeminiSessions = (conversations || []).some(
    (c) => familyOfAgentId(c?.platform) === 'gemini',
  );
  const chip = document.getElementById('savedImportChip');
  const chipBusy = !!(chip && !chip.hidden);
  banner.hidden = !onGemini || chipBusy || (!forceShow && hasGeminiSessions);
  if (btn) {
    btn.textContent =
      tr('geminiImportBanner') || tr('geminiImportHistory') || '导入 Gemini 历史';
  }
  if (onGemini) clearStaleFsReauthStatus();
}

function countConversationsForSource(source) {
  const adapter = getSourceAdapter(source?.type);
  const platforms = new Set();
  if (source?.platform) platforms.add(source.platform);
  if (adapter?.platform) platforms.add(adapter.platform);
  if (!platforms.size) return Number(source?.conversationCount) || 0;
  let n = 0;
  for (const c of conversations || []) {
    // Local jsonl ingest only — web DOM upserts are not this source's count.
    if (c?.source === 'web') continue;
    if (platforms.has(c?.platform)) n += 1;
  }
  return n || Number(source?.conversationCount) || 0;
}

function sourceNeedsHardReauth(source) {
  return !!(source?.needsReauth && source?.permission === 'denied');
}

function sourceStatusClass(source) {
  if (source?.status === 'error' || source?.error) return 'is-err';
  if (sourceNeedsHardReauth(source) || (source?.status === 'need_auth' && source?.permission === 'denied')) {
    return 'is-warn';
  }
  if (source?.status === 'syncing' || (importBusy && source?.displayName)) return 'is-warn';
  if (source?.displayName || source?.status === 'connected') return 'is-ok';
  return '';
}

function sourceStatusLabel(source) {
  if (sourceNeedsHardReauth(source) || (source?.status === 'need_auth' && source?.permission === 'denied')) {
    const name =
      String(source?.displayName || '').trim() ||
      String(SOURCE_ADAPTERS[source?.type]?.label || source?.type || '').trim();
    return localReauthStatus(name);
  }
  if (source?.status === 'syncing' || (importBusy && source?.displayName)) return tr('codexStatusSyncing');
  if (source?.error || source?.status === 'error') {
    return fillTpl(tr('codexStatusError'), { error: String(source.error || 'error') });
  }
  return tr('sourcesStatusConnected');
}

function currentFamilySourcesView() {
  return buildFamilySourcesView({
    memorySources,
    conversations,
    webRuntime: webAgentRuntime,
    visitedAgents,
    pinnedAgents,
    autoWebMemory,
    familyOf: (p) => familyOfPlatform(p, (id) => !!MEMORY_AGENT_FAMILIES[id]),
  });
}

function agentRowToneClass(tone) {
  if (tone === 'warn') return 'is-warn';
  if (tone === 'err') return 'is-err';
  if (tone === 'ok') return 'is-ok';
  return '';
}

function localChannelTitle(local, typeHint = '') {
  const src = local?.source;
  const type = src?.type || typeHint || local?.type || '';
  const customName = src?.name && src.name !== local?.adapter?.defaultName ? src.name : '';
  if (customName) return customName;
  if (type === 'codex') return tr('agentLocalCodexTitle') || 'Codex 会话';
  if (type === 'claude') return tr('agentLocalClaudeTitle') || 'Claude Code';
  return local?.name || tr('agentLocalChannelTitle') || '本机数据';
}

function localMethodHint(type) {
  const adapter = getSourceAdapter(type);
  if (type === 'codebuddy') {
    return (
      tr('agentLocalMethodCodebuddy') ||
      '同步方式：仅支持 CodeBuddy CLI 的 ~/.codebuddy/projects；CodeBuddy CN 桌面版暂不支持'
    );
  }
  if (adapter?.connectGuide?.mode === 'files') {
    return tr('agentLocalMethodFiles') || '同步方式：选择本机数据库文件后，可立即同步并自动更新';
  }
  return tr('agentLocalMethodDir') || '同步方式：连接本机目录后，可立即同步并自动更新';
}

function localProgressLine(src, { reauth = false } = {}) {
  if (reauth) return tr('agentActionReauth') || '需要重新授权';
  const ago = formatCodexSyncAgo(src?.lastSyncAt) || '—';
  const resultLine = formatLastResultSummary(src?.lastResult, tr, { fillTpl });
  const time = fillTpl(tr('agentLocalLastSync') || '最近同步 {ago}', { ago });
  return [time, resultLine].filter(Boolean).join(' · ');
}

function localSyncState(src) {
  if (!src) return 'pending';
  if (sourceNeedsHardReauth(src) || src.status === 'need_auth' || src.permission === 'denied') return 'error';
  if (src.status === 'syncing' || (importBusy && src.displayName)) return 'syncing';
  if (src.error || src.status === 'error' || src.lastResult?.error) return 'error';
  if (src.lastSyncAt || src.lastResult) return 'done';
  return 'pending';
}

function localSyncStateLabel(state) {
  if (state === 'done') return tr('agentSyncUpToDate') || '已同步';
  if (state === 'syncing') return tr('codexStatusSyncing') || '同步中…';
  if (state === 'error') return tr('agentSyncFailed') || '同步错误';
  return tr('agentSyncPending') || '未同步';
}

function renderLocalSyncState(src) {
  const state = localSyncState(src);
  const label = localSyncStateLabel(state);
  return `<span class="saved-sync-status is-${state}" data-sync-state="${state}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><i aria-hidden="true"></i><span>${escapeHtml(label)}</span></span>`;
}

/** Large brand mark + name; click opens the agent site when a web URL exists. */
function renderMineAgentHero(row) {
  const fam = row.family;
  const name = row.name || fam;
  const ico = providerIconHtml(row.icon || fam);
  const openLabel = fillTpl(tr('agentActionOpenNamed') || '打开 {name}', { name }) ||
    `${tr('agentActionOpenSite') || '打开网页'} · ${name}`;
  const url = row.web ? WEB_AGENT_REGISTRY[fam]?.openUrl : '';
  if (url) {
    return `<button type="button" class="saved-agent-hero-link" data-agent-open-web="${escapeHtml(fam)}" title="${escapeHtml(openLabel)}" aria-label="${escapeHtml(openLabel)}">
      <span class="saved-agent-hero-ico" aria-hidden="true">${ico}</span>
      <span class="saved-source-name">${escapeHtml(name)}</span>
    </button>`;
  }
  return `<div class="saved-agent-hero-static">
    <span class="saved-agent-hero-ico" aria-hidden="true">${ico}</span>
    <span class="saved-source-name">${escapeHtml(name)}</span>
  </div>`;
}

/**
 * Web-only extras. Keep one primary path on the card:
 * linked local →「立即同步」; unlinked →「连接本机」.
 * ChatGPT zip export is secondary (quiet link or ⋯), never a peer primary.
 */
function renderWebActions(row, { linkedLocal = false } = {}) {
  const acts = [];
  if (row.family === 'gemini') {
    acts.push(
      `<button type="button" class="saved-sources-btn is-agent" data-agent-gemini-import="1">${escapeHtml(tr('geminiImportHistory') || '导入历史')}</button>`,
    );
  }
  // Unlinked ChatGPT: quiet alternate — do not compete with「连接本机」.
  if (row.family === 'chatgpt' && !linkedLocal) {
    acts.push(
      `<button type="button" class="saved-agent-local-link" data-agent-chatgpt-export="1">${escapeHtml(tr('chatgptImportExport') || '导入 ChatGPT 导出')}</button>`,
    );
  }
  if (!acts.length) return '';
  return `<div class="saved-agent-fact" data-channel="web"><div class="saved-agent-fact-acts">${acts.join('')}</div></div>`;
}

/** Local connected: one primary (sync / reauth) + ⋯ (更换目录 / 导出 / …). */
function renderLocalStatus(row, local) {
  const src = local.source;
  const reauth = sourceNeedsHardReauth(src);
  const title = localChannelTitle(local);
  const progress = localProgressLine(src, { reauth });
  const syncState = renderLocalSyncState(src);
  const autoOff = src?.autoSync === false;
  const autoNote = autoOff
    ? `<p class="saved-agent-fact-note">${escapeHtml(tr('agentLocalAutoPaused') || '自动同步已暂停')}</p>`
    : '';
  const primary = reauth
    ? `<button type="button" class="saved-sources-btn is-agent is-primary" data-source-act-inline="reauth">${escapeHtml(tr('agentActionReauth') || '重新授权')}</button>`
    : `<button type="button" class="saved-sources-btn is-agent is-primary" data-source-act-inline="sync">${escapeHtml(tr('sourcesSyncNow') || '立即同步')}</button>`;
  // 「更换目录」/ ChatGPT 导出 live in ⋯ — one visible verb reduces decision pressure.
  return `<div class="saved-agent-fact is-local" data-channel="local" data-source-id="${escapeHtml(local.sourceId)}">
    <p class="saved-agent-fact-title"><span>${escapeHtml(title)}</span>${syncState}</p>
    <p class="saved-agent-fact-progress">${escapeHtml(progress)}</p>
    ${autoNote}
    <div class="saved-agent-fact-acts">
      ${primary}
      <button type="button" class="saved-agent-more" data-source-menu="${escapeHtml(local.sourceId)}" data-menu-compact="1" title="${escapeHtml(tr('manageTitle') || '管理')}" aria-label="${escapeHtml(tr('manageTitle') || '管理')}">⋯</button>
    </div>
  </div>`;
}

/** Not connected: one CTA + one short how-to (no parallel method line). */
function renderLocalConnect(row, type, { secondary = false } = {}) {
  const title = secondary
    ? tr('agentLocalOptionalTitle') || '本机数据（可选）'
    : localChannelTitle(null, type);
  const how =
    type === 'codebuddy'
      ? tr('agentLocalHowCodebuddy') ||
        '仅 CLI：连接 ~/.codebuddy/projects。若文件夹不存在，说明还没用过 CodeBuddy CLI（CN 桌面版无效）'
      : secondary
        ? tr('agentLocalOptionalSub') || '需要更全历史时，再连接本机数据'
        : tr('agentLocalHowHint') || '连接后可立即同步并自动更新';
  const btnClass = secondary ? 'saved-agent-local-link' : 'saved-sources-btn is-agent is-primary';
  const label = tr('agentActionConnect') || '连接本机';
  return `<div class="saved-agent-fact${secondary ? ' is-optional' : ' is-local'}" data-channel="local-empty">
    <p class="saved-agent-fact-title">${escapeHtml(title)}</p>
    <p class="saved-agent-fact-hint">${escapeHtml(how)}</p>
    <div class="saved-agent-fact-acts">
      <button type="button" class="${btnClass}" data-agent-connect="${escapeHtml(row.family)}" data-source-type="${escapeHtml(type)}">${escapeHtml(label)}</button>
    </div>
  </div>`;
}

/**
 * Per-agent detail by situation — never two equal「网页 / 本机」panels.
 * web-only | web+local-offer | web+local-linked | local-only-offer | local-only-linked
 * Once local import capability is linked, never re-offer「导入本机」.
 */
function renderAgentDetail(row) {
  const locals = row.locals || [];
  const localTypes = LOCAL_CONNECT_RETIRED.has(row.family)
    ? []
    : localTypesForFamily(row.family);
  const hasWeb = !!row.web;
  const linked = locals.filter((l) => l.connected || sourceNeedsHardReauth(l.source));
  const offerType = !linked.length ? localTypes[0] || '' : '';

  if (!hasWeb) {
    if (linked.length) return linked.map((l) => renderLocalStatus(row, l)).join('');
    if (offerType) return renderLocalConnect(row, offerType, { secondary: false });
    return '';
  }

  const parts = [renderWebActions(row, { linkedLocal: linked.length > 0 })];
  if (linked.length) {
    for (const local of linked) parts.push(renderLocalStatus(row, local));
  } else if (offerType) {
    parts.push(renderLocalConnect(row, offerType, { secondary: true }));
  }
  return parts.join('');
}

function geminiAgentImportMetaLine() {
  const p = geminiLocalImportProgress(conversations);
  if (p.discovered < 1) return '';
  if (p.pending > 0) {
    return fillTpl(
      tr('geminiImportAgentPending') ||
        '已保存 {imported}/{discovered} 个对话，还剩 {pending} 个（可关闭面板，后台会继续）',
      p,
    );
  }
  return fillTpl(tr('geminiImportAgentDone') || '已保存 {imported} 个对话', p);
}

function agentCardSummary(row) {
  // Header stays high-level (web/local state + time). Sync counters live in local detail.
  let summary = formatAgentSummaryText(row.summary, tr, {
    formatAgo: formatCodexSyncAgo,
    lastResult: null,
    fillTpl,
  });
  if (row.family === 'gemini') {
    const gemLine = geminiAgentImportMetaLine();
    if (gemLine) summary = summary ? `${summary} · ${gemLine}` : gemLine;
  }
  return summary;
}

/** Catalog sync-mode badge: web auto-sync vs local DB import. */
function catalogSyncBadge(row) {
  // Dual-capable agents may appear in both lanes; catalogLane forces the badge.
  if (row?.catalogLane === 'local') {
    return {
      kind: 'local',
      label: tr('agentCatalogBadgeLocal') || tr('agentSummaryCatalogAddLocal') || '本地同步',
    };
  }
  if (row?.catalogLane === 'web') {
    return {
      kind: 'web',
      label: tr('agentCatalogBadgeWeb') || tr('agentSummaryCatalogAddWeb') || '网络自动同步',
    };
  }
  const code = String(row?.summary?.code || '');
  const lines = Array.isArray(row?.summary?.lines) ? row.summary.lines : [];
  const local =
    code === 'catalog_add_local' ||
    code === 'catalog_connect' ||
    lines.includes('catalog_add_local') ||
    lines.includes('catalog_connect') ||
    (!row?.web && (row?.locals?.length || localTypesForFamily(row?.family).length));
  if (local) {
    return {
      kind: 'local',
      label: tr('agentCatalogBadgeLocal') || tr('agentSummaryCatalogAddLocal') || '本地同步',
    };
  }
  return {
    kind: 'web',
    label: tr('agentCatalogBadgeWeb') || tr('agentSummaryCatalogAddWeb') || '网络自动同步',
  };
}

/** Scheme blurb under catalog name — mirrors「导入本机会话」detect copy. */
function agentCatalogSchemeBlurb(row) {
  const badge = catalogSyncBadge(row);
  if (badge.kind === 'local') {
    const type = sourceTypeForFamily(row?.family) || localTypesForFamily(row?.family)[0] || '';
    const adapter = type ? getSourceAdapter(type) : null;
    if (adapter?.detectBlurbKey) {
      const blurb = tr(adapter.detectBlurbKey);
      if (blurb && blurb !== adapter.detectBlurbKey) return blurb;
    }
    if (adapter?.pathHintDisplay) return String(adapter.pathHintDisplay);
    return tr('agentSummaryCatalogAddLocal') || '连接本机数据';
  }
  return (
    fillTpl(tr('agentWebHowHint') || '浏览 {name} 时自动同步；打开网页即可开始', {
      name: row?.name || '',
    }) ||
    tr('agentCatalogBadgeWeb') ||
    '网络自动同步'
  );
}

/** Catalog rows: same manage-row layout as「导入本机会话」. */
function renderAgentCard(row) {
  const act = row.summary?.primaryAction || 'add';
  const badge = catalogSyncBadge(row);
  const blurb = agentCatalogSchemeBlurb(row);
  const ico = providerIconHtml(row.icon || row.family);
  const localSource = (row.locals || []).find((item) => item.connected || item.source);
  const syncState = badge.kind === 'local' ? localSyncState(localSource?.source) : '';
  const syncStatus = syncState
    ? `<span class="saved-sync-status is-${syncState}" data-sync-state="${syncState}" title="${escapeHtml(localSyncStateLabel(syncState))}" aria-label="${escapeHtml(localSyncStateLabel(syncState))}"><i aria-hidden="true"></i><span>${escapeHtml(localSyncStateLabel(syncState))}</span></span>`
    : '';
  return `<button type="button" class="saved-manage-row saved-agent-catalog-row is-${escapeHtml(badge.kind)}" role="listitem" data-agent-primary="${escapeHtml(act)}" data-agent-family="${escapeHtml(row.family)}" data-sync-kind="${escapeHtml(badge.kind)}" title="${escapeHtml(blurb)}">
    <span class="saved-manage-ico" aria-hidden="true">${ico}</span>
    <span class="saved-manage-text">
      <strong>${escapeHtml(row.name)} <span class="saved-agent-badge is-${escapeHtml(badge.kind)}">${escapeHtml(badge.label)}</span>${syncStatus}</strong>
      <small>${escapeHtml(blurb)}</small>
    </span>
    <span class="saved-manage-chev" aria-hidden="true">›</span>
  </button>`;
}

/** Paired channel kind for mine / catalog: local DB vs network auto-sync. */
function agentPairedKind(row) {
  if (LOCAL_ONLY_FAMILIES.has(row?.family)) return 'local';
  if (row?.web) return 'web';
  return catalogSyncBadge(row).kind === 'local' ? 'local' : 'web';
}

/** 「我的 Agent」: one compact chip row (no second icon strip) + detail pane. */
function renderMineAgents(mine) {
  if (!mine.length) {
    return `<div class="saved-source-card is-empty">${escapeHtml(tr('agentMineEmpty') || tr('sourcesEmptyHint') || '')}</div>`;
  }
  const selectedId =
    mine.some((r) => r.family === expandedAgentFamily) && expandedAgentFamily
      ? expandedAgentFamily
      : mine[0].family;
  if (expandedAgentFamily !== selectedId) expandedAgentFamily = selectedId;
  const selected = mine.find((r) => r.family === selectedId) || mine[0];
  const summary = agentCardSummary(selected);
  const act = selected.summary?.primaryAction || 'update';
  const actLabel = primaryActionLabel(act, tr);
  const tone = agentRowToneClass(selected.summary?.tone);
  const selectedBadge = catalogSyncBadge(selected);
  const linkedLocals = (selected.locals || []).filter(
    (local) => local.connected || sourceNeedsHardReauth(local.source),
  );
  const tabs = mine
    .map((row) => {
      const on = row.family === selectedId;
      const kind = agentPairedKind(row);
      const kindLabel =
        kind === 'local'
          ? tr('agentPairedLocal') || '本地'
          : tr('agentPairedWeb') || '网络';
      return `<button type="button" class="saved-paired-chip saved-mine-chip is-${escapeHtml(kind)}${on ? ' is-on' : ''}" role="tab" aria-selected="${on ? 'true' : 'false'}" data-agent-mine-tab="${escapeHtml(row.family)}" data-sync-kind="${escapeHtml(kind)}" title="${escapeHtml(`${row.name} · ${kindLabel}`)}" aria-label="${escapeHtml(`${row.name} · ${kindLabel}`)}">
        <span class="saved-source-ico-wrap" aria-hidden="true">${providerIconHtml(row.icon || row.family)}</span>
        ${kind === 'local' ? `<i class="saved-mine-chip-status is-${localSyncState((row.locals || []).find((item) => item.connected || item.source)?.source)}" aria-hidden="true"></i>` : ''}
      </button>`;
    })
    .join('');
  // Local sync / connect CTAs live in the detail pane — hide duplicate header verbs
  // once local capability is already linked (or owned by the local channel).
  const localOwnsAction =
    (act === 'connect' && linkedLocals.length > 0) ||
    selected.locals?.some((local) =>
      act === 'reauth' ? sourceNeedsHardReauth(local.source) : act === 'update' && local.connected,
    );
  const actBtn =
    actLabel && !localOwnsAction && act !== 'connect'
      ? `<button type="button" class="saved-sources-btn is-agent saved-agent-primary" data-agent-primary="${escapeHtml(act)}" data-agent-family="${escapeHtml(selected.family)}">${escapeHtml(actLabel)}</button>`
      : '';
  return `<div class="saved-mine-board">
    <div class="saved-mine-tabs saved-paired-strip" role="tablist" aria-label="${escapeHtml(tr('agentMineSection') || '我的 Agent')}">${tabs}</div>
    <article class="saved-agent-card saved-source-card saved-mine-panel ${tone} is-open" role="tabpanel" data-agent-family="${escapeHtml(selected.family)}" data-sync-kind="${escapeHtml(selectedBadge.kind)}">
      <div class="saved-agent-row">
        <div class="saved-agent-hero">
          ${renderMineAgentHero(selected)}
          <span class="saved-agent-badge is-${escapeHtml(selectedBadge.kind)}">${escapeHtml(selectedBadge.label)}</span>
          <span class="saved-source-meta">${escapeHtml(summary)}</span>
          ${actBtn ? `<div class="saved-agent-header-acts">${actBtn}</div>` : ''}
        </div>
      </div>
      <div class="saved-agent-detail">${renderAgentDetail(selected)}</div>
    </article>
  </div>`;
}

/**
 * @param {object[]} catalog
 * @param {{ hideHeaders?: boolean }} [opts] hideHeaders when parent tab/lane already labels the kind
 */
function renderCatalogGroups(catalog, { hideHeaders = false } = {}) {
  if (!catalog.length) {
    return `<div class="saved-source-card is-empty">${escapeHtml(
      tr('agentAddEmpty') || '可添加的 AI 都在「我的 Agent」里了',
    )}</div>`;
  }
  const web = catalog.filter((row) => catalogSyncBadge(row).kind === 'web');
  const local = catalog.filter((row) => catalogSyncBadge(row).kind !== 'web');
  const chunks = [];
  if (web.length) {
    if (!hideHeaders) {
      chunks.push(
        `<p class="saved-agent-catalog-group" id="lblAgentCatalogWeb">${escapeHtml(
          tr('agentCatalogGroupWeb') || tr('agentCatalogBadgeWeb') || '网络自动同步',
        )}</p>`,
      );
    }
    chunks.push(
      `<div class="saved-manage-group saved-agent-catalog-list" role="list">${web
        .map(renderAgentCard)
        .join('')}</div>`,
    );
  }
  if (local.length) {
    if (!hideHeaders) {
      chunks.push(
        `<p class="saved-agent-catalog-group" id="lblAgentCatalogLocal">${escapeHtml(
          tr('agentCatalogGroupLocal') || tr('agentCatalogBadgeLocal') || '本地同步',
        )}</p>`,
      );
    }
    chunks.push(
      `<div class="saved-manage-group saved-agent-catalog-list" role="list">${local
        .map(renderAgentCard)
        .join('')}</div>`,
    );
  }
  return chunks.join('');
}

/** Brand mark for agent-add demos — keep in sync with icons/logo.svg. */
function lookonMarkSvg(gradId) {
  const id = String(gradId || 'lookonMark').replace(/[^\w-]/g, '') || 'lookonMark';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="100%" height="100%" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="28" y1="6" x2="100" y2="122" gradientUnits="userSpaceOnUse">
      <stop stop-color="#22c55e"/><stop offset="1" stop-color="#15803d"/></linearGradient></defs>
    <circle cx="64" cy="64" r="64" fill="url(#${id})"/>
    <circle cx="46" cy="38" r="26" fill="#fff" opacity=".14"/>
    <rect x="34" y="14" width="60" height="100" rx="30" ry="30" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    <ellipse cx="64" cy="64" rx="22" ry="15" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>
    <circle cx="64" cy="64" r="8.5" fill="#fff"/>
  </svg>`;
}

/** Local import demo: 4-scene reel (clipboard → paste → pick → sync). */
function renderLocalImportReel({ compact = false, showLabels = true } = {}) {
  const scenes = [
    {
      key: 'clip',
      label: tr('agentAddDemoLocalStep1') || '路径已放入剪贴板',
      body: `<span class="saved-agent-demo-node is-clip is-lg"></span>
        <span class="saved-agent-demo-path-chip">%APPDATA%\\…</span>
        <span class="saved-agent-demo-copied">${escapeHtml(tr('connectGuideCopiedBadge') || '已复制')}</span>`,
    },
    {
      key: 'paste',
      label: tr('agentAddDemoLocalStep2') || '粘贴到选择器地址栏',
      body: `<div class="saved-agent-demo-picker">
          <span class="saved-agent-demo-picker-bar"><i></i></span>
          <span class="saved-agent-demo-paste-caret"></span>
        </div>`,
    },
    {
      key: 'pick',
      label: tr('agentAddDemoLocalStep3') || '选择文件夹 / 数据文件',
      body: `<div class="saved-agent-demo-picker is-files">
          <span class="saved-agent-demo-node is-folder is-lg"></span>
          <span class="saved-agent-demo-file-row is-on"></span>
          <span class="saved-agent-demo-file-row"></span>
        </div>`,
    },
    {
      key: 'sync',
      label: tr('agentAddDemoLocalStep4') || '同步本机对话',
      body: `<span class="saved-agent-demo-node is-db is-lg"></span>
        <span class="saved-agent-demo-flow is-local"></span>
        <span class="saved-agent-demo-node is-lookon is-lg">${lookonMarkSvg('savedDemoLocalLg')}</span>`,
    },
  ];
  return `<div class="saved-agent-demo-reel${compact ? ' is-compact' : ''}" aria-hidden="true">
    <div class="saved-agent-demo-reel-stage">
      ${scenes
        .map(
          (s, i) => `<div class="saved-agent-demo-reel-slide" data-scene="${escapeHtml(s.key)}" style="--scene:${i}">
        <div class="saved-agent-demo-reel-visual">${s.body}</div>
        ${showLabels ? `<p class="saved-agent-demo-reel-label">${escapeHtml(s.label)}</p>` : ''}
      </div>`,
        )
        .join('')}
    </div>
    <div class="saved-agent-demo-reel-dots" aria-hidden="true">
      ${scenes.map((_, i) => `<i style="--scene:${i}"></i>`).join('')}
    </div>
  </div>`;
}

/**
 * Educational loop — show web / local animations separately (tab switch),
 * never side-by-side. Hide a lane when that catalog kind is already empty.
 * @param {{ showWeb?: boolean, showLocal?: boolean, webCatalog?: object[], localCatalog?: object[] }} [opts]
 */
function renderAgentAddDemo({ showWeb = true, showLocal = true, webCatalog = [], localCatalog = [] } = {}) {
  const webOn = showWeb !== false;
  const localOn = showLocal !== false;
  if (!webOn && !localOn) return '';
  const title = tr('agentAddDemoTitle') || '两种同步方式';
  const webTitle = tr('agentAddDemoWebTitle') || '网络自动同步';
  const webCap =
    tr('agentAddDemoWebCap') || '在 AI 网页对话页自动同步对话数据';
  const localTitle = tr('agentAddDemoLocalTitle') || '本地同步';
  const webSteps = [
    tr('agentAddDemoWebStep1') || '打开 AI 对话网页',
    tr('agentAddDemoWebStep2') || '浏览时自动抓取对话',
    tr('agentAddDemoWebStep3') || '写入会话库',
  ];
  const localSteps = [
    tr('agentAddDemoLocalStep1') || '路径已放入剪贴板',
    tr('agentAddDemoLocalStep2') || '粘贴到选择器地址栏',
    tr('agentAddDemoLocalStep3') || '选择文件夹 / 数据文件',
    tr('agentAddDemoLocalStep4') || '同步本机对话',
  ];
  const initial = localOn ? 'local' : 'web';
  const dualTabs = webOn && localOn;
  const switcher = dualTabs
    ? `<div class="saved-agent-demo-switch" role="tablist" aria-label="${escapeHtml(title)}">
        <button type="button" class="saved-agent-demo-tab is-local${initial === 'local' ? ' is-on' : ''}" role="tab" aria-selected="${initial === 'local' ? 'true' : 'false'}" data-demo-tab="local">${escapeHtml(localTitle)}</button>
        <button type="button" class="saved-agent-demo-tab is-web${initial === 'web' ? ' is-on' : ''}" role="tab" aria-selected="${initial === 'web' ? 'true' : 'false'}" data-demo-tab="web">${escapeHtml(webTitle)}</button>
      </div>`
    : '';
  // When tabs already name the mode, skip repeating the same badge inside the lane.
  const webLaneBadge = dualTabs
    ? ''
    : `<span class="saved-agent-badge is-web">${escapeHtml(webTitle)}</span>`;
  const localLaneBadge = dualTabs
    ? ''
    : `<span class="saved-agent-badge is-local">${escapeHtml(localTitle)}</span>`;

  const localCap =
    tr('agentAddDemoLocalCap') || '先选下方预设产品，按引导连接本机数据';
  const { jsonl: localJsonl, db: localDb } = splitLocalCatalogByTheme(localCatalog);
  const localThemes = [];
  // Default path: preset products only.
  if (localJsonl.length) {
    localThemes.push(
      `<p class="saved-agent-catalog-group">${escapeHtml(tr('agentThemeLocalJsonl') || '本机会话目录')}</p>`,
    );
    localThemes.push(
      `<div class="saved-manage-group saved-agent-catalog-list" role="list">${localJsonl
        .map(renderAgentCard)
        .join('')}</div>`,
    );
  }
  if (localDb.length) {
    localThemes.push(
      `<p class="saved-agent-catalog-group">${escapeHtml(tr('agentThemeLocalDb') || '本机数据库')}</p>`,
    );
    localThemes.push(
      `<div class="saved-manage-group saved-agent-catalog-list" role="list">${localDb
        .map(renderAgentCard)
        .join('')}</div>`,
    );
  }
  // Tail: custom add (optional, not the default path).
  localThemes.push(`<section class="saved-smart-detect" aria-label="${escapeHtml(tr('customSmartDetectTitle') || '添加其他对话数据')}">
        <p class="saved-smart-detect-lead">${escapeHtml(
          tr('customSmartDetectHint') ||
            '自定义添加其他对话数据：选 JSONL 文件或目录 → 自动识别格式 → 确认后再导入',
        )}</p>
        <div class="saved-smart-detect-pair" role="group" aria-label="${escapeHtml(tr('customSmartDetectTitle') || '选择导入方式')}">
          <button type="button" class="saved-smart-detect-btn" data-smart-custom-import="files">
            <span class="saved-smart-detect-ico" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8 13h5M8 17h8"/></svg>
            </span>
            <span class="saved-smart-detect-copy">
              <strong>${escapeHtml(tr('customSmartDetectFiles') || '选择 JSONL 文件')}</strong>
              <small>${escapeHtml(tr('customSmartDetectFilesSub') || '一次性导入并识别格式')}</small>
            </span>
          </button>
          <button type="button" class="saved-smart-detect-btn" data-smart-custom-import="dir">
            <span class="saved-smart-detect-ico is-folder" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h6l2 2h10v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>
            </span>
            <span class="saved-smart-detect-copy">
              <strong>${escapeHtml(tr('customSmartDetectDir') || '选择会话目录')}</strong>
              <small>${escapeHtml(tr('customSmartDetectDirSub') || '长期同步 JSONL 目录')}</small>
            </span>
          </button>
        </div>
      </section>`);

  const webLane = webOn
    ? `<div class="saved-agent-demo-lane is-web${initial === 'web' ? ' is-on' : ''}" data-demo-lane="web"${initial === 'web' ? '' : ' hidden'}>
        ${webLaneBadge}
        <div class="saved-agent-demo-scene is-web" aria-hidden="true">
          <div class="saved-agent-demo-browser">
            <span class="saved-agent-demo-browser-bar"></span>
            <span class="saved-agent-demo-bubble is-q"></span>
            <span class="saved-agent-demo-bubble is-a"></span>
            <span class="saved-agent-demo-bubble is-q is-late"></span>
          </div>
          <span class="saved-agent-demo-flow is-web"></span>
          <span class="saved-agent-demo-node is-lookon">${lookonMarkSvg('savedDemoWeb')}</span>
        </div>
        <ol class="saved-agent-demo-steps">
          ${webSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
        </ol>
        <p class="saved-agent-demo-cap">${escapeHtml(webCap)}</p>
        <div class="saved-agent-demo-agents" data-demo-agents="web">
          ${renderCatalogGroups(webCatalog, { hideHeaders: true })}
        </div>
      </div>`
    : '';
  const localLane = localOn
    ? `<div class="saved-agent-demo-lane is-local${initial === 'local' ? ' is-on' : ''}" data-demo-lane="local"${initial === 'local' ? '' : ' hidden'}>
        ${localLaneBadge}
        ${renderLocalImportReel({ showLabels: false })}
        <ol class="saved-agent-demo-steps">
          ${localSteps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}
        </ol>
        <p class="saved-agent-demo-cap">${escapeHtml(localCap)}</p>
        <div class="saved-agent-demo-agents" data-demo-agents="local">
          ${localThemes.join('')}
        </div>
      </div>`
    : '';
  return `<section class="saved-agent-demo" data-demo-kind="${escapeHtml(initial)}" aria-label="${escapeHtml(title)}">
    ${switcher || `<p class="saved-agent-demo-title">${escapeHtml(title)}</p>`}
    <div class="saved-agent-demo-lanes is-separate">
      ${localLane}
      ${webLane}
    </div>
  </section>`;
}

/** Split local catalog into JSONL-folder vs AppData/SQLite themes. */
function splitLocalCatalogByTheme(localCatalog) {
  const jsonl = [];
  const db = [];
  for (const row of localCatalog || []) {
    const type =
      sourceTypeForFamily(row?.family) || localTypesForFamily(row?.family)[0] || '';
    const adapter = type ? getSourceAdapter(type) : null;
    if (adapter?.connectGuide?.mode === 'files') db.push(row);
    else jsonl.push(row);
  }
  return { jsonl, db };
}

function renderAgentAddConfirmDemo(kind) {
  if (kind === 'local') {
    return `<div class="saved-agent-confirm-demo is-local" aria-hidden="true">${renderLocalImportReel({
      compact: true,
    })}</div>`;
  }
  return `<div class="saved-agent-confirm-demo is-web" aria-hidden="true">
    <div class="saved-agent-demo-browser is-compact">
      <span class="saved-agent-demo-browser-bar"></span>
      <span class="saved-agent-demo-bubble is-q"></span>
      <span class="saved-agent-demo-bubble is-a"></span>
    </div>
    <span class="saved-agent-demo-flow is-web"></span>
    <span class="saved-agent-demo-node is-lookon">${lookonMarkSvg('savedDemoConfirm')}</span>
  </div>`;
}

/** @deprecated Add AI lives inline on the outer manage page — keep sheet closed. */
function paintAgentAddSheet() {
  closeAgentAddSheet();
}

/** Prefer the outer-page catalog; never open the legacy popup sheet. */
function openAgentAddSheet() {
  closeSourcePicker();
  closeConnectGuide();
  closeCustomSetup();
  closeAgentAddConfirm(false);
  closeAgentAddSheet();
  scrollToAddAgents();
}

function closeAgentAddSheet() {
  const host = document.getElementById('savedAgentAddSheet');
  if (host) host.hidden = true;
}

function paintSourcesCenter() {
  const summary = document.getElementById('savedSourcesSummary');
  const listEl = document.getElementById('savedSourcesList');
  if (summary) {
    summary.textContent = tr('agentManageLead') || tr('sourcesEmptyHint') || '';
  }
  if (!listEl) return;
  const view = currentFamilySourcesView();
  const { webCatalog, localCatalog } = splitCatalogBySyncLane(view.catalog);
  const chunks = [];
  chunks.push(`<p class="saved-agent-section" id="lblAgentMine">${escapeHtml(tr('agentMineSection') || '我的 Agent')}</p>`);
  chunks.push(renderMineAgents(view.mine));
  // Add AI catalog + demos live on the outer page (no popup / no 更新·添加 AI toolbar).
  chunks.push(
    `<p class="saved-agent-section" id="lblAgentAdd">${escapeHtml(tr('agentAddSection') || '添加 AI')}</p>`,
  );
  chunks.push(`<div id="savedAgentAddInline" class="saved-agent-add-inline">`);
  if (view.catalog.length) {
    chunks.push(
      renderAgentAddDemo({
        showWeb: webCatalog.length > 0,
        showLocal: localCatalog.length > 0,
        webCatalog,
        localCatalog,
      }),
    );
    const lead =
      tr('agentAddSheetLead') ||
      tr('agentAddLead') ||
      '选择要添加的 AI。网络自动同步打开网页即可；本地同步会复制路径并引导选择文件夹/数据文件。';
    if (lead && lead !== 'agentAddLead' && lead !== 'agentAddSheetLead') {
      chunks.push(`<p class="saved-agent-add-lead" id="lblAgentAddLead">${escapeHtml(lead)}</p>`);
    }
  } else {
    chunks.push(
      `<div class="saved-source-card is-empty">${escapeHtml(
        tr('agentAddEmpty') || '可添加的 AI 都在「我的 Agent」里了',
      )}</div>`,
    );
  }
  chunks.push(`</div>`);
  listEl.innerHTML = chunks.join('');
  closeAgentAddSheet();
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function syncLegacyDirNamesFromSources() {
  for (const type of BUILTIN_SOURCE_TYPES) {
    const src = findSourceByType(memorySources, type);
    const name = src?.displayName || '';
    if (type === 'codex') codexDirName = name;
    if (type === 'workbuddy') wbDirName = name;
    if (type === 'dsh') dshDirName = name;
    if (type === 'minimax') mmDirName = name;
    if (type === 'claude') claudeDirName = name;
    if (type === 'qwen') qwenDirName = name;
    if (type === 'cursor') cursorDirName = name;
    if (type === 'codebuddy') codebuddyDirName = name;
    if (type === 'marvis') marvisDirName = name;
    if (type === 'opencode') opencodeDirName = name;
    if (type === 'orca') orcaDirName = name;
    if (type === 'codex' && src) {
      autoLocalJsonl = src.autoSync !== false;
      // Only honor explicit deny — status==='need_auth' was often a false positive
      // after side-panel reload (queryPermission 'prompt' without a click).
      const hardReauth = !!src.needsReauth && src.permission === 'denied';
      codexSource = {
        ...codexSource,
        connected: !!name,
        displayName: name,
        permission: hardReauth ? 'denied' : src.permission === 'denied' ? 'denied' : 'granted',
        needsReauth: hardReauth,
        lastSyncAt: src.lastSyncAt,
        lastResult: src.lastResult,
        autoEnabled: src.autoSync !== false,
      };
    }
    if (type === 'workbuddy' && src) autoWbJsonl = src.autoSync !== false;
    if (type === 'dsh' && src) autoDshJsonl = src.autoSync !== false;
    if (type === 'minimax' && src) autoMmJsonl = src.autoSync !== false;
    if (type === 'claude' && src) autoClaudeJsonl = src.autoSync !== false;
    if (type === 'qwen' && src) autoQwenJsonl = src.autoSync !== false;
    if (type === 'cursor' && src) autoCursorJsonl = src.autoSync !== false;
    if (type === 'codebuddy' && src) autoCodebuddyJsonl = src.autoSync !== false;
    if (type === 'marvis' && src) autoMarvisJsonl = src.autoSync !== false;
    if (type === 'opencode' && src) autoOpencodeJsonl = src.autoSync !== false;
    if (type === 'orca' && src) autoOrcaJsonl = src.autoSync !== false;
  }
}

async function refreshMemorySourcesUi() {
  try {
    memorySources = await loadMemorySources();
  } catch {
    memorySources = memorySources || [];
  }
  try {
    customSchemes = await ensureCustomSchemesMigrated();
  } catch {
    try {
      customSchemes = await loadCustomSchemes();
    } catch {
      customSchemes = customSchemes || [];
    }
  }
  try {
    webAgentRuntime = await loadWebAgentRuntime();
  } catch {
    webAgentRuntime = webAgentRuntime || {};
  }
  try {
    pinnedAgents = await loadPinnedAgents();
  } catch {
    pinnedAgents = pinnedAgents || [];
  }
  memorySources = memorySources.filter((s) => !isRetiredSourceType(s.type));
  syncLegacyDirNamesFromSources();
  await refreshSourceConversationCounts();
  paintSourcesCenter();
  paintMemoryStats().catch(() => {});
  paintCodexReauthBanner();
  paintHeroSourceActions();
  paintMemoryOnboard();
}

async function refreshSourceConversationCounts() {
  let changed = false;
  memorySources = memorySources.map((s) => {
    const n = countConversationsForSource(s);
    if (n !== s.conversationCount) {
      changed = true;
      return { ...s, conversationCount: n };
    }
    return s;
  });
  if (changed) {
    try {
      memorySources = await saveMemorySources(memorySources);
    } catch {
      /* ignore */
    }
  }
}

async function persistSourcePatch(typeOrId, patch = {}) {
  const byId = memorySources.find((s) => s.id === typeOrId);
  const source = byId || findSourceByType(memorySources, typeOrId);
  if (!source) return;
  memorySources = await patchMemorySource(source.id, patch);
  syncLegacyDirNamesFromSources();
  paintSourcesCenter();
  paintCodexReauthBanner();
}

async function ensureBuiltinSourceRecord(type, extra = {}) {
  const adapter = getSourceAdapter(type);
  if (!adapter) return null;
  let source = findSourceByType(memorySources, type);
  if (!source) {
    source = normalizeSource({
      id: defaultSourceId(type),
      type,
      name: adapter.defaultName,
      rootPath: adapter.pathHintDisplay,
      handleKey: adapter.handleKey,
      autoSync: true,
      ...extra,
    });
    memorySources = await upsertMemorySource(source);
  } else if (Object.keys(extra).length) {
    memorySources = await patchMemorySource(source.id, extra);
  }
  syncLegacyDirNamesFromSources();
  return findSourceByType(memorySources, type);
}

function openSourcePicker() {
  closeAgentAddSheet();
  closeAgentAddConfirm(false);
  const host = document.getElementById('savedSourcePicker');
  const list = document.getElementById('savedSourcePickerList');
  if (!host || !list) return;
  const customRows = (customSchemes || [])
    .filter((s) => s.status !== 'draft' || s.displayName || s.parserId || s.name)
    .map((scheme) => {
      const iconId =
        scheme.icon?.presetId ||
        (scheme.platform === 'custom' ? 'custom' : scheme.platform) ||
        'custom';
      const sub =
        scheme.status === 'needs_parser_confirm'
          ? tr('customSchemeNeedParser') || '请确认会话格式后再同步'
          : scheme.displayName
            ? fillTpl(tr('sourcesAlreadyLinked') || '已关联 {name}', { name: scheme.displayName })
            : scheme.parserId
              ? PARSER_META[scheme.parserId]?.label || scheme.parserId
              : tr('customSchemeDraftSub') || '草稿 · 尚未导入';
      return `<button type="button" class="saved-manage-row" data-scheme-id="${escapeHtml(scheme.id)}">
        <span class="saved-manage-ico" aria-hidden="true">${providerIconHtml(iconId)}</span>
        <span class="saved-manage-text">
          <strong>${escapeHtml(scheme.name)}</strong>
          <small>${escapeHtml(sub)}</small>
        </span>
        <span class="saved-manage-chev" aria-hidden="true">›</span>
      </button>`;
    })
    .join('');
  const builtinRows = listBuiltinAddableAdapters()
    .map((adapter) => {
      const existing = findSourceByType(memorySources, adapter.id);
      const linked = !!(existing?.displayName);
      const sub = linked
        ? fillTpl(tr('sourcesAlreadyLinked'), { name: existing.displayName })
        : tr(adapter.detectBlurbKey);
      return `<button type="button" class="saved-manage-row" data-add-type="${adapter.id}">
        <span class="saved-manage-ico" aria-hidden="true">${providerIconHtml(adapter.icon || adapter.id)}</span>
        <span class="saved-manage-text">
          <strong>${escapeHtml(adapter.label)}</strong>
          <small>${escapeHtml(sub)}</small>
        </span>
        <span class="saved-manage-chev" aria-hidden="true">›</span>
      </button>`;
    })
    .join('');
  list.innerHTML = [
    `<p class="saved-manage-section">${escapeHtml(tr('customSchemesSection') || '我的自定义方案')}</p>`,
    customRows ||
      `<p class="saved-manage-foot">${escapeHtml(tr('customSchemesEmpty') || '尚未添加自定义方案')}</p>`,
    `<button type="button" class="saved-manage-row" data-add-custom-scheme="1">
      <span class="saved-manage-ico" aria-hidden="true">${providerIconHtml('custom')}</span>
      <span class="saved-manage-text">
        <strong>${escapeHtml(tr('customSchemeAdd') || '添加自定义对话数据')}</strong>
        <small>${escapeHtml(tr('customSchemeAddSub') || '先选 JSONL 目录或文件，再确认名称与格式')}</small>
      </span>
      <span class="saved-manage-chev" aria-hidden="true">›</span>
    </button>`,
    `<p class="saved-manage-section">${escapeHtml(tr('builtinSourcesSection') || '已支持的产品')}</p>`,
    builtinRows,
  ].join('');
  host.hidden = false;
}

function closeSourcePicker() {
  const host = document.getElementById('savedSourcePicker');
  if (host) host.hidden = true;
}

/** @type {null | ((ok: boolean) => void)} */
let agentAddConfirmResolve = null;

function closeAgentAddConfirm(ok = false) {
  const host = document.getElementById('savedAgentAddConfirm');
  if (host) host.hidden = true;
  const resolve = agentAddConfirmResolve;
  agentAddConfirmResolve = null;
  if (resolve) resolve(!!ok);
}

/**
 * Confirm before pinning / opening an agent from「添加 AI」.
 * Surfaces sync kind (network vs local) so the add type is obvious.
 * @param {{ family: string, name: string, icon: string, kind: 'web'|'local', label: string }} opts
 * @returns {Promise<boolean>}
 */
function openAgentAddConfirm(opts) {
  const host = document.getElementById('savedAgentAddConfirm');
  if (!host) return Promise.resolve(true);
  closeAgentAddConfirm(false);
  const title = document.getElementById('savedAgentAddConfirmTitle');
  const body = document.getElementById('savedAgentAddConfirmBody');
  const badge = document.getElementById('savedAgentAddConfirmBadge');
  const icon = document.getElementById('savedAgentAddConfirmIcon');
  const btnOk = document.getElementById('btnAgentAddConfirmOk');
  const btnCancel = document.getElementById('btnAgentAddConfirmCancel');
  const kind = opts.kind === 'local' ? 'local' : 'web';
  if (title) {
    title.textContent = fillTpl(tr('agentAddConfirmTitle') || '添加 {name}', { name: opts.name || opts.family });
  }
  if (body) {
    body.textContent =
      kind === 'local'
        ? tr('agentAddConfirmLocalBody') ||
          '类型：本地同步。确认后会把数据路径放入剪贴板，你可粘贴到选择器地址栏，再选文件夹/数据文件并同步。'
        : tr('agentAddConfirmWebBody') ||
          '类型：网络自动同步。确认后会打开 AI 对话网页，浏览时自动同步对话数据。';
  }
  const demo = document.getElementById('savedAgentAddConfirmDemo');
  if (demo) demo.innerHTML = renderAgentAddConfirmDemo(kind);
  if (badge) {
    badge.className = `saved-agent-badge is-${kind}`;
    badge.textContent =
      opts.label ||
      (kind === 'local'
        ? tr('agentCatalogBadgeLocal') || '本地同步'
        : tr('agentCatalogBadgeWeb') || '网络自动同步');
  }
  if (icon) icon.innerHTML = providerIconHtml(opts.icon || opts.family);
  if (btnOk) btnOk.textContent = tr('agentAddConfirmOk') || '确认添加';
  if (btnCancel) btnCancel.textContent = tr('agentAddConfirmCancel') || '取消';
  host.hidden = false;
  host.dataset.agentFamily = opts.family || '';
  host.dataset.syncKind = kind;
  requestAnimationFrame(() => btnOk?.focus?.());
  return new Promise((resolve) => {
    agentAddConfirmResolve = resolve;
  });
}

/** @type {string} */
let connectGuideType = '';
/** @type {'connect'|'change'} */
let connectGuideIntent = 'connect';

function closeConnectGuide() {
  connectGuideType = '';
  connectGuideIntent = 'connect';
  const host = document.getElementById('savedConnectGuide');
  if (host) host.hidden = true;
}

/**
 * After folder/db link succeeds: leave the guide and show 管理 AI again.
 * Prefs memory page stays open (opened by openConnectGuide / openManage).
 */
function finishConnectGuideSuccess(type) {
  if (!type || connectGuideType !== type) return false;
  const fam = familyForSourceType(type) || familyOfAgentId(type) || type;
  closeConnectGuide();
  paintSourcesCenter();
  paintLabels();
  requestAnimationFrame(() => {
    const card = document.querySelector(
      `#savedSourcesList [data-agent-family="${CSS.escape(fam)}"]`,
    );
    const target =
      card || document.getElementById('lblAgentMine') || document.getElementById('savedSourcesList');
    target?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  });
  return true;
}

function flashConnectGuideCopied() {
  const badge = document.getElementById('savedConnectGuideCopied');
  const block = document.getElementById('savedConnectGuidePathRow');
  if (badge) {
    badge.hidden = false;
    badge.textContent = guideT('connectGuideCopiedBadge', '已复制');
  }
  if (block) {
    block.classList.remove('is-flash');
    void block.offsetWidth;
    block.classList.add('is-flash');
  }
  window.clearTimeout(flashConnectGuideCopied._t);
  flashConnectGuideCopied._t = window.setTimeout(() => {
    if (badge) badge.hidden = true;
    block?.classList.remove('is-flash');
  }, 1600);
}

function setConnectGuideStepActive(step) {
  const stepsEl = document.getElementById('savedConnectGuideSteps');
  if (!stepsEl) return;
  const n = Math.max(1, Number(step) || 1);
  stepsEl.dataset.active = String(n);
  stepsEl.querySelectorAll('li').forEach((li, idx) => {
    li.classList.toggle('is-done', idx + 1 < n);
  });
}

function setConnectGuideStatus(text, { tone = '', step } = {}) {
  const el = document.getElementById('savedConnectGuideStatus');
  if (el) {
    const next = String(text || '');
    el.textContent = next;
    el.classList.toggle('is-warn', tone === 'warn');
    el.classList.toggle('is-ok', tone === 'ok');
    if (next) {
      el.classList.remove('is-anim');
      void el.offsetWidth;
      el.classList.add('is-anim');
    }
  }
  if (step != null) setConnectGuideStepActive(step);
}

/** Keep guide status in sync when a pick/import fails while the guide is open. */
function tipConnectGuideIfOpen(message) {
  if (!connectGuideType) return;
  const text = String(message || '').trim();
  if (!text) return;
  setConnectGuideStatus(text, { tone: 'warn', step: 3 });
}

function connectGuideFolderLabel(path) {
  const parts = String(path || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean);
  const last = parts[parts.length - 1] || '';
  return last.replace(/^%|%$/g, '') || last;
}

function guideT(key, fallback) {
  const v = tr(key);
  return v && v !== key ? v : fallback;
}

function connectGuideCopiedStatus(path, { pickerOpen = false } = {}) {
  const folder = connectGuideFolderLabel(path) || guideT('connectGuidePickFolder', '目标文件夹');
  if (pickerOpen) {
    return fillTpl(
      guideT('connectGuidePickerOpened', '选择器已打开 — Ctrl+V 粘贴并回车进入「{folder}」'),
      { folder },
    );
  }
  return guideT('connectGuidePathCopied', '路径已复制');
}

function connectGuideNoMatchStatus(path) {
  const folder = connectGuideFolderLabel(path) || guideT('connectGuidePickFolder', '目标文件夹');
  return fillTpl(
    guideT(
      'connectGuideNoMatch',
      '未匹配到数据文件。请确认已粘贴下方路径并进入「{folder}」后再选一次',
    ),
    { folder },
  );
}

function paintConnectGuideSteps(stepsKey) {
  const stepsEl = document.getElementById('savedConnectGuideSteps');
  if (!stepsEl) return;
  const keyed = stepsKey && tr(stepsKey);
  const raw =
    (keyed && keyed !== stepsKey ? keyed : '') ||
    (connectGuideType === 'codebuddy'
      ? guideT(
          'connectGuideStepsCodebuddy',
          '确认本机已有 %USERPROFILE%\\.codebuddy\\projects（CLI 才会生成）\n点下方「选择文件夹」，粘贴路径并回车\n选中 projects 本身（不要选 AppData\\CodeBuddy CN）',
        )
      : '') ||
    guideT('connectGuideStepsDir', '点下方按钮\n地址栏粘贴路径并回车\n选中目标目录');
  const lines = String(raw)
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  stepsEl.replaceChildren(
    ...lines.map((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      return li;
    }),
  );
  stepsEl.hidden = lines.length === 0;
  setConnectGuideStepActive(1);
}

function pathHintFromGuide() {
  return (
    document.getElementById('savedConnectGuidePathRow')?.dataset?.path ||
    document.getElementById('savedConnectGuidePath')?.textContent ||
    ''
  );
}

async function resolveConnectGuidePath(type) {
  const adapter = getSourceAdapter(type);
  if (!adapter) return '';
  if (type === 'marvis') {
    try {
      const data = await chrome.storage.local.get('lookon_marvis_source_path');
      const cached = String(data.lookon_marvis_source_path || '').trim();
      if (/^[A-Za-z]:\\/.test(cached) && /Marvis|marvis-database/i.test(cached)) return cached;
    } catch {
      /* fall through */
    }
    return marvisExportPathHint();
  }
  if (type === 'cursor') return cursorGlobalStoragePathHint();
  if (type === 'opencode') return opencodeDataPathHint();
  if (type === 'orca') return orcaDataPathHint();
  return adapter.pathHint || '';
}

async function copyConnectGuidePath() {
  const path = await resolveConnectGuidePath(connectGuideType);
  if (!path) return false;
  try {
    await navigator.clipboard.writeText(path);
    return true;
  } catch {
    return false;
  }
}

function paintConnectGuide() {
  const adapter = getSourceAdapter(connectGuideType);
  const guide = adapter?.connectGuide;
  const title = document.getElementById('savedConnectGuideTitle');
  const lead = document.getElementById('savedConnectGuideLead');
  const pathEl = document.getElementById('savedConnectGuidePath');
  const hintEl = document.getElementById('savedConnectGuideSelectHint');
  const captionEl = document.getElementById('savedConnectGuidePathCaption');
  const copiedEl = document.getElementById('savedConnectGuideCopied');
  const btnFiles = document.getElementById('btnConnectGuidePickFiles');
  const btnFolder = document.getElementById('btnConnectGuidePickFolder');
  const name = adapter?.label || connectGuideType || '';
  if (title) {
    title.textContent = fillTpl(
      tr(connectGuideIntent === 'change' ? 'connectGuideTitleChange' : 'connectGuideTitle') ||
        (connectGuideIntent === 'change' ? '更换 {name} 数据' : '连接 {name}'),
      { name },
    );
  }
  // Exactly one primary action — never show files + folder together.
  // AppData sqlite uses files (db+wal only). Folder webkitdirectory triggers Chrome's
  // scary「上传数千文件」prompt even though we discard everything except db/wal.
  const allowFolder = !!guide?.allowFolder || !!guide?.webkitDirectory;
  const mode = guide?.mode || (allowFolder ? 'directory' : 'files');
  const filesPrimary = mode === 'files' && !guide?.webkitDirectory;
  if (lead) {
    if (guide?.leadKey && tr(guide.leadKey) && tr(guide.leadKey) !== guide.leadKey) {
      lead.textContent = tr(guide.leadKey);
    } else if (connectGuideType === 'codebuddy') {
      lead.textContent =
        guideT(
          'connectGuideLeadCodebuddy',
          '目前只支持 CodeBuddy CLI。请连接 %USERPROFILE%\\.codebuddy\\projects（里面是各项目下的 <uuid>.jsonl）。CodeBuddy CN 桌面版不会生成此文件夹，选 AppData\\CodeBuddy CN 无效。',
        );
    } else {
      lead.textContent = filesPrimary
        ? guideT('connectGuideLeadFiles', '先复制路径，再在选择器里多选数据库文件（不要选整个文件夹）。')
        : guideT('connectGuideLead', '先复制路径，打开选择器后 Ctrl+V 粘贴并回车。');
    }
  }
  paintConnectGuideSteps(
    guide?.stepsKey ||
      (connectGuideType === 'codebuddy' ? 'connectGuideStepsCodebuddy' : ''),
  );
  if (hintEl) {
    const tip =
      (guide?.selectHintKey && tr(guide.selectHintKey) && tr(guide.selectHintKey) !== guide.selectHintKey
        ? tr(guide.selectHintKey)
        : '') ||
      (connectGuideType === 'codebuddy'
        ? guideT(
            'connectGuideSelectCodebuddy',
            '若本机没有 .codebuddy\\projects，说明还没用过 CLI——请先在终端跑 CodeBuddy CLI 产生会话，或暂时跳过',
          )
        : '') ||
      (filesPrimary
        ? guideT('connectGuideSelectFilesTip', '只多选数据库与 WAL（约 2 个文件）')
        : '');
    hintEl.textContent = tip || '';
    hintEl.hidden = !tip;
  }
  if (copiedEl) copiedEl.hidden = true;
  document.getElementById('savedConnectGuidePathRow')?.classList.remove('is-flash');
  setConnectGuideStatus('');
  void resolveConnectGuidePath(connectGuideType).then((path) => {
    if (pathEl) pathEl.textContent = path || '—';
    const row = document.getElementById('savedConnectGuidePathRow');
    if (row) row.dataset.path = path || '';
  });
  if (captionEl) {
    const cap = String(adapter?.pathHintDisplay || '').trim();
    captionEl.textContent = cap;
    captionEl.hidden = !cap;
  }
  if (btnFiles) btnFiles.hidden = !filesPrimary;
  if (btnFolder) btnFolder.hidden = filesPrimary;
  setText('btnConnectGuideBack', tr('folderBack'));
  setText('lblConnectGuidePathLabel', tr('connectGuidePathLabel') || '粘贴到选择器地址栏');
  setText('btnConnectGuideCopy', tr('connectGuideCopyPath') || tr('copyCodexPath') || '复制');
  setText('lblConnectGuidePickFiles', tr('connectGuidePickFiles') || '选择文件');
  setText(
    'lblConnectGuidePickFilesSub',
    tr('connectGuidePickFilesSub') || '粘贴路径后多选数据库与 WAL（约 2 个文件）',
  );
  setText('lblConnectGuidePickFolder', tr('connectGuidePickFolder') || '选择文件夹');
  setText(
    'lblConnectGuidePickFolderSub',
    tr('connectGuidePickFolderSub') || '打开后粘贴路径并回车',
  );
}

/**
 * Guided connect / change-dir: copy path first, then user picks files or folder.
 * Avoids burning the click gesture on clipboard before the native picker opens.
 */
async function openConnectGuide(type, { intent = 'connect', autoPick = false } = {}) {
  const adapter = getSourceAdapter(type);
  if (!adapter?.connectGuide) return false;
  connectGuideType = type;
  connectGuideIntent = intent === 'change' ? 'change' : 'connect';
  closeSourcePicker();
  closeCustomSetup();
  closeAgentAddSheet();
  closeAgentAddConfirm(false);
  // ConnectGuide lives under #sheetPrefs. Transcript/gear actions open from
  // #sheetSaved (stacks above) — surface prefs so first-time paste tip is visible.
  openManage({ focusFamily: familyForSourceType(type) || type });
  paintConnectGuide();
  const host = document.getElementById('savedConnectGuide');
  if (host) host.hidden = false;
  // Same-click reauth / 更换目录: queue path onto clipboard FIRST (no await),
  // then open the picker while the user-activation gesture is still valid.
  if (autoPick) {
    const hint =
      String(getSourceAdapter(type)?.pathHint || '').trim() || pathHintForJsonlType(type);
    const queued = hint ? queueCopyPathHint(hint) : false;
    if (queued) flashConnectGuideCopied();
    if (isAppDataFilePickSource(type)) connectGuidePickFiles();
    else void connectGuidePickFolder();
    setConnectGuideStatus(
      queued
        ? connectGuideCopiedStatus(hint, { pickerOpen: true })
        : tr('connectGuideCopyFailed') || '请手动复制下方路径，粘贴到选择器地址栏',
      { tone: queued ? 'ok' : 'warn', step: 2 },
    );
    // Refresh path row / confirm clipboard without blocking the picker.
    void resolveConnectGuidePath(type)
      .then((path) => copyConnectGuidePath().then((ok) => ({ path, ok })))
      .then(({ path, ok }) => {
        if (ok) flashConnectGuideCopied();
        setConnectGuideStatus(
          ok
            ? connectGuideCopiedStatus(path || hint, { pickerOpen: true })
            : tr('connectGuideCopyFailed') || '请手动复制下方路径，粘贴到选择器地址栏',
          { tone: ok ? 'ok' : 'warn', step: 2 },
        );
      })
      .catch(() => {});
    return true;
  }
  const path = await resolveConnectGuidePath(type).catch(() => '');
  const copied = await copyConnectGuidePath().catch(() => false);
  if (copied) flashConnectGuideCopied();
  setConnectGuideStatus(
    copied
      ? connectGuideCopiedStatus(path, { pickerOpen: false })
      : tr('connectGuideCopyFailed') || '无法自动复制，请先点「复制」，再打开选择器粘贴',
    {
      tone: copied ? 'ok' : 'warn',
      step: 1,
    },
  );
  return true;
}

/** Trigger file multi-select without awaiting clipboard (gesture-safe). */
function connectGuidePickFiles() {
  const type = connectGuideType;
  if (!type) return;
  // Remind paste BEFORE opening — path was copied when the guide opened.
  const pathHint =
    document.getElementById('savedConnectGuidePathRow')?.dataset?.path ||
    document.getElementById('savedConnectGuidePath')?.textContent ||
    '';
  setConnectGuideStatus(connectGuideCopiedStatus(pathHint, { pickerOpen: true }), {
    tone: 'ok',
    step: 2,
  });
  if (!tryOpenManualImportPicker(type, { directory: false })) {
    setConnectGuideStatus(
      tr('connectGuideCancelled') || '无法打开文件选择器 — 请再点一次「选择文件」',
      { tone: 'warn', step: 1 },
    );
    return;
  }
  void copyConnectGuidePath()
    .then((copied) => {
      const path =
        document.getElementById('savedConnectGuidePathRow')?.dataset?.path || pathHint;
      if (copied) flashConnectGuideCopied();
      setConnectGuideStatus(
        copied
          ? connectGuideCopiedStatus(path, { pickerOpen: true })
          : tr('connectGuideCopyFailed') || '请手动复制下方路径，粘贴到选择器地址栏',
        { tone: copied ? 'ok' : 'warn', step: 2 },
      );
    })
    .catch(() => {});
}

/** Trigger directory picker / import flow (gesture must stay on this click). */
async function connectGuidePickFolder() {
  const type = connectGuideType;
  if (!type) return;
  const pathHint =
    document.getElementById('savedConnectGuidePathRow')?.dataset?.path ||
    document.getElementById('savedConnectGuidePath')?.textContent ||
    '';
  // Tell user to paste BEFORE / as the picker opens (path already on clipboard from guide open).
  setConnectGuideStatus(connectGuideCopiedStatus(pathHint, { pickerOpen: true }), {
    tone: 'ok',
    step: 2,
  });
  try {
    // AppData sqlite sources are files-primary (db+wal). Never open webkitdirectory
    // from the folder button — Chrome's「上传数千文件」warning is the wrong UX.
    if (isAppDataFilePickSource(type)) {
      connectGuidePickFiles();
      return;
    }
    if (type === 'codex') {
      // Windows: open compat picker on this same click (do not await FS Access first).
      // Compat returns immediately while <input webkitdirectory> is still open —
      // never fall through to「未匹配」before the user finishes picking.
      if (preferJsonlCompatDirectoryPicker()) {
        if (!openJsonlDirectoryCompatPicker('codex')) {
          setConnectGuideStatus(
            tr('connectGuideCancelled') || '无法打开文件夹选择器 — 请再点一次',
            { tone: 'warn', step: 1 },
          );
        }
        return;
      }
      await importCodexDirectoryFlow({ forcePick: true });
    } else if (type === 'workbuddy') {
      // Windows: open compat picker on this same click (do not await FS Access first).
      if (preferJsonlCompatDirectoryPicker()) {
        if (!openJsonlDirectoryCompatPicker('workbuddy')) {
          setConnectGuideStatus(
            tr('connectGuideCancelled') || '无法打开文件夹选择器 — 请再点一次',
            { tone: 'warn', step: 1 },
          );
        }
        return;
      }
      await importWorkbuddyDirectoryFlow({ forcePick: true });
    } else if (type === 'codebuddy') {
      // Same Windows system-files issue as WorkBuddy — prefer compat picker first.
      if (preferJsonlCompatDirectoryPicker()) {
        if (!openJsonlDirectoryCompatPicker('codebuddy')) {
          setConnectGuideStatus(
            tr('connectGuideCancelled') || '无法打开文件夹选择器 — 请再点一次',
            { tone: 'warn', step: 1 },
          );
        }
        return;
      }
      await importCodebuddyDirectoryFlow({ forcePick: true });
    } else if (type === 'dsh') await importDshDirectoryFlow({ forcePick: true });
    else if (type === 'minimax') await importMinimaxDirectoryFlow({ forcePick: true });
    else if (type === 'claude') await importClaudeDirectoryFlow({ forcePick: true });
    else if (type === 'qwen') await importQwenDirectoryFlow({ forcePick: true });
    else if (type === 'marvis') {
      await importMarvisDirPickFlow({ fileFallbackOnCancel: false });
    } else if (type === 'opencode') {
      await importOpencodeDirPickFlow({ fileFallbackOnCancel: false });
    } else if (type === 'orca') {
      await importOrcaDirPickFlow({ fileFallbackOnCancel: false });
    } else if (type === 'cursor') {
      connectGuidePickFiles();
      return;
    } else {
      setConnectGuideStatus(tr('failed'), { tone: 'warn', step: 1 });
      return;
    }
    // Still open ⇒ cancel or no data matched — never say bare「已取消」when they picked wrong.
    if (connectGuideType === type) {
      const path = (await resolveConnectGuidePath(type).catch(() => '')) || pathHint;
      setConnectGuideStatus(connectGuideNoMatchStatus(path), { tone: 'warn', step: 3 });
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      setConnectGuideStatus(
        tr('connectGuideCancelled') || '已取消选择 — 可再点下方按钮，粘贴路径后重试',
        { tone: 'warn', step: 1 },
      );
      return;
    }
    setConnectGuideStatus(syncErrorStatus(err, { product: getSourceAdapter(type)?.label || type }), {
      tone: 'warn',
      step: 3,
    });
  }
}

function openSourceMenu(sourceId, { compact = false, anchorEl = null } = {}) {
  activeSourceMenuId = sourceId;
  const source = memorySources.find((s) => s.id === sourceId);
  const menu = document.getElementById('savedSourceMenu');
  if (!menu || !source) return;
  const autoLbl = document.getElementById('lblSrcActAuto');
  if (autoLbl) {
    autoLbl.textContent = source.autoSync === false ? tr('sourcesResumeAuto') : tr('sourcesPauseAuto');
  }
  // Compact (⋯ next to「立即同步」): keep only rare / non-duplicated actions.
  // Sync Now already copies path + opens picker — drop 复制路径 / 手动导入 / 重命名 noise.
  const syncRow = menu.querySelector('[data-source-act="sync"]');
  if (syncRow) syncRow.hidden = !!compact;
  for (const act of ['copyPath', 'importFiles', 'rename']) {
    const row = menu.querySelector(`[data-source-act="${act}"]`);
    if (row) row.hidden = !!compact;
  }
  // ChatGPT zip export only when this local channel is Codex (same family card).
  const exportRow = menu.querySelector('[data-source-act="chatgptExport"]');
  if (exportRow) exportRow.hidden = source.type !== 'codex';
  const sheet = menu.querySelector('.saved-source-menu-sheet');
  if (sheet && anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
    const rect = anchorEl.getBoundingClientRect();
    const vw = Math.max(320, window.innerWidth || 320);
    const vh = Math.max(320, window.innerHeight || 320);
    const preferW = Math.min(320, Math.max(240, vw - 16));
    const left = Math.min(Math.max(8, rect.right - preferW), Math.max(8, vw - preferW - 8));
    const below = rect.bottom + 8;
    const above = rect.top - 8;
    const top = below + 260 <= vh ? below : Math.max(8, above - 260);
    menu.dataset.anchor = '1';
    sheet.style.position = 'fixed';
    sheet.style.left = `${left}px`;
    sheet.style.top = `${top}px`;
    sheet.style.width = `${preferW}px`;
    sheet.style.maxHeight = `min(60vh, ${Math.max(220, vh - 16)}px)`;
    sheet.style.overflowY = 'auto';
  } else if (sheet) {
    delete menu.dataset.anchor;
    sheet.style.position = '';
    sheet.style.left = '';
    sheet.style.top = '';
    sheet.style.width = '';
    sheet.style.maxHeight = '';
    sheet.style.overflowY = '';
  }
  menu.hidden = false;
}

function closeSourceMenu() {
  activeSourceMenuId = '';
  const menu = document.getElementById('savedSourceMenu');
  if (!menu) return;
  delete menu.dataset.anchor;
  const sheet = menu.querySelector('.saved-source-menu-sheet');
  if (sheet) {
    sheet.style.position = '';
    sheet.style.left = '';
    sheet.style.top = '';
    sheet.style.width = '';
    sheet.style.maxHeight = '';
    sheet.style.overflowY = '';
  }
  menu.hidden = true;
}

function sourcePath(source) {
  const adapter = getSourceAdapter(source?.type);
  return adapter?.pathHint || source?.rootPath || source?.displayName || '';
}

async function copySourcePath(source) {
  const path = sourcePath(source);
  if (!path) {
    status(tr('sourcesNoPath'));
    return;
  }
  try {
    await navigator.clipboard.writeText(path);
    status(tr('codexPathCopied'));
  } catch {
    status(path);
  }
}

async function syncSourceById(sourceId, { forcePick = false, quiet = false, withWeb = false } = {}) {
  const source = memorySources.find((s) => s.id === sourceId);
  if (!source) return;
  // AppData file-pick reauth/change: open the chooser BEFORE any await.
  // Later chrome.storage / permission awaits burn user activation and Chrome throws
  // "File chooser dialog can only be shown with a user activation."
  if (forcePick && !quiet && isAppDataFilePickSource(source.type)) {
    if (source.type === 'cursor') await importCursorFilePickFlow();
    else if (source.type === 'opencode') await importOpencodeFilePickFlow();
    else if (source.type === 'orca') await importOrcaFilePickFlow();
    else if (source.type === 'marvis') await importMarvisFilePickFlow();
    return;
  }
  // FS Access: requestPermission / showDirectoryPicker need user activation.
  // Revive the linked folder first — later awaits burn the click gesture and
  // NotAllowedError was surfacing as the misleading storage「操作失败」copy.
  if (!quiet && !forcePick) {
    await revivePermissionForSourceType(source.type, source);
  }
  if (!quiet) await releaseMemoryClearHold();
  else if (await isMemoryClearHoldActive()) return;
  await persistSourcePatch(source.id, { status: 'syncing', error: null });
  try {
    if (source.type === 'codex') {
      await importCodexDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'workbuddy') {
      await importWorkbuddyDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'dsh') {
      await importDshDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'minimax') {
      await importMinimaxDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'claude') {
      await importClaudeDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'qwen') {
      await importQwenDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'cursor') {
      await importCursorDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'codebuddy') {
      await importCodebuddyDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'marvis') {
      await importMarvisDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'opencode') {
      await importOpencodeDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'orca') {
      await importOrcaDirectoryFlow({ forcePick, quiet });
    } else if (source.type === 'custom') {
      await importCustomDirectoryFlow(source, { forcePick, quiet });
    }
  } finally {
    // Pick cancel / resolve fail / quiet early-return must not leave status stuck on syncing.
    // Never overwrite need_auth / hard reauth with connected.
    try {
      const cur = (await loadMemorySources()).find((s) => s.id === sourceId);
      if (cur?.status === 'syncing') {
        const hard =
          sourceNeedsHardReauth(cur) ||
          (cur.status === 'need_auth' && cur.permission === 'denied');
        if (!hard) {
          await patchMemorySource(sourceId, {
            status: cur.error ? 'error' : cur.displayName ? 'connected' : 'disconnected',
          });
        }
      }
    } catch {
      /* ignore */
    }
    try {
      await refreshMemorySourcesUi();
    } catch {
      /* never block caller web steps */
    }
  }
  // Menu / hero「更新」also pull open web chat DOM when this family has a web surface.
  // LocalTruth families never fall back to DOM on update (avoids duplicate unstable ids).
  if (withWeb) {
    const family = familyForSourceType(source.type);
    const webs = family ? webPlatformsForFamily(family) : null;
    const localTruth = LOCAL_TRUTH_TYPES.has(source.type);
    if (webs?.length && !localTruth) await syncWebDomForFamily(family);
    await refresh().catch(() => {});
  }
}

async function syncAllConnectedSources({ quiet = false, withWeb = false } = {}) {
  // Paused sources stay out of Sync All (quiet or not); per-agent hero sync still hits them.
  const linked = connectedSources(memorySources).filter((s) => s.autoSync !== false);
  for (const source of linked) {
    try {
      await syncSourceById(source.id, { quiet, withWeb: false });
    } catch {
      /* isolate one local failure; withWeb / Claude API still run */
    }
  }
  if (withWeb) {
    await syncWebDomForFamily('');
    await refresh().catch(() => {});
  }
}

async function addSourceOfType(type) {
  closeSourcePicker();
  if (type === 'custom') {
    await addCustomSource();
    return;
  }
  const adapter = getSourceAdapter(type);
  if (!adapter) return;
  // One-shot merge hint when connecting desktop alongside existing web sessions.
  status(tr('agentConnectDedupHint') || '', { force: true });
  await ensureBuiltinSourceRecord(type, {
    status: 'disconnected',
    displayName: '',
  });
  const fam = familyForSourceType(type) || type;
  await pinAgent(fam).catch(() => {});
  pinnedAgents = await loadPinnedAgents().catch(() => pinnedAgents);
  // Guided flow: default-copy path + pick files/folder (AppData-safe for Cursor/Marvis).
  if (adapter.connectGuide) {
    await openConnectGuide(type, { intent: 'connect' });
  } else if (type === 'cursor') {
    await importCursorConnectFlow();
  } else if (type === 'marvis') {
    await importMarvisConnectFlow();
  } else if (type === 'opencode') {
    await importOpencodeConnectFlow();
  } else if (type === 'orca') {
    await importOrcaConnectFlow();
  }
  await refreshMemorySourcesUi();
}

async function disconnectSource(source) {
  if (!source) return;
  if (source.type === 'codex') await clearCodexDirHandle();
  else if (source.type === 'workbuddy') await clearWbDirHandle();
  else if (source.type === 'dsh') await clearDshDirHandle();
  else if (source.type === 'minimax') await clearMmDirHandle();
  else if (source.type === 'claude') await clearClaudeDirHandle();
  else if (source.type === 'qwen') await clearQwenDirHandle();
  else if (source.type === 'cursor') await clearCursorDirHandle();
  else if (source.type === 'codebuddy') await clearCodebuddyDirHandle();
  else if (source.type === 'marvis') await clearMarvisDirHandle();
  else if (source.type === 'opencode') await clearOpencodeDirHandle();
  else if (source.type === 'orca') await clearOrcaDirHandle();
  else if (source.type === 'custom') {
    await clearCustomDirHandle(source);
    memorySources = await removeMemorySource(source.id);
  }
  // Builtin disconnect clears folder + need_auth flags via clear*DirHandle / migrate;
  // ensure status bar does not keep a stale FS reauth for this family.
  const fam = familyForSourceType(source.type);
  if (fam && statusOwnerFamily === fam) status('', { force: true });
  syncLegacyDirNamesFromSources();
  paintSourcesCenter();
  status(tr('sourcesDisconnected'));
}

async function toggleSourceAutoSync(source) {
  if (!source) return;
  const next = source.autoSync === false;
  const adapter = getSourceAdapter(source.type);
  memorySources = await patchMemorySource(source.id, { autoSync: next });
  syncLegacyDirNamesFromSources();
  if (adapter?.autoKey) {
    await chrome.storage.local.set({ [adapter.autoKey]: next }).catch(() => {});
  }
  if (source.type === 'codex') {
    autoLocalJsonl = next;
    await saveCodexSource({ autoEnabled: next });
  }
  paintSourcesCenter();
  if (next && viewMode === 'memory') syncSourceById(source.id, { quiet: true });
}

async function renameSource(source) {
  if (!source) return;
  const next = prompt(tr('sourcesRenamePrompt'), source.name || '');
  if (next == null) return;
  const name = String(next).trim().slice(0, 120);
  if (!name) return;
  memorySources = await patchMemorySource(source.id, { name });
  paintSourcesCenter();
}

function pickManualImportInput(type) {
  if (type === 'workbuddy') return document.getElementById('savedWbFiles');
  if (type === 'dsh') return document.getElementById('savedDshFiles');
  if (type === 'minimax') return document.getElementById('savedMmFiles');
  if (type === 'claude') return document.getElementById('savedClaudeFiles');
  if (type === 'qwen') return document.getElementById('savedQwenFiles');
  if (type === 'cursor') return document.getElementById('savedCursorFiles');
  if (type === 'opencode') return document.getElementById('savedOpencodeFiles');
  if (type === 'orca') return document.getElementById('savedOrcaFiles');
  if (type === 'codebuddy') return document.getElementById('savedCodebuddyFiles');
  if (type === 'marvis') return document.getElementById('savedMarvisFiles');
  if (type === 'custom') return document.getElementById('savedCustomFiles');
  return document.getElementById('savedCodexFiles');
}

/** AppData DB products — classic <input type=file> only (directory picker blocked). */
function isAppDataFilePickSource(type) {
  return type === 'cursor' || type === 'opencode' || type === 'orca' || type === 'marvis';
}

/**
 * Open the hidden file input while user activation is still valid.
 * Must run before any await — otherwise Chrome throws
 * "File chooser dialog can only be shown with a user activation."
 * `directory: true` uses webkitdirectory so AppData folders can be picked;
 * import handlers then force-match db/wal from the FileList.
 * @param {string} type
 * @param {{ directory?: boolean }} [opts]
 * @returns {boolean} true if click was dispatched
 */
function tryOpenManualImportPicker(type, { directory = false } = {}) {
  const input = pickManualImportInput(type);
  if (!input) {
    const manual = document.getElementById('savedSourcesManual');
    if (manual) manual.hidden = false;
    return false;
  }
  try {
    input.value = '';
  } catch {
    /* ignore */
  }
  try {
    if (directory) {
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
    } else {
      input.removeAttribute('webkitdirectory');
      input.removeAttribute('directory');
    }
  } catch {
    /* ignore */
  }
  try {
    input.click();
    return true;
  } catch (err) {
    // Chromium may throw NotAllowedError when activation already expired.
    if (
      err?.name === 'NotAllowedError' ||
      err?.name === 'SecurityError' ||
      /user activation/i.test(String(err?.message || ''))
    ) {
      return false;
    }
    throw err;
  }
}

/** AppData / sqlite: folder via webkitdirectory → forced auto-match of db/wal. */
function openWebkitDirectoryImport(type) {
  return tryOpenManualImportPicker(type, { directory: true });
}

async function handleSourceMenuAction(act) {
  const source = memorySources.find((s) => s.id === activeSourceMenuId);
  closeSourceMenu();
  return runSourceAction(source, act);
}

/** Jsonl products that Windows syncs via webkitdirectory (no durable FS handle). */
function isJsonlCompatDirectoryType(type) {
  return (
    type === 'codex' ||
    type === 'workbuddy' ||
    type === 'codebuddy' ||
    type === 'dsh' ||
    type === 'minimax' ||
    type === 'claude' ||
    type === 'qwen'
  );
}

async function runSourceAction(source, act) {
  if (!source || !act) return;
  if (act === 'sync') {
    // Manage「立即同步」on Windows one-shot links: open compat picker on THIS click
    // before any await burns user activation. Hero「更新」uses syncSourceById directly
    // and must not open a chooser (soft reauth only).
    if (
      source.displayName &&
      preferJsonlCompatDirectoryPicker() &&
      isJsonlCompatDirectoryType(source.type)
    ) {
      openJsonlDirectoryCompatPicker(source.type, { sourceId: source.id });
      const family = familyForSourceType(source.type);
      const webs = family ? webPlatformsForFamily(family) : null;
      if (webs?.length && !LOCAL_TRUTH_TYPES.has(source.type)) {
        void syncWebDomForFamily(family)
          .then(() => refresh().catch(() => {}))
          .catch(() => {});
      }
      return;
    }
    await syncSourceById(source.id, { forcePick: false, withWeb: true });
  } else if (act === 'toggleAuto') await toggleSourceAutoSync(source);
  else if (act === 'changeDir' || act === 'reauth') {
    const adapter = getSourceAdapter(source.type);
    // Reauth / 更换目录: copy path + open picker on this same click (autoPick).
    // Windows jsonl uses compat picker; path is queued onto the clipboard first.
    if (adapter?.connectGuide) {
      await openConnectGuide(source.type, { intent: 'change', autoPick: true });
    } else {
      await syncSourceById(source.id, { forcePick: true });
    }
  } else if (act === 'chatgptExport') {
    await importChatgptExportFlow().catch(() => {});
  } else if (act === 'copyPath') await copySourcePath(source);
  else if (act === 'importFiles') {
    const adapter = getSourceAdapter(source.type);
    if (adapter?.connectGuide?.allowFiles) await openConnectGuide(source.type, { intent: 'change' });
    else pickManualImportInput(source.type)?.click();
  } else if (act === 'rename') await renameSource(source);
  else if (act === 'disconnect') await disconnectSource(source);
}

async function loadCodexSource() {
  try {
    memorySources = await loadMemorySources();
    syncLegacyDirNamesFromSources();
    const data = await chrome.storage.local.get([CODEX_SOURCE_KEY, 'lookon_codex_dir_name']);
    const raw = data?.[CODEX_SOURCE_KEY];
    if (!codexSource?.displayName && raw && typeof raw === 'object') {
      codexSource = { ...codexSource, ...raw };
    }
    if (!codexDirName && data?.lookon_codex_dir_name) {
      codexDirName = String(data.lookon_codex_dir_name || '');
    }
    // Clear false-positive reauth from older builds (gesture miss → 'prompt' / need_auth).
    const src = findSourceByType(memorySources, 'codex');
    const stale =
      (codexSource?.needsReauth && codexSource.permission !== 'denied') ||
      codexSource?.permission === 'prompt' ||
      (src && (src.status === 'need_auth' || src.needsReauth) && src.permission !== 'denied');
    if (stale && (codexDirName || codexSource?.displayName || src?.displayName)) {
      codexSource = {
        ...codexSource,
        needsReauth: false,
        permission: 'granted',
      };
      try {
        await chrome.storage.local.set({ [CODEX_SOURCE_KEY]: codexSource });
      } catch {
        /* ignore */
      }
      if (src) {
        await ensureBuiltinSourceRecord('codex', {
          needsReauth: false,
          permission: 'granted',
          status: 'connected',
        });
      }
    }
  } catch {
    codexSource = codexSource || {};
  }
}

async function saveCodexSource(patch = {}) {
  codexSource = {
    ...codexSource,
    ...patch,
    connected: !!(patch.connected ?? (codexDirName || codexSource.connected)),
    displayName: patch.displayName ?? codexDirName ?? codexSource.displayName ?? '',
    autoEnabled: patch.autoEnabled ?? autoLocalJsonl,
  };
  try {
    await chrome.storage.local.set({ [CODEX_SOURCE_KEY]: codexSource });
  } catch {
    /* ignore */
  }
  const status =
    codexSource.needsReauth || codexSource.permission === 'denied'
      ? 'need_auth'
      : codexSource.lastResult?.error
        ? 'error'
        : codexDirName
          ? 'connected'
          : 'disconnected';
  await ensureBuiltinSourceRecord('codex', {
    displayName: codexDirName || codexSource.displayName || '',
    rootPath: SOURCE_ADAPTERS.codex.pathHintDisplay,
    status,
    autoSync: codexSource.autoEnabled !== false,
    lastSyncAt: Number(codexSource.lastSyncAt) || 0,
    permission: codexSource.permission,
    needsReauth: !!codexSource.needsReauth,
    lastResult: codexSource.lastResult || null,
    error: codexSource.lastResult?.error ? String(codexSource.lastResult.error) : null,
  });
  paintSourcesCenter();
  paintCodexReauthBanner();
}

function openCodexHandleDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(CODEX_DIR_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Reject Windows/macOS "Documents" and other non-Codex folders we may have saved by mistake. */
function isLikelyDocumentsFolder(name) {
  const n = String(name || '').trim().toLowerCase();
  return (
    n === 'documents' ||
    n === 'document' ||
    n === '文档' ||
    n === '我的文档' ||
    n === 'docs'
  );
}

function isLikelyCodexSessionsName(name) {
  const n = String(name || '').trim().toLowerCase();
  return n === 'sessions' || n === 'session' || n === '.codex' || n === 'codex';
}

async function clearCodexDirHandle() {
  try {
    const db = await openCodexHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').delete(CODEX_DIR_KEY);
      tx.objectStore('handles').delete('codex-sessions');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
  codexDirName = '';
  await chrome.storage.local.remove(['lookon_codex_dir_name', CODEX_SOURCE_KEY]).catch(() => {});
  try {
    const data = await chrome.storage.local.get(JSONL_FP_KEY);
    const all = { ...(data?.[JSONL_FP_KEY] || {}) };
    delete all[AUTO_LOCAL_JSONL_AT_KEY];
    await chrome.storage.local.set({ [JSONL_FP_KEY]: all });
  } catch {
    /* ignore */
  }
  codexSource = {};
  const src = findSourceByType(memorySources, 'codex');
  if (src) {
    memorySources = await saveMemorySources(memorySources.filter((s) => s.id !== src.id));
  }
  paintLabels();
}

async function saveCodexDirHandle(handle) {
  if (!handle || isLikelyDocumentsFolder(handle.name)) {
    throw Error('codexDirWrong');
  }
  const db = await openCodexHandleDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(handle, CODEX_DIR_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  codexDirName = handle?.name || '';
  await chrome.storage.local.set({ lookon_codex_dir_name: codexDirName }).catch(() => {});
  await saveCodexSource({
    connected: true,
    displayName: codexDirName,
    permission: 'granted',
    needsReauth: false,
    autoEnabled: autoLocalJsonl,
  });
  finishConnectGuideSuccess('codex');
  paintLabels();
}

async function loadCodexDirHandle() {
  try {
    const db = await openCodexHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readonly');
      const req = tx.objectStore('handles').get(CODEX_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearCodexDirHandle();
      return null;
    }
    return handle;
  } catch {
    return null;
  }
}

/**
 * File System Access permission helper.
 * @param {{ interactive?: boolean, trackCodex?: boolean }} [opts]
 * trackCodex: only Codex flows should flip lookon_memory_source_codex reauth flags.
 *
 * Important: a fresh side-panel document often reports queryPermission 'prompt'
 * until requestPermission runs under a real click. Do NOT persist needsReauth
 * for gesture-expired / still-prompt cases — that caused endless「重新授权」.
 */
async function ensureDirPermission(handle, { interactive = true, trackCodex = false } = {}) {
  if (!handle) return false;
  const opts = { mode: 'read' };
  const markGranted = async () => {
    if (!trackCodex) return;
    codexAwaitingGesture = false;
    if (codexSource.needsReauth || codexSource.permission !== 'granted') {
      await saveCodexSource({ permission: 'granted', needsReauth: false });
    } else {
      paintCodexReauthBanner();
    }
  };
  const markSoftPrompt = () => {
    if (!trackCodex) return;
    // In-document only — never write needsReauth for transient prompt.
    codexAwaitingGesture = true;
    paintCodexReauthBanner();
  };
  const markDenied = async () => {
    if (!trackCodex) return;
    codexAwaitingGesture = false;
    await saveCodexSource({ permission: 'denied', needsReauth: true });
  };
  try {
    const q = await handle.queryPermission?.(opts);
    if (q === 'granted') {
      await markGranted();
      return true;
    }
    if (q === 'denied') {
      await markDenied();
      return false;
    }
    if (!interactive) {
      markSoftPrompt();
      return false;
    }
    let result = '';
    try {
      result = String((await handle.requestPermission?.(opts)) || '');
    } catch {
      // No user activation left — treat as soft prompt, not a hard deny.
      markSoftPrompt();
      return false;
    }
    if (result === 'granted') {
      await markGranted();
      return true;
    }
    if (result === 'denied') {
      await markDenied();
      return false;
    }
    markSoftPrompt();
    return false;
  } catch {
    markSoftPrompt();
    return false;
  }
}

/** Re-request stored folder permission while the open-panel click gesture is still fresh. */
async function reviveStoredDirPermission(loadHandle, { trackCodex = false } = {}) {
  try {
    const handle = await loadHandle();
    if (!handle || isLikelyDocumentsFolder(handle.name)) return false;
    return ensureDirPermission(handle, { interactive: true, trackCodex });
  } catch {
    return false;
  }
}

async function reviveLocalJsonlPermissions() {
  // Sequential: each requestPermission may consume transient user activation.
  await reviveStoredDirPermission(loadCodexDirHandle, { trackCodex: true });
  await reviveStoredDirPermission(loadWbDirHandle);
  await reviveStoredDirPermission(loadDshDirHandle);
  await reviveStoredDirPermission(loadMmDirHandle);
  await reviveStoredDirPermission(loadClaudeDirHandle);
  await reviveStoredDirPermission(loadQwenDirHandle);
  await reviveStoredDirPermission(loadCursorDirHandle);
  await reviveStoredDirPermission(loadCodebuddyDirHandle);
  await reviveStoredDirPermission(loadMarvisDirHandle);
  await reviveStoredDirPermission(loadOpencodeDirHandle);
  await reviveStoredDirPermission(loadOrcaDirHandle);
}

async function ensureCodexDirPermission(handle, { interactive = true } = {}) {
  return ensureDirPermission(handle, { interactive, trackCodex: true });
}

function isDateFolderName(name) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(name || '')) || /^\d{4}$/.test(String(name || ''));
}

/** Documents\Codex uses YYYY-MM-DD folders; ~/.codex/sessions uses YYYY/MM/DD. */
function isProjectDateFolderName(name) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(name || ''));
}

/** Plain .jsonl, Codex .jsonl.zst, or DSH .jsonl.zstd */
function isSessionJsonlName(name) {
  return /\.jsonl(\.zst|\.zstd)?$/i.test(String(name || ''));
}

/** Codex uses .zst; DeepSeek Harness uses .zstd */
function isZstdCompressedName(name) {
  return /\.zst(d)?$/i.test(String(name || ''));
}

function isRolloutJsonl(name) {
  const n = String(name || '');
  return /^rollout-.*\.jsonl(\.zst|\.zstd)?$/i.test(n) || isSessionJsonlName(n);
}

async function readSessionFileText(fileLike, nameHint = '') {
  const name = String(nameHint || fileLike?.name || '');
  if (isZstdCompressedName(name)) {
    let bytes;
    if (typeof fileLike.arrayBuffer === 'function') {
      bytes = new Uint8Array(await fileLike.arrayBuffer());
    } else if (fileLike instanceof Uint8Array) {
      bytes = fileLike;
    } else if (fileLike instanceof ArrayBuffer) {
      bytes = new Uint8Array(fileLike);
    } else {
      throw Error('failed');
    }
    const raw = zstdDecompress(bytes);
    return new TextDecoder('utf-8').decode(raw);
  }
  if (typeof fileLike.text === 'function') return fileLike.text();
  return String(fileLike?.text || '');
}

/**
 * Collect session jsonl. Prefer `sessions/` (real Codex home) over project folders
 * like Documents/Codex/YYYY-MM-DD/new-chat which contain no rollouts.
 */
async function collectJsonlFromDir(dirHandle, out = [], depth = 0, pathPrefix = '') {
  if (!dirHandle || depth > 10 || out.length >= 2000) return out;

  // If this folder has a child named sessions, scan that first (correct Codex layout).
  if (depth === 0) {
    try {
      const sessions = await dirHandle.getDirectoryHandle('sessions');
      await collectJsonlFromDir(
        sessions,
        out,
        depth + 1,
        pathPrefix ? `${pathPrefix}/sessions` : 'sessions',
      );
      if (out.length) return out;
    } catch {
      /* no sessions child — scan whole tree */
    }
  }

  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (out.length >= 2000) break;
    if (handle.kind === 'file' && isRolloutJsonl(name)) {
      // Prefer real session rollouts; skip history indexes at .codex root.
      if (/^(history|session_index|transcription-history)\.jsonl(\.zst)?$/i.test(name) && depth <= 1) {
        continue;
      }
      out.push({ name, handle, path: pathPrefix ? `${pathPrefix}/${name}` : name });
    } else if (handle.kind === 'directory') {
      if (name === 'sessions' && depth === 0) continue; // already tried
      subdirs.push([name, handle]);
    }
  }
  // Visit sessions-like / date / year folders before others.
  subdirs.sort((a, b) => {
    const score = (n) =>
      n === 'sessions' ? 0 : isDateFolderName(n) ? 1 : n === '.tmp' || n === 'plugins' ? 9 : 2;
    return score(a[0]) - score(b[0]);
  });
  for (const [name, handle] of subdirs) {
    if (out.length >= 2000) break;
    await collectJsonlFromDir(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
    );
  }
  return out;
}

/** True when folder looks like Documents/Codex project tree (date folders, no rollouts). */
async function looksLikeCodexProjectDir(dirHandle) {
  let dateDirs = 0;
  let jsonl = 0;
  try {
    for await (const [name, handle] of dirHandle.entries()) {
      // Only YYYY-MM-DD (Documents\Codex). Year folders under sessions are fine.
      if (handle.kind === 'directory' && isProjectDateFolderName(name)) dateDirs += 1;
      if (handle.kind === 'file' && isSessionJsonlName(name)) jsonl += 1;
    }
  } catch {
    return false;
  }
  return dateDirs >= 1 && jsonl === 0;
}

async function pickCodexDirectory() {
  // Windows: ChatGPT/Codex under AppData often hits「含有系统文件」— prefer compat first
  // while the click gesture is still valid (same as WorkBuddy).
  // openJsonlDirectoryCompatPicker queues sessions path onto the clipboard first.
  if (preferJsonlCompatDirectoryPicker() || typeof showDirectoryPicker !== 'function') {
    const manual = document.getElementById('savedSourcesManual');
    if (manual) manual.hidden = false;
    if (!openJsonlDirectoryCompatPicker('codex')) {
      status(tr('codexDirUnsupported') || tr('codexStatusNeedAuth') || '请再点一次「选择文件夹」', {
        force: true,
      });
    }
    return null;
  }
  // Still queue the path so paste works if the user prefers navigating manually.
  // Do not await — showDirectoryPicker needs this click's user activation.
  queueCopyPathHint(codexSessionsPathHint());
  status(
    trOr(
      'codexDirCompatCopied',
      '已复制 %USERPROFILE%\\.codex\\sessions — 粘贴到选择器地址栏并选中 sessions',
    ),
    { force: true },
  );
  const opts = {
    id: CODEX_PICKER_ID,
    mode: 'read',
  };
  let picked;
  try {
    picked = await showDirectoryPicker(opts);
  } catch (err) {
    const msg = String(err?.message || '');
    const blocked =
      err?.name === 'AbortError' ||
      err?.name === 'NotAllowedError' ||
      err?.name === 'SecurityError' ||
      /user activation|system file|系统文件|NotAllowed|Security/i.test(msg);
    if (blocked) {
      if (openJsonlDirectoryCompatPicker('codex')) return null;
      statusLocalReauth('Codex', 'chatgpt');
      return null;
    }
    throw err;
  }
  const resolved = await resolveCodexSessionsRoot(picked);
  if (!resolved.ok) {
    const key =
      resolved.reason === 'documents'
        ? 'codexDirWrong'
        : resolved.reason === 'project'
          ? 'codexDirNotSessions'
          : 'codexDirResolveFail';
    status(tr(key));
    return null;
  }
  await saveCodexDirHandle(resolved.handle);
  return resolved.handle;
}

/**
 * Cheap check: any .jsonl / .jsonl.zst|.zstd in this folder,
 * one child folder (Claude: projects/<slug>/*.jsonl), or grandchild chats/
 * (Qwen: projects/<slug>/chats/*.jsonl).
 */
async function dirHasJsonlQuick(dirHandle) {
  try {
    let n = 0;
    for await (const [name, handle] of dirHandle.entries()) {
      if (handle.kind === 'file' && isSessionJsonlName(name)) return true;
      if (handle.kind === 'directory' && n < 12) {
        n += 1;
        let m = 0;
        for await (const [n2, h2] of handle.entries()) {
          if (h2.kind === 'file' && isSessionJsonlName(n2)) return true;
          if (h2.kind === 'directory' && /^chats$/i.test(n2) && m < 1) {
            m += 1;
            for await (const [n3, h3] of h2.entries()) {
              if (h3.kind === 'file' && isSessionJsonlName(n3)) return true;
              break;
            }
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  return false;
}

async function importCodexFromDirectory(dirHandle, { quiet = false } = {}) {
  const resolved = await resolveCodexSessionsRoot(dirHandle);
  if (!resolved.ok) {
    if (resolved.reason === 'documents' || resolved.reason === 'project') {
      await clearCodexDirHandle();
    }
    if (!quiet) {
      status(
        tr(
          resolved.reason === 'documents'
            ? 'codexDirWrong'
            : resolved.reason === 'project'
              ? 'codexDirNotSessions'
              : 'codexDirEmpty',
        ),
      );
    }
    await saveCodexSource({
      lastResult: { error: resolved.reason || 'empty' },
    });
    return null;
  }
  // Persist resolved sessions root if the stored handle was a parent.
  if (resolved.handle !== dirHandle) {
    await saveCodexDirHandle(resolved.handle);
  }
  const entries = await collectJsonlFromDir(resolved.handle);
  const rollouts = entries.filter((e) => /^rollout-/i.test(e.name));
  const use = rollouts.length ? rollouts : entries;
  if (!use.length) {
    if (!quiet) status(tr('codexDirEmpty'));
    await saveCodexSource({
      permission: 'granted',
      needsReauth: false,
      lastSyncAt: Date.now(),
      lastResult: { addedSessions: 0, updatedSessions: 0, scannedFiles: 0 },
    });
    return null;
  }
  return importCodexFiles(
    use.map((entry) => wrapJsonlDirEntry(entry)),
    { quiet },
  );
}

async function importCodexDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  if (!quiet) status(tr('loading'));
  try {
    if (codexDirName && isLikelyDocumentsFolder(codexDirName)) {
      await clearCodexDirHandle();
      // Stale Documents path — clear only. Hero「更新」must not force a chooser.
      if (!forcePick && quiet) return;
    }
    let handle = forcePick ? null : await loadCodexDirHandle();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearCodexDirHandle();
      handle = null;
    }
    if (handle && !(await ensureCodexDirPermission(handle, { interactive: !quiet }))) {
      if (quiet) {
        paintCodexReauthBanner();
        return;
      }
      // Linked folder still present but permission/gesture failed — picker would
      // throw NotAllowedError and show the storage「操作失败」copy. Ask re-auth.
      if (!forcePick) {
        statusLocalReauth('Codex', 'chatgpt');
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      // Hero「更新」: linked folder only — never open a chooser (Cursor/OpenCode pattern).
      // Web ChatGPT sync still runs via syncSourceById({ withWeb }) after this returns.
      if (!forcePick) {
        statusLocalReauth('Codex', 'chatgpt');
        return;
      }
      handle = await pickCodexDirectory();
      if (!handle) return;
    }
    await importCodexFromDirectory(handle, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    await saveCodexSource({
      lastResult: { error: String(err?.message || 'failed') },
    }).catch(() => {});
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'Codex' }));
  }
}

function jsonlFileKey(file) {
  return String(file?.fileKey || file?.sessionId || file?.name || '')
    .trim()
    .toLowerCase();
}

/**
 * Wrap <input type=file webkitdirectory> FileList so parsers see relative paths
 * (webkitRelativePath), not just basenames.
 * @param {ArrayLike<File>|File[]} files
 */
function wrapPickedJsonlFiles(files) {
  return Array.from(files || []).map((f) => {
    const rel = String(f?.webkitRelativePath || f?.path || f?.name || '').replace(/\\/g, '/');
    const name = rel || String(f?.name || 'session.jsonl');
    if (!f) return { name, text: '' };
    if (typeof File !== 'undefined' && f instanceof File) {
      return {
        name,
        size: f.size,
        lastModified: f.lastModified,
        webkitRelativePath: f.webkitRelativePath || '',
        async text() {
          return f.text();
        },
        async arrayBuffer() {
          return f.arrayBuffer();
        },
        async readText() {
          return f.text();
        },
      };
    }
    return { ...f, name: f.name || name };
  });
}

/** Mark a jsonl product connected after a successful one-shot folder/file pick (no durable handle). */
async function markJsonlSourceLinkedFromPick(type, displayName) {
  const adapter = getSourceAdapter(type);
  if (!adapter) return;
  const name = String(displayName || adapter.pathHintDisplay || type).trim() || type;
  const nameKey =
    type === 'codex'
      ? 'lookon_codex_dir_name'
      : type === 'workbuddy'
        ? 'lookon_wb_dir_name'
        : type === 'dsh'
          ? 'lookon_dsh_dir_name'
          : type === 'minimax'
            ? 'lookon_mm_dir_name'
            : type === 'claude'
              ? 'lookon_claude_dir_name'
              : type === 'qwen'
                ? 'lookon_qwen_dir_name'
                : type === 'codebuddy'
                  ? 'lookon_codebuddy_dir_name'
                  : '';
  if (type === 'codex') codexDirName = name;
  else if (type === 'workbuddy') wbDirName = name;
  else if (type === 'dsh') dshDirName = name;
  else if (type === 'minimax') mmDirName = name;
  else if (type === 'claude') claudeDirName = name;
  else if (type === 'qwen') qwenDirName = name;
  else if (type === 'codebuddy') codebuddyDirName = name;
  if (nameKey) await chrome.storage.local.set({ [nameKey]: name }).catch(() => {});
  await ensureBuiltinSourceRecord(type, {
    displayName: name,
    rootPath: adapter.pathHintDisplay || name,
    status: 'connected',
    needsReauth: false,
    permission: 'granted',
    error: null,
    lastSyncAt: Date.now(),
  }).catch(() => {});
  if (type === 'codex') {
    await saveCodexSource({
      permission: 'granted',
      needsReauth: false,
      displayName: name,
      lastSyncAt: Date.now(),
    }).catch(() => {});
  }
  const fam = familyForSourceType(type) || type;
  await markAgentVisited(fam).catch(() => {});
  finishConnectGuideSuccess(type);
  paintSourcesCenter();
}

/** Paste-target path for local jsonl products (address-bar friendly). */
function pathHintForJsonlType(type) {
  const fromAdapter = String(getSourceAdapter(type)?.pathHint || '').trim();
  if (fromAdapter) return fromAdapter;
  if (type === 'codex') return codexSessionsPathHint();
  if (type === 'workbuddy') return wbProjectsPathHint();
  if (type === 'codebuddy') return codebuddyProjectsPathHint();
  if (type === 'dsh') return dshSessionsPathHint();
  if (type === 'minimax') return mmSessionsPathHint();
  if (type === 'claude') return claudeProjectsPathHint();
  if (type === 'qwen') return qwenProjectsPathHint();
  return '';
}

/**
 * Start clipboard write without awaiting — awaiting burns the click gesture
 * needed for showDirectoryPicker / <input type=file>.
 * @param {string} path
 * @returns {boolean} true if write was started
 */
function queueCopyPathHint(path) {
  const p = String(path || '').trim();
  if (!p) return false;
  try {
    void navigator.clipboard.writeText(p);
    return true;
  } catch {
    return false;
  }
}

/** Compat alias — older cached panels still call voidCopyPathHint. */
const voidCopyPathHint = queueCopyPathHint;


/** Status tip after compat picker opens (path ideally already on clipboard). */
function jsonlCompatOpenedTip(type, { copied = false, path = '' } = {}) {
  const p = String(path || pathHintForJsonlType(type) || '').trim();
  if (type === 'codex') {
    return copied
      ? fillTpl(
          trOr(
            'codexDirCompatCopied',
            '已复制 {path} — 选择器地址栏 Ctrl+V 回车，选中 sessions 本身（避免「含有系统文件」）',
          ),
          { path: p || '%USERPROFILE%\\.codex\\sessions' },
        )
      : trOr(
          'codexDirCompatOpened',
          '兼容模式已打开：粘贴 %USERPROFILE%\\.codex\\sessions → 回车进入 → 选中 sessions 目录本身（避免「含有系统文件」）',
        );
  }
  if (type === 'workbuddy') {
    return copied
      ? fillTpl(
          trOr(
            'wbDirCompatCopied',
            '已复制 {path} — 选择器地址栏 Ctrl+V 回车，选中 projects 本身（不要点进 c-Users-… 子目录）',
          ),
          { path: p || '%USERPROFILE%\\.workbuddy\\projects' },
        )
      : trOr(
          'wbDirCompatOpened',
          '兼容模式已打开：粘贴 %USERPROFILE%\\.workbuddy\\projects → 回车进入 → 选中 projects 文件夹本身（不要点进 c-Users-… 子目录）',
        );
  }
  if (type === 'codebuddy') {
    return copied
      ? fillTpl(
          trOr(
            'codebuddyDirCompatCopied',
            '已复制 {path} — 选择器地址栏 Ctrl+V 回车，选中 projects（不要选 AppData\\CodeBuddy CN）',
          ),
          { path: p || '%USERPROFILE%\\.codebuddy\\projects' },
        )
      : trOr(
          'codebuddyDirCompatOpened',
          '兼容模式已打开：粘贴 %USERPROFILE%\\.codebuddy\\projects → 回车进入 → 选中 projects（不要选 AppData\\CodeBuddy CN）',
        );
  }
  if (copied && p) {
    return fillTpl(
      trOr('dirPickCompatCopied', '已复制 {path} — 选择器地址栏 Ctrl+V 回车，选中目标目录本身'),
      { path: p },
    );
  }
  return trOr('dirPickCompatOpened', '兼容模式已打开：粘贴路径 → 回车进入 → 选中目标目录本身');
}

/**
 * Show「已复制路径 → 地址栏粘贴」next to Sync Now / manage summary.
 * #savedManageStatus sits below「添加 AI」and is easy to miss after Sync Now.
 */
function flashCompatPasteHint({ sourceId = '', tip = '', copied = false } = {}) {
  const text = String(tip || '').trim();
  if (!text) return;
  status(text, { force: true });
  tipConnectGuideIfOpen(text);
  const summary = document.getElementById('savedSourcesSummary');
  if (summary && isManageOpen()) {
    summary.textContent = text;
    summary.classList.add('is-paste-hint');
    window.clearTimeout(flashCompatPasteHint._summaryT);
    flashCompatPasteHint._summaryT = window.setTimeout(() => {
      summary.classList.remove('is-paste-hint');
    }, 8000);
  }
  const id = String(sourceId || '').trim();
  if (!id) return;
  const fact = document.querySelector(
    `#savedSourcesList [data-source-id="${CSS.escape(id)}"]`,
  );
  if (!fact) return;
  const progress = fact.querySelector('.saved-agent-fact-progress');
  if (progress) {
    progress.textContent = text;
    progress.classList.add('is-paste-hint');
  }
  const syncBtn = fact.querySelector('[data-source-act-inline="sync"]');
  if (syncBtn && copied) {
    const prev = syncBtn.textContent;
    syncBtn.textContent = trOr('syncNowPathCopiedBtn', '已复制 · 去粘贴');
    syncBtn.classList.add('is-copied');
    window.clearTimeout(flashCompatPasteHint._btnT);
    flashCompatPasteHint._btnT = window.setTimeout(() => {
      if (!syncBtn.isConnected) return;
      syncBtn.textContent = prev || tr('sourcesSyncNow') || '立即同步';
      syncBtn.classList.remove('is-copied');
    }, 5000);
  }
}

/**
 * Windows Chromium may refuse showDirectoryPicker with「含有系统文件」.
 * Fall back to classic webkitdirectory input (same gesture / activation).
 * Copies the product path first (no await) so the user can Ctrl+V immediately.
 * @param {string} type
 * @param {{ sourceId?: string }} [opts]
 * @returns {boolean} true if compat picker was opened
 */
function openJsonlDirectoryCompatPicker(type, { sourceId = '' } = {}) {
  const path = pathHintForJsonlType(type);
  // Must run before input.click() — do not await clipboard.
  const copied = path ? queueCopyPathHint(path) : false;
  const opened = tryOpenManualImportPicker(type, { directory: true });
  if (opened) {
    const tip = jsonlCompatOpenedTip(type, { copied, path });
    const id = sourceId || findSourceByType(memorySources, type)?.id || '';
    flashCompatPasteHint({ sourceId: id, tip, copied });
  }
  return opened;
}

async function loadJsonlFpMap(bucket) {
  if (!bucket) return {};
  try {
    const data = await chrome.storage.local.get(JSONL_FP_KEY);
    const all = data?.[JSONL_FP_KEY];
    const map = all && typeof all === 'object' ? all[bucket] : null;
    return map && typeof map === 'object' ? { ...map } : {};
  } catch {
    return {};
  }
}

async function saveJsonlFpMap(bucket, map) {
  if (!bucket) return;
  try {
    const data = await chrome.storage.local.get(JSONL_FP_KEY);
    const all = { ...(data?.[JSONL_FP_KEY] || {}), [bucket]: map };
    await chrome.storage.local.set({ [JSONL_FP_KEY]: all });
  } catch {
    /* ignore */
  }
}

/** Platforms written by a local jsonl stamp bucket (agent source, not web). */
function platformsForStampKey(stampKey) {
  if (stampKey === AUTO_LOCAL_JSONL_AT_KEY) return ['codex'];
  if (stampKey === AUTO_WB_JSONL_AT_KEY) return ['workbuddy'];
  if (stampKey === AUTO_DSH_JSONL_AT_KEY) return ['dsh'];
  if (stampKey === AUTO_MM_JSONL_AT_KEY) return ['minimax'];
  if (stampKey === AUTO_CLAUDE_JSONL_AT_KEY) return ['claude'];
  if (stampKey === AUTO_QWEN_JSONL_AT_KEY) return ['qwen'];
  if (stampKey === AUTO_CURSOR_JSONL_AT_KEY) return ['cursor'];
  if (stampKey === AUTO_OPENCODE_JSONL_AT_KEY) return ['opencode'];
  if (stampKey === AUTO_ORCA_JSONL_AT_KEY) return ['orca'];
  if (stampKey === AUTO_CODEBUDDY_JSONL_AT_KEY) return ['codebuddy'];
  if (stampKey === AUTO_MARVIS_JSONL_AT_KEY) return ['marvis'];
  const customPlats = platformsForCustomStampKey(stampKey, customSchemes);
  if (customPlats?.length) return customPlats;
  return null;
}

/** Count local (non-web) rows for this stamp's platform. */
function countLocalSessionsForStamp(stampKey) {
  const plats = platformsForStampKey(stampKey);
  if (!plats) return Number.POSITIVE_INFINITY;
  let n = 0;
  for (const c of conversations || []) {
    if (c?.source === 'web') continue;
    if (plats.includes(c?.platform)) n += 1;
  }
  return n;
}

/** True when the session library already has local rows for this stamp's platform. */
function libraryHasLocalSessionsForStamp(stampKey) {
  const plats = platformsForStampKey(stampKey);
  if (!plats) return true;
  return countLocalSessionsForStamp(stampKey) > 0;
}

async function clearJsonlFpMaps() {
  try {
    // Wipe fingerprints AND sync stamps — otherwise「清空会话记忆」leaves stamps and the
    // next sync seeds fps from mtime≤stamp and skips every local jsonl (0 sessions).
    await chrome.storage.local.remove([
      JSONL_FP_KEY,
      AUTO_LOCAL_JSONL_AT_KEY,
      AUTO_WB_JSONL_AT_KEY,
      AUTO_DSH_JSONL_AT_KEY,
      AUTO_MM_JSONL_AT_KEY,
      AUTO_CLAUDE_JSONL_AT_KEY,
      AUTO_QWEN_JSONL_AT_KEY,
      AUTO_CURSOR_JSONL_AT_KEY,
      AUTO_CODEBUDDY_JSONL_AT_KEY,
      AUTO_MARVIS_JSONL_AT_KEY,
      AUTO_OPENCODE_JSONL_AT_KEY,
      AUTO_ORCA_JSONL_AT_KEY,
    ]);
  } catch {
    /* ignore */
  }
}

/** Bump when jsonl parsers change shape so unchanged files re-import. */
const JSONL_PARSE_REV = JSONL_PARSER_VERSION;

async function resolveJsonlFingerprint(file) {
  return resolveJsonlFileFingerprint(file, JSONL_PARSE_REV);
}

/** Wrap a directory entry so sync can skip unchanged files via size+mtime. */
function wrapJsonlDirEntry(entry, extra = {}) {
  let cached = null;
  const ensureFile = async () => {
    if (!cached) cached = await entry.handle.getFile();
    return cached;
  };
  return {
    name: entry.name,
    fileKey: entry.path || entry.name,
    sessionId: entry.sessionId || extra.sessionId || '',
    assignmentText: entry.assignmentText || extra.assignmentText || '',
    ...extra,
    async meta() {
      const file = await ensureFile();
      return { size: file.size, lastModified: file.lastModified };
    },
    async readText() {
      const file = await ensureFile();
      return readSessionFileText(file, entry.name);
    },
  };
}

/**
 * Parse session jsonl in the panel, then upsert compact messages.
 * Sending raw rollout text via sendMessage fails on large files (10–40MB+).
 * Unchanged files (same size+mtime as last successful import) are skipped.
 * @param {object[]} fileList
 * @param {{ quiet?: boolean, buildPayloads: Function, stampKey?: string }} opts
 */
async function importAgentJsonlFiles(
  fileList,
  { quiet = false, buildPayloads, stampKey, platformOverride = '', _rescanOnce = false } = {},
) {
  const files = [...(fileList || [])];
  const emptyResult = {
    sessions: 0,
    added: 0,
    updated: 0,
    failedFiles: 0,
    scannedFiles: files.length,
    skippedUnchanged: 0,
  };
  if (!files.length) return emptyResult;
  if (importBusy) {
    // Quiet probes defer; explicit Sync Now waits so the click is not a silent no-op.
    if (quiet) return emptyResult;
    const idle = await waitForImportIdle();
    if (!idle || importBusy) {
      status(tr('loading'), { force: true });
      return emptyResult;
    }
  }
  if (typeof buildPayloads !== 'function') {
    if (!quiet) status(tr('failed'), { force: true });
    return emptyResult;
  }
  if (!quiet) await releaseMemoryClearHold();
  else if (await isMemoryClearHoldActive()) return emptyResult;
  const bucket = stampKey || 'default';
  const fpMap = await loadJsonlFpMap(bucket);
  const hasLocalSessions = libraryHasLocalSessionsForStamp(stampKey);
  // Exact fingerprint hits are enough for incremental sync. Do not seed-skip from
  // stamp alone: an interrupted first sync would permanently hide unread jsonl
  // while a single local row keeps hasLocalSessions true.
  const todo = [];
  const seenKeys = new Set();
  const seededFp = { ...fpMap };
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const key = jsonlFileKey(file) || `anon-${i}`;
    seenKeys.add(key);
    const fp = await resolveJsonlFingerprint(file);
    // Exact fp hit: skip only when library still has local sessions for this source.
    if (key && fp && fpMap[key] === fp && hasLocalSessions) continue;
    todo.push({ file, key, fp });
  }
  if (!todo.length) {
    // Fingerprints claim up-to-date but library is empty (e.g. cleared memory while
    // fps lingered) → wipe fps and re-import once. Do NOT use a "files >> sessions"
    // heuristic: many jsonl on disk are empty/noise, so that check re-imported the
    // whole tree on every Sync Now and looked like data was accumulating.
    if (!_rescanOnce && files.length && !hasLocalSessions) {
      await saveJsonlFpMap(bucket, {});
      if (stampKey) {
        try {
          await chrome.storage.local.remove(stampKey);
        } catch {
          /* ignore */
        }
      }
      return importAgentJsonlFiles(fileList, {
        quiet,
        buildPayloads,
        stampKey,
        platformOverride,
        _rescanOnce: true,
      });
    }
    const now = Date.now();
    if (stampKey) {
      try {
        await chrome.storage.local.set({ [stampKey]: now });
      } catch {
        /* ignore */
      }
    }
    const pruned = {};
    for (const key of seenKeys) {
      if (seededFp[key] || fpMap[key]) pruned[key] = seededFp[key] || fpMap[key];
    }
    await saveJsonlFpMap(bucket, pruned);
    await markSourceSyncedFromStamp(stampKey, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: 0,
        updatedSessions: 0,
        scannedFiles: files.length,
      },
    });
    return { ...emptyResult, skippedUnchanged: files.length };
  }

  viewMode = 'memory';
  if (!quiet) closeManage();
  importBusy = true;
  // Quiet / Gemini-wait background sync must not steal the progress chip.
  if (!quiet) {
    importChipHidden = false;
    setImportChip({
      text: fillTpl(tr('importRunning'), { i: 0, n: todo.length }),
      ratio: 0,
      forceShow: true,
    });
  }
  paintLabels();
  let filesDone = 0;
  let sessions = 0;
  let createdSessions = 0;
  let updatedSessions = 0;
  let added = 0;
  let updated = 0;
  let failedFiles = 0;
  const nextFp = { ...seededFp };
  const MSG_CAP = 120_000;
  try {
    for (let i = 0; i < todo.length; i++) {
      const { file, key, fp } = todo[i];
      const name = file.name || file.handle?.name || `session-${i}.jsonl`;
      if (!quiet) {
        setImportChip({
          text: fillTpl(tr('importRunning'), { i: i + 1, n: todo.length }),
          ratio: (i + 1) / todo.length,
        });
      }
      let text = '';
      try {
        if (typeof file.readText === 'function') text = await file.readText();
        else if (file instanceof Blob || typeof file.arrayBuffer === 'function') {
          text = await readSessionFileText(file, name);
        } else {
          text = typeof file.text === 'function' ? await file.text() : String(file.text || '');
        }
      } catch {
        failedFiles += 1;
        continue;
      }
      if (!text.trim()) {
        failedFiles += 1;
        continue;
      }
      let built;
      try {
        built = buildPayloads([
          {
            name,
            text,
            sessionId: file.sessionId || '',
            assignmentText: file.assignmentText || '',
          },
        ]);
      } catch {
        failedFiles += 1;
        text = '';
        continue;
      }
      text = '';
      filesDone += 1;
      let fileOk = true;
      for (const payload of built.payloads || []) {
        const messages = (payload.messages || []).map((m) => ({
          ...m,
          content:
            String(m.content || '').length > MSG_CAP
              ? `${String(m.content).slice(0, MSG_CAP)}\n…`
              : m.content,
        }));
        try {
          const out = await request('memoryUpsert', {
            conversation: payload.conversation,
            messages,
            // Replace full thread so parser dedupe/coalesce drops orphaned dups.
            // Same externalId → update in place (not a second conversation).
            replaceMessages: true,
          });
          sessions += 1;
          if (out.created) createdSessions += 1;
          else updatedSessions += 1;
          // replaceMessages clears then re-adds — out.added is not "new forever growth".
          added += out.added || 0;
          updated += out.updated || 0;
        } catch {
          failedFiles += 1;
          fileOk = false;
        }
      }
      if (fileOk && key && fp) nextFp[key] = fp;
      if (filesDone % 10 === 0 || i === todo.length - 1) {
        await refresh({ soft: true }).catch(() => {});
      } else {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    const pruned = {};
    for (const key of seenKeys) {
      if (nextFp[key]) pruned[key] = nextFp[key];
    }
    await saveJsonlFpMap(bucket, pruned);
    await refresh({ soft: true });
    if (!quiet) {
      const summary = fillTpl(tr('importDoneShort'), {
        sessions,
        added: createdSessions,
      });
      setImportChip({ text: summary, ratio: 1, done: true, forceShow: true });
    }
    const now = Date.now();
    if (stampKey) {
      try {
        await chrome.storage.local.set({ [stampKey]: now });
      } catch {
        /* ignore */
      }
    }
    await markSourceSyncedFromStamp(stampKey, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: createdSessions,
        updatedSessions,
        scannedFiles: files.length,
        failedFiles,
      },
    });
    return {
      sessions,
      added: createdSessions,
      updated: updatedSessions,
      failedFiles,
      scannedFiles: files.length,
      skippedUnchanged: files.length - todo.length,
      messageAdded: added,
      messageUpdated: updated,
    };
  } catch (err) {
    await markSourceSyncedFromStamp(stampKey, {
      lastResult: { error: String(err?.message || 'failed') },
      status: 'error',
      error: String(err?.message || 'failed'),
    }).catch(() => {});
    if (!quiet) {
      const msg = syncErrorStatus(err);
      status(msg);
      setImportChip({
        text: msg,
        done: true,
        forceShow: true,
      });
    }
    return { ...emptyResult, failedFiles: files.length };
  } finally {
    importBusy = false;
    paintLabels();
  }
}

async function markSourceSyncedFromStamp(stampKey, patch = {}) {
  if (!stampKey) return;
  const type =
    stampKey === AUTO_LOCAL_JSONL_AT_KEY
      ? 'codex'
      : stampKey === AUTO_WB_JSONL_AT_KEY
        ? 'workbuddy'
        : stampKey === AUTO_DSH_JSONL_AT_KEY
          ? 'dsh'
          : stampKey === AUTO_MM_JSONL_AT_KEY
            ? 'minimax'
            : stampKey === AUTO_CLAUDE_JSONL_AT_KEY
              ? 'claude'
              : stampKey === AUTO_QWEN_JSONL_AT_KEY
                ? 'qwen'
                : stampKey === AUTO_CURSOR_JSONL_AT_KEY
                  ? 'cursor'
                : stampKey === AUTO_OPENCODE_JSONL_AT_KEY
                  ? 'opencode'
                  : stampKey === AUTO_ORCA_JSONL_AT_KEY
                    ? 'orca'
                  : stampKey === AUTO_CODEBUDDY_JSONL_AT_KEY
                    ? 'codebuddy'
                    : stampKey === AUTO_MARVIS_JSONL_AT_KEY
                      ? 'marvis'
                        : stampKey.startsWith('lookon_memory_auto_custom_')
                          ? 'custom'
                          : '';
  if (type === 'codex') {
    await saveCodexSource({
      permission: 'granted',
      needsReauth: false,
      ...patch,
      lastSyncAt: patch.lastSyncAt || Date.now(),
    });
    return;
  }
  if (type === 'custom' || stampKey.startsWith('lookon_memory_auto_source-')) {
    const target = memorySources.find(
      (s) => s.type === 'custom' && customStampKey(s.id) === stampKey,
    );
    if (target) {
      memorySources = await patchMemorySource(target.id, {
        status: patch.status || (patch.error ? 'error' : 'connected'),
        lastSyncAt: patch.lastSyncAt || Date.now(),
        lastResult: patch.lastResult || null,
        error: patch.error || null,
        needsReauth: false,
      });
      paintSourcesCenter();
    }
    return;
  }
  if (!type) return;
  const adapter = getSourceAdapter(type);
  const existing = findSourceByType(memorySources, type);
  // Keep linked folder name for every builtin — previously only WB/DSH/MiniMax
  // were mapped, so Claude/Qwen/Cursor/CodeBuddy sync wiped displayName and
  // flipped status to disconnected right after a successful import.
  const dirName =
    type === 'workbuddy'
      ? wbDirName
      : type === 'dsh'
        ? dshDirName
        : type === 'minimax'
          ? mmDirName
          : type === 'claude'
            ? claudeDirName
            : type === 'qwen'
              ? qwenDirName
              : type === 'cursor'
                ? cursorDirName
              : type === 'codebuddy'
                ? codebuddyDirName
                : type === 'marvis'
                  ? marvisDirName
                  : type === 'opencode'
                    ? opencodeDirName
                    : type === 'orca'
                      ? orcaDirName
                    : '';
  const linkedName = dirName || existing?.displayName || '';
  await ensureBuiltinSourceRecord(type, {
    displayName: linkedName,
    rootPath: adapter?.pathHintDisplay || linkedName || existing?.rootPath || '',
    status: patch.status || (patch.error ? 'error' : linkedName ? 'connected' : 'disconnected'),
    lastSyncAt: patch.lastSyncAt || Date.now(),
    lastResult: patch.lastResult || null,
    error: patch.error || null,
    needsReauth: false,
  });
  paintSourcesCenter();
}

async function importCodexFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonCodexImport;
  if (!parseApi?.buildCodexImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  return importAgentJsonlFiles(fileList, {
    quiet,
    buildPayloads: (files) => parseApi.buildCodexImportPayloads(files),
    stampKey: AUTO_LOCAL_JSONL_AT_KEY,
  });
}

async function importWorkbuddyFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonWorkbuddyImport;
  if (!parseApi?.buildWorkbuddyImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  return importAgentJsonlFiles(fileList, {
    quiet,
    buildPayloads: (files) => parseApi.buildWorkbuddyImportPayloads(files),
    stampKey: AUTO_WB_JSONL_AT_KEY,
  });
}

async function importDshFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonDshImport;
  if (!parseApi?.buildDshImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  return importAgentJsonlFiles(fileList, {
    quiet,
    buildPayloads: (files) => parseApi.buildDshImportPayloads(files),
    stampKey: AUTO_DSH_JSONL_AT_KEY,
  });
}

async function importMinimaxFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonMinimaxImport;
  if (!parseApi?.buildMinimaxImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  return importAgentJsonlFiles(fileList, {
    quiet,
    buildPayloads: (files) => parseApi.buildMinimaxImportPayloads(files),
    stampKey: AUTO_MM_JSONL_AT_KEY,
  });
}

async function markMarvisLinked(displayName) {
  const name = String(displayName || marvisDirName || 'data.db').trim() || 'data.db';
  marvisDirName = name;
  await chrome.storage.local.set({ lookon_marvis_dir_name: name }).catch(() => {});
  await ensureBuiltinSourceRecord('marvis', {
    displayName: name,
    rootPath: SOURCE_ADAPTERS.marvis.pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    permission: 'granted',
    error: null,
    lastSyncAt: Date.now(),
  }).catch(() => {});
  await markAgentVisited('marvis').catch(() => {});
  finishConnectGuideSuccess('marvis');
  paintSourcesCenter();
}

/** @param {File|Blob|{ getFile?: Function, name?: string }} entry */
async function asMarvisBlob(entry) {
  if (!entry) return null;
  if (entry._blob) return entry._blob;
  if (typeof entry.getFile === 'function') {
    try {
      return await entry.getFile();
    } catch {
      return null;
    }
  }
  if (typeof entry.arrayBuffer === 'function') return entry;
  if (typeof Blob !== 'undefined' && entry instanceof Blob) return entry;
  return null;
}

/**
 * Resolve product DB files via unified SqliteSourceResolver (pairs WAL/SHM by basename).
 * Folder picks (webkitdirectory) are filtered and path-scored for forced auto-match.
 * @param {'cursor'|'marvis'|'opencode'|'orca'} product
 * @param {ArrayLike} files
 */
function resolveProductDbSource(product, files) {
  const list = Array.from(files || []);
  const filtered = filterFilesForSqliteProduct(product, list);
  return resolveSqliteSource({
    product,
    files: filtered.length ? filtered : list,
  });
}

/** When a whole folder is picked, only keep known transcript jsonl paths. */
function filterProductJsonlFiles(product, files) {
  const list = Array.from(files || []);
  const fromFolder = list.some((f) => f?.webkitRelativePath || f?.path);
  // Codex/DSH use .jsonl.zst|.zstd — plain /\.jsonl$/ would drop every rollout.
  if (!fromFolder) {
    return list.filter((f) => isSessionJsonlName(String(f?.name || '')));
  }
  const prod = String(product || '').toLowerCase();
  return list.filter((f) => {
    const p = filePathLabel(f);
    if (!isSessionJsonlName(p)) return false;
    if (prod === 'cursor') {
      return /agent-transcripts/i.test(p) || /\/transcripts\//i.test(p);
    }
    if (prod === 'marvis') {
      return /marvis[_-]?qa/i.test(p) || /\/database\//i.test(p);
    }
    if (prod === 'codex') {
      const base = String(f?.name || p.split('/').pop() || '');
      return isRolloutJsonl(base);
    }
    return true;
  });
}

/**
 * Upsert one DB payload with open-time consistency / cover metadata.
 * @param {object} payload
 * @param {{ consistency: string, databasePath: string }} meta
 */
async function upsertDbPayload(payload, meta) {
  const enriched = applyOpenConsistency(payload, {
    consistency: meta.consistency,
    databasePath: meta.databasePath,
    parserVersion: DB_PARSER_VERSION,
  });
  if (enriched.consistency === 'changed-during-read') {
    return { skippedCover: true, created: false };
  }
  return request('memoryUpsert', {
    conversation: enriched.conversation,
    messages: enriched.messages,
    replaceMessages: true,
  });
}

/**
 * Import Marvis SQLite via wa-sqlite Blob VFS (page reads; >1GB OK).
 * Pass wal/shm from the same database folder when available.
 */
async function importMarvisDbBundle(bundle, { quiet = false } = {}) {
  const parseApi = globalThis.LookonMarvisImport;
  if (!parseApi?.payloadsFromPairs || !parseApi?.pickAnswer) {
    if (!quiet) status(tr('failed'));
    return { sessions: 0 };
  }
  const mainFile = await asMarvisBlob(bundle?.main);
  if (!mainFile) {
    if (!quiet) status(tr('marvisDirEmpty') || tr('failed'));
    return { sessions: 0, failedFiles: 1 };
  }
  const walFile = await asMarvisBlob(bundle?.wal);
  const shmFile = await asMarvisBlob(bundle?.shm);
  const name = String(bundle?.fileName || mainFile.name || 'data.db');
  const size = Number(mainFile.size) || 0;
  const walSize = Number(walFile?.size) || 0;
  const mb = Math.round(size / (1024 * 1024));
  const hasWal = walSize > 0;

  const fpCheck = await checkDbBundleUnchanged({
    product: 'marvis',
    main: mainFile,
    wal: walFile,
    shm: shmFile,
    parserVersion: DB_PARSER_VERSION,
  });
  if (fpCheck.skipped) {
    const now = Date.now();
    await markSourceSyncedFromStamp(AUTO_MARVIS_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: 0,
        updatedSessions: 0,
        scannedFiles: 1,
        skippedUnchanged: 1,
        hasWal,
        consistency: hasWal ? 'paired' : 'main-only',
      },
    });
    if (!quiet) {
      status(tr('importDoneShort') || '已同步', { force: true });
    }
    return { sessions: 0, added: 0, updated: 0, scannedFiles: 1, skippedUnchanged: 1, hasWal };
  }

  if (!quiet) {
    status(
      fillTpl(
        tr(hasWal ? 'marvisDbReadingWal' : 'marvisDbReading') ||
          (hasWal
            ? '正在按页读取 Marvis database（data.db ≈ {mb} MB + WAL）…'
            : '正在按页读取 Marvis data.db（约 {mb} MB）…'),
        { mb: String(mb || '?') },
      ),
      { force: true },
    );
    if (!hasWal && size > 200 * 1024 * 1024) {
      // Soft hint only — still import; latest WAL messages may be missing.
      status(
        tr('marvisDbNoWalHint') ||
          '未找到 data.db-wal：最新未落盘消息可能缺失。建议复制整个 database 文件夹后再导入。',
        { force: true },
      );
    }
  }
  if (importBusy) {
    if (quiet) return { sessions: 0 };
    const idle = await waitForImportIdle();
    if (!idle || importBusy) {
      status(tr('loading'), { force: true });
      return { sessions: 0 };
    }
  }
  if (!quiet) await releaseMemoryClearHold();
  else if (await isMemoryClearHoldActive()) return { sessions: 0 };

  importBusy = true;
  importChipHidden = false;
  setImportChip({
    text: fillTpl(tr('marvisDbReading') || '正在读取 Marvis data.db（约 {mb} MB）…', {
      mb: String(mb || '?'),
    }),
    ratio: 0.05,
    forceShow: true,
  });
  let createdSessions = 0;
  let updatedSessions = 0;
  let sessions = 0;
  let opened = null;
  try {
    opened = await openMarvisDbFromBlobs({
      main: mainFile,
      wal: walFile,
      shm: shmFile,
      fileName: name,
    });
    const openConsistency = opened.consistency || (opened.openedWithWal ? 'paired' : hasWal ? 'wal-fallback' : 'main-only');
    setImportChip({
      text: fillTpl(tr('marvisDbParsing') || '正在解析 Marvis 会话…', {}),
      ratio: 0.2,
    });
    const MSG_CAP = 120_000;
    viewMode = 'memory';
    if (!quiet) closeManage();
    let seen = 0;
    for await (const payload of iterateMarvisPayloads(opened.sqlite3, opened.db, {
      pickAnswer: parseApi.pickAnswer,
      questionText: parseApi.questionText,
      payloadsFromPairs: parseApi.payloadsFromPairs,
      onProgress: (i, n) => {
        setImportChip({
          text: fillTpl(tr('importRunning'), { i, n }),
          ratio: 0.2 + (0.7 * i) / Math.max(1, n),
        });
      },
    })) {
      seen += 1;
      const messages = (payload.messages || []).map((m) => ({
        ...m,
        content:
          String(m.content || '').length > MSG_CAP
            ? `${String(m.content).slice(0, MSG_CAP)}\n…`
            : m.content,
      }));
      try {
        const out = await upsertDbPayload(
          { conversation: payload.conversation, messages },
          { consistency: openConsistency, databasePath: name },
        );
        if (out?.skippedCover) continue;
        sessions += 1;
        if (out.created) createdSessions += 1;
        else updatedSessions += 1;
      } catch {
        /* continue */
      }
      if (seen % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const now = Date.now();
    try {
      await chrome.storage.local.set({ [AUTO_MARVIS_JSONL_AT_KEY]: now });
    } catch {
      /* ignore */
    }
    await saveDbFingerprint('marvis', fpCheck.current);
    await markMarvisLinked(name);
    await markSourceSyncedFromStamp(AUTO_MARVIS_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: createdSessions,
        updatedSessions: updatedSessions,
        scannedFiles: 1,
        hasWal: !!opened.openedWithWal,
        consistency: openConsistency,
        completeness: openConsistency === 'paired' ? 'full' : 'partial',
        fellBackMainOnly: !!opened.fellBackMainOnly,
      },
    });
    if (!quiet) {
      status(
        fillTpl(tr('importDoneShort') || '已同步 {sessions} 个会话', {
          sessions: String(sessions),
        }),
        { force: true },
      );
    }
    await refresh().catch(() => {});
    return {
      sessions,
      added: createdSessions,
      updated: updatedSessions,
      scannedFiles: 1,
      hasWal: !!opened.openedWithWal,
      consistency: openConsistency,
    };
  } catch (err) {
    if (!quiet) {
      const msg = String(err?.message || err || '');
      if (/wasm|WebAssembly|wa-sqlite|sqljs/i.test(msg)) {
        status(tr('marvisDbSqlFail') || '无法加载 SQLite 解析器', { force: true });
      } else if (/memory|array buffer|allocation|oom/i.test(msg)) {
        status(
          fillTpl(
            tr('marvisDbTooLarge') ||
              '读取失败（约 {mb} MB）。请确认已同时选中 data.db 与 data.db-wal，然后重试。',
            { mb: String(mb) },
          ),
          { force: true },
        );
      } else {
        status(syncErrorStatus(err, { product: 'Marvis' }), { force: true });
      }
    }
    return { sessions: 0, failedFiles: 1 };
  } finally {
    if (opened) await closeMarvisDb(opened.sqlite3, opened.db);
    importBusy = false;
    setImportChip({ text: '', ratio: 0 });
  }
}

/** @deprecated use importMarvisDbBundle — kept for single-file call sites */
async function importMarvisDbFile(file, { quiet = false } = {}) {
  return importMarvisDbBundle({ main: file, wal: null, shm: null }, { quiet });
}

async function importMarvisFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonMarvisImport;
  if (!parseApi?.buildMarvisImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  const files = [...(fileList || [])];
  if (!files.length) return { sessions: 0 };

  const jsonlFiles = filterProductJsonlFiles('marvis', files);
  const other = files.filter((f) => !/\.jsonl$/i.test(filePathLabel(f)));

  let totalSessions = 0;
  let added = 0;
  let updated = 0;
  const resolved = resolveProductDbSource('marvis', other);
  if (resolved.error === 'ambiguous_main' && !quiet) {
    status(tr('marvisDirEmpty') || '找到多个数据库，请只选择 data.db', { force: true });
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
  } else if (resolved.error === 'main_missing_for_sidecar' && !quiet) {
    status(
      tr('marvisDbNoWalHint') ||
        '只选了 WAL/SHM：请同时选中 data.db（或整个目录）。',
      { force: true },
    );
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
  } else if (resolved.mainFile) {
    const out = await importMarvisDbBundle(
      {
        main: resolved.mainFile,
        wal: resolved.walFile,
        shm: resolved.shmFile,
        fileName: resolved.mainFile.name || 'data.db',
      },
      { quiet },
    );
    totalSessions += out?.sessions || 0;
    added += out?.added || 0;
    updated += out?.updated || 0;
  }
  if (jsonlFiles.length) {
    const result = await importAgentJsonlFiles(jsonlFiles, {
      quiet,
      buildPayloads: (rows) => parseApi.buildMarvisImportPayloads(rows),
      stampKey: AUTO_MARVIS_JSONL_AT_KEY,
    });
    totalSessions += result?.sessions || 0;
    added += result?.added || 0;
    updated += result?.updated || 0;
    const touched =
      (result?.sessions || 0) +
        (result?.added || 0) +
        (result?.updated || 0) +
        (result?.skippedUnchanged || 0) >
      0;
    if (touched) await markMarvisLinked(marvisDirName || 'marvis_qa.jsonl');
  }
  if (!totalSessions && !resolved.mainFile && !jsonlFiles.length && !quiet) {
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
  }
  return { sessions: totalSessions, added, updated, scannedFiles: files.length };
}

async function loadAutoLocalJsonlPref() {
  try {
    const data = await chrome.storage.local.get([
      AUTO_LOCAL_JSONL_KEY,
      AUTO_WB_JSONL_KEY,
      AUTO_DSH_JSONL_KEY,
      AUTO_MM_JSONL_KEY,
      AUTO_CLAUDE_JSONL_KEY,
      AUTO_QWEN_JSONL_KEY,
      AUTO_CURSOR_JSONL_KEY,
      AUTO_CODEBUDDY_JSONL_KEY,
      AUTO_MARVIS_JSONL_KEY,
      AUTO_OPENCODE_JSONL_KEY,
      AUTO_ORCA_JSONL_KEY,
    ]);
    autoLocalJsonl = data?.[AUTO_LOCAL_JSONL_KEY] !== false;
    autoWbJsonl = data?.[AUTO_WB_JSONL_KEY] !== false;
    autoDshJsonl = data?.[AUTO_DSH_JSONL_KEY] !== false;
    autoMmJsonl = data?.[AUTO_MM_JSONL_KEY] !== false;
    autoClaudeJsonl = data?.[AUTO_CLAUDE_JSONL_KEY] !== false;
    autoQwenJsonl = data?.[AUTO_QWEN_JSONL_KEY] !== false;
    autoCursorJsonl = data?.[AUTO_CURSOR_JSONL_KEY] !== false;
    autoCodebuddyJsonl = data?.[AUTO_CODEBUDDY_JSONL_KEY] !== false;
    autoMarvisJsonl = data?.[AUTO_MARVIS_JSONL_KEY] !== false;
    autoOpencodeJsonl = data?.[AUTO_OPENCODE_JSONL_KEY] !== false;
    autoOrcaJsonl = data?.[AUTO_ORCA_JSONL_KEY] !== false;
    // Prefer per-source autoSync once memorySources is loaded.
    const codex = findSourceByType(memorySources, 'codex');
    const wb = findSourceByType(memorySources, 'workbuddy');
    const dsh = findSourceByType(memorySources, 'dsh');
    const mm = findSourceByType(memorySources, 'minimax');
    const claude = findSourceByType(memorySources, 'claude');
    const qwen = findSourceByType(memorySources, 'qwen');
    const cursor = findSourceByType(memorySources, 'cursor');
    const codebuddy = findSourceByType(memorySources, 'codebuddy');
    const marvis = findSourceByType(memorySources, 'marvis');
    const opencode = findSourceByType(memorySources, 'opencode');
    const orca = findSourceByType(memorySources, 'orca');
    if (codex) autoLocalJsonl = codex.autoSync !== false;
    if (wb) autoWbJsonl = wb.autoSync !== false;
    if (dsh) autoDshJsonl = dsh.autoSync !== false;
    if (mm) autoMmJsonl = mm.autoSync !== false;
    if (claude) autoClaudeJsonl = claude.autoSync !== false;
    if (qwen) autoQwenJsonl = qwen.autoSync !== false;
    if (cursor) autoCursorJsonl = cursor.autoSync !== false;
    if (codebuddy) autoCodebuddyJsonl = codebuddy.autoSync !== false;
    if (marvis) autoMarvisJsonl = marvis.autoSync !== false;
    if (opencode) autoOpencodeJsonl = opencode.autoSync !== false;
    if (orca) autoOrcaJsonl = orca.autoSync !== false;
  } catch {
    autoLocalJsonl = true;
    autoWbJsonl = true;
    autoDshJsonl = true;
    autoMmJsonl = true;
    autoClaudeJsonl = true;
    autoQwenJsonl = true;
    autoCursorJsonl = true;
    autoCodebuddyJsonl = true;
    autoMarvisJsonl = true;
  }
}

/** Silent rescan of authorized ChatGPT local jsonl folder into Lookon. */
async function maybeAutoSyncLocalJsonl() {
  if (!autoLocalJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_LOCAL_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_LOCAL_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  let handle = await loadCodexDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  // Quiet path must not prompt; surface reauth banner instead.
  if (!(await ensureCodexDirPermission(handle, { interactive: false }))) {
    paintCodexReauthBanner();
    return;
  }
  await importCodexDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}

function wbProjectsPathHint() {
  return '%USERPROFILE%\\.workbuddy\\projects';
}

async function copyWbProjectsPath() {
  const path = wbProjectsPathHint();
  try {
    await navigator.clipboard.writeText(path);
    status(tr('codexPathCopied'));
  } catch {
    status(path);
  }
}

function isLikelyWorkbuddyName(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  return n === 'projects' || n === 'project' || n === '.workbuddy' || n === 'workbuddy';
}

async function clearWbDirHandle() {
  try {
    const db = await openCodexHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').delete(WB_DIR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
  wbDirName = '';
  await chrome.storage.local.remove('lookon_wb_dir_name').catch(() => {});
  const src = findSourceByType(memorySources, 'workbuddy');
  if (src) {
    memorySources = await saveMemorySources(memorySources.filter((s) => s.id !== src.id));
  }
  paintLabels();
}

async function saveWbDirHandle(handle) {
  if (!handle || isLikelyDocumentsFolder(handle.name)) {
    throw Error('codexDirWrong');
  }
  const db = await openCodexHandleDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(handle, WB_DIR_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  wbDirName = handle?.name || '';
  await chrome.storage.local.set({ lookon_wb_dir_name: wbDirName }).catch(() => {});
  await ensureBuiltinSourceRecord('workbuddy', {
    displayName: wbDirName,
    rootPath: SOURCE_ADAPTERS.workbuddy.pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    error: null,
  });
  finishConnectGuideSuccess('workbuddy');
  paintLabels();
}

async function loadWbDirHandle() {
  try {
    const db = await openCodexHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readonly');
      const req = tx.objectStore('handles').get(WB_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

/** Prefer projects/ under .workbuddy; else recursive uuid.jsonl. */
async function collectWorkbuddyJsonlFromDir(dirHandle, out = [], depth = 0, pathPrefix = '') {
  if (!dirHandle || depth > 8 || out.length >= 2000) return out;
  if (depth === 0) {
    try {
      const projects = await dirHandle.getDirectoryHandle('projects');
      await collectWorkbuddyJsonlFromDir(
        projects,
        out,
        depth + 1,
        pathPrefix ? `${pathPrefix}/projects` : 'projects',
      );
      if (out.length) return out;
    } catch {
      /* no projects child */
    }
  }
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (out.length >= 2000) break;
    if (handle.kind === 'file' && /\.jsonl$/i.test(name) && !/\.zst$/i.test(name)) {
      if (/^(history|session_index)/i.test(name)) continue;
      const rel = pathPrefix ? `${pathPrefix}/${name}` : name;
      const sessionId =
        globalThis.LookonWorkbuddyImport?.sessionIdFromFileName?.(rel) ||
        globalThis.LookonWorkbuddyImport?.sessionIdFromFileName?.(name) ||
        '';
      out.push({
        name: rel,
        handle,
        path: rel,
        sessionId,
      });
    } else if (handle.kind === 'directory') {
      if (name === 'projects' && depth === 0) continue;
      if (name === 'tool-results' || name === 'blobs' || name === 'binaries') continue;
      subdirs.push([name, handle]);
    }
  }
  for (const [name, handle] of subdirs) {
    if (out.length >= 2000) break;
    await collectWorkbuddyJsonlFromDir(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
    );
  }
  return out;
}

/**
 * WorkBuddy on Windows: showDirectoryPicker often fails with
 * 「无法打开此文件夹，因为其中含有系统文件」. After that dialog, user-activation
 * is gone so a late webkitdirectory fallback cannot open. Prefer compat picker
 * first while the click gesture is still valid.
 */
function preferJsonlCompatDirectoryPicker() {
  try {
    return /Windows|Win32|Win64/i.test(String(navigator?.userAgent || ''));
  } catch {
    return false;
  }
}

async function pickWbDirectory() {
  // Windows: skip showDirectoryPicker entirely (system-files dialog + lost gesture).
  if (preferJsonlCompatDirectoryPicker() || typeof showDirectoryPicker !== 'function') {
    const manual = document.getElementById('savedSourcesManual');
    if (manual) manual.hidden = false;
    if (!openJsonlDirectoryCompatPicker('workbuddy')) {
      status(tr('codexStatusNeedAuth') || '请再点一次「选择文件夹」', { force: true });
    }
    return null;
  }
  // Non-Windows: keep durable FileSystemDirectoryHandle when FS Access works.
  status(tr('wbDirPasteHint') || tr('codexAutoLocateHint'));
  const opts = { id: WB_PICKER_ID, mode: 'read' };
  let handle;
  try {
    handle = await showDirectoryPicker(opts);
  } catch (err) {
    const msg = String(err?.message || '');
    const blocked =
      err?.name === 'AbortError' ||
      err?.name === 'NotAllowedError' ||
      err?.name === 'SecurityError' ||
      /user activation|system file|系统文件|NotAllowed|Security/i.test(msg);
    if (blocked) {
      if (openJsonlDirectoryCompatPicker('workbuddy')) return null;
      status(tr('codexStatusNeedAuth') || tr('agentSummaryNeedReauth') || '请再点一次以选择文件夹', {
        force: true,
      });
      tipConnectGuideIfOpen(
        tr('connectGuideCancelled') || '无法打开文件夹选择器 — 请再点一次，粘贴路径后重试',
      );
      return null;
    }
    throw err;
  }
  // Wrong pick must not wipe an existing WorkBuddy connection; name alone insufficient.
  const verdict = await acceptPickedSessionDir(handle, {
    hasSessionFiles: dirHasJsonlQuick,
    isDocuments: isLikelyDocumentsFolder,
  });
  if (!verdict.ok) {
    status(tr(pickedDirStatusKey(verdict.reason)) || tr('codexDirWrong'));
    tipConnectGuideIfOpen(
      connectGuideNoMatchStatus(pathHintFromGuide() || wbProjectsPathHint()),
    );
    return null;
  }
  await saveWbDirHandle(handle);
  return handle;
}

async function importWorkbuddyFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearWbDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const entries = await collectWorkbuddyJsonlFromDir(dirHandle);
  if (!entries.length) {
    if (!quiet) status(tr('wbDirEmpty'));
    return;
  }
  await importWorkbuddyFiles(
    entries.map((entry) => wrapJsonlDirEntry(entry)),
    { quiet },
  );
}

async function importWorkbuddyDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  if (!quiet) status(tr('loading'));
  try {
    let handle = forcePick ? null : await loadWbDirHandle();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearWbDirHandle();
      handle = null;
    }
    if (handle && !(await ensureDirPermission(handle, { interactive: !quiet }))) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('WorkBuddy', 'workbuddy');
        await ensureBuiltinSourceRecord('workbuddy', {
          status: 'need_auth',
          error: 'need_auth',
        }).catch(() => {});
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      // Hero「更新」: never open folder picker — reconnect from 管理 AI / reauth status.
      if (!forcePick) {
        statusLocalReauth('WorkBuddy', 'workbuddy');
        await ensureBuiltinSourceRecord('workbuddy', {
          status: 'need_auth',
          error: 'need_auth',
          needsReauth: true,
        }).catch(() => {});
        return;
      }
      handle = await pickWbDirectory();
      if (!handle) return;
    }
    await importWorkbuddyFromDirectory(handle, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'WorkBuddy' }));
  }
}

/** Silent rescan of authorized WorkBuddy projects jsonl into Lookon. */
async function maybeAutoSyncWorkbuddy() {
  if (!autoWbJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_WB_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_WB_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadWbDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importWorkbuddyDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}

function dshSessionsPathHint() {
  return '%USERPROFILE%\\.dsh\\sessions';
}

async function copyDshSessionsPath() {
  const path = dshSessionsPathHint();
  try {
    await navigator.clipboard.writeText(path);
    status(tr('codexPathCopied'));
  } catch {
    status(path);
  }
}

function isLikelyDshName(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  return n === 'sessions' || n === 'session' || n === '.dsh' || n === 'dsh';
}

function dshLogVersion(name) {
  const m = String(name || '').match(/session(?:\.v(\d+))?\.jsonl(?:\.zstd)?$/i);
  if (!m) return -1;
  return m[1] != null ? Number(m[1]) : 0;
}

function isDshSessionLogName(name) {
  return /session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/i.test(String(name || ''));
}

async function clearDshDirHandle() {
  try {
    const db = await openCodexHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').delete(DSH_DIR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
  dshDirName = '';
  await chrome.storage.local.remove('lookon_dsh_dir_name').catch(() => {});
  const src = findSourceByType(memorySources, 'dsh');
  if (src) {
    memorySources = await saveMemorySources(memorySources.filter((s) => s.id !== src.id));
  }
  paintLabels();
}

async function saveDshDirHandle(handle) {
  if (!handle || isLikelyDocumentsFolder(handle.name)) {
    throw Error('codexDirWrong');
  }
  const db = await openCodexHandleDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(handle, DSH_DIR_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  dshDirName = handle?.name || '';
  await chrome.storage.local.set({ lookon_dsh_dir_name: dshDirName }).catch(() => {});
  await ensureBuiltinSourceRecord('dsh', {
    displayName: dshDirName,
    rootPath: SOURCE_ADAPTERS.dsh.pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    error: null,
  });
  finishConnectGuideSuccess('dsh');
  paintLabels();
}

async function loadDshDirHandle() {
  try {
    const db = await openCodexHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readonly');
      const req = tx.objectStore('handles').get(DSH_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

/**
 * Collect one log per session dir — prefer highest session.vN.jsonl[.zstd].
 * Path hint: ~/.dsh/sessions/--cwd--/<id>/session.v4.jsonl.zstd
 */
async function collectDshSessionFiles(dirHandle, out = [], depth = 0, pathPrefix = '') {
  if (!dirHandle || depth > 8 || out.length >= 2000) return out;
  if (depth === 0) {
    try {
      const sessions = await dirHandle.getDirectoryHandle('sessions');
      await collectDshSessionFiles(
        sessions,
        out,
        depth + 1,
        pathPrefix ? `${pathPrefix}/sessions` : 'sessions',
      );
      if (out.length) return out;
    } catch {
      /* no sessions child */
    }
  }

  const filesHere = [];
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === 'file' && isDshSessionLogName(name)) {
      filesHere.push({ name, handle, ver: dshLogVersion(name) });
    } else if (handle.kind === 'directory') {
      if (name === 'sessions' && depth === 0) continue;
      if (
        name === 'attachments' ||
        name === 'storages' ||
        name === 'cache' ||
        name === 'logs' ||
        name === 'profiles'
      ) {
        continue;
      }
      subdirs.push([name, handle]);
    }
  }
  if (filesHere.length) {
    filesHere.sort((a, b) => b.ver - a.ver);
    const best = filesHere[0];
    // Prefer path that includes parent folder name for stable session id sniff.
    const rel = `${dirHandle.name}/${best.name}`;
    // Fingerprint key must NOT include session.vN — version bumps would look like a
    // new file every upgrade and force full re-import. size+mtime still catch edits.
    const stableKey = pathPrefix ? `${pathPrefix}/__session__` : `${dirHandle.name}/__session__`;
    const folderId = String(dirHandle.name || '').replace(/^session-/i, '').trim();
    out.push({
      name: rel,
      handle: best.handle,
      path: stableKey,
      sessionId:
        folderId &&
        folderId !== 'sessions' &&
        folderId !== 'session' &&
        folderId !== '.dsh' &&
        folderId !== 'dsh'
          ? folderId
          : '',
    });
  }
  for (const [name, handle] of subdirs) {
    if (out.length >= 2000) break;
    await collectDshSessionFiles(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
    );
  }
  return out;
}

async function pickDshDirectory() {
  if (preferJsonlCompatDirectoryPicker() || typeof showDirectoryPicker !== 'function') {
    const manual = document.getElementById('savedSourcesManual');
    if (manual) manual.hidden = false;
    if (!openJsonlDirectoryCompatPicker('dsh')) {
      status(tr('codexDirUnsupported') || tr('codexStatusNeedAuth') || '请再点一次「选择文件夹」', {
        force: true,
      });
    }
    return null;
  }
  // Never auto-copy path — paste hints are optional via overflow「复制路径」.
  // Open picker FIRST — awaiting loadDshDirHandle burns user activation.
  status(tr('dshDirPasteHint') || tr('codexAutoLocateHint'));
  const opts = { id: DSH_PICKER_ID, mode: 'read' };
  let handle;
  try {
    handle = await showDirectoryPicker(opts);
  } catch (err) {
    const msg = String(err?.message || '');
    const blocked =
      err?.name === 'AbortError' ||
      err?.name === 'NotAllowedError' ||
      err?.name === 'SecurityError' ||
      /user activation|system file|系统文件|NotAllowed|Security/i.test(msg);
    if (blocked) {
      if (openJsonlDirectoryCompatPicker('dsh')) return null;
      status(tr('codexStatusNeedAuth') || tr('agentSummaryNeedReauth') || '请再点一次以选择文件夹', {
        force: true,
      });
      tipConnectGuideIfOpen(
        tr('connectGuideCancelled') || '无法打开文件夹选择器 — 请再点一次，粘贴路径后重试',
      );
      return null;
    }
    throw err;
  }
  // Wrong pick must not wipe an existing DSH connection; name alone insufficient.
  const verdict = await acceptPickedSessionDir(handle, {
    hasSessionFiles: dirHasJsonlQuick,
    isDocuments: isLikelyDocumentsFolder,
  });
  if (!verdict.ok) {
    status(tr(pickedDirStatusKey(verdict.reason)) || tr('codexDirWrong'));
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide() || dshSessionsPathHint()));
    return null;
  }
  await saveDshDirHandle(handle);
  return handle;
}

async function importDshFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearDshDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const entries = await collectDshSessionFiles(dirHandle);
  if (!entries.length) {
    if (!quiet) status(tr('dshDirEmpty'));
    return;
  }
  await importDshFiles(
    entries.map((entry) => wrapJsonlDirEntry(entry)),
    { quiet },
  );
}

async function importDshDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  if (!quiet) status(tr('loading'));
  try {
    let handle = forcePick ? null : await loadDshDirHandle();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearDshDirHandle();
      handle = null;
    }
    if (handle && !(await ensureDirPermission(handle, { interactive: !quiet }))) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('DeepSeek Harness', 'dsh');
        await ensureBuiltinSourceRecord('dsh', {
          status: 'need_auth',
          error: 'need_auth',
        }).catch(() => {});
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('DeepSeek Harness', 'dsh');
        await ensureBuiltinSourceRecord('dsh', {
          status: 'need_auth',
          error: 'need_auth',
          needsReauth: true,
        }).catch(() => {});
        return;
      }
      handle = await pickDshDirectory();
      if (!handle) return;
    }
    await importDshFromDirectory(handle, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'DeepSeek Harness' }));
  }
}

/** Silent rescan of authorized DeepSeek Harness sessions into Lookon. */
async function maybeAutoSyncDsh() {
  if (!autoDshJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_DSH_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_DSH_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadDshDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importDshDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}

function mmSessionsPathHint() {
  // Mavis is the legacy MiniMax Code home; on this machine ~/.mavis → ~/.minimax.
  return '%USERPROFILE%\\.minimax\\v2\\sessions';
}

async function copyMmSessionsPath() {
  const path = mmSessionsPathHint();
  try {
    await navigator.clipboard.writeText(path);
    status(tr('codexPathCopied'));
  } catch {
    status(path);
  }
}

function isLikelyMinimaxName(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  return (
    n === 'sessions' ||
    n === 'session' ||
    n === 'v2' ||
    n === '.minimax' ||
    n === 'minimax' ||
    n === '.mavis' ||
    n === 'mavis' ||
    n === '.minimax-agent-cn'
  );
}

async function dirHasMinimaxSessionsQuick(dirHandle, opts) {
  const api = globalThis.LookonMinimaxImport;
  if (typeof api?.dirHasMinimaxSessionsQuick === 'function') {
    return api.dirHasMinimaxSessionsQuick(dirHandle, opts);
  }
  // Fallback: shallow probe only (import script missing).
  return dirHasJsonlQuick(dirHandle);
}

async function clearMmDirHandle() {
  try {
    const db = await openCodexHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').delete(MM_DIR_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
  mmDirName = '';
  await chrome.storage.local.remove('lookon_mm_dir_name').catch(() => {});
  const src = findSourceByType(memorySources, 'minimax');
  if (src) {
    memorySources = await saveMemorySources(memorySources.filter((s) => s.id !== src.id));
  }
  paintLabels();
}

async function saveMmDirHandle(handle) {
  if (!handle || isLikelyDocumentsFolder(handle.name)) {
    throw Error('codexDirWrong');
  }
  const db = await openCodexHandleDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(handle, MM_DIR_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  mmDirName = handle?.name || '';
  await chrome.storage.local.set({ lookon_mm_dir_name: mmDirName }).catch(() => {});
  await ensureBuiltinSourceRecord('minimax', {
    displayName: mmDirName,
    rootPath: SOURCE_ADAPTERS.minimax.pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    error: null,
  });
  finishConnectGuideSuccess('minimax');
  paintLabels();
}

async function loadMmDirHandle() {
  try {
    const db = await openCodexHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readonly');
      const req = tx.objectStore('handles').get(MM_DIR_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

/**
 * Collect MiniMax Code messages.jsonl under v2/sessions/YYYY/MM/DD/<dir>/.
 * Embeds manifest.sessionId when available.
 */
async function collectMinimaxSessionFiles(dirHandle, out = [], depth = 0, pathPrefix = '') {
  if (!dirHandle || depth > 10 || out.length >= 2000) return out;
  if (depth === 0) {
    try {
      const v2 = await dirHandle.getDirectoryHandle('v2');
      const sessions = await v2.getDirectoryHandle('sessions');
      await collectMinimaxSessionFiles(sessions, out, depth + 1, 'v2/sessions');
      if (out.length) return out;
    } catch {
      /* no v2/sessions */
    }
    try {
      const sessions = await dirHandle.getDirectoryHandle('sessions');
      await collectMinimaxSessionFiles(sessions, out, depth + 1, 'sessions');
      if (out.length) return out;
    } catch {
      /* continue */
    }
  }

  let messagesHandle = null;
  let manifestHandle = null;
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === 'file') {
      if (/^messages\.jsonl$/i.test(name)) messagesHandle = handle;
      if (/^manifest\.json$/i.test(name)) manifestHandle = handle;
    } else if (handle.kind === 'directory') {
      if (name === 'v2' || name === 'sessions') {
        if (depth === 0) continue;
      }
      if (
        name === 'sqlite' ||
        name === 'snapshots' ||
        name === 'plugin-cache' ||
        name === 'bin' ||
        name === 'cache' ||
        name === 'assets'
      ) {
        continue;
      }
      subdirs.push([name, handle]);
    }
  }
  if (messagesHandle) {
    let sessionId = '';
    if (manifestHandle) {
      try {
        const file = await manifestHandle.getFile();
        const man = JSON.parse(await file.text());
        sessionId = String(man.sessionId || '').trim();
      } catch {
        /* ignore */
      }
    }
    const folderPath = pathPrefix ? `${pathPrefix}/${dirHandle.name}` : dirHandle.name;
    if (!sessionId) {
      sessionId =
        globalThis.LookonMinimaxImport?.sessionIdFromName?.(dirHandle.name) ||
        globalThis.LookonMinimaxImport?.sessionIdFromName?.(folderPath) ||
        globalThis.LookonMinimaxImport?.sessionIdFromFolderPath?.(folderPath) ||
        '';
    }
    // Fingerprint by folder path (not sessionId) so manifest discovery order cannot
    // split one session into two keys; size+mtime still detect message growth.
    const stablePath = `${folderPath}/__session__`;
    out.push({
      name: `${sessionId || dirHandle.name}/messages.jsonl`,
      handle: messagesHandle,
      sessionId,
      path: stablePath,
    });
  }
  for (const [name, handle] of subdirs) {
    if (out.length >= 2000) break;
    await collectMinimaxSessionFiles(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
    );
  }
  return out;
}

async function pickMmDirectory() {
  if (preferJsonlCompatDirectoryPicker() || typeof showDirectoryPicker !== 'function') {
    const manual = document.getElementById('savedSourcesManual');
    if (manual) manual.hidden = false;
    if (!openJsonlDirectoryCompatPicker('minimax')) {
      status(tr('codexDirUnsupported') || tr('codexStatusNeedAuth') || '请再点一次「选择文件夹」', {
        force: true,
      });
    }
    return null;
  }
  // Never auto-copy path — paste hints are optional via overflow「复制路径」.
  // Open picker FIRST — awaiting loadMmDirHandle burns user activation.
  status(tr('mmDirPasteHint') || tr('codexAutoLocateHint'));
  const opts = { id: MM_PICKER_ID, mode: 'read' };
  let handle;
  try {
    handle = await showDirectoryPicker(opts);
  } catch (err) {
    const msg = String(err?.message || '');
    const blocked =
      err?.name === 'AbortError' ||
      err?.name === 'NotAllowedError' ||
      err?.name === 'SecurityError' ||
      /user activation|system file|系统文件|NotAllowed|Security/i.test(msg);
    if (blocked) {
      if (openJsonlDirectoryCompatPicker('minimax')) return null;
      status(tr('codexStatusNeedAuth') || tr('agentSummaryNeedReauth') || '请再点一次以选择文件夹', {
        force: true,
      });
      tipConnectGuideIfOpen(
        tr('connectGuideCancelled') || '无法打开文件夹选择器 — 请再点一次，粘贴路径后重试',
      );
      return null;
    }
    throw err;
  }
  // Wrong pick must not wipe an existing MiniMax connection; name alone insufficient.
  // Must use deep probe — sessions live under YYYY/MM/DD/<dir>/messages.jsonl.
  const verdict = await acceptPickedSessionDir(handle, {
    hasSessionFiles: dirHasMinimaxSessionsQuick,
    isDocuments: isLikelyDocumentsFolder,
  });
  if (!verdict.ok) {
    status(tr(pickedDirStatusKey(verdict.reason)) || tr('codexDirWrong'));
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide() || mmSessionsPathHint()));
    return null;
  }
  await saveMmDirHandle(handle);
  return handle;
}

async function importMinimaxFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearMmDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const entries = await collectMinimaxSessionFiles(dirHandle);
  if (!entries.length) {
    if (!quiet) status(tr('mmDirEmpty'));
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide() || mmSessionsPathHint()));
    return;
  }
  await importMinimaxFiles(
    entries.map((entry) => wrapJsonlDirEntry(entry)),
    { quiet },
  );
}

async function importMinimaxDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  if (!quiet) status(tr('loading'));
  try {
    let handle = forcePick ? null : await loadMmDirHandle();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearMmDirHandle();
      handle = null;
    }
    if (handle && !(await ensureDirPermission(handle, { interactive: !quiet }))) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('MiniMax', 'minimax');
        await ensureBuiltinSourceRecord('minimax', {
          status: 'need_auth',
          error: 'need_auth',
        }).catch(() => {});
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('MiniMax', 'minimax');
        await ensureBuiltinSourceRecord('minimax', {
          status: 'need_auth',
          error: 'need_auth',
          needsReauth: true,
        }).catch(() => {});
        return;
      }
      handle = await pickMmDirectory();
      if (!handle) return;
    }
    await importMinimaxFromDirectory(handle, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'MiniMax' }));
  }
}

/** Silent rescan of authorized MiniMax Code sessions into Lookon. */

const CLAUDE_DIR_KEY = 'claude-projects-v1';
const CLAUDE_PICKER_ID = 'lookon-claude-projects-v1';
let claudeDirName = '';
const QWEN_DIR_KEY = 'qwen-projects-v1';
const QWEN_PICKER_ID = 'lookon-qwen-projects-v1';
let qwenDirName = '';
const CURSOR_DIR_KEY = 'cursor-projects-v1';
const CURSOR_PICKER_ID = 'lookon-cursor-globalstorage-v1';
let cursorDirName = '';
const CODEBUDDY_DIR_KEY = 'codebuddy-projects-v1';
const CODEBUDDY_PICKER_ID = 'lookon-codebuddy-projects-v1';
let codebuddyDirName = '';
const MARVIS_DIR_KEY = 'marvis-export-v1';
let marvisDirName = '';

function claudeProjectsPathHint() {
  return '%USERPROFILE%\\.claude\\projects';
}
function qwenProjectsPathHint() {
  // Parent of per-project chats/; jsonl lives at projects/<slug>/chats/*.jsonl
  return '%USERPROFILE%\\.qwen\\projects';
}

function cursorProjectsPathHint() {
  // Legacy JSONL tree — kept for fallback when globalStorage is unavailable.
  return '%USERPROFILE%\\.cursor\\projects';
}
function cursorGlobalStoragePathHint() {
  // Primary: state.vscdb (+ WAL). Chrome may block showDirectoryPicker on AppData;
  // classic <input type=file> can still multi-select the DB files in place.
  return '%APPDATA%\\Cursor\\User\\globalStorage';
}
async function copyCursorGlobalStoragePath() {
  const path = cursorGlobalStoragePathHint();
  try {
    await navigator.clipboard.writeText(path);
    return true;
  } catch {
    return false;
  }
}
function codebuddyProjectsPathHint() {
  return '%USERPROFILE%\\.codebuddy\\projects';
}
function marvisExportPathHint() {
  // In-place AppData path. Chrome blocks showDirectoryPicker here, but the classic
  // <input type=file> dialog can still open files under AppData — paste this into
  // the file dialog address bar, open the largest long user-ID folder → database\,
  // multi-select data.db + data.db-wal (not business/memory). No Desktop copy required.
  return '%APPDATA%\\Tencent\\Marvis\\User';
}

async function copyMarvisExportPath() {
  let path = marvisExportPathHint();
  try {
    const data = await chrome.storage.local.get('lookon_marvis_source_path');
    const cached = String(data.lookon_marvis_source_path || '').trim();
    // Absolute path remembered from LOOKON_IMPORT_PATH.txt or a prior note.
    if (/^[A-Za-z]:\\/.test(cached) && /Marvis|marvis-database/i.test(cached)) path = cached;
  } catch {
    /* ignore */
  }
  try {
    await navigator.clipboard.writeText(path);
    return true;
  } catch {
    return false;
  }
}

function isLikelyClaudeName(name) {
  const n = String(name || '').trim().toLowerCase();
  // Encoded project slugs: C--Users-… / E--repo / -Users-… / -home-…
  return (
    n === 'projects' ||
    n === '.claude' ||
    n === 'claude' ||
    /^[a-z]--/i.test(n) ||
    /^-[a-z0-9]/i.test(n)
  );
}
function isLikelyQwenName(name) {
  const n = String(name || '').trim().toLowerCase();
  return n === 'projects' || n === '.qwen' || n === 'qwen' || n === 'chats';
}
function isLikelyCursorName(name) {
  const n = String(name || '').trim().toLowerCase();
  return (
    n === 'projects' ||
    n === '.cursor' ||
    n === 'cursor' ||
    n === 'agent-transcripts' ||
    n === 'globalstorage' ||
    n === 'user'
  );
}
function isLikelyCodebuddyName(name) {
  const n = String(name || '').trim().toLowerCase();
  return n === 'projects' || n === '.codebuddy' || n === 'codebuddy';
}
function isLikelyMarvisName(name) {
  const n = String(name || '').trim().toLowerCase();
  return (
    n === 'marvis' ||
    n === 'marvis_qa_export' ||
    n === 'marvis-qa-export' ||
    n === 'marvis-database' ||
    n.includes('marvis') ||
    n === 'user' ||
    n === 'database'
  );
}

async function clearNamedDirHandle(dirKey, type, nameKey, nameRef) {
  try {
    const db = await openCodexHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').delete(dirKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
  nameRef.value = '';
  await chrome.storage.local.remove(nameKey).catch(() => {});
  const src = findSourceByType(memorySources, type);
  if (src) {
    memorySources = await saveMemorySources(memorySources.filter((s) => s.id !== src.id));
  }
  paintLabels();
}

async function saveNamedDirHandle(dirKey, type, nameKey, nameRef, handle, pathHintDisplay) {
  if (!handle || isLikelyDocumentsFolder(handle.name)) throw Error('codexDirWrong');
  const db = await openCodexHandleDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(handle, dirKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  nameRef.value = handle?.name || '';
  await chrome.storage.local.set({ [nameKey]: nameRef.value }).catch(() => {});
  await ensureBuiltinSourceRecord(type, {
    displayName: nameRef.value,
    rootPath: pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    permission: 'granted',
    error: null,
  });
  const fam = familyForSourceType(type) || familyOfAgentId(type);
  if (fam) await markAgentVisited(fam).catch(() => {});
  finishConnectGuideSuccess(type);
  paintLabels();
}

async function loadNamedDirHandle(dirKey) {
  try {
    const db = await openCodexHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readonly');
      const req = tx.objectStore('handles').get(dirKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

const claudeNameRef = { get value() { return claudeDirName; }, set value(v) { claudeDirName = v; } };
const qwenNameRef = { get value() { return qwenDirName; }, set value(v) { qwenDirName = v; } };
const cursorNameRef = { get value() { return cursorDirName; }, set value(v) { cursorDirName = v; } };
const codebuddyNameRef = { get value() { return codebuddyDirName; }, set value(v) { codebuddyDirName = v; } };
const marvisNameRef = { get value() { return marvisDirName; }, set value(v) { marvisDirName = v; } };

async function clearClaudeDirHandle() {
  return clearNamedDirHandle(CLAUDE_DIR_KEY, 'claude', 'lookon_claude_dir_name', claudeNameRef);
}
async function clearQwenDirHandle() {
  return clearNamedDirHandle(QWEN_DIR_KEY, 'qwen', 'lookon_qwen_dir_name', qwenNameRef);
}
async function clearCursorDirHandle() {
  return clearNamedDirHandle(CURSOR_DIR_KEY, 'cursor', 'lookon_cursor_dir_name', cursorNameRef);
}
async function clearCodebuddyDirHandle() {
  return clearNamedDirHandle(CODEBUDDY_DIR_KEY, 'codebuddy', 'lookon_codebuddy_dir_name', codebuddyNameRef);
}
async function clearMarvisDirHandle() {
  return clearNamedDirHandle(MARVIS_DIR_KEY, 'marvis', 'lookon_marvis_dir_name', marvisNameRef);
}
async function saveClaudeDirHandle(handle) {
  return saveNamedDirHandle(
    CLAUDE_DIR_KEY,
    'claude',
    'lookon_claude_dir_name',
    claudeNameRef,
    handle,
    '~/.claude/projects',
  );
}
async function saveQwenDirHandle(handle) {
  return saveNamedDirHandle(
    QWEN_DIR_KEY,
    'qwen',
    'lookon_qwen_dir_name',
    qwenNameRef,
    handle,
    SOURCE_ADAPTERS.qwen.pathHintDisplay,
  );
}
async function saveCursorDirHandle(handle) {
  return saveNamedDirHandle(
    CURSOR_DIR_KEY,
    'cursor',
    'lookon_cursor_dir_name',
    cursorNameRef,
    handle,
    SOURCE_ADAPTERS.cursor.pathHintDisplay,
  );
}
async function saveCodebuddyDirHandle(handle) {
  return saveNamedDirHandle(
    CODEBUDDY_DIR_KEY,
    'codebuddy',
    'lookon_codebuddy_dir_name',
    codebuddyNameRef,
    handle,
    SOURCE_ADAPTERS.codebuddy.pathHintDisplay,
  );
}
async function saveMarvisDirHandle(handle) {
  return saveNamedDirHandle(
    MARVIS_DIR_KEY,
    'marvis',
    'lookon_marvis_dir_name',
    marvisNameRef,
    handle,
    SOURCE_ADAPTERS.marvis.pathHintDisplay,
  );
}
async function loadClaudeDirHandle() {
  return loadNamedDirHandle(CLAUDE_DIR_KEY);
}
async function loadQwenDirHandle() {
  return loadNamedDirHandle(QWEN_DIR_KEY);
}
async function loadCursorDirHandle() {
  return loadNamedDirHandle(CURSOR_DIR_KEY);
}
async function loadCodebuddyDirHandle() {
  return loadNamedDirHandle(CODEBUDDY_DIR_KEY);
}
async function loadMarvisDirHandle() {
  return loadNamedDirHandle(MARVIS_DIR_KEY);
}

/** Claude / CodeBuddy: projects/<slug>/<uuid>.jsonl (skip subagents). */
async function collectProjectsUuidJsonl(dirHandle, out = [], depth = 0, pathPrefix = '', sessionIdFromName) {
  if (!dirHandle || depth > 8 || out.length >= 2000) return out;
  if (depth === 0) {
    try {
      const projects = await dirHandle.getDirectoryHandle('projects');
      await collectProjectsUuidJsonl(
        projects,
        out,
        depth + 1,
        pathPrefix ? `${pathPrefix}/projects` : 'projects',
        sessionIdFromName,
      );
      if (out.length) return out;
    } catch {
      /* no projects child */
    }
  }
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (out.length >= 2000) break;
    if (handle.kind === 'file' && /\.jsonl$/i.test(name) && !/\.zst/i.test(name)) {
      if (/^(history|session_index)/i.test(name)) continue;
      // Claude may keep superseded/orphaned copies beside the live transcript.
      if (/\.orphaned-/i.test(name) || /\.superseded/i.test(name)) continue;
      const rel = pathPrefix ? `${pathPrefix}/${name}` : name;
      if (/\/subagents\//i.test(rel.replace(/\\/g, '/'))) continue;
      const sessionId = sessionIdFromName?.(rel) || sessionIdFromName?.(name) || '';
      out.push({ name: rel, handle, path: rel, sessionId });
    } else if (handle.kind === 'directory') {
      if (name === 'projects' && depth === 0) continue;
      // memory/ is Claude auto-memory, not session transcripts; skip noise dirs.
      if (
        name === 'subagents' ||
        name === 'tool-results' ||
        name === 'blobs' ||
        name === 'binaries' ||
        name === 'memory'
      ) {
        continue;
      }
      subdirs.push([name, handle]);
    }
  }
  for (const [name, handle] of subdirs) {
    if (out.length >= 2000) break;
    await collectProjectsUuidJsonl(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
      sessionIdFromName,
    );
  }
  return out;
}

/** Qwen Code: projects/<slug>/chats/<uuid>.jsonl (incl. archive/; skip ledger, tool-results). */
/**
 * Qwen Code: ~/.qwen/projects/<slug>/chats/<uuid>.jsonl
 * (legacy comment still says tmp/<hash>/chats — scan both).
 * Accept picking `.qwen`, `projects`, a project slug, or the `chats` folder itself.
 */
async function collectQwenChatsJsonl(dirHandle, out = [], depth = 0, pathPrefix = '', inChats = false) {
  if (!dirHandle || depth > 10 || out.length >= 2000) return out;
  if (depth === 0) {
    let seeded = false;
    for (const child of ['projects', 'tmp']) {
      try {
        const next = await dirHandle.getDirectoryHandle(child);
        await collectQwenChatsJsonl(
          next,
          out,
          depth + 1,
          pathPrefix ? `${pathPrefix}/${child}` : child,
          false,
        );
        seeded = true;
      } catch {
        /* missing child */
      }
    }
    if (out.length) return out;
    if (seeded) return out;
    if (/^chats$/i.test(String(dirHandle.name || ''))) inChats = true;
  }
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (out.length >= 2000) break;
    if (handle.kind === 'file' && /\.jsonl$/i.test(name) && !/\.zst/i.test(name)) {
      if (/^ledger\.jsonl$/i.test(name)) continue;
      if (/^(history|session_index)/i.test(name)) continue;
      const rel = pathPrefix ? `${pathPrefix}/${name}` : name;
      const norm = rel.replace(/\\/g, '/');
      const chatsOk =
        inChats ||
        /(^|\/)chats$/i.test(pathPrefix) ||
        /(^|\/)chats\//i.test(norm);
      if (!chatsOk) continue;
      if (!/^[0-9a-fA-F-]{32,36}\.jsonl$/i.test(name)) continue;
      const sessionId =
        globalThis.LookonQwenImport?.sessionIdFromFileName?.(rel) ||
        globalThis.LookonQwenImport?.sessionIdFromFileName?.(name) ||
        name.replace(/\.jsonl$/i, '');
      out.push({ name: rel, handle, path: rel, sessionId });
    } else if (handle.kind === 'directory') {
      if ((name === 'projects' || name === 'tmp') && depth === 0) continue;
      if (name === 'tool-results' || name === 'blobs' || name === 'binaries' || name === 'subagents') {
        continue;
      }
      subdirs.push([name, handle, inChats || /^chats$/i.test(name)]);
    }
  }
  for (const [name, handle, nextIn] of subdirs) {
    if (out.length >= 2000) break;
    await collectQwenChatsJsonl(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
      nextIn,
    );
  }
  return out;
}

/**
 * Collect state.vscdb (+ wal/shm) under globalStorage (or a parent that contains it).
 * @returns {Promise<{ db: object[], wal: object[], shm: object[] }>}
 */
async function collectCursorGlobalStorageFiles(
  dirHandle,
  out = { db: [], wal: [], shm: [] },
  depth = 0,
  pathPrefix = '',
) {
  if (!dirHandle || depth > 6) return out;
  if (out.db.length >= 4) return out;
  const parseApi = globalThis.LookonCursorImport;
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === 'file') {
      const rel = pathPrefix ? `${pathPrefix}/${name}` : name;
      if (parseApi?.looksLikeCursorWalName?.(name) || /state\.vscdb-wal$/i.test(name)) {
        out.wal.push({ name: rel, handle, path: rel });
      } else if (parseApi?.looksLikeCursorShmName?.(name) || /state\.vscdb-shm$/i.test(name)) {
        out.shm.push({ name: rel, handle, path: rel });
      } else if (parseApi?.looksLikeCursorDbName?.(name) || /^state\.vscdb$/i.test(name)) {
        out.db.push({ name: rel, handle, path: rel, prefer: 2 });
      }
    } else if (handle.kind === 'directory') {
      if (
        name === 'node_modules' ||
        name === '.git' ||
        name === 'Cache' ||
        name === 'GPUCache' ||
        name === 'Code Cache' ||
        name === 'CachedData' ||
        name === 'logs'
      ) {
        continue;
      }
      subdirs.push([name, handle]);
    }
  }
  out.db.sort((a, b) => (b.prefer || 0) - (a.prefer || 0));
  for (const [name, handle] of subdirs) {
    if (out.db.length >= 4) break;
    await collectCursorGlobalStorageFiles(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
    );
  }
  return out;
}

async function dirHasCursorDbQuick(dirHandle) {
  try {
    const found = await collectCursorGlobalStorageFiles(dirHandle);
    return found.db.length > 0;
  } catch {
    return false;
  }
}

/** Cursor: prefer agent-transcripts nested jsonl under projects/. */
async function collectCursorTranscriptJsonl(dirHandle, out = [], depth = 0, pathPrefix = '', inTranscripts = false) {
  if (!dirHandle || depth > 10 || out.length >= 2000) return out;
  if (depth === 0) {
    try {
      const projects = await dirHandle.getDirectoryHandle('projects');
      await collectCursorTranscriptJsonl(projects, out, depth + 1, 'projects', false);
      if (out.length) return out;
    } catch {
      /* continue */
    }
  }
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (out.length >= 2000) break;
    if (handle.kind === 'file' && /\.jsonl$/i.test(name)) {
      if (!inTranscripts && !/agent-transcripts/i.test(pathPrefix)) continue;
      const rel = pathPrefix ? `${pathPrefix}/${name}` : name;
      const sessionId =
        globalThis.LookonCursorImport?.sessionIdFromFileName?.(rel) ||
        globalThis.LookonCursorImport?.sessionIdFromFileName?.(name) ||
        '';
      out.push({ name: rel, handle, path: rel, sessionId });
    } else if (handle.kind === 'directory') {
      if (name === 'projects' && depth === 0) continue;
      if (
        name === 'chats' ||
        name === 'extensions' ||
        name === 'ai-tracking' ||
        name === 'rules' ||
        name === 'skills'
      ) {
        continue;
      }
      subdirs.push([name, handle, inTranscripts || name === 'agent-transcripts']);
    }
  }
  for (const [name, handle, nextIn] of subdirs) {
    if (out.length >= 2000) break;
    await collectCursorTranscriptJsonl(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
      nextIn,
    );
  }
  return out;
}

/**
 * Shared directory picker. Rejects Documents / empty trees without wiping the
 * previously connected handle (cancel / wrong pick must keep the connection).
 */
async function pickNamedDirectory({
  pickerId,
  pathHint,
  pasteKey,
  loadPrev,
  saveHandle,
  clearHandle,
  likelyName,
  validate,
  hasSessionFiles,
  compatType = '',
}) {
  // Windows: prefer compat picker first — showDirectoryPicker often hits「含有系统文件」
  // and burns the gesture so a late fallback cannot open.
  if (preferJsonlCompatDirectoryPicker() || typeof showDirectoryPicker !== 'function') {
    const manual = document.getElementById('savedSourcesManual');
    if (manual) manual.hidden = false;
    if (compatType && openJsonlDirectoryCompatPicker(compatType)) return null;
    status(tr('codexDirUnsupported') || tr('codexStatusNeedAuth') || '请再点一次「选择文件夹」', {
      force: true,
    });
    return null;
  }
  // Never auto-copy path — resolvers + optional overflow copy only.
  status(tr(pasteKey) || tr('codexAutoLocateHint'));
  // Open the picker FIRST. Awaiting loadPrev/contentCheck burns user activation and
  // Chrome throws "File chooser dialog can only be shown with a user activation."
  const opts = { id: pickerId, mode: 'read' };
  const contentCheck =
    typeof hasSessionFiles === 'function' ? hasSessionFiles : dirHasJsonlQuick;
  let handle;
  try {
    handle = await showDirectoryPicker(opts);
  } catch (err) {
    const msg = String(err?.message || '');
    const blocked =
      err?.name === 'AbortError' ||
      err?.name === 'NotAllowedError' ||
      err?.name === 'SecurityError' ||
      /user activation|system file|系统文件|NotAllowed|Security/i.test(msg);
    if (blocked) {
      if (compatType && openJsonlDirectoryCompatPicker(compatType)) return null;
      status(tr('codexStatusNeedAuth') || tr('agentSummaryNeedReauth') || '请再点一次以选择文件夹', {
        force: true,
      });
      return null;
    }
    throw err;
  }
  // loadPrev / likelyName kept in the signature for callers; startIn skipped so we
  // never await before showDirectoryPicker (user-activation).
  void loadPrev;
  void likelyName;
  void pathHint;
  void clearHandle;
  // Name alone is never enough — session files (or product validate) required.
  // Reject without clearHandle so a wrong pick keeps the previous connection.
  const verdict = await acceptPickedSessionDir(handle, {
    hasSessionFiles: contentCheck,
    validate,
    isDocuments: isLikelyDocumentsFolder,
  });
  if (!verdict.ok) {
    status(tr(pickedDirStatusKey(verdict.reason)) || tr('codexDirWrong'));
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return null;
  }
  await saveHandle(handle);
  return handle;
}

async function importClaudeFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonClaudeImport;
  if (!parseApi?.buildClaudeImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  return importAgentJsonlFiles(fileList, {
    quiet,
    buildPayloads: (files) => parseApi.buildClaudeImportPayloads(files),
    stampKey: AUTO_CLAUDE_JSONL_AT_KEY,
  });
}
async function importQwenFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonQwenImport;
  if (!parseApi?.buildQwenImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  return importAgentJsonlFiles(fileList, {
    quiet,
    buildPayloads: (files) => parseApi.buildQwenImportPayloads(files),
    stampKey: AUTO_QWEN_JSONL_AT_KEY,
  });
}
async function markCursorLinked(displayName) {
  const name = String(displayName || cursorDirName || 'globalStorage').trim() || 'globalStorage';
  cursorDirName = name;
  await chrome.storage.local.set({ lookon_cursor_dir_name: name }).catch(() => {});
  await ensureBuiltinSourceRecord('cursor', {
    displayName: name,
    rootPath: SOURCE_ADAPTERS.cursor.pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    permission: 'granted',
    error: null,
    lastSyncAt: Date.now(),
  }).catch(() => {});
  await markAgentVisited('cursor').catch(() => {});
  finishConnectGuideSuccess('cursor');
  paintSourcesCenter();
}

/**
 * Import Cursor state.vscdb via wa-sqlite Blob VFS (page reads; multi-GB OK).
 * Pass wal/shm from the same globalStorage folder when available.
 */
async function importCursorDbBundle(bundle, { quiet = false } = {}) {
  const mainFile = await asMarvisBlob(bundle?.main);
  if (!mainFile) {
    if (!quiet) status(tr('cursorDirEmpty') || tr('failed'));
    return { sessions: 0, failedFiles: 1 };
  }
  const walFile = await asMarvisBlob(bundle?.wal);
  const shmFile = await asMarvisBlob(bundle?.shm);
  const name = String(bundle?.fileName || mainFile.name || 'state.vscdb');
  const size = Number(mainFile.size) || 0;
  const walSize = Number(walFile?.size) || 0;
  const mb = Math.round(size / (1024 * 1024));
  const hasWal = walSize > 0;

  const fpCheck = await checkDbBundleUnchanged({
    product: 'cursor',
    main: mainFile,
    wal: walFile,
    shm: shmFile,
    parserVersion: DB_PARSER_VERSION,
  });
  if (fpCheck.skipped) {
    const now = Date.now();
    await markSourceSyncedFromStamp(AUTO_CURSOR_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: 0,
        updatedSessions: 0,
        scannedFiles: 1,
        skippedUnchanged: 1,
        hasWal,
        consistency: hasWal ? 'paired' : 'main-only',
      },
    });
    if (!quiet) status(tr('importDoneShort') || '已同步', { force: true });
    return { sessions: 0, added: 0, updated: 0, scannedFiles: 1, skippedUnchanged: 1, hasWal };
  }

  if (!quiet) {
    status(
      fillTpl(
        tr(hasWal ? 'cursorDbReadingWal' : 'cursorDbReading') ||
          (hasWal
            ? '正在按页读取 Cursor database（state.vscdb ≈ {mb} MB + WAL）…'
            : '正在按页读取 Cursor state.vscdb（约 {mb} MB）…'),
        { mb: String(mb || '?') },
      ),
      { force: true },
    );
    if (!hasWal && size > 200 * 1024 * 1024) {
      status(
        tr('cursorDbNoWalHint') ||
          '未找到 state.vscdb-wal：最新未落盘消息可能缺失。请同时选中 WAL。',
        { force: true },
      );
    }
  }
  if (importBusy) {
    if (quiet) return { sessions: 0 };
    const idle = await waitForImportIdle();
    if (!idle || importBusy) {
      status(tr('loading'), { force: true });
      return { sessions: 0 };
    }
  }
  if (!quiet) await releaseMemoryClearHold();
  else if (await isMemoryClearHoldActive()) return { sessions: 0 };

  importBusy = true;
  importChipHidden = false;
  setImportChip({
    text: fillTpl(tr('cursorDbReading') || '正在读取 Cursor state.vscdb（约 {mb} MB）…', {
      mb: String(mb || '?'),
    }),
    ratio: 0.05,
    forceShow: true,
  });
  let createdSessions = 0;
  let updatedSessions = 0;
  let sessions = 0;
  let opened = null;
  try {
    opened = await openCursorDbFromBlobs({
      main: mainFile,
      wal: walFile,
      shm: shmFile,
      fileName: name,
    });
    const openConsistency =
      opened.consistency ||
      (opened.openedWithWal ? 'paired' : hasWal ? 'wal-fallback' : 'main-only');
    if (opened.fellBackMainOnly && !quiet) {
      status(
        tr('cursorDbNoWalHint') ||
          '带 WAL 打开失败，改用仅 state.vscdb（可能缺少最新消息）…',
        { force: true },
      );
    }
    setImportChip({
      text: fillTpl(tr('cursorDbParsing') || '正在解析 Cursor 会话…', {}),
      ratio: 0.2,
    });
    const MSG_CAP = 120_000;
    viewMode = 'memory';
    if (!quiet) closeManage();
    let seen = 0;
    for await (const payload of iterateCursorPayloads(opened.sqlite3, opened.db, {
      onProgress: (i, n) => {
        setImportChip({
          text: fillTpl(tr('importRunning'), { i, n }),
          ratio: 0.2 + (0.7 * i) / Math.max(1, n),
        });
      },
    })) {
      seen += 1;
      const messages = (payload.messages || []).map((m) => ({
        ...m,
        content:
          String(m.content || '').length > MSG_CAP
            ? `${String(m.content).slice(0, MSG_CAP)}\n…`
            : m.content,
      }));
      try {
        const out = await upsertDbPayload(
          { conversation: payload.conversation, messages },
          { consistency: openConsistency, databasePath: name },
        );
        if (out?.skippedCover) continue;
        sessions += 1;
        if (out.created) createdSessions += 1;
        else updatedSessions += 1;
      } catch {
        /* continue */
      }
      if (seen % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const now = Date.now();
    try {
      await chrome.storage.local.set({ [AUTO_CURSOR_JSONL_AT_KEY]: now });
    } catch {
      /* ignore */
    }
    await saveDbFingerprint('cursor', fpCheck.current);
    await markCursorLinked(name);
    await markSourceSyncedFromStamp(AUTO_CURSOR_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: createdSessions,
        updatedSessions: updatedSessions,
        scannedFiles: 1,
        hasWal: !!opened.openedWithWal,
        consistency: openConsistency,
        completeness: openConsistency === 'paired' ? 'full' : 'partial',
        fellBackMainOnly: !!opened.fellBackMainOnly,
      },
    });
    if (!quiet) {
      status(
        fillTpl(tr('importDoneShort') || '已同步 {sessions} 个会话', {
          sessions: String(sessions),
        }),
        { force: true },
      );
    }
    await refresh().catch(() => {});
    return {
      sessions,
      added: createdSessions,
      updated: updatedSessions,
      scannedFiles: 1,
      hasWal: !!opened.openedWithWal,
      consistency: openConsistency,
    };
  } catch (err) {
    if (!quiet) {
      const msg = String(err?.message || err || '');
      if (/wasm|WebAssembly|wa-sqlite|sqljs/i.test(msg)) {
        status(tr('cursorDbSqlFail') || tr('marvisDbSqlFail') || '无法加载 SQLite 解析器', {
          force: true,
        });
      } else if (/memory|array buffer|allocation|oom/i.test(msg)) {
        status(
          fillTpl(
            tr('cursorDbTooLarge') ||
              '读取失败（约 {mb} MB）。请确认已同时选中 state.vscdb 与 state.vscdb-wal。',
            { mb: String(mb) },
          ),
          { force: true },
        );
      } else {
        status(syncErrorStatus(err, { product: 'Cursor' }), { force: true });
      }
    }
    return { sessions: 0, failedFiles: 1 };
  } finally {
    if (opened) await closeCursorDb(opened.sqlite3, opened.db);
    importBusy = false;
    setImportChip({ text: '', ratio: 0 });
  }
}

async function importCursorFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonCursorImport;
  if (!parseApi?.buildCursorImportPayloads && !parseApi?.resolveCursorDbBundle) {
    if (!quiet) status(tr('failed'), { force: true });
    return { sessions: 0 };
  }
  // Snapshot FileList immediately — clearing the input later must not lose refs.
  const files = Array.from(fileList || []);
  if (!files.length) {
    if (!quiet) status(tr('cursorDirEmpty') || '未选择文件', { force: true });
    return { sessions: 0 };
  }

  const jsonlFiles = filterProductJsonlFiles('cursor', files);
  const other = files.filter((f) => !/\.jsonl$/i.test(filePathLabel(f)));
  const names = files.map((f) => filePathLabel(f) || '(unnamed)');

  if (!quiet) {
    status(
      fillTpl(tr('cursorDbReading') || '正在读取 Cursor 文件（{n}）…', {
        mb: String(Math.round((Number(files[0]?.size) || 0) / (1024 * 1024)) || '?'),
        n: String(files.length),
      }).replace('{n}', String(files.length)),
      { force: true },
    );
  }

  let totalSessions = 0;
  let added = 0;
  let updated = 0;
  const resolved = resolveProductDbSource('cursor', other);
  if (resolved.error === 'ambiguous_main' && !quiet) {
    status(tr('cursorDirEmpty') || '找到多个数据库，请只选择 state.vscdb', { force: true });
  } else if (resolved.error === 'main_missing_for_sidecar' && !quiet) {
    status(
      tr('cursorDbNoWalHint') ||
        '只选了 WAL/SHM：请同时选中 state.vscdb（或整个目录）。',
      { force: true },
    );
  } else if (resolved.mainFile) {
    const out = await importCursorDbBundle(
      {
        main: resolved.mainFile,
        wal: resolved.walFile,
        shm: resolved.shmFile,
        fileName: resolved.mainFile.name || 'state.vscdb',
      },
      { quiet },
    );
    totalSessions += out?.sessions || 0;
    added += out?.added || 0;
    updated += out?.updated || 0;
  } else if (other.length && !quiet) {
    const msg =
      (tr('cursorDirEmpty') || '未识别到 state.vscdb') +
      ` · 已选：${names.slice(0, 6).join(', ')}`;
    status(msg, { force: true });
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
  }
  if (jsonlFiles.length && parseApi.buildCursorImportPayloads) {
    const result = await importAgentJsonlFiles(jsonlFiles, {
      quiet,
      buildPayloads: (rows) => parseApi.buildCursorImportPayloads(rows),
      stampKey: AUTO_CURSOR_JSONL_AT_KEY,
    });
    totalSessions += result?.sessions || 0;
    added += result?.added || 0;
    updated += result?.updated || 0;
    const touched =
      (result?.sessions || 0) +
        (result?.added || 0) +
        (result?.updated || 0) +
        (result?.skippedUnchanged || 0) >
      0;
    if (touched) await markCursorLinked(cursorDirName || 'agent-transcripts');
  }
  if (!totalSessions && !resolved.mainFile && !jsonlFiles.length && !quiet) {
    const msg =
      (tr('cursorDirEmpty') || '未找到 Cursor 会话') +
      ` · 已选：${names.slice(0, 6).join(', ')}`;
    status(msg, { force: true });
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
  }
  return { sessions: totalSessions, added, updated, scannedFiles: files.length };
}
async function importCodebuddyFiles(fileList, { quiet = false } = {}) {
  const parseApi = globalThis.LookonCodebuddyImport;
  if (!parseApi?.buildCodebuddyImportPayloads) {
    if (!quiet) status(tr('failed'));
    return;
  }
  return importAgentJsonlFiles(fileList, {
    quiet,
    buildPayloads: (files) => parseApi.buildCodebuddyImportPayloads(files),
    stampKey: AUTO_CODEBUDDY_JSONL_AT_KEY,
  });
}

async function importClaudeFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearClaudeDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const entries = await collectProjectsUuidJsonl(
    dirHandle,
    [],
    0,
    '',
    (n) => globalThis.LookonClaudeImport?.sessionIdFromFileName?.(n) || '',
  );
  if (!entries.length) {
    await markSourceSyncedFromStamp(AUTO_CLAUDE_JSONL_AT_KEY, {
      lastSyncAt: Date.now(),
      lastResult: { scannedFiles: 0, addedSessions: 0, error: 'empty' },
      error: 'empty',
    }).catch(() => {});
    if (!quiet) status(tr('claudeDirEmpty'));
    return;
  }
  await importClaudeFiles(entries.map((entry) => wrapJsonlDirEntry(entry)), { quiet });
}
async function importQwenFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearQwenDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const entries = await collectQwenChatsJsonl(dirHandle);
  if (!entries.length) {
    if (!quiet) status(tr('qwenDirEmpty'));
    return;
  }
  await importQwenFiles(entries.map((entry) => wrapJsonlDirEntry(entry)), { quiet });
}
function pickSiblingCursorSidecar(list, mainName, kind) {
  const base = String(mainName || 'state.vscdb')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '');
  const want = `${base}-${kind}`.toLowerCase();
  const hits = (list || []).filter((e) => {
    const n = String(e.name || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    return n === want || n.endsWith(`-${kind}`);
  });
  return hits[0] || null;
}

async function importCursorFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearCursorDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  // Prefer state.vscdb (+ WAL) when present; otherwise agent-transcripts JSONL.
  const found = await collectCursorGlobalStorageFiles(dirHandle);
  if (found.db.length) {
    const dbEntry = found.db[0];
    const walEntry = pickSiblingCursorSidecar(found.wal, dbEntry.name, 'wal');
    const shmEntry = pickSiblingCursorSidecar(found.shm, dbEntry.name, 'shm');
    await importCursorDbBundle(
      {
        main: dbEntry.handle,
        wal: walEntry?.handle || null,
        shm: shmEntry?.handle || null,
        fileName: dbEntry.name || 'state.vscdb',
      },
      { quiet },
    );
    try {
      await saveCursorDirHandle(dirHandle);
    } catch {
      /* ignore */
    }
    return;
  }
  const entries = await collectCursorTranscriptJsonl(dirHandle);
  if (!entries.length) {
    if (!quiet) status(tr('cursorDirEmpty'));
    return;
  }
  await importCursorFiles(
    entries.map((entry) => wrapJsonlDirEntry(entry)),
    { quiet },
  );
}

/**
 * AppData file multi-select — only state.vscdb + WAL (≈2 files).
 * Never webkitdirectory: Chrome warns「上传数千文件」for globalStorage.
 */
async function importCursorFilePickFlow() {
  // Click FIRST — any await (clipboard) burns the user gesture and Chrome
  // throws / ignores the chooser ("File chooser dialog can only be shown…").
  const opened = tryOpenManualImportPicker('cursor', { directory: false });
  const copied = await copyCursorGlobalStoragePath().catch(() => false);
  if (!opened) {
    statusLocalReauth('Cursor', 'cursor');
    return;
  }
  status(
    copied
      ? tr('cursorDirPasteHint') ||
          tr('connectGuideSelectCursor') ||
          '路径已复制 — 粘贴后多选 state.vscdb 与 WAL（不要选整个文件夹）'
      : tr('sourceDetectCursor') || tr('cursorDirPasteHint'),
    { force: true },
  );
}

/** First connect: precise file multi-select (Chrome blocks AppData directory picker). */
async function importCursorConnectFlow() {
  await importCursorFilePickFlow();
}

/**
 * Cursor interactive pick — file multi-select only.
 * Never call showDirectoryPicker / webkitdirectory on AppData.
 */
async function importCursorDirPickFlow() {
  await importCursorFilePickFlow();
}
async function importCodebuddyFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearCodebuddyDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const entries = await collectProjectsUuidJsonl(
    dirHandle,
    [],
    0,
    '',
    (n) => globalThis.LookonCodebuddyImport?.sessionIdFromFileName?.(n) || '',
  );
  if (!entries.length) {
    if (!quiet) status(tr('codebuddyDirEmpty'));
    return;
  }
  await importCodebuddyFiles(entries.map((entry) => wrapJsonlDirEntry(entry)), { quiet });
}

async function markClaudeLocalNeedAuth() {
  await ensureBuiltinSourceRecord('claude', {
    status: 'need_auth',
    error: 'need_auth',
    needsReauth: true,
    permission: 'denied',
  }).catch(() => {});
}

async function importClaudeDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  if (!quiet) status(tr('loading'));
  try {
    let handle = forcePick ? null : await loadClaudeDirHandle();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearClaudeDirHandle();
      handle = null;
    }
    if (handle && !(await ensureDirPermission(handle, { interactive: !quiet }))) {
      // Persist need_auth before return so syncSourceById finally won't write connected.
      await markClaudeLocalNeedAuth();
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('Claude Code', 'claude');
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('Claude Code', 'claude');
        await markClaudeLocalNeedAuth();
        return;
      }
      handle = await pickNamedDirectory({
        pickerId: CLAUDE_PICKER_ID,
        pathHint: claudeProjectsPathHint,
        pasteKey: 'claudeDirPasteHint',
        loadPrev: loadClaudeDirHandle,
        saveHandle: saveClaudeDirHandle,
        clearHandle: clearClaudeDirHandle,
        likelyName: isLikelyClaudeName,
        compatType: 'claude',
      });
      if (!handle) return;
    }
    await importClaudeFromDirectory(handle, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    const msg = syncErrorStatus(err, { product: 'Claude Code' });
    const isPerm =
      err?.name === 'NotAllowedError' ||
      err?.name === 'SecurityError' ||
      err?.message === 'need_auth' ||
      err?.message === 'permission';
    if (isPerm) {
      await markClaudeLocalNeedAuth();
      status(msg, { force: true, family: 'claude' });
      return;
    }
    status(msg, { force: true });
  }
}
async function importQwenDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  if (!quiet) status(tr('loading'));
  try {
    let handle = forcePick ? null : await loadQwenDirHandle();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearQwenDirHandle();
      handle = null;
    }
    if (handle && !(await ensureDirPermission(handle, { interactive: !quiet }))) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('Qwen Code', 'qwen');
        await ensureBuiltinSourceRecord('qwen', { status: 'need_auth', error: 'need_auth' }).catch(() => {});
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('Qwen Code', 'qwen');
        await ensureBuiltinSourceRecord('qwen', {
          status: 'need_auth',
          error: 'need_auth',
          needsReauth: true,
        }).catch(() => {});
        return;
      }
      handle = await pickNamedDirectory({
        pickerId: QWEN_PICKER_ID,
        pathHint: qwenProjectsPathHint,
        pasteKey: 'qwenDirPasteHint',
        loadPrev: loadQwenDirHandle,
        saveHandle: saveQwenDirHandle,
        clearHandle: clearQwenDirHandle,
        likelyName: isLikelyQwenName,
        compatType: 'qwen',
        // Product root: must resolve to real chats/*.jsonl, not just a named empty folder.
        validate: async (h) => (await collectQwenChatsJsonl(h)).length > 0,
      });
      if (!handle) return;
    }
    await importQwenFromDirectory(handle, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'Qwen Code' }));
  }
}
async function importCursorDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  try {
    if (quiet) {
      const handle = await loadCursorDirHandle();
      if (!handle || isLikelyDocumentsFolder(handle.name)) return;
      if (!(await ensureDirPermission(handle, { interactive: false }))) return;
      await importCursorFromDirectory(handle, { quiet: true });
      return;
    }

    // Explicit re-pick (connect guide / reauth click) — chooser must open under that gesture.
    if (forcePick) {
      await importCursorFilePickFlow();
      return;
    }

    // Hero「更新」: reuse linked folder only. Never open a chooser after awaits
    // (would throw "File chooser dialog can only be shown with a user activation").
    const handle = await loadCursorDirHandle();
    if (handle && !isLikelyDocumentsFolder(handle.name)) {
      if (await ensureDirPermission(handle, { interactive: true })) {
        await importCursorFromDirectory(handle, { quiet: false });
        return;
      }
      statusLocalReauth('Cursor', 'cursor');
      await ensureBuiltinSourceRecord('cursor', {
        status: 'need_auth',
        error: 'need_auth',
        needsReauth: true,
      }).catch(() => {});
      return;
    }
    status(
      tr('cursorDirPasteHint') || tr('sourceDetectCursor') || '请在「管理 AI」连接 Cursor 本机数据',
      { force: true },
    );
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'Cursor' }));
  }
}
async function importCodebuddyDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  if (!quiet) status(tr('loading'));
  try {
    let handle = forcePick ? null : await loadCodebuddyDirHandle();
    if (handle && isLikelyDocumentsFolder(handle.name)) {
      await clearCodebuddyDirHandle();
      handle = null;
    }
    if (handle && !(await ensureDirPermission(handle, { interactive: !quiet }))) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth('CodeBuddy', 'codebuddy');
        await ensureBuiltinSourceRecord('codebuddy', { status: 'need_auth', error: 'need_auth' }).catch(() => {});
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      // Hero「更新」: never open a chooser — reconnect from 管理 AI / reauth status.
      if (!forcePick) {
        statusLocalReauth('CodeBuddy', 'codebuddy');
        await ensureBuiltinSourceRecord('codebuddy', {
          status: 'need_auth',
          error: 'need_auth',
          needsReauth: true,
        }).catch(() => {});
        return;
      }
      // Windows: avoid showDirectoryPicker「含有系统文件」; open compat on this click.
      if (preferJsonlCompatDirectoryPicker()) {
        openJsonlDirectoryCompatPicker('codebuddy');
        return;
      }
      handle = await pickNamedDirectory({
        pickerId: CODEBUDDY_PICKER_ID,
        pathHint: codebuddyProjectsPathHint,
        pasteKey: 'codebuddyDirPasteHint',
        loadPrev: loadCodebuddyDirHandle,
        saveHandle: saveCodebuddyDirHandle,
        clearHandle: clearCodebuddyDirHandle,
        likelyName: isLikelyCodebuddyName,
        compatType: 'codebuddy',
        validate: async (h) =>
          (
            await collectProjectsUuidJsonl(
              h,
              [],
              0,
              '',
              (n) => globalThis.LookonCodebuddyImport?.sessionIdFromFileName?.(n) || '',
            )
          ).length > 0,
      });
      if (!handle) return;
    }
    await importCodebuddyFromDirectory(handle, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'CodeBuddy' }));
  }
}

async function maybeAutoSyncClaude() {
  if (!autoClaudeJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_CLAUDE_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_CLAUDE_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  let handle = await loadClaudeDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importClaudeDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}
async function maybeAutoSyncQwen() {
  if (!autoQwenJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_QWEN_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_QWEN_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadQwenDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importQwenDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}

const OPENCODE_DIR_KEY = 'opencode-db-v1';
let opencodeDirName = '';
const opencodeNameRef = {
  get value() {
    return opencodeDirName;
  },
  set value(v) {
    opencodeDirName = v;
  },
};

function opencodeDataPathHint() {
  return '%USERPROFILE%\\.local\\share\\opencode';
}

async function copyOpencodeDataPath() {
  const path = opencodeDataPathHint();
  try {
    await navigator.clipboard.writeText(path);
    return true;
  } catch {
    return false;
  }
}

function isLikelyOpencodeName(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  return n === 'opencode' || n === 'share' || n.includes('opencode');
}

async function clearOpencodeDirHandle() {
  return clearNamedDirHandle(OPENCODE_DIR_KEY, 'opencode', 'lookon_opencode_dir_name', opencodeNameRef);
}
async function saveOpencodeDirHandle(handle) {
  return saveNamedDirHandle(
    OPENCODE_DIR_KEY,
    'opencode',
    'lookon_opencode_dir_name',
    opencodeNameRef,
    handle,
    SOURCE_ADAPTERS.opencode.pathHintDisplay,
  );
}
async function loadOpencodeDirHandle() {
  return loadNamedDirHandle(OPENCODE_DIR_KEY);
}

async function markOpencodeLinked(displayName) {
  const name = String(displayName || opencodeDirName || 'opencode').trim() || 'opencode';
  opencodeDirName = name;
  await chrome.storage.local.set({ lookon_opencode_dir_name: name }).catch(() => {});
  await ensureBuiltinSourceRecord('opencode', {
    displayName: name,
    rootPath: SOURCE_ADAPTERS.opencode.pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    permission: 'granted',
    error: null,
    lastSyncAt: Date.now(),
  }).catch(() => {});
  await markAgentVisited('opencode').catch(() => {});
  finishConnectGuideSuccess('opencode');
  paintSourcesCenter();
}

/**
 * Import OpenCode opencode.db via wa-sqlite Blob VFS (same pattern as Cursor).
 */
async function importOpencodeDbBundle(bundle, { quiet = false } = {}) {
  const mainFile = await asMarvisBlob(bundle?.main);
  if (!mainFile) {
    if (!quiet) status(tr('opencodeDirEmpty') || tr('failed'));
    return { sessions: 0, failedFiles: 1 };
  }
  const walFile = await asMarvisBlob(bundle?.wal);
  const shmFile = await asMarvisBlob(bundle?.shm);
  const name = String(bundle?.fileName || mainFile.name || 'opencode.db');
  const size = Number(mainFile.size) || 0;
  const walSize = Number(walFile?.size) || 0;
  const mb = Math.round(size / (1024 * 1024));
  const hasWal = walSize > 0;

  const fpCheck = await checkDbBundleUnchanged({
    product: 'opencode',
    main: mainFile,
    wal: walFile,
    shm: shmFile,
    parserVersion: DB_PARSER_VERSION,
  });
  if (fpCheck.skipped) {
    const now = Date.now();
    await markSourceSyncedFromStamp(AUTO_OPENCODE_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: 0,
        updatedSessions: 0,
        scannedFiles: 1,
        skippedUnchanged: 1,
        hasWal,
        consistency: hasWal ? 'paired' : 'main-only',
      },
    });
    if (!quiet) status(tr('importDoneShort') || '已同步', { force: true });
    return { sessions: 0, added: 0, updated: 0, scannedFiles: 1, skippedUnchanged: 1, hasWal };
  }

  if (!quiet) {
    status(
      fillTpl(
        tr(hasWal ? 'opencodeDbReadingWal' : 'opencodeDbReading') ||
          (hasWal
            ? '正在按页读取 OpenCode database（opencode.db ≈ {mb} MB + WAL）…'
            : '正在按页读取 OpenCode opencode.db（约 {mb} MB）…'),
        { mb: String(mb || '?') },
      ),
      { force: true },
    );
    if (!hasWal && size > 50 * 1024 * 1024) {
      status(
        tr('opencodeDbNoWalHint') ||
          '未找到 opencode.db-wal：最新未落盘消息可能缺失。请同时选中 WAL。',
        { force: true },
      );
    }
  }
  if (importBusy) {
    if (quiet) return { sessions: 0 };
    const idle = await waitForImportIdle();
    if (!idle || importBusy) {
      status(tr('loading'), { force: true });
      return { sessions: 0 };
    }
  }
  if (!quiet) await releaseMemoryClearHold();
  else if (await isMemoryClearHoldActive()) return { sessions: 0 };

  importBusy = true;
  importChipHidden = false;
  setImportChip({
    text: fillTpl(tr('opencodeDbReading') || '正在读取 OpenCode opencode.db（约 {mb} MB）…', {
      mb: String(mb || '?'),
    }),
    ratio: 0.05,
    forceShow: true,
  });
  let createdSessions = 0;
  let updatedSessions = 0;
  let sessions = 0;
  let opened = null;
  try {
    opened = await openOpencodeDbFromBlobs({
      main: mainFile,
      wal: walFile,
      shm: shmFile,
      fileName: name,
    });
    const openConsistency =
      opened.consistency ||
      (opened.openedWithWal ? 'paired' : hasWal ? 'wal-fallback' : 'main-only');
    if (opened.fellBackMainOnly && !quiet) {
      status(
        tr('opencodeDbNoWalHint') ||
          '带 WAL 打开失败，改用仅 opencode.db（可能缺少最新消息）…',
        { force: true },
      );
    }
    setImportChip({
      text: fillTpl(tr('opencodeDbParsing') || '正在解析 OpenCode 会话…', {}),
      ratio: 0.2,
    });
    const MSG_CAP = 120_000;
    viewMode = 'memory';
    if (!quiet) closeManage();
    let seen = 0;
    for await (const payload of iterateOpencodePayloads(opened.sqlite3, opened.db, {
      fileName: name,
      onProgress: (i, n) => {
        setImportChip({
          text: fillTpl(tr('importRunning'), { i, n }),
          ratio: 0.2 + (0.7 * i) / Math.max(1, n),
        });
      },
    })) {
      seen += 1;
      const messages = (payload.messages || []).map((m) => ({
        ...m,
        content:
          String(m.content || '').length > MSG_CAP
            ? `${String(m.content).slice(0, MSG_CAP)}\n…`
            : m.content,
      }));
      try {
        const out = await upsertDbPayload(
          { conversation: payload.conversation, messages },
          { consistency: openConsistency, databasePath: name },
        );
        if (out?.skippedCover) continue;
        sessions += 1;
        if (out.created) createdSessions += 1;
        else updatedSessions += 1;
      } catch {
        /* continue */
      }
      if (seen % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const now = Date.now();
    try {
      await chrome.storage.local.set({ [AUTO_OPENCODE_JSONL_AT_KEY]: now });
    } catch {
      /* ignore */
    }
    await saveDbFingerprint('opencode', fpCheck.current);
    await markOpencodeLinked(name);
    await markSourceSyncedFromStamp(AUTO_OPENCODE_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: createdSessions,
        updatedSessions: updatedSessions,
        scannedFiles: 1,
        hasWal: !!opened.openedWithWal,
        consistency: openConsistency,
        completeness: openConsistency === 'paired' ? 'full' : 'partial',
        fellBackMainOnly: !!opened.fellBackMainOnly,
      },
    });
    if (!quiet) {
      if (!sessions) {
        status(
          hasWal
            ? tr('opencodeDirEmpty') ||
                '未解析到 OpenCode 会话（请确认选的是 .local\\share\\opencode 下的库）'
            : tr('opencodeDbNoWalHint') ||
                '未找到会话。请同时多选 opencode.db 与 opencode.db-wal 后重试。',
          { force: true },
        );
      } else {
        status(
          fillTpl(tr('importDoneShort') || '已同步 {sessions} 个会话', {
            sessions: String(sessions),
          }),
          { force: true },
        );
      }
    }
    await refresh().catch(() => {});
    return {
      sessions,
      added: createdSessions,
      updated: updatedSessions,
      scannedFiles: 1,
      hasWal: !!opened.openedWithWal,
      consistency: openConsistency,
    };
  } catch (err) {
    if (!quiet) {
      const msg = String(err?.message || err || '');
      if (/wasm|WebAssembly|wa-sqlite|sqljs/i.test(msg)) {
        status(tr('opencodeDbSqlFail') || tr('cursorDbSqlFail') || '无法加载 SQLite 解析器', {
          force: true,
        });
      } else {
        status(syncErrorStatus(err, { product: 'OpenCode' }), { force: true });
      }
    }
    return { sessions: 0, failedFiles: 1 };
  } finally {
    if (opened) await closeOpencodeDb(opened.sqlite3, opened.db);
    importBusy = false;
    setImportChip({ text: '', ratio: 0 });
  }
}

async function importOpencodeFiles(fileList, { quiet = false } = {}) {
  const files = Array.from(fileList || []);
  if (!files.length) {
    if (!quiet) status(tr('opencodeDirEmpty') || '未选择文件', { force: true });
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0 };
  }
  const resolved = resolveProductDbSource('opencode', files);
  if (resolved.error === 'ambiguous_main' && !quiet) {
    status(tr('opencodeDirEmpty') || '找到多个数据库，请只选择 opencode.db', { force: true });
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0, failedFiles: 1 };
  }
  if (resolved.error === 'main_missing_for_sidecar' && !quiet) {
    status(
      tr('opencodeDbNoWalHint') ||
        '只选了 WAL/SHM：请同时选中 opencode.db（或整个目录）。',
      { force: true },
    );
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0, failedFiles: 1 };
  }
  if (!resolved.mainFile) {
    if (!quiet) {
      const names = files.map((f) => f?.name || '(unnamed)').slice(0, 6).join(', ');
      status((tr('opencodeDirEmpty') || '未识别到 opencode.db') + ` · 已选：${names}`, {
        force: true,
      });
    }
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0, failedFiles: 1 };
  }
  return importOpencodeDbBundle(
    {
      main: resolved.mainFile,
      wal: resolved.walFile,
      shm: resolved.shmFile,
      fileName: resolved.mainFile.name || 'opencode.db',
    },
    { quiet },
  );
}

async function collectOpencodeLocalFiles(dirHandle, out = { db: [], wal: [], shm: [] }, depth = 0) {
  if (!dirHandle || depth > 4) return out;
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === 'file') {
      if (looksLikeOpencodeDbName(name)) out.db.push({ name, handle });
      else if (looksLikeOpencodeWalName(name)) out.wal.push({ name, handle });
      else if (looksLikeOpencodeShmName(name)) out.shm.push({ name, handle });
    } else if (handle.kind === 'directory' && name !== 'node_modules' && name !== '.git') {
      await collectOpencodeLocalFiles(handle, out, depth + 1);
    }
  }
  return out;
}

async function importOpencodeFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearOpencodeDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const found = await collectOpencodeLocalFiles(dirHandle);
  if (!found.db.length) {
    if (!quiet) status(tr('opencodeDirEmpty'));
    return { sessions: 0 };
  }
  const main = found.db[0];
  const wal = found.wal[0] || null;
  const shm = found.shm[0] || null;
  const out = await importOpencodeDbBundle(
    {
      main: main.handle,
      wal: wal?.handle || null,
      shm: shm?.handle || null,
      fileName: main.name || 'opencode.db',
    },
    { quiet },
  );
  try {
    await saveOpencodeDirHandle(dirHandle);
  } catch {
    /* ignore */
  }
  return out;
}

async function importOpencodeFilePickFlow() {
  // Precise multi-select — never webkitdirectory (Chrome「上传数千文件」scare).
  const opened = tryOpenManualImportPicker('opencode', { directory: false });
  const copied = await copyOpencodeDataPath().catch(() => false);
  if (!opened) {
    statusLocalReauth('OpenCode', 'opencode');
    return;
  }
  status(
    copied ? tr('opencodeDirPasteHint') : tr('sourceDetectOpencode') || tr('opencodeDirPasteHint'),
    { force: true },
  );
}

async function dirHasOpencodeDbQuick(dirHandle) {
  try {
    const found = await collectOpencodeLocalFiles(dirHandle);
    return !!found.db.length;
  } catch {
    return false;
  }
}

async function importOpencodeConnectFlow() {
  await importOpencodeFilePickFlow();
}

/**
 * OpenCode interactive pick — file multi-select (opencode.db + WAL), same as Cursor.
 * Never prefer showDirectoryPicker: sync was burning the click gesture and
 * surfacing a false「电脑版需要重新授权」with 正在同步 1/1 and no sessions.
 */
async function importOpencodeDirPickFlow() {
  await importOpencodeFilePickFlow();
}

async function importOpencodeDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  try {
    if (quiet) {
      const handle = await loadOpencodeDirHandle();
      if (!handle || isLikelyDocumentsFolder(handle.name)) return;
      if (!(await ensureDirPermission(handle, { interactive: false }))) return;
      await importOpencodeFromDirectory(handle, { quiet: true });
      return;
    }

    if (forcePick) {
      await importOpencodeFilePickFlow();
      return;
    }

    // Hero「更新」: linked folder only — never open a chooser after awaits.
    const handle = await loadOpencodeDirHandle();
    if (handle && !isLikelyDocumentsFolder(handle.name)) {
      if (await ensureDirPermission(handle, { interactive: true })) {
        await importOpencodeFromDirectory(handle, { quiet: false });
        return;
      }
      statusLocalReauth('OpenCode', 'opencode');
      await ensureBuiltinSourceRecord('opencode', {
        status: 'need_auth',
        error: 'need_auth',
        needsReauth: true,
      }).catch(() => {});
      return;
    }
    status(
      tr('opencodeDirPasteHint') ||
        tr('sourceDetectOpencode') ||
        '请在「管理 AI」连接 OpenCode 本机数据',
      { force: true },
    );
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'OpenCode' }));
  }
}

async function maybeAutoSyncOpencode() {
  if (!autoOpencodeJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_OPENCODE_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_OPENCODE_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadOpencodeDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importOpencodeDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}


const ORCA_DIR_KEY = 'orca-journal-v1';
let orcaDirName = '';
const orcaNameRef = {
  get value() {
    return orcaDirName;
  },
  set value(v) {
    orcaDirName = v;
  },
};

function orcaDataPathHint() {
  return '%APPDATA%\\orca';
}

async function copyOrcaDataPath() {
  const path = orcaDataPathHint();
  try {
    await navigator.clipboard.writeText(path);
  } catch {
    return false;
  }
  return true;
}

function isLikelyOrcaName(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  return n === 'orca' || n === 'orca-dev' || n.includes('orca');
}

async function clearOrcaDirHandle() {
  return clearNamedDirHandle(ORCA_DIR_KEY, 'orca', 'lookon_orca_dir_name', orcaNameRef);
}
async function saveOrcaDirHandle(handle) {
  return saveNamedDirHandle(
    ORCA_DIR_KEY,
    'orca',
    'lookon_orca_dir_name',
    orcaNameRef,
    handle,
    SOURCE_ADAPTERS.orca.pathHintDisplay,
  );
}
async function loadOrcaDirHandle() {
  return loadNamedDirHandle(ORCA_DIR_KEY);
}

async function markOrcaLinked(displayName) {
  const name = String(displayName || orcaDirName || 'orca').trim() || 'orca';
  orcaDirName = name;
  await chrome.storage.local.set({ lookon_orca_dir_name: name }).catch(() => {});
  await ensureBuiltinSourceRecord('orca', {
    displayName: name,
    rootPath: SOURCE_ADAPTERS.orca.pathHintDisplay,
    status: 'connected',
    needsReauth: false,
    permission: 'granted',
    error: null,
    lastSyncAt: Date.now(),
  }).catch(() => {});
  await markAgentVisited('orca').catch(() => {});
  finishConnectGuideSuccess('orca');
  paintSourcesCenter();
}

/**
 * Import Orca agent-session-journal.db via wa-sqlite Blob VFS (read-only).
 * Missing journal is soft: caller should fall back to Claude/Codex/OpenCode adapters.
 */
async function importOrcaDbBundle(bundle, { quiet = false } = {}) {
  const mainFile = await asMarvisBlob(bundle?.main);
  if (!mainFile) {
    if (!quiet) status(tr('orcaDirEmpty') || tr('failed'));
    return { sessions: 0, failedFiles: 1 };
  }
  const walFile = await asMarvisBlob(bundle?.wal);
  const shmFile = await asMarvisBlob(bundle?.shm);
  const name = String(bundle?.fileName || mainFile.name || 'agent-session-journal.db');
  const size = Number(mainFile.size) || 0;
  const walSize = Number(walFile?.size) || 0;
  const mb = Math.round(size / (1024 * 1024));
  const hasWal = walSize > 0;

  const fpCheck = await checkDbBundleUnchanged({
    product: 'orca',
    main: mainFile,
    wal: walFile,
    shm: shmFile,
    parserVersion: ORCA_PARSER_VERSION,
  });
  if (fpCheck.skipped) {
    const now = Date.now();
    await markSourceSyncedFromStamp(AUTO_ORCA_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: 0,
        updatedSessions: 0,
        scannedFiles: 1,
        skippedUnchanged: 1,
        hasWal,
        consistency: hasWal ? 'paired' : 'main-only',
      },
    });
    if (!quiet) status(tr('importDoneShort') || '已同步', { force: true });
    return { sessions: 0, added: 0, updated: 0, scannedFiles: 1, skippedUnchanged: 1, hasWal };
  }

  if (!quiet) {
    status(
      fillTpl(
        tr(hasWal ? 'orcaDbReadingWal' : 'orcaDbReading') ||
          (hasWal
            ? '正在按页读取 Orca database（agent-session-journal.db ≈ {mb} MB + WAL）…'
            : '正在按页读取 Orca agent-session-journal.db（约 {mb} MB）…'),
        { mb: String(mb || '?') },
      ),
      { force: true },
    );
    if (!hasWal && size > 50 * 1024 * 1024) {
      status(
        tr('orcaDbNoWalHint') ||
          '未找到 agent-session-journal.db-wal：最新未落盘消息可能缺失。请同时选中 WAL。',
        { force: true },
      );
    }
  }
  if (importBusy) {
    if (quiet) return { sessions: 0 };
    const idle = await waitForImportIdle();
    if (!idle || importBusy) {
      status(tr('loading'), { force: true });
      return { sessions: 0 };
    }
  }
  if (!quiet) await releaseMemoryClearHold();
  else if (await isMemoryClearHoldActive()) return { sessions: 0 };

  importBusy = true;
  importChipHidden = false;
  setImportChip({
    text: fillTpl(tr('orcaDbReading') || '正在读取 Orca agent-session-journal.db（约 {mb} MB）…', {
      mb: String(mb || '?'),
    }),
    ratio: 0.05,
    forceShow: true,
  });
  let createdSessions = 0;
  let updatedSessions = 0;
  let sessions = 0;
  let opened = null;
  try {
    opened = await openOrcaDbFromBlobs({
      main: mainFile,
      wal: walFile,
      shm: shmFile,
      fileName: name,
    });
    const openConsistency =
      opened.consistency ||
      (opened.openedWithWal ? 'paired' : hasWal ? 'wal-fallback' : 'main-only');
    if (opened.fellBackMainOnly && !quiet) {
      status(
        tr('orcaDbNoWalHint') ||
          '带 WAL 打开失败，改用仅 agent-session-journal.db（可能缺少最新消息）…',
        { force: true },
      );
    }
    setImportChip({
      text: fillTpl(tr('orcaDbParsing') || '正在解析 Orca 会话…', {}),
      ratio: 0.2,
    });
    const MSG_CAP = 120_000;
    viewMode = 'memory';
    if (!quiet) closeManage();
    let seen = 0;
    for await (const payload of iterateOrcaPayloads(opened.sqlite3, opened.db, {
      fileName: name,
      consistency: openConsistency,
      onProgress: (i, n) => {
        setImportChip({
          text: fillTpl(tr('importRunning'), { i, n }),
          ratio: 0.2 + (0.7 * i) / Math.max(1, n),
        });
      },
    })) {
      seen += 1;
      const messages = (payload.messages || []).map((m) => ({
        ...m,
        content:
          String(m.content || '').length > MSG_CAP
            ? `${String(m.content).slice(0, MSG_CAP)}\n…`
            : m.content,
      }));
      try {
        const out = await upsertDbPayload(
          { conversation: payload.conversation, messages },
          { consistency: openConsistency, databasePath: name },
        );
        if (out?.skippedCover) continue;
        sessions += 1;
        if (out.created) createdSessions += 1;
        else updatedSessions += 1;
      } catch {
        /* continue */
      }
      if (seen % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const now = Date.now();
    try {
      await chrome.storage.local.set({ [AUTO_ORCA_JSONL_AT_KEY]: now });
    } catch {
      /* ignore */
    }
    await saveDbFingerprint('orca', fpCheck.current);
    await markOrcaLinked(name);
    await markSourceSyncedFromStamp(AUTO_ORCA_JSONL_AT_KEY, {
      lastSyncAt: now,
      lastResult: {
        addedSessions: createdSessions,
        updatedSessions: updatedSessions,
        scannedFiles: 1,
        hasWal: !!opened.openedWithWal,
        consistency: openConsistency,
        completeness: openConsistency === 'paired' ? 'full' : 'partial',
        fellBackMainOnly: !!opened.fellBackMainOnly,
      },
    });
    if (!quiet) {
      if (!sessions) {
        status(
          hasWal
            ? tr('orcaDirEmpty') ||
                '未解析到 Orca 会话（请确认选的是 %APPDATA%\\orca 下的 journal）'
            : tr('orcaDbNoWalHint') ||
                '未找到会话。请同时多选 agent-session-journal.db 与 agent-session-journal.db-wal 后重试。',
          { force: true },
        );
      } else {
        status(
          fillTpl(tr('importDoneShort') || '已同步 {sessions} 个会话', {
            sessions: String(sessions),
          }),
          { force: true },
        );
      }
    }
    await refresh().catch(() => {});
    return {
      sessions,
      added: createdSessions,
      updated: updatedSessions,
      scannedFiles: 1,
      hasWal: !!opened.openedWithWal,
      consistency: openConsistency,
    };
  } catch (err) {
    if (!quiet) {
      const msg = String(err?.message || err || '');
      if (/wasm|WebAssembly|wa-sqlite|sqljs/i.test(msg)) {
        status(tr('orcaDbSqlFail') || tr('cursorDbSqlFail') || '无法加载 SQLite 解析器', {
          force: true,
        });
      } else {
        status(syncErrorStatus(err, { product: 'Orca' }), { force: true });
      }
    }
    return { sessions: 0, failedFiles: 1 };
  } finally {
    if (opened) await closeOrcaDb(opened.sqlite3, opened.db);
    importBusy = false;
    setImportChip({ text: '', ratio: 0 });
  }
}

async function importOrcaFiles(fileList, { quiet = false } = {}) {
  const files = Array.from(fileList || []);
  if (!files.length) {
    if (!quiet) status(tr('orcaDirEmpty') || '未选择文件', { force: true });
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0 };
  }
  const resolved = resolveProductDbSource('orca', files);
  if (resolved.error === 'ambiguous_main' && !quiet) {
    status(tr('orcaDirEmpty') || '找到多个数据库，请只选择 agent-session-journal.db', {
      force: true,
    });
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0, failedFiles: 1 };
  }
  if (resolved.error === 'main_missing_for_sidecar' && !quiet) {
    status(
      tr('orcaDbNoWalHint') ||
        '只选了 WAL/SHM：请同时选中 agent-session-journal.db（或整个目录）。',
      { force: true },
    );
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0, failedFiles: 1 };
  }
  if (!resolved.mainFile) {
    if (!quiet) {
      const names = files.map((f) => f?.name || '(unnamed)').slice(0, 6).join(', ');
      status((tr('orcaDirEmpty') || '未识别到 agent-session-journal.db') + ` · 已选：${names}`, {
        force: true,
      });
    }
    tipConnectGuideIfOpen(connectGuideNoMatchStatus(pathHintFromGuide()));
    return { sessions: 0, failedFiles: 1 };
  }
  return importOrcaDbBundle(
    {
      main: resolved.mainFile,
      wal: resolved.walFile,
      shm: resolved.shmFile,
      fileName: resolved.mainFile.name || 'agent-session-journal.db',
    },
    { quiet },
  );
}

async function collectOrcaLocalFiles(dirHandle, out = { db: [], wal: [], shm: [] }, depth = 0) {
  if (!dirHandle || depth > 4) return out;
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === 'file') {
      if (looksLikeOrcaDbName(name)) out.db.push({ name, handle });
      else if (looksLikeOrcaWalName(name)) out.wal.push({ name, handle });
      else if (looksLikeOrcaShmName(name)) out.shm.push({ name, handle });
    } else if (handle.kind === 'directory' && name !== 'node_modules' && name !== '.git') {
      // Prefer orca / orca-dev leaves but still recurse shallowly.
      await collectOrcaLocalFiles(handle, out, depth + 1);
    }
  }
  return out;
}

async function importOrcaFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearOrcaDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const found = await collectOrcaLocalFiles(dirHandle);
  if (!found.db.length) {
    // Soft miss: journal may be absent when experimentalStructuredNativeChat is off.
    if (!quiet) status(tr('orcaDirEmpty') || tr('emptyMemoryOrca'));
    return { sessions: 0, missingJournal: true };
  }
  const main = found.db[0];
  const wal = found.wal[0] || null;
  const shm = found.shm[0] || null;
  const out = await importOrcaDbBundle(
    {
      main: main.handle,
      wal: wal?.handle || null,
      shm: shm?.handle || null,
      fileName: main.name || 'agent-session-journal.db',
    },
    { quiet },
  );
  try {
    await saveOrcaDirHandle(dirHandle);
  } catch {
    /* ignore */
  }
  return out;
}

async function importOrcaFilePickFlow() {
  // Precise multi-select — never webkitdirectory (Chrome「上传数千文件」scare).
  const opened = tryOpenManualImportPicker('orca', { directory: false });
  const copied = await copyOrcaDataPath().catch(() => false);
  if (!opened) {
    statusLocalReauth('Orca', 'orca');
    return;
  }
  status(copied ? tr('orcaDirPasteHint') : tr('sourceDetectOrca') || tr('orcaDirPasteHint'), {
    force: true,
  });
}

async function importOrcaConnectFlow() {
  await importOrcaFilePickFlow();
}

async function importOrcaDirPickFlow() {
  await importOrcaFilePickFlow();
}

async function importOrcaDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  try {
    if (quiet) {
      const handle = await loadOrcaDirHandle();
      if (!handle || isLikelyDocumentsFolder(handle.name)) return;
      if (!(await ensureDirPermission(handle, { interactive: false }))) return;
      await importOrcaFromDirectory(handle, { quiet: true });
      return;
    }

    if (forcePick) {
      await importOrcaFilePickFlow();
      return;
    }

    // Hero「更新」: linked folder only — never open a chooser after awaits.
    const handle = await loadOrcaDirHandle();
    if (handle && !isLikelyDocumentsFolder(handle.name)) {
      if (await ensureDirPermission(handle, { interactive: true })) {
        await importOrcaFromDirectory(handle, { quiet: false });
        return;
      }
      statusLocalReauth('Orca', 'orca');
      await ensureBuiltinSourceRecord('orca', {
        status: 'need_auth',
        error: 'need_auth',
        needsReauth: true,
      }).catch(() => {});
      return;
    }
    status(
      tr('orcaDirPasteHint') || tr('sourceDetectOrca') || '请在「管理 AI」连接 Orca 本机数据',
      { force: true },
    );
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'Orca' }));
  }
}

async function maybeAutoSyncOrca() {
  if (!autoOrcaJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_ORCA_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_ORCA_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadOrcaDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importOrcaDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}




async function maybeAutoSyncCursor() {
  if (!autoCursorJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_CURSOR_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_CURSOR_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadCursorDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importCursorDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}
async function maybeAutoSyncCodebuddy() {
  if (!autoCodebuddyJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_CODEBUDDY_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_CODEBUDDY_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadCodebuddyDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importCodebuddyDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}

/**
 * Collect Marvis data.db (+ wal/shm) and optional marvis_qa.jsonl under a folder.
 * @returns {Promise<{ db: object[], wal: object[], shm: object[], jsonl: object[] }>}
 */
async function collectMarvisLocalFiles(
  dirHandle,
  out = { db: [], wal: [], shm: [], jsonl: [] },
  depth = 0,
  pathPrefix = '',
) {
  if (!dirHandle || depth > 8) return out;
  if (out.db.length >= 8 && out.jsonl.length >= 40) return out;
  const parseApi = globalThis.LookonMarvisImport;
  const subdirs = [];
  for await (const [name, handle] of dirHandle.entries()) {
    if (handle.kind === 'file') {
      const rel = pathPrefix ? `${pathPrefix}/${name}` : name;
      if (parseApi?.looksLikeMarvisWalName?.(name) || /-(wal)$/i.test(name)) {
        out.wal.push({ name: rel, handle, path: rel });
      } else if (parseApi?.looksLikeMarvisShmName?.(name) || /-(shm)$/i.test(name)) {
        out.shm.push({ name: rel, handle, path: rel });
      } else if (
        parseApi?.looksLikeMarvisDbName?.(name) ||
        /^data\.db$/i.test(name) ||
        /\.(db|sqlite3?)$/i.test(name)
      ) {
        out.db.push({
          name: rel,
          handle,
          path: rel,
          prefer: /^data\.db$/i.test(name) ? 2 : 1,
        });
      } else if (/\.jsonl$/i.test(name)) {
        out.jsonl.push({
          name: rel,
          handle,
          path: rel,
          prefer: /marvis[_-]?qa/i.test(name),
        });
      }
    } else if (handle.kind === 'directory') {
      if (
        name === 'node_modules' ||
        name === '.git' ||
        name === 'Cache' ||
        name === 'GPUCache' ||
        name === 'Code Cache' ||
        name === 'blob_storage'
      ) {
        continue;
      }
      subdirs.push([name, handle]);
    }
  }
  out.db.sort((a, b) => (b.prefer || 0) - (a.prefer || 0));
  out.jsonl.sort((a, b) => Number(!!b.prefer) - Number(!!a.prefer));
  for (const [name, handle] of subdirs) {
    if (out.db.length >= 8 && out.jsonl.length >= 40) break;
    await collectMarvisLocalFiles(
      handle,
      out,
      depth + 1,
      pathPrefix ? `${pathPrefix}/${name}` : name,
    );
  }
  return out;
}

async function collectMarvisQaJsonl(dirHandle) {
  const found = await collectMarvisLocalFiles(dirHandle);
  return [...found.db, ...found.wal, ...found.shm, ...found.jsonl];
}

function pickSiblingSidecar(list, mainName, kind) {
  const base = String(mainName || 'data.db')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '');
  const want = `${base}-${kind}`.toLowerCase();
  const hits = (list || []).filter((e) => {
    const n = String(e.name || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    return n === want || n.endsWith(`-${kind}`);
  });
  return hits[0] || null;
}

async function rememberMarvisSourcePath(dirHandle) {
  if (!dirHandle) return;
  try {
    // Optional marker (Desktop copy script only). Prefer AppData in-place picks.
    const fh = await dirHandle.getFileHandle('LOOKON_IMPORT_PATH.txt');
    const file = await fh.getFile();
    const text = String((await file.text()) || '')
      .trim()
      .split(/\r?\n/)[0] || '';
    if (/^[A-Za-z]:\\/.test(text)) {
      await chrome.storage.local.set({ lookon_marvis_source_path: text });
    }
  } catch {
    /* marker optional */
  }
}

async function importMarvisFromDirectory(dirHandle, { quiet = false } = {}) {
  if (isLikelyDocumentsFolder(dirHandle?.name)) {
    await clearMarvisDirHandle();
    if (!quiet) status(tr('codexDirWrong'));
    return;
  }
  const found = await collectMarvisLocalFiles(dirHandle);
  if (!found.db.length && !found.jsonl.length) {
    if (!quiet) status(tr('marvisDirEmpty'));
    return;
  }
  // Prefer data.db + sibling wal/shm; fall back to marvis_qa.jsonl only if no db.
  if (found.db.length) {
    const dbEntry = found.db[0];
    const walEntry = pickSiblingSidecar(found.wal, dbEntry.name, 'wal');
    const shmEntry = pickSiblingSidecar(found.shm, dbEntry.name, 'shm');
    await importMarvisDbBundle(
      {
        main: dbEntry.handle,
        wal: walEntry?.handle || null,
        shm: shmEntry?.handle || null,
        fileName: dbEntry.name || 'data.db',
      },
      { quiet },
    );
    try {
      await saveMarvisDirHandle(dirHandle);
      await rememberMarvisSourcePath(dirHandle);
    } catch {
      /* ignore */
    }
    return;
  }
  const preferred = found.jsonl.filter((e) => e.prefer);
  const todo = preferred.length ? preferred : found.jsonl.slice(0, 8);
  await importMarvisFiles(
    todo.map((entry) => wrapJsonlDirEntry(entry)),
    { quiet },
  );
}

/**
 * Interactive Marvis import — in place AppData file multi-select.
 *
 * Chrome blocks showDirectoryPicker on AppData, but classic <input type=file>
 * can still open AppData files. User pastes %APPDATA%\Tencent\Marvis\User,
 * opens the largest profile's database\, multi-selects data.db + data.db-wal.
 * wa-sqlite pages the Blobs directly; nothing is written to Desktop.
 */
async function importMarvisFilePickFlow() {
  // Click FIRST — await clipboard would burn the user gesture.
  // Precise multi-select of data.db + WAL — never whole-folder webkitdirectory.
  const opened = tryOpenManualImportPicker('marvis', { directory: false });
  const copied = await copyMarvisExportPath().catch(() => false);
  if (!opened) {
    statusLocalReauth('Marvis', 'marvis');
    return;
  }
  status(
    copied
      ? tr('marvisDirPasteHint')
      : tr('sourceDetectMarvis') || tr('marvisDirPasteHint'),
    { force: true },
  );
}

async function dirHasMarvisDbQuick(dirHandle) {
  try {
    const found = await collectMarvisLocalFiles(dirHandle);
    return !!(found.db.length || found.jsonl.length);
  } catch {
    return false;
  }
}

/**
 * Directory picker for Marvis database/ (non-AppData).
 * Cancel → optional AppData file multi-select. Wrong folder keeps status (no auto file spam).
 */
async function importMarvisDirPickFlow({ fileFallbackOnCancel = true } = {}) {
  if (typeof showDirectoryPicker !== 'function') {
    await importMarvisFilePickFlow();
    return;
  }
  try {
    // Do NOT await clipboard before showDirectoryPicker — that burns user activation.
    const handle = await pickNamedDirectory({
      pickerId: SOURCE_ADAPTERS.marvis.pickerId,
      pathHint: marvisExportPathHint,
      pasteKey: 'codexAutoLocateHint',
      loadPrev: loadMarvisDirHandle,
      saveHandle: saveMarvisDirHandle,
      clearHandle: clearMarvisDirHandle,
      likelyName: isLikelyMarvisName,
      hasSessionFiles: dirHasMarvisDbQuick,
    });
    copyMarvisExportPath().catch(() => false);
    if (handle) {
      await importMarvisFromDirectory(handle, { quiet: false });
      return;
    }
    // Wrong/empty pick — status already set by pickNamedDirectory; do not force file dialog.
    status(
      (tr('marvisDirEmpty') ||
        '未找到 data.db。请打开 User 下体积最大的超长用户文件夹 → database，再多选 data.db 与 data.db-wal') +
        ' · AppData 请取消文件夹选择后改用多选 data.db + WAL',
      { force: true },
    );
  } catch (err) {
    if (
      err?.name === 'NotAllowedError' ||
      /user activation/i.test(String(err?.message || ''))
    ) {
      statusLocalReauth('Marvis', 'marvis');
      return;
    }
    if (err?.name === 'AbortError') {
      if (fileFallbackOnCancel) await importMarvisFilePickFlow();
      else status('');
      return;
    }
    throw err;
  }
}

async function importMarvisConnectFlow() {
  // First connect: AppData in-place file pick (directory picker cannot open AppData).
  await importMarvisFilePickFlow();
}

/**
 * Sync / change-dir for Marvis.
 * Interactive change-dir prefers a real directory picker; quiet uses stored handle.
 * File multi-select remains the AppData fallback.
 */
async function importMarvisDirectoryFlow({ forcePick = false, quiet = false } = {}) {
  try {
    if (quiet) {
      const handle = await loadMarvisDirHandle();
      if (!handle || isLikelyDocumentsFolder(handle.name)) return;
      if (!(await ensureDirPermission(handle, { interactive: false }))) return;
      await importMarvisFromDirectory(handle, { quiet: true });
      return;
    }

    if (forcePick) {
      // Prefer file multi-select for AppData (gesture already handled in syncSourceById).
      await importMarvisFilePickFlow();
      return;
    }

    // Hero「更新」: linked folder only — never open a chooser after awaits.
    const handle = await loadMarvisDirHandle();
    if (handle && !isLikelyDocumentsFolder(handle.name)) {
      if (await ensureDirPermission(handle, { interactive: true })) {
        await importMarvisFromDirectory(handle, { quiet: false });
        return;
      }
      statusLocalReauth('Marvis', 'marvis');
      await ensureBuiltinSourceRecord('marvis', {
        status: 'need_auth',
        error: 'need_auth',
        needsReauth: true,
      }).catch(() => {});
      return;
    }
    status(
      tr('marvisDirPasteHint') || tr('sourceDetectMarvis') || '请在「管理 AI」连接 Marvis 本机数据',
      { force: true },
    );
  } catch (err) {
    if (err?.name === 'AbortError') {
      if (!quiet) status('');
      return;
    }
    if (quiet) return;
    status(syncErrorStatus(err, { product: 'Marvis' }));
  }
}

async function maybeAutoSyncMarvis() {
  if (!autoMarvisJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_MARVIS_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_MARVIS_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadMarvisDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importMarvisDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}


async function maybeAutoSyncMinimax() {
  if (!autoMmJsonl || viewMode !== 'memory') return;
  try {
    const stamp = await chrome.storage.local.get(AUTO_MM_JSONL_AT_KEY);
    const last = Number(stamp?.[AUTO_MM_JSONL_AT_KEY]) || 0;
    if (Date.now() - last < AUTO_LOCAL_JSONL_MIN_MS) return;
  } catch {
    /* continue */
  }
  const handle = await loadMmDirHandle();
  if (!handle || isLikelyDocumentsFolder(handle.name)) return;
  if (!(await ensureDirPermission(handle, { interactive: false }))) return;
  await importMinimaxDirectoryFlow({ forcePick: false, quiet: true }).catch(() => {});
}

async function saveCustomDirHandle(source, handle) {
  if (!source?.handleKey || !handle) return;
  const db = await openCodexHandleDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(handle, source.handleKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function loadCustomDirHandle(source) {
  if (!source?.handleKey) return null;
  try {
    const db = await openCodexHandleDb();
    const handle = await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readonly');
      const req = tx.objectStore('handles').get(source.handleKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

async function clearCustomDirHandle(source) {
  if (!source?.handleKey) return;
  try {
    const db = await openCodexHandleDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('handles', 'readwrite');
      tx.objectStore('handles').delete(source.handleKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* ignore */
  }
}

function customStampKey(sourceId) {
  return schemeStampKey(sourceId || 'custom');
}

function wrapPayloadsWithPlatform(buildPayloads, platformOverride) {
  return (rows) => {
    const out = buildPayloads(rows);
    if (!platformOverride || !out?.payloads) return out;
    return {
      ...out,
      payloads: out.payloads.map((p) => ({
        ...p,
        conversation: { ...(p.conversation || {}), platform: platformOverride },
      })),
    };
  };
}

/** Resolve build*ImportPayloads for a fixed parserId — no re-detect / no Codex fallback. */
function buildPayloadsForParserId(parserId) {
  const id = String(parserId || '');
  const map = {
    marvis: () => globalThis.LookonMarvisImport?.buildMarvisImportPayloads,
    cursor: () => globalThis.LookonCursorImport?.buildCursorImportPayloads,
    claude: () => globalThis.LookonClaudeImport?.buildClaudeImportPayloads,
    codebuddy: () => globalThis.LookonCodebuddyImport?.buildCodebuddyImportPayloads,
    workbuddy: () => globalThis.LookonWorkbuddyImport?.buildWorkbuddyImportPayloads,
    dsh: () => globalThis.LookonDshImport?.buildDshImportPayloads,
    minimax: () => globalThis.LookonMinimaxImport?.buildMinimaxImportPayloads,
    qwen: () => globalThis.LookonQwenImport?.buildQwenImportPayloads,
    codex: () => globalThis.LookonCodexImport?.buildCodexImportPayloads,
  };
  const fn = map[id]?.();
  return typeof fn === 'function' ? (rows) => fn(rows) : null;
}

async function readFileTextForDetect(file) {
  const name = file?.name || file?.handle?.name || '';
  try {
    let text = '';
    if (typeof file.readText === 'function') text = await file.readText();
    else if (file instanceof Blob || typeof file?.arrayBuffer === 'function') {
      text = await readSessionFileText(file, name);
    } else if (typeof file?.text === 'function') text = await file.text();
    else text = String(file?.text || '');
    // Bound detect sample — full import re-reads later.
    if (text.length > 48_000) text = text.slice(0, 48_000);
    return text;
  } catch {
    return '';
  }
}

/**
 * Pending detect→confirm handoff. Keeps File refs after <input> clears.
 * @type {null | {
 *   source: object,
 *   fileByKey: Map<string, object>,
 *   files: object[],
 *   detection: object,
 *   selectedParserId: string,
 *   quiet: boolean,
 *   resolve: (value: object|null) => void,
 * }}
 */
let pendingCustomConfirm = null;

function closeCustomConfirm({ cancel = false } = {}) {
  const host = document.getElementById('savedCustomConfirm');
  if (host) host.hidden = true;
  const pending = pendingCustomConfirm;
  pendingCustomConfirm = null;
  if (cancel && pending?.resolve) {
    pending.resolve({
      cancelled: true,
      sessions: 0,
      added: 0,
      updated: 0,
      failedFiles: 0,
      scannedFiles: pending.files?.length || 0,
      skippedUnchanged: 0,
      plannedImport: 0,
      plannedSkip: pending.files?.length || 0,
      detection: pending.detection,
    });
  }
}

function paintCustomConfirm() {
  const pending = pendingCustomConfirm;
  if (!pending) return;
  const { detection, selectedParserId } = pending;
  const groups = detection?.groups || [];
  const unknownOnly = !groups.length;

  setText('savedCustomConfirmTitle', tr('customConfirmTitle') || '确认会话格式');
  const leadEl = document.getElementById('savedCustomConfirmLead');
  if (leadEl) {
    leadEl.textContent = unknownOnly
      ? tr('customConfirmLeadUnknown') ||
        '未能识别 JSONL 会话格式。可保存为草稿，稍后再确认；或返回重新选择文件。'
      : groups.length > 1
        ? tr('customConfirmLeadMulti') || '检测到多种会话格式。请选择一组导入；其余文件将跳过。'
        : tr('customConfirmLead') || '确认要导入的格式；未匹配的文件将跳过。';
  }

  const planEl = document.getElementById('savedCustomConfirmPlan');
  const groupsEl = document.getElementById('savedCustomConfirmGroups');
  const notesEl = document.getElementById('savedCustomConfirmNotes');
  const importBtn = document.getElementById('btnCustomConfirmImport');
  const importSub = document.getElementById('lblCustomConfirmImportSub');

  setText('lblCustomConfirmImport', tr('customConfirmImport') || '按此计划导入');
  setText('lblCustomConfirmDraft', tr('customConfirmDraft') || '保存为草稿');
  setText('lblCustomConfirmDraftSub', tr('customConfirmDraftSub') || '稍后再确认格式');

  if (groupsEl) {
    if (unknownOnly) {
      groupsEl.innerHTML = '';
    } else {
      groupsEl.innerHTML = groups
        .map((g) => {
          const on = g.parserId === selectedParserId;
          const plan = buildImportFilePlan(detection, g.parserId);
          const sub = fillTpl(tr('customImportPlan') || '计划导入 {n} 个文件，跳过 {m} 个文件', {
            n: plan.plannedImport,
            m: plan.plannedSkip,
          });
          return `<button type="button" class="saved-manage-row${on ? ' is-on' : ''}" data-confirm-parser="${escapeHtml(g.parserId)}" role="option" aria-selected="${on}">
            <span class="saved-manage-ico" aria-hidden="true">${providerIconHtml(g.platform || g.parserId)}</span>
            <span class="saved-manage-text">
              <strong>${escapeHtml(g.label || g.parserId)}</strong>
              <small>${escapeHtml(sub)} · ${escapeHtml(String(g.count))} ${escapeHtml(tr('customConfirmFiles') || '个文件')}</small>
            </span>
            <span class="saved-manage-chev" aria-hidden="true">${on ? '✓' : ''}</span>
          </button>`;
        })
        .join('');
    }
  }

  if (unknownOnly) {
    if (planEl) {
      planEl.hidden = false;
      planEl.textContent =
        tr('customFormatUnknown') ||
        '未能识别 JSONL 会话格式。可保存为草稿，或重新选择 .jsonl 文件';
    }
    if (importBtn) importBtn.hidden = true;
    if (importSub) importSub.textContent = '';
  } else {
    const plan = buildImportFilePlan(detection, selectedParserId);
    if (planEl) {
      planEl.hidden = false;
      planEl.textContent = fillTpl(tr('customImportPlan') || '计划导入 {n} 个文件，跳过 {m} 个文件', {
        n: plan.plannedImport,
        m: plan.plannedSkip,
      });
    }
    if (importBtn) importBtn.hidden = false;
    if (importSub) {
      importSub.textContent = fillTpl(tr('customImportPlan') || '计划导入 {n} 个文件，跳过 {m} 个文件', {
        n: plan.plannedImport,
        m: plan.plannedSkip,
      });
    }
  }

  const notes = [];
  if (detection?.truncated) {
    notes.push(
      fillTpl(tr('customConfirmTruncated') || '仅扫描前 {n} 个文件', {
        n: detection.scannedFiles,
      }),
    );
  }
  if ((detection?.conflicts || []).length) {
    notes.push(
      fillTpl(tr('customConfirmConflicts') || '{n} 个文件同时匹配多种格式，将按所选组导入', {
        n: detection.conflicts.length,
      }),
    );
  }
  if ((detection?.sqlite || []).length && groups.length) {
    notes.push(tr('customConfirmSqliteMixed') || '同批中的数据库文件已跳过，请用「已支持的产品」入口');
  }
  if ((detection?.unknown || []).length && groups.length) {
    notes.push(
      fillTpl(tr('customConfirmUnknownSkip') || '{n} 个未能识别的文件将跳过', {
        n: detection.unknown.length,
      }),
    );
  }
  if (notesEl) {
    if (notes.length) {
      notesEl.hidden = false;
      notesEl.textContent = notes.join(' · ');
    } else {
      notesEl.hidden = true;
      notesEl.textContent = '';
    }
  }
}

/**
 * Interactive confirm: pick format group or save draft. Resolves when done.
 * @returns {Promise<object|null>}
 */
function openCustomConfirm(ctx) {
  closeCustomSetup();
  closeSourcePicker();
  return new Promise((resolve) => {
    if (pendingCustomConfirm?.resolve) {
      pendingCustomConfirm.resolve({ cancelled: true });
    }
    const groups = ctx.detection?.groups || [];
    let selectedParserId = String(ctx.selectedParserId || '').trim();
    if (!selectedParserId || !groups.some((g) => g.parserId === selectedParserId)) {
      selectedParserId = groups[0]?.parserId || '';
    }
    pendingCustomConfirm = {
      ...ctx,
      selectedParserId,
      resolve,
    };
    paintCustomConfirm();
    const host = document.getElementById('savedCustomConfirm');
    if (host) host.hidden = false;
    else {
      pendingCustomConfirm = null;
      resolve(null);
    }
  });
}

async function savePendingCustomDraft() {
  const pending = pendingCustomConfirm;
  if (!pending) return null;
  const { source, detection, resolve } = pending;
  pendingCustomConfirm = null;
  const host = document.getElementById('savedCustomConfirm');
  if (host) host.hidden = true;

  if (source?.id) {
    try {
      customSchemes = await patchCustomSchemeDisplay(source.id, {
        status: 'needs_parser_confirm',
        parserId: null,
      });
      memorySources = await patchMemorySource(source.id, {
        status: 'disconnected',
      });
    } catch {
      /* ignore */
    }
  }
  status(tr('customConfirmDraftDone') || '已保存为草稿，可稍后在「我的自定义方案」中确认格式', {
    force: true,
  });
  await refreshMemorySourcesUi().catch(() => {});
  const out = {
    drafted: true,
    needsParserConfirm: true,
    sessions: 0,
    added: 0,
    updated: 0,
    failedFiles: 0,
    scannedFiles: pending.files?.length || 0,
    skippedUnchanged: 0,
    plannedImport: 0,
    plannedSkip: pending.files?.length || 0,
    detection,
  };
  resolve(out);
  return out;
}

async function confirmPendingCustomImport() {
  const pending = pendingCustomConfirm;
  if (!pending?.selectedParserId) return null;
  const { source, fileByKey, files, detection, selectedParserId, quiet, resolve } = pending;
  pendingCustomConfirm = null;
  const host = document.getElementById('savedCustomConfirm');
  if (host) host.hidden = true;

  const result = await runCustomImportWithParser({
    source,
    fileByKey,
    files,
    detection,
    parserId: selectedParserId,
    quiet,
  });
  resolve(result);
  return result;
}

/**
 * Import only plan.import for a fixed parserId (no re-detect / no Codex fallback).
 */
async function runCustomImportWithParser({
  source,
  fileByKey,
  files,
  detection,
  parserId,
  quiet = false,
}) {
  const plan = buildImportFilePlan(detection, parserId);
  const buildPayloads = buildPayloadsForParserId(parserId);
  if (!buildPayloads) {
    if (!quiet) status(tr('failed'), { force: true });
    return null;
  }

  const platformOverride =
    String(source?.platform || '').trim() && source.platform !== 'custom'
      ? source.platform
      : PARSER_META[parserId]?.platform || parserId;
  const stampKey = customStampKey(source?.id || 'custom');
  const toImport = plan.import.map((row) => fileByKey.get(row.fileKey)).filter(Boolean);

  if (!quiet) {
    status(
      fillTpl(tr('customImportPlan') || '计划导入 {n} 个文件，跳过 {m} 个文件', {
        n: plan.plannedImport,
        m: plan.plannedSkip,
      }),
      { force: true },
    );
  }

  if (!toImport.length) {
    return {
      sessions: 0,
      added: 0,
      updated: 0,
      failedFiles: 0,
      scannedFiles: files.length,
      skippedUnchanged: 0,
      plannedImport: 0,
      plannedSkip: plan.plannedSkip,
      detection,
      plan,
      parserId,
    };
  }

  const result = await importAgentJsonlFiles(toImport, {
    quiet,
    buildPayloads: wrapPayloadsWithPlatform(buildPayloads, platformOverride),
    stampKey,
    platformOverride,
  });

  const fileStats = {
    filesSucceeded: Math.max(
      0,
      (result?.scannedFiles || toImport.length) -
        (result?.failedFiles || 0) -
        (result?.skippedUnchanged || 0),
    ),
    filesUnchanged: result?.skippedUnchanged || 0,
    filesFailed: result?.failedFiles || 0,
  };
  if ((result?.skippedUnchanged || 0) >= toImport.length && !(result?.failedFiles || 0)) {
    fileStats.filesSucceeded = 0;
    fileStats.filesUnchanged = toImport.length;
    fileStats.filesFailed = 0;
  } else if ((result?.added || 0) + (result?.updated || 0) > 0 || (result?.sessions || 0) > 0) {
    fileStats.filesSucceeded = Math.max(
      0,
      toImport.length - fileStats.filesUnchanged - fileStats.filesFailed,
    );
  }
  const recon = reconcileImportFilePlan(plan, fileStats);

  if (source?.id && parserId) {
    try {
      const scheme = customSchemes.find((s) => s.id === source.id);
      const plat =
        String(source?.platform || '').trim() && source.platform !== 'custom'
          ? source.platform
          : PARSER_META[parserId]?.platform || parserId;
      if (scheme) {
        const patch = { status: 'connected', parserId };
        if (!scheme.platform || scheme.platform === 'custom') {
          patch.platform = plat;
          patch.family = PARSER_META[parserId]?.family || familyFromPlatform(plat);
        }
        customSchemes = await patchCustomSchemeDisplay(source.id, patch);
      }
      if (source.platform === 'custom' || !source.platform) {
        memorySources = await patchMemorySource(source.id, {
          platform: plat,
          status: 'connected',
          lastSyncAt: Date.now(),
        });
        source.platform = plat;
      } else {
        memorySources = await patchMemorySource(source.id, {
          status: 'connected',
          lastSyncAt: Date.now(),
        });
      }
      source.parserId = parserId;
    } catch {
      /* ignore */
    }
  }

  const fam =
    familyFromPlatform(platformOverride) ||
    familyForCustomSource(source) ||
    PARSER_META[parserId]?.family;
  if (fam) await markAgentVisited(fam).catch(() => {});

  return {
    ...result,
    plannedImport: plan.plannedImport,
    plannedSkip: plan.plannedSkip,
    filesSucceeded: fileStats.filesSucceeded,
    filesUnchanged: fileStats.filesUnchanged,
    filesFailed: fileStats.filesFailed,
    planReconcileOk: recon.ok,
    detection,
    plan,
    parserId,
  };
}

/**
 * Detect → confirm format group (interactive) → import only plan.import.
 * Quiet / frozen parserId skips the confirm sheet (后续同步).
 * @param {object[]} fileList
 * @param {object} source memory source or scheme-like { id, platform, parserId }
 */
async function importCustomFiles(fileList, source, { quiet = false, parserId: forcedParserId = '' } = {}) {
  const files = [...(fileList || [])];
  if (!files.length) return;

  const detectRows = [];
  const fileByKey = new Map();
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const name = file.name || file.handle?.name || `file-${i}.jsonl`;
    const fileKey = jsonlFileKey(file) || name || `anon-${i}`;
    const text = await readFileTextForDetect(file);
    detectRows.push({ fileKey, name, text });
    fileByKey.set(fileKey, file);
  }

  const detection = detectCustomSessionFiles(detectRows);
  if (detection.sqlite.length && !detection.groups.length) {
    const hint = detection.sqlite[0]?.sqlite?.hintProduct || '';
    if (!quiet) {
      status(
        hint
          ? fillTpl(tr('customSqliteRedirect') || '检测到数据库文件，请使用内置「{name}」入口', {
              name: SOURCE_ADAPTERS[hint]?.label || hint,
            })
          : tr('customSqliteRedirectGeneric') ||
              '检测到 SQLite 数据库，请从「已支持的产品」选择对应入口（需主库 + WAL）',
        { force: true },
      );
    }
    return {
      sessions: 0,
      added: 0,
      updated: 0,
      failedFiles: 0,
      scannedFiles: files.length,
      skippedUnchanged: 0,
      plannedImport: 0,
      plannedSkip: files.length,
      detection,
    };
  }

  const schemeHint = source?.id ? customSchemes.find((s) => s.id === source.id) : null;
  const frozenParser = String(
    forcedParserId || source?.parserId || schemeHint?.parserId || '',
  ).trim();
  const frozenOk = !!(frozenParser && detection.groups.some((g) => g.parserId === frozenParser));
  // 仅 quiet 自动同步，或方案已确认连接且 parser 仍命中时跳过确认 UI。
  const alreadyConfirmed = !!(
    schemeHint?.parserId &&
    schemeHint.status === 'connected' &&
    frozenOk
  );
  const skipConfirm = quiet || alreadyConfirmed;

  if (!skipConfirm) {
    return openCustomConfirm({
      source,
      fileByKey,
      files,
      detection,
      selectedParserId: frozenParser || detection.groups[0]?.parserId || '',
      quiet,
    });
  }

  if (!frozenOk) {
    if (!quiet) {
      status(
        tr('customFormatUnknown') ||
          '未能识别 JSONL 会话格式。可保存为草稿，或重新选择 .jsonl 文件',
        { force: true },
      );
    }
    return {
      sessions: 0,
      added: 0,
      updated: 0,
      failedFiles: 0,
      scannedFiles: files.length,
      skippedUnchanged: 0,
      plannedImport: 0,
      plannedSkip: files.length,
      detection,
      needsParserConfirm: true,
    };
  }

  return runCustomImportWithParser({
    source,
    fileByKey,
    files,
    detection,
    parserId: frozenParser,
    quiet,
  });
}

async function importCustomFromDirectory(dirHandle, source, { quiet = false } = {}) {
  const entries = await collectJsonlFromDir(dirHandle);
  if (!entries.length) {
    if (!quiet) status(tr('codexDirEmpty'));
    await patchMemorySource(source.id, {
      lastSyncAt: Date.now(),
      lastResult: { scannedFiles: 0, addedSessions: 0 },
      status: 'connected',
    });
    return null;
  }
  return importCustomFiles(
    entries.map((entry) => wrapJsonlDirEntry(entry)),
    source,
    { quiet },
  );
}

async function importCustomDirectoryFlow(source, { forcePick = false, quiet = false } = {}) {
  if (!source) return;
  try {
    let handle = forcePick ? null : await loadCustomDirHandle(source);
    if (handle && !(await ensureDirPermission(handle, { interactive: !quiet }))) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth(
          String(source.displayName || source.name || 'Custom').trim() || 'Custom',
          familyOfAgentId(source.platform) || 'custom',
        );
        memorySources = await patchMemorySource(source.id, {
          status: 'need_auth',
          error: 'need_auth',
        }).catch(() => memorySources);
        return;
      }
      handle = null;
    }
    if (!handle) {
      if (quiet) return;
      if (!forcePick) {
        statusLocalReauth(
          String(source.displayName || source.name || 'Custom').trim() || 'Custom',
          familyOfAgentId(source.platform) || 'custom',
        );
        memorySources = await patchMemorySource(source.id, {
          status: 'need_auth',
          error: 'need_auth',
          needsReauth: true,
        }).catch(() => memorySources);
        return;
      }
      if (preferJsonlCompatDirectoryPicker() || typeof showDirectoryPicker !== 'function') {
        if (!openJsonlDirectoryCompatPicker('custom')) {
          pickManualImportInput('custom')?.click();
        }
        return;
      }
      handle = await showDirectoryPicker({
        id: SOURCE_ADAPTERS.custom.pickerId,
        mode: 'read',
      });
      // Wrong pick / Documents must not wipe a previously linked custom folder.
      {
        const verdict = await acceptPickedSessionDir(handle, {
          hasSessionFiles: dirHasJsonlQuick,
          isDocuments: isLikelyDocumentsFolder,
        });
        if (!verdict.ok) {
          if (!quiet) status(tr(pickedDirStatusKey(verdict.reason)) || tr('codexDirWrong'));
          return;
        }
      }
      await saveCustomDirHandle(source, handle);
      memorySources = await patchMemorySource(source.id, {
        displayName: handle.name || source.displayName,
        rootPath: handle.name || source.rootPath,
        status: 'connected',
        needsReauth: false,
      });
    }
    await importCustomFromDirectory(handle, source, { quiet });
  } catch (err) {
    if (err?.name === 'AbortError') return;
    if (!quiet) {
      status(
        syncErrorStatus(err, {
          product: String(source.displayName || source.name || 'Custom').trim() || 'Custom',
        }),
      );
    }
  }
}

function closeCustomSetup() {
  const host = document.getElementById('savedCustomSetup');
  if (host) host.hidden = true;
}

function paintCustomSetup() {
  const agentsEl = document.getElementById('customSetupAgents');
  const iconsEl = document.getElementById('customSetupIcons');
  const iconBlock = document.getElementById('customSetupIconBlock');
  const nameInp = document.getElementById('customSetupName');
  if (nameInp && nameInp.value !== customSetupDraft.name) {
    nameInp.value = customSetupDraft.name;
    nameInp.placeholder = tr('customSetupNamePh');
  }
  setText('savedCustomSetupTitle', tr('customSetupTitle'));
  setText('savedCustomSetupLead', tr('customSetupLead'));
  setText('lblCustomSetupName', tr('customSetupName'));
  setText('lblCustomSetupAgent', tr('customSetupAgent'));
  setText('lblCustomSetupIcon', tr('customSetupIcon'));
  setText('lblCustomSetupDir', tr('customSetupDir'));
  setText('lblCustomSetupFiles', tr('customSetupFiles'));
  setText('btnCustomSetupBack', tr('folderBack'));
  if (agentsEl) {
    agentsEl.innerHTML = CUSTOM_AGENT_BINDINGS.map((row) => {
      const on = row.id === customSetupDraft.agentId;
      const label = row.labelKey ? tr(row.labelKey) : row.label;
      const sub = row.subKey ? tr(row.subKey) : row.platform;
      return `<button type="button" class="saved-manage-row${on ? ' is-on' : ''}" data-custom-agent="${row.id}" role="option" aria-selected="${on}">
        <span class="saved-manage-ico" aria-hidden="true">${providerIconHtml(row.icon)}</span>
        <span class="saved-manage-text"><strong>${escapeHtml(label)}</strong><small>${escapeHtml(sub || '')}</small></span>
        <span class="saved-manage-chev" aria-hidden="true">${on ? '✓' : ''}</span>
      </button>`;
    }).join('');
  }
  const showIcons = customSetupDraft.agentId === 'custom';
  if (iconBlock) iconBlock.hidden = !showIcons;
  if (iconsEl && showIcons) {
    iconsEl.innerHTML = CUSTOM_ICON_CANDIDATES.map((id) => {
      const on = id === customSetupDraft.icon;
      const label =
        id === 'custom'
          ? tr('customAgentCustom') || '自定义'
          : PLATFORM_META[id]?.label || id;
      return `<button type="button" class="custom-setup-icon${on ? ' is-on' : ''}" data-custom-icon="${id}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}" aria-pressed="${on}">${providerIconHtml(id)}</button>`;
    }).join('');
  }
}

function openCustomSetup() {
  closeSourcePicker();
  customSetupDraft = {
    agentId: customSetupDraft.agentId || 'custom',
    icon: customSetupDraft.icon === 'codex' && customSetupDraft.agentId === 'custom'
      ? 'custom'
      : customSetupDraft.icon || 'custom',
    name: customSetupDraft.name || '',
  };
  paintCustomSetup();
  const host = document.getElementById('savedCustomSetup');
  if (host) host.hidden = false;
}

function readCustomSetupDraft() {
  const nameInp = document.getElementById('customSetupName');
  const binding =
    CUSTOM_AGENT_BINDINGS.find((r) => r.id === customSetupDraft.agentId) ||
    CUSTOM_AGENT_BINDINGS.find((r) => r.id === 'custom');
  const name =
    String(nameInp?.value || customSetupDraft.name || '').trim().slice(0, 120) ||
    (binding?.labelKey ? tr(binding.labelKey) : binding?.label) ||
    tr('customAgentCustom');
  const platform = binding?.platform || 'custom';
  const icon =
    platform === 'custom'
      ? customSetupDraft.icon || 'custom'
      : binding?.icon || platform || 'custom';
  return { name, platform, icon, family: binding?.family || 'custom', binding };
}

async function addCustomSourceFromSetup({ mode = 'dir' } = {}) {
  const draft = readCustomSetupDraft();
  if (!draft.platform) {
    status(tr('customNeedAgent'), { force: true });
    return;
  }
  if (mode === 'files') {
    closeCustomSetup();
    const id = defaultSourceId('custom');
    const name =
      draft.name ||
      suggestCustomSchemeName({
        parserLabel: draft.platform === 'custom' ? '' : draft.binding?.label,
        existingNames: customSchemes.map((s) => s.name),
      });
    const source = normalizeSource({
      id,
      type: 'custom',
      name,
      platform: draft.platform === 'custom' ? 'custom' : draft.platform,
      icon: draft.icon,
      status: 'disconnected',
      autoSync: false,
    });
    memorySources = await upsertMemorySource(source);
    const knownParser = PARSER_META[draft.platform] ? draft.platform : null;
    customSchemes = await upsertCustomScheme({
      id,
      name,
      icon: { kind: 'preset', presetId: draft.icon || 'custom' },
      parserId: knownParser,
      platform: draft.platform === 'custom' ? 'custom' : draft.platform,
      family: draft.family || familyFromPlatform(draft.platform),
      pickMode: 'files',
      handleKey: `custom-${id}`,
      status: 'draft',
      autoSync: false,
    });
    source.parserId = knownParser;
    paintSourcesCenter();
    const input = document.getElementById('savedCustomFiles');
    if (input) {
      input.dataset.customSourceId = source.id;
      input.click();
    } else {
      status(tr('failed'), { force: true });
    }
    return;
  }
  if (typeof showDirectoryPicker !== 'function') {
    const manual = document.getElementById('savedSourcesManual');
    if (manual) manual.hidden = false;
    status(tr('codexDirUnsupported'), { force: true });
    await addCustomSourceFromSetup({ mode: 'files' });
    return;
  }
  try {
    status(tr('customSetupDir') || tr('loading'), { force: true });
    const handle = await showDirectoryPicker({
      id: SOURCE_ADAPTERS.custom.pickerId,
      mode: 'read',
    });
    {
      const verdict = await acceptPickedSessionDir(handle, {
        hasSessionFiles: dirHasJsonlQuick,
        isDocuments: isLikelyDocumentsFolder,
      });
      if (!verdict.ok) {
        status(
          tr(pickedDirStatusKey(verdict.reason)) ||
            tr('codexDirWrong') ||
            '该目录下未找到 JSONL 会话文件',
          { force: true },
        );
        return;
      }
    }
    closeCustomSetup();
    const id = defaultSourceId('custom');
    const name =
      draft.name ||
      suggestCustomSchemeName({
        folderName: handle.name,
        parserLabel: draft.platform === 'custom' ? '' : draft.binding?.label,
        existingNames: customSchemes.map((s) => s.name),
      });
    const platform = draft.platform === 'custom' ? 'custom' : draft.platform;
    const source = normalizeSource({
      id,
      type: 'custom',
      name,
      displayName: handle.name || '',
      rootPath: handle.name || '',
      handleKey: `custom-${id}`,
      status: 'connected',
      autoSync: true,
      platform,
      icon: draft.icon,
    });
    await saveCustomDirHandle(source, handle);
    memorySources = await upsertMemorySource(source);
    const knownParser = PARSER_META[platform] ? platform : null;
    customSchemes = await upsertCustomScheme({
      id,
      name,
      icon: { kind: 'preset', presetId: draft.icon || platform || 'custom' },
      parserId: knownParser,
      platform,
      family: draft.family || familyFromPlatform(platform),
      pickMode: 'directory',
      handleKey: source.handleKey,
      rootPath: source.rootPath,
      displayName: source.displayName,
      status: 'draft',
      autoSync: true,
    });
    source.parserId = knownParser;
    await pinAgent(draft.family || familyFromPlatform(platform)).catch(() => {});
    pinnedAgents = await loadPinnedAgents().catch(() => pinnedAgents);
    paintSourcesCenter();
    const importResult = await importCustomFromDirectory(handle, source, { quiet: false });
    // Confirm UI / import path already patches scheme; refresh regardless of cancel/draft.
    if (importResult && !importResult.cancelled && !importResult.drafted) {
      await markAgentVisited(
        draft.family ||
          familyFromPlatform(importResult.parserId || platform) ||
          familyFromPlatform(platform),
      ).catch(() => {});
    }
    await refreshMemorySourcesUi();
  } catch (err) {
    if (err?.name === 'AbortError') {
      status(tr('customSetupLead') || '', { force: true });
      return;
    }
    status(tr('failed'), { force: true });
  }
}

async function addCustomSource() {
  openCustomSetup();
}

/** Smart-first custom import from「添加 AI · 本地同步」: pick data → detect → confirm. */
async function startSmartCustomImport(mode = 'files') {
  closeSourcePicker();
  closeConnectGuide();
  closeCustomSetup();
  closeCustomConfirm({ cancel: false });
  customSetupDraft = { agentId: 'custom', icon: 'custom', name: '' };
  status(tr('customSmartDetectHint') || '选择数据后将自动识别会话格式', { force: true });
  await addCustomSourceFromSetup({ mode: mode === 'dir' ? 'dir' : 'files' });
}

/**
 * Run all authorized local jsonl agents one-by-one (shared importBusy).
 * Keeps the panel interactive — caller should not await on open().
 */
async function runQuietLocalJsonlSyncs() {
  if (viewMode !== 'memory') return;
  // User just cleared memory — don't silently re-import Codex/ChatGPT family.
  if (await isMemoryClearHoldActive()) return;
  for (let i = 0; i < 120 && importBusy; i++) {
    await new Promise((r) => setTimeout(r, 250));
  }
  await maybeAutoSyncLocalJsonl();
  await maybeAutoSyncWorkbuddy();
  await maybeAutoSyncDsh();
  await maybeAutoSyncMinimax();
  await maybeAutoSyncClaude();
  await maybeAutoSyncQwen();
  await maybeAutoSyncCursor();
  await maybeAutoSyncOpencode();
  await maybeAutoSyncOrca();
  await maybeAutoSyncCodebuddy();
  await maybeAutoSyncMarvis();
  for (const source of memorySources.filter((s) => s.type === 'custom' && s.displayName && s.autoSync !== false)) {
    await importCustomDirectoryFlow(source, { quiet: true }).catch(() => {});
  }
}

/**
 * After browser restart, sync linked folders once into the DB.
 * Later opens in the same session skip — everyday browsing stays quiet.
 */
async function maybeRunStartupQuietSyncs() {
  if (viewMode !== 'memory') return;
  try {
    if (!chrome?.storage?.session?.get) return;
    const data = await chrome.storage.session.get(STARTUP_SYNC_DONE_KEY);
    if (data?.[STARTUP_SYNC_DONE_KEY]) return;
    // Claim the slot first so concurrent open/setViewMode don't double-scan.
    await chrome.storage.session.set({ [STARTUP_SYNC_DONE_KEY]: Date.now() });
  } catch {
    // No session store (or private mode) — don't casually re-sync every open.
    return;
  }
  await runQuietLocalJsonlSyncs();
}

async function consumeOpenManageFlag() {
  try {
    const data = await chrome.storage.local.get(MEMORY_OPEN_MANAGE_KEY);
    if (!data?.[MEMORY_OPEN_MANAGE_KEY]) return false;
    await chrome.storage.local.remove(MEMORY_OPEN_MANAGE_KEY);
    viewMode = 'memory';
    openManage();
    return true;
  } catch {
    return false;
  }
}

async function open(id, family = null) {
  if (!panel) return;
  focusId = id || null;
  // Fresh open shows root so newly bookmarked agent items aren't hidden in a stale folder.
  if (!id) {
    openFolderId = null;
    openBookmarkId = null;
  }
  panel.hidden = false;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  paintLabels();
  // Start FS permission revive immediately — open() is driven by a click; waiting
  // on hydrate/prefs first often burns the transient user activation.
  const revivePerms =
    viewMode === 'memory' ? reviveLocalJsonlPermissions().catch(() => {}) : Promise.resolve();
  // Prefs + cache in parallel; never block the sheet on IDB.
  const prefsReady = Promise.all([
    loadMemoryAgentFilter().catch(() => {}),
    loadAutoLocalJsonlPref().catch(() => {}),
    loadCodexSource().catch(() => {}),
    refreshMemorySourcesUi().catch(() => {}),
    loadMemoryOnboarded().catch(() => {}),
    loadSavedCoachStage().catch(() => {}),
  ]);
  let hadCache = false;
  try {
    hadCache = await hydrateFromCache();
  } catch {
    hadCache = false;
  }
  await prefsReady;
  // Match toolbar dynamic icon: open on the agent page the user is viewing.
  if (family) {
    openConversationId = null;
    conversationMessages = [];
    openConvMsgFp = '';
    await setMemoryAgentFilter(family, { refreshList: false });
  } else if (viewMode === 'memory') await preferActiveTabAgentFilter().catch(() => {});
  paintLabels();
  if (viewMode === 'memory') paintAgentTabs();
  else paintTabs();
  if (hadCache) {
    paintResults();
    if (id && viewMode === 'bookmarks') {
      const row = records.find((r) => r.id === id);
      if (row?.folderId && row.folderId !== openFolderId) {
        openFolderId = row.folderId;
        paintLabels();
        paintResults();
      }
    }
  }
  document.getElementById('savedSearch')?.focus();
  schedulePanelSync({ focusBookmarkId: id || null, showProgress: true });
  // Re-attach chip watcher if SW alarms are still draining Gemini history.
  if (viewMode === 'memory') maybeAttachGeminiImportWatcher().catch(() => {});
  // Startup-only quiet sync (once per browser session). Everyday re-opens stay quiet.
  void revivePerms
    .then(() => consumeOpenManageFlag())
    .then((opened) => {
      if (!opened && viewMode === 'memory') maybeRunStartupQuietSyncs();
    });
}

async function importDroppedFile(file) {
  if (!file) return;
  status(tr('loading'));
  try {
    const text = await file.text();
    const parsed = LookonSavedCore.parseImportBundle(text);
    const rows = parsed.records || parsed;
    const folderList = parsed.folders || [];
    const bundle = LookonSavedCore.buildExportBundle(rows, folderList);
    const out = await request('import', { bundle });
    await refresh();
    status(fillTpl(tr('imported'), { added: out.added ?? 0, skipped: out.skipped ?? 0 }));
  } catch (err) {
    status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
  }
}

function bind() {
  if (!panel) return;
  document.getElementById('btnSavedClose')?.addEventListener('click', close);
  document.getElementById('btnSavedBack')?.addEventListener('click', leaveFolder);
  document.getElementById('btnSavedModeMemory')?.addEventListener('click', () => setViewMode('memory'));
  document.getElementById('btnSavedModeBookmarks')?.addEventListener('click', () => setViewMode('bookmarks'));
  document.getElementById('btnCodexReauthBanner')?.addEventListener('click', () => {
    runLocalReauthForFamily('chatgpt').catch((err) =>
      status(syncErrorStatus(err, { product: 'Codex' }), { force: true, family: 'chatgpt' }),
    );
  });
  const savedStatusEl = document.getElementById('savedStatus');
  savedStatusEl?.addEventListener('click', () => {
    if (!savedStatusEl.classList.contains('is-reauth')) return;
    runLocalReauthForFamily(statusOwnerFamily).catch((err) =>
      status(syncErrorStatus(err), { force: true, family: statusOwnerFamily || '' }),
    );
  });
  savedStatusEl?.addEventListener('keydown', (e) => {
    if (!savedStatusEl.classList.contains('is-reauth')) return;
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    savedStatusEl.click();
  });
  document.getElementById('btnClaudeSyncBanner')?.addEventListener('click', () => {
    syncClaudeSessionApi({ quiet: false, fallbackDom: true })
      .then(() => refresh().catch(() => {}))
      .catch((err) => status(tr('emptyMemoryClaude') || syncErrorStatus(err), { force: true }));
  });
  document.getElementById('btnGeminiImportBanner')?.addEventListener('click', () => {
    importGeminiHistory({ resume: true }).catch((err) =>
      status(syncErrorStatus(err), { force: true }),
    );
  });
  document.getElementById('btnAgentAddSheetBack')?.addEventListener('click', () => {
    closeAgentAddSheet();
  });
  document.getElementById('btnAgentAddConfirmOk')?.addEventListener('click', () => {
    closeAgentAddConfirm(true);
  });
  document.getElementById('btnAgentAddConfirmCancel')?.addEventListener('click', () => {
    closeAgentAddConfirm(false);
  });
  document.getElementById('savedAgentAddConfirm')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeAgentAddConfirm(false);
  });
  document.getElementById('btnSourcePickerBack')?.addEventListener('click', () => {
    closeSourcePicker();
  });
  document.getElementById('btnSourcePickerManual')?.addEventListener('click', () => {
    // One-shot JSONL import — do not bury the user in「配置自定义数据源」.
    closeSourcePicker();
    customSetupDraft = { agentId: 'custom', icon: 'custom', name: '' };
    addCustomSourceFromSetup({ mode: 'files' }).catch(() => {});
  });
  document.getElementById('btnSourcesImportFiles')?.addEventListener('click', () => {
    openCustomSetup();
  });
  document.getElementById('btnCustomSetupBack')?.addEventListener('click', () => {
    closeCustomSetup();
    openSourcePicker();
  });
  document.getElementById('btnCustomConfirmBack')?.addEventListener('click', () => {
    closeCustomConfirm({ cancel: true });
    openSourcePicker();
  });
  document.getElementById('savedCustomConfirmGroups')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-confirm-parser]');
    if (!btn || !pendingCustomConfirm) return;
    pendingCustomConfirm.selectedParserId = btn.getAttribute('data-confirm-parser') || '';
    paintCustomConfirm();
  });
  document.getElementById('btnCustomConfirmImport')?.addEventListener('click', () => {
    confirmPendingCustomImport().catch(() => {
      status(tr('failed'), { force: true });
    });
  });
  document.getElementById('btnCustomConfirmDraft')?.addEventListener('click', () => {
    savePendingCustomDraft().catch(() => {
      status(tr('failed'), { force: true });
    });
  });
  document.getElementById('btnConnectGuideBack')?.addEventListener('click', () => {
    closeConnectGuide();
  });
  document.getElementById('btnConnectGuideCopy')?.addEventListener('click', async () => {
    const copied = await copyConnectGuidePath().catch(() => false);
    if (copied) flashConnectGuideCopied();
    setConnectGuideStatus(
      copied
        ? tr('connectGuidePathCopied') || '路径已复制 — 在选择器地址栏 Ctrl+V 后回车'
        : tr('connectGuideCopyFailed') || '无法自动复制，请手动复制下方路径',
      { tone: copied ? 'ok' : 'warn', step: copied ? 2 : 1 },
    );
  });
  document.getElementById('btnConnectGuidePickFiles')?.addEventListener('click', () => {
    connectGuidePickFiles();
  });
  document.getElementById('btnConnectGuidePickFolder')?.addEventListener('click', () => {
    connectGuidePickFolder().catch(() => {});
  });
  document.getElementById('customSetupAgents')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-custom-agent]');
    if (!btn) return;
    customSetupDraft.agentId = btn.getAttribute('data-custom-agent') || 'custom';
    const binding = CUSTOM_AGENT_BINDINGS.find((r) => r.id === customSetupDraft.agentId);
    if (binding) {
      // 「自定义」keeps its own mark — never inherit Codex.png by accident.
      customSetupDraft.icon =
        customSetupDraft.agentId === 'custom' ? customSetupDraft.icon || 'custom' : binding.icon;
      if (customSetupDraft.agentId === 'custom' && customSetupDraft.icon === 'codex') {
        customSetupDraft.icon = 'custom';
      }
    }
    paintCustomSetup();
  });
  document.getElementById('customSetupIcons')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-custom-icon]');
    if (!btn) return;
    customSetupDraft.icon = btn.getAttribute('data-custom-icon') || 'custom';
    paintCustomSetup();
  });
  document.getElementById('customSetupName')?.addEventListener('input', (e) => {
    customSetupDraft.name = String(e.target.value || '');
  });
  document.getElementById('btnCustomSetupDir')?.addEventListener('click', () => {
    addCustomSourceFromSetup({ mode: 'dir' });
  });
  document.getElementById('btnCustomSetupFiles')?.addEventListener('click', () => {
    addCustomSourceFromSetup({ mode: 'files' });
  });
  document.getElementById('savedSourcePickerList')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-add-custom-scheme]')) {
      closeSourcePicker();
      addCustomSource();
      return;
    }
    const schemeBtn = e.target.closest('[data-scheme-id]');
    if (schemeBtn) {
      const sid = schemeBtn.getAttribute('data-scheme-id');
      const scheme = customSchemes.find((s) => s.id === sid);
      if (!scheme) return;
      closeSourcePicker();
      if (scheme.pickMode === 'directory' || scheme.displayName || scheme.handleKey) {
        const source =
          memorySources.find((s) => s.id === scheme.id) ||
          normalizeSource({
            id: scheme.id,
            type: 'custom',
            name: scheme.name,
            platform: scheme.platform,
            icon: scheme.icon?.presetId || scheme.platform,
            displayName: scheme.displayName,
            rootPath: scheme.rootPath,
            handleKey: scheme.handleKey,
            status: scheme.status === 'connected' ? 'connected' : 'disconnected',
            autoSync: scheme.autoSync,
            parserId: scheme.parserId,
          });
        // Attach parserId for import path (normalizeSource may drop unknown fields).
        source.parserId = scheme.parserId;
        importCustomDirectoryFlow(source, { forcePick: false, quiet: false }).catch(() => {});
      } else {
        customSetupDraft = {
          agentId: scheme.platform === 'custom' ? 'custom' : scheme.platform || 'custom',
          icon:
            scheme.icon?.presetId ||
            (scheme.platform === 'custom' ? 'custom' : scheme.platform) ||
            'custom',
          name: scheme.name || '',
        };
        openCustomSetup();
      }
      return;
    }
    const btn = e.target.closest('[data-add-type]');
    if (!btn) return;
    addSourceOfType(btn.getAttribute('data-add-type'));
  });
  document.getElementById('savedAgentAddSheetBody')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-source-picker]')) {
      closeAgentAddSheet();
      openSourcePicker();
      return;
    }
    const primary = e.target.closest('[data-agent-primary]');
    if (primary) {
      const fam = primary.getAttribute('data-agent-family');
      const act = primary.getAttribute('data-agent-primary');
      const syncKind = primary.getAttribute('data-sync-kind') || '';
      handleAgentPrimaryAction(fam, act, { syncKind }).catch((err) =>
        status(syncErrorStatus(err) || tr('agentSyncFailed'), { force: true }),
      );
    }
  });
  document.getElementById('savedSourcesList')?.addEventListener('click', (e) => {
    const demoTab = e.target.closest('[data-demo-tab]');
    if (demoTab) {
      const kind = demoTab.getAttribute('data-demo-tab') === 'local' ? 'local' : 'web';
      const host = demoTab.closest('.saved-agent-demo');
      if (host) {
        host.dataset.demoKind = kind;
        host.querySelectorAll('[data-demo-tab]').forEach((btn) => {
          const on = btn.getAttribute('data-demo-tab') === kind;
          btn.classList.toggle('is-on', on);
          btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        host.querySelectorAll('[data-demo-lane]').forEach((lane) => {
          const on = lane.getAttribute('data-demo-lane') === kind;
          lane.classList.toggle('is-on', on);
          lane.hidden = !on;
        });
      }
      return;
    }
    if (e.target.closest('[data-open-agent-add]')) {
      scrollToAddAgents();
      return;
    }
    if (e.target.closest('[data-open-source-picker]')) {
      openSourcePicker();
      return;
    }
    const smart = e.target.closest('[data-smart-custom-import]');
    if (smart) {
      const mode = smart.getAttribute('data-smart-custom-import') === 'dir' ? 'dir' : 'files';
      startSmartCustomImport(mode).catch((err) =>
        status(syncErrorStatus(err) || tr('failed'), { force: true }),
      );
      return;
    }
    const more = e.target.closest('[data-source-menu]');
    if (more) {
      openSourceMenu(more.getAttribute('data-source-menu') || '', {
        compact: more.getAttribute('data-menu-compact') === '1',
        anchorEl: more,
      });
      return;
    }
    const chats = e.target.closest('[data-agent-view-chats]');
    if (chats) {
      document.getElementById('btnPrefsClose')?.click();
      viewMode = 'memory';
      open(null, chats.dataset.agentViewChats);
      return;
    }
    const inline = e.target.closest('[data-source-act-inline]');
    if (inline) {
      const id = inline.closest('[data-source-id]')?.dataset.sourceId;
      runSourceAction(memorySources.find((s) => s.id === id), inline.dataset.sourceActInline);
      return;
    }
    const openWeb = e.target.closest('[data-agent-open-web]');
    if (openWeb) {
      const fam = openWeb.getAttribute('data-agent-open-web');
      const url = WEB_AGENT_REGISTRY[fam]?.openUrl;
      if (url) chrome.tabs.create({ url, active: true }).catch(() => {});
      return;
    }
    const connect = e.target.closest('[data-agent-connect]');
    if (connect) {
      const fam = connect.getAttribute('data-agent-family') || connect.getAttribute('data-agent-connect');
      const type = connect.getAttribute('data-source-type') || sourceTypeForFamily(fam);
      if (type) addSourceOfType(type);
      else if (fam) {
        pinAgent(fam).then(() => refreshMemorySourcesUi()).catch(() => {});
      }
      return;
    }
    const geminiImport = e.target.closest('[data-agent-gemini-import]');
    if (geminiImport) {
      importGeminiHistory({ resume: true }).catch((err) =>
        status(syncErrorStatus(err), { force: true }),
      );
      return;
    }
    const chatgptExport = e.target.closest('[data-agent-chatgpt-export]');
    if (chatgptExport) {
      importChatgptExportFlow().catch((err) =>
        status(syncErrorStatus(err) || tr('failed'), { force: true }),
      );
      return;
    }
    const primary = e.target.closest('[data-agent-primary]');
    if (primary) {
      const fam = primary.getAttribute('data-agent-family');
      const act = primary.getAttribute('data-agent-primary');
      const syncKind = primary.getAttribute('data-sync-kind') || '';
      handleAgentPrimaryAction(fam, act, { syncKind }).catch((err) =>
        status(syncErrorStatus(err) || tr('agentSyncFailed'), { force: true }),
      );
      return;
    }
    const mineTab = e.target.closest('[data-agent-mine-tab]');
    if (mineTab) {
      const fam = mineTab.getAttribute('data-agent-mine-tab') || '';
      if (fam && fam !== expandedAgentFamily) {
        expandedAgentFamily = fam;
        paintSourcesCenter();
      }
      return;
    }
    const toggle = e.target.closest('[data-agent-toggle]');
    if (toggle) {
      const fam = toggle.getAttribute('data-agent-toggle') || '';
      expandedAgentFamily = expandedAgentFamily === fam ? '' : fam;
      paintSourcesCenter();
      return;
    }
  });
  document.getElementById('savedSourceMenu')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      closeSourceMenu();
      return;
    }
    const row = e.target.closest('[data-source-act]');
    if (row) handleSourceMenuAction(row.getAttribute('data-source-act'));
  });
  document.getElementById('savedCodexFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const raw = Array.from(input.files || []);
    const fromFolder = raw.some((f) => f?.webkitRelativePath);
    const jsonl = filterProductJsonlFiles('codex', raw);
    const wrapped = wrapPickedJsonlFiles(jsonl.length ? jsonl : raw);
    importCodexFiles(wrapped)
      .then(async (res) => {
        if (fromFolder || (res && (res.sessions > 0 || res.added > 0 || res.updated > 0))) {
          await markJsonlSourceLinkedFromPick('codex', 'sessions');
        }
      })
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedWbFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const raw = Array.from(input.files || []);
    const fromFolder = raw.some((f) => f?.webkitRelativePath);
    const jsonl = filterProductJsonlFiles('workbuddy', raw);
    const wrapped = wrapPickedJsonlFiles(jsonl.length ? jsonl : raw);
    importWorkbuddyFiles(wrapped)
      .then(async (res) => {
        if (fromFolder || (res && (res.sessions > 0 || res.added > 0 || res.updated > 0))) {
          await markJsonlSourceLinkedFromPick('workbuddy', 'projects');
        }
      })
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedDshFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const raw = Array.from(input.files || []);
    const fromFolder = raw.some((f) => f?.webkitRelativePath);
    const wrapped = wrapPickedJsonlFiles(filterProductJsonlFiles('dsh', raw));
    importDshFiles(wrapped.length ? wrapped : wrapPickedJsonlFiles(raw))
      .then(async (res) => {
        if (fromFolder || (res && (res.sessions > 0 || res.added > 0 || res.updated > 0))) {
          await markJsonlSourceLinkedFromPick('dsh', 'sessions');
        }
      })
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedMmFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const raw = Array.from(input.files || []);
    const fromFolder = raw.some((f) => f?.webkitRelativePath);
    const wrapped = wrapPickedJsonlFiles(filterProductJsonlFiles('minimax', raw));
    importMinimaxFiles(wrapped.length ? wrapped : wrapPickedJsonlFiles(raw))
      .then(async (res) => {
        if (fromFolder || (res && (res.sessions > 0 || res.added > 0 || res.updated > 0))) {
          await markJsonlSourceLinkedFromPick('minimax', 'sessions');
        }
      })
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedClaudeFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const raw = Array.from(input.files || []);
    const fromFolder = raw.some((f) => f?.webkitRelativePath);
    const wrapped = wrapPickedJsonlFiles(filterProductJsonlFiles('claude', raw));
    importClaudeFiles(wrapped.length ? wrapped : wrapPickedJsonlFiles(raw))
      .then(async (res) => {
        if (fromFolder || (res && (res.sessions > 0 || res.added > 0 || res.updated > 0))) {
          await markJsonlSourceLinkedFromPick('claude', 'projects');
        }
      })
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedQwenFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const raw = Array.from(input.files || []);
    const fromFolder = raw.some((f) => f?.webkitRelativePath);
    const wrapped = wrapPickedJsonlFiles(filterProductJsonlFiles('qwen', raw));
    importQwenFiles(wrapped.length ? wrapped : wrapPickedJsonlFiles(raw))
      .then(async (res) => {
        if (fromFolder || (res && (res.sessions > 0 || res.added > 0 || res.updated > 0))) {
          await markJsonlSourceLinkedFromPick('qwen', 'projects');
        }
      })
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedCursorFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const picked = Array.from(input.files || []);
    importCursorFiles(picked)
      .catch((err) => status(syncErrorStatus(err, { product: 'Cursor' }), { force: true }))
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedOpencodeFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const picked = Array.from(input.files || []);
    importOpencodeFiles(picked)
      .catch((err) => status(syncErrorStatus(err, { product: 'OpenCode' }), { force: true }))
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedOrcaFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const picked = Array.from(input.files || []);
    importOrcaFiles(picked)
      .catch((err) => status(syncErrorStatus(err, { product: 'Orca' }), { force: true }))
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedCodebuddyFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const raw = Array.from(input.files || []);
    const fromFolder = raw.some((f) => f?.webkitRelativePath);
    const jsonl = filterProductJsonlFiles('codebuddy', raw);
    const wrapped = wrapPickedJsonlFiles(jsonl.length ? jsonl : raw);
    importCodebuddyFiles(wrapped)
      .then(async (res) => {
        if (fromFolder || (res && (res.sessions > 0 || res.added > 0 || res.updated > 0))) {
          await markJsonlSourceLinkedFromPick('codebuddy', 'projects');
        }
      })
      .finally(() => {
        input.value = '';
      });
  });
  document.getElementById('savedMarvisFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    importMarvisFiles(input.files).finally(() => {
      input.value = '';
    });
  });
  document.getElementById('savedCustomFiles')?.addEventListener('change', (e) => {
    const input = e.target;
    const sid = input.dataset.customSourceId || '';
    const scheme = sid ? customSchemes.find((s) => s.id === sid) : null;
    const custom =
      (sid && memorySources.find((s) => s.id === sid)) ||
      (scheme &&
        normalizeSource({
          id: scheme.id,
          type: 'custom',
          name: scheme.name,
          platform: scheme.platform,
          icon: scheme.icon?.presetId || scheme.platform,
          status: 'disconnected',
          autoSync: false,
        })) ||
      memorySources.find((s) => s.type === 'custom' && s.platform) ||
      normalizeSource({ type: 'custom', platform: 'custom', icon: 'custom' });
    if (scheme?.parserId) custom.parserId = scheme.parserId;
    else if (PARSER_META[custom.platform]) custom.parserId = custom.platform;
    importCustomFiles(input.files, custom)
      .then(async (result) => {
        if (result?.cancelled || result?.drafted) {
          await refreshMemorySourcesUi().catch(() => {});
          return;
        }
        await refreshMemorySourcesUi().catch(() => {});
      })
      .finally(() => {
        input.value = '';
        delete input.dataset.customSourceId;
      });
  });
  document.getElementById('btnMemoryClearAll')?.addEventListener('click', async () => {
    if (!window.confirm(tr('confirmClearMemory'))) return;
    try {
      await request('memoryClearAll');
      await clearJsonlFpMaps();
      await armMemoryClearHold();
      await wipeMemoryUiCaches();
      // Always refresh the memory list even if the user opened manage from bookmarks.
      const prevMode = viewMode;
      viewMode = 'memory';
      await refresh();
      viewMode = prevMode;
      paintLabels();
      paintAgentTabs();
      if (panel && !panel.hidden && viewMode === 'memory') paintResults();
      status(tr('memoryCleared'));
    } catch {
      status(tr('failed'));
    }
  });
  bindAutoScrollbar(document.getElementById('savedResults'));
  bindAutoScrollbar(document.getElementById('savedSessionList'));
  bindAutoScrollbar(document.getElementById('savedTranscriptMsgs'));
  document.getElementById('btnSavedSince')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (locateBusy) return;
    toggleDatePop();
  });
  document.getElementById('btnSavedDateRange')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setDateRangePanelOpen(!isDateRangePanelOpen());
    requestAnimationFrame(placeDatePop);
  });
  document.getElementById('savedDatePresets')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-preset]');
    if (!chip) return;
    applyDatePreset(chip.dataset.preset);
    paintDateRangePanel();
    paintLabels();
  });
  document.getElementById('savedDateCalGrid')?.addEventListener('click', (e) => {
    const day = e.target.closest('[data-ymd]');
    if (!day) return;
    pickDateOnCalendar(day.dataset.ymd);
    paintLabels();
  });
  document.getElementById('btnSavedCalPrev')?.addEventListener('click', () => {
    dateCalCursor = new Date(dateCalCursor.getFullYear(), dateCalCursor.getMonth() - 1, 1);
    paintDateRangePanel();
  });
  document.getElementById('btnSavedCalNext')?.addEventListener('click', () => {
    dateCalCursor = new Date(dateCalCursor.getFullYear(), dateCalCursor.getMonth() + 1, 1);
    paintDateRangePanel();
  });
  document.getElementById('savedDateCalYear')?.addEventListener('change', (e) => {
    const y = Number(e.target.value);
    if (!Number.isFinite(y)) return;
    dateCalCursor = new Date(y, dateCalCursor.getMonth(), 1);
    paintDateRangePanel();
  });
  document.getElementById('savedDateCalMonthSel')?.addEventListener('change', (e) => {
    const m = Number(e.target.value);
    if (!Number.isFinite(m)) return;
    dateCalCursor = new Date(dateCalCursor.getFullYear(), m, 1);
    paintDateRangePanel();
  });
  document.getElementById('btnSavedCalClear')?.addEventListener('click', () => {
    since = '';
    until = '';
    datePreset = '';
    paintDateRangePanel();
    paintLabels();
  });
  document.getElementById('btnSavedCalDone')?.addEventListener('click', () => {
    if (since && !until) until = since;
    if (since && until && since > until) {
      const tmp = since;
      since = until;
      until = tmp;
    }
    datePreset = matchDatePreset(since, until);
    setDateRangePanelOpen(false);
    paintLabels();
    requestAnimationFrame(placeDatePop);
  });
  document.getElementById('savedRoleFilter')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-role]');
    if (!chip) return;
    roleFilter = chip.getAttribute('data-role') || '';
    paintRoleFilterChips();
  });
  document.getElementById('savedSourceKindFilter')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-source-kind]');
    if (!chip) return;
    sourceKindFilter = chip.getAttribute('data-source-kind') || '';
    paintSourceKindFilterChips();
  });
  document.getElementById('chkSavedSortDesc')?.addEventListener('change', (e) => {
    sortNewestFirst = !!e.target.checked;
  });
  document.getElementById('savedAgentFilterGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-agent]');
    if (!btn) return;
    toggleDraftAgentFilter(btn.dataset.agent);
  });
  document.getElementById('btnSavedAgentFilterClear')?.addEventListener('click', () => {
    setMemoryAgentFilters([], { refreshList: 'soft' }).catch(() => {});
  });
  document.getElementById('btnSavedDateApply')?.addEventListener('click', () => {
    const sortEl = document.getElementById('chkSavedSortDesc');
    sortNewestFirst = sortEl ? !!sortEl.checked : true;
    if (since && !until) until = since;
    if (since && until && since > until) {
      const tmp = since;
      since = until;
      until = tmp;
    }
    datePreset = matchDatePreset(since, until);
    setDateRangePanelOpen(false);
    closeDatePop();
    paintLabels();
    paintResults();
  });
  document.getElementById('btnSavedDateClear')?.addEventListener('click', () => {
    since = '';
    until = '';
    datePreset = '';
    sortNewestFirst = true;
    roleFilter = '';
    sourceKindFilter = '';
    setDateRangePanelOpen(false);
    closeDatePop();
    setMemoryAgentFilters([], { refreshList: false }).then(() => {
      syncDatePopFields();
      paintLabels();
      paintResults();
    });
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      const pop = document.getElementById('savedDatePop');
      const wrap = document.querySelector('#sheetSaved .saved-date-wrap');
      if (!pop || pop.hidden) return;
      if (wrap?.contains(e.target) || pop.contains(e.target)) return;
      closeDatePop();
    },
    true,
  );
  window.addEventListener(
    'resize',
    () => {
      if (isDatePopOpen()) placeDatePop();
    },
    { passive: true },
  );
  document.getElementById('savedSearch')?.addEventListener('input', (e) => {
    query = e.target.value;
    focusId = null;
    if (viewMode === 'memory') {
      scheduleMemorySearch().then(() => paintResults()).catch(() => paintResults());
      return;
    }
    paintResults();
  });
  document.getElementById('btnSavedHeroBookmarkAll')?.addEventListener('click', () => {
    bookmarkAllVisibleConversations().catch((err) => status(bookmarkErrorStatus(err)));
  });
  document.getElementById('btnSavedHeroSync')?.addEventListener('click', () => {
    if (locateBusy) return;
    onHeroSyncClick().catch((err) => {
      if (primaryMemoryAgent() === 'claude') {
        status(syncErrorStatus(err, { product: 'Claude' }), { force: true });
        paintClaudeSyncBanner();
        return;
      }
      status(syncErrorStatus(err));
    });
  });
  document.getElementById('btnSavedHeroManage')?.addEventListener('click', () => {
    if (locateBusy) return;
    onHeroManageClick();
  });
  // Open chat tabs → hero「更新」dot (all agents share this flow).
  try {
    const bumpHint = () => scheduleHeroSyncHintRefresh();
    chrome.tabs.onActivated?.addListener(bumpHint);
    chrome.tabs.onRemoved?.addListener(bumpHint);
    chrome.tabs.onUpdated?.addListener((_id, info) => {
      if (info.status === 'complete' || info.url) bumpHint();
    });
  } catch {
    /* ignore */
  }
  document.getElementById('btnMemoryOnboardAdd')?.addEventListener('click', () => {
    markMemoryOnboarded().catch(() => {});
    openManage({ openPicker: true });
  });
  document.getElementById('btnMemoryOnboardDismiss')?.addEventListener('click', () => {
    markMemoryOnboarded().catch(() => {});
  });
  document.getElementById('btnImportChipHide')?.addEventListener('click', () => hideImportChip());
  document.getElementById('btnTranscriptManage')?.addEventListener('click', () => {
    openAgentSourceMenu();
  });
  document.getElementById('btnTranscriptDelete')?.addEventListener('click', () => {
    deleteOpenConversation();
  });
  document.getElementById('btnTranscriptRename')?.addEventListener('click', () => {
    renameOpenConversation().catch(() => {});
  });
  document.getElementById('btnTranscriptJump')?.addEventListener('click', () => {
    jumpOpenTranscript().catch(() => {});
  });
  document.getElementById('btnTranscriptCopy')?.addEventListener('click', () => {
    copyOpenThread().catch(() => {});
  });
  document.getElementById('btnTranscriptBookmark')?.addEventListener('click', () => {
    bookmarkOpenThread().catch((err) => status(bookmarkErrorStatus(err)));
  });
  document.getElementById('btnSavedExportCancel')?.addEventListener('click', closeExportPop);
  document.getElementById('btnSavedExportSave')?.addEventListener('click', () => runExportSave());
  document.getElementById('savedExportPop')?.addEventListener('click', (e) => {
    if (e.target.id === 'savedExportPop') closeExportPop();
  });

  // Import recovery: drop JSON onto the panel body; .jsonl → WorkBuddy/Codex by sniff.
  const body = panel.querySelector('.saved-body');
  body?.addEventListener('dragover', (e) => {
    if ([...e.dataTransfer.items].some((i) => i.kind === 'file')) e.preventDefault();
  });
  body?.addEventListener('drop', async (e) => {
    const dropped = [...(e.dataTransfer?.files || [])];
    const file = dropped[0];
    if (!file) return;
    const marvisApi = globalThis.LookonMarvisImport;
    const marvisBundleFiles = dropped.filter((f) => {
      const n = f.name || '';
      return (
        marvisApi?.looksLikeMarvisDbName?.(n) ||
        marvisApi?.looksLikeMarvisWalName?.(n) ||
        marvisApi?.looksLikeMarvisShmName?.(n)
      );
    });
    if (marvisBundleFiles.length) {
      e.preventDefault();
      importMarvisFiles(marvisBundleFiles);
      return;
    }
    if (isSessionJsonlName(file.name) || isDshSessionLogName(file.name)) {
      e.preventDefault();
      try {
        if (isZstdCompressedName(file.name) || isDshSessionLogName(file.name)) {
          const text = await readSessionFileText(file, file.name);
          if (globalThis.LookonDshImport?.looksLikeDshJsonl?.(text, file.name)) {
            importDshFiles([{ name: file.name, readText: async () => text }]);
            return;
          }
          if (globalThis.LookonMinimaxImport?.looksLikeMinimaxJsonl?.(text, file.name)) {
            importMinimaxFiles([{ name: file.name, readText: async () => text }]);
            return;
          }
          if (globalThis.LookonMarvisImport?.looksLikeMarvisJsonl?.(text, file.name)) {
            importMarvisFiles([{ name: file.name, readText: async () => text }]);
            return;
          }
          if (globalThis.LookonWorkbuddyImport?.looksLikeWorkbuddyJsonl?.(text, file.name)) {
            importWorkbuddyFiles([{ name: file.name, readText: async () => text }]);
            return;
          }
          importCodexFiles([{ name: file.name, readText: async () => text }]);
          return;
        }
        const head = await file.slice(0, 8000).text();
        if (globalThis.LookonMarvisImport?.looksLikeMarvisJsonl?.(head, file.name)) {
          importMarvisFiles([file]);
        } else if (globalThis.LookonDshImport?.looksLikeDshJsonl?.(head, file.name)) {
          importDshFiles([file]);
        } else if (globalThis.LookonMinimaxImport?.looksLikeMinimaxJsonl?.(head, file.name)) {
          importMinimaxFiles([file]);
        } else if (globalThis.LookonWorkbuddyImport?.looksLikeWorkbuddyJsonl?.(head, file.name)) {
          importWorkbuddyFiles([file]);
        } else {
          importCodexFiles([file]);
        }
      } catch {
        importCodexFiles([file]);
      }
      return;
    }
    if (!/\.json$/i.test(file.name)) return;
    e.preventDefault();
    importDroppedFile(file);
  });
}

bind();
loadMemoryAgentFilter().then(() => paintAgentTabs()).catch(() => {});
if (entry) entry.onclick = () => open();
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!document.getElementById('savedSourceMenu')?.hidden) {
    e.stopPropagation();
    closeSourceMenu();
  }
});
panel?.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.stopPropagation();
  if (!document.getElementById('savedSourceMenu')?.hidden) {
    closeSourceMenu();
    return;
  }
  if (!document.getElementById('savedAgentAddConfirm')?.hidden) {
    closeAgentAddConfirm(false);
    return;
  }
  if (!document.getElementById('savedAgentAddSheet')?.hidden) {
    closeAgentAddSheet();
    return;
  }
  if (!document.getElementById('savedSourcePicker')?.hidden) {
    closeSourcePicker();
    return;
  }
  if (!document.getElementById('savedConnectGuide')?.hidden) {
    closeConnectGuide();
    return;
  }
  if (!document.getElementById('savedCustomConfirm')?.hidden) {
    closeCustomConfirm({ cancel: true });
    return;
  }
  if (!document.getElementById('savedCustomSetup')?.hidden) {
    closeCustomSetup();
    return;
  }
  if (!document.getElementById('savedExportPop')?.hidden) {
    closeExportPop();
    return;
  }
  if (!document.getElementById('savedDatePop')?.hidden) {
    closeDatePop();
    return;
  }
  close();
});
globalThis.LookonSavedPanel = {
  open,
  close,
  isOpen,
  refresh,
  openManage,
  closeManage,
  setViewMode,
  paintSourcesCenter,
  paintLabels,
  paintMemoryStats: () => paintMemoryStats(),
  refreshMemorySourcesUi: () => refreshMemorySourcesUi(),
};

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  if (changes[CATALOG_STYLE_KEY]) {
    catalogRailMark = normalizeCatalogStyle(changes[CATALOG_STYLE_KEY].newValue).railMark;
    applySavedRailMark();
  }
  if (changes[MEMORY_AGENT_FILTER_KEY]) {
    memoryAgentFilters = normalizeMemoryFilterList(changes[MEMORY_AGENT_FILTER_KEY].newValue);
    draftAgentFilters = copyAgentFilters();
    for (const id of memoryAgentFilters) await markAgentVisited(id);
    paintAgentTabs();
    paintHeroSourceActions();
    paintAgentFilterPop();
    if (panel && !panel.hidden && viewMode === 'memory') paintResults();
  }
  if (changes[MEMORY_VISITED_AGENTS_KEY]) {
    await loadVisitedAgents();
    paintAgentTabs();
  }
  if (changes[MEMORY_OPEN_MANAGE_KEY]?.newValue) {
    viewMode = 'memory';
    let focusFamily = '';
    try {
      const focusBag = await chrome.storage.local.get(MEMORY_MANAGE_FOCUS_KEY);
      focusFamily = String(focusBag?.[MEMORY_MANAGE_FOCUS_KEY] || '');
      await chrome.storage.local.remove(MEMORY_MANAGE_FOCUS_KEY);
      await chrome.storage.local.remove(MEMORY_OPEN_MANAGE_KEY);
    } catch {
      /* ignore */
    }
    openManage({ focusFamily });
  }
  if (changes.lookon_ui_lang) {
    await loadUiLang();
    paintLabels();
    if (panel && !panel.hidden) {
      if (viewMode === 'memory') paintAgentTabs();
      else paintTabs();
      paintResults();
    }
  }
  if (changes.lookon_saved_view?.newValue) {
    query = '';
    platform = '';
    since = '';
    until = '';
    datePreset = '';
    sortNewestFirst = true;
    roleFilter = '';
    sourceKindFilter = '';
    openFolderId = null;
    await open(changes.lookon_saved_view.newValue.id);
  } else if (changes.lookon_saved_changed && panel && !panel.hidden) {
    schedulePanelSync({ showProgress: false });
  }
  if (changes.lookon_gemini_rpc_import_meta_v1 && panel && !panel.hidden && viewMode === 'memory') {
    const st = await fetchGeminiImportMetaStatus();
    if (st) {
      const waitSec = Math.max(0, Math.ceil((Number(st.waitMs) || 0) / 1000));
      paintGeminiImportProgressChip(st, {
        paused: !!st.autoRun && (st.phase === 'paused' || waitSec > 0),
        backoffSec: st.autoRun ? waitSec : 0,
        done: st.phase === 'done' && !st.autoRun,
      });
    }
    if (st?.autoRun && !geminiImportRunning) {
      maybeAttachGeminiImportWatcher().catch(() => {});
    }
    await refresh({ soft: true }).catch(() => {});
  }
});

await loadUiLang();
await refreshCatalogRailMark();
try {
  memorySources = await loadMemorySources();
  syncLegacyDirNamesFromSources();
  const stored = await chrome.storage.local.get([
    'lookon_codex_dir_name',
    'lookon_wb_dir_name',
    'lookon_dsh_dir_name',
    'lookon_mm_dir_name',
    CODEX_SOURCE_KEY,
  ]);
  if (!codexDirName) codexDirName = stored.lookon_codex_dir_name || '';
  if (!wbDirName) wbDirName = stored.lookon_wb_dir_name || '';
  if (!dshDirName) dshDirName = stored.lookon_dsh_dir_name || '';
  if (!mmDirName) mmDirName = stored.lookon_mm_dir_name || '';
  const src = stored[CODEX_SOURCE_KEY];
  if (src && typeof src === 'object') codexSource = { ...codexSource, ...src };
  if (isLikelyDocumentsFolder(codexDirName)) {
    await clearCodexDirHandle();
  }
  if (isLikelyDocumentsFolder(wbDirName)) {
    await clearWbDirHandle();
  }
  if (isLikelyDocumentsFolder(dshDirName)) {
    await clearDshDirHandle();
  }
  if (isLikelyDocumentsFolder(mmDirName)) {
    await clearMmDirHandle();
  }
} catch {
  /* ignore */
}
paintLabels();
const pending = await chrome.storage.local.get('lookon_saved_view');
if (pending.lookon_saved_view && Date.now() - pending.lookon_saved_view.at < 15000) {
  open(pending.lookon_saved_view.id);
}
