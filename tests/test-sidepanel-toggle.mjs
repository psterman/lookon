/**
 * Regression: toolbar icon could not reopen the side panel when a zombie
 * lookon_sidepanel port made toggle always take the close path.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bg = readFileSync(join(root, 'background.js'), 'utf8');
const sp = readFileSync(join(root, 'src/ui/sidepanel.js'), 'utf8');

/** Mirror of prune + toggle decision (size only; ignore stale count). */
function pruneDeadPorts(ports) {
  const alive = new Set();
  for (const port of ports) {
    try {
      port.postMessage({ type: 'lookon_port_probe' });
      alive.add(port);
    } catch {
      /* dead */
    }
  }
  return alive;
}

function toggleAction(ports, staleCount = 0) {
  const alive = pruneDeadPorts(ports);
  // Bug was: `size > 0 || staleCount > 0` → close forever with empty set.
  void staleCount;
  return alive.size > 0 ? 'close' : 'open';
}

function shouldReconnectSidePanelPort({ allowReconnect, visibilityState }) {
  if (!allowReconnect) return false;
  if (visibilityState === 'hidden') return false;
  return true;
}

function sidePanelOpenOptions(tab) {
  if (!tab) return null;
  const opts = {};
  if (tab.windowId != null) opts.windowId = tab.windowId;
  if (tab.id != null) opts.tabId = tab.id;
  if (opts.windowId == null && opts.tabId == null) return null;
  return opts;
}

// --- decision contract ---
const live = {
  postMessage() {},
};
const dead = {
  postMessage() {
    throw new Error('disconnected');
  },
};

assert.equal(toggleAction([]), 'open');
assert.equal(toggleAction([], 3), 'open', 'stale count alone must not force close');
assert.equal(toggleAction([dead], 1), 'open', 'dead ports prune to open');
assert.equal(toggleAction([live]), 'close');
assert.equal(toggleAction([live, dead]), 'close');

assert.equal(shouldReconnectSidePanelPort({ allowReconnect: true, visibilityState: 'visible' }), true);
assert.equal(shouldReconnectSidePanelPort({ allowReconnect: true, visibilityState: 'hidden' }), false);
assert.equal(shouldReconnectSidePanelPort({ allowReconnect: false, visibilityState: 'visible' }), false);

assert.deepEqual(sidePanelOpenOptions({ id: 9, windowId: 2 }), { windowId: 2, tabId: 9 });
assert.deepEqual(sidePanelOpenOptions({ id: 9 }), { tabId: 9 });
assert.equal(sidePanelOpenOptions(null), null);
assert.equal(sidePanelOpenOptions({}), null);

// --- source wiring (guards must stay in place) ---
assert.match(bg, /function pruneDeadSidePanelPorts/);
assert.match(bg, /lookon_port_probe/);
assert.match(bg, /Trust live ports only/);
assert.match(bg, /if \(sidePanelPorts\.size > 0\) return closeSidePanelForTab/);
assert.match(bg, /ghost-busts \(close\+open\) when ports are empty/);
assert.match(bg, /!sidePanelPorts\.size/);
assert.match(bg, /ensureSidePanelActionToggle/);
assert.match(bg, /openPanelOnActionClick:\s*false/);
assert.match(bg, /onStartup\.addListener[\s\S]*ensureSidePanelActionToggle/);
assert.doesNotMatch(
  bg,
  /if \(sidePanelPorts\.size > 0 \|\| sidePanelPortCount > 0\) return closeSidePanelForTab/,
  'must not reopen the stale-count close trap',
);
assert.doesNotMatch(
  bg,
  /function reopenSidePanelForTab/,
  'reopen folded into openSidePanelForTab',
);

assert.match(sp, /sidePanelAllowReconnect/);
assert.match(sp, /stopSidePanelPort/);
assert.match(sp, /pagehide/);
assert.match(sp, /visibilityState === 'hidden'/);
assert.match(sp, /lookon_port_probe/);
assert.match(sp, /Do NOT reconnect when the panel is hidden/);

assert.match(bg, /command === 'open_side_panel'/);
assert.match(bg, /chrome\.tabs\.query\(\{ active: true, currentWindow: true \}, \(tabs\) =>/);

console.log('test-sidepanel-toggle: ok');
