import assert from 'node:assert/strict';
import {
  LOOKON_DOMAINS,
  SYNC_POLICIES,
  SECRET_STORAGE_KEYS,
  getDomain,
  listDomainsByGroup,
  isSecretStorageKey,
  isSecretFieldName,
  stripSecrets,
  buildDomainsInventory,
  EXPORTABLE_DOMAINS,
} from '../src/sync/lookon-data-domains.js';

assert.ok(LOOKON_DOMAINS.length >= 10);
assert.equal(getDomain('memory').syncPolicy, SYNC_POLICIES.encrypted_vault);
assert.equal(getDomain('clips').syncPolicy, SYNC_POLICIES.reading_library);
assert.equal(getDomain('bookmarks').syncPolicy, SYNC_POLICIES.reading_library);
assert.equal(getDomain('providers').containsSecrets, true);
assert.equal(getDomain('folders').group, 'org');
assert.ok(!getDomain('missing'));

const content = listDomainsByGroup('content');
assert.deepEqual(
  content.map((d) => d.id).sort(),
  ['bookmarks', 'clips', 'forum_reading', 'memory'],
);

assert.ok(SECRET_STORAGE_KEYS.includes('kimi_refresh_token'));
assert.ok(isSecretStorageKey('raccoon_creds'));
assert.ok(isSecretFieldName('access_token'));
assert.ok(isSecretFieldName('api_key'));
assert.ok(!isSecretFieldName('title'));

const cleaned = stripSecrets({
  title: 'ok',
  access_token: 'secret',
  nested: { apiKey: 'x', n: 1 },
});
assert.equal(cleaned.title, 'ok');
assert.equal(cleaned.access_token, undefined);
assert.equal(cleaned.nested.apiKey, undefined);
assert.equal(cleaned.nested.n, 1);

const inv = buildDomainsInventory({
  clips: { count: 2 },
  memory: { count: 5, extra: { platforms: 3, refresh_token: 'leak' } },
});
assert.equal(inv.ok, true);
assert.equal(inv.domains.find((d) => d.id === 'clips').count, 2);
const mem = inv.domains.find((d) => d.id === 'memory');
assert.equal(mem.extra.platforms, 3);
assert.equal(mem.extra.refresh_token, undefined);
assert.ok(inv.groups.content.includes('memory'));
assert.ok(EXPORTABLE_DOMAINS.includes('memory'));
assert.ok(!EXPORTABLE_DOMAINS.includes('templates'));
assert.equal(getDomain('forum_reading').syncPolicy, SYNC_POLICIES.local_only);
assert.ok(!EXPORTABLE_DOMAINS.includes('forum_reading'));

console.log('ok lookon-data-domains');
