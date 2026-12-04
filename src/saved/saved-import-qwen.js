/**
 * Qwen Code ~/.qwen/projects/<slug>/chats/<session-uuid>.jsonl parser.
 * Append-only ChatRecord stream: type user|assistant (+ tool_result/system noise),
 * message = { role: user|model, parts: [{text}|{thought}|{functionCall}|…] }.
 * @see https://github.com/QwenLM/qwen-code
 */
(() => {
  function asPartsText(message) {
    if (!message || typeof message !== 'object') return '';
    const parts = message.parts;
    if (Array.isArray(parts)) {
      return parts
        .map((part) => {
          if (!part || typeof part !== 'object') return typeof part === 'string' ? part : '';
          if (part.thought === true) return '';
          if (part.functionCall || part.functionResponse) return '';
          if (typeof part.text === 'string') return part.text;
          return '';
        })
        .filter(Boolean)
        .join('\n');
    }
    if (typeof message.content === 'string') return message.content;
    if (Array.isArray(message.content)) {
      return message.content
        .map((part) => {
          if (!part || typeof part !== 'object') return typeof part === 'string' ? part : '';
          const t = String(part.type || '').toLowerCase();
          if (t === 'text' || t === 'input_text' || t === 'output_text') {
            return typeof part.text === 'string' ? part.text : '';
          }
          return typeof part.text === 'string' && !part.thought ? part.text : '';
        })
        .filter(Boolean)
        .join('\n');
    }
    return '';
  }

  function isNoiseUserContent(content) {
    const s = String(content || '').trim();
    if (!s) return true;
    if (/^Please continue with the conversation based on the summarized context/i.test(s)) return true;
    if (/^\[tool[_ -]?result\]/i.test(s)) return true;
    return false;
  }

  function extractMessage(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (obj.isSidechain) return null;
    const topType = String(obj.type || '').toLowerCase();
    if (topType !== 'user' && topType !== 'assistant') return null;
    const subtype = String(obj.subtype || '').toLowerCase();
    if (
      subtype &&
      /^(notification|cron|goal_runtime|agent_mention|agent_message|agent_bootstrap|agent_launch_prompt|slash_command|ui_telemetry|at_command)$/i.test(
        subtype,
      )
    ) {
      return null;
    }
    const provenance = String(obj.provenance || '').toLowerCase();
    if (provenance === 'system' || provenance === 'external_agent') return null;

    const msg = obj.message && typeof obj.message === 'object' ? obj.message : null;
    let role = topType === 'assistant' ? 'assistant' : 'user';
    const msgRole = String(msg?.role || '').toLowerCase();
    if (msgRole === 'model' || msgRole === 'assistant') role = 'assistant';
    else if (msgRole === 'user') role = 'user';

    let content = asPartsText(msg || obj);
    if (!content && typeof obj.displayText === 'string') content = obj.displayText;
    content = String(content || '').trim();
    if (!content) return null;
    if (role === 'user' && isNoiseUserContent(content)) return null;

    const externalId =
      (typeof obj.uuid === 'string' && obj.uuid.trim()) ||
      (typeof msg?.id === 'string' && msg.id.trim()) ||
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
    const subtype = String(obj.subtype || '').toLowerCase();
    const t = String(obj.type || '').toLowerCase();
    if (subtype === 'custom_title' || t === 'custom_title' || t === 'ai-title' || t === 'summary') {
      const title = String(
        obj.customTitle ||
          obj.aiTitle ||
          obj.summary ||
          obj.title ||
          obj.displayText ||
          obj.systemPayload?.title ||
          '',
      ).trim();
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
    if (/\/archive\//i.test(s) && false) return '';
    const base = s.replace(/^.*\//, '').replace(/\.jsonl$/i, '');
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(base)) return base;
    if (/^[0-9a-fA-F-]{32,36}$/i.test(base)) return base;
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
    return fileHint || 'Qwen session';
  }

  function coalesceMessages(raw) {
    const out = [];
    for (const msg of raw) {
      const prev = out[out.length - 1];
      if (
        prev &&
        prev.role === msg.role &&
        msg.externalId &&
        prev.externalId &&
        prev.externalId === msg.externalId
      ) {
        prev.content = `${prev.content}\n${msg.content}`.trim();
        const t = Number(msg.timestamp || msg.createdAt) || 0;
        const prevT = Number(prev.createdAt) || 0;
        if (t && (!prevT || t < prevT)) prev.createdAt = t;
        continue;
      }
      if (prev && prev.role === 'assistant' && msg.role === 'assistant' && !msg.externalId) {
        // Consecutive assistant chunks without shared id — keep separate unless empty.
      }
      out.push({
        role: msg.role,
        content: msg.content,
        externalId: msg.externalId,
        createdAt: msg.timestamp || msg.createdAt || undefined,
        turnIndex: out.length,
      });
    }
    return out;
  }

  function parseQwenJsonl(text, opts = {}) {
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

  function buildQwenImportPayloads(files) {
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
      if (/\/ledger\.jsonl$/i.test(name.replace(/\\/g, '/'))) continue;
      const parsed = parseQwenJsonl(file.text || '', {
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
          platform: 'qwen',
          externalId: parsed.sessionId,
          title: parsed.title,
          sourceUrl: null,
          createdAt: (() => {
            let min = 0;
            for (const m of parsed.messages) {
              const t = Number(m.createdAt) || 0;
              if (t && (!min || t < min)) min = t;
            }
            return min || undefined;
          })(),
          lastActivityAt: (() => {
            let max = 0;
            for (const m of parsed.messages) {
              const t = Number(m.createdAt) || 0;
              if (t > max) max = t;
            }
            return max || undefined;
          })(),
          timeSource: parsed.messages.some((m) => m.createdAt) ? 'message' : undefined,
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

  function looksLikeQwenJsonl(text, fileName = '') {
    const name = String(fileName || '').replace(/\\/g, '/');
    if (/agent-transcripts/i.test(name)) return false;
    if (/^rollout-/i.test(name.replace(/^.*\//, ''))) return false;
    if (/messages\.jsonl$/i.test(name)) return false;
    if (/ledger\.jsonl$/i.test(name)) return false;
    const head = String(text || '').slice(0, 5000);
    if (!head) return false;
    if (/\/chats\//i.test(name) && /"sessionId"\s*:/.test(head)) return true;
    if (/"parentUuid"\s*:/.test(head) && /"type"\s*:\s*"(user|assistant)"/.test(head)) return true;
    if (/"message"\s*:\s*\{[^}]*"parts"\s*:/.test(head) && /"role"\s*:\s*"model"/.test(head)) {
      return true;
    }
    if (/"cwd"\s*:/.test(head) && /"type"\s*:\s*"user"/.test(head) && /"sessionId"\s*:/.test(head)) {
      return true;
    }
    return false;
  }

  const api = {
    parseQwenJsonl,
    buildQwenImportPayloads,
    extractMessage,
    pickSessionTitle,
    isNoiseUserContent,
    looksLikeQwenJsonl,
    sessionIdFromFileName,
    simpleHash,
    asPartsText,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonQwenImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
