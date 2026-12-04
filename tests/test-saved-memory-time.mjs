/** Conversation source times — re-sync must not refresh old chats to "today". */
import assert from 'node:assert/strict';
import {
  parseSourceTimeMs,
  timesFromMessages,
  resolveConversationTimes,
  withSourceTimes,
  conversationActivityMs,
  conversationFilterMs,
} from '../src/saved/saved-memory-time.js';

assert.equal(parseSourceTimeMs('2024-06-01T12:00:00.000Z'), Date.parse('2024-06-01T12:00:00.000Z'));
assert.equal(parseSourceTimeMs(1_700_000_000_000), 1_700_000_000_000);
assert.equal(parseSourceTimeMs('nope'), 0);
assert.equal(parseSourceTimeMs(null), 0);

{
  const a = Date.parse('2024-01-01T00:00:00.000Z');
  const b = Date.parse('2024-01-03T00:00:00.000Z');
  const c = Date.parse('2024-01-02T00:00:00.000Z');
  const t = timesFromMessages([
    { createdAt: a },
    { createdAt: b },
    { createdAt: c },
    { role: 'user', content: 'x' },
    { createdAt: 3 }, // seq counter — ignore
  ]);
  assert.equal(t.createdAt, a);
  assert.equal(t.lastActivityAt, b);
}

const now = 5_000_000_000_000;
const oldStart = Date.parse('2024-01-10T08:00:00.000Z');
const oldAct = Date.parse('2024-01-11T09:00:00.000Z');

{
  // First insert with source times.
  const row = resolveConversationTimes({
    existing: null,
    incoming: {
      createdAt: oldStart,
      lastActivityAt: oldAct,
      timeSource: 'api',
    },
    now,
  });
  assert.equal(row.createdAt, oldStart);
  assert.equal(row.lastActivityAt, oldAct);
  assert.equal(row.syncedAt, now);
  assert.equal(row.updatedAt, oldAct);
  assert.equal(row.timeSource, 'api');
}

{
  // Re-sync without new source times must keep activity, only bump syncedAt.
  const existing = {
    createdAt: oldStart,
    lastActivityAt: oldAct,
    syncedAt: now - 10_000,
    updatedAt: oldAct,
    timeSource: 'api',
  };
  const row = resolveConversationTimes({
    existing,
    incoming: { title: 'same' },
    now,
  });
  assert.equal(row.createdAt, oldStart);
  assert.equal(row.lastActivityAt, oldAct);
  assert.equal(row.syncedAt, now);
  assert.equal(row.updatedAt, oldAct);
  assert.notEqual(row.lastActivityAt, now);
  assert.equal(row.timeSource, 'api');
}

{
  // Re-sync with newer remote activity advances lastActivityAt only.
  const newer = oldAct + 86_400_000;
  const existing = {
    createdAt: oldStart,
    lastActivityAt: oldAct,
    syncedAt: now - 10_000,
    updatedAt: oldAct,
    timeSource: 'api',
  };
  const row = resolveConversationTimes({
    existing,
    incoming: { lastActivityAt: newer, timeSource: 'api' },
    now,
  });
  assert.equal(row.createdAt, oldStart);
  assert.equal(row.lastActivityAt, newer);
  assert.equal(row.updatedAt, newer);
  assert.equal(row.syncedAt, now);
}

{
  // No reliable time → first_seen / unknown; still record syncedAt.
  const row = resolveConversationTimes({
    existing: null,
    incoming: {},
    now,
  });
  assert.equal(row.createdAt, now);
  assert.equal(row.lastActivityAt, now);
  assert.equal(row.syncedAt, now);
  assert.equal(row.timeSource, 'first_seen');
}

{
  const created = Date.parse('2024-05-01T00:00:00.000Z');
  const activity = Date.parse('2024-05-02T00:00:00.000Z');
  const syncish = Date.parse('2026-11-30T00:00:00.000Z');
  const conv = {
    lastActivityAt: activity,
    createdAt: created,
    updatedAt: syncish, // stale sync-shaped value must not win over lastActivityAt
    syncedAt: syncish,
  };
  assert.equal(conversationActivityMs(conv), activity);
  // Date filter prefers conversation start when known.
  assert.equal(conversationFilterMs(conv), created);
}

{
  // Legacy rows: only updatedAt (sync-shaped) — use it until backfilled.
  const legacy = Date.parse('2025-06-01T00:00:00.000Z');
  const created = Date.parse('2024-01-01T00:00:00.000Z');
  assert.equal(conversationActivityMs({ updatedAt: legacy }), legacy);
  assert.equal(conversationFilterMs({ createdAt: created, updatedAt: legacy }), created);
}

{
  const attached = withSourceTimes(
    { source: 'agent', platform: 'dsh', externalId: 's1', title: 'T' },
    [
      { role: 'user', content: 'a', timestamp: oldStart },
      { role: 'assistant', content: 'b', timestamp: oldAct },
    ],
  );
  assert.equal(attached.conversation.createdAt, oldStart);
  assert.equal(attached.conversation.lastActivityAt, oldAct);
  assert.equal(attached.conversation.timeSource, 'message');
  assert.equal(attached.messages[0].createdAt, oldStart);
}

console.log('test-saved-memory-time: ok');
