/** node tests/test-saved-agent-rail.mjs — lazy agent rail + hero sync/manage */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const panel = readFileSync(new URL('../src/saved/saved-panel.js', import.meta.url), 'utf8');
const page = readFileSync(new URL('../src/saved/saved-page.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../sidepanel.html', import.meta.url), 'utf8');
const bg = readFileSync(new URL('../src/saved/saved-background.js', import.meta.url), 'utf8');
const side = readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8');
const i18n = readFileSync(new URL('../src/i18n/i18n.js', import.meta.url), 'utf8');

assert.match(panel, /MEMORY_VISITED_AGENTS_KEY/);
assert.match(panel, /visited_agents_v2/);
assert.match(panel, /paintHeroSourceActions/);
assert.match(panel, /btnSavedHeroSync/);
assert.match(panel, /openAgentSourceMenu/);
assert.match(panel, /btnTranscriptManage/);
assert.match(panel, /syncAllConnectedSources/);
assert.match(panel, /syncWebDomForFamily/);
assert.match(panel, /syncAgentFamily/);
assert.match(panel, /buildFamilySourcesView/);
assert.match(panel, /conversationActivityMs|conversationFilterMs/);
assert.match(panel, /conversationWhenLabel/);
assert.match(panel, /withWeb:\s*true/);
assert.match(panel, /agentHeroConnectHint|agentHeroSyncConnect/);
assert.match(panel, /Hero sync =「更新」|never「连接电脑版」/);
assert.match(panel, /has-update/);
assert.match(panel, /scheduleHeroSyncHintRefresh|refreshHeroSyncHint/);
assert.match(panel, /LOCAL_CONNECT_RETIRED/);
assert.match(panel, /heroSyncHintSuppressUntil/);
assert.match(panel, /onHeroManageClick[\s\S]*openManage/);
assert.match(panel, /sheetSaved stacks above sheetPrefs|panel\.hidden = true/);
assert.match(panel, /scrollToAddAgents[\s\S]*agentAddEmpty|savedAgentAddInline/);
assert.match(panel, /MEMORY_ONBOARD_KEY|lookon_memory_onboarded_v1/);
assert.match(panel, /paintMemoryOnboard/);
assert.match(panel, /openPicker:\s*true/);
assert.match(panel, /Never auto-copy path/);
// Codex reauth / compat pick: queue path onto clipboard before opening the picker.
assert.match(panel, /function queueCopyPathHint/);
assert.match(panel, /\bqueueCopyPathHint\(/);
// Windows Codex guide: open compat picker and return (do not false-no-match).
{
  const start = panel.indexOf('async function connectGuidePickFolder');
  const end = panel.indexOf('function openSourceMenu', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(
    body,
    /type === 'codex'[\s\S]*?preferJsonlCompatDirectoryPicker\(\)[\s\S]*?openJsonlDirectoryCompatPicker\('codex'\)[\s\S]*?return;/,
  );
}
assert.match(panel, /codexDirCompatCopied|已复制 \{path\}/);
assert.match(panel, /intent:\s*'change',\s*autoPick:\s*true/);
assert.match(panel, /Wrong pick must not wipe|keep previous connection intact/i);
assert.match(panel, /customSourcesForFamily/);
assert.match(panel, /Always sync custom locals for this family/);
// ConnectGuide must surface prefs (lives under sheetPrefs; gear/transcript hide it).
{
  const start = panel.indexOf('async function openConnectGuide');
  const end = panel.indexOf('function connectGuidePickFiles', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /openManage\(\s*\{\s*focusFamily:/);
  assert.match(body, /connectGuideCopiedStatus|connectGuideCopyFailed/);
}
// After folder/db link: auto-return to 管理 AI (close guide + paint sources).
{
  assert.match(panel, /function finishConnectGuideSuccess/);
  assert.match(panel, /finishConnectGuideSuccess\('workbuddy'\)/);
  assert.match(panel, /finishConnectGuideSuccess\('cursor'\)/);
  assert.match(panel, /saveWbDirHandle[\s\S]*?finishConnectGuideSuccess\('workbuddy'\)/);
}
// Guide: show step lines when present; never show files+folder together; CSS respects [hidden].
{
  const stepsStart = panel.indexOf('function paintConnectGuideSteps');
  const stepsEnd = panel.indexOf('function pathHintFromGuide', stepsStart);
  const steps = stepsStart >= 0 && stepsEnd > stepsStart ? panel.slice(stepsStart, stepsEnd) : '';
  assert.match(steps, /stepsEl\.hidden\s*=\s*lines\.length\s*===\s*0/);
  const paintStart = panel.indexOf('function paintConnectGuide(');
  const paintEnd = panel.indexOf('async function openConnectGuide', paintStart);
  const paint = paintStart >= 0 && paintEnd > paintStart ? panel.slice(paintStart, paintEnd) : '';
  assert.match(paint, /hintEl\.hidden\s*=\s*!tip/);
  assert.match(paint, /Exactly one primary action|never show files \+ folder/i);
  const css = readFileSync(new URL('../src/saved/saved-panel.css', import.meta.url), 'utf8');
  assert.match(css, /\.saved-manage-row\[hidden\]/);
  assert.match(css, /\.saved-connect-tip|savedConnectGuideSelectHint/);
}
{
  const start = panel.indexOf('async function runSourceAction');
  const end = panel.indexOf('async function loadCodexSource', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /act === 'changeDir'/);
  // Reauth / 更换目录: same-click autoPick (copy path + open picker).
  assert.match(
    body,
    /openConnectGuide\(source\.type,\s*\{\s*intent:\s*'change',\s*autoPick:\s*true\s*\}\)/,
  );
  // Manage「立即同步」on Windows one-shot jsonl: open compat picker before awaits.
  assert.match(body, /preferJsonlCompatDirectoryPicker\(\)/);
  assert.match(
    body,
    /openJsonlDirectoryCompatPicker\(source\.type,\s*\{\s*sourceId:\s*source\.id\s*\}\)/,
  );
  assert.match(body, /isJsonlCompatDirectoryType/);
}
// Sync Now paste hint stays next to the button (clipboard path for address bar).
assert.match(panel, /function flashCompatPasteHint/);
assert.match(panel, /syncNowPathCopiedBtn|已复制 · 去粘贴/);
assert.match(panel, /flashCompatPasteHint\(\{\s*sourceId:\s*id,\s*tip,\s*copied\s*\}\)/);
{
  const css = readFileSync(new URL('../src/saved/saved-panel.css', import.meta.url), 'utf8');
  assert.match(css, /\.saved-agent-fact-progress\.is-paste-hint/);
  assert.match(css, /\.saved-sources-btn\.is-agent\.is-primary\.is-copied/);
}
// Manage Sync Now must not scroll the page to #savedManageStatus (below「添加 AI」).
{
  const start = panel.indexOf('function status(text');
  const end = panel.indexOf('async function waitForImportIdle', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /savedManageStatus/);
  assert.match(body, /never scrollIntoView/);
  assert.doesNotMatch(body, /\.scrollIntoView/);
}
// Custom catalog uses agent.png — never Codex.png cloud.
assert.match(panel, /custom:\s*'agent\.png'/);
assert.match(panel, /never Codex\.png/);
{
  const css = readFileSync(new URL('../src/saved/saved-panel.css', import.meta.url), 'utf8');
  // Connect CTA is a solid primary button; status tip stays borderless text.
  assert.match(css, /\.saved-connect-cta\s*\{[^}]*background:\s*var\(--primary\)/s);
  assert.match(css, /\.saved-connect-cta-ico/);
  assert.match(css, /Passive tip|never competes with the CTA/i);
  assert.match(css, /\.saved-connect-status\s*\{[^}]*background:\s*transparent/s);
  assert.match(css, /\.saved-connect-status\.is-ok\s*\{[^}]*background:\s*transparent/s);
}
assert.match(html, /saved-connect-cta-ico/);
assert.match(html, /id="btnConnectGuidePickFolder"[\s\S]*?saved-connect-cta-ico/);
// pickNamedDirectory: acceptPickedSessionDir (content required); never clearHandle on reject.
// showDirectoryPicker must run before any await (user activation).
{
  const start = panel.indexOf('async function pickNamedDirectory');
  const end = panel.indexOf('async function importClaudeFiles', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /acceptPickedSessionDir/);
  assert.match(body, /hasSessionFiles:\s*contentCheck/);
  assert.match(body, /dirHasJsonlQuick/);
  assert.doesNotMatch(body, /await clearHandle\(\)/);
  assert.doesNotMatch(body, /!nameOk\s*&&\s*!contentOk/);
  const pickerIdx = body.indexOf('showDirectoryPicker');
  const loadPrevAwait = body.search(/await\s+loadPrev\s*\(/);
  assert.ok(pickerIdx >= 0, 'pickNamedDirectory opens showDirectoryPicker');
  assert.ok(
    loadPrevAwait < 0 || loadPrevAwait > pickerIdx,
    'must not await loadPrev before showDirectoryPicker',
  );
}
// WorkBuddy / DSH / MiniMax: same gesture rule — no await before showDirectoryPicker.
{
  for (const [name, loadFn] of [
    ['pickWbDirectory', 'loadWbDirHandle'],
    ['pickDshDirectory', 'loadDshDirHandle'],
    ['pickMmDirectory', 'loadMmDirHandle'],
  ]) {
    const start = panel.indexOf(`async function ${name}`);
    const end = panel.indexOf('\nasync function ', start + 10);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    const pickerIdx = body.indexOf('showDirectoryPicker');
    const loadAwait = body.search(new RegExp(`await\\s+${loadFn}\\s*\\(`));
    assert.ok(pickerIdx >= 0, `${name} opens showDirectoryPicker`);
    assert.ok(
      loadAwait < 0 || loadAwait > pickerIdx,
      `${name} must not await ${loadFn} before showDirectoryPicker`,
    );
    assert.match(body, /NotAllowedError/, `${name} handles gesture burn`);
  }
}
// AppData DB sources: Hero Update never opens a chooser after awaits.
assert.match(panel, /tryOpenManualImportPicker|isAppDataFilePickSource/);
assert.match(panel, /File chooser dialog can only be shown with a user activation/);
{
  for (const name of [
    'importCursorDirectoryFlow',
    'importOpencodeDirectoryFlow',
    'importOrcaDirectoryFlow',
    'importMarvisDirectoryFlow',
  ]) {
    const start = panel.indexOf(`async function ${name}`);
    const end = panel.indexOf('\nasync function ', start + 10);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    assert.match(body, /statusLocalReauth/, `${name} soft-reauth on Update`);
    assert.match(body, /if\s*\(\s*forcePick\s*\)/, `${name} forcePick branch`);
    // Non-forcePick path must not fall through to FilePickFlow after awaits.
    const forcePickBlock = body.match(/if\s*\(\s*forcePick\s*\)\s*\{[\s\S]*?\n\s*\}/);
    assert.ok(forcePickBlock, `${name} has forcePick early return`);
  }
}
// Precise db+wal multi-select — never webkitdirectory (Chrome「上传数千文件」scare).
{
  for (const name of [
    'importCursorFilePickFlow',
    'importOpencodeFilePickFlow',
    'importOrcaFilePickFlow',
    'importMarvisFilePickFlow',
  ]) {
    const start = panel.indexOf(`async function ${name}`);
    const end = panel.indexOf('\nasync function ', start + 10);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    assert.match(body, /directory:\s*false/, `${name} uses file multi-select`);
    assert.doesNotMatch(body, /directory:\s*true/, `${name} must not webkitdirectory`);
  }
}
assert.match(html, /saved-sources-btn is-agent/);
assert.match(html, /管理 AI|agentManageTitle|lblManageAiTitle/);
assert.match(bg, /LOCAL_TRUTH_PLATFORMS|isLocalTruthPlatformConnected|local_truth/);
assert.match(bg, /createIfMissing:\s*!quiet/);
assert.doesNotMatch(bg, /if\s*\(\s*!msg\.force\s*&&\s*\(await isLocalTruthPlatformConnected/);
assert.match(panel, /Visit-driven rail|never preload every agent icon/i);
assert.match(panel, /Do not seed icons from every saved session/);
assert.doesNotMatch(panel, /Any saved session should surface its product icon/);
assert.doesNotMatch(panel, /Video platforms always stay discoverable/);
// Rail order must include newly added local/web families or their icons never paint.
assert.match(
  panel,
  /const order = \[[^\]]*'(?:claude|qwen|cursor|codebuddy)'[^\]]*'(?:claude|qwen|cursor|codebuddy)'[^\]]*'(?:claude|qwen|cursor|codebuddy)'[^\]]*'(?:claude|qwen|cursor|codebuddy)'[^\]]*\]/s,
);
assert.match(panel, /'claude'/);
assert.match(panel, /'qwen'/);
assert.match(panel, /qwenProjectsPathHint[\s\S]*?return '%USERPROFILE%\\\\\.qwen\\\\projects'/);
// Claude dual-source: local JSONL + Session API (Codex/ChatGPT-style).
assert.match(panel, /if \(family === 'claude'\) return 'claude'/);
assert.match(panel, /webPlatformsForFamily[\s\S]*?'claude'/);
assert.match(panel, /clearClaudeDirHandle/);
assert.doesNotMatch(panel, /purgedClaudeLocal/);
assert.match(html, /id="savedClaudeFiles"/);
assert.match(
  panel,
  /savedClaudeFiles[\s\S]*?importClaudeFiles[\s\S]*?input\.value\s*=\s*''/,
);
assert.match(panel, /type === 'claude'[\s\S]*?importClaudeDirectoryFlow\(\{\s*forcePick:\s*true/);
assert.match(panel, /source\.type === 'claude'[\s\S]*?clearClaudeDirHandle/);
// Click sync → local then Miyo-style session API.
assert.match(panel, /syncClaudeSessionApi/);
assert.match(panel, /saved:memorySyncClaudeApi/);
assert.match(panel, /fam === 'claude'[\s\S]*?syncClaudeSessionApi/);
assert.match(panel, /needLogin|emptyMemoryClaude/);
assert.match(panel, /paintClaudeSyncBanner/);
assert.match(panel, /savedClaudeSyncBanner|btnClaudeSyncBanner/);
assert.match(html, /id="savedClaudeSyncBanner"/);
assert.match(html, /id="btnClaudeSyncBanner"/);
assert.match(panel, /focusFamily:\s*fam !== 'all' \? fam : ''/);
assert.match(panel, /claudeSyncBanner/);
// Open library: startup quiet local JSONL only — no Session API on open path.
{
  const openStart = panel.indexOf('async function open(');
  const openEnd = panel.indexOf('async function importDroppedFile', openStart);
  const openBody = openStart >= 0 && openEnd > openStart ? panel.slice(openStart, openEnd) : '';
  assert.match(openBody, /maybeRunStartupQuietSyncs/);
  assert.doesNotMatch(openBody, /syncClaudeSessionApi/);
}
{
  const start = panel.indexOf('async function maybeRunStartupQuietSyncs');
  const end = panel.indexOf('async function consumeOpenManageFlag', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /STARTUP_SYNC_DONE_KEY/);
  assert.match(body, /runQuietLocalJsonlSyncs/);
  assert.doesNotMatch(body, /syncClaudeSessionApi/);
}
assert.match(panel, /async function runQuietLocalJsonlSyncs[\s\S]*?maybeAutoSyncClaude/);
// Update path isolates local failure then still runs Session API.
// 「全部」iterates every rail agent (deferPaint) instead of only connected locals.
{
  const start = panel.indexOf('async function syncAgentFamily');
  const end = panel.indexOf('async function onHeroSyncClick', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /try\s*\{[\s\S]*?syncSourceById[\s\S]*?\}\s*catch/);
  assert.match(body, /fam === 'claude'[\s\S]*?syncClaudeSessionApi/);
  assert.match(body, /presentMemoryFamilies\(\)/);
  assert.match(body, /deferPaint:\s*true/);
  assert.match(body, /Catch open chat tabs for agents not yet on the rail/);
}
assert.match(panel, /Active agent → that family's local \+ network|every rail agent/);
// Local session rows: keep「本机保存」badge, omit stacked「电脑版」bit text.
assert.match(panel, /channelBit = sourceKind\(conv\) === 'local' \? '' : srcLab/);
assert.match(panel, /markClaudeLocalNeedAuth|needsReauth:\s*true[\s\S]*?permission:\s*'denied'/);
assert.match(panel, /function restoreLocalReauthStatusForCurrentRail/);
assert.match(panel, /statusOwnerFamily/);
// status ownership updates only when #savedStatus is actually written.
{
  const start = panel.indexOf('function status(text');
  const end = panel.indexOf('async function waitForImportIdle', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /force\s*\|\|\s*!importBusy/);
  assert.match(body, /statusOwnerFamily\s*=/);
  const writeIdx = body.indexOf('force || !importBusy');
  const ownerIdx = body.indexOf('statusOwnerFamily');
  assert.ok(writeIdx >= 0 && ownerIdx > writeIdx, 'statusOwnerFamily only after actual write gate');
}
assert.match(panel, /setImportChip[\s\S]*?done[\s\S]*?restoreLocalReauthStatusForCurrentRail/);
assert.match(panel, /paintClaudeSyncBanner[\s\S]*?restoreLocalReauthStatusForCurrentRail/);
// FS reauth must name 电脑版 / product — never bare「需要重新授权」.
assert.match(panel, /function statusLocalReauth/);
assert.match(panel, /function clearStaleFsReauthStatus/);
assert.match(panel, /agentSummaryNeedReauthNamed/);
assert.match(panel, /statusLocalReauth\('Codex',\s*'chatgpt'\)/);
assert.match(panel, /clearStaleFsReauthStatus\(\)/);
assert.match(panel, /statusOwnerFamily\s*&&\s*statusOwnerFamily\s*===\s*fam/);
assert.doesNotMatch(panel, /status\(tr\('codexStatusNeedAuth'\)\)/);
{
  const i18nSaved = readFileSync(new URL('../src/saved/saved-i18n.js', import.meta.url), 'utf8');
  assert.match(i18nSaved, /agentSummaryNeedReauthNamed/);
  assert.match(i18nSaved, /电脑版需要重新授权/);
  assert.match(i18nSaved, /desktop needs reauthorization/i);
  assert.match(i18nSaved, /agentLocalClaudeTitle/);
}
// Success uses chip only (no twin #savedStatus card); banner hides when sessions exist.
assert.match(panel, /clearStatusIfMatches|clearSavedStatusCard/);
assert.match(panel, /clearSavedStatusCard/);
assert.match(panel, /isImportProgressChipVisible|One card only/);
assert.match(panel, /runLocalReauthForFamily|is-reauth/);
assert.match(panel, /Chip only \(auto-hides\)|never twin with #savedStatus/);
assert.match(panel, /hasClaudeSessions|forceShow/);
assert.match(panel, /banner\.hidden = !onClaude \|\| chipBusy/);
assert.match(panel, /type === 'qwen'\s*\?\s*qwenDirName/);
assert.match(panel, /type === 'cursor'\s*\?\s*cursorDirName/);
assert.match(panel, /type === 'codebuddy'\s*\?\s*codebuddyDirName/);
assert.match(panel, /wiped displayName|Keep linked folder name for every builtin/i);
assert.ok(
  existsSync(new URL('../icons/providers/Claude.png', import.meta.url)),
  'Claude.png',
);
assert.ok(
  existsSync(new URL('../icons/providers/Qwen.png', import.meta.url)),
  'Qwen.png',
);
assert.match(panel, /preferActiveTabAgentFilter|familyFromTabUrl/);
assert.match(panel, /LookonSavedCore\.platformFromUrl/);
assert.match(side, /paintSavedEntryIcon|refreshSavedEntryIcon/);
assert.match(side, /SAVED_ENTRY_LOOKON_HTML|saved-entry-ico/);
assert.match(side, /queryActiveBrowserTab/);
assert.match(side, /lastFocusedWindow/);
assert.match(side, /lookon_active_tab/);
assert.match(side, /LookonSavedCore\.platformFromUrl|LookonSavedCore\.AGENTS/);
assert.match(side, /savedEntryRefreshVersion/);
assert.match(side, /Never fall back to stale pageSnap|encodeURIComponent\(file\)/);
assert.match(side, /chrome\.tabs\.onActivated\.addListener\(\(\) => \{\s*refreshSavedEntryIcon\(\)/);
assert.match(side, /windows\.onFocusChanged/);
{
  const iconFn = side.indexOf('async function refreshSavedEntryIcon');
  const bindTry = side.search(/\r?\ntry \{\r?\nif \(btnModelPick\)/);
  assert.ok(iconFn >= 0 && bindTry > iconFn, 'refreshSavedEntryIcon must be outside bind try');
}
// Icon must follow active tab only — not paintPageHead / historical session titles.
{
  const headStart = side.indexOf('function paintPageHead');
  const headEnd = side.indexOf("const logEl = document.getElementById('log')");
  const headFn = headStart >= 0 && headEnd > headStart ? side.slice(headStart, headEnd) : '';
  assert.ok(headFn.includes('function paintPageHead'));
  assert.doesNotMatch(headFn, /paintSavedEntryIcon|refreshSavedEntryIcon/);
}
assert.match(html, /saved-entry-ico/);
const sw = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
assert.match(sw, /pushActiveTabToSidepanels/);
assert.match(sw, /lookon_active_tab/);
assert.doesNotMatch(panel, /Always show product families so tabs stay discoverable/);
assert.doesNotMatch(html, /id="savedAgentContext"/);
assert.doesNotMatch(html, /id="btnSavedStorageManage"/);
assert.doesNotMatch(html, /id="btnPrefsOpenMemoryManage"/);
assert.doesNotMatch(html, /id="savedManage"/);
assert.match(html, /id="btnSavedHeroSync"/);
assert.match(html, /id="btnSavedHeroManage"/);
assert.match(html, /id="savedSourcesSummary"|id="savedSourcesList"/);
assert.match(html, /id="savedMemoryOnboard"/);
assert.match(html, /id="btnMemoryOnboardAdd"/);
assert.match(html, /id="btnTranscriptManage"/);
assert.match(html, /id="prefsMemoryHub"/);
assert.match(html, /id="savedSourcesList"/);
assert.match(html, /data-pref-page="memory"/);
// Auto web memory is always-on; copy lives in i18n (no prefs checkbox / html data-i18n required).
assert.match(i18n, /autoWebMemorySub:/);
assert.doesNotMatch(html, /id="chkMemoryAutoWeb"/);
// 「添加 AI」is inline on the outer manage page; SourcePicker is manual/custom only.
assert.match(panel, /function scrollToAddAgents/);
assert.match(panel, /savedAgentAddInline|lblAgentAdd/);
// Add-AI CTA scrolls inline catalog (openManage / openPicker), not a dedicated btnSourcesAdd.
assert.match(panel, /if\s*\(\s*openPicker\s*\)\s*\{\s*scrollToAddAgents\(\)/);
assert.doesNotMatch(
  panel,
  /getElementById\('btnSourcesAdd'\)[\s\S]{0,280}?openSourcePicker\(\)/,
);
// Legacy toolbar was removed; add-AI lives inline on the manage page.
assert.doesNotMatch(html, /id="savedSourcesToolbar"/);
// Local add is themed inline: smart detect + JSONL folders + databases (no footer link).
assert.match(panel, /data-smart-custom-import/);
assert.match(panel, /splitLocalCatalogByTheme|agentThemeLocalJsonl|agentThemeLocalDb/);
assert.doesNotMatch(panel, /saved-agent-manual-link/);
assert.match(panel, /savedSourcePickerTitle[\s\S]*?sourcesAddTitle/);
assert.match(panel, /same path as catalog|scroll to catalog|manual\/custom only|inline on the outer/i);
assert.match(panel, /action === 'add'/);
assert.match(panel, /isAddableChatFamily|VIDEO_FAMILIES|isVideoFamily/);
// Catalog uses badge kind classes (is-web / is-local), not a legacy is-catalog mark.
assert.match(panel, /saved-agent-catalog-row|catalogSyncBadge/);
assert.match(panel, /Catalog rows: compact|catalogSyncBadge|is-compact/);
assert.match(panel, /agentCatalogBadgeWeb|网络自动同步/);
assert.match(panel, /agentCatalogBadgeLocal|本地同步/);
assert.match(panel, /agentAddLead|saved-agent-add-lead/);
assert.match(panel, /data-demo-tab|is-separate|showLocal/);
assert.match(panel, /Once local import capability is linked|offerType = !linked\.length/);
{
  const css = readFileSync(new URL('../src/saved/saved-panel.css', import.meta.url), 'utf8');
  assert.match(css, /saved-agent-catalog-grid/);
  assert.match(css, /auto-fit|@container saved-sources/);
  assert.match(css, /saved-agent-add-lead/);
  assert.match(css, /saved-agent-demo-switch|is-separate/);
  assert.match(css, /saved-mine-chip/);
}
assert.match(panel, /renderLocalStatus|renderWebActions|agentLocalOptionalTitle/);
assert.match(panel, /filesPrimary|One primary action from adapter mode/);
assert.match(panel, /Per-agent detail by situation|never two equal/);
// Linked local: one primary verb (sync/reauth) + ⋯ — changeDir / ChatGPT export not peer buttons.
{
  const localStatus =
    panel.match(/function renderLocalStatus\([\s\S]*?\n\}\n\n\/\*\* Not connected/)?.[0] ||
    panel.match(/function renderLocalStatus\([\s\S]*?\n\}\n\n\/\*\* Not connected: one CTA/)?.[0] ||
    '';
  assert.ok(localStatus, 'renderLocalStatus found');
  assert.match(localStatus, /data-source-act-inline="sync"/);
  assert.match(localStatus, /data-source-menu=/);
  assert.doesNotMatch(localStatus, /data-source-act-inline="changeDir"/);
  assert.doesNotMatch(localStatus, /saved-agent-fact-method/);
}
assert.match(panel, /linkedLocal:\s*linked\.length\s*>\s*0/);
assert.match(panel, /data-source-act="chatgptExport"/);
assert.match(html, /data-source-act="chatgptExport"[^>]*hidden/);
// Compact ⋯: hide path/files/rename (Sync Now already copies + picks).
{
  const start = panel.indexOf('function openSourceMenu');
  const end = panel.indexOf('function closeSourceMenu', start);
  const body = start >= 0 && end > start ? panel.slice(start, end) : '';
  assert.match(body, /copyPath.*importFiles.*rename|for \(const act of \['copyPath'/s);
  assert.match(body, /row\.hidden = !!compact/);
}
assert.match(panel, /source\.type !== 'codex'/);
// 我的 Agent: one compact chip row + detail panel (no duplicate icon strip).
assert.match(panel, /function renderMineAgents/);
assert.match(panel, /saved-mine-tabs/);
assert.match(panel, /saved-mine-chip|saved-paired-chip/);
assert.match(panel, /data-agent-mine-tab/);
assert.match(panel, /saved-mine-panel/);
assert.doesNotMatch(panel, /function renderPairedAgentsStrip/);
// 会话库管理 folder icon (not gear / sun) on hero manage only.
{
  const heroManage = html.match(/id="btnSavedHeroManage"[\s\S]*?<\/button>/)?.[0] || '';
  assert.match(heroManage, /M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8/);
  assert.doesNotMatch(heroManage, /M12 3v2M12 19v2/);
  assert.doesNotMatch(heroManage, /M19\.4 15a1\.65 1\.65/);
}
assert.match(side, /syncPrefsMemoryPage/);
assert.match(side, /LookonOpenPrefsPage/);
assert.match(i18n, /autoWebMemory:/);
assert.match(i18n, /autoWebMemorySub:/);
assert.match(page, /markCurrentAgentVisited/);
assert.match(page, /memoryForceSnapshot|forceMemorySnapshot/);
assert.match(page, /runMemorySnapshot\(\{\s*force:\s*true/);
assert.match(bg, /lookon_memory_visited_agents_v2/);
assert.match(bg, /saved:memorySyncWeb|syncWebMemoryTabs/);
assert.match(bg, /FAMILY_WEB_PLATFORMS/);
// Scheme A: DeepSeek web and DeepSeek Harness are separate rail families.
assert.match(panel, /dsh:\s*\{[\s\S]*?platforms:\s*\['dsh'\]/);
assert.match(panel, /deepseek:\s*\{[\s\S]*?platforms:\s*\['deepseek'\]/);
assert.doesNotMatch(panel, /platforms:\s*\['deepseek',\s*'dsh'\]/);
assert.doesNotMatch(panel, /if \(v === 'dsh'\) return 'deepseek'/);
assert.doesNotMatch(panel, /if \(type === 'dsh'\) return 'deepseek'/);
assert.doesNotMatch(page, /if \(id === 'dsh'\) return 'deepseek'/);
assert.doesNotMatch(bg, /if \(fam === 'dsh'\) fam = 'deepseek'/);
assert.match(panel, /dsh:\s*'Dsh\.png'/);
assert.match(panel, /is-mono-ink/);
assert.match(panel, /emptyMemoryDsh/);
assert.match(panel, /function quoteMessageToLookon/);
assert.match(panel, /function messageQuoteText/);
assert.match(panel, /tr\('reviewQuote'\) \|\| '继续追问'/);
assert.match(panel, /type:\s*'selection_ask'/);
assert.match(panel, /draft:\s*true/);
assert.match(panel, /preserveTranscript:\s*true/);
assert.match(panel, /function paintSessionList/);
assert.match(panel, /function paintSessionItem/);
assert.match(panel, /function sessionPlatformIconHtml/);
assert.match(panel, /function sourceIconHtml/);
assert.match(panel, /SVG\.sourceWeb/);
assert.match(panel, /SVG\.sourceLocal/);
assert.match(panel, /saved-session-item-ico/);
assert.match(panel, /minimax:\s*\{\s*label:\s*'MiniMax'/);
assert.doesNotMatch(panel, /label:\s*'MiniMax\s*\/\s*Mavis'/);
assert.match(panel, /function captureScroll/);
assert.ok(
  existsSync(new URL('../icons/providers/Dsh.png', import.meta.url)),
  'Dsh.png',
);
assert.ok(
  existsSync(new URL('../icons/providers/MiniMax.png', import.meta.url)),
  'MiniMax.png',
);
assert.ok(
  existsSync(new URL('../icons/providers/Perplexity.png', import.meta.url)),
  'Perplexity.png',
);
assert.ok(
  existsSync(new URL('../icons/providers/DeepSeekHarness.png', import.meta.url)),
  'DeepSeekHarness.png',
);

const i18nSrc = readFileSync(new URL('../src/saved/saved-i18n.js', import.meta.url), 'utf8');
const sandbox = { globalThis: {} };
vm.runInNewContext(i18nSrc, sandbox);
const packs = sandbox.globalThis.LookonSavedStrings;
assert.ok(packs.zh.agentHeroConnectHint);
assert.ok(packs.en.agentHeroManage);
assert.ok(packs.zh.agentManageTitle);
assert.ok(packs.en.agentActionUpdate);
assert.doesNotMatch(String(packs.zh.agentManageLead || ''), /数据源|通道/);
const n = Object.keys(packs.zh).length;
for (const lang of Object.keys(packs)) {
  assert.equal(Object.keys(packs[lang]).length, n, `locale ${lang}`);
}

console.log('saved agent rail: ok');

{
  // Helpers live above renderAgentDetail — slice from localChannelTitle through gemini meta.
  const start = panel.indexOf('function localChannelTitle(');
  const end = panel.indexOf('function geminiAgentImportMetaLine(');
  assert.ok(start >= 0 && end > start, 'renderAgentDetail helper block');
  const render = panel.slice(start, end);
  const sandboxBase = {
    tr: (key) => key,
    escapeHtml: String,
    fillTpl: (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? ''),
    formatCodexSyncAgo: () => '刚刚',
    formatLastResultSummary: () => '新增 2',
    sourceNeedsHardReauth: (source) => !!source?.needsReauth,
    sourcePath: () => '/sessions',
    getSourceAdapter: () => ({ connectGuide: { mode: 'directory' } }),
    LOCAL_CONNECT_RETIRED: new Set(),
    localTypesForFamily: () => [],
    importBusy: false,
  };
  // Free vars like importBusy must be declared in the script text — calling the
  // returned function outside the VM does not always re-bind sandbox props.
  const detail = vm.runInNewContext(
    'var importBusy = false;\n' + render + '\nrenderAgentDetail',
    sandboxBase,
  );

  // Local-only linked: one primary sync + ⋯ (changeDir / export live in menu).
  const source = { type: 'cursor', autoSync: true, lastSyncAt: Date.now() };
  const row = {
    family: 'cursor',
    locals: [{ sourceId: 'local-1', connected: true, source, type: 'cursor' }],
  };
  const connected = detail(row);
  assert.match(connected, /saved-agent-fact is-local|data-channel="local"/);
  assert.match(connected, /data-source-act-inline="sync"/);
  assert.match(connected, /data-source-menu="local-1"/);
  assert.match(connected, /data-menu-compact="1"/);
  assert.match(connected, /新增 2|agentLocalLastSync|刚刚/);
  assert.doesNotMatch(connected, /data-source-act-inline="changeDir"/);
  assert.doesNotMatch(connected, /data-source-act-inline="toggleAuto"/);
  assert.doesNotMatch(connected, /data-agent-view-chats/);
  assert.doesNotMatch(connected, /saved-agent-fact-method/);
  assert.doesNotMatch(connected, /agentWebChannelTitle|网页自动同步/);

  source.autoSync = false;
  source.needsReauth = true;
  const denied = detail(row);
  assert.match(denied, /data-source-act-inline="reauth"/);
  assert.doesNotMatch(denied, /data-source-act-inline="sync"/);

  // Web + optional local offer (no dual equal channels).
  // ChatGPT zip export is a quiet link — does not compete with「连接本机」.
  const withOffer = vm.runInNewContext(
    'var importBusy = false;\n' + render + '\nrenderAgentDetail',
    {
      ...sandboxBase,
      localTypesForFamily: (fam) => (fam === 'chatgpt' ? ['codex'] : []),
    },
  )({
    family: 'chatgpt',
    name: 'ChatGPT',
    web: { openUrl: 'https://chatgpt.com' },
    locals: [],
  });
  assert.match(withOffer, /data-channel="web"/);
  assert.match(withOffer, /data-agent-chatgpt-export/);
  assert.match(withOffer, /saved-agent-local-link/);
  assert.doesNotMatch(withOffer, /saved-sources-btn is-agent"[^>]*data-agent-chatgpt-export/);
  assert.match(withOffer, /is-optional/);
  assert.match(withOffer, /data-agent-connect="chatgpt"/);
  assert.match(withOffer, /data-source-type="codex"/);
  assert.doesNotMatch(withOffer, /agentWebChannelTitle/);

  // Linked Codex: export leaves the primary surface (available via ⋯ instead).
  const linkedCodex = vm.runInNewContext(
    'var importBusy = false;\n' + render + '\nrenderAgentDetail',
    sandboxBase,
  )({
    family: 'chatgpt',
    name: 'ChatGPT',
    web: { openUrl: 'https://chatgpt.com' },
    locals: [
      {
        sourceId: 'codex-1',
        connected: true,
        type: 'codex',
        source: { type: 'codex', autoSync: true, lastSyncAt: Date.now(), displayName: 'sessions' },
      },
    ],
  });
  assert.match(linkedCodex, /data-source-act-inline="sync"/);
  assert.doesNotMatch(linkedCodex, /data-agent-chatgpt-export/);
  assert.doesNotMatch(linkedCodex, /data-source-act-inline="changeDir"/);
}
