/**
 * Resolve a user-picked folder to the real Codex sessions root.
 * Accepts sessions, .codex, user home (with .codex child), or a folder that already has rollouts.
 * Rejects Documents\Codex-style project trees (date folders, no rollouts).
 */
export function isRolloutJsonlName(name) {
  return /^rollout-.*\.jsonl(\.zst|\.zstd)?$/i.test(String(name || ''));
}

export function isSessionJsonlName(name) {
  return /\.jsonl(\.zst|\.zstd)?$/i.test(String(name || ''));
}

export function isProjectDateFolderName(name) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(name || ''));
}

export function isLikelyDocumentsFolder(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  return (
    n === 'documents' ||
    n === 'document' ||
    n === '文档' ||
    n === '我的文档' ||
    n === 'docs'
  );
}

export function isCodexHomeName(name) {
  const n = String(name || '')
    .trim()
    .toLowerCase();
  return n === '.codex' || n === 'codex';
}

async function childDir(dirHandle, name) {
  try {
    return await dirHandle.getDirectoryHandle(name);
  } catch {
    return null;
  }
}

/**
 * Find any rollout-*.jsonl(.zst) under this folder.
 * Real Codex layout is sessions/YYYY/MM/DD/rollout-*.jsonl.zst (3 directory levels).
 */
export async function dirHasRolloutJsonl(
  dirHandle,
  { maxEntries = 240, maxDepth = 4 } = {},
) {
  if (!dirHandle) return false;
  const budget = { n: Math.max(40, maxEntries) };

  async function walk(handle, depth) {
    if (!handle || depth > maxDepth || budget.n <= 0) return false;
    const subdirs = [];
    try {
      for await (const [name, child] of handle.entries()) {
        if (budget.n <= 0) break;
        budget.n -= 1;
        if (child.kind === 'file' && isRolloutJsonlName(name)) return true;
        if (child.kind === 'directory') subdirs.push([name, child]);
      }
      // Prefer year / month / day folders so we hit rollouts quickly.
      subdirs.sort((a, b) => {
        const score = (n) => (/^\d{4}$/.test(n) ? 0 : /^\d{2}$/.test(n) ? 1 : /^\d{4}-\d{2}-\d{2}$/.test(n) ? 1 : 2);
        return score(a[0]) - score(b[0]);
      });
      const cap = depth === 0 ? 24 : 16;
      for (const [, child] of subdirs.slice(0, cap)) {
        if (await walk(child, depth + 1)) return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  return walk(dirHandle, 0);
}

/**
 * Documents\Codex uses YYYY-MM-DD project folders without session rollouts.
 */
export async function looksLikeCodexProjectDir(dirHandle) {
  if (!dirHandle) return false;
  let dateDirs = 0;
  let jsonl = 0;
  try {
    for await (const [name, handle] of dirHandle.entries()) {
      if (handle.kind === 'directory' && isProjectDateFolderName(name)) dateDirs += 1;
      if (handle.kind === 'file' && isSessionJsonlName(name)) jsonl += 1;
    }
  } catch {
    return false;
  }
  return dateDirs >= 1 && jsonl === 0;
}

/**
 * @returns {Promise<
 *   | { ok: true, handle: FileSystemDirectoryHandle, displayName: string }
 *   | { ok: false, reason: 'documents'|'project'|'empty'|'missing' }
 * >}
 */
export async function resolveCodexSessionsRoot(dirHandle) {
  if (!dirHandle) return { ok: false, reason: 'missing' };
  if (isLikelyDocumentsFolder(dirHandle.name)) {
    return { ok: false, reason: 'documents' };
  }
  if (await looksLikeCodexProjectDir(dirHandle)) {
    return { ok: false, reason: 'project' };
  }

  /** @returns {Promise<null | { ok: true, handle: any, displayName: string } | { ok: false, reason: 'project' }>} */
  async function acceptSessions(handle) {
    if (!handle) return null;
    if (await looksLikeCodexProjectDir(handle)) {
      return { ok: false, reason: 'project' };
    }
    if (await dirHasRolloutJsonl(handle)) {
      return { ok: true, handle, displayName: handle.name || 'sessions' };
    }
    return null;
  }

  // Prefer an explicit sessions/ child so .codex is never stored as the root.
  const sessions = await childDir(dirHandle, 'sessions');
  if (sessions) {
    const hit = await acceptSessions(sessions);
    if (hit) return hit;
  }

  // User home (or similar): resolve .codex/sessions before treating the home
  // folder itself as a sessions root (deep scan would otherwise match via .codex).
  if (!isCodexHomeName(dirHandle.name)) {
    for (const childName of ['.codex', 'codex']) {
      const codexHome = await childDir(dirHandle, childName);
      if (!codexHome) continue;
      const nested = await childDir(codexHome, 'sessions');
      const hit = await acceptSessions(nested);
      if (hit) return hit;
    }
  }

  // Already the sessions root (rollouts here or under YYYY/MM/DD children).
  const self = await acceptSessions(dirHandle);
  if (self) return self;

  // .codex / codex with empty or missing sessions
  if (isCodexHomeName(dirHandle.name)) {
    return { ok: false, reason: 'empty' };
  }

  return { ok: false, reason: 'empty' };
}

const api = {
  resolveCodexSessionsRoot,
  dirHasRolloutJsonl,
  looksLikeCodexProjectDir,
  isRolloutJsonlName,
  isSessionJsonlName,
  isProjectDateFolderName,
  isLikelyDocumentsFolder,
  isCodexHomeName,
};

if (typeof globalThis !== 'undefined') {
  globalThis.LookonCodexResolve = api;
}

export default api;
