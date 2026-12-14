/**
 * Unified Agent family view for 「管理 AI」.
 * Aggregates local memorySources + web capability registry into Agent rows.
 * Web rows are NOT written into memorySources (local-only store).
 */

import { connectedSources, withoutRetiredSources } from './saved-memory-sources.js';
import { getSourceAdapter } from './saved-source-adapters.js';

export const WEB_AGENT_RUNTIME_KEY = 'lookon_web_agent_runtime_v1';
export const PINNED_AGENTS_KEY = 'lookon_pinned_agents_v1';

/** Product family display order (rail + manage). */
export const FAMILY_ORDER = [
  'chatgpt',
  'workbuddy',
  'marvis',
  'minimax',
  'claude',
  'qwen',
  'cursor',
  'codebuddy',
  'opencode',
  'orca',
  'perplexity',
  'kimi',
  'deepseek',
  'dsh',
  'gemini',
  'doubao',
  'yuanbao',
  'youtube',
  'bilibili',
  'ted',
  'khan',
  'custom',
];

/**
 * Static web capability registry (origin + platforms).
 * Runtime status lives in chrome.storage under WEB_AGENT_RUNTIME_KEY.
 * @type {Record<string, {
 *   family: string,
 *   platforms: string[],
 *   origin: string,
 *   openUrl: string,
 *   label: string,
 *   icon: string,
 *   loginCapable?: boolean,
 *   localLabelKey?: string,
 * }>}
 */
export const WEB_AGENT_REGISTRY = {
  chatgpt: {
    family: 'chatgpt',
    platforms: ['chatgpt'],
    origin: 'https://chatgpt.com',
    openUrl: 'https://chatgpt.com/',
    label: 'ChatGPT',
    icon: 'chatgpt',
    localLabelKey: 'agentLocalCodexTitle',
  },
  workbuddy: {
    family: 'workbuddy',
    platforms: ['workbuddy'],
    origin: 'https://workbuddy.ai',
    openUrl: 'https://workbuddy.ai/',
    label: 'WorkBuddy',
    icon: 'workbuddy',
  },
  minimax: {
    family: 'minimax',
    platforms: ['minimax'],
    origin: 'https://agent.minimaxi.com',
    openUrl: 'https://agent.minimaxi.com/',
    label: 'MiniMax',
    icon: 'minimax',
  },
  claude: {
    family: 'claude',
    platforms: ['claude'],
    origin: 'https://claude.ai',
    openUrl: 'https://claude.ai/',
    label: 'Claude',
    icon: 'claude',
    loginCapable: true,
    localLabelKey: 'agentLocalClaudeTitle',
  },
  qwen: {
    family: 'qwen',
    platforms: ['qwen'],
    origin: 'https://chat.qwen.ai',
    openUrl: 'https://chat.qwen.ai/',
    label: 'Qwen',
    icon: 'qwen',
  },
  kimi: {
    family: 'kimi',
    platforms: ['kimi'],
    origin: 'https://www.kimi.com',
    openUrl: 'https://www.kimi.com/',
    label: 'Kimi',
    icon: 'kimi',
  },
  deepseek: {
    family: 'deepseek',
    platforms: ['deepseek'],
    origin: 'https://chat.deepseek.com',
    openUrl: 'https://chat.deepseek.com/',
    label: 'DeepSeek',
    icon: 'deepseek',
  },
  dsh: {
    family: 'dsh',
    platforms: ['dsh'],
    origin: 'https://chat.deepseek.com',
    openUrl: 'https://chat.deepseek.com/',
    label: 'DeepSeek Harness',
    icon: 'dsh',
  },
  gemini: {
    family: 'gemini',
    platforms: ['gemini'],
    origin: 'https://gemini.google.com',
    openUrl: 'https://gemini.google.com/app',
    label: 'Gemini',
    icon: 'gemini',
  },
  doubao: {
    family: 'doubao',
    platforms: ['doubao'],
    origin: 'https://www.doubao.com',
    openUrl: 'https://www.doubao.com/',
    label: '豆包',
    icon: 'doubao',
  },
  yuanbao: {
    family: 'yuanbao',
    platforms: ['yuanbao'],
    origin: 'https://yuanbao.tencent.com',
    openUrl: 'https://yuanbao.tencent.com/',
    label: '元宝',
    icon: 'yuanbao',
  },
  perplexity: {
    family: 'perplexity',
    platforms: ['perplexity'],
    origin: 'https://www.perplexity.ai',
    openUrl: 'https://www.perplexity.ai/',
    label: 'Perplexity',
    icon: 'perplexity',
  },
  youtube: {
    family: 'youtube',
    platforms: ['youtube'],
    origin: 'https://www.youtube.com',
    openUrl: 'https://www.youtube.com/',
    label: 'YouTube',
    icon: 'youtube',
  },
  bilibili: {
    family: 'bilibili',
    platforms: ['bilibili'],
    origin: 'https://www.bilibili.com',
    openUrl: 'https://www.bilibili.com/',
    label: 'Bilibili',
    icon: 'bilibili',
  },
  ted: {
    family: 'ted',
    platforms: ['ted'],
    origin: 'https://www.ted.com',
    openUrl: 'https://www.ted.com/talks',
    label: 'TED',
    icon: 'ted',
  },
  khan: {
    family: 'khan',
    platforms: ['khan'],
    origin: 'https://www.khanacademy.org',
    openUrl: 'https://www.khanacademy.org/',
    label: 'Khan Academy',
    icon: 'khan',
  },
};

