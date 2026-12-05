/** node tests/test-saved-gemini-import-wire.mjs — wiring + boundary asserts (no live RPC). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const bg = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
const panel = readFileSync(join(dir, 'src/saved/saved-panel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const store = readFileSync(join(dir, 'src/saved/saved-memory-store.js'), 'utf8');
const i18n = readFileSync(join(dir, 'src/saved/saved-i18n.js'), 'utf8');

{
  assert.match(bg, /from '\.\/saved-gemini-api\.js'/);
  assert.match(bg, /upsertConversation/);
  assert.match(bg, /importGeminiRpcHistoryBatch/);
  assert.match(bg, /ensureGeminiTab\(\{\s*createIfMissing/);
  assert.match(bg, /active:\s*false/);
  assert.match(bg, /saved:memoryImportGeminiHistory/);
  assert.match(bg, /saved:memoryImportGeminiPause/);
  assert.match(bg, /saved:memoryImportGeminiStatus/);
  assert.match(bg, /lookon_gemini_rpc_import_meta_v1/);
  assert.match(bg, /importedRemoteUpdatedAt/);
  assert.match(bg, /discoveredRemoteUpdatedAt/);
  assert.match(bg, /importStatus:\s*'pending'/);
  assert.match(bg, /awaiting_update/);
  assert.match(bg, /GEMINI_UNKNOWN_BUCKET|__ephemeral__/);
  assert.match(bg, /replaceMessages:\s*true/);
  assert.match(bg, /assertBodyIntegrity/);
  assert.match(bg, /shouldFetchGeminiBodiesAfterList/);
  // List pause must consult the helper before skipping body (no bare early-return
  // on stats.paused alone after the queue is built).
  {
    const start = bg.indexOf('async function importGeminiRpcHistoryBatch');
    const end = bg.indexOf('async function pauseGeminiRpcImport', start);
    const body = start >= 0 && end > start ? bg.slice(start, end) : '';
    assert.match(body, /shouldFetchGeminiBodiesAfterList\s*\(/);
    assert.match(body, /listPauseReason/);
    // Body phase still runs when helper says fetch (not only when !stats.paused).
    assert.match(body, /if\s*\(\s*stats\.paused\s*&&\s*!fetchBodies\s*\)/);
    assert.match(body, /preferExternalIds|preferIds/);
  }
  assert.match(bg, /preferExternalIds/);
  assert.match(bg, /markGeminiBodyRateLimit|coolUntil/);
  assert.match(bg, /GEMINI_BODY_BATCH_SLOW|rateStrikes/);
  // Busy lock must still report discovered/imported watermarks for the chip.
  assert.match(bg, /error:\s*'busy'[\s\S]*discovered/);
  // Quiet path must not create Gemini tabs for DOM sync — ensureGeminiTab only for import.
  assert.match(bg, /createIfMissing:\s*false|if \(!createIfMissing\) return null/);
  // SW chrome.alarms own background resume after rate-limit / panel close.
  assert.match(bg, /GEMINI_IMPORT_ALARM|lookon_gemini_rpc_import_wake/);
  assert.match(bg, /chrome\.alarms\.onAlarm/);
  assert.match(bg, /scheduleGeminiImportWake|armGeminiImportAfterBatch/);
  assert.match(bg, /wakeGeminiImportBackground|resumeGeminiImportIfNeeded/);
  assert.match(bg, /autoRun/);
  assert.match(bg, /geminiImportWakeDelayMs/);
  assert.match(bg, /computeGeminiRateCoolMs|zeroProgressStrikes/);
  assert.match(bg, /GEMINI_ZERO_PROGRESS_FLOOR_MS|GEMINI_POST_COOL_SETTLE_MS/);
  // After N zero-progress 1096 wakes, stop autoRun (no endless 15m loop).
  assert.match(bg, /GEMINI_ZERO_PROGRESS_STOP|rate_exhausted/);
  assert.match(bg, /pauseReason\s*=\s*['"]rate_exhausted['"]/);
  // Busy retries must consult coolUntil (not a bare short busy delay).
  assert.match(bg, /error === 'busy'[\s\S]*coolUntil/);
}

{
  assert.match(panel, /async function importGeminiHistory/);
  assert.match(panel, /saved:memoryImportGeminiHistory/);
  assert.match(panel, /paintGeminiImportBanner/);
  assert.match(panel, /paintGeminiImportProgressChip/);
  assert.match(panel, /geminiImportRunning/);
  assert.match(panel, /isGeminiRetryablePause/);
  assert.match(panel, /isGeminiHardStopPause/);
  assert.match(panel, /geminiImportStoppedPending|未在后台抓取/);
  assert.match(panel, /geminiAgentImportMetaLine|geminiImportAgentPending/);
  assert.match(panel, /scrollOpenSessionIntoView/);
  assert.match(panel, /data-agent-gemini-import/);
  assert.match(panel, /geminiAwaitImport/);
  assert.match(panel, /importStatus === 'pending'/);
  // Hero「更新」for Gemini must resume RPC import (not DOM-only).
  {
    const start = panel.indexOf('async function syncAgentFamily');
    const end = panel.indexOf('async function onHeroSyncClick', start);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    assert.match(body, /fam\s*===\s*['"]gemini['"]/);
    assert.match(body, /importGeminiHistory\s*\(/);
    assert.match(body, /resume:\s*true/);
    assert.match(body, /awaitWatch:\s*!deferPaint/);
    // Sync-all: other agents first, Gemini last (cool-down must not block the rail).
    assert.match(body, /id !== 'gemini'|hasGemini/);
  }
  // Chip always names Gemini; backoff quietly syncs other agents.
  assert.match(panel, /withGeminiAgentLabel|geminiAgentName/);
  assert.match(panel, /maybeSyncOtherAgentsWhileGeminiWaits/);
  assert.match(panel, /geminiImportBackoffOthers|先整理其他 Agent/);
  assert.match(panel, /geminiImportRateExhausted|rate_exhausted|exhausted/);
  // Collapse must stick during backoff polls (no forceShow every 2s).
  {
    const start = panel.indexOf('function paintGeminiImportProgressChip');
    const end = panel.indexOf('async function fetchGeminiImportMetaStatus', start);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    assert.match(body, /forceShow\s*=\s*false/);
    assert.match(body, /rateExhausted|rate_exhausted/);
  }
  {
    const start = panel.indexOf('async function watchGeminiImportProgress');
    const end = panel.indexOf('async function importGeminiHistory', start);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    assert.match(body, /rate_exhausted/);
    // Backoff / progress polls must not force-show (login/done may still force).
    const pollPaints = body.match(/paintGeminiImportProgressChip\([^)]*\{[^}]*\}/g) || [];
    for (const call of pollPaints) {
      assert.doesNotMatch(call, /forceShow:\s*true/);
    }
  }
  // Panel kicks once + watches; SW alarms own long rate-limit sleeps.
  assert.match(panel, /saved:memoryImportGeminiStatus/);
  assert.match(panel, /fetchGeminiImportMetaStatus/);
  assert.match(panel, /watchGeminiImportProgress|maybeAttachGeminiImportWatcher/);
  assert.match(panel, /autoRun:\s*true/);
  {
    const start = panel.indexOf('async function importGeminiHistory');
    const end = panel.indexOf('function customSourcesForFamily', start);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    assert.match(body, /preferExternalIds/);
    assert.match(body, /watchGeminiImportProgress/);
    assert.match(body, /paintGeminiImportProgressChip/);
    assert.match(body, /awaitWatch/);
    // Explicit user kick may forceShow; watcher polls must not.
    assert.match(body, /forceShow:\s*true/);
    assert.doesNotMatch(body, /pauseBackoffMs/);
  }
  {
    const start = panel.indexOf('function paintSessionItem');
    const end = panel.indexOf('function isNoiseMemoryUserContent', start);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    // Strip comments before asserting we never branch on messageCount===0.
    const code = body.replace(/\/\/.*$/gm, '');
    assert.doesNotMatch(code, /messageCount\s*===\s*0/);
    assert.match(code, /importStatus === 'pending'/);
  }
}

{
  assert.match(html, /id="savedGeminiImportBanner"/);
  assert.match(html, /id="btnGeminiImportBanner"/);
}

{
  assert.match(store, /discoveredRemoteUpdatedAt/);
  assert.match(store, /importedRemoteUpdatedAt/);
  assert.match(store, /importStatus/);
  assert.match(store, /accountKey/);
}

{
  assert.match(i18n, /geminiImportHistory/);
  assert.match(i18n, /geminiImportDone/);
  assert.match(i18n, /已拉取完成|已保存/);
  assert.match(i18n, /geminiImportRunningIdle|正在后台拉取对话/);
  assert.match(i18n, /geminiImportRateExhausted|限流较久/);
  assert.match(i18n, /geminiImportBackoffOthers|先整理其他 Agent/);
  assert.doesNotMatch(i18n, /会话正文/);
  assert.match(i18n, /可关闭面板|panel can close/);
}

{
  const manifest = readFileSync(join(dir, 'manifest.json'), 'utf8');
  assert.match(manifest, /"alarms"/);
}

console.log('saved-gemini-import-wire: ok');
