/** node tests/test-sqlite-source-resolver.mjs */
import assert from 'node:assert/strict';
import {
  resolveSqliteSource,
  resolvePairConsistency,
  basenameOf,
  mainBasenameFromSidecar,
  pairSidecarsForMain,
  fingerprintKey,
  fingerprintValue,
  buildBundleFingerprint,
  fingerprintsMatch,
  pickPreferredMain,
  looksLikeMarvisDbName,
  filterFilesForSqliteProduct,
  pathPreferScore,
  filePathLabel,
} from '../src/saved/sqlite-source-resolver.js';

assert.equal(basenameOf('C:/x/state.vscdb'), 'state.vscdb');
assert.equal(mainBasenameFromSidecar('state.vscdb-wal'), 'state.vscdb');
assert.equal(mainBasenameFromSidecar('data.db-shm'), 'data.db');

assert.equal(looksLikeMarvisDbName('data.db'), true);
assert.equal(looksLikeMarvisDbName('data.db-wal'), false);

// Cursor: pair main+wal+shm; ignore unrelated .db
const cursor = resolveSqliteSource({
  product: 'cursor',
  files: [
    { name: 'other.db', size: 999 },
    { name: 'state.vscdb', size: 100, lastModified: 1 },
    { name: 'state.vscdb-wal', size: 20, lastModified: 1 },
    { name: 'state.vscdb-shm', size: 1, lastModified: 1 },
  ],
});
assert.equal(cursor.error, null);
assert.equal(cursor.mainFile.name, 'state.vscdb');
assert.equal(cursor.walFile.name, 'state.vscdb-wal');
assert.equal(cursor.shmFile.name, 'state.vscdb-shm');
assert.equal(cursor.consistency, 'paired');
assert.ok(cursor.fingerprint[fingerprintKey({ product: 'cursor', role: 'main', basename: 'state.vscdb' })]);

// Cursor main-only
const cursorMain = resolveSqliteSource({
  product: 'cursor',
  files: [{ name: 'state.vscdb', size: 10, lastModified: 2 }],
});
assert.equal(cursorMain.consistency, 'main-only');
assert.equal(cursorMain.walFile, null);

// User picked WAL only → main_missing_for_sidecar
const walOnly = resolveSqliteSource({
  product: 'cursor',
  files: [{ name: 'state.vscdb-wal', size: 5 }],
});
assert.equal(walOnly.error, 'main_missing_for_sidecar');
assert.equal(walOnly.hintMainBase, 'state.vscdb');

// Marvis prefers data.db — WAL without SHM is not resolve-time `paired`
const marvis = resolveSqliteSource({
  product: 'marvis',
  files: [
    { name: 'other.db', size: 500 },
    { name: 'data.db', size: 100 },
    { name: 'data.db-wal', size: 10 },
  ],
});
assert.equal(marvis.mainFile.name, 'data.db');
assert.equal(marvis.walFile.name, 'data.db-wal');
assert.equal(marvis.shmFile, null);
assert.equal(marvis.consistency, 'main-only');
assert.equal(resolvePairConsistency(marvis.walFile, marvis.shmFile), 'main-only');

// OpenCode product filter ignores unrelated .db
const oc = resolveSqliteSource({
  product: 'opencode',
  files: [
    { name: 'data.db', size: 999 },
    { name: 'opencode.db', size: 50 },
    { name: 'opencode.db-wal', size: 5 },
  ],
});
assert.equal(oc.mainFile.name, 'opencode.db');
assert.equal(oc.walFile.name, 'opencode.db-wal');
assert.equal(oc.consistency, 'main-only'); // WAL present, SHM missing

// Orca journal product
const orca = resolveSqliteSource({
  product: 'orca',
  files: [
    { name: 'opencode.db', size: 999 },
    { name: 'agent-session-journal.db', size: 80, lastModified: 3 },
    { name: 'agent-session-journal.db-wal', size: 8, lastModified: 3 },
    { name: 'agent-session-journal.db-shm', size: 1, lastModified: 3 },
  ],
});
assert.equal(orca.error, null);
assert.equal(orca.mainFile.name, 'agent-session-journal.db');
assert.equal(orca.walFile.name, 'agent-session-journal.db-wal');
assert.equal(orca.shmFile.name, 'agent-session-journal.db-shm');
assert.equal(orca.consistency, 'paired');

