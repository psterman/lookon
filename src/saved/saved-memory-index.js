/**
 * In-memory inverted index for local conversation memory.
 * Latin: word tokens (≥2). CJK: unigrams + bigrams.
 *
 * Modes:
 *   strict  — AND across query terms (legacy behavior; existing tests)
 *   relaxed — OR recall + hit-ratio weighting; marks relaxed:true
 *
 * BM25 stats (tf, docLen, df, avgDl) are maintained on upsert/remove — not scanned at query time.
 */

/** @param {string} text */
export function normalizeSearchText(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

/** @param {string} query */
export function normalizeTerms(query) {
  return normalizeSearchText(query)
    .split(' ')
    .filter(Boolean);
}

/**
 * Emit index tokens for a string (message body or a single query term).
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  const s = normalizeSearchText(text);
  if (!s) return [];
  /** @type {Set<string>} */
  const out = new Set();
  for (const m of s.matchAll(/[a-z0-9][a-z0-9_\-./]{0,63}/g)) {
    const w = m[0].replace(/^[\-./]+|[\-./]+$/g, '');
    if (w.length >= 2) out.add(w);
  }
  for (const m of s.matchAll(/[\u3400-\u9fff\uf900-\ufaff]+/g)) {
    const run = m[0];
    for (let i = 0; i < run.length; i += 1) {
      out.add(run[i]);
      if (i + 1 < run.length) out.add(run.slice(i, i + 2));
    }
  }
  return [...out];
}

/**
 * Token multiset for BM25 tf (preserves frequency).
 * @param {string} text
 * @returns {string[]}
 */
export function tokenizeWithFreq(text) {
  const s = normalizeSearchText(text);
  if (!s) return [];
  /** @type {string[]} */
  const out = [];
  for (const m of s.matchAll(/[a-z0-9][a-z0-9_\-./]{0,63}/g)) {
    const w = m[0].replace(/^[\-./]+|[\-./]+$/g, '');
    if (w.length >= 2) out.push(w);
  }
  for (const m of s.matchAll(/[\u3400-\u9fff\uf900-\ufaff]+/g)) {
    const run = m[0];
    for (let i = 0; i < run.length; i += 1) {
      out.push(run[i]);
      if (i + 1 < run.length) out.push(run.slice(i, i + 2));
    }
  }
  return out;
}

/**
 * @param {string} text
 * @param {string[]} terms
 * @param {{ radius?: number, maxLen?: number }} [opts]
 */
export function makeSnippet(text, terms, opts = {}) {
  const raw = String(text || '').replace(/\s+/gu, ' ').trim();
  if (!raw) return '';
  const radius = Math.max(12, Number(opts.radius) || 36);
  const maxLen = Math.max(40, Number(opts.maxLen) || 120);
  const lower = raw.toLowerCase();
  let best = -1;
  let bestTerm = '';
  for (const t of terms) {
    if (!t) continue;
    const i = lower.indexOf(t);
    if (i >= 0 && (best < 0 || i < best)) {
      best = i;
      bestTerm = t;
    }
  }
  if (best < 0) {
    return raw.length <= maxLen ? raw : `${raw.slice(0, maxLen - 1)}…`;
  }
  const start = Math.max(0, best - radius);
  const end = Math.min(raw.length, best + bestTerm.length + radius);
  let snip = raw.slice(start, end);
  if (start > 0) snip = `…${snip}`;
  if (end < raw.length) snip = `${snip}…`;
  if (snip.length > maxLen) snip = `${snip.slice(0, maxLen - 1)}…`;
  return snip;
}

export const BM25_K1 = 1.2;
export const BM25_B = 0.75;
export const USER_ROLE_BOOST = 1.35;
export const TITLE_KIND_BOOST = 1.15;
export const SESSION_KIND_BOOST = 1.1;
export const SYNONYM_TERM_WEIGHT = 0.55;