/** Local jsonl source type(s) for a product family (Claude = Claude Code + claude.ai web). */
export const FAMILY_LOCAL_SOURCE_TYPES = {
  chatgpt: ['codex'],
  workbuddy: ['workbuddy'],
  marvis: ['marvis'],
  minimax: ['minimax'],
  dsh: ['dsh'],
  claude: ['claude'],
  qwen: ['qwen'],
  cursor: ['cursor'],
  codebuddy: ['codebuddy'],
  opencode: ['opencode'],
  orca: ['orca'],
  custom: ['custom'],
};

/** Families that are local-only (no web auto-save surface). */
export const LOCAL_ONLY_FAMILIES = new Set(['cursor', 'codebuddy', 'marvis', 'opencode', 'orca']);

/**
 * Video / transcript sites — not chat agents.
 * Never appear in「我的 Agent」or「添加 AI」(sessions may still filter by platform).
 */
export const VIDEO_FAMILIES = new Set(['youtube', 'bilibili', 'ted', 'khan']);

/**
 * The ~17 chat/agent products users may add: web auto-sync backups + local-import agents.
 * Must stay aligned with PAGE_MEMORY_PLATFORMS + local-only families (not video).
 */
export const ADDABLE_CHAT_FAMILIES = new Set([
  'chatgpt',
  'workbuddy',
  'marvis',
  'minimax',
  'claude',
  'qwen',
  'cursor',
  'codebuddy',
  'opencode',
  'orca',
  'perplexity',
  'kimi',
  'deepseek',
  'dsh',
  'gemini',
  'doubao',
  'yuanbao',
]);

/**
 * Local-only families removed from product (no connect / catalog / branding).
 * Kept only so already-imported rows stay filtered out of「添加 AI」.
 */
export const LOCAL_CONNECT_RETIRED = new Set(['trae']);

/** True when family is a video site (not a chat agent for 添加 AI). */
export function isVideoFamily(family) {
  return VIDEO_FAMILIES.has(String(family || ''));
}

/** True when family belongs in「添加 AI」(chat DB batch, not video). */
export function isAddableChatFamily(family) {
  const id = String(family || '');
  if (!id || VIDEO_FAMILIES.has(id) || LOCAL_CONNECT_RETIRED.has(id)) return false;
  if (id === 'custom') return true;
  return ADDABLE_CHAT_FAMILIES.has(id);
}

