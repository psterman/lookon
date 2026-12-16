/** node tests/test-saved-jsonl-incr.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const panel = readFileSync(join(root, 'src/saved/saved-panel.js'), 'utf8');

assert.match(panel, /const JSONL_FP_KEY = 'lookon_jsonl_import_fp_v1'/);
assert.match(panel, /function wrapJsonlDirEntry/);
assert.match(panel, /async function resolveJsonlFingerprint/);
assert.match(panel, /async function loadJsonlFpMap/);
assert.match(panel, /async function saveJsonlFpMap/);
assert.match(panel, /async function clearJsonlFpMaps/);
assert.match(panel, /fpMap\[key\] === fp/);
assert.match(panel, /todo\.length/);
assert.match(panel, /if \(!todo\.length\)/);
// Stamp-alone seed-skip was removed — it hid unread jsonl after partial syncs.
assert.doesNotMatch(panel, /seedOnUpgrade/);
assert.doesNotMatch(panel, /mtime <= lastSyncAt/);
assert.match(panel, /wrapJsonlDirEntry\(entry\)/);
assert.match(panel, /await clearJsonlFpMaps\(\)/);
assert.match(panel, /path: pathPrefix \? `\$\{pathPrefix\}\/\$\{name\}` : name/);
assert.match(panel, /async function runQuietLocalJsonlSyncs/);
assert.match(panel, /await maybeAutoSyncLocalJsonl\(\);\s*\n\s*await maybeAutoSyncWorkbuddy/);
assert.match(panel, /await maybeAutoSyncDsh\(\);\s*\n\s*await maybeAutoSyncMinimax/);
// Open / view-switch may sync once per browser session (startup), not every open.
assert.match(panel, /STARTUP_SYNC_DONE_KEY = 'lookon_memory_startup_sync_v1'/);
assert.match(panel, /async function maybeRunStartupQuietSyncs/);
assert.match(panel, /chrome\.storage\.session/);
{
  // open(id) or open(id, family = null) — signature grew; still must not call runQuietLocalJsonlSyncs.
  const openFn =
    panel.match(
      /async function open\(id(?:,\s*family\s*=\s*null)?\) \{[\s\S]*?\r?\n\}\r?\n\r?\nasync function importDroppedFile/,
    )?.[0] || '';
  assert.ok(openFn, 'open() found');
  assert.match(openFn, /maybeRunStartupQuietSyncs/);
  assert.doesNotMatch(openFn, /runQuietLocalJsonlSyncs/);
  const viewFn =
    panel.match(/function setViewMode\(mode\) \{[\s\S]*?\r?\n\}\r?\n\r?\n\/\*\* Doubao-like/)?.[0] || '';
  assert.ok(viewFn, 'setViewMode() found');
  assert.match(viewFn, /maybeRunStartupQuietSyncs/);
  assert.doesNotMatch(viewFn, /runQuietLocalJsonlSyncs/);
}
assert.equal((panel.match(/wrapJsonlDirEntry\(entry\)/g) || []).length >= 4, true);
assert.match(panel, /stampKey: AUTO_LOCAL_JSONL_AT_KEY/);
assert.match(panel, /stampKey: AUTO_WB_JSONL_AT_KEY/);
assert.match(panel, /stampKey: AUTO_DSH_JSONL_AT_KEY/);
assert.match(panel, /stampKey: AUTO_MM_JSONL_AT_KEY/);
assert.match(panel, /stampKey: AUTO_CLAUDE_JSONL_AT_KEY/);
assert.match(panel, /stampKey: AUTO_CURSOR_JSONL_AT_KEY/);
assert.match(panel, /stampKey: AUTO_CODEBUDDY_JSONL_AT_KEY/);
assert.match(panel, /from '\.\/saved-codex-resolve\.js'/);
assert.match(panel, /resolveCodexSessionsRoot/);
assert.match(panel, /CODEX_SOURCE_KEY = 'lookon_memory_source_codex'/);
assert.match(panel, /paintCodexReauthBanner/);
assert.doesNotMatch(panel, /clipboard\.writeText\(codexSessionsPathHint/);
// After 清空会话记忆: stamps must die with fingerprints, and empty library must re-read.
assert.match(panel, /libraryHasLocalSessionsForStamp/);
assert.match(panel, /platformsForStampKey/);
assert.match(
  panel,
  /chrome\.storage\.local\.remove\(\[\s*JSONL_FP_KEY[\s\S]*?AUTO_WB_JSONL_AT_KEY/,
);
// Clear must arm a hold so quiet auto-sync does not instantly restore ChatGPT/Codex.
assert.match(panel, /MEMORY_CLEAR_HOLD_KEY = 'lookon_memory_clear_hold_v1'/);
assert.match(panel, /async function armMemoryClearHold/);
assert.match(panel, /async function wipeMemoryUiCaches/);
assert.match(panel, /if \(await isMemoryClearHoldActive\(\)\) return/);
assert.match(panel, /await armMemoryClearHold\(\)/);
assert.match(panel, /await wipeMemoryUiCaches\(\)/);
assert.match(panel, /_rescanOnce/);
assert.match(panel, /!hasLocalSessions/);
// underImported (files>>sessions) caused infinite full re-imports — must stay gone.
assert.doesNotMatch(panel, /underImported/);
assert.match(panel, /countLocalSessionsForStamp/);
assert.match(panel, /createdSessions/);
assert.match(panel, /__session__/);
assert.match(panel, /ensureDirPermission/);
assert.match(panel, /trackCodex: true/);
assert.match(panel, /codexAwaitingGesture/);
assert.match(panel, /reviveLocalJsonlPermissions/);
assert.match(panel, /Do NOT persist needsReauth/);
assert.doesNotMatch(
  panel,
  /if \(!interactive\) \{\s*await markDenied\(\);/,
);
assert.match(panel, /JSONL_PARSE_REV/);
assert.match(panel, /replaceMessages:\s*true/);

console.log('saved jsonl incremental sync: markers passed');
