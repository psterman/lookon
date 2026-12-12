/**
 * Local conversation memory (DB v4 stores). Complements bookmark answers/folders.
 * conversationDedupeKey = `${source}:${platform}:${externalId}`
 * messageDedupeKey = `${conversationDedupeKey}:${externalId||role}:${turnIndex}`
 * (contentHash is stored on the row but not part of identity — streaming updates keep one row)
 *
 * IDB ops stay synchronous-request-chained inside transactions (no await mid-tx).
 */
import {
  MEMORY_SCHEMA_VERSION,
  MEMORY_MIGRATION_VERSION,
  transaction,
} from './saved-store.js';
import {
  parseSourceTimeMs,
  resolveConversationTimes,
  timesFromMessages,
  conversationActivityMs,
} from './saved-memory-time.js';
import {
  MemoryTextIndex,
  normalizeTerms,
  titleDocId,
  sessionDocId,
} from './saved-memory-index.js';
import { expandQueryTerms, literalTermsOnly } from './memory-query-expand.js';
import {
  mergeHitsByConversation,
  reciprocalRankFusion,
  rerankHitsByBoost,
  fusedToHits,
} from './memory-search-fusion.js';
import {
  applyLegacyConversationDefaults,
  canOverwriteCompleteness,
  completenessRank,
  IDENTITY_CONFIDENCE,
  inferSourceKind,
  resolveSessionIdentity,
  SOURCE_KINDS,
} from './session-identity.js';
import {
  allowClearAllMessages,
  bumpQualityStat,
  capContent,
  enrichMessageMeta,
  getQualityStats,
  legacyAliasConfirmsSameAnswer,
  mergeMessageMeta,
  shouldReplaceMessageContent,
} from './content-fidelity-api.js';
import { toSearchText } from './dom-to-md-api.js';

export { MEMORY_SCHEMA_VERSION, MEMORY_MIGRATION_VERSION };
export { conversationActivityMs, parseSourceTimeMs } from './saved-memory-time.js';
export {
  normalizeTerms,
  tokenize,
  makeSnippet,
  MemoryTextIndex,
  titleDocId,
  sessionDocId,
} from './saved-memory-index.js';
export {
  canOverwriteCompleteness,
  completenessRank,
  applyLegacyConversationDefaults,
} from './session-identity.js';
export {
  shouldReplaceMessageContent,
  pickBetterContent,
  enrichMessageMeta,
  getQualityStats,
  allowClearAllMessages,
} from './content-fidelity-api.js';

/** First N user turns concatenated into the session aggregate doc. */
export const SESSION_AGG_USER_TURNS = 3;

/** @type {MemoryTextIndex | null} */
let memoryTextIndex = null;
/** @type {Promise<MemoryTextIndex> | null} */
let memoryIndexBuild = null;

function indexMessageDoc(index, msg) {
  if (!msg?.id || !msg.conversationId) return;
  if (msg.hiddenAt) {
    index.remove(String(msg.id));
    return;
  }
  // Index derived plain/search text; manuscript stays in IDB untouched.
  const raw = String(msg.content || '');
  const text = toSearchText(raw) || raw;
  index.upsert({
    id: String(msg.id),
    conversationId: String(msg.conversationId),
    role: String(msg.role || 'assistant'),
    turnIndex: Number.isInteger(msg.turnIndex) ? msg.turnIndex : 0,
    createdAt: Number(msg.createdAt) || 0,
    kind: 'message',
    text,
  });
}

function indexConversationTitle(index, conv) {
  if (!conv?.id) return;
  const title = String(conv.title || '').trim();
  const id = titleDocId(conv.id);
  if (!title) {
    index.remove(id);
    return;
  }
  index.upsert({
    id,
    conversationId: String(conv.id),
    role: 'title',
    turnIndex: -1,
    createdAt: Number(conv.lastActivityAt || conv.updatedAt || conv.createdAt) || 0,
    kind: 'title',
    text: title,
  });
}

/**
 * Session-level aggregate: title + first N user messages (helps F3 partially).
 * @param {MemoryTextIndex} index
 * @param {object} conv
 * @param {object[]} messages
 */
export function indexConversationSession(index, conv, messages) {
  if (!conv?.id || !index) return;
  const id = sessionDocId(conv.id);
  const title = String(conv.title || '').trim();
  const users = [];
  const sorted = [...(messages || [])].sort(
    (a, b) => (a.turnIndex ?? 0) - (b.turnIndex ?? 0) || (a.createdAt || 0) - (b.createdAt || 0),
  );
  for (const m of sorted) {
    if (String(m.role || '') !== 'user') continue;
    const t = String(m.content || '').trim();
    if (!t) continue;
    users.push(t.slice(0, 400));
    if (users.length >= SESSION_AGG_USER_TURNS) break;
  }
  const text = [title, ...users].filter(Boolean).join('\n');
  if (!text) {
    index.remove(id);
    return;
  }
  index.upsert({
    id,
    conversationId: String(conv.id),
    role: 'session',
    turnIndex: -2,
    createdAt: Number(conv.lastActivityAt || conv.updatedAt || conv.createdAt) || 0,
    kind: 'session',
    text,
  });
}

async function loadAllMessages() {
  return transaction(['messages'], 'readonly', (bag, done, fail) => {
    const req = bag.messages.getAll();
    req.onerror = () => fail(req.error);
    req.onsuccess = () => done(req.result || []);
  });
}

/** Build / return the process-local inverted index (SW lifetime). */
export async function ensureMemoryIndex() {
  if (memoryTextIndex) return memoryTextIndex;
  if (memoryIndexBuild) return memoryIndexBuild;
  memoryIndexBuild = (async () => {
    const index = new MemoryTextIndex();
    const [conversations, messages] = await Promise.all([
      listConversations(),
      loadAllMessages(),
    ]);
    /** @type {Map<string, object[]>} */
    const byConv = new Map();
    for (const m of messages) {
      const cid = String(m?.conversationId || '');
      if (!cid) continue;
      if (!byConv.has(cid)) byConv.set(cid, []);
      byConv.get(cid).push(m);
      indexMessageDoc(index, m);
    }
    for (const c of conversations) {
      indexConversationTitle(index, c);
      indexConversationSession(index, c, byConv.get(String(c.id)) || []);
    }
    memoryTextIndex = index;
    return index;
  })();
  try {
    return await memoryIndexBuild;
  } finally {
    memoryIndexBuild = null;
  }
}

