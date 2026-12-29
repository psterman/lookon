/**
 * Lookon 本机保管域目录（真源）。
 * 同步底座与门户 IA 必须按域分流；状态（synced）是属性，不是一级导航。
 *
 * syncPolicy:
 *   never            — 永不进入同步（凭据等）
 *   local_only       — 仅本机
 *   reading_library  — 过目站阅读库（可明文元数据）
 *   encrypted_vault  — 客户端加密后再入库
 *   metadata_only    — 仅脱敏元数据
 */

export const SYNC_POLICIES = Object.freeze({
  never: 'never',
  local_only: 'local_only',
  reading_library: 'reading_library',
  encrypted_vault: 'encrypted_vault',
  metadata_only: 'metadata_only',
});

/** 密钥 / 凭据存储键黑名单 — 任何导出不得包含这些键的值。 */
export const SECRET_STORAGE_KEYS = Object.freeze([
  'kimi_refresh_token',
  'raccoon_creds',
  'zen_creds',
  'workbuddy_creds',
  'raccoon_pending',
  'zen_pending',
  'workbuddy_pending',
  'lookon_custom_providers',
]);

/** 字段名黑名单（对象属性）。 */
export const SECRET_FIELD_NAMES = Object.freeze([
  'refresh_token',
  'access_token',
  'apiKey',
  'api_key',
  'password',
  'token',
  'secret',
  'client_secret',
]);

/**
 * @typedef {'content'|'channels'|'org'|'rules'} DomainGroup
 * @typedef {{
 *   id: string,
 *   group: DomainGroup,
 *   label: string,
 *   storage: string,
 *   containsSecrets: boolean,
 *   syncPolicy: string,
 *   notes?: string,
 * }} LookonDomain
 */

/** @type {LookonDomain[]} */
export const LOOKON_DOMAINS = Object.freeze([
  // —— Content ——
  {
    id: 'clips',
    group: 'content',
    label: '剪藏队列',
    storage: 'chrome.storage.local:guomu_clips',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.reading_library,
    notes: '「加入过目」暂存；ack 后本机删除',
  },
  {
    id: 'bookmarks',
    group: 'content',
    label: 'AI 目录收藏',
    storage: 'idb:lookon-saved-answers/answers',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.reading_library,
    notes: '侧栏收藏条目；可带 folderId',
  },
  {
    id: 'memory',
    group: 'content',
    label: '会话记忆',
    storage: 'idb:lookon-saved-answers/conversations+messages',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.encrypted_vault,
    notes: '完整 Agent 对话；禁止灌入阅读库明文',
  },

  {
    id: 'forum_reading',
    group: 'content',
    label: '论坛阅读状态',
    storage: 'chrome.storage.local:lookon_forum_vdir_thread_state_v1|lookon_forum_vdir_read|lookon_forum_vdir_replied|lookon_forum_vdir_resume|lookon_forum_vdir_ref_stack|lookon_forum_site_enabled_v1',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.local_only,
    notes: '按 siteId:topicId 分区（见 forum-sites.js）；含已读/续读/收藏/忽略，不进阅读库明文',
  },

  // —— Channels ——
  {
    id: 'providers',
    group: 'channels',
    label: '解读通道',
    storage: 'chrome.storage.local:active_provider|provider_ready|*_creds|lookon_custom_providers',
    containsSecrets: true,
    syncPolicy: SYNC_POLICIES.metadata_only,
    notes: '可导出已开通通道 id；凭据 never；自定义通道含 apiKey',
  },
  {
    id: 'web_agents',
    group: 'channels',
    label: '网页 Agent 源',
    storage: 'chrome.storage.local:lookon_memory_*|runtime mirrors',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.metadata_only,
    notes: '平台、上次同步时间等；无会话正文',
  },
  {
    id: 'local_agents',
    group: 'channels',
    label: '本机 Agent 文件夹',
    storage: 'File System Access handles + import config',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.local_only,
    notes: '句柄/路径留本机；可暴露已绑定类型名',
  },

  // —— Org（≠ 过目站 tag_packs）——
  {
    id: 'folders',
    group: 'org',
    label: '收藏文件夹',
    storage: 'idb:lookon-saved-answers/folders',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.reading_library,
    notes: '随 bookmarks 导出；不是站端 tag_packs',
  },
  {
    id: 'platform_filters',
    group: 'org',
    label: '平台筛选',
    storage: 'chrome.storage.local:lookon_memory_agent_filter',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.local_only,
    notes: '侧栏「收藏 tags」式筛选，非云端标签包',
  },

  // —— Rules ——
  {
    id: 'portal_link',
    group: 'rules',
    label: '过目站联动',
    storage: 'chrome.storage.local:lookon_portal_integration + sync:guomuPref',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.local_only,
    notes: 'guomuPref 仅非敏感偏好可进 chrome.storage.sync',
  },
  {
    id: 'clip_routing',
    group: 'rules',
    label: '剪藏栏目映射',
    storage: 'chrome.storage.local:guomu_clip_prefs',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.local_only,
    notes: '站→扩展单向推送 columns；不进 Org',
  },
  {
    id: 'reading_behavior',
    group: 'rules',
    label: '阅读行为开关',
    storage: 'lookon_auto_follow|jina|selection_bar|page_fab|deny lists',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.local_only,
  },
  {
    id: 'templates',
    group: 'rules',
    label: '提示词模板',
    storage: 'chrome.storage.local:lookon_templates|lookon_hidden_templates',
    containsSecrets: false,
    syncPolicy: SYNC_POLICIES.local_only,
  },
]);

