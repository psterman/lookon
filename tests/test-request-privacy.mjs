import assert from 'node:assert/strict';
import {
  PROCESSING,
  CONTENT_SCOPE,
  processingModeFor,
  resolveContentScope,
  syncStateFromBadge,
  privacyAckKey,
  buildRequestPrivacy,
  shouldConfirm,
  collectConfirmTriggers,
} from '../src/privacy/request-privacy.js';
import { canJumpSourceUrl } from '../src/saved/saved-memory-ux.js';

assert.equal(processingModeFor('chrome_ai'), PROCESSING.LOCAL);
assert.equal(processingModeFor('kilo'), PROCESSING.PUBLIC);
assert.equal(processingModeFor('pollinations'), PROCESSING.PUBLIC);
assert.equal(processingModeFor('kimi_web'), PROCESSING.CLOUD);
assert.equal(processingModeFor('workbuddy'), PROCESSING.CLOUD);

assert.equal(resolveContentScope({ freeAsk: true, groundPage: false }), CONTENT_SCOPE.PROMPT);
assert.equal(
  resolveContentScope({ selectionText: 'hello', groundPage: false, freeAsk: false }),
  CONTENT_SCOPE.SELECTION,
);
assert.equal(
  resolveContentScope({ biliTranscript: true, groundPage: false }),
  CONTENT_SCOPE.TRANSCRIPT,
);
assert.equal(
  resolveContentScope({ quoteFiles: [{ text: 'a' }], groundPage: false, freeAsk: true }),
  CONTENT_SCOPE.LOCAL_FILE,
);
assert.equal(
  resolveContentScope({ fromMemory: true, freeAsk: true, groundPage: false }),
  CONTENT_SCOPE.HISTORY,
);
assert.equal(resolveContentScope({ groundPage: true, freeAsk: false }), CONTENT_SCOPE.PAGE);
assert.equal(
  resolveContentScope({
    selectionText: 'x',
    quoteFiles: [{ text: 'y' }],
    groundPage: false,
  }),
  CONTENT_SCOPE.MIXED,
);

assert.equal(syncStateFromBadge('local'), 'local');
assert.equal(syncStateFromBadge('synced'), 'synced');
assert.equal(syncStateFromBadge('unconfirmed'), 'unknown');

// Mode-tier ack: one key for all providers in that tier
assert.equal(privacyAckKey('kimi_web', 'page'), 'mode:cloud');
assert.equal(privacyAckKey('raccoon', 'prompt'), 'mode:cloud');
assert.equal(privacyAckKey('chrome_ai'), 'mode:local');
assert.equal(privacyAckKey('kilo'), 'mode:public');
assert.equal(privacyAckKey('pollinations'), 'mode:public');

{
  const p = buildRequestPrivacy({
    providerId: 'chrome_ai',
    freeAsk: true,
    groundPage: false,
  });
  assert.equal(p.processingMode, PROCESSING.LOCAL);
  assert.equal(p.transport, 'on_device');
  assert.equal(p.ackKey, 'mode:local');
  assert.equal(p.confirmationTriggers.length, 0);
  assert.equal(shouldConfirm(p, {}), false);
}

{
  const p = buildRequestPrivacy({
    providerId: 'kimi_web',
    groundPage: true,
    freeAsk: false,
    portalBridge: true,
  });
  assert.equal(p.processingMode, PROCESSING.CLOUD);
  assert.equal(p.ackKey, 'mode:cloud');
  assert.ok(p.confirmationTriggers.includes('cloud_provider'));
  assert.ok(!p.confirmationTriggers.includes('page_content'));
}

{
  const p = buildRequestPrivacy({
    providerId: 'kilo',
    groundPage: true,
    prevProviderId: 'chrome_ai',
  });
  assert.equal(p.processingMode, PROCESSING.PUBLIC);
  assert.equal(p.ackKey, 'mode:public');
  assert.ok(p.confirmationTriggers.includes('public_channel'));
}

{
  const p = buildRequestPrivacy({
    providerId: 'pollinations',
    requestedProviderId: 'kilo',
    actualProviderId: 'pollinations',
    isPublicFallback: true,
    groundPage: true,
  });
  assert.equal(p.requestedProviderId, 'kilo');
  assert.equal(p.actualProviderId, 'pollinations');
  assert.ok(collectConfirmTriggers(p, { isPublicFallback: true }).includes('public_fallback'));
}

{
  const kimi = buildRequestPrivacy({ providerId: 'kimi_web', groundPage: true });
  const raccoon = buildRequestPrivacy({
    providerId: 'raccoon',
    freeAsk: true,
    groundPage: false,
  });
  assert.equal(shouldConfirm(kimi, {}), true);
  // One cloud ack covers every cloud provider + every content scope
  assert.equal(shouldConfirm(kimi, { 'mode:cloud': true }), false);
  assert.equal(shouldConfirm(raccoon, { 'mode:cloud': true }), false);
  assert.equal(shouldConfirm(kimi, {}, { isAuto: true, autoFollowConsented: true }), false);
  assert.equal(shouldConfirm(kimi, {}, { isAuto: true, autoFollowConsented: false }), true);
}

assert.equal(canJumpSourceUrl('https://chatgpt.com/c/1'), true);
assert.equal(canJumpSourceUrl('file:///tmp/x'), false);

console.log('test-request-privacy: ok');
