/** Pure helpers for Lookon selection-ask / follow-ups (no chrome.*). */

export const PENDING_ASK_KEY = 'lookon_pending_ask';
export const SELECTION_BAR_PREF_KEY = 'lookon_selection_bar';
export const PENDING_ASK_MAX_AGE_MS = 60_000;
export const SELECTION_PLACEHOLDER = '{selection}';

/** @param {unknown} raw */
export function normalizeSelection(raw) {
  return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
}

/**
 * Replace `{selection}` in prompt; if absent, prompt unchanged.
 * @param {string} prompt
 * @param {string} selection
 */
export function applySelectionPlaceholder(prompt, selection) {
  const p = String(prompt == null ? '' : prompt);
  const sel = normalizeSelection(selection);
  if (!p.includes(SELECTION_PLACEHOLDER)) return p;
  return p.split(SELECTION_PLACEHOLDER).join(sel);
}

/**
 * Build storage payload for sidepanel consumption.
 * @param {{ prompt?: string, selection?: string, label?: string, quoteTitle?: string, tabId?: number|null, quoteTabIds?: number[], quoteFiles?: Array<{ name?: string, text?: string }>, draft?: boolean, at?: number }} opts
 */
export function buildPendingAskPayload(opts) {
  opts = opts || {};
  const selection = normalizeSelection(opts.selection);
  const prompt = String(opts.prompt == null ? '' : opts.prompt);
  const label = String(opts.label == null ? '' : opts.label).trim();
  const quoteTitle = String(opts.quoteTitle == null ? '' : opts.quoteTitle).trim().slice(0, 200);
  const draft = !!opts.draft;
  const at = opts.at != null ? Number(opts.at) : Date.now();
  const tabId = opts.tabId != null && Number.isFinite(Number(opts.tabId)) ? Number(opts.tabId) : null;
  const quoteTabIds = Array.isArray(opts.quoteTabIds)
    ? opts.quoteTabIds
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id))
        .slice(0, 8)
    : [];
  const quoteFiles = Array.isArray(opts.quoteFiles)
    ? opts.quoteFiles
        .filter((f) => f && String(f.text || '').trim())
        .slice(0, 3)
        .map((f) => ({
          name: String(f.name || 'file').trim().slice(0, 120) || 'file',
          text: String(f.text || '').slice(0, 24_000),
        }))
    : [];
  return {
    at: Number.isFinite(at) ? at : Date.now(),
    tabId,
    quoteTabIds,
    quoteFiles,
    prompt,
    selection,
    label,
    quoteTitle,
    draft,
  };
}

/** @param {unknown} pending @param {number} [now] @param {number} [maxAge] */
export function isPendingAskFresh(pending, now, maxAge) {
  if (!pending || typeof pending !== 'object') return false;
  const at = Number(pending.at);
  if (!Number.isFinite(at) || at <= 0) return false;
  const age = (now != null ? Number(now) : Date.now()) - at;
  const limit = maxAge != null ? Number(maxAge) : PENDING_ASK_MAX_AGE_MS;
  return age >= 0 && age <= limit;
}

/**
 * User bubble label for a selection ask.
 * @param {{ label?: string, selection?: string, prompt?: string, qLabel?: (id:string)=>string }} opts
 */
export function selectionAskDisplayLabel(opts) {
  opts = opts || {};
  if (opts.label) return String(opts.label).trim();
  const q = String(opts.prompt || '');
  if (opts.qLabel) {
    const mapped = opts.qLabel(q);
    if (mapped) return mapped;
  }
  const sel = normalizeSelection(opts.selection);
  if (sel) return sel.length > 48 ? sel.slice(0, 48) + '…' : sel;
  return q || '解读';
}

/** @param {string} pageTitle @param {string} host */
export function selectionChatTitle(pageTitle, host) {
  const t = String(pageTitle || '').trim();
  const h = String(host || '').trim();
  const base = t || h || '页面';
  return `选区 · ${base}`;
}

