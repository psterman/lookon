/**
 * WorkBuddy ~/.workbuddy/projects/<slug>/<session-uuid>.jsonl parser.
 * L1: user/assistant prose only (skip tools, reasoning, snapshots).
 */
(() => {
  function asBlockText(blocks) {
    if (typeof blocks === 'string') return blocks;
    if (!Array.isArray(blocks)) return '';
    return blocks
      .map((part) => {
        if (!part || typeof part !== 'object') return typeof part === 'string' ? part : '';
        const t = String(part.type || '').toLowerCase();
        if (t === 'input_text' || t === 'output_text' || t === 'text') {
          return typeof part.text === 'string' ? part.text : '';
        }
        if (t === 'image_blob_ref' || t === 'input_image') {
          const name = part.filename || part.name || part.path || '';
          return name ? `[image: ${name}]` : '[image]';
        }
        return typeof part.text === 'string' ? part.text : '';
      })
      .filter(Boolean)
      .join('\n');
  }

  /** Pull real user ask out of WorkBuddy injected context wrappers. */
  function stripInjectedUserContext(raw) {
    let s = String(raw || '');
    if (!s) return '';
    const query =
      s.match(/<user_query>\s*([\s\S]*?)\s*<\/user_query>/i) ||
      s.match(/<user_query>\s*([\s\S]*)$/i);
    if (query && String(query[1] || '').trim()) return String(query[1]).trim();
    // Drop system-reminder / agent identity dumps when they dominate the turn.
    s = s
      .replace(/<system-reminder[\s\S]*?<\/system-reminder>/gi, '')
      .replace(/<agent-skills[\s\S]*?<\/agent-skills>/gi, '')
      .replace(/<available[_-]tools[\s\S]*?<\/available[_-]tools>/gi, '')
      .trim();
    return s;
  }

  function isNoiseUserContent(content) {
    const s = String(content || '').trim();
    if (!s) return true;
    if (/^<system-reminder[\s>]/i.test(s) && !/<user_query>/i.test(s)) return true;
    if (/^<\/?system-reminder>/i.test(s)) return true;
    if (/^<conversation_history_summary[\s>]/i.test(s)) return true;
    if (/^Please continue with the conversation based on the summarized context/i.test(s)) return true;
    // Pure XML dump with no visible prose
    if (/^<[\w_-]+[\s>]/.test(s) && s.includes('</') && s.length > 120 && !/\n[^<\s]/.test(s.slice(0, 240))) {
      return true;
    }
    return false;
  }

  function extractMessage(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (String(obj.type || '') !== 'message') return null;
    const role = String(obj.role || '').toLowerCase();
    if (role !== 'user' && role !== 'assistant') return null;
    let content = asBlockText(obj.content);
    if (role === 'user') content = stripInjectedUserContext(content);
    content = String(content || '').trim();
    if (!content) return null;
    if (role === 'user' && isNoiseUserContent(content)) return null;
    const externalId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : null;
    return { role, content, externalId, timestamp: Number(obj.timestamp) || 0 };
  }

  function pickAiTitle(obj, acc) {
    if (!obj || typeof obj !== 'object') return;
    const t = String(obj.type || '');
    if (t === 'ai-title' || t === 'custom-title') {
      const title = String(obj.aiTitle || obj.customTitle || obj.title || '').trim();
      if (title) acc.push({ title, timestamp: Number(obj.timestamp) || 0 });
    }
  }

  function pickSessionId(obj, acc) {
    const id = obj?.sessionId || obj?.session_id;
    if (typeof id === 'string' && id.trim().length >= 8) acc.add(id.trim());
  }

  function simpleHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /** Filename / path stem → stable session id (uuid.jsonl under projects/). */
  function sessionIdFromFileName(fileName) {
    const s = String(fileName || '').replace(/\\/g, '/');
    const base = s.replace(/^.*\//, '').replace(/\.jsonl$/i, '');
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(base)) return base;
    if (/^[0-9a-f-]{16,}$/i.test(base)) return base;
    if (/^sess(?:ion)?[-_][A-Za-z0-9_-]{8,}$/i.test(base)) return base;
    // projects/<project>/<uuid>.jsonl — prefer uuid segment
    const m = s.match(/\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/i);
    if (m) return m[1];
    return '';
  }

  function pickSessionTitle(messages, fileHint, aiTitles = []) {
    const titled = [...(aiTitles || [])].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (titled[0]?.title) return String(titled[0].title).replace(/\s+/g, ' ').trim().slice(0, 80);
    const user = (messages || []).find((m) => m.role === 'user' && !isNoiseUserContent(m.content));
    const raw = String(user?.content || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (raw) return raw.slice(0, 80);
    const asst = (messages || []).find((m) => m.role === 'assistant' && String(m.content || '').trim());
    if (asst) return String(asst.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    return fileHint || 'WorkBuddy session';
  }

  /**
   * @param {string} text
   * @param {{ fileName?: string, sessionId?: string }} [opts]
   */
  function parseWorkbuddyJsonl(text, opts = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const sessionIds = new Set();
    const messages = [];
    const aiTitles = [];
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
      pickSessionId(obj, sessionIds);
      pickAiTitle(obj, aiTitles);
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
    // Prefer ids written into the jsonl; then caller/folder/filename; never full-transcript hash.
    let sessionId =
      [...sessionIds][0] ||
      String(opts.sessionId || '').trim() ||
      sessionIdFromFileName(opts.fileName || '') ||
      null;
    if (!sessionId && /^[0-9a-f-]{16,}$/i.test(fileHint)) sessionId = fileHint;
    // Last resort: first user turn only — hashing the whole transcript minted a new
    // conversation whenever the session grew (same title, different message counts).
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
      title: pickSessionTitle(messages, fileHint, aiTitles),
      messages,
      skippedLines,
      errorLines,
      scannedLines,
    };
  }

  function buildWorkbuddyImportPayloads(files) {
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
      const parsed = parseWorkbuddyJsonl(file.text || '', {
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
          .match(/WorkBuddy-?(20\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})/i);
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
          platform: 'workbuddy',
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

  /** Heuristic: WorkBuddy session jsonl (not Codex rollout). */
  function looksLikeWorkbuddyJsonl(text, fileName = '') {
    const name = String(fileName || '');
    if (/^rollout-/i.test(name.replace(/^.*[\\/]/, ''))) return false;
    const head = String(text || '').slice(0, 4000);
    if (!head) return false;
    if (/"type"\s*:\s*"message"/.test(head) && /"sessionId"\s*:/.test(head)) return true;
    if (/"type"\s*:\s*"function_call"/.test(head) && /"callId"\s*:/.test(head)) return true;
    if (/"type"\s*:\s*"ai-title"/.test(head)) return true;
    return false;
  }

  const api = {
    parseWorkbuddyJsonl,
    buildWorkbuddyImportPayloads,
    extractMessage,
    pickSessionTitle,
    isNoiseUserContent,
    stripInjectedUserContext,
    looksLikeWorkbuddyJsonl,
    sessionIdFromFileName,
    simpleHash,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonWorkbuddyImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
