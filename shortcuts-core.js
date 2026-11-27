/** chrome.commands display helpers (no DOM chrome.* side effects beyond getAll). */

export const COMMAND_FALLBACK = {
  open_side_panel: { nameKey: 'cmdOpenSide', suggested: 'Alt+K' },
  summarize_page: { nameKey: 'cmdSummarize', suggested: 'Alt+S' },
  translate_page: { nameKey: 'cmdTranslate', suggested: 'Alt+T' },
};

export function formatShortcut(s) {
  if (!s) return '';
  return String(s)
    .replace(/Command/g, '⌘')
    .replace(/Ctrl/g, 'Ctrl')
    .replace(/Alt/g, 'Alt')
    .replace(/Shift/g, 'Shift')
    .replace(/\+/g, ' + ');
}

/** @param {Array<{ name?: string, shortcut?: string, description?: string }>|null|undefined} all */
export function commandsByName(all) {
  const map = Object.create(null);
  (all || []).forEach((c) => {
    if (c && c.name) map[c.name] = c;
  });
  return map;
}

/**
 * @param {HTMLElement|null} host
 * @param {Record<string, { shortcut?: string, description?: string }>|null} map
 * @param {{
 *   t?: (key: string, vars?: Record<string, string>) => string,
 * }} [opts]
 */
export function paintCommandList(host, map, opts) {
  if (!host) return;
  host.innerHTML = '';
  const tr = (opts && opts.t) || ((k, vars) => {
    if (k === 'cmdSuggested' && vars && vars.k) return `建议 ${vars.k}`;
    const fb = {
      cmdOpenSide: '打开过目侧栏',
      cmdSummarize: '用过目解读当前页',
      cmdTranslate: '翻译当前页（按界面语言）',
    };
    return fb[k] || k;
  });
  Object.keys(COMMAND_FALLBACK).forEach((id) => {
    const cmd = (map && map[id]) || {};
    const meta = COMMAND_FALLBACK[id];
    const shortcut = cmd.shortcut || '';
    const row = document.createElement('div');
    row.className = 'cmd-row';
    const left = document.createElement('div');
    left.className = 'cmd-meta';
    const name = document.createElement('div');
    name.className = 'cmd-name';
    name.textContent = tr(meta.nameKey);
    left.appendChild(name);
    const kbd = document.createElement('div');
    kbd.className = 'cmd-kbd' + (shortcut ? '' : ' is-empty');
    kbd.textContent = shortcut
      ? formatShortcut(shortcut)
      : tr('cmdSuggested', { k: meta.suggested });
    row.appendChild(left);
    row.appendChild(kbd);
    host.appendChild(row);
  });
}
