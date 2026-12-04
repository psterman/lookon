import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-workbuddy.js'));

const t0 = 1789745841335;
const t1 = 1789745871235;
const fixture = `
{"id":"u1","timestamp":${t0},"type":"message","role":"user","content":[{"type":"input_text","text":"<system-reminder>noise</system-reminder>\\n<user_query>帮我优化新电脑</user_query>"}],"sessionId":"sess-wb-001","cwd":"C:/proj"}
{"id":"a1","timestamp":${t1},"type":"message","role":"assistant","content":[{"type":"output_text","text":"可以先检查启动项。"}],"sessionId":"sess-wb-001"}
{"timestamp":${t1 + 1},"type":"ai-title","aiTitle":"优化新电脑","sessionId":"sess-wb-001"}
{"id":"fc1","timestamp":${t1 + 2},"type":"function_call","name":"Read","callId":"call_1","arguments":"{}","sessionId":"sess-wb-001"}
{"id":"fr1","timestamp":${t1 + 3},"type":"function_call_result","name":"Read","callId":"call_1","status":"completed","output":{"type":"text","text":"big"},"sessionId":"sess-wb-001"}
{"id":"u2","timestamp":${t1 + 4},"type":"message","role":"user","content":[{"type":"input_text","text":"<conversation_history_summary>Summary</conversation_history_summary>"}],"sessionId":"sess-wb-001"}
`.trim();

const parsed = api.parseWorkbuddyJsonl(fixture, { fileName: 'sess-wb-001.jsonl' });
if (parsed.sessionId !== 'sess-wb-001') throw new Error('sessionId');
if (parsed.title !== '优化新电脑') throw new Error('title from ai-title: ' + parsed.title);
if (parsed.messages.length !== 2) throw new Error('expected 2 prose msgs, got ' + parsed.messages.length);
if (parsed.messages[0].content !== '帮我优化新电脑') throw new Error('strip user_query');
if (parsed.messages[1].role !== 'assistant') throw new Error('assistant');

const built = api.buildWorkbuddyImportPayloads([{ name: 'sess-wb-001.jsonl', text: fixture }]);
if (built.payloads.length !== 1) throw new Error('payloads');
if (built.payloads[0].conversation.platform !== 'workbuddy') throw new Error('platform');
if (built.payloads[0].conversation.source !== 'agent') throw new Error('source');
if (built.payloads[0].conversation.createdAt !== t0) throw new Error('conv createdAt');
if (built.payloads[0].conversation.lastActivityAt !== t1) throw new Error('conv lastActivityAt');
if (built.payloads[0].conversation.timeSource !== 'message') throw new Error('timeSource');
if (built.payloads[0].messages[0].createdAt !== t0) throw new Error('msg createdAt');
if (!api.looksLikeWorkbuddyJsonl(fixture, 'sess-wb-001.jsonl')) throw new Error('detect wb');
if (api.looksLikeWorkbuddyJsonl('{"type":"event_msg"}', 'rollout-x.jsonl')) throw new Error('reject rollout');

// Growing transcript must keep the same session id (no full-content hash drift).
{
  const noSid = fixture
    .split('\n')
    .map((line) => line.replace(/,"sessionId":"sess-wb-001"/g, ''))
    .join('\n');
  const grown =
    noSid +
    '\n' +
    JSON.stringify({
      id: 'u3',
      timestamp: t1 + 1000,
      type: 'message',
      role: 'user',
      content: [{ type: 'input_text', text: '<user_query>再问一句</user_query>' }],
    });
  const a = api.parseWorkbuddyJsonl(noSid, {
    fileName: 'projects/demo/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jsonl',
  });
  const b = api.parseWorkbuddyJsonl(grown, {
    fileName: 'projects/demo/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jsonl',
  });
  if (a.sessionId !== 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee') {
    throw new Error('filename uuid ' + a.sessionId);
  }
  if (a.sessionId !== b.sessionId) throw new Error(`growth id drift ${a.sessionId} vs ${b.sessionId}`);
  if (b.messages.length <= a.messages.length) throw new Error('grown msgs');
  if (api.sessionIdFromFileName('x/aaaaaaaa-1111-2222-3333-444444444444.jsonl') !== 'aaaaaaaa-1111-2222-3333-444444444444') {
    throw new Error('sessionIdFromFileName');
  }
}

// Live smoke against local WorkBuddy home when present.
const live = join(process.env.USERPROFILE || '', '.workbuddy', 'projects');
try {
  const { readdirSync, readFileSync: rf, statSync } = await import('fs');
  const { join: j } = await import('path');
  function walk(d, acc = []) {
    for (const name of readdirSync(d)) {
      const p = j(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p, acc);
      else if (name.endsWith('.jsonl') && st.size > 2000 && st.size < 2_000_000 && acc.length < 3) acc.push(p);
    }
    return acc;
  }
  for (const p of walk(live)) {
    const text = rf(p, 'utf8');
    const out = api.parseWorkbuddyJsonl(text, { fileName: p });
    if (!out.sessionId) throw new Error('live sessionId missing ' + p);
    if (!out.messages.length) throw new Error('live empty messages ' + p);
    console.log('live ok', out.sessionId.slice(0, 8), 'msgs', out.messages.length, 'title', out.title.slice(0, 40));
  }
} catch (e) {
  if (e && e.code === 'ENOENT') {
    /* no local workbuddy */
  } else if (String(e.message || '').includes('live')) {
    throw e;
  }
}

console.log('test-saved-import-workbuddy: ok');
