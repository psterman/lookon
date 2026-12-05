/**
 * Shared wa-sqlite + LookonBlobVFS open helpers (Marvis / Cursor / future adapters).
 */
import SQLiteESMFactory from '../vendor/wa-sqlite/dist/wa-sqlite-async.mjs';
import * as SQLite from '../vendor/wa-sqlite/src/sqlite-api.js';
import { LookonBlobVFS } from './lookon-blob-vfs.js';

let modulePromise = null;
let sqliteApi = null;
let vfsRegistered = false;

export function sqlQuote(s) {
  return `'${String(s ?? '').replace(/'/g, "''")}'`;
}

export async function ensureWaSqlite() {
  if (sqliteApi && vfsRegistered) return sqliteApi;
  if (!modulePromise) {
    modulePromise = SQLiteESMFactory({
      locateFile: (file) =>
        typeof chrome !== 'undefined' && chrome.runtime?.getURL
          ? chrome.runtime.getURL(`src/vendor/wa-sqlite/dist/${file}`)
          : new URL(`../vendor/wa-sqlite/dist/${file}`, import.meta.url).href,
    });
  }
  const module = await modulePromise;
  sqliteApi = SQLite.Factory(module);
  if (!vfsRegistered) {
    const vfs = new LookonBlobVFS();
    ensureWaSqlite._vfs = vfs;
    sqliteApi.vfs_register(vfs, false);
    vfsRegistered = true;
  }
  return sqliteApi;
}

/**
 * @param {{
 *   main: Blob|File,
 *   wal?: Blob|File|null,
 *   shm?: Blob|File|null,
 *   mainName?: string,
 *   fileName?: string,
 * }} files
 * @returns {Promise<{
 *   sqlite3: object,
 *   db: number,
 *   vfs: LookonBlobVFS,
 *   hasWal: boolean,
 *   openedWithWal: boolean,
 *   fellBackMainOnly: boolean,
 *   consistency: 'paired'|'main-only'|'wal-fallback',
 *   fileName: string,
 *   mainName: string,
 * }>}
 */
async function probeSqliteReadable(sqlite3, db) {
  // `select 1` can succeed even when page reads later fail under a broken WAL
  // snapshot — probe the schema table instead.
  let ok = false;
  await sqlite3.exec(db, 'select name from sqlite_master limit 1', () => {
    ok = true;
  });
  // Empty schema is still a successful open (ok stays false only if exec throws).
  void ok;
  return true;
}

export async function openSqliteFromBlobs(files) {
  const main = files?.main;
  if (!main) throw new Error('sqlite_blob_missing');
  const sqlite3 = await ensureWaSqlite();
  const vfs = ensureWaSqlite._vfs;
  const mainName = String(files.mainName || 'data.db').replace(/[\\/]/g, '') || 'data.db';
  const fileName = String(files.fileName || main.name || mainName);
  const flags = SQLite.SQLITE_OPEN_READONLY | SQLite.SQLITE_OPEN_URI;

  const openOnce = async (withWal) => {
    /** @type {Record<string, Blob>} */
    const map = { [mainName]: main };
    const useWal = !!(withWal && files.wal && Number(files.wal.size) > 0);
    if (useWal) map[`${mainName}-wal`] = files.wal;
    if (useWal && files.shm && Number(files.shm.size) > 0) {
      map[`${mainName}-shm`] = files.shm;
    }
    vfs.setFiles(map);
    // Without WAL, immutable avoids SQLite probing a missing journal and is safe for a copied snapshot.
    // With WAL, some Blob VFS snapshots still fail on the first query (SQLITE_CANTOPEN) —
    // callers should fall back via the probe below.
    const uri = useWal ? `file:${mainName}` : `file:${mainName}?immutable=1`;
    const db = await sqlite3.open_v2(uri, flags, vfs.name);
    return { db, useWal };
  };

  const wantWal = !!(files.wal && Number(files.wal.size) > 0);
  if (wantWal) {
    let opened = null;
    try {
      opened = await openOnce(true);
      await probeSqliteReadable(sqlite3, opened.db);
      // SHM is optional at open layer: Blob VFS may succeed with WAL alone.
      // Resolver still requires WAL+SHM for resolve-time `paired`; on failure here
      // we fall through to main-only and report `wal-fallback`.
      return {
        sqlite3,
        db: opened.db,
        vfs,
        hasWal: true,
        openedWithWal: true,
        fellBackMainOnly: false,
        consistency: 'paired',
        mainName,
        fileName,
      };
    } catch (err) {
      if (opened?.db != null) {
        try {
          await sqlite3.close(opened.db);
        } catch {
          /* ignore */
        }
      }
      // Fall through to main-only immutable open — caller must see wal-fallback.
      void err;
    }
  }

  const opened = await openOnce(false);
  const fellBackMainOnly = wantWal;
  return {
    sqlite3,
    db: opened.db,
    vfs,
    // Legacy: true only when opened with WAL successfully.
    hasWal: false,
    openedWithWal: false,
    fellBackMainOnly,
    consistency: fellBackMainOnly ? 'wal-fallback' : 'main-only',
    mainName,
    fileName,
  };
}

export async function closeSqliteDb(sqlite3, db) {
  if (!sqlite3 || db == null) return;
  try {
    await sqlite3.close(db);
  } catch {
    /* ignore */
  }
}

export { SQLite };
