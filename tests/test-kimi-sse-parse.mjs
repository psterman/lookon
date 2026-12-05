import assert from 'node:assert/strict';
import {
  parseKimiSseJson,
  accumulateSseText,
  consumeSseBuffer,
  isKimiAuthFailureMessage,
  kimiSseErrorMessage,
} from '../src/providers/kimi-core.js';

assert.deepEqual(parseKimiSseJson({ event: 'cmpl', text: '你好' }), {
  text: '你好',
  error: '',
  done: false,
  authLikely: false,
});
assert.equal(parseKimiSseJson({ event: 'all_done' }).done, true);
assert.match(parseKimiSseJson({ event: 'error', message: 'rate_limit' }).error, /rate_limit/);
assert.equal(parseKimiSseJson({ event: 'error', message: 'unauthorized' }).authLikely, true);
assert.equal(isKimiAuthFailureMessage('token expired'), true);
assert.equal(isKimiAuthFailureMessage('rate_limit'), false);
assert.match(kimiSseErrorMessage({ event: 'error', error: { message: '未登录' } }), /未登录/);

const raw = [
  'data: {"event":"cmpl","text":"Hel"}',
  'data: {"event":"cmpl","text":"lo"}',
  'data: {"event":"all_done"}',
  'data: [DONE]',
].join('\n');
assert.equal(accumulateSseText(raw), 'Hello');

const step = consumeSseBuffer(
  'data: {"event":"cmpl","text":"a"}\ndata: {"event":"error","message":"boom"}\n',
);
assert.equal(step.text, 'a');
assert.match(step.error, /boom/);
assert.equal(step.done, true);

let threw = false;
try {
  accumulateSseText('data: {"event":"error","message":"unauthorized"}\n');
} catch (e) {
  threw = true;
  assert.match(String(e.message), /unauthorized/i);
  assert.equal(e.code, 'not_logged_in');
}
assert.equal(threw, true);

console.log('test-kimi-sse-parse: ok');
