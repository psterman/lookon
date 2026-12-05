/**
 * Pure Orca agent-session-journal extract helpers (no wa-sqlite).
 *
 * Current Orca (user_version≥4 / schemaVersion≥2): chat lives in journal_outcomes
 * CRDT patches under field `items`. journal_rows kind=outcomes is only a pointer.
 * Older flat journal_rows (message/command/system) still supported as fallback.
 */

import { enrichLocalTranscriptPayload } from './sync-payload.js';
import { normalizeOrcaExternalId } from './session-identity.js';

export const ORCA_DB_MAIN_NAME = 'agent-session-journal.db';
/** record_json.schemaVersion and PRAGMA user_version values we fully parse. */
export const ORCA_KNOWN_SCHEMA_VERSIONS = Object.freeze([1, 2]);
export const ORCA_KNOWN_USER_VERSIONS = Object.freeze([0, 1, 2, 3, 4]);
export const ORCA_PARSER_VERSION = 'orca-journal-2';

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
  return n < 1e12 ? Math.round(n * 1000) : Math.round(n);
}

/** @param {unknown} v @param {number} [fallback] */
function asNumber(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * @param {unknown} blocks
 * @param {{ conservative?: boolean }} [opts]
 */
export function extractTextFromBlocks(blocks, opts = {}) {
  if (!Array.isArray(blocks)) return '';
  const parts = [];
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue;
    const type = String(block.type || block.kind || '').toLowerCase();
    if (type === 'text' || type === 'output_text' || type === 'input_text') {
      const s = String(block.text || block.content || block.value || '').trim();
      if (s) parts.push(s);
      continue;
    }
    if (opts.conservative) {
      const s = String(block.text || block.content || '').trim();
      if (s) parts.push(s);
      continue;
    }
    if (type === 'tool-call' || type === 'tool_call' || type === 'toolcall') {
      const name = block.name || block.toolName || block.tool || 'tool';
      const args = block.arguments ?? block.args ?? block.input;
      const argText =
        typeof args === 'string' ? args : args != null ? JSON.stringify(args) : '';
      parts.push(`[tool-call:${name}] ${argText}`.trim());
      continue;
    }
    if (type === 'tool-result' || type === 'tool_result' || type === 'toolresult') {
      const name = block.name || block.toolName || block.tool || 'tool';
      const out = block.output ?? block.result ?? block.content ?? block.text;
      const outText =
        typeof out === 'string' ? out : out != null ? JSON.stringify(out) : '';
      parts.push(`[tool-result:${name}] ${outText}`.trim());
      continue;
    }
    const s = String(block.text || '').trim();
    if (s) parts.push(s);
  }
  return parts.join('\n\n').trim();
}

/**
 * @param {object} payload
 * @param {{ conservative?: boolean }} [opts]
 */
export function extractOrcaRowText(payload, opts = {}) {
  const body = payload?.body ?? payload?.item ?? payload;
  const blocks = body?.blocks || body?.content || payload?.blocks || [];
  const fromBlocks = extractTextFromBlocks(blocks, opts);
  if (fromBlocks) return fromBlocks;
  const direct = String(
    body?.text || payload?.text || body?.command || body?.summary || '',
  ).trim();
  if (direct) return direct;
  if (opts.conservative && body && typeof body === 'object') {
    try {
      const s = JSON.stringify(body);
      if (s && s !== '{}' && s !== 'null') return s.slice(0, 4000);
    } catch {
      /* ignore */
    }
  }
  return '';
}

/**
 * Rebuild the `items` map from journal_outcomes patches (ordered by seq, ordinal).
 * @param {Array<{ seq?: number, field?: string, entry_key?: unknown, ordinal?: string, value_json?: unknown, deleted?: number|boolean }>} patches
 * @returns {object[]} final item objects
 */
export function reconstructItemsFromOutcomePatches(patches) {
  /** @type {Map<string, object>} */
  const items = new Map();
  const ordered = [...(patches || [])].sort((a, b) => {
    const ds = asNumber(a.seq) - asNumber(b.seq);
    if (ds) return ds;
    return String(a.ordinal || '').localeCompare(String(b.ordinal || ''));
  });

  for (const patch of ordered) {
    if (String(patch.field || '') !== 'items') continue;
    let key = parseJsonValue(patch.entry_key);
    if (key == null) key = patch.entry_key;
    const itemKey = String(key || '').trim();
    if (!itemKey) continue;

    if (patch.deleted) {
      items.delete(itemKey);
      continue;
    }

    let value = parseJsonValue(patch.value_json);
    // Some map entries are stored as [key, value] tuples.
    if (Array.isArray(value) && value.length >= 2 && typeof value[1] === 'object') {
      value = value[1];
    }
    if (!value || typeof value !== 'object') continue;
    items.set(itemKey, value);
  }

  return [...items.values()];
}

