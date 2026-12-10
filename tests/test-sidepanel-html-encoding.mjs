/** Guard: sidepanel.html must stay UTF-8 Chinese (no U+FFFD), modules without ?v=. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'sidepanel.html'), 'utf8');

assert.equal((html.match(/\uFFFD/g) || []).length, 0, 'sidepanel.html must not contain U+FFFD');
assert.match(html, /<title>过目<\/title>/);
assert.match(html, /charset="utf-8"/);
assert.ok((html.match(/过目/g) || []).length >= 1);

const modules = [...html.matchAll(/<script\s+type="module"\s+src="([^"]+)"/g)].map((m) => m[1]);
assert.ok(modules.some((s) => s.includes('sidepanel.js')));
assert.ok(modules.some((s) => s.includes('saved-panel.js')));
for (const src of modules) {
  assert.doesNotMatch(
    src,
    /\?v=/,
    `ES module src must not use ?v= cache-buster (breaks Edge module graph): ${src}`,
  );
}

console.log('test-sidepanel-html-encoding: ok');
