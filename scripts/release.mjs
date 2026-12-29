#!/usr/bin/env node
/**
 * One-shot Lookon release helper.
 *
 * Bumps manifest version, syncs README / store / announce / CHANGELOG,
 * packs Chrome + Edge zips, writes GitHub release notes, optionally
 * creates the gh release.
 *
 * Usage:
 *   node scripts/release.mjs patch
 *   node scripts/release.mjs 0.11.43
 *   node scripts/release.mjs patch --dry-run
 *   node scripts/release.mjs patch --no-gh
 *   node scripts/release.mjs patch --notes-file path.md
 *   node scripts/release.mjs patch --notes "• fix A`n• fix B"
 *
 * Env:
 *   LOOKON_RELEASE_NOTES  — notes body (bullets), overrides --notes if set
 */
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const noGh = args.includes('--no-gh');
const notesFileIdx = args.indexOf('--notes-file');
const notesIdx = args.indexOf('--notes');
const skipVals = new Set();
if (notesFileIdx >= 0 && args[notesFileIdx + 1]) skipVals.add(args[notesFileIdx + 1]);
if (notesIdx >= 0 && args[notesIdx + 1]) skipVals.add(args[notesIdx + 1]);
const bumpArg = args.find((a, i) => {
  if (a.startsWith('-')) return false;
  if (skipVals.has(a) && (args[i - 1] === '--notes-file' || args[i - 1] === '--notes')) return false;
  return true;
});

function die(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

function read(rel) {
  return readFileSync(join(root, rel), 'utf8');
}

function write(rel, text) {
  const abs = join(root, rel);
  if (dryRun) {
    console.log(`[dry-run] write ${rel} (${text.length} chars)`);
    return;
  }
  writeFileSync(abs, text);
}

function run(cmd, cmdArgs, opts = {}) {
  console.log(`$ ${cmd} ${cmdArgs.join(' ')}`);
  if (dryRun && !opts.allowDry) {
    return { status: 0, stdout: '', stderr: '' };
  }
  const r = spawnSync(cmd, cmdArgs, {
    cwd: root,
    encoding: 'utf8',
    shell: opts.shell ?? false,
    ...opts,
  });
  if (r.status !== 0 && !opts.okFail) {
    die(r.stderr || r.stdout || `${cmd} failed (${r.status})`);
  }
  return r;
}

function parseVer(s) {
  const m = String(s || '')
    .trim()
    .match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], raw: `${m[1]}.${m[2]}.${m[3]}` };
}

function bumpVer(cur, how) {
  if (/^\d+\.\d+\.\d+$/.test(how)) return how;
  const v = parseVer(cur);
  if (!v) die(`bad current version: ${cur}`);
  if (how === 'major') return `${v.major + 1}.0.0`;
  if (how === 'minor') return `${v.major}.${v.minor + 1}.0`;
  if (how === 'patch' || !how) return `${v.major}.${v.minor}.${v.patch + 1}`;
  die(`unknown bump: ${how} (use patch|minor|major|X.Y.Z)`);
}

function today() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function replaceAllExact(hay, from, to) {
  if (!from || from === to) return hay;
  return hay.split(from).join(to);
}