/**
 * Collapse flat journal rows for one epoch (legacy path).
 * @param {Array<{ seq?: number, row_json?: unknown, ts?: unknown }>} rows
 */
export function applyRevisionOverwrite(rows) {
  const ordered = [...(rows || [])].sort((a, b) => asNumber(a.seq) - asNumber(b.seq));
  /** @type {Map<string, { row: object, payload: object, revision: number, seq: number }>} */
  const byItem = new Map();
  /** @type {Array<{ row: object, payload: object, seq: number }>} */
  const passthrough = [];

  for (const row of ordered) {
    const payload = parseJsonValue(row.row_json) || {};
    const kind = String(payload.kind || payload.type || payload.event || '').toLowerCase();

    // Pointer / CRDT checkpoint rows are not chat content.
    if (kind === 'outcomes' || kind === 'outcome') continue;

    if (kind === 'reset' || kind === 'session_reset' || payload.reset === true) {
      byItem.clear();
      passthrough.length = 0;
      continue;
    }

    const itemId = String(
      payload.itemId || payload.item_id || payload?.item?.id || payload.id || '',
    ).trim();

    if (kind === 'removal' || kind === 'remove' || payload.removed === true) {
      if (itemId) byItem.delete(itemId);
      continue;
    }

    if (!itemId) {
      passthrough.push({ row, payload, seq: asNumber(row.seq) });
      continue;
    }

    const revision = asNumber(payload.revision ?? payload?.item?.revision ?? payload.rev, 0);
    const prev = byItem.get(itemId);
    if (!prev || revision >= prev.revision) {
      byItem.set(itemId, { row, payload, revision, seq: asNumber(row.seq) });
    }
  }

  return [...passthrough, ...byItem.values()].sort((a, b) => a.seq - b.seq);
}

/** @param {unknown} raw */
function normalizeRole(raw) {
  const r = String(raw || '').toLowerCase();
  if (r === 'user' || r === 'human') return 'user';
  if (r === 'assistant' || r === 'ai' || r === 'model' || r === 'agent' || r === 'bot') {
    return 'assistant';
  }
  if (r === 'system') return 'system';
  if (r === 'tool') return 'tool';
  return '';
}

/**
 * @param {object} payload — item or flat row payload
 * @param {object} [rowMeta]
 * @param {{ conservative?: boolean }} [opts]
 */
export function messagesFromOrcaRow(payload, rowMeta = {}, opts = {}) {
  const body = payload?.body ?? payload?.item ?? payload;
  const kind = String(
    body?.kind ?? payload?.kind ?? payload?.type ?? body?.type ?? 'message',
  ).toLowerCase();
  const ts =
    wallMs(rowMeta?.ts) ||
    wallMs(payload?.observedAt) ||
    wallMs(payload?.ts) ||
    wallMs(payload?.createdAt) ||
    wallMs(body?.createdAt) ||
    0;
  const externalId = String(payload?.itemId || body?.id || rowMeta?.seq || '').trim() || null;

  // Non-chat structural items
  if (kind === 'turn' || kind === 'outcomes' || kind === 'outcome') {
    return { truncated: false, messages: [] };
  }

  if (
    kind === 'journal_bound_exceeded' ||
    payload?.event === 'journal_bound_exceeded' ||
    body?.event === 'journal_bound_exceeded'
  ) {
    return {
      truncated: true,
      messages: [
        {
          role: 'assistant',
          content: extractOrcaRowText(payload, opts) || 'journal_bound_exceeded',
          externalId,
          createdAt: ts,
        },
      ],
    };
  }

  if (kind === 'status') {
    const content = extractOrcaRowText(payload, opts) || String(body?.text || '').trim();
    if (!content) return { truncated: false, messages: [] };
    return {
      truncated: false,
      messages: [{ role: 'assistant', content, externalId, createdAt: ts }],
    };
  }

  if (kind === 'system') {
    const content = extractOrcaRowText(payload, opts);
    if (!content) return { truncated: false, messages: [] };
    return {
      truncated: false,
      messages: [{ role: 'assistant', content, externalId, createdAt: ts }],
    };
  }

  if (kind === 'command') {
    const content = extractOrcaRowText(payload, opts);
    if (!content) return { truncated: false, messages: [] };
    return {
      truncated: false,
      messages: [{ role: 'user', content, externalId, createdAt: ts }],
    };
  }

  let role = normalizeRole(body?.role || payload?.role || body?.author || kind);
  if (!role) {
    if (kind === 'user' || kind === 'human') role = 'user';
    else if (kind === 'assistant' || kind === 'ai' || kind === 'agent' || kind === 'message') {
      role = kind === 'message' ? '' : 'assistant';
    } else role = 'assistant';
  }
  if (!role && kind === 'message') {
    role = normalizeRole(body?.role) || 'assistant';
  }
  if (role === 'system' || role === 'tool') role = 'assistant';
  if (!role) role = 'assistant';

  const content = extractOrcaRowText(payload, opts);
  if (!content) return { truncated: false, messages: [] };
  return {
    truncated: false,
    messages: [{ role, content, externalId, createdAt: ts }],
  };
}

