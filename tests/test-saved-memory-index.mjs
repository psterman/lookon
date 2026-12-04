/** node tests/test-saved-memory-index.mjs */
import assert from 'node:assert/strict';
import {
  MemoryTextIndex,
  tokenize,
  normalizeTerms,
  makeSnippet,
  titleDocId,
} from '../src/saved/saved-memory-index.js';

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

const en = idx.search('transformer');
assert.equal(en.length, 1);
assert.equal(en[0].conversationId, 'c1');
assert.ok(/transformer/i.test(en[0].snippet));

const zh = idx.search('人工智能');
assert.ok(zh.some((h) => h.id === 'm2'));
assert.ok(zh.every((h) => h.conversationId === 'c2' || h.snippet));

const andHit = idx.search('transformer translation');
assert.equal(andHit.length, 1);

const miss = idx.search('transformer quantum');
assert.equal(miss.length, 0);

const titleHit = idx.search('入门');
assert.ok(titleHit.some((h) => h.kind === 'title'));

idx.removeConversation('c1');
assert.equal(idx.search('transformer').length, 0);

const snip = makeSnippet('aaaa transformer bbbb cccc', ['transformer'], { radius: 8, maxLen: 40 });
assert.ok(snip.includes('transformer'));

console.log('test-saved-memory-index: ok');
