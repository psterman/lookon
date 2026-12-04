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

export { MEMORY_SCHEMA_VERSION, MEMORY_MIGRATION_VERSION };
export { conversationActivityMs, parseSourceTimeMs } from './saved-memory-time.js';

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

function normalizeTerms(query) {
  return String(query || '')
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase()
    .split(' ')
    .filter(Boolean);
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
        bag.conversations.add(row);
        done({ conversation: row, created: true });
      } catch (error) {
        fail(error);
      }
    };
  });
}

/**
 * Prepare message rows (hashes) outside the transaction, then write.
 */
export async function upsertMessages(conversationId, list) {
  if (!conversationId) throw Error('invalid');
  const prepared = [];
  const rows = Array.isArray(list) ? list : [];
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i] || {};
    const role = str(raw.role, 32) || 'assistant';
    const content = String(raw.content || '').trim();
    if (!content || content.length > 2_000_000) continue;
    const turnIndex = Number.isInteger(raw.turnIndex) ? raw.turnIndex : i;
    const externalId = str(raw.externalId, 256);
    const contentHash = raw.contentHash || (await sha256Hex(content));
    prepared.push({
      role,
      content,
      turnIndex,
      externalId,
      contentHash,
      createdAt: parseSourceTimeMs(raw.createdAt) || Date.now(),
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
          done({ conversation, added, updated });
        } catch (error) {
          fail(error);
        }
      };

      // Load once so we can match by externalId (stable) before dedupeKey.
      const byExt = new Map();
      const byDedupe = new Map();
      const byId = new Map();
      let loaded = false;

      const remember = (next, prevDedupe) => {
        byId.set(next.id, next);
        if (next.externalId) byExt.set(next.externalId, next);
        byDedupe.set(next.dedupeKey, next);
        if (prevDedupe && prevDedupe !== next.dedupeKey) byDedupe.delete(prevDedupe);
      };

      const step = () => {
        if (i >= prepared.length) {
          finishCount();
          return;
        }
        try {
          const row = prepared[i++];
          const dedupeKey = messageDedupeKey(convKey, row.externalId, row.role, row.turnIndex);
          let existing = row.externalId ? byExt.get(row.externalId) : null;
          if (!existing) existing = byDedupe.get(dedupeKey) || null;
          if (existing) {
            const longer = row.content.length > String(existing.content || '').length;
            const newer = row.createdAt >= (existing.createdAt || 0);
            const same = existing.content === row.content;
            if (same && existing.dedupeKey === dedupeKey) {
              step();
              return;
            }
            if (!same && !(longer || newer) && existing.dedupeKey === dedupeKey) {
              step();
              return;
            }
            const next = {
              ...existing,
              role: row.role || existing.role,
              content: same ? existing.content : longer || newer ? row.content : existing.content,
              createdAt: newer ? row.createdAt : existing.createdAt,
              externalId: row.externalId || existing.externalId,
              contentHash: row.contentHash || existing.contentHash,
              turnIndex: row.turnIndex,
              dedupeKey,
              // Soft-hide survives content refresh / upsert.
              hiddenAt: existing.hiddenAt || null,
            };
            bag.messages.put(next);
            remember(next, existing.dedupeKey);
            updated += 1;
          } else {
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
            };
            bag.messages.add(next);
            remember(next, null);
            added += 1;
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
  const { conversation: conv, created } = await upsertConversation(enriched);
  // Agent jsonl re-imports often shrink after parser dedupe — clear old rows first
  // so orphaned duplicates (null externalId) do not linger beside the new set.
  if (replaceMessages && conv?.id) {
    await clearConversationMessages(conv.id);
  }
  const msgOut = await upsertMessages(conv.id, msgs);
  return {
    conversation: msgOut.conversation,
    created,
    added: msgOut.added,
    updated: msgOut.updated,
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
  return transaction(['conversations'], 'readonly', (bag, done, fail) => {
    const req = bag.conversations.get(id);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => done(req.result || null);
  });
}

export async function searchMemory(query, { platform = '', source = '' } = {}) {
  const terms = normalizeTerms(query);
  const conversations = await listConversations({ platform, source });
  if (!terms.length) return { conversations, messages: [] };

  const allMessages = await transaction(['messages'], 'readonly', (bag, done, fail) => {
    const req = bag.messages.getAll();
    req.onerror = () => fail(req.error);
    req.onsuccess = () => done(req.result || []);
  });
  const byId = new Map(conversations.map((c) => [c.id, c]));
  const messages = allMessages
    .filter((m) => {
      const conv = byId.get(m.conversationId);
      if (!conv) return false;
      const hay = `${m.content || ''}\n${m.role}\n${conv.title || ''}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const hitConvIds = new Set(messages.map((m) => m.conversationId));
  for (const c of conversations) {
    const hay = `${c.title || ''}`.toLowerCase();
    if (terms.every((t) => hay.includes(t))) hitConvIds.add(c.id);
  }
  return {
    conversations: conversations.filter((c) => hitConvIds.has(c.id)),
    messages,
  };
}

export async function deleteConversation(id) {
  if (!id) return false;
  return transaction(['conversations', 'messages'], 'readwrite', (bag, done, fail) => {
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
}

/** Soft-hide / restore a single memory message (hiddenAt timestamp or null). */
export async function patchMemoryMessage(id, patch = {}) {
  if (!id) throw Error('invalid');
  return transaction(['messages', 'conversations'], 'readwrite', (bag, done, fail) => {
    const req = bag.messages.get(id);
    req.onerror = () => fail(req.error);
    req.onsuccess = () => {
      try {
        const row = req.result;
        if (!row) {
          fail(Error('missing'));
          return;
        }
        if ('hiddenAt' in patch) {
          const v = patch.hiddenAt;
          row.hiddenAt = v == null || v === false ? null : Number(v) || Date.now();
        }
        bag.messages.put(row);
        const cReq = bag.conversations.get(row.conversationId);
        cReq.onerror = () => fail(cReq.error);
        cReq.onsuccess = () => {
          try {
            const conv = cReq.result;
            if (conv) {
              // Soft-hide is local bookkeeping — do not pretend the dialog happened now.
              conv.syncedAt = Date.now();
              bag.conversations.put(conv);
            }
            done(row);
          } catch (error) {
            fail(error);
          }
        };
      } catch (error) {
        fail(error);
      }
    };
  });
}

export async function clearConversationMessages(conversationId) {
  if (!conversationId) return 0;
  return transaction(['conversations', 'messages'], 'readwrite', (bag, done, fail) => {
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
}

export async function clearAllMemory() {
  return transaction(['conversations', 'messages', 'meta'], 'readwrite', (bag, done, fail) => {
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
