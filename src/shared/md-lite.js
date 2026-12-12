/**
 * Tiny Markdown → safe HTML for AI chat bubbles. No dependency.
 * Side-effect module: sets globalThis.LookonMdLite (classic content scripts + ES imports).
 */
(function (root) {
  'use strict';

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inlineMd(s) {
    let t = esc(s);
    // Images before links so ![alt](url) is not eaten as a bare link.
    t = t.replace(
      /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g,
      '<img class="md-img" src="$2" alt="$1" loading="lazy" referrerpolicy="no-referrer" />',
    );
    // CommonMark double-backtick spans FIRST — otherwise ``url`` leaves stray ` around <code>.
    t = t.replace(/``\s*([^`]+?)\s*``/g, (_, c) => '<code>' + c.trim() + '</code>');
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Inline math $...$ (no newlines); keep readable without KaTeX.
    t = t.replace(
      /(^|[^$\\])\$([^$\n]+?)\$(?!\$)/g,
      '$1<span class="md-math" translate="no">$2</span>',
    );
    // Bold: **…** / __…__ (allow CJK / punctuation inside; reject empty).
    t = t.replace(/\*\*(?!\s)([^*]+?)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/__(?!\s)([^_]+?)__/g, '<strong>$1</strong>');
    // Fullwidth asterisk bold used by some CN agents: ＊＊…＊＊
    t = t.replace(/＊＊(?!\s)([^＊]+?)＊＊/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    t = t.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
    );
    return t;
  }

  /** Line should stay its own block (CN AI “方案 A” headers, labels). */
  function looksStandaloneLine(t) {
    const s = String(t || '').trim();
    if (!s) return false;
    if (/^\*\*[^*].*\*\*/.test(s) && s.length <= 160) return true;
    if (/^＊＊[^＊].*＊＊/.test(s) && s.length <= 160) return true;
    if (/^【[^】]{1,40}】/.test(s)) return true;
    if (/^[「『].{1,40}[」』]$/.test(s)) return true;
    if (/[：:]$/.test(s) && s.length <= 48) return true;
    return false;
  }

  function hasCjk(s) {
    return /[\u3400-\u9fff]/.test(String(s || ''));
  }

  function isTableSep(line) {
    return /^\|?[\s:|-]+\|[\s:|-]*\|?$/.test(String(line || '').trim());
  }

  function splitTableRow(line) {
    let s = String(line || '').trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map((c) => c.trim());
  }

  function pad2(n) {
    return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(2, '0');
  }

  /** Seconds or mm:ss / hh:mm:ss → mm:ss (or h:mm:ss). */
  function formatCueTime(value) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      const total = Math.max(0, Math.floor(value));
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      return h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
    }
    const text = String(value || '')
      .trim()
      .replace(/^\[|\]$/g, '');
    if (!text) return '';
    if (/^\d{1,3}:\d{2}(:\d{2})?$/.test(text)) {
      const parts = text.split(':').map((x) => Number(x));
      if (parts.length === 3) {
        return parts[0] > 0
          ? `${parts[0]}:${pad2(parts[1])}:${pad2(parts[2])}`
          : `${pad2(parts[1])}:${pad2(parts[2])}`;
      }
      return `${pad2(parts[0])}:${pad2(parts[1])}`;
    }
    if (/^\d+(\.\d+)?$/.test(text)) return formatCueTime(Number(text));
    return text;
  }

  function repairLooseJson(text) {
    let s = String(text || '').trim();
    if (!s) return s;
    // Gemini / CN models sometimes emit smart quotes or trailing commas.
    s = s
      .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
      .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035]/g, "'")
      .replace(/,\s*([}\]])/g, '$1');
    return s;
  }

  function tryParseJson(text) {
    const s = repairLooseJson(text);
    if (!s) return null;
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  }

  function unwrapOverviewObject(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
    if (
      data.summary != null ||
      data.chapters != null ||
      data.key_points != null ||
      data.keyPoints != null ||
      data.key_quotes != null ||
      data.keyQuotes != null ||
      data.mindmap != null ||
      data.mind_map != null ||
      data.mindMap != null ||
      data.flashcards != null ||
      data.flash_cards != null ||
      data.cards != null
    ) {
      return data;
    }
    const wrapKeys = ['data', 'result', 'overview', 'output', 'response', 'content', 'json'];
    for (const k of wrapKeys) {
      const inner = data[k];
      if (inner && typeof inner === 'object') {
        const unwrapped = unwrapOverviewObject(inner);
        if (
          unwrapped &&
          typeof unwrapped === 'object' &&
          !Array.isArray(unwrapped) &&
          (unwrapped.summary != null ||
            Array.isArray(unwrapped.chapters) ||
            Array.isArray(unwrapped.key_points) ||
            Array.isArray(unwrapped.keyPoints) ||
            Array.isArray(unwrapped.key_quotes) ||
            Array.isArray(unwrapped.keyQuotes))
        ) {
          return unwrapped;
        }
      }
    }
    return data;
  }

  function parseJsonBody(raw) {
    let text = String(raw || '').trim();
    if (!text) return null;
    // Prefer fenced json even when prose surrounds it (Gemini: "以下是整理：```json … ```").
    const fenceLoose = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
    if (fenceLoose) {
      const fromFence = tryParseJson(fenceLoose[1].trim());
      if (fromFence != null) return fromFence;
    }
    const fenceExact = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(text);
    if (fenceExact) text = fenceExact[1].trim();
    if (text[0] !== '{' && text[0] !== '[') {
      const startObj = text.indexOf('{');
      const startArr = text.indexOf('[');
      let start = -1;
      if (startObj >= 0 && startArr >= 0) start = Math.min(startObj, startArr);
      else start = Math.max(startObj, startArr);
      if (start < 0) return null;
      const endChar = text[start] === '[' ? ']' : '}';
      const end = text.lastIndexOf(endChar);
      if (end <= start) return null;
      text = text.slice(start, end + 1);
    }
    return tryParseJson(text);
  }

  /** Video digest / key_quotes JSON → readable markdown (not a code dump). */
  function tryOverviewToMarkdown(raw) {
    let data = parseJsonBody(raw);
    if (!data || typeof data !== 'object') return null;
    data = unwrapOverviewObject(data);
    if (!data || typeof data !== 'object') return null;

    // Bare [{text,time}] (or key_quotes-only dump)
    if (Array.isArray(data)) {
      if (
        !data.length ||
        !data.every(
          (x) =>
            x &&
            typeof x === 'object' &&
            (x.text != null || x.content != null || x.quote != null) &&
            (x.time != null || x.from != null || x.start != null),
        )
      ) {
        return null;
      }
      return data
        .map((q) => {
          const ts = formatCueTime(q.time ?? q.from ?? q.start);
          const text = String(q.text || q.content || q.quote || '').trim();
          return ts && text ? `[${ts}] ${text}` : text;
        })
        .filter(Boolean)
        .join('\n');
    }

    const summary = String(data.summary || '').trim();
    const chapters = Array.isArray(data.chapters) ? data.chapters : [];
    const points = Array.isArray(data.key_points)
      ? data.key_points
      : Array.isArray(data.keyPoints)
        ? data.keyPoints
        : [];
    const quotes = Array.isArray(data.key_quotes)
      ? data.key_quotes
      : Array.isArray(data.keyQuotes)
        ? data.keyQuotes
        : [];
    const mind = Array.isArray(data.mindmap)
      ? data.mindmap
      : Array.isArray(data.mind_map)
        ? data.mind_map
        : Array.isArray(data.mindMap)
          ? data.mindMap
          : [];
    const cards = Array.isArray(data.flashcards)
      ? data.flashcards
      : Array.isArray(data.flash_cards)
        ? data.flash_cards
        : Array.isArray(data.cards)
          ? data.cards
          : [];

    if (!summary && !chapters.length && !points.length && !quotes.length && !mind.length && !cards.length) {
      return null;
    }

    const lines = [];
    if (summary) lines.push('## 概要', '', summary, '');
    if (chapters.length) {
      lines.push('## 章节', '');
      for (const c of chapters) {
        const title = String((c && (c.title || c.name)) || '').trim();
        const ts = formatCueTime(c && (c.time ?? c.from ?? c.start));
        if (!title) continue;
        lines.push(ts ? `- [${ts}] ${title}` : `- ${title}`);
      }
      lines.push('');
    }
    if (points.length) {
      lines.push('## 要点', '');
      for (const p of points) {
        const t = String(p || '').trim();
        if (t) lines.push(`- ${t}`);
      }
      lines.push('');
    }
    if (quotes.length) {
      lines.push('## 金句', '');
      for (const q of quotes) {
        const text = String((q && (q.text || q.content || q.quote)) || '').trim();
        const ts = formatCueTime(q && (q.time ?? q.from ?? q.start));
        if (!text) continue;
        lines.push(ts ? `- [${ts}] ${text}` : `- ${text}`);
      }
      lines.push('');
    }
    if (mind.length) {
      lines.push('## 思维导图', '');
      for (const n of mind) {
        const text = String((n && (n.text || n.title || n.label || n.name)) || '').trim();
        if (!text) continue;
        let level = Number(n.level ?? n.depth ?? 1);
        if (!Number.isFinite(level)) level = 1;
        level = Math.max(0, Math.min(3, Math.floor(level)));
        const ts = formatCueTime(n && (n.time ?? n.from ?? n.start));
        const pad = '  '.repeat(level);
        lines.push(`${pad}- ${text}${ts ? ` · ${ts}` : ''}`);
      }
      lines.push('');
    }
    if (cards.length) {
      lines.push('## 闪卡', '');
      cards.forEach((c, i) => {
        const q = String((c && (c.q || c.question || c.front)) || '').trim();
        const a = String((c && (c.a || c.answer || c.back)) || '').trim();
        if (!q || !a) return;
        const ts = formatCueTime(c && (c.time ?? c.from ?? c.start));
        lines.push(`${i + 1}. **${q}**${ts ? ` · ${ts}` : ''}`, `   ${a}`, '');
      });
    }
    return lines.join('\n').trim() || null;
  }

  /**
   * Catalog harvest often yields minified / pretty JSON as bare text.
   * Prefer video-digest → markdown; else fence + pretty-print generic JSON.
   */
  function tryPrettyJsonFence(raw) {
    const s = String(raw || '').trim();
    if (s.length < 2) return null;
    if (s[0] !== '{' && s[0] !== '[') return null;
    if (s[0] === '{' && !/"[^"]+"\s*:/.test(s.slice(0, 400))) return null;
    const parsed = tryParseJson(s);
    if (parsed === null || typeof parsed !== 'object') return null;
    return '```json\n' + JSON.stringify(parsed, null, 2) + '\n```';
  }

  /** Drop glued fence lang: pythonDASHSCOPE_… / bashpython … — never strip `c` off `curl`. */
  function unglueCodeLangPrefix(body) {
    return String(body || '')
      .replace(
        /^(python|py|bash|shell|sh|javascript|typescript|json|html|css|sql|go|rust|java|ruby|php|yaml|yml|xml|swift|kotlin|dart|scala|lua|cpp|c\+\+|csharp|cs|ts|js|tsx|jsx|text|plaintext)(?=[A-Za-z_(])/i,
        '',
      )
      .replace(/^c(?=[A-Z_])/, '');
  }

  /** @param {string} src @returns {string} */
  function normalizeMarkdownSource(src) {
    let raw = String(src || '')
      .replace(/\r\n/g, '\n')
      .trim();
    if (!raw) return '';
    // API / copy dumps sometimes keep literal \n with almost no real newlines.
    const realNl = (raw.match(/\n/g) || []).length;
    if (realNl < 2 && /\\n/.test(raw)) {
      raw = raw.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
    }
    // Promote long / shell / URL double-backtick dumps to real fences (Qwen tip).
    // Short ``token`` stays for inlineMd. Must run before single-` eating leaves stray ticks.
    if (/``/.test(raw)) {
      raw = raw.replace(/``\s*([\s\S]*?)\s*``/g, (whole, body) => {
        const code = unglueCodeLangPrefix(String(body || '').trim());
        if (!code) return whole;
        const blocky =
          code.length >= 48 ||
          /\s/.test(code) ||
          /^https?:\/\//i.test(code) ||
          /^(curl|wget|npm|pnpm|yarn|pip|python|node|docker|git|ssh)\b/i.test(code) ||
          /\\\s*$/m.test(code) ||
          /(?:^|\n)(?:#{1,3}|>>>|\$)\s/.test(code);
        if (!blocky) return '`' + code + '`';
        // Optional leading info token: ``bash curl…`` / ``config.py CODE``
        const headed = code.match(/^([a-zA-Z0-9_.+-]+)\s+([\s\S]+)$/);
        if (
          headed &&
          (/^(python|py|bash|shell|sh|http|https|json|js|ts|javascript|typescript|sql|yaml|yml|html|css|text|config\.py)$/i.test(
            headed[1],
          ) ||
            /\.[a-z0-9]{1,8}$/i.test(headed[1]))
        ) {
          return `\n\`\`\`${headed[1]}\n${unglueCodeLangPrefix(headed[2].trim())}\n\`\`\`\n`;
        }
        return `\n\`\`\`\n${code}\n\`\`\`\n`;
      });
    }
    // One-line triple fences: ```lang body ``` → multiline.
    if ((raw.match(/\n/g) || []).length < 4 && /```/.test(raw)) {
      raw = raw.replace(
        /```([a-zA-Z0-9_.+-]*)[ \t]+([\s\S]*?)[ \t]*```/g,
        (whole, info, body) => {
          const code = unglueCodeLangPrefix(String(body || '').trim());
          if (!code || /\n/.test(body)) return whole;
          return `\n\`\`\`${info || ''}\n${code}\n\`\`\`\n`;
        },
      );
    }
    // Recover ATX headings / list markers smashed into one paragraph (normBlob / copy).
    // "买的。 ## 2月购买时机分析 二月…" → heading + body on separate lines.
    if ((raw.match(/\n/g) || []).length < 3 && /(?:^|\s)#{1,3}\s+\S/.test(raw)) {
      raw = raw
        .replace(/([^\n#])[ \t]+(#{1,3})[ \t]+([^\n]+)/g, (_, before, hashes, rest) => {
          const m = String(rest || '').match(/^(\S{1,48})(?:\s+(.+))?$/);
          // CJK titles are usually one run without spaces; keep following prose as body.
          if (m && m[2] && /[\u3400-\u9fff]/.test(m[1])) {
            return `${before}\n\n${hashes} ${m[1]}\n\n${m[2]}`;
          }
          return `${before}\n\n${hashes} ${rest}`;
        })
        .replace(/([^\n])[ \t]+([-*•·▪◦])[ \t]+(?=\S)/g, '$1\n$2 ')
        .replace(/([^\n])[ \t]+(\d+[.)、．])[ \t]*(?=\S)/g, '$1\n$2 ');
    }
    const overview = tryOverviewToMarkdown(raw);
    if (overview) return overview;
    if (/^```/.test(raw)) return raw;
    const fenced = tryPrettyJsonFence(raw);
    if (fenced) return fenced;
    return raw;
  }

  /** @param {string} src @returns {string} HTML */
  function renderMarkdownLite(src) {
    const raw = normalizeMarkdownSource(src);
    if (!raw) return '';
    const lines = raw.split('\n');
    const out = [];
    let i = 0;
    let para = [];
    let listType = '';
    let listItems = [];

    function flushPara() {
      if (!para.length) return;
      // CJK answers often omit blank lines between blocks — keep line breaks.
      const body = para.some(hasCjk)
        ? para.map((x) => inlineMd(x)).join('<br>')
        : inlineMd(para.join(' '));
      out.push('<p>' + body + '</p>');
      para = [];
    }
    function flushList() {
      if (!listItems.length) return;
      const tag = listType === 'ol' ? 'ol' : 'ul';
      out.push(
        '<' +
          tag +
          '>' +
          listItems.map((x) => '<li>' + inlineMd(x) + '</li>').join('') +
          '</' +
          tag +
          '>',
      );
      listItems = [];
      listType = '';
    }

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        flushPara();
        flushList();
        i += 1;
        continue;
      }
      // Timed cue lines — keep one row each (para.join would squash transcripts).
      const cue = trimmed.match(/^\[(\d{1,3}:\d{2}(?::\d{2})?(?:\.\d{1,3})?)\]\s*(.*)$/);
      if (cue) {
        flushPara();
        flushList();
        out.push(
          '<p class="md-cue"><span class="md-cue-t">[' +
            esc(cue[1]) +
            ']</span> ' +
            inlineMd(cue[2] || '') +
            '</p>',
        );
        i += 1;
        continue;
      }
      // Fenced code (supports same-line ```lang body ``` after normalize).
      if (/^```/.test(trimmed)) {
        flushPara();
        flushList();
        const same = trimmed.match(/^```([^\n`]*)\s+([\s\S]*?)```\s*$/);
        if (same && String(same[2] || '').trim()) {
          out.push(
            '<pre><code>' + esc(unglueCodeLangPrefix(String(same[2]).trim())) + '</code></pre>',
          );
          i += 1;
          continue;
        }
        i += 1;
        const code = [];
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          code.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        out.push(
          '<pre><code>' + esc(unglueCodeLangPrefix(code.join('\n'))) + '</code></pre>',
        );
        continue;
      }
      // Block math $$...$$
      if (/^\$\$/.test(trimmed)) {
        flushPara();
        flushList();
        if (/^\$\$.+\$\$$/.test(trimmed) && trimmed.length > 4) {
          out.push(
            '<div class="md-math-block" translate="no">' +
              esc(trimmed.slice(2, -2).trim()) +
              '</div>',
          );
          i += 1;
          continue;
        }
        i += 1;
        const math = [];
        while (i < lines.length && !/\$\$/.test(lines[i])) {
          math.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        out.push(
          '<div class="md-math-block" translate="no">' + esc(math.join('\n').trim()) + '</div>',
        );
        continue;
      }
      // GFM table: header + separator + rows
      if (
        trimmed.includes('|') &&
        i + 1 < lines.length &&
        isTableSep(lines[i + 1].trim())
      ) {
        flushPara();
        flushList();
        const header = splitTableRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|') && !isTableSep(lines[i].trim())) {
          rows.push(splitTableRow(lines[i].trim()));
          i += 1;
        }
        const thead =
          '<thead><tr>' +
          header.map((c) => '<th>' + inlineMd(c) + '</th>').join('') +
          '</tr></thead>';
        const tbody =
          '<tbody>' +
          rows
            .map(
              (r) =>
                '<tr>' +
                header.map((_, idx) => '<td>' + inlineMd(r[idx] || '') + '</td>').join('') +
                '</tr>',
            )
            .join('') +
          '</tbody>';
        out.push(
          '<div class="md-table-wrap"><table class="md-table">' + thead + tbody + '</table></div>',
        );
        continue;
      }
      // Headings: allow missing space after # (##标题)
      const h = trimmed.match(/^(#{1,3})\s*(.+)$/);
      if (h && h[2] && !/^#/.test(h[2])) {
        flushPara();
        flushList();
        const level = h[1].length;
        out.push('<h' + level + '>' + inlineMd(h[2].trim()) + '</h' + level + '>');
        i += 1;
        continue;
      }
      // Blockquote
      const bq = trimmed.match(/^>\s?(.*)$/);
      if (bq) {
        flushPara();
        flushList();
        const quote = [bq[1]];
        i += 1;
        while (i < lines.length) {
          const n = lines[i].trim();
          const m = n.match(/^>\s?(.*)$/);
          if (!m) break;
          quote.push(m[1]);
          i += 1;
        }
        out.push('<blockquote>' + quote.map((x) => inlineMd(x)).join('<br>') + '</blockquote>');
        continue;
      }
      // Unordered lists. ASCII -/* need a following space so **bold** is not a bullet.
      // Unicode bullets (• · ▪ ◦) allow optional space (CN agents).
      const ulAscii = trimmed.match(/^[-*]\s+(.+)$/);
      const ulUni = !ulAscii && trimmed.match(/^[•·▪◦]\s*(.+)$/);
      const ulBody = (ulAscii && ulAscii[1]) || (ulUni && ulUni[1]) || '';
      if (ulBody) {
        flushPara();
        if (listType && listType !== 'ul') flushList();
        listType = 'ul';
        listItems.push(ulBody);
        i += 1;
        continue;
      }
      // Ordered lists: 1. 1) 1、 1． — space optional.
      const ol = trimmed.match(/^(\d+)[.)、．]\s*(.+)$/);
      if (ol && ol[2]) {
        flushPara();
        if (listType && listType !== 'ol') flushList();
        listType = 'ol';
        listItems.push(ol[2]);
        i += 1;
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        flushPara();
        flushList();
        out.push('<hr/>');
        i += 1;
        continue;
      }
      flushList();
      // Keep “**方案 A**…” style lines as their own paragraphs.
      if (looksStandaloneLine(trimmed) || (para.length && looksStandaloneLine(para[para.length - 1]))) {
        flushPara();
      }
      para.push(trimmed);
      if (looksStandaloneLine(trimmed)) flushPara();
      i += 1;
    }
    flushPara();
    flushList();
    return out.join('') || '<p>' + inlineMd(raw) + '</p>';
  }

  /** @type {Promise<any> | null} */
  let katexLoad = null;

  function katexAssetUrl(rel) {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
        return chrome.runtime.getURL(`src/vendor/katex/${rel}`);
      }
    } catch {
      /* ignore */
    }
    return `src/vendor/katex/${rel}`;
  }

  function ensureKatexCss() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('lookon-katex-css')) return;
    const link = document.createElement('link');
    link.id = 'lookon-katex-css';
    link.rel = 'stylesheet';
    link.href = katexAssetUrl('katex.min.css');
    (document.head || document.documentElement).appendChild(link);
  }

  function loadKatex() {
    if (typeof globalThis !== 'undefined' && globalThis.katex) {
      return Promise.resolve(globalThis.katex);
    }
    if (katexLoad) return katexLoad;
    if (typeof document === 'undefined') {
      return Promise.reject(new Error('no_document'));
    }
    ensureKatexCss();
    katexLoad = new Promise((resolve, reject) => {
      const existing = document.getElementById('lookon-katex-js');
      if (existing) {
        const wait = () => {
          if (globalThis.katex) resolve(globalThis.katex);
          else setTimeout(wait, 20);
        };
        wait();
        return;
      }
      const script = document.createElement('script');
      script.id = 'lookon-katex-js';
      script.src = katexAssetUrl('katex.min.js');
      script.async = true;
      script.onload = () => {
        if (globalThis.katex) resolve(globalThis.katex);
        else reject(new Error('katex_missing'));
      };
      script.onerror = () => reject(new Error('katex_load_failed'));
      (document.head || document.documentElement).appendChild(script);
    }).catch((err) => {
      katexLoad = null;
      throw err;
    });
    return katexLoad;
  }

  /**
   * On-demand KaTeX for .md-math / .md-math-block produced by renderMarkdownLite.
   * No-op when no math nodes; fails soft if KaTeX cannot load.
   * @param {ParentNode | null | undefined} root
   * @returns {Promise<number>} rendered node count
   */
  async function enhanceMath(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return 0;
    const nodes = [...root.querySelectorAll('.md-math, .md-math-block')].filter(
      (el) => !el.dataset?.mathDone && !el.querySelector?.('.katex'),
    );
    if (!nodes.length) return 0;
    let katex;
    try {
      katex = await loadKatex();
    } catch {
      return 0;
    }
    let n = 0;
    for (const el of nodes) {
      const tex = String(el.textContent || '').trim();
      if (!tex) continue;
      const displayMode = el.classList?.contains('md-math-block');
      try {
        katex.render(tex, el, {
          displayMode: !!displayMode,
          throwOnError: false,
          strict: 'ignore',
          trust: false,
        });
        if (el.dataset) el.dataset.mathDone = '1';
        n += 1;
      } catch {
        /* keep escaped source */
      }
    }
    return n;
  }

  /**
   * Render markdown then enhance math in-place on the host element.
   * @param {Element} el
   * @param {string} src
   */
  function renderMarkdownLiteInto(el, src) {
    if (!el) return;
    el.innerHTML = renderMarkdownLite(src);
    void enhanceMath(el);
  }

  root.LookonMdLite = {
    renderMarkdownLite,
    renderMarkdownLiteInto,
    enhanceMath,
    loadKatex,
    normalizeMarkdownSource,
    tryOverviewToMarkdown,
    formatCueTime,
    esc,
    inlineMd,
  };
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
