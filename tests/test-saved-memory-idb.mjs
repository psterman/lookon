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
  console.log('test-saved-memory-idb: skip (no fake-indexeddb)');
  process.exit(0);
}
void loaded;

import assert from 'node:assert/strict';
import { memoryUpsert, listMessages, listConversations, deleteConversation, clearAllMemory } from '../src/saved/saved-memory-store.js';
import { saveRecord, listRecords, DB_VERSION } from '../src/saved/saved-store.js';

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

// —— P0 fidelity: web merge must not clear; plain must not crush markdown ——
const fidConv = {
  source: 'web',
  platform: 'chatgpt',
  externalId: 'fid-sess-1',
  title: 'Fidelity',
  sourceKind: 'remote_history',
  completeness: 'full',
};
const mdBody = [
  '## Newton',
  '',
  '$$F = ma$$',
  '',
  '- force',
  '- mass',
  '- accel',
  '',
  'A'.repeat(500),
].join('\n');
const up1 = await memoryUpsert({
  conversation: fidConv,
  messages: [
    { role: 'user', content: 'explain', turnIndex: 0, externalId: 'fu1' },
    {
      role: 'assistant',
      content: mdBody,
      turnIndex: 1,
      externalId: 'fa-real-answer-id',
      contentSource: 'api',
      contentFormat: 'markdown',
      contentCompleteness: 'complete',
      legacyExternalIds: ['fu1:assistant'],
    },
  ],
  replaceMessages: true,
});
assert.equal(up1.replacedMessages, false); // web must not clear-all
assert.equal(up1.mergedMessages, true);
assert.equal((await listMessages(up1.conversation.id)).length, 2);

const crush = await memoryUpsert({
  conversation: fidConv,
  messages: [
    { role: 'user', content: 'explain', turnIndex: 0, externalId: 'fu1' },
    {
      role: 'assistant',
      content: 'Newton F = ma force mass accel',
      turnIndex: 1,
      externalId: 'fa-real-answer-id',
      contentSource: 'dom',
      contentFormat: 'plain',
      contentCompleteness: 'complete',
    },
  ],
  replaceMessages: true,
});
const msgs = await listMessages(up1.conversation.id);
const asst = msgs.find((m) => m.role === 'assistant');
assert.ok(asst.content.includes('$$F = ma$$'), 'API markdown must survive DOM crush');
assert.ok(asst.content.includes('## Newton'));
assert.equal(crush.refusedDowngrade >= 0, true);

// Branch: different answer id keeps both (no clear)
await memoryUpsert({
  conversation: fidConv,
  messages: [
    { role: 'user', content: 'explain', turnIndex: 0, externalId: 'fu1' },
    {
      role: 'assistant',
      content: 'Regenerated short answer',
      turnIndex: 1,
      externalId: 'fa-regen-branch-2',
      contentSource: 'api',
      contentFormat: 'markdown',
      contentCompleteness: 'complete',
      isNewVersion: true,
    },
  ],
});
assert.ok((await listMessages(up1.conversation.id)).length >= 3);

await clearAllMemory();

