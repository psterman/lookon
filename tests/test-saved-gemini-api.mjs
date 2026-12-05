/** node tests/test-saved-gemini-api.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GEMINI_RPC,
  normalizeGeminiExternalId,
  toGeminiRpcCid,
  geminiSourceUrl,
  pairToMs,
  parseBatchExecute,
  extractBardError,
  parseGeminiListPage,
  parseGeminiConversationPage,
  parseGeminiTurns,
  assertBodyIntegrity,
  shouldFetchGeminiBodiesAfterList,
  isGeminiHardStopPause,
  isGeminiRetryablePause,
  computeGeminiRateCoolMs,
  geminiImportWakeDelayMs,
  geminiLocalImportProgress,
  mergeGeminiImportProgress,
  geminiImportChipRatio,
  filterGeminiNeedingFetch,
  geminiImportedUpdatedAtMap,
  geminiRpcToPayload,
  accountKeyFromPage,
  buildGeminiListPayload,
  buildGeminiBodyPayload,
} from '../src/saved/saved-gemini-api.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = JSON.parse(readFileSync(join(dir, 'fixtures/saved-gemini-api.json'), 'utf8'));

{
  assert.equal(normalizeGeminiExternalId('c_abc'), 'abc');
  assert.equal(normalizeGeminiExternalId('abc'), 'abc');
  assert.equal(toGeminiRpcCid('abc'), 'c_abc');
  assert.equal(toGeminiRpcCid('c_abc'), 'c_abc');
  assert.equal(geminiSourceUrl('c_abc'), 'https://gemini.google.com/app/abc');
  assert.equal(pairToMs([1700000000, 0]), 1700000000_000);
  assert.equal(pairToMs(null), 0);
}

{
  const page = parseGeminiListPage(fixture.listInner);
  assert.equal(page.cursor, 'CURSOR_PAGE_2');
  assert.equal(page.items.length, 2);
  assert.equal(page.items[0].id, 'aaa111');
  assert.equal(page.items[0].title, 'Short chat');
  assert.equal(page.items[0].discoveredRemoteUpdatedAt, 1700000000_000);
  assert.equal(page.items[1].id, 'bbb222');
  const last = parseGeminiListPage(fixture.listInnerLast);
  assert.equal(last.cursor, null);
  assert.equal(last.items[0].id, 'ccc333');
}

{
  const p1 = parseGeminiConversationPage(fixture.bodyInnerPage1);
  assert.equal(p1.cursor, 'BODY_CURSOR_1');
  assert.equal(p1.paging.complete, false);
  assert.ok(p1.messages.length >= 2);
  // Page alone is newest-first → chronological after reverse within page.
  assert.equal(p1.messages[0].role, 'user');
  assert.match(p1.messages[0].content, /Middle|Newest|Oldest/);

  const p2 = parseGeminiConversationPage(fixture.bodyInnerPage2);
  assert.equal(p2.cursor, null);
  assert.equal(p2.paging.complete, true);

  const mergedTurns = [...fixture.bodyInnerPage1[0], ...fixture.bodyInnerPage2[0]];
  const merged = parseGeminiTurns(mergedTurns);
  assert.equal(merged.messages.length, 6);
  assert.equal(merged.messages[0].content, 'Oldest user');
  assert.equal(merged.messages[5].content, 'Newest assistant reply');
  // Chosen draft: abandoned rc_alt skipped when parent points at rc_mid.
  assert.ok(!merged.messages.some((m) => m.content === 'Abandoned draft'));
}

{
  const ok = assertBodyIntegrity({
    messages: [{ role: 'user', content: 'x' }],
    paging: { complete: true, reason: 'cursor_empty' },
    integrity: { ok: true },
  });
  assert.equal(ok.ok, true);

  assert.equal(
    assertBodyIntegrity({
      messages: [],
      paging: { complete: true },
      integrity: { ok: true },
    }).ok,
    false,
  );
  assert.equal(
    assertBodyIntegrity(
      { messages: [], paging: { complete: true }, integrity: { ok: true } },
      { emptyOk: true },
    ).ok,
    true,
  );
  assert.equal(
    assertBodyIntegrity({
      messages: [{ role: 'user', content: 'x' }],
      paging: { complete: false, reason: 'has_cursor' },
      integrity: { ok: true },
    }).reason,
    'has_cursor',
  );
  assert.equal(
    assertBodyIntegrity({
      messages: [{ role: 'user', content: 'x' }],
      paging: { complete: false, reason: 'page_cap' },
      integrity: { ok: true },
    }).reason,
    'page_cap',
  );
  assert.equal(
    assertBodyIntegrity({
      messages: [{ role: 'user', content: 'x' }],
      paging: { complete: false, reason: 'repeat_cursor' },
      integrity: { ok: true },
    }).reason,
    'repeat_cursor',
  );
}

{
  // List rate-limit with a nonempty queue must still drain bodies.
  assert.equal(
    shouldFetchGeminiBodiesAfterList({
      paused: true,
      pauseReason: 'bard_1096',
      queueLength: 12,
    }),
    true,
  );
  assert.equal(
    shouldFetchGeminiBodiesAfterList({
      paused: true,
      pauseReason: 'repeat_cursor',
      queueLength: 1,
    }),
    true,
  );
  assert.equal(
    shouldFetchGeminiBodiesAfterList({
      paused: true,
      pauseReason: 'captcha',
      queueLength: 3,
    }),
    true,
  );
  // Empty queue or hard auth → skip body.
  assert.equal(
    shouldFetchGeminiBodiesAfterList({
      paused: true,
      pauseReason: 'bard_1096',
      queueLength: 0,
    }),
    false,
  );
  assert.equal(
    shouldFetchGeminiBodiesAfterList({
      paused: true,
      pauseReason: 'no_tokens',
      queueLength: 5,
    }),
    false,
  );
  assert.equal(
    shouldFetchGeminiBodiesAfterList({
      paused: true,
      pauseReason: 'need_login',
      queueLength: 5,
    }),
    false,
  );
  assert.equal(
    shouldFetchGeminiBodiesAfterList({ paused: false, queueLength: 2 }),
    true,
  );
}

{
  assert.equal(isGeminiHardStopPause('no_tokens'), true);
  assert.equal(isGeminiHardStopPause('bard_1096'), false);
  assert.equal(isGeminiHardStopPause('rate_exhausted'), true);
  assert.equal(isGeminiRetryablePause('bard_1096'), true);
  assert.equal(isGeminiRetryablePause('captcha'), true);
  assert.equal(isGeminiRetryablePause('retry_pending'), true);
  assert.equal(isGeminiRetryablePause('no_tokens'), false);
  assert.equal(isGeminiRetryablePause('user'), false);
  assert.equal(isGeminiRetryablePause('rate_exhausted'), false);
  assert.equal(isGeminiRetryablePause('rate_exhausted', { pending: 20 }), false);
  assert.equal(isGeminiRetryablePause(''), false);
  assert.equal(isGeminiRetryablePause('', { pending: 10 }), true);
  // Unknown reason but work left → still resume.
  assert.equal(isGeminiRetryablePause('mystery', { pending: 3 }), true);
  assert.equal(isGeminiRetryablePause('mystery', { queueLeft: 0, pending: 0 }), false);

  {
    const now = 1_000_000;
    // Active coolUntil wins — never wake earlier (busy must wait too).
    assert.equal(
      geminiImportWakeDelayMs({
        paused: true,
        waitMs: 180_000,
        coolUntil: now + 120_000,
        now,
        minPausedMs: 60_000,
      }),
      120_000,
    );
    assert.equal(
      geminiImportWakeDelayMs({
        coolUntil: now + 300_000,
        busyMs: 20_000,
        now,
      }),
      300_000,
    );
    assert.equal(
      geminiImportWakeDelayMs({ continue: true, gapMs: 20_000, now }),
      20_000,
    );
    // Zero-progress streak floors cool at ≥10 min.
    assert.ok(
      computeGeminiRateCoolMs({
        strikes: 1,
        zeroProgressStreak: 1,
        baseMs: 180_000,
        maxMs: 900_000,
        zeroProgressFloorMs: 600_000,
      }) >= 600_000,
    );
    assert.ok(
      computeGeminiRateCoolMs({
        strikes: 2,
        zeroProgressStreak: 2,
        baseMs: 180_000,
        maxMs: 900_000,
        zeroProgressFloorMs: 600_000,
      }) >= 750_000,
    );
  }

  const local = geminiLocalImportProgress([
    { platform: 'gemini', messageCount: 0, importStatus: 'pending' },
    { platform: 'gemini', messageCount: 4, importedRemoteUpdatedAt: 1 },
    { platform: 'gemini', messageCount: 0, importStatus: 'failed' },
    { platform: 'claude', messageCount: 9 },
  ]);
  assert.equal(local.discovered, 3);
  assert.equal(local.imported, 1);
  assert.equal(local.pending, 1);
  assert.equal(local.failed, 1);
  assert.equal(local.retry, 1); // failed only — not pending

  const merged = mergeGeminiImportProgress(
    { discovered: 10, imported: 0, retry: 2, queueLeft: 50 },
    { discovered: 600, imported: 12, pending: 580, failed: 3 },
  );
  assert.equal(merged.discovered, 600);
  assert.equal(merged.imported, 12);
  assert.equal(merged.pending, 580);
  assert.equal(merged.retry, 3); // hard failures only
  assert.ok(merged.pending > merged.retry);

  assert.ok(geminiImportChipRatio({ discovered: 0, imported: 0 }) < 0.2);
  assert.ok(geminiImportChipRatio({ discovered: 600, imported: 12 }) > 0.1);
  assert.equal(geminiImportChipRatio({ discovered: 10, imported: 10, done: true }), 1);
}

{
  const need = filterGeminiNeedingFetch(
    [
      { id: 'aaa111', discoveredRemoteUpdatedAt: 100 },
      { id: 'bbb222', discoveredRemoteUpdatedAt: 200 },
      { id: 'ccc333', discoveredRemoteUpdatedAt: 300 },
    ],
    { aaa111: 100, bbb222: 199 },
  );
  // aaa imported==discovered → skip; bbb mismatch → fetch; ccc missing imported → fetch
  assert.equal(need.length, 2);
  assert.deepEqual(
    need.map((x) => x.id).sort(),
    ['bbb222', 'ccc333'],
  );
  // Must NOT treat discovered-as-remoteUpdatedAt alone as imported skip without map.
  const need2 = filterGeminiNeedingFetch([{ id: 'aaa111', remoteUpdatedAt: 100 }], {});
  assert.equal(need2.length, 1);
}

{
  const map = geminiImportedUpdatedAtMap([
    { platform: 'gemini', externalId: 'c_x', importedRemoteUpdatedAt: 42 },
    { platform: 'gemini', externalId: 'y', discoveredRemoteUpdatedAt: 99 },
    { platform: 'claude', externalId: 'z', importedRemoteUpdatedAt: 1 },
  ]);
  assert.equal(map.x, 42);
  assert.equal(map.y, undefined);
}

{
  const merged = parseGeminiTurns([
    ...fixture.bodyInnerPage1[0],
    ...fixture.bodyInnerPage2[0],
  ]);
  const payload = geminiRpcToPayload(
    {
      externalId: 'bbb222',
      messages: merged.messages,
      paging: { complete: true, reason: 'cursor_empty' },
      integrity: { ok: true, unknownStructure: 0 },
    },
    { title: 'Long chat', discoveredRemoteUpdatedAt: 1700001000_000 },
    { accountKey: 'user@example.com' },
  );
  assert.ok(payload);
  assert.equal(payload.conversation.platform, 'gemini');
  assert.equal(payload.conversation.source, 'web');
  assert.equal(payload.conversation.externalId, 'bbb222');
  assert.equal(payload.conversation.accountKey, 'user@example.com');
  assert.equal(payload.conversation.timeSource, 'message');
  assert.equal(payload.conversation.discoveredRemoteUpdatedAt, 1700001000_000);
  assert.equal(payload.messages.length, 6);
  // Fail closed when incomplete
  assert.equal(
    geminiRpcToPayload(
      {
        externalId: 'bbb222',
        messages: merged.messages,
        paging: { complete: false, reason: 'has_cursor' },
      },
      { title: 'Long chat' },
    ),
    null,
  );
}

{
  assert.equal(accountKeyFromPage({}, {}), null);
  assert.equal(accountKeyFromPage({}, { email: 'a@b.co' }), 'a@b.co');
  // Prefer GAIA S06Grb over email oPEP7c
  assert.equal(
    accountKeyFromPage({ S06Grb: '110832620240672714611', oPEP7c: 'a@b.co' }),
    '110832620240672714611',
  );
  assert.equal(GEMINI_RPC.list, 'MaZiqc');
  assert.equal(GEMINI_RPC.body, 'hNvQHb');
  assert.deepEqual(buildGeminiListPayload({ pageSize: 20 }), [20, null, [0, null, 1]]);
  assert.deepEqual(buildGeminiListPayload({ pageSize: 20, cursor: 'X' }), [
    20,
    'X',
    [0, null, 1],
  ]);
  assert.deepEqual(buildGeminiBodyPayload({ externalId: 'abc', pageSize: 50 }), [
    'c_abc',
    50,
    null,
    1,
    [0],
    [4],
    null,
    1,
  ]);
}

{
  // Length in fixture is approximate; parser uses bracket walk from wrb.fr.
  const listBatch = parseBatchExecute(
    `)]}'\n99\n${JSON.stringify([
      [
        'wrb.fr',
        'MaZiqc',
        JSON.stringify(fixture.listInner),
        null,
        null,
        null,
        'generic',
      ],
    ])}\n`,
    'MaZiqc',
  );
  assert.equal(listBatch.ok, true);
  const page = parseGeminiListPage(listBatch.inner);
  assert.equal(page.items[0].id, 'aaa111');
  assert.equal(page.cursor, 'CURSOR_PAGE_2');
}

{
  const errText =
    `)]}'\n218\n` +
    JSON.stringify([
      [
        'wrb.fr',
        'MaZiqc',
        null,
        null,
        [
          13,
          null,
          [
            [
              'type.googleapis.com/assistant.boq.bard.application.BardErrorInfo',
              [1096, null, '无法加载对话。请重试。（1096）'],
            ],
          ],
        ],
        'generic',
      ],
    ]) +
    '\n';
  const bad = parseBatchExecute(errText, 'MaZiqc');
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'bard_1096');
  assert.equal(bad.bardError?.code, 1096);
  assert.equal(bad.bardError?.retryable, true);
  assert.equal(
    extractBardError([
      'wrb.fr',
      'MaZiqc',
      null,
      null,
      [
        13,
        null,
        [
          [
            'type.googleapis.com/assistant.boq.bard.application.BardErrorInfo',
            [1013, null, 'temp'],
          ],
        ],
      ],
    ])?.retryable,
    true,
  );
}

console.log('saved-gemini-api: ok');