/**
 * @param {string} sessionId
 * @param {unknown} recordJson
 */
export function parseOrcaSessionRecord(sessionId, recordJson) {
  const record = parseJsonValue(recordJson) || {};
  const location = record.location && typeof record.location === 'object' ? record.location : {};
  const title =
    String(record.title || record.name || '').trim() ||
    String(sessionId || '')
      .replace(/^codex_/, 'codex ')
      .replace(/_/g, ' ')
      .slice(0, 48);
  return {
    sessionId: String(sessionId || record.sessionId || '').trim(),
    title,
    cwd: String(
      record.cwd ||
        record.workingDirectory ||
        location.cwd ||
        location.workspaceId ||
        '',
    ).trim(),
    workspaceId: String(record.workspaceId || location.workspaceId || '').trim(),
    createdAt: wallMs(record.createdAt || record.created_at),
    updatedAt: wallMs(record.updatedAt || record.updated_at),
    schemaVersion: record.schemaVersion ?? record.schema_version ?? null,
    provider: record.providerHandle || record.provider || null,
    raw: record,
  };
}

/**
 * @param {object[]} items — reconstructed outcome items
 */
export function messagesFromOrcaItems(items, opts = {}) {
  /** @type {{ role: string, content: string, externalId: string|null, createdAt: number, turnIndex?: number }[]} */
  const messages = [];
  let truncated = false;
  const list = [...(items || [])].sort((a, b) => {
    const sa = asNumber(a?.sequence ?? a?.seq);
    const sb = asNumber(b?.sequence ?? b?.seq);
    if (sa !== sb) return sa - sb;
    return wallMs(a?.observedAt) - wallMs(b?.observedAt);
  });

  // itemId revision: keep highest revision when duplicates remain
  /** @type {Map<string, object>} */
  const byId = new Map();
  const noId = [];
  for (const item of list) {
    const id = String(item?.itemId || '').trim();
    if (!id) {
      noId.push(item);
      continue;
    }
    const rev = asNumber(item?.revision, 0);
    const prev = byId.get(id);
    if (!prev || rev >= asNumber(prev.revision, 0)) byId.set(id, item);
  }
  const finalItems = [...noId, ...byId.values()].sort((a, b) => {
    const sa = asNumber(a?.sequence ?? a?.seq);
    const sb = asNumber(b?.sequence ?? b?.seq);
    return sa - sb;
  });

  for (const item of finalItems) {
    const mapped = messagesFromOrcaRow(item, {
      seq: item?.sequence ?? item?.seq,
      ts: item?.observedAt,
    }, opts);
    if (mapped.truncated) truncated = true;
    for (const m of mapped.messages) {
      messages.push({ ...m, turnIndex: messages.length });
    }
  }
  return { messages, truncated };
}

/**
 * @param {object} sessionMeta
 * @param {Array|{ items?: object[], journalRows?: object[], outcomePatches?: object[] }} input
 * @param {{ fileName?: string, userVersion?: number|null, consistency?: string }} [opts]
 */
