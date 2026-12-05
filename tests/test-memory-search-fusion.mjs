/** node tests/test-memory-search-fusion.mjs */
import assert from 'node:assert/strict';
import {
  mergeHitsByConversation,
  reciprocalRankFusion,
  rerankHitsByBoost,
  fusedToHits,
} from '../src/saved/memory-search-fusion.js';

const merged = mergeHitsByConversation([
  { conversationId: 'c1', id: 'm1', kind: 'message', score: 10, lexicalScore: 10, matchedBy: 'literal' },
  { conversationId: 'c1', id: 'title:c1', kind: 'title', score: 8, lexicalScore: 8, matchedBy: 'title' },
  { conversationId: 'c2', id: 'm2', kind: 'message', score: 9, lexicalScore: 9, matchedBy: 'synonym' },
]);
assert.equal(merged.length, 2);
assert.equal(merged[0].conversationId, 'c1');
assert.equal(merged[0].bestHit.id, 'm1');
assert.equal(merged[0].hitCount, 2);

const listA = mergeHitsByConversation([
  { conversationId: 'c1', id: 'a', score: 5, lexicalScore: 5, kind: 'message', matchedBy: 'literal' },
  { conversationId: 'c2', id: 'b', score: 4, lexicalScore: 4, kind: 'message', matchedBy: 'literal' },
]);
const listB = mergeHitsByConversation([
  { conversationId: 'c2', id: 'b', score: 9, lexicalScore: 9, kind: 'message', matchedBy: 'literal' },
  { conversationId: 'c1', id: 'a', score: 1, lexicalScore: 1, kind: 'message', matchedBy: 'synonym' },
]);
const fused = reciprocalRankFusion([listA, listB]);
assert.ok(fused.length >= 2);
assert.equal(typeof fused[0].fusedRank, 'number');
assert.ok('lexicalScore' in fused[0]);
assert.ok('boostScore' in fused[0]);

const hits = fusedToHits(fused, 10);
assert.ok(hits[0].conversationId);
assert.ok('matchedBy' in hits[0]);

// --- Fix C: merge ranks by lexicalScore, not boosted score ---
// Same lexical scores; role boost only lifts `score`. RRF input order must match.
const unboosted = mergeHitsByConversation([
  {
    conversationId: 'asst',
    id: 'a1',
    kind: 'message',
    role: 'assistant',
    score: 10,
    lexicalScore: 10,
    matchedBy: 'literal',
  },
  {
    conversationId: 'user',
    id: 'u1',
    kind: 'message',
    role: 'user',
    score: 10,
    lexicalScore: 10,
    matchedBy: 'literal',
  },
]);
const boosted = mergeHitsByConversation([
  {
    conversationId: 'asst',
    id: 'a1',
    kind: 'message',
    role: 'assistant',
    score: 10,
    lexicalScore: 10,
    matchedBy: 'literal',
  },
  {
    conversationId: 'user',
    id: 'u1',
    kind: 'message',
    role: 'user',
    score: 13.5, // USER_ROLE_BOOST applied
    lexicalScore: 10,
    matchedBy: 'literal',
  },
]);
assert.deepEqual(
  unboosted.map((r) => r.conversationId),
  boosted.map((r) => r.conversationId),
  'role boost must not change merge/RRF input relative order when lexicalScore ties',
);

// When lexicalScore differs, merge follows lexical — even if boost flips score order.
const lexWins = mergeHitsByConversation([
  {
    conversationId: 'weak-user',
    id: 'wu',
    kind: 'message',
    score: 20, // boosted high
    lexicalScore: 5,
    matchedBy: 'literal',
  },
  {
    conversationId: 'strong-asst',
    id: 'sa',
    kind: 'message',
    score: 12,
    lexicalScore: 12,
    matchedBy: 'literal',
  },
]);
assert.equal(lexWins[0].conversationId, 'strong-asst');
assert.equal(lexWins[0].bestHit.id, 'sa');
// bestHit within a conv still prefers boosted score when competing hits share a cid
const bestPick = mergeHitsByConversation([
  {
    conversationId: 'c',
    id: 'asst-hit',
    kind: 'message',
    role: 'assistant',
    score: 10,
    lexicalScore: 10,
    matchedBy: 'literal',
  },
  {
    conversationId: 'c',
    id: 'user-hit',
    kind: 'message',
    role: 'user',
    score: 13.5,
    lexicalScore: 10,
    matchedBy: 'literal',
  },
]);
assert.equal(bestPick[0].bestHit.id, 'user-hit');

// Post-cut boost re-rank permutes membership-stable top-k.
const cut = fusedToHits(
  reciprocalRankFusion([
    mergeHitsByConversation([
      { conversationId: 'c1', id: '1', score: 5, lexicalScore: 8, kind: 'message', matchedBy: 'literal' },
      { conversationId: 'c2', id: '2', score: 9, lexicalScore: 7, kind: 'message', matchedBy: 'literal' },
    ]),
  ]),
  10,
);
const beforeIds = cut.map((h) => h.conversationId).sort();
const reranked = rerankHitsByBoost(cut);
assert.deepEqual(
  [...reranked.map((h) => h.conversationId)].sort(),
  beforeIds,
  'rerankHitsByBoost must not change membership',
);
assert.equal(reranked[0].conversationId, 'c2'); // higher boostScore

console.log('test-memory-search-fusion: ok');
