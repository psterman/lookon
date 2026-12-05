/**
 * Open Marvis data.db via shared wa-sqlite Blob VFS (page reads, >1GB OK).
 * Prefer providing data.db-wal (+ optional -shm) from the same database folder.
 */
import { openSqliteFromBlobs, closeSqliteDb, sqlQuote, SQLite } from './sqlite-blob-open.js';
import { pairsFromConversationRows } from './marvis-extract-core.js';

export { pairsFromConversationRows, sqlQuote } from './marvis-extract-core.js';
export { SQLite };

/**
 * @param {{ main: Blob|File, wal?: Blob|File|null, shm?: Blob|File|null, fileName?: string }} files
 */
export async function openMarvisDbFromBlobs(files) {
  if (!files?.main) throw new Error('marvis_db_missing');
  return openSqliteFromBlobs({
    ...files,
    mainName: 'data.db',
  });
}

/**
 * Load conversations metadata (small).
 * @param {object} sqlite3
 * @param {number} db
 */
export async function loadMarvisConversations(sqlite3, db) {
  /** @type {Map<string, object>} */
  const conversations = new Map();
  await sqlite3.exec(
    db,
    'select conversation_id, title, status, created_at, updated_at from conversations',
    (row, columns) => {
      const obj = Object.fromEntries(columns.map((c, i) => [c, row[i]]));
      conversations.set(String(obj.conversation_id), obj);
    },
  );
  return conversations;
}

/**
 * Stream messages for one conversation (keeps peak memory low).
 * @param {object} sqlite3
 * @param {number} db
 * @param {string} conversationId
 * @param {(row: object) => void} onRow
 */
export async function forEachMarvisMessage(sqlite3, db, conversationId, onRow) {
  const sql =
    'select conversation_id, response_id, message_id, message_seq, role, content, metadata, tool_calls, created_at ' +
    `from messages where conversation_id = ${sqlQuote(conversationId)} ` +
    `and role in ('user','assistant') order by message_seq`;
  await sqlite3.exec(db, sql, (row, columns) => {
    onRow(Object.fromEntries(columns.map((c, i) => [c, row[i]])));
  });
}

/**
 * Extract all pairs, conversation-by-conversation (async, page-friendly).
 */
export async function extractPairsFromWaSqlite(sqlite3, db, helpers) {
  const conversations = await loadMarvisConversations(sqlite3, db);
  const ids = [...conversations.keys()];
  const pairs = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const rows = [];
    await forEachMarvisMessage(sqlite3, db, id, (row) => rows.push(row));
    pairs.push(
      ...pairsFromConversationRows(conversations.get(id) || { conversation_id: id }, rows, helpers),
    );
    if (typeof helpers.onProgress === 'function') helpers.onProgress(i + 1, ids.length);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
  }
  pairs.sort((a, b) => {
    const ca = String(a.conversation_created_at || '');
    const cb = String(b.conversation_created_at || '');
    if (ca !== cb) return ca < cb ? -1 : 1;
    const qa = String(a.question_time || '');
    const qb = String(b.question_time || '');
    if (qa !== qb) return qa < qb ? -1 : 1;
    return String(a.response_id).localeCompare(String(b.response_id));
  });
  return pairs;
}

/**
 * Iterate session payloads one conversation at a time (lowest peak memory).
 */
export async function* iterateMarvisPayloads(sqlite3, db, helpers) {
  const conversations = await loadMarvisConversations(sqlite3, db);
  const ids = [...conversations.keys()];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const rows = [];
    await forEachMarvisMessage(sqlite3, db, id, (row) => rows.push(row));
    const pairs = pairsFromConversationRows(
      conversations.get(id) || { conversation_id: id },
      rows,
      helpers,
    );
    const payloads = helpers.payloadsFromPairs(pairs);
    for (const payload of payloads) yield payload;
    if (typeof helpers.onProgress === 'function') helpers.onProgress(i + 1, ids.length);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
  }
}

export async function closeMarvisDb(sqlite3, db) {
  return closeSqliteDb(sqlite3, db);
}
