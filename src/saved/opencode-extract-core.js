/**
 * Pure OpenCode opencode.db extract helpers (no wa-sqlite).
 * Supports OpenCode 2.x (session_v2 + session_message) and legacy 1.x (session + message + part).
 */

import { enrichLocalTranscriptPayload } from './sync-payload.js';
import { normalizeOpencodeExternalId } from './session-identity.js';

export const OPENCODE_DB_MAIN_NAME = 'opencode.db';

/** @param {unknown} raw */
export function parseJsonValue(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object' && !ArrayBuffer.isView(raw) && !(raw instanceof ArrayBuffer)) {
    return raw;
  }
  let text = '';
  if (typeof raw === 'string') text = raw;
  else if (raw instanceof ArrayBuffer) {
    text = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(raw));
  } else if (ArrayBuffer.isView(raw)) {
    text = new TextDecoder('utf-8', { fatal: false }).decode(raw);
  } else text = String(raw);
  text = text.trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** @param {unknown} v */
export function wallMs(v) {
  if (v == null || v === '') return 0;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // OpenCode uses epoch ms; tolerate seconds.
  return n < 1e12 ? Math.round(n * 1000) : Math.round(n);
}

/**
 * Pull user/assistant prose from a session_message row.
 * @param {string} type
 * @param {unknown} dataRaw
 */
export function extractOpencodeMessageText(type, dataRaw) {
  const t = String(type || '').toLowerCase();
  const data = parseJsonValue(dataRaw) || {};
  const partTexts = [];
  const bag = Array.isArray(data.content)
    ? data.content
    : Array.isArray(data.parts)
      ? data.parts
      : [];
  for (const p of bag) {
    if (!p || typeof p !== 'object') continue;
    const pt = String(p.type || '').toLowerCase();
    if (pt === 'text' || pt === 'output_text') {
      const s = String(p.text || p.content || '').trim();
      if (s) partTexts.push(s);
    }
  }
  if (t === 'user' || t === 'human') {
    if (partTexts.length) return partTexts.join('\n\n').trim();
    const direct = String(data.text || '').trim();
    if (direct) return direct;
    // Desktop OpenCode stores the prompt in metadata when parts live in session_part.
    const display = String(data?.metadata?.displayText || '').trim();
    if (display) return display;
    if (typeof data.content === 'string') return data.content.trim();
    return '';
  }
  if (t === 'assistant' || t === 'ai' || t === 'bot') {
    if (partTexts.length) return partTexts.join('\n\n').trim();
    return String(data.text || '').trim();
  }
  // Native compaction summary — useful when full turns were folded.
  if (t === 'compaction') {
    return String(data.summary || data.text || '').trim();
  }
  return '';
}

/**
 * @param {object} sessionRow
 * @param {Array<object>} messageRows
 * @param {{ fileName?: string }} [opts]
 */
export function payloadFromOpencodeSession(sessionRow, messageRows, opts = {}) {
  const sessionId = String(sessionRow?.id || sessionRow?.session_id || '').trim();
  if (!sessionId) return null;
  if (sessionRow?.time_archived != null && Number(sessionRow.time_archived) > 0) return null;

  /** @type {{ role: 'user'|'assistant', content: string, externalId: string|null, createdAt: number }[]} */
  const messages = [];
  for (const row of messageRows || []) {
    const type = String(row?.type || row?.role || '').toLowerCase();
    let role = '';
    if (type === 'user' || type === 'human') role = 'user';
    else if (type === 'assistant' || type === 'ai' || type === 'bot') role = 'assistant';
    else if (type === 'compaction') role = 'assistant';
    else continue;

    const content = extractOpencodeMessageText(type, row?.data ?? row?.content);
    if (!content) continue;
    const createdAt =
      wallMs(row?.time_created ?? row?.created_at) ||
      wallMs(parseJsonValue(row?.data)?.time?.created) ||
      0;
    messages.push({
      role,
      content,
      externalId: String(row?.id || '').trim() || null,
      createdAt,
      turnIndex: messages.length,
    });
  }
  if (!messages.length) return null;

  let title = String(sessionRow?.title || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!title) {
    const firstUser = messages.find((m) => m.role === 'user');
    title = String(firstUser?.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  }
  if (!title) title = `OpenCode ${sessionId.slice(0, 8)}`;

  let createdAt = wallMs(sessionRow?.time_created ?? sessionRow?.created_at);
  let lastActivityAt = wallMs(sessionRow?.time_updated ?? sessionRow?.updated_at) || createdAt;
  for (const m of messages) {
    const t = Number(m.createdAt) || 0;
    if (!t) continue;
    if (!createdAt || t < createdAt) createdAt = t;
    if (t > lastActivityAt) lastActivityAt = t;
  }

  return enrichLocalTranscriptPayload(
    {
      conversation: {
        source: 'agent',
        platform: 'opencode',
        externalId: normalizeOpencodeExternalId(sessionId),
        nativeSessionId: sessionId,
        title,
        sourceUrl: null,
        createdAt: createdAt || undefined,
        lastActivityAt: lastActivityAt || undefined,
        timeSource: createdAt || lastActivityAt ? 'message' : undefined,
        meta: {
          opencodeSessionId: sessionId,
          directory: String(sessionRow?.directory || ''),
          fileName: opts.fileName || '',
        },
      },
      messages,
    },
    {
      sourceKind: 'local_transcript',
      completeness: 'full',
      consistency: 'paired',
      projectIdentity: String(sessionRow?.directory || ''),
      origin: {
        filePath: opts.fileName || '',
        databasePath: opts.fileName || 'opencode.db',
      },
    },
  );
}

export function looksLikeOpencodeDbName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return n === 'opencode.db' || (/\.db$/i.test(n) && /opencode/i.test(n) && !/-wal$/i.test(n) && !/-shm$/i.test(n));
}

export function looksLikeOpencodeWalName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return n === 'opencode.db-wal' || (n.endsWith('.db-wal') && /opencode/i.test(n));
}

export function looksLikeOpencodeShmName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return n === 'opencode.db-shm' || (n.endsWith('.db-shm') && /opencode/i.test(n));
}

/**
 * @param {Array<{ name?: string, size?: number }>} files
 */
export function resolveOpencodeDbBundle(files) {
  const list = Array.isArray(files) ? files : [];
  let main = null;
  let wal = null;
  let shm = null;
  for (const f of list) {
    const name = String(f?.name || '');
    if (looksLikeOpencodeDbName(name)) {
      if (!main || Number(f.size || 0) > Number(main.size || 0)) main = f;
    } else if (looksLikeOpencodeWalName(name)) {
      if (!wal || Number(f.size || 0) > Number(wal.size || 0)) wal = f;
    } else if (looksLikeOpencodeShmName(name)) {
      if (!shm || Number(f.size || 0) > Number(shm.size || 0)) shm = f;
    }
  }
  return { main, wal, shm };
}
