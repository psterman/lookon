/**
 * Custom session import — per-file detect + ImportFilePlan (preview ≡ import).
 * No unconditional Codex fallback; Codex requires looksLikeCodexJsonl.
 */

/** @typedef {{ id: string, label: string, platform: string, family: string, looksLike: Function, parseValid: Function, buildPayloads: Function }} ParserAdapter */

export const DETECT_DEFAULTS = Object.freeze({
  maxFiles: 2000,
  sampleBytes: 48_000,
  maxParseChars: 400_000,
});

/** Prefer specific product heuristics before Codex. */
export const PARSER_DETECT_ORDER = Object.freeze([
  'marvis',
  'cursor',
  'claude',
  'codebuddy',
  'workbuddy',
  'dsh',
  'minimax',
  'qwen',
  'codex',
]);

export const PARSER_META = Object.freeze({
  marvis: { label: 'Marvis', platform: 'marvis', family: 'marvis' },
  cursor: { label: 'Cursor Agent', platform: 'cursor', family: 'cursor' },
  claude: { label: 'Claude Code', platform: 'claude', family: 'claude' },
  codebuddy: { label: 'CodeBuddy', platform: 'codebuddy', family: 'codebuddy' },
  workbuddy: { label: 'WorkBuddy', platform: 'workbuddy', family: 'workbuddy' },
  dsh: { label: 'DeepSeek Harness', platform: 'dsh', family: 'dsh' },
  minimax: { label: 'MiniMax', platform: 'minimax', family: 'minimax' },
  qwen: { label: 'Qwen Code', platform: 'qwen', family: 'qwen' },
  codex: { label: 'Codex', platform: 'codex', family: 'chatgpt' },
});

const SQLITE_NAME_RE = /\.(vscdb|db|sqlite3?)$/i;
const SQLITE_SIDECAR_RE = /\.(vscdb|db|sqlite3?)-(wal|shm)$/i;

/**
 * @param {string} fileName
 * @returns {null | { kind: 'sqlite', hintProduct: string, reason: string }}
 */
export function detectSqliteRedirect(fileName = '') {
  const name = String(fileName || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '');
  if (!SQLITE_NAME_RE.test(name) && !SQLITE_SIDECAR_RE.test(name)) return null;
  if (/state\.vscdb/i.test(name)) {
    return { kind: 'sqlite', hintProduct: 'cursor', reason: 'sqlite_cursor' };
  }
  if (/opencode\.db/i.test(name)) {
    return { kind: 'sqlite', hintProduct: 'opencode', reason: 'sqlite_opencode' };
  }
  if (/agent-session-journal\.db/i.test(name)) {
    return { kind: 'sqlite', hintProduct: 'orca', reason: 'sqlite_orca' };
  }
  if (/^data\.db/i.test(name) || /marvis/i.test(name)) {
    return { kind: 'sqlite', hintProduct: 'marvis', reason: 'sqlite_marvis' };
  }
  return { kind: 'sqlite', hintProduct: '', reason: 'sqlite_generic' };
}

/**
 * Build parser adapters from globalThis Lookon*Import (panel) or injected map (tests).
 * @param {Record<string, object>} [bag]
 */
export function resolveParserAdapters(bag) {
  const G = bag || (typeof globalThis !== 'undefined' ? globalThis : {});
  /** @type {ParserAdapter[]} */
  const out = [];
  const push = (id, api, looksName, parseName, buildName) => {
    if (!api) return;
    const looksLike = api[looksName];
    const parse = api[parseName];
    const buildPayloads = api[buildName];
    if (typeof looksLike !== 'function' || typeof parse !== 'function') return;
    const meta = PARSER_META[id] || { label: id, platform: id, family: id };
    out.push({
      id,
      label: meta.label,
      platform: meta.platform,
      family: meta.family,
      looksLike: (text, name) => !!looksLike.call(api, text, name),
      parseValid: (text, name) => {
        try {
          const parsed = parse.call(api, text, { fileName: name });
          return !!(parsed?.sessionId && Array.isArray(parsed.messages) && parsed.messages.length);
        } catch {
          return false;
        }
      },
      buildPayloads:
        typeof buildPayloads === 'function'
          ? (files) => buildPayloads.call(api, files)
          : () => ({ payloads: [], stats: {} }),
    });
  };

  push('marvis', G.LookonMarvisImport, 'looksLikeMarvisJsonl', 'parseMarvisJsonl', 'buildMarvisImportPayloads');
  push('cursor', G.LookonCursorImport, 'looksLikeCursorJsonl', 'parseCursorJsonl', 'buildCursorImportPayloads');
  push('claude', G.LookonClaudeImport, 'looksLikeClaudeJsonl', 'parseClaudeJsonl', 'buildClaudeImportPayloads');
  push(
    'codebuddy',
    G.LookonCodebuddyImport,
    'looksLikeCodebuddyJsonl',
    'parseCodebuddyJsonl',
    'buildCodebuddyImportPayloads',
  );
  push(
    'workbuddy',
    G.LookonWorkbuddyImport,
    'looksLikeWorkbuddyJsonl',
    'parseWorkbuddyJsonl',
    'buildWorkbuddyImportPayloads',
  );
  push('dsh', G.LookonDshImport, 'looksLikeDshJsonl', 'parseDshJsonl', 'buildDshImportPayloads');
  push(
    'minimax',
    G.LookonMinimaxImport,
    'looksLikeMinimaxJsonl',
    'parseMinimaxJsonl',
    'buildMinimaxImportPayloads',
  );
  push('qwen', G.LookonQwenImport, 'looksLikeQwenJsonl', 'parseQwenJsonl', 'buildQwenImportPayloads');
  push('codex', G.LookonCodexImport, 'looksLikeCodexJsonl', 'parseCodexJsonl', 'buildCodexImportPayloads');

  // Stable order
  const rank = new Map(PARSER_DETECT_ORDER.map((id, i) => [id, i]));
  out.sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
  return out;
}

