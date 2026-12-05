/** node tests/test-sync-fingerprint.mjs */
import assert from 'node:assert/strict';
import {
  buildBundleFingerprint,
  fingerprintsMatch,
  jsonlFingerprintValue,
  resolveJsonlFileFingerprint,
  DB_PARSER_VERSION,
  JSONL_PARSER_VERSION,
} from '../src/saved/sync-fingerprint.js';
import { applyOpenConsistency } from '../src/saved/sync-payload.js';

const fp = buildBundleFingerprint({
  product: 'cursor',
  main: { name: 'state.vscdb', size: 10, lastModified: 1 },
  wal: { name: 'state.vscdb-wal', size: 2, lastModified: 1 },
  parserVersion: DB_PARSER_VERSION,
});
assert.ok(fp['cursor:main:state.vscdb']);
assert.equal(fingerprintsMatch(fp, fp), true);

// Quick fingerprint: identical size+mtime with bumped parserVersion must not match
const fpParserBump = buildBundleFingerprint({
  product: 'cursor',
  main: { name: 'state.vscdb', size: 10, lastModified: 1 },
  wal: { name: 'state.vscdb-wal', size: 2, lastModified: 1 },
  parserVersion: `${DB_PARSER_VERSION}+bump`,
});
assert.equal(fingerprintsMatch(fp, fpParserBump), false);

const j = jsonlFingerprintValue({ size: 5, lastModified: 9 }, JSONL_PARSER_VERSION);
assert.equal(j, `5:9:${JSONL_PARSER_VERSION}`);

const fromFile = await resolveJsonlFileFingerprint({ size: 5, lastModified: 9 });
assert.equal(fromFile, j);

const enriched = applyOpenConsistency(
  {
    conversation: {
      source: 'agent',
      platform: 'cursor',
      externalId: 'c1',
      title: 'T',
    },
    messages: [{ role: 'user', content: 'hi' }],
  },
  { consistency: 'wal-fallback', databasePath: 'state.vscdb' },
);
assert.equal(enriched.consistency, 'wal-fallback');
assert.equal(enriched.completeness, 'partial');
assert.equal(enriched.conversation.sourceKind, 'local_transcript');
assert.equal(enriched.conversation.origin.databasePath, 'state.vscdb');
assert.ok(enriched.conversation.nativeSessionId);

const paired = applyOpenConsistency(
  {
    conversation: { source: 'agent', platform: 'marvis', externalId: 'm1', title: 'M' },
    messages: [{ role: 'user', content: 'q' }],
  },
  { consistency: 'paired' },
);
assert.equal(paired.completeness, 'full');

console.log('test-sync-fingerprint: ok');
