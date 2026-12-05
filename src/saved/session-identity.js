/**
 * Stable session identity helpers for memory sync.
 * contentHash is for change detection only — never use as conversation identity.
 */

export const SOURCE_KINDS = Object.freeze([
  'web_snapshot',
  'local_transcript',
  'remote_history',
  'manual_capture',
]);

export const COMPLETENESS_RANKS = Object.freeze({
  full: 4,
  partial: 3,
  visible_only: 2,
  metadata_only: 1,
});

export const IDENTITY_CONFIDENCE = Object.freeze({
  native: 'native',
  legacy: 'legacy',
  file: 'file',
  fallback: 'fallback',
});

/** Platforms that historically prefixed externalId with `${platform}:`. */
const PREFIXED_PLATFORMS = new Set(['opencode']);

/**
 * @param {unknown} s
 * @returns {string}
 */
export function simpleHash(s) {
  let h = 2166136261;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Strip known product prefixes from an externalId / raw id.
 * @param {string} platform
 * @param {string} raw
 */
export function stripProductPrefix(platform, raw) {
  const p = String(platform || '').trim().toLowerCase();
  let id = String(raw || '').trim();
  if (!id) return '';
  if (p && id.toLowerCase().startsWith(`${p}:`)) {
    id = id.slice(p.length + 1).trim();
  }
  return id;
}

/**
 * Canonical externalId stored in IDB (keeps OpenCode `opencode:` for backward compat).
 * @param {{ platform: string, nativeSessionId: string }} opts
 */
export function buildExternalId({ platform, nativeSessionId }) {
  const p = String(platform || '').trim();
  const native = String(nativeSessionId || '').trim();
  if (!p || !native) return '';
  const bare = stripProductPrefix(p, native);
  if (!bare) return '';
  if (PREFIXED_PLATFORMS.has(p.toLowerCase())) return `${p}:${bare}`;
  return bare;
}

/**
 * Resolve native session id from various inputs (priority 1–3 before fallback).
 * @param {{
 *   platform?: string,
 *   externalId?: string,
 *   nativeSessionId?: string,
 *   fileSessionId?: string,
 *   meta?: object,
 * }} opts
 * @returns {{ nativeSessionId: string, identityConfidence: string, externalId: string } | null}
 */
export function resolveSessionIdentity(opts = {}) {
  const platform = String(opts.platform || '').trim();
  if (!platform) return null;

  const fromNative = String(opts.nativeSessionId || '').trim();
  if (fromNative) {
    const native = stripProductPrefix(platform, fromNative);
    if (native) {
      return {
        nativeSessionId: native,
        identityConfidence: IDENTITY_CONFIDENCE.native,
        externalId: buildExternalId({ platform, nativeSessionId: native }),
      };
    }
  }

  const fromMeta =
    String(
      opts.meta?.opencodeSessionId ||
        opts.meta?.orcaSessionId ||
        opts.meta?.sessionId ||
        opts.meta?.conversationId ||
        '',
    ).trim();
  if (fromMeta) {
    const native = stripProductPrefix(platform, fromMeta);
    if (native) {
      return {
        nativeSessionId: native,
        identityConfidence: IDENTITY_CONFIDENCE.native,
        externalId: buildExternalId({ platform, nativeSessionId: native }),
      };
    }
  }

  const fromExternal = String(opts.externalId || '').trim();
  if (fromExternal && !fromExternal.startsWith('derived:') && !fromExternal.startsWith('fallback:')) {
    const native = stripProductPrefix(platform, fromExternal);
    if (native) {
      const hadPrefix =
        PREFIXED_PLATFORMS.has(platform.toLowerCase()) &&
        fromExternal.toLowerCase().startsWith(`${platform.toLowerCase()}:`);
      return {
        nativeSessionId: native,
        identityConfidence: hadPrefix ? IDENTITY_CONFIDENCE.legacy : IDENTITY_CONFIDENCE.native,
        externalId: buildExternalId({ platform, nativeSessionId: native }),
      };
    }
  }

  const fromFile = String(opts.fileSessionId || '').trim();
  if (fromFile && !fromFile.startsWith('derived:') && !fromFile.startsWith('fallback:')) {
    const native = stripProductPrefix(platform, fromFile);
    if (native) {
      return {
        nativeSessionId: native,
        identityConfidence: IDENTITY_CONFIDENCE.file,
        externalId: buildExternalId({ platform, nativeSessionId: native }),
      };
    }
  }

  return null;
}

/**
 * Last-resort identity. Always marks identityConfidence: 'fallback'.
 * @param {{
 *   platform: string,
 *   projectIdentity?: string,
 *   firstUserMessage?: string,
 * }} opts
 */
export function fallbackSessionId(opts = {}) {
  const platform = String(opts.platform || '').trim();
  if (!platform) return null;
  const project = String(opts.projectIdentity || '').trim() || '_';
  const first = String(opts.firstUserMessage || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
  const hash = simpleHash(`${project}\0${first}`);
  const native = `fallback:${hash}`;
  return {
    nativeSessionId: native,
    identityConfidence: IDENTITY_CONFIDENCE.fallback,
    externalId: buildExternalId({ platform, nativeSessionId: native }),
  };
}

/**
 * Resolve identity with full priority chain including fallback.
 * @param {object} opts — same as resolveSessionIdentity + projectIdentity + firstUserMessage
 */
export function resolveOrFallbackSessionIdentity(opts = {}) {
  return resolveSessionIdentity(opts) || fallbackSessionId(opts);
}

/**
 * OpenCode: bare id and `opencode:id` must map to the same externalId / dedupe key parts.
 * @param {string} raw
 */
export function normalizeOpencodeExternalId(raw) {
  const native = stripProductPrefix('opencode', raw);
  if (!native) return '';
  return buildExternalId({ platform: 'opencode', nativeSessionId: native });
}

/**
 * Orca session ids are bare UUIDs (optional `orca:` prefix stripped).
 * @param {string} raw
 */
export function normalizeOrcaExternalId(raw) {
  const native = stripProductPrefix('orca', raw);
  if (!native) return '';
  return buildExternalId({ platform: 'orca', nativeSessionId: native });
}

/**
 * @param {string} a
 * @param {string} b
 */
export function completenessRank(level) {
  return COMPLETENESS_RANKS[String(level || '')] || 0;
}

/**
 * Can incoming replace existing messages / lower completeness?
 * @param {string} incoming
 * @param {string} existing
 */
export function canOverwriteCompleteness(incoming, existing) {
  const inc = completenessRank(incoming);
  const ex = completenessRank(existing);
  if (!ex) return true;
  if (!inc) return false;
  return inc >= ex;
}

/**
 * Infer persisted sourceKind from legacy source/platform fields.
 * @param {{ source?: string, platform?: string, importStatus?: string }} conv
 */
export function inferSourceKind(conv = {}) {
  const source = String(conv.source || '').trim();
  const platform = String(conv.platform || '').trim();
  if (source === 'agent') return 'local_transcript';
  if (
    source === 'web' &&
    (conv.importStatus === 'pending' ||
      conv.importStatus === 'awaiting_update' ||
      platform === 'gemini' ||
      (platform === 'claude' && conv.accountKey))
  ) {
    // API history shells often carry importStatus / accountKey.
    if (conv.importStatus || conv.accountKey) return 'remote_history';
  }
  if (source === 'web') return 'web_snapshot';
  if (
    platform === 'codex' ||
    platform === 'cursor' ||
    platform === 'codebuddy' ||
    platform === 'marvis' ||
    platform === 'opencode' ||
    platform === 'orca' ||
    platform === 'dsh' ||
    platform === 'qwen' ||
    platform === 'doubao_agent'
  ) {
    return 'local_transcript';
  }
  if (
    (platform === 'claude' || platform === 'workbuddy' || platform === 'minimax') &&
    source !== 'web'
  ) {
    return 'local_transcript';
  }
  return '';
}

/**
 * Map persisted / inferred sourceKind to UI filter chip values.
 * @param {string} kind
 * @returns {''|'web'|'local'}
 */
export function sourceKindToFilter(kind) {
  const k = String(kind || '');
  if (k === 'local_transcript') return 'local';
  if (k === 'web_snapshot' || k === 'remote_history' || k === 'manual_capture') return 'web';
  return '';
}

/**
 * Resolve UI filter kind: stored sourceKind → legacy inference → empty.
 * @param {object} conv
 * @returns {''|'web'|'local'}
 */
export function resolveUiSourceKind(conv = {}) {
  const stored = String(conv.sourceKind || '').trim();
  if (SOURCE_KINDS.includes(stored)) return sourceKindToFilter(stored);
  const inferred = inferSourceKind(conv);
  if (inferred) return sourceKindToFilter(inferred);
  // Legacy panel heuristics fallback
  if (conv?.source === 'web' || (conv?.platform === 'chatgpt' && conv?.source !== 'agent')) {
    return 'web';
  }
  if (
    conv?.source === 'agent' ||
    conv?.platform === 'codex' ||
    conv?.platform === 'dsh' ||
    conv?.platform === 'doubao_agent' ||
    conv?.platform === 'qwen' ||
    conv?.platform === 'cursor' ||
    conv?.platform === 'codebuddy' ||
    conv?.platform === 'marvis' ||
    conv?.platform === 'opencode' ||
    conv?.platform === 'orca' ||
    ((conv?.platform === 'claude' ||
      conv?.platform === 'workbuddy' ||
      conv?.platform === 'minimax') &&
      conv?.source !== 'web')
  ) {
    return 'local';
  }
  return '';
}

/**
 * Lazy-migrate defaults for an existing conversation row (does not write).
 * @param {object} conv
 */
export function applyLegacyConversationDefaults(conv) {
  if (!conv || typeof conv !== 'object') return conv;
  const next = { ...conv };
  if (!next.sourceKind) {
    const inferred = inferSourceKind(next);
    if (inferred) next.sourceKind = inferred;
  }
  if (!next.completeness) next.completeness = 'partial';
  if (!next.nativeSessionId && next.externalId && next.platform) {
    const id = resolveSessionIdentity({
      platform: next.platform,
      externalId: next.externalId,
    });
    if (id) {
      next.nativeSessionId = id.nativeSessionId;
      if (!next.identityConfidence) next.identityConfidence = IDENTITY_CONFIDENCE.legacy;
    }
  }
  return next;
}

/**
 * Build a lightweight content hash for change detection (not identity).
 * @param {{ title?: string, messages?: Array<{ role?: string, content?: string }> }} payload
 */
export function conversationContentHash(payload = {}) {
  const title = String(payload.title || '');
  const parts = [title];
  for (const m of payload.messages || []) {
    parts.push(`${m.role || ''}\0${String(m.content || '').slice(0, 500)}`);
  }
  return simpleHash(parts.join('\n'));
}
