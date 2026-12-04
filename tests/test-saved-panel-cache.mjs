/** node tests/test-saved-panel-cache.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const panel = readFileSync(join(root, 'src/saved/saved-panel.js'), 'utf8');
const i18n = readFileSync(join(root, 'src/saved/saved-i18n.js'), 'utf8');

assert.match(panel, /const PANEL_CACHE_KEY = 'lookon_saved_panel_cache_v1'/);
assert.match(panel, /const BOOKMARK_MIRROR_KEY = 'lookon_saved_mirror'/);
assert.match(panel, /const MEMORY_MIRROR_KEY = 'lookon_memory_list_mirror'/);
assert.match(panel, /MAX_CACHED_MESSAGES/);
assert.match(panel, /async function hydrateFromCache/);
assert.match(panel, /async function persistPanelCache/);
assert.match(panel, /function schedulePanelSync/);
assert.match(panel, /await refresh\(\{ soft: true \}\)/);
assert.match(panel, /tr\('panelUpdating'\)/);
assert.match(panel, /tr\('panelUpdated'\)/);
const openFn =
  panel.match(/async function open\([^)]*\) \{[\s\S]*?\r?\n\}\r?\n\r?\nasync function importDroppedFile/)?.[0] ||
  '';
assert.ok(openFn.includes('hydrateFromCache'), 'open hydrates cache first');
assert.ok(openFn.includes('schedulePanelSync'), 'open refreshes in background');
assert.ok(!/\bawait refresh\(/.test(openFn), 'open must not await foreground refresh');
assert.match(openFn, /maybeRunStartupQuietSyncs/, 'open may sync once after restart');
assert.doesNotMatch(openFn, /runQuietLocalJsonlSyncs/, 'open must not sync every time');
assert.match(panel, /hadCache = await hydrateFromCache/);
assert.match(panel, /schedulePanelSync\(\{ focusBookmarkId: id \|\| null, showProgress: true \}\)/);
assert.match(panel, /lookon_saved_changed[\s\S]*schedulePanelSync\(\{ showProgress: false \}\)/);

const bg = readFileSync(join(root, 'src/saved/saved-background.js'), 'utf8');
assert.match(bg, /MEMORY_MIRROR_KEY = 'lookon_memory_list_mirror'/);
assert.match(bg, /function scheduleMemoryMirror/);
assert.match(bg, /async function writeMemoryMirror/);
assert.match(bg, /async function touchMemoryChanged/);
// Clear-all must flush an empty mirror immediately (no debounced stale ChatGPT list).
assert.match(bg, /saved:memoryClearAll[\s\S]*?await writeMemoryMirror\(\)/);

assert.match(i18n, /'panelUpdating'/);
assert.match(i18n, /'panelUpdated'/);

console.log('saved panel cache-first open: markers passed');
