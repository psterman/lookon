/** node tests/test-memory-semantic.mjs — L2/L3 degrade & probe helpers */
import assert from 'node:assert/strict';
import { MemoryTextIndex, sessionDocId } from '../src/saved/saved-memory-index.js';
import { expandQueryTerms } from '../src/saved/memory-query-expand.js';
import {
  mergeHitsByConversation,
  reciprocalRankFusion,
  fusedToHits,
} from '../src/saved/memory-search-fusion.js';

/** Probe Chrome SemanticEmbedder without assuming it exists. */
function probeEmbeddingModel() {
  try {
    const Emb =
      globalThis.SemanticEmbedder ||
      globalThis.EmbeddingModel ||
      (globalThis.ai && (globalThis.ai.semanticEmbedder || globalThis.ai.embeddingModel)) ||
      null;
    return { available: !!Emb, api: Emb ? 'present' : 'missing' };
  } catch {
    return { available: false, api: 'error' };
  }
}

/**
 * Simulate L3-a rewrite failure → fall back to L1/L2 search without throwing.
 * @param {MemoryTextIndex} idx
 * @param {string} query
 * @param {() => Promise<string>} rewriteFn
 */
async function searchWithOptionalRewrite(idx, query, rewriteFn) {
  let usedQueryRewrite = false;
  let q = query;
  try {
    if (typeof rewriteFn === 'function') {
      const rewritten = await rewriteFn(query);
      if (rewritten && String(rewritten).trim()) {
        q = String(rewritten).trim();
        usedQueryRewrite = true;
      }
    }
  } catch {
    usedQueryRewrite = false;
    q = query;
  }
  const termSources = expandQueryTerms(q, { enabled: true });
  let hits = idx.search(q, { mode: 'strict', termSources, limit: 20 });
  let relaxed = false;
  if (!hits.length) {
    hits = idx.search(q, { mode: 'relaxed', termSources, limit: 20 });
    relaxed = true;
  }
  const fused = fusedToHits(
    reciprocalRankFusion([mergeHitsByConversation(hits)]),
    10,
  );
  return { hits: fused, relaxed, usedQueryRewrite, queryUsed: q };
}

const probe = probeEmbeddingModel();
assert.equal(probe.available, false);
assert.ok(probe.api === 'missing' || probe.api === 'error');

const idx = new MemoryTextIndex();
idx.upsert({
  id: sessionDocId('c1'),
  conversationId: 'c1',
  kind: 'session',
  role: 'session',
  text: 'Redis 持久化\nRedis RDB AOF',
  createdAt: 1,
});
idx.upsert({
  id: 'm1',
  conversationId: 'c1',
  kind: 'message',
  role: 'user',
  text: '那内存呢',
  createdAt: 2,
});
idx.upsert({
  id: 'm2',
  conversationId: 'c2',
  kind: 'message',
  role: 'assistant',
  text: 'how to reduce hallucination',
  createdAt: 1,
});

// Synonym expand hits English body
const syn = expandQueryTerms('幻觉');
assert.ok(syn.some((t) => t.term === 'hallucination' && t.source === 'synonym'));
const synHits = idx.search('幻觉', { mode: 'relaxed', termSources: syn });
assert.ok(synHits.some((h) => h.conversationId === 'c2'));

// Rewrite channel failure must not break search
const failed = await searchWithOptionalRewrite(idx, 'Redis', async () => {
  throw new Error('channel_down');
});
assert.equal(failed.usedQueryRewrite, false);
assert.ok(failed.hits.length >= 1);

const okRewrite = await searchWithOptionalRewrite(idx, '内存', async () => 'Redis 内存');
assert.equal(okRewrite.usedQueryRewrite, true);
assert.ok(okRewrite.hits.some((h) => h.conversationId === 'c1'));

// RRF not worse than single list length
const a = mergeHitsByConversation(synHits);
const fused = reciprocalRankFusion([a]);
assert.ok(fused.length <= Math.max(1, a.length + 1));
assert.ok(fused.every((h) => typeof h.fusedRank === 'number'));

console.log('test-memory-semantic: ok');
