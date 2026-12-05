/** node tests/test-memory-query-expand.mjs */
import assert from 'node:assert/strict';
import {
  expandQueryTerms,
  literalTermsOnly,
  MAX_SYNONYM_EXPANSIONS,
} from '../src/saved/memory-query-expand.js';

const terms = expandQueryTerms('幻觉 问题');
assert.ok(terms.some((t) => t.term === '幻觉' && t.source === 'literal'));
assert.ok(terms.some((t) => t.term === 'hallucination' && t.source === 'synonym'));
assert.ok(literalTermsOnly(terms).includes('幻觉'));
assert.ok(!literalTermsOnly(terms).includes('hallucination'));

const limited = expandQueryTerms('幻觉 缓存 嵌入 报错 推理', { maxExpand: 2 });
assert.equal(limited.filter((t) => t.source === 'synonym').length, 2);
assert.ok(MAX_SYNONYM_EXPANSIONS >= 2);

const off = expandQueryTerms('幻觉', { enabled: false });
assert.ok(off.every((t) => t.source === 'literal'));

console.log('test-memory-query-expand: ok');
