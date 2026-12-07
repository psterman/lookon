/** node tests/test-saved-dir-pick.mjs — behavioral accept rules for directory picks */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acceptPickedSessionDir, pickedDirStatusKey } from '../src/saved/saved-dir-pick.js';

function mockDir(name, { hasJsonl = false } = {}) {
  return { kind: 'directory', name, __hasJsonl: hasJsonl };
}

async function hasSessionFiles(handle) {
  return !!(handle && handle.__hasJsonl);
}

// Documents always rejected — even if it somehow reports session files.
{
  const out = await acceptPickedSessionDir(mockDir('Documents', { hasJsonl: true }), {
    hasSessionFiles,
  });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'documents');
  assert.equal(pickedDirStatusKey(out.reason), 'codexDirWrong');
}

// Expected product name but NO session files → reject (do not save / overwrite).
{
  const out = await acceptPickedSessionDir(mockDir('projects', { hasJsonl: false }), {
    hasSessionFiles,
  });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'empty');
}

{
  const out = await acceptPickedSessionDir(mockDir('.qwen', { hasJsonl: false }), {
    hasSessionFiles,
  });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'empty');
}

{
  const out = await acceptPickedSessionDir(mockDir('sessions', { hasJsonl: false }), {
    hasSessionFiles,
  });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'empty');
}

// Name match alone must never be enough (no hasSessionFiles → empty).
{
  const out = await acceptPickedSessionDir(mockDir('projects'), {});
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'empty');
}

// Content present → accept.
{
  const out = await acceptPickedSessionDir(mockDir('projects', { hasJsonl: true }), {
    hasSessionFiles,
  });
  assert.equal(out.ok, true);
}

// Product validate can still reject after content check (format / root resolve).
{
  const out = await acceptPickedSessionDir(mockDir('projects', { hasJsonl: true }), {
    hasSessionFiles,
    validate: async () => false,
  });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'invalid');
}

{
  const out = await acceptPickedSessionDir(mockDir('projects', { hasJsonl: true }), {
    hasSessionFiles,
    validate: async () => true,
  });
  assert.equal(out.ok, true);
}

{
  const out = await acceptPickedSessionDir(null, { hasSessionFiles });
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'missing');
}

// Panel wiring: pickers must use acceptPickedSessionDir; no nameOk||contentOk bypass.
{
  const panel = readFileSync(new URL('../src/saved/saved-panel.js', import.meta.url), 'utf8');
  assert.match(panel, /from '\.\/saved-dir-pick\.js'/);
  assert.match(panel, /acceptPickedSessionDir/);
  assert.doesNotMatch(panel, /!nameOk\s*&&\s*!contentOk/);
  assert.match(panel, /API failed[\s\S]*partial:\s*true[\s\S]*api_failed_dom_ok|api_failed_dom_ok/);
  assert.match(panel, /validate:\s*async\s*\(h\)\s*=>\s*\(await collectQwenChatsJsonl/);
  // Cursor now reuses linked folder / file-pick; contentCheck + acceptPickedSessionDir still required.
  assert.match(panel, /hasSessionFiles:\s*contentCheck/);
  assert.match(panel, /collectCursorTranscriptJsonl|collectCursorGlobalStorageFiles/);
  // MiniMax sessions are YYYY/MM/DD deep — must not use shallow dirHasJsonlQuick alone.
  assert.match(
    panel,
    /pickMmDirectory[\s\S]*hasSessionFiles:\s*dirHasMinimaxSessionsQuick/,
  );
}

console.log('test-saved-dir-pick: ok');
