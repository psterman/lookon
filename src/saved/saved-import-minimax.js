/**
 * MiniMax Code (~/.minimax/v2/sessions/.../messages.jsonl) parser.
 * L1: user/assistant prose; skip tools, thinking, compaction noise.
 */
(() => {
  function joinTextBlocks(content) {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content
      .map((part) => {
        if (!part || typeof part !== 'object') return typeof part === 'string' ? part : '';
        const t = String(part.type || '').toLowerCase();
        if (t === 'text' || t === 'input_text' || t === 'output_text') {
          return typeof part.text === 'string' ? part.text : '';
        }
        if (t === 'image' || t === 'input_image') {
          const name = part.filename || part.name || part.path || '';
          return name ? `[image: ${name}]` : '[image]';
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }

  /** UTF-16 code-unit slice — matches MiniMax canonicalTextRange. */
  function sliceUtf16(str, start, end) {
    const s = String(str || '');
    const a = Math.max(0, Number(start) || 0);
    const b = Math.max(a, Number(end) || 0);
    if (b <= a) return '';
    return s.slice(a, b);
  }

  function stripInjectedWrappers(raw) {
    let s = String(raw || '');
    if (!s) return '';
    const query =
      s.match(/<user_query>\s*([\s\S]*?)\s*<\/user_query>/i) ||
      s.match(/<user_query>\s*([\s\S]*)$/i);
    if (query && String(query[1] || '').trim()) return String(query[1]).trim();
    s = s
      .replace(/<system-reminder[\s\S]*?<\/system-reminder>/gi, '')
      .replace(/<agent-context[\s\S]*?<\/agent-context>/gi, '')
      .replace(/<agent-skills[\s\S]*?<\/agent-skills>/gi, '')
      .trim();
    return s;
  }

  function isNoiseUserContent(content) {
    const s = String(content || '').trim();
    if (!s) return true;
    if (/^<system-reminder[\s>]/i.test(s)) return true;
    if (/^\[System CronTask/i.test(s) || /^\[Cron Report/i.test(s)) return true;
    if (/^<conversation_history_summary[\s>]/i.test(s)) return true;
    if (/^Please continue with the conversation based on the summarized context/i.test(s)) return true;
    if (/^<[\w_-]+[\s>]/.test(s) && s.includes('</') && s.length > 120 && !/\n[^<\s]/.test(s.slice(0, 240))) {
      return true;
    }
    return false;
  }

  function extractUserText(msg) {
    if (!msg || typeof msg !== 'object') return '';
    if (typeof msg.genuineUserQueryText === 'string' && msg.genuineUserQueryText.trim()) {
      return msg.genuineUserQueryText.trim();
    }
    const joined = joinTextBlocks(msg.content);
    const range = msg.canonicalTextRange;
    if (
      range &&
      Number.isFinite(range.startOffset) &&
      Number.isFinite(range.endOffset) &&
      range.endOffset > range.startOffset
    ) {
      const cut = sliceUtf16(joined, range.startOffset, range.endOffset).trim();
      if (cut) return cut;
    }
    return stripInjectedWrappers(joined).trim();
  }

  function extractAssistantText(msg) {
    if (!msg || typeof msg !== 'object') return '';
    // Only prose text blocks — skip thinking / toolCall.
    if (!Array.isArray(msg.content)) return joinTextBlocks(msg.content).trim();
    return msg.content
      .map((part) => {
        if (!part || typeof part !== 'object') return '';
        const t = String(part.type || '').toLowerCase();
        if (t === 'text' || t === 'output_text') return typeof part.text === 'string' ? part.text : '';
        if (t === 'image') {
          const name = part.filename || part.name || '';
          return name ? `[image: ${name}]` : '[image]';
        }
        return '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }

  function simpleHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function sessionIdFromName(fileName) {
    const s = String(fileName || '').replace(/\\/g, '/');
    // Prefer explicit mvs_ / uuid prefix we embed as `${sessionId}/messages.jsonl`
    const mvs = s.match(/\b(mvs_[0-9a-f]{16,})\b/i);
    if (mvs) return mvs[1];
    const enc = s.match(/session_([A-Za-z0-9_-]{12,})/i);
    if (enc) {
      try {
        const pad = enc[1] + '==='.slice((enc[1].length + 3) % 4);
        const b64 = pad.replace(/-/g, '+').replace(/_/g, '/');
        const decoded = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('utf8');
        if (/^mvs_[0-9a-f]+$/i.test(decoded) || decoded.length >= 8) return decoded;
      } catch {
        /* fall through */
      }
      return `session_${enc[1]}`;
    }
    return '';
  }

  /** Stable id from on-disk folder path when manifest / mvs_ are missing. */
  function sessionIdFromFolderPath(fileNameOrPath) {
    const fromName = sessionIdFromName(fileNameOrPath);
    if (fromName) return fromName;
    const s = String(fileNameOrPath || '')
      .replace(/\\/g, '/')
      .replace(/\/messages\.jsonl$/i, '')
      .replace(/\/__session__$/i, '')
      .replace(/\/+$/, '');
    if (!s) return '';
    const parts = s.split('/').filter(Boolean);
    // Prefer leaf session folder; skip date parts YYYY / MM / DD.
    for (let i = parts.length - 1; i >= 0; i--) {
      const part = parts[i];
      if (/^\d{4}$/.test(part) || /^\d{2}$/.test(part)) continue;
      if (/^(v2|sessions|messages\.jsonl|__session__)$/i.test(part)) continue;
      if (part.length >= 8) return `mmdir:${simpleHash(parts.slice(0, i + 1).join('/'))}`;
    }
    return s.length >= 4 ? `mmdir:${simpleHash(s)}` : '';
  }

  function isWeakTitleContent(content) {
    const s = String(content || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s || isNoiseUserContent(s)) return true;
    if (/^\[image(?::[^\]]*)?\]$/i.test(s)) return true;
    return false;
  }

  function pickSessionTitle(messages, fileHint) {
    const user = (messages || []).find((m) => m.role === 'user' && !isWeakTitleContent(m.content));
    if (user) return String(user.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    const asst = (messages || []).find((m) => m.role === 'assistant' && !isWeakTitleContent(m.content));
    if (asst) return String(asst.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    return fileHint || 'MiniMax session';
  }

  function extractMessage(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const msg = obj.message && typeof obj.message === 'object' ? obj.message : obj;
    const role = String(msg.role || obj.role || '').toLowerCase();
    if (role === 'user') {
      // Compaction markers are not chat turns.
      if (msg.archonCompaction || obj.archonCompaction) return null;
      const content = extractUserText(msg);
      if (!content || isNoiseUserContent(content)) return null;
      const externalId =
        (typeof obj.message_id === 'string' && obj.message_id) ||
        (typeof msg.id === 'string' && msg.id) ||
        null;
      return { role: 'user', content, externalId, timestamp: Number(msg.timestamp) || 0 };
    }
    if (role === 'assistant') {
      const content = extractAssistantText(msg);
      if (!content) return null;
      const externalId =
        (typeof obj.message_id === 'string' && obj.message_id) ||
        (typeof msg.id === 'string' && msg.id) ||
        null;
      return { role: 'assistant', content, externalId, timestamp: Number(msg.timestamp) || 0 };
    }
    // toolResult / custom / compactionSummary / thinking-only → skip
    return null;
  }

  /**
   * @param {string} text
   * @param {{ fileName?: string, sessionId?: string }} [opts]
   */
  function parseMinimaxJsonl(text, opts = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const messages = [];
    let skippedLines = 0;
    let errorLines = 0;
    let scannedLines = 0;
    let sessionId = String(opts.sessionId || '').trim() || sessionIdFromName(opts.fileName || '');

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
      .replace(/messages\.jsonl$/i, '')
      .replace(/\.jsonl$/i, '');
    if (!sessionId) {
      sessionId = sessionIdFromFolderPath(opts.fileName || '');
    }
    // Last resort: first user turn only — hashing the full transcript created a new
    // conversation every time the session grew (same title, different message counts).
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

  function buildMinimaxImportPayloads(files) {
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
      const parsed = parseMinimaxJsonl(file.text || '', {
        fileName: file.name || '',
        sessionId: file.sessionId || '',
      });
      stats.skippedLines += parsed.skippedLines;
      stats.errorLines += parsed.errorLines;
      stats.scannedLines += parsed.scannedLines;
      if (!parsed.sessionId || !parsed.messages.length) continue;
      stats.sessions += 1;
      const wall = (v) => {
        let t = Number(v) || 0;
        if (t >= 1e9 && t < 1e12) t = Math.round(t * 1000);
        return t >= 1e11 ? t : 0;
      };
      const pathTime = (() => {
        const m = String(file.name || '')
          .replace(/\\/g, '/')
          .match(/\/(20\d{2})\/(\d{2})\/(\d{2})\/(\d{2})-(\d{2})-(\d{2})/);
        if (!m) return 0;
        return Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`) || 0;
      })();
      const msgs = parsed.messages.map((m) => {
        const createdAt = wall(m.createdAt) || undefined;
        return {
          role: m.role,
          content: m.content,
          externalId: m.externalId,
          turnIndex: m.turnIndex,
          ...(createdAt ? { createdAt } : {}),
        };
      });
      let createdAt = 0;
      let lastActivityAt = 0;
      for (const m of msgs) {
        const t = wall(m.createdAt);
        if (!t) continue;
        if (!createdAt || t < createdAt) createdAt = t;
        if (t > lastActivityAt) lastActivityAt = t;
      }
      if (!createdAt && pathTime) {
        createdAt = pathTime;
        lastActivityAt = pathTime;
      }
      payloads.push({
        conversation: {
          source: 'agent',
          platform: 'minimax',
          externalId: parsed.sessionId,
          title: parsed.title,
          sourceUrl: null,
          createdAt: createdAt || undefined,
          lastActivityAt: lastActivityAt || undefined,
          timeSource: createdAt || lastActivityAt ? (wall(msgs[0]?.createdAt) ? 'message' : 'file_mtime') : undefined,
        },
        messages: msgs,
      });
    }
    return { payloads, stats };
  }

  function looksLikeMinimaxJsonl(text, fileName = '') {
    const name = String(fileName || '');
    if (/messages\.jsonl$/i.test(name)) return true;
    if (/session_[A-Za-z0-9_-]+/i.test(name) && /\.jsonl$/i.test(name)) return true;
    const head = String(text || '').slice(0, 4000);
    if (!head) return false;
    if (/"message_id"\s*:/.test(head) && /"turn_id"\s*:/.test(head) && /"message"\s*:/.test(head)) {
      return true;
    }
    if (/"canonicalTextRange"\s*:/.test(head) && /"role"\s*:\s*"user"/.test(head)) return true;
    return false;
  }

  /**
   * MiniMax Code: messages.jsonl under v2/sessions/YYYY/MM/DD/<dir>/.
   * Shallow 1–2 level probes reject a valid %USERPROFILE%\.minimax\v2\sessions pick.
   * @param {FileSystemDirectoryHandle|null|undefined} dirHandle
   * @param {{ maxEntries?: number, maxDepth?: number }} [opts]
   */
  async function dirHasMinimaxSessionsQuick(
    dirHandle,
    { maxEntries = 320, maxDepth = 8 } = {},
  ) {
    if (!dirHandle) return false;
    const budget = { n: Math.max(40, maxEntries) };
    const SKIP = /^(sqlite|snapshots|plugin-cache|bin|cache|assets)$/i;

    async function walk(handle, depth) {
      if (!handle || depth > maxDepth || budget.n <= 0) return false;
      const subdirs = [];
      try {
        for await (const [name, child] of handle.entries()) {
          if (budget.n <= 0) break;
          budget.n -= 1;
          if (child.kind === 'file') {
            if (/^messages\.jsonl$/i.test(name) || /\.jsonl(\.zst|\.zstd)?$/i.test(name)) {
              return true;
            }
            continue;
          }
          if (child.kind === 'directory' && !SKIP.test(name)) {
            subdirs.push([name, child]);
          }
        }
        subdirs.sort((a, b) => {
          const score = (n) => {
            const s = String(n || '');
            if (/^v2$/i.test(s) || /^sessions$/i.test(s)) return 0;
            if (/^\d{4}$/.test(s)) return 1;
            if (/^\d{2}$/.test(s)) return 2;
            return 3;
          };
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

    try {
      const v2 = await dirHandle.getDirectoryHandle('v2');
      const sessions = await v2.getDirectoryHandle('sessions');
      if (await walk(sessions, 0)) return true;
    } catch {
      /* no v2/sessions */
    }
    try {
      const sessions = await dirHandle.getDirectoryHandle('sessions');
      if (await walk(sessions, 0)) return true;
    } catch {
      /* continue */
    }

    return walk(dirHandle, 0);
  }

  const api = {
    parseMinimaxJsonl,
    buildMinimaxImportPayloads,
    extractMessage,
    extractUserText,
    pickSessionTitle,
    isNoiseUserContent,
    looksLikeMinimaxJsonl,
    dirHasMinimaxSessionsQuick,
    sessionIdFromName,
    sessionIdFromFolderPath,
    simpleHash,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonMinimaxImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
