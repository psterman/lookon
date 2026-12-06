/** Guard: chrome.scripting inject/register paths must exist after the src/ move. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'artifacts' || name === '.codegraph') {
      continue;
    }
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) walk(abs, out);
    else if (/\.(js|mjs|html)$/.test(name)) out.push(abs);
  }
  return out;
}

const scanFiles = [
  join(root, 'background.js'),
  join(root, 'sidepanel.html'),
  join(root, 'popup.html'),
  join(root, 'shortcuts.html'),
  join(root, 'gemini-setup.html'),
  ...walk(join(root, 'src')),
];

const filesArrayRe = /(?:files|js)\s*:\s*\[([\s\S]*?)\]/g;
const strRe = /['"`]([^'"`]+)['"`]/g;
const missing = [];

for (const abs of scanFiles) {
  if (!existsSync(abs)) continue;
  const text = readFileSync(abs, 'utf8');
  const rel = relative(root, abs).replace(/\\/g, '/');
  filesArrayRe.lastIndex = 0;
  let m;
  while ((m = filesArrayRe.exec(text))) {
    const body = m[1];
    strRe.lastIndex = 0;
    let s;
    while ((s = strRe.exec(body))) {
      const p = String(s[1] || '').split('?')[0];
      if (!/\.(js|css|mjs)$/.test(p)) continue;
      // Extension-root relative: src/... or bare basename (legacy, should not remain).
      if (!(p.startsWith('src/') || !p.includes('/'))) continue;
      if (!existsSync(join(root, p))) missing.push(`${rel}: ${p}`);
    }
  }
}

// Explicit AI-catalog inject list (the regression that hid the right-rail directory).
const bg = readFileSync(join(root, 'src/saved/saved-background.js'), 'utf8');
assert.match(bg, /const FILES = \[[\s\S]*?'src\/saved\/saved-core\.js'/);
assert.match(bg, /'src\/saved\/saved-page\.js'/);
assert.doesNotMatch(bg, /const FILES = \[[\s\S]*?'saved-core\.js'/);

assert.deepEqual(missing, [], `missing inject paths:\n${missing.join('\n')}`);
console.log('inject-paths: ok');
