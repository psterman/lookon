import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-claude.js'));

const fixture = `
{"type":"user","message":{"role":"user","content":"帮我看一下登录"},"uuid":"u1","timestamp":"2026-01-01T00:00:00.000Z","sessionId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","isSidechain":false}
{"type":"assistant","message":{"id":"m1","role":"assistant","content":[{"type":"thinking","thinking":"plan"}]},"uuid":"a0","sessionId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","isSidechain":false}
{"message":{"id":"m1","role":"assistant","content":[{"type":"text","text":"先检查路由。"}]},"uuid":"a1","sessionId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","isSidechain":false}
{"message":{"id":"m1","role":"assistant","content":[{"type":"text","text":"然后看鉴权。"}]},"uuid":"a2","sessionId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","isSidechain":false}
{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"ok"}]},"uuid":"u2","sessionId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","isSidechain":false}
{"type":"user","message":{"role":"user","content":"side"},"uuid":"u3","sessionId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee","isSidechain":true}
{"type":"summary","summary":"登录排查","sessionId":"aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"}
`.trim();

const parsed = api.parseClaudeJsonl(fixture, {
  fileName: 'projects/demo/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jsonl',
});
if (parsed.sessionId !== 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee') throw new Error('sessionId ' + parsed.sessionId);
if (parsed.title !== '登录排查') throw new Error('title ' + parsed.title);
if (parsed.messages.length !== 2) throw new Error('msgs ' + parsed.messages.length);
if (parsed.messages[0].content !== '帮我看一下登录') throw new Error('user');
if (!parsed.messages[1].content.includes('先检查路由')) throw new Error('asst coalesce');
if (!parsed.messages[1].content.includes('然后看鉴权')) throw new Error('asst coalesce2');

const built = api.buildClaudeImportPayloads([
  { name: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jsonl', text: fixture },
  { name: 'proj/subagents/agent-x.jsonl', text: fixture },
]);
if (built.payloads.length !== 1) throw new Error('skip subagents');
if (built.payloads[0].conversation.platform !== 'claude') throw new Error('platform');
if (!api.looksLikeClaudeJsonl(fixture, 'x.jsonl')) throw new Error('detect');
if (api.looksLikeClaudeJsonl('{"role":"user"}', 'agent-transcripts/x/x.jsonl')) throw new Error('reject cursor');

console.log('test-saved-import-claude: ok');
