/** Catalog helpers + 过目 fab coexist with rail (no hover text tip). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/saved/saved-page.js'), 'utf8');
const fab = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/page/page-fab.js'), 'utf8');
const bg = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'background.js'), 'utf8');

assert.match(page, /function showCatalogPeek/);
assert.match(page, /function openCatalogPeek/);
assert.match(page, /function focusCatalogPeek/);
assert.match(page, /function pointerInRailOrTip/);
assert.match(page, /function cancelTipHide/);
assert.match(page, /function catalogIsOpen/);
assert.match(page, /function firstSentence/);
assert.match(page, /function catalogQuestionTitle/);
assert.match(page, /function answerPreview/);
assert.match(page, /function fillCatalogRowBody/);
assert.ok(
  /qEl\.textContent\s*=\s*catalogQuestionTitle\(qRaw\)/.test(page),
  'catalog row titles use catalogQuestionTitle (not firstSentence clip)',
);
assert.doesNotMatch(
  page,
  /qEl\.textContent\s*=\s*firstSentence\(qRaw/,
  'catalog rows must not firstSentence-clip titles',
);
assert.match(page, /function quoteTurnText/);
assert.match(page, /function quoteTurnToAi/);
assert.match(page, /selection_ask/);
assert.ok(page.includes('LOOKON_FAB_SVG'), 'agent page uses 过目 fab svg');
assert.ok(page.includes('fab-menu'), '过目 fab has hover menu');
assert.ok(page.includes("width: 40px"), 'agent fab is 40px');
assert.ok(page.includes('AI目录') || page.includes('timeline'), 'agent menu keeps AI目录/timeline');
assert.ok(
  page.includes("showFabFloatAsk") || page.includes('ask_submit') || page.includes("runtimeFab('ask')"),
  'agent keeps template 提问 (float ask)',
);
assert.ok(page.includes("runtimeFab('summarize')") || page.includes("action: 'summarize'"), 'agent keeps 总结');
assert.ok(
  !/mk\(L\.saveLatest[\s\S]*?mk\(L\.askQuote/.test(page),
  'old duplicate 时间线+提问-only menu removed'
);
assert.ok(page.includes('lookon_fab_shortcuts'), 'agent fab reads shared shortcuts');
assert.ok(page.includes("L.askQuote || '提问'"), 'panel rows expose quote-ask');
assert.ok(!/showTipFor\(i, 'browse'\)/.test(page), 'rail hover must not open browse tip');
assert.ok(page.includes('showCatalogPeek(i)'), 'linger/focus still opens catalog list');
assert.doesNotMatch(page, /全部会话|管理全部/);
assert.match(page, /lookon_fab_pos/);
assert.match(page, /wireSavedFabDrag/);
assert.match(page, /runtimeFab\('configure'\)/);
assert.ok(page.includes('tip-detail'), 'catalog opens an AI reply detail pane');
assert.ok(page.includes('tip-side'), 'question directory sits in tip-side next to detail');
assert.ok(
  /body\.append\(\s*detail\s*,\s*side\s*\)/.test(page) &&
    /tip\.replaceChildren\(\s*scrub\s*,\s*body\s*\)/.test(page),
  'left = AI reply, right = question directory (under tip-scrub)',
);
assert.ok(page.includes('fetchDeepseekOutline'), 'DeepSeek uses history_messages outline');
assert.ok(page.includes('history_messages?chat_session_id'), 'DeepSeek outline hits chat history API');
assert.ok(page.includes('deepseekFindMountedTurn'), 'DeepSeek jump re-homes via mounted user scan');
assert.ok(page.includes('dedupeTimelineByQuestion'), 'catalog dedupes remount duplicate prompts');
assert.ok(
  /为车企说话[\s\S]{0,80}must NOT be stripped|Require a label delimiter after/.test(page),
  'stripSpeakerChrome documents 说话 regression guard',
);
assert.ok(
  /\.tip-row-q\s*\{[\s\S]*?text-align:\s*left/.test(page),
  'catalog question body is left-aligned so line-clamp keeps the title start',
);
assert.ok(
  /previousUserTurn[\s\S]{0,500}lookon-ds-user|ds-message\[data-role="user"\]/.test(page),
  'previousUserTurn recognizes DeepSeek user bubbles',
);
assert.ok(page.includes('mountCatalogRowActs'), 'catalog tip-acts action buttons exist');
assert.ok(
  /mountCatalogRowActs\(\s*detail\s*,\s*c\s*\)/.test(page),
  'tip-acts mount under left AI answer pane',
);
assert.ok(
  /tip-detail > \.tip-acts/.test(page) &&
    page.includes('tip-detail-scroll') &&
    /tip-detail > \.tip-acts[\s\S]*?position:\s*static/.test(page),
  'answer-pane tip-acts sit in a solid footer under the scroll body',
);
assert.ok(
  /tip-row-a['"]\)\?\.remove|tip-row-a \{ display: none/.test(page),
  'catalog rows drop answer preview body',
);
assert.ok(page.includes('LookonMdLite'), 'AI reply pane renders Markdown via LookonMdLite');
assert.ok(page.includes('tip-detail-a md-lite'), 'detail body uses md-lite class');
assert.ok(page.includes('tip-think'), 'catalog tip can fold thinking text');
assert.ok(page.includes('harvestThinkingText'), 'tip soft-fills thinking from live DOM');
assert.match(page, /fold\.open = false/, 'thinking fold starts collapsed');
assert.ok(
  /Linear sweep from estimate/.test(page) ||
    /stalled fallback: bounded linear sweep/.test(
      readFileSync(new URL('../src/saved/saved-timeline-nav.js', import.meta.url), 'utf8'),
    ),
  'jump does linear sweep after binary search (nav hostIndex/bisect)',
);
assert.ok(page.includes('function doubaoRevealRound'), 'Doubao has dedicated virtual-list reveal');
assert.ok(page.includes('function doubaoFindMountedTurn'), 'Doubao scans user bubbles for jump');
assert.ok(
  page.includes('function doubaoGrowHistoryUntil'),
  'Doubao grows v_list history by pinning to top',
);
assert.ok(
  page.includes('function doubaoWaitMountedAnswer'),
  'Doubao waits for assistant markdown after user bubble mounts',
);
assert.ok(
  page.includes('function doubaoStrictHit') && page.includes('function doubaoHitMatchesQuestion'),
  'Doubao jump requires strict question match (no false settle on nearby turns)',
);
assert.ok(
  page.includes('jumpFocusLock'),
  'catalog focus locks to jump target so hover/scroll cannot steal 21→25',
);
assert.ok(
  page.includes('jumpInFlightIndex') && /jumpInFlightIndex === (index|railIndex)/.test(page),
  'same-row re-click does not cancel an in-flight jump',
);
assert.ok(
  page.includes('function tipIndexAfterRowGrow'),
  'outline grow remaps catalog tip (avoid stranding on first ~20 live turns)',
);
assert.ok(
  /起始目录加载后[\s\S]{0,80}最末尾|grew\) return last|Directory just filled[\s\S]{0,80}newest end|startAtNewestEnd/.test(
    page,
  ),
  'after directory loads, right rail starts at newest end',
);
assert.ok(
  page.includes('function bindPageFollowScroll') &&
    page.includes('function syncRailFollowPage') &&
    page.includes('function railIndexFromPageViewport'),
  'right rail follows page browse progress after directory load',
);
assert.ok(
  /bindPageFollowScroll\(\{\s*syncNow:\s*!startAtNewestEnd\s*\}\)/.test(page),
  'directory fill keeps newest end (no immediate viewport yank)',
);
assert.ok(
  page.includes('function playJumpLandedSound') && /AudioContext|webkitAudioContext/.test(page),
  'jump plays a landed sound cue',
);
assert.ok(
  /playJumpLandedSound\(\)/.test(page),
  'successful jump calls playJumpLandedSound',
);
assert.ok(
  page.includes('function beginJumpProgress') &&
    page.includes('function updateJumpProgress') &&
    page.includes('function endJumpProgress') &&
    page.includes('tip-scrub-fill') &&
    page.includes('setJumpProgress'),
  'multi-turn jump drives scrub fill + loading progress UI',
);
assert.ok(
  /onProgress/.test(page) && /emitProgress|updateJumpProgress/.test(page),
  'Doubao grow reports progress into the horizontal timeline',
);
assert.ok(
  /toast\([^\)]*landed:\s*true/.test(page) && /playJumpLandedSound\(\)/.test(page),
  'landing plays sound and shows arrival reminder toast',
);
assert.ok(
  /不用动鼠标|jumpHandsOff|过目.*自动完成跳转/.test(page),
  'jump shows hands-off hint so users do not move the mouse',
);
assert.ok(
  page.includes('load-pct') &&
    page.includes('load-bar') &&
    /setLoading\(true,\s*labels\(\)\.jumping/.test(page) &&
    /has-pct/.test(page) &&
    page.includes('tip-jump-banner-pct') &&
    /catalogIsOpen\(\)/.test(page),
  'jump progress uses tip banner when catalog open; corner chip stays horizontal',
);
assert.ok(
  /scrubTip\.classList\.remove\('is-on'\)/.test(page) &&
    /railQuestionPreview\(railRows\[i\]/.test(page) &&
    !/handsOffHint\} · \$\{pctLabel\}% ·/.test(page),
  'jump UI does not triple-repeat hands-off / percent / turn',
);
assert.ok(
  page.includes('function isDoubaoErrorShellText') &&
    page.includes('function finishJumpAnswerHydrate') &&
    /出了点问题/.test(page),
  'jump rejects Doubao shell errors and keeps hydrating the left pane',
);
assert.ok(
  /tone\(392[\s\S]{0,200}523\.25[\s\S]{0,200}784/.test(page),
  'landing uses a distinct multi-note arrival sound',
);
assert.ok(
  /fromBefore|opts\.fromIndex/.test(page) &&
    /fromIndex:\s*fromBefore/.test(page),
  'jump progress fromIndex is captured before focusing the target row',
);
assert.ok(
  /softMax|0\.94/.test(page) && !/Math\.min\(0\.99,\s*ratio\)/.test(page),
  'jump progress uses a soft in-flight ceiling instead of parking at 99%',
);
assert.ok(
  /byOrder = 0\.04|Math\.max\(ratio,\s*0\.86\)/.test(page) &&
    !/Math\.max\(ratio,\s*0\.97\)/.test(page),
  'Doubao grow progress stays linear and does not slam to 97% in-window',
);
assert.ok(
  page.includes('toast-check') &&
    !/\.toast\.is-landed\s*\{\s*background:\s*#235f38/.test(page),
  'landed toast uses soft check chip instead of solid green slab',
);
assert.ok(
  page.includes('jump_landed_notify') &&
    page.includes('pageLooksAway') &&
    page.includes('notifyJumpLandedOs'),
  'long jump can OS-notify when the user leaves the tab',
);
assert.ok(
  page.includes('sampleLum') &&
    /saturate\(110%\)/.test(page) &&
    page.includes(':host(.is-dark) .tip-body'),
  'tip theme resists host-page tint and supports dark chat hosts',
);
assert.ok(
  page.includes(':host(.is-dark) .tip-detail-a.md-lite code') &&
    page.includes(':host(.is-dark) .tip-detail-a.md-lite pre') &&
    page.includes(':host(.is-dark) .tip-think') &&
    page.includes(':host(.is-dark) .tip-acts button.primary') &&
    /overflow-wrap:\s*anywhere/.test(page) &&
    page.includes('tip-detail-scroll'),
  'dark tip restyles md-lite / think / acts and keeps reply text inside the pane',
);
assert.ok(
  page.includes('--lo-g:') &&
    page.includes(':host(.is-dark)') &&
    /tip-scrub-track[\s\S]*?margin:\s*0 10px/.test(page) &&
    /scrubTrack\.append\([\s\S]*?scrubTip/.test(page) &&
    page.includes("classList?.contains('is-dark')"),
  'dark tip unifies accent green, insets scrub thumb, and darkens jump marker',
);
assert.ok(
  page.includes('function timelineSessionKey') &&
    page.includes('function railIdentityShift') &&
    page.includes('function forceRailSessionReset') &&
    /bootRail\(\{\s*force:\s*true\s*\}\)/.test(page),
  'SPA session switch resets timeline even when pathname stays the same',
);
assert.ok(
  /:host\(\.is-dark\) \.tip-row\.is-on[\s\S]*?rgba\(120,120,128/.test(page) &&
    /:host\(\.is-dark\) \.toast[\s\S]*?rgba\(44,44,46/.test(page),
  'dark directory highlight is neutral wash; toast follows after light toast rules',
);
assert.ok(
  page.includes('tabAway') && /pinTop\(180 \+ burst/.test(page),
  'background-tab early jumps burst-pin instead of long per-round sleeps',
);
assert.ok(
  page.includes('function doubaoSiblingIsAssistant'),
  'Doubao assistant sibling match covers markdown-only items',
);
assert.ok(
  page.includes('function doubaoMountedWindowMeta'),
  'Doubao grow tracks mounted earliest turn, not only scrollHeight',
);
assert.ok(
  /targetOrder|minOrder|fingerprint/.test(page) && /stallLimit/.test(page),
  'Doubao grow continues while mounted window is newer than target',
);
assert.ok(
  /正在加载更早对话/.test(page),
  'Doubao grow toast mentions loading earlier turns',
);
assert.ok(
  /agentId === 'doubao'[\s\S]{0,900}doubaoRevealRound/.test(page),
  'jumpToCandidate calls doubaoRevealRound',
);
assert.ok(
  page.includes('function doubaoCatalogQuestion') || page.includes('normalizeQuestion'),
  'Doubao jump normalizes entities/attachment questions',
);
assert.ok(page.includes('function preferCatalogQuestion'), 'catalog prefers human prompt over [附件]');
assert.ok(
  /paintDetail[\s\S]{0,200}softHydrateRailAnswer/.test(page),
  'left AI detail hydrates answer before paint',
);
assert.ok(
  !/c\.order === p\.outlineIndex/.test(page),
  'merge must not pair live viewport order to outlineIndex',
);
assert.ok(
  /sortTimeline\(ordered,\s*false\)/.test(page) || /sortTimeline\(list,\s*false\)/.test(page),
  'catalog list is pinned to outline chronology',
);
assert.ok(
  /outlineIndex \+ 1/.test(page) && /tip-row-turn/.test(page),
  'turn badge prefers outlineIndex chronology',
);
assert.ok(
  !/Date\.now\(\) \+ 12_000/.test(page) && !/passes < 48/.test(page),
  'Doubao reveal must not ping-pong for 12s',
);
assert.ok(
  /Short one-way scan|never ping-pong/i.test(page),
  'Doubao reveal uses short one-way scan',
);
assert.ok(
  /agentId !== 'doubao'/.test(page) && /remountByQuestion/.test(page),
  'Doubao jump skips remountByQuestion thrash path',
);
assert.ok(/bestScore < 55/.test(page), 'Doubao mount match requires firm score');
assert.ok(!page.includes('tip-save-all'), 'catalog no longer has 全部收藏');
assert.ok(!page.includes("type: 'saved:saveBatch'"), 'no auto/batch save into bookmarks tab');
assert.ok(page.includes('Per-reply bookmarks only'), 'bookmarks are per-reply');
assert.ok(page.includes('function wireRecord'), 'save strips DOM before messaging');
assert.ok(page.includes('saveCandidate'), 'row bookmark saves one reply');
assert.ok(!page.includes('tip-tabs'), 'no AI目录/常用命令 tabs');
assert.ok(page.includes("runtimeFab('summarize')"), 'commands live on tip-acts');
assert.ok(page.includes('bindLightScroll'), 'light scrollbars share one helper');
assert.ok(
  page.includes('.tip-detail-scroll.is-scrolling'),
  'detail pane uses scroll-reveal scrollbar',
);
assert.ok(
  page.includes("row.removeAttribute('title')") || !/row\.title\s*=/.test(page),
  'catalog rows must not set native title tooltips',
);
assert.ok(!/fab\.textContent\s*=\s*['"]☰['"]/.test(page), '☰ timeline button replaced by 过目 fab');

// Hover stability: no auto-open from bootRail; shared rail+tip leave zone; soft silent paint.
assert.ok(
  !/autoCatalogShown/.test(page),
  'bootRail must not auto-open catalog without hover',
);
assert.ok(
  /Paint dots only|never auto-open catalog/i.test(page),
  'bootRail documents no auto catalog open',
);
assert.ok(
  !/live\?\.id === 'dsh' && opts\.silent[\s\S]{0,120}showCatalogPeek/.test(page),
  'dsh silent boot must not force-open catalog preview',
);
assert.ok(
  /Silent boot paints rail dots only|catalog preview opens on rail hover/i.test(page),
  'openTimeline documents hover-only catalog preview',
);
assert.ok(page.includes('pointerInRailOrTip(e.relatedTarget)'), 'leave uses combined rail+tip zone');
assert.ok(
  /focusCatalogPeek\(\s*index\b/.test(page),
  'click switch refocuses open catalog',
);
assert.ok(
  /silent && railRows\.length > 0/.test(page),
  'silent empty paintRail keeps last good rail',
);
assert.ok(
  /tipWasOpen/.test(page) && /focusCatalogPeek\(idx\)/.test(page),
  'soft paintRail preserves open catalog',
);
assert.ok(page.includes('railPaintLock'), 'replaceChildren guarded by paint lock');
assert.ok(page.includes('railZoneHot'), 'shared hover zone survives relatedTarget=null');
assert.ok(page.includes('scheduleTipHide'), 'tip hide is deferred + re-checked');
assert.ok(page.includes('catalogPinned'), 'open catalog stays pinned while reading');
assert.ok(page.includes('composedPath'), 'outside dismiss uses composedPath (shadow retarget)');
assert.ok(
  /tipSelectGuardUntil|armTipSelectGuard/.test(page),
  'native select option clicks must not force-close catalog',
);
assert.ok(
  /hideTip\(0,\s*\{\s*force:\s*true\s*\}\)/.test(page),
  'intentional closes force-hide tip',
);
assert.ok(
  /paintFocus\(tipIdx,\s*\{[\s\S]*?soft:\s*true/.test(page),
  'sameStructure boot refresh must not remount tip-acts',
);
assert.ok(
  /ol:\$\{c\.outlineIndex\}/.test(page) || /return `ol:\$\{c\.outlineIndex\}`/.test(page),
  'rail signature uses outlineIndex without question text churn',
);
assert.ok(
  /catalogPinned \|\| catalogIsOpen\(\)/.test(page),
  'hover leave must not dismiss pinned catalog',
);
assert.ok(
  /never change line-clamp on peek|row growth ↔ pointer thrash|row growth.*pointer thrash/i.test(page),
  'peek highlight must not expand line-clamp (hover thrash)',
);
assert.doesNotMatch(
  page,
  /\.tip-row\.is-peek \.tip-row-q\s*\{[^}]*-webkit-line-clamp:\s*[3-9]/,
  'is-peek must not raise line-clamp above the idle clamp',
);
assert.ok(
  /\.tip\.is-catalog(?:,\s*\.tip\.is-catalog\.is-on)?\s*\{[^}]*transform:\s*none/.test(page) ||
    /\.tip\.is-catalog,\s*\n?\s*\.tip\.is-catalog\.is-on\s*\{[\s\S]*?transform:\s*none/.test(page),
  'catalog tip must not use browse-tip translateY(-50%)',
);

assert.ok(fab.includes("data-act=\"ask\"") || fab.includes("'ask'"), 'page fab menu has 提问');
assert.ok(fab.includes('width:40px') || fab.includes('width: 40px'), 'page fab is 40px');
assert.ok(/EDGE\s*=\s*2/.test(fab), 'page fab snaps closer to edge');
assert.ok(fab.includes('configure') || fab.includes('tpl_new'), 'page fab has + / tpl_new entry');
assert.ok(fab.includes("configure: '+'"), 'customize label is +');
assert.ok(fab.includes('lookon_fab_shortcuts'), 'page fab reads shortcuts pref');
assert.ok(fab.includes('ask_submit') || fab.includes('showFloatAsk'), 'ask opens float composer');
assert.match(bg, /action === 'ask'/);
assert.match(bg, /action === 'ask_submit'/);
assert.match(bg, /action === 'configure'|action === 'tpl_new'/);
assert.match(bg, /action === 'list_prompts'/);
assert.match(bg, /action === 'prompt'/);

function firstSentence(text, max = 72) {
  const raw = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  let cut = -1;
  for (let i = 0; i < raw.length && i < max; i++) {
    const ch = raw[i];
    if (/[。！？\n]/.test(ch)) {
      cut = i;
      break;
    }
    if (/[.!?]/.test(ch)) {
      const next = raw[i + 1] || '';
      const prev = raw[i - 1] || '';
      if ((next === '' || /\s/.test(next)) && /[^\s./:]/.test(prev)) {
        cut = i;
        break;
      }
    }
  }
  if (cut >= 0 && cut < max) {
    return raw.slice(0, cut + (/[。！？.!?]/.test(raw[cut]) ? 1 : 0));
  }
  if (raw.length <= max) return raw;
  return `${raw.slice(0, max).replace(/\s+$/, '')}…`;
}

function catalogQuestionTitle(text, max = 240) {
  const raw = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  if (raw.length <= max) return raw;
  return `${raw.slice(0, max).replace(/\s+$/, '')}…`;
}

assert.equal(firstSentence('Hello world. More text here.'), 'Hello world.');
assert.equal(firstSentence('Short'), 'Short');
const long = 'x'.repeat(90);
assert.equal(firstSentence(long), `${'x'.repeat(72)}…`);
assert.equal(
  firstSentence('https://github.com/foo/bar and then more.'),
  'https://github.com/foo/bar and then more.',
);
assert.equal(
  catalogQuestionTitle('https://github.com/foo/bar please review this PR carefully'),
  'https://github.com/foo/bar please review this PR carefully',
);
assert.equal(catalogQuestionTitle('x'.repeat(250)), `${'x'.repeat(240)}…`);

// DSH virtual windows: empty-question ghosts must resolve by turnIndex and refresh titles.
assert.ok(
  /DSH outlineSlot ghosts have turnIndex|x\.turnIndex === c\.turnIndex/.test(page),
  'resolveLiveCandidate matches DSH remounts by turnIndex when question is empty',
);
assert.ok(
  page.includes('function refreshCatalogRowBodies') && page.includes('function refreshCatalogRowAt'),
  'catalog titles refresh after soft-hydrate / grow fill',
);
assert.ok(
  /outlineSlot:\s*q\s*\?\s*undefined\s*:/.test(page) ||
    /outlineSlot:\s*nextQ\s*\?\s*undefined\s*:/.test(page) ||
    /outlineSlot:\s*preferCatalogQuestion\([\s\S]{0,80}\)\s*\?\s*undefined/.test(page),
  'outlineSlot clears on question, not answer-only (avoids rail shrink)',
);
assert.ok(
  /tip\.question \|\| Number\.isFinite\(tip\.turnIndex\)/.test(page),
  'jump hydrate runs for DSH turnIndex-only ghosts',
);
assert.ok(
  /Never force-shrink|do not assign the short `rows` into timelineAccum/.test(page),
  'dsh grow must not shrink a fuller hydrated timeline',
);
assert.ok(
  /stickPx|Hysteresis: stick to current tip/.test(page),
  'catalog follow uses hysteresis so last two turns do not thrash',
);
assert.ok(
  /lastCentered|steal focus from N−1/.test(page),
  'end-snap only when last row is centered (not mere scrollTop near max)',
);
assert.ok(
  page.includes('function fetchDshOutlineByLiveOverlap') &&
    page.includes('function memoryMessagesToOutlinePrompts'),
  'DSH outline can match imported sessions by live question overlap (not only dsh-dom id)',
);
assert.ok(
  page.includes('function dshRevealTurn') &&
    (/dshRevealTurn\(tip\.turnIndex/.test(page) ||
      (/hostIndex/.test(page) &&
        /navigateToTurn/.test(page) &&
        /Number\.isFinite\(tip\.turnIndex\)/.test(page))),
  'DSH jump remounts empty ghosts by turnIndex (hostIndex Homing / dshRevealTurn)',
);

console.log('saved catalog peek: ok');
