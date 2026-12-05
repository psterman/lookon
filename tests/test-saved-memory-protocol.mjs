/**
 * Protocol metadata + cover protection for memory upsert.
 * Requires fake-indexeddb (same as test-saved-memory-idb.mjs).
 */
try {
  await import('fake-indexeddb/auto');
} catch {
  console.log('test-saved-memory-protocol: skip (no fake-indexeddb)');
  process.exit(0);
}

import assert from 'node:assert/strict';
import {
  memoryUpsert,
  listMessages,
  listConversations,
  clearAllMemory,
  shouldReplaceMessages,
  canOverwriteCompleteness,
} from '../src/saved/saved-memory-store.js';
import { normalizeOpencodeExternalId } from '../src/saved/session-identity.js';

await clearAllMemory();

assert.equal(canOverwriteCompleteness('partial', 'full'), false);
assert.equal(
  shouldReplaceMessages(
    { completeness: 'full', sourceKind: 'local_transcript' },
    { completeness: 'partial', consistency: 'paired' },
  ),
  false,
);
assert.equal(
  shouldReplaceMessages(
    { completeness: 'full' },
    { completeness: 'full', consistency: 'main-only' },
  ),
  false,
);
assert.equal(
  shouldReplaceMessages(
    { completeness: 'full', sourceKind: 'local_transcript' },
    { completeness: 'partial', consistency: 'wal-fallback' },
  ),
  false,
);

// Create full local transcript
const full = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'cursor',
    externalId: 'composer-1',
    title: 'Full',
    sourceKind: 'local_transcript',
    completeness: 'full',
    nativeSessionId: 'composer-1',
    identityConfidence: 'native',
    parserVersion: 'v1',
    contentHash: 'aaa',
    consistency: 'paired',
    origin: { databasePath: 'state.vscdb' },
    sync: { lastParsedAt: 1, parserVersion: 'v1' },
  },
  messages: [
    { role: 'user', content: 'hello full', turnIndex: 0, externalId: 'u1' },
    { role: 'assistant', content: 'reply full', turnIndex: 1, externalId: 'a1' },
  ],
  replaceMessages: true,
});
assert.equal(full.created, true);
assert.equal(full.conversation.completeness, 'full');
assert.equal(full.conversation.sourceKind, 'local_transcript');
assert.equal(full.conversation.nativeSessionId, 'composer-1');
assert.equal((await listMessages(full.conversation.id)).length, 2);

// Partial must not overwrite full messages
const partial = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'cursor',
    externalId: 'composer-1',
    title: 'Partial attempt',
    sourceKind: 'local_transcript',
    completeness: 'partial',
    consistency: 'wal-fallback',
    parserVersion: 'v2',
  },
  messages: [{ role: 'user', content: 'truncated partial only', turnIndex: 0, externalId: 'u9' }],
  replaceMessages: true,
});
assert.equal(partial.created, false);
assert.equal(partial.skippedCover, true);
assert.equal(partial.conversation.completeness, 'full'); // never decreased
assert.equal(partial.conversation.title, 'Partial attempt'); // title may update
assert.equal((await listMessages(full.conversation.id)).length, 2);
assert.equal((await listMessages(full.conversation.id))[0].content, 'hello full');

// main-only (resolve-time WAL-without-SHM / open fallback cousin) also must not wipe full msgs
const mainOnly = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'cursor',
    externalId: 'composer-1',
    title: 'Main-only attempt',
    sourceKind: 'local_transcript',
    completeness: 'partial',
    consistency: 'main-only',
    parserVersion: 'v2b',
  },
  messages: [{ role: 'user', content: 'should not replace', turnIndex: 0, externalId: 'u8' }],
  replaceMessages: true,
});
assert.equal(mainOnly.skippedCover, true);
assert.equal(mainOnly.conversation.completeness, 'full');
const keptAfterMainOnly = await listMessages(full.conversation.id);
assert.equal(keptAfterMainOnly.length, 2);
assert.equal(keptAfterMainOnly[0].content, 'hello full');
assert.equal(keptAfterMainOnly[1].content, 'reply full');

// Same native session / path change still one row; parserVersion bump with full can replace
const rebuilt = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'cursor',
    externalId: 'composer-1',
    title: 'Rebuilt',
    sourceKind: 'local_transcript',
    completeness: 'full',
    consistency: 'paired',
    parserVersion: 'v3',
    contentHash: 'bbb',
    origin: { databasePath: 'other/state.vscdb' },
  },
  messages: [
    { role: 'user', content: 'hello rebuilt', turnIndex: 0, externalId: 'u1' },
    { role: 'assistant', content: 'reply rebuilt', turnIndex: 1, externalId: 'a1' },
  ],
  replaceMessages: true,
});
assert.equal(rebuilt.created, false);
assert.equal(rebuilt.replacedMessages, true);
assert.equal(rebuilt.conversation.parserVersion, 'v3');
assert.equal(rebuilt.conversation.origin.databasePath, 'other/state.vscdb');
const msgs = await listMessages(full.conversation.id);
assert.equal(msgs.length, 2);
assert.equal(msgs[0].content, 'hello rebuilt');

// OpenCode old/new externalId → same conversation
await clearAllMemory();
const oc1 = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'opencode',
    externalId: normalizeOpencodeExternalId('ses-oc'),
    title: 'OC',
    sourceKind: 'local_transcript',
    completeness: 'full',
    nativeSessionId: 'ses-oc',
  },
  messages: [{ role: 'user', content: 'oc', turnIndex: 0 }],
});
const oc2 = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'opencode',
    externalId: normalizeOpencodeExternalId('opencode:ses-oc'),
    title: 'OC2',
    sourceKind: 'local_transcript',
    completeness: 'full',
    nativeSessionId: 'ses-oc',
  },
  messages: [{ role: 'user', content: 'oc2', turnIndex: 0 }],
  replaceMessages: true,
});
assert.equal(oc1.created, true);
assert.equal(oc2.created, false);
assert.equal((await listConversations()).length, 1);
assert.equal(oc2.conversation.externalId, 'opencode:ses-oc');

// contentHash must not affect identity — different hash, same externalId → update
const hashed = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'opencode',
    externalId: 'opencode:ses-oc',
    title: 'OC3',
    contentHash: 'totally-different',
    completeness: 'full',
  },
  messages: [{ role: 'user', content: 'oc3', turnIndex: 0 }],
});
assert.equal(hashed.created, false);
assert.equal((await listConversations()).length, 1);
assert.equal(hashed.conversation.contentHash, 'totally-different');

// Legacy row without protocol fields gets defaults on list
await clearAllMemory();
const legacy = await memoryUpsert({
  conversation: {
    source: 'agent',
    platform: 'codex',
    externalId: 'legacy-1',
    title: 'Legacy',
  },
  messages: [{ role: 'user', content: 'hi', turnIndex: 0 }],
});
assert.equal(legacy.conversation.sourceKind, 'local_transcript');
assert.equal(legacy.conversation.completeness, 'partial');
const listed = await listConversations();
assert.equal(listed[0].sourceKind, 'local_transcript');

console.log('test-saved-memory-protocol: ok');