/**
 * ponytail: local heuristic chips only (no second model call). Upgrade: ask model for 2–3 follow-ups.
 * Labels/prompts follow UI lang when `opts.t` is passed (sidepanel `t`); else zh fallbacks.
 * @param {string} question
 * @param {{ selection?: boolean, t?: (key: string, fallback?: string) => string }} [opts]
 * @returns {{ label: string, prompt: string }[]}
 */
export function followupChips(question, opts) {
  opts = opts || {};
  const tr = (key, fallback) => {
    if (typeof opts.t === 'function') {
      const v = opts.t(key);
      if (v != null && String(v) !== '' && String(v) !== key) return String(v);
    }
    return fallback;
  };
  const q = String(question || '');
  if (opts.selection) {
    return [
      {
        label: tr('fuSelContext', '结合全文怎么看'),
        prompt: tr('fuSelContextPrompt', '结合整篇文章，这段选区在全文里起什么作用？'),
      },
      {
        label: tr('fuSelExpand', '再展开一点'),
        prompt: tr('fuSelExpandPrompt', '把刚才这段再展开讲清楚，多给一点背景。'),
      },
      {
        label: tr('fuSelExample', '举个例子'),
        prompt: tr('fuSelExamplePrompt', '用一个具体例子说明刚才选中的内容。'),
      },
    ];
  }
  if (
    q === '__translate_zh__' ||
    /译成中文|翻译|to chinese|translate/i.test(q)
  ) {
    return [
      {
        label: tr('fuTrPolish', '再润色'),
        prompt: tr('fuTrPolishPrompt', '把刚才的译文再润色得更通顺自然。'),
      },
      {
        label: tr('fuTrPoints', '提炼要点'),
        prompt: tr('fuTrPointsPrompt', '根据原文提炼三条要点。'),
      },
      {
        label: tr('fuTrCompare', '对照讲解'),
        prompt: tr('fuTrComparePrompt', '挑出原文里两处难句，对照译文简要讲解。'),
      },
    ];
  }
  if (q === '__eli5__' || /通俗|白话|plain|eli5/i.test(q)) {
    return [
      {
        label: tr('fuEli5Short', '再短一点'),
        prompt: tr('fuEli5ShortPrompt', '用更短的三句话再说一遍。'),
      },
      {
        label: tr('fuKeyNums', '关键数字'),
        prompt: tr('fuEli5NumbersPrompt', '文中有哪些关键数字或结论？列出来。'),
      },
      {
        label: tr('fuEli5Pitfalls', '有什么坑'),
        prompt: tr('fuEli5PitfallsPrompt', '这段说法有没有风险、争议或需要核实的地方？'),
      },
    ];
  }
  // default / page interpret / summarize / free ask
  return [
    {
      label: tr('fuRisk', '风险与争议'),
      prompt: tr('fuRiskPrompt', '这段内容有哪些风险、争议或需要核实的地方？'),
    },
    {
      label: tr('fuKeyNums', '关键数字'),
      prompt: tr('fuKeyNumsPrompt', '文中有哪些关键数字、结论或时间点？'),
    },
    {
      label: tr('fuPlain', '通俗讲'),
      prompt: tr('fuPlainPrompt', '用白话再讲一遍，假设我完全是外行。'),
    },
  ];
}

/**
 * Custom skills for selection bar (max 3) — legacy helper.
 * @param {Array<{ id?: string, label?: string, prompt?: string, builtin?: boolean }>} templates
 */
export function pickSelectionSkills(templates) {
  const list = Array.isArray(templates) ? templates : [];
  return list
    .filter((t) => t && !t.builtin && String(t.prompt || '').trim())
    .slice(0, 3)
    .map((t) => ({
      id: String(t.id || ''),
      label: String(t.label || '技能').slice(0, 12),
      prompt: String(t.prompt || ''),
    }));
}

