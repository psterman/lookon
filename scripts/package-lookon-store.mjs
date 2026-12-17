#!/usr/bin/env node
/**
 * Build a Chrome / Edge Web Store zip from this extension root.
 *
 * - Strips localhost / 127.0.0.1 host_permissions (dev-only DSH)
 * - Excludes tests, docs, fixtures, node_modules, .git, artifacts, *.md
 * - Keeps LICENSE + NOTICE in the zip (Apache-2.0 redistribution)
 * - --edge writes artifacts/lookon-edge-store/lookon-edge-<version>.zip
 * - default writes artifacts/lookon-chrome-store/lookon-<version>.zip
 * - Zip entries always use '/' (never PowerShell Compress-Archive '\\'),
 *   so Edge/Chrome store pipelines do not treat the package as corrupted.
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
import { deflateRawSync } from 'node:zlib';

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

/** CRC-32 (ISO 3309) for ZIP local/central headers. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n >>> 0, 0);
  return b;
}

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0, 0);
  return b;
}

/**
 * Write a store-safe zip: entry names use forward slashes only (ZIP APPNOTE 4.4.17).
 * Avoids PowerShell Compress-Archive, which emits '\\' and breaks Edge Add-ons install.
 */
function writeZip(absFiles, baseDir, zipPath) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const abs of absFiles) {
    const name = relative(baseDir, abs).split(/[/\\]/).join('/');
    if (!name || name.startsWith('..')) {
      throw new Error(`zip entry escapes base: ${abs}`);
    }
    const nameBuf = Buffer.from(name, 'utf8');
    const data = readFileSync(abs);
    const crc = crc32(data);
    const compressed = deflateRawSync(data);
    const useStore = compressed.length >= data.length;
    const payload = useStore ? data : compressed;
    const method = useStore ? 0 : 8;

    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(method),
      u16(0),
      u16(0),
      u32(crc),
      u32(payload.length),
      u32(data.length),
      u16(nameBuf.length),
      u16(0),
      nameBuf,
      payload,
    ]);
    chunks.push(local);

    const cen = Buffer.concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(method),
      u16(0),
      u16(0),
      u32(crc),
      u32(payload.length),
      u32(data.length),
      u16(nameBuf.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      nameBuf,
    ]);
    central.push(cen);
    offset += local.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(absFiles.length),
    u16(absFiles.length),
    u32(centralBuf.length),
    u32(offset),
    u16(0),
  ]);
  writeFileSync(zipPath, Buffer.concat([...chunks, centralBuf, end]));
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
const packedFiles = walk(outDir);
writeZip(packedFiles, outDir, zipPath);

console.log(`wrote ${zipPath} (${packedFiles.length} entries, / separators)`);
console.log(`default_locale=${packedManifest.default_locale} version=${version} edge=${edge}`);
console.log('__MSG_ placeholders preserved via _locales + manifest name/description');
