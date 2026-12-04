/** Pure helpers for composer @ mentions (tabs + templates). No chrome.*. */

/**
 * Find an active @query at caret.
 * Trigger: `@` at start or after whitespace; query = chars until caret (no spaces/newlines).
 * @param {string} text
 * @param {number} caret
 * @returns {{ start: number, end: number, query: string } | null}
 */
export function findAtQuery(text, caret) {
  const s = String(text || '');
  const pos = Math.max(0, Math.min(Number(caret) || 0, s.length));
  const before = s.slice(0, pos);
  const at = before.lastIndexOf('@');
  if (at < 0) return null;
  if (at > 0 && !/[\s\n\r]/.test(before.charAt(at - 1))) return null;
  const query = before.slice(at + 1);
  if (/[\s\n\r]/.test(query)) return null;
  return { start: at, end: pos, query };
}

/**
 * @param {string} text
 * @param {{ start: number, end: number }} range
 * @param {string} insert
 */
export function replaceAtRange(text, range, insert) {
  const s = String(text || '');
  const start = Math.max(0, Number(range && range.start) || 0);
  const end = Math.max(start, Number(range && range.end) || start);
  const next = s.slice(0, start) + String(insert || '') + s.slice(end);
  const caret = start + String(insert || '').length;
  return { text: next, caret };
}

/**
 * Normalize open-tab records for the mention menu.
 * @param {Array<{ id?: number, title?: string, url?: string, favIconUrl?: string, active?: boolean, windowId?: number }>|null|undefined} tabs
 */
export function normalizeMentionTabs(tabs) {
  const list = Array.isArray(tabs) ? tabs : [];
  const out = [];
  const seen = new Set();
  for (const tab of list) {
    if (!tab || tab.id == null) continue;
    const id = Number(tab.id);
    if (!Number.isFinite(id) || seen.has(id)) continue;
    const url = String(tab.url || '').trim();
    if (!/^https?:\/\//i.test(url)) continue;
    seen.add(id);
    out.push({
      kind: 'tab',
      id,
      title: String(tab.title || '').trim() || url,
      url,
      favIconUrl: String(tab.favIconUrl || '').trim(),
      active: !!tab.active,
      windowId: tab.windowId != null ? Number(tab.windowId) : null,
    });
  }
  out.sort((a, b) => Number(b.active) - Number(a.active) || a.title.localeCompare(b.title, 'zh'));
  return out.slice(0, 40);
}

/**
 * Subtitle for a template row — never expose magic tokens like __page_interpret__.
 * Prefers an explicit human preview; otherwise truncates plain prompt text.
 * @param {{ prompt?: string, preview?: string }|null|undefined} item
 * @param {number} [max]
 */
export function mentionTplSubtitle(item, max = 64) {
  const lim = Math.max(8, Number(max) || 64);
  const preview = String((item && item.preview) || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (preview && !/^__[a-z0-9_]+__$/i.test(preview)) {
    return preview.length > lim ? preview.slice(0, lim) + '…' : preview;
  }
  const raw = String((item && item.prompt) || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw || /^__[a-z0-9_]+__$/i.test(raw)) return '';
  return raw.length > lim ? raw.slice(0, lim) + '…' : raw;
}

/**
 * Split templates into built-in vs custom folders (custom tags as subdirs).
 * @param {Array<{ id?: string, builtin?: boolean, tagId?: string }>} templates
 * @param {Array<{ id?: string, label?: string }>|null|undefined} tags
 */
export function groupTemplatesByFolder(templates, tags) {
  const list = Array.isArray(templates) ? templates : [];
  const tagList = Array.isArray(tags) ? tags : [];
  const builtin = [];
  const mine = [];
  /** @type {Map<string, { id: string, label: string, items: any[] }>} */
  const byTag = new Map();
  tagList.forEach((tag) => {
    const id = String((tag && tag.id) || '').trim();
    if (!id) return;
    byTag.set(id, {
      id,
      label: String((tag && tag.label) || id).trim() || id,
      items: [],
    });
  });
  list.forEach((tpl) => {
    if (!tpl) return;
    if (tpl.builtin) {
      builtin.push(tpl);
      return;
    }
    const tagId = String(tpl.tagId || '').trim();
    const folder = tagId ? byTag.get(tagId) : null;
    if (folder) folder.items.push(tpl);
    else mine.push(tpl);
  });
  return {
    builtin,
    mine,
    tags: tagList
      .map((tag) => byTag.get(String((tag && tag.id) || '').trim()))
      .filter(Boolean),
  };
}

/**
 * Normalize template records for the mention menu.
 * @param {Array<{ id?: string, label?: string, prompt?: string, preview?: string, builtin?: boolean, tagId?: string }>|null|undefined} templates
 */
export function normalizeMentionTemplates(templates) {
  const list = Array.isArray(templates) ? templates : [];
  return list
    .filter((t) => t && String(t.id || '').trim() && String(t.prompt || '').trim())
    .slice(0, 40)
    .map((t) => ({
      kind: 'tpl',
      id: String(t.id),
      label: String(t.label || t.id).trim().slice(0, 40),
      prompt: String(t.prompt || ''),
      preview: String(t.preview || '').trim(),
      builtin: !!t.builtin,
      tagId: String(t.tagId || '').trim(),
    }));
}

/**
 * Case-insensitive substring filter across title/url/label/prompt.
 * @param {Array<{ title?: string, url?: string, label?: string, prompt?: string, id?: string|number }>} items
 * @param {string} query
 */
export function filterMentionItems(items, query) {
  const list = Array.isArray(items) ? items : [];
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) return list.slice();
  return list.filter((item) => {
    const hay = [item.title, item.url, item.label, item.prompt, item.id]
      .map((x) => String(x || '').toLowerCase())
      .join('\n');
    return hay.includes(q);
  });
}

/**
 * Build grounded page text from one or more quoted tab extracts.
 * @param {Array<{ title?: string, url?: string, text?: string }>} pages
 * @param {number} [maxChars]
 */
export function joinQuotedTabTexts(pages, maxChars = 48_000) {
  const parts = [];
  for (const p of Array.isArray(pages) ? pages : []) {
    const title = String((p && p.title) || '').trim() || 'Untitled';
    const url = String((p && p.url) || '').trim();
    const text = String((p && p.text) || '').trim();
    if (!text) continue;
    parts.push(`【${title}】${url ? `\n${url}` : ''}\n${text}`);
  }
  const joined = parts.join('\n\n---\n\n');
  if (joined.length <= maxChars) return joined;
  return joined.slice(0, maxChars) + '\n\n…(正文已截断)';
}

/**
 * Display label for quoted tabs chip / chat quote card.
 * @param {Array<{ title?: string }>} tabs
 */
export function quoteTabsLabel(tabs) {
  const list = (Array.isArray(tabs) ? tabs : [])
    .map((t) => String((t && t.title) || '').trim())
    .filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return list[0].length > 72 ? list[0].slice(0, 72) + '…' : list[0];
  const head = list[0].length > 36 ? list[0].slice(0, 36) + '…' : list[0];
  return `${head} +${list.length - 1}`;
}

/** Max text files / bytes / chars for @ upload. */
export const MENTION_FILE_MAX_COUNT = 3;
export const MENTION_FILE_MAX_BYTES = 200_000;
export const MENTION_FILE_MAX_CHARS = 24_000;
/** Max images for vision lanes (upload / screenshot chips). */
export const MENTION_IMAGE_MAX_COUNT = 3;
export const MENTION_IMAGE_MAX_BYTES = 2_000_000;

const IMAGE_FILE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);

