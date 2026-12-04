/**
 * Pure UX helpers for session-memory Phase 1:
 * - URL jump safety (http/https only)
 * - Lookon-side storage badge (local / synced / unconfirmed)
 *
 * Storage badge = where Lookon keeps the record, NOT "content never left the device".
 * Conversation `syncedAt` and portal clip integration must not be treated as vault sync.
 */

export const STORAGE_BADGE = Object.freeze({
  LOCAL: 'local',
  SYNCED: 'synced',
  UNCONFIRMED: 'unconfirmed',
});

/**
 * Only http(s) source URLs are safe to open as "original chat".
 * file: / data: / blob: / paths / empty / invalid → local.
 * @param {unknown} url
 * @returns {boolean}
 */
export function canJumpSourceUrl(url) {
  try {
    const raw = String(url || '').trim();
    if (!raw) return false;
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Resolve Lookon-side storage badge.
 * Phase 1: no memory→portal vault upload — default is always LOCAL unless an
 * explicit vault signal is passed (reserved for a future sync pipeline).
 *
 * @param {{
 *   vaultSyncStatus?: 'synced' | 'error' | 'idle' | '' | null,
 *   vaultSyncProbeFailed?: boolean,
 * }} [opts]
 * @returns {'local' | 'synced' | 'unconfirmed'}
 */
export function resolveStorageBadge(opts = {}) {
  try {
    if (opts && opts.vaultSyncProbeFailed) return STORAGE_BADGE.UNCONFIRMED;
    const status = String(opts?.vaultSyncStatus || '')
      .trim()
      .toLowerCase();
    if (status === 'error' || status === 'unknown') return STORAGE_BADGE.UNCONFIRMED;
    if (status === 'synced') return STORAGE_BADGE.SYNCED;
    return STORAGE_BADGE.LOCAL;
  } catch {
    return STORAGE_BADGE.UNCONFIRMED;
  }
}

const api = {
  STORAGE_BADGE,
  canJumpSourceUrl,
  resolveStorageBadge,
};

export default api;
