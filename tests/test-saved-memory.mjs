import assert from 'node:assert/strict';
import '../src/saved/saved-import-codex.js';
import {
  conversationDedupeKey,
  messageDedupeKey,
} from '../src/saved/saved-memory-store.js';

const { parseCodexJsonl, buildCodexImportPayloads } = LookonCodexImport;

assert.equal(conversationDedupeKey('web', 'chatgpt', 'abc'), 'web:chatgpt:abc');
assert.equal(conversationDedupeKey('agent', 'codex', 'sess-1'), 'agent:codex:sess-1');
assert.equal(
  messageDedupeKey('agent:codex:sess-1', 'm1', 'user', 0),
  'agent:codex:sess-1:m1:0',
);
assert.equal(
  messageDedupeKey('web:chatgpt:c1', null, 'assistant', 3),
  'web:chatgpt:c1:assistant:3',
);
// Growing content must keep the same identity (no contentHash in key).
assert.equal(
  messageDedupeKey('web:chatgpt:c1', 'msg-9:assistant', 'assistant', 1),
  messageDedupeKey('web:chatgpt:c1', 'msg-9:assistant', 'assistant', 1),
);

const sample = [
  JSON.stringify({ session_id: 'sess-codex-aabbccdd', type: 'session_meta' }),
  JSON.stringify({
    type: 'event_msg',
    timestamp: '2024-02-01T10:00:00.000Z',
    payload: { type: 'user_message', message: 'Hello Codex', id: 'u1' },
  }),
  JSON.stringify({
    type: 'event_msg',
    timestamp: '2024-02-01T10:05:00.000Z',
    payload: { type: 'agent_message', message: 'Hi there', id: 'a1' },
  }),
  'not-json',
  JSON.stringify({ type: 'token_count', payload: { n: 1 } }),
  JSON.stringify({
    type: 'response_item',
    timestamp: '2024-02-01T11:00:00.000Z',
    payload: { type: 'message', role: 'user', content: [{ type: 'text', text: 'Second' }], id: 'u2' },
  }),
  JSON.stringify({
    type: 'response_item',
    timestamp: '2024-02-01T11:01:00.000Z',
    payload: {
      type: 'message',
      role: 'assistant',
      content: 'Answer two',
      id: 'a2',
    },
  }),
].join('\n');

const parsed = parseCodexJsonl(sample, { fileName: 'rollout-fake.jsonl' });
assert.equal(parsed.sessionId, 'sess-codex-aabbccdd');
assert.ok(parsed.messages.length >= 2);
assert.equal(parsed.errorLines, 1);
assert.ok(parsed.skippedLines >= 1);
assert.notEqual(parsed.sessionId, 'rollout-fake');
// Distinct event + response turns stay; consecutive same-role would coalesce.
assert.equal(parsed.messages.map((m) => m.role).join(','), 'user,assistant,user,assistant');

const once = buildCodexImportPayloads([{ name: 'rollout-x.jsonl', text: sample }]);
const twice = buildCodexImportPayloads([
  { name: 'rollout-x.jsonl', text: sample },
  { name: 'rollout-x-copy.jsonl', text: sample },
]);
assert.equal(once.payloads.length, 1);
assert.equal(once.payloads[0].conversation.platform, 'codex');
assert.equal(once.payloads[0].conversation.source, 'agent');
assert.equal(once.payloads[0].conversation.externalId, 'sess-codex-aabbccdd');
assert.equal(once.payloads[0].conversation.createdAt, Date.parse('2024-02-01T10:00:00.000Z'));
assert.equal(once.payloads[0].conversation.lastActivityAt, Date.parse('2024-02-01T11:01:00.000Z'));
assert.equal(once.payloads[0].conversation.timeSource, 'message');
assert.ok(once.payloads[0].messages.some((m) => m.createdAt));
// Same session id in two files → two payloads with same externalId (upsert will dedupe at DB)
assert.equal(twice.payloads.length, 2);
assert.equal(twice.payloads[0].conversation.externalId, twice.payloads[1].conversation.externalId);

const noSession = parseCodexJsonl(
  JSON.stringify({ role: 'user', content: 'only message' }) +
    '\n' +
    JSON.stringify({ role: 'assistant', content: 'reply' }),
);
assert.ok(noSession.sessionId.startsWith('derived:'));
assert.equal(noSession.messages.length, 2);

// Real Codex shape: same turn in response_item + event_msg → one message; stacked
// assistant bubbles coalesce into one turn.
const dupSample = [
  JSON.stringify({ session_id: 'sess-dup-aabbccdd', type: 'session_meta' }),
  JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: '你好' }],
      id: 'msg_user_1',
    },
  }),
  JSON.stringify({
    type: 'event_msg',
    payload: { type: 'user_message', message: '你好' },
  }),
  JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'output_text', text: '先看代码' }],
      id: 'msg_a1',
    },
  }),
  JSON.stringify({
    type: 'event_msg',
    payload: { type: 'agent_message', message: '先看代码' },
  }),
  JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'output_text', text: '再改图标' }],
      id: 'msg_a2',
    },
  }),
  JSON.stringify({
    type: 'event_msg',
    payload: { type: 'agent_message', message: '再改图标' },
  }),
].join('\n');
const deduped = parseCodexJsonl(dupSample, { fileName: 'rollout-dup.jsonl' });
assert.equal(deduped.messages.length, 2);
assert.equal(deduped.messages[0].role, 'user');
assert.equal(deduped.messages[0].content, '你好');
assert.equal(deduped.messages[0].externalId, 'msg_user_1');
assert.equal(deduped.messages[1].role, 'assistant');
assert.match(deduped.messages[1].content, /先看代码/);
assert.match(deduped.messages[1].content, /再改图标/);

console.log('test-saved-memory: ok');
