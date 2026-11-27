/** Lookon chat UI prefs (pure). */

export const REOPEN_KEY = 'lookon_reopen_mode';
export const SCROLL_KEY = 'lookon_scroll_mode';
export const STREAM_FX_KEY = 'lookon_stream_fx';
export const AUTO_QUOTE_KEY = 'lookon_auto_quote';
export const QUOTE_SELECTION_KEY = 'lookon_quoted_selection';
export const SESSION_KEY = 'lookon_live_session';
export const REOPEN_AUTO_MS = 10 * 60 * 1000;

/** @param {unknown} raw @returns {'auto'|'always'|'new'} */
export function reopenMode(raw) {
  const s = String(raw || '');
  if (s === 'always' || s === 'new') return s;
  return 'auto';
}

/** @param {unknown} raw @returns {'pause'|'follow'} */
export function scrollMode(raw) {
  return String(raw || '') === 'follow' ? 'follow' : 'pause';
}

/** @param {unknown} raw @returns {'classic'|'plain'} */
export function streamFxMode(raw) {
  return String(raw || '') === 'plain' ? 'plain' : 'classic';
}

/** Pref default: off. */
export function autoQuoteEnabled(raw) {
  return raw === true;
}

export const MSG_FONT_KEY = 'lookon_msg_font';
export const APPEARANCE_KEY = 'lookon_appearance';
export const MSG_FONT_STEPS = [
  { id: 'sm', px: 13 },
  { id: 'md', px: 15 },
  { id: 'lg', px: 17 },
  { id: 'xl', px: 19 },
];

/** @param {unknown} raw @returns {'sm'|'md'|'lg'|'xl'} */
export function msgFontMode(raw) {
  const s = String(raw || '');
  if (s === 'sm' || s === 'lg' || s === 'xl') return s;
  return 'md';
}

/** @param {unknown} raw @returns {'light'|'dark'} */
export function appearanceMode(raw) {
  return String(raw || '') === 'dark' ? 'dark' : 'light';
}

/** @param {unknown} raw */
export function msgFontPx(raw) {
  const id = msgFontMode(raw);
  const hit = MSG_FONT_STEPS.find((x) => x.id === id);
  return hit ? hit.px : 15;
}

/** Template sidebar pin layout (order + pinned≤TPL_SIDEBAR_MAX). */
export const TPL_LAYOUT_KEY = 'lookon_tpl_layout';
export const TPL_SIDEBAR_MAX = 5;

/**
 * @param {unknown} raw
 * @param {string[]} ids current template ids in default order
 * @returns {{ id: string, pinned: boolean }[]}
 */
export function normalizeTplLayout(raw, ids) {
  const known = (Array.isArray(ids) ? ids : []).map(String).filter(Boolean);
  const knownSet = new Set(known);
  const list = Array.isArray(raw) && raw.length ? raw : null;
  if (!list) {
    return known.map((id, i) => ({ id, pinned: i < TPL_SIDEBAR_MAX }));
  }
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const id = String((item && item.id) || '').trim();
    if (!id || seen.has(id) || !knownSet.has(id)) continue;
    seen.add(id);
    out.push({ id, pinned: !!(item && item.pinned) });
  }
  for (const id of known) {
    if (seen.has(id)) continue;
    out.push({ id, pinned: false });
  }
  let pinned = 0;
  return out.map((x) => {
    if (!x.pinned) return x;
    pinned += 1;
    if (pinned > TPL_SIDEBAR_MAX) return { id: x.id, pinned: false };
    return x;
  });
}

/**
 * @param {number|unknown} lastAt
 * @param {number} [now]
 * @param {unknown} modeRaw
 * @param {number} [windowMs]
 */
export function shouldRestoreSession(lastAt, now, modeRaw, windowMs) {
  const mode = reopenMode(modeRaw);
  if (mode === 'new') return false;
  if (mode === 'always') return true;
  const at = Number(lastAt);
  if (!Number.isFinite(at) || at <= 0) return false;
  const t = now != null ? Number(now) : Date.now();
  const win = windowMs != null ? Number(windowMs) : REOPEN_AUTO_MS;
  return t - at <= win;
}

/** @param {{ scrollTop?: number, scrollHeight?: number, clientHeight?: number }|null} el @param {number} [slack] */
export function isNearBottom(el, slack) {
  if (!el) return true;
  const top = Number(el.scrollTop) || 0;
  const sh = Number(el.scrollHeight) || 0;
  const ch = Number(el.clientHeight) || 0;
  const gap = slack != null ? Number(slack) : 80;
  return sh - (top + ch) <= gap;
}

/**
 * @param {{ msgs?: Array<{ role?: string, text?: string, quote?: string, at?: number }> }|null|undefined} session
 * @returns {Array<{ role: string, text: string, quote?: string, at: number }>}
 */
export function normalizeSessionMsgs(session) {
  const list = session && Array.isArray(session.msgs) ? session.msgs : [];
  const baseAt = Number(session && session.at) || Date.now();
  return list
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && String(m.text || '').trim())
    .map((m, i) => {
      const at = Number(m.at);
      const quote = String(m.quote || '').trim().slice(0, 4000);
      return {
        role: m.role === 'user' ? 'user' : 'assistant',
        text: String(m.text).slice(0, 8000),
        ...(quote ? { quote } : {}),
        at: Number.isFinite(at) && at > 0 ? at : baseAt - (list.length - i) * 1000,
      };
    })
    .slice(0, 80);
}
