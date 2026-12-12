/**
 * ChatGPT official Data Export → memory payloads.
 * Accepts bare conversations.json or a ZIP that contains it.
 * Walks mapping / current_node like the live outline (active lineage only).
 */
(() => {
  'use strict';

  function str(v, max = 2000) {
    const s = String(v == null ? '' : v).trim();
    return s ? s.slice(0, max) : '';
  }

  function messageText(msg) {
    const content = msg?.content;
    if (content == null) return '';
    if (typeof content === 'string') return content.trim();
    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object') {
            if (typeof part.text === 'string') return part.text;
            if (typeof part === 'string') return part;
          }
          return '';
        })
        .filter(Boolean)
        .join('\n')
        .trim();
    }
    if (typeof content === 'object') {
      if (Array.isArray(content.parts)) {
        return content.parts
          .map((p) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : ''))
          .filter(Boolean)
          .join('\n')
          .trim();
      }
      if (typeof content.text === 'string') return content.text.trim();
      if (typeof content.value === 'string') return content.value.trim();
    }
    return '';
  }

  function roleOf(msg) {
    const r = String(msg?.author?.role || msg?.role || '').toLowerCase();
    if (r === 'user' || r === 'human') return 'user';
    if (r === 'assistant' || r === 'tool' || r === 'system') {
      // Keep assistant prose; skip pure system/tool shells without text later.
      if (r === 'assistant') return 'assistant';
      return '';
    }
    return '';
  }

  function parseTime(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number' && Number.isFinite(v)) {
      if (v > 1e12) return Math.round(v);
      if (v > 1e9) return Math.round(v * 1000);
      return 0;
    }
    const t = Date.parse(String(v));
    return Number.isFinite(t) ? t : 0;
  }

  /**
   * Walk parent chain from current_node → root, reverse to chronological.
   * @returns {object[]} mapping nodes in root→leaf order
   */
  function selectActiveLineage(mapping, currentNode) {
    const map = mapping && typeof mapping === 'object' ? mapping : null;
    if (!map) return [];
    let cur = String(currentNode || '').trim();
    if (!cur) {
      // Fallback: pick a leaf with a message.
      const ids = Object.keys(map);
      cur = ids.find((id) => map[id]?.message) || ids[0] || '';
    }
    const chain = [];
    const seen = new Set();
    while (cur && map[cur] && !seen.has(cur) && seen.size < 20000) {
      seen.add(cur);
      chain.push(map[cur]);
      cur = String(map[cur]?.parent || '').trim();
      if (cur === 'client-created-root' || cur === 'none') break;
    }
    chain.reverse();
    return chain;
  }

  /**
   * One export conversation object → upsert payload (or null).
   */
  function conversationToPayload(row) {
    if (!row || typeof row !== 'object') return null;
    const mapping = row.mapping;
    const lineage = selectActiveLineage(mapping, row.current_node || row.currentNode);
    const messages = [];
    let turn = 0;
    let lastUserExt = '';
    for (const node of lineage) {
      const msg = node?.message;
      if (!msg) continue;
      const role = roleOf(msg);
      const content = messageText(msg);
      if (!role || !content) continue;
      // Skip empty system fluff.
      if (role === 'assistant' && content.length < 1) continue;
      const ext = str(msg.id || node.id, 256);
      /** @type {string[]} */
      const legacyExternalIds = [];
      if (role === 'user' && ext) {
        legacyExternalIds.push(`${ext}:user`);
        lastUserExt = ext;
      } else if (role === 'assistant' && lastUserExt) {
        legacyExternalIds.push(`${lastUserExt}:assistant`);
      }
      const createdAt =
        parseTime(msg.create_time ?? msg.createTime ?? msg.update_time) || undefined;
      messages.push({
        role,
        content,
        externalId: ext || undefined,
        legacyExternalIds,
        turnIndex: turn++,
        createdAt,
        contentSource: 'import',
        contentFormat: /```|^\s{0,3}#{1,3}\s|\*\*|\$\$/.test(content) ? 'markdown' : 'plain',
        contentCompleteness: 'complete',
        complete: true,
        fromImport: true,
      });
    }
    if (!messages.length) return null;
    const externalId = str(
      row.conversation_id || row.conversationId || row.id || messages[0]?.externalId,
      256,
    );
    if (!externalId || externalId.length < 8) return null;
    const title =
      str(row.title, 200) ||
      str(messages.find((m) => m.role === 'user')?.content, 80) ||
      'ChatGPT';
    const createdAt =
      parseTime(row.create_time ?? row.createTime) || messages[0]?.createdAt || undefined;
    const lastActivityAt =
      parseTime(row.update_time ?? row.updateTime) ||
      messages.reduce((max, m) => Math.max(max, Number(m.createdAt) || 0), 0) ||
      createdAt;
    return {
      conversation: {
        // Same source lane as live ChatGPT web so reopen backfill can upgrade
        // the same externalId (P0 pickBetter). Distinguish via sourceKind.
        source: 'web',
        platform: 'chatgpt',
        externalId,
        title,
        sourceUrl: `https://chatgpt.com/c/${externalId}`,
        sourceKind: 'chatgpt_export',
        completeness: 'full',
        createdAt,
        lastActivityAt,
        timeSource: 'import',
        captureIntent: 'chatgpt_export',
      },
      messages,
    };
  }

  /** Resume marker for one exported conversation, including edits to existing turns. */
  function conversationImportRevision(payload) {
    let hash = 2166136261;
    const feed = (value) => {
      const text = String(value ?? '');
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      hash ^= 0;
      hash = Math.imul(hash, 16777619);
    };
    for (const msg of payload?.messages || []) {
      feed(msg.externalId);
      feed(msg.role);
      feed(msg.content);
    }
    return `v2:${(hash >>> 0).toString(16)}:${payload?.messages?.length || 0}`;
  }

  function parseConversationsJson(text) {
    const raw = String(text || '').trim();
    if (!raw) return { payloads: [], error: 'empty' };
    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      return { payloads: [], error: 'json_parse', detail: String(err?.message || err) };
    }
    const list = Array.isArray(data)
      ? data
      : Array.isArray(data?.conversations)
        ? data.conversations
        : data?.mapping
          ? [data]
          : [];
    /** @type {object[]} */
    const payloads = [];
    let skipped = 0;
    for (const row of list) {
      const p = conversationToPayload(row);
      if (p) payloads.push(p);
      else skipped += 1;
    }
    return { payloads, skipped, total: list.length };
  }

  function looksLikeConversationsJson(text) {
    const head = String(text || '').slice(0, 8000);
    if (!head) return false;
    if (/"mapping"\s*:\s*\{/.test(head) && /"current_node"\s*:/.test(head)) return true;
    if (/"conversation_id"\s*:/.test(head) && /"mapping"\s*:/.test(head)) return true;
    return false;
  }

  /**
   * Minimal ZIP reader: locate conversations.json (stored or deflate).
   * @param {ArrayBuffer} buf
   */
  async function extractConversationsFromZip(buf) {
    const u8 = new Uint8Array(buf);
    const view = new DataView(buf);
    // Find End of Central Directory
    let eocd = -1;
    for (let i = u8.length - 22; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw Error('zip_eocd');
    const cdOffset = view.getUint32(eocd + 16, true);
    const cdCount = view.getUint16(eocd + 10, true);
    let pos = cdOffset;
    for (let n = 0; n < cdCount && pos + 46 <= u8.length; n++) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      const method = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOff = view.getUint32(pos + 42, true);
      const nameBytes = u8.subarray(pos + 46, pos + 46 + nameLen);
      const name = new TextDecoder().decode(nameBytes).replace(/\\/g, '/');
      pos += 46 + nameLen + extraLen + commentLen;
      if (!/conversations\.json$/i.test(name)) continue;
      if (view.getUint32(localOff, true) !== 0x04034b50) throw Error('zip_local');
      const localNameLen = view.getUint16(localOff + 26, true);
      const localExtra = view.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + localNameLen + localExtra;
      const slice = u8.subarray(dataStart, dataStart + compSize);
      if (method === 0) {
        return new TextDecoder().decode(slice);
      }
      if (method === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([slice]).stream().pipeThrough(ds);
        const out = await new Response(stream).arrayBuffer();
        return new TextDecoder().decode(out);
      }
      throw Error('zip_method');
    }
    throw Error('zip_missing_conversations');
  }

  /**
   * @param {Array<{ name?: string, text?: string, buffer?: ArrayBuffer }>} files
   */
  function buildChatgptImportPayloads(files) {
    const list = Array.isArray(files) ? files : [];
    /** @type {object[]} */
    const payloads = [];
    let skipped = 0;
    let filesUsed = 0;
    for (const file of list) {
      const text = String(file?.text || '');
      if (!text) continue;
      const parsed = parseConversationsJson(text);
      if (parsed.error) continue;
      filesUsed += 1;
      skipped += parsed.skipped || 0;
      for (const p of parsed.payloads || []) payloads.push(p);
    }
    return {
      payloads,
      stats: {
        sessions: payloads.length,
        skipped,
        filesUsed,
        scannedFiles: list.length,
      },
    };
  }

  const api = {
    messageText,
    selectActiveLineage,
    conversationToPayload,
    conversationImportRevision,
    parseConversationsJson,
    looksLikeConversationsJson,
    extractConversationsFromZip,
    buildChatgptImportPayloads,
  };

  if (typeof globalThis !== 'undefined') {
    globalThis.LookonChatgptImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
