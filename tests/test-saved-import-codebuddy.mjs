import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-codebuddy.js'));

const fixture = `
{"id":"u1","timestamp":1000,"type":"message","role":"user","content":[{"type":"input_text","text":"Find the synthetic CodeBuddy needle."}],"sessionId":"fixture-ordinary","cwd":"/fixture/workspace","__codebuddyLocal":{"sensitiveUserInputReviewed":true}}
{"timestamp":1001,"type":"file-history-snapshot","messageId":"u1","snapshot":{}}
{"id":"a1","timestamp":1002,"type":"message","role":"assistant","content":[{"type":"output_text","text":"Found the synthetic CodeBuddy needle."}],"sessionId":"fixture-ordinary"}
{"id":"fc1","timestamp":1003,"type":"function_call","name":"Read","callId":"c1","sessionId":"fixture-ordinary"}
`.trim();

const parsed = api.parseCodebuddyJsonl(fixture, {
  fileName: '.codebuddy/projects/fixture-workspace/fixture-ordinary.jsonl',
});
if (parsed.sessionId !== 'fixture-ordinary') throw new Error('sessionId ' + parsed.sessionId);
if (parsed.messages.length !== 2) throw new Error('msgs ' + parsed.messages.length);
if (parsed.messages[0].content !== 'Find the synthetic CodeBuddy needle.') throw new Error('user');
if (parsed.title !== 'Find the synthetic CodeBuddy needle.') throw new Error('title');

const built = api.buildCodebuddyImportPayloads([{ name: 'fixture-ordinary.jsonl', text: fixture }]);
if (built.payloads[0].conversation.platform !== 'codebuddy') throw new Error('platform');
if (!api.looksLikeCodebuddyJsonl(fixture, '.codebuddy/projects/x/y.jsonl')) throw new Error('detect');
if (api.looksLikeCodebuddyJsonl(fixture, 'agent-transcripts/x/y.jsonl')) throw new Error('reject cursor');

console.log('test-saved-import-codebuddy: ok');
