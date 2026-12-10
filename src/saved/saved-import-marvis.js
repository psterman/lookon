/**
 * Marvis local importer.
 * Primary: Marvis SQLite data.db (conversations + messages, isFinal answers).
 * Fallback: marvis_qa.jsonl (legacy WorkBuddy export).
 */
(() => {
  function wallMs(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number' && Number.isFinite(v)) {
      let t = v;
      if (t >= 1e9 && t < 1e12) t = Math.round(t * 1000);
      return t >= 1e11 ? t : 0;
    }
    const s = String(v).trim();
    if (!s) return 0;
    const t = Date.parse(s);
    return Number.isFinite(t) && t > 0 ? t : 0;
  }

  function simpleHash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function cleanText(raw) {
    return String(raw || '')
      .replace(/\r\n/g, '\n')
      .trim();
  }

  function parseMeta(raw) {
    if (!raw) return {};
    try {
      const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  }

  function questionText(row) {
    const content = cleanText(row.content);
    if (content) return content;
    const meta = parseMeta(row.metadata);
    const names = (Array.isArray(meta.attachments) ? meta.attachments : [])
      .map((a) => (a && typeof a === 'object' ? a.name || a.path || '' : ''))
      .filter(Boolean);
    if (names.length) return `[仅附件] ${names.join(', ')}`;
    return '[空消息]';
  }

  function pickAnswer(assistantRows) {
    const list = Array.isArray(assistantRows) ? assistantRows : [];
    if (!list.length) return { answer: '[该轮无助手回复]', source: 'no_assistant', row: null };

    const finals = list.filter((r) => parseMeta(r.metadata).isFinal);
    if (finals.length) {
      const chosen = finals.reduce((a, b) =>
        (Number(b.message_seq) || 0) >= (Number(a.message_seq) || 0) ? b : a,
      );
      return { answer: cleanText(chosen.content) || '', source: 'isFinal', row: chosen };
    }

    const finishReasons = new Set();
    const plain = [];
    for (const r of list) {
      const meta = parseMeta(r.metadata);
      const finish = meta.finishReason || meta.finish_reason;
      if (finish) finishReasons.add(String(finish));
      const tc = r.tool_calls;
      const hasTool = tc && tc !== '[]' && tc !== 'null';
      if (!hasTool && cleanText(r.content)) plain.push(r);
    }
    if (plain.length) {
      const chosen = plain.reduce((a, b) =>
        (Number(b.message_seq) || 0) >= (Number(a.message_seq) || 0) ? b : a,
      );
      return { answer: cleanText(chosen.content), source: 'fallback_plain', row: chosen };
    }

    const nonempty = list.filter((r) => cleanText(r.content));
    if (nonempty.length) {
      const chosen = nonempty.reduce((a, b) =>
        (Number(b.message_seq) || 0) >= (Number(a.message_seq) || 0) ? b : a,
      );
      const reason = finishReasons.has('cancelled') ? 'cancelled' : 'fallback_last';
      return { answer: cleanText(chosen.content), source: reason, row: chosen };
    }
    return { answer: '[该轮无文本回答]', source: 'empty', row: list[list.length - 1] || null };
  }

  function looksLikeMarvisJsonl(text, fileName = '') {
    const name = String(fileName || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '');
    if (/^marvis_qa(\.|$)/i.test(name) || /marvis[_-]?qa/i.test(name)) return true;
    const head = String(text || '').slice(0, 6000);
    if (!head) return false;
    return (
      /"conversation_id"\s*:/.test(head) &&
      /"question"\s*:/.test(head) &&
      /"answer"\s*:/.test(head)
    );
  }

  function looksLikeMarvisDbName(fileName = '') {
    const name = String(fileName || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    // Exclude WAL/SHM sidecars — those are companions, not the main DB.
    if (/\.(db|sqlite3?)-(wal|shm)$/i.test(name)) return false;
    // Windows may hide .db → picker shows bare "data". Prefer that over business/memory.
    return (
      name === 'data.db' ||
      name === 'data' ||
      /\.db$/i.test(name) ||
      /\.sqlite3?$/i.test(name)
    );
  }

  function looksLikeMarvisWalName(fileName = '') {
    const name = String(fileName || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    return /-(wal)$/i.test(name) || name.endsWith('.db-wal') || name.endsWith('.sqlite-wal');
  }

  function looksLikeMarvisShmName(fileName = '') {
    const name = String(fileName || '')
      .replace(/\\/g, '/')
      .replace(/^.*\//, '')
      .toLowerCase();
    return /-(shm)$/i.test(name) || name.endsWith('.db-shm') || name.endsWith('.sqlite-shm');
  }

  /**
   * Group a FileList / array into { main, wal, shm } for wa-sqlite import.
   * Prefers data.db when several .db files are present.
   * @param {ArrayLike<{ name?: string, size?: number }>} fileList
   */
  function resolveMarvisDbBundle(fileList) {
    const list = Array.from(fileList || []).filter(Boolean);
    const mains = [];
    let wal = null;
    let shm = null;
    for (const f of list) {
      const name = f.name || f.handle?.name || '';
      if (looksLikeMarvisWalName(name)) {
        if (!wal || Number(f.size) > Number(wal.size || 0)) wal = f;
      } else if (looksLikeMarvisShmName(name)) {
        if (!shm || Number(f.size) > Number(shm.size || 0)) shm = f;
      } else if (looksLikeMarvisDbName(name)) {
        mains.push(f);
      }
    }
    mains.sort((a, b) => {
      const an = String(a.name || a.handle?.name || '')
        .replace(/\\/g, '/')
        .replace(/^.*\//, '')
        .toLowerCase();
      const bn = String(b.name || b.handle?.name || '')
        .replace(/\\/g, '/')
        .replace(/^.*\//, '')
        .toLowerCase();
      const rank = (n) => {
        if (n === 'data.db' || n === 'data') return 3;
        if (n === 'business.db' || n === 'business' || n === 'memory.db' || n === 'memory') {
          return 0;
        }
        return 1;
      };
      const ap = rank(an);
      const bp = rank(bn);
      if (ap !== bp) return bp - ap;
      return Number(b.size || 0) - Number(a.size || 0);
    });
    const main = mains[0] || null;
    return { main, wal, shm, extras: mains.slice(1) };
  }

  /**
   * Build session payloads from already-extracted Q/A pairs.
   * @param {object[]} pairs
   */
  function payloadsFromPairs(pairs) {
    /** @type {Map<string, { title: string, createdAt: number, messages: object[] }>} */
    const byConv = new Map();
    for (const obj of pairs || []) {
      const convId = String(obj.conversation_id || '').trim();
      const question = cleanText(obj.question);
      const answer = cleanText(obj.answer);
      if (!convId || (!question && !answer)) continue;
      let row = byConv.get(convId);
      if (!row) {
        row = {
          title: cleanText(obj.conversation_title || '') || '',
          createdAt: wallMs(obj.conversation_created_at),
          messages: [],
        };
        byConv.set(convId, row);
      }
      if (!row.title) {
        const t = cleanText(obj.conversation_title || '');
        if (t) row.title = t;
      }
      const qAt = wallMs(obj.question_time);
      const aAt = wallMs(obj.answer_time);
      if (!row.createdAt) {
        row.createdAt = wallMs(obj.conversation_created_at) || qAt || aAt || 0;
      }
      if (question) {
        row.messages.push({
          role: 'user',
          content: question,
          externalId: obj.response_id ? `q:${obj.response_id}` : null,
          createdAt: qAt || undefined,
          turnIndex: row.messages.length,
        });
      }
      if (answer) {
        row.messages.push({
          role: 'assistant',
          content: answer,
          externalId:
            obj.assistant_message_id ||
            (obj.response_id ? `a:${obj.response_id}` : null) ||
            null,
          createdAt: aAt || undefined,
          turnIndex: row.messages.length,
        });
      }
    }

    const payloads = [];
    for (const [convId, row] of byConv) {
      if (!row.messages.length) continue;
      let title = row.title;
      if (!title) {
        const firstUser = row.messages.find((m) => m.role === 'user');
        title = cleanText(firstUser?.content || '')
          .replace(/\s+/g, ' ')
          .slice(0, 80);
      }
      if (!title) title = 'Marvis session';
      let createdAt = Number(row.createdAt) || 0;
      let lastActivityAt = 0;
      for (const m of row.messages) {
        const t = Number(m.createdAt) || 0;
        if (!t) continue;
        if (!createdAt || t < createdAt) createdAt = t;
        if (t > lastActivityAt) lastActivityAt = t;
      }
      const externalId = convId || `derived:${simpleHash(title)}`;
      payloads.push({
        conversation: {
          source: 'agent',
          platform: 'marvis',
          externalId,
          nativeSessionId: convId || externalId,
          identityConfidence: convId ? 'native' : 'fallback',
          sourceKind: 'local_transcript',
          completeness: 'full',
          title,
          sourceUrl: null,
          createdAt: createdAt || undefined,
          lastActivityAt: lastActivityAt || createdAt || undefined,
          timeSource: createdAt || lastActivityAt ? 'message' : undefined,
        },
        messages: row.messages.map((m) => ({
          role: m.role,
          content: m.content,
          externalId: m.externalId,
          turnIndex: m.turnIndex,
          ...(m.createdAt ? { createdAt: m.createdAt } : {}),
        })),
      });
    }
    return payloads;
  }

  function parseMarvisJsonl(text, opts = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const pairs = [];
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
      if (!obj || typeof obj !== 'object') {
        skippedLines += 1;
        continue;
      }
      if (!obj.conversation_id || (!obj.question && !obj.answer)) {
        skippedLines += 1;
        continue;
      }
      pairs.push(obj);
    }
    const payloads = payloadsFromPairs(pairs);
    return {
      sessions: payloads.map((p) => ({
        sessionId: p.conversation.externalId,
        title: p.conversation.title,
        createdAt: p.conversation.createdAt || 0,
        messages: p.messages,
      })),
      skippedLines,
      errorLines,
      scannedLines,
      fileHint: String(opts.fileName || ''),
    };
  }

  function buildMarvisImportPayloads(files) {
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
      if (file && file.pairs) {
        const built = payloadsFromPairs(file.pairs);
        payloads.push(...built);
        stats.sessions += built.length;
        continue;
      }
      const parsed = parseMarvisJsonl(file.text || '', { fileName: file.name || '' });
      stats.skippedLines += parsed.skippedLines;
      stats.errorLines += parsed.errorLines;
      stats.scannedLines += parsed.scannedLines;
      const built = payloadsFromPairs(
        parsed.sessions.flatMap((s) => {
          // Rehydrate pair-like objects from messages for payloadsFromPairs? Already have payloads path.
          return [];
        }),
      );
      // Prefer direct payloads from parse path:
      for (const session of parsed.sessions) {
        if (!session.sessionId || !session.messages.length) continue;
        stats.sessions += 1;
        let createdAt = Number(session.createdAt) || 0;
        let lastActivityAt = 0;
        for (const m of session.messages) {
          const t = Number(m.createdAt) || 0;
          if (!t) continue;
          if (!createdAt || t < createdAt) createdAt = t;
          if (t > lastActivityAt) lastActivityAt = t;
        }
        payloads.push({
          conversation: {
            source: 'agent',
            platform: 'marvis',
            externalId: session.sessionId,
            nativeSessionId: session.sessionId,
            identityConfidence: 'native',
            sourceKind: 'local_transcript',
            completeness: 'full',
            title: session.title,
            sourceUrl: null,
            createdAt: createdAt || undefined,
            lastActivityAt: lastActivityAt || createdAt || undefined,
            timeSource: createdAt || lastActivityAt ? 'message' : undefined,
          },
          messages: session.messages.map((m) => ({
            role: m.role,
            content: m.content,
            externalId: m.externalId,
            turnIndex: m.turnIndex,
            ...(m.createdAt ? { createdAt: m.createdAt } : {}),
          })),
        });
      }
      void built;
    }
    return { payloads, stats };
  }

  /**
   * Build Q/A pairs for one conversation from message rows (shared by sql.js / wa-sqlite).
   * @param {object} conv
   * @param {object[]} rows
   */
  function pairsFromConversationRows(conv, rows) {
    /** @type {Map<string, { user: object|null, assistant: object[] }>} */
    const groups = new Map();
    for (const row of rows || []) {
      const key = String(row.response_id ?? '');
      let g = groups.get(key);
      if (!g) {
        g = { user: null, assistant: [] };
        groups.set(key, g);
      }
      if (row.role === 'user' && !g.user) g.user = row;
      else if (row.role === 'assistant') g.assistant.push(row);
    }
    const pairs = [];
    const convId = String(conv?.conversation_id || rows?.[0]?.conversation_id || '');
    for (const [respId, g] of groups) {
      if (!g.user) continue;
      const { answer, source, row: assistant } = pickAnswer(g.assistant);
      pairs.push({
        conversation_id: convId,
        conversation_title: conv?.title || '(无标题)',
        conversation_created_at: conv?.created_at,
        response_id: respId,
        question: questionText(g.user),
        answer,
        answer_source: source,
        question_time: g.user.created_at,
        answer_time: assistant?.created_at || null,
        assistant_message_id: assistant?.message_id || null,
      });
    }
    pairs.sort((a, b) => {
      const qa = String(a.question_time || '');
      const qb = String(b.question_time || '');
      if (qa !== qb) return qa < qb ? -1 : 1;
      return String(a.response_id).localeCompare(String(b.response_id));
    });
    return pairs;
  }

  /**
   * Extract Q/A pairs from an open sql.js Database (Marvis schema).
   * @param {{ exec: Function, prepare?: Function }} db
   */
  function extractPairsFromSqlJsDb(db) {
    const convRows = db.exec(
      'select conversation_id, title, status, created_at, updated_at from conversations',
    );
    const conversations = new Map();
    if (convRows[0]) {
      const cols = convRows[0].columns;
      for (const values of convRows[0].values) {
        const row = Object.fromEntries(cols.map((c, i) => [c, values[i]]));
        conversations.set(String(row.conversation_id), row);
      }
    }

    const msgRows = db.exec(
      "select conversation_id, response_id, message_id, message_seq, role, content, metadata, tool_calls, created_at from messages where role in ('user','assistant') order by conversation_id, message_seq",
    );
    /** @type {Map<string, { user: object|null, assistant: object[] }>} */
    const groups = new Map();
    if (msgRows[0]) {
      const cols = msgRows[0].columns;
      for (const values of msgRows[0].values) {
        const row = Object.fromEntries(cols.map((c, i) => [c, values[i]]));
        const key = `${row.conversation_id}\0${row.response_id}`;
        let g = groups.get(key);
        if (!g) {
          g = { user: null, assistant: [] };
          groups.set(key, g);
        }
        if (row.role === 'user' && !g.user) g.user = row;
        else if (row.role === 'assistant') g.assistant.push(row);
      }
    }

    const pairs = [];
    for (const [key, g] of groups) {
      const user = g.user;
      if (!user) continue;
      const [convId, respId] = key.split('\0');
      const { answer, source, row: assistant } = pickAnswer(g.assistant);
      const conv = conversations.get(String(convId)) || {};
      pairs.push({
        conversation_id: convId,
        conversation_title: conv.title || '(无标题)',
        conversation_created_at: conv.created_at,
        response_id: respId,
        question: questionText(user),
        answer,
        answer_source: source,
        question_time: user.created_at,
        answer_time: assistant?.created_at || null,
        assistant_message_id: assistant?.message_id || null,
      });
    }
    pairs.sort((a, b) => {
      const ca = String(a.conversation_created_at || '');
      const cb = String(b.conversation_created_at || '');
      if (ca !== cb) return ca < cb ? -1 : 1;
      const qa = String(a.question_time || '');
      const qb = String(b.question_time || '');
      if (qa !== qb) return qa < qb ? -1 : 1;
      return String(a.response_id).localeCompare(String(b.response_id));
    });
    return pairs;
  }

  /**
   * @param {ArrayBuffer|Uint8Array} bytes
   * @param {{ initSqlJs: Function, wasmUrl: string, fileName?: string }} opts
   */
  async function buildMarvisDbImportPayloads(bytes, opts) {
    const initSqlJs = opts?.initSqlJs;
    if (typeof initSqlJs !== 'function') throw new Error('sqljs_missing');
    const SQL = await initSqlJs({
      locateFile: () => opts.wasmUrl,
    });
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const db = new SQL.Database(u8);
    let pairs;
    try {
      pairs = extractPairsFromSqlJsDb(db);
    } finally {
      try {
        db.close();
      } catch {
        /* ignore */
      }
    }
    const payloads = payloadsFromPairs(pairs);
    return {
      payloads,
      stats: {
        files: 1,
        sessions: payloads.length,
        pairs: pairs.length,
        scannedLines: pairs.length,
        skippedLines: 0,
        errorLines: 0,
        fileName: opts.fileName || 'data.db',
      },
    };
  }

  const api = {
    parseMarvisJsonl,
    buildMarvisImportPayloads,
    buildMarvisDbImportPayloads,
    extractPairsFromSqlJsDb,
    payloadsFromPairs,
    looksLikeMarvisJsonl,
    looksLikeMarvisDbName,
    looksLikeMarvisWalName,
    looksLikeMarvisShmName,
    resolveMarvisDbBundle,
    pickAnswer,
    questionText,
    simpleHash,
    wallMs,
  };
  if (typeof globalThis !== 'undefined') {
    globalThis.LookonMarvisImport = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
