import assert from 'node:assert/strict';
import {
  FALLBACK_REQUIRES_CONFIRMATION,
  isFallbackRequiresConfirmation,
  parseFallbackPayload,
  makeFallbackConfirmationError,
  allowPublicFallback,
} from '../src/privacy/privacy-fallback.js';
import { buildRequestPrivacy } from '../src/privacy/request-privacy.js';

assert.equal(allowPublicFallback({}), false);
assert.equal(allowPublicFallback({ allowPublicFallback: true }), true);

const err = makeFallbackConfirmationError({
  requestedProviderId: 'kilo',
  fallbackProviderId: 'pollinations',
  reason: 'kilo_unavailable',
});
assert.equal(err.code, FALLBACK_REQUIRES_CONFIRMATION);
assert.equal(err.message, FALLBACK_REQUIRES_CONFIRMATION);
assert.equal(err.requestedProviderId, 'kilo');
assert.equal(err.fallbackProviderId, 'pollinations');

assert.equal(isFallbackRequiresConfirmation(err), true);
assert.equal(
  isFallbackRequiresConfirmation({
    ok: false,
    error: FALLBACK_REQUIRES_CONFIRMATION,
    code: FALLBACK_REQUIRES_CONFIRMATION,
    requestedProviderId: 'kimi_web',
    fallbackProviderId: 'kilo',
  }),
  true,
);
assert.equal(isFallbackRequiresConfirmation({ ok: false, error: 'timeout' }), false);

const parsed = parseFallbackPayload(err);
assert.equal(parsed.requestedProviderId, 'kilo');
assert.equal(parsed.fallbackProviderId, 'pollinations');

{
  // After user accepts fallback, privacy state must keep requested vs actual distinct
  const p = buildRequestPrivacy({
    requestedProviderId: 'kilo',
    actualProviderId: 'pollinations',
    providerId: 'pollinations',
    isPublicFallback: true,
    groundPage: true,
  });
  assert.equal(p.requestedProviderId, 'kilo');
  assert.equal(p.actualProviderId, 'pollinations');
  assert.equal(p.sentToLookonServer, false);
  assert.equal(p.transport, 'public_api');
}

console.log('test-privacy-fallback: ok');