/** Floating bar layout: builtins + optional `tpl:<id>` template buttons. */
export const SEL_BAR_LAYOUT_KEY = 'lookon_selection_bar_layout';
export const SEL_BAR_BUILTIN_IDS = ['tr', 'ex', 'ask', 'input'];
export const SEL_BAR_DEFAULT_LAYOUT = [
  { id: 'tr', visible: true },
  { id: 'ex', visible: true },
  { id: 'ask', visible: true },
  { id: 'input', visible: true },
];

/**
 * @param {unknown} raw
 * @returns {{ id: string, visible: boolean }[]}
 */
export function normalizeSelBarLayout(raw) {
  const builtins = new Set(SEL_BAR_BUILTIN_IDS);
  const list = Array.isArray(raw) ? raw : null;
  // null/undefined → factory default. [] or custom list → respect removals (no force-fill).
  if (!list) {
    return SEL_BAR_DEFAULT_LAYOUT.map((d) => ({ id: d.id, visible: d.visible }));
  }
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const id = String((item && item.id) || '').trim();
    if (!id || seen.has(id)) continue;
    if (!builtins.has(id) && !id.startsWith('tpl:')) continue;
    seen.add(id);
    out.push({ id, visible: !(item && item.visible === false) });
  }
  return out.slice(0, 16);
}

/**
 * Templates eligible for the floating bar (builtin + custom).
 * @param {Array<{ id?: string, label?: string, prompt?: string }>|null|undefined} templates
 */
export function listBarTemplates(templates) {
  const list = Array.isArray(templates) ? templates : [];
  return list
    .filter((t) => t && String(t.prompt || '').trim() && String(t.id || '').trim())
    .slice(0, 12)
    .map((t) => ({
      id: String(t.id),
      label: String(t.label || '模板').slice(0, 12),
      prompt: String(t.prompt || ''),
    }));
}

/** Pref default: off until the user explicitly enables it. */
export function selectionBarEnabled(raw) {
  return raw === true;
}

/** When to show the bar: select = on mouseup; alt = only while Alt is held. */
export const SEL_BAR_TRIGGER_KEY = 'lookon_selection_bar_trigger';
export const SEL_BAR_DENY_KEY = 'lookon_selection_bar_deny';

/** @param {unknown} raw @returns {'select'|'alt'} */
export function selectionBarTriggerMode(raw) {
  return String(raw || '') === 'alt' ? 'alt' : 'select';
}

/** @param {unknown} raw @returns {string[]} */
export function selectionBarDenyHosts(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const h = normalizeDenyHost(item);
    if (!h || seen.has(h)) continue;
    seen.add(h);
    out.push(h);
  }
  return out;
}

/** @param {unknown} raw */
export function normalizeDenyHost(raw) {
  let s = String(raw == null ? '' : raw)
    .trim()
    .toLowerCase();
  if (!s) return '';
  try {
    if (/^https?:\/\//i.test(s)) s = new URL(s).hostname.toLowerCase();
  } catch {
    /* keep s */
  }
  s = s.replace(/^www\./, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
  if (!s || s.includes(' ') || !s.includes('.')) {
    // allow localhost / single-label only if explicitly that
    if (s !== 'localhost') return '';
  }
  return s;
}

/** @param {string} url @param {string[]|unknown} denyRaw */
export function isSelectionBarHostDenied(url, denyRaw) {
  const host = hostFromPageUrl(url);
  if (!host) return false;
  const deny = selectionBarDenyHosts(denyRaw);
  if (!deny.length) return false;
  return deny.some((d) => host === d || host.endsWith('.' + d));
}

/** @param {string} url */
export function hostFromPageUrl(url) {
  try {
    const u = new URL(String(url || ''));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return String(u.hostname || '')
      .toLowerCase()
      .replace(/^www\./, '');
  } catch {
    return '';
  }
}