/** Drop cached index (next search rebuilds). */
export function invalidateMemoryIndex() {
  memoryTextIndex = null;
  memoryIndexBuild = null;
}

async function reindexConversationLocal(conversationId) {
  if (!conversationId) return;
  if (!memoryTextIndex) return;
  memoryTextIndex.removeConversation(conversationId);
  const conv = await getConversation(conversationId);
  const msgs = await listMessages(conversationId);
  if (conv) {
    indexConversationTitle(memoryTextIndex, conv);
    indexConversationSession(memoryTextIndex, conv, msgs);
  }
  for (const m of msgs) indexMessageDoc(memoryTextIndex, m);
}

export function conversationDedupeKey(source, platform, externalId) {
  return `${String(source || '')}:${String(platform || '')}:${String(externalId || '')}`;
}

/** Identity key — no contentHash (so growing assistant text updates in place). */
export function messageDedupeKey(convKey, externalId, role, turnIndex) {
  const idOrRole = externalId || role || 'msg';
  const turn = Number.isInteger(turnIndex) ? turnIndex : 0;
  return `${convKey}:${idOrRole}:${turn}`;
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text || '')));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function str(value, max = 2000) {
  return typeof value === 'string' ? value.slice(0, max) : null;
}

const SYNC_META_KEYS = Object.freeze([
  'lastSeenAt',
  'lastParsedAt',
  'sourceRevision',
  'messageCount',
  'parserVersion',
  'contentHash',
]);

const ORIGIN_META_KEYS = Object.freeze(['filePath', 'databasePath', 'rawRef']);

const VALID_COMPLETENESS = new Set(['full', 'partial', 'visible_only', 'metadata_only']);
const VALID_CONSISTENCY = new Set(['paired', 'main-only', 'wal-fallback', 'changed-during-read']);
const VALID_IDENTITY_CONFIDENCE = new Set(Object.values(IDENTITY_CONFIDENCE));

/**
 * Merge object field: undefined keeps existing; null + clearFlag deletes; else shallow-merge known keys.
 * @param {object|null|undefined} existing
 * @param {unknown} incoming
 * @param {boolean} clear
 * @param {readonly string[]} keys
 */
function mergeMetaObject(existing, incoming, clear, keys) {
  if (clear) return undefined;
  if (incoming === undefined) return existing || undefined;
  if (incoming == null) return existing || undefined;
  if (typeof incoming !== 'object') return existing || undefined;
  const base = existing && typeof existing === 'object' ? { ...existing } : {};
  for (const k of keys) {
    if (incoming[k] === undefined) continue;
    if (incoming[k] == null) delete base[k];
    else base[k] = incoming[k];
  }
  return Object.keys(base).length ? base : undefined;
}

/**
 * Apply protocol metadata onto a conversation row (create or update).
 * Identity fields (source/platform/externalId) are never rewritten on update.
 * Completeness never decreases.
 * @param {object} target
 * @param {object} raw
 * @param {{ created?: boolean }} [opts]
 */
export function applyConversationProtocolFields(target, raw = {}, opts = {}) {
  const created = !!opts.created;

  const applyString = (key, max, clearKey) => {
    if (raw[clearKey] === true) {
      delete target[key];
      return;
    }
    if (raw[key] === undefined) return;
    if (raw[key] == null && raw[clearKey] === true) {
      delete target[key];
      return;
    }
    const v = str(raw[key], max);
    if (v) target[key] = v;
  };

  // nativeSessionId + identityConfidence
  if (raw.nativeSessionIdClear === true) delete target.nativeSessionId;
  else if (raw.nativeSessionId !== undefined) {
    const v = str(raw.nativeSessionId, 256);
    if (v) target.nativeSessionId = v;
  } else if (created && !target.nativeSessionId) {
    const id = resolveSessionIdentity({
      platform: target.platform,
      externalId: target.externalId,
      nativeSessionId: raw.nativeSessionId,
      meta: raw.meta,
    });
    if (id) target.nativeSessionId = id.nativeSessionId;
  }

  if (raw.identityConfidenceClear === true) delete target.identityConfidence;
  else if (raw.identityConfidence !== undefined) {
    const v = str(raw.identityConfidence, 32);
    if (v && VALID_IDENTITY_CONFIDENCE.has(v)) target.identityConfidence = v;
  } else if (created && target.nativeSessionId && !target.identityConfidence) {
    target.identityConfidence = IDENTITY_CONFIDENCE.native;
  }

  // sourceKind — never invent empty over stored
  if (raw.sourceKindClear === true) delete target.sourceKind;
  else if (raw.sourceKind !== undefined) {
    const v = str(raw.sourceKind, 32);
    if (v && SOURCE_KINDS.includes(v)) target.sourceKind = v;
  } else if (!target.sourceKind) {
    const inferred = inferSourceKind(target);
    if (inferred) target.sourceKind = inferred;
  }

  // completeness — never decrease
  if (raw.completenessClear === true) {
    /* refuse clearing completeness on existing full rows — treat as no-op */
  } else if (raw.completeness !== undefined) {
    const v = str(raw.completeness, 32);
    if (v && VALID_COMPLETENESS.has(v)) {
      if (!target.completeness || canOverwriteCompleteness(v, target.completeness)) {
        target.completeness = v;
      }
    }
  } else if (created && !target.completeness) {
    target.completeness = 'partial';
  }

  applyString('contentHash', 128, 'contentHashClear');
  applyString('parserVersion', 64, 'parserVersionClear');

  if (raw.consistencyClear === true) delete target.consistency;
  else if (raw.consistency !== undefined) {
    const v = str(raw.consistency, 32);
    if (v && VALID_CONSISTENCY.has(v)) target.consistency = v;
  }

  const nextSync = mergeMetaObject(
    target.sync,
    raw.sync,
    raw.syncClear === true,
    SYNC_META_KEYS,
  );
  if (nextSync) target.sync = nextSync;
  else if (raw.syncClear === true) delete target.sync;

  const nextOrigin = mergeMetaObject(
    target.origin,
    raw.origin,
    raw.originClear === true,
    ORIGIN_META_KEYS,
  );
  if (nextOrigin) target.origin = nextOrigin;
  else if (raw.originClear === true) delete target.origin;

  return target;
}

