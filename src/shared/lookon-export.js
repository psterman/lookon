/**
 * One-way Lookon export helpers (Markdown / JSON / Obsidian URI).
 * Side-effect module: sets globalThis.LookonExport (classic rails + ES imports).
 */
(function (root) {
  'use strict';

  function trim(s, max) {
    const t = String(s || '').trim();
    if (!max || t.length <= max) return t;
    return t.slice(0, max).replace(/\s+$/, '') + '…';
  }

  function safeFilename(name, fallback) {
    const base = String(name || fallback || 'lookon')
      .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    return base || fallback || 'lookon';
  }

  function yamlEscape(s) {
    return String(s || '')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, ' ');
  }

  function frontmatter(fields) {
    const lines = ['---'];
    for (const [k, v] of Object.entries(fields || {})) {
      if (v == null || v === '') continue;
      if (typeof v === 'number' || typeof v === 'boolean') lines.push(`${k}: ${v}`);
      else lines.push(`${k}: "${yamlEscape(v)}"`);
    }
    lines.push('---', '');
    return lines.join('\n');
  }

  function ts(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  /**
   * @param {{ title?: string, url?: string, summary?: string, body?: string, kind?: string, notes?: Array<{t?:number,text?:string}>, answer?: string, at?: string, columnKey?: string, sourceMeta?: object }} doc
   */
  function formatClipMarkdown(doc) {
    const d = doc && typeof doc === 'object' ? doc : {};
    const title = trim(d.title, 200) || '（无标题）';
    const kind = String(d.kind || d.mode || 'page_summary');
    const head = frontmatter({
      title,
      url: d.url || '',
      kind,
      column: d.columnKey || '',
      exported: new Date().toISOString(),
      source: 'lookon',
    });
    const lines = [head, `# ${title}`, ''];
    if (d.url) lines.push(`来源：${d.url}`, '');
    if (d.summary) {
      lines.push('## 摘要', '', trim(d.summary, 2000), '');
    }
    if (d.body) {
      lines.push('## 正文 / 笔记', '', String(d.body).trim(), '');
    }
    if (d.answer) {
      lines.push('## AI 解读', '', String(d.answer).trim(), '');
    }
    const notes = Array.isArray(d.notes) ? d.notes : [];
    if (notes.length) {
      lines.push('## 时间戳笔记', '');
      for (const n of notes) {
        const stamp = n && n.t != null ? ts(n.t) : '';
        const text = trim(n && n.text, 4000);
        if (!text) continue;
        lines.push(stamp ? `- **${stamp}** ${text}` : `- ${text}`);
      }
      lines.push('');
    }
    return lines.join('\n').trim() + '\n';
  }

  function formatClipJson(doc) {
    const d = doc && typeof doc === 'object' ? doc : {};
    return JSON.stringify(
      {
        schema: 'lookon-export/v1',
        exportedAt: new Date().toISOString(),
        kind: d.kind || d.mode || 'page_summary',
        title: d.title || '',
        url: d.url || '',
        summary: d.summary || '',
        body: d.body || '',
        answer: d.answer || '',
        columnKey: d.columnKey || '',
        notes: Array.isArray(d.notes) ? d.notes : [],
        sourceMeta: d.sourceMeta && typeof d.sourceMeta === 'object' ? d.sourceMeta : undefined,
        at: d.at || undefined,
      },
      null,
      2,
    );
  }

  /**
   * @param {{ title?: string, url?: string, notes?: Array<{t?:number,text?:string,createdAt?:number}> }} opts
   */
  function formatSubtitleNotesMarkdown(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const title = trim(o.title, 200) || '字幕笔记';
    const notes = Array.isArray(o.notes) ? o.notes.slice() : [];
    notes.sort((a, b) => (Number(a?.t) || 0) - (Number(b?.t) || 0));
    return formatClipMarkdown({
      title,
      url: o.url || '',
      kind: 'subtitle_note',
      notes,
      body: notes.length ? '' : '（暂无笔记）',
    });
  }

  /**
   * Align with saved-core human export shape; keep independent for one-way push.
   * @param {Array<object>} records
   */
  function formatSavedMarkdown(records) {
    const rows = Array.isArray(records) ? records : [];
    const lines = [
      '# Lookon saved',
      '',
      `exported: ${new Date().toISOString()}`,
      `count: ${rows.length}`,
      '',
    ];
    rows.forEach((r, i) => {
      const title = trim(r?.question || r?.title || 'saved', 120);
      lines.push(`## ${i + 1}. ${title}`);
      if (r?.platform) lines.push(`- platform: ${r.platform}`);
      if (r?.url) lines.push(`- url: ${r.url}`);
      if (r?.messageId) lines.push(`- messageId: ${r.messageId}`);
      lines.push('');
      lines.push(String(r?.answer || r?.locator?.quote || '').trim());
      lines.push('');
    });
    return lines.join('\n');
  }

  function formatSavedJson(records) {
    const rows = Array.isArray(records) ? records : [];
    return JSON.stringify(
      {
        schema: 'lookon-saved-export/v1',
        exportedAt: new Date().toISOString(),
        count: rows.length,
        records: rows,
      },
      null,
      2,
    );
  }

  /**
   * Page / reader interpret export.
   * @param {{ title?: string, url?: string, summary?: string, answer?: string, question?: string }} doc
   */
  function formatInterpretMarkdown(doc) {
    const d = doc && typeof doc === 'object' ? doc : {};
    return formatClipMarkdown({
      title: d.title || 'AI 解读',
      url: d.url || '',
      kind: 'page_interpret',
      summary: d.summary || d.question || '',
      answer: d.answer || d.body || '',
    });
  }

  function obsidianUri(title, body) {
    const name = encodeURIComponent(safeFilename(title, 'Lookon'));
    const content = encodeURIComponent(String(body || ''));
    return `obsidian://new?name=${name}&content=${content}`;
  }

  /**
   * Try Obsidian URI; fall back to clipboard.
   * @returns {Promise<{ ok: boolean, via: 'uri'|'clipboard'|'fail', error?: string }>}
   */
  async function pushToObsidian(title, body) {
    const md = String(body || '');
    const uri = obsidianUri(title, md);
    try {
      if (typeof location !== 'undefined' && /^https?:/i.test(location.protocol || '')) {
        // Pages / portal: open URI scheme
        const a = document.createElement('a');
        a.href = uri;
        a.rel = 'noopener';
        document.documentElement.appendChild(a);
        a.click();
        a.remove();
        return { ok: true, via: 'uri' };
      }
      if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
        await chrome.tabs.create({ url: uri, active: false });
        return { ok: true, via: 'uri' };
      }
      if (typeof window !== 'undefined') {
        window.location.href = uri;
        return { ok: true, via: 'uri' };
      }
    } catch (e) {
      /* fall through to clipboard */
      try {
        if (navigator?.clipboard?.writeText) {
          await navigator.clipboard.writeText(md);
          return { ok: true, via: 'clipboard', error: String((e && e.message) || e || '') };
        }
      } catch (e2) {
        return { ok: false, via: 'fail', error: String((e2 && e2.message) || e2 || e || '') };
      }
    }
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(md);
        return { ok: true, via: 'clipboard' };
      }
    } catch (e) {
      return { ok: false, via: 'fail', error: String((e && e.message) || e || '') };
    }
    return { ok: false, via: 'fail', error: 'no_clipboard' };
  }

  function downloadText(filename, text, mime) {
    const name = safeFilename(filename, 'lookon.txt');
    const blob = new Blob([String(text || '')], {
      type: mime || 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  }

  const api = {
    trim,
    safeFilename,
    frontmatter,
    ts,
    formatClipMarkdown,
    formatClipJson,
    formatSubtitleNotesMarkdown,
    formatSavedMarkdown,
    formatSavedJson,
    formatInterpretMarkdown,
    obsidianUri,
    pushToObsidian,
    downloadText,
  };

  root.LookonExport = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
