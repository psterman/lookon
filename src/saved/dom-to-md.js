/**
 * Shared DOM → Markdown for web AI answer capture.
 * Classic IIFE so content-script inject order stays simple.
 * Exposes globalThis.LookonDomToMd and LookonSavedAdapters.readable.
 */
(() => {
  'use strict';

  const CHROME_SEL =
    'script,style,button,svg,canvas,video,audio,noscript,[data-lookon-saved],.lookon-saved-host,[data-testid="message-actions"],[data-testid^="action-bar-"],[data-cds="TurnStatus"],[data-find-omitted],.sr-only';

  function gfmCell(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .replace(/\|/g, '\\|')
      .trim();
  }

  function tableToGfm(table) {
    const rows = [];
    try {
      table.querySelectorAll('tr').forEach((tr) => {
        const cells = [...tr.querySelectorAll('th,td')].map((cell) =>
          gfmCell(cell.innerText || cell.textContent || ''),
        );
        if (cells.length) rows.push(cells);
      });
    } catch {
      return '';
    }
    if (!rows.length) return '';
    const width = Math.max(...rows.map((r) => r.length));
    const norm = rows.map((r) => {
      const out = r.slice();
      while (out.length < width) out.push('');
      return out;
    });
    const line = (cells) => `| ${cells.join(' | ')} |`;
    const header = norm[0];
    const sep = header.map(() => '---');
    const body = norm.slice(1);
    return `\n${[line(header), line(sep), ...body.map(line)].join('\n')}\n`;
  }

  function latexFromMathNode(node) {
    if (!node) return '';
    const attr =
      node.getAttribute?.('data-latex') ||
      node.getAttribute?.('data-expr') ||
      node.getAttribute?.('data-tex') ||
      node.getAttribute?.('data-math') ||
      '';
    if (attr && String(attr).trim()) return String(attr).trim();
    const ann =
      node.querySelector?.(
        'annotation[encoding="application/x-tex"], annotation[encoding="TeX"]',
      ) || null;
    if (ann) {
      const t = String(ann.textContent || '').trim();
      if (t) return t;
    }
    const aria = String(node.getAttribute?.('aria-label') || '').trim();
    if (aria && /[\\^_{}]/.test(aria)) return aria;
    // Katex often nests .katex-mathml; prefer tex annotation, else skip visual text.
    const nested = node.querySelector?.(
      '.katex annotation[encoding="application/x-tex"], mjx-assistive-mml annotation',
    );
    if (nested) {
      const t = String(nested.textContent || '').trim();
      if (t) return t;
    }
    return '';
  }

  function isDisplayMath(node) {
    if (!node) return false;
    if (node.matches?.('.katex-display, .math-display, .math-block, [data-display="true"]')) {
      return true;
    }
    if (node.closest?.('.katex-display, .math-display, .math-block')) return true;
    const tag = String(node.tagName || '').toLowerCase();
    if (tag === 'math' && node.getAttribute?.('display') === 'block') return true;
    return false;
  }

  function fenceLang(pre) {
    const code = pre.querySelector?.('code') || pre;
    const cls = String(code.className || pre.className || '');
    const m = cls.match(/(?:language|lang)-([a-z0-9_+-]+)/i);
    return m ? m[1] : '';
  }

  /**
   * Convert an answer/prompt DOM node into Markdown-ish text.
   * Keeps headings, lists, quotes, code fences, GFM tables, images, and LaTeX.
   */
  function domToMarkdown(node) {
    if (!node) return '';
    try {
      const doc = node.ownerDocument || document;
      const copy = node.cloneNode(true);
      copy.querySelectorAll(CHROME_SEL).forEach((n) => n.remove());

      // Math before other rewrites so katex trees are not flattened as junk glyphs.
      const mathSel = [
        '.katex-display',
        '.katex',
        'mjx-container',
        '.MathJax',
        '.math-inline',
        '.math-display',
        '.math-block',
        '[data-latex]',
        '[data-expr]',
        '[data-tex]',
        'math',
      ].join(',');
      copy.querySelectorAll(mathSel).forEach((el) => {
        // Prefer outermost katex-display / container; skip nested .katex inside display.
        if (el.matches?.('.katex') && el.closest?.('.katex-display, mjx-container')) return;
        if (el.matches?.('math') && el.closest?.('.katex, mjx-container, .MathJax')) return;
        const tex = latexFromMathNode(el);
        if (!tex) return;
        const display = isDisplayMath(el);
        const md = display ? `\n$$\n${tex}\n$$\n` : `$${tex}$`;
        el.replaceWith(doc.createTextNode(md));
      });

      copy.querySelectorAll('img').forEach((img) => {
        const src = String(img.getAttribute('src') || '').trim();
        if (!src || !/^https?:\/\//i.test(src)) {
          img.remove();
          return;
        }
        const alt = String(img.getAttribute('alt') || '')
          .replace(/[[\]]/g, '')
          .trim();
        img.replaceWith(doc.createTextNode(`![${alt}](${src})`));
      });

      copy.querySelectorAll('table').forEach((table) => {
        const md = tableToGfm(table);
        const holder = doc.createElement('div');
        holder.textContent = md || String(table.innerText || table.textContent || '');
        table.replaceWith(holder);
      });

      copy.querySelectorAll('pre').forEach((pre) => {
        const lang = fenceLang(pre);
        const body = String(pre.textContent || '').replace(/\n$/, '');
        pre.textContent = `\n\`\`\`${lang}\n${body}\n\`\`\`\n`;
      });

      copy.querySelectorAll('code').forEach((code) => {
        if (code.closest('pre')) return;
        const t = String(code.textContent || '').trim();
        if (!t) return;
        code.replaceWith(doc.createTextNode('`' + t.replace(/`/g, '\\`') + '`'));
      });

      copy.querySelectorAll('strong,b').forEach((n) => {
        const t = String(n.textContent || '').trim();
        n.replaceWith(doc.createTextNode(t ? `**${t}**` : ''));
      });
      copy.querySelectorAll('em,i').forEach((n) => {
        if (n.closest('em,i') !== n && n.parentElement?.closest?.('em,i')) return;
        const t = String(n.textContent || '').trim();
        n.replaceWith(doc.createTextNode(t ? `*${t}*` : ''));
      });

      copy.querySelectorAll('a[href]').forEach((a) => {
        const href = String(a.getAttribute('href') || '').trim();
        const t = String(a.textContent || '').replace(/\s+/g, ' ').trim();
        if (!t) {
          a.remove();
          return;
        }
        if (/^https?:\/\//i.test(href) && t !== href) {
          a.replaceWith(doc.createTextNode(`[${t}](${href})`));
        }
      });

      copy.querySelectorAll('h1,h2,h3,h4').forEach((n) => {
        const level = Math.min(3, Number(String(n.tagName || '').slice(1)) || 2);
        const t = String(n.textContent || '').trim();
        n.replaceWith(doc.createTextNode(t ? `\n${'#'.repeat(level)} ${t}\n` : '\n'));
      });

      copy.querySelectorAll('li').forEach((n) => {
        const t = String(n.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        const parent = n.parentElement;
        const ordered = parent && /^ol$/i.test(parent.tagName);
        n.textContent = t ? `${ordered ? '1. ' : '- '}${t}` : '';
      });

      copy.querySelectorAll('blockquote').forEach((n) => {
        const lines = String(n.textContent || '')
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => `> ${l}`);
        n.replaceWith(doc.createTextNode(lines.length ? `\n${lines.join('\n')}\n` : ''));
      });

      copy.querySelectorAll('br').forEach((n) => {
        n.replaceWith(doc.createTextNode('\n'));
      });
      copy.querySelectorAll('p,div,li,h1,h2,h3,h4,blockquote,tr,section,article').forEach((n) => {
        n.append('\n');
      });

      return String(copy.textContent || '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      return String(node.innerText || node.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
  }

  /** Alias used by existing adapters. */
  function readable(node) {
    return domToMarkdown(node);
  }

  /**
   * Strip Markdown chrome for search index / snippets while keeping words + TeX.
   * Manuscript in IDB stays untouched; only the derived search text is cleaned.
   */
  function toSearchText(raw) {
    let s = String(raw || '');
    if (!s) return '';
    // Fenced code: keep body, drop fences/lang.
    s = s.replace(/```[a-zA-Z0-9_.+-]*\s*([\s\S]*?)```/g, ' $1 ');
    // Images / links: keep alt or label text.
    s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, ' $1 ');
    s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, ' $1 ');
    // Math: keep TeX source without delimiters.
    s = s.replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ');
    s = s.replace(/(^|[^$\\])\$([^$\n]+?)\$/g, '$1 $2 ');
    // Headings / quotes / emphasis / inline code / list markers / table pipes.
    s = s.replace(/^#{1,6}\s+/gm, '');
    s = s.replace(/^>\s?/gm, '');
    s = s.replace(/`([^`]+)`/g, ' $1 ');
    s = s.replace(/(\*\*|__|\*|_|~~)/g, '');
    s = s.replace(/^\s*[-*+]\s+/gm, '');
    s = s.replace(/^\s*\d+[.)]\s+/gm, '');
    s = s.replace(/\|/g, ' ');
    s = s.replace(/\\([\\`*_{}[\]()#+\-.!|])/g, '$1');
    return s.replace(/\s+/g, ' ').trim();
  }

  const api = {
    domToMarkdown,
    readable,
    toSearchText,
    tableToGfm,
    gfmCell,
    latexFromMathNode,
  };

  const root =
    typeof globalThis !== 'undefined'
      ? globalThis
      : typeof window !== 'undefined'
        ? window
        : this;
  root.LookonDomToMd = api;
  root.LookonSavedAdapters = Object.assign(root.LookonSavedAdapters || {}, {
    readable,
    domToMarkdown,
    toSearchText,
  });
})();
