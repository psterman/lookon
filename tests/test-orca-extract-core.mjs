/** node tests/test-orca-extract-core.mjs */
import assert from 'node:assert/strict';
import {
  applyRevisionOverwrite,
  extractOrcaRowText,
  reconstructItemsFromOutcomePatches,
  messagesFromOrcaItems,
  payloadFromOrcaSession,
  parseOrcaSessionRecord,
  looksLikeOrcaDbName,
} from '../src/saved/orca-extract-core.js';

assert.equal(looksLikeOrcaDbName('agent-session-journal.db'), true);
assert.equal(looksLikeOrcaDbName('agent-session-journal'), true);
assert.equal(looksLikeOrcaDbName('agent-session-journal.db-wal'), false);

// Outcomes pointer rows must not become chat content.
const collapsed = applyRevisionOverwrite([
  {
    seq: 1,
    row_json: JSON.stringify({ v: 5, kind: 'outcomes', epoch: 'ep', seq: 1 }),
  },
  {
    seq: 2,
    row_json: JSON.stringify({
      kind: 'message',
      itemId: 'a',
      revision: 0,
      body: { role: 'user', blocks: [{ type: 'text', text: 'hi' }] },
    }),
  },
]);
assert.equal(collapsed.length, 1);
assert.equal(extractOrcaRowText(collapsed[0].payload), 'hi');

const items = reconstructItemsFromOutcomePatches([
  {
    seq: 1,
    field: 'items',
    entry_key: JSON.stringify('orca:u1'),
    ordinal: 'a',
    value_json: JSON.stringify({
      itemId: 'orca:u1',
      revision: 0,
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'draft' }] },
      sequence: 1,
      observedAt: 10,
    }),
  },
  {
    seq: 2,
    field: 'items',
    entry_key: JSON.stringify('orca:u1'),
    ordinal: 'b',
    value_json: JSON.stringify({
      itemId: 'orca:u1',
      revision: 2,
      body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'final' }] },
      sequence: 2,
      observedAt: 20,
    }),
  },
  {
    seq: 3,
    field: 'items',
    entry_key: JSON.stringify('orca:a1'),
    ordinal: 'c',
    value_json: JSON.stringify({
      itemId: 'orca:a1',
      revision: 0,
      body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: 'yo' }] },
      sequence: 3,
      observedAt: 30,
    }),
  },
  {
    seq: 4,
    field: 'items',
    entry_key: JSON.stringify('legacy:turn'),
    ordinal: 'd',
    value_json: JSON.stringify({
      itemId: 'legacy:turn',
      revision: 1,
      body: { kind: 'turn', state: 'completed' },
      sequence: 4,
      observedAt: 40,
    }),
  },
]);
assert.equal(items.length, 3);
const mapped = messagesFromOrcaItems(items);
assert.deepEqual(
  mapped.messages.map((m) => [m.role, m.content]),
  [
    ['user', 'final'],
    ['assistant', 'yo'],
  ],
);

const meta = parseOrcaSessionRecord('ses1', {
  title: 'T',
  schemaVersion: 2,
  createdAt: 1700000000000,
  updatedAt: 1700000001000,
});
const payload = payloadFromOrcaSession(meta, { items }, { fileName: 'agent-session-journal.db' });
assert.equal(payload.conversation.platform, 'orca');
assert.equal(payload.conversation.externalId, 'ses1');
assert.deepEqual(
  payload.messages.map((m) => [m.role, m.content]),
  [
    ['user', 'final'],
    ['assistant', 'yo'],
  ],
);

// outcomes-only journalRows must not invent messages
const empty = payloadFromOrcaSession(meta, {
  journalRows: [{ epoch: 'ep', seq: 1, row_json: { kind: 'outcomes', v: 5 } }],
});
assert.equal(empty, null);

console.log('test-orca-extract-core: ok');
