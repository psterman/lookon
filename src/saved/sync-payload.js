/**
 * Enrich import payloads with sync protocol fields (identity, sourceKind, completeness).
 */
import {
  conversationContentHash,
  IDENTITY_CONFIDENCE,
  resolveOrFallbackSessionIdentity,
  resolveSessionIdentity,
} from './session-identity.js';

export const DB_PARSER_VERSION = 'db1';
export const JSONL_PARSER_VERSION = 'c3';

/**
 * @param {{
 *   conversation: object,
 *   messages: object[],
 * }} payload
 * @param {{
 *   consistency?: string,
 *   completeness?: string,
 *   sourceKind?: string,
 *   parserVersion?: string,
 *   origin?: object,
 *   fileSessionId?: string,
 *   projectIdentity?: string,
 * }} [opts]
 */
export function enrichLocalTranscriptPayload(payload, opts = {}) {
  if (!payload?.conversation) return payload;
  const conv = { ...payload.conversation };
  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  const platform = String(conv.platform || '').trim();

  const identity =
    resolveSessionIdentity({
      platform,
      externalId: conv.externalId,
      nativeSessionId: conv.nativeSessionId || opts.nativeSessionId,
      fileSessionId: opts.fileSessionId,
      meta: conv.meta,
    }) ||
    resolveOrFallbackSessionIdentity({
      platform,
      projectIdentity: opts.projectIdentity || conv.meta?.directory || '',
      firstUserMessage: messages.find((m) => m.role === 'user')?.content || '',
    });

  if (identity) {
    conv.nativeSessionId = identity.nativeSessionId;
    conv.externalId = identity.externalId;
    conv.identityConfidence = identity.identityConfidence || IDENTITY_CONFIDENCE.native;
  }

  const consistency = String(opts.consistency || conv.consistency || 'main-only');
  conv.consistency = consistency;
  conv.sourceKind = opts.sourceKind || conv.sourceKind || 'local_transcript';

  let completeness = opts.completeness || conv.completeness;
  if (!completeness) {
    if (consistency === 'paired') completeness = 'full';
    else if (consistency === 'wal-fallback' || consistency === 'main-only') completeness = 'partial';
    else completeness = 'partial';
  }
  conv.completeness = completeness;

  const parserVersion = opts.parserVersion || conv.parserVersion || DB_PARSER_VERSION;
  conv.parserVersion = parserVersion;
  conv.contentHash =
    conv.contentHash ||
    conversationContentHash({ title: conv.title, messages });

  const now = Date.now();
  conv.sync = {
    ...(conv.sync && typeof conv.sync === 'object' ? conv.sync : {}),
    lastSeenAt: now,
    lastParsedAt: now,
    messageCount: messages.length,
    parserVersion,
    contentHash: conv.contentHash,
    ...(opts.sync && typeof opts.sync === 'object' ? opts.sync : {}),
  };

  if (opts.origin || conv.origin) {
    conv.origin = {
      ...(conv.origin && typeof conv.origin === 'object' ? conv.origin : {}),
      ...(opts.origin && typeof opts.origin === 'object' ? opts.origin : {}),
    };
  }

  return {
    conversation: conv,
    messages,
    sync: conv.sync,
    origin: conv.origin || null,
    completeness: conv.completeness,
    consistency: conv.consistency,
  };
}

/**
 * Re-apply open-time consistency onto an already-built payload (panel / importer).
 * @param {{ conversation: object, messages?: object[] }} payload
 * @param {{
 *   consistency?: string,
 *   databasePath?: string,
 *   parserVersion?: string,
 * }} [opts]
 */
export function applyOpenConsistency(payload, opts = {}) {
  if (!payload?.conversation) return payload;
  const consistency = String(opts.consistency || payload.conversation.consistency || 'main-only');
  const completeness =
    consistency === 'paired'
      ? 'full'
      : consistency === 'changed-during-read'
        ? 'metadata_only'
        : 'partial';
  return enrichLocalTranscriptPayload(
    {
      conversation: {
        ...payload.conversation,
        consistency,
        completeness,
      },
      messages: payload.messages || [],
    },
    {
      consistency,
      completeness,
      parserVersion: opts.parserVersion || payload.conversation.parserVersion || DB_PARSER_VERSION,
      origin: {
        ...(payload.conversation.origin || {}),
        databasePath: opts.databasePath || payload.conversation.origin?.databasePath || '',
      },
    },
  );
}
