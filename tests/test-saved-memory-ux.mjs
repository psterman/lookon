import assert from 'node:assert/strict';
import {
  STORAGE_BADGE,
  canJumpSourceUrl,
  resolveStorageBadge,
} from '../src/saved/saved-memory-ux.js';

assert.equal(canJumpSourceUrl('https://chatgpt.com/c/abc'), true);
assert.equal(canJumpSourceUrl('http://localhost:3080/chat/1'), true);
assert.equal(canJumpSourceUrl('HTTPS://claude.ai/chat/x'), true);

assert.equal(canJumpSourceUrl(''), false);
assert.equal(canJumpSourceUrl(null), false);
assert.equal(canJumpSourceUrl(undefined), false);
assert.equal(canJumpSourceUrl('file:///C:/Users/x/.codex/sessions/a.jsonl'), false);
assert.equal(canJumpSourceUrl('data:text/plain,hi'), false);
assert.equal(canJumpSourceUrl('blob:https://example.com/uuid'), false);
assert.equal(canJumpSourceUrl('C:\\\\Users\\\\x\\\\.codex\\\\sessions'), false);
assert.equal(canJumpSourceUrl('/home/user/.claude/projects'), false);
assert.equal(canJumpSourceUrl('not a url'), false);
assert.equal(canJumpSourceUrl('ftp://files.example.com/a'), false);
assert.equal(canJumpSourceUrl('   '), false);

assert.equal(resolveStorageBadge(), STORAGE_BADGE.LOCAL);
assert.equal(resolveStorageBadge({}), STORAGE_BADGE.LOCAL);
assert.equal(resolveStorageBadge({ vaultSyncStatus: 'idle' }), STORAGE_BADGE.LOCAL);
assert.equal(resolveStorageBadge({ vaultSyncStatus: '' }), STORAGE_BADGE.LOCAL);
assert.equal(resolveStorageBadge({ vaultSyncStatus: 'synced' }), STORAGE_BADGE.SYNCED);
assert.equal(resolveStorageBadge({ vaultSyncStatus: 'error' }), STORAGE_BADGE.UNCONFIRMED);
assert.equal(resolveStorageBadge({ vaultSyncStatus: 'unknown' }), STORAGE_BADGE.UNCONFIRMED);
assert.equal(
  resolveStorageBadge({ vaultSyncProbeFailed: true }),
  STORAGE_BADGE.UNCONFIRMED,
);
// Probe failure wins over a stale synced flag.
assert.equal(
  resolveStorageBadge({ vaultSyncStatus: 'synced', vaultSyncProbeFailed: true }),
  STORAGE_BADGE.UNCONFIRMED,
);
// Do not treat conversation.syncedAt-like timestamps as vault sync.
assert.equal(resolveStorageBadge({ vaultSyncStatus: String(Date.now()) }), STORAGE_BADGE.LOCAL);

console.log('test-saved-memory-ux: ok');
