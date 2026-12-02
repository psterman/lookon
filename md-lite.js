/** Tiny Markdown → safe HTML for AI chat bubbles. No dependency. */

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
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Inline math $...$ (no newlines); keep readable without KaTeX.
  t = t.replace(
    /(^|[^$\\])\$([^$\n]+?)\$(?!\$)/g,
    '$1<span class="md-math" translate="no">$2</span>',
  );
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  t = t.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
  );
  return t;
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

/** @param {string} src @returns {string} HTML */
export function renderMarkdownLite(src) {
  const raw = String(src || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return '';
  const lines = raw.split('\n');
  const out = [];
  let i = 0;
  let para = [];
  let listType = '';
  let listItems = [];

  function flushPara() {
    if (!para.length) return;
    out.push('<p>' + inlineMd(para.join(' ')) + '</p>');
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
    // Fenced code
    if (/^```/.test(trimmed)) {
      flushPara();
      flushList();
      i += 1;
      const code = [];
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        code.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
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
      out.push('<div class="md-table-wrap"><table class="md-table">' + thead + tbody + '</table></div>');
      continue;
    }
    const h = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (h) {
      flushPara();
      flushList();
      const level = h[1].length;
      out.push('<h' + level + '>' + inlineMd(h[2]) + '</h' + level + '>');
      i += 1;
      continue;
    }
    const ul = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ul) {
      flushPara();
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(ul[1]);
      i += 1;
      continue;
    }
    const ol = trimmed.match(/^\d+[.)、]\s+(.+)$/);
    if (ol) {
      flushPara();
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(ol[1]);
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
    para.push(trimmed);
    i += 1;
  }
  flushPara();
  flushList();
  return out.join('') || '<p>' + inlineMd(raw) + '</p>';
}