// WAL must match main basename — mismatched wal ignored for pairing
const mismatched = resolveSqliteSource({
  product: 'marvis',
  files: [
    { name: 'data.db', size: 10 },
    { name: 'other.db-wal', size: 20 },
  ],
});
assert.equal(mismatched.consistency, 'main-only');
assert.equal(mismatched.walFile, null);

// Boundary: WAL present, SHM missing → walFile kept for open-layer try; not paired
const walNoShm = resolveSqliteSource({
  product: 'cursor',
  files: [
    { name: 'state.vscdb', size: 100, lastModified: 1 },
    { name: 'state.vscdb-wal', size: 20, lastModified: 1 },
  ],
});
assert.equal(walNoShm.error, null);
assert.equal(walNoShm.walFile?.name, 'state.vscdb-wal');
assert.equal(walNoShm.shmFile, null);
assert.equal(walNoShm.consistency, 'main-only');

// Boundary: WAL/SHM basename mismatch — ignore foreign sidecars
const shmMismatch = resolveSqliteSource({
  product: 'cursor',
  files: [
    { name: 'state.vscdb', size: 100 },
    { name: 'state.vscdb-wal', size: 20 },
    { name: 'other.vscdb-shm', size: 1 },
  ],
});
assert.equal(shmMismatch.walFile?.name, 'state.vscdb-wal');
assert.equal(shmMismatch.shmFile, null);
assert.equal(shmMismatch.consistency, 'main-only');

const walMismatchWithShm = resolveSqliteSource({
  product: 'cursor',
  files: [
    { name: 'state.vscdb', size: 100 },
    { name: 'foreign.vscdb-wal', size: 20 },
    { name: 'state.vscdb-shm', size: 1 },
  ],
});
assert.equal(walMismatchWithShm.walFile, null);
assert.equal(walMismatchWithShm.shmFile?.name, 'state.vscdb-shm');
assert.equal(walMismatchWithShm.consistency, 'main-only');

// Ambiguous: two non-preferred mains same size
const amb = resolveSqliteSource({
  product: 'marvis',
  files: [
    { name: 'a.db', size: 100 },
    { name: 'b.db', size: 100 },
  ],
});
assert.equal(amb.error, 'ambiguous_main');

// Preferred name wins over larger other
const pref = pickPreferredMain(
  [
    { name: 'other.db', size: 999 },
    { name: 'data.db', size: 10 },
  ],
  'data.db',
);
assert.equal(pref.main.name, 'data.db');
assert.equal(pref.ambiguous, false);

// Bundle path
const fromBundle = resolveSqliteSource({
  product: 'cursor',
  bundle: {
    main: { name: 'state.vscdb', size: 1 },
    wal: { name: 'state.vscdb-wal', size: 2 },
    shm: { name: 'state.vscdb-shm', size: 1 },
  },
});
assert.equal(fromBundle.detectedBy, 'bundle');
assert.equal(fromBundle.consistency, 'paired');

// Directory entries merge — full trio required for paired
const fromDir = resolveSqliteSource({
  product: 'opencode',
  directoryEntries: [
    { name: 'opencode.db', size: 8, lastModified: 3 },
    { name: 'opencode.db-wal', size: 1, lastModified: 3 },
    { name: 'opencode.db-shm', size: 1, lastModified: 3 },
  ],
});
assert.equal(fromDir.detectedBy, 'directory');
assert.equal(fromDir.consistency, 'paired');

const fromDirWalOnly = resolveSqliteSource({
  product: 'opencode',
  directoryEntries: [
    { name: 'opencode.db', size: 8, lastModified: 3 },
    { name: 'opencode.db-wal', size: 1, lastModified: 3 },
  ],
});
assert.equal(fromDirWalOnly.consistency, 'main-only');
assert.equal(fromDirWalOnly.walFile?.name, 'opencode.db-wal');

// Fingerprint key includes product+role+basename
assert.equal(
  fingerprintKey({ product: 'cursor', role: 'main', basename: 'state.vscdb' }),
  'cursor:main:state.vscdb',
);
assert.equal(fingerprintValue({ size: 10, lastModified: 2, parserVersion: 'v1' }), '10:2:v1');

