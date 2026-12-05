/** node tests/test-search-metrics.mjs */
import assert from 'node:assert/strict';
import {
  emptySearchMetrics,
  normalizeSearchMetrics,
  summarizeSearchOutcome,
  recordSearchQuery,
  recordSearchExpand,
  __resetSearchMetricsForTests,
} from '../src/privacy/search-metrics.js';

__resetSearchMetricsForTests();

assert.equal(emptySearchMetrics().searches, 0);

{
  const s = summarizeSearchOutcome({
    hits: [
      { conversationId: 'c1', kind: 'title', messageId: null },
      { conversationId: 'c1', kind: 'message', messageId: 'm1' },
      { conversationId: 'c2', kind: 'title', messageId: null },
    ],
    conversations: [{ id: 'c1' }, { id: 'c2' }],
  });
  assert.equal(s.messageHits, 1);
  assert.equal(s.titleHits, 2);
  assert.equal(s.conversationHits, 2);
  assert.equal(s.titleOnlyRescue, false);
  assert.equal(s.trulyEmpty, false);
}

{
  const s = summarizeSearchOutcome({
    hits: [{ conversationId: 'c9', kind: 'title', messageId: null }],
    conversations: [{ id: 'c9' }],
  });
  assert.equal(s.messageHits, 0);
  assert.equal(s.conversationHits, 1);
  assert.equal(s.titleOnlyRescue, true);
}

{
  const s = summarizeSearchOutcome({
    hits: [],
    conversations: [],
    panelClientFallback: true,
  });
  assert.equal(s.panelClientFallback, true);
  assert.equal(s.trulyEmpty, false);
}

{
  const s = summarizeSearchOutcome({ hits: [], conversations: [] });
  assert.equal(s.trulyEmpty, true);
}

const r1 = await recordSearchQuery(
  summarizeSearchOutcome({
    hits: [{ conversationId: 'c1', kind: 'title' }],
    conversations: [{ id: 'c1' }],
    latencyMs: 12,
  }),
);
assert.ok(r1.searchId);
assert.equal(r1.searches, 1);
assert.equal(r1.titleOnlyRescue, 1);
// Must not have query/snippet fields on stored metrics shape
assert.equal('query' in r1, false);
assert.equal('snippet' in normalizeSearchMetrics(r1), false);

await recordSearchExpand(r1.searchId);
const after = await recordSearchExpand('other-id');
assert.equal(after.expanded, 1); // only latest search id counts

console.log('test-search-metrics: ok');