/**
 * Normalize a web-runtime status row.
 * @param {object} raw
 */
export function normalizeWebRuntime(raw = {}) {
  return {
    lastSyncAt: Number(raw.lastSyncAt) || 0,
    lastError: raw.lastError ? String(raw.lastError).slice(0, 200) : null,
    status: String(raw.status || '').slice(0, 40) || 'idle',
    needLogin: !!raw.needLogin,
    partial: !!raw.partial,
    noTabs: !!raw.noTabs,
  };
}

/**
 * @param {Record<string, object>|null|undefined} map
 * @returns {Record<string, ReturnType<typeof normalizeWebRuntime>>}
 */
export function normalizeWebRuntimeMap(map) {
  const out = {};
  if (!map || typeof map !== 'object') return out;
  for (const [k, v] of Object.entries(map)) {
    out[String(k)] = normalizeWebRuntime(v);
  }
  return out;
}

export async function loadWebAgentRuntime() {
  try {
    const data = await chrome.storage.local.get(WEB_AGENT_RUNTIME_KEY);
    return normalizeWebRuntimeMap(data?.[WEB_AGENT_RUNTIME_KEY]);
  } catch {
    return {};
  }
}

export async function saveWebAgentRuntime(map) {
  const next = normalizeWebRuntimeMap(map);
  await chrome.storage.local.set({ [WEB_AGENT_RUNTIME_KEY]: next });
  return next;
}

export async function patchWebAgentRuntime(family, patch = {}) {
  const map = await loadWebAgentRuntime();
  const fam = String(family || '');
  if (!fam) return map;
  map[fam] = normalizeWebRuntime({ ...(map[fam] || {}), ...patch });
  return saveWebAgentRuntime(map);
}

