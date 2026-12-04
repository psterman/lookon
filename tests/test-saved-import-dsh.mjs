import { createRequire } from 'module';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';
import { decompress } from '../src/shared/fzstd.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-dsh.js'));

const fixture = `
{"type":"session","version":4,"id":"session-abc-123-def","createdAt":1,"cwd":"E:\\\\proj","isSeeded":false}
{"type":"agent/inbox/spliced","seq":3,"time":2,"data":{"inserted":[{"content":[{"type":"text","text":"黄仁勋现在有多惨"}]}]}}
{"type":"user/message","seq":8,"time":3,"data":{"content":[{"type":"text","text":"黄仁勋现在有多惨"}],"id":"u-1"}}
{"type":"user/message","seq":9,"time":3,"data":{"content":[{"type":"text","text":"<system-reminder> The following information describes your current session: cwd</system-reminder>"}],"id":"u-noise"}}
{"type":"user/message","seq":10,"time":3,"data":{"content":[{"type":"text","text":"Time sampled while preparing turn 1, step 1: 2026-11-14T12:15:16+08:00"}],"id":"u-clock"}}
{"type":"user/message","seq":11,"time":3,"data":{"content":[{"type":"text","text":"看看能力如何\\n\\nCurrent runtime context. This snapshot supersedes earlier runtime-context snapshots.\\nFile system permissions:\\n  E:\\\\voice-pilot\\n  - Writable\\nSandbox: workspace-write\\nApproval policy: ask"}],"id":"u-runtime"}}
{"type":"session/title","seq":14,"time":4,"data":{"title":"黄仁勋现在有多惨","source":{"kind":"fallback"}}}
{"type":"assistant/message","seq":19,"time":5,"data":{"message":{"role":"assistant","content":[{"type":"text","text":"先查一下近况。"},{"type":"tool-call","id":"c1","name":"web_search"}]}}}
{"type":"assistant/message","seq":21,"time":6,"data":{"message":{"role":"assistant","content":[{"type":"reasoning","text":"只在 reasoning 里的回复正文"},{"type":"tool-call","id":"c2","name":"web_search"}]}}}
{"type":"tool/call","seq":20,"time":6,"data":{"name":"web_search"}}
{"type":"session/title","seq":30,"time":7,"data":{"title":"黄仁勋近况","source":{"kind":"llm"}}}
`.trim();

const parsed = api.parseDshJsonl(fixture, {
  fileName: 'session-abc-123-def/session.v4.jsonl.zstd',
});
if (parsed.sessionId !== 'abc-123-def') throw new Error('sessionId ' + parsed.sessionId);
if (parsed.title !== '黄仁勋近况') throw new Error('title ' + parsed.title);
if (parsed.messages.length !== 4) throw new Error('msgs ' + parsed.messages.length);
if (parsed.messages[0].content !== '黄仁勋现在有多惨') throw new Error('user');
if (parsed.messages[1].content !== '看看能力如何') {
  throw new Error('runtime context not stripped: ' + JSON.stringify(parsed.messages[1].content));
}
if (parsed.messages[2].content !== '先查一下近况。') throw new Error('asst strip tool-call');
if (parsed.messages[3].content !== '只在 reasoning 里的回复正文') throw new Error('reasoning asst');
if (parsed.messages.some((m) => /system-reminder|Time sampled|Current runtime context|Approval policy/i.test(m.content))) {
  throw new Error('noise user leaked');
}
if (typeof api.stripEmbeddedHarnessNoise !== 'function') throw new Error('strip export');
if (typeof api.sessionIdFromFileName !== 'function') throw new Error('sessionIdFromFileName');
{
  const fromPath = api.sessionIdFromFileName(
    'sessions/--cwd--/session-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/session.v4.jsonl.zstd',
  );
  if (fromPath !== 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee') {
    throw new Error('sessionIdFromFileName ' + fromPath);
  }
  const fromFolder = api.parseDshJsonl(fixture, {
    fileName: 'uuid-folder/session.v4.jsonl.zstd',
    sessionId: 'folder-stable-id',
  });
  // Meta event id wins over folder hint.
  if (fromFolder.sessionId !== 'abc-123-def') throw new Error('meta should win ' + fromFolder.sessionId);
  const noMeta = fixture
    .split('\n')
    .filter((l) => !/"type"\s*:\s*"session"/.test(l) || /session\/title/.test(l))
    .join('\n');
  const byFolder = api.parseDshJsonl(noMeta, {
    fileName: 'session-ffffffff-1111-2222-3333-444444444444/session.v4.jsonl.zstd',
  });
  if (byFolder.sessionId !== 'ffffffff-1111-2222-3333-444444444444') {
    throw new Error('folder id ' + byFolder.sessionId);
  }
}

const built = api.buildDshImportPayloads([
  { name: 'session.v4.jsonl.zstd', text: fixture, sessionId: 'hint-id' },
]);
if (built.payloads[0].conversation.platform !== 'dsh') throw new Error('platform');
// Fixture uses seq `time` ticks — must not become wall-clock conversation times.
if (built.payloads[0].conversation.createdAt) {
  throw new Error('seq time leaked as createdAt ' + built.payloads[0].conversation.createdAt);
}
if (!api.looksLikeDshJsonl(fixture, 'session.v4.jsonl.zstd')) throw new Error('detect');

// Wall-clock times on events must become conversation source times.
const timed = [
  JSON.stringify({ type: 'session', id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', time: 1700000000000 }),
  JSON.stringify({
    type: 'user/message',
    time: 1700000001000,
    data: { content: [{ type: 'text', text: 'hello timed' }], id: 'u-t1' },
  }),
  JSON.stringify({
    type: 'assistant/message',
    time: 1700000005000,
    data: { message: { role: 'assistant', content: [{ type: 'text', text: 'reply timed' }] } },
  }),
].join('\n');
const timedBuilt = api.buildDshImportPayloads([{ name: 'session.jsonl', text: timed }]);
if (timedBuilt.payloads[0].conversation.createdAt !== 1700000001000) {
  throw new Error('dsh createdAt ' + timedBuilt.payloads[0].conversation.createdAt);
}
if (timedBuilt.payloads[0].conversation.lastActivityAt !== 1700000005000) {
  throw new Error('dsh lastActivityAt ' + timedBuilt.payloads[0].conversation.lastActivityAt);
}
if (timedBuilt.payloads[0].conversation.timeSource !== 'message') {
  throw new Error('dsh timeSource');
}

const liveRoot = join(process.env.USERPROFILE || '', '.dsh', 'sessions');
if (existsSync(liveRoot)) {
  function walk(d, acc = []) {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p, acc);
      else if (/session(\.v\d+)?\.jsonl(\.zstd)?$/i.test(name) && st.size > 500 && st.size < 500_000 && acc.length < 3) {
        acc.push(p);
      }
    }
    return acc;
  }
  for (const p of walk(liveRoot)) {
    let text = '';
    if (/\.zstd$/i.test(p)) {
      text = new TextDecoder().decode(decompress(readFileSync(p)));
    } else {
      text = readFileSync(p, 'utf8');
    }
    const out = api.parseDshJsonl(text, { fileName: p });
    if (!out.sessionId) throw new Error('live id ' + p);
    if (!out.messages.length) throw new Error('live empty ' + p);
    console.log(
      'live ok',
      out.sessionId.slice(0, 8),
      'msgs',
      out.messages.length,
      'title',
      out.title.slice(0, 40),
    );
  }
}

console.log('test-saved-import-dsh: ok');
