/** node tests/test-saved-import-cursor-db.mjs */
import assert from 'node:assert/strict';
import '../src/saved/saved-import-cursor.js';
import {
  composerDataKey,
  bubbleKvKey,
  isAllowedCursorKvKey,
  parseComposerData,
  parseBubbleValue,
  payloadFromComposerSession,
  resolveCursorDbBundle,
  looksLikeCursorDbName,
  looksLikeCursorWalName,
  looksLikeCursorShmName,
  wallMs,
} from '../src/saved/cursor-extract-core.js';

const api = globalThis.LookonCursorImport;
assert.ok(api?.looksLikeCursorDbName);
assert.equal(looksLikeCursorDbName('state.vscdb'), true);
assert.equal(looksLikeCursorDbName('state.vscdb-wal'), false);
assert.equal(looksLikeCursorWalName('state.vscdb-wal'), true);
assert.equal(looksLikeCursorShmName('state.vscdb-shm'), true);
assert.equal(api.looksLikeCursorDbName('state.vscdb'), true);

const bundle = resolveCursorDbBundle([
  { name: 'other.db', size: 10 },
  { name: 'state.vscdb', size: 100 },
  { name: 'state.vscdb-wal', size: 20 },
  { name: 'state.vscdb-shm', size: 1 },
  { name: 'chat.jsonl', size: 5 },
]);
assert.equal(bundle.main.name, 'state.vscdb');
assert.equal(bundle.wal.name, 'state.vscdb-wal');
assert.equal(bundle.shm.name, 'state.vscdb-shm');

assert.equal(composerDataKey('abc'), 'composerData:abc');
assert.equal(bubbleKvKey('abc', 'b1'), 'bubbleId:abc:b1');

assert.equal(isAllowedCursorKvKey('composerData:abc'), true);
assert.equal(isAllowedCursorKvKey('bubbleId:abc:b1'), true);
assert.equal(isAllowedCursorKvKey('cursorAuth/accessToken'), false);
assert.equal(isAllowedCursorKvKey('cursorAuth/refreshToken'), false);
assert.equal(isAllowedCursorKvKey('ItemTable'), false);
assert.equal(isAllowedCursorKvKey('bubbleId:abc'), false); // missing bubble id
assert.equal(isAllowedCursorKvKey('composerData:abc:extra'), false);
assert.equal(isAllowedCursorKvKey('composerData:'), false);

const composer = {
  name: 'Plugin capacity',
  fullConversationHeadersOnly: [
    { bubbleId: 'b1', type: 1, createdAt: '2026-01-01T00:00:00Z' },
    { bubbleId: 'b2', type: 2, createdAt: '2026-01-01T00:00:01Z' },
    { bubbleId: 'b3', type: 2 }, // thinking / empty text skipped later
  ],
};
const parsed = parseComposerData(composer);
assert.deepEqual(parsed.bubbleIds, ['b1', 'b2', 'b3']);
assert.equal(parsed.title, 'Plugin capacity');

const user = parseBubbleValue(
  { type: 1, text: '你好', bubbleId: 'b1', createdAt: '2026-01-01T00:00:00Z' },
  { typeHint: 1 },
);
assert.equal(user.role, 'user');
assert.equal(user.content, '你好');

const asst = parseBubbleValue(
  { type: 2, text: '最终回答', bubbleId: 'b2' },
  { typeHint: 2, createdAtHint: '2026-01-01T00:00:01Z' },
);
assert.equal(asst.role, 'assistant');
assert.equal(asst.content, '最终回答');

const empty = parseBubbleValue({ type: 2, text: '' }, { typeHint: 2 });
assert.equal(empty, null);

const payload = payloadFromComposerSession({
  composerId: 'c6eab74c-1285-4a43-bd4e-f3da95224246',
  title: 'Plugin capacity',
  createdAt: wallMs(1735689600000),
  lastUpdatedAt: wallMs(1735689601000),
  messages: [user, asst],
});
assert.ok(payload);
assert.equal(payload.conversation.platform, 'cursor');
assert.equal(payload.conversation.externalId, 'c6eab74c-1285-4a43-bd4e-f3da95224246');
assert.equal(payload.messages.length, 2);
assert.equal(payload.messages[0].role, 'user');
assert.equal(payload.messages[1].role, 'assistant');

// Fixture: in-memory extract path without wa-sqlite (simulate KV map).
const kv = new Map([
  [
    composerDataKey('cid-1'),
    JSON.stringify({
      name: 'Hello',
      fullConversationHeadersOnly: [
        { bubbleId: 'u1', type: 1 },
        { bubbleId: 'a1', type: 2 },
      ],
    }),
  ],
  [bubbleKvKey('cid-1', 'u1'), JSON.stringify({ type: 1, text: 'ping', bubbleId: 'u1' })],
  [bubbleKvKey('cid-1', 'a1'), JSON.stringify({ type: 2, text: 'pong', bubbleId: 'a1' })],
  ['cursorAuth/accessToken', 'SECRET_SHOULD_NEVER_BE_READ'],
]);

assert.equal(isAllowedCursorKvKey('cursorAuth/accessToken'), false);
for (const key of kv.keys()) {
  if (key.startsWith('cursorAuth')) {
    assert.equal(isAllowedCursorKvKey(key), false);
  }
}

const data = parseComposerData(kv.get(composerDataKey('cid-1')));
const msgs = [];
for (const bid of data.bubbleIds) {
  const key = bubbleKvKey('cid-1', bid);
  assert.equal(isAllowedCursorKvKey(key), true);
  const msg = parseBubbleValue(kv.get(key));
  if (msg) msgs.push(msg);
}
const out = payloadFromComposerSession({
  composerId: 'cid-1',
  title: data.title,
  messages: msgs,
});
assert.equal(out.messages.map((m) => m.content).join('|'), 'ping|pong');

console.log('test-saved-import-cursor-db: ok');
