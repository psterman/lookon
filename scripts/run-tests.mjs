#!/usr/bin/env node
/**
 * Run Node single-file tests under tests/.
 *
 *   node scripts/run-tests.mjs
 *   node scripts/run-tests.mjs saved i18n
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const testsDir = join(root, 'tests');
const filters = process.argv.slice(2).map((s) => String(s || '').toLowerCase()).filter(Boolean);

// Prefer Playwright installed under .tools (same pattern as linkedom).
if (!process.env.LOOKON_PLAYWRIGHT_MODULE) {
  for (const name of ['index.mjs', 'index.js']) {
    const p = join(root, '.tools', 'node_modules', 'playwright', name);
    if (existsSync(p)) {
      process.env.LOOKON_PLAYWRIGHT_MODULE = p;
      break;
    }
  }
}

const files = readdirSync(testsDir)
  .filter((f) => f.startsWith('test-') && f.endsWith('.mjs'))
  .filter((f) => !filters.length || filters.some((q) => f.toLowerCase().includes(q)))
  .sort();

if (!files.length) {
  console.error('no tests matched', filters.length ? filters : '(all)');
  process.exit(1);
}

let failed = 0;
for (const f of files) {
  const rel = join('tests', f);
  const r = spawnSync(process.execPath, [join(testsDir, f)], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  });
  const out = `${r.stdout || ''}${r.stderr || ''}`.trim();
  if (r.status === 0) {
    console.log(`ok  ${rel}${out ? ` — ${out.split(/\r?\n/).pop()}` : ''}`);
  } else {
    failed += 1;
    console.error(`FAIL ${rel} (exit ${r.status ?? 'null'})`);
    if (out) console.error(out);
  }
}

console.log(failed ? `\n${failed}/${files.length} failed` : `\n${files.length} passed`);
process.exit(failed ? 1 : 0);