// —— Legacy derived id must not swallow two native answer branches ——
{
  const branchConv = {
    source: 'web',
    platform: 'claude',
    externalId: 'branch-sess-1',
    title: 'Branches',
    sourceKind: 'remote_history',
  };
  const pageUp = await memoryUpsert({
    conversation: branchConv,
    messages: [
      {
        role: 'user',
        content: '同一提问',
        turnIndex: 0,
        externalId: 'question-1:user',
        contentSource: 'dom',
      },
      {
        role: 'assistant',
        content: '旧版派生回答 DOM 抓取',
        turnIndex: 1,
        externalId: 'question-1:assistant',
        contentSource: 'dom',
        contentCompleteness: 'unknown',
      },
    ],
  });
  assert.equal((await listMessages(pageUp.conversation.id)).length, 2);

  await memoryUpsert({
    conversation: branchConv,
    messages: [
      {
        role: 'user',
        content: '同一提问',
        turnIndex: 0,
        externalId: 'question-1',
        legacyExternalIds: ['question-1:user'],
        contentSource: 'api',
        contentCompleteness: 'complete',
        complete: true,
      },
      {
        role: 'assistant',
        content: '原生分支回答 A — 与旧文不同',
        turnIndex: 1,
        externalId: 'answer-A',
        legacyExternalIds: ['question-1:assistant'],
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
        complete: true,
      },
      {
        role: 'assistant',
        content: '原生分支回答 B — 另一条完全不同',
        turnIndex: 2,
        externalId: 'answer-B',
        legacyExternalIds: ['question-1:assistant'],
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
        complete: true,
      },
    ],
  });
  const after = await listMessages(pageUp.conversation.id);
  const assistants = after.filter((m) => m.role === 'assistant');
  const ids = new Set(assistants.map((m) => m.externalId));
  assert.ok(ids.has('answer-A'), 'answer-A must be stored');
  assert.ok(ids.has('answer-B'), 'answer-B must be stored');
  assert.ok(
    assistants.length >= 2,
    `expected both native branches, got ${assistants.length}: ${[...ids].join(',')}`,
  );
  assert.ok(
    assistants.some((m) => m.content.includes('回答 A')),
    'branch A body kept',
  );
  assert.ok(
    assistants.some((m) => m.content.includes('回答 B')),
    'branch B body kept',
  );
}

await clearAllMemory();

// —— P0.8.1 prefix false-completion must not overwrite complete markdown ——
{
  const head = 'P'.repeat(240);
  const apiMd = `${head} **原始结论**`;
  const domPlain = `${head} 完全不同的更长正文和复制按钮`;
  const prefixConv = {
    source: 'web',
    platform: 'chatgpt',
    externalId: 'prefix-sess-1',
    title: 'Prefix',
    sourceKind: 'remote_history',
  };
  const p1 = await memoryUpsert({
    conversation: prefixConv,
    messages: [
      {
        role: 'assistant',
        content: apiMd,
        turnIndex: 0,
        externalId: 'pref-a1',
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
      },
    ],
  });
  await memoryUpsert({
    conversation: prefixConv,
    messages: [
      {
        role: 'assistant',
        content: domPlain,
        turnIndex: 0,
        externalId: 'pref-a1',
        contentSource: 'dom',
        contentFormat: 'plain',
        contentCompleteness: 'complete',
      },
    ],
  });
  const kept = (await listMessages(p1.conversation.id)).find((m) => m.role === 'assistant');
  assert.ok(kept.content.includes('**原始结论**'), 'complete markdown must survive 240-prefix DOM');
  assert.equal(kept.contentSource, 'api');
}

await clearAllMemory();

// —— P0.8.2 Claude page auto-capture vs history sync must not duplicate ——
{
  const claudeConv = {
    source: 'web',
    platform: 'claude',
    externalId: 'claude-cross-1',
    title: 'Claude cross',
    sourceKind: 'remote_history',
  };
  // Simulate page auto-capture (legacy derived ids).
  const pageUp = await memoryUpsert({
    conversation: claudeConv,
    messages: [
      {
        role: 'user',
        content: '用户提问',
        turnIndex: 0,
        externalId: 'm-u1:user',
        contentSource: 'dom',
        contentCompleteness: 'unknown',
      },
      {
        role: 'assistant',
        content: 'AI 回答',
        turnIndex: 1,
        externalId: 'm-u1:assistant',
        contentSource: 'dom',
        contentCompleteness: 'unknown',
      },
    ],
  });
  assert.equal((await listMessages(pageUp.conversation.id)).length, 2);

  // Simulate Claude history sync (native UUIDs + legacy aliases).
  await memoryUpsert({
    conversation: claudeConv,
    messages: [
      {
        role: 'user',
        content: '用户提问',
        turnIndex: 0,
        externalId: 'm-u1',
        legacyExternalIds: ['m-u1:user'],
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
        complete: true,
      },
      {
        role: 'assistant',
        content: 'AI 回答',
        turnIndex: 1,
        externalId: 'm-a2',
        legacyExternalIds: ['m-u1:assistant'],
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
        complete: true,
      },
    ],
  });
  const after = await listMessages(pageUp.conversation.id);
  assert.equal(after.length, 2, 'Claude cross-source sync must not duplicate messages');
  const user = after.find((m) => m.role === 'user');
  const asst = after.find((m) => m.role === 'assistant');
  assert.equal(user.externalId, 'm-u1');
  assert.equal(asst.externalId, 'm-a2');
}