/**
 * Whether replaceMessages is allowed given existing vs incoming completeness / consistency.
 * partial must not wipe full; main-only / wal-fallback must not clear existing messages.
 * @param {object|null} existing
 * @param {object} incoming
 */
export function shouldReplaceMessages(existing, incoming = {}) {
  if (!existing) return true;
  const consistency = String(incoming.consistency || '');
  if (consistency === 'main-only' || consistency === 'wal-fallback' || consistency === 'changed-during-read') {
    return false;
  }
  const incomingKind = String(incoming.sourceKind || '');
  const existingKind = String(existing.sourceKind || '');
  if (incomingKind === 'visible_only' && existingKind === 'local_transcript') {
    return false;
  }
  const inc = String(incoming.completeness || '');
  const ex = String(existing.completeness || '');
  if (ex && inc && !canOverwriteCompleteness(inc, ex)) return false;
  return true;
}

/**
 * Upsert conversation by dedupeKey. Returns { conversation, created }.
 */
export async function upsertConversation(raw) {
  const source = str(raw?.source, 32);
  const platform = str(raw?.platform, 64);
  const externalId = str(raw?.externalId, 256);
  if (!source || !platform || !externalId) throw Error('invalid');
  const dedupeKey = conversationDedupeKey(source, platform, externalId);
  const title = str(raw?.title, 500) || '';
  const sourceUrl = str(raw?.sourceUrl, 2000);
  const now = Date.now();
  const messageCount = Number.isInteger(raw?.messageCount) ? raw.messageCount : null;
  const remoteUpdatedAt = str(raw?.remoteUpdatedAt, 64);
  const discoveredRemoteUpdatedAt =
    raw?.discoveredRemoteUpdatedAt != null && raw?.discoveredRemoteUpdatedAt !== ''
      ? Number(raw.discoveredRemoteUpdatedAt) || str(raw.discoveredRemoteUpdatedAt, 64)
      : null;
  const importedRemoteUpdatedAt =
    raw?.importedRemoteUpdatedAt != null && raw?.importedRemoteUpdatedAt !== ''
      ? Number(raw.importedRemoteUpdatedAt) || str(raw.importedRemoteUpdatedAt, 64)
      : null;
  const accountKey = str(raw?.accountKey, 320);
  const importStatus = str(raw?.importStatus, 32);
  // Explicit clear: importStatus:'' or importStatus:null with importStatusClear:true
  const clearImportStatus = raw?.importStatusClear === true || raw?.importStatus === '';

  return transaction(['conversations'], 'readwrite', (bag, done, fail) => {
    const req = bag.conversations.index('dedupeKey').get(dedupeKey);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      try {
        const existing = req.result;
        const times = resolveConversationTimes({
          existing: existing || null,
          incoming: raw || {},
          now,
        });
        if (existing) {
          // Identity locked: never rewrite source / platform / externalId / dedupeKey.
          const next = {
            ...existing,
            title: title || existing.title,
            sourceUrl: sourceUrl || existing.sourceUrl,
            createdAt: times.createdAt,
            lastActivityAt: times.lastActivityAt,
            syncedAt: times.syncedAt,
            updatedAt: times.updatedAt,
            timeSource: times.timeSource,
          };
          if (remoteUpdatedAt) next.remoteUpdatedAt = remoteUpdatedAt;
          if (discoveredRemoteUpdatedAt != null) {
            next.discoveredRemoteUpdatedAt = discoveredRemoteUpdatedAt;
          }
          if (importedRemoteUpdatedAt != null) {
            next.importedRemoteUpdatedAt = importedRemoteUpdatedAt;
          }
          if (accountKey) next.accountKey = accountKey;
          if (clearImportStatus) delete next.importStatus;
          else if (importStatus) next.importStatus = importStatus;
          // Only overwrite messageCount when caller passes an integer — shells must not zero filled rows.
          if (messageCount != null) next.messageCount = messageCount;
          applyConversationProtocolFields(next, raw || {}, { created: false });
          // Lazy-migrate missing defaults without inventing full completeness.
          if (!next.sourceKind) {
            const inferred = inferSourceKind(next);
            if (inferred) next.sourceKind = inferred;
          }
          if (!next.completeness) next.completeness = 'partial';
          if (!next.nativeSessionId) {
            const id = resolveSessionIdentity({
              platform: next.platform,
              externalId: next.externalId,
            });
            if (id) {
              next.nativeSessionId = id.nativeSessionId;
              if (!next.identityConfidence) next.identityConfidence = IDENTITY_CONFIDENCE.legacy;
            }
          }
          bag.conversations.put(next);
          done({ conversation: next, created: false });
          return;
        }
        const row = {
          id: crypto.randomUUID(),
          source,
          platform,
          externalId,
          title,
          sourceUrl,
          createdAt: times.createdAt,
          lastActivityAt: times.lastActivityAt,
          syncedAt: times.syncedAt,
          updatedAt: times.updatedAt,
          timeSource: times.timeSource,
          messageCount: messageCount != null ? messageCount : 0,
          dedupeKey,
        };
        if (remoteUpdatedAt) row.remoteUpdatedAt = remoteUpdatedAt;
        if (discoveredRemoteUpdatedAt != null) {
          row.discoveredRemoteUpdatedAt = discoveredRemoteUpdatedAt;
        }
        if (importedRemoteUpdatedAt != null) {
          row.importedRemoteUpdatedAt = importedRemoteUpdatedAt;
        }
        if (accountKey) row.accountKey = accountKey;
        if (importStatus) row.importStatus = importStatus;
        applyConversationProtocolFields(row, raw || {}, { created: true });
        bag.conversations.add(row);
        done({ conversation: row, created: true });
      } catch (error) {
        fail(error);
      }
    };
  });
}

