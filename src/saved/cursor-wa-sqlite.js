/**
 * Cursor state.vscdb via shared wa-sqlite Blob VFS.
 * Reads only composerHeaders + whitelisted cursorDiskKV keys (exact equality).
 */
import { openSqliteFromBlobs, closeSqliteDb, sqlQuote, SQLite } from './sqlite-blob-open.js';
import {
  CURSOR_DB_MAIN_NAME,
  composerDataKey,
  bubbleKvKey,
  isAllowedCursorKvKey,
  parseComposerData,
  parseBubbleValue,
  payloadFromComposerSession,
  wallMs,
} from './cursor-extract-core.js';

export {
  CURSOR_DB_MAIN_NAME,
  composerDataKey,
  bubbleKvKey,
  isAllowedCursorKvKey,
  parseComposerData,
  parseBubbleValue,
  payloadFromComposerSession,
  resolveCursorDbBundle,
  looksLikeCursorDbName,
  looksLikeCursorWalName,
  looksLikeCursorShmName,
} from './cursor-extract-core.js';

export { SQLite };

/**
 * @param {{ main: Blob|File, wal?: Blob|File|null, shm?: Blob|File|null, fileName?: string }} files
 */
export async function openCursorDbFromBlobs(files) {
  if (!files?.main) throw new Error('cursor_db_missing');
  return openSqliteFromBlobs({
    ...files,
    mainName: CURSOR_DB_MAIN_NAME,
  });
}

export async function closeCursorDb(sqlite3, db) {
  return closeSqliteDb(sqlite3, db);
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {string} key — must pass isAllowedCursorKvKey
 */
async function getCursorKvValue(sqlite3, db, key) {
  if (!isAllowedCursorKvKey(key)) {
    throw new Error('cursor_kv_key_denied');
  }
  let value = null;
  await sqlite3.exec(
    db,
    `select value from cursorDiskKV where key = ${sqlQuote(key)} limit 1`,
    (row) => {
      value = row[0];
    },
  );
  return value;
}

/**
 * List composer headers (skip archived + subagents by default).
 * @param {object} sqlite3
 * @param {number} db
 * @param {{ includeArchived?: boolean, includeSubagents?: boolean, limit?: number }} [opts]
 */
export async function loadComposerHeaders(sqlite3, db, opts = {}) {
  const includeArchived = !!opts.includeArchived;
  const includeSubagents = !!opts.includeSubagents;
  const limit = Math.max(1, Math.min(Number(opts.limit) || 5000, 20000));
  /** @type {object[]} */
  const rows = [];
  const sql =
    'select composerId, workspaceId, createdAt, lastUpdatedAt, isArchived, isSubagent, recency, value ' +
    'from composerHeaders ' +
    'order by recency desc, lastUpdatedAt desc ' +
    `limit ${limit}`;
  await sqlite3.exec(db, sql, (row, columns) => {
    const obj = Object.fromEntries(columns.map((c, i) => [c, row[i]]));
    const archived = Number(obj.isArchived) === 1;
    const sub = Number(obj.isSubagent) === 1;
    if (!includeArchived && archived) return;
    if (!includeSubagents && sub) return;
    rows.push(obj);
  });
  return rows;
}

/**
 * Build one session payload for a composerId (exact key lookups only).
 * @param {object} sqlite3
 * @param {number} db
 * @param {object} header row from composerHeaders
 */
export async function extractComposerPayload(sqlite3, db, header) {
  const composerId = String(header?.composerId || '').trim();
  if (!composerId) return null;

  const dataKey = composerDataKey(composerId);
  if (!isAllowedCursorKvKey(dataKey)) return null;
  const dataRaw = await getCursorKvValue(sqlite3, db, dataKey);
  const parsed = parseComposerData(dataRaw);
  const headerMeta = Array.isArray(parsed.headers) ? parsed.headers : [];
  const byBubble = new Map();
  for (const h of headerMeta) {
    const id = String(h?.bubbleId || '').trim();
    if (id) byBubble.set(id, h);
  }

  const messages = [];
  for (const bubbleId of parsed.bubbleIds) {
    const key = bubbleKvKey(composerId, bubbleId);
    if (!isAllowedCursorKvKey(key)) continue;
    const raw = await getCursorKvValue(sqlite3, db, key);
    if (raw == null) continue;
    const hint = byBubble.get(bubbleId) || {};
    const msg = parseBubbleValue(raw, {
      typeHint: hint.type,
      createdAtHint: hint.createdAt || hint.startedAtMs,
    });
    if (!msg) continue;
    messages.push(msg);
  }

  return payloadFromComposerSession({
    composerId,
    title: parsed.title,
    createdAt: wallMs(header?.createdAt),
    lastUpdatedAt: wallMs(header?.lastUpdatedAt || header?.recency),
    messages,
  });
}

/**
 * Iterate session payloads one composer at a time.
 * @param {object} sqlite3
 * @param {number} db
 * @param {{ onProgress?: (i:number,n:number)=>void, includeArchived?: boolean, includeSubagents?: boolean, limit?: number }} [opts]
 */
export async function* iterateCursorPayloads(sqlite3, db, opts = {}) {
  const headers = await loadComposerHeaders(sqlite3, db, opts);
  const n = headers.length;
  for (let i = 0; i < n; i++) {
    const payload = await extractComposerPayload(sqlite3, db, headers[i]);
    if (payload) yield payload;
    if (typeof opts.onProgress === 'function') opts.onProgress(i + 1, n);
    if (i % 2 === 1) await new Promise((r) => setTimeout(r, 0));
  }
}
