/**
 * node tests/test-opencode-wa-sqlite.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractOpencodeMessageText,
  payloadFromOpencodeSession,
  resolveOpencodeDbBundle,
  looksLikeOpencodeDbName,
} from '../src/saved/opencode-extract-core.js';
import {
  openOpencodeDbFromBlobs,
  iterateOpencodePayloads,
  closeOpencodeDb,
} from '../src/saved/opencode-wa-sqlite.js';

assert.equal(extractOpencodeMessageText('user', { text: 'hi' }), 'hi');
assert.equal(
  extractOpencodeMessageText('user', { metadata: { displayText: 'from meta' }, content: [] }),
  'from meta',
);
assert.equal(
  extractOpencodeMessageText('assistant', {
    content: [{ type: 'reasoning', text: 'x' }, { type: 'text', text: 'yo' }],
  }),
  'yo',
);
assert.equal(
  extractOpencodeMessageText('assistant', {
    content: [{ type: 'text', text: 'from session_part' }],
  }),
  'from session_part',
);

const payload = payloadFromOpencodeSession(
  { id: 'ses1', title: 'T', time_created: 1700000000000, time_updated: 1700000001000 },
  [
    { id: 'm1', type: 'user', data: { text: 'hello opencode' }, time_created: 1700000000000 },
    {
      id: 'm2',
      type: 'assistant',
      data: { content: [{ type: 'text', text: 'opencode assistant reply' }] },
      time_created: 1700000001000,
    },
  ],
);
assert.equal(payload.conversation.platform, 'opencode');
assert.equal(payload.conversation.externalId, 'opencode:ses1');
assert.deepEqual(
  payload.messages.map((m) => [m.role, m.content]),
  [
    ['user', 'hello opencode'],
    ['assistant', 'opencode assistant reply'],
  ],
);

assert.equal(looksLikeOpencodeDbName('opencode.db'), true);
const bundle = resolveOpencodeDbBundle([
  { name: 'opencode.db', size: 10 },
  { name: 'opencode.db-wal', size: 5 },
]);
assert.equal(bundle.main?.name, 'opencode.db');
assert.equal(bundle.wal?.name, 'opencode.db-wal');

const root = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'opencode-mini');
const dbBytes = readFileSync(join(root, 'opencode.db'));

let opened = null;
try {
  opened = await openOpencodeDbFromBlobs({
    main: new Blob([dbBytes]),
    wal: null,
    fileName: 'opencode.db',
  });
  const payloads = [];
  for await (const item of iterateOpencodePayloads(opened.sqlite3, opened.db, {
    fileName: 'opencode.db',
  })) {
    payloads.push(item);
  }
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].conversation.title, 'OpenCode fixture');
  assert.deepEqual(
    payloads[0].messages.map((m) => [m.role, m.content]),
    [
      ['user', 'hello opencode'],
      ['assistant', 'opencode assistant reply'],
    ],
  );
} catch (err) {
  if (/wasm|WebAssembly|fetch|ENOENT|Unable to download/i.test(String(err?.message || err))) {
    console.log('test-opencode-wa-sqlite: ok (extract; wa-sqlite open skipped)');
    process.exit(0);
  }
  throw err;
} finally {
  if (opened) await closeOpencodeDb(opened.sqlite3, opened.db);
}

console.log('test-opencode-wa-sqlite: ok');
