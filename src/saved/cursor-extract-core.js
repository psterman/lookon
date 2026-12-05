/**
 * Pure Cursor state.vscdb extract helpers (no wa-sqlite).
 * Privacy: only composerData:* and bubbleId:*:* keys are considered chat data.
 */

import { enrichLocalTranscriptPayload } from './sync-payload.js';

export const CURSOR_DB_MAIN_NAME = 'state.vscdb';

/** @param {string} composerId */
export function composerDataKey(composerId) {
  return `composerData:${String(composerId || '').trim()}`;
}

/** @param {string} composerId @param {string} bubbleId */
export function bubbleKvKey(composerId, bubbleId) {
  return `bubbleId:${String(composerId || '').trim()}:${String(bubbleId || '').trim()}`;
}

/**
 * Whitelist chat-related cursorDiskKV keys only.
 * Never match cursorAuth/*, MCP secrets, or arbitrary ItemTable keys.
 * @param {string} key
 */
export function isAllowedCursorKvKey(key) {
  const k = String(key || '');
  if (/^composerData:[^:]+$/.test(k)) return true;
  if (/^bubbleId:[^:]+:[^:]+$/.test(k)) return true;
  return false;
}

/** @param {unknown} raw */
export function decodeKvValue(raw) {
  if (raw == null) return '';
  if (typeof raw === 'string') return raw;
  if (raw instanceof ArrayBuffer) {
    return new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(raw));
  }
  if (ArrayBuffer.isView(raw)) {
    return new TextDecoder('utf-8', { fatal: false }).decode(raw);
  }
  return String(raw);
}

/** @param {unknown} raw */
export function parseJsonValue(raw) {
  const text = decodeKvValue(raw).trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * @param {unknown} composerDataJson
 * @returns {{ bubbleIds: string[], title: string, headers: object[] }}
 */
export function parseComposerData(composerDataJson) {
  const obj =
    typeof composerDataJson === 'string' || ArrayBuffer.isView(composerDataJson)
      ? parseJsonValue(composerDataJson)
      : composerDataJson;
  if (!obj || typeof obj !== 'object') {
    return { bubbleIds: [], title: '', headers: [] };
  }
  const headers = Array.isArray(obj.fullConversationHeadersOnly)
    ? obj.fullConversationHeadersOnly
    : [];
  const bubbleIds = [];
  for (const h of headers) {
    const id = String(h?.bubbleId || '').trim();
    if (id) bubbleIds.push(id);
  }
  const title = String(obj.name || obj.title || obj.text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return { bubbleIds, title, headers };
}

/**
 * @param {unknown} bubbleJson
 * @param {{ typeHint?: number, createdAtHint?: string|number }} [meta]
 * @returns {{ role: 'user'|'assistant', content: string, externalId: string|null, createdAt: number }|null}
 */
export function parseBubbleValue(bubbleJson, meta = {}) {
  const obj =
    typeof bubbleJson === 'string' || ArrayBuffer.isView(bubbleJson)
      ? parseJsonValue(bubbleJson)
      : bubbleJson;
  if (!obj || typeof obj !== 'object') return null;

  const typeNum = Number(obj.type ?? meta.typeHint);
  let role = '';
  if (typeNum === 1) role = 'user';
  else if (typeNum === 2) role = 'assistant';
  else {
    const r = String(obj.role || '').toLowerCase();
    if (r === 'user' || r === 'human') role = 'user';
    else if (r === 'assistant' || r === 'ai') role = 'assistant';
  }
  if (!role) return null;

  let content = '';
  if (typeof obj.text === 'string') content = obj.text;
  else if (typeof obj.richText === 'string' && obj.richText && !content) {
    // Prefer plain text; richText is Lexical JSON — skip unless text empty.
    content = '';
  }
  content = String(content || '').trim();
  if (!content) return null;

  const createdAt = wallMs(obj.createdAt ?? meta.createdAtHint ?? obj.timestamp);
  const externalId = String(obj.bubbleId || obj.serverBubbleId || '').trim() || null;
  return { role, content, externalId, createdAt };
}

/** @param {unknown} v */
export function wallMs(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    // Cursor sometimes stores ms already; treat <1e12 as seconds.
    return v >= 1e12 ? Math.round(v) : Math.round(v * 1000);
  }
  const s = String(v).trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    if (n > 0) return n >= 1e12 ? Math.round(n) : Math.round(n * 1000);
  }
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 0 ? t : 0;
}

/**
 * Build one LookOn memory upsert payload from a composer + ordered bubbles.
 * @param {{
 *   composerId: string,
 *   title?: string,
 *   createdAt?: number,
 *   lastUpdatedAt?: number,
 *   messages: Array<{ role: string, content: string, externalId?: string|null, createdAt?: number }>,
 * }} session
 */
export function payloadFromComposerSession(session) {
  const composerId = String(session?.composerId || '').trim();
  const messages = [];
  for (const m of session?.messages || []) {
    const role = String(m.role || '').toLowerCase();
    const content = String(m.content || '').trim();
    if ((role !== 'user' && role !== 'assistant') || !content) continue;
    messages.push({
      role,
      content,
      externalId: m.externalId || null,
      createdAt: Number(m.createdAt) || undefined,
      turnIndex: messages.length,
    });
  }
  if (!composerId || !messages.length) return null;

  let title = String(session.title || '')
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
  if (!title) title = 'Cursor session';

  let createdAt = Number(session.createdAt) || 0;
  let lastActivityAt = Number(session.lastUpdatedAt) || 0;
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
        platform: 'cursor',
        externalId: composerId,
        nativeSessionId: composerId,
        title,
        sourceUrl: null,
        createdAt: createdAt || undefined,
        lastActivityAt: lastActivityAt || undefined,
        timeSource: createdAt || lastActivityAt ? 'message' : undefined,
      },
      messages,
    },
    {
      sourceKind: 'local_transcript',
      completeness: 'full',
      consistency: 'paired',
    },
  );
}

export function looksLikeCursorDbName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return n === 'state.vscdb' || (/\.vscdb$/i.test(n) && !/-wal$/i.test(n) && !/-shm$/i.test(n));
}

export function looksLikeCursorWalName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return n === 'state.vscdb-wal' || n.endsWith('.vscdb-wal') || n.endsWith('-wal');
}

export function looksLikeCursorShmName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return n === 'state.vscdb-shm' || n.endsWith('.vscdb-shm') || n.endsWith('-shm');
}

/**
 * Group FileList-like entries into { main, wal, shm }.
 * @param {Array<{ name?: string, size?: number }>} files
 */
export function resolveCursorDbBundle(files) {
  const list = Array.isArray(files) ? files : [];
  let main = null;
  let wal = null;
  let shm = null;
  for (const f of list) {
    const name = String(f?.name || '');
    if (looksLikeCursorDbName(name)) {
      if (!main || Number(f.size || 0) > Number(main.size || 0)) main = f;
    } else if (looksLikeCursorWalName(name)) {
      if (!wal || Number(f.size || 0) > Number(wal.size || 0)) wal = f;
    } else if (looksLikeCursorShmName(name)) {
      if (!shm || Number(f.size || 0) > Number(shm.size || 0)) shm = f;
    }
  }
  return { main, wal, shm };
}