await clearAllMemory();

// —— P0.8.3 Gemini page vs API identity aliases ——
{
  const gemConv = {
    source: 'web',
    platform: 'gemini',
    externalId: 'gemini-cross-1',
    title: 'Gemini cross',
    sourceKind: 'remote_history',
  };
  const sid = 'turn-stable-abcdef';
  const pageUp = await memoryUpsert({
    conversation: gemConv,
    messages: [
      {
        role: 'user',
        content: 'gemini q',
        turnIndex: 0,
        externalId: sid,
        legacyExternalIds: [`${sid}:user`],
        contentSource: 'dom',
      },
      {
        role: 'assistant',
        content: 'gemini a',
        turnIndex: 1,
        externalId: `${sid}:assistant`,
        contentSource: 'dom',
      },
    ],
  });
  await memoryUpsert({
    conversation: gemConv,
    messages: [
      {
        role: 'user',
        content: 'gemini q',
        turnIndex: 0,
        externalId: `${sid}:u`,
        legacyExternalIds: [sid, `${sid}:user`],
        contentSource: 'api',
        contentCompleteness: 'complete',
        complete: true,
      },
      {
        role: 'assistant',
        content: 'gemini a',
        turnIndex: 1,
        externalId: 'rcid-real-answer',
        legacyExternalIds: [`${sid}:assistant`, `${sid}:a`],
        contentSource: 'api',
        contentCompleteness: 'complete',
        complete: true,
      },
    ],
  });
  const after = await listMessages(pageUp.conversation.id);
  assert.equal(after.length, 2, 'Gemini cross-source sync must not duplicate messages');
  assert.equal(after.find((m) => m.role === 'assistant').externalId, 'rcid-real-answer');
}

await clearAllMemory();

// —— P2.1 natural backfill: full conv + partial web_snapshot still upgrades plain ——
{
  const conv = {
    source: 'web',
    platform: 'chatgpt',
    externalId: 'reopen-backfill-1',
    title: 'Backfill',
    sourceKind: 'remote_history',
    completeness: 'full',
  };
  const seeded = await memoryUpsert({
    conversation: conv,
    messages: [
      {
        role: 'user',
        content: 'explain force',
        turnIndex: 0,
        externalId: 'bf-u1',
        contentSource: 'dom',
        contentFormat: 'plain',
        contentCompleteness: 'unknown',
      },
      {
        role: 'assistant',
        content: 'Newton force mass accel F equals ma',
        turnIndex: 1,
        externalId: 'bf-a1',
        contentSource: 'dom',
        contentFormat: 'plain',
        contentCompleteness: 'unknown',
      },
    ],
  });
  assert.equal(seeded.conversation.completeness, 'full');
  assert.equal((await listMessages(seeded.conversation.id)).length, 2);

  const upgraded = await memoryUpsert({
    conversation: {
      ...conv,
      sourceKind: 'web_snapshot',
      captureIntent: 'reopen_backfill',
      completeness: 'partial',
    },
    messages: [
      {
        role: 'user',
        content: 'explain force',
        turnIndex: 0,
        externalId: 'bf-u1',
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
        complete: true,
      },
      {
        role: 'assistant',
        content: '## Newton\n\n**F = ma**\n\n- force\n- mass\n- accel',
        turnIndex: 1,
        externalId: 'bf-a1',
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
        complete: true,
      },
    ],
  });
  assert.equal(upgraded.skippedCover, false, 'web merge must not skipMessageWrite on full conv');
  assert.equal(upgraded.conversation.completeness, 'full', 'conversation completeness must not drop');
  const msgs = await listMessages(seeded.conversation.id);
  assert.equal(msgs.length, 2, 'reopen backfill must not duplicate');
  const asst = msgs.find((m) => m.role === 'assistant');
  assert.ok(asst.content.includes('## Newton'), 'plain must upgrade to markdown');
  assert.equal(asst.contentFormat, 'markdown');
  assert.equal(asst.contentSource, 'api');
}

await clearAllMemory();

console.log('test-saved-memory-idb: ok');