const fp1 = buildBundleFingerprint({
  product: 'cursor',
  main: { name: 'state.vscdb', size: 10, lastModified: 1 },
  wal: { name: 'state.vscdb-wal', size: 2, lastModified: 1 },
  parserVersion: 'p1',
});
const fp2 = buildBundleFingerprint({
  product: 'cursor',
  main: { name: 'state.vscdb', size: 10, lastModified: 1 },
  wal: { name: 'state.vscdb-wal', size: 2, lastModified: 1 },
  parserVersion: 'p1',
});
assert.equal(fingerprintsMatch(fp1, fp2), true);

const fpOtherProduct = buildBundleFingerprint({
  product: 'marvis',
  main: { name: 'state.vscdb', size: 10, lastModified: 1 },
  wal: { name: 'state.vscdb-wal', size: 2, lastModified: 1 },
  parserVersion: 'p1',
});
assert.equal(fingerprintsMatch(fp1, fpOtherProduct), false);

const fpChanged = buildBundleFingerprint({
  product: 'cursor',
  main: { name: 'state.vscdb', size: 11, lastModified: 1 },
  parserVersion: 'p1',
});
assert.equal(fingerprintsMatch(fp1, fpChanged), false);

// Boundary: same size+mtime, different parserVersion → quick fingerprint miss (force re-parse)
const fpParserBump = buildBundleFingerprint({
  product: 'cursor',
  main: { name: 'state.vscdb', size: 10, lastModified: 1 },
  wal: { name: 'state.vscdb-wal', size: 2, lastModified: 1 },
  parserVersion: 'p2',
});
assert.equal(fingerprintsMatch(fp1, fpParserBump), false);

const paired = pairSidecarsForMain(
  'data.db',
  { name: 'data.db-wal', size: 1 },
  { name: 'other.db-shm', size: 1 },
);
assert.equal(paired.wal.name, 'data.db-wal');
assert.equal(paired.shm, null);

assert.equal(resolveSqliteSource({ product: 'nope' }).error, 'unknown_product');

// Forced folder auto-match: webkitRelativePath filter + path preference.
{
  const folderFiles = [
    { name: 'readme.txt', size: 1, webkitRelativePath: 'User/readme.txt' },
    { name: 'state.vscdb', size: 50, webkitRelativePath: 'User/Cache/state.vscdb' },
    {
      name: 'state.vscdb',
      size: 200,
      webkitRelativePath: 'User/globalStorage/state.vscdb',
    },
    {
      name: 'state.vscdb-wal',
      size: 20,
      webkitRelativePath: 'User/globalStorage/state.vscdb-wal',
    },
    {
      name: 'state.vscdb-shm',
      size: 1,
      webkitRelativePath: 'User/globalStorage/state.vscdb-shm',
    },
    { name: 'noise.db', size: 999, webkitRelativePath: 'User/noise.db' },
  ];
  const filtered = filterFilesForSqliteProduct('cursor', folderFiles);
  assert.equal(filtered.length, 4);
  assert.ok(filtered.every((f) => /state\.vscdb/i.test(basenameOf(f.name))));
  assert.ok(pathPreferScore('User/globalStorage/state.vscdb', 'cursor') > pathPreferScore('User/Cache/state.vscdb', 'cursor'));
  assert.equal(filePathLabel(folderFiles[2]), 'User/globalStorage/state.vscdb');

  const resolved = resolveSqliteSource({ product: 'cursor', files: filtered });
  assert.equal(resolved.error, null);
  assert.match(String(resolved.mainFile.name), /globalStorage\/state\.vscdb$/i);
  assert.match(String(resolved.walFile.name), /state\.vscdb-wal$/i);
  assert.equal(resolved.consistency, 'paired');
}

{
  const marvisFolder = filterFilesForSqliteProduct('marvis', [
    { name: 'data.db', size: 10, webkitRelativePath: 'User/a/other/data.db' },
    { name: 'data.db', size: 10, webkitRelativePath: 'User/big/database/data.db' },
    { name: 'data.db-wal', size: 2, webkitRelativePath: 'User/big/database/data.db-wal' },
    { name: 'skip.json', size: 1, webkitRelativePath: 'User/big/database/skip.json' },
  ]);
  assert.equal(marvisFolder.length, 3);
  const resolved = resolveSqliteSource({ product: 'marvis', files: marvisFolder });
  assert.match(String(resolved.mainFile.name), /\/database\/data\.db$/i);
  assert.ok(resolved.walFile);
}

console.log('test-sqlite-source-resolver: ok');