/**
 * Prepare message rows (hashes + fidelity meta) outside the transaction, then write.
 * Cover rules: never let longer/newer plain crush richer manuscripts.
 */
export async function upsertMessages(conversationId, list) {
  if (!conversationId) throw Error('invalid');
  const prepared = [];
  const rows = Array.isArray(list) ? list : [];
  let skippedUnchanged = 0;
  let refusedDowngrade = 0;
  let upgraded = 0;
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i] || {};
    const role = str(raw.role, 32) || 'assistant';
    const capped = capContent(String(raw.content || '').trim());
    if (!capped.content) continue;
    if (capped.oversize) bumpQualityStat('truncated', 1);
    const turnIndex = Number.isInteger(raw.turnIndex) ? raw.turnIndex : i;
    const externalId = str(raw.externalId, 256);
    const legacyExternalIds = Array.isArray(raw.legacyExternalIds)
      ? raw.legacyExternalIds.map((x) => str(x, 256)).filter(Boolean)
      : [];
    // Hash before format/feature analysis so same-body paths can short-circuit.
    const contentHash = raw.contentHash || (await sha256Hex(capped.content));
    const callerHasAxes =
      !!(raw.contentSource && raw.contentFormat && raw.contentCompleteness) ||
      Array.isArray(raw.contentFeatures);
    prepared.push({
      role,
      content: capped.content,
      turnIndex,
      externalId,
      legacyExternalIds,
      contentHash,
      createdAt: parseSourceTimeMs(raw.createdAt) || Date.now(),
      contentSource: raw.contentSource,
      contentFormat: raw.contentFormat,
      contentCompleteness: raw.contentCompleteness,
      contentFeatures: Array.isArray(raw.contentFeatures) ? raw.contentFeatures : undefined,
      captureVersion: raw.captureVersion,
      truncated: capped.truncated || raw.truncated,
      oversize: capped.oversize,
      pending: raw.pending,
      streaming: raw.streaming,
      fromApi: raw.fromApi,
      fromDom: raw.fromDom,
      fromImport: raw.fromImport,
      complete: raw.complete,
      finished: raw.finished,
      done: raw.done,
      isNewVersion: !!raw.isNewVersion,
      forceReplace: !!raw.forceReplace,
      _deferEnrich: true,
      _callerHasAxes: callerHasAxes,
    });
  }

  return transaction(['conversations', 'messages'], 'readwrite', (bag, done, fail) => {
    const getConv = bag.conversations.get(conversationId);
    getConv.onerror = () => fail(getConv.error);
    getConv.onsuccess = () => {
      const conversation = getConv.result;
      if (!conversation) {
        fail(Error('missing'));
        return;
      }
      const convKey = conversation.dedupeKey;
      let added = 0;
      let updated = 0;
      let i = 0;

      const finishCount = () => {
        try {
          conversation.messageCount = byId.size;
          const now = Date.now();
          let maxMsg = 0;
          let minMsg = 0;
          for (const m of byId.values()) {
            const t = parseSourceTimeMs(m.createdAt);
            if (!t) continue;
            if (!minMsg || t < minMsg) minMsg = t;
            if (t > maxMsg) maxMsg = t;
          }
          conversation.syncedAt = now;
          if (minMsg && !parseSourceTimeMs(conversation.createdAt)) {
            conversation.createdAt = minMsg;
            if (!conversation.timeSource || conversation.timeSource === 'first_seen') {
              conversation.timeSource = 'message';
            }
          }
          if (maxMsg) {
            const prev = parseSourceTimeMs(conversation.lastActivityAt || conversation.updatedAt);
            conversation.lastActivityAt = Math.max(prev || 0, maxMsg);
            conversation.updatedAt = conversation.lastActivityAt;
            if (!conversation.timeSource || conversation.timeSource === 'first_seen') {
              conversation.timeSource = 'message';
            }
          } else if (!parseSourceTimeMs(conversation.lastActivityAt)) {
            // No message/source times — keep prior activity; never stamp sync as activity.
            conversation.lastActivityAt =
              parseSourceTimeMs(conversation.updatedAt) ||
              parseSourceTimeMs(conversation.createdAt) ||
              now;
            conversation.updatedAt = conversation.lastActivityAt;
          }
          bag.conversations.put(conversation);
          done({
            conversation,
            added,
            updated,
            skippedUnchanged,
            refusedDowngrade,
            upgraded,
          });
        } catch (error) {
          fail(error);
        }
      };

      // Load once so we can match by externalId (stable) before dedupeKey.
      const byExt = new Map();
      const byDedupe = new Map();
      const byId = new Map();
      let loaded = false;

      const remember = (next, prevDedupe, prevExternalId = null) => {
        byId.set(next.id, next);
        if (next.externalId) byExt.set(next.externalId, next);
        // Keep prior id keyed so same-batch legacy lookups still resolve after upgrade.
        if (prevExternalId && prevExternalId !== next.externalId) {
          byExt.set(prevExternalId, next);
        }
        byDedupe.set(next.dedupeKey, next);
        if (prevDedupe && prevDedupe !== next.dedupeKey) byDedupe.delete(prevDedupe);
      };

      const findExisting = (row, dedupeKey) => {
        if (row.externalId && byExt.has(row.externalId)) return byExt.get(row.externalId);
        // Legacy aliases (e.g. `${question}:assistant`) are many-to-one. Only merge
        // when the body confirms this native id is the same answer as the old row;
        // otherwise keep the new answer as its own message (branch).
        for (const leg of row.legacyExternalIds || []) {
          if (!leg || !byExt.has(leg)) continue;
          const hit = byExt.get(leg);
          if (legacyAliasConfirmsSameAnswer(hit, row)) return hit;
        }
        return byDedupe.get(dedupeKey) || null;
      };

      const step = () => {
        if (i >= prepared.length) {
          finishCount();
          return;
        }
        try {
          const rawRow = prepared[i++];
          const dedupeKey = messageDedupeKey(
            convKey,
            rawRow.externalId,
            rawRow.role,
            rawRow.turnIndex,
          );
          const existing = findExisting(rawRow, dedupeKey);
          // Same body hash → skip format/feature re-analysis; only check meta deltas.
          const sameHash =
            existing &&
            existing.contentHash &&
            rawRow.contentHash &&
            String(existing.contentHash) === String(rawRow.contentHash);
          let row = rawRow;
          if (sameHash) {
            row = {
              ...rawRow,
              content: existing.content,
              contentFormat: rawRow.contentFormat || existing.contentFormat,
              contentSource: rawRow.contentSource || existing.contentSource,
              contentCompleteness:
                rawRow.contentCompleteness || existing.contentCompleteness,
              contentFeatures: existing.contentFeatures || rawRow.contentFeatures || [],
            };
          } else if (rawRow._deferEnrich) {
            row = enrichMessageMeta(
              {
                ...rawRow,
                content: rawRow.content,
                truncated: rawRow.truncated,
                oversize: rawRow.oversize,
              },
              {
                contentSource: rawRow.contentSource,
                contentFormat: rawRow.contentFormat,
                contentCompleteness: rawRow.contentCompleteness,
                pending: rawRow.pending,
                streaming: rawRow.streaming,
                truncated: rawRow.truncated,
                oversize: rawRow.oversize,
                fromApi: rawRow.fromApi,
                fromDom: rawRow.fromDom,
                fromImport: rawRow.fromImport,
                complete: rawRow.complete,
                finished: rawRow.finished,
                done: rawRow.done,
                skipFeatures: !!rawRow._callerHasAxes && Array.isArray(rawRow.contentFeatures),
              },
            );
          }
          if (existing) {
            const decision = shouldReplaceMessageContent(existing, row);
            if (decision.reason === 'unchanged') {
              // Still upgrade externalId when sync brings a canonical id via legacy match.
              if (
                row.externalId &&
                existing.externalId &&
                row.externalId !== existing.externalId
              ) {
                const next = {
                  ...existing,
                  externalId: row.externalId,
                  turnIndex: row.turnIndex,
                  dedupeKey,
                };
                bag.messages.put(next);
                remember(next, existing.dedupeKey, existing.externalId);
                updated += 1;
              } else {
                skippedUnchanged += 1;
              }
              step();
              return;
            }
            if (decision.reason === 'refuse_downgrade' || decision.reason === 'refuse_short_cover') {
              refusedDowngrade += 1;
            }
            if (
              decision.replace &&
              (decision.reason === 'format_upgrade' ||
                decision.reason === 'source_wins' ||
                decision.reason === 'source_upgrade' ||
                decision.reason === 'prefix_complete' ||
                decision.reason === 'upgrade_complete')
            ) {
              bumpQualityStat(`historyUpgrade_${decision.reason}`, 1);
            }
            if (decision.metaOnly && !decision.replace) {
              const merged = mergeMessageMeta(existing, row);
              const next = {
                ...existing,
                ...merged,
                content: existing.content,
                contentHash: existing.contentHash,
                role: row.role || existing.role,
                externalId: row.externalId || existing.externalId,
                turnIndex: row.turnIndex,
                dedupeKey,
                hiddenAt: existing.hiddenAt || null,
              };
              bag.messages.put(next);
              remember(next, existing.dedupeKey);
              updated += 1;
              step();
              return;
            }
            if (!decision.replace) {
              step();
              return;
            }
            upgraded += 1;
            const next = {
              ...existing,
              role: row.role || existing.role,
              content: row.content,
              createdAt:
                row.createdAt >= (existing.createdAt || 0) ? row.createdAt : existing.createdAt,
              externalId: row.externalId || existing.externalId,
              contentHash: row.contentHash || existing.contentHash,
              turnIndex: row.turnIndex,
              dedupeKey,
              contentSource: row.contentSource,
              contentFormat: row.contentFormat,
              contentCompleteness: row.contentCompleteness,
              contentFeatures: row.contentFeatures,
              captureVersion:
                Number(row.captureVersion) > Number(existing.captureVersion || 0)
                  ? row.captureVersion
                  : existing.captureVersion,
              // Soft-hide survives content refresh / upsert.
              hiddenAt: existing.hiddenAt || null,
            };
            bag.messages.put(next);
            remember(next, existing.dedupeKey);
            updated += 1;
          } else {
            if (rawRow._deferEnrich && row === rawRow) {
              row = enrichMessageMeta(
                {
                  ...rawRow,
                  content: rawRow.content,
                  truncated: rawRow.truncated,
                  oversize: rawRow.oversize,
                },
                {
                  contentSource: rawRow.contentSource,
                  contentFormat: rawRow.contentFormat,
                  contentCompleteness: rawRow.contentCompleteness,
                  pending: rawRow.pending,
                  streaming: rawRow.streaming,
                  truncated: rawRow.truncated,
                  oversize: rawRow.oversize,
                  fromApi: rawRow.fromApi,
                  fromDom: rawRow.fromDom,
                  fromImport: rawRow.fromImport,
                  complete: rawRow.complete,
                  finished: rawRow.finished,
                  done: rawRow.done,
                },
              );
            }
            const next = {
              id: crypto.randomUUID(),
              conversationId,
              role: row.role,
              content: row.content,
              createdAt: row.createdAt,
              externalId: row.externalId,
              contentHash: row.contentHash,
              turnIndex: row.turnIndex,
              dedupeKey,
              contentSource: row.contentSource,
              contentFormat: row.contentFormat,
              contentCompleteness: row.contentCompleteness,
              contentFeatures: row.contentFeatures,
              captureVersion: row.captureVersion,
            };
            bag.messages.add(next);
            remember(next, null);
            added += 1;
            bumpQualityStat('bytesStored', row.content.length);
          }
          step();
        } catch (error) {
          fail(error);
        }
      };

      const allReq = bag.messages.index('conversationId').getAll(conversationId);
      allReq.onerror = () => fail(allReq.error);
      allReq.onsuccess = () => {
        try {
          for (const m of allReq.result || []) {
            byId.set(m.id, m);
            if (m.externalId) byExt.set(m.externalId, m);
            if (m.dedupeKey) byDedupe.set(m.dedupeKey, m);
          }
          loaded = true;
          void loaded;
          step();
        } catch (error) {
          fail(error);
        }
      };
    };
  });
}

