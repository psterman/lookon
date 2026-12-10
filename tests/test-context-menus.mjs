/** Guard: context menu rebuild must be serialized and await create callbacks. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bg = readFileSync(join(root, 'background.js'), 'utf8');

assert.match(bg, /contextMenusRebuild/);
assert.match(bg, /async function rebuildContextMenus/);
assert.match(bg, /function contextMenusCreate/);
assert.match(bg, /void chrome\.runtime\.lastError/);
assert.match(bg, /lookon_page_interpret/);
assert.match(bg, /lookon_sel_ask/);
// Old race: create() inside removeAll callback without awaiting create callbacks.
assert.doesNotMatch(
  bg,
  /chrome\.contextMenus\.removeAll\(\(\) => \{\s*try \{\s*chrome\.contextMenus\.create/,
);

console.log('test-context-menus: ok');
