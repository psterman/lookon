/** node tests/test-saved-custom-schemes.mjs */
import assert from 'node:assert/strict';
import {
  normalizeCustomScheme,
  customStampKey,
  customFpBucket,
  familyFromPlatform,
  platformForParser,
  filterConversationsForFamily,
  dedupeConversationsById,
  migrateCustomSourcesToSchemes,
  platformsForCustomStampKey,
  normalizeSchemeLinks,
} from '../src/saved/saved-custom-schemes.js';

// Minimal in-memory chrome.storage.local mock
function mockStorage(initial = {}) {
  const data = { ...initial };
  return {
    async get(keys) {
      if (keys == null) return { ...data };
      const list = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of list) if (k in data) out[k] = data[k];
      return out;
    },
    async set(obj) {
      Object.assign(data, obj);
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) delete data[k];
    },
    _data: data,
  };
}

assert.equal(familyFromPlatform('codex'), 'chatgpt');
assert.equal(familyFromPlatform('claude'), 'claude');
assert.equal(platformForParser('codex'), 'codex');
assert.equal(customStampKey('source-custom-abc').includes('source-custom-abc'), true);
assert.equal(customFpBucket('source-custom-abc'), 'custom:source-custom-abc');

const row = normalizeCustomScheme({
  id: 'source-custom-1',
  name: 'My Agent',
  platform: 'claude',
  parserId: 'claude',
  family: 'custom', // intentional mismatch — family is display; platform frozen
  icon: 'claude',
  handleKey: 'custom-source-custom-1',
  status: 'connected',
});
assert.equal(row.platform, 'claude');
assert.equal(row.family, 'custom');
assert.equal(row.parserId, 'claude');
assert.equal(row.icon.kind, 'preset');
assert.equal(row.icon.presetId, 'claude');
assert.equal(row.stampKey, customStampKey('source-custom-1'));

// upsert freeze platform via normalize path simulating patch
const frozen = normalizeCustomScheme({
  ...row,
  platform: 'codex', // attacker / mistaken rewrite
  family: 'chatgpt',
});
// normalize alone trusts input platform — patchCustomSchemeDisplay is the freeze gate.
// Simulate patch freeze:
const patched = normalizeCustomScheme({
  ...row,
  family: 'chatgpt',
  name: 'Renamed',
  platform: row.platform,
});
assert.equal(patched.platform, 'claude');
assert.equal(patched.family, 'chatgpt');
assert.equal(patched.name, 'Renamed');

const storage = mockStorage({
  lookon_memory_sources_v1: [
    {
      id: 'source-custom-old',
      type: 'custom',
      name: 'Legacy Custom',
      platform: 'workbuddy',
      icon: 'workbuddy',
      displayName: 'projects',
      rootPath: 'projects',
      handleKey: 'custom-source-custom-old',
      status: 'connected',
      autoSync: true,
      lastSyncAt: 100,
    },
    {
      id: 'source-codex',
      type: 'codex',
      name: 'Codex',
      displayName: 'sessions',
      status: 'connected',
    },
  ],
});

// Soft stub loadMemorySources dependency: migrate imports real module which uses chrome.
// Provide global chrome for migrate.
globalThis.chrome = { storage: { local: storage } };

const migrated = await migrateCustomSourcesToSchemes(
  { detectParserId: async () => 'workbuddy' },
  storage,
);
assert.equal(migrated.length, 1);
assert.equal(migrated[0].id, 'source-custom-old');
assert.equal(migrated[0].platform, 'workbuddy');
assert.equal(migrated[0].parserId, 'workbuddy');
assert.equal(migrated[0].handleKey, 'custom-source-custom-old');
assert.equal(migrated[0].stampKey, customStampKey('source-custom-old'));

// Re-run idempotent
const again = await migrateCustomSourcesToSchemes(
  { detectParserId: async () => 'claude' },
  storage,
);
assert.equal(again.length, 1);
assert.equal(again[0].parserId, 'workbuddy', 'existing scheme not overwritten on re-migrate');

// Ambiguous parser → needs_parser_confirm
const storage2 = mockStorage({
  lookon_memory_sources_v1: [
    {
      id: 'source-custom-amb',
      type: 'custom',
      name: 'Ambiguous',
      platform: 'custom',
      handleKey: 'custom-source-custom-amb',
      status: 'disconnected',
    },
  ],
});
globalThis.chrome = { storage: { local: storage2 } };
const amb = await migrateCustomSourcesToSchemes({ detectParserId: async () => null }, storage2);
assert.equal(amb[0].status, 'needs_parser_confirm');
assert.equal(amb[0].parserId, null);
assert.equal(amb[0].platform, 'custom');

const schemes = [
  { id: 's1', family: 'claude', platform: 'claude' },
  { id: 's2', family: 'custom', platform: 'custom' },
];
const links = normalizeSchemeLinks([
  { schemeId: 's1', conversationId: 'c1' },
  { schemeId: 's2', conversationId: 'c2' },
  { schemeId: 's1', conversationId: 'c1' },
]);
assert.equal(links.length, 2);

const convs = [
  { id: 'c1', platform: 'claude' },
  { id: 'c2', platform: 'custom' },
  { id: 'c3', platform: 'codex' },
];
const filtered = filterConversationsForFamily('claude', convs, schemes, links);
assert.deepEqual(
  filtered.map((c) => c.id).sort(),
  ['c1'],
);

assert.equal(dedupeConversationsById([...convs, { id: 'c1', platform: 'x' }]).length, 3);

assert.deepEqual(platformsForCustomStampKey(customStampKey('source-custom-old'), migrated), [
  'workbuddy',
]);

console.log('test-saved-custom-schemes: ok');