/**
 * @param {number} tf
 * @param {number} df
 * @param {number} docCount
 * @param {number} docLen
 * @param {number} avgDl
 * @param {{ k1?: number, b?: number }} [opts]
 */
export function bm25Score(tf, df, docCount, docLen, avgDl, opts = {}) {
  const k1 = Number(opts.k1) || BM25_K1;
  const b = Number(opts.b) || BM25_B;
  const N = Math.max(1, Number(docCount) || 1);
  const dfi = Math.max(0, Number(df) || 0);
  const idf = Math.log(1 + (N - dfi + 0.5) / (dfi + 0.5));
  const dl = Math.max(1, Number(docLen) || 1);
  const avg = Math.max(1, Number(avgDl) || dl);
  const tfn = Math.max(0, Number(tf) || 0);
  const denom = tfn + k1 * (1 - b + b * (dl / avg));
  if (denom <= 0) return 0;
  return idf * ((tfn * (k1 + 1)) / denom);
}

/**
 * @typedef {{
 *   id: string,
 *   conversationId: string,
 *   role?: string,
 *   turnIndex?: number,
 *   createdAt?: number,
 *   kind?: 'message' | 'title' | 'session',
 *   text: string,
 * }} MemoryIndexDoc
 */

/** Stable id for a conversation title row in the index. */
export function titleDocId(conversationId) {
  return `title:${String(conversationId || '')}`;
}

/** Stable id for a conversation aggregate (title + early user turns). */
export function sessionDocId(conversationId) {
  return `session:${String(conversationId || '')}`;
}

export class MemoryTextIndex {
  constructor() {
    /** @type {Map<string, MemoryIndexDoc & { norm: string, tokens: string[], tf: Map<string, number>, docLen: number }>} */
    this.docs = new Map();
    /** @type {Map<string, Set<string>>} */
    this.inv = new Map();
    /** @type {Map<string, Set<string>>} */
    this.byConv = new Map();
    /** @type {Map<string, number>} term → doc frequency */
    this.df = new Map();
    this.totalDl = 0;
    this.docCount = 0;
  }

  get size() {
    return this.docs.size;
  }

  get avgDl() {
    return this.docCount > 0 ? this.totalDl / this.docCount : 0;
  }

  clear() {
    this.docs.clear();
    this.inv.clear();
    this.byConv.clear();
    this.df.clear();
    this.totalDl = 0;
    this.docCount = 0;
  }

  /**
   * @param {string} tok
   * @param {number} delta
   */
  _bumpDf(tok, delta) {
    const next = (this.df.get(tok) || 0) + delta;
    if (next <= 0) this.df.delete(tok);
    else this.df.set(tok, next);
  }

  /**
   * @param {MemoryIndexDoc} doc
   */
  upsert(doc) {
    const id = String(doc?.id || '');
    if (!id) return;
    const conversationId = String(doc.conversationId || '');
    const text = String(doc.text || '');
    this.remove(id, { keepConv: true });

    const norm = normalizeSearchText(text);
    const freqTokens = tokenizeWithFreq(norm);
    /** @type {Map<string, number>} */
    const tf = new Map();
    for (const t of freqTokens) tf.set(t, (tf.get(t) || 0) + 1);
    const tokens = [...tf.keys()];
    const docLen = Math.max(1, freqTokens.length || tokens.length || 1);
    const kind =
      doc.kind === 'title' ? 'title' : doc.kind === 'session' ? 'session' : 'message';
    const row = {
      id,
      conversationId,
      role: doc.role || (kind === 'title' ? 'title' : kind === 'session' ? 'session' : 'assistant'),
      turnIndex: Number.isInteger(doc.turnIndex) ? doc.turnIndex : 0,
      createdAt: Number(doc.createdAt) || 0,
      kind,
      text,
      norm,
      tokens,
      tf,
      docLen,
    };
    this.docs.set(id, row);
    this.docCount += 1;
    this.totalDl += docLen;
    if (conversationId) {
      let set = this.byConv.get(conversationId);
      if (!set) {
        set = new Set();
        this.byConv.set(conversationId, set);
      }
      set.add(id);
    }
    for (const tok of tokens) {
      let post = this.inv.get(tok);
      if (!post) {
        post = new Set();
        this.inv.set(tok, post);
      }
      post.add(id);
      this._bumpDf(tok, 1);
    }
  }

