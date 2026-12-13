/**
 * Codex rollout-*.jsonl parser — common formats only, not universal.
 * Prefer session/thread id from file contents; never use bare filename as sole externalId.
 */
(() => {
  function asText(value) {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) {
      return value
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object') {
            if (typeof part.text === 'string') return part.text;
            if (part.type === 'text' && typeof part.text === 'string') return part.text;
            if (typeof part.content === 'string') return part.content;
          }
          return '';
        })
        .filter(Boolean)
        .join('\n');
    }
    if (typeof value === 'object') {
      if (typeof value.text === 'string') return value.text;
      if (typeof value.content === 'string') return value.content;
      if (Array.isArray(value.content)) return asText(value.content);
    }
    return '';
  }

  function roleOf(obj) {
    const raw =
      obj?.role ||
      obj?.message?.role ||
      obj?.author?.role ||
      obj?.type ||
      obj?.payload?.role ||
      '';
    const s = String(raw).toLowerCase();
    if (s === 'user' || s === 'human' || s.endsWith('.user')) return 'user';
    if (
      s === 'assistant' ||
      s === 'model' ||
      s === 'agent' ||
      s === 'bot' ||
      s.endsWith('.assistant') ||
      s === 'output_text' ||
      s === 'message'
    ) {
      // "message" alone is weak — only accept with assistant-ish nesting below
      if (s === 'message' || s === 'output_text') return '';
      return 'assistant';
    }
    return '';
  }

  function pickSessionId(obj, acc) {
    const candidates = [
      obj?.session_id,
      obj?.sessionId,
      obj?.thread_id,
      obj?.threadId,
      obj?.conversation_id,
      obj?.conversationId,
      obj?.id && obj?.type === 'session' ? obj.id : null,
      obj?.payload?.session_id,
      obj?.payload?.thread_id,
      obj?.message?.session_id,
    ];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim().length >= 8) {
        acc.add(c.trim());
      }
    }
  }

  function extractMessage(obj) {
    if (!obj || typeof obj !== 'object') return null;

    // Codex rollout event shapes (common):
    // { type: 'event_msg', payload: { type: 'user_message'|'agent_message', message } }
    // { type: 'response_item', payload: { type: 'message', role, content } }
    // { role, content } / { message: { role, content } }
    const nested = obj.message || obj.payload || obj.data || obj;
    let role = roleOf(obj) || roleOf(nested);
    let content = '';

    const pType = String(obj.payload?.type || obj.type || '').toLowerCase();
    // Skip heavy tool / system / metadata before asText (rollouts can be tens of MB)
    if (
      /tool|system|function_call|reasoning|token_count|session_meta|world_state|turn_context|token_usage|task_started|item_completed|thread_settings/.test(
        pType,
      )
    ) {
      return null;
    }
    if (/user_message|user_input/.test(pType)) role = 'user';
    if (/agent_message|assistant_message|agent_output/.test(pType)) role = 'assistant';

    if (!role) {
      const r = String(nested.role || '').toLowerCase();
      if (r === 'user' || r === 'assistant') role = r;
    }
    if (!role && nested.type === 'message' && nested.role) {
      role = roleOf(nested);
    }
    // Skip developer / system prompts that aren't chat turns
    if (String(nested.role || obj.role || '').toLowerCase() === 'developer') return null;

    content =
      asText(nested.content) ||
      asText(nested.message) ||
      asText(obj.content) ||
      asText(obj.text) ||
      asText(obj.payload?.message) ||
      asText(obj.payload?.text) ||
      '';
    if (!role || (role !== 'user' && role !== 'assistant')) return null;
    content = String(content || '').trim();
    if (!content) return null;
    // Codex injects <environment_context> as a user turn — skip for memory/title.
    if (role === 'user' && /^<environment_context[\s>]/i.test(content)) return null;

    const externalId =
      (typeof nested.id === 'string' && nested.id) ||
      (typeof obj.id === 'string' && obj.id) ||
      (typeof obj.payload?.id === 'string' && obj.payload.id) ||
      null;

    const createdAt = pickEventTimeMs(obj, nested);
    return { role, content, externalId, createdAt: createdAt || undefined };
  }

  /** Prefer event timestamp fields; 0 when absent (never invent sync time). */
  function pickEventTimeMs(obj, nested) {
    const candidates = [
      obj?.timestamp,
      obj?.created_at,
      obj?.time,
      nested?.timestamp,
      nested?.created_at,
      nested?.time,
      obj?.payload?.timestamp,
      obj?.payload?.created_at,
    ];
    for (const c of candidates) {
      if (c == null || c === '') continue;
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        return c >= 1e9 && c < 1e12 ? Math.round(c * 1000) : Math.round(c);
      }
      const s = String(c).trim();
      if (/^\d+$/.test(s)) {
        const n = Number(s);
        if (n > 0) return n >= 1e9 && n < 1e12 ? Math.round(n * 1000) : Math.round(n);
      }
      const t = Date.parse(s);
      if (Number.isFinite(t) && t > 0) return t;
    }
    return 0;
  }

  /**
   * @param {string} text file contents
   * @param {{ fileName?: string }} [opts]
   * @returns {{
   *   sessionId: string|null,
   *   title: string,
   *   messages: Array<{role,content,externalId,turnIndex}>,
   *   skippedLines: number,
   *   errorLines: number,
   *   scannedLines: number
   * }}
   */
  function normalizeMsgContent(content) {
    return String(content || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Codex writes the same turn twice: response_item (msg_…) and event_msg (no id).
   * Keep one copy; prefer the row that has an externalId.
   */
  function dedupeMessagesByContent(messages) {
    const out = [];
    const indexByKey = new Map();
    for (const m of messages || []) {
      const key = `${m.role}\0${normalizeMsgContent(m.content)}`;
      const prevIdx = indexByKey.get(key);
      if (prevIdx != null) {
        const prev = out[prevIdx];
        if (!prev.externalId && m.externalId) {
          out[prevIdx] = { ...m, turnIndex: prev.turnIndex };
        }
        continue;
      }
      indexByKey.set(key, out.length);
      out.push({ ...m, turnIndex: out.length });
    }
    return out;
  }

  /**
   * Agent rollouts emit many assistant status bubbles (and sometimes stacked user
   * edits) in a row. Merge consecutive same-role turns for a readable chat.
   */
  function coalesceConsecutiveRoles(messages) {
    const out = [];
    for (const m of messages || []) {
      const last = out[out.length - 1];
      if (last && last.role === m.role) {
        const a = String(last.content || '').trim();
        const b = String(m.content || '').trim();
        if (b && normalizeMsgContent(a) !== normalizeMsgContent(b)) {
          last.content = `${a}\n\n${b}`;
        }
        if (!last.externalId && m.externalId) last.externalId = m.externalId;
        const t = Number(m.createdAt) || 0;
        const prev = Number(last.createdAt) || 0;
        if (t && (!prev || t < prev)) last.createdAt = t;
        continue;
      }
      out.push({
        role: m.role,
        content: m.content,
        externalId: m.externalId,
        createdAt: m.createdAt,
        turnIndex: out.length,
      });
    }
    return out.map((m, i) => ({ ...m, turnIndex: i }));
  }

  function parseCodexJsonl(text, opts = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const sessionIds = new Set();
    const rawMessages = [];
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
      if (obj && typeof obj === 'object') {
        pickSessionId(obj.payload || {}, sessionIds);
        pickSessionId(obj.message || {}, sessionIds);
      }
      const msg = extractMessage(obj);
      if (!msg) {
        skippedLines += 1;
        continue;
      }
      rawMessages.push({
        role: msg.role,
        content: msg.content,
        externalId: msg.externalId,
        createdAt: msg.createdAt,
        turnIndex: rawMessages.length,
      });
    }

    const messages = coalesceConsecutiveRoles(dedupeMessagesByContent(rawMessages));

    let sessionId = [...sessionIds][0] || null;
    if (!sessionId && messages.length) {
      // Stable fallback from content — not bare filename.
      sessionId = `derived:${simpleHash(messages.map((m) => `${m.role}:${m.content}`).join('\n'))}`;
    }

    const fileHint = String(opts.fileName || '')
      .replace(/^.*[\\/]/, '')
      .replace(/\.jsonl(\.zst)?$/i, '')
      .replace(/\.zst$/i, '');
    const title = pickSessionTitle(messages, fileHint);

    let createdAt = 0;
    let lastActivityAt = 0;
    for (const m of messages) {
      const t = Number(m.createdAt) || 0;
      if (!t) continue;
      if (!createdAt || t < createdAt) createdAt = t;
      if (t > lastActivityAt) lastActivityAt = t;
    }

    return {
      sessionId,
      title,
      messages,
      createdAt: createdAt || undefined,
      lastActivityAt: lastActivityAt || undefined,
      skippedLines,
      errorLines,
      scannedLines,
    };
  }

  function simpleHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function isNoiseUserContent(content) {
    const s = String(content || '').trim();
    if (!s) return true;
    if (/^<environment_context[\s>]/i.test(s)) return true;
    if (/^<\/?environment_context>/i.test(s)) return true;
    // Whole message is mostly XML/env tags
    if (/^<[\w_-]+[\s>]/.test(s) && s.includes('</') && s.length > 80 && !/\n[^<\s]/.test(s.slice(0, 200))) {
      return true;
    }
    return false;
  }

  function pickSessionTitle(messages, fileHint) {
    const user = (messages || []).find((m) => m.role === 'user' && !isNoiseUserContent(m.content));
    const raw = String(user?.content || '')
      .replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (raw) return raw.slice(0, 80);
    const asst = (messages || []).find((m) => m.role === 'assistant' && String(m.content || '').trim());
    if (asst) return String(asst.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    return fileHint || 'Codex session';
  }

  /**
   * Explicit Codex / ChatGPT desktop rollout hit — never treat "any chat-ish JSONL"
   * as Codex (parseCodexJsonl can mint derived: session ids from generic messages).
   */
  function looksLikeCodexJsonl(text, fileName = '') {
    const name = String(fileName || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '');
    if (/^rollout-.*\.jsonl(\.zst|\.zstd)?$/i.test(name)) return true;
    if (/^(history|session_index|transcription-history)\.jsonl(\.zst|\.zstd)?$/i.test(name)) {
      return false;
    }
    const head = String(text || '').slice(0, 6000);
    if (!head) return false;
    // Strong structural signals from Codex session / response_item streams.
    if (/"type"\s*:\s*"session"/.test(head) && /"session_id"\s*:|"sessionId"\s*:/.test(head)) {
      return true;
    }
    if (/"type"\s*:\s*"response_item"/.test(head) && /"payload"\s*:\s*\{/.test(head)) {
      return true;
    }
    if (
      /"type"\s*:\s*"event_msg"/.test(head) &&
      (/"session_id"\s*:/.test(head) || /"payload"\s*:\s*\{/.test(head))
    ) {
      return true;
    }
    return false;
  }

  /**
   * Build memoryUpsert payloads from one or more file texts.
   */
  function buildCodexImportPayloads(files) {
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
      const parsed = parseCodexJsonl(file.text || '', { fileName: file.name || '' });
      stats.skippedLines += parsed.skippedLines;
      stats.errorLines += parsed.errorLines;
      stats.scannedLines += parsed.scannedLines;
      if (!parsed.sessionId || !parsed.messages.length) continue;
      stats.sessions += 1;
      payloads.push({
        conversation: {
          source: 'agent',
          platform: 'codex',
          externalId: parsed.sessionId,
          title: parsed.title,
          sourceUrl: null,
          createdAt: parsed.createdAt,
          lastActivityAt: parsed.lastActivityAt,
          timeSource: parsed.createdAt || parsed.lastActivityAt ? 'message' : undefined,
        },
        messages: parsed.messages.map((m) => ({
          role: m.role,
          content: m.content,
          externalId: m.externalId,
          turnIndex: m.turnIndex,
          createdAt: m.createdAt,
        })),
      });
    }
    return { payloads, stats };
  }

  const api = {
    parseCodexJsonl,
    buildCodexImportPayloads,
    looksLikeCodexJsonl,
    extractMessage,
    pickSessionTitle,
    isNoiseUserContent,
    dedupeMessagesByContent,
    coalesceConsecutiveRoles,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonCodexImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
