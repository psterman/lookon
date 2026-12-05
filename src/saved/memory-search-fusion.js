/**
 * Conversation-level merge + Reciprocal Rank Fusion for memory search.
 * Document ranks → conversation merge → optional multi-list RRF.
 *
 * Fusion list order uses unboosted lexicalScore so role/title/session
 * multipliers do not reshape RRF input ranks. Boosted score is kept for
 * bestHit selection and optional post-fusion display re-rank.
 */

export const RRF_K = 60;

/**
 * @param {Array<{ conversationId?: string, score?: number, lexicalScore?: number, kind?: string, id?: string, matchedBy?: string, [k: string]: any }>} hits
 * @returns {Array<{
 *   conversationId: string,
 *   score: number,
 *   lexicalScore: number,
 *   bestHit: object,
 *   matchedBy: string,
 *   hitCount: number,
 * }>}
 */
export function mergeHitsByConversation(hits) {
  /** @type {Map<string, { conversationId: string, score: number, lexicalScore: number, bestHit: object, matchedBy: string, hitCount: number }>} */
  const by = new Map();
  const rankOf = (matchedBy) => {
    const m = String(matchedBy || '');
    if (m === 'literal') return 3;
    if (m === 'title' || m === 'session') return 2;
    if (m === 'synonym') return 1;
    return 0;
  };
  for (const h of hits || []) {
    const cid = String(h?.conversationId || '');
    if (!cid) continue;
    const score = Number(h.score) || 0;
    const lexRaw = Number(h.lexicalScore);
    const lexicalScore = Number.isFinite(lexRaw) ? lexRaw : score;
    const matchedBy = String(h.matchedBy || (h.kind === 'title' ? 'title' : 'literal'));
    const prev = by.get(cid);
    if (!prev) {
      by.set(cid, {
        conversationId: cid,
        score,
        lexicalScore,
        bestHit: h,
        matchedBy,
        hitCount: 1,
      });
      continue;
    }
    prev.hitCount += 1;
    // Prefer higher boosted score for snippet/bestHit; tie-break matchedBy / kind.
    const betterScore = score > prev.score;
    const betterMatch =
      score === prev.score && rankOf(matchedBy) > rankOf(prev.matchedBy);
    const betterKind =
      score === prev.score &&
      rankOf(matchedBy) === rankOf(prev.matchedBy) &&
      h.kind !== 'title' &&
      prev.bestHit?.kind === 'title';
    if (betterScore || betterMatch || betterKind) {
      prev.score = score;
      prev.lexicalScore = lexicalScore;
      prev.bestHit = h;
      prev.matchedBy = matchedBy;
    }
  }
  // RRF input ranks: unboosted lexical order (role boost must not reshape ranks).
  return [...by.values()].sort(
    (a, b) =>
      b.lexicalScore - a.lexicalScore ||
      b.hitCount - a.hitCount ||
      String(a.conversationId).localeCompare(String(b.conversationId)),
  );
}

/**
 * RRF over one or more conversation-ranked lists.
 * @param {Array<Array<{ conversationId: string, score?: number, bestHit?: object, matchedBy?: string, lexicalScore?: number }>>} lists
 * @param {{ k?: number }} [opts]
 */
export function reciprocalRankFusion(lists, opts = {}) {
  const k = Math.max(1, Number(opts.k) || RRF_K);
  /** @type {Map<string, { conversationId: string, fused: number, best: object }>} */
  const acc = new Map();
  for (const list of lists || []) {
    if (!Array.isArray(list) || !list.length) continue;
    list.forEach((row, i) => {
      const cid = String(row?.conversationId || '');
      if (!cid) return;
      const add = 1 / (k + i + 1);
      const prev = acc.get(cid);
      if (!prev) {
        acc.set(cid, { conversationId: cid, fused: add, best: row });
      } else {
        prev.fused += add;
        const prevScore = Number(prev.best?.score) || 0;
        const nextScore = Number(row.score) || 0;
        if (nextScore > prevScore) prev.best = row;
      }
    });
  }
  return [...acc.values()]
    .sort(
      (a, b) =>
        b.fused - a.fused ||
        String(a.conversationId).localeCompare(String(b.conversationId)),
    )
    .map((row, fusedRank) => {
      const best = row.best || {};
      const hit = best.bestHit || best;
      return {
        ...hit,
        conversationId: row.conversationId,
        score: row.fused,
        lexicalScore: Number(best.lexicalScore ?? hit.lexicalScore ?? hit.score) || 0,
        boostScore: Number(best.score) || 0,
        semanticScore: 0,
        fusedRank,
        matchedBy: best.matchedBy || hit.matchedBy || 'literal',
        relaxed: !!hit.relaxed,
      };
    });
}

/**
 * Re-order an already cut top-k by boosted score (role/title/session).
 * Does not change membership — only permutation — so Recall@k stays fixed.
 * @param {Array<{ boostScore?: number, lexicalScore?: number, conversationId?: string, [k: string]: any }>} hits
 */
export function rerankHitsByBoost(hits) {
  const rows = [...(hits || [])].sort(
    (a, b) =>
      (Number(b.boostScore) || 0) - (Number(a.boostScore) || 0) ||
      (Number(b.lexicalScore) || 0) - (Number(a.lexicalScore) || 0) ||
      String(a.conversationId || '').localeCompare(String(b.conversationId || '')),
  );
  return rows.map((h, i) => ({ ...h, fusedRank: i }));
}

/**
 * Turn fused conversation rows back into panel-shaped hits (one primary hit each).
 * @param {ReturnType<typeof reciprocalRankFusion>} fused
 * @param {number} [limit]
 */
export function fusedToHits(fused, limit = 80) {
  const n = Math.max(1, Math.min(200, Number(limit) || 80));
  return (fused || []).slice(0, n).map((h, i) => ({
    id: h.id,
    conversationId: h.conversationId,
    role: h.role,
    turnIndex: h.turnIndex,
    createdAt: h.createdAt,
    kind: h.kind,
    snippet: h.snippet,
    score: h.score,
    lexicalScore: h.lexicalScore,
    boostScore: Number(h.boostScore) || 0,
    semanticScore: h.semanticScore ?? 0,
    fusedRank: h.fusedRank ?? i,
    relaxed: !!h.relaxed,
    matchedBy: h.matchedBy || 'literal',
  }));
}

export default {
  RRF_K,
  mergeHitsByConversation,
  reciprocalRankFusion,
  rerankHitsByBoost,
  fusedToHits,
};
