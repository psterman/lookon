/** Fab onboard sheet + manifest loadability. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const js = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const i18n = readFileSync(join(dir, 'src/i18n/i18n.js'), 'utf8');
const bili = readFileSync(join(dir, 'src/video/bili-panel.js'), 'utf8');
const yt = readFileSync(join(dir, 'src/video/yt-panel.js'), 'utf8');
const openvid = readFileSync(join(dir, 'src/video/openvid-panel.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

assert.match(String(manifest.version || ''), /^\d+\.\d+\.\d+/);
assert.match(String(manifest.name || ''), /过目|__MSG_extName__/);
assert.ok(!/\uFFFD/.test(JSON.stringify(manifest)));

assert.match(html, /id="sheetFabOnboard"/);
assert.match(html, /id="sheetWelcome"/);
assert.match(html, /id="sheetVidAuth"/);
assert.match(html, /id="btnVidAuthAll"/);
assert.match(html, /id="btnFabOnboardPrimary"/);
assert.match(html, /id="btnFabOnboardClose"[^>]*>\s*<svg/);
assert.match(html, /id="btnFabOnboardLater"[^>]*data-i18n="fabOnboardNext"/);
assert.match(
  js,
  /laterBtn\.onclick\s*=\s*\(\)\s*=>\s*\{[\s\S]*?enabledFab\s*=\s*false[\s\S]*?goNext\(\)/,
  '下一步 must continue fab onboard demos without enabling fab',
);
assert.match(html, /id="fabOnboardDemo"/);
assert.doesNotMatch(html, /id="homeGuide"/);
assert.doesNotMatch(html, /id="homeSyncDemo"/);
assert.doesNotMatch(html, /id="homeVideoDemo"/);
assert.doesNotMatch(html, /id="welcomeGuides"/);
assert.match(html, /id="pageFabDemo"/);
assert.match(html, /pfab-stage/);
assert.match(html, /data-fab-demo-view="commands"/);
assert.match(html, /data-fab-demo-view="video"/);
assert.match(html, /data-fab-demo-view="sidebar"/);
assert.doesNotMatch(html, /data-fab-demo-view="catalog"/);
assert.match(html, /id="fabOnboardHd"/);
assert.match(html, /id="fabOnboardNote"/);
assert.match(html, /id="fabOnboardPages"/);
assert.match(html, /data-fab-page="commands"/);
assert.match(html, /data-fab-page="video"/);
assert.match(html, /data-fab-page="sidebar"/);
assert.doesNotMatch(html, /data-fab-page="catalog"/);
assert.doesNotMatch(html, /data-fab-demo-tab/);
assert.doesNotMatch(html, /fabOnboardGuides/);
assert.doesNotMatch(html, /id="welcomeTrySites"/);
assert.doesNotMatch(html, /id="fabOnboardTrySites"/);
assert.doesNotMatch(html, /data-fab-demo-view="sites"/);
assert.match(html, /fab-sync-demo/);
assert.match(html, /fab-ai-browser/);
assert.match(html, /fab-ai-chrome/);
assert.match(html, /fab-ai-omnibox/);
assert.match(html, /fab-ai-tabs/);
assert.match(html, /fab-sync-rail/);
assert.match(html, /data-fab-sync-agent/);
assert.match(js, /SYNC_CHATS/);
assert.match(js, /syncHosts/);
assert.doesNotMatch(js, /SYNC_SAMPLES/);
assert.match(html, /bili-nosub-tips/);
assert.match(i18n, /vidIdleTitle/);
assert.match(i18n, /vidIdleAiTitle/);
assert.match(i18n, /vidSubsIdle/);
assert.match(html, /fab-video-sync/);
assert.match(html, /fab-video-capbar/);
assert.match(html, /fabOnboardVideoRail/);
assert.match(html, /fabOnboardVideoPeek/);
assert.match(html, /fab-video-catalog-page/);
assert.match(
  html.match(/class="fab-sync-rail"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<div class="fab-demo-view is-video"/)?.[0] ||
    html.match(/class="fab-sync-rail"[\s\S]{0,800}/)?.[0] ||
    '',
  /fabOnboardSyncList[\s\S]*fabOnboardSyncDots/,
  'AI catalog demo: snippets left, glow rail dots right',
);
assert.match(html, /id="savedEntryCoach"/);
assert.match(html, /ask-coach-kicker/);
assert.match(html, /ask-coach-sub/);
assert.match(html, /id="homeTryTip"/);
assert.match(html, /id="homeTrySiteBtn"/);
assert.match(js, /offerChatHomeCoach/);
assert.match(js, /offerSavedEntryCoach/);
assert.match(js, /SAVED_COACH_KEY/);
assert.match(js, /Memory sheet sits above modelPop/);
assert.match(js, /First-run welcome \/ channel guide must not sit under memory/);
assert.match(js, /Unset key → first-install stays on chat/);
assert.match(js, /qEl\.addEventListener\('focus'/);
assert.match(i18n, /savedEntryCoachTip/);
assert.match(i18n, /savedEntryCoachKicker/);
assert.match(i18n, /savedEntryCoachSub/);
assert.match(i18n, /savedCoachEmpty/);
assert.match(i18n, /homeTryFabTitle/);
assert.match(i18n, /homeTryFabLead/);
assert.doesNotMatch(i18n, /点左下角「过目」图标，打开会话记忆/);
{
  const finish = js.match(/async function finishFabOnboard\(enable\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(finish, /offerChatHomeCoach/);
  assert.doesNotMatch(finish, /enterMemoryHomeAfterOnboard/);
}
assert.match(html, /fabOnboardVideoTry/);
assert.match(html, /id="welcomeProviderList"/);
assert.match(html, /is-welcome-combo/);
assert.match(html, /id="btnWelcomeChannelOnly"/);
assert.match(html, /welcomeChannelAndHttps|允许读网页并开通/);
assert.match(html, /#sheetWelcome\.sheet\.is-center/);
assert.match(html, /welcome-lane/);
assert.match(js, /WELCOME_LANE_IDS/);
assert.match(
  js.match(/const WELCOME_LANE_IDS = Object\.freeze\(\[([^\]]*)\]\)/)?.[1] || '',
  /['"]kilo['"]/,
);
assert.doesNotMatch(
  js.match(/const WELCOME_LANE_IDS = Object\.freeze\(\[([^\]]*)\]\)/)?.[1] || '',
  /pollinations|chrome_ai/,
  'first welcome locks to recommended channel only',
);
assert.match(js, /is-locked/);
assert.match(js, /www\.doubao\.com|gemini\.google\.com/);
assert.doesNotMatch(html, /welcome-provider-list[^{]*max-height:\s*min\(220px/);
assert.match(js, /async function openChannelGuide/);
assert.match(js, /finishWelcomeOnboard/);
assert.match(js, /paintWelcomeProviders/);
{
  const finish = js.match(/async function finishWelcomeOnboard\(mode\) \{[\s\S]*?\n\}/)?.[0] || '';
  assert.match(finish, /connectProvider/);
  assert.doesNotMatch(finish, /openChannelGuide/);
}
{
  // connectProvider must be module-level — not trapped in the late bind try{} —
  // otherwise finishWelcomeOnboard throws "connectProvider is not defined".
  const idxFn = js.indexOf('async function connectProvider(');
  const bindTry = js.match(/try \{\r?\nif \(btnModelPick\)/);
  const idxBindTry = bindTry ? bindTry.index : -1;
  assert.ok(idxFn > 0, 'connectProvider declared');
  assert.ok(idxBindTry >= 0, 'bind try found');
  assert.ok(idxFn < idxBindTry, 'connectProvider must sit above the late bind try{}');
}
assert.match(
  js.match(/if \(btnWelcomeChannel\) \{[\s\S]*?\n\}/)?.[0] || '',
  /stopPropagation/,
  '开通通道 must stopPropagation so modelPop is not instantly dismissed',
);
assert.match(
  js.match(/function afterChannelReady[\s\S]*?\n\}/)?.[0] || '',
  /sheetWelcome && !sheetWelcome\.hidden/,
  'after channel ready must stay on merged welcome when open',
);
assert.match(
  js.match(/function afterChannelReady[\s\S]*?\n\}/)?.[0] || '',
  /maybeOfferFabOnboard/,
  'after channel ready skips separate HTTPS sheet → fab onboard',
);
assert.doesNotMatch(
  js.match(/function afterChannelReady[\s\S]*?\n\}/)?.[0] || '',
  /maybeOfferAllHttpsOnboard/,
);
assert.match(js, /authGuideKilo/);
assert.match(i18n, /welcomeChannelAndHttps/);
assert.match(i18n, /welcomeChannelOnly/);
assert.match(i18n, /welcomeSub/);
assert.match(i18n, /马上开始解读|Start reading pages/);
assert.match(i18n, /welcomeLaneFree/);
assert.doesNotMatch(i18n, /开通通道 · 网页权限/);
assert.match(js, /fabOnboardVideoRail|videoRail/);
assert.match(html, /fab-onboard-pfab/);
assert.match(html, /is-fab-onboard/);
assert.doesNotMatch(html, /fab-sync-sources/);
assert.doesNotMatch(html, /fab-tip-row/);
assert.match(html, /fabOnboardLg/);
assert.match(html, /总结此页/);
assert.match(html, /bili-subs-btns/);
assert.match(html, /bili-auto-switch/);
assert.match(html, /bili-subs-catalog/);
assert.match(html, /id="biliCatalogWrap"/);
assert.match(html, /id="ytCatalogWrap"/);
assert.match(html, /id="openvidCatalogWrap"/);
assert.doesNotMatch(html, /id="btnBiliAuth"/);
assert.doesNotMatch(html, /id="btnYtAuth"/);
assert.doesNotMatch(html, /id="btnOpenvidAuth"/);
assert.doesNotMatch(html, /id="biliSubSearchPrev"/);
assert.doesNotMatch(html, /id="ytSubSearchPrev"/);
assert.doesNotMatch(html, /id="biliSubSearchNext"/);
assert.doesNotMatch(html, /id="ytSubSearchNext"/);
// 目录开关在字幕标题栏左侧；自动总结为总结按钮后的开关
const biliSummaryActs = html.match(
  /id="biliSubsDetails"[\s\S]*?<\/summary>/,
)?.[0] || '';
assert.match(biliSummaryActs, /chkBiliCatalog/);
assert.match(biliSummaryActs, /bili-auto-switch[\s\S]*?chkBiliAutoDigest/);
assert.match(biliSummaryActs, /btnBiliDigest[\s\S]*?biliAutoWrap[\s\S]*?btnBiliSave/);
assert.doesNotMatch(html, /id="logDayBar"[\s\S]*?id="biliCatalogWrap"/);
// 三屏弹窗：悬浮球 → 侧栏同步 → 视频目录
const commandsAt = html.indexOf('data-fab-demo-view="commands"');
const sidebarAt = html.indexOf('data-fab-demo-view="sidebar"');
const videoAt = html.indexOf('data-fab-demo-view="video"');
assert.ok(commandsAt > 0 && sidebarAt > commandsAt, 'commands before sidebar');
assert.ok(videoAt > sidebarAt, 'video after sidebar');
assert.match(js, /runVideoCycle/);
assert.match(js, /runSidebarCycle/);
assert.match(js, /runCommandsCycle/);
assert.match(js, /focusSyncTurn/);
assert.match(js, /paintVideoTryTip/);
assert.match(js, /SITE_PACKS/);
assert.match(js, /siteTagIconSvg/);
assert.match(js, /siteTagLabel/);
assert.doesNotMatch(
  html.match(/data-fab-demo-view="sidebar"[\s\S]*?data-fab-demo-view="video"/)?.[0] || '',
  /fabOnboardSidebarDemoTitle/,
  'sidebar demo must not repeat sheet title inside the card',
);
assert.doesNotMatch(
  html.match(/data-fab-demo-view="video"[\s\S]*?fab-demo-pages/)?.[0] || '',
  /fabOnboardVideoDemoTitle/,
  'video demo must not repeat sheet title inside the card',
);
assert.match(js, /paintSheetCopy/);
assert.match(js, /fabOnboardVideoTitle/);
assert.match(js, /fabOnboardSidebarTitle/);
assert.match(js, /fabOnboardNext/);
assert.match(js, /fabOnboardDone/);
assert.match(js, /openVidAuthSheet/);
assert.match(js, /finishVidAuth/);
assert.match(
  js.match(/async function finishVidAuth[\s\S]*?\n}/)?.[0] || '',
  /await maybeOfferFabOnboard\(\)/,
  'after video HTTPS grant must continue into fab onboard animation',
);
assert.match(js, /async function finishFabOnboard/);
assert.match(js, /三屏独立|悬浮球/);
assert.match(js, /侧栏/);
assert.match(js, /视频目录/);
assert.match(js, /不在侧栏内展示/);
assert.match(js, /ORDER = \['commands', 'sidebar', 'video'\]/);
assert.doesNotMatch(js, /function paintTrySites/);
assert.doesNotMatch(js, /function trySitePairs/);
assert.doesNotMatch(js, /function openTrySite/);
assert.equal((html.match(/\uFFFD/g) || []).length, 0);
assert.doesNotMatch(html, /<\/\s/, 'malformed closing tag can swallow the onboarding DOM');
assert.match(html, /id="log"/);
assert.match(html, /id="historyList"/);

const textareaOpenTags = html.match(/<textarea\b[^>]*>/g) || [];
assert.equal(textareaOpenTags.length, (html.match(/<\/textarea>/g) || []).length);
for (const tag of textareaOpenTags) {
  assert.equal((tag.match(/"/g) || []).length % 2, 0, `unbalanced textarea attribute: ${tag}`);
}
assert.ok(
  html.indexOf('<script type="module" src="src/ui/sidepanel.js') > html.lastIndexOf('</textarea>'),
  'sidepanel entry must not be swallowed by a textarea',
);

assert.match(js, /FAB_ONBOARD_KEY/);
assert.match(js, /maybeOfferFabOnboard/);
assert.match(js, /btnFabOnboardPrimary/);
assert.match(js, /finishFabOnboard/);
assert.match(js, /bootFabOnboardDemo/);
assert.match(js, /syncLogDayBarVisibility/);
assert.match(js, /await maybeOfferFabOnboard\(\)/);
assert.match(js, /if \(sheetWelcome\) \{\s*openSheet\(sheetWelcome\);\s*paintWelcomeProviders/);
assert.match(js, /preferCnExperience/);
assert.match(js, /paintHomeGuide/);
assert.match(
  js.match(/function paintHomeGuide\(\) \{[\s\S]*?\n\}/)?.[0] || '',
  /homeTryTip/,
  'empty chat shows center tip to try AI web fab',
);
assert.doesNotMatch(
  js.match(/async function maybeShowWelcome[\s\S]*?\n}/)?.[0] || '',
  /active\s*&&\s*active\.ready/,
  'a default-ready channel must not skip first-install onboarding',
);
assert.match(js, /首次安装必须先出启动引导页/);
assert.match(js, /欢迎页合并：选通道 \+ 全网 HTTPS/);
assert.match(js, /afterChannelReady/);
assert.match(js, /maybeOfferAllHttpsOnboard\(\)/);

for (const k of [
  'fabOnboardTitle',
  'fabOnboardHint',
  'fabOnboardFabDemoTitle',
  'fabOnboardFabDemoBody',
  'fabOnboardVideoTitle',
  'fabOnboardVideoHint',
  'fabOnboardVideoDemoTitle',
  'fabOnboardVideoDemoBody',
  'fabOnboardSidebarTitle',
  'fabOnboardSidebarHint',
  'fabOnboardSidebarDemoTitle',
  'fabOnboardSidebarDemoBody',
  'fabOnboardEnable',
  'fabOnboardNext',
  'fabOnboardDone',
  'fabOnboardFoot',
  'fabOnboardSyncSample',
  'fabOnboardVideoTryHtml',
  'fabVidLineBili1',
  'fabVidLineYt1',
  'fabVidLineTed1',
  'fabVidLineKhan1',
  'fabOnboardSyncQ1',
  'vidAuthTitle',
  'vidAuthAll',
  'homeSyncSink',
  'homeVideoLine1',
]) {
  assert.match(i18n, new RegExp(k + ':'));
}

assert.match(bili, /openVidAuthSheet/);
assert.match(yt, /openVidAuthSheet/);
assert.match(openvid, /openVidAuthSheet/);
assert.match(bili, /syncLogDayBarVisibility/);
assert.match(yt, /syncLogDayBarVisibility/);
assert.match(openvid, /syncLogDayBarVisibility/);
assert.doesNotMatch(bili, /biliSubSearchPrev/);
assert.doesNotMatch(yt, /ytSubSearchPrev/);

assert.match(js, /async function bootUi/);
assert.match(js, /send_timeout/);
assert.match(js, /function bindClick/);
assert.match(js, /__lookonSidepanelBoot/);
assert.match(js, /Mark ready as soon as prefs|earlyBanner/);
assert.match(js, /__lookonSidepanelBoot = 'ready'/);
assert.match(readFileSync(join(dir, 'src/ui/sidepanel-boot.js'), 'utf8'), /4500/);
console.log('test-fab-onboard: ok');
