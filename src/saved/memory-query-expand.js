/**
 * Local query expansion (synonym / cross-lang tech terms). No network.
 * Each expanded term carries source so ranking can prefer literal hits.
 */

/** @typedef {{ term: string, source: 'literal' | 'synonym' }} QueryTerm */

/** Seed bilingual tech map — keep small; both directions. */
const SYN_PAIRS = [
  ['幻觉', 'hallucination'],
  ['检索增强', 'rag'],
  ['嵌入', 'embedding'],
  ['向量', 'embedding'],
  ['缓存', 'cache'],
  ['持久化', 'persistence'],
  ['报错', 'error'],
  ['异常', 'exception'],
  ['提示词', 'prompt'],
  ['微调', 'finetune'],
  ['微调', 'fine-tuning'],
  ['推理', 'inference'],
  ['上下文', 'context'],
  ['令牌', 'token'],
  ['流式', 'streaming'],
];

/** @type {Map<string, string[]>} */
const SYN_MAP = (() => {
  /** @type {Map<string, Set<string>>} */
  const m = new Map();
  const add = (a, b) => {
    const ka = String(a || '').toLowerCase();
    const kb = String(b || '').toLowerCase();
    if (!ka || !kb || ka === kb) return;
    if (!m.has(ka)) m.set(ka, new Set());
    if (!m.has(kb)) m.set(kb, new Set());
    m.get(ka).add(kb);
    m.get(kb).add(ka);
  };
  for (const [a, b] of SYN_PAIRS) add(a, b);
  /** @type {Map<string, string[]>} */
  const out = new Map();
  for (const [k, set] of m) out.set(k, [...set]);
  return out;
})();

export const MAX_SYNONYM_EXPANSIONS = 4;

/**
 * @param {string} query
 * @param {{ enabled?: boolean, maxExpand?: number }} [opts]
 * @returns {QueryTerm[]}
 */
export function expandQueryTerms(query, opts = {}) {
  const enabled = opts.enabled !== false;
  const maxExpand = Math.max(0, Number(opts.maxExpand) ?? MAX_SYNONYM_EXPANSIONS);
  const raw = String(query || '')
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
  if (!raw) return [];

  /** @type {QueryTerm[]} */
  const out = [];
  /** @type {Set<string>} */
  const seen = new Set();
  const push = (term, source) => {
    const t = String(term || '').trim();
    if (!t || seen.has(t)) return false;
    seen.add(t);
    out.push({ term: t, source });
    return true;
  };

  for (const part of raw.split(' ').filter(Boolean)) {
    push(part, 'literal');
  }

  if (!enabled || maxExpand <= 0) return out;

  let expanded = 0;
  const literals = out.filter((t) => t.source === 'literal').map((t) => t.term);
  for (const lit of literals) {
    if (expanded >= maxExpand) break;
    const syns = SYN_MAP.get(lit) || [];
    for (const s of syns) {
      if (expanded >= maxExpand) break;
      if (push(s, 'synonym')) expanded += 1;
    }
    // Also try CJK substring keys contained in longer literal runs
    if (lit.length >= 2) {
      for (const [k, syns2] of SYN_MAP) {
        if (expanded >= maxExpand) break;
        if (k.length >= 2 && lit.includes(k)) {
          for (const s of syns2) {
            if (expanded >= maxExpand) break;
            if (push(s, 'synonym')) expanded += 1;
          }
        }
      }
    }
  }
  return out;
}

/**
 * @param {QueryTerm[]} terms
 * @returns {string[]}
 */
export function literalTermsOnly(terms) {
  return (terms || []).filter((t) => t.source === 'literal').map((t) => t.term);
}

export function synonymLookupSize() {
  return SYN_MAP.size;
}

export default {
  expandQueryTerms,
  literalTermsOnly,
  MAX_SYNONYM_EXPANSIONS,
  synonymLookupSize,
};
