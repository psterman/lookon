/**
 * Claude.ai session API → Lookon memory payloads.
 * Cookie auth stays in the page; this module only maps JSON shapes.
 */

/** Prefer an org that advertises chat; else first with a uuid. */
export function pickChatOrg(orgs) {
  const list = Array.isArray(orgs) ? orgs : [];
  const withChat = list.find((o) => {
    const caps = o?.capabilities;
    return Array.isArray(caps) && caps.map(String).includes('chat') && o?.uuid;
  });
  if (withChat?.uuid) return withChat;
  const any = list.find((o) => o?.uuid);
  return any || null;
}

/** Walk parent_message_uuid from leaf → root; return root→leaf order. */
export function selectActiveLineage(messages, leafUuid) {
  const list = Array.isArray(messages) ? messages : [];
  if (!list.length) return [];
  const leaf = String(leafUuid || '').trim();
  if (!leaf) return list.slice();
  const byId = new Map();
  for (const m of list) {
    const id = String(m?.uuid || '').trim();
    if (id) byId.set(id, m);
  }
  if (!byId.has(leaf)) return list.slice();
  const chain = [];
  const seen = new Set();
  let cur = leaf;
  while (cur && byId.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    const msg = byId.get(cur);
    chain.push(msg);
    const parent = msg?.parent_message_uuid;
    cur = parent && parent !== '00000000-0000-4000-8000-000000000000' ? String(parent) : '';
  }
  chain.reverse();
  return chain.length ? chain : list.slice();
}

function blockText(blocks) {
  if (typeof blocks === 'string') return blocks.trim();
  if (!Array.isArray(blocks)) return '';
  return blocks
    .map((b) => {
      if (!b || typeof b !== 'object') return typeof b === 'string' ? b : '';
      const t = String(b.type || '').toLowerCase();
      if (t === 'text') return typeof b.text === 'string' ? b.text : '';
      return '';
    })
    .filter(Boolean)
    .join('\n')
    .trim();
}

function messagePlainText(msg) {
  const fromBlocks = blockText(msg?.content);
  if (fromBlocks) return fromBlocks;
  return String(msg?.text || '').trim();
}

function mapSender(sender) {
  const s = String(sender || '').toLowerCase();
  if (s === 'human' || s === 'user') return 'user';
  if (s === 'assistant' || s === 'claude') return 'assistant';
  return '';
}

function stripArchivePluginMarkers(name) {
  return String(name || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s*Last message\s+\d+\s+\w+\s+ago\s*\^archived\s*$/i, '')
    .trim();
}

function parseRemoteMs(iso) {
  const t = Date.parse(String(iso || ''));
  return Number.isFinite(t) ? t : 0;
}

/**
 * Active lineage → catalog outline prompts (one row per human turn).
 * Used by the page rail when Claude virtualizes older DOM turns away.
 * @param {object} detail - full chat_conversations/{uuid} response
 * @returns {{ question: string, answer: string, messageId: string, outlineIndex: number, pending?: boolean, userCreatedAt?: number, createdAt?: number, answerCreatedAt?: number }[]}
 */
