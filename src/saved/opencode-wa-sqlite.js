/**
 * OpenCode opencode.db via shared wa-sqlite Blob VFS.
 * Prefer v2 tables; fall back to legacy session/message/part.
 */
import { openSqliteFromBlobs, closeSqliteDb, sqlQuote, SQLite } from './sqlite-blob-open.js';
import {
  OPENCODE_DB_MAIN_NAME,
  payloadFromOpencodeSession,
  parseJsonValue,
  resolveOpencodeDbBundle,
  looksLikeOpencodeDbName,
  looksLikeOpencodeWalName,
  looksLikeOpencodeShmName,
  wallMs,
} from './opencode-extract-core.js';

export {
  OPENCODE_DB_MAIN_NAME,
  payloadFromOpencodeSession,
  resolveOpencodeDbBundle,
  looksLikeOpencodeDbName,
  looksLikeOpencodeWalName,
  looksLikeOpencodeShmName,
  extractOpencodeMessageText,
  wallMs,
} from './opencode-extract-core.js';

export { SQLite };

/**
 * @param {{ main: Blob|File, wal?: Blob|File|null, shm?: Blob|File|null, fileName?: string }} files
 */
export async function openOpencodeDbFromBlobs(files) {
  if (!files?.main) throw new Error('opencode_db_missing');
  return openSqliteFromBlobs({
    ...files,
    mainName: OPENCODE_DB_MAIN_NAME,
  });
}

export async function closeOpencodeDb(sqlite3, db) {
  return closeSqliteDb(sqlite3, db);
}

/** @param {object} sqlite3 @param {number} db */
async function tableExists(sqlite3, db, name) {
  let hit = false;
  await sqlite3.exec(
    db,
    `select 1 from sqlite_master where type='table' and name=${sqlQuote(name)} limit 1`,
    () => {
      hit = true;
    },
  );
  return hit;
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {{ limit?: number }} [opts]
 */
export async function loadOpencodeSessions(sqlite3, db, opts = {}) {
  const limit = Math.max(1, Math.min(Number(opts.limit) || 2000, 10000));
  /** @type {object[]} */
  const rows = [];

  if (await tableExists(sqlite3, db, 'session_v2')) {
    await sqlite3.exec(
      db,
      `select id, project_id, directory, title, time_created, time_updated, time_archived
       from session_v2
       where time_archived is null
       order by coalesce(time_updated, time_created) desc
       limit ${limit}`,
      (row) => {
        rows.push({
          id: row[0],
          project_id: row[1],
          directory: row[2],
          title: row[3],
          time_created: row[4],
          time_updated: row[5],
          time_archived: row[6],
          _schema: 'v2',
        });
      },
    );
    if (rows.length) return rows;
  }

  if (await tableExists(sqlite3, db, 'session')) {
    await sqlite3.exec(
      db,
      `select id, title, directory, time_created, time_updated
       from session
       order by coalesce(time_updated, time_created) desc
       limit ${limit}`,
      (row) => {
        rows.push({
          id: row[0],
          title: row[1],
          directory: row[2],
          time_created: row[3],
          time_updated: row[4],
          time_archived: null,
          _schema: 'v1',
        });
      },
    );
  }
  return rows;
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {object} session
 */
export async function loadOpencodeMessages(sqlite3, db, session) {
  const sid = String(session?.id || '').trim();
  if (!sid) return [];
  /** @type {object[]} */
  const rows = [];

  if (session._schema === 'v2' || (await tableExists(sqlite3, db, 'session_message'))) {
    await sqlite3.exec(
      db,
      `select id, type, seq, time_created, data
       from session_message
       where session_id = ${sqlQuote(sid)}
       order by seq asc, time_created asc
       limit 20000`,
      (row) => {
        rows.push({
          id: row[0],
          type: row[1],
          seq: row[2],
          time_created: row[3],
          data: row[4],
        });
      },
    );
    // OpenCode desktop: prose lives in session_part; session_message.data.content is often [].
    if (rows.length && (await tableExists(sqlite3, db, 'session_part'))) {
      /** @type {Map<string, object>} */
      const byId = new Map();
      for (const row of rows) byId.set(String(row.id || ''), row);
      await sqlite3.exec(
        db,
        `select message_id, type, data
         from session_part
         where session_id = ${sqlQuote(sid)}
         order by message_id, ordinal
         limit 100000`,
        (row) => {
          const msg = byId.get(String(row[0] || ''));
          if (!msg) return;
          const pt = String(row[1] || '').toLowerCase();
          if (pt !== 'text' && pt !== 'output_text') return;
          const partData = parseJsonValue(row[2]) || {};
          const s = String(partData?.text || partData?.content || '').trim();
          if (!s) return;
          const data = parseJsonValue(msg.data) || {};
          const content = Array.isArray(data.content) ? data.content.slice() : [];
          content.push({ type: 'text', text: s });
          const next = { ...data, content };
          if (!String(next.text || '').trim()) next.text = s;
          msg.data = next;
        },
      );
    }
    if (rows.length || session._schema === 'v2') return rows;
  }

  // Legacy: message + part
  if (await tableExists(sqlite3, db, 'message')) {
    /** @type {Map<string, object>} */
    const byId = new Map();
    await sqlite3.exec(
      db,
      `select id, role, time_created
       from message
       where session_id = ${sqlQuote(sid)}
       order by time_created asc
       limit 20000`,
      (row) => {
        const id = String(row[0] || '');
        byId.set(id, {
          id,
          type: row[1],
          time_created: row[2],
          data: { text: '' },
        });
      },
    );
    if (await tableExists(sqlite3, db, 'part')) {
      await sqlite3.exec(
        db,
        `select message_id, type, text, data
         from part
         where session_id = ${sqlQuote(sid)}
         order by message_id, ordinal
         limit 100000`,
        (row) => {
          const mid = String(row[0] || '');
          const msg = byId.get(mid);
          if (!msg) return;
          const pt = String(row[1] || '').toLowerCase();
          const text = String(row[2] || '').trim();
          if (pt === 'text' && text) {
            msg.data.text = msg.data.text ? `${msg.data.text}\n\n${text}` : text;
          } else if (pt === 'text' || pt === 'output_text') {
            // some builds store JSON in data
            try {
              const d = typeof row[3] === 'string' ? JSON.parse(row[3]) : row[3];
              const s = String(d?.text || '').trim();
              if (s) msg.data.text = msg.data.text ? `${msg.data.text}\n\n${s}` : s;
            } catch {
              /* ignore */
            }
          }
        },
      );
    }
    return [...byId.values()];
  }
  return rows;
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {{ onProgress?: (i:number,n:number)=>void, fileName?: string, limit?: number }} [opts]
 */
export async function* iterateOpencodePayloads(sqlite3, db, opts = {}) {
  const sessions = await loadOpencodeSessions(sqlite3, db, { limit: opts.limit });
  const n = sessions.length;
  for (let i = 0; i < n; i++) {
    const session = sessions[i];
    const msgs = await loadOpencodeMessages(sqlite3, db, session);
    const payload = payloadFromOpencodeSession(session, msgs, { fileName: opts.fileName || '' });
    if (payload) yield payload;
    if (typeof opts.onProgress === 'function') opts.onProgress(i + 1, n);
    if (i % 2 === 1) await new Promise((r) => setTimeout(r, 0));
  }
}
