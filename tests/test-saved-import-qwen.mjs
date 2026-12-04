import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-qwen.js'));

const sid = 'd04219a3-62a9-4bc6-8df3-eb485a71a73d';
const fixture = `
{"type":"user","uuid":"u1","parentUuid":null,"sessionId":"${sid}","timestamp":"2026-01-01T00:00:00.000Z","cwd":"/tmp/demo","message":{"role":"user","parts":[{"text":"帮我看一下登录"}]}}
{"type":"assistant","uuid":"a1","parentUuid":"u1","sessionId":"${sid}","timestamp":"2026-01-01T00:00:01.000Z","cwd":"/tmp/demo","message":{"role":"model","parts":[{"thought":true,"text":"plan"},{"text":"先检查路由。"}]}}
{"type":"assistant","uuid":"a2","parentUuid":"a1","sessionId":"${sid}","timestamp":"2026-01-01T00:00:02.000Z","cwd":"/tmp/demo","message":{"role":"model","parts":[{"text":"然后看鉴权。"}]}}
{"type":"tool_result","uuid":"t1","sessionId":"${sid}","timestamp":"2026-01-01T00:00:03.000Z"}
{"type":"system","subtype":"custom_title","uuid":"s1","sessionId":"${sid}","timestamp":"2026-01-01T00:00:04.000Z","customTitle":"登录排查"}
{"type":"user","subtype":"notification","provenance":"system","uuid":"n1","sessionId":"${sid}","displayText":"ping"}
`.trim();

const parsed = api.parseQwenJsonl(fixture, {
  fileName: `projects/demo/chats/${sid}.jsonl`,
});
if (parsed.sessionId !== sid) throw new Error('sessionId ' + parsed.sessionId);
if (parsed.title !== '登录排查') throw new Error('title ' + parsed.title);
if (parsed.messages.length !== 3) throw new Error('msgs ' + parsed.messages.length);
if (parsed.messages[0].content !== '帮我看一下登录') throw new Error('user');
if (!parsed.messages[1].content.includes('先检查路由')) throw new Error('asst1');
if (parsed.messages[1].content.includes('plan')) throw new Error('thought leaked');
if (!parsed.messages[2].content.includes('然后看鉴权')) throw new Error('asst2');

const built = api.buildQwenImportPayloads([
  { name: `projects/demo/chats/${sid}.jsonl`, text: fixture },
  { name: 'projects/demo/chats/ledger.jsonl', text: fixture },
]);
if (built.payloads.length !== 1) throw new Error('skip ledger');
if (built.payloads[0].conversation.platform !== 'qwen') throw new Error('platform');
if (built.payloads[0].conversation.createdAt !== Date.parse('2026-01-01T00:00:00.000Z')) {
  throw new Error('conv createdAt ' + built.payloads[0].conversation.createdAt);
}
if (built.payloads[0].conversation.lastActivityAt !== Date.parse('2026-01-01T00:00:02.000Z')) {
  throw new Error('conv lastActivityAt');
}
if (built.payloads[0].conversation.timeSource !== 'message') throw new Error('timeSource');
if (built.payloads[0].messages[0].createdAt !== Date.parse('2026-01-01T00:00:00.000Z')) {
  throw new Error('msg createdAt');
}
if (!api.looksLikeQwenJsonl(fixture, `projects/demo/chats/${sid}.jsonl`)) throw new Error('detect');
if (api.looksLikeQwenJsonl('{"role":"user"}', 'agent-transcripts/x/x.jsonl')) throw new Error('reject cursor');

console.log('test-saved-import-qwen: ok');
