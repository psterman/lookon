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
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  t = t.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return t;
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
        '>'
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
