/** node tests/test-session-identity.mjs */
import assert from 'node:assert/strict';
import {
  buildExternalId,
  stripProductPrefix,
  resolveSessionIdentity,
  fallbackSessionId,
  resolveOrFallbackSessionIdentity,
  normalizeOpencodeExternalId,
  normalizeOrcaExternalId,
  canOverwriteCompleteness,
  completenessRank,
  inferSourceKind,
  resolveUiSourceKind,
  applyLegacyConversationDefaults,
  conversationContentHash,
  IDENTITY_CONFIDENCE,
} from '../src/saved/session-identity.js';

assert.equal(stripProductPrefix('opencode', 'opencode:ses1'), 'ses1');
assert.equal(stripProductPrefix('opencode', 'ses1'), 'ses1');
assert.equal(buildExternalId({ platform: 'opencode', nativeSessionId: 'ses1' }), 'opencode:ses1');
assert.equal(buildExternalId({ platform: 'opencode', nativeSessionId: 'opencode:ses1' }), 'opencode:ses1');
assert.equal(buildExternalId({ platform: 'cursor', nativeSessionId: 'abc' }), 'abc');

// OpenCode old/new externalId compatibility
assert.equal(normalizeOpencodeExternalId('ses1'), 'opencode:ses1');
assert.equal(normalizeOpencodeExternalId('opencode:ses1'), 'opencode:ses1');
const legacy = resolveSessionIdentity({ platform: 'opencode', externalId: 'opencode:ses1' });
const bare = resolveSessionIdentity({ platform: 'opencode', nativeSessionId: 'ses1' });
assert.equal(legacy.externalId, bare.externalId);
assert.equal(legacy.nativeSessionId, 'ses1');
assert.equal(legacy.identityConfidence, IDENTITY_CONFIDENCE.legacy);
assert.equal(bare.identityConfidence, IDENTITY_CONFIDENCE.native);

assert.equal(normalizeOrcaExternalId('ses_orca_1'), 'ses_orca_1');
assert.equal(normalizeOrcaExternalId('orca:ses_orca_1'), 'ses_orca_1');
const orcaId = resolveSessionIdentity({
  platform: 'orca',
  meta: { orcaSessionId: 'ses_orca_1' },
});
assert.equal(orcaId.externalId, 'ses_orca_1');
assert.equal(orcaId.nativeSessionId, 'ses_orca_1');
assert.equal(inferSourceKind({ source: 'agent', platform: 'orca' }), 'local_transcript');

const fromFile = resolveSessionIdentity({
  platform: 'claude',
  fileSessionId: 'session-aaaaaaaa',
});
assert.equal(fromFile.nativeSessionId, 'session-aaaaaaaa');
assert.equal(fromFile.identityConfidence, IDENTITY_CONFIDENCE.file);

const fb = fallbackSessionId({
  platform: 'claude',
  projectIdentity: '/proj',
  firstUserMessage: 'hello world',
});
assert.equal(fb.identityConfidence, IDENTITY_CONFIDENCE.fallback);
assert.match(fb.nativeSessionId, /^fallback:/);
const fb2 = fallbackSessionId({
  platform: 'claude',
  projectIdentity: '/proj',
  firstUserMessage: 'hello world',
});
assert.equal(fb.externalId, fb2.externalId);

const resolved = resolveOrFallbackSessionIdentity({
  platform: 'codex',
  firstUserMessage: 'only fallback',
});
assert.equal(resolved.identityConfidence, IDENTITY_CONFIDENCE.fallback);

assert.ok(completenessRank('full') > completenessRank('partial'));
assert.equal(canOverwriteCompleteness('full', 'partial'), true);
assert.equal(canOverwriteCompleteness('partial', 'full'), false);
assert.equal(canOverwriteCompleteness('visible_only', 'full'), false);
assert.equal(canOverwriteCompleteness('metadata_only', 'partial'), false);
assert.equal(canOverwriteCompleteness('full', 'full'), true);

assert.equal(inferSourceKind({ source: 'agent', platform: 'cursor' }), 'local_transcript');
assert.equal(inferSourceKind({ source: 'web', platform: 'chatgpt' }), 'web_snapshot');
assert.equal(
  inferSourceKind({ source: 'web', platform: 'gemini', importStatus: 'pending' }),
  'remote_history',
);

assert.equal(
  resolveUiSourceKind({ sourceKind: 'local_transcript' }),
  'local',
);
assert.equal(
  resolveUiSourceKind({ sourceKind: 'web_snapshot' }),
  'web',
);
assert.equal(
  resolveUiSourceKind({ source: 'agent', platform: 'marvis' }),
  'local',
);

const migrated = applyLegacyConversationDefaults({
  source: 'agent',
  platform: 'opencode',
  externalId: 'opencode:abc',
});
assert.equal(migrated.sourceKind, 'local_transcript');
assert.equal(migrated.completeness, 'partial');
assert.equal(migrated.nativeSessionId, 'abc');
assert.equal(migrated.identityConfidence, IDENTITY_CONFIDENCE.legacy);

const h1 = conversationContentHash({
  title: 'T',
  messages: [{ role: 'user', content: 'a' }],
});
const h2 = conversationContentHash({
  title: 'T',
  messages: [{ role: 'user', content: 'a' }],
});
const h3 = conversationContentHash({
  title: 'T',
  messages: [{ role: 'user', content: 'b' }],
});
assert.equal(h1, h2);
assert.notEqual(h1, h3);

console.log('test-session-identity: ok');
