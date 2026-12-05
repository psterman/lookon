/** Shared pure helpers. Classic script for isolated pages; side-effect import for modules. */
(() => {
  const normalize = (s) => String(s || '').normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase();
  const canonicalUrl = (s) => {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw Error('invalid');
    u.hash = '';
    return u.href;
  };
  // Shared registry for background detection, catalog settings and saved-entry icons.
  const AGENTS = [
    { id: 'kimi', label: 'Kimi', icon: 'kimi.png' },
    { id: 'chatgpt', label: 'ChatGPT', icon: 'ChatGPT.png' },
    { id: 'gemini', label: 'Gemini', icon: 'Gemini.png' },
    { id: 'deepseek', label: 'DeepSeek', icon: 'DeepSeekHarness.png' },
    { id: 'dsh', label: 'DeepSeek Harness', icon: 'Dsh.png' },
    { id: 'doubao', label: '\u8c46\u5305', icon: '\u8c46\u5305.png' },
    { id: 'yuanbao', label: '\u5143\u5b9d', icon: '\u5143\u5b9d.png' },
    { id: 'workbuddy', label: 'WorkBuddy', icon: 'workbuddy.png' },
    { id: 'marvis', label: 'Marvis', icon: 'Marvis.png' },
    { id: 'trae', label: 'Trae', icon: 'Trae.png' },
    { id: 'minimax', label: 'MiniMax', icon: 'MiniMax.png' },
    { id: 'claude', label: 'Claude', icon: 'Claude.png' },
    { id: 'cursor', label: 'Cursor', icon: 'Cursor.png' },
    { id: 'codebuddy', label: 'CodeBuddy', icon: 'workbuddy.png' },
    { id: 'opencode', label: 'OpenCode', icon: 'opencode.png' },
    { id: 'qwen', label: 'Qwen Code', icon: 'Qwen.png' },
    { id: 'perplexity', label: 'Perplexity', icon: 'Perplexity.png' },
    { id: 'youtube', label: 'YouTube', icon: 'YouTube.png' },
    { id: 'bilibili', label: 'Bilibili', icon: 'Bilibili.png' },
    { id: 'ted', label: 'TED', icon: 'TED.png' },
    { id: 'khan', label: 'Khan Academy', icon: 'Khan.png' },
  ].map(Object.freeze);
  Object.freeze(AGENTS);
  const AGENT_PLATFORMS = AGENTS.map((agent) => agent.id);

  function platformFromUrl(value) {
    try {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol)) return null;
      const host = url.hostname.toLowerCase();
      if (/^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$/.test(host)) return 'kimi';
      if (/^(www\.)?(chatgpt\.com|chat\.openai\.com)$/.test(host)) return 'chatgpt';
      if (host === 'gemini.google.com') return 'gemini';
      if (host === 'chat.deepseek.com') return 'deepseek';
      if ((host === '127.0.0.1' || host === 'localhost') && url.port === '3080') return 'dsh';
      if (/^(www\.)?doubao\.com$/.test(host)) return 'doubao';

      if (/^(www\.)?yuanbao\.tencent\.com$/.test(host)) return 'yuanbao';
      if (/^(www\.)?workbuddy\.(ai|cn)$/.test(host)) return 'workbuddy';
      if (
        /^(www\.)?agent\.minimax\.(io|cn)$/.test(host) ||
        /^(www\.)?agent\.minimaxi\.com$/.test(host) ||
        /^(www\.)?chat\.minimax(i)?\.(io|com|cn)$/.test(host)
      ) {
        return 'minimax';
      }
      if (/^(www\.)?claude\.ai$/.test(host)) return 'claude';
      if (/^(www\.)?chat\.qwen\.ai$/.test(host)) return 'qwen';
      if (/^(www\.)?perplexity\.ai$/.test(host)) return 'perplexity';
      if (
        /^(www\.)?youtube\.com$|^m\.youtube\.com$|^music\.youtube\.com$|^youtu\.be$/.test(host)
      ) {
        return 'youtube';
      }
      // www / m / live / space share *.bilibili.com; b23.tv is the short-link host.
      if (/(^|\.)bilibili\.com$|^b23\.tv$/.test(host)) return 'bilibili';
      if (/(^|\.)ted\.com$/.test(host)) return 'ted';
      if (/(^|\.)khanacademy\.org$/.test(host)) return 'khan';
    } catch {
      /* ignore */
    }
    return null;
  }

  /** Prefer stored agent id; recover legacy CN pointers that were coerced to selection. */
  function resolvePlatform(record) {
    if (AGENT_PLATFORMS.includes(record?.platform)) return record.platform;
    // Explicit selection stays selection for text bookmarks; only pointers recover from URL.
    if (record?.platform === 'selection') {
      if (record?.kind === 'pointer' || record?.completeness === 'pointer') {
        return platformFromUrl(record?.url) || 'selection';
      }
      return 'selection';
    }
    if (record?.kind === 'pointer' || record?.completeness === 'pointer') {
      return platformFromUrl(record?.url) || 'selection';
    }
    return platformFromUrl(record?.url) || 'selection';
  }

  function search(records, { query = '', platform = '', since = 0, until = 0, newestFirst = true } = {}) {
    const terms = normalize(query).split(' ').filter(Boolean);
    const end = until > 0 ? until : Number.POSITIVE_INFINITY;
    return records
      .filter(
        (r) =>
          (!platform || resolvePlatform(r) === platform) &&
          r.savedAt >= since &&
          r.savedAt <= end &&
          terms.every((t) =>
            normalize(
              `${r.answer}\n${r.question || ''}\n${r.title}\n${r.locator?.quote || ''}\n${r.conversationId || ''}\n${r.messageId || ''}`,
            ).includes(t),
          ),
      )
      .sort((a, b) => (newestFirst ? b.savedAt - a.savedAt : a.savedAt - b.savedAt));
  }
  /** strong = messageId; medium = quote+question; weak = order/quote only. */
  function locateStrength(record) {
    if (record?.messageId) return 'strong';
    const quote = String(record?.locator?.quote || record?.answer || '');
    if (quote.length >= 40 && record?.question) return 'medium';
    return 'weak';
  }

  function batchFolderTitle(title) {
    const name = String(title || '')
      .replace(/\s+/g, ' ')
      .trim();
    return (name || '未命名对话').slice(0, 200);
  }

  /** True when two chat URLs are the same conversation (hash stripped). */
  function sameChatUrl(a, b) {
    try {
      return canonicalUrl(a) === canonicalUrl(b);
    } catch {
      return false;
    }
  }

  function buildExportBundle(records, folders = []) {
    return {
      schemaVersion: 3,
      kind: 'lookon-saved',
      exportedAt: new Date().toISOString(),
      folders: Array.isArray(folders) ? folders : [],
      records: Array.isArray(records) ? records : [],
    };
  }

  function parseImportBundle(raw) {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || !Array.isArray(data.records)) throw Error('empty');
    const records = data.records.filter(
      (r) => r && typeof r === 'object' && r.url && String(r.answer || r.locator?.quote || '').trim(),
    );
    const folders = Array.isArray(data.folders)
      ? data.folders.filter((f) => f && typeof f === 'object' && String(f.title || '').trim())
      : [];
    return { records, folders };
  }

  /** Human-readable backup; restore still needs JSON. */
  function formatExportMarkdown(records) {
    const rows = Array.isArray(records) ? records : [];
    const lines = [`# Lookon saved`, '', `exported: ${new Date().toISOString()}`, `count: ${rows.length}`, ''];
    rows.forEach((r, i) => {
      const strength = locateStrength(r);
      lines.push(`## ${i + 1}. ${String(r.question || r.title || 'saved').replace(/\s+/g, ' ').slice(0, 120)}`);
      lines.push(`- platform: ${r.platform || ''}`);
      lines.push(`- locate: ${strength}`);
      if (r.dims?.turn != null) lines.push(`- turn: ${r.dims.turn}`);
      if (r.messageId) lines.push(`- messageId: ${r.messageId}`);
      if (r.conversationId) lines.push(`- conversationId: ${r.conversationId}`);
      if (r.url) lines.push(`- url: ${r.url}`);
      lines.push('');
      lines.push(String(r.answer || r.locator?.quote || '').trim());
      lines.push('');
    });
    return lines.join('\n');
  }

  /** Plain-text export (no markdown markers); restore still needs JSON. */
  function formatExportTxt(records) {
    const rows = Array.isArray(records) ? records : [];
    const lines = [
      'Lookon saved',
      `exported: ${new Date().toISOString()}`,
      `count: ${rows.length}`,
      '',
    ];
    rows.forEach((r, i) => {
      const strength = locateStrength(r);
      const title = String(r.question || r.title || 'saved').replace(/\s+/g, ' ').slice(0, 120);
      lines.push(`${i + 1}. ${title}`);
      lines.push(`platform: ${r.platform || ''}`);
      lines.push(`locate: ${strength}`);
      if (r.dims?.turn != null) lines.push(`turn: ${r.dims.turn}`);
      if (r.messageId) lines.push(`messageId: ${r.messageId}`);
      if (r.conversationId) lines.push(`conversationId: ${r.conversationId}`);
      if (r.url) lines.push(`url: ${r.url}`);
      lines.push('');
      lines.push(String(r.answer || r.locator?.quote || '').trim());
      lines.push('');
      lines.push('----------');
      lines.push('');
    });
    return lines.join('\n');
  }

  function toSaveRaw(record) {
    return {
      answer: record.answer || record.locator?.quote || '',
      question: record.question || null,
      title: record.title || '',
      url: record.url,
      platform: record.platform || 'kimi',
      messageId: record.messageId || null,
      conversationId: record.conversationId || null,
      locator: record.locator || {},
      dims: record.dims || null,
      attachments: record.attachments || null,
      kind: record.kind,
      completeness: record.completeness,
      folderId: record.folderId || null,
    };
  }
  /**
   * Pointers prefer messageId. Full-text equality is only for legacy text records.
   * Quote/snippet matching jumps back into the Kimi timeline without needing the full answer.
   */
  function match(record, candidates) {
    const quote = normalize(record.locator?.quote || record.answer);
    const pointer =
      record.kind === 'pointer' ||
      (record.answer &&
        record.answer.length <= 280 &&
        (record.platform === 'kimi' ||
          record.platform === 'chatgpt' ||
          record.platform === 'gemini' ||
          record.platform === 'deepseek' ||
          record.platform === 'doubao' ||
          record.platform === 'yuanbao'));
    const ids = record.messageId ? candidates.filter((c) => c.messageId === record.messageId) : [];
    if (ids.length === 1) return { status: 'located', candidates: ids };
    if (ids.length > 1) return { status: 'ambiguous', candidates: ids };

    if (!pointer) {
      const text = normalize(record.answer);
      const exact = candidates.filter((c) => normalize(c.text) === text);
      if (exact.length === 1) return { status: 'located', candidates: exact };
      const contextMatches = exact.filter(
        (c) =>
          record.question &&
          normalize(c.question) === normalize(record.question) &&
          (!record.locator?.before || normalize(c.before) === normalize(record.locator.before)) &&
          (!record.locator?.after || normalize(c.after) === normalize(record.locator.after)),
      );
      if (contextMatches.length === 1) return { status: 'located', candidates: contextMatches };
      if (exact.length) return { status: 'ambiguous', candidates: exact };
    }

    const snippet = quote.slice(0, 160);
    const byQuote =
      snippet.length >= 16
        ? candidates.filter((c) => normalize(c.text).includes(snippet))
        : [];
    if (byQuote.length === 1) return { status: 'located', candidates: byQuote };

    const byQuestion =
      record.question && normalize(record.question).length >= 8
        ? candidates.filter((c) => normalize(c.question) === normalize(record.question))
        : [];
    if (byQuestion.length === 1) return { status: 'located', candidates: byQuestion };
    if (byQuote.length) return { status: 'ambiguous', candidates: byQuote };
    if (byQuestion.length) return { status: 'ambiguous', candidates: byQuestion };

    // Order is a weak hint only when the bookmark never had a message id.
    if (!record.messageId && Number.isInteger(record.locator?.order)) {
      const byOrder = candidates.filter((c) => c.order === record.locator.order);
      if (byOrder.length === 1) return { status: 'changed', candidates: byOrder };
    }
    return { status: 'missing', candidates: [] };
  }
  globalThis.LookonSavedCore = {
    normalize,
    canonicalUrl,
    AGENT_PLATFORMS,
    AGENTS,
    platformFromUrl,
    resolvePlatform,
    search,
    match,
    locateStrength,
    batchFolderTitle,
    sameChatUrl,
    buildExportBundle,
    parseImportBundle,
    formatExportMarkdown,
    formatExportTxt,
    toSaveRaw,
  };
})();
