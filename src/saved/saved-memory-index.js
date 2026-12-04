/**
 * In-memory inverted index for local conversation memory.
 * Latin: word tokens (≥2). CJK: unigrams + bigrams. Query AND across space-separated terms.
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
  // Latin / digits words
  for (const m of s.matchAll(/[a-z0-9][a-z0-9_\-./]{0,63}/g)) {
    const w = m[0].replace(/^[\-./]+|[\-./]+$/g, '');
    if (w.length >= 2) out.add(w);
  }
  // CJK runs → unigram + bigram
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

/**
 * @typedef {{
 *   id: string,
 *   conversationId: string,
 *   role?: string,
 *   turnIndex?: number,
 *   createdAt?: number,
 *   kind?: 'message' | 'title',
 *   text: string,
 * }} MemoryIndexDoc
 */

export class MemoryTextIndex {
  constructor() {
    /** @type {Map<string, MemoryIndexDoc & { norm: string, tokens: string[] }>} */
    this.docs = new Map();
    /** @type {Map<string, Set<string>>} */
    this.inv = new Map();
    /** @type {Map<string, Set<string>>} */
    this.byConv = new Map();
  }

  get size() {
    return this.docs.size;
  }

  clear() {
    this.docs.clear();
    this.inv.clear();
    this.byConv.clear();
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
    const tokens = tokenize(norm);
    const row = {
      id,
      conversationId,
      role: doc.role || (doc.kind === 'title' ? 'title' : 'assistant'),
      turnIndex: Number.isInteger(doc.turnIndex) ? doc.turnIndex : 0,
      createdAt: Number(doc.createdAt) || 0,
      kind: doc.kind === 'title' ? 'title' : 'message',
      text,
      norm,
      tokens,
    };
    this.docs.set(id, row);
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
    for (const tok of prev.tokens) {
      const post = this.inv.get(tok);
      if (!post) continue;
      post.delete(id);
      if (!post.size) this.inv.delete(tok);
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
   * Candidate doc ids that may match one query term (inverted lookup).
   * @param {string} term
   * @returns {Set<string> | null} null = must scan all docs
   */
  candidatesForTerm(term) {
    const tokens = tokenize(term);
    if (!tokens.length) {
      // Very short / punctuation — fall back to full scan.
      return null;
    }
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
   * @param {string} query
   * @param {{ limit?: number }} [opts]
   * @returns {Array<{
   *   id: string,
   *   conversationId: string,
   *   role: string,
   *   turnIndex: number,
   *   createdAt: number,
   *   kind: string,
   *   snippet: string,
   *   score: number,
   * }>}
   */
  search(query, opts = {}) {
    const terms = normalizeTerms(query);
    if (!terms.length) return [];
    const limit = Math.max(1, Math.min(200, Number(opts.limit) || 80));

    /** @type {Set<string> | null} */
    let cand = null;
    for (const term of terms) {
      const next = this.candidatesForTerm(term);
      if (next == null) {
        // Force verify-all path for this term by keeping prior cand / all docs.
        continue;
      }
      if (!next.size) return [];
      if (!cand) cand = new Set(next);
      else {
        for (const id of [...cand]) {
          if (!next.has(id)) cand.delete(id);
        }
        if (!cand.size) return [];
      }
    }

    const pool = cand && cand.size ? cand : this.docs.keys();
    /** @type {Array<{ doc: typeof this.docs extends Map<any, infer V> ? V : never, score: number }>} */
    const scored = [];
    for (const id of pool) {
      const doc = this.docs.get(id);
      if (!doc) continue;
      let ok = true;
      let score = 0;
      for (const term of terms) {
        if (!doc.norm.includes(term)) {
          ok = false;
          break;
        }
        // Prefer title hits slightly, then denser / earlier match.
        const at = doc.norm.indexOf(term);
        score += 10 + Math.max(0, 40 - Math.min(40, at));
        if (doc.kind === 'title') score += 8;
      }
      if (!ok) continue;
      scored.push({ doc, score });
    }

    scored.sort(
      (a, b) =>
        b.score - a.score ||
        (b.doc.createdAt || 0) - (a.doc.createdAt || 0) ||
        String(a.doc.id).localeCompare(String(b.doc.id)),
    );

    return scored.slice(0, limit).map(({ doc, score }) => ({
      id: doc.id,
      conversationId: doc.conversationId,
      role: doc.role,
      turnIndex: doc.turnIndex,
      createdAt: doc.createdAt,
      kind: doc.kind,
      snippet: makeSnippet(doc.text, terms),
      score,
    }));
  }
}

/** Stable id for a conversation title row in the index. */
export function titleDocId(conversationId) {
  return `title:${String(conversationId || '')}`;
}
