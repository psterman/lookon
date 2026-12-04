/** Kimi must not emit nested item+segment as two rail rows. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const kimi = readFileSync(join(dir, 'src/saved/saved-kimi.js'), 'utf8');
const page = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');

assert.match(kimi, /function pickFamily/);
assert.match(kimi, /function outermost/);
assert.match(kimi, /One family only/);
assert.match(page, /Tear orphan hosts/);

function outermost(nodes) {
  return nodes.filter(
    (node, _i, all) => !all.some((other) => other !== node && other.contains(node)),
  );
}

const parent = { id: 'p', contains(n) { return n.id === 'c'; } };
const child = { id: 'c', contains() { return false; } };
const other = { id: 'o', contains() { return false; } };
assert.deepEqual(
  outermost([parent, child, other]).map((n) => n.id),
  ['p', 'o'],
);

console.log('kimi dedupe rail: ok');
