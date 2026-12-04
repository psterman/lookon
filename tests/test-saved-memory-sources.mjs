/** node tests/test-saved-memory-sources.mjs */
import {
  normalizeSource,
  withoutRetiredSources,
  isRetiredSourceType,
  connectedSources,
  RETIRED_SOURCE_TYPES,
} from '../src/saved/saved-memory-sources.js';
import {
  SOURCE_ADAPTERS,
  BUILTIN_SOURCE_TYPES,
  listAddableAdapters,
  getSourceAdapter,
  defaultSourceId,
} from '../src/saved/saved-source-adapters.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

assert.equal(defaultSourceId('codex'), 'source-codex');
assert.ok(defaultSourceId('custom').startsWith('source-custom-'));
assert.equal(getSourceAdapter('workbuddy')?.pathHintDisplay, '~/.workbuddy/projects');
assert.equal(BUILTIN_SOURCE_TYPES.length, 9);
// Cursor / CodeBuddy / Marvis stay parseable but are not offered in 添加 AI.
assert.equal(listAddableAdapters().length, 7);
assert.ok(!listAddableAdapters().some((a) => a.id === 'cursor'));
assert.ok(!listAddableAdapters().some((a) => a.id === 'codebuddy'));
assert.ok(listAddableAdapters().some((a) => a.id === 'claude'));
assert.ok(!listAddableAdapters().some((a) => a.id === 'marvis'));
assert.equal(getSourceAdapter('claude')?.pathHintDisplay, '~/.claude/projects');
assert.ok(BUILTIN_SOURCE_TYPES.includes('claude'));
assert.equal(isRetiredSourceType('claude'), false);
assert.ok(!RETIRED_SOURCE_TYPES.has('claude'));
assert.equal(
  withoutRetiredSources([
    { type: 'claude', displayName: 'projects' },
    { type: 'codex', displayName: 'sessions', status: 'connected' },
  ]).length,
  2,
);
assert.equal(
  connectedSources([
    { type: 'claude', displayName: 'projects', status: 'connected' },
    { type: 'codex', displayName: 'sessions', status: 'connected' },
  ]).length,
  2,
);
assert.equal(getSourceAdapter('cursor')?.pathHintDisplay, '~/.cursor/projects');
assert.equal(getSourceAdapter('codebuddy')?.pathHintDisplay, '~/.codebuddy/projects');
assert.equal(getSourceAdapter('qwen')?.pathHintDisplay, '~/.qwen/projects/*/chats');
assert.equal(getSourceAdapter('marvis')?.pathHint, '%USERPROFILE%\\Desktop\\marvis_qa_export');
assert.match(getSourceAdapter('marvis')?.pathHintDisplay || '', /marvis_qa\.jsonl|data\.db/i);
assert.ok(BUILTIN_SOURCE_TYPES.includes('marvis'));

const row = normalizeSource({
  type: 'codex',
  displayName: 'sessions',
  autoSync: true,
  lastSyncAt: 1000,
});
assert.equal(row.id, 'source-codex');
assert.equal(row.name, SOURCE_ADAPTERS.codex.defaultName);
assert.equal(row.status, 'connected');
assert.equal(row.handleKey, 'codex-sessions-v3');
assert.equal(SOURCE_ADAPTERS.minimax.defaultName, 'MiniMax');
assert.equal(SOURCE_ADAPTERS.minimax.label, 'MiniMax');
assert.doesNotMatch(SOURCE_ADAPTERS.minimax.defaultName, /Mavis/);
assert.equal(
  normalizeSource({ type: 'minimax', name: 'MiniMax / Mavis', displayName: 'sessions' }).name,
  'MiniMax',
);

// No legacy Claude wipe export (would throw ReferenceError on load).
const memSrc = fs.readFileSync(new URL('../src/saved/saved-memory-sources.js', import.meta.url), 'utf8');
assert.doesNotMatch(memSrc, /CLAUDE_LEGACY_STORAGE_KEYS/);

// i18n key/value alignment
const src = fs.readFileSync(new URL('../src/saved/saved-i18n.js', import.meta.url), 'utf8');
const sandbox = { globalThis: {} };
vm.runInNewContext(src, sandbox);
const packs = sandbox.globalThis.LookonSavedStrings;
assert.ok(packs?.zh?.manageSectionSources);
assert.ok(packs?.en?.sourcesAdd);
const keyCount = Object.keys(packs.zh).length;
for (const lang of Object.keys(packs)) {
  assert.equal(Object.keys(packs[lang]).length, keyCount, `locale ${lang} key count`);
  assert.ok(packs[lang].sourceDetectCustom, `locale ${lang} sourceDetectCustom`);
  assert.ok(packs[lang].agentLocalClaudeTitle, `locale ${lang} agentLocalClaudeTitle`);
  assert.match(
    String(packs[lang].emptyMemoryClaude || ''),
    /claude\.ai/i,
    `locale ${lang} emptyMemoryClaude should point at claude.ai`,
  );
}
assert.match(packs.zh.emptyMemoryClaude, /管理 AI|JSONL|本地/);
assert.match(packs.en.emptyMemoryClaude, /Manage AI|JSONL|local/i);
assert.match(packs.zh.agentLocalClaudeTitle, /Claude Code/);
assert.match(String(packs.zh.claudeSyncBanner || ''), /claude\.ai/i);
assert.match(String(packs.en.claudeSyncBanner || ''), /claude\.ai/i);

console.log('saved-memory-sources: ok');
