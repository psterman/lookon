/**
 * Shared quick fingerprints for incremental sync.
 * Format: size:lastModified:parserVersion — performance cache only, not a content digest.
 * Same size+mtime with a bumped parserVersion must NOT match (forces re-parse).
 */
import {
  buildBundleFingerprint,
  fingerprintsMatch,
  fingerprintKey,
  fingerprintValue,
} from './sqlite-source-resolver.js';
import { DB_PARSER_VERSION, JSONL_PARSER_VERSION } from './sync-payload.js';

export const DB_FP_STORAGE_KEY = 'lookon_db_fp_v1';
export const JSONL_FP_STORAGE_KEY = 'lookon_jsonl_fp_v1';

export { buildBundleFingerprint, fingerprintsMatch, fingerprintKey, fingerprintValue };
export { DB_PARSER_VERSION, JSONL_PARSER_VERSION };

/**
 * @param {string} bucket — product / stamp key
 * @param {chrome.storage.StorageArea} [area]
 */
export async function loadFingerprintMap(storageKey, bucket, area) {
  if (!bucket) return {};
  const store = area || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
  if (!store) return {};
  try {
    const data = await store.get(storageKey);
    const all = data?.[storageKey];
    const map = all && typeof all === 'object' ? all[bucket] : null;
    return map && typeof map === 'object' ? { ...map } : {};
  } catch {
    return {};
  }
}

/**
 * @param {string} storageKey
 * @param {string} bucket
 * @param {Record<string, string>} map
 */
export async function saveFingerprintMap(storageKey, bucket, map, area) {
  if (!bucket) return;
  const store = area || (typeof chrome !== 'undefined' ? chrome.storage?.local : null);
  if (!store) return;
  try {
    const data = await store.get(storageKey);
    const all = { ...(data?.[storageKey] || {}), [bucket]: map };
    await store.set({ [storageKey]: all });
  } catch {
    /* ignore */
  }
}

export async function loadDbFingerprint(product) {
  return loadFingerprintMap(DB_FP_STORAGE_KEY, product);
}

export async function saveDbFingerprint(product, map) {
  return saveFingerprintMap(DB_FP_STORAGE_KEY, product, map);
}

/**
 * JSONL fingerprint value: size:mtime:parserVersion (legacy-compatible with panel).
 * @param {{ size?: number, lastModified?: number }} meta
 * @param {string} [parserVersion]
 */
export function jsonlFingerprintValue(meta, parserVersion = JSONL_PARSER_VERSION) {
  return fingerprintValue({
    size: meta?.size,
    lastModified: meta?.lastModified,
    parserVersion,
  });
}

/**
 * @param {object} file — File or wrapJsonlDirEntry-like
 * @param {string} [parserVersion]
 */
export async function resolveJsonlFileFingerprint(file, parserVersion = JSONL_PARSER_VERSION) {
  try {
    if (typeof file?.meta === 'function') {
      const m = await file.meta();
      if (m && m.size != null) return jsonlFingerprintValue(m, parserVersion);
    }
    if (file && file.size != null) {
      return jsonlFingerprintValue(
        { size: file.size, lastModified: file.lastModified },
        parserVersion,
      );
    }
  } catch {
    /* treat as changed */
  }
  return null;
}

/**
 * Build current DB bundle fingerprint and compare to stored.
 * @param {{ product: string, main: object, wal?: object|null, shm?: object|null, parserVersion?: string }}
 * @returns {Promise<{ current: Record<string,string>, skipped: boolean }>}
 */
export async function checkDbBundleUnchanged(opts) {
  const current = buildBundleFingerprint({
    product: opts.product,
    main: opts.main,
    wal: opts.wal,
    shm: opts.shm,
    parserVersion: opts.parserVersion || DB_PARSER_VERSION,
  });
  const stored = await loadDbFingerprint(opts.product);
  return { current, skipped: fingerprintsMatch(stored, current) };
}
