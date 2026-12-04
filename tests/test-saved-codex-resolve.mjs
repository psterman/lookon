/** node tests/test-saved-codex-resolve.mjs */
import assert from 'node:assert/strict';
import {
  resolveCodexSessionsRoot,
  looksLikeCodexProjectDir,
  dirHasRolloutJsonl,
} from '../src/saved/saved-codex-resolve.js';

function mockDir(name, children = {}) {
  const entries = Object.entries(children).map(([n, child]) => {
    if (child && child.__file) {
      return [n, { kind: 'file', name: n }];
    }
    return [n, child];
  });
  return {
    kind: 'directory',
    name,
    async *entries() {
      for (const e of entries) yield e;
    },
    async getDirectoryHandle(childName) {
      const hit = children[childName];
      if (!hit || hit.__file) throw Object.assign(Error('NotFoundError'), { name: 'NotFoundError' });
      return hit;
    },
  };
}

function file() {
  return { __file: true };
}

{
  const sessions = mockDir('sessions', {
    'rollout-abc.jsonl': file(),
    '2025': mockDir('2025', { 'rollout-x.jsonl.zst': file() }),
  });
  const out = await resolveCodexSessionsRoot(sessions);
  assert.equal(out.ok, true);
  assert.equal(out.handle, sessions);
  assert.equal(out.displayName, 'sessions');
}

{
  const codex = mockDir('.codex', {
    sessions: mockDir('sessions', { 'rollout-1.jsonl': file() }),
  });
  const out = await resolveCodexSessionsRoot(codex);
  assert.equal(out.ok, true);
  assert.equal(out.displayName, 'sessions');
  assert.equal(out.handle.name, 'sessions');
}

{
  const home = mockDir('alice', {
    Documents: mockDir('Documents', {}),
    '.codex': mockDir('.codex', {
      sessions: mockDir('sessions', { 'rollout-home.jsonl.zst': file() }),
    }),
  });
  const out = await resolveCodexSessionsRoot(home);
  assert.equal(out.ok, true);
  assert.equal(out.handle.name, 'sessions');
}

{
  const project = mockDir('Codex', {
    '2025-01-02': mockDir('2025-01-02', { 'new-chat': mockDir('new-chat', {}) }),
    '2025-01-03': mockDir('2025-01-03', {}),
  });
  assert.equal(await looksLikeCodexProjectDir(project), true);
  const out = await resolveCodexSessionsRoot(project);
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'project');
}

{
  const docs = mockDir('Documents', {
    Codex: mockDir('Codex', { '2025-01-02': mockDir('2025-01-02', {}) }),
  });
  const out = await resolveCodexSessionsRoot(docs);
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'documents');
}

{
  const empty = mockDir('sessions', { notes: mockDir('notes', {}) });
  assert.equal(await dirHasRolloutJsonl(empty), false);
  const out = await resolveCodexSessionsRoot(empty);
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'empty');
}

{
  const withChildSessions = mockDir('Downloads', {
    sessions: mockDir('sessions', { 'rollout-dl.jsonl': file() }),
  });
  const out = await resolveCodexSessionsRoot(withChildSessions);
  assert.equal(out.ok, true);
  assert.equal(out.handle.name, 'sessions');
}

// Real ~/.codex/sessions layout: YYYY/MM/DD/rollout-*.jsonl.zst (3 levels).
{
  const deep = mockDir('sessions', {
    '2026': mockDir('2026', {
      '11': mockDir('11', {
        '28': mockDir('28', {
          'rollout-2026-11-28T12-00-00-abcd.jsonl.zst': file(),
        }),
      }),
    }),
  });
  assert.equal(await dirHasRolloutJsonl(deep), true);
  const out = await resolveCodexSessionsRoot(deep);
  assert.equal(out.ok, true);
  assert.equal(out.handle, deep);
}

{
  const codexDeep = mockDir('.codex', {
    sessions: mockDir('sessions', {
      '2026': mockDir('2026', {
        '09': mockDir('09', {
          '30': mockDir('30', { 'rollout-deep.jsonl.zst': file() }),
        }),
      }),
    }),
  });
  const out = await resolveCodexSessionsRoot(codexDeep);
  assert.equal(out.ok, true);
  assert.equal(out.handle.name, 'sessions');
}

console.log('saved-codex-resolve: ok');
