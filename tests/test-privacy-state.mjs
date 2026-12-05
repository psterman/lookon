import assert from 'node:assert/strict';
import {
  emptyMetrics,
  normalizeAckMap,
  normalizeMetrics,
  rememberPrivacyAck,
  loadPrivacyAcks,
  clearPrivacyAcks,
  bumpPrivacyMetric,
  loadPrivacyMetrics,
  shouldConfirm,
  __resetPrivacyStateForTests,
} from '../src/privacy/privacy-state.js';
import { buildRequestPrivacy } from '../src/privacy/request-privacy.js';

__resetPrivacyStateForTests();

assert.deepEqual(normalizeAckMap(null), {});
assert.deepEqual(normalizeAckMap({ 'kilo|page': true, x: 0 }), { 'kilo|page': true });

{
  const m = normalizeMetrics({ attempts: 2.7, cancelByReason: { user: 1 } });
  assert.equal(m.attempts, 2);
  assert.equal(m.cancelByReason.user, 1);
  assert.equal(emptyMetrics().completes, 0);
}

await rememberPrivacyAck('mode:cloud');
const acks = await loadPrivacyAcks();
assert.equal(acks['mode:cloud'], true);

{
  const p = buildRequestPrivacy({ providerId: 'kimi_web', groundPage: true });
  assert.equal(shouldConfirm(p, acks), false);
  assert.equal(shouldConfirm(p, {}), true);
  const otherCloud = buildRequestPrivacy({ providerId: 'raccoon', freeAsk: true, groundPage: false });
  assert.equal(shouldConfirm(otherCloud, acks), false);
}

await rememberPrivacyAck('mode:public');
{
  const n = await clearPrivacyAcks();
  assert.equal(n, 2);
  const after = await loadPrivacyAcks();
  assert.deepEqual(after, {});
  const p = buildRequestPrivacy({ providerId: 'kimi_web', groundPage: true });
  assert.equal(shouldConfirm(p, after), true);
  const pub = buildRequestPrivacy({ providerId: 'pollinations', freeAsk: true });
  assert.equal(shouldConfirm(pub, after), true);
  assert.equal(await clearPrivacyAcks(), 0);
}

await bumpPrivacyMetric('attempts');
await bumpPrivacyMetric('confirmShown');
await bumpPrivacyMetric('confirmCancel', { cancelReason: 'user' });
await bumpPrivacyMetric('completes', {
  requestedProviderId: 'kilo',
  actualProviderId: 'pollinations',
});
const metrics = await loadPrivacyMetrics();
assert.equal(metrics.attempts, 1);
assert.equal(metrics.confirmShown, 1);
assert.equal(metrics.confirmCancel, 1);
assert.equal(metrics.cancelByReason.user, 1);
assert.equal(metrics.providerPairs['kilo>pollinations'], 1);

console.log('test-privacy-state: ok');
