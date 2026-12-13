/** node tests/test-saved-session-vs-bookmark.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const page = readFileSync(join(root, 'src/saved/saved-page.js'), 'utf8');
const bg = readFileSync(join(root, 'src/saved/saved-background.js'), 'utf8');
const i18n = readFileSync(join(root, 'src/saved/saved-i18n.js'), 'utf8');
const html = readFileSync(join(root, 'sidepanel.html'), 'utf8');

const platforms = [
  'chatgpt',
  'kimi',
  'deepseek',
  'dsh',
  'gemini',
  'doubao',
  'yuanbao',
  'workbuddy',
  'minimax',
  'claude',
  'qwen',
  'perplexity',
];

for (const id of platforms) {
  assert.match(page, new RegExp(`MEMORY_AUTO_PLATFORMS[\\s\\S]*'${id}'`));
  assert.match(bg, new RegExp(`PAGE_MEMORY_PLATFORMS[\\s\\S]*'${id}'`));
}

assert.match(page, /type: 'saved:memoryUpsert'/);
assert.match(page, /Intentionally memoryUpsert only/);
assert.doesNotMatch(
  page,
  /runMemorySnapshot[\s\S]{0,2500}type: 'saved:saveBatch'/,
);
assert.doesNotMatch(page, /type: 'saved:saveBatch'/);
assert.match(page, /saveCandidate|type: 'saved:save'/);

assert.match(i18n, /autoWebMemorySub/);
assert.match(i18n, /memorySessions/);
assert.match(i18n, /memoryBookmarks/);
// P-DOM: manage page no longer surfaces the「网页 DOM → 会话」card.
assert.doesNotMatch(html, /prefs-memory-web|lblMemoryAutoWebSub|lblManageWeb/);
assert.doesNotMatch(html, /id="chkMemoryAutoWeb"/);
assert.match(html, /btnSavedModeMemory/);
assert.match(html, /btnSavedModeBookmarks/);

console.log('saved session vs bookmark separation: ok');