export async function memoryUpsert({ conversation, messages, replaceMessages = false } = {}) {
  const msgs = Array.isArray(messages) ? messages : [];
  const fromMsgs = timesFromMessages(msgs);
  const raw = conversation || {};
  const enriched = {
    ...raw,
    createdAt: raw.createdAt || fromMsgs.createdAt || undefined,
    lastActivityAt: raw.lastActivityAt || fromMsgs.lastActivityAt || undefined,
    timeSource:
      raw.timeSource ||
      (fromMsgs.createdAt || fromMsgs.lastActivityAt ? 'message' : undefined),
  };

  // Peek existing row for cover-protection before clearing messages.
  let existing = null;
  try {
    const source = str(enriched.source, 32);
    const platform = str(enriched.platform, 64);
    const externalId = str(enriched.externalId, 256);
    if (source && platform && externalId) {
      const key = conversationDedupeKey(source, platform, externalId);
      existing = await transaction(['conversations'], 'readonly', (bag, done, fail) => {
        const req = bag.conversations.index('dedupeKey').get(key);
        req.onerror = () => fail(req.error);
        req.onsuccess = () => done(req.result || null);
      });
    }
  } catch {
    existing = null;
  }

  const incomingCompleteness = str(enriched.completeness, 32);
  const coverBlocked = !!(
    existing?.completeness &&
    incomingCompleteness &&
    !canOverwriteCompleteness(incomingCompleteness, existing.completeness)
  );
  const consistency = String(enriched.consistency || '');
  const consistencyBlocksClear =
    consistency === 'main-only' ||
    consistency === 'wal-fallback' ||
    consistency === 'changed-during-read';
  const visibleBlocksLocal =
    String(enriched.sourceKind || '') === 'visible_only' &&
    String(existing?.sourceKind || '') === 'local_transcript';
  const incomingKind = String(enriched.sourceKind || '');
  const captureIntent = String(enriched.captureIntent || '');
  // Natural reopen backfill / web merge: upgrade message bodies even when the
  // conversation is already `full` and incoming snapshot is `partial`. Still
  // never clear-all; conversation completeness stays non-decreasing above.
  const allowMergeUpgradeDespiteCover =
    !replaceMessages &&
    (captureIntent === 'reopen_backfill' ||
      incomingKind === 'web_snapshot' ||
      (String(enriched.source || '') === 'web' && incomingKind !== 'visible_only'));

  // Full replace only when cover rules allow.
  const allowReplace =
    !!replaceMessages &&
    !coverBlocked &&
    !consistencyBlocksClear &&
    !visibleBlocksLocal &&
    shouldReplaceMessages(existing, enriched);

  // Web / remote history: never clear-all (merge upsert). Local agent may clear orphans.
  const allowClear =
    allowReplace && allowClearAllMessages(enriched, existing);

  // Lower completeness or unstable snapshot: keep existing messages, only refresh metadata.
  // Exception: web merge / reopen_backfill may still run per-message pickBetter.
  const skipMessageWrite =
    (coverBlocked && !allowMergeUpgradeDespiteCover) ||
    consistency === 'changed-during-read' ||
    visibleBlocksLocal;

  const writeStarted = Date.now();
  const { conversation: conv, created } = await upsertConversation(enriched);

  // Agent jsonl re-imports often shrink after parser dedupe — clear old rows first
  // so orphaned duplicates (null externalId) do not linger beside the new set.
  // Cover rules: partial must not wipe full; main-only / wal-fallback must not clear.
  // Web Claude/Gemini sync uses replaceMessages but must NOT clear (branch retention).
  if (allowClear && conv?.id) {
    await clearConversationMessages(conv.id);
  }

  let msgOut;
  if (skipMessageWrite && conv?.id) {
    // Metadata already updated via upsertConversation; leave messages intact.
    msgOut = {
      conversation: conv,
      added: 0,
      updated: 0,
      skippedCover: true,
      skippedUnchanged: 0,
      refusedDowngrade: 0,
      upgraded: 0,
    };
  } else {
    msgOut = await upsertMessages(conv.id, msgs);
  }

  const changed =
    !skipMessageWrite &&
    ((msgOut.added || 0) > 0 || (msgOut.updated || 0) > 0 || allowClear);
  if ((msgOut.skippedUnchanged || 0) > 0) {
    bumpQualityStat('skipUnchanged', msgOut.skippedUnchanged);
  }
  if ((msgOut.refusedDowngrade || 0) > 0) {
    bumpQualityStat('refuseDowngrade', msgOut.refusedDowngrade);
  }
  if ((msgOut.upgraded || 0) > 0) {
    bumpQualityStat('historyUpgrade', msgOut.upgraded);
  }
  bumpQualityStat('writeCount', 1);
  bumpQualityStat('writeMsTotal', Date.now() - writeStarted);

  try {
    if (memoryTextIndex) {
      indexConversationTitle(memoryTextIndex, msgOut.conversation || conv);
      // Only rebuild message index when rows actually changed.
      if (changed) {
        await reindexConversationLocal(conv.id);
      }
    }
  } catch {
    invalidateMemoryIndex();
  }
  return {
    conversation: msgOut.conversation,
    created,
    added: msgOut.added,
    updated: msgOut.updated,
    skippedCover: !!msgOut.skippedCover,
    replacedMessages: !!allowClear,
    mergedMessages: !!(allowReplace && !allowClear),
    skippedUnchanged: msgOut.skippedUnchanged || 0,
    refusedDowngrade: msgOut.refusedDowngrade || 0,
  };
}

