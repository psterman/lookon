/** AI-catalog tip-act layout + tip typography (pure). */

export const CATALOG_ENABLED_KEY = 'lookon_saved_enabled';
export const CATALOG_ACTS_KEY = 'lookon_catalog_acts';
export const CATALOG_ACTS_BY_AGENT_KEY = 'lookon_catalog_acts_by_agent';
export const CATALOG_STYLE_KEY = 'lookon_catalog_style';

/** Builtin act ids shown under each catalog row. */
export const CATALOG_ACT_IDS = ['bookmark', 'copy', 'summarize', 'translate', 'shot', 'ask'];

export const CATALOG_AGENTS = [
  { id: 'kimi', label: 'Kimi', icon: 'Kimi.png' },
  { id: 'chatgpt', label: 'ChatGPT', icon: 'ChatGPT.png' },
  { id: 'gemini', label: 'Gemini', icon: 'Gemini.png' },
  { id: 'deepseek', label: 'DeepSeek', icon: 'DeepSeekHarness.png' },
  { id: 'doubao', label: '豆包', icon: '豆包.png' },
  { id: 'yuanbao', label: '元宝', icon: '元宝.png' },
];

export const CATALOG_ACT_DEFAULTS = CATALOG_ACT_IDS.map((id) => ({ id, visible: true }));

/** Pref default: on until the user explicitly disables. */
export function catalogEnabled(raw) {
  return raw !== false;
}

export function isCatalogTplId(id) {
  return /^tpl:[^\s:]+$/.test(String(id || ''));
}

export function catalogTplTemplateId(id) {
  const s = String(id || '');
  return isCatalogTplId(s) ? s.slice(4) : '';
}

function clamp(n, lo, hi, fallback) {
  const x = Number(n);
  if (!Number.isFinite(x)) return fallback;
  return Math.min(hi, Math.max(lo, x));
}

/**
 * Tip typography for catalog preview + live tip panel.
 * @param {unknown} raw
 */
export function normalizeCatalogStyle(raw) {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const display = String(o.display || 'normal');
  return {
    fontSize: clamp(o.fontSize, 10, 22, 12.5),
    lineHeight: clamp(o.lineHeight, 1.1, 2.2, 1.4),
    pad: clamp(o.pad, 4, 28, 10),
    indent: clamp(o.indent, 0, 40, 0),
    display: display === 'compact' || display === 'detail' ? display : 'normal',
  };
}

/**
 * @param {unknown} raw
 * @returns {{ id: string, visible: boolean, label?: string }[]}
 */
export function normalizeCatalogActs(raw) {
  const known = new Set(CATALOG_ACT_IDS);
  const list = Array.isArray(raw) ? raw : null;
  if (!list) {
    return CATALOG_ACT_DEFAULTS.map((d) => ({ id: d.id, visible: d.visible }));
  }
  const out = [];
  const seen = new Set();
  let tplN = 0;
  for (const item of list) {
    const id = String((item && item.id) || '').trim();
    if (!id || seen.has(id)) continue;
    const tpl = isCatalogTplId(id);
    if (!known.has(id) && !tpl) continue;
    if (tpl) {
      if (tplN >= 16) continue;
      tplN += 1;
    }
    seen.add(id);
    const row = { id, visible: !(item && item.visible === false) };
    const label = String((item && item.label) || '')
      .trim()
      .slice(0, tpl ? 24 : 12);
    if (label) row.label = label;
    out.push(row);
  }
  for (const id of CATALOG_ACT_IDS) {
    if (seen.has(id)) continue;
    out.push({ id, visible: false });
  }
  return out;
}

/**
 * @param {unknown} raw
 * @returns {Record<string, { id: string, visible: boolean, label?: string }[]>}
 */
export function normalizeCatalogActsByAgent(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const agent of CATALOG_AGENTS) {
    if (!(agent.id in src)) continue;
    out[agent.id] = normalizeCatalogActs(src[agent.id]);
  }
  return out;
}

/**
 * Resolve layout for an agent: agent override → default → builtin defaults.
 * @param {unknown} defaultRaw
 * @param {unknown} byAgentRaw
 * @param {string} agentId
 */
export function catalogActsForAgent(defaultRaw, byAgentRaw, agentId) {
  const by = normalizeCatalogActsByAgent(byAgentRaw);
  const id = String(agentId || '').trim();
  if (id && by[id]) return by[id];
  return normalizeCatalogActs(defaultRaw);
}

/** Visible act ids in order. */
export function visibleCatalogActIds(layout) {
  return normalizeCatalogActs(layout)
    .filter((x) => x.visible)
    .map((x) => x.id);
}