export function claudeDetailToOutlinePrompts(detail) {
  const lineage = selectActiveLineage(detail?.chat_messages, detail?.current_leaf_message_uuid);
  const prompts = [];
  for (let i = 0; i < lineage.length; i++) {
    const m = lineage[i];
    if (mapSender(m?.sender) !== 'user') continue;
    const question = String(messagePlainText(m) || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (question.length < 2) continue;
    let answer = '';
    let answerCreatedAt = 0;
    let answerMessageId = '';
    for (let j = i + 1; j < lineage.length; j++) {
      const n = lineage[j];
      const role = mapSender(n?.sender);
      if (role === 'user') break;
      if (role === 'assistant') {
        const t = messagePlainText(n);
        if (t.length > answer.length) {
          answer = t;
          answerMessageId = String(n?.uuid || '').trim();
        }
        const at = parseRemoteMs(n?.created_at);
        if (at > answerCreatedAt) answerCreatedAt = at;
      }
    }
    const userCreatedAt = parseRemoteMs(m?.created_at) || 0;
    prompts.push({
      question,
      answer,
      messageId: String(m?.uuid || ''),
      answerMessageId,
      contentSource: 'api',
      outlineIndex: prompts.length,
      ...(answer ? {} : { pending: true }),
      ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
      ...(answerCreatedAt ? { answerCreatedAt } : {}),
    });
  }
  return prompts;
}

/**
 * @param {object} detail - full chat_conversations/{uuid} response
 * @returns {{ conversation: object, messages: object[], remoteUpdatedAt: string } | null}
 */
export function claudeApiToPayload(detail) {
  const uuid = String(detail?.uuid || '').trim();
  if (!uuid || uuid.length < 8) return null;
  const lineage = selectActiveLineage(detail?.chat_messages, detail?.current_leaf_message_uuid);
  const messages = [];
  let turn = 0;
  let lastUserExt = '';
  for (const m of lineage) {
    const role = mapSender(m?.sender);
    const content = messagePlainText(m);
    if (!role || !content) continue;
    const ext = String(m?.uuid || '').trim();
    /** @type {string[]} */
    const legacyExternalIds = [];
    if (role === 'user' && ext) {
      legacyExternalIds.push(`${ext}:user`);
      lastUserExt = ext;
    } else if (role === 'assistant' && lastUserExt) {
      // Match page auto-capture that used `${userUuid}:assistant` before answer UUID.
      legacyExternalIds.push(`${lastUserExt}:assistant`);
    }
    messages.push({
      role,
      content,
      externalId: ext || undefined,
      legacyExternalIds,
      turnIndex: turn++,
      createdAt: parseRemoteMs(m?.created_at) || undefined,
      contentSource: 'api',
      contentFormat: 'markdown',
      contentCompleteness: 'complete',
      complete: true,
    });
  }
  if (!messages.length) return null;
  const title =
    stripArchivePluginMarkers(detail?.name) ||
    String(messages.find((x) => x.role === 'user')?.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) ||
    'Claude';
  const remoteUpdatedAt = String(detail?.updated_at || detail?.created_at || '').trim();
  const createdAt = parseRemoteMs(detail?.created_at) || messages[0]?.createdAt || 0;
  const lastFromMsgs = messages.reduce((max, m) => Math.max(max, Number(m.createdAt) || 0), 0);
  const lastActivityAt =
    parseRemoteMs(detail?.updated_at) || lastFromMsgs || createdAt || 0;
  return {
    conversation: {
      source: 'web',
      platform: 'claude',
      externalId: uuid,
      title,
      sourceUrl: `https://claude.ai/chat/${uuid}`,
      createdAt: createdAt || undefined,
      lastActivityAt: lastActivityAt || undefined,
      remoteUpdatedAt: remoteUpdatedAt || undefined,
      timeSource: 'api',
      sourceKind: 'remote_history',
      // Completeness from integrity of lineage fetch, not “API ⇒ full” alone.
      completeness: 'full',
    },
    messages,
    remoteUpdatedAt,
  };
}

/** Summaries from list endpoint that still need a detail fetch. */
export function filterSummariesNeedingFetch(summaries, knownUpdatedAt = {}) {
  const list = Array.isArray(summaries) ? summaries : [];
  const known = knownUpdatedAt && typeof knownUpdatedAt === 'object' ? knownUpdatedAt : {};
  return list.filter((row) => {
    const id = String(row?.uuid || '').trim();
    if (!id) return false;
    if (row?.is_temporary) return false;
    const remote = String(row?.updated_at || '').trim();
    const prev = String(known[id] || '').trim();
    if (prev && remote && prev === remote) return false;
    return true;
  });
}

export function conversationUpdatedAtMap(conversations) {
  const out = {};
  for (const c of Array.isArray(conversations) ? conversations : []) {
    if (c?.platform !== 'claude') continue;
    const id = String(c.externalId || '').trim();
    if (!id) continue;
    // Prefer stamped remote time from prior sync meta; fall back to nothing here.
    if (c.remoteUpdatedAt) out[id] = String(c.remoteUpdatedAt);
  }
  return out;
}

const api = {
  pickChatOrg,
  selectActiveLineage,
  claudeDetailToOutlinePrompts,
  claudeApiToPayload,
  filterSummariesNeedingFetch,
  conversationUpdatedAtMap,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonClaudeApi = api;
}
