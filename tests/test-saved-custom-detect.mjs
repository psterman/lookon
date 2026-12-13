/** node tests/test-saved-custom-detect.mjs */
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import {
  detectCustomSessionFile,
  detectCustomSessionFiles,
  buildImportFilePlan,
  reconcileImportFilePlan,
  detectSqliteRedirect,
  suggestCustomSchemeName,
  resolveParserAdapters,
} from '../src/saved/saved-custom-detect.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const codex = require(join(root, 'src/saved/saved-import-codex.js'));
const claude = require(join(root, 'src/saved/saved-import-claude.js'));
const workbuddy = require(join(root, 'src/saved/saved-import-workbuddy.js'));

assert.equal(typeof codex.looksLikeCodexJsonl, 'function');

// Codex: rollout name hits; generic chat JSONL must NOT hit.
const rolloutName = 'rollout-2026-01-01T00-00-00-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jsonl';
const codexBody = [
  JSON.stringify({
    type: 'session',
    session_id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    payload: { type: 'session' },
  }),
  JSON.stringify({
    type: 'response_item',
    payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] },
  }),
  JSON.stringify({
    type: 'response_item',
    payload: {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'output_text', text: 'hello' }],
    },
  }),
].join('\n');

assert.equal(codex.looksLikeCodexJsonl(codexBody, rolloutName), true);
assert.equal(codex.looksLikeCodexJsonl(codexBody, 'notes.jsonl'), true);

const genericChat = [
  JSON.stringify({ role: 'user', content: 'hello world from unknown tool' }),
  JSON.stringify({ role: 'assistant', content: 'generic reply' }),
].join('\n');
assert.equal(codex.looksLikeCodexJsonl(genericChat, 'chat.jsonl'), false);
// Parser can still mint derived sessions — detect must not use that alone.
const parsedGeneric = codex.parseCodexJsonl(genericChat, { fileName: 'chat.jsonl' });
assert.ok(parsedGeneric.messages.length >= 1);
assert.ok(String(parsedGeneric.sessionId || '').startsWith('derived:'));

const claudeFixture = [
  JSON.stringify({
    type: 'user',
    message: { role: 'user', content: '帮我看一下登录' },
    uuid: 'u1',
    timestamp: '2026-01-01T00:00:00.000Z',
    sessionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    isSidechain: false,
  }),
  JSON.stringify({
    message: {
      id: 'm1',
      role: 'assistant',
      content: [{ type: 'text', text: '先检查路由。' }],
    },
    uuid: 'a1',
    sessionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    isSidechain: false,
  }),
].join('\n');
assert.equal(claude.looksLikeClaudeJsonl(claudeFixture, 'x.jsonl'), true);

const bag = {
  LookonCodexImport: codex,
  LookonClaudeImport: claude,
  LookonWorkbuddyImport: workbuddy,
};
const adapters = resolveParserAdapters(bag);
assert.ok(adapters.some((a) => a.id === 'codex'));
assert.ok(adapters.some((a) => a.id === 'claude'));

// Mixed directory: claude + unknown + sqlite
const detection = detectCustomSessionFiles(
  [
    { name: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee.jsonl', text: claudeFixture },
    { name: 'mystery.jsonl', text: genericChat },
    { name: 'state.vscdb', text: '' },
    { name: rolloutName, text: codexBody },
  ],
  { adapters },
);

assert.equal(detection.scannedFiles, 4);
assert.ok(detection.groups.some((g) => g.parserId === 'claude'));
assert.ok(detection.groups.some((g) => g.parserId === 'codex'));
assert.ok(detection.unknown.includes('mystery.jsonl'));
assert.equal(detection.sqlite.length, 1);
assert.equal(detection.sqlite[0].sqlite.hintProduct, 'cursor');

const planClaude = buildImportFilePlan(detection, 'claude');
assert.equal(planClaude.plannedImport, 1);
assert.ok(planClaude.plannedSkip >= 3);
assert.equal(planClaude.import[0].parserId, 'claude');
assert.ok(planClaude.skip.some((s) => s.reason === 'unknown'));
assert.ok(planClaude.skip.some((s) => /sqlite/.test(s.reason)));

const planCodex = buildImportFilePlan(detection, 'codex');
assert.equal(planCodex.plannedImport, 1);
assert.equal(planCodex.import[0].fileKey, rolloutName);

// Preview ≡ import reconciliation uses file counts, not sessionsCreated.
const reconOk = reconcileImportFilePlan(planClaude, {
  filesSucceeded: 1,
  filesUnchanged: 0,
  filesFailed: 0,
});
assert.equal(reconOk.ok, true);

const reconRepeat = reconcileImportFilePlan(planClaude, {
  filesSucceeded: 0,
  filesUnchanged: 1,
  filesFailed: 0,
});
assert.equal(reconRepeat.ok, true);

const reconBad = reconcileImportFilePlan(planClaude, {
  filesSucceeded: 0,
  filesUnchanged: 0,
  filesFailed: 0,
});
assert.equal(reconBad.ok, false);

// Generic file must not match as Codex via detect
const lone = detectCustomSessionFile(
  { fileKey: 'chat.jsonl', name: 'chat.jsonl', text: genericChat },
  { adapters },
);
assert.equal(lone.status, 'unknown');
assert.deepEqual(lone.hits, []);

assert.equal(detectSqliteRedirect('opencode.db').hintProduct, 'opencode');
assert.equal(suggestCustomSchemeName({ parserLabel: 'Claude Code' }), 'Claude Code');
assert.equal(
  suggestCustomSchemeName({
    parserLabel: 'Claude Code',
    existingNames: ['Claude Code'],
  }),
  'Claude Code (2)',
);

console.log('test-saved-custom-detect: ok');