export async function loadPinnedAgents() {
  try {
    const data = await chrome.storage.local.get(PINNED_AGENTS_KEY);
    const list = data?.[PINNED_AGENTS_KEY];
    return Array.isArray(list) ? list.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function savePinnedAgents(list) {
  const next = [...new Set((Array.isArray(list) ? list : []).map(String).filter(Boolean))];
  await chrome.storage.local.set({ [PINNED_AGENTS_KEY]: next });
  return next;
}

export async function pinAgent(family) {
  const fam = String(family || '');
  if (!fam) return loadPinnedAgents();
  const list = await loadPinnedAgents();
  if (list.includes(fam)) return list;
  return savePinnedAgents([...list, fam]);
}

export function familyForLocalType(type) {
  const t = String(type || '');
  if (t === 'codex') return 'chatgpt';
  if (t === 'custom') return 'custom';
  for (const [fam, types] of Object.entries(FAMILY_LOCAL_SOURCE_TYPES)) {
    if (types.includes(t)) return fam;
  }
  return '';
}

export function localTypesForFamily(family) {
  return FAMILY_LOCAL_SOURCE_TYPES[String(family || '')] || [];
}

/**
 * Map platforms → family id (codex → chatgpt).
 * @param {string} platform
 * @param {(id: string) => boolean} [isFamily]
 */
export function familyOfPlatform(platform, isFamily) {
  const p = String(platform || '');
  if (!p) return '';
  if (p === 'codex') return 'chatgpt';
  if (p === 'doubao_agent') return 'doubao';
  // Retired sources: keep id so already-imported sessions still group (no product branding).
  if (LOCAL_CONNECT_RETIRED.has(p)) return p;
  if (typeof isFamily === 'function' && isFamily(p)) return p;
  if (WEB_AGENT_REGISTRY[p] || FAMILY_LOCAL_SOURCE_TYPES[p] || LOCAL_ONLY_FAMILIES.has(p)) {
    return p;
  }
  return '';
}

function sourceNeedsReauth(source) {
  if (!source) return false;
  if (source.needsReauth && source.permission === 'denied') return true;
  if (source.status === 'need_auth' && source.permission === 'denied') return true;
  return false;
}

function isLocalConnected(source) {
  return !!(source?.displayName || source?.status === 'connected' || source?.status === 'need_auth');
}

/**
 * Build a user-facing summary descriptor (code + params).
 * UI maps codes → i18n; never expose localTruth / no_tabs / etc.
 *
 * @returns {{
 *   code: string,
 *   params?: Record<string, string|number>,
 *   lines: string[],
 *   primaryAction: 'update'|'login'|'connect'|'open_site'|'reauth'|'none',
 *   tone: 'ok'|'warn'|'muted'|'err',
 * }}
 */
export function summarizeAgentState(row, { autoWebMemory = true } = {}) {
  const web = row.web;
  const locals = row.locals || [];
  const linked = locals.filter((s) => isLocalConnected(s.source));
  const reauth = linked.find((s) => sourceNeedsReauth(s.source));
  const hasWeb = !!web;
  const webRuntime = web?.runtime || null;
  const lines = [];
  let primaryAction = 'update';
  let tone = 'ok';
  let code = 'ok';

  const canOfferConnect =
    !LOCAL_CONNECT_RETIRED.has(row.family) && localTypesForFamily(row.family).length > 0;
  const localOnly =
    !hasWeb &&
    (LOCAL_ONLY_FAMILIES.has(row.family) || canOfferConnect);

  // Catalog (not yet in 我的): one verb「添加」— no 更新 / 连接电脑版 / 打开网站 mix.
  // Video sites are never catalog-addable (visit-driven only).
  if (!row.inMine) {
    if (
      VIDEO_FAMILIES.has(row.family) ||
      (LOCAL_CONNECT_RETIRED.has(row.family) && !hasWeb && !linked.length)
    ) {
      return {
        code: VIDEO_FAMILIES.has(row.family) ? 'video_visit' : 'retired_local',
        lines: [],
        primaryAction: 'none',
        tone: 'muted',
        lastSyncAt: 0,
        params: {},
      };
    }
    primaryAction = 'add';
    tone = 'muted';
    if (localOnly) {
      code = 'catalog_add_local';
      lines.push('catalog_add_local');
    } else {
      code = 'catalog_add_web';
      lines.push('catalog_add_web');
    }
    return {
      code,
      lines,
      primaryAction,
      tone,
      lastSyncAt: Math.max(
        Number(webRuntime?.lastSyncAt) || 0,
        ...linked.map((s) => Number(s.source.lastSyncAt) || 0),
      ),
      params: {},
    };
  }

  if (reauth) {
    if (hasWeb && webRuntime?.status === 'ok') {
      code = 'web_ok_local_reauth';
      lines.push('web_ok_local_reauth');
    } else {
      code = 'local_reauth';
      lines.push('local_reauth');
    }
    primaryAction = 'reauth';
    tone = 'warn';
  } else if (webRuntime?.needLogin || webRuntime?.status === 'need_login') {
    code = 'need_login';
    lines.push('need_login');
    primaryAction = 'login';
    tone = 'warn';
  } else if (webRuntime?.partial) {
    code = 'partial';
    lines.push('partial');
    primaryAction = 'update';
    tone = 'warn';
  } else if (hasWeb && !autoWebMemory) {
    code = 'web_auto_off';
    lines.push('web_auto_off');
    primaryAction = 'update';
    tone = 'muted';
  } else if (hasWeb && webRuntime?.noTabs && !linked.length && !row.sessionCount) {
    code = 'no_tabs';
    lines.push('no_tabs');
    // Already in 我的: open the site so auto-save can start — not a catalog CTA.
    primaryAction = 'open_site';
    tone = 'muted';
  } else if (hasWeb) {
    lines.push('web_auto');
    code = 'web_auto';
  }

  if (linked.length && !reauth) {
    const codex = linked.find((s) => s.source.type === 'codex');
    if (codex) lines.push('local_codex');
    else lines.push('local_connected');
    if (!hasWeb) {
      code = code === 'ok' ? 'local_connected' : code;
    }
  }

  if (!lines.length) {
    if (hasWeb) {
      lines.push('web_auto');
      code = 'web_auto';
    } else if (LOCAL_CONNECT_RETIRED.has(row.family) && !linked.length) {
      primaryAction = 'none';
      tone = 'muted';
      code = 'retired_local';
    }
  }

  const lastAt = Math.max(
    Number(webRuntime?.lastSyncAt) || 0,
    ...linked.map((s) => Number(s.source.lastSyncAt) || 0),
  );

  return {
    code,
    lines,
    primaryAction,
    tone,
    lastSyncAt: lastAt,
    params: {},
  };
}

/**
 * @typedef {object} FamilySourcesInput
 * @property {object[]} [memorySources]
 * @property {object[]} [conversations]
 * @property {Record<string, object>} [webRuntime]
 * @property {Iterable<string>|Set<string>|string[]} [visitedAgents]
 * @property {string[]} [pinnedAgents]
 * @property {boolean} [autoWebMemory]
 * @property {(platform: string) => string} [familyOf]
 */

/**
 * Aggregate local + web into Agent rows for 「管理 AI」.
 * @param {FamilySourcesInput} input
 * @returns {{ mine: object[], catalog: object[], all: object[] }}
 */
export function buildFamilySourcesView(input = {}) {
  const memorySources = withoutRetiredSources(input.memorySources || []);
  const conversations = Array.isArray(input.conversations) ? input.conversations : [];
  const webRuntime = normalizeWebRuntimeMap(input.webRuntime);
  const visited = new Set(
    [...(input.visitedAgents || [])].map(String).filter(Boolean),
  );
  const pinned = new Set((input.pinnedAgents || []).map(String).filter(Boolean));
  const autoWebMemory = input.autoWebMemory !== false;
  const familyOf =
    typeof input.familyOf === 'function'
      ? input.familyOf
      : (p) => familyOfPlatform(p);

  /** @type {Map<string, object>} */
  const byFamily = new Map();

  const ensure = (family, seed = {}) => {
    const id = String(family || '');
    if (!id) return null;
    if (!byFamily.has(id)) {
      const webReg = WEB_AGENT_REGISTRY[id] || null;
      byFamily.set(id, {
        family: id,
        name: seed.name || webReg?.label || id,
        icon: seed.icon || webReg?.icon || id,
        web: webReg
          ? {
              kind: 'web',
              family: id,
              origin: webReg.origin,
              openUrl: webReg.openUrl,
              platforms: [...webReg.platforms],
              loginCapable: !!webReg.loginCapable,
              localLabelKey: webReg.localLabelKey || '',
              runtime: webRuntime[id] || normalizeWebRuntime({}),
            }
          : null,
        locals: [],
        sessionCount: 0,
        platformsSeen: new Set(),
        inMine: false,
      });
    }
    return byFamily.get(id);
  };

  // Seed every known web + local-capable family into the catalog pool.
  // LOCAL_CONNECT_RETIRED (if any) stay out of catalog until linked / have sessions.
  for (const id of Object.keys(WEB_AGENT_REGISTRY)) ensure(id);
  for (const id of Object.keys(FAMILY_LOCAL_SOURCE_TYPES)) {
    if (LOCAL_CONNECT_RETIRED.has(id)) continue;
    const localType = FAMILY_LOCAL_SOURCE_TYPES[id]?.[0];
    const adapter = localType ? getSourceAdapter(localType) : null;
    ensure(id, {
      name: adapter?.label || id,
      icon: adapter?.icon || id,
    });
  }
  for (const id of LOCAL_ONLY_FAMILIES) {
    if (LOCAL_CONNECT_RETIRED.has(id)) continue;
    if (byFamily.has(id)) continue;
    const localType = FAMILY_LOCAL_SOURCE_TYPES[id]?.[0] || id;
    const adapter = getSourceAdapter(localType);
    ensure(id, {
      name: adapter?.label || id,
      icon: adapter?.icon || id,
    });
  }

  // Attach local sources (including multiple custom).
  for (const source of memorySources) {
    let fam = familyForLocalType(source.type);
    if (source.type === 'custom') {
      const plat = String(source.platform || '').trim();
      fam = plat && plat !== 'custom' ? familyOf(plat) || 'custom' : 'custom';
    }
    const row = ensure(fam, {
      name: source.type === 'custom' ? source.name : undefined,
      icon: source.icon || undefined,
    });
    if (!row) continue;
    const adapter = getSourceAdapter(source.type);
    row.locals.push({
      kind: 'local',
      sourceId: source.id,
      type: source.type,
      name: source.name || adapter?.defaultName || source.type,
      connected: isLocalConnected(source),
      needsReauth: sourceNeedsReauth(source),
      source,
      adapter,
    });
  }

  // Session counts by family.
  for (const c of conversations) {
    const plat = String(c?.platform || '');
    const fam = familyOf(plat);
    if (!fam) continue;
    const row = ensure(fam);
    if (!row) continue;
    row.sessionCount += 1;
    row.platformsSeen.add(plat);
  }

  // Decide mine vs catalog.
  for (const row of byFamily.values()) {
    // YouTube / Bilibili / … are transcript sites, not chat agents — never「我的 Agent」.
    if (VIDEO_FAMILIES.has(row.family)) {
      row.inMine = false;
      row.summary = summarizeAgentState(row, { autoWebMemory });
      continue;
    }
    const linked = row.locals.some((s) => s.connected);
    const hasSessions = row.sessionCount > 0;
    const isVisited = visited.has(row.family);
    const isPinned = pinned.has(row.family);
    row.inMine = !!(linked || hasSessions || isPinned || (isVisited && (row.web || linked)));
    // Visited-only web agents still belong in「我的 Agent」so Claude stays visible after browse.
    if (isVisited && row.web) row.inMine = true;
    row.summary = summarizeAgentState(row, { autoWebMemory });
  }

  const sortRows = (a, b) => {
    const ia = FAMILY_ORDER.indexOf(a.family);
    const ib = FAMILY_ORDER.indexOf(b.family);
    const sa = ia < 0 ? 999 : ia;
    const sb = ib < 0 ? 999 : ib;
    if (sa !== sb) return sa - sb;
    return String(a.name).localeCompare(String(b.name));
  };

  const all = [...byFamily.values()].sort(sortRows);
  // Mine / catalog = chat agents only. Video sites never appear as Agent tabs.
  const mine = all.filter((r) => r.inMine && !VIDEO_FAMILIES.has(r.family));
  const catalog = all.filter((r) => {
    if (r.inMine) return false;
    if (VIDEO_FAMILIES.has(r.family)) return false;
    if (!isAddableChatFamily(r.family)) return false;
    if (r.family === 'custom' && !r.locals.length) return false;
    // Retired local-only families: no entry in 添加 AI.
    if (LOCAL_CONNECT_RETIRED.has(r.family) && !r.web) return false;
    return !!(r.web || localTypesForFamily(r.family).length);
  });

  return { mine, catalog, all };
}

/**
 * Format sync lastResult counters for agent cards.
 * @param {object|null|undefined} lastResult
 * @param {(key: string) => string} tr
 * @param {{ fillTpl?: (tpl: string, vars: object) => string }} [opts]
 */
export function formatLastResultSummary(lastResult, tr, opts = {}) {
  const r = lastResult && typeof lastResult === 'object' ? lastResult : null;
  if (!r) return '';
  const fill =
    typeof opts.fillTpl === 'function'
      ? opts.fillTpl
      : (tpl, vars) => {
          let s = String(tpl || '');
          for (const [k, v] of Object.entries(vars || {})) {
            s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
          }
          return s;
        };
  // tr() returns the key when missing — never treat that as a template.
  const tOr = (key, fallback) => {
    const v = typeof tr === 'function' ? tr(key) : '';
    return v && v !== key ? v : fallback;
  };
  const parts = [];
  const added = Number(r.addedSessions) || 0;
  const updated = Number(r.updatedSessions) || 0;
  const failed = Number(r.failedFiles) || 0;
  const skipped = Number(r.skippedUnchanged) || 0;
  if (added > 0) {
    parts.push(fill(tOr('agentSyncAdded', '新增 {n}'), { n: String(added) }));
  }
  if (updated > 0) {
    parts.push(fill(tOr('agentSyncUpdated', '更新 {n}'), { n: String(updated) }));
  }
  if (failed > 0) {
    parts.push(fill(tOr('agentSyncFailCount', '{n} 个失败'), { n: String(failed) }));
  }
  if (skipped > 0 && !added && !updated) {
    parts.push(tOr('agentSyncUnchanged', '无变化'));
  }
  const consistency = String(r.consistency || '');
  if (consistency === 'wal-fallback' || r.fellBackMainOnly) {
    parts.push(tOr('agentSyncWalFallback', 'WAL 回退（可能不完整）'));
  } else if (consistency === 'main-only' && r.hasWal === false) {
    parts.push(tOr('agentSyncMainOnly', '仅主库'));
  }
  const completeness = String(r.completeness || '');
  if (completeness === 'partial') {
    parts.push(tOr('agentSyncPartial', '部分完整'));
  } else if (completeness === 'visible_only') {
    parts.push(tOr('agentSyncVisibleOnly', '可见快照'));
  }
  if (r.error) {
    parts.push(String(r.error).slice(0, 80));
  }
  return parts.filter(Boolean).join(' · ');
}

/**
 * Resolve user-facing summary text from summarizeAgentState result.
 * @param {ReturnType<typeof summarizeAgentState>} summary
 * @param {(key: string) => string} tr
 * @param {{ formatAgo?: (ts: number) => string, lastResult?: object|null, fillTpl?: Function }} [opts]
 */
export function formatAgentSummaryText(summary, tr, opts = {}) {
  const lines = [];
  const map = {
    web_auto: () => tr('agentSummaryWebAuto') || '浏览时自动保存',
    web_auto_off: () => tr('agentSummaryWebOff') || '网页自动保存已关闭，仍可手动更新',
    no_tabs: () => tr('agentSummaryNoTabs') || '打开对话页后，会自动保存',
    need_login: () => tr('agentSummaryNeedLogin') || '登录后可导入网页历史',
    local_reauth: () => tr('agentSummaryNeedReauth') || '电脑版需要重新授权',
    web_ok_local_reauth: () =>
      tr('agentSummaryWebOkLocalFail') || '网页已更新，电脑版需要重新授权',
    partial: () => tr('agentSummaryPartial') || '已保存部分会话，部分历史未更新',
    local_connected: () => tr('agentSummaryLocalConnected') || '已导入本机会话',
    local_codex: () => tr('agentSummaryLocalCodex') || '已连接 Codex',
    catalog_connect: () =>
      tr('agentCatalogBadgeLocal') ||
      tr('agentSummaryCatalogAddLocal') ||
      tr('agentSummaryCatalogConnect') ||
      '本地同步',
    catalog_add_local: () =>
      tr('agentCatalogBadgeLocal') || tr('agentSummaryCatalogAddLocal') || '本地同步',
    catalog_add_web: () =>
      tr('agentCatalogBadgeWeb') || tr('agentSummaryCatalogAddWeb') || '网络自动同步',
    local_updating: () => tr('agentSummaryLocalUpdating') || '正在导入本机会话',
  };
  for (const code of summary?.lines || []) {
    const fn = map[code];
    if (fn) lines.push(fn());
  }
  const ago =
    summary?.lastSyncAt && typeof opts.formatAgo === 'function'
      ? opts.formatAgo(summary.lastSyncAt)
      : '';
  if (ago) {
    const tpl = tr('agentSummaryLastUpdate') || '最近更新 {ago}';
    lines.push(tpl.replace('{ago}', ago));
  }
  const resultLine = formatLastResultSummary(opts.lastResult, tr, { fillTpl: opts.fillTpl });
  if (resultLine) lines.push(resultLine);
  return lines.filter(Boolean).join(' · ');
}

export function primaryActionLabel(action, tr) {
  if (action === 'add') return tr('agentActionAdd') || '添加';
  if (action === 'login') return tr('agentActionLogin') || '去登录';
  // Mine-detail local import — avoid「连接电脑版」jargon on the catalog.
  if (action === 'connect') return tr('agentActionConnect') || '导入本机';
  if (action === 'reauth') return tr('agentActionReauth') || '重新授权';
  if (action === 'open_site') return tr('agentActionOpenSite') || '打开网页';
  if (action === 'none') return '';
  return tr('agentActionUpdate') || '更新';
}

/**
 * Split「添加 AI」catalog into web + local lanes.
 * Dual-capable products (WorkBuddy, Claude, ChatGPT/Codex, …) appear in BOTH —
 * local lane is forced so users are not stuck seeing only「网络自动同步」.
 * @param {object[]} catalog
 * @returns {{ webCatalog: object[], localCatalog: object[] }}
 */
export function splitCatalogBySyncLane(catalog) {
  const list = Array.isArray(catalog) ? catalog : [];
  const webCatalog = [];
  const localCatalog = [];
  const seenLocal = new Set();
  for (const row of list) {
    const hasWeb = !!row?.web;
    const localTypes = localTypesForFamily(row?.family);
    const hasLocal = localTypes.length > 0 && !LOCAL_CONNECT_RETIRED.has(row?.family);
    if (hasWeb) {
      webCatalog.push({ ...row, catalogLane: 'web' });
    }
    if (hasLocal && !seenLocal.has(row.family)) {
      seenLocal.add(row.family);
      localCatalog.push({
        ...row,
        catalogLane: 'local',
        summary: {
          ...(row.summary || {}),
          code: 'catalog_add_local',
          lines: ['catalog_add_local'],
          primaryAction: 'add',
        },
      });
    }
    if (!hasWeb && !hasLocal) {
      webCatalog.push(row);
    }
  }
  return { webCatalog, localCatalog };
}

const api = {
  WEB_AGENT_RUNTIME_KEY,
  PINNED_AGENTS_KEY,
  FAMILY_ORDER,
  WEB_AGENT_REGISTRY,
  FAMILY_LOCAL_SOURCE_TYPES,
  LOCAL_ONLY_FAMILIES,
  VIDEO_FAMILIES,
  ADDABLE_CHAT_FAMILIES,
  LOCAL_CONNECT_RETIRED,
  isVideoFamily,
  isAddableChatFamily,
  normalizeWebRuntime,
  normalizeWebRuntimeMap,
  loadWebAgentRuntime,
  saveWebAgentRuntime,
  patchWebAgentRuntime,
  loadPinnedAgents,
  savePinnedAgents,
  pinAgent,
  familyForLocalType,
  localTypesForFamily,
  familyOfPlatform,
  summarizeAgentState,
  buildFamilySourcesView,
  formatAgentSummaryText,
  formatLastResultSummary,
  primaryActionLabel,
  splitCatalogBySyncLane,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonFamilySources = api;
}
