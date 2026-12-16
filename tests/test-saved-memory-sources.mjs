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
assert.equal(BUILTIN_SOURCE_TYPES.length, 11);
// Built-ins only — custom schemes use a separate picker section (方案 C).
assert.equal(listAddableAdapters().length, 11);
assert.ok(BUILTIN_SOURCE_TYPES.includes('orca'));
assert.ok(listAddableAdapters().some((a) => a.id === 'orca'));
assert.ok(!listAddableAdapters().some((a) => a.id === 'custom'));
assert.ok(listAddableAdapters().some((a) => a.id === 'cursor'));
assert.ok(listAddableAdapters().some((a) => a.id === 'codebuddy'));
assert.ok(listAddableAdapters().some((a) => a.id === 'claude'));
assert.ok(listAddableAdapters().some((a) => a.id === 'marvis'));
assert.ok(listAddableAdapters().some((a) => a.id === 'opencode'));
assert.ok(!listAddableAdapters().some((a) => a.id === 'trae'));
assert.equal(getSourceAdapter('claude')?.pathHintDisplay, '~/.claude/projects');
assert.ok(BUILTIN_SOURCE_TYPES.includes('claude'));
assert.equal(isRetiredSourceType('claude'), false);
assert.ok(!RETIRED_SOURCE_TYPES.has('claude'));
assert.ok(RETIRED_SOURCE_TYPES.has('trae'));
assert.equal(isRetiredSourceType('trae'), true);
assert.equal(getSourceAdapter('trae'), null);
assert.ok(!BUILTIN_SOURCE_TYPES.includes('trae'));
assert.equal(
  withoutRetiredSources([
    { type: 'claude', displayName: 'projects' },
    { type: 'codex', displayName: 'sessions', status: 'connected' },
    { type: 'trae', displayName: 'ModularData', status: 'connected' },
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
assert.match(getSourceAdapter('cursor')?.pathHintDisplay || '', /globalStorage|state\.vscdb/i);
assert.equal(getSourceAdapter('cursor')?.pathHint, '%APPDATA%\\Cursor\\User\\globalStorage');
assert.equal(getSourceAdapter('codebuddy')?.pathHintDisplay, '~/.codebuddy/projects');
assert.equal(getSourceAdapter('qwen')?.pathHintDisplay, '~/.qwen/projects/*/chats');
assert.equal(getSourceAdapter('marvis')?.pathHint, '%APPDATA%\\Tencent\\Marvis\\User');
assert.match(getSourceAdapter('marvis')?.pathHintDisplay || '', /data\.db|database/i);
assert.ok(BUILTIN_SOURCE_TYPES.includes('marvis'));
assert.equal(getSourceAdapter('opencode')?.pathHint, '%USERPROFILE%\\.local\\share\\opencode');
assert.match(getSourceAdapter('opencode')?.pathHintDisplay || '', /opencode\.db/i);
assert.ok(BUILTIN_SOURCE_TYPES.includes('opencode'));

// AppData sqlite: precise file multi-select (db+wal) — never whole-folder webkitdirectory.
for (const type of ['cursor', 'marvis', 'opencode', 'orca']) {
  const guide = getSourceAdapter(type)?.connectGuide;
  assert.equal(guide?.mode, 'files', `${type} files-primary`);
  assert.equal(guide?.allowFiles, true, `${type} allowFiles`);
  assert.equal(!!guide?.webkitDirectory, false, `${type} no webkitdirectory scare`);
  assert.equal(!!guide?.allowFolder, false, `${type} folder off`);
}
assert.equal(getSourceAdapter('cursor')?.connectGuide?.stepsKey, 'connectGuideStepsCursor');
assert.equal(getSourceAdapter('opencode')?.connectGuide?.stepsKey, 'connectGuideStepsOpencode');
assert.equal(getSourceAdapter('codex')?.connectGuide?.mode, 'directory');
assert.equal(getSourceAdapter('codex')?.connectGuide?.allowFolder, true);
assert.equal(getSourceAdapter('codex')?.connectGuide?.allowFiles, false);
assert.equal(getSourceAdapter('codebuddy')?.connectGuide?.allowFiles, false);
assert.equal(getSourceAdapter('workbuddy')?.connectGuide?.allowFiles, false);
for (const type of BUILTIN_SOURCE_TYPES) {
  const guide = getSourceAdapter(type)?.connectGuide;
  assert.ok(guide, `${type} missing connectGuide`);
  assert.ok(guide.stepsKey, `${type} missing stepsKey`);
  assert.ok(guide.selectHintKey, `${type} missing selectHintKey`);
}

assert.equal(SOURCE_ADAPTERS.minimax.defaultName, 'MiniMax');
assert.equal(SOURCE_ADAPTERS.minimax.label, 'MiniMax');
assert.doesNotMatch(SOURCE_ADAPTERS.minimax.defaultName, /Mavis/);
// Custom JSONL must not reuse the Codex cloud (>_) brand mark.
assert.equal(SOURCE_ADAPTERS.custom.icon, 'custom');
assert.notEqual(SOURCE_ADAPTERS.custom.icon, 'codex');
assert.equal(SOURCE_ADAPTERS.codex.icon, 'codex');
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
  assert.ok(packs[lang].connectGuideTitle, `locale ${lang} connectGuideTitle`);
  assert.match(
    String(packs[lang].connectGuideStepsCursor || ''),
    /state\.vscdb/,
    `locale ${lang} connectGuideStepsCursor`,
  );
  // Paste how-to lives on lead / picker-opened — idle pathCopied stays short.
  assert.match(
    String(packs[lang].connectGuideLead || ''),
    /Ctrl\+V|paste|粘贴|붙여|貼り付け|Pega|Вставьте|вставьте/i,
    `locale ${lang} connectGuideLead paste hint`,
  );
  assert.ok(packs[lang].connectGuidePathCopied, `locale ${lang} connectGuidePathCopied`);
  assert.match(
    String(packs[lang].connectGuidePickerOpened || ''),
    /\{folder\}|Ctrl\+V|paste|粘贴|вставьте/i,
    `locale ${lang} connectGuidePickerOpened paste hint`,
  );
  assert.ok(packs[lang].connectGuideNoMatch, `locale ${lang} connectGuideNoMatch`);
  assert.match(
    String(packs[lang].connectGuideStepsMarvis || ''),
    /data\.db/,
    `locale ${lang} connectGuideStepsMarvis`,
  );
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
