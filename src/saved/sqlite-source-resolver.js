/**
 * Unified SQLite source resolver: pair main + WAL + SHM per product rules.
 *
 * Consistency contract (resolve-time):
 *   - `paired`     — main + WAL + SHM all present with size > 0 (exact basename match)
 *   - `main-only`  — anything short of a full trio (including WAL-without-SHM)
 *   - `changed-during-read` — snapshot churn (see snapshotFileToBlob)
 *
 * WAL without SHM is still returned on `walFile` so the open layer can try a
 * WAL open and fall back to `wal-fallback` on failure. Resolve-time never
 * claims `paired` without SHM.
 *
 * Fingerprints here are **quick fingerprints** (size + mtime + parserVersion)
 * used only to skip re-parse. They are not a content-integrity hash.
 */

import {
  looksLikeCursorDbName,
  looksLikeCursorWalName,
  looksLikeCursorShmName,
} from './cursor-extract-core.js';
import {
  looksLikeOpencodeDbName,
  looksLikeOpencodeWalName,
  looksLikeOpencodeShmName,
} from './opencode-extract-core.js';
import {
  looksLikeOrcaDbName,
  looksLikeOrcaWalName,
  looksLikeOrcaShmName,
} from './orca-extract-core.js';

/** @typedef {'cursor'|'marvis'|'opencode'|'orca'} SqliteProduct */
/** @typedef {'paired'|'main-only'|'changed-during-read'} ResolverConsistency */
/** @typedef {'directory'|'file'|'known-path'|'bundle'} DetectedBy */

/**
 * Resolve-time consistency from sidecar presence.
 * `paired` requires both WAL and SHM; WAL alone stays `main-only` (open layer tries).
 * @param {object|null|undefined} wal
 * @param {object|null|undefined} shm
 * @returns {'paired'|'main-only'}
 */
export function resolvePairConsistency(wal, shm) {
  const walOk = !!(wal && Number(wal.size) > 0);
  const shmOk = !!(shm && Number(shm.size) > 0);
  return walOk && shmOk ? 'paired' : 'main-only';
}

/**
 * @param {string} name
 */
export function basenameOf(name) {
  return String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '');
}

/**
 * Strip -wal / -shm suffix to recover main basename.
 * @param {string} name
 */
export function mainBasenameFromSidecar(name) {
  const base = basenameOf(name);
  const m = base.match(/^(.*)(-(wal|shm))$/i);
  return m ? m[1] : '';
}

export function looksLikeMarvisDbName(fileName = '') {
  const name = basenameOf(fileName).toLowerCase();
  if (/\.(db|sqlite3?)-(wal|shm)$/i.test(name)) return false;
  return name === 'data.db' || /\.db$/i.test(name) || /\.sqlite3?$/i.test(name);
}

export function looksLikeMarvisWalName(fileName = '') {
  const name = basenameOf(fileName).toLowerCase();
  return /-(wal)$/i.test(name) || name.endsWith('.db-wal') || name.endsWith('.sqlite-wal');
}

export function looksLikeMarvisShmName(fileName = '') {
  const name = basenameOf(fileName).toLowerCase();
  return /-(shm)$/i.test(name) || name.endsWith('.db-shm') || name.endsWith('.sqlite-shm');
}

/**
 * @param {SqliteProduct} product
 */
function productMatchers(product) {
  const p = String(product || '').toLowerCase();
  if (p === 'cursor') {
    return {
      product: 'cursor',
      preferredMain: 'state.vscdb',
      isMain: looksLikeCursorDbName,
      isWal: looksLikeCursorWalName,
      isShm: looksLikeCursorShmName,
    };
  }
  if (p === 'opencode') {
    return {
      product: 'opencode',
      preferredMain: 'opencode.db',
      isMain: looksLikeOpencodeDbName,
      isWal: looksLikeOpencodeWalName,
      isShm: looksLikeOpencodeShmName,
    };
  }
  if (p === 'orca') {
    return {
      product: 'orca',
      preferredMain: 'agent-session-journal.db',
      isMain: looksLikeOrcaDbName,
      isWal: looksLikeOrcaWalName,
      isShm: looksLikeOrcaShmName,
    };
  }
  if (p === 'marvis') {
    return {
      product: 'marvis',
      preferredMain: 'data.db',
      isMain: looksLikeMarvisDbName,
      isWal: looksLikeMarvisWalName,
      isShm: looksLikeMarvisShmName,
    };
  }
  return null;
}