const TEXT_FILE_EXTS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'tsv',
  'log',
  'yml',
  'yaml',
  'xml',
  'html',
  'htm',
  'css',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'swift',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'php',
  'sh',
  'bat',
  'ps1',
  'sql',
  'ini',
  'toml',
  'env',
  'conf',
  'cfg',
  'rtf',
]);

/**
 * @param {string} name
 * @param {string} [mime]
 */
export function isTextMentionFile(name, mime) {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('text/')) return true;
  if (
    m === 'application/json' ||
    m === 'application/xml' ||
    m === 'application/javascript' ||
    m === 'application/x-javascript' ||
    m === 'application/typescript'
  ) {
    return true;
  }
  const base = String(name || '')
    .trim()
    .toLowerCase()
    .split(/[/\\]/)
    .pop();
  const ext = base && base.includes('.') ? base.split('.').pop() : '';
  return TEXT_FILE_EXTS.has(String(ext || ''));
}

/**
 * @param {string} name
 * @param {string} [mime]
 */
export function isImageMentionFile(name, mime) {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('image/')) return true;
  const base = String(name || '')
    .trim()
    .toLowerCase()
    .split(/[/\\]/)
    .pop();
  const ext = base && base.includes('.') ? base.split('.').pop() : '';
  return IMAGE_FILE_EXTS.has(String(ext || ''));
}

/**
 * @param {Array<{ name?: string }>} images
 */
export function quoteImagesLabel(images) {
  return quoteFilesLabel(images);
}

/**
 * @param {Array<{ name?: string, text?: string }>} files
 * @param {number} [maxChars]
 */
export function joinQuotedFileTexts(files, maxChars = 48_000) {
  const parts = [];
  for (const f of Array.isArray(files) ? files : []) {
    const name = String((f && f.name) || 'file').trim() || 'file';
    const text = String((f && f.text) || '').trim();
    if (!text) continue;
    parts.push(`【文件 ${name}】\n${text}`);
  }
  const joined = parts.join('\n\n---\n\n');
  if (joined.length <= maxChars) return joined;
  return joined.slice(0, maxChars) + '\n\n…(正文已截断)';
}

/**
 * @param {Array<{ name?: string }>} files
 */
export function quoteFilesLabel(files) {
  const list = (Array.isArray(files) ? files : [])
    .map((f) => String((f && f.name) || '').trim())
    .filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return list[0].length > 72 ? list[0].slice(0, 72) + '…' : list[0];
  const head = list[0].length > 36 ? list[0].slice(0, 36) + '…' : list[0];
  return `${head} +${list.length - 1}`;
}
