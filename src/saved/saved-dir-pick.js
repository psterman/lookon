/**
 * Shared rules for accepting a user-picked session directory.
 * Name alone is never enough — session files (or a product validate) must pass,
 * and a bad pick must never imply clearing a previous connection (caller decides).
 */

import { isLikelyDocumentsFolder } from './saved-codex-resolve.js';

/**
 * @param {FileSystemDirectoryHandle|null|undefined} handle
 * @param {{
 *   hasSessionFiles?: (h: object) => boolean|Promise<boolean>,
 *   validate?: (h: object) => boolean|Promise<boolean>,
 *   isDocuments?: (name: string) => boolean,
 * }} [opts]
 * @returns {Promise<{ ok: boolean, reason?: 'empty'|'documents'|'invalid'|'missing' }>}
 */
export async function acceptPickedSessionDir(handle, opts = {}) {
  if (!handle) return { ok: false, reason: 'missing' };
  const isDocuments =
    typeof opts.isDocuments === 'function' ? opts.isDocuments : isLikelyDocumentsFolder;
  if (isDocuments(handle.name)) return { ok: false, reason: 'documents' };

  // Content is mandatory. A matching folder name (projects / .qwen / sessions)
  // must not bypass an empty tree — that would overwrite a good connection.
  if (typeof opts.hasSessionFiles !== 'function') {
    return { ok: false, reason: 'empty' };
  }
  const contentOk = !!(await opts.hasSessionFiles(handle));
  if (!contentOk) return { ok: false, reason: 'empty' };

  if (typeof opts.validate === 'function') {
    const ok = !!(await opts.validate(handle));
    if (!ok) return { ok: false, reason: 'invalid' };
  }
  return { ok: true };
}

/**
 * Map accept reason → i18n / status key used by the panel.
 * @param {string} reason
 */
export function pickedDirStatusKey(reason) {
  if (reason === 'documents') return 'codexDirWrong';
  if (reason === 'invalid' || reason === 'empty' || reason === 'missing') {
    return 'codexDirResolveFail';
  }
  return 'codexDirResolveFail';
}

const api = {
  acceptPickedSessionDir,
  pickedDirStatusKey,
  isLikelyDocumentsFolder,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonDirPick = api;
}
