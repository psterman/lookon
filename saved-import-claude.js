/**
 * Claude Code ~/.claude/projects/<slug>/<session-uuid>.jsonl parser.
 * L1: user/assistant prose only (skip tools, sidechains, thinking, snapshots).
 */
(() => {
  function asBlockText(blocks) {
    if (typeof blocks === 'string') return blocks;
    if (!Array.isArray(blocks)) return '';
    return blocks
      .map((part) => {
        if (!part || typeof part !== 'object') return typeof part === 'string' ? part : '';
        const t = String(part.type || '').toLowerCase();
        if (t === 'text' || t === 'input_text' || t === 'output_text') {
          return typeof part.text === 'string' ? part.text : '';
        }
        if (t === 'image' || t === 'image_url' || t === 'input_image') {
          const name = part.filename || part.name || part.path || '';
          return name ? `[image: ${name}]` : '[image]';
        }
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
    s = s
      .replace(/<system-reminder[\s\S]*?<\/system-reminder>/gi, '')
      .replace(/\[Orca:[^\]]*\][\s\S]*?(?=\n\n|$)/gi, '')
      .trim();
    return s;
  }

  function isNoiseUserContent(content) {
    const s = String(content || '').trim();
    if (!s) return true;
    if (/^<system-reminder[\s>]/i.test(s) && !/<user_query>/i.test(s)) return true;
    if (/^Please continue with the conversation based on the summarized context/i.test(s)) return true;
    if (/^\[Orca:/i.test(s) && s.length > 200) return true;
    // Tool-result only turns
    if (/^\[tool[_ -]?result\]/i.test(s)) return true;
    return false;
  }

  function isToolResultOnly(content) {
    if (typeof content === 'string') return false;
    if (!Array.isArray(content)) return false;
    if (!content.length) return true;
    return content.every((part) => {
      const t = String(part?.type || '').toLowerCase();
      return t === 'tool_result' || t === 'tool_use_result';
    });
  }

  function extractMessage(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (obj.isSidechain) return null;
    const topType = String(obj.type || '').toLowerCase();
    if (
      topType &&
      topType !== 'user' &&
      topType !== 'assistant' &&
      topType !== 'message'
    ) {
      return null;
    }
    const msg = obj.message && typeof obj.message === 'object' ? obj.message : obj;
    const role = String(msg.role || obj.role || topType || '').toLowerCase();
    if (role !== 'user' && role !== 'assistant') return null;
    if (role === 'user' && isToolResultOnly(msg.content)) return null;
    let content = asBlockText(msg.content);
    if (role === 'user') content = stripInjectedUserContext(content);
    content = String(content || '').trim();
    if (!content) return null;
    if (role === 'user' && isNoiseUserContent(content)) return null;
    // Prefer API message id so split assistant chunks coalesce; uuid is per line.
    const externalId =
      (typeof msg.id === 'string' && msg.id.trim()) ||
      (typeof obj.uuid === 'string' && obj.uuid.trim()) ||
      null;
    return {
      role,
      content,
      externalId,
      timestamp: Date.parse(obj.timestamp || '') || Number(obj.timestamp) || 0,
    };
  }

  function pickTitle(obj, acc) {
    if (!obj || typeof obj !== 'object') return;
    const t = String(obj.type || '');
    if (t === 'summary' || t === 'custom-title' || t === 'ai-title') {
      const title = String(obj.summary || obj.customTitle || obj.aiTitle || obj.title || '').trim();
      if (title) acc.push({ title, timestamp: Date.parse(obj.timestamp || '') || 0 });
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

  function sessionIdFromFileName(fileName) {
    const s = String(fileName || '').replace(/\\/g, '/');
    if (/\/subagents\//i.test(s)) return '';
    const base = s.replace(/^.*\//, '').replace(/\.jsonl$/i, '');
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(base)) return base;
    const m = s.match(/\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/i);
    if (m) return m[1];
    return '';
  }

  function pickSessionTitle(messages, fileHint, titles = []) {
    const titled = [...(titles || [])].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    if (titled[0]?.title) return String(titled[0].title).replace(/\s+/g, ' ').trim().slice(0, 80);
    const user = (messages || []).find((m) => m.role === 'user' && !isNoiseUserContent(m.content));
    const raw = String(user?.content || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (raw) return raw.slice(0, 80);
    const asst = (messages || []).find((m) => m.role === 'assistant' && String(m.content || '').trim());
    if (asst) return String(asst.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    return fileHint || 'Claude session';
  }

  /**
   * Merge consecutive assistant turns that share the same message id / externalId.
   */
  function coalesceMessages(rows) {
    const out = [];
    for (const m of rows || []) {
      const last = out[out.length - 1];
      if (
        last &&
        last.role === m.role &&
        last.role === 'assistant' &&
        last.externalId &&
        m.externalId &&
        last.externalId === m.externalId
      ) {
        const a = String(last.content || '').trim();
        const b = String(m.content || '').trim();
        if (b && a !== b) last.content = `${a}\n\n${b}`;
        continue;
      }
      out.push({ ...m, turnIndex: out.length });
    }
    return out;
  }

  function parseClaudeJsonl(text, opts = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const sessionIds = new Set();
    const rawMessages = [];
    const titles = [];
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
      pickTitle(obj, titles);
      const msg = extractMessage(obj);
      if (!msg) {
        skippedLines += 1;
        continue;
      }
      rawMessages.push(msg);
    }

    const messages = coalesceMessages(rawMessages);
    const fileHint = String(opts.fileName || '')
      .replace(/^.*[\\/]/, '')
      .replace(/\.jsonl$/i, '');
    let sessionId =
      [...sessionIds][0] ||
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
      title: pickSessionTitle(messages, fileHint, titles),
      messages,
      skippedLines,
      errorLines,
      scannedLines,
    };
  }

  function buildClaudeImportPayloads(files) {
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
      const name = String(file.name || '');
      if (/\/subagents\//i.test(name.replace(/\\/g, '/'))) continue;
      const parsed = parseClaudeJsonl(file.text || '', {
        fileName: name,
        sessionId: file.sessionId || '',
      });
      stats.skippedLines += parsed.skippedLines;
      stats.errorLines += parsed.errorLines;
      stats.scannedLines += parsed.scannedLines;
      if (!parsed.sessionId || !parsed.messages.length) continue;
      stats.sessions += 1;
      payloads.push({
        conversation: {
          source: 'agent',
          platform: 'claude',
          externalId: parsed.sessionId,
          title: parsed.title,
          sourceUrl: null,
        },
        messages: parsed.messages.map((m) => ({
          role: m.role,
          content: m.content,
          externalId: m.externalId,
          turnIndex: m.turnIndex,
        })),
      });
    }
    return { payloads, stats };
  }

  function looksLikeClaudeJsonl(text, fileName = '') {
    const name = String(fileName || '').replace(/\\/g, '/');
    if (/agent-transcripts/i.test(name)) return false;
    if (/^rollout-/i.test(name.replace(/^.*\//, ''))) return false;
    if (/messages\.jsonl$/i.test(name)) return false;
    const head = String(text || '').slice(0, 5000);
    if (!head) return false;
    if (/"type"\s*:\s*"user"/.test(head) && /"sessionId"\s*:/.test(head)) return true;
    if (/"isSidechain"\s*:/.test(head) && /"message"\s*:\s*\{/.test(head)) return true;
    if (/"type"\s*:\s*"summary"/.test(head) && /"leafUuid"\s*:/.test(head)) return true;
    return false;
  }

  const api = {
    parseClaudeJsonl,
    buildClaudeImportPayloads,
    extractMessage,
    pickSessionTitle,
    isNoiseUserContent,
    looksLikeClaudeJsonl,
    sessionIdFromFileName,
    simpleHash,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonClaudeImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