export const DOMAIN_BY_ID = Object.freeze(
  Object.fromEntries(LOOKON_DOMAINS.map((d) => [d.id, d])),
);

export function listDomainsByGroup(group) {
  return LOOKON_DOMAINS.filter((d) => d.group === group);
}

export function getDomain(id) {
  return DOMAIN_BY_ID[String(id || '')] || null;
}

export function isSecretStorageKey(key) {
  return SECRET_STORAGE_KEYS.includes(String(key || ''));
}

export function isSecretFieldName(name) {
  const n = String(name || '');
  if (SECRET_FIELD_NAMES.includes(n)) return true;
  return /(_token|api[_-]?key|password|secret)$/i.test(n);
}

/** 深拷贝并剔除密钥字段（用于 metadata 导出护栏）。 */
export function stripSecrets(value, depth = 0) {
  if (depth > 8 || value == null) return value;
  if (Array.isArray(value)) return value.map((v) => stripSecrets(v, depth + 1));
  if (typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (isSecretFieldName(k) || isSecretStorageKey(k)) continue;
    out[k] = stripSecrets(v, depth + 1);
  }
  return out;
}

/**
 * 组装 domains_inventory 响应骨架（计数由调用方注入）。
 * @param {Record<string, { count?: number, extra?: object }>} counts
 */
export function buildDomainsInventory(counts = {}) {
  const domains = LOOKON_DOMAINS.map((d) => {
    const c = counts[d.id] || {};
    return {
      id: d.id,
      group: d.group,
      label: d.label,
      syncPolicy: d.syncPolicy,
      containsSecrets: d.containsSecrets,
      count: Number(c.count) || 0,
      ...(c.extra && typeof c.extra === 'object' ? { extra: stripSecrets(c.extra) } : {}),
    };
  });
  return {
    ok: true,
    kind: 'lookon-domains-inventory',
    version: 1,
    note: '过目站 tag_packs ≠ 插件 folders；memory 仅 encrypted_vault',
    domains,
    groups: {
      content: listDomainsByGroup('content').map((d) => d.id),
      channels: listDomainsByGroup('channels').map((d) => d.id),
      org: listDomainsByGroup('org').map((d) => d.id),
      rules: listDomainsByGroup('rules').map((d) => d.id),
    },
  };
}

/** domain_export 允许的域（有实现或明确拒绝对正文）。 */
export const EXPORTABLE_DOMAINS = Object.freeze([
  'clips',
  'bookmarks',
  'memory',
  'folders',
  'providers',
  'web_agents',
  'portal_link',
  'clip_routing',
]);
