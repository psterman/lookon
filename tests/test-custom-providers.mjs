/** Custom OpenAI-compatible lane helpers. */
import assert from 'node:assert/strict';
import {
  CUSTOM_ID_PREFIX,
  isCustomProviderId,
  slugifyCustomId,
  ensureCustomProviderId,
  normalizeCustomBaseUrl,
  normalizeCustomProvider,
  normalizeCustomProviderList,
  isCustomProviderReady,
  toLaneShape,
  toRuntimeProvider,
  originPatternFromBaseUrl,
  upsertCustomProvider,
  removeCustomProvider,
  loadCustomProviders,
} from '../src/providers/custom-providers.js';

assert.equal(isCustomProviderId('custom_acme'), true);
assert.equal(isCustomProviderId('kilo'), false);
assert.equal(slugifyCustomId('Acme Gateway!'), 'acme-gateway');
assert.ok(ensureCustomProviderId('acme').startsWith(CUSTOM_ID_PREFIX));

assert.equal(
  normalizeCustomBaseUrl('https://gateway.example/v1/'),
  'https://gateway.example/v1',
);
assert.equal(
  normalizeCustomBaseUrl('https://gateway.example/v1/chat/completions'),
  'https://gateway.example/v1',
);
assert.equal(normalizeCustomBaseUrl('ftp://x'), '');
assert.equal(originPatternFromBaseUrl('https://gateway.example/v1'), 'https://gateway.example/*');

const row = normalizeCustomProvider({
  label: 'Acme',
  baseUrl: 'https://gateway.example/v1',
  apiKey: 'sk-test',
  models: [{ id: 'gpt-4o-mini', label: 'Mini' }],
});
assert.ok(isCustomProviderId(row.id));
assert.equal(row.defaultModel, 'gpt-4o-mini');
assert.equal(isCustomProviderReady(row), true);

const lane = toLaneShape(row);
assert.equal(lane.custom, true);
assert.equal(lane.hasApiKey, true);
assert.equal(lane.apiKey, undefined);
assert.equal(lane.ready, true);

const runtime = toRuntimeProvider(row);
assert.equal(runtime.apiKey, 'sk-test');
assert.equal(runtime.baseUrl, 'https://gateway.example/v1');

const mem = new Map();
const fakeStorage = {
  async get(key) {
    const k = typeof key === 'string' ? key : Object.keys(key)[0];
    return { [k]: mem.get(k) };
  },
  async set(obj) {
    for (const [k, v] of Object.entries(obj)) mem.set(k, v);
  },
};

const saved = await upsertCustomProvider(
  {
    label: 'Acme',
    baseUrl: 'https://gateway.example/v1',
    apiKey: 'sk-1',
    models: [{ id: 'm1' }],
  },
  {},
  fakeStorage,
);
assert.equal(saved.apiKey, 'sk-1');

const kept = await upsertCustomProvider(
  {
    id: saved.id,
    label: 'Acme 2',
    baseUrl: 'https://gateway.example/v1',
    models: [{ id: 'm1' }, { id: 'm2', label: 'Two' }],
    defaultModel: 'm2',
  },
  { existingId: saved.id },
  fakeStorage,
);
assert.equal(kept.apiKey, 'sk-1', 'omit apiKey keeps previous');
assert.equal(kept.label, 'Acme 2');
assert.equal(kept.defaultModel, 'm2');

const cleared = await upsertCustomProvider(
  {
    id: saved.id,
    label: 'Acme 2',
    baseUrl: 'https://gateway.example/v1',
    models: [{ id: 'm2' }],
    clearApiKey: true,
  },
  { existingId: saved.id },
  fakeStorage,
);
assert.equal(cleared.apiKey, '');

const list = await loadCustomProviders(fakeStorage);
assert.equal(list.length, 1);

await removeCustomProvider(saved.id, fakeStorage);
assert.equal((await loadCustomProviders(fakeStorage)).length, 0);

assert.equal(normalizeCustomProviderList([{ label: 'x' }]).length, 0, 'skip empty shells');
assert.equal(
  normalizeCustomProviderList([
    { label: 'A', baseUrl: 'https://a.example/v1', models: [{ id: 'm' }] },
  ]).length,
  1,
);

console.log('ok custom-providers');