export function payloadFromOrcaSession(sessionMeta, input = [], opts = {}) {
  const sessionId = String(sessionMeta?.sessionId || '').trim();
  if (!sessionId) return null;

  const bag =
    input && !Array.isArray(input) && typeof input === 'object'
      ? input
      : { journalRows: input };

  const schemaVersion = sessionMeta.schemaVersion;
  const schemaNum = schemaVersion == null || schemaVersion === '' ? 1 : Number(schemaVersion);
  const userVersion = opts.userVersion;
  const conservative =
    (schemaVersion != null &&
      schemaVersion !== '' &&
      Number.isFinite(schemaNum) &&
      !ORCA_KNOWN_SCHEMA_VERSIONS.includes(schemaNum)) ||
    (userVersion != null &&
      Number.isFinite(Number(userVersion)) &&
      !ORCA_KNOWN_USER_VERSIONS.includes(Number(userVersion)));

  let messages = [];
  let truncated = false;

  let items = Array.isArray(bag.items) ? bag.items : null;
  if (!items && Array.isArray(bag.outcomePatches) && bag.outcomePatches.length) {
    items = reconstructItemsFromOutcomePatches(bag.outcomePatches);
  }

  if (items && items.length) {
    const mapped = messagesFromOrcaItems(items, { conservative });
    messages = mapped.messages;
    truncated = mapped.truncated;
  } else {
    // Legacy flat journal_rows path (epoch may be number or UUID string).
    const journalRows = Array.isArray(bag.journalRows) ? bag.journalRows : [];
    /** @type {Map<string, object[]>} */
    const byEpoch = new Map();
    for (const row of journalRows) {
      const epoch = String(row.epoch ?? 0);
      if (!byEpoch.has(epoch)) byEpoch.set(epoch, []);
      byEpoch.get(epoch).push(row);
    }
    const epochs = [...byEpoch.keys()].sort((a, b) => {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      return a.localeCompare(b);
    });
    for (const epoch of epochs) {
      const collapsed = applyRevisionOverwrite(byEpoch.get(epoch) || []);
      for (const entry of collapsed) {
        const mapped = messagesFromOrcaRow(entry.payload, entry.row, { conservative });
        if (mapped.truncated) truncated = true;
        for (const m of mapped.messages) {
          messages.push({ ...m, turnIndex: messages.length });
        }
      }
    }
  }

  if (!messages.length) return null;

  let title = String(sessionMeta.title || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!title || /^codex /i.test(title) || title === sessionId) {
    const firstUser = messages.find((m) => m.role === 'user');
    const fromUser = String(firstUser?.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (fromUser) title = fromUser;
  }
  if (!title) title = `Orca ${sessionId.slice(0, 8)}`;

  let createdAt = Number(sessionMeta.createdAt) || 0;
  let lastActivityAt = Number(sessionMeta.updatedAt) || createdAt;
  for (const m of messages) {
    const t = Number(m.createdAt) || 0;
    if (!t) continue;
    if (!createdAt || t < createdAt) createdAt = t;
    if (t > lastActivityAt) lastActivityAt = t;
  }

  const completeness = truncated
    ? 'partial'
    : conservative
      ? 'partial'
      : opts.consistency === 'paired'
        ? 'full'
        : undefined;

  return enrichLocalTranscriptPayload(
    {
      conversation: {
        source: 'agent',
        platform: 'orca',
        externalId: normalizeOrcaExternalId(sessionId),
        nativeSessionId: sessionId,
        title,
        sourceUrl: null,
        createdAt: createdAt || undefined,
        lastActivityAt: lastActivityAt || undefined,
        timeSource: createdAt || lastActivityAt ? 'message' : undefined,
        meta: {
          orcaSessionId: sessionId,
          cwd: sessionMeta.cwd || '',
          workspaceId: sessionMeta.workspaceId || '',
          schemaVersion: sessionMeta.schemaVersion,
          provider: sessionMeta.provider || null,
          truncated: truncated || undefined,
          degradedSchema: conservative || undefined,
          fileName: opts.fileName || '',
        },
      },
      messages,
    },
    {
      sourceKind: 'local_transcript',
      completeness,
      consistency: opts.consistency || 'main-only',
      projectIdentity: sessionMeta.cwd || sessionMeta.workspaceId || '',
      parserVersion: ORCA_PARSER_VERSION,
      origin: {
        filePath: opts.fileName || '',
        databasePath: opts.fileName || ORCA_DB_MAIN_NAME,
      },
    },
  );
}

export function looksLikeOrcaDbName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  if (/-wal$/i.test(n) || /-shm$/i.test(n)) return false;
  return (
    n === 'agent-session-journal.db' ||
    n === 'agent-session-journal' ||
    (/\.db$/i.test(n) && /agent-session-journal/i.test(n)) ||
    (/\.db$/i.test(n) && /^orca/i.test(n) && /journal/i.test(n))
  );
}

export function looksLikeOrcaWalName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return (
    n === 'agent-session-journal.db-wal' ||
    (n.endsWith('.db-wal') && /agent-session-journal/i.test(n))
  );
}

export function looksLikeOrcaShmName(name) {
  const n = String(name || '')
    .replace(/\\/g, '/')
    .replace(/^.*\//, '')
    .toLowerCase();
  return (
    n === 'agent-session-journal.db-shm' ||
    (n.endsWith('.db-shm') && /agent-session-journal/i.test(n))
  );
}

/**
 * @param {Array<{ name?: string, size?: number }>} files
 */
export function resolveOrcaDbBundle(files) {
  const list = Array.isArray(files) ? files : [];
  let main = null;
  let wal = null;
  let shm = null;
  for (const f of list) {
    const name = String(f?.name || '');
    if (looksLikeOrcaDbName(name)) {
      if (!main || Number(f.size || 0) > Number(main.size || 0)) main = f;
    } else if (looksLikeOrcaWalName(name)) {
      if (!wal || Number(f.size || 0) > Number(wal.size || 0)) wal = f;
    } else if (looksLikeOrcaShmName(name)) {
      if (!shm || Number(f.size || 0) > Number(shm.size || 0)) shm = f;
    }
  }
  return { main, wal, shm };
}
