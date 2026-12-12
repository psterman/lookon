/**
 * Content fidelity pickBetter / replace rules (P0 / P0.8).
 */
import assert from 'node:assert/strict';
import {
  pickBetterContent,
  pickBetterContentText,
  shouldReplaceMessageContent,
  enrichMessageMeta,
  resolveAssistantExternalId,
  resolveUserExternalId,
  isPrefixCompletion,
  legacyAliasConfirmsSameAnswer,
  inferContentCompleteness,
  capContent,
  allowClearAllMessages,
  textsBasicallySame,
  MAX_CONTENT_CHARS,
} from '../src/saved/content-fidelity-api.js';

// Identity: prefer real answer id
assert.equal(
  resolveAssistantExternalId({ answerMessageId: 'asst-abc-12345678' }, 'user-1'),
  'asst-abc-12345678',
);
assert.equal(resolveAssistantExternalId({}, 'user-1'), 'user-1:assistant');
assert.equal(
  resolveAssistantExternalId({ answerVersion: 2 }, 'user-1'),
  'user-1:assistant:v2',
);
{
  const u = resolveUserExternalId({ messageId: 'm-u1-native-id' }, 'm-u1-native-id');
  assert.equal(u.externalId, 'm-u1-native-id');
  assert.deepEqual(u.legacyExternalIds, ['m-u1-native-id:user']);
  const a = resolveAssistantExternalId(
    { answerMessageId: 'm-a2-answer-uuid' },
    'm-u1-native-id',
    { structured: true },
  );
  assert.equal(a.externalId, 'm-a2-answer-uuid');
  assert.ok(a.legacyExternalIds.includes('m-u1-native-id:assistant'));
}

// Cap oversized instead of drop
const capped = capContent('x'.repeat(MAX_CONTENT_CHARS + 10));
assert.equal(capped.content.length, MAX_CONTENT_CHARS);
assert.equal(capped.oversize, true);

// Complete markdown must not be crushed by shorter plain (even with math)
{
  const longMd = [
    '## Analysis',
    '',
    'A'.repeat(2000),
    '',
    '| a | b |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '```js',
    'console.log(1)',
    '```',
  ].join('\n');
  const shortMath = 'See $$E=mc^2$$ only.';
  const d = shouldReplaceMessageContent(
    enrichMessageMeta({
      content: longMd,
      contentSource: 'api',
      contentCompleteness: 'complete',
    }),
    enrichMessageMeta({
      content: shortMath,
      contentSource: 'dom',
      contentCompleteness: 'complete',
    }),
  );
  assert.equal(d.replace, false);
  assert.ok(['refuse_short_cover', 'ambiguous_keep', 'keep_markdown'].includes(d.reason));
  assert.equal(
    pickBetterContentText(longMd, shortMath, { contentSource: 'api' }, { contentSource: 'dom' }),
    longMd,
  );
  const picked = pickBetterContent(
    longMd,
    shortMath,
    { contentSource: 'api', contentCompleteness: 'complete' },
    { contentSource: 'dom', contentCompleteness: 'complete' },
  );
  assert.equal(picked.content, longMd);
  assert.equal(picked.contentSource, 'api');
}

// P0.8.1: shared 240-char prefix + longer DOM plain must NOT crush complete API markdown
{
  const head = 'H'.repeat(240);
  const apiMd = `${head} **原始结论**`;
  const domPlain = `${head} 完全不同的更长正文和复制按钮`;
  assert.equal(isPrefixCompletion(apiMd, domPlain), false);
  const d = shouldReplaceMessageContent(
    enrichMessageMeta({
      content: apiMd,
      contentSource: 'api',
      contentFormat: 'markdown',
      contentCompleteness: 'complete',
    }),
    enrichMessageMeta({
      content: domPlain,
      contentSource: 'dom',
      contentFormat: 'plain',
      contentCompleteness: 'complete',
    }),
  );
  assert.equal(d.replace, false);
  assert.ok(['keep_markdown', 'ambiguous_keep', 'refuse_short_cover'].includes(d.reason));
  const picked = pickBetterContent(
    apiMd,
    domPlain,
    { contentSource: 'api', contentFormat: 'markdown', contentCompleteness: 'complete' },
    { contentSource: 'dom', contentFormat: 'plain', contentCompleteness: 'complete' },
  );
  assert.equal(picked.content, apiMd);
  assert.equal(picked.contentSource, 'api');
}

