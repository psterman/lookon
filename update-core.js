/** Store-ready update pending state (Chrome / Edge Add-ons). */

export const UPDATE_PENDING_KEY = 'lookon_update_pending';

/** @param {unknown} raw @returns {{ version: string, at: number } | null} */
export function normalizePending(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const version = String(/** @type {{ version?: unknown }} */ (raw).version || '').trim();
  if (!version) return null;
  const at = Number(/** @type {{ at?: unknown }} */ (raw).at);
  return { version, at: Number.isFinite(at) && at > 0 ? at : 0 };
}

/** @param {{ version?: unknown } | null | undefined} details */
export function pendingFromDetails(details) {
  const version = String((details && details.version) || '').trim();
  if (!version) return null;
  return { version, at: Date.now() };
}
