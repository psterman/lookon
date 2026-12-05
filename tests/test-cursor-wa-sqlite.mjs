/**
 * node tests/test-cursor-wa-sqlite.mjs
 * Validates Cursor DB extract SQL + payload shape against a mini fixture.
 * Uses node:sqlite (Node 22+) so CI need not load wa-sqlite WASM via file:// fetch.
 * Browser import still uses wa-sqlite + LookonBlobVFS (openCursorDbFromBlobs).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  composerDataKey,
  bubbleKvKey,
  isAllowedCursorKvKey,
  parseComposerData,
  parseBubbleValue,
  payloadFromComposerSession,
  wallMs,
} from '../src/saved/cursor-extract-core.js';
import { openSqliteFromBlobs, closeSqliteDb } from '../src/saved/sqlite-blob-open.js';

const root = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'cursor-state-mini');
const dbPath = join(root, 'state.vscdb');

const db = new DatabaseSync(dbPath, { readOnly: true });

const headers = db
  .prepare(
    `select composerId, createdAt, lastUpdatedAt, isArchived, isSubagent, recency
     from composerHeaders
     order by recency desc`,
  )
  .all()
  .filter((h) => Number(h.isArchived) !== 1 && Number(h.isSubagent) !== 1);

assert.equal(headers.length, 1);

const getKv = db.prepare('select value from cursorDiskKV where key = ? limit 1');
const payloads = [];
for (const header of headers) {
  const composerId = String(header.composerId);
  const dataKey = composerDataKey(composerId);
  assert.equal(isAllowedCursorKvKey(dataKey), true);
  const dataRow = getKv.get(dataKey);
  const parsed = parseComposerData(dataRow?.value);
  const messages = [];
  for (const bubbleId of parsed.bubbleIds) {
    const key = bubbleKvKey(composerId, bubbleId);
    assert.equal(isAllowedCursorKvKey(key), true);
    const row = getKv.get(key);
    const msg = parseBubbleValue(row?.value);
    if (msg) messages.push(msg);
  }
  const payload = payloadFromComposerSession({
    composerId,
    title: parsed.title,
    createdAt: wallMs(header.createdAt),
    lastUpdatedAt: wallMs(header.lastUpdatedAt || header.recency),
    messages,
  });
  if (payload) payloads.push(payload);
}
db.close();

assert.equal(payloads.length, 1);
assert.equal(payloads[0].conversation.platform, 'cursor');
assert.equal(payloads[0].conversation.externalId, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
assert.equal(payloads[0].conversation.title, 'Fixture chat');
assert.deepEqual(
  payloads[0].messages.map((m) => [m.role, m.content]),
  [
    ['user', 'hello fixture'],
    ['assistant', 'hi back'],
  ],
);

// Auth keys must never pass the whitelist (even if present in the same DB).
assert.equal(isAllowedCursorKvKey('cursorAuth/accessToken'), false);

// Smoke: shared Blob VFS open accepts mainName=state.vscdb (WASM may fail under
// Node file:// fetch — that's OK; browser extension loads via chrome.runtime).
const mainBytes = readFileSync(dbPath);
const main = new Blob([mainBytes], { type: 'application/octet-stream' });
try {
  const opened = await openSqliteFromBlobs({
    main,
    mainName: 'state.vscdb',
    fileName: 'state.vscdb',
  });
  assert.equal(opened.mainName, 'state.vscdb');
  assert.equal(opened.hasWal, false);
  assert.equal(opened.openedWithWal, false);
  assert.equal(opened.fellBackMainOnly, false);
  assert.equal(opened.consistency, 'main-only');
  await closeSqliteDb(opened.sqlite3, opened.db);
  console.log('test-cursor-wa-sqlite: ok (incl. wa-sqlite open)');
} catch (err) {
  const msg = String(err?.message || err || '');
  if (/fetch failed|not implemented|ENOTSUP|WASM|wasm/i.test(msg) || err?.cause) {
    console.log('test-cursor-wa-sqlite: ok (extract; wa-sqlite open skipped in Node)');
  } else {
    throw err;
  }
}
