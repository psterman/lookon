/**
 * DeepSeek Harness (~/.dsh/sessions) session.vN.jsonl[.zstd] parser.
 * L1: user/assistant prose + session/title; skip tools/system/request noise.
 * Caller decompresses .zstd (fzstd multi-frame) before parse.
 */
(() => {
  function asBlockText(blocks) {
    if (typeof blocks === 'string') return blocks;
    if (!Array.isArray(blocks)) return '';
    return blocks
      .map((part) => {
        if (!part || typeof part !== 'object') return typeof part === 'string' ? part : '';
        const t = String(part.type || '').toLowerCase();
        // Prefer visible prose; include reasoning when that is the only body.
        if (t === 'text' || t === 'input_text' || t === 'output_text' || t === 'reasoning') {
          return typeof part.text === 'string' ? part.text : '';
        }
        if (t === 'image' || t === 'input_image' || t === 'image_url') {
          const name = part.filename || part.name || part.path || '';
          return name ? `[image: ${name}]` : '[image]';
        }
        if (t === 'tool-call' || t === 'tool_use' || t === 'function_call') return '';
        return typeof part.text === 'string' ? part.text : '';
      })
      .filter(Boolean)
      .join('\n');
  }

  /**
   * Strip harness runtime/system blocks that are often appended after a real
   * user question (same user/message event), leaving the human text.
   */
  function stripEmbeddedHarnessNoise(content) {
    let s = String(content || '');
    s = s.replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>/gi, '');
    s = s.replace(/<\/?system-reminder>/gi, '');
    // Cut from runtime / sandbox policy dump to end (real or literal \n separators).
    s = s.replace(/(?:\r?\n|\\n)*Current runtime context\.[\s\S]*$/i, '');
    s = s.replace(/(?:\r?\n|\\n)*File system permissions:[\s\S]*$/i, '');
    s = s.replace(/(?:\r?\n|\\n)*Approval policy:[\s\S]*$/i, '');
    s = s.replace(/(?:\r?\n|\\n)*Sandbox:[\s\S]*$/i, '');
    return s.replace(/(?:\r?\n|\\n){3,}/g, '\n\n').replace(/\\n/g, '\n').trim();
  }

  /** Harness injects cwd/skills/clock as user/message — not real human turns. */
  function isNoiseUserContent(content) {
    const s = stripEmbeddedHarnessNoise(content);
    if (!s) return true;
    if (/^<system-reminder[\s>]/i.test(s)) return true;
    if (/^<\/?system-reminder>/i.test(s)) return true;
    if (/^Current runtime context\./i.test(s)) return true;
    if (/^File system permissions:/i.test(s) && /Approval policy:/i.test(s)) return true;
    if (/^Time sampled while preparing turn\b/i.test(s)) return true;
    if (/^A skill is a reusable set of task-specific instructions/i.test(s)) return true;
    if (
      /Current working directory:/i.test(s) &&
      /Browser time zone:/i.test(s) &&
      s.length > 120
    ) {
      return true;
    }
    return false;
  }

  function simpleHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function normalizeSessionId(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    return s.replace(/^session-/i, '') || s;
  }

  /** Prefer parent folder id from paths like cwd/session-<uuid>/session.v4.jsonl.zstd */
  function sessionIdFromFileName(fileName) {
    const s = String(fileName || '').replace(/\\/g, '/');
    if (!s) return '';
    const named = s.match(/(?:^|\/)session-([0-9a-f-]{8,})(?:\/|$)/i);
    if (named) return normalizeSessionId(named[1]);
    const uuid = s.match(
      /(?:^|\/)([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/session(?:\.v\d+)?\.jsonl/i,
    );
    if (uuid) return uuid[1];
    const parent = s.match(/\/([^/]+)\/session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/i);
    if (parent) {
      const folder = parent[1];
      if (!/^(sessions|session|\.dsh|dsh)$/i.test(folder)) return normalizeSessionId(folder);
    }
    return '';
  }

  function extractFromEvent(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const type = String(obj.type || '');
    const data = obj.data && typeof obj.data === 'object' ? obj.data : {};
    const seq = Number(obj.seq);
    const time = Number(obj.time) || 0;

    if (type === 'session' && obj.id) {
      return { kind: 'meta', sessionId: normalizeSessionId(obj.id), cwd: obj.cwd || '' };
    }
    if (type === 'session/title') {
      const title = String(data.title || '').trim();
      if (!title) return null;
      return { kind: 'title', title, timestamp: time, seq: Number.isFinite(seq) ? seq : 0 };
    }
    if (type === 'user/message') {
      const raw =
        asBlockText(data.content) ||
        asBlockText(data.message?.content) ||
        String(data.text || '').trim();
      const content = stripEmbeddedHarnessNoise(raw);
      if (!content || isNoiseUserContent(content)) return null;
      const externalId =
        (typeof data.id === 'string' && data.id) ||
        (Number.isFinite(seq) ? `dsh-user-${seq}` : null);
      return { kind: 'message', role: 'user', content, externalId, timestamp: time };
    }
    if (type === 'assistant/message') {
      const msg = data.message && typeof data.message === 'object' ? data.message : data;
      const content = asBlockText(msg.content) || asBlockText(data.content) || String(data.text || '').trim();
      if (!content) return null;
      const externalId =
        (typeof msg.id === 'string' && msg.id) ||
        (typeof data.id === 'string' && data.id) ||
        (Number.isFinite(seq) ? `dsh-asst-${seq}` : null);
      return {
        kind: 'message',
        role: 'assistant',
        content: content.trim(),
        externalId,
        timestamp: time,
      };
    }
    // Some older / spliced inbox paths only.
    if (type === 'agent/inbox/spliced' && Array.isArray(data.inserted)) {
      const texts = [];
      for (const item of data.inserted) {
        const c = asBlockText(item?.content);
        if (c && !isNoiseUserContent(c)) texts.push(c);
      }
      const content = texts.join('\n').trim();
      if (!content || isNoiseUserContent(content)) return null;
      // Prefer dedicated user/message when both exist; still useful as fallback.
      return {
        kind: 'message',
        role: 'user',
        content,
        externalId: Number.isFinite(seq) ? `dsh-inbox-${seq}` : null,
        timestamp: time,
        weak: true,
      };
    }
    return null;
  }

  function pickSessionTitle(messages, fileHint, titles = []) {
    const titled = [...(titles || [])].sort(
      (a, b) => (b.timestamp || 0) - (a.timestamp || 0) || (b.seq || 0) - (a.seq || 0),
    );
    if (titled[0]?.title) return String(titled[0].title).replace(/\s+/g, ' ').trim().slice(0, 80);
    const user = (messages || []).find(
      (m) => m.role === 'user' && String(m.content || '').trim() && !isNoiseUserContent(m.content),
    );
    if (user) return String(user.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    const asst = (messages || []).find((m) => m.role === 'assistant' && String(m.content || '').trim());
    if (asst) return String(asst.content).replace(/\s+/g, ' ').trim().slice(0, 80);
    return fileHint || 'DeepSeek Harness session';
  }

  /**
   * @param {string} text decompressed jsonl
   * @param {{ fileName?: string }} [opts]
   */
  function parseDshJsonl(text, opts = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const messages = [];
    const titles = [];
    // Folder / caller hint first; meta event below overrides when present.
    let sessionId = normalizeSessionId(opts.sessionId) || sessionIdFromFileName(opts.fileName) || null;
    let skippedLines = 0;
    let errorLines = 0;
    let scannedLines = 0;
    const seenWeak = new Set();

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
      const ev = extractFromEvent(obj);
      if (!ev) {
        skippedLines += 1;
        continue;
      }
      if (ev.kind === 'meta') {
        if (ev.sessionId) sessionId = ev.sessionId;
        skippedLines += 1;
        continue;
      }
      if (ev.kind === 'title') {
        titles.push(ev);
        skippedLines += 1;
        continue;
      }
      if (ev.kind === 'message') {
        if (ev.weak) {
          const key = `${ev.role}:${ev.content.slice(0, 120)}`;
          if (seenWeak.has(key)) {
            skippedLines += 1;
            continue;
          }
          seenWeak.add(key);
        }
        messages.push({
          role: ev.role,
          content: ev.content,
          externalId: ev.externalId,
          createdAt: ev.timestamp || undefined,
          turnIndex: messages.length,
        });
        continue;
      }
      skippedLines += 1;
    }

    // Drop weak inbox duplicates when a real user/message already covers same text.
    const strongUser = new Set(
      messages.filter((m) => m.role === 'user' && !String(m.externalId || '').startsWith('dsh-inbox-')).map((m) => m.content),
    );
    const filtered = messages.filter((m) => {
      if (!String(m.externalId || '').startsWith('dsh-inbox-')) return true;
      return !strongUser.has(m.content);
    });
    // Re-index
    filtered.forEach((m, i) => {
      m.turnIndex = i;
    });

    const fileHint = String(opts.fileName || '')
      .replace(/^.*[\\/]/, '')
      .replace(/\.jsonl(\.zstd)?$/i, '')
      .replace(/\.zstd$/i, '')
      .replace(/^session(\.v\d+)?$/i, '');
    if (!sessionId && /^[0-9a-f-]{16,}$/i.test(fileHint)) sessionId = fileHint;
    // Last resort only — content hashes change when the parser strips noise or the
    // session grows, which used to create a new conversation on every sync.
    if (!sessionId && filtered.length) {
      const pathHint = sessionIdFromFileName(opts.fileName) || fileHint || 'session';
      sessionId = `derived:${pathHint}:${simpleHash(filtered.map((m) => `${m.role}:${m.content.slice(0, 80)}`).join('\n'))}`;
    }

    const pathHint = sessionIdFromFileName(opts.fileName) || fileHint || '';
    return {
      sessionId,
      title: pickSessionTitle(filtered, pathHint, titles),
      messages: filtered,
      skippedLines,
      errorLines,
      scannedLines,
    };
  }

  function buildDshImportPayloads(files) {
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
      const parsed = parseDshJsonl(file.text || '', {
        fileName: file.name || '',
        sessionId: file.sessionId || '',
      });
      stats.skippedLines += parsed.skippedLines;
      stats.errorLines += parsed.errorLines;
      stats.scannedLines += parsed.scannedLines;
      if (!parsed.sessionId || !parsed.messages.length) continue;
      stats.sessions += 1;
      const msgs = parsed.messages.map((m) => ({
        role: m.role,
        content: m.content,
        externalId: m.externalId,
        turnIndex: m.turnIndex,
        createdAt: m.createdAt || undefined,
      }));
      let createdAt = 0;
      let lastActivityAt = 0;
      for (const m of msgs) {
        let t = Number(m.createdAt) || 0;
        if (t >= 1e9 && t < 1e12) t = Math.round(t * 1000);
        if (t < 1e11) continue; // ignore seq counters
        if (!createdAt || t < createdAt) createdAt = t;
        if (t > lastActivityAt) lastActivityAt = t;
      }
      payloads.push({
        conversation: {
          source: 'agent',
          platform: 'dsh',
          externalId: parsed.sessionId,
          title: parsed.title,
          sourceUrl: null,
          createdAt: createdAt || undefined,
          lastActivityAt: lastActivityAt || undefined,
          timeSource: createdAt || lastActivityAt ? 'message' : undefined,
        },
        messages: msgs,
      });
    }
    return { payloads, stats };
  }

  function looksLikeDshJsonl(text, fileName = '') {
    const name = String(fileName || '');
    if (/session\.v?\d*\.jsonl(\.zstd)?$/i.test(name) || /session\.jsonl(\.zstd)?$/i.test(name)) {
      return true;
    }
    const head = String(text || '').slice(0, 4000);
    if (!head) return false;
    if (/"type"\s*:\s*"session"/.test(head) && /"version"\s*:/.test(head)) return true;
    if (/"type"\s*:\s*"user\/message"/.test(head)) return true;
    if (/"type"\s*:\s*"assistant\/message"/.test(head)) return true;
    if (/"type"\s*:\s*"session\/title"/.test(head)) return true;
    return false;
  }

  const api = {
    parseDshJsonl,
    buildDshImportPayloads,
    extractFromEvent,
    pickSessionTitle,
    looksLikeDshJsonl,
    normalizeSessionId,
    sessionIdFromFileName,
    isNoiseUserContent,
    stripEmbeddedHarnessNoise,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonDshImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