  /**
   * @param {string} id
   * @param {{ keepConv?: boolean }} [opts]
   */
  remove(id, opts = {}) {
    const prev = this.docs.get(id);
    if (!prev) return;
    this.docs.delete(id);
    this.docCount = Math.max(0, this.docCount - 1);
    this.totalDl = Math.max(0, this.totalDl - (prev.docLen || 0));
    for (const tok of prev.tokens) {
      const post = this.inv.get(tok);
      if (post) {
        post.delete(id);
        if (!post.size) this.inv.delete(tok);
      }
      this._bumpDf(tok, -1);
    }
    if (!opts.keepConv && prev.conversationId) {
      const set = this.byConv.get(prev.conversationId);
      if (set) {
        set.delete(id);
        if (!set.size) this.byConv.delete(prev.conversationId);
      }
    } else if (prev.conversationId) {
      const set = this.byConv.get(prev.conversationId);
      if (set) set.delete(id);
    }
  }

  /** @param {string} conversationId */
  removeConversation(conversationId) {
    const cid = String(conversationId || '');
    const set = this.byConv.get(cid);
    if (!set) return;
    for (const id of [...set]) this.remove(id);
    this.byConv.delete(cid);
  }

  /**
   * @param {string} term
   * @returns {Set<string> | null}
   */
  candidatesForTerm(term) {
    const tokens = tokenize(term);
    if (!tokens.length) return null;
    /** @type {Set<string>} */
    const out = new Set();
    for (const tok of tokens) {
      const post = this.inv.get(tok);
      if (!post) continue;
      for (const id of post) out.add(id);
    }
    return out;
  }

  /**
   * Legacy offset score kept as tie-break.
   * @param {string} norm
   * @param {string} term
   */
  legacyOffsetScore(norm, term) {
    const at = norm.indexOf(term);
    if (at < 0) return 0;
    return 10 + Math.max(0, 40 - Math.min(40, at));
  }

