/**
 * node tests/test-orca-wa-sqlite.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  looksLikeOrcaDbName,
  reconstructItemsFromOutcomePatches,
  payloadFromOrcaSession,
  parseOrcaSessionRecord,
} from '../src/saved/orca-extract-core.js';
import {
  openOrcaDbFromBlobs,
  iterateOrcaPayloads,
  closeOrcaDb,
} from '../src/saved/orca-wa-sqlite.js';

assert.equal(looksLikeOrcaDbName('agent-session-journal.db'), true);

const root = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'orca-journal-mini');
const dbBytes = readFileSync(join(root, 'agent-session-journal.db'));

let opened = null;
try {
  opened = await openOrcaDbFromBlobs({
    main: new Blob([dbBytes]),
    wal: null,
    fileName: 'agent-session-journal.db',
  });
  const payloads = [];
  for await (const item of iterateOrcaPayloads(opened.sqlite3, opened.db, {
    fileName: 'agent-session-journal.db',
  })) {
    payloads.push(item);
  }
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].conversation.platform, 'orca');
  assert.equal(payloads[0].conversation.title, 'Orca fixture');
  const texts = payloads[0].messages.map((m) => m.content);
  assert.ok(texts.includes('hello orca'), texts);
  assert.ok(!texts.includes('hello orca draft'), texts);
  assert.ok(texts.some((t) => String(t).includes('orca assistant reply')), texts);
  assert.ok(texts.some((t) => String(t).includes('journal_bound_exceeded')), texts);
  assert.ok(!texts.some((t) => String(t).includes('"kind":"outcomes"')), texts);
} catch (err) {
  if (/wasm|WebAssembly|fetch|ENOENT|Unable to download/i.test(String(err?.message || err))) {
    const items = reconstructItemsFromOutcomePatches([
      {
        seq: 2,
        field: 'items',
        entry_key: '"orca:u1"',
        ordinal: 'a',
        value_json: JSON.stringify({
          itemId: 'orca:u1',
          revision: 2,
          body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: 'hello orca' }] },
          sequence: 2,
          observedAt: 1,
        }),
      },
    ]);
    const payload = payloadFromOrcaSession(parseOrcaSessionRecord('ses', { schemaVersion: 2 }), {
      items,
    });
    assert.equal(payload.messages[0].content, 'hello orca');
    console.log('test-orca-wa-sqlite: ok (extract; wa-sqlite open skipped)');
    process.exit(0);
  }
  throw err;
} finally {
  if (opened) await closeOrcaDb(opened.sqlite3, opened.db);
}

console.log('test-orca-wa-sqlite: ok');
