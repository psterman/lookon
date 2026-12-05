/**
 * Phase 2 — public failover confirmation helpers (pure).
 * SW throws / returns fallback_requires_confirmation; panel confirms then retries.
 */

export const FALLBACK_REQUIRES_CONFIRMATION = 'fallback_requires_confirmation';

/**
 * @param {unknown} resOrErr — chat() result or thrown error shape
 * @returns {boolean}
 */
export function isFallbackRequiresConfirmation(resOrErr) {
  if (!resOrErr || typeof resOrErr !== 'object') {
    return String(resOrErr || '') === FALLBACK_REQUIRES_CONFIRMATION;
  }
  const code = String(resOrErr.code || '');
  const error = String(resOrErr.error || resOrErr.message || '');
  return (
    code === FALLBACK_REQUIRES_CONFIRMATION || error === FALLBACK_REQUIRES_CONFIRMATION
  );
}

/**
 * Normalize SW / error payload into a panel decision context.
 * @param {object} resOrErr
 */
export function parseFallbackPayload(resOrErr) {
  const o = resOrErr && typeof resOrErr === 'object' ? resOrErr : {};
  return {
    code: FALLBACK_REQUIRES_CONFIRMATION,
    requestedProviderId: String(o.requestedProviderId || '').trim(),
    fallbackProviderId: String(o.fallbackProviderId || 'pollinations').trim() || 'pollinations',
    reason: String(o.reason || 'provider_unavailable').trim(),
  };
}

/**
 * Build the Error / return object used by background chatOpenai / chat().
 * @param {{ requestedProviderId: string, fallbackProviderId: string, reason?: string }} opts
 */
export function makeFallbackConfirmationError(opts) {
  const requestedProviderId = String(opts?.requestedProviderId || '').trim();
  const fallbackProviderId = String(opts?.fallbackProviderId || 'pollinations').trim();
  const reason = String(opts?.reason || 'provider_unavailable').trim();
  return Object.assign(new Error(FALLBACK_REQUIRES_CONFIRMATION), {
    code: FALLBACK_REQUIRES_CONFIRMATION,
    requestedProviderId,
    fallbackProviderId,
    reason,
  });
}

/**
 * Whether silent public failover is allowed for this payload.
 * @param {object} payload
 */
export function allowPublicFallback(payload) {
  return !!(payload && payload.allowPublicFallback);
}

export default {
  FALLBACK_REQUIRES_CONFIRMATION,
  isFallbackRequiresConfirmation,
  parseFallbackPayload,
  makeFallbackConfirmationError,
  allowPublicFallback,
};