  /**
   * @param {string} query
   * @param {{
   *   limit?: number,
   *   mode?: 'strict' | 'relaxed',
   *   roleBoost?: boolean,
   *   termSources?: Array<{ term: string, source?: string }>,
   * }} [opts]
   */
  search(query, opts = {}) {
    const mode = opts.mode === 'relaxed' ? 'relaxed' : 'strict';
    const roleBoost = opts.roleBoost !== false;
    const termSources =
      Array.isArray(opts.termSources) && opts.termSources.length
        ? opts.termSources
        : normalizeTerms(query).map((term) => ({ term, source: 'literal' }));
    const terms = termSources.map((t) => String(t.term || '').trim()).filter(Boolean);
    if (!terms.length) return [];
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 80));
    /** @type {Map<string, string>} */
    const sourceByTerm = new Map();
    for (const t of termSources) {
      const term = String(t.term || '').trim();
      if (!term) continue;
      // Prefer literal if both present
      if (!sourceByTerm.has(term) || t.source === 'literal') {
        sourceByTerm.set(term, t.source === 'synonym' ? 'synonym' : 'literal');
      }
    }

    /** @type {Set<string> | null} */
    let cand = null;
    if (mode === 'strict') {
      for (const term of terms) {
        const next = this.candidatesForTerm(term);
        if (next == null) continue;
        if (!next.size) return [];
        if (!cand) cand = new Set(next);
        else {
          for (const id of [...cand]) {
            if (!next.has(id)) cand.delete(id);
          }
          if (!cand.size) return [];
        }
      }
    } else {
      cand = new Set();
      for (const term of terms) {
        const next = this.candidatesForTerm(term);
        if (next == null) {
          cand = null;
          break;
        }
        for (const id of next) cand.add(id);
      }
      if (cand && !cand.size) return [];
    }

    const pool = cand && cand.size ? cand : this.docs.keys();
    const avgDl = this.avgDl || 1;
    const N = this.docCount || 1;
    /** @type {Array<{ doc: any, score: number, lexicalScore: number, matchedBy: string, hitTerms: number }>} */
    const scored = [];

    for (const id of pool) {
      const doc = this.docs.get(id);
      if (!doc) continue;
      let hitTerms = 0;
      let bm = 0;
      let legacy = 0;
      let matchedBy = 'literal';
      let anySynonym = false;
      let anyLiteral = false;

      for (const term of terms) {
        const src = sourceByTerm.get(term) || 'literal';
        // Verify: prefer token/tf match; fall back to substring for multi-char query terms
        const toks = tokenize(term);
        let tfSum = 0;
        let matched = false;
        if (toks.length) {
          for (const tok of toks) {
            const c = doc.tf.get(tok) || 0;
            if (c > 0) {
              tfSum += c;
              matched = true;
            }
          }
        }
        if (!matched && doc.norm.includes(term)) {
          matched = true;
          tfSum = Math.max(1, tfSum);
        }
        if (!matched) {
          if (mode === 'strict') {
            hitTerms = -1;
            break;
          }
          continue;
        }
        hitTerms += 1;
        if (src === 'synonym') anySynonym = true;
        else anyLiteral = true;
        const df = (() => {
          if (!toks.length) return 1;
          let d = 0;
          for (const tok of toks) d = Math.max(d, this.df.get(tok) || 0);
          return d || 1;
        })();
        const w = src === 'synonym' ? SYNONYM_TERM_WEIGHT : 1;
        bm += w * bm25Score(tfSum || 1, df, N, doc.docLen, avgDl);
        legacy += this.legacyOffsetScore(doc.norm, term);
      }

      if (mode === 'strict' && hitTerms < 0) continue;
      if (mode === 'strict' && hitTerms < terms.length) continue;
      if (mode === 'relaxed' && hitTerms < 1) continue;

      if (anyLiteral) matchedBy = 'literal';
      else if (anySynonym) matchedBy = 'synonym';
      if (doc.kind === 'title' && matchedBy === 'literal') matchedBy = 'title';
      if (doc.kind === 'session') matchedBy = matchedBy === 'synonym' ? 'synonym' : 'session';

      const hitRatio = terms.length ? hitTerms / terms.length : 1;
      let score = bm * (mode === 'relaxed' ? 0.65 + 0.35 * hitRatio : 1);
      // Tiny legacy tie-break
      score += legacy * 0.001;
      if (doc.kind === 'title') score *= TITLE_KIND_BOOST;
      if (doc.kind === 'session') score *= SESSION_KIND_BOOST;
      if (roleBoost && doc.role === 'user') score *= USER_ROLE_BOOST;

      scored.push({
        doc,
        score,
        lexicalScore: bm,
        matchedBy,
        hitTerms,
      });
    }

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        (b.doc.createdAt || 0) - (a.doc.createdAt || 0) ||
        String(a.doc.id).localeCompare(String(b.doc.id)),
    );

    const snippetTerms = terms;
    return scored.slice(0, limit).map(({ doc, score, lexicalScore, matchedBy }) => ({
      id: doc.id,
      conversationId: doc.conversationId,
      role: doc.role,
      turnIndex: doc.turnIndex,
      createdAt: doc.createdAt,
      kind: doc.kind,
      snippet: makeSnippet(doc.text, snippetTerms),
      score,
      lexicalScore,
      semanticScore: 0,
      relaxed: mode === 'relaxed',
      matchedBy,
    }));
  }
}
