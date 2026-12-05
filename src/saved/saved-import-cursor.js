/**
 * Cursor Agent ~/.cursor/projects/<slug>/agent-transcripts/<id>/<id>.jsonl parser.
 * L1: user/assistant text parts only (skip tool_use / turn_ended).
 */
(() => {
  function asBlockText(blocks) {
    if (typeof blocks === 'string') return blocks;
    if (!Array.isArray(blocks)) return '';
    return blocks
      .map((part) => {
        if (!part || typeof part !== 'object') return typeof part === 'string' ? part : '';
        const t = String(part.type || '').toLowerCase();
        if (t === 'text') return typeof part.text === 'string' ? part.text : '';
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }

  function stripInjectedUserContext(raw) {
    let s = String(raw || '');
    if (!s) return '';
    const query =
      s.match(/<user_query>\s*([\s\S]*?)\s*<\/user_query>/i) ||
      s.match(/<user_query>\s*([\s\S]*)$/i);
    if (query && String(query[1] || '').trim()) return String(query[1]).trim();
    s = s.replace(/<timestamp>[\s\S]*?<\/timestamp>\s*/gi, '').trim();
    return s;
  }

  /** Parse `<timestamp>Monday, Nov 30, 2026, 4:50 PM (UTC+8)</timestamp>` → ms. */
  function extractTimestampMs(raw) {
    const m = String(raw || '').match(/<timestamp>\s*([\s\S]*?)\s*<\/timestamp>/i);
    if (!m) return 0;
    let s = String(m[1] || '').trim();
    if (!s) return 0;
    // Date.parse is happier with GMT±N than (UTC±N).
    s = s.replace(/\s*\(UTC([+-]\d+(?::\d+)?)\)\s*$/i, ' GMT$1');
    const t = Date.parse(s);
    return Number.isFinite(t) && t > 0 ? t : 0;
  }

  function isNoiseUserContent(content) {
    const s = String(content || '').trim();
    if (!s) return true;
    if (/^<system-reminder[\s>]/i.test(s) && !/<user_query>/i.test(s)) return true;
    return false;
  }

  function extractMessage(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const topType = String(obj.type || '').toLowerCase();
    if (topType === 'turn_ended' || topType === 'tool_result') return null;
    const role = String(obj.role || '').toLowerCase();
    if (role !== 'user' && role !== 'assistant') return null;
    const msg = obj.message && typeof obj.message === 'object' ? obj.message : obj;
    let content = asBlockText(msg.content);
    // Capture wall-clock before strip removes the tag.
    const timestamp = extractTimestampMs(content);
    if (role === 'user') content = stripInjectedUserContext(content);
    content = String(content || '').trim();
    if (!content) return null;
    if (role === 'user' && isNoiseUserContent(content)) return null;
    return { role, content, externalId: null, timestamp };
  }

  function simpleHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function sessionIdFromFileName(fileName) {
    const s = String(fileName || '').replace(/\\/g, '/');
    const m = s.match(
      /agent-transcripts\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\//i,
    );
    if (m) return m[1];
    const base = s.replace(/^.*\//, '').replace(/\.jsonl$/i, '');
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(base)) return base;
    return '';
  }

  function pickSessionTitle(messages, fileHint) {
    const user = (messages || []).find((m) => m.role === 'user' && !isNoiseUserContent(m.content));
    const raw = String(user?.content || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (raw) return raw.slice(0, 80);
    const asst = (messages || []).find((m) => m.role === 'assistant' && String(m.content || '').trim());
    if (asst) return String(asst.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    return fileHint || 'Cursor session';
  }

  function parseCursorJsonl(text, opts = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const messages = [];
    let skippedLines = 0;
    let errorLines = 0;
    let scannedLines = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      scannedLines += 1;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        errorLines += 1;
        continue;
      }
      const msg = extractMessage(obj);
      if (!msg) {
        skippedLines += 1;
        continue;
      }
      messages.push({
        role: msg.role,
        content: msg.content,
        externalId: msg.externalId,
        createdAt: msg.timestamp || undefined,
        turnIndex: messages.length,
      });
    }

    const fileHint = String(opts.fileName || '')
      .replace(/^.*[\\/]/, '')
      .replace(/\.jsonl$/i, '');
    let sessionId =
      String(opts.sessionId || '').trim() ||
      sessionIdFromFileName(opts.fileName || '') ||
      null;
    if (!sessionId && /^[0-9a-f-]{16,}$/i.test(fileHint)) sessionId = fileHint;
    if (!sessionId && messages.length) {
      const firstUser = messages.find((m) => m.role === 'user' && String(m.content || '').trim());
      const seed = String(firstUser?.content || messages[0]?.content || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);
      sessionId = seed ? `derived:${simpleHash(seed)}` : '';
    }

    return {
      sessionId,
      title: pickSessionTitle(messages, fileHint),
      messages,
      skippedLines,
      errorLines,
      scannedLines,
    };
  }

  function buildCursorImportPayloads(files) {
    const list = Array.isArray(files) ? files : [];
    const stats = {
      files: list.length,
      sessions: 0,
      skippedLines: 0,
      errorLines: 0,
      scannedLines: 0,
    };
    const payloads = [];
    for (const file of list) {
      const parsed = parseCursorJsonl(file.text || '', {
        fileName: file.name || '',
        sessionId: file.sessionId || '',
      });
      stats.skippedLines += parsed.skippedLines;
      stats.errorLines += parsed.errorLines;
      stats.scannedLines += parsed.scannedLines;
      if (!parsed.sessionId || !parsed.messages.length) continue;
      stats.sessions += 1;
      let createdAt = 0;
      let lastActivityAt = 0;
      for (const m of parsed.messages) {
        const t = Number(m.createdAt) || 0;
        if (!t) continue;
        if (!createdAt || t < createdAt) createdAt = t;
        if (t > lastActivityAt) lastActivityAt = t;
      }
      payloads.push({
        conversation: {
          source: 'agent',
          platform: 'cursor',
          externalId: parsed.sessionId,
          title: parsed.title,
          sourceUrl: null,
          createdAt: createdAt || undefined,
          lastActivityAt: lastActivityAt || undefined,
          timeSource: createdAt || lastActivityAt ? 'message' : undefined,
        },
        messages: parsed.messages.map((m) => ({
          role: m.role,
          content: m.content,
          externalId: m.externalId,
          turnIndex: m.turnIndex,
          createdAt: m.createdAt || undefined,
        })),
      });
    }
    return { payloads, stats };
  }

  function looksLikeCursorJsonl(text, fileName = '') {
    const name = String(fileName || '').replace(/\\/g, '/');
    if (/agent-transcripts/i.test(name)) return true;
    const head = String(text || '').slice(0, 4000);
    if (!head) return false;
    if (/"role"\s*:\s*"user"/.test(head) && /"message"\s*:\s*\{/.test(head) && /"type"\s*:\s*"text"/.test(head)) {
      // Claude nested message also has text — require Cursor-ish absence of sessionId/isSidechain
      if (/"isSidechain"\s*:/.test(head)) return false;
      if (/"type"\s*:\s*"user"/.test(head) && /"sessionId"\s*:/.test(head)) return false;
      if (/"type"\s*:\s*"turn_ended"/.test(head)) return true;
      if (/<user_query>/i.test(head) && /<timestamp>/i.test(head)) return true;
      return /agent-transcripts/i.test(name);
    }
    return false;
  }

  function looksLikeCursorDbName(name) {
    const n = String(name || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    // Exact main DB only — not -wal / -shm.
    return n === 'state.vscdb' || (/\.vscdb$/i.test(n) && !/-wal$/i.test(n) && !/-shm$/i.test(n));
  }
  function looksLikeCursorWalName(name) {
    const n = String(name || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    return n === 'state.vscdb-wal' || n.endsWith('.vscdb-wal') || n.endsWith('-wal');
  }
  function looksLikeCursorShmName(name) {
    const n = String(name || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    return n === 'state.vscdb-shm' || n.endsWith('.vscdb-shm') || n.endsWith('-shm');
  }
  function resolveCursorDbBundle(files) {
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

  const api = {
    parseCursorJsonl,
    buildCursorImportPayloads,
    extractMessage,
    extractTimestampMs,
    pickSessionTitle,
    isNoiseUserContent,
    looksLikeCursorJsonl,
    sessionIdFromFileName,
    simpleHash,
    looksLikeCursorDbName,
    looksLikeCursorWalName,
    looksLikeCursorShmName,
    resolveCursorDbBundle,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonCursorImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
