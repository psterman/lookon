/** node tests/test-saved-memory-index.mjs */
import assert from 'node:assert/strict';
import {
  MemoryTextIndex,
  tokenize,
  normalizeTerms,
  makeSnippet,
  titleDocId,
  sessionDocId,
  bm25Score,
} from '../src/saved/saved-memory-index.js';
import {
  mergeHitsByConversation,
  reciprocalRankFusion,
} from '../src/saved/memory-search-fusion.js';

assert.deepEqual(normalizeTerms('  Hello  WORLD '), ['hello', 'world']);
assert.ok(tokenize('transformer model').includes('transformer'));
assert.ok(tokenize('人工智能').includes('人工'));
assert.ok(tokenize('人工智能').includes('智能'));
assert.ok(tokenize('人工智能').includes('人'));

const idx = new MemoryTextIndex();
idx.upsert({
  id: 'm1',
  conversationId: 'c1',
  role: 'assistant',
  turnIndex: 1,
  createdAt: 100,
  kind: 'message',
  text: 'We use transformer models for translation.',
});
idx.upsert({
  id: 'm2',
  conversationId: 'c2',
  role: 'user',
  turnIndex: 0,
  createdAt: 200,
  kind: 'message',
  text: '请解释一下人工智能的基本概念',
});
idx.upsert({
  id: titleDocId('c2'),
  conversationId: 'c2',
  kind: 'title',
  createdAt: 200,
  text: 'AI 入门笔记',
});

const en = idx.search('transformer', { mode: 'strict' });
assert.equal(en.length, 1);
assert.equal(en[0].conversationId, 'c1');
assert.ok(/transformer/i.test(en[0].snippet));

const zh = idx.search('人工智能', { mode: 'strict' });
assert.ok(zh.some((h) => h.id === 'm2'));
assert.ok(zh.every((h) => h.conversationId === 'c2' || h.snippet));

const andHit = idx.search('transformer translation', { mode: 'strict' });
assert.equal(andHit.length, 1);

const miss = idx.search('transformer quantum', { mode: 'strict' });
assert.equal(miss.length, 0);

const titleHit = idx.search('入门', { mode: 'strict' });
assert.ok(titleHit.some((h) => h.kind === 'title'));

idx.removeConversation('c1');
assert.equal(idx.search('transformer', { mode: 'strict' }).length, 0);

const snip = makeSnippet('aaaa transformer bbbb cccc', ['transformer'], { radius: 8, maxLen: 40 });
assert.ok(snip.includes('transformer'));

// --- L1 relaxed OR ---
const idx2 = new MemoryTextIndex();
idx2.upsert({
  id: 'a1',
  conversationId: 'ca',
  role: 'assistant',
  kind: 'message',
  text: '只谈缓存策略',
  createdAt: 1,
});
idx2.upsert({
  id: 'a2',
  conversationId: 'cb',
  role: 'assistant',
  kind: 'message',
  text: 'redis 与 persistence',
  createdAt: 2,
});
const relaxed = idx2.search('redis 缓存', { mode: 'relaxed' });
assert.ok(relaxed.length >= 1);
assert.ok(relaxed.every((h) => h.relaxed === true));
assert.ok(relaxed.some((h) => h.conversationId === 'ca' || h.conversationId === 'cb'));
assert.equal(idx2.search('redis 缓存', { mode: 'strict' }).length, 0);

// --- BM25 prefers rarer term ---
assert.ok(bm25Score(2, 1, 100, 10, 10) > bm25Score(2, 50, 100, 10, 10));

// --- role boost: user > assistant for same text ---
const idx3 = new MemoryTextIndex();
idx3.upsert({
  id: 'u1',
  conversationId: 'cu',
  role: 'user',
  kind: 'message',
  text: 'uniquephrase alpha',
  createdAt: 1,
});
idx3.upsert({
  id: 'as1',
  conversationId: 'cas',
  role: 'assistant',
  kind: 'message',
  text: 'uniquephrase alpha',
  createdAt: 1,
});
const roleRank = idx3.search('uniquephrase', { mode: 'strict', roleBoost: true });
assert.equal(roleRank[0].id, 'u1');

// Role boost changes doc score order, but merge/RRF input order follows lexicalScore.
const withBoost = idx3.search('uniquephrase', { mode: 'strict', roleBoost: true });
const noBoost = idx3.search('uniquephrase', { mode: 'strict', roleBoost: false });
assert.equal(withBoost[0].id, 'u1');
assert.ok(withBoost[0].score > withBoost[1].score);
assert.equal(
  withBoost[0].lexicalScore,
  noBoost.find((h) => h.id === withBoost[0].id)?.lexicalScore,
);
const rrfBoost = reciprocalRankFusion([mergeHitsByConversation(withBoost)]);
const rrfPlain = reciprocalRankFusion([mergeHitsByConversation(noBoost)]);
assert.deepEqual(
  rrfBoost.map((h) => h.conversationId),
  rrfPlain.map((h) => h.conversationId),
  'roleBoost must not change RRF conversation order when only scores are boosted',
);

// --- session aggregate doc ---
const idx4 = new MemoryTextIndex();
idx4.upsert({
  id: sessionDocId('cs'),
  conversationId: 'cs',
  role: 'session',
  kind: 'session',
  text: 'Redis 持久化选型\nRedis 持久化怎么选 RDB 还是 AOF',
  createdAt: 1,
});
idx4.upsert({
  id: 'follow',
  conversationId: 'cs',
  role: 'user',
  kind: 'message',
  text: '那内存呢',
  createdAt: 2,
});
const sess = idx4.search('Redis 内存', { mode: 'relaxed' });
assert.ok(sess.some((h) => h.conversationId === 'cs'));

// --- synonym termSources ---
const idx5 = new MemoryTextIndex();
idx5.upsert({
  id: 'syn1',
  conversationId: 'csyn',
  role: 'assistant',
  kind: 'message',
  text: 'how to reduce hallucination in answers',
  createdAt: 1,
});
const synHit = idx5.search('幻觉', {
  mode: 'relaxed',
  termSources: [
    { term: '幻觉', source: 'literal' },
    { term: 'hallucination', source: 'synonym' },
  ],
});
assert.ok(synHit.some((h) => h.id === 'syn1'));
assert.ok(synHit.some((h) => h.matchedBy === 'synonym' || h.snippet.includes('hallucination')));

console.log('test-saved-memory-index: ok');