/**
 * @param {string} text
 * @param {number} maxChars
 */
export function sampleText(text, maxChars = DETECT_DEFAULTS.sampleBytes) {
  const s = String(text || '');
  if (s.length <= maxChars) return s;
  return s.slice(0, maxChars);
}

/**
 * Detect one file. Returns hits (may be multiple) or skip/sqlite.
 * @param {{ fileKey: string, name: string, text?: string }} file
 * @param {{ adapters?: ParserAdapter[], sampleBytes?: number, maxParseChars?: number }} [opts]
 */
export function detectCustomSessionFile(file, opts = {}) {
  const fileKey = String(file?.fileKey || file?.name || '').slice(0, 500);
  const name = String(file?.name || fileKey || '');
  const sqlite = detectSqliteRedirect(name);
  if (sqlite) {
    return {
      fileKey,
      name,
      status: 'sqlite_redirect',
      hits: [],
      sqlite,
    };
  }

  const adapters = opts.adapters || resolveParserAdapters();
  const sampleBytes = opts.sampleBytes ?? DETECT_DEFAULTS.sampleBytes;
  const maxParseChars = opts.maxParseChars ?? DETECT_DEFAULTS.maxParseChars;
  const raw = String(file?.text || '');
  const truncatedSample = raw.length > sampleBytes;
  const sample = sampleText(raw, sampleBytes);
  /** @type {string[]} */
  const hits = [];

  for (const adapter of adapters) {
    if (!adapter.looksLike(sample, name)) continue;
    // Validate on bounded body (not only sample) when small enough; else sample.
    const body = raw.length <= maxParseChars ? raw : sample;
    if (!adapter.parseValid(body, name)) continue;
    hits.push(adapter.id);
  }

  if (!hits.length) {
    return {
      fileKey,
      name,
      status: truncatedSample && !raw.trim() ? 'unreadable' : 'unknown',
      hits: [],
      truncatedSample,
    };
  }

  return {
    fileKey,
    name,
    status: hits.length > 1 ? 'conflict' : 'matched',
    hits,
    truncatedSample,
  };
}

/**
 * @param {Array<{ fileKey?: string, name?: string, text?: string }>} files
 * @param {{ adapters?: ParserAdapter[], maxFiles?: number, sampleBytes?: number, maxParseChars?: number }} [opts]
 */
export function detectCustomSessionFiles(files, opts = {}) {
  const list = Array.isArray(files) ? files : [];
  const maxFiles = opts.maxFiles ?? DETECT_DEFAULTS.maxFiles;
  const scanned = list.slice(0, maxFiles);
  const truncated = list.length > maxFiles;
  const fileResults = scanned.map((f, i) =>
    detectCustomSessionFile(
      {
        fileKey: f.fileKey || f.name || `file-${i}`,
        name: f.name || f.fileKey || `file-${i}`,
        text: f.text,
      },
      opts,
    ),
  );

  /** @type {Map<string, string[]>} */
  const groupMap = new Map();
  for (const row of fileResults) {
    if (row.status !== 'matched' && row.status !== 'conflict') continue;
    // Conflicts: count under each hit for group UI; user must pick one group.
    for (const id of row.hits) {
      if (!groupMap.has(id)) groupMap.set(id, []);
      groupMap.get(id).push(row.fileKey);
    }
  }

  const groups = [...groupMap.entries()]
    .map(([parserId, fileKeys]) => {
      const meta = PARSER_META[parserId] || { label: parserId, platform: parserId, family: parserId };
      return {
        parserId,
        label: meta.label,
        platform: meta.platform,
        family: meta.family,
        fileKeys: [...new Set(fileKeys)],
        count: new Set(fileKeys).size,
      };
    })
    .sort((a, b) => b.count - a.count || a.parserId.localeCompare(b.parserId));

  const unknown = fileResults.filter((r) => r.status === 'unknown').map((r) => r.fileKey);
  const sqlite = fileResults.filter((r) => r.status === 'sqlite_redirect');
  const conflicts = fileResults.filter((r) => r.status === 'conflict');

  return {
    fileResults,
    groups,
    unknown,
    sqlite,
    conflicts,
    truncated,
    scannedFiles: scanned.length,
    totalFiles: list.length,
  };
}

