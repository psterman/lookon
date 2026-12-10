import assert from 'node:assert/strict';
import '../src/saved/saved-import-marvis.js';
import { pairsFromConversationRows } from '../src/saved/marvis-extract-core.js';

const api = globalThis.LookonMarvisImport;

assert.equal(api.looksLikeMarvisDbName('data.db'), true);
assert.equal(api.looksLikeMarvisDbName('data'), true);
assert.equal(api.looksLikeMarvisDbName('data.db-wal'), false);
assert.equal(api.looksLikeMarvisDbName('data.db-shm'), false);
assert.equal(api.looksLikeMarvisWalName('data.db-wal'), true);
assert.equal(api.looksLikeMarvisShmName('data.db-shm'), true);

const bundle = api.resolveMarvisDbBundle([
  { name: 'notes.db', size: 10 },
  { name: 'data.db', size: 100 },
  { name: 'data.db-wal', size: 20 },
  { name: 'data.db-shm', size: 1 },
  { name: 'marvis_qa.jsonl', size: 5 },
]);
assert.equal(bundle.main.name, 'data.db');
assert.equal(bundle.wal.name, 'data.db-wal');
assert.equal(bundle.shm.name, 'data.db-shm');

// Prefer session DB over business/memory even when those files are larger,
// and accept bare "data" (Windows hiding .db).
const preferData = api.resolveMarvisDbBundle([
  { name: 'business', size: 999999 },
  { name: 'memory', size: 888888 },
  { name: 'data', size: 1000 },
  { name: 'data.db-wal', size: 200 },
]);
assert.equal(preferData.main.name, 'data');
assert.equal(preferData.wal.name, 'data.db-wal');

const pairs = pairsFromConversationRows(
  { conversation_id: 'c1', title: 'T', created_at: '2024-01-01' },
  [
    {
      conversation_id: 'c1',
      response_id: 'r1',
      message_id: 'm1',
      message_seq: 1,
      role: 'user',
      content: '你好',
      metadata: '{}',
      tool_calls: '[]',
      created_at: '2024-01-01T00:00:00Z',
    },
    {
      conversation_id: 'c1',
      response_id: 'r1',
      message_id: 'm2',
      message_seq: 2,
      role: 'assistant',
      content: '中间稿',
      metadata: '{}',
      tool_calls: '[]',
      created_at: '2024-01-01T00:00:01Z',
    },
    {
      conversation_id: 'c1',
      response_id: 'r1',
      message_id: 'm3',
      message_seq: 3,
      role: 'assistant',
      content: '最终回答',
      metadata: JSON.stringify({ isFinal: true }),
      tool_calls: '[]',
      created_at: '2024-01-01T00:00:02Z',
    },
  ],
  { pickAnswer: api.pickAnswer, questionText: api.questionText },
);
assert.equal(pairs.length, 1);
assert.equal(pairs[0].question, '你好');
assert.equal(pairs[0].answer, '最终回答');
assert.equal(pairs[0].answer_source, 'isFinal');

console.log('test-saved-import-marvis-bundle: ok');