/** Relative path when present (webkitdirectory), else basename. */
export function filePathLabel(f) {
  return String(f?.webkitRelativePath || f?.path || f?.name || f?.handle?.name || '').replace(
    /\\/g,
    '/',
  );
}

/**
 * Prefer known product paths when a whole folder is selected (forced auto-match).
 * @param {string} label
 * @param {string} product
 */
export function pathPreferScore(label, product) {
  const p = String(label || '')
    .replace(/\\/g, '/')
    .toLowerCase();
  const prod = String(product || '').toLowerCase();
  const base = basenameOf(p).toLowerCase();
  if (prod === 'cursor') {
    if (p.includes('/globalstorage/') && base === 'state.vscdb') return 5;
    if (base === 'state.vscdb') return 2;
  }
  if (prod === 'marvis') {
    if (/\/database\/data\.db$/i.test(p)) return 5;
    if (base === 'data.db') return 3;
  }
  if (prod === 'opencode') {
    if (base === 'opencode.db' && !/\/(backup|tmp|cache|old)\//i.test(p)) return 4;
  }
  if (prod === 'orca') {
    if (base === 'agent-session-journal.db') return 4;
  }
  return 0;
}

/**
 * Keep only main/wal/shm candidates from a folder FileList; stamp relative path as name.
 * @param {SqliteProduct|string} product
 * @param {ArrayLike|null|undefined} files
 */
export function filterFilesForSqliteProduct(product, files) {
  const matchers = productMatchers(product);
  if (!matchers) return [];
  const out = [];
  for (const f of Array.from(files || [])) {
    if (!f) continue;
    const label = filePathLabel(f);
    const base = basenameOf(label);
    if (!matchers.isMain(base) && !matchers.isWal(base) && !matchers.isShm(base)) continue;
    if (f.webkitRelativePath || f.path) {
      out.push({
        name: label,
        size: f.size,
        lastModified: f.lastModified,
        type: f.type,
        arrayBuffer: (...args) => f.arrayBuffer(...args),
        slice: (...args) => f.slice(...args),
        stream: typeof f.stream === 'function' ? (...args) => f.stream(...args) : undefined,
        webkitRelativePath: f.webkitRelativePath || f.path,
        _blob: f,
      });
    } else {
      out.push(f);
    }
  }
  return out;
}

/**
 * Prefer exact preferred name, then known path, then size desc.
 * @param {Array<{ name?: string, handle?: { name?: string }, size?: number }>} mains
 * @param {string} preferredMain
 * @param {string} [product]
 */
export function pickPreferredMain(mains, preferredMain, product = '') {
  if (!mains.length) return { main: null, ambiguous: false };
  const pref = String(preferredMain || '').toLowerCase();
  const scored = mains.map((f) => {
    const label = filePathLabel(f);
    const n = basenameOf(label || f.name || f.handle?.name || '').toLowerCase();
    const preferred = n === pref ? 2 : 1;
    const pathScore = pathPreferScore(label, product);
    return { f, preferred, pathScore, size: Number(f.size) || 0, name: n };
  });
  scored.sort((a, b) => {
    if (a.preferred !== b.preferred) return b.preferred - a.preferred;
    if (a.pathScore !== b.pathScore) return b.pathScore - a.pathScore;
    if (a.size !== b.size) return b.size - a.size;
    return a.name.localeCompare(b.name);
  });
  const top = scored[0];
  const tied = scored.filter(
    (s) =>
      s.preferred === top.preferred &&
      s.pathScore === top.pathScore &&
      s.size === top.size &&
      s.name !== top.name,
  );
  // Same preferred rank + same path score + same size + different names → ambiguous
  if (tied.length && top.preferred === 1) {
    return { main: null, ambiguous: true, candidates: scored.map((s) => s.f) };
  }
  // Same basename under different folders → prefer path score / largest (not ambiguous).
  return { main: top.f, ambiguous: false, extras: scored.slice(1).map((s) => s.f) };
}

/**
 * Pair WAL/SHM that share the exact main basename.
 * @param {string} mainName
 * @param {object|null} wal
 * @param {object|null} shm
 */
export function pairSidecarsForMain(mainName, wal, shm) {
  const mainBase = basenameOf(mainName);
  let pairedWal = null;
  let pairedShm = null;
  if (wal) {
    const walBase = basenameOf(wal.name || wal.handle?.name || '');
    if (walBase.toLowerCase() === `${mainBase}-wal`.toLowerCase() || mainBasenameFromSidecar(walBase) === mainBase) {
      pairedWal = wal;
    }
  }
  if (shm) {
    const shmBase = basenameOf(shm.name || shm.handle?.name || '');
    if (shmBase.toLowerCase() === `${mainBase}-shm`.toLowerCase() || mainBasenameFromSidecar(shmBase) === mainBase) {
      pairedShm = shm;
    }
  }
  return { wal: pairedWal, shm: pairedShm };
}

/**
 * Fingerprint key — must include product + role + basename to avoid cross-db cache hits.
 * @param {{ product: string, role: 'main'|'wal'|'shm', basename: string }}
 */
export function fingerprintKey({ product, role, basename }) {
  return `${String(product || '')}:${String(role || '')}:${basenameOf(basename)}`;
}

/**
 * Quick fingerprint value: `size:lastModified:parserVersion`.
 * Performance cache key only — not a content digest / integrity check.
 * Bumping parserVersion forces re-parse even when size+mtime are unchanged.
 * @param {{ size?: number, lastModified?: number, parserVersion?: string }} meta
 */
export function fingerprintValue({ size, lastModified, parserVersion } = {}) {
  return `${Number(size) || 0}:${Number(lastModified) || 0}:${String(parserVersion || '')}`;
}

/**
 * Bundle quick-fingerprint map for skip checks (size+mtime+parserVersion).
 * @param {{ product: string, main?: object|null, wal?: object|null, shm?: object|null, parserVersion?: string }}
 */
export function buildBundleFingerprint({ product, main, wal, shm, parserVersion = '' }) {
  /** @type {Record<string, string>} */
  const out = {};
  const add = (role, file) => {
    if (!file) return;
    const name = basenameOf(file.name || file.handle?.name || '');
    if (!name) return;
    out[fingerprintKey({ product, role, basename: name })] = fingerprintValue({
      size: file.size,
      lastModified: file.lastModified,
      parserVersion,
    });
  };
  add('main', main);
  add('wal', wal);
  add('shm', shm);
  return out;
}

/**
 * True when stored fingerprints match current bundle for the same product/role/basename keys.
 * @param {Record<string, string>|null|undefined} stored
 * @param {Record<string, string>} current
 */
export function fingerprintsMatch(stored, current) {
  if (!stored || typeof stored !== 'object') return false;
  const keys = Object.keys(current || {});
  if (!keys.length) return false;
  // Main key must exist and match; sidecars must match when present in either side.
  const mainKey = keys.find((k) => k.includes(':main:'));
  if (!mainKey || stored[mainKey] !== current[mainKey]) return false;
  for (const k of keys) {
    if (stored[k] !== current[k]) return false;
  }
  // Stored had a WAL that current lacks → treat as changed
  for (const k of Object.keys(stored)) {
    if (k.includes(':wal:') || k.includes(':shm:')) {
      if (!(k in current)) return false;
    }
  }
  return true;
}

/**
 * Normalize a FileList / array / directoryEntries into a flat list with .name.
 * @param {ArrayLike|Array|null|undefined} list
 */
function toFileList(list) {
  if (!list) return [];
  return Array.from(list)
    .filter(Boolean)
    .map((f) => {
      if (f.name) return f;
      const name = f.handle?.name || f.fileName || '';
      return name ? { ...f, name } : f;
    });
}

/**
 * Resolve main/wal/shm for a product without copying bytes.
 *
 * @param {{
 *   product: SqliteProduct,
 *   files?: ArrayLike,
 *   directoryEntries?: ArrayLike,
 *   bundle?: { main?: object|null, wal?: object|null, shm?: object|null },
 *   parserVersion?: string,
 * }} input
 */
export function resolveSqliteSource(input = {}) {
  const matchers = productMatchers(input.product);
  if (!matchers) {
    return {
      product: String(input.product || ''),
      mainFile: null,
      walFile: null,
      shmFile: null,
      detectedBy: 'file',
      snapshotAt: Date.now(),
      consistency: 'main-only',
      fingerprint: {},
      error: 'unknown_product',
    };
  }

  const { product, preferredMain, isMain, isWal, isShm } = matchers;
  const snapshotAt = Date.now();

  if (input.bundle?.main) {
    const main = input.bundle.main;
    const mainName = basenameOf(main.name || main.handle?.name || preferredMain);
    const paired = pairSidecarsForMain(mainName, input.bundle.wal || null, input.bundle.shm || null);
    const walOk = !!(paired.wal && Number(paired.wal.size) > 0);
    const shmOk = !!(paired.shm && Number(paired.shm.size) > 0);
    return {
      product,
      mainFile: main,
      walFile: paired.wal,
      shmFile: paired.shm,
      detectedBy: 'bundle',
      snapshotAt,
      consistency: resolvePairConsistency(paired.wal, paired.shm),
      fingerprint: buildBundleFingerprint({
        product,
        main,
        wal: walOk ? paired.wal : null,
        shm: shmOk ? paired.shm : null,
        parserVersion: input.parserVersion,
      }),
      error: null,
    };
  }

  const files = [...toFileList(input.files), ...toFileList(input.directoryEntries)];
  const detectedBy = input.directoryEntries?.length ? 'directory' : 'file';

  // If user picked only a sidecar, try to recover main basename and find it in the list.
  let hintMainBase = '';
  for (const f of files) {
    const n = basenameOf(f.name || '');
    if (isWal(n) || isShm(n)) {
      hintMainBase = mainBasenameFromSidecar(n);
      if (hintMainBase) break;
    }
  }

  const mains = [];
  /** @type {object[]} */
  const wals = [];
  /** @type {object[]} */
  const shms = [];
  for (const f of files) {
    const name = f.name || f.handle?.name || '';
    if (isWal(name)) wals.push(f);
    else if (isShm(name)) shms.push(f);
    else if (isMain(name)) mains.push(f);
  }

  if (!mains.length && hintMainBase) {
    // User selected wal/shm only — require matching main in the same list.
    return {
      product,
      mainFile: null,
      walFile: wals[0] || null,
      shmFile: shms[0] || null,
      detectedBy,
      snapshotAt,
      consistency: 'main-only',
      fingerprint: {},
      error: 'main_missing_for_sidecar',
      hintMainBase,
    };
  }

  if (!mains.length) {
    return {
      product,
      mainFile: null,
      walFile: null,
      shmFile: null,
      detectedBy,
      snapshotAt,
      consistency: 'main-only',
      fingerprint: {},
      error: 'main_not_found',
    };
  }

  const picked = pickPreferredMain(mains, preferredMain, product);
  if (picked.ambiguous) {
    return {
      product,
      mainFile: null,
      walFile: null,
      shmFile: null,
      detectedBy,
      snapshotAt,
      consistency: 'main-only',
      fingerprint: {},
      error: 'ambiguous_main',
      candidates: picked.candidates,
    };
  }

  const main = picked.main;
  const mainName = basenameOf(main.name || main.handle?.name || '');

  // Prefer sidecars that match main basename exactly.
  const walCandidates = wals.filter((f) => {
    const base = basenameOf(f.name || '');
    return (
      base.toLowerCase() === `${mainName}-wal`.toLowerCase() ||
      mainBasenameFromSidecar(base) === mainName
    );
  });
  const shmCandidates = shms.filter((f) => {
    const base = basenameOf(f.name || '');
    return (
      base.toLowerCase() === `${mainName}-shm`.toLowerCase() ||
      mainBasenameFromSidecar(base) === mainName
    );
  });

  const pickLargest = (arr) =>
    arr.slice().sort((a, b) => Number(b.size || 0) - Number(a.size || 0))[0] || null;

  const wal = pickLargest(walCandidates);
  const shm = pickLargest(shmCandidates);
  const walOk = !!(wal && Number(wal.size) > 0);
  const shmOk = !!(shm && Number(shm.size) > 0);

  return {
    product,
    mainFile: main,
    walFile: wal,
    shmFile: shm,
    detectedBy,
    snapshotAt,
    // WAL without SHM → still expose walFile for open-layer try; not `paired`.
    consistency: resolvePairConsistency(wal, shm),
    fingerprint: buildBundleFingerprint({
      product,
      main,
      wal: walOk ? wal : null,
      shm: shmOk ? shm : null,
      parserVersion: input.parserVersion,
    }),
    error: null,
    extras: picked.extras || [],
  };
}

/**
 * Read size/mtime stamp for a File-like object.
 * @param {object} file
 */
export async function readFileStamp(file) {
  if (!file) return null;
  try {
    if (typeof file.meta === 'function') {
      const m = await file.meta();
      if (m) {
        return {
          size: Number(m.size) || 0,
          lastModified: Number(m.lastModified) || 0,
          name: basenameOf(m.name || file.name || ''),
        };
      }
    }
  } catch {
    /* fall through */
  }
  return {
    size: Number(file.size) || 0,
    lastModified: Number(file.lastModified) || 0,
    name: basenameOf(file.name || file.handle?.name || ''),
  };
}

/**
 * Copy file bytes into an in-memory Blob and verify stamp did not change.
 * Retries once on change; still changing → changed-during-read.
 *
 * @param {Blob|File|object} file
 * @param {{ retries?: number }} [opts]
 * @returns {Promise<{ blob: Blob|null, stamp: object|null, consistency: ResolverConsistency|'ok', changed: boolean }>}
 */
export async function snapshotFileToBlob(file, opts = {}) {
  if (!file) return { blob: null, stamp: null, consistency: 'main-only', changed: false };
  const retries = Math.max(0, Number(opts.retries) ?? 1);
  let attempt = 0;
  while (attempt <= retries) {
    const before = await readFileStamp(file);
    let blob;
    try {
      if (file instanceof Blob) {
        blob = file.slice(0, file.size, file.type || 'application/octet-stream');
      } else if (typeof file.arrayBuffer === 'function') {
        const buf = await file.arrayBuffer();
        blob = new Blob([buf], { type: 'application/octet-stream' });
      } else if (typeof file.getFile === 'function') {
        const real = await file.getFile();
        blob = real.slice(0, real.size, real.type || 'application/octet-stream');
      } else {
        return { blob: null, stamp: before, consistency: 'main-only', changed: false };
      }
    } catch {
      return { blob: null, stamp: before, consistency: 'changed-during-read', changed: true };
    }
    const after = await readFileStamp(file);
    const changed =
      !before ||
      !after ||
      before.size !== after.size ||
      before.lastModified !== after.lastModified;
    if (!changed) {
      // Preserve name on blob for downstream basename helpers.
      const named = blob;
      if (before?.name && typeof File !== 'undefined') {
        try {
          return {
            blob: new File([blob], before.name, {
              type: blob.type || 'application/octet-stream',
              lastModified: before.lastModified,
            }),
            stamp: before,
            consistency: 'ok',
            changed: false,
          };
        } catch {
          /* File ctor may fail in some hosts */
        }
      }
      return { blob: named, stamp: before, consistency: 'ok', changed: false };
    }
    attempt += 1;
  }
  return { blob: null, stamp: null, consistency: 'changed-during-read', changed: true };
}

/**
 * Snapshot main+wal+shm from a resolved source. Sets consistency to changed-during-read on churn.
 * @param {ReturnType<typeof resolveSqliteSource>} resolved
 */
export async function snapshotResolvedSqliteSource(resolved) {
  if (!resolved?.mainFile) {
    return {
      ...resolved,
      mainBlob: null,
      walBlob: null,
      shmBlob: null,
      consistency: resolved?.error ? resolved.consistency : 'main-only',
    };
  }
  const mainSnap = await snapshotFileToBlob(resolved.mainFile);
  if (mainSnap.consistency === 'changed-during-read') {
    return {
      ...resolved,
      mainBlob: null,
      walBlob: null,
      shmBlob: null,
      consistency: 'changed-during-read',
      error: resolved.error || 'changed_during_read',
    };
  }
  let walBlob = null;
  let shmBlob = null;
  if (resolved.walFile && Number(resolved.walFile.size) > 0) {
    const walSnap = await snapshotFileToBlob(resolved.walFile);
    if (walSnap.consistency === 'changed-during-read') {
      return {
        ...resolved,
        mainBlob: null,
        walBlob: null,
        shmBlob: null,
        consistency: 'changed-during-read',
        error: 'changed_during_read',
      };
    }
    walBlob = walSnap.blob;
  }
  if (resolved.shmFile && Number(resolved.shmFile.size) > 0) {
    const shmSnap = await snapshotFileToBlob(resolved.shmFile);
    if (shmSnap.consistency === 'changed-during-read') {
      return {
        ...resolved,
        mainBlob: null,
        walBlob: null,
        shmBlob: null,
        consistency: 'changed-during-read',
        error: 'changed_during_read',
      };
    }
    shmBlob = shmSnap.blob;
  }
  const walMeta = walBlob
    ? { name: basenameOf(resolved.walFile?.name || ''), size: Number(walBlob.size) || 0 }
    : null;
  const shmMeta = shmBlob
    ? { name: basenameOf(resolved.shmFile?.name || ''), size: Number(shmBlob.size) || 0 }
    : null;
  return {
    ...resolved,
    mainBlob: mainSnap.blob,
    walBlob,
    shmBlob,
    consistency: resolvePairConsistency(walMeta, shmMeta),
    fingerprint: buildBundleFingerprint({
      product: resolved.product,
      main: mainSnap.stamp
        ? { name: mainSnap.stamp.name, size: mainSnap.stamp.size, lastModified: mainSnap.stamp.lastModified }
        : resolved.mainFile,
      wal: walMeta && walMeta.size > 0 ? resolved.walFile : null,
      shm: shmMeta && shmMeta.size > 0 ? resolved.shmFile : null,
    }),
  };
}
