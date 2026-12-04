/** Multimodal chat message normalization. */
import assert from 'node:assert/strict';
import { normalizeChatMessages, buildVisionUserContent } from '../src/providers/openai-core.js';

assert.equal(buildVisionUserContent('hi', []), 'hi');
const parts = buildVisionUserContent('看图', ['data:image/png;base64,abc']);
assert.ok(Array.isArray(parts));
assert.equal(parts[0].type, 'text');
assert.equal(parts[1].type, 'image_url');
assert.equal(parts[1].image_url.url, 'data:image/png;base64,abc');
assert.equal(buildVisionUserContent('', ['not-an-image']), '');

const msgs = normalizeChatMessages([
  {
    role: 'user',
    content: [
      { type: 'text', text: '描述图片' },
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/xx' } },
    ],
  },
  { role: 'assistant', content: 'ok' },
  { role: 'user', content: '' },
]);
assert.equal(msgs.length, 2);
assert.ok(Array.isArray(msgs[0].content));
assert.equal(msgs[0].content[1].type, 'image_url');
assert.equal(msgs[1].content, 'ok');

const plain = normalizeChatMessages([{ role: 'user', content: 'hello' }]);
assert.equal(plain[0].content, 'hello');

console.log('openai-vision ok');