/** Swap previous→next only in version-looking contexts (backticks, bold, zip names). */
function syncVersionLiterals(text, from, to) {
  let out = text;
  const patterns = [
    [`\`${from}\``, `\`${to}\``],
    [`**${from}**`, `**${to}**`],
    [`lookon-${from}.zip`, `lookon-${to}.zip`],
    [`lookon-edge-${from}.zip`, `lookon-edge-${to}.zip`],
    [`v${from}`, `v${to}`],
    [`过目 ${from}`, `过目 ${to}`],
    [`Lookon v${from}`, `Lookon v${to}`],
    [`上传 **${from}**`, `上传 **${to}**`],
    [`= ${from}`, `= ${to}`],
    [`（${from}`, `（${to}`],
    [` ${from} `, ` ${to} `],
    [` ${from}）`, ` ${to}）`],
    [` ${from}\n`, ` ${to}\n`],
    [`\n${from}\n`, `\n${to}\n`],
    [`→ ${from}`, `→ ${to}`],
    [`→ 0.`, `→ 0.`], // no-op anchor
  ];
  for (const [a, b] of patterns) {
    if (a.includes('no-op')) continue;
    out = replaceAllExact(out, a, b);
  }
  // Bare line-start store block headers: "0.11.42\n• …"
  out = out.replace(new RegExp(`(^|\\n)${escapeRe(from)}(\\n)`, 'g'), `$1${to}$2`);
  return out;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function listReadmes() {
  return readdirSync(root).filter((n) => /^README(\.[a-zA-Z-]+)?\.md$/.test(n));
}

function defaultNotes(version, prev) {
  // Prefer env / flags; else a short placeholder the human edits.
  const env = process.env.LOOKON_RELEASE_NOTES;
  if (env && env.trim()) return env.trim();
  if (notesFileIdx >= 0) {
    const p = args[notesFileIdx + 1];
    if (!p) die('--notes-file needs a path');
    return readFileSync(p, 'utf8').trim();
  }
  if (notesIdx >= 0) {
    const n = args[notesIdx + 1];
    if (!n) die('--notes needs text');
    return n.replace(/\\n/g, '\n').trim();
  }
  return [
    `• （填写 ${version} 更新要点；相对 ${prev}）`,
    '• 详见 CHANGELOG.md',
  ].join('\n');
}

function bulletsToChangelog(notes) {
  return notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
    .filter(Boolean)
    .map((l) => `- ${l}`)
    .join('\n');
}

function bulletsToAnnounceBody(notes) {
  const lines = notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
    .filter(Boolean);
  const head = lines.slice(0, 2).join('；');
  return `${head}。商店可热更；解压安装请下最新 ZIP。`.slice(0, 280);
}

function bulletsToHighlight(notes) {
  const first = notes
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
    .filter(Boolean)[0];
  return first ? `本版：${first.slice(0, 80)}` : '';
}

function prependStoreBlock(listing, version, notesZh, notesEn) {
  const marker = '```\n';
  const i = listing.indexOf('## 功能更新清单');
  if (i < 0) return listing;
  const blockStart = listing.indexOf(marker, i);
  if (blockStart < 0) return listing;
  const insertAt = blockStart + marker.length;
  const zh = `${version}\n${notesZh}\n\n`;
  let out = listing.slice(0, insertAt) + zh + listing.slice(insertAt);

  const enMarker = '英文（可选';
  const ei = out.indexOf(enMarker);
  if (ei >= 0 && notesEn) {
    const eBlock = out.indexOf(marker, ei);
    if (eBlock >= 0) {
      const eAt = eBlock + marker.length;
      out = out.slice(0, eAt) + `${version}\n${notesEn}\n\n` + out.slice(eAt);
    }
  }
  return out;
}

/** Join first N note bullets for README “recent updates” rows (no hard 120-char cut). */
function readmeHighlightFromNotes(notes, joinWith = '；', maxBullets = 2) {
  return String(notes || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
    .filter(Boolean)
    .slice(0, maxBullets)
    .join(joinWith);
}

/**
 * Rewrite the “recent updates” block so version bumps cannot leave stale feature
 * copy under a new version number (syncVersionLiterals alone used to do that).
 */
function updateReadmeRecent(md, version, prev, highlight, lang = 'zh') {
  if (lang === 'zh') {
    const re =
      /### 近期更新（[^）]+）\r?\n\r?\n\|[^\n]+\r?\n\|[^\n]+\r?\n\| \*\*[^\n]+\r?\n\| \*\*[^\n]+\r?\n/;
    const table = [
      `### 近期更新（${prev} → ${version}）`,
      '',
      '| 版本 | 要点 |',
      '|---|---|',
      `| **${version}** | ${highlight} |`,
      `| **${prev}** | （见 CHANGELOG） |`,
      '',
    ].join('\n');
    if (re.test(md)) return md.replace(re, table);
    return md.replace(/### 近期更新（[^）]+）/, `### 近期更新（${prev} → ${version}）`);
  }
  if (lang === 'en') {
    const re =
      /### Recent updates \([^)]+\)\r?\n\r?\n\|[^\n]+\r?\n\|[^\n]+\r?\n\| \*\*[^\n]+\r?\n\| \*\*[^\n]+\r?\n/;
    const table = [
      `### Recent updates (${prev} → ${version})`,
      '',
      '| Version | Highlights |',
      '|---|---|',
      `| **${version}** | ${highlight} |`,
      `| **${prev}** | (see CHANGELOG) |`,
      '',
    ].join('\n');
    if (re.test(md)) return md.replace(re, table);
    return md.replace(/### Recent updates \([^)]+\)/, `### Recent updates (${prev} → ${version})`);
  }

  /** Localized README.* use a two-bullet list under a language-specific heading. */
  const bulletSpecs = {
    'zh-TW': {
      headingRe: /### 近期更新（[^）]+）\r?\n\r?\n(?:- \*\*[^\n]+\r?\n)+/,
      heading: `### 近期更新（${prev} → ${version}）`,
      bullet: (v, text) => `- **${v}**：${text}`,
      prevNote: '（見 CHANGELOG）',
    },
    ja: {
      headingRe: /### 最近の更新（[^）]+）\r?\n\r?\n(?:- \*\*[^\n]+\r?\n)+/,
      heading: `### 最近の更新（${prev} → ${version}）`,
      bullet: (v, text) => `- **${v}**：${text}`,
      prevNote: '（CHANGELOG を参照）',
    },
    ko: {
      headingRe: /### 최근 업데이트（[^）]+）\r?\n\r?\n(?:- \*\*[^\n]+\r?\n)+/,
      heading: `### 최근 업데이트（${prev} → ${version}）`,
      bullet: (v, text) => `- **${v}**: ${text}`,
      prevNote: '(CHANGELOG 참고)',
    },
    es: {
      headingRe: /### Novedades recientes \([^)]+\)\r?\n\r?\n(?:- \*\*[^\n]+\r?\n)+/,
      heading: `### Novedades recientes (${prev} → ${version})`,
      bullet: (v, text) => `- **${v}**: ${text}`,
      prevNote: '(ver CHANGELOG)',
    },
    ru: {
      headingRe: /### Недавние обновления \([^)]+\)\r?\n\r?\n(?:- \*\*[^\n]+\r?\n)+/,
      heading: `### Недавние обновления (${prev} → ${version})`,
      bullet: (v, text) => `- **${v}**: ${text}`,
      prevNote: '(см. CHANGELOG)',
    },
  };
  const spec = bulletSpecs[lang];
  if (!spec) return md;
  const block = [spec.heading, '', spec.bullet(version, highlight), spec.bullet(prev, spec.prevNote), ''].join(
    '\n',
  );
  if (spec.headingRe.test(md)) return md.replace(spec.headingRe, block);
  return md;
}

const README_RECENT_LANG = {
  'README.md': 'zh',
  'README.en.md': 'en',
  'README.zh-TW.md': 'zh-TW',
  'README.ja.md': 'ja',
  'README.ko.md': 'ko',
  'README.es.md': 'es',
  'README.ru.md': 'ru',
};

// --- main ---
if (!bumpArg) {
  die(`Usage: node scripts/release.mjs <patch|minor|major|X.Y.Z> [--notes "…"] [--notes-file f] [--dry-run] [--no-gh]`);
}

const manifestPath = 'manifest.json';
const manifest = JSON.parse(read(manifestPath));
const prev = String(manifest.version || '');
const version = bumpVer(prev, bumpArg);
const tag = `v${version}`;

if (parseVer(prev) && parseVer(version)) {
  const a = parseVer(prev);
  const b = parseVer(version);
  const cmp =
    b.major - a.major || b.minor - a.minor || b.patch - a.patch;
  if (cmp <= 0 && bumpArg !== prev) {
    die(`new version ${version} must be greater than ${prev}`);
  }
}

const notesZh =
  defaultNotes(version, prev) ||
  die('empty notes');

// Optional English store bullets via LOOKON_RELEASE_NOTES_EN
const notesEn = (process.env.LOOKON_RELEASE_NOTES_EN || '').trim();

const highlightLine = notesZh
  .split(/\r?\n/)
  .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
  .filter(Boolean)
  .slice(0, 2)
  .join('；')
  .slice(0, 120);

// Full (untruncated) copy for README recent-update rows.
const readmeHighlightZh = readmeHighlightFromNotes(notesZh, '；', 2);
const readmeHighlightEn = notesEn
  ? readmeHighlightFromNotes(notesEn, '; ', 2)
  : readmeHighlightZh;

console.log(`Release ${prev} → ${version}${dryRun ? ' (dry-run)' : ''}`);

// 1) manifest
manifest.version = version;
write(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

// 2) CHANGELOG prepend
{
  let cl = read('CHANGELOG.md');
  const section = [
    `## [${version}] — ${today()}`,
    '',
    '### 修复 / 增强',
    '',
    bulletsToChangelog(notesZh),
    '',
    '### 维护',
    '',
    `- 版本 \`${version}\`（Chrome / Edge 商店包）`,
    `- 发布脚本：\`node scripts/release.mjs\``,
    '',
  ].join('\n');
  if (cl.includes(`## [${version}]`)) {
    console.warn(`CHANGELOG already has [${version}] — leaving section as-is`);
  } else {
    cl = cl.replace(/(格式大致遵循[^\n]*\n\n)/, `$1${section}`);
    write('CHANGELOG.md', cl);
  }
}

// 3) announce JSON
{
  let prevLocales = null;
  try {
    const prevA = JSON.parse(read('docs/lookon-announce.json'));
    if (prevA?.locales && typeof prevA.locales === 'object') prevLocales = prevA.locales;
  } catch {
    /* ignore */
  }
  const announce = {
    latest: version,
    title: `过目 ${version}`,
    body: bulletsToAnnounceBody(notesZh),
    highlight: bulletsToHighlight(notesZh),
    ctaUrl:
      'https://chromewebstore.google.com/detail/%E8%BF%87%E7%9B%AE/pinbbhdoegcoacbkhghjnfdfjipkhbfh',
    releaseUrl: 'https://github.com/psterman/lookon/releases/latest',
    badge: '',
  };
  // Keep per-locale copy; bump embedded version strings. Optional EN notes via env.
  if (prevLocales) {
    const locales = {};
    for (const [lang, row] of Object.entries(prevLocales)) {
      const next = { ...(row && typeof row === 'object' ? row : {}) };
      if (typeof next.title === 'string') {
        next.title = replaceAllExact(next.title, prev, version).replace(
          /\d+\.\d+\.\d+/,
          version,
        );
      }
      if (lang === 'en' && notesEn) {
        next.body = bulletsToAnnounceBody(notesEn);
        next.highlight = bulletsToHighlight(notesEn);
      } else {
        if (typeof next.body === 'string') next.body = replaceAllExact(next.body, prev, version);
        if (typeof next.highlight === 'string') {
          next.highlight = replaceAllExact(next.highlight, prev, version);
        }
      }
      locales[lang] = next;
    }
    announce.locales = locales;
  }
  const announceJson = JSON.stringify(announce, null, 2) + '\n';
  write('docs/lookon-announce.json', announceJson);
  // Bundled into the extension so Settings “本版” stays current when the site JSON lags.
  write('src/shared/lookon-announce.bundled.json', announceJson);
}

// 3b) Website / docs update list (specs per release) — keep history, newest first.
{
  const updatesPath = 'docs/lookon-updates.json';
  let updates = { product: 'lookon', title: { zh: '过目更新列表', en: 'Lookon updates' }, updatedAt: today(), releases: [] };
  try {
    updates = JSON.parse(read(updatesPath));
  } catch {
    /* start fresh */
  }
  if (!Array.isArray(updates.releases)) updates.releases = [];
  if (!updates.releases.some((r) => String(r?.version) === version)) {
    const specs = notesZh
      .split(/\r?\n/)
      .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
      .filter(Boolean)
      .map((line, i) => ({
        id: `spec-${i + 1}`,
        zh: line,
        en: (notesEn
          .split(/\r?\n/)
          .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
          .filter(Boolean)[i]) || line,
      }));
    const entry = {
      version,
      date: today(),
      releaseUrl: `https://github.com/psterman/lookon/releases/tag/v${version}`,
      title: {
        zh: highlightLine.slice(0, 48) || `过目 ${version}`,
        en: (notesEn.split(/\r?\n/).map((l) => l.replace(/^[•\-\*]\s*/, '').trim()).filter(Boolean)[0] || highlightLine).slice(0, 72),
      },
      summary: {
        zh: bulletsToAnnounceBody(notesZh).replace(/。商店可热更.*$/, '。'),
        en: notesEn
          ? notesEn
              .split(/\r?\n/)
              .map((l) => l.replace(/^[•\-\*]\s*/, '').trim())
              .filter(Boolean)
              .slice(0, 2)
              .join('; ')
          : highlightLine,
      },
      specs,
    };
    updates.releases = [entry, ...updates.releases];
  }
  updates.updatedAt = today();
  updates.product = 'lookon';
  updates.sourceChangelog = 'https://github.com/psterman/lookon/blob/main/CHANGELOG.md';
  write(updatesPath, JSON.stringify(updates, null, 2) + '\n');
}

// 4) Prepend store / edge update bullets BEFORE rewriting version literals,
//    so the previous block keeps its old version number.
{
  let store = read('STORE_LISTING.md');
  if (!store.includes(`\n${version}\n•`) && !store.includes(`\n${version}\n`)) {
    store = prependStoreBlock(store, version, notesZh, notesEn);
    write('STORE_LISTING.md', store);
  }
  let edge = read('EDGE_STORE_LISTING.md');
  const edgeMarker = '```\n';
  const edgeSec = edge.indexOf('## 功能更新清单');
  if (edgeSec >= 0) {
    const b = edge.indexOf(edgeMarker, edgeSec);
    if (b >= 0 && !edge.slice(b, b + 120).includes(`${version}\n`)) {
      edge =
        edge.slice(0, b + edgeMarker.length) +
        `${version}\n${notesZh}\n\n` +
        edge.slice(b + edgeMarker.length);
      write('EDGE_STORE_LISTING.md', edge);
    }
  }
}

// 5) READMEs + store docs — sync version in headers / tables / zip names only.
//    Skip fenced「功能更新清单」bodies (already prepended with correct versions).
const syncFiles = [
  ...listReadmes(),
  'STORE_LISTING.md',
  'EDGE_STORE_LISTING.md',
  'CHROME_PRIVACY_DASHBOARD.md',
].filter((f) => existsSync(join(root, f)));

function syncOutsideFences(text, from, to) {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts
    .map((part, i) => {
      // Odd indexes are fenced blocks — only rewrite zip filenames there.
      if (i % 2 === 1) {
        return replaceAllExact(
          replaceAllExact(part, `lookon-${from}.zip`, `lookon-${to}.zip`),
          `lookon-edge-${from}.zip`,
          `lookon-edge-${to}.zip`,
        );
      }
      return syncVersionLiterals(part, from, to);
    })
    .join('');
}

for (const f of syncFiles) {
  let text = read(f);
  text = syncOutsideFences(text, prev, version);
  const recentLang = README_RECENT_LANG[f];
  if (recentLang) {
    // Prefer EN notes for en / ja / ko / es / ru; zh + zh-TW keep Chinese notes.
    // Set LOOKON_RELEASE_NOTES_EN so non-zh READMEs are not left with Chinese copy.
    const hl =
      recentLang === 'zh' || recentLang === 'zh-TW' ? readmeHighlightZh : readmeHighlightEn;
    text = updateReadmeRecent(text, version, prev, hl, recentLang);
  }
  write(f, text);
}

// 6) Pack zips
run(process.execPath, [join(root, 'scripts/package-lookon-store.mjs')]);
run(process.execPath, [join(root, 'scripts/package-lookon-store.mjs'), '--edge']);

const chromeZip = join(root, 'artifacts', 'lookon-chrome-store', `lookon-${version}.zip`);
const edgeZip = join(root, 'artifacts', 'lookon-edge-store', `lookon-edge-${version}.zip`);

// 7) Release notes file for gh
const ghBody = [
  `## Lookon v${version}`,
  '',
  '### 本轮更新',
  '',
  ...notesZh
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith('-') || l.startsWith('•') ? `- ${l.replace(/^[•\-]\s*/, '')}` : `- ${l}`)),
  '',
  '完整记录见 CHANGELOG.md。',
  '',
  '### 安装',
  '',
  `1. 下载下方 \`lookon-${version}.zip\` 并解压`,
  '2. 打开 `chrome://extensions`，开启开发者模式',
  '3. 「加载已解压的扩展程序」→ 选解压后的文件夹',
  '',
].join('\n');

const notesOut = join(root, 'artifacts', `lookon-release-notes-${version}.md`);
if (!dryRun) {
  writeFileSync(notesOut, ghBody);
} else {
  console.log('[dry-run] release notes:\n' + ghBody);
}

console.log(`chrome zip: ${chromeZip}`);
console.log(`edge zip:   ${edgeZip}`);
console.log(`notes:      ${notesOut}`);
console.log(`announce:   docs/lookon-announce.json → deploy to www.onetone.app/lookon-announce.json`);

if (!noGh) {
  if (!existsSync(chromeZip) && !dryRun) die(`missing ${chromeZip}`);
  run(
    'gh',
    [
      'release',
      'create',
      tag,
      chromeZip,
      edgeZip,
      '--title',
      `Lookon v${version}`,
      '--notes-file',
      notesOut,
    ],
    { okFail: false },
  );
  console.log(`GitHub release: https://github.com/psterman/lookon/releases/tag/${tag}`);
} else {
  console.log('Skipped gh release (--no-gh). When ready:');
  console.log(
    `  gh release create ${tag} "${chromeZip}" "${edgeZip}" --title "Lookon v${version}" --notes-file "${notesOut}"`,
  );
}

console.log('\nNext (manual):');
console.log('  1. Commit + push (manifest, CHANGELOG, READMEs, store docs, announce)');
console.log('  2. Upload Chrome zip to Chrome Web Store; Edge zip to Partner Center');
console.log('  3. Publish docs/lookon-announce.json + docs/lookon-updates.json to www.onetone.app');
console.log('     (lookon-updates.html reads lookon-updates.json — specs per release)');
console.log('  4. Paste STORE_LISTING「功能更新清单」into store dashboards');
