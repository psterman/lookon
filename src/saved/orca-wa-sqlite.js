/**
 * Orca agent-session-journal.db via shared wa-sqlite Blob VFS.
 * Read-only: never writes lease / record_json.
 *
 * Prefer journal_outcomes (CRDT items) over flat journal_rows pointer rows.
 */
import { openSqliteFromBlobs, closeSqliteDb, sqlQuote, SQLite } from './sqlite-blob-open.js';
import {
  ORCA_DB_MAIN_NAME,
  ORCA_PARSER_VERSION,
  payloadFromOrcaSession,
  parseOrcaSessionRecord,
  resolveOrcaDbBundle,
  looksLikeOrcaDbName,
  looksLikeOrcaWalName,
  looksLikeOrcaShmName,
  reconstructItemsFromOutcomePatches,
  wallMs,
} from './orca-extract-core.js';

export {
  ORCA_DB_MAIN_NAME,
  ORCA_PARSER_VERSION,
  payloadFromOrcaSession,
  parseOrcaSessionRecord,
  resolveOrcaDbBundle,
  looksLikeOrcaDbName,
  looksLikeOrcaWalName,
  looksLikeOrcaShmName,
  reconstructItemsFromOutcomePatches,
  applyRevisionOverwrite,
  extractOrcaRowText,
  wallMs,
} from './orca-extract-core.js';

export { SQLite };

/**
 * @param {{ main: Blob|File, wal?: Blob|File|null, shm?: Blob|File|null, fileName?: string }} files
 */
export async function openOrcaDbFromBlobs(files) {
  if (!files?.main) throw new Error('orca_db_missing');
  return openSqliteFromBlobs({
    ...files,
    mainName: ORCA_DB_MAIN_NAME,
  });
}

