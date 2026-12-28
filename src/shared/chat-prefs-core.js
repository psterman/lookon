/** Lookon chat UI prefs (pure). */

export const REOPEN_KEY = 'lookon_reopen_mode';
export const REOPEN_PAGE_KEY = 'lookon_reopen_page';
export const SCROLL_KEY = 'lookon_scroll_mode';
export const STREAM_FX_KEY = 'lookon_stream_fx';
export const AUTO_QUOTE_KEY = 'lookon_auto_quote';
export const QUOTE_SELECTION_KEY = 'lookon_quoted_selection';
/** Optional companion to QUOTE_SELECTION_KEY: { title, url, favIconUrl }. */
export const QUOTE_SELECTION_META_KEY = 'lookon_quoted_selection_meta';
export const SESSION_KEY = 'lookon_live_session';
export const REOPEN_AUTO_MS = 10 * 60 * 1000;

/**
 * Side-panel destinations opened when the side panel boots.
 * (Not browser tab URLs.)
 */
export const REOPEN_COMMON_PAGES = Object.freeze([
  { id: 'chat', labelKey: 'reopenPageChat', hintKey: 'reopenPageChatSub' },
  // Memory sessions panel (sheetSaved) — primary「记忆会话」destination.
  { id: 'saved', labelKey: 'reopenPageSaved', hintKey: 'reopenPageSavedSub' },
  // Prefs → 会话库管理 (sources / 管理 AI), kept next to saved so both are visible.
  { id: 'memory', labelKey: 'reopenPageMemory', hintKey: 'reopenPageMemorySub' },
  { id: 'settings', labelKey: 'reopenPageSettings', hintKey: 'reopenPageSettingsSub' },
  { id: 'history', labelKey: 'reopenPageHistory', hintKey: 'reopenPageHistorySub' },
  { id: 'tpl', labelKey: 'reopenPageTpl', hintKey: 'reopenPageTplSub' },
  { id: 'catalog', labelKey: 'reopenPageCatalog', hintKey: 'reopenPageCatalogSub' },
]);

const REOPEN_PAGE_IDS = new Set(REOPEN_COMMON_PAGES.map((p) => p.id));

/** @param {unknown} raw @returns {'auto'|'always'|'new'} */
export function reopenMode(raw) {
  const s = String(raw || '');
  if (s === 'always' || s === 'new') return s;
  return 'auto';
}

/**
 * Preferred side-panel page when the panel opens.
 * - '' / null / unknown / legacy URL → none
 * @param {unknown} raw
 * @returns {{ id: string, url: string }}
 */
export function normalizeReopenPage(raw) {
  const s = String(raw || '').trim();
  if (!s || s === 'none') return { id: '', url: '' };
  // Drop legacy external-site / custom URL prefs.
  if (s.startsWith('custom:') || /^https?:\/\//i.test(s)) return { id: '', url: '' };
  if (REOPEN_PAGE_IDS.has(s)) return { id: s, url: '' };
  return { id: '', url: '' };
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

/** OpenAI-compatible max_tokens for page/chat replies. */
export const MAX_OUT_TOKENS_KEY = 'lookon_max_out_tokens';
export const MAX_OUT_TOKEN_STEPS = Object.freeze([1024, 2048, 4096, 8192, 16384, 32768]);
/** 8K default — 4K truncated page/forum interprets too often (esp. Chinese). */
export const MAX_OUT_TOKENS_DEFAULT = 8192;

/** @param {unknown} raw @returns {number} */
export function normalizeMaxOutTokens(raw) {
  const n = Number(raw);
  if (MAX_OUT_TOKEN_STEPS.includes(n)) return n;
  return MAX_OUT_TOKENS_DEFAULT;
}

/** @param {number} cur @returns {number} */
export function nextMaxOutTokens(cur) {
  const n = normalizeMaxOutTokens(cur);
  const i = MAX_OUT_TOKEN_STEPS.indexOf(n);
  if (i < 0) return MAX_OUT_TOKENS_DEFAULT;
  return MAX_OUT_TOKEN_STEPS[Math.min(MAX_OUT_TOKEN_STEPS.length - 1, i + 1)];
}

/** @param {unknown} raw @returns {string} */
export function formatMaxOutLabel(raw) {
  const n = normalizeMaxOutTokens(raw);
  if (n >= 1024) return `${Math.round(n / 1024)}K`;
  return String(n);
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
