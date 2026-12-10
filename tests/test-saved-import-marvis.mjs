/** node tests/test-saved-import-marvis.mjs */
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, existsSync } from 'fs';
import { spawnSync } from 'child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const api = require(join(root, 'src/saved/saved-import-marvis.js'));

const fixture = `
{"conversation_id":"conv_aaa","conversation_title":"升级 Win11","conversation_created_at":"2026-09-18T16:02:46.338Z","response_id":"resp_1","question":"值得升级吗？","answer":"值得。","question_time":"2026-09-18T16:02:46.689Z","answer_time":"2026-09-18T16:04:26.149Z","assistant_message_id":"msg_1"}
{"conversation_id":"conv_aaa","conversation_title":"升级 Win11","conversation_created_at":"2026-09-18T16:02:46.338Z","response_id":"resp_2","question":"软件要重装吗？","answer":"不用。","question_time":"2026-09-18T16:34:47.888Z","answer_time":"2026-09-18T16:34:56.226Z","assistant_message_id":"msg_2"}
{"conversation_id":"conv_bbb","conversation_title":"另一会话","conversation_created_at":"2026-10-01T10:00:00.000Z","response_id":"resp_3","question":"你好","answer":"你好！","question_time":"2026-10-01T10:00:01.000Z","answer_time":"2026-10-01T10:00:02.000Z","assistant_message_id":"msg_3"}
`.trim();

const parsed = api.parseMarvisJsonl(fixture, { fileName: 'marvis_qa.jsonl' });
if (parsed.sessions.length !== 2) throw new Error('sessions ' + parsed.sessions.length);
const a = parsed.sessions.find((s) => s.sessionId === 'conv_aaa');
const b = parsed.sessions.find((s) => s.sessionId === 'conv_bbb');
if (!a || a.messages.length !== 4) throw new Error('conv_aaa msgs');
if (!b || b.messages.length !== 2) throw new Error('conv_bbb msgs');
if (a.title !== '升级 Win11') throw new Error('title ' + a.title);
if (a.messages[0].role !== 'user' || a.messages[0].content !== '值得升级吗？') {
  throw new Error('first user');
}
if (a.messages[1].role !== 'assistant' || a.messages[1].content !== '值得。') {
  throw new Error('first assistant');
}

const built = api.buildMarvisImportPayloads([{ name: 'marvis_qa.jsonl', text: fixture }]);
if (built.payloads.length !== 2) throw new Error('payloads ' + built.payloads.length);
if (built.stats.sessions !== 2) throw new Error('stats.sessions');
const p0 = built.payloads.find((p) => p.conversation.externalId === 'conv_aaa');
if (!p0) throw new Error('missing conv_aaa payload');
if (p0.conversation.platform !== 'marvis') throw new Error('platform');
if (p0.conversation.source !== 'agent') throw new Error('source');
if (!p0.conversation.createdAt) throw new Error('createdAt');
if (!p0.conversation.lastActivityAt) throw new Error('lastActivityAt');
if (p0.messages.length !== 4) throw new Error('payload msgs');

if (!api.looksLikeMarvisJsonl(fixture, 'marvis_qa.jsonl')) throw new Error('detect name');
if (!api.looksLikeMarvisJsonl(fixture, 'export.jsonl')) throw new Error('detect content');
if (api.looksLikeMarvisJsonl('{"type":"message","role":"user"}', 'sess.jsonl')) {
  throw new Error('reject non-marvis');
}

if (!api.looksLikeMarvisDbName('data.db')) throw new Error('db name data.db');
if (!api.looksLikeMarvisDbName('data')) throw new Error('db name bare data');
if (!api.looksLikeMarvisDbName('User/database/data.db')) throw new Error('db path');
if (!api.looksLikeMarvisDbName('backup.sqlite')) throw new Error('sqlite name');
if (api.looksLikeMarvisDbName('marvis_qa.jsonl')) throw new Error('reject jsonl as db');

{
  const rows = [
    { message_seq: 1, content: 'draft', metadata: '{}' },
    { message_seq: 2, content: 'final text', metadata: '{"isFinal":true}' },
    { message_seq: 3, content: 'tool noise', metadata: '{}', tool_calls: '[{"id":1}]' },
  ];
  const picked = api.pickAnswer(rows);
  if (picked.source !== 'isFinal' || picked.answer !== 'final text') {
    throw new Error('pickAnswer isFinal ' + JSON.stringify(picked));
  }
}

/** Mock sql.js Database.exec shape — no WASM in ESM. */
{
  const mockDb = {
    exec(sql) {
      const q = String(sql || '');
      if (/from conversations/i.test(q)) {
        return [
          {
            columns: ['conversation_id', 'title', 'status', 'created_at', 'updated_at'],
            values: [
              ['c1', '合成会话', 'active', '2026-01-01T00:00:00.000Z', '2026-01-01T00:01:00.000Z'],
            ],
          },
        ];
      }
      if (/from messages/i.test(q)) {
        return [
          {
            columns: [
              'conversation_id',
              'response_id',
              'message_id',
              'message_seq',
              'role',
              'content',
              'metadata',
              'tool_calls',
              'created_at',
            ],
            values: [
              ['c1', 'r1', 'm1', 1, 'user', '你好 Marvis', '{}', null, '2026-01-01T00:00:01.000Z'],
              ['c1', 'r1', 'm2', 2, 'assistant', '中间稿', '{}', null, '2026-01-01T00:00:02.000Z'],
              [
                'c1',
                'r1',
                'm3',
                3,
                'assistant',
                '最终回答',
                '{"isFinal":true}',
                null,
                '2026-01-01T00:00:03.000Z',
              ],
            ],
          },
        ];
      }
      return [];
    },
  };
  const pairs = api.extractPairsFromSqlJsDb(mockDb);
  if (pairs.length !== 1) throw new Error('mock pairs ' + pairs.length);
  if (pairs[0].answer !== '最终回答' || pairs[0].answer_source !== 'isFinal') {
    throw new Error('mock answer ' + JSON.stringify(pairs[0]));
  }
  const payloads = api.payloadsFromPairs(pairs);
  if (payloads.length !== 1 || payloads[0].messages.length !== 2) {
    throw new Error('mock payloads');
  }
}

const liveJsonl = join(
  process.env.USERPROFILE || '',
  'WorkBuddy',
  '2026-12-04-21-41-07',
  'marvis_qa_export',
  'marvis_qa.jsonl',
);
if (existsSync(liveJsonl)) {
  const text = readFileSync(liveJsonl, 'utf8');
  const out = api.parseMarvisJsonl(text, { fileName: 'marvis_qa.jsonl' });
  if (!out.sessions.length) throw new Error('live empty sessions');
  const liveBuilt = api.buildMarvisImportPayloads([{ name: 'marvis_qa.jsonl', text }]);
  if (liveBuilt.payloads.length !== out.sessions.length) throw new Error('live payloads mismatch');
  console.log(
    'live jsonl ok',
    'sessions',
    out.sessions.length,
    'msgs',
    out.sessions.reduce((n, s) => n + s.messages.length, 0),
  );
}

console.log('test-saved-import-marvis: ok');

// sql.js / live data.db coverage lives in CJS (Node 22 rejects require+TLA across ESM).
const dbTest = spawnSync(process.execPath, [join(root, 'tests/test-saved-import-marvis-db.cjs')], {
  encoding: 'utf8',
  cwd: root,
});
if (dbTest.stdout) process.stdout.write(dbTest.stdout);
if (dbTest.stderr) process.stderr.write(dbTest.stderr);
if (dbTest.status !== 0) process.exit(dbTest.status || 1);
