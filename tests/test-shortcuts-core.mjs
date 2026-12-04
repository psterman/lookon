import assert from 'node:assert/strict';
import {
  COMMAND_FALLBACK,
  formatShortcut,
  commandsByName,
  paintCommandList,
} from '../src/ui/shortcuts-core.js';

assert.ok(COMMAND_FALLBACK.open_side_panel.nameKey === 'cmdOpenSide');
assert.equal(formatShortcut('Alt+K'), 'Alt + K');
assert.equal(formatShortcut(''), '');

const map = commandsByName([
  { name: 'open_side_panel', shortcut: 'Alt+K', description: 'open' },
  { name: 'other', shortcut: 'X' },
]);
assert.equal(map.open_side_panel.shortcut, 'Alt+K');
assert.equal(map.other.shortcut, 'X');

if (typeof document !== 'undefined' && document.createElement) {
  const host = document.createElement('div');
  paintCommandList(host, map, {
    t: (k, vars) => (k === 'cmdSuggested' ? `Suggested ${vars.k}` : k),
  });
  assert.ok(host.querySelector('.cmd-name'));
}

console.log('lookon shortcuts-core: ok');