/**
 * Build ImportFilePlan for a selected format group (preview ≡ import checklist).
 * @param {ReturnType<typeof detectCustomSessionFiles>} detection
 * @param {string} selectedGroupId parserId
 */
export function buildImportFilePlan(detection, selectedGroupId) {
  const parserId = String(selectedGroupId || '');
  const group = (detection?.groups || []).find((g) => g.parserId === parserId) || null;
  const importKeys = new Set(group?.fileKeys || []);
  /** @type {Array<{ fileKey: string, parserId: string, name?: string }>} */
  const importList = [];
  /** @type {Array<{ fileKey: string, reason: string, name?: string }>} */
  const skip = [];

  for (const row of detection?.fileResults || []) {
    if (importKeys.has(row.fileKey) && row.hits.includes(parserId)) {
      importList.push({ fileKey: row.fileKey, parserId, name: row.name });
      continue;
    }
    let reason = 'other_group';
    if (row.status === 'unknown') reason = 'unknown';
    else if (row.status === 'sqlite_redirect') reason = row.sqlite?.reason || 'sqlite_redirect';
    else if (row.status === 'unreadable') reason = 'unreadable';
    else if (row.status === 'conflict' && !row.hits.includes(parserId)) reason = 'other_group';
    else if (row.status === 'matched' && !row.hits.includes(parserId)) reason = 'other_group';
    else if (truncated && !importKeys.has(row.fileKey)) reason = 'truncated';
    skip.push({ fileKey: row.fileKey, reason, name: row.name });
  }

  if (detection?.truncated) {
    // Files beyond scan window are not in fileResults — surface via meta only.
  }

  return {
    selectedGroupId: parserId,
    import: importList,
    skip,
    plannedImport: importList.length,
    plannedSkip: skip.length,
    truncated: !!detection?.truncated,
    group: group
      ? {
          parserId: group.parserId,
          label: group.label,
          platform: group.platform,
          family: group.family,
        }
      : null,
  };
}

/**
 * Reconcile import run stats against a plan (file checklist, not session created count).
 * @param {{ plannedImport: number }} plan
 * @param {{ filesSucceeded?: number, filesUnchanged?: number, filesFailed?: number }} result
 */
export function reconcileImportFilePlan(plan, result) {
  const planned = Number(plan?.plannedImport) || 0;
  const ok = Number(result?.filesSucceeded) || 0;
  const unchanged = Number(result?.filesUnchanged) || 0;
  const failed = Number(result?.filesFailed) || 0;
  const accounted = ok + unchanged + failed;
  return {
    ok: planned === accounted,
    planned,
    accounted,
    filesSucceeded: ok,
    filesUnchanged: unchanged,
    filesFailed: failed,
  };
}

/**
 * Suggest display name from folder / parser label.
 * @param {{ folderName?: string, parserLabel?: string, existingNames?: string[] }} input
 */
export function suggestCustomSchemeName(input = {}) {
  const fromParser = String(input.parserLabel || '').trim();
  const folder = String(input.folderName || '')
    .replace(/[\\/]+$/, '')
    .replace(/^.*[\\/]/, '')
    .trim();
  let base = fromParser || folder || '自定义会话';
  base = base.slice(0, 80);
  const taken = new Set((input.existingNames || []).map((n) => String(n || '').trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} (${n})`.toLowerCase())) n += 1;
  return `${base} (${n})`;
}

const api = {
  DETECT_DEFAULTS,
  PARSER_DETECT_ORDER,
  PARSER_META,
  detectSqliteRedirect,
  resolveParserAdapters,
  sampleText,
  detectCustomSessionFile,
  detectCustomSessionFiles,
  buildImportFilePlan,
  reconcileImportFilePlan,
  suggestCustomSchemeName,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonCustomDetect = api;
}
