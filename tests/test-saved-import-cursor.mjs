import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-cursor.js'));

const fixture = `
{"role":"user","message":{"content":[{"type":"text","text":"<timestamp>Monday, Nov 30, 2026, 4:50 PM (UTC+8)</timestamp>\\n<user_query>\\n读一下 HANDOFF.md\\n</user_query>"}]}}
{"role":"assistant","message":{"content":[{"type":"text","text":"先读文件。"},{"type":"tool_use","name":"Read","input":{"path":"x"}}]}}
{"role":"assistant","message":{"content":[{"type":"text","text":"读完了，下一步…"}]}}
{"type":"turn_ended"}
`.trim();

const expectedTs = Date.parse('Monday, Nov 30, 2026, 4:50 PM GMT+8');
if (!expectedTs) throw new Error('fixture Date.parse');
if (api.extractTimestampMs('<timestamp>Monday, Nov 30, 2026, 4:50 PM (UTC+8)</timestamp>') !== expectedTs) {
  throw new Error('extractTimestampMs');
}

const parsed = api.parseCursorJsonl(fixture, {
  fileName:
    'projects/demo/agent-transcripts/11111111-2222-3333-4444-555555555555/11111111-2222-3333-4444-555555555555.jsonl',
});
if (parsed.sessionId !== '11111111-2222-3333-4444-555555555555') {
  throw new Error('sessionId ' + parsed.sessionId);
}
if (parsed.messages.length !== 3) throw new Error('msgs ' + parsed.messages.length);
if (parsed.messages[0].content !== '读一下 HANDOFF.md') throw new Error('strip query: ' + parsed.messages[0].content);
if (parsed.messages[0].createdAt !== expectedTs) {
  throw new Error('user createdAt: ' + parsed.messages[0].createdAt);
}
if (parsed.messages[1].content !== '先读文件。') throw new Error('no tool_use text');
if (parsed.title !== '读一下 HANDOFF.md') throw new Error('title');

const built = api.buildCursorImportPayloads([{ name: '11111111-2222-3333-4444-555555555555.jsonl', text: fixture }]);
if (built.payloads[0].conversation.platform !== 'cursor') throw new Error('platform');
if (built.payloads[0].conversation.createdAt !== expectedTs) {
  throw new Error('conv createdAt: ' + built.payloads[0].conversation.createdAt);
}
if (built.payloads[0].conversation.lastActivityAt !== expectedTs) {
  throw new Error('conv lastActivityAt');
}
if (built.payloads[0].conversation.timeSource !== 'message') throw new Error('timeSource');
if (built.payloads[0].messages[0].createdAt !== expectedTs) throw new Error('payload msg createdAt');
if (
  !api.looksLikeCursorJsonl(
    fixture,
    'e-lookon-new/agent-transcripts/11111111-2222-3333-4444-555555555555/x.jsonl',
  )
) {
  throw new Error('detect');
}

console.log('test-saved-import-cursor: ok');
