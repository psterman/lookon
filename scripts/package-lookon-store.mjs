#!/usr/bin/env node
/**
 * Build a Chrome / Edge Web Store zip from this extension root.
 *
 * - Strips localhost / 127.0.0.1 host_permissions (dev-only DSH)
 * - Excludes tests, docs, fixtures, node_modules, .git, artifacts, *.md
 * - Keeps LICENSE + NOTICE in the zip (Apache-2.0 redistribution)
 * - --edge writes artifacts/lookon-edge-store/lookon-edge-<version>.zip
 * - default writes artifacts/lookon-chrome-store/lookon-<version>.zip
 *
 * Usage:
 *   node scripts/package-lookon-store.mjs
 *   node scripts/package-lookon-store.mjs --edge
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const edge = process.argv.includes('--edge');

const SKIP_DIR = new Set([
  '.git',
  '.codegraph',
  '.tmp-opencc',
  'node_modules',
  'artifacts',
  'docs',
  'fixtures',
  'scripts',
  'tests',
  'terminals',
]);
/** Only skip at package root — do not match nested dirs like src/video/. */
const SKIP_ROOT_DIR = new Set(['video']);
const SKIP_FILE_RE =
  /^(test-.*\.mjs|\.gitignore|\.DS_Store|Thumbs\.db|.*\.md|package-lock\.json|.*\.db(-wal|-shm)?|ai-plugin-banner\.png|.*\.(7z|zip|rar|gz|tgz|bz2))$/i;
const LOCALHOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i;
/** Store review: keep optional hosts to HTTPS + portal only. */
const STORE_DROP_OPTIONAL = new Set(['http://*/*', '<all_urls>']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    // Store zip: skip all dotfiles/dotdirs except chrome.i18n `_locales`.
    if (name.startsWith('.') && name !== '_locales') continue;
    if (SKIP_DIR.has(name)) continue;
    if (dir === root && SKIP_ROOT_DIR.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (!SKIP_FILE_RE.test(name)) out.push(p);
  }
  return out;
}

function stripStoreHosts(manifest) {
  const filterHosts = (list) =>
    (Array.isArray(list) ? list : []).filter((h) => !LOCALHOST_RE.test(String(h || '')));
  const filterOptional = (list) =>
    filterHosts(list).filter((h) => !STORE_DROP_OPTIONAL.has(String(h || '')));
  return {
    ...manifest,
    host_permissions: filterHosts(manifest.host_permissions),
    optional_host_permissions: filterOptional(manifest.optional_host_permissions),
  };
}

const manifestPath = join(root, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (!manifest.default_locale) {
  console.error('manifest missing default_locale (required for store / __MSG_)');
  process.exit(1);
}
if (!existsSync(join(root, '_locales'))) {
  console.error('missing _locales/');
  process.exit(1);
}

const version = String(manifest.version || '0.0.0');
const outDir = join(
  root,
  'artifacts',
  edge ? 'lookon-edge-store' : 'lookon-chrome-store',
  `lookon-pack-${version}`,
);
const zipName = edge ? `lookon-edge-${version}.zip` : `lookon-${version}.zip`;
const zipPath = join(dirname(outDir), zipName);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const files = walk(root);
for (const abs of files) {
  const rel = relative(root, abs);
  const dest = join(outDir, rel);
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(abs, dest);
}

const packedManifest = stripStoreHosts(
  JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8')),
);
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(packedManifest, null, 2) + '\n');

const strippedHosts =
  (manifest.host_permissions || []).length - (packedManifest.host_permissions || []).length;
const strippedOpt =
  (manifest.optional_host_permissions || []).length -
  (packedManifest.optional_host_permissions || []).length;
console.log(
  `packed ${files.length} files → ${outDir}` +
    (strippedHosts || strippedOpt
      ? ` (stripped host=${strippedHosts} optional=${strippedOpt})`
      : ''),
);

rmSync(zipPath, { force: true });
const zip = spawnSync(
  'powershell',
  [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${outDir}\\*' -DestinationPath '${zipPath}' -Force`,
  ],
  { encoding: 'utf8' },
);
if (zip.status !== 0) {
  console.error(zip.stderr || zip.stdout || 'zip failed');
  process.exit(zip.status || 1);
}

console.log(`wrote ${zipPath}`);
console.log(`default_locale=${packedManifest.default_locale} version=${version} edge=${edge}`);
console.log('__MSG_ placeholders preserved via _locales + manifest name/description');