// Completeness defaults to unknown without evidence
assert.equal(inferContentCompleteness({ content: 'hello body' }), 'unknown');
assert.equal(inferContentCompleteness({ content: 'hello', complete: true }), 'complete');
assert.equal(inferContentCompleteness({ content: 'x', streaming: true }), 'streaming');

// Legacy alias confirms same answer only when bodies agree
{
  const oldRow = {
    content: '旧版派生回答',
    contentHash: 'h1',
    contentCompleteness: 'unknown',
  };
  assert.equal(
    legacyAliasConfirmsSameAnswer(oldRow, {
      content: '旧版派生回答',
      contentHash: 'h1',
    }),
    true,
  );
  assert.equal(
    legacyAliasConfirmsSameAnswer(oldRow, {
      content: '原生分支回答 A — 与旧文不同',
      contentHash: 'hA',
      contentCompleteness: 'complete',
    }),
    false,
  );
  assert.equal(
    legacyAliasConfirmsSameAnswer(
      { content: 'partial start', contentCompleteness: 'streaming' },
      { content: 'partial start and the rest of the answer here' },
    ),
    true,
  );
}

// Plain → same-body markdown upgrade
{
  const plain = 'Newton second law F = ma force mass accel';
  const md = '## Newton\n\n**F = ma**\n\n- force\n- mass';
  // Not basically same — still prefer longer structured when upgrading from plain short
  const d = shouldReplaceMessageContent(
    enrichMessageMeta({
      content: 'hello world',
      contentSource: 'dom',
      contentFormat: 'plain',
      contentCompleteness: 'complete',
    }),
    enrichMessageMeta({
      content: 'hello world',
      contentSource: 'api',
      contentFormat: 'markdown',
      contentCompleteness: 'complete',
    }),
  );
  assert.equal(d.replace, false);
  assert.ok(d.metaOnly || d.reason === 'unchanged' || d.reason === 'same_body_meta');
}

// streaming → complete upgrades
{
  const d = shouldReplaceMessageContent(
    enrichMessageMeta({
      content: 'partial answer start',
      contentCompleteness: 'streaming',
      contentSource: 'dom',
    }),
    enrichMessageMeta({
      content: 'partial answer start and the full rest of the essay ' + 'z'.repeat(400),
      contentCompleteness: 'complete',
      contentSource: 'api',
    }),
  );
  assert.equal(d.replace, true);
  assert.equal(d.reason, 'upgrade_complete');
}

// complete → partial refused
{
  const d = shouldReplaceMessageContent(
    enrichMessageMeta({
      content: 'full answer here with plenty of text',
      contentCompleteness: 'complete',
      contentSource: 'api',
    }),
    enrichMessageMeta({
      content: 'full answer',
      contentCompleteness: 'partial',
      contentSource: 'dom',
      truncated: true,
    }),
  );
  assert.equal(d.replace, false);
  assert.equal(d.reason, 'refuse_downgrade');
}

// Prefix completion
{
  const head = 'Once upon a time ' + 'word '.repeat(40);
  const full = head + 'the end of the story with more detail.';
  const d = shouldReplaceMessageContent(
    enrichMessageMeta({
      content: head,
      contentCompleteness: 'partial',
      contentSource: 'dom',
    }),
    enrichMessageMeta({
      content: full,
      contentCompleteness: 'complete',
      contentSource: 'api',
    }),
  );
  assert.equal(d.replace, true);
}

// Older captureVersion cannot clobber
{
  const d = shouldReplaceMessageContent(
    enrichMessageMeta({
      content: 'newer confirmed body',
      contentCompleteness: 'complete',
      captureVersion: 5,
    }),
    enrichMessageMeta({
      content: 'stale tab body different',
      contentCompleteness: 'complete',
      captureVersion: 2,
    }),
  );
  assert.equal(d.replace, false);
  assert.equal(d.reason, 'older_capture');
}

// Clear-all only for local agent
assert.equal(allowClearAllMessages({ source: 'web', sourceKind: 'remote_history' }), false);
assert.equal(allowClearAllMessages({ source: 'agent', sourceKind: 'local_transcript' }), true);
assert.equal(allowClearAllMessages({ sourceKind: 'local_transcript' }), true);

assert.equal(textsBasicallySame('hello world', 'hello world'), true);

console.log('test-content-fidelity: ok');
