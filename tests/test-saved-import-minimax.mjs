import { createRequire } from 'module';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { readFileSync, readdirSync, statSync, existsSync } from 'fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-minimax.js'));

const noise =
  '<system-reminder>\n<agent-context>\n  agent: Mavis\n</agent-context>\n</system-reminder>\n';
const userAsk = '有没有现成更好的硬软件方案？';
const joined = noise + userAsk;
const start = noise.length;
const end = joined.length;

const t0 = 1789751173913;
const t1 = 1789751174309;
const fixture = `
{"message_id":"msg-user-1","turn_id":"t1","message":{"role":"user","content":[{"type":"text","text":${JSON.stringify(joined)}}],"timestamp":${t0},"canonicalTextRange":{"startOffset":${start},"endOffset":${end}}}}
{"message_id":"msg-asst-1","turn_id":"t1","message":{"role":"assistant","content":[{"type":"thinking","text":"secret"},{"type":"text","text":"可以先看开源方案。"},{"type":"toolCall","id":"c1","name":"Read"}],"timestamp":${t1}}}
{"message_id":"msg-tool-1","turn_id":"t1","message":{"role":"toolResult","content":[{"type":"text","text":"big"}]}}
{"message_id":"msg-sum-1","turn_id":"t0","message":{"role":"compactionSummary","content":[{"type":"text","text":"old turns"}]}}
`.trim();

const parsed = api.parseMinimaxJsonl(fixture, {
  fileName: 'mvs_abc123deadbeef01/messages.jsonl',
});
if (parsed.sessionId !== 'mvs_abc123deadbeef01') throw new Error('sessionId ' + parsed.sessionId);
if (parsed.messages.length !== 2) throw new Error('msgs ' + parsed.messages.length);
if (parsed.messages[0].content !== userAsk) throw new Error('user cut: ' + parsed.messages[0].content);
if (parsed.messages[1].content !== '可以先看开源方案。') throw new Error('asst');
if (parsed.title !== userAsk) throw new Error('title');

const built = api.buildMinimaxImportPayloads([{ name: 'messages.jsonl', text: fixture, sessionId: 'mvs_x' }]);
if (built.payloads[0].conversation.platform !== 'minimax') throw new Error('platform');
if (built.payloads[0].conversation.createdAt !== t0) throw new Error('conv createdAt');
if (built.payloads[0].conversation.lastActivityAt !== t1) throw new Error('conv lastActivityAt');
if (built.payloads[0].conversation.timeSource !== 'message') throw new Error('timeSource');
if (built.payloads[0].messages[0].createdAt !== t0) throw new Error('msg createdAt');
if (!api.looksLikeMinimaxJsonl(fixture, 'messages.jsonl')) throw new Error('detect');

// Growing transcript must NOT mint a new session id (was the MiniMax duplicate bug).
{
  const shortFx = fixture;
  const longFx =
    fixture +
    '\n' +
    JSON.stringify({
      message_id: 'msg-user-2',
      turn_id: 't2',
      message: { role: 'user', content: [{ type: 'text', text: '第二轮追问' }], timestamp: t1 + 1000 },
    }) +
    '\n' +
    JSON.stringify({
      message_id: 'msg-asst-2',
      turn_id: 't2',
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: '继续说明。' }],
        timestamp: t1 + 2000,
      },
    });
  const a = api.parseMinimaxJsonl(shortFx, {
    fileName: '2026/11/30/random-folder/messages.jsonl',
  });
  const b = api.parseMinimaxJsonl(longFx, {
    fileName: '2026/11/30/random-folder/messages.jsonl',
  });
  if (!a.sessionId || a.sessionId !== b.sessionId) {
    throw new Error(`growth id drift ${a.sessionId} vs ${b.sessionId}`);
  }
  if (b.messages.length <= a.messages.length) throw new Error('long should grow');
  const folderId = api.sessionIdFromFolderPath('v2/sessions/2026/11/30/abcDEFghijkl');
  if (!/^mmdir:[0-9a-f]+$/i.test(folderId)) throw new Error('folder path id ' + folderId);
}

/** Mock FileSystemDirectoryHandle tree for deep MiniMax layout probes. */
function mockFsTree(tree) {
  function asHandle(node, name) {
    if (node && typeof node === 'object' && node.__file) {
      return { kind: 'file', name };
    }
    const children = node && typeof node === 'object' ? node : {};
    return {
      kind: 'directory',
      name,
      async *entries() {
        for (const [childName, childNode] of Object.entries(children)) {
          yield [childName, asHandle(childNode, childName)];
        }
      },
      async getDirectoryHandle(childName) {
        const child = children[childName];
        if (!child || child.__file) {
          const err = new Error('NotFoundError');
          err.name = 'NotFoundError';
          throw err;
        }
        return asHandle(child, childName);
      },
    };
  }
  return asHandle(tree, 'root');
}

// Deep layout: sessions/YYYY/MM/DD/<dir>/messages.jsonl — must accept.
{
  const sessions = mockFsTree({
    2026: {
      '09': {
        18: {
          sess_abc: { 'messages.jsonl': { __file: true }, 'manifest.json': { __file: true } },
        },
      },
    },
  });
  if (!(await api.dirHasMinimaxSessionsQuick(sessions))) {
    throw new Error('deep sessions probe should find messages.jsonl');
  }
}

// .minimax root with v2/sessions nested — must accept via fast path.
{
  const home = mockFsTree({
    v2: {
      sessions: {
        2026: {
          11: {
            30: {
              folder1: { 'messages.jsonl': { __file: true } },
            },
          },
        },
      },
    },
    sqlite: { junk: { __file: true } },
  });
  if (!(await api.dirHasMinimaxSessionsQuick(home))) {
    throw new Error('.minimax/v2/sessions probe should find messages.jsonl');
  }
}

// Empty year folders only — reject.
{
  const empty = mockFsTree({ 2026: { '01': { '02': {} } } });
  if (await api.dirHasMinimaxSessionsQuick(empty)) {
    throw new Error('empty date tree should not pass');
  }
}

const liveRoot = join(process.env.USERPROFILE || '', '.minimax', 'v2', 'sessions');
if (existsSync(liveRoot)) {
  function walk(d, acc = []) {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p, acc);
      else if (name === 'messages.jsonl' && st.size > 2000 && st.size < 500_000 && acc.length < 3) acc.push(p);
    }
    return acc;
  }
  for (const p of walk(liveRoot)) {
    const text = readFileSync(p, 'utf8');
    let sessionId = '';
    try {
      const man = JSON.parse(readFileSync(join(p, '..', 'manifest.json'), 'utf8'));
      sessionId = man.sessionId || '';
    } catch {
      /* ignore */
    }
    const out = api.parseMinimaxJsonl(text, { fileName: p, sessionId });
    if (!out.sessionId) throw new Error('live id ' + p);
    if (!out.messages.length) throw new Error('live empty ' + p);
    console.log(
      'live ok',
      String(out.sessionId).slice(0, 12),
      'msgs',
      out.messages.length,
      'title',
      out.title.slice(0, 40),
    );
  }
}

console.log('test-saved-import-minimax: ok');
