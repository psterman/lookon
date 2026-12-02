/**
 * Optional IDB integration test. Requires fake-indexeddb:
 *   npm i fake-indexeddb
 * or point NODE_PATH at an install that has it.
 */
let loaded = false;
try {
  await import('fake-indexeddb/auto');
  loaded = true;
} catch {
  try {
    await import('file:///C:/Users/pstem/AppData/Local/Temp/lookon-idb-test/node_modules/fake-indexeddb/auto/index.mjs');
    loaded = true;
  } catch {
    console.log('test-saved-memory-idb: skip (no fake-indexeddb)');
    process.exit(0);
  }
}
void loaded;

import assert from 'node:assert/strict';
import { memoryUpsert, listMessages, listConversations, deleteConversation, clearAllMemory } from './saved-memory-store.js';
import { saveRecord, listRecords, DB_VERSION } from './saved-store.js';

assert.equal(DB_VERSION, 4);

const oldStart = Date.parse('2024-03-01T08:00:00.000Z');
const oldAct = Date.parse('2024-03-02T09:00:00.000Z');
const payload = {
  conversation: {
    source: 'agent',
    platform: 'codex',
    externalId: 'sess-idem-1',
    title: 'T',
    createdAt: oldStart,
    lastActivityAt: oldAct,
    timeSource: 'message',
  },
  messages: [
    { role: 'user', content: 'hi', turnIndex: 0, externalId: 'u1', createdAt: oldStart },
    { role: 'assistant', content: 'yo', turnIndex: 1, externalId: 'a1', createdAt: oldAct },
  ],
};
const a = await memoryUpsert(payload);
const beforeAct = a.conversation.lastActivityAt;
const beforeCreated = a.conversation.createdAt;
const b = await memoryUpsert(payload);
assert.equal(a.created, true);
assert.equal(b.created, false);
assert.equal(beforeCreated, oldStart);
assert.equal(beforeAct, oldAct);
// Re-sync must not refresh activity to "today".
assert.equal(b.conversation.lastActivityAt, oldAct);
assert.equal(b.conversation.createdAt, oldStart);
assert.ok(Number(b.conversation.syncedAt) >= Number(a.conversation.syncedAt));
assert.notEqual(b.conversation.lastActivityAt, b.conversation.syncedAt);
assert.equal((await listConversations()).length, 1);
assert.equal((await listMessages(a.conversation.id)).length, 2);

await saveRecord({
  answer: 'pointer quote text for bookmark',
  url: 'https://chatgpt.com/c/abc',
  platform: 'chatgpt',
  messageId: 'bm1',
});
assert.equal((await listRecords()).length, 1);

await deleteConversation(a.conversation.id);
assert.equal((await listConversations()).length, 0);
assert.equal((await listRecords()).length, 1);

await memoryUpsert(payload);
await clearAllMemory();
assert.equal((await listConversations()).length, 0);
assert.equal((await listRecords()).length, 1);

console.log('test-saved-memory-idb: ok');
