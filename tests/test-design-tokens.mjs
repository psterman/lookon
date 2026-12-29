import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const tokens = read('../src/ui/design-tokens.css');

// Guomu green is the single accent; light/dark both define core tokens.
for (const name of ['--ink', '--muted', '--line', '--bg', '--surface', '--accent',
  '--accent-hover', '--accent-soft', '--ring', '--focus', '--danger', '--warn']) {
  assert.equal(tokens.split(`${name}:`).length - 1, 2, `${name} needs light+dark`);
}
assert.match(tokens, /--accent: #16a34a/);
for (const name of ['--motion-fast', '--motion-base', '--motion-slow', '--ease-out',
  '--space-1', '--text-base', '--forum-heat']) {
  assert.ok(tokens.includes(`${name}:`), `missing ${name}`);
}
assert.match(tokens, /prefers-reduced-motion/);

// AI sidepanel + popup consume the tokens instead of defining their own.
for (const rel of ['../sidepanel.html', '../popup.html']) {
  assert.match(read(rel), /design-tokens\.css/, `${rel} must link tokens`);
}
assert.doesNotMatch(read('../sidepanel.html'), /--accent: #16a34a/);

// Forum virtual directory: no off-theme purple/blue palettes, reduced motion on.
for (const rel of ['../src/forum-vdir/forum-vdir-rail.js',
  '../src/forum-vdir/forum-vdir-panel.js', '../src/forum-vdir/forum-vdir-page.js']) {
  const src = read(rel);
  assert.doesNotMatch(src, /#51456e|#d8d2e5|#007aff/i, `${rel} off-theme color`);
  assert.match(src, /prefers-reduced-motion/, `${rel} reduced motion`);
}
assert.doesNotMatch(read('../src/saved/saved-panel.css'), /#007aff/i);

console.log('test-design-tokens: ok');