export async function listConversations({ platform = '', source = '', query = '' } = {}) {
  const all = await transaction(['conversations'], 'readonly', (bag, done, fail) => {
    const req = bag.conversations.getAll();
    req.onerror = () => fail(req.error);
    req.onsuccess = () => done(req.result || []);
  });
  const terms = normalizeTerms(query);
  return all
    .map((c) => applyLegacyConversationDefaults(c))
    .filter((c) => {
      if (platform && c.platform !== platform) return false;
      if (source && c.source !== source) return false;
      if (!terms.length) return true;
      const hay = `${c.title || ''}\n${c.platform}\n${c.source}\n${c.externalId || ''}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    })
    .sort((a, b) => conversationActivityMs(b) - conversationActivityMs(a));
}

export async function listMessages(conversationId) {
  if (!conversationId) return [];
  const rows = await transaction(['messages'], 'readonly', (bag, done, fail) => {
    const req = bag.messages.index('conversationId').getAll(conversationId);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => done(req.result || []);
  });
  return rows.sort(
    (a, b) => (a.turnIndex ?? 0) - (b.turnIndex ?? 0) || (a.createdAt || 0) - (b.createdAt || 0),
  );
}

export async function getConversation(id) {
  if (!id) return null;
  const row = await transaction(['conversations'], 'readonly', (bag, done, fail) => {
    const req = bag.conversations.get(id);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => done(req.result || null);
  });
  return row ? applyLegacyConversationDefaults(row) : null;
}

/**
 * Keyword search with inverted index + provenance hits.
 * @param {string} query
 * @param {{
 *   platform?: string,
 *   source?: string,
 *   limit?: number,
 *   mode?: 'strict' | 'relaxed',
 *   expand?: boolean,
 *   roleBoost?: boolean,
 * }} [opts]
 * @returns {Promise<{
 *   conversations: any[],
 *   messages: any[],
 *   hits: any[],
 *   relaxed: boolean,
 *   mode: string,
 * }>}
 */
export async function searchMemory(query, opts = {}) {
  const {
    platform = '',
    source = '',
    limit = 80,
    mode = 'strict',
    expand = true,
    roleBoost = true,
  } = opts;
  const literal = normalizeTerms(query);
  const conversations = await listConversations({ platform, source });
  if (!literal.length) {
    return { conversations, messages: [], hits: [], relaxed: false, mode: 'strict' };
  }

  const termSources = expand
    ? expandQueryTerms(query, { enabled: true })
    : literal.map((term) => ({ term, source: 'literal' }));
  const litOnly = literalTermsOnly(termSources);
  const index = await ensureMemoryIndex();
  const fetchLimit = Math.max(40, Number(limit) || 80);

  const run = (searchMode, sources) =>
    index.search(query, {
      limit: fetchLimit * 2,
      mode: searchMode,
      roleBoost,
      termSources: sources,
    });

  // Default strict; relaxed only when caller explicitly requests it (no silent auto fallback).
  let usedMode = mode === 'relaxed' ? 'relaxed' : 'strict';
  let rawHits = run(usedMode, termSources);
  let relaxed = usedMode === 'relaxed';

  // Build parallel lists for RRF: literal-weighted vs full (incl synonym)
  const litHits =
    expand && termSources.some((t) => t.source === 'synonym')
      ? run(usedMode, litOnly.map((term) => ({ term, source: 'literal' })))
      : rawHits;
  const mergedLit = mergeHitsByConversation(litHits);
  const mergedAll = mergeHitsByConversation(rawHits);
  const fused = reciprocalRankFusion([mergedAll, mergedLit]);
  // Cut by unboosted RRF ranks first; role boost only permutes within top-k.
  let fusedHits = fusedToHits(fused, fetchLimit);
  if (roleBoost) fusedHits = rerankHitsByBoost(fusedHits);

  const allowed = new Set(conversations.map((c) => c.id));
  const byId = new Map(conversations.map((c) => [c.id, c]));

  const hits = [];
  const hitConvIds = new Set();
  /** @type {Map<string, any>} */
  const messageById = new Map();

  for (const h of fusedHits) {
    if (!allowed.has(h.conversationId)) continue;
    const conv = byId.get(h.conversationId);
    if (!conv) continue;
    hitConvIds.add(h.conversationId);
    const messageId = h.kind === 'title' || h.kind === 'session' ? null : h.id;
    const hit = {
      conversationId: h.conversationId,
      messageId,
      kind: h.kind,
      role: h.role,
      turnIndex: h.turnIndex,
      createdAt: h.createdAt,
      snippet: h.snippet,
      score: h.score,
      lexicalScore: h.lexicalScore,
      semanticScore: h.semanticScore ?? 0,
      fusedRank: h.fusedRank,
      relaxed: relaxed || !!h.relaxed,
      matchedBy: h.matchedBy,
      platform: conv.platform || '',
      source: conv.source || '',
      title: conv.title || '',
      sourceUrl: conv.sourceUrl || '',
    };
    hits.push(hit);
    if (messageId) {
      messageById.set(messageId, {
        id: messageId,
        conversationId: h.conversationId,
        role: h.role,
        turnIndex: h.turnIndex,
        createdAt: h.createdAt,
        content: h.snippet,
      });
    }
  }

  // Title-only substring rescue (legacy path) for conversations with no index hit.
  for (const c of conversations) {
    if (hitConvIds.has(c.id)) continue;
    const hay = `${c.title || ''}`.toLowerCase();
    if (literal.every((t) => hay.includes(t))) hitConvIds.add(c.id);
  }

  return {
    conversations: conversations.filter((c) => hitConvIds.has(c.id)),
    messages: [...messageById.values()],
    hits,
    relaxed,
    mode: usedMode,
  };
}

export async function deleteConversation(id) {
  if (!id) return false;
  const ok = await transaction(['conversations', 'messages'], 'readwrite', (bag, done, fail) => {
    const req = bag.messages.index('conversationId').getAll(id);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      try {
        for (const m of req.result || []) bag.messages.delete(m.id);
        bag.conversations.delete(id);
        done(true);
      } catch (error) {
        fail(error);
      }
    };
  });
  try {
    if (memoryTextIndex) memoryTextIndex.removeConversation(id);
  } catch {
    invalidateMemoryIndex();
  }
  return ok;
}

/** Soft-hide / restore a single memory message (hiddenAt timestamp or null). */
export async function patchMemoryMessage(id, patch = {}) {
  if (!id) throw Error('invalid');
  const row = await transaction(['messages', 'conversations'], 'readwrite', (bag, done, fail) => {
    const req = bag.messages.get(id);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      try {
        const cur = req.result;
        if (!cur) {
          fail(Error('missing'));
          return;
        }
        if ('hiddenAt' in patch) {
          const v = patch.hiddenAt;
          cur.hiddenAt = v == null || v === false ? null : Number(v) || Date.now();
        }
        bag.messages.put(cur);
        const cReq = bag.conversations.get(cur.conversationId);
        cReq.onerror = () => fail(cReq.error);
        cReq.onsuccess = () => {
          try {
            const conv = cReq.result;
            if (conv) {
              // Soft-hide is local bookkeeping — do not pretend the dialog happened now.
              conv.syncedAt = Date.now();
              bag.conversations.put(conv);
            }
            done(cur);
          } catch (error) {
            fail(error);
          }
        };
      } catch (error) {
        fail(error);
      }
    };
  });
  try {
    if (memoryTextIndex && row) indexMessageDoc(memoryTextIndex, row);
  } catch {
    invalidateMemoryIndex();
  }
  return row;
}

export async function clearConversationMessages(conversationId) {
  if (!conversationId) return 0;
  const removed = await transaction(['conversations', 'messages'], 'readwrite', (bag, done, fail) => {
    const req = bag.messages.index('conversationId').getAll(conversationId);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      try {
        const msgs = req.result || [];
        for (const m of msgs) bag.messages.delete(m.id);
        const get = bag.conversations.get(conversationId);
        get.onerror = () => fail(get.error);
        get.onsuccess = () => {
          try {
            const conv = get.result;
            if (conv) {
              conv.messageCount = 0;
              conv.syncedAt = Date.now();
              bag.conversations.put(conv);
            }
            done(msgs.length);
          } catch (error) {
            fail(error);
          }
        };
      } catch (error) {
        fail(error);
      }
    };
  });
  try {
    if (memoryTextIndex) await reindexConversationLocal(conversationId);
  } catch {
    invalidateMemoryIndex();
  }
  return removed;
}

export async function clearAllMemory() {
  const out = await transaction(['conversations', 'messages', 'meta'], 'readwrite', (bag, done, fail) => {
    const cReq = bag.conversations.count();
    cReq.onerror = () => fail(cReq.error);
    cReq.onsuccess = () => {
      const mReq = bag.messages.count();
      mReq.onerror = () => fail(mReq.error);
      mReq.onsuccess = () => {
        try {
          const conversations = Number(cReq.result) || 0;
          const messages = Number(mReq.result) || 0;
          // clear() is safer than per-row delete for large ChatGPT/web libraries.
          bag.conversations.clear();
          bag.messages.clear();
          bag.meta.put({
            id: 'memory',
            schemaVersion: MEMORY_SCHEMA_VERSION,
            migrationVersion: MEMORY_MIGRATION_VERSION,
            clearedAt: Date.now(),
          });
          done({ conversations, messages });
        } catch (error) {
          fail(error);
        }
      };
    };
  });
  invalidateMemoryIndex();
  return out;
}

export async function exportMemoryBundle() {
  const conversations = await listConversations();
  const messages = await transaction(['messages'], 'readonly', (bag, done, fail) => {
    const req = bag.messages.getAll();
    req.onerror = () => fail(req.error);
    req.onsuccess = () => done(req.result || []);
  });
  return {
    kind: 'lookon-memory',
    schemaVersion: MEMORY_SCHEMA_VERSION,
    migrationVersion: MEMORY_MIGRATION_VERSION,
    exportedAt: new Date().toISOString(),
    conversations,
    messages,
  };
}

export async function memoryMeta() {
  try {
    return await transaction(['meta'], 'readonly', (bag, done, fail) => {
      const req = bag.meta.get('memory');
      req.onerror = () => fail(req.error);
      req.onsuccess = () => done(req.result || null);
    });
  } catch {
    return null;
  }
}

/**
 * Full-library stats from IDB (not the side-panel filtered list).
 * @returns {Promise<{
 *   sessions: number,
 *   messages: number,
 *   platforms: number,
 *   byPlatform: Array<{ platform: string, sessions: number, messages: number, web: boolean }>
 * }>}
 */
export async function summarizeMemoryStats() {
  const all = await listConversations({});
  /** @type {Map<string, { platform: string, sessions: number, messages: number, web: boolean }>} */
  const byPlat = new Map();
  let messages = 0;
  for (const c of all) {
    const platform = String(c?.platform || 'selection');
    const msgs = Math.max(0, Number(c?.messageCount) || 0);
    messages += msgs;
    const cur = byPlat.get(platform) || {
      platform,
      sessions: 0,
      messages: 0,
      web: false,
    };
    cur.sessions += 1;
    cur.messages += msgs;
    if (c?.source === 'web') cur.web = true;
    byPlat.set(platform, cur);
  }
  const byPlatform = [...byPlat.values()].sort(
    (a, b) =>
      Math.max(b.messages, b.sessions) - Math.max(a.messages, a.sessions) ||
      b.sessions - a.sessions,
  );
  return {
    sessions: all.length,
    messages,
    platforms: byPlat.size,
    byPlatform,
  };
}