export async function closeOrcaDb(sqlite3, db) {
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
 */
export async function readOrcaUserVersion(sqlite3, db) {
  let version = 0;
  await sqlite3.exec(db, 'pragma user_version', (row) => {
    version = Number(row?.[0]) || 0;
  });
  return version;
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {{ limit?: number }} [opts]
 */
export async function loadOrcaSessions(sqlite3, db, opts = {}) {
  const limit = Math.max(1, Math.min(Number(opts.limit) || 2000, 10000));
  /** @type {object[]} */
  const rows = [];
  if (!(await tableExists(sqlite3, db, 'agent_session_records'))) return rows;

  await sqlite3.exec(
    db,
    `select session_id, record_json
     from agent_session_records
     order by session_id
     limit ${limit}`,
    (row) => {
      const sessionId = String(row[0] || '').trim();
      if (!sessionId) return;
      const meta = parseOrcaSessionRecord(sessionId, row[1]);
      rows.push({
        ...meta,
        record_json: row[1],
      });
    },
  );

  rows.sort((a, b) => {
    const ta = Number(a.updatedAt || a.createdAt) || 0;
    const tb = Number(b.updatedAt || b.createdAt) || 0;
    return tb - ta;
  });
  return rows.slice(0, limit);
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {string} sessionId
 */
export async function loadOrcaJournalRows(sqlite3, db, sessionId) {
  const sid = String(sessionId || '').trim();
  if (!sid) return [];
  if (!(await tableExists(sqlite3, db, 'journal_rows'))) return [];

  /** @type {object[]} */
  const rows = [];
  await sqlite3.exec(
    db,
    `select session_id, epoch, seq, ts, row_json
     from journal_rows
     where session_id = ${sqlQuote(sid)}
     order by epoch asc, seq asc
     limit 200000`,
    (row) => {
      rows.push({
        session_id: row[0],
        epoch: row[1],
        seq: row[2],
        ts: row[3],
        row_json: row[4],
      });
    },
  );
  return rows;
}

/**
 * Resolve outcome generation ids for a session (all epochs).
 * @param {object} sqlite3
 * @param {number} db
 * @param {string} sessionId
 */
export async function loadOrcaOutcomeGenerations(sqlite3, db, sessionId) {
  const sid = String(sessionId || '').trim();
  if (!sid) return [];
  /** @type {number[]} */
  const gens = [];
  const seen = new Set();

  if (await tableExists(sqlite3, db, 'journal_outcome_generations')) {
    await sqlite3.exec(
      db,
      `select generation from journal_outcome_generations
       where session_id = ${sqlQuote(sid)}
       order by generation asc`,
      (row) => {
        const g = Number(row[0]);
        if (!Number.isFinite(g) || seen.has(g)) return;
        seen.add(g);
        gens.push(g);
      },
    );
  }

  if (!gens.length && (await tableExists(sqlite3, db, 'journal_outcome_epochs'))) {
    await sqlite3.exec(
      db,
      `select generation from journal_outcome_epochs
       where session_id = ${sqlQuote(sid)}
       order by generation asc`,
      (row) => {
        const g = Number(row[0]);
        if (!Number.isFinite(g) || seen.has(g)) return;
        seen.add(g);
        gens.push(g);
      },
    );
  }

  return gens;
}

/**
 * Load journal_outcomes patches for one generation (items field only is enough for chat,
 * but we pull all fields so reconstruct can ignore non-items).
 * @param {object} sqlite3
 * @param {number} db
 * @param {number} generation
 */
export async function loadOrcaOutcomePatches(sqlite3, db, generation) {
  const g = Number(generation);
  if (!Number.isFinite(g)) return [];
  if (!(await tableExists(sqlite3, db, 'journal_outcomes'))) return [];

  /** @type {object[]} */
  const rows = [];
  await sqlite3.exec(
    db,
    `select generation, seq, field, entry_key, format, ordinal, value_json, deleted
     from journal_outcomes
     where generation = ${g}
     order by seq asc, ordinal asc
     limit 500000`,
    (row) => {
      rows.push({
        generation: row[0],
        seq: row[1],
        field: row[2],
        entry_key: row[3],
        format: row[4],
        ordinal: row[5],
        value_json: row[6],
        deleted: row[7],
      });
    },
  );
  return rows;
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {string} sessionId
 */
export async function loadOrcaSessionItems(sqlite3, db, sessionId) {
  const gens = await loadOrcaOutcomeGenerations(sqlite3, db, sessionId);
  if (!gens.length) return [];

  // Merge items across generations in order (later generation wins per itemId).
  /** @type {Map<string, object>} */
  const merged = new Map();
  const noId = [];
  for (const g of gens) {
    const patches = await loadOrcaOutcomePatches(sqlite3, db, g);
    const items = reconstructItemsFromOutcomePatches(patches);
    for (const item of items) {
      const id = String(item?.itemId || '').trim();
      if (!id) {
        noId.push(item);
        continue;
      }
      merged.set(id, item);
    }
  }
  return [...noId, ...merged.values()];
}

/**
 * @param {object} sqlite3
 * @param {number} db
 * @param {{ onProgress?: (i:number,n:number)=>void, fileName?: string, limit?: number, consistency?: string }} [opts]
 */
export async function* iterateOrcaPayloads(sqlite3, db, opts = {}) {
  const userVersion = await readOrcaUserVersion(sqlite3, db);
  const sessions = await loadOrcaSessions(sqlite3, db, { limit: opts.limit });
  const n = sessions.length;
  const hasOutcomes = await tableExists(sqlite3, db, 'journal_outcomes');

  for (let i = 0; i < n; i++) {
    const session = sessions[i];
    let payload = null;

    if (hasOutcomes) {
      const items = await loadOrcaSessionItems(sqlite3, db, session.sessionId);
      if (items.length) {
        payload = payloadFromOrcaSession(
          session,
          { items },
          {
            fileName: opts.fileName || '',
            userVersion,
            consistency: opts.consistency,
          },
        );
      }
    }

    if (!payload) {
      const journalRows = await loadOrcaJournalRows(sqlite3, db, session.sessionId);
      payload = payloadFromOrcaSession(
        session,
        { journalRows },
        {
          fileName: opts.fileName || '',
          userVersion,
          consistency: opts.consistency,
        },
      );
    }

    if (payload) yield payload;
    if (typeof opts.onProgress === 'function') opts.onProgress(i + 1, n);
    if (i % 2 === 1) await new Promise((r) => setTimeout(r, 0));
  }
}
