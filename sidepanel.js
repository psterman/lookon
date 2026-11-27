import {
  chromeAiAvailability,
  chromeAiChatOnce,
  chromeAiWarmup,
} from './chrome-ai-core.js';
import {
  setChromeAiProgress,
  clearChromeAiProgress,
  pctFromProgressMessage,
} from './chrome-ai-progress.js';
import { renderMarkdownLite } from './md-lite.js';
import { contentHash, autoCacheKey } from './auto-cache.js';
import {
  AUTO_FOLLOW_KEY,
  AUTO_FOLLOW_CONSENT_V2_KEY,
  resolveAutoFollowPref,
} from './auto-follow-pref.js';
import {
  getUiLang,
  loadUiLang,
  saveUiLang,
  applyUiLang,
  t,
  tIn,
  UI_LANGS,
} from './i18n.js';
import {
  isMagicQuestion,
  builtinInstruction,
  allBuiltinInstructionTexts,
} from './kimi-core.js';
import { looksTruncatedAnswer } from './openai-core.js';

// Keep a port so background can know the side panel is open (for toggle-close).
try {
  chrome.runtime.connect({ name: 'lookon_sidepanel' });
} catch {
  /* ignore */
}
// Mark alive as soon as the module starts evaluating (boot banner watches this).
try {
  globalThis.__lookonSidepanelAlive = 1;
  globalThis.__lookonSidepanelBoot = 'imports_ok';
} catch {
  /* ignore */
}
import {
  PENDING_ASK_KEY,
  SELECTION_BAR_PREF_KEY,
  SEL_BAR_TRIGGER_KEY,
  SEL_BAR_DENY_KEY,
  SEL_BAR_LAYOUT_KEY,
  SEL_BAR_BUILTIN_IDS,
  applySelectionPlaceholder,
  isPendingAskFresh,
  selectionAskDisplayLabel,
  selectionChatTitle,
  followupChips,
  selectionBarEnabled,
  selectionBarTriggerMode,
  selectionBarDenyHosts,
  normalizeDenyHost,
  normalizeSelBarLayout,
  hostFromPageUrl,
} from './selection-ask-core.js';
import {
  PAGE_TIP_PREF_KEY,
  PAGE_FAB_PREF_KEY,
  PAGE_FAB_DENY_KEY,
  FAB_SHORTCUTS_KEY,
  NEW_PAGE_ACTION_KEY,
  pageTipEnabled,
  pageFabEnabled,
  pageFabDenyPages,
  newPageAction,
  pageTipShouldShow,
  providerVisionNote,
  SCREENSHOT_DEFAULT_QUESTION,
  normalizeFabShortcuts,
  isFabTplId,
  fabTplTemplateId,
} from './page-tools-core.js';
import {
  CATALOG_ENABLED_KEY,
  CATALOG_ACTS_KEY,
  CATALOG_ACTS_BY_AGENT_KEY,
  CATALOG_STYLE_KEY,
  CATALOG_AGENTS,
  catalogEnabled,
  normalizeCatalogActs,
  normalizeCatalogActsByAgent,
  normalizeCatalogStyle,
  isCatalogTplId,
  catalogTplTemplateId,
} from './catalog-acts-core.js';
import {
  REOPEN_KEY,
  SCROLL_KEY,
  STREAM_FX_KEY,
  AUTO_QUOTE_KEY,
  QUOTE_SELECTION_KEY,
  SESSION_KEY,
  MSG_FONT_KEY,
  APPEARANCE_KEY,
  TPL_LAYOUT_KEY,
  TPL_SIDEBAR_MAX,
  reopenMode,
  scrollMode,
  streamFxMode,
  autoQuoteEnabled,
  shouldRestoreSession,
  isNearBottom,
  normalizeSessionMsgs,
  msgFontMode,
  msgFontPx,
  appearanceMode,
  normalizeTplLayout,
} from './chat-prefs-core.js';
import {
  TTS_VOICE_PREF_KEY,
  TTS_AUTO_KEY,
  TTS_RATE_KEY,
  ttsAutoEnabled,
  ttsRateValue,
  ttsLangTag,
  pickBestVoice,
  scoreVoice,
} from './tts-core.js';
import {
  commandsByName,
  paintCommandList,
} from './shortcuts-core.js';
import { UPDATE_PENDING_KEY, normalizePending } from './update-core.js';

const pageCtxEl = document.getElementById('pageCtx');
const pageHostEl = document.getElementById('pageHost');
const guideEl = document.getElementById('guide');

function hostFromUrl(url) {
  try {
    return new URL(String(url || '')).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

const pageHostRow = document.getElementById('pageHostRow');
const pageFaviconEl = document.getElementById('pageFavicon');

function faviconCandidates(url, tabFav) {
  const out = [];
  const tab = String(tabFav || '').trim();
  if (tab && /^https?:\/\//i.test(tab)) out.push(tab);
  try {
    const u = new URL(String(url || ''));
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      out.push(`${u.origin}/favicon.ico`);
      out.push(
        `https://www.google.com/s2/favicons?domain=${encodeURIComponent(u.hostname)}&sz=32`
      );
    }
  } catch {
    /* ignore */
  }
  return out;
}

function paintFavicon(url, tabFav) {
  if (!pageFaviconEl) return;
  const cands = faviconCandidates(url, tabFav);
  if (!cands.length) {
    pageFaviconEl.hidden = true;
    pageFaviconEl.removeAttribute('src');
    return;
  }
  let i = 0;
  const tryNext = () => {
    if (i >= cands.length) {
      pageFaviconEl.hidden = true;
      pageFaviconEl.removeAttribute('src');
      return;
    }
    const src = cands[i++];
    pageFaviconEl.onload = () => {
      pageFaviconEl.hidden = false;
    };
    pageFaviconEl.onerror = () => tryNext();
    pageFaviconEl.hidden = true;
    pageFaviconEl.src = src;
  };
  tryNext();
}

function paintPageHead(title, url, fallback, favIconUrl) {
  const t = String(title || '').trim();
  const u = String(url || '').trim();
  pageSnap = { title: t, url: u, favIconUrl: String(favIconUrl || pageSnap.favIconUrl || '') };
  pageCtxEl.textContent = t || u || fallback || '（无标题）';
  pageCtxEl.title = u || t || '';
  const host = hostFromUrl(u);
  if (pageHostEl) {
    if (host) {
      pageHostEl.textContent = host;
      pageHostEl.title = u;
      if (pageHostRow) pageHostRow.hidden = false;
      paintFavicon(u, favIconUrl || pageSnap.favIconUrl);
    } else {
      pageHostEl.textContent = '';
      if (pageHostRow) pageHostRow.hidden = true;
      if (pageFaviconEl) {
        pageFaviconEl.hidden = true;
        pageFaviconEl.removeAttribute('src');
      }
    }
  }
}
const logEl = document.getElementById('log');
const qEl = document.getElementById('q');
const providerEl = document.getElementById('provider');
const modelEl = document.getElementById('model');
const btnConnect = document.getElementById('btnConnect');
const btnClip = document.getElementById('btnClip');
const clipColumnEl = document.getElementById('clipColumn');
const btnSend = document.getElementById('btnSend');
const btnStop = document.getElementById('btnStop');
const btnClear = document.getElementById('btnClear');
const btnHistory = document.getElementById('btnHistory');
const btnSettings = document.getElementById('btnSettings');
const btnScrollBottom = document.getElementById('btnScrollBottom');
const logNavEl = document.getElementById('logNav');
const logNavTipEl = document.getElementById('logNavTip');
const askBox = document.querySelector('.ask-box');
const authOverlay = document.getElementById('authOverlay');
const authTitle = document.getElementById('authTitle');
const qrHost = document.getElementById('qrHost');
const qrFrame = document.getElementById('qrFrame');
const qrHint = document.getElementById('qrHint');
const zenHost = document.getElementById('zenHost');
const zenCode = document.getElementById('zenCode');
const zenHint = document.getElementById('zenHint');
const zenQr = document.getElementById('zenQr');
const wbHost = document.getElementById('wbHost');
const apiHost = document.getElementById('apiHost');
const chips = document.getElementById('quickChips');
const providerListEl = document.getElementById('providerList');
const modelListEl = document.getElementById('modelList');
const btnModelPick = document.getElementById('btnModelPick');
const mpName = document.getElementById('mpName');
const mpIco = document.getElementById('mpIco');
const modelPop = document.getElementById('modelPop');
const toastEl = document.getElementById('toast');
const sheetClip = document.getElementById('sheetClip');
const sheetManage = document.getElementById('sheetManage');
const sheetPrefs = document.getElementById('sheetPrefs');
const sheetHistory = document.getElementById('sheetHistory');
const sheetSilent = document.getElementById('sheetSilent');
const sheetNetOnboard = document.getElementById('sheetNetOnboard');
const sheetFabOnboard = document.getElementById('sheetFabOnboard');
const sheetWelcome = document.getElementById('sheetWelcome');
const FAB_ONBOARD_KEY = 'lookon_fab_onboarded';
/** 引导卡：无标签、无预览弹窗；右侧轨切换后切到命令。 */
function bootFabOnboardDemo() {
  const root = document.getElementById('fabOnboardDemo');
  if (!root) return;
  const views = Array.from(root.querySelectorAll('[data-fab-demo-view]'));
  const rails = Array.from(root.querySelectorAll('[data-fab-rail]'));
  if (views.length < 2 || !rails.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timers = [];
  let turn = 1;

  function clearTimers() {
    timers.forEach((id) => clearTimeout(id));
    timers = [];
  }
  function later(ms, fn) {
    timers.push(setTimeout(fn, ms));
  }
  function showView(key) {
    views.forEach((view) => {
      view.classList.toggle('is-active', view.dataset.fabDemoView === key);
    });
  }
  function focusTurn(i) {
    turn = ((i % rails.length) + rails.length) % rails.length;
    rails.forEach((dot, n) => {
      dot.classList.toggle('is-on', n === turn);
      dot.classList.toggle('is-ready', n !== turn && n < turn);
    });
  }
  function runCatalogCycle(done) {
    focusTurn(0);
    later(700, () => focusTurn(1));
    later(1400, () => focusTurn(2));
    later(2100, () => focusTurn(3));
    later(2800, () => {
      focusTurn(1);
      if (typeof done === 'function') done();
    });
  }
  function loop() {
    clearTimers();
    showView('catalog');
    if (reduce.matches) {
      focusTurn(1);
      return;
    }
    runCatalogCycle(() => {
      later(350, () => {
        showView('commands');
        later(2600, loop);
      });
    });
  }
  function stop() {
    clearTimers();
  }
  function start() {
    stop();
    loop();
  }
  const mo = new MutationObserver(() => {
    if (sheetFabOnboard && !sheetFabOnboard.hidden) start();
    else stop();
  });
  if (sheetFabOnboard) {
    mo.observe(sheetFabOnboard, { attributes: true, attributeFilter: ['hidden'] });
    if (!sheetFabOnboard.hidden) start();
  }
}
bootFabOnboardDemo();

/** 设置页悬浮球：鼠标点开真实菜单样式，再拖动吸附左右边（无文字说明）。 */
const pageFabDemoCtrl = (() => {
  const root = document.getElementById('pageFabDemo');
  if (!root) return { start() {}, stop() {} };
  const stage = root.querySelector('.pfab-stage');
  const unit = root.querySelector('[data-pfab-unit]');
  const menu = root.querySelector('[data-pfab-menu]');
  const ball = root.querySelector('.pfab-ball');
  const cursor = root.querySelector('[data-pfab-cursor]');
  const edgeL = root.querySelector('[data-pfab-edge="left"]');
  const edgeR = root.querySelector('[data-pfab-edge="right"]');
  if (!stage || !unit || !menu || !ball || !cursor) return { start() {}, stop() {} };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timers = [];
  let running = false;

  function clearTimers() {
    timers.forEach((id) => clearTimeout(id));
    timers = [];
  }
  function later(ms, fn) {
    timers.push(setTimeout(fn, ms));
  }
  function setEdge(side) {
    if (edgeL) edgeL.classList.toggle('is-on', side === 'left');
    if (edgeR) edgeR.classList.toggle('is-on', side === 'right');
  }
  function placeCursor(leftPct, topPct) {
    cursor.style.left = leftPct + '%';
    cursor.style.top = topPct + '%';
  }
  function resetIdle() {
    menu.classList.remove('is-on');
    ball.classList.remove('is-press');
    unit.classList.remove('is-left', 'is-drag');
    unit.style.top = '';
    unit.style.left = '';
    unit.style.right = '';
    cursor.classList.remove('is-on', 'is-click');
    placeCursor(42, 62);
    setEdge('right');
  }
  function ballPoint() {
    // right-docked ball hotspot inside stage
    return unit.classList.contains('is-left')
      ? { left: 8, top: 58 }
      : { left: 82, top: 58 };
  }
  function loop() {
    if (!running) return;
    clearTimers();
    resetIdle();
    if (reduce.matches) {
      menu.classList.add('is-on');
      return;
    }
    later(280, () => {
      if (!running) return;
      cursor.classList.add('is-on');
      const p = ballPoint();
      placeCursor(p.left, p.top);
    });
    later(780, () => {
      if (!running) return;
      cursor.classList.add('is-click');
      ball.classList.add('is-press');
    });
    later(920, () => {
      if (!running) return;
      cursor.classList.remove('is-click');
      ball.classList.remove('is-press');
      menu.classList.add('is-on');
    });
    later(2300, () => {
      if (!running) return;
      menu.classList.remove('is-on');
    });
    later(2500, () => {
      if (!running) return;
      // drag toward left
      unit.classList.add('is-drag');
      placeCursor(55, 48);
      unit.style.top = '54px';
      unit.style.right = '42%';
    });
    later(2950, () => {
      if (!running) return;
      placeCursor(18, 52);
      unit.style.right = '68%';
      unit.style.top = '64px';
    });
    later(3400, () => {
      if (!running) return;
      unit.classList.remove('is-drag');
      unit.style.top = '';
      unit.style.right = '';
      unit.classList.add('is-left');
      setEdge('left');
      const p = ballPoint();
      placeCursor(p.left, p.top);
    });
    later(3900, () => {
      if (!running) return;
      cursor.classList.add('is-click');
      ball.classList.add('is-press');
    });
    later(4040, () => {
      if (!running) return;
      cursor.classList.remove('is-click');
      ball.classList.remove('is-press');
      menu.classList.add('is-on');
    });
    later(5000, () => {
      if (!running) return;
      menu.classList.remove('is-on');
    });
    later(5200, () => {
      if (!running) return;
      unit.classList.add('is-drag');
      placeCursor(48, 50);
      unit.style.top = '58px';
      unit.style.left = '38%';
    });
    later(5650, () => {
      if (!running) return;
      placeCursor(78, 56);
      unit.style.left = '70%';
    });
    later(6100, () => {
      if (!running) return;
      unit.classList.remove('is-drag', 'is-left');
      unit.style.top = '';
      unit.style.left = '';
      setEdge('right');
      const p = ballPoint();
      placeCursor(p.left, p.top);
    });
    later(6600, () => {
      if (!running) return;
      cursor.classList.remove('is-on');
      later(400, loop);
    });
  }
  return {
    start() {
      if (running) return;
      running = true;
      loop();
    },
    stop() {
      running = false;
      clearTimers();
      resetIdle();
      menu.classList.add('is-on');
    },
  };
})();

/** 划词预览：鼠标左→右划选文字后弹出工具栏（关开关也播）。 */
const selBarDemoCtrl = (() => {
  const demo = document.getElementById('selBarDemo');
  if (!demo) return { start() {}, stop() {} };
  const fill = demo.querySelector('.sel-demo-hi-fill');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timers = [];
  let running = false;

  function clearTimers() {
    timers.forEach((id) => clearTimeout(id));
    timers = [];
  }
  function later(ms, fn) {
    timers.push(setTimeout(fn, ms));
  }
  function syncFillText() {
    if (!fill) return;
    const base = demo.querySelector('.sel-demo-hi-base');
    if (base) fill.textContent = base.textContent || '';
  }
  function pulse() {
    if (!running) return;
    clearTimers();
    demo.hidden = false;
    demo.setAttribute('aria-hidden', 'false');
    syncFillText();
    if (reduce.matches) {
      demo.classList.remove('is-play');
      demo.classList.add('is-replay');
      return;
    }
    demo.classList.remove('is-replay', 'is-play');
    void demo.offsetWidth;
    demo.classList.add('is-play');
    later(3400, pulse);
  }
  return {
    start() {
      if (running) return;
      running = true;
      pulse();
    },
    stop() {
      running = false;
      clearTimers();
      demo.classList.remove('is-play');
      demo.classList.add('is-replay');
    },
  };
})();

/** AI 目录预览：轮播高亮悬浮栏行 / 大卡片详情（关开关也播）。 */
const catalogDemoCtrl = (() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let timers = [];
  let running = false;

  function clearTimers() {
    timers.forEach((id) => clearTimeout(id));
    timers = [];
  }
  function later(ms, fn) {
    timers.push(setTimeout(fn, ms));
  }
  function pulse() {
    if (!running) return;
    clearTimers();
    const box = document.getElementById('catalogPreview');
    if (!box || !catalogPreviewTipRows(box).length) {
      later(800, pulse);
      return;
    }
    if (reduce.matches) {
      applyCatalogPreviewActive(catalogPreviewActive);
      return;
    }
    applyCatalogPreviewActive(catalogPreviewActive + 1);
    later(2400, pulse);
  }
  return {
    start() {
      if (running) return;
      running = true;
      pulse();
    },
    stop() {
      running = false;
      clearTimers();
    },
    bump() {
      if (!running) return;
      clearTimers();
      later(600, pulse);
    },
  };
})();

function syncPagePrefsDemos() {
  const prefsOpen = sheetPrefs && !sheetPrefs.hidden;
  if (prefsOpen && prefsPage === 'fab') pageFabDemoCtrl.start();
  else pageFabDemoCtrl.stop();
  if (prefsOpen && prefsPage === 'selbar') selBarDemoCtrl.start();
  else selBarDemoCtrl.stop();
  if (prefsOpen && prefsPage === 'catalog') catalogDemoCtrl.start();
  else catalogDemoCtrl.stop();
}
if (sheetPrefs) {
  new MutationObserver(syncPagePrefsDemos).observe(sheetPrefs, {
    attributes: true,
    attributeFilter: ['hidden'],
  });
}
const sheetShare = document.getElementById('sheetShare');
const sheetExport = document.getElementById('sheetExport');
const sheetClear = document.getElementById('sheetClear');
const clipColumnList = document.getElementById('clipColumnList');

let busy = false;
let lastStatus = null;
let portalIntegration = false;
const PENDING_PAGE_INTERPRET_KEY = 'lookon_pending_page_interpret';
const ONBOARD_KEY = 'lookon_onboarded_v2';
const NET_OFFER_KEY = 'lookon_net_perm_offer_v1';
/** 授权站点后自动重试的解读请求 */
let pendingAskRetry = null;
/** 开通通道后自动开始解读 */
let pendingStartInterpret = false;
let raccoonPollTimer = 0;
let raccoonPendingId = '';
let zenPollTimer = 0;
let zenPendingId = '';
let wbPollTimer = 0;
let wbPendingId = '';
let pageSnap = { title: '', url: '' };
let autoTimer = 0;
let autoGen = 0;
let autoDoneKeys = Object.create(null);
let autoHintKeys = Object.create(null);
let lastTabKey = '';
let lastUserQuestion = '';
let clipPrefsCache = null;
let clipPick = { columnKey: '', mode: 'summary' };
let exportTargetText = '';
let toastTimer = 0;
let sendShortcut = 'enter'; // enter | ctrlEnter | shiftEnter
let autoTemplateId = '__page_interpret__';
let templates = [];
let hiddenTplIds = [];
let pendingAuthUrl = '';
let activeStreamToken = '';
let streamBubble = null;
let thinkTimer = 0;
let streamIdleWatch = 0;

const BUILTIN_TEMPLATES = [
  { id: '__page_interpret__', labelKey: 'tplPage', prompt: '__page_interpret__', builtin: true },
  { id: '__eli5__', labelKey: 'tplEli5', prompt: '__eli5__', builtin: true },
  { id: '__translate_zh__', labelKey: 'tplZh', prompt: '__translate_zh__', builtin: true },
  { id: '__mindmap__', labelKey: 'tplMind', prompt: '__mindmap__', builtin: true },
];

function qLabel(id) {
  const map = {
    __summarize__: 'qSummarize',
    __keypoints__: 'qKeypoints',
    __eli5__: 'qEli5',
    __translate_zh__: 'qZh',
    __page_interpret__: 'qPage',
    __mindmap__: 'qMind',
  };
  return map[id] ? t(map[id]) : '';
}

const ACT_ICONS = {
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  delete: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  retry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  quote: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21c3 0 7-1 7-8V5H3v8h5"/><path d="M14 21c3 0 7-1 7-8V5h-7v8h5"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>',
  export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
  speak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
  stopSpeak: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  pauseSpeak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  resumeSpeak: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="8 5 19 12 8 19 8 5"/></svg>',
  speakVoice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
};

const MIN_AUTO_CHARS = 120;
const AUTO_DELAY_MS = 600;
const AUTO_SHORT_RETRY_MS = 1800;
const AUTO_SHORT_RETRY_MAX = 4;
const PORTAL_URL = 'https://my.onetone.app/';
const TPL_KEY = 'lookon_templates';
const TPL_TAGS_KEY = 'lookon_tpl_tags';
const TPL_TAG_BUILTIN = '__builtin__';
const TPL_TAG_MINE = '__mine__';
const SEND_KEY = 'lookon_send_shortcut';
const AUTO_TPL_KEY = 'lookon_auto_template';
const HIDDEN_TPL_KEY = 'lookon_hidden_templates';
const JINA_CONSENT_KEY = 'lookon_jina_consent';
const PUBLIC_FAILOVER_KEY = 'lookon_public_failover';
const BG_TAB_EXTRACT_KEY = 'lookon_bg_tab_extract';

let autoFollowEnabled = false; // 默认关：须设置里显式开启并确认披露
let jinaConsent = false;
let publicFailover = false;
let bgTabExtract = false;
let autoShortRetries = Object.create(null);

function normalizeSendShortcut(v) {
  if (v === 'ctrlEnter' || v === 'shiftEnter') return v;
  return 'enter';
}

function shortLabel(p) {
  if (!p) return t('lane');
  const keyed = t(`prov_${p.id}`);
  if (keyed && keyed !== `prov_${p.id}`) return keyed;
  if (p.shortLabel) return p.shortLabel;
  return String(p.label || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim() || t('lane');
}

function isCanonicalBuiltinPrompt(token, text) {
  const raw = String(text || '').trim();
  if (!raw) return false;
  if (isMagicQuestion(raw) && raw === token) return true;
  return allBuiltinInstructionTexts(token).includes(raw);
}

/** Chips / ask: builtins keep magic token so buildPrompt localizes; custom text stays custom. */
function effectiveAskPrompt(tpl) {
  if (!tpl) return '';
  const raw = String(tpl.prompt || '').trim();
  if (tpl.builtin && isMagicQuestion(tpl.id)) {
    if (!raw || isCanonicalBuiltinPrompt(tpl.id, raw)) return tpl.id;
  }
  return raw || tpl.id || '';
}

function displayTplPrompt(tpl) {
  if (!tpl) return '';
  const raw = String(tpl.prompt || '').trim();
  if (tpl.builtin && isMagicQuestion(tpl.id) && isCanonicalBuiltinPrompt(tpl.id, raw || tpl.id)) {
    return builtinInstruction(tpl.id, getUiLang());
  }
  if (isMagicQuestion(raw)) return builtinInstruction(raw, getUiLang()) || raw;
  return raw;
}

function isGuomuReaderUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const h = u.hostname.toLowerCase();
    if (h === 'my.onetone.app' || h.endsWith('.pages.dev')) return true;
    if (h === 'localhost' || h === '127.0.0.1') {
      return /portal|digest|reader|guomu|过目/i.test(u.pathname + u.hash);
    }
  } catch {
    /* ignore */
  }
  return false;
}

function isSkipAutoUrl(url) {
  const s = String(url || '').toLowerCase();
  if (!/^https?:\/\//.test(s)) return true;
  if (isGuomuReaderUrl(s)) return true;
  if (/chrome\.google\.com\/webstore|chromewebstore\.google\.com/.test(s)) return true;
  if (/\/(login|signin|signup|register|pay|checkout|billing|admin)(\/|$|\?)/.test(s)) return true;
  // AI chat SPAs: use 定点指针, never auto-interpret (extract+model loop / white-screen risk).
  try {
    const h = new URL(s).hostname;
    if (/^(www\.)?(chatgpt\.com|chat\.openai\.com)$/.test(h)) return true;
    if (/^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$/.test(h)) return true;
    if (h === 'gemini.google.com') return true;
    if (h === 'chat.deepseek.com') return true;
    if (/^(www\.)?doubao\.com$/.test(h)) return true;
    if (h === 'yuanbao.tencent.com') return true;
  } catch {
    /* ignore */
  }
  return false;
}

function cancelAutoInterpret() {
  autoGen += 1;
  if (autoTimer) {
    clearTimeout(autoTimer);
    autoTimer = 0;
  }
}

function send(type, payload) {
  try {
    if (!chrome || !chrome.runtime || !chrome.runtime.id) {
      return Promise.resolve({ ok: false, error: 'extension_reloaded' });
    }
    const fn = chrome.runtime.sendMessage;
    if (typeof fn !== 'function') {
      return Promise.resolve({ ok: false, error: 'extension_reloaded' });
    }
    // SW 挂起时 sendMessage 可能永不 settle → 侧栏卡在「检测当前页」/通道空白
    const call = Promise.resolve(fn.call(chrome.runtime, { type, payload }))
      .then((res) => {
        if (res == null) {
          return { ok: false, error: 'no_response' };
        }
        return res;
      })
      .catch((e) => ({
        ok: false,
        error: String((e && e.message) || e || 'send_failed'),
      }));
    const waitMs = type === 'chat' ? 90000 : 5000;
    return Promise.race([
      call,
      new Promise((resolve) =>
        setTimeout(() => resolve({ ok: false, error: 'send_timeout' }), waitMs)
      ),
    ]);
  } catch (e) {
    return Promise.resolve({
      ok: false,
      error: String((e && e.message) || e || 'send_failed'),
    });
  }
}

/** Official brand marks (PNG under icons/providers/). */
function providerIconSvg(id) {
  const file =
    id === 'kilo'
      ? 'kilo.png'
      : id === 'chrome_ai'
        ? 'chrome_ai.png'
        : id === 'raccoon'
          ? 'raccoon.png'
          : id === 'workbuddy'
            ? 'workbuddy.png'
            : id === 'opencode_zen'
                ? 'opencode.png'
                : id === 'kimi_web'
                  ? 'kimi.png'
                  : '';
  if (file) {
    return `<span class="p-ico p-ico-img" title=""><img src="icons/providers/${file}" alt="" /></span>`;
  }
  if (id === 'pollinations') {
    const common = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"';
    return `<span class="p-ico" style="background:#7c3aed" title="${t('prov_pollinations')}"><svg ${common}><circle cx="12" cy="12" r="8" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="#fff"/></svg></span>`;
  }
  return `<span class="p-ico" style="background:#e5e5e5"></span>`;
}

function toast(text) {
  if (!toastEl) return;
  toastEl.hidden = false;
  toastEl.textContent = String(text || '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
    toastTimer = 0;
  }, 2600);
}

let dialogFocusReturn = null;
let activeDialogEl = null;

function focusableIn(root) {
  if (!root) return [];
  return Array.from(
    root.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => {
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

function openSheet(el) {
  if (!el) return;
  dialogFocusReturn = document.activeElement;
  el.hidden = false;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  activeDialogEl = el;
  const card = el.querySelector('.sheet-card') || el;
  const list = focusableIn(card);
  const prefer =
    list.find((b) => b.classList.contains('primary')) ||
    list.find((b) => b.id && /Close$/i.test(b.id)) ||
    list[0];
  if (prefer) {
    try {
      prefer.focus();
    } catch {
      /* ignore */
    }
  }
}

function closeSheet(el) {
  if (!el) return;
  el.hidden = true;
  if (activeDialogEl === el) activeDialogEl = null;
  const ret = dialogFocusReturn;
  dialogFocusReturn = null;
  if (ret && typeof ret.focus === 'function' && document.contains(ret)) {
    try {
      ret.focus();
    } catch {
      /* ignore */
    }
  }
}

function closeTopOverlay() {
  const menu = document.getElementById('tplMenu');
  if (menu && !menu.hidden) {
    hideTplMenu();
    return true;
  }
  if (modelPop && !modelPop.hidden) {
    modelPop.hidden = true;
    if (dialogFocusReturn && document.contains(dialogFocusReturn)) {
      try {
        dialogFocusReturn.focus();
      } catch {
        /* ignore */
      }
    }
    dialogFocusReturn = null;
    return true;
  }
  if (authOverlay && !authOverlay.hidden) {
    hideAllAuthUi();
    if (dialogFocusReturn && document.contains(dialogFocusReturn)) {
      try {
        dialogFocusReturn.focus();
      } catch {
        /* ignore */
      }
    }
    dialogFocusReturn = null;
    return true;
  }
  if (activeDialogEl && !activeDialogEl.hidden) {
    closeSheet(activeDialogEl);
    return true;
  }
  const openSheetEl = document.querySelector('.sheet:not([hidden])');
  if (openSheetEl) {
    closeSheet(openSheetEl);
    return true;
  }
  return false;
}

let askGen = 0;

function setBusy(on) {
  busy = on;
  if (btnConnect) btnConnect.disabled = on;
  // 生成中仍可打字；发送会打断当前回答（见 btnSend）
  if (qEl) qEl.disabled = false;
  // 解读中仍可点模板 / 切换模型（下次提问生效）；收藏 / 清空 / 设置保持可用
  if (btnModelPick) btnModelPick.disabled = false;
  if (askBox) askBox.classList.toggle('is-busy', on);
  if (btnSend) {
    btnSend.classList.toggle('is-busy', on);
    btnSend.hidden = !!on;
  }
  if (btnStop) btnStop.hidden = !on;
  document.querySelectorAll('#readActions .read-tab').forEach((b) => {
    b.disabled = false;
  });
  if (on) hidePageTip();
  syncSendBtn();
}

function interruptAsk() {
  askGen += 1;
  cancelAutoInterpret();
  const token = activeStreamToken;
  const partial =
    streamBubble && streamBubble.gotText
      ? String(streamBubble.bubble.getAttribute('data-raw') || '').trim()
      : '';
  if (partial.length >= 20) {
    finishStreamBubble(partial);
    note(t('askStoppedPartial'), 'sys');
  } else {
    dropStreamBubble();
  }
  activeStreamToken = '';
  if (token) send('chat_abort', { streamToken: token }).catch(() => {});
  try {
    btnSend.classList.remove('is-sending');
  } catch {
    /* ignore */
  }
  if (busy) setBusy(false);
}

function stopAsk() {
  if (!busy && !activeStreamToken) return;
  interruptAsk();
  toast(t('askStopped'));
}

function syncSendBtn() {
  if (!btnSend) return;
  const has = !!String((qEl && qEl.value) || '').trim();
  btnSend.disabled = !has;
  btnSend.classList.toggle('is-empty', !has);
  btnSend.title = busy && has ? t('busyResend') : busy ? t('busyAsk') : t('send');
}

const authOkHost = document.getElementById('authOkHost');

function showAuth(kind, title) {
  if (authOverlay.hidden) dialogFocusReturn = document.activeElement;
  authOverlay.hidden = false;
  authOverlay.setAttribute('role', 'dialog');
  authOverlay.setAttribute('aria-modal', 'true');
  authTitle.textContent = title || t('authTitleDefault');
  if (qrHost) qrHost.classList.toggle('is-on', kind === 'qr');
  if (zenHost) zenHost.classList.toggle('is-on', kind === 'zen');
  if (wbHost) wbHost.classList.toggle('is-on', kind === 'wb');
  if (apiHost) apiHost.classList.toggle('is-on', kind === 'api');
  if (authOkHost) authOkHost.classList.toggle('is-on', kind === 'ok');
  const closeBtn = document.getElementById('btnAuthClose');
  if (closeBtn) {
    try {
      closeBtn.focus();
    } catch {
      /* ignore */
    }
  }
}

function hideAuth() {
  authOverlay.hidden = true;
  [qrHost, zenHost, wbHost, apiHost, authOkHost].forEach((el) => {
    if (el) el.classList.remove('is-on');
  });
}

function showAuthSuccess(title, hint) {
  hideAllAuthUi();
  afterChannelReady(hint || title || t('authReady'));
}

function anyAuthPanelOn(except) {
  return [qrHost, zenHost, wbHost, apiHost, authOkHost].some(
    (el) => el && el !== except && el.classList.contains('is-on')
  );
}
function hideQr() {
  raccoonPendingId = '';
  if (raccoonPollTimer) {
    clearTimeout(raccoonPollTimer);
    raccoonPollTimer = 0;
  }
  qrFrame.innerHTML = '';
  qrHost.classList.remove('is-on');
  if (!anyAuthPanelOn()) hideAuth();
}
function hideZen() {
  // 只关 UI；pending / 后台轮询继续（同 WorkBuddy），否则授权回来永远验不成
  zenQr.innerHTML = '';
  zenCode.textContent = '';
  zenHost.classList.remove('is-on');
  if (!anyAuthPanelOn()) hideAuth();
}
function hideWb() {
  // 只关 UI；不要清 pending / 停轮询（浏览器登录成功后还靠 poll 拿 token）
  wbHost.classList.remove('is-on');
  if (!anyAuthPanelOn()) hideAuth();
}
function hideAllAuthUi() {
  // 关面板：清 UI；OpenCode/WorkBuddy 的 pending 留给后台 poll（showZen 也会调这里）
  if (raccoonPollTimer) clearTimeout(raccoonPollTimer);
  raccoonPollTimer = 0;
  raccoonPendingId = '';
  qrFrame.innerHTML = '';
  zenQr.innerHTML = '';
  zenCode.textContent = '';
  hideAuth();
}

function showQr(authUrl) {
  hideAllAuthUi();
  const Qr = globalThis.OneToneRaccoonQr;
  const svg =
    Qr && typeof Qr.renderSvg === 'function' ? Qr.renderSvg(String(authUrl), { size: 180 }) : '';
  showAuth('qr', t('authQrTitle'));
  if (!svg) {
    qrHint.textContent = t('authQrFail');
    return;
  }
  qrHint.textContent = t('authQrHint');
  qrFrame.innerHTML = svg;
}
function showZen(authUrl, userCode, opened) {
  hideAllAuthUi();
  pendingAuthUrl = String(authUrl || '');
  showAuth('zen', t('authZenTitle'));
  zenHint.textContent = opened ? t('authZenOpened') : t('authZenManual');
  zenCode.textContent = userCode ? t('authZenCode', { code: userCode }) : '';
  const Qr = globalThis.OneToneRaccoonQr;
  const svg =
    Qr && typeof Qr.renderSvg === 'function' && authUrl
      ? Qr.renderSvg(String(authUrl), { size: 160 })
      : '';
  zenQr.innerHTML = svg || '';
}
function showWb(authUrl, opened) {
  hideAllAuthUi();
  pendingAuthUrl = String(authUrl || '');
  showAuth('wb', t('authWbTitle'));
  const hint = document.getElementById('wbHint');
  if (hint) {
    hint.textContent = opened
      ? t('authWbOpened')
      : pendingAuthUrl
        ? t('authWbManual')
        : t('authWbBadUrl');
  }
}

async function openPendingAuth() {
  if (!pendingAuthUrl) {
    toast(t('authNoUrl'));
    return;
  }
  const res = await send('open_auth_url', { url: pendingAuthUrl });
  if (res && res.opened) toast(t('authOpened'));
  else toast(t('authOpenFail'));
}


function applyStreamFxClass() {
  try {
    document.body.classList.toggle('stream-fx-plain', streamFxPref === 'plain');
    document.body.classList.toggle('stream-fx-classic', streamFxPref !== 'plain');
  } catch (_) {}
}

let scrollLogRaf = 0;
/** @param {boolean} [force] @param {{ smooth?: boolean }} [opts] */
function scrollLogToEnd(force, opts) {
  if (!logEl) return;
  if (!(force || scrollPref === 'follow' || stickLogBottom)) {
    syncScrollBottomFab();
    return;
  }
  stickLogBottom = true;
  const smooth = !!(opts && opts.smooth);
  if (smooth || force) {
    if (scrollLogRaf) {
      cancelAnimationFrame(scrollLogRaf);
      scrollLogRaf = 0;
    }
    if (smooth) {
      logEl.scrollTo({ top: logEl.scrollHeight, behavior: 'smooth' });
    } else {
      logEl.scrollTop = logEl.scrollHeight;
    }
    syncScrollBottomFab();
    return;
  }
  // Stream / long reply: rAF coalesce + soft chase when far behind.
  if (scrollLogRaf) return;
  scrollLogRaf = requestAnimationFrame(() => {
    scrollLogRaf = 0;
    if (!logEl || !stickLogBottom) {
      syncScrollBottomFab();
      return;
    }
    const target = Math.max(0, logEl.scrollHeight - logEl.clientHeight);
    const cur = logEl.scrollTop;
    const gap = target - cur;
    if (gap > 140) {
      logEl.scrollTop = cur + Math.max(48, gap * 0.42);
      scrollLogToEnd(false);
    } else {
      logEl.scrollTop = target;
    }
    syncScrollBottomFab();
  });
}

function syncScrollBottomFab() {
  if (!btnScrollBottom || !logEl) return;
  const show = !isNearBottom(logEl, 80) && logEl.scrollHeight > logEl.clientHeight + 40;
  btnScrollBottom.hidden = !show;
}

function paintLogNav() {
  if (!logNavEl || !logEl) return;
  const wraps = [...logEl.querySelectorAll('.msg-wrap')].filter((w) => !w.hidden);
  logNavEl.innerHTML = '';
  if (wraps.length < 2) {
    logNavEl.hidden = true;
    if (logNavTipEl) logNavTipEl.hidden = true;
    return;
  }
  logNavEl.hidden = false;
  wraps.forEach((wrap, i) => {
    const isUser = wrap.classList.contains('is-user');
    const bubble = wrap.querySelector('.msg');
    const raw = bubble
      ? String(bubble.getAttribute('data-raw') || bubble.textContent || '').trim()
      : '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'log-nav-dot' + (isUser ? ' is-user' : '');
    btn.dataset.idx = String(i);
    btn.setAttribute('aria-label', (isUser ? 'Q' : 'A') + (i + 1));
    // Preview only AI answers — never surface user questions in the right tip.
    if (!isUser) {
      btn.addEventListener('mouseenter', () => {
        if (!logNavTipEl) return;
        logNavTipEl.textContent = raw.replace(/\s+/g, ' ').slice(0, 120) || '…';
        logNavTipEl.hidden = false;
        const r = btn.getBoundingClientRect();
        const shell = logNavEl.parentElement;
        const sr = shell ? shell.getBoundingClientRect() : r;
        logNavTipEl.style.top = `${Math.max(8, r.top - sr.top)}px`;
        logNavTipEl.style.right = '22px';
        logNavTipEl.style.transform = 'none';
      });
      btn.addEventListener('mouseleave', () => {
        if (logNavTipEl) logNavTipEl.hidden = true;
      });
    }
    btn.addEventListener('click', () => {
      wrap.scrollIntoView({ block: 'start', behavior: 'smooth' });
      stickLogBottom = isNearBottom(logEl, 80);
      syncScrollBottomFab();
    });
    logNavEl.appendChild(btn);
  });
  syncLogNavActive();
}

function syncLogNavActive() {
  if (!logNavEl || !logEl || logNavEl.hidden) return;
  const wraps = [...logEl.querySelectorAll('.msg-wrap')];
  const dots = [...logNavEl.querySelectorAll('.log-nav-dot')];
  if (!wraps.length || wraps.length !== dots.length) return;
  const focusY = logEl.scrollTop + Math.min(120, logEl.clientHeight * 0.28);
  let best = 0;
  let bestDist = Infinity;
  wraps.forEach((wrap, i) => {
    const mid = wrap.offsetTop + Math.min(wrap.offsetHeight * 0.35, 48);
    const d = Math.abs(mid - focusY);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  dots.forEach((dot, i) => dot.classList.toggle('is-on', i === best));
}

let prefsPage = 'chat';

function setPrefsPage(id) {
  let next = String(id || 'chat');
  // Removed "perm" page: net access lives under boost.
  if (next === 'perm') next = 'boost';
  const known = new Set(['chat', 'boost', 'ui', 'page', 'catalog', 'fab', 'selbar', 'keys', 'voice', 'tpl']);
  if (!known.has(next)) next = 'chat';
  prefsPage = next;
  document.querySelectorAll('#prefsBody .pref-page').forEach((page) => {
    page.hidden = page.getAttribute('data-pref-page') !== next;
  });
  document.querySelectorAll('#prefsRail [data-pref-page]').forEach((btn) => {
    btn.classList.toggle('is-on', btn.getAttribute('data-pref-page') === next);
  });
  syncPagePrefsDemos();
  if (next === 'page') playNewPageDemoOnce();
  if (next === 'chat') playAutoQuoteDemoOnce();
  if (next === 'keys') refreshCmdShortcuts().catch(() => {});
}

async function refreshCmdShortcuts() {
  const host = document.getElementById('cmdShortcutList');
  const err = document.getElementById('cmdShortcutErr');
  if (err) {
    err.hidden = true;
    err.textContent = '';
  }
  const cmdOpts = { t };
  try {
    if (!chrome.commands || !chrome.commands.getAll) {
      paintCommandList(host, null, cmdOpts);
      return;
    }
    const all = await chrome.commands.getAll();
    paintCommandList(host, commandsByName(all), cmdOpts);
  } catch (e) {
    paintCommandList(host, null, cmdOpts);
    if (err) {
      err.hidden = false;
      err.textContent = String((e && e.message) || e || t('cmdKeysReadFail'));
    }
  }
}

function paintChatPrefs() {
  const reopen = document.getElementById('reopenPrefs');
  if (reopen) {
    reopen.querySelectorAll('label').forEach((lab) => {
      const v = lab.getAttribute('data-reopen');
      const on = v === reopenPref;
      lab.classList.toggle('is-on', on);
      const input = lab.querySelector('input');
      if (input) input.checked = on;
    });
  }
  document.querySelectorAll('#scrollPrefs [data-scroll]').forEach((btn) => {
    btn.classList.toggle('is-on', btn.getAttribute('data-scroll') === scrollPref);
  });
  document.querySelectorAll('#streamFxPrefs [data-fx]').forEach((btn) => {
    btn.classList.toggle('is-on', btn.getAttribute('data-fx') === streamFxPref);
  });
  const aq = document.getElementById('chkAutoQuote');
  if (aq) aq.checked = !!autoQuoteOn;
  applyStreamFxClass();
  paintAppearancePrefs();
  paintMsgFontPrefs();
  paintTtsRatePrefs();
}

/** Last quote the user dismissed with × — ignore re-publishes of the same text. */
let quoteDismissed = '';

function paintSelQuote() {
  const box = document.getElementById('selQuote');
  const body = document.getElementById('selQuoteText');
  if (!box) return;
  const text = String(quotedSelection || '').trim();
  if (!text) {
    box.hidden = true;
    box.classList.remove('is-on');
    if (body) body.textContent = '';
    return;
  }
  box.hidden = false;
  box.classList.add('is-on');
  if (body) body.textContent = text.length > 600 ? text.slice(0, 600) + '…' : text;
}

function clearSelQuote(opts) {
  opts = opts || {};
  if (opts.dismiss) {
    const cur = String(quotedSelection || '').trim();
    if (cur) quoteDismissed = cur;
  }
  quotedSelection = '';
  paintSelQuote();
  if (opts.persist === false) return;
  try {
    chrome.storage.local.remove(QUOTE_SELECTION_KEY).catch(() => {});
  } catch {
    /* ignore */
  }
}

function setSelQuote(text) {
  const next = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (next.length < 2) {
    quotedSelection = '';
    paintSelQuote();
    return;
  }
  // User ×'d this exact snippet — don't bounce it back from storage/selection.
  if (next === quoteDismissed) return;
  quoteDismissed = '';
  quotedSelection = next;
  paintSelQuote();
}

async function persistLiveSession() {
  try {
    const msgs = [];
    logEl.querySelectorAll('.msg-wrap').forEach((wrap) => {
      const role = wrap.classList.contains('is-user')
        ? 'user'
        : wrap.classList.contains('is-assistant')
          ? 'assistant'
          : '';
      if (!role) return;
      const bubble = wrap.querySelector('.msg');
      if (!bubble) return;
      if (
        bubble.classList.contains('is-thinking') ||
        bubble.classList.contains('is-sys') ||
        bubble.classList.contains('is-err')
      ) {
        return;
      }
      const raw = bubble.getAttribute('data-raw');
      const text = String(raw != null ? raw : bubble.textContent || '').trim();
      if (!text) return;
      const at = Number(wrap.dataset.at) || Date.now();
      const quote = String(wrap.dataset.quote || '').trim().slice(0, 4000);
      msgs.push({ role, text: text.slice(0, 8000), at, ...(quote ? { quote } : {}) });
    });
    if (!msgs.length) {
      await chrome.storage.local.remove(SESSION_KEY);
      return;
    }
    await chrome.storage.local.set({
      [SESSION_KEY]: {
        at: Date.now(),
        title: (pageSnap && pageSnap.title) || '',
        url: (pageSnap && pageSnap.url) || '',
        msgs,
      },
    });
  } catch (_) {
    /* ignore */
  }
}

async function restoreLiveSessionIfNeeded() {
  try {
    const data = await chrome.storage.local.get(SESSION_KEY);
    const session = data[SESSION_KEY];
    if (!session || !shouldRestoreSession(session.at, Date.now(), reopenPref)) {
      if (reopenPref === 'new') await chrome.storage.local.remove(SESSION_KEY);
      return false;
    }
    const msgs = normalizeSessionMsgs(session);
    if (!msgs.length) return false;
    if (logEl.querySelector('.msg-wrap')) return false;
    msgs.forEach((m) => {
      if (m.role === 'user' && m.quote) addQuotedUserChat(m.text, m.quote, m.at);
      else addChat(m.text, m.role, m.at);
    });
    if (session.title || session.url) paintPageHead(session.title, session.url);
    toast(t('sessionRestored'));
    return true;
  } catch (_) {
    return false;
  }
}


function note(text, kind) {
  if (!logEl) return null;
  const el = document.createElement('div');
  el.className = 'msg is-' + (kind === 'err' ? 'err' : 'sys');
  el.textContent = text;
  logEl.appendChild(el);
  scrollLogToEnd();
  if (kind !== 'err') {
    setTimeout(() => {
      try {
        el.remove();
      } catch {
        /* ignore */
      }
    }, 3200);
  }
  return el;
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function laneDisplayName(providerId) {
  const id = String(providerId || '');
  if (id === 'kilo') return t('prov_kilo');
  if (id === 'pollinations') return t('prov_pollinations');
  if (id === 'kimi_web') return t('prov_kimi_web');
  if (id === 'raccoon') return t('prov_raccoon');
  if (id === 'workbuddy') return t('prov_workbuddy');
  if (id === 'opencode_zen') return t('prov_opencode_zen');
  if (id === 'chrome_ai') return t('prov_chrome_ai');
  const p = ((lastStatus && lastStatus.providers) || []).find((x) => x && x.id === id);
  return shortLabel(p) || t('authCurrentLane');
}

/** 把 openai_chat_429 一类代码翻成人话：失败：code（说明）。 */
function friendlyLaneError(msg, providerId) {
  const m = String(msg || '').trim();
  const lane = laneDisplayName(providerId);
  const codeMatch = m.match(/openai_chat_\d{3}|openai_chat_[a-z_]+|chat_stream_timeout/i);
  const code = codeMatch ? codeMatch[0] : '';
  let tip = '';
  if (/openai_chat_429|\b429\b/i.test(m)) {
    tip = t('laneErrBusy');
  } else if (/openai_chat_402|\b402\b/i.test(m)) {
    tip = t('laneErrQuota', { lane });
  } else if (/openai_chat_401|openai_chat_403|\b401\b|\b403\b/i.test(m)) {
    tip = t('laneErrAuth', { lane });
  } else if (/openai_chat_empty/i.test(m)) {
    tip = t('laneErrEmpty', { lane });
  } else if (/openai_chat_timeout|chat_stream_timeout/i.test(m)) {
    tip = t('laneErrTimeout', { lane });
  } else if (/openai_chat_5\d\d/i.test(m)) {
    tip = t('laneErrServer', { lane });
  } else if (/^openai_chat_/i.test(m)) {
    tip = t('laneErrGeneric', { lane });
  } else {
    return '';
  }
  return code ? t('laneErrFailCode', { code, tip }) : t('laneErrFail', { tip });
}

let ttsUtterance = null;
let ttsVoicePref = ''; // '' = auto; else SpeechSynthesisVoice.name
let ttsAutoOn = false;
let ttsRatePref = 1;
let msgFontPref = 'md';
let appearancePref = 'light';
/** @type {{ id: string, pinned: boolean }[]} */
let tplLayout = [];
/** @type {{ id: string, label: string }[]} */
let tplTags = [];
/** @type {string} */
let tplTagFilter = TPL_TAG_BUILTIN;
let ttsPaused = false;
let ttsGen = 0;
/** @type {HTMLElement|null} */
let ttsSpeakingWrap = null;
/** @type {HTMLElement|null} */
let ttsSpeakBtn = null;
/** @type {HTMLElement|null} */
let ttsVoiceBtn = null;

function hardCancelSpeak() {
  try {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
  ttsUtterance = null;
  ttsPaused = false;
}

function paintTtsDock() {
  const dock = document.getElementById('ttsDock');
  const pauseBtn = document.getElementById('btnTtsPause');
  if (!dock) return;
  const on = !!(ttsUtterance || ttsSpeakingWrap);
  dock.classList.toggle('is-on', on);
  if (!pauseBtn) return;
  pauseBtn.classList.toggle('is-paused', !!ttsPaused);
  pauseBtn.title = ttsPaused ? t('resumeSpeak') : t('pauseSpeak');
  pauseBtn.setAttribute('aria-label', pauseBtn.title);
  pauseBtn.innerHTML = ttsPaused ? ACT_ICONS.resumeSpeak : ACT_ICONS.pauseSpeak;
  if (ttsSpeakBtn && ttsSpeakBtn.isConnected && ttsSpeakBtn.dataset.act === 'pauseSpeak') {
    ttsSpeakBtn.title = pauseBtn.title;
    ttsSpeakBtn.setAttribute('aria-label', pauseBtn.title);
    ttsSpeakBtn.innerHTML = pauseBtn.innerHTML;
  }
}

function restoreSpeakButtons() {
  if (ttsSpeakBtn && ttsSpeakBtn.isConnected) {
    ttsSpeakBtn.dataset.act = 'speak';
    ttsSpeakBtn.title = t('speak');
    ttsSpeakBtn.setAttribute('aria-label', t('speak'));
    ttsSpeakBtn.innerHTML = ACT_ICONS.speak;
    ttsSpeakBtn.classList.remove('is-tts-on');
  }
  if (ttsVoiceBtn && ttsVoiceBtn.isConnected) {
    if (ttsVoiceBtn.dataset.ttsEphemeral === '1') {
      try {
        ttsVoiceBtn.remove();
      } catch {
        /* ignore */
      }
    } else {
      ttsVoiceBtn.dataset.act = 'speakVoice';
      ttsVoiceBtn.title = t('ttsPickVoice');
      ttsVoiceBtn.setAttribute('aria-label', t('ttsPickVoice'));
      ttsVoiceBtn.innerHTML = ACT_ICONS.speakVoice;
      ttsVoiceBtn.classList.remove('is-tts-on');
      ttsVoiceBtn.classList.add('is-voice-caret');
    }
  }
  ttsSpeakBtn = null;
  ttsVoiceBtn = null;
}

function clearSpeakUi() {
  if (ttsSpeakingWrap && ttsSpeakingWrap.isConnected) {
    ttsSpeakingWrap.classList.remove('is-speaking');
  }
  ttsSpeakingWrap = null;
  restoreSpeakButtons();
  paintTtsDock();
}

function stopSpeak() {
  ttsGen += 1;
  hardCancelSpeak();
  clearSpeakUi();
  hideTtsVoiceMenu();
}

function togglePauseSpeak() {
  if (!window.speechSynthesis || !ttsUtterance) return;
  try {
    if (ttsPaused) {
      window.speechSynthesis.resume();
      ttsPaused = false;
    } else {
      window.speechSynthesis.pause();
      ttsPaused = true;
    }
  } catch {
    /* ignore */
  }
  paintTtsDock();
}

function listTtsVoices() {
  try {
    return window.speechSynthesis ? window.speechSynthesis.getVoices() || [] : [];
  } catch {
    return [];
  }
}

/** Short single-line voice label: drop " - Chinese (...)" clutter. */
function shortVoiceLabel(v) {
  const raw = String((v && v.name) || '');
  const name = (raw.split(/\s+-\s+/)[0] || raw).trim() || raw;
  const lang = String((v && v.lang) || '').trim();
  return lang ? `${name} · ${lang}` : name;
}

function paintTtsVoiceSelect() {
  const sel = document.getElementById('ttsVoiceSelect');
  if (!sel) return;
  const lang = ttsLangTag(getUiLang());
  const prefix = lang.slice(0, 2).toLowerCase();
  const voices = listTtsVoices()
    .filter((v) => scoreVoice(v, prefix) >= 0)
    .sort((a, b) => scoreVoice(b, prefix) - scoreVoice(a, prefix));
  const prev = ttsVoicePref;
  sel.innerHTML = '';
  const optAuto = document.createElement('option');
  optAuto.value = '';
  optAuto.textContent = t('ttsAuto');
  sel.appendChild(optAuto);
  voices.forEach((v) => {
    const o = document.createElement('option');
    o.value = v.name;
    o.textContent = shortVoiceLabel(v);
    sel.appendChild(o);
  });
  // Keep manual pick even if it is another language (user choice).
  if (prev && !voices.some((v) => v.name === prev)) {
    const orphan = listTtsVoices().find((v) => v.name === prev);
    if (orphan) {
      const o = document.createElement('option');
      o.value = orphan.name;
      o.textContent = shortVoiceLabel(orphan);
      sel.appendChild(o);
    }
  }
  sel.value = prev && [...sel.options].some((o) => o.value === prev) ? prev : '';
  if (!sel.value) ttsVoicePref = '';
}

function hideTtsVoiceMenu() {
  const menu = document.getElementById('ttsVoiceMenu');
  if (menu) menu.hidden = true;
}

async function applyTtsVoicePref(name) {
  ttsVoicePref = String(name || '');
  try {
    await chrome.storage.local.set({ [TTS_VOICE_PREF_KEY]: ttsVoicePref });
  } catch {
    /* ignore */
  }
  paintTtsVoiceSelect();
  hideTtsVoiceMenu();
  toast(ttsVoicePref ? t('ttsVoiceSet', { name: ttsVoicePref }) : t('ttsVoiceAuto'));
}

function openTtsVoiceMenu(anchor) {
  if (!anchor) return;
  let menu = document.getElementById('ttsVoiceMenu');
  if (!menu) {
    menu = document.createElement('div');
    menu.id = 'ttsVoiceMenu';
    menu.className = 'tts-voice-menu';
    menu.hidden = true;
    document.body.appendChild(menu);
  }
  const lang = ttsLangTag(getUiLang());
  const prefix = lang.slice(0, 2).toLowerCase();
  let voices = listTtsVoices()
    .filter((v) => scoreVoice(v, prefix) >= 0)
    .sort((a, b) => scoreVoice(b, prefix) - scoreVoice(a, prefix));
  if (!voices.length) voices = listTtsVoices().slice(0, 24);
  menu.innerHTML = '';
  const mk = (value, label, on) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tts-voice-item' + (on ? ' is-on' : '');
    b.textContent = label;
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      applyTtsVoicePref(value).catch(() => {});
    });
    menu.appendChild(b);
  };
  mk('', t('ttsAuto'), !ttsVoicePref);
  voices.forEach((v) => {
    if (!v || !v.name) return;
    mk(v.name, shortVoiceLabel(v), ttsVoicePref === v.name);
  });
  if (!voices.length) {
    const empty = document.createElement('p');
    empty.className = 'tts-voice-empty';
    empty.textContent = t('speakUnavailable');
    menu.appendChild(empty);
  }
  menu.hidden = false;
  const r = anchor.getBoundingClientRect();
  const w = Math.min(320, Math.max(200, window.innerWidth - 16));
  let left = Math.min(r.left, window.innerWidth - w - 8);
  left = Math.max(8, left);
  let top = r.bottom + 6;
  menu.style.width = w + 'px';
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  requestAnimationFrame(() => {
    const h = menu.offsetHeight || 0;
    if (top + h > window.innerHeight - 8) {
      menu.style.top = Math.max(8, r.top - h - 6) + 'px';
    }
  });
}

function enterSpeakUi(wrap, speakBtn, voiceBtn) {
  restoreSpeakButtons();
  if (ttsSpeakingWrap && ttsSpeakingWrap.isConnected) {
    ttsSpeakingWrap.classList.remove('is-speaking');
  }
  ttsSpeakingWrap = null;
  if (wrap && wrap.isConnected) {
    wrap.classList.add('is-speaking');
    ttsSpeakingWrap = wrap;
    try {
      wrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch {
      /* ignore */
    }
  }
  if (speakBtn && speakBtn.isConnected) {
    ttsSpeakBtn = speakBtn;
    speakBtn.dataset.act = 'pauseSpeak';
    speakBtn.title = t('pauseSpeak');
    speakBtn.setAttribute('aria-label', t('pauseSpeak'));
    speakBtn.innerHTML = ACT_ICONS.pauseSpeak;
    speakBtn.classList.add('is-tts-on');
  }
  const stopHost =
    voiceBtn && voiceBtn.isConnected
      ? voiceBtn
      : speakBtn && speakBtn.nextElementSibling && speakBtn.nextElementSibling.dataset
        ? speakBtn.nextElementSibling
        : null;
  if (stopHost && stopHost.isConnected) {
    // Prefer the chevron button as stop while speaking.
    if (stopHost.dataset.act === 'speakVoice' || stopHost === voiceBtn) {
      ttsVoiceBtn = stopHost;
      stopHost.dataset.act = 'stopSpeak';
      stopHost.title = t('stopSpeak');
      stopHost.setAttribute('aria-label', t('stopSpeak'));
      stopHost.innerHTML = ACT_ICONS.stopSpeak;
      stopHost.classList.remove('is-voice-caret');
      stopHost.classList.add('is-tts-on');
    }
  } else if (speakBtn && speakBtn.parentElement) {
    // No chevron (legacy) — append a stop next to speak for this session.
    const stop = document.createElement('button');
    stop.type = 'button';
    stop.dataset.act = 'stopSpeak';
    stop.title = t('stopSpeak');
    stop.setAttribute('aria-label', t('stopSpeak'));
    stop.innerHTML = ACT_ICONS.stopSpeak;
    stop.classList.add('is-tts-on');
    speakBtn.insertAdjacentElement('afterend', stop);
    ttsVoiceBtn = stop;
    stop.dataset.ttsEphemeral = '1';
  }
  hideTtsVoiceMenu();
  paintTtsDock();
}

function speakText(text, btn, wrap) {
  const body = String(text || '')
    .replace(/[#>*`_~\-\[\]\(\)]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!body) {
    toast(t('speakEmpty'));
    return;
  }
  if (!window.speechSynthesis) {
    toast(t('speakUnavailable'));
    return;
  }
  const myGen = (ttsGen += 1);
  hardCancelSpeak();
  // Don't clearSpeakUi here — cancel()'s deferred onend must not wipe the new UI.
  const speakBtn =
    btn && btn.dataset && btn.dataset.act === 'speak'
      ? btn
      : wrap && wrap.querySelector
        ? wrap.querySelector('[data-act="speak"]')
        : null;
  const voiceBtn =
    wrap && wrap.querySelector ? wrap.querySelector('[data-act="speakVoice"]') : null;
  const u = new SpeechSynthesisUtterance(body.slice(0, 6000));
  const lang = ttsLangTag(getUiLang());
  u.lang = lang;
  const voice = pickBestVoice(listTtsVoices(), lang, ttsVoicePref);
  if (voice) u.voice = voice;
  u.rate = ttsRateValue(ttsRatePref);
  ttsUtterance = u;
  ttsPaused = false;
  enterSpeakUi(wrap || null, speakBtn || btn || null, voiceBtn);
  const finish = () => {
    if (myGen !== ttsGen) return;
    ttsUtterance = null;
    ttsPaused = false;
    clearSpeakUi();
  };
  u.onend = finish;
  u.onerror = finish;
  // Chrome often drops the next speak() if called in the same turn as cancel().
  setTimeout(() => {
    if (myGen !== ttsGen) return;
    try {
      window.speechSynthesis.speak(u);
    } catch {
      if (myGen !== ttsGen) return;
      hardCancelSpeak();
      clearSpeakUi();
      toast(t('speakUnavailable'));
    }
  }, 50);
}

function bindMsgActions(wrap, role, text) {
  const bar = document.createElement('div');
  bar.className = 'msg-acts';
  const acts = [
    { id: 'copy', label: t('copy') },
    { id: 'delete', label: t('del') },
  ];
  if (role === 'assistant') {
    acts.push({ id: 'speak', label: t('speak') });
    acts.push({ id: 'speakVoice', label: t('ttsPickVoice') });
    acts.push({ id: 'retry', label: t('retry') });
  }
  acts.push(
    { id: 'quote', label: t('quote') },
    { id: 'share', label: t('share') },
    { id: 'export', label: t('export') }
  );
  acts.forEach((a) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = a.label;
    b.setAttribute('aria-label', a.label);
    b.dataset.act = a.id;
    b.innerHTML = ACT_ICONS[a.id] || a.label;
    if (a.id === 'speakVoice') b.classList.add('is-voice-caret');
    bar.appendChild(b);
  });
  bar.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const rawEl = wrap.querySelector('.msg');
    const body = String(
      (rawEl && rawEl.getAttribute('data-raw')) || text || ''
    );
    if (act === 'copy') {
      try {
        await navigator.clipboard.writeText(body);
        toast(t('copied'));
      } catch {
        toast(t('copyFail'));
      }
    } else if (act === 'delete') {
      if (ttsSpeakingWrap === wrap) stopSpeak();
      wrap.remove();
      paintLogNav();
      syncScrollBottomFab();
      persistLiveSession().catch(() => {});
    } else if (act === 'speak') speakText(body, btn, wrap);
    else if (act === 'speakVoice') {
      e.stopPropagation();
      const menu = document.getElementById('ttsVoiceMenu');
      if (menu && !menu.hidden && menu.dataset.anchor === 'msg') {
        hideTtsVoiceMenu();
        return;
      }
      openTtsVoiceMenu(btn);
      const m = document.getElementById('ttsVoiceMenu');
      if (m) m.dataset.anchor = 'msg';
    } else if (act === 'pauseSpeak') togglePauseSpeak();
    else if (act === 'stopSpeak') stopSpeak();
    else if (act === 'retry') {
      if (lastUserQuestion) ask(lastUserQuestion, { silentUser: true });
      else toast('没有可重试的问题');
    } else if (act === 'quote') {
      qEl.value = (qEl.value ? qEl.value + '\n' : '') + body;
      syncSendBtn();
      qEl.focus();
    } else if (act === 'share') openShareSheet(body);
    else if (act === 'export') {
      exportTargetText = body;
      openSheet(sheetExport);
    }
  });
  wrap.appendChild(bar);
}

function collectChatText() {
  const parts = [];
  logEl.querySelectorAll('.msg-wrap .msg').forEach((el) => {
    const raw = el.getAttribute('data-raw');
    const t = String(raw != null ? raw : el.textContent || '').trim();
    if (t) parts.push(t);
  });
  return parts.join('\n\n');
}

function fillMsgBubble(bubble, text, role, streaming) {
  const body = String(text || '');
  bubble.setAttribute('data-raw', body);
  if (role === 'assistant' && body && !bubble.classList.contains('is-thinking')) {
    bubble.innerHTML = renderMarkdownLite(body);
  } else {
    bubble.textContent = body;
  }
  bubble.classList.toggle('is-md', role === 'assistant' && !!body);
  if (streaming) bubble.classList.add('is-streaming');
}

/** @type {string} '' = all */
let logDayFilterKey = '';

function dayKeyFromTs(ts) {
  const d = new Date(Number(ts) || Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dayLabelFromKey(key) {
  const parts = String(key || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return key;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const today = new Date();
  const yday = new Date();
  yday.setDate(today.getDate() - 1);
  const same = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (same(d, today)) return t('dayToday');
  if (same(d, yday)) return t('dayYesterday');
  return d.toLocaleDateString();
}

function ensureLogDateHeaders() {
  if (!logEl) return;
  logEl.querySelectorAll('.log-day').forEach((el) => el.remove());
  let last = '';
  [...logEl.querySelectorAll('.msg-wrap')].forEach((wrap) => {
    const key = wrap.dataset.day || dayKeyFromTs(wrap.dataset.at);
    wrap.dataset.day = key;
    if (key === last) return;
    last = key;
    const day = document.createElement('div');
    day.className = 'log-day';
    day.dataset.day = key;
    day.textContent = dayLabelFromKey(key);
    logEl.insertBefore(day, wrap);
  });
  paintLogDayFilter();
  applyLogDayFilter();
}

function paintLogDayFilter() {
  const host = document.getElementById('logDayFilter');
  if (!host || !logEl) return;
  const keys = [];
  const seen = new Set();
  logEl.querySelectorAll('.msg-wrap').forEach((wrap) => {
    const key = wrap.dataset.day || dayKeyFromTs(wrap.dataset.at);
    wrap.dataset.day = key;
    if (seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  });
  keys.sort();
  if (!keys.length) {
    host.hidden = true;
    host.innerHTML = '';
    logDayFilterKey = '';
    return;
  }
  if (logDayFilterKey && !seen.has(logDayFilterKey)) logDayFilterKey = '';
  host.hidden = false;
  host.innerHTML = '';
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'log-day-chip' + (!logDayFilterKey ? ' is-on' : '');
  all.textContent = t('dayAll');
  all.addEventListener('click', () => {
    logDayFilterKey = '';
    paintLogDayFilter();
    applyLogDayFilter();
  });
  host.appendChild(all);
  keys.forEach((key) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'log-day-chip' + (logDayFilterKey === key ? ' is-on' : '');
    b.textContent = dayLabelFromKey(key);
    b.addEventListener('click', () => {
      logDayFilterKey = key;
      paintLogDayFilter();
      applyLogDayFilter();
    });
    host.appendChild(b);
  });
}

function applyLogDayFilter() {
  if (!logEl) return;
  const key = logDayFilterKey;
  logEl.querySelectorAll('.msg-wrap, .log-day').forEach((el) => {
    el.hidden = !!(key && el.dataset.day !== key);
  });
  paintLogNav();
  syncScrollBottomFab();
}

function addChat(text, role, at) {
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap is-' + role;
  const ts = Number(at);
  const when = Number.isFinite(ts) && ts > 0 ? ts : Date.now();
  wrap.dataset.at = String(when);
  wrap.dataset.day = dayKeyFromTs(when);
  const bubble = document.createElement('div');
  bubble.className = 'msg';
  fillMsgBubble(bubble, text, role, false);
  wrap.appendChild(bubble);
  bindMsgActions(wrap, role, text);
  logEl.appendChild(wrap);
  ensureLogDateHeaders();
  scrollLogToEnd();
  paintLogNav();
  return wrap;
}

/** User bubble with a retained quote card (timeline / selection ask). */
function addQuotedUserChat(text, quote, at) {
  const body = String(text || '').trim();
  const q = String(quote || '').trim();
  if (!q) return addChat(body, 'user', at);
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap is-user';
  const ts = Number(at);
  const when = Number.isFinite(ts) && ts > 0 ? ts : Date.now();
  wrap.dataset.at = String(when);
  wrap.dataset.day = dayKeyFromTs(when);
  wrap.dataset.quote = q.slice(0, 4000);
  const quoteEl = document.createElement('div');
  quoteEl.className = 'msg-quote';
  const hd = document.createElement('span');
  hd.className = 'msg-quote-hd';
  hd.textContent = t('selQuoteTitle') || t('quote') || 'Quote';
  const quoteBody = document.createElement('div');
  quoteBody.textContent = q.length > 900 ? q.slice(0, 900) + '…' : q;
  quoteEl.append(hd, quoteBody);
  const bubble = document.createElement('div');
  bubble.className = 'msg';
  fillMsgBubble(bubble, body || (t('quote') || 'Quote'), 'user', false);
  wrap.append(quoteEl, bubble);
  bindMsgActions(wrap, 'user', body || q);
  logEl.appendChild(wrap);
  ensureLogDateHeaders();
  scrollLogToEnd();
  paintLogNav();
  return wrap;
}

function openShareSheet(text) {
  const url = pageSnap.url || '';
  const shareQr = document.getElementById('shareQr');
  const shareHint = document.getElementById('shareHint');
  if (shareQr) shareQr.innerHTML = '';
  if (url && globalThis.OneToneRaccoonQr?.renderSvg) {
    if (shareQr) shareQr.innerHTML = globalThis.OneToneRaccoonQr.renderSvg(url, { size: 160 });
    if (shareHint) shareHint.textContent = t('shareHintQr');
  } else if (shareHint) {
    shareHint.textContent = url ? t('shareHintCopy') : t('shareHintTextOnly');
  }
  bindClick('btnShareLink', async () => {
    try {
      await navigator.clipboard.writeText(url || text || '');
      toast(url ? t('linkCopied') : t('copied'));
    } catch {
      toast(t('copyFail'));
    }
  });
  bindClick('btnShareText', async () => {
    try {
      await navigator.clipboard.writeText(text || '');
      toast(t('textCopied'));
    } catch {
      toast(t('copyFail'));
    }
  });
  openSheet(sheetShare);
}

const TPL_OVERRIDES_KEY = 'lookon_template_overrides';
let tplOverrides = {};
let tplEditId = '';

/** True when label is just a built-in locale string (not a real custom rename). */
function isStockTplLabel(labelKey, label) {
  const s = String(label || '').trim();
  if (!s || !labelKey) return false;
  return UI_LANGS.some((L) => tIn(L.id, labelKey) === s);
}

function rebuildTemplates(custom) {
  const hidden = new Set(hiddenTplIds);
  const builtins = BUILTIN_TEMPLATES.filter((tpl) => !hidden.has(tpl.id)).map((tpl) => {
    const baseLabel = tpl.labelKey ? t(tpl.labelKey) : tpl.label || tpl.id;
    const ov = tplOverrides[tpl.id];
    if (!ov) return { ...tpl, label: baseLabel };
    const ovLabel = String(ov.label || '').trim();
    // Keep real renames; rotate stock locale labels with the UI language.
    const label =
      ovLabel && !isStockTplLabel(tpl.labelKey, ovLabel) ? ovLabel.slice(0, 24) : baseLabel;
    return {
      ...tpl,
      label,
      prompt: String(ov.prompt || tpl.prompt).slice(0, 2000),
      builtin: true,
    };
  });
  const extras = (Array.isArray(custom) ? custom : [])
    .filter((t) => t && t.label && t.prompt && !hidden.has(String(t.id)))
    .map((t) => ({
      id: String(t.id || `c_${Date.now()}`),
      label: String(t.label).slice(0, 24),
      prompt: String(t.prompt).slice(0, 2000),
      builtin: false,
      tagId: t.tagId ? String(t.tagId) : '',
    }));
  templates = builtins.concat(extras);
  syncTplLayout();
}

function syncTplLayout() {
  tplLayout = normalizeTplLayout(
    tplLayout,
    templates.map((t) => t.id)
  );
}

function orderedTemplates() {
  const byId = new Map(templates.map((t) => [t.id, t]));
  const out = [];
  const seen = new Set();
  tplLayout.forEach((item) => {
    const tpl = byId.get(item.id);
    if (!tpl || seen.has(tpl.id)) return;
    seen.add(tpl.id);
    out.push(tpl);
  });
  templates.forEach((tpl) => {
    if (seen.has(tpl.id)) return;
    out.push(tpl);
  });
  return out;
}

function pinnedTemplates() {
  const byId = new Map(templates.map((t) => [t.id, t]));
  const out = [];
  tplLayout.forEach((item) => {
    if (!item.pinned) return;
    const tpl = byId.get(item.id);
    if (tpl) out.push(tpl);
  });
  return out.slice(0, TPL_SIDEBAR_MAX);
}

async function saveTplLayout() {
  tplLayout = normalizeTplLayout(
    tplLayout,
    templates.map((t) => t.id)
  );
  await chrome.storage.local.set({ [TPL_LAYOUT_KEY]: tplLayout });
  paintChips();
  paintTplList();
}

function applyMsgFont() {
  const px = msgFontPx(msgFontPref);
  try {
    document.documentElement.style.setProperty('--msg-font', px + 'px');
  } catch {
    /* ignore */
  }
  const demo = document.getElementById('msgFontDemo');
  if (demo) demo.style.fontSize = px + 'px';
}

function applyAppearance() {
  try {
    document.documentElement.setAttribute(
      'data-theme',
      appearancePref === 'dark' ? 'dark' : 'light'
    );
  } catch {
    /* ignore */
  }
}

function paintAppearancePrefs() {
  const row = document.getElementById('appearancePrefs');
  if (row) {
    row.querySelectorAll('[data-appearance]').forEach((btn) => {
      btn.classList.toggle(
        'is-on',
        btn.getAttribute('data-appearance') === appearancePref
      );
    });
  }
  applyAppearance();
}

function paintMsgFontPrefs() {
  const row = document.getElementById('msgFontPrefs');
  if (row) {
    row.querySelectorAll('[data-font]').forEach((btn) => {
      btn.classList.toggle('is-on', btn.getAttribute('data-font') === msgFontPref);
    });
  }
  applyMsgFont();
}

function paintTtsRatePrefs() {
  const range = document.getElementById('ttsRateRange');
  const val = document.getElementById('ttsRateVal');
  const n = ttsRateValue(ttsRatePref);
  if (range) range.value = String(n);
  if (val) val.textContent = n.toFixed(1) + '×';
}

function readingBoostAllOn() {
  return !!(autoFollowEnabled && jinaConsent && bgTabExtract);
}

function readingBoostAnyOn() {
  return !!(autoFollowEnabled || jinaConsent || bgTabExtract);
}

function paintBoostMaster() {
  const boost = document.getElementById('chkReadingBoost');
  if (!boost) return;
  const all = readingBoostAllOn();
  const any = readingBoostAnyOn();
  boost.checked = all;
  boost.indeterminate = !all && any;
  const card = document.getElementById('readingBoostCard');
  if (card) card.classList.toggle('is-on', any);
  const hint = document.getElementById('readingBoostHint');
  if (hint) {
    hint.textContent = all ? t('boostHintOn') : any ? t('boostHintPartial') : t('boostHint');
  }
  const subs = document.getElementById('boostSubs');
  if (subs) subs.hidden = false;
}

function paintPortalIntegration() {
  const chk = document.getElementById('chkPortalIntegration');
  if (chk) chk.checked = !!portalIntegration;
  const hint = document.getElementById('portalIntegrationHint');
  if (hint) {
    hint.textContent = portalIntegration ? t('portalHintOn') : t('portalHint');
  }
}

const PORTAL_ORIGIN_PATTERNS = ['https://my.onetone.app/*', 'https://onetone.pages.dev/*'];

async function requestPortalOriginsHere() {
  try {
    if (await chrome.permissions.contains({ origins: PORTAL_ORIGIN_PATTERNS })) return true;
    return !!(await chrome.permissions.request({ origins: PORTAL_ORIGIN_PATTERNS }));
  } catch {
    return false;
  }
}

async function applyPortalIntegration(on) {
  if (on) {
    const granted = await requestPortalOriginsHere();
    if (!granted) {
      portalIntegration = false;
      paintPortalIntegration();
      toast('请在 Chrome 弹窗里点「允许」，才能把收藏同步到过目站');
      return false;
    }
  }
  const r = await send('portal_integration', { enable: !!on });
  if (!r || !r.ok) {
    portalIntegration = false;
    paintPortalIntegration();
    const denied = r && (r.code === 'portal_permission_denied' || /未授予|权限/.test(String(r.error || '')));
    toast(
      denied
        ? '请在 Chrome 弹窗里点「允许」访问 my.onetone.app，然后再试一次收藏'
        : (r && (r.error || r.code)) || '未能开启过目站联动'
    );
    return false;
  }
  portalIntegration = !!r.enabled;
  paintPortalIntegration();
  toast(portalIntegration ? '已开启过目站联动，可以收藏了' : '已关闭过目站联动');
  if (portalIntegration) send('ensure_bridge').catch(() => {});
  return portalIntegration;
}

async function maybeRunPendingPageInterpret() {
  try {
    const data = await chrome.storage.local.get(PENDING_PAGE_INTERPRET_KEY);
    const pending = data[PENDING_PAGE_INTERPRET_KEY];
    if (!pending || !pending.at) return;
    await chrome.storage.local.remove(PENDING_PAGE_INTERPRET_KEY);
    if (Date.now() - Number(pending.at) > 60_000) return;
    const tpl = templates.find((t) => t.id === '__page_interpret__') || templates[0];
    await ask(effectiveAskPrompt(tpl) || '__page_interpret__', { auto: false, silentUser: false });
  } catch {
    /* ignore */
  }
}

let selectionBarOn = false;
let selBarTrigger = 'select'; // select | alt
let selBarDenyHosts = [];
/** @type {{ id: string, visible: boolean }[]} */
let selBarLayout = normalizeSelBarLayout(null);
let pageTipOn = true;
/** @type {'tip'|'auto'} */
let newPageActionPref = 'tip';
  let pageFabOn = false;
  /** @type {string[]} */
  let fabDenyPages = [];
  /** @type {{ id: string, visible: boolean }[]} */
  let fabShortcuts = normalizeFabShortcuts(null);
  let catalogOn = true;
  /** @type {{ id: string, visible: boolean, label?: string }[]} */
  let catalogActs = normalizeCatalogActs(null);
  /** @type {Record<string, { id: string, visible: boolean, label?: string }[]>} */
  let catalogActsByAgent = {};
  /** '' = default layout; otherwise agent id override */
  let catalogAgentTab = '';
  let catalogStyle = normalizeCatalogStyle(null);
  /** 'bar' | 'page' — prefs preview mode */
  let catalogPreviewMode = 'bar';
  /** @type {{ id: string, from: 'on'|'off' } | null} */
  let catalogDrag = null;
  /** 'fab' | 'catalog' — shared tpl import sheet target */
  let tplImportTarget = 'fab';

  function wantsNewPageAuto() {
    return newPageActionPref === 'auto' && !!autoFollowEnabled;
  }
let reopenPref = 'auto';
let scrollPref = 'pause';
let streamFxPref = 'classic';
let autoQuoteOn = false;
let stickLogBottom = true;
let quotedSelection = '';
const pageTipDismissed = Object.create(null);
const pageTipEl = document.getElementById('pageTip');
const pageTipTitleEl = document.getElementById('pageTipTitle');

function hidePageTip() {
  if (!pageTipEl) return;
  pageTipEl.classList.remove('is-on');
  pageTipEl.hidden = true;
}

function showPageTip(meta) {
  if (newPageActionPref !== 'tip' || !pageTipOn || !pageTipEl || busy) return;
  const title = String((meta && meta.title) || (pageSnap && pageSnap.title) || '').trim();
  const url = String((meta && meta.url) || (pageSnap && pageSnap.url) || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) return;
  const key = lastTabKey || url;
  if (!pageTipShouldShow({ key, dismissedAt: pageTipDismissed[key] || 0 })) return;
  if (pageTipTitleEl) pageTipTitleEl.textContent = title || hostFromUrl(url) || t('pageTipFallback');
  pageTipEl.hidden = false;
  pageTipEl.classList.add('is-on');
}

function dismissPageTip(remember) {
  if (remember && lastTabKey) pageTipDismissed[lastTabKey] = Date.now();
  hidePageTip();
}

function addScreenshotUserBubble(dataUrl, visionNote) {
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap is-user';
  if (visionNote) {
    const noteEl = document.createElement('div');
    noteEl.className = 'vision-note';
    noteEl.textContent = visionNote;
    wrap.appendChild(noteEl);
  }
  if (dataUrl) {
    const img = document.createElement('img');
    img.className = 'shot-thumb';
    img.alt = t('shotAsk');
    img.src = dataUrl;
    wrap.appendChild(img);
  }
  const bubble = document.createElement('div');
  bubble.className = 'msg';
  fillMsgBubble(bubble, t('shotAsk'), 'user', false);
  wrap.appendChild(bubble);
  bindMsgActions(wrap, 'user', t('shotAsk'));
  logEl.appendChild(wrap);
  scrollLogToEnd();
}

let pendingAskRunning = false;

async function maybeRunPendingAsk() {
  if (pendingAskRunning) return;
  pendingAskRunning = true;
  try {
    const data = await chrome.storage.local.get(PENDING_ASK_KEY);
    const pending = data[PENDING_ASK_KEY];
    if (!isPendingAskFresh(pending)) {
      if (pending) await chrome.storage.local.remove(PENDING_ASK_KEY);
      return;
    }
    await chrome.storage.local.remove(PENDING_ASK_KEY);
    try {
      await chrome.action.setBadgeText({ text: '' });
    } catch {
      /* ignore */
    }
    hidePageTip();
    const selection = String(pending.selection || '').trim();
    const promptRaw = String(pending.prompt || '');
    const prompt = applySelectionPlaceholder(promptRaw, selection);
    const label = selectionAskDisplayLabel({
      label: pending.label,
      selection,
      prompt: promptRaw,
      qLabel,
    });
    const shotUrl = String(pending.screenshotDataUrl || '');
    const visionNote = String(pending.visionNote || '');
    if (pending.needHttpsAll || pending.needAllUrls) {
      toast(t('shotNeedAllUrlsShort'));
      note(t('shotNeedAllUrls'), 'err');
      if (await ensureShotHostAccess()) {
        runScreenshotAsk().catch((e) => note(String((e && e.message) || e), 'err'));
      }
      return;
    }
    if (shotUrl || (pending.label === '截图提问' && visionNote)) {
      addScreenshotUserBubble(shotUrl, visionNote || providerVisionNote(providerEl && providerEl.value));
    }
    if (pending.draft) {
      if (selection) setSelQuote(selection);
      qEl.value = '';
      syncSendBtn();
      try {
        qEl.focus();
      } catch {
        /* ignore */
      }
      toast(t('selDraftReady'));
      return;
    }
    const quoteTitle = String(pending.quoteTitle || '').trim();
    if (selection) {
      await ask(prompt || '__eli5__', {
        auto: false,
        silentUser: !!(shotUrl || pending.label === '截图提问'),
        selectionText: selection,
        skipHostEnsure: true,
        userLabel: label || t('shotAsk'),
      });
      return;
    }
    if (prompt) {
      await ask(prompt, {
        auto: false,
        silentUser: false,
        userLabel: label || prompt,
        quoteTitle,
      });
    }
  } catch {
    /* ignore */
  } finally {
    pendingAskRunning = false;
  }
}

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[PENDING_ASK_KEY] && changes[PENDING_ASK_KEY].newValue) {
      maybeRunPendingAsk().catch(() => {});
    }
    if (changes.lookon_fab_open_settings && changes.lookon_fab_open_settings.newValue) {
      openFabShortcutSettings();
      chrome.storage.local.remove('lookon_fab_open_settings').catch(() => {});
    }
    if (changes.lookon_fab_open_import && changes.lookon_fab_open_import.newValue) {
      openFabTplImportFromFab().catch(() => {});
    }
    if (changes.lookon_fab_open_tpl_new && changes.lookon_fab_open_tpl_new.newValue) {
      openFabTplNew().catch(() => {});
    }
    if (changes[FAB_SHORTCUTS_KEY]) {
      fabShortcuts = normalizeFabShortcuts(changes[FAB_SHORTCUTS_KEY].newValue);
      paintFabShortcuts();
    }
    if (changes[CATALOG_ENABLED_KEY]) {
      catalogOn = catalogEnabled(changes[CATALOG_ENABLED_KEY].newValue);
      paintCatalogPrefs();
    }
    if (changes[CATALOG_ACTS_KEY]) {
      catalogActs = normalizeCatalogActs(changes[CATALOG_ACTS_KEY].newValue);
      paintCatalogPrefs();
    }
    if (changes[CATALOG_ACTS_BY_AGENT_KEY]) {
      catalogActsByAgent = normalizeCatalogActsByAgent(
        changes[CATALOG_ACTS_BY_AGENT_KEY].newValue
      );
      paintCatalogPrefs();
    }
    if (changes[CATALOG_STYLE_KEY]) {
      catalogStyle = normalizeCatalogStyle(changes[CATALOG_STYLE_KEY].newValue);
      paintCatalogStyleControls();
      paintCatalogPreview();
    }
  });
} catch {
  /* ignore */
}

function buildContinuePrompt(partial) {
  const tail = String(partial || '').trim().slice(-1500);
  return t('continueWritePrompt', { tail });
}

function paintFollowups(question, opts) {
  opts = opts || {};
  const chips = followupChips(question, { selection: !!opts.selection, t });
  if (opts.truncated && opts.partial) {
    chips.unshift({
      label: t('continueWrite'),
      prompt: buildContinuePrompt(opts.partial),
      userLabel: t('continueWrite'),
    });
  }
  if (!chips.length) return;
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap is-followups';
  const row = document.createElement('div');
  row.className = 'followups';
  chips.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = c.label;
    b.addEventListener('click', () => {
      if (busy) return;
      ask(c.prompt, {
        auto: false,
        silentUser: false,
        userLabel: c.userLabel || c.label || undefined,
      });
    });
    row.appendChild(b);
  });
  wrap.appendChild(row);
  logEl.appendChild(wrap);
  scrollLogToEnd();
}

function paintFollowPrefs() {
  const chk = document.getElementById('chkAutoFollow');
  if (chk) chk.checked = !!autoFollowEnabled;
  const jina = document.getElementById('chkJinaConsent');
  if (jina) jina.checked = !!jinaConsent;
  const bg = document.getElementById('chkBgTabExtract');
  if (bg) bg.checked = !!bgTabExtract;
  const sel = document.getElementById('chkSelectionBar');
  if (sel) sel.checked = !!selectionBarOn;
  const tip = document.getElementById('chkPageTip');
  if (tip) tip.checked = !!pageTipOn;
  const np = document.getElementById('newPageActionPrefs');
  if (np) {
    np.querySelectorAll('label').forEach((lab) => {
      const v = lab.getAttribute('data-newpage');
      const on = v === newPageActionPref;
      lab.classList.toggle('is-on', on);
      const input = lab.querySelector('input');
      if (input) input.checked = on;
    });
  }
  syncNewPageDemoMode();
  const fab = document.getElementById('chkPageFab');
  if (fab) fab.checked = !!pageFabOn;
  const fabDenyClear = document.getElementById('btnFabDenyClear');
  if (fabDenyClear) {
    fabDenyClear.hidden = !fabDenyPages.length;
    fabDenyClear.textContent = fabDenyPages.length
      ? `${t('pageFabDenyClear')} (${fabDenyPages.length})`
      : t('pageFabDenyClear');
  }
  paintFabShortcuts();
  paintCatalogPrefs();
  const ttsAuto = document.getElementById('chkTtsAuto');
  if (ttsAuto) ttsAuto.checked = !!ttsAutoOn;
  paintSelBarCard();
  paintChatPrefs();
  paintTtsVoiceSelect();
  paintBoostMaster();
}

function fabCmdLabel(id, labelHint) {
  if (isFabTplId(id)) {
    const hint = String(labelHint || '').trim();
    if (hint) return hint;
    const tpl = templates.find((x) => x.id === fabTplTemplateId(id));
    return (tpl && tpl.label) || fabTplTemplateId(id) || id;
  }
  if (id === 'ask') return t('fabCmdAsk');
  if (id === 'summarize') return t('fabCmdSummarize');
  if (id === 'translate') return t('fabCmdTranslate');
  if (id === 'shot') return t('fabCmdShot');
  if (id === 'open') return t('fabCmdOpen');
  if (id === 'timeline') return t('fabCmdTimeline');
  if (id === 'prompts') return t('fabCmdPrompts');
  return id;
}

function paintFabShortcuts() {
  const poolOn = document.getElementById('fabShortcutPoolOn');
  const poolOff = document.getElementById('fabShortcutPoolOff');
  if (!poolOn || !poolOff) return;
  const items = normalizeFabShortcuts(fabShortcuts);
  fabShortcuts = items;
  const paintPool = (el, visible) => {
    el.replaceChildren();
    items
      .filter((x) => !!x.visible === visible)
      .forEach((x) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sel-chip' + (isFabTplId(x.id) ? ' is-tpl' : '');
        b.dataset.fabId = x.id;
        b.textContent = fabCmdLabel(x.id, x.label);
        b.title = visible ? t('fabShortcutPoolOn') : t('fabShortcutPoolOff');
        b.addEventListener('click', () => toggleFabShortcut(x.id));
        el.appendChild(b);
      });
  };
  paintPool(poolOn, true);
  paintPool(poolOff, false);
  // Candidate pool: import templates by tag category (multi-select).
  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'sel-chip is-import';
  importBtn.textContent = t('fabTplImport');
  importBtn.title = t('fabTplImportHint');
  importBtn.addEventListener('click', () => {
    tplImportTarget = 'fab';
    openFabTplImport();
  });
  poolOff.appendChild(importBtn);
}

async function toggleFabShortcut(id) {
  if (isFabTplId(id)) {
    // Imported templates: toggle off removes from layout entirely.
    const cur = normalizeFabShortcuts(fabShortcuts);
    const hit = cur.find((x) => x.id === id);
    if (hit && hit.visible) {
      fabShortcuts = cur.filter((x) => x.id !== id);
    } else if (hit) {
      fabShortcuts = cur.map((x) => (x.id === id ? { ...x, visible: true } : x));
    }
  } else {
    fabShortcuts = normalizeFabShortcuts(fabShortcuts).map((x) =>
      x.id === id ? { id: x.id, visible: !x.visible } : x
    );
  }
  // Keep at least one visible command.
  if (!fabShortcuts.some((x) => x.visible)) {
    fabShortcuts = fabShortcuts.map((x) =>
      x.id === 'ask' ? { id: 'ask', visible: true } : x
    );
  }
  await chrome.storage.local.set({ [FAB_SHORTCUTS_KEY]: fabShortcuts });
  paintFabShortcuts();
}

const CATALOG_ACT_LABEL_KEYS = {
  bookmark: 'catalogActBookmark',
  copy: 'catalogActCopy',
  summarize: 'catalogActSummarize',
  translate: 'catalogActTranslate',
  shot: 'catalogActShot',
  ask: 'catalogActAsk',
};

/** True when text matches a stock act label in any UI language (not a real rename). */
function isStockCatalogActLabel(key, text) {
  const s = String(text || '').trim();
  if (!s || !key) return false;
  return UI_LANGS.some((L) => tIn(L.id, key) === s);
}

function catalogActLabel(id, labelHint) {
  if (isCatalogTplId(id)) {
    const hint = String(labelHint || '').trim();
    if (hint) return hint;
    const tpl = templates.find((x) => x.id === catalogTplTemplateId(id));
    return (tpl && tpl.label) || catalogTplTemplateId(id) || id;
  }
  const key = CATALOG_ACT_LABEL_KEYS[id];
  if (!key) return String(labelHint || id || '').trim() || id;
  const hint = String(labelHint || '').trim();
  // Prefer live i18n; keep hint only when the user truly renamed away from stock copy.
  if (hint && !isStockCatalogActLabel(key, hint)) return hint;
  return t(key);
}

function currentCatalogActs() {
  if (catalogAgentTab && catalogActsByAgent[catalogAgentTab]) {
    return normalizeCatalogActs(catalogActsByAgent[catalogAgentTab]);
  }
  return normalizeCatalogActs(catalogActs);
}

function setCurrentCatalogActs(list) {
  const next = normalizeCatalogActs(list);
  if (catalogAgentTab) {
    catalogActsByAgent = { ...catalogActsByAgent, [catalogAgentTab]: next };
  } else {
    catalogActs = next;
  }
}

function catalogAgentIconHtml(agent) {
  if (!agent) {
    return `<span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12h8"/></svg></span>`;
  }
  const file = encodeURIComponent(agent.icon || '');
  return `<span class="ico" aria-hidden="true"><img src="icons/providers/${file}" alt="" /></span>`;
}

function catalogAgentLabel(agent) {
  if (!agent) return t('catalogAgentDefault');
  if (agent.id === 'doubao') return t('catalogAgentDoubao');
  if (agent.id === 'yuanbao') return t('catalogAgentYuanbao');
  return agent.label || agent.id;
}

function catalogAgentName() {
  if (!catalogAgentTab) return t('catalogAgentDefault');
  const hit = CATALOG_AGENTS.find((a) => a.id === catalogAgentTab);
  return catalogAgentLabel(hit) || catalogAgentTab;
}

function paintCatalogStyleControls() {
  const font = document.getElementById('catalogStyleFont');
  const fontVal = document.getElementById('catalogStyleFontVal');
  const pad = document.getElementById('catalogStylePad');
  const padVal = document.getElementById('catalogStylePadVal');
  const lh = document.getElementById('catalogStyleLh');
  const lhVal = document.getElementById('catalogStyleLhVal');
  const indent = document.getElementById('catalogStyleIndent');
  const indentVal = document.getElementById('catalogStyleIndentVal');
  const disp = document.getElementById('catalogStyleDisplay');
  const tabs = document.getElementById('catalogPreviewTabs');
  if (font) font.value = String(catalogStyle.fontSize);
  if (fontVal) fontVal.textContent = String(catalogStyle.fontSize);
  if (pad) pad.value = String(catalogStyle.pad);
  if (padVal) padVal.textContent = String(catalogStyle.pad);
  if (lh) lh.value = String(catalogStyle.lineHeight);
  if (lhVal) lhVal.textContent = String(catalogStyle.lineHeight);
  if (indent) indent.value = String(catalogStyle.indent);
  if (indentVal) indentVal.textContent = String(catalogStyle.indent);
  if (disp) {
    disp.querySelectorAll('[data-catalog-display]').forEach((b) => {
      b.classList.toggle('is-on', b.getAttribute('data-catalog-display') === catalogStyle.display);
    });
  }
  if (tabs) {
    tabs.querySelectorAll('[data-catalog-preview]').forEach((b) => {
      b.classList.toggle('is-on', b.getAttribute('data-catalog-preview') === catalogPreviewMode);
    });
  }
}

function catalogPreviewSamples() {
  return [
    { q: t('catalogSampleQ1'), a: t('catalogSampleA1') },
    { q: t('catalogSampleQ2'), a: t('catalogSampleA2') },
  ];
}

function appendCatalogPreviewActs(row, acts) {
  if (!acts.length) return;
  const bar = document.createElement('div');
  bar.className = 'tip-acts';
  let primaryUsed = false;
  acts.forEach((item) => {
    const chip = document.createElement('span');
    const primary = item.id === 'bookmark' && !primaryUsed;
    if (primary) {
      primaryUsed = true;
      chip.className = 'is-primary';
    }
    chip.textContent = catalogActLabel(item.id, item.label);
    bar.appendChild(chip);
  });
  row.appendChild(bar);
}

function bindCatalogPreviewScroll(el) {
  if (!el || el.dataset.scrollBound) return;
  el.dataset.scrollBound = '1';
  el.addEventListener('pointerdown', (e) => {
    const rect = el.getBoundingClientRect();
    if (rect.right - e.clientX >= 14) return;
    el.classList.add('is-scroll-grab');
    const up = () => {
      el.classList.remove('is-scroll-grab');
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}

/** Active sample index for prefs preview + demo cycle. */
let catalogPreviewActive = 1;

function catalogPreviewTipRows(box) {
  if (!box) return [];
  const side = box.querySelector('.catalog-page-side');
  return Array.from((side || box).querySelectorAll(':scope > .tip-row'));
}

function applyCatalogPreviewActive(index) {
  const box = document.getElementById('catalogPreview');
  if (!box) return;
  const samples = catalogPreviewSamples();
  if (!samples.length) return;
  const i = ((index % samples.length) + samples.length) % samples.length;
  catalogPreviewActive = i;
  const acts = currentCatalogActs().filter((x) => x.visible);
  const rows = catalogPreviewTipRows(box);
  rows.forEach((row, n) => {
    const on = n === i;
    row.classList.toggle('is-on', on);
    const old = row.querySelector('.tip-acts');
    if (old) old.remove();
    if (on) appendCatalogPreviewActs(row, acts);
  });
  const detail = box.querySelector('.catalog-page-detail');
  if (detail && samples[i]) {
    const dq = detail.querySelector('.dq');
    const da = detail.querySelector('.da');
    if (dq) dq.textContent = samples[i].q;
    if (da) da.textContent = samples[i].a;
  }
}

function paintCatalogPreview() {
  const box = document.getElementById('catalogPreview');
  if (!box) return;
  const st = catalogStyle;
  // Style vars only drive big-card left detail — floating-bar rows stay fixed.
  box.style.setProperty('--cat-fs', `${st.fontSize}px`);
  box.style.setProperty('--cat-lh', String(st.lineHeight));
  box.style.setProperty('--cat-pad', `${st.pad}px`);
  box.style.setProperty('--cat-indent', `${st.indent}px`);
  box.classList.remove('is-compact', 'is-normal', 'is-detail', 'is-page');
  box.classList.add(`is-${st.display}`);
  const samples = catalogPreviewSamples();
  const acts = currentCatalogActs().filter((x) => x.visible);
  const active =
    samples.length > 0
      ? ((catalogPreviewActive % samples.length) + samples.length) % samples.length
      : 0;
  catalogPreviewActive = active;
  box.replaceChildren();
  if (catalogPreviewMode === 'page') {
    box.classList.add('is-page');
    const detail = document.createElement('div');
    detail.className = 'catalog-page-detail';
    const on = samples[active] || samples[0];
    const dq = document.createElement('p');
    dq.className = 'dq';
    dq.textContent = on ? on.q : '';
    const da = document.createElement('p');
    da.className = 'da';
    da.textContent = on ? on.a : '';
    detail.append(dq, da);
    bindCatalogPreviewScroll(detail);
    const side = document.createElement('div');
    side.className = 'catalog-page-side';
    samples.forEach((s, n) => {
      const row = document.createElement('div');
      row.className = 'tip-row' + (n === active ? ' is-on' : '');
      const q = document.createElement('p');
      q.className = 'tip-row-q';
      q.textContent = s.q;
      const a = document.createElement('p');
      a.className = 'tip-row-a';
      a.textContent = s.a;
      row.append(q, a);
      if (n === active) appendCatalogPreviewActs(row, acts);
      side.appendChild(row);
    });
    box.append(detail, side);
    return;
  }
  bindCatalogPreviewScroll(box);
  samples.forEach((s, n) => {
    const row = document.createElement('div');
    row.className = 'tip-row' + (n === active ? ' is-on' : '');
    const q = document.createElement('p');
    q.className = 'tip-row-q';
    q.textContent = s.q;
    const a = document.createElement('p');
    a.className = 'tip-row-a';
    a.textContent = s.a;
    row.append(q, a);
    if (n === active) appendCatalogPreviewActs(row, acts);
    box.appendChild(row);
  });
}

function paintCatalogPrefs() {
  const chk = document.getElementById('chkCatalogEnabled');
  if (chk) chk.checked = !!catalogOn;
  const block = document.getElementById('catalogActsBlock');
  if (block) {
    block.style.opacity = catalogOn ? '' : '0.55';
    block.style.pointerEvents = catalogOn ? '' : 'none';
  }
  const hint = document.getElementById('catalogActsHint');
  if (hint) {
    hint.textContent = t('catalogActsPageHint', { name: catalogAgentName() });
  }
  const tabs = document.getElementById('catalogAgentTabs');
  if (tabs) {
    tabs.replaceChildren();
    const mkTab = (id, label, agent) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'catalog-agent' + (catalogAgentTab === id ? ' is-on' : '');
      b.dataset.catalogAgent = id;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', catalogAgentTab === id ? 'true' : 'false');
      b.innerHTML = catalogAgentIconHtml(agent);
      b.addEventListener('click', () => {
        catalogAgentTab = id;
        paintCatalogPrefs();
      });
      tabs.appendChild(b);
    };
    mkTab('', t('catalogAgentDefault'), null);
    CATALOG_AGENTS.forEach((a) => mkTab(a.id, catalogAgentLabel(a), a));
  }
  const poolOn = document.getElementById('catalogActsPoolOn');
  const poolOff = document.getElementById('catalogActsPoolOff');
  if (!poolOn || !poolOff) return;
  const items = currentCatalogActs();
  poolOn.replaceChildren();
  poolOff.replaceChildren();
  items
    .filter((x) => x.visible)
    .forEach((x) => poolOn.appendChild(makeCatalogActChip(x, 'on')));
  items
    .filter((x) => !x.visible)
    .forEach((x) => poolOff.appendChild(makeCatalogActChip(x, 'off')));
  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'sel-chip is-import';
  importBtn.textContent = t('fabTplImport');
  importBtn.addEventListener('click', () => openCatalogTplImport());
  poolOff.appendChild(importBtn);
  if (!poolOn.dataset.bound) {
    bindCatalogPoolDrop(poolOn, 'on');
    bindCatalogPoolDrop(poolOff, 'off');
    poolOn.dataset.bound = '1';
    poolOff.dataset.bound = '1';
  }
  paintCatalogStyleControls();
  paintCatalogPreview();
}

function makeCatalogActChip(item, pool) {
  const chip = document.createElement('div');
  chip.className = 'sel-chip' + (isCatalogTplId(item.id) ? ' is-tpl' : '');
  chip.dataset.id = item.id;
  chip.dataset.pool = pool;
  const grip = document.createElement('span');
  grip.className = 'grip';
  grip.setAttribute('aria-hidden', 'true');
  grip.textContent = '⠿';
  const lab = document.createElement('span');
  lab.className = 'lab';
  lab.textContent = catalogActLabel(item.id, item.label);
  chip.append(grip, lab);
  chip.title = t('catalogActEditHint');
  chip.addEventListener('dblclick', (e) => {
    e.preventDefault();
    editCatalogActLabel(item.id);
  });
  bindCatalogChipDrag(chip, item.id, pool);
  return chip;
}

function bindCatalogChipDrag(chip, id, fromPool) {
  chip.draggable = true;
  chip.addEventListener('dragstart', (e) => {
    catalogDrag = { id, from: fromPool };
    try {
      e.dataTransfer.setData('text/plain', id);
      e.dataTransfer.effectAllowed = 'move';
    } catch {
      /* ignore */
    }
    chip.classList.add('is-dragging');
  });
  chip.addEventListener('dragend', () => {
    catalogDrag = null;
    chip.classList.remove('is-dragging');
    document
      .querySelectorAll('#catalogActsPoolOn .is-drop, #catalogActsPoolOff .is-drop, #catalogActsPoolOn.is-drop, #catalogActsPoolOff.is-drop')
      .forEach((el) => el.classList.remove('is-drop'));
  });
  chip.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    if (!chip.classList.contains('is-dragging')) chip.classList.add('is-drop');
  });
  chip.addEventListener('dragleave', () => chip.classList.remove('is-drop'));
  chip.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    chip.classList.remove('is-drop');
    const dragId = (catalogDrag && catalogDrag.id) || '';
    if (!dragId || dragId === id) return;
    await moveCatalogAct(dragId, fromPool, id);
  });
}

function bindCatalogPoolDrop(poolEl, pool) {
  poolEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    poolEl.classList.add('is-drop');
  });
  poolEl.addEventListener('dragleave', (e) => {
    if (e.target === poolEl) poolEl.classList.remove('is-drop');
  });
  poolEl.addEventListener('drop', async (e) => {
    e.preventDefault();
    poolEl.classList.remove('is-drop');
    const chip = e.target && e.target.closest ? e.target.closest('.sel-chip') : null;
    if (chip && poolEl.contains(chip) && chip.dataset.id) return;
    const dragId = (catalogDrag && catalogDrag.id) || '';
    if (!dragId) return;
    await moveCatalogAct(dragId, pool, '');
  });
}

async function moveCatalogAct(id, toPool, beforeId) {
  const wantOn = toPool === 'on';
  const cur = currentCatalogActs();
  const scrub = (arr) => arr.filter((x) => x && x.id !== id);
  const hit = cur.find((x) => x.id === id);
  if (!hit) return;
  let on = scrub(cur.filter((x) => x.visible));
  let off = scrub(cur.filter((x) => !x.visible));
  const item = { ...hit, visible: wantOn };
  const dest = wantOn ? on : off;
  let at = beforeId ? dest.findIndex((x) => x && x.id === beforeId) : -1;
  if (at < 0) dest.push(item);
  else dest.splice(at, 0, item);
  if (wantOn) on = dest;
  else off = dest;
  let next = on.concat(off);
  if (!next.some((x) => x.visible)) {
    next = next.map((x) => (x.id === 'bookmark' ? { ...x, visible: true } : x));
  }
  setCurrentCatalogActs(next);
  await persistCatalogActs();
}

async function persistCatalogActs() {
  if (catalogAgentTab) {
    catalogActsByAgent = {
      ...catalogActsByAgent,
      [catalogAgentTab]: normalizeCatalogActs(
        catalogActsByAgent[catalogAgentTab] || currentCatalogActs()
      ),
    };
    await chrome.storage.local.set({ [CATALOG_ACTS_BY_AGENT_KEY]: catalogActsByAgent });
  } else {
    catalogActs = normalizeCatalogActs(catalogActs);
    await chrome.storage.local.set({ [CATALOG_ACTS_KEY]: catalogActs });
  }
  paintCatalogPrefs();
}

async function persistCatalogStyle() {
  catalogStyle = normalizeCatalogStyle(catalogStyle);
  await chrome.storage.local.set({ [CATALOG_STYLE_KEY]: catalogStyle });
  paintCatalogStyleControls();
  paintCatalogPreview();
}

async function editCatalogActLabel(id) {
  const cur = currentCatalogActs().find((x) => x.id === id);
  if (!cur) return;
  const fallback = catalogActLabel(id, '');
  const next = window.prompt(t('catalogActEditPrompt'), cur.label || fallback);
  if (next == null) return;
  const max = isCatalogTplId(id) ? 24 : 12;
  const label = String(next).trim().slice(0, max);
  setCurrentCatalogActs(
    currentCatalogActs().map((x) => {
      if (x.id !== id) return x;
      const row = { id: x.id, visible: x.visible };
      if (label && label !== fallback) row.label = label;
      return row;
    })
  );
  await persistCatalogActs();
  toast(t('catalogActEditDone'));
}

function openCatalogTplImport() {
  tplImportTarget = 'catalog';
  openFabTplImport();
}

function openFabTplImport() {
  if (tplImportTarget !== 'catalog') tplImportTarget = 'fab';
  const panel = document.getElementById('fabTplImport');
  const list = document.getElementById('fabTplImportList');
  if (!panel || !list) return;
  list.replaceChildren();
  const already = new Set(
    tplImportTarget === 'catalog'
      ? currentCatalogActs()
          .filter((x) => isCatalogTplId(x.id) && x.visible)
          .map((x) => catalogTplTemplateId(x.id))
      : normalizeFabShortcuts(fabShortcuts)
          .filter((x) => isFabTplId(x.id) && x.visible)
          .map((x) => fabTplTemplateId(x.id))
  );
  tplTagOptions().forEach((tag) => {
    const rows = orderedTemplates().filter((tpl) => effectiveTplTagId(tpl) === tag.id);
    if (!rows.length) return;
    const cat = document.createElement('div');
    cat.className = 'fab-tpl-cat';
    const hd = document.createElement('div');
    hd.className = 'fab-tpl-cat-hd';
    const allLab = document.createElement('label');
    const allChk = document.createElement('input');
    allChk.type = 'checkbox';
    allChk.dataset.fabCat = tag.id;
    allLab.append(allChk, document.createTextNode(tag.label));
    hd.appendChild(allLab);
    const items = document.createElement('div');
    items.className = 'fab-tpl-cat-items';
    const checks = [];
    rows.forEach((tpl) => {
      const lab = document.createElement('label');
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.value = tpl.id;
      chk.dataset.fabTplLabel = tpl.label || '';
      if (already.has(tpl.id)) {
        chk.checked = true;
        chk.disabled = true;
        lab.classList.add('is-on');
      }
      chk.addEventListener('change', () => {
        lab.classList.toggle('is-on', chk.checked);
        allChk.checked = checks.every((c) => c.checked || c.disabled);
      });
      checks.push(chk);
      lab.append(chk, document.createTextNode(tpl.label || tpl.id));
      items.appendChild(lab);
    });
    allChk.addEventListener('change', () => {
      checks.forEach((c) => {
        if (c.disabled) return;
        c.checked = allChk.checked;
        c.dispatchEvent(new Event('change'));
      });
    });
    allChk.checked = checks.every((c) => c.checked || c.disabled);
    cat.append(hd, items);
    list.appendChild(cat);
  });
  if (!list.childElementCount) {
    const empty = document.createElement('p');
    empty.className = 'pref-hint';
    empty.textContent = t('fabTplImportEmpty');
    list.appendChild(empty);
  }
  panel.hidden = false;
}

async function confirmFabTplImport() {
  const list = document.getElementById('fabTplImportList');
  const panel = document.getElementById('fabTplImport');
  if (!list) return;
  const picked = Array.from(list.querySelectorAll('input[type="checkbox"][value]:checked:not(:disabled)'));
  if (!picked.length) {
    toast(t('fabTplImportNeed'));
    return;
  }
  if (tplImportTarget === 'catalog') {
    let items = currentCatalogActs();
    const seen = new Set(items.map((x) => x.id));
    picked.forEach((chk) => {
      const id = `tpl:${chk.value}`;
      if (seen.has(id)) {
        items = items.map((x) =>
          x.id === id ? { ...x, visible: true, label: chk.dataset.fabTplLabel || x.label } : x
        );
        return;
      }
      seen.add(id);
      items.push({
        id,
        visible: true,
        label: String(chk.dataset.fabTplLabel || '').slice(0, 24),
      });
    });
    setCurrentCatalogActs(items);
    if (panel) panel.hidden = true;
    tplImportTarget = 'fab';
    await persistCatalogActs();
    toast(t('fabTplImportDone', { n: picked.length }));
    return;
  }
  let items = normalizeFabShortcuts(fabShortcuts);
  const seen = new Set(items.map((x) => x.id));
  picked.forEach((chk) => {
    const id = `tpl:${chk.value}`;
    if (seen.has(id)) {
      items = items.map((x) => (x.id === id ? { ...x, visible: true, label: chk.dataset.fabTplLabel || x.label } : x));
      return;
    }
    seen.add(id);
    items.push({
      id,
      visible: true,
      label: String(chk.dataset.fabTplLabel || '').slice(0, 24),
    });
  });
  fabShortcuts = normalizeFabShortcuts(items);
  await chrome.storage.local.set({ [FAB_SHORTCUTS_KEY]: fabShortcuts });
  if (panel) panel.hidden = true;
  paintFabShortcuts();
  toast(t('fabTplImportDone', { n: picked.length }));
}

function openFabShortcutSettings() {
  openPrefsSheet();
  setPrefsPage('fab');
  const group = document.getElementById('prefFabGroup');
  if (group && typeof group.scrollIntoView === 'function') {
    try {
      group.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch {
      group.scrollIntoView();
    }
  }
}

/** FAB 顶部「导入模板」→ 页面偏好里的分类导入面板。 */
async function openFabTplImportFromFab() {
  try {
    await chrome.storage.local.remove('lookon_fab_open_import');
  } catch {
    /* ignore */
  }
  if (sheetWelcome && !sheetWelcome.hidden) closeSheet(sheetWelcome);
  if (sheetFabOnboard && !sheetFabOnboard.hidden) closeSheet(sheetFabOnboard);
  openFabShortcutSettings();
  tplImportTarget = 'fab';
  openFabTplImport();
  const panel = document.getElementById('fabTplImport');
  if (panel && typeof panel.scrollIntoView === 'function') {
    try {
      panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch {
      panel.scrollIntoView();
    }
  }
}

/** FAB「+」→ 提示模板页 + 新增模板窗。冷启动也要在 boot 里消费 flag。 */
async function openFabTplNew() {
  try {
    await chrome.storage.local.remove('lookon_fab_open_tpl_new');
  } catch {
    /* ignore */
  }
  // 勿被启动引导盖住
  if (sheetWelcome && !sheetWelcome.hidden) closeSheet(sheetWelcome);
  if (sheetFabOnboard && !sheetFabOnboard.hidden) closeSheet(sheetFabOnboard);
  openPrefsSheet();
  setPrefsPage('tpl');
  openTplEditor('');
}

async function maybeOpenFabTplNew() {
  try {
    const data = await chrome.storage.local.get('lookon_fab_open_tpl_new');
    if (!data.lookon_fab_open_tpl_new) return;
  } catch {
    return;
  }
  await openFabTplNew();
}

async function maybeOpenFabTplImport() {
  try {
    const data = await chrome.storage.local.get('lookon_fab_open_import');
    if (!data.lookon_fab_open_import) return;
  } catch {
    return;
  }
  await openFabTplImportFromFab();
}

function paintSelBarCard() {
  const card = document.getElementById('selBarCard');
  if (card) card.classList.toggle('is-on', !!selectionBarOn);
  const extras = document.getElementById('selBarExtras');
  if (extras) extras.hidden = !selectionBarOn;
  const demo = document.getElementById('selBarDemo');
  if (demo) {
    demo.hidden = false;
    demo.setAttribute('aria-hidden', 'false');
  }
  const row = document.getElementById('selBarTriggerPrefs');
  if (row) {
    row.querySelectorAll('label').forEach((lab) => {
      const v = lab.getAttribute('data-trigger');
      const on = v === selBarTrigger;
      lab.classList.toggle('is-on', on);
      const input = lab.querySelector('input');
      if (input) input.checked = on;
    });
  }
  paintSelBarDenyList();
  paintSelBarLayout();
}

function selBarItemLabel(id) {
  if (id === 'tr') return t('selBtnTr');
  if (id === 'ex') return t('selBtnEx');
  if (id === 'ask') return t('selBtnAsk');
  if (id === 'input') return t('selBarInput');
  if (String(id).startsWith('tpl:')) {
    const tid = String(id).slice(4);
    const tpl = templates.find((x) => x && String(x.id) === tid);
    return (tpl && tpl.label) || tid || t('selBarTpl');
  }
  return id;
}

function selBarShortLabel(id) {
  const full = String(selBarItemLabel(id) || '').trim();
  if (full.length <= 5) return full;
  return full.slice(0, 5);
}

const SEL_CHIP_ICON_SVG = {
  // 译：字典
  tr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M10 8h4M10 12h2"/></svg>',
  // 解释：灯泡
  ex: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.52-1.9 1.05-2.7a6 6 0 1 0-8.28 0c.53.8.87 1.72 1.05 2.7"/></svg>',
  ask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
  input: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>',
  // 页面解读：笔
  page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  // 要点 / 总结：列表
  keypoints:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  // 脑图：脑
  mind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M17.599 6.5a3 3 0 0 0 .399-1.375"/><path d="M6.003 5.125A3 3 0 0 0 6.401 6.5"/><path d="M3.337 7.5a3 3 0 0 0-.278 1.5"/><path d="M20.66 7.5a3 3 0 0 1 .278 1.5"/><path d="M12 18v4"/></svg>',
  // 其它模板：文件模板
  tpl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/></svg>',
};

/** Sidebar / chip icon for a template id. */
function tplChipIconKey(id) {
  const s = String(id || '');
  if (s === '__page_interpret__') return 'page';
  if (s === '__mindmap__') return 'mind';
  if (s === '__eli5__') return 'ex';
  if (s === '__translate_zh__') return 'tr';
  if (s === '__keypoints__' || s === '__summarize__') return 'keypoints';
  return 'tpl';
}

function tplChipIconHtml(id) {
  return SEL_CHIP_ICON_SVG[tplChipIconKey(id)] || SEL_CHIP_ICON_SVG.tpl;
}

function selBarIconKey(id) {
  const s = String(id || '');
  if (s === 'tr' || s === 'ex' || s === 'ask' || s === 'input') return s;
  if (s.startsWith('tpl:')) {
    return tplChipIconKey(s.slice(4));
  }
  return 'tpl';
}

function selBarItemIconHtml(id) {
  return SEL_CHIP_ICON_SVG[selBarIconKey(id)] || SEL_CHIP_ICON_SVG.tpl;
}

async function saveSelBarLayout() {
  selBarLayout = normalizeSelBarLayout(selBarLayout);
  await chrome.storage.local.set({ [SEL_BAR_LAYOUT_KEY]: selBarLayout });
  paintSelBarLayout();
}

/** @type {{ id: string, from: 'on'|'off' } | null} */
let selBarDrag = null;

function paintSelBarProto(visibleItems) {
  const bar = document.getElementById('selBarProtoBar');
  if (!bar) return;
  bar.innerHTML = '';
  const list = Array.isArray(visibleItems) ? visibleItems : [];
  if (!list.length) {
    bar.classList.add('is-empty');
    bar.textContent = t('selBarProtoEmpty');
    return;
  }
  bar.classList.remove('is-empty');
  list.forEach((item, i) => {
    const id = item && item.id;
    if (!id) return;
    if (id === 'input') {
      const inp = document.createElement('span');
      inp.className = 'inp';
      inp.textContent = t('selBarInputPh');
      bar.appendChild(inp);
      return;
    }
    const btn = document.createElement('span');
    btn.className = 'proto-btn' + (i === 0 ? ' is-on' : '');
    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.innerHTML = selBarItemIconHtml(id);
    const lab = document.createElement('span');
    lab.textContent = selBarShortLabel(id);
    btn.appendChild(ico);
    btn.appendChild(lab);
    bar.appendChild(btn);
  });
}

async function moveSelBarChip(id, toPool, beforeId) {
  const wantOn = toPool === 'on';
  const scrub = (arr) => arr.filter((x) => x && x.id !== id);
  let on = scrub(selBarLayout.filter((x) => x && x.visible !== false));
  let off = scrub(selBarLayout.filter((x) => x && x.visible === false));
  const item = { id, visible: wantOn };
  const dest = wantOn ? on : off;
  let at = beforeId ? dest.findIndex((x) => x && x.id === beforeId) : -1;
  if (at < 0) dest.push(item);
  else dest.splice(at, 0, item);
  if (wantOn) on = dest;
  else off = dest;
  const next = on.concat(off);
  if (next.length > 16) {
    toast(t('selBarLayoutFull'));
    return;
  }
  selBarLayout = next;
  await saveSelBarLayout();
}

function bindSelBarChipDrag(chip, id, fromPool) {
  chip.draggable = true;
  chip.title = t('selBarDragHint');
  chip.addEventListener('dragstart', (e) => {
    selBarDrag = { id, from: fromPool };
    try {
      e.dataTransfer.setData('text/plain', id);
      e.dataTransfer.effectAllowed = 'move';
    } catch {
      /* ignore */
    }
    chip.classList.add('is-dragging');
  });
  chip.addEventListener('dragend', () => {
    selBarDrag = null;
    chip.classList.remove('is-dragging');
    document
      .querySelectorAll('.sel-chip.is-drop, .sel-pool-chips.is-drop')
      .forEach((el) => el.classList.remove('is-drop'));
  });
  chip.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    if (!chip.classList.contains('is-dragging')) chip.classList.add('is-drop');
  });
  chip.addEventListener('dragleave', () => chip.classList.remove('is-drop'));
  chip.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    chip.classList.remove('is-drop');
    const dragId = (selBarDrag && selBarDrag.id) || '';
    if (!dragId || dragId === id) return;
    await moveSelBarChip(dragId, fromPool, id);
  });
}

function bindSelBarPoolDrop(poolEl, pool) {
  poolEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    poolEl.classList.add('is-drop');
  });
  poolEl.addEventListener('dragleave', (e) => {
    if (e.target === poolEl) poolEl.classList.remove('is-drop');
  });
  poolEl.addEventListener('drop', async (e) => {
    e.preventDefault();
    poolEl.classList.remove('is-drop');
    const chip = e.target && e.target.closest ? e.target.closest('.sel-chip') : null;
    if (chip && poolEl.contains(chip)) return; // chip handler already ran
    const dragId = (selBarDrag && selBarDrag.id) || '';
    if (!dragId) return;
    await moveSelBarChip(dragId, pool, '');
  });
}

function makeSelBarChip(id, pool, isCand) {
  const chip = document.createElement('div');
  chip.className = 'sel-chip' + (isCand ? ' is-cand' : '');
  chip.dataset.id = id;
  chip.dataset.pool = pool;
  const grip = document.createElement('span');
  grip.className = 'grip';
  grip.setAttribute('aria-hidden', 'true');
  grip.textContent = '⠿';
  const ico = document.createElement('span');
  ico.className = 'ico';
  ico.innerHTML = selBarItemIconHtml(id);
  const lab = document.createElement('span');
  lab.className = 'lab';
  lab.textContent = selBarShortLabel(id);
  chip.appendChild(grip);
  chip.appendChild(ico);
  chip.appendChild(lab);
  bindSelBarChipDrag(chip, id, pool);
  return chip;
}

function paintSelBarLayout() {
  const poolOn = document.getElementById('selBarPoolOn');
  const poolOff = document.getElementById('selBarPoolOff');
  if (!poolOn || !poolOff) return;

  const items = Array.isArray(selBarLayout) ? selBarLayout : [];
  const used = new Set(items.filter((x) => x && x.id).map((x) => String(x.id)));
  const onItems = items.filter((x) => x && x.id && x.visible !== false);
  const offItems = items.filter((x) => x && x.id && x.visible === false);

  const skipTpl = new Set(['__translate_zh__', '__eli5__']);
  const cands = [];
  SEL_BAR_BUILTIN_IDS.forEach((id) => {
    if (used.has(id)) return;
    cands.push(id);
  });
  templates.forEach((tpl) => {
    if (!tpl || !tpl.id || skipTpl.has(String(tpl.id))) return;
    if (!String(tpl.prompt || '').trim()) return;
    const id = `tpl:${tpl.id}`;
    if (used.has(id)) return;
    cands.push(id);
  });

  paintSelBarProto(onItems);

  poolOn.innerHTML = '';
  poolOff.innerHTML = '';
  onItems.forEach((item) => poolOn.appendChild(makeSelBarChip(item.id, 'on', false)));
  offItems.forEach((item) => poolOff.appendChild(makeSelBarChip(item.id, 'off', false)));
  cands.forEach((id) => poolOff.appendChild(makeSelBarChip(id, 'off', true)));

  if (!poolOn.dataset.bound) {
    bindSelBarPoolDrop(poolOn, 'on');
    bindSelBarPoolDrop(poolOff, 'off');
    poolOn.dataset.bound = '1';
    poolOff.dataset.bound = '1';
  }
}

function paintSelBarDenyList() {
  const list = document.getElementById('selBarDenyList');
  const empty = document.getElementById('selBarDenyEmpty');
  if (!list) return;
  list.innerHTML = '';
  const hosts = Array.isArray(selBarDenyHosts) ? selBarDenyHosts : [];
  if (empty) empty.hidden = hosts.length > 0;
  hosts.forEach((host) => {
    const row = document.createElement('div');
    row.className = 'sel-deny-row';
    const name = document.createElement('span');
    name.className = 'host';
    name.textContent = host;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost';
    btn.textContent = t('del');
    btn.addEventListener('click', async () => {
      selBarDenyHosts = selBarDenyHosts.filter((h) => h !== host);
      await chrome.storage.local.set({ [SEL_BAR_DENY_KEY]: selBarDenyHosts });
      paintSelBarDenyList();
      toast(t('selBarDenyRemoved'));
    });
    row.appendChild(name);
    row.appendChild(btn);
    list.appendChild(row);
  });
}

async function applyReadingBoost(on) {
  if (on) {
    autoFollowEnabled = true;
    jinaConsent = true;
    bgTabExtract = true;
    publicFailover = true;
    await chrome.storage.local.set({
      [AUTO_FOLLOW_KEY]: true,
      [AUTO_FOLLOW_CONSENT_V2_KEY]: true,
      [JINA_CONSENT_KEY]: true,
      [BG_TAB_EXTRACT_KEY]: true,
      [PUBLIC_FAILOVER_KEY]: true,
    });
    toast('已开启阅读增强总开关');
    if (wantsNewPageAuto()) maybeAutoPageInterpret().catch(() => {});
  } else {
    autoFollowEnabled = false;
    jinaConsent = false;
    bgTabExtract = false;
    await chrome.storage.local.set({
      [AUTO_FOLLOW_KEY]: false,
      [JINA_CONSENT_KEY]: false,
      [BG_TAB_EXTRACT_KEY]: false,
    });
    toast('已关闭阅读增强总开关');
    cancelAutoInterpret();
  }
  paintFollowPrefs();
}

async function loadPrefs() {
  try {
    await loadUiLang();
    applyUiLang();
    const data = await chrome.storage.local.get([
      TPL_KEY,
      SEND_KEY,
      AUTO_TPL_KEY,
      HIDDEN_TPL_KEY,
      TPL_OVERRIDES_KEY,
      AUTO_FOLLOW_KEY,
      AUTO_FOLLOW_CONSENT_V2_KEY,
      JINA_CONSENT_KEY,
      PUBLIC_FAILOVER_KEY,
      BG_TAB_EXTRACT_KEY,
      SELECTION_BAR_PREF_KEY,
      SEL_BAR_TRIGGER_KEY,
      SEL_BAR_DENY_KEY,
      SEL_BAR_LAYOUT_KEY,
      PAGE_TIP_PREF_KEY,
      PAGE_FAB_PREF_KEY,
      PAGE_FAB_DENY_KEY,
      FAB_SHORTCUTS_KEY,
      CATALOG_ENABLED_KEY,
      CATALOG_ACTS_KEY,
      CATALOG_ACTS_BY_AGENT_KEY,
      CATALOG_STYLE_KEY,
      NEW_PAGE_ACTION_KEY,
      TTS_VOICE_PREF_KEY,
      TTS_AUTO_KEY,
      TTS_RATE_KEY,
      MSG_FONT_KEY,
      APPEARANCE_KEY,
      TPL_LAYOUT_KEY,
      TPL_TAGS_KEY,
      REOPEN_KEY,
      SCROLL_KEY,
      STREAM_FX_KEY,
      AUTO_QUOTE_KEY,
      TPL_SWITCH_KEY,
    ]);
    tplTags = normalizeTplTags(data[TPL_TAGS_KEY]);
    ttsVoicePref = String(data[TTS_VOICE_PREF_KEY] || '');
    tplSwitchOpen = data[TPL_SWITCH_KEY] !== false;
    applyTplSwitch();
    ttsAutoOn = ttsAutoEnabled(data[TTS_AUTO_KEY]);
    ttsRatePref = ttsRateValue(data[TTS_RATE_KEY]);
    msgFontPref = msgFontMode(data[MSG_FONT_KEY]);
    appearancePref = appearanceMode(data[APPEARANCE_KEY]);
    sendShortcut = normalizeSendShortcut(data[SEND_KEY]);
    hiddenTplIds = Array.isArray(data[HIDDEN_TPL_KEY])
      ? data[HIDDEN_TPL_KEY].map(String)
      : [];
    tplOverrides =
      data[TPL_OVERRIDES_KEY] && typeof data[TPL_OVERRIDES_KEY] === 'object'
        ? data[TPL_OVERRIDES_KEY]
        : {};
    tplLayout = Array.isArray(data[TPL_LAYOUT_KEY]) ? data[TPL_LAYOUT_KEY] : [];
    rebuildTemplates(data[TPL_KEY]);
    tplLayout = normalizeTplLayout(
      data[TPL_LAYOUT_KEY],
      templates.map((t) => t.id)
    );
    const want = String(data[AUTO_TPL_KEY] || '__page_interpret__');
    autoTemplateId = templates.some((t) => t.id === want)
      ? want
      : (templates[0] && templates[0].id) || '__page_interpret__';
    // 无 consent_v2 时强制关（清掉旧版自动写入的 true）；有同意后才尊重开关
    const follow = resolveAutoFollowPref(data);
    autoFollowEnabled = follow.enabled;
    if (follow.migrateOff) {
      chrome.storage.local.set({ [AUTO_FOLLOW_KEY]: false }).catch(() => {});
    }
    jinaConsent = data[JINA_CONSENT_KEY] === true;
    publicFailover = data[PUBLIC_FAILOVER_KEY] === true;
    bgTabExtract = data[BG_TAB_EXTRACT_KEY] === true;
    selectionBarOn = selectionBarEnabled(data[SELECTION_BAR_PREF_KEY]);
    selBarTrigger = selectionBarTriggerMode(data[SEL_BAR_TRIGGER_KEY]);
    selBarDenyHosts = selectionBarDenyHosts(data[SEL_BAR_DENY_KEY]);
    selBarLayout = normalizeSelBarLayout(data[SEL_BAR_LAYOUT_KEY]);
    pageTipOn = pageTipEnabled(data[PAGE_TIP_PREF_KEY]);
    pageFabOn = pageFabEnabled(data[PAGE_FAB_PREF_KEY]);
    fabDenyPages = pageFabDenyPages(data[PAGE_FAB_DENY_KEY]);
    fabShortcuts = normalizeFabShortcuts(data[FAB_SHORTCUTS_KEY]);
    catalogOn = catalogEnabled(data[CATALOG_ENABLED_KEY]);
    catalogActs = normalizeCatalogActs(data[CATALOG_ACTS_KEY]);
    catalogActsByAgent = normalizeCatalogActsByAgent(data[CATALOG_ACTS_BY_AGENT_KEY]);
    catalogStyle = normalizeCatalogStyle(data[CATALOG_STYLE_KEY]);
    reopenPref = reopenMode(data[REOPEN_KEY]);
    scrollPref = scrollMode(data[SCROLL_KEY]);
    streamFxPref = streamFxMode(data[STREAM_FX_KEY]);
    autoQuoteOn = autoQuoteEnabled(data[AUTO_QUOTE_KEY]);
    newPageActionPref = newPageAction(data[NEW_PAGE_ACTION_KEY], {
      pageTip: data[PAGE_TIP_PREF_KEY],
      followOn: autoFollowEnabled,
    });
    pageTipOn = newPageActionPref === 'tip';
  } catch {
    sendShortcut = 'enter';
    hiddenTplIds = [];
    tplOverrides = {};
    ttsVoicePref = '';
    ttsAutoOn = false;
    ttsRatePref = 1;
    msgFontPref = 'md';
    appearancePref = 'light';
    autoTemplateId = '__page_interpret__';
    templates = BUILTIN_TEMPLATES.map((tpl) => ({
      ...tpl,
      label: tpl.labelKey ? t(tpl.labelKey) : tpl.label,
    }));
    tplLayout = normalizeTplLayout(
      null,
      templates.map((x) => x.id)
    );
    autoFollowEnabled = false;
    jinaConsent = false;
    publicFailover = false;
    selectionBarOn = false;
    selBarLayout = normalizeSelBarLayout(null);
    pageTipOn = true;
    newPageActionPref = 'tip';
    pageFabOn = false;
    fabDenyPages = [];
    fabShortcuts = normalizeFabShortcuts(null);
    catalogOn = true;
    catalogActs = normalizeCatalogActs(null);
    catalogActsByAgent = {};
    catalogStyle = normalizeCatalogStyle(null);
    bgTabExtract = false;
    tplTags = [];
  }
  applyUiLang();
  applyMsgFont();
  applyAppearance();
  applyTplSwitch();
  paintChips();
  paintFollowPrefs();
}

async function saveCustomTemplates() {
  syncTplLayout();
  const custom = templates
    .filter((t) => !t.builtin)
    .map(({ id, label, prompt, tagId }) => {
      const row = { id, label, prompt };
      if (tagId) row.tagId = String(tagId);
      return row;
    });
  await chrome.storage.local.set({
    [TPL_KEY]: custom,
    [HIDDEN_TPL_KEY]: hiddenTplIds,
    [TPL_OVERRIDES_KEY]: tplOverrides,
    [TPL_LAYOUT_KEY]: tplLayout,
    [TPL_TAGS_KEY]: tplTags,
  });
}

async function removeTemplate(id) {
  const t = templates.find((x) => x.id === id);
  if (!t) return;
  if (t.builtin) {
    if (!hiddenTplIds.includes(id)) hiddenTplIds.push(id);
    delete tplOverrides[id];
  }
  templates = templates.filter((x) => x.id !== id);
  tplLayout = tplLayout.filter((x) => x.id !== id);
  if (autoTemplateId === id) {
    autoTemplateId = (templates[0] && templates[0].id) || '__page_interpret__';
    await chrome.storage.local.set({ [AUTO_TPL_KEY]: autoTemplateId });
  }
  const barId = `tpl:${id}`;
  if (selBarLayout.some((x) => x && x.id === barId)) {
    selBarLayout = selBarLayout.filter((x) => !(x && x.id === barId));
    await chrome.storage.local.set({ [SEL_BAR_LAYOUT_KEY]: normalizeSelBarLayout(selBarLayout) });
  }
  await saveCustomTemplates();
  paintChips();
  paintTplList();
  paintSelBarLayout();
}

const sheetTplEdit = document.getElementById('sheetTplEdit');

function fillTplTagSelect(selectedId, builtin) {
  const sel = document.getElementById('tplTagSelect');
  const wrap = document.getElementById('tplTagField');
  if (!sel) return;
  sel.innerHTML = '';
  if (builtin) {
    if (wrap) wrap.hidden = true;
    return;
  }
  if (wrap) wrap.hidden = false;
  const mine = document.createElement('option');
  mine.value = TPL_TAG_MINE;
  mine.textContent = t('tplTagMine');
  sel.appendChild(mine);
  tplTags.forEach((tag) => {
    const opt = document.createElement('option');
    opt.value = tag.id;
    opt.textContent = tag.label;
    sel.appendChild(opt);
  });
  const want = selectedId && tplTags.some((x) => x.id === selectedId) ? selectedId : TPL_TAG_MINE;
  sel.value = want;
}

function openTplEditor(id) {
  tplEditId = id || '';
  const title = document.getElementById('tplEditTitle');
  const labelEl = document.getElementById('tplLabel');
  const promptEl = document.getElementById('tplPrompt');
  const labelLab = document.querySelector('label[for="tplLabel"], .tpl-editor label:first-of-type');
  if (id) {
    const tpl = templates.find((x) => x.id === id);
    if (!tpl) return;
    if (title) title.textContent = tpl.builtin ? t('tplEditBuiltin') : t('tplEditCustom');
    labelEl.value = tpl.label;
    // 内置：展示本地化真实提示词，绝不露出 __token__
    promptEl.value = displayTplPrompt(tpl);
    fillTplTagSelect(tpl.tagId || '', !!tpl.builtin);
  } else {
    if (title) title.textContent = t('tplAddTitle');
    labelEl.value = '';
    promptEl.value = '';
    const prefer =
      tplTagFilter !== TPL_TAG_BUILTIN && tplTagFilter !== TPL_TAG_MINE ? tplTagFilter : TPL_TAG_MINE;
    fillTplTagSelect(prefer, false);
  }
  if (labelEl) labelEl.placeholder = t('tplLabelPh');
  if (promptEl) promptEl.placeholder = t('tplPromptPh');
  void labelLab;
  openSheet(sheetTplEdit);
}

async function saveTplEditor() {
  const label = String(document.getElementById('tplLabel').value || '').trim().slice(0, 24);
  let prompt = String(document.getElementById('tplPrompt').value || '').trim().slice(0, 2000);
  if (!label || !prompt) {
    toast(t('tplNeedFields'));
    return;
  }
  const tagSel = document.getElementById('tplTagSelect');
  const tagField = document.getElementById('tplTagField');
  const tagRaw =
    tagSel && tagField && !tagField.hidden ? String(tagSel.value || '') : '';
  const tagId = tagRaw && tagRaw !== TPL_TAG_MINE && tagRaw !== TPL_TAG_BUILTIN ? tagRaw : '';
  if (tplEditId) {
    const tpl = templates.find((x) => x.id === tplEditId);
    if (!tpl) return;
    // 内置未改实质内容时写回 magic token，保证 ask → buildPrompt 按语言展开
    if (tpl.builtin && isMagicQuestion(tpl.id) && isCanonicalBuiltinPrompt(tpl.id, prompt)) {
      prompt = tpl.id;
    }
    tpl.label = label;
    tpl.prompt = prompt;
    if (!tpl.builtin) tpl.tagId = tagId;
    if (tpl.builtin) {
      tplOverrides[tpl.id] = { label, prompt };
    }
  } else {
    templates.push({ id: `c_${Date.now()}`, label, prompt, builtin: false, tagId });
    if (tagId) tplTagFilter = tagId;
    else tplTagFilter = TPL_TAG_MINE;
  }
  await saveCustomTemplates();
  closeSheet(sheetTplEdit);
  paintChips();
  paintTplList();
  paintSelBarLayout();
  toast(tplEditId ? t('tplSaved') : t('tplAdded'));
  tplEditId = '';
}

function runTemplate(tpl) {
  if (!tpl) return;
  interruptAsk();
  ask(effectiveAskPrompt(tpl));
}

function hideTplMenu() {
  const menu = document.getElementById('tplMenu');
  if (menu) menu.hidden = true;
  const moreBtn = document.getElementById('btnTplMore');
  if (moreBtn) moreBtn.setAttribute('aria-expanded', 'false');
}

function paintTplMenu() {
  const menu = document.getElementById('tplMenu');
  if (!menu) return;
  menu.innerHTML = '';
  const pinnedIds = new Set(pinnedTemplates().map((tpl) => tpl.id));
  // Unpinned only — pinned already live in the quick rail.
  orderedTemplates()
    .filter((tpl) => !pinnedIds.has(tpl.id))
    .forEach((tpl) => {
      const row = document.createElement('div');
      row.className = 'tpl-menu-item' + (tpl.id === autoTemplateId ? ' is-default' : '');
      const run = document.createElement('button');
      run.type = 'button';
      run.className = 'tpl-menu-label';
      run.textContent = tpl.label;
      run.addEventListener('click', () => {
        hideTplMenu();
        runTemplate(tpl);
      });
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'tpl-menu-act';
      edit.textContent = t('edit');
      edit.addEventListener('click', () => {
        hideTplMenu();
        openTplEditor(tpl.id);
      });
      const def = document.createElement('button');
      def.type = 'button';
      def.className = 'tpl-menu-act';
      def.textContent = tpl.id === autoTemplateId ? t('isDefault') : t('setDefault');
      def.disabled = tpl.id === autoTemplateId;
      def.addEventListener('click', async () => {
        await setDefaultTemplate(tpl.id);
        hideTplMenu();
      });
      row.appendChild(run);
      row.appendChild(edit);
      row.appendChild(def);
      menu.appendChild(row);
    });
  const manage = document.createElement('button');
  manage.type = 'button';
  manage.className = 'tpl-menu-item tpl-menu-add';
  manage.textContent = t('tplManage');
  manage.addEventListener('click', () => {
    hideTplMenu();
    openPrefsSheet();
    setPrefsPage('tpl');
  });
  menu.appendChild(manage);
  const addRow = document.createElement('button');
  addRow.type = 'button';
  addRow.className = 'tpl-menu-item tpl-menu-add';
  addRow.textContent = '＋ ' + t('tplAdd');
  addRow.addEventListener('click', () => {
    hideTplMenu();
    openTplEditor('');
  });
  menu.appendChild(addRow);
}

async function setDefaultTemplate(id) {
  if (!templates.some((t) => t.id === id)) return;
  // Single default only — overwrite previous.
  autoTemplateId = id;
  await chrome.storage.local.set({ [AUTO_TPL_KEY]: autoTemplateId });
  paintChips();
  paintTplList();
  paintTplMenu();
  toast(t('tplSetDefaultToast'));
}

function toggleTplMenu(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('tplMenu');
  const moreBtn = document.getElementById('btnTplMore');
  if (!menu) return;
  const open = menu.hidden;
  if (open) paintTplMenu();
  menu.hidden = !open;
  if (moreBtn) moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function paintReadActions(opts) {
  opts = opts || {};
  const host = document.getElementById('readActions');
  const more = document.getElementById('btnTplMore');
  if (!host || !more) return;
  host.querySelectorAll('.read-tab[data-tpl-id]').forEach((el) => el.remove());
  const pinned = pinnedTemplates();
  pinned.forEach((tpl, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className =
      'read-tab' +
      (tpl.id === autoTemplateId ? ' is-auto' : '') +
      (opts.guidePage && i === 0 ? ' is-guide' : '');
    b.dataset.tplId = tpl.id;
    b.dataset.prompt = String(tpl.prompt || tpl.id);
    b.title = tpl.id === autoTemplateId ? `${tpl.label} · ${t('isDefault')}` : tpl.label;
    b.innerHTML = tplChipIconHtml(tpl.id) + '<span></span>';
    const lab = b.querySelector('span');
    if (lab) lab.textContent = tpl.label;
    b.addEventListener('click', () => {
      markReadTab(tpl.id);
      runTemplate(tpl);
    });
    host.insertBefore(b, more);
  });
}

function paintChips(opts) {
  opts = opts || {};
  paintReadActions(opts);
  if (chips) {
    chips.innerHTML = '';
    chips.hidden = true;
  }
}

function markReadTab(tplIdOrPrompt) {
  const want = String(tplIdOrPrompt || '');
  document.querySelectorAll('#readActions .read-tab[data-tpl-id]').forEach((b) => {
    const id = b.getAttribute('data-tpl-id') || '';
    const prompt = b.getAttribute('data-prompt') || '';
    // Active click highlight — never a second "default".
    b.classList.toggle('is-on', id === want || prompt === want);
    b.classList.toggle('is-auto', id === autoTemplateId);
  });
}

function bindReadActions() {
  const more = document.getElementById('btnTplMore');
  if (more) {
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-haspopup', 'menu');
    more.addEventListener('click', toggleTplMenu);
  }
  paintReadActions();
}

const TPL_SWITCH_KEY = 'lookon_tpl_switch_open';
/** @type {boolean} */
let tplSwitchOpen = true;

function applyTplSwitch() {
  const rail = document.getElementById('tplRail');
  const btn = document.getElementById('btnTplRail');
  if (rail) rail.hidden = !tplSwitchOpen;
  if (btn) {
    btn.classList.toggle('is-on', tplSwitchOpen);
    btn.setAttribute('aria-pressed', String(tplSwitchOpen));
  }
}

async function setTplSwitchOpen(open) {
  tplSwitchOpen = !!open;
  applyTplSwitch();
  try {
    await chrome.storage.local.set({ [TPL_SWITCH_KEY]: tplSwitchOpen });
  } catch {
    /* ignore */
  }
}

function bindTplSwitch() {
  const btn = document.getElementById('btnTplRail');
  if (!btn) return;
  btn.addEventListener('click', () => {
    void setTplSwitchOpen(!tplSwitchOpen);
  });
}

/** Doubao-like: show thumb only on user wheel/touch — not programmatic stream scroll. */
function bindAutoScrollbar(el) {
  if (!el) return;
  let hideTimer = 0;
  const bump = () => {
    el.classList.add('is-scrolling');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => el.classList.remove('is-scrolling'), 900);
  };
  el.addEventListener('wheel', bump, { passive: true });
  el.addEventListener('touchmove', bump, { passive: true });
  el.addEventListener('pointerdown', (e) => {
    const rect = el.getBoundingClientRect();
    if (rect.right - e.clientX < 14) bump();
  });
}

function bindLogScrollbar() {
  bindAutoScrollbar(document.getElementById('log'));
  bindAutoScrollbar(document.getElementById('prefsBody'));
  bindAutoScrollbar(document.getElementById('tplRail'));
  bindAutoScrollbar(document.getElementById('savedResults'));
}

/** Middle-mouse drag + wheel → horizontal scroll for quick-chat rail. */
function bindTplRailScroll() {
  const rail = document.getElementById('tplRail');
  if (!rail) return;
  let dragging = false;
  let lastX = 0;
  rail.addEventListener(
    'wheel',
    (e) => {
      if (rail.scrollWidth <= rail.clientWidth + 2) return;
      const dy = e.deltaY;
      const dx = e.deltaX;
      if (Math.abs(dy) >= Math.abs(dx) && dy) {
        rail.scrollLeft += dy;
        e.preventDefault();
        rail.classList.add('is-scrolling');
      }
    },
    { passive: false }
  );
  rail.addEventListener('pointerdown', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    dragging = true;
    lastX = e.clientX;
    rail.classList.add('is-grabbing', 'is-scrolling');
    try {
      rail.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  });
  rail.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    rail.scrollLeft -= e.clientX - lastX;
    lastX = e.clientX;
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    rail.classList.remove('is-grabbing');
    try {
      if (e && e.pointerId != null) rail.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };
  rail.addEventListener('pointerup', endDrag);
  rail.addEventListener('pointercancel', endDrag);
  rail.addEventListener('auxclick', (e) => {
    if (e.button === 1) e.preventDefault();
  });
}

function defaultInterpretPrompt() {
  const tpl =
    templates.find((t) => t.id === autoTemplateId) ||
    templates.find((t) => t.id === '__page_interpret__') ||
    templates[0];
  return effectiveAskPrompt(tpl) || '__page_interpret__';
}

async function markNetOfferDone() {
  try {
    await chrome.storage.local.set({ [NET_OFFER_KEY]: true });
  } catch {
    /* ignore */
  }
}

async function markFabOnboardDone() {
  try {
    await chrome.storage.local.set({ [FAB_ONBOARD_KEY]: true });
  } catch {
    /* ignore */
  }
}

/** 启动引导末页：介绍悬浮球 + AI目录。 */
async function maybeOfferFabOnboard() {
  if (!sheetFabOnboard) return;
  try {
    const data = await chrome.storage.local.get(FAB_ONBOARD_KEY);
    if (data[FAB_ONBOARD_KEY]) return;
  } catch {
    /* ignore */
  }
  if (sheetWelcome) closeSheet(sheetWelcome);
  if (sheetSilent) closeSheet(sheetSilent);
  if (sheetNetOnboard) closeSheet(sheetNetOnboard);
  openSheet(sheetFabOnboard);
}

/** 首次开通后提示一次全网 HTTPS，可跳过。 */
async function maybeOfferAllHttpsOnboard() {
  if (!sheetNetOnboard) {
    await maybeOfferFabOnboard();
    return;
  }
  if (await hasAllHttpsAccess()) {
    await markNetOfferDone();
    await maybeOfferFabOnboard();
    return;
  }
  try {
    const data = await chrome.storage.local.get(NET_OFFER_KEY);
    if (data[NET_OFFER_KEY]) {
      await maybeOfferFabOnboard();
      return;
    }
  } catch {
    /* ignore */
  }
  if (sheetWelcome) closeSheet(sheetWelcome);
  if (sheetSilent) closeSheet(sheetSilent);
  openSheet(sheetNetOnboard);
}

/** 开通通道后只提示，不自动开读（避免一进页就跑）。 */
function afterChannelReady(toastMsg) {
  markOnboarded();
  if (sheetWelcome) closeSheet(sheetWelcome);
  if (modelPop) modelPop.hidden = true;
  paintChips({ guidePage: true });
  toast(toastMsg || t('authReady'));
  note(t('authReadyNote'), 'sys');
  maybeOfferAllHttpsOnboard().catch(() => {});
}

/** 首次开通：展开通道列表，并引导点 Kilo。 */
async function openChannelGuide() {
  if (sheetWelcome) closeSheet(sheetWelcome);
  let s = lastStatus;
  const providers = (s && s.providers) || [];
  const kilo = providers.find((p) => p.id === 'kilo');
  if (kilo && s && s.providerId !== 'kilo') {
    try {
      await send('set_provider', {
        providerId: 'kilo',
        model: kilo.defaultModel || (kilo.models && kilo.models[0] && kilo.models[0].id),
      });
      s = await paintStatus();
    } catch {
      /* ignore */
    }
  }
  paintLanePop(s || lastStatus, { guideKilo: true });
  if (modelPop) modelPop.hidden = false;
  toast(t('authGuideKilo'));
}

function isHostPermissionFail(msg, page) {
  const m = String(msg || '');
  if (m === 'needs_host_permission') return true;
  if (page && page.code === 'needs_host_permission') return true;
  return /Cannot access contents|must request permission|Missing host permission/i.test(m);
}

/** 只检查是否已有读站权限，不弹 Chrome 原生窗。 */
async function hasHostAccess(url) {
  const u = String(url || '').trim();
  if (!/^https:\/\//i.test(u)) return false;
  try {
    const st = await send('silent_read_status', { url: u });
    if (st && st.granted) return true;
  } catch {
    /* ignore */
  }
  try {
    const origin = new URL(u);
    const pattern = `${origin.protocol}//${origin.hostname}/*`;
    if (await chrome.permissions.contains({ origins: [pattern] })) return true;
    if (await chrome.permissions.contains({ origins: ['https://*/*'] })) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** 侧栏手势下按站点申请 optional 权限（优先本页 request，保住用户手势）。 */
async function ensureHostAccessForUrl(url) {
  const u = String(url || '').trim();
  if (!/^https:\/\//i.test(u)) return { granted: false, error: 'https_only', url: u };
  if (await hasHostAccess(u)) {
    return { granted: true, already: true, url: u, host: hostFromUrl(u) };
  }
  try {
    const origin = new URL(u);
    const pattern = `${origin.protocol}//${origin.hostname}/*`;
    const granted = await chrome.permissions.request({ origins: [pattern] });
    return {
      granted: !!granted,
      url: u,
      host: origin.hostname,
      scope: 'origin',
    };
  } catch {
    return requestSilentRead({ url: u }).then((ok) => ({
      granted: !!ok,
      url: u,
      host: hostFromUrl(u),
    }));
  }
}

function openHostAccessSheet(url, question, opts) {
  const u = String(url || '').trim();
  const host = hostFromUrl(u);
  pendingAskRetry = question
    ? { question, opts: opts || {}, url: u }
    : pendingAskRetry;
  paintSilentSheetCopy({ pendingHost: host, pendingUrl: u, host });
  if (sheetSilent) openSheet(sheetSilent);
}

async function markOnboarded() {
  try {
    await chrome.storage.local.set({ [ONBOARD_KEY]: true });
  } catch {
    /* ignore */
  }
}

async function maybeShowWelcome(status) {
  try {
    const data = await chrome.storage.local.get(ONBOARD_KEY);
    if (data[ONBOARD_KEY]) {
      // 通道引导过了，但全网权限 / 悬浮球还没提过：补一次
      await maybeOfferAllHttpsOnboard();
      return;
    }
  } catch {
    /* ignore */
  }
  // 首次安装必须先出启动引导页。Kilo 等免登录通道可能默认 ready，
  // 但“通道可用”不等于“用户已经看过引导”。
  if (sheetWelcome) openSheet(sheetWelcome);
  else await openChannelGuide();
}

function paintSilentSheetCopy(st) {
  const noteEl = document.getElementById('silentSheetNote');
  const allowBtn = document.getElementById('btnSilentAllow');
  const brandSub = document.querySelector('#sheetSilent .perm-brand > span > span');
  const host = (st && (st.pendingHost || st.host)) || '';
  if (noteEl) {
    noteEl.innerHTML = host
      ? `过目想读取 <b>${host}</b> 上的正文，方便给你解读。<br/>点「允许本站」后 Chrome 会再确认一次；也可开全网 HTTPS，以后换站不再逐个弹窗。`
      : '过目想读取当前页正文，以便给你解读。<br/>点「允许本站」后 Chrome 会再确认一次；也可开全网 HTTPS，少弹窗。';
  }
  if (brandSub) {
    brandSub.textContent = host ? `仅 ${host} · 方便抽出全文` : '仅当前站点 · 方便抽出全文';
  }
  if (allowBtn) allowBtn.textContent = '允许本站';
}

async function requestSilentRead(opts) {
  opts = opts || {};
  try {
    // MV3：permissions.request 必须在扩展页手势里调；经 SW 转发常丢手势、假失败。
    if (opts.all) {
      let granted = false;
      try {
        granted = !!(await chrome.permissions.request({ origins: ['https://*/*'] }));
      } catch (e) {
        note(String((e && e.message) || e), 'err');
        return false;
      }
      if (!granted) {
        note('未授予权限：可稍后在侧栏再点允许', 'err');
        return false;
      }
      await send('silent_read_enable', { all: true, alreadyGranted: true });
      note('已允许读取所有 HTTPS 网站，过目将自动继续抽取', 'sys');
      if (sheetSilent) closeSheet(sheetSilent);
      return true;
    }
    const url = String(opts.url || '').trim();
    if (url && /^https:\/\//i.test(url)) {
      try {
        const origin = new URL(url);
        const pattern = `${origin.protocol}//${origin.hostname}/*`;
        const granted = !!(await chrome.permissions.request({ origins: [pattern] }));
        if (!granted) {
          note('未授予权限：可稍后在侧栏再点允许', 'err');
          return false;
        }
        await send('silent_read_enable', { url, alreadyGranted: true });
        note(`已允许读取${origin.hostname}，过目将自动继续抽取`, 'sys');
        if (sheetSilent) closeSheet(sheetSilent);
        return true;
      } catch (e) {
        note(String((e && e.message) || e), 'err');
        return false;
      }
    }
    const payload = { url: opts.url || '' };
    const r = await send('silent_read_enable', payload);
    if (r && r.granted) {
      const who = r.host || '该站';
      note(`已允许读取${who}，过目将自动继续抽取`, 'sys');
      if (sheetSilent) closeSheet(sheetSilent);
      return true;
    }
    if (r && r.error === 'https_only') {
      note('静默读取仅支持 HTTPS 站点', 'err');
      return false;
    }
    note('未授予权限：可稍后在侧栏再点允许', 'err');
    return false;
  } catch (e) {
    note(String((e && e.message) || e), 'err');
    return false;
  }
}

async function hasAllHttpsAccess() {
  try {
    return !!(await chrome.permissions.contains({ origins: ['https://*/*'] }));
  } catch {
    return false;
  }
}

async function paintSilentReadPref() {
  const btn = document.getElementById('btnSilentRead');
  const btnAll = document.getElementById('btnSilentReadAll');
  const hint = document.getElementById('silentReadHint');
  let st = null;
  try {
    st = await send('silent_read_status');
  } catch {
    st = null;
  }
  const pendingHost = (st && st.pendingHost) || '';
  const allOn = await hasAllHttpsAccess();
  const granted = !!(st && st.granted) || allOn;
  if (btn) {
    btn.hidden = allOn || !pendingHost;
    btn.textContent = pendingHost ? `允许读取 ${pendingHost}` : '允许读取当前待授权站点';
    btn.classList.toggle('primary', !!pendingHost);
    btn.classList.toggle('ghost', !pendingHost);
    btn.disabled = !pendingHost;
    btn.onclick = async () => {
      if (!pendingHost) return;
      btn.disabled = true;
      try {
        await requestSilentRead({ url: (st && st.pendingUrl) || '' });
      } finally {
        paintSilentReadPref();
      }
    };
  }
  if (btnAll) {
    btnAll.textContent = allOn ? t('silentOnToggle') : t('silentEnable');
    btnAll.classList.toggle('primary', !allOn);
    btnAll.classList.toggle('ghost', allOn);
    btnAll.onclick = async () => {
      if (allOn) {
        const ok = window.confirm(t('confirmSilentOff'));
        if (!ok) return;
        btnAll.disabled = true;
        try {
          await send('silent_read_disable');
          note(t('silentOffNote'), 'sys');
          toast(t('silentOffToast'));
        } finally {
          btnAll.disabled = false;
          paintSilentReadPref();
        }
        return;
      }
      const ok = window.confirm(t('confirmSilentOn'));
      if (!ok) return;
      btnAll.disabled = true;
      try {
        const done = await requestSilentRead({ all: true });
        if (done) toast(t('silentEnabledToast'));
      } finally {
        btnAll.disabled = false;
        paintSilentReadPref();
      }
    };
  }
  const clearBtnId = 'btnSilentReadClear';
  let clearBtn = document.getElementById(clearBtnId);
  const row = document.getElementById('silentReadPrefs');
  if (row && !clearBtn) {
    clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'ghost';
    clearBtn.id = clearBtnId;
    clearBtn.textContent = t('silentClear');
    row.appendChild(clearBtn);
  }
  if (clearBtn) {
    clearBtn.hidden = allOn;
    clearBtn.onclick = async () => {
      clearBtn.disabled = true;
      try {
        await send('silent_read_disable');
        note('已清除可选站点授权', 'sys');
      } finally {
        clearBtn.disabled = false;
        paintSilentReadPref();
      }
    };
  }
  if (hint) {
    hint.textContent = allOn
      ? t('silentHintOn')
      : pendingHost
        ? t('silentHintPending', { host: pendingHost })
        : t('silentHintBase');
  }
  return granted;
}

async function enableChromeAiWithProgress() {
  await setChromeAiProgress({
    phase: 'checking',
    pct: 0,
    message: '正在检测 Gemini（本机）…',
  });
  note('正在检测 Gemini（本机）…', 'sys');
  const avail = await chromeAiAvailability();
  if (!avail.ready) {
    await chrome.storage.local.set({
      lookon_chrome_ai_device: {
        ok: false,
        at: Date.now(),
        prompt: avail.prompt,
        summarizer: avail.summarizer,
      },
    });
    await send('set_ready', { providerId: 'chrome_ai', ready: false });
    await setChromeAiProgress({
      phase: 'error',
      pct: 0,
      message: `当前 Chrome/设备不支持 Gemini（Prompt:${avail.prompt} / Summarizer:${avail.summarizer}）`,
    });
    note(
      `当前 Chrome/设备不支持 Gemini 本机（Prompt:${avail.prompt} / Summarizer:${avail.summarizer}）。请升级桌面版 Chrome，或改用 Kilo / 波利公共。`,
      'err'
    );
    return { ok: false };
  }
  if (avail.needsDownload) {
    await setChromeAiProgress({
      phase: 'downloading',
      pct: 1,
      message: '正在下载 Gemini 本机模型…',
    });
    try {
      await chromeAiWarmup((m) => {
        const msg = String(m || '下载中…');
        const pct = pctFromProgressMessage(msg);
        setChromeAiProgress({
          phase: 'downloading',
          pct: pct == null ? undefined : pct,
          message: msg,
        }).catch(() => {});
        toast(msg);
      });
    } catch (e) {
      const em = String((e && e.message) || e);
      if (em === 'chrome_ai_need_gesture') {
        await setChromeAiProgress({
          phase: 'need_gesture',
          pct: 0,
          message: '请在过目侧栏再点一次「检测并启用」以开始下载',
        });
        note('请再点一次「检测并启用」以开始下载 Gemini', 'err');
        return { ok: false, needGesture: true };
      }
      await setChromeAiProgress({ phase: 'error', pct: 0, message: em });
      throw e;
    }
  }
  await chrome.storage.local.set({
    lookon_chrome_ai_device: {
      ok: true,
      at: Date.now(),
      prompt: avail.prompt,
      summarizer: avail.summarizer,
    },
  });
  await send('set_ready', { providerId: 'chrome_ai', ready: true });
  await setChromeAiProgress({
    phase: 'ready',
    pct: 100,
    message: 'Gemini 已就绪，可直接使用',
  });
  hideAllAuthUi();
  if (modelPop) modelPop.hidden = true;
  toast(avail.needsDownload ? 'Gemini 已启用（模型已就绪）' : 'Gemini 已启用');
  // 短暂展示完成后清进度，避免门户一直挂着
  setTimeout(() => clearChromeAiProgress().catch(() => {}), 4000);
  return { ok: true };
}

let chromeAiEnableInflight = null;

async function maybeFulfillChromeAiPending() {
  if (chromeAiEnableInflight) return chromeAiEnableInflight;
  chromeAiEnableInflight = (async () => {
    try {
      const data = await chrome.storage.local.get('lookon_pending_chrome_ai');
      const pending = data.lookon_pending_chrome_ai;
      if (!pending || typeof pending !== 'object') return;
      await chrome.storage.local.remove('lookon_pending_chrome_ai');
      const model = String(pending.model || 'nano-auto');
      await send('set_provider', { providerId: 'chrome_ai', model });
      await paintStatus();
      const out = await enableChromeAiWithProgress();
      if (out && out.needGesture && modelPop) modelPop.hidden = false;
      await paintStatus();
    } catch {
      /* ignore */
    }
  })().finally(() => {
    chromeAiEnableInflight = null;
  });
  return chromeAiEnableInflight;
}

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.lookon_pending_chrome_ai) return;
    if (changes.lookon_pending_chrome_ai.newValue) {
      maybeFulfillChromeAiPending().catch(() => {});
    }
  });
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'chrome_ai_enable_now') {
      maybeFulfillChromeAiPending().catch(() => {});
    }
  });
} catch {
  /* ignore */
}

async function maybePromptSilentSheet() {
  let st = null;
  try {
    st = await send('silent_read_status');
  } catch {
    st = null;
  }
  const pendingUrl = (st && st.pendingUrl) || '';
  if (!pendingUrl) return;
  if (st && st.granted) {
    try {
      await chrome.storage.local.remove('lookon_prompt_silent');
    } catch {
      /* ignore */
    }
    return;
  }
  paintSilentSheetCopy(st);
  if (sheetSilent) openSheet(sheetSilent);
}

const LANG_FLAGS = {
  zh: '简',
  'zh-TW': '繁',
  en: '🇺🇸',
  ja: '🇯🇵',
  ko: '🇰🇷',
  es: '🇪🇸',
  ru: '🇷🇺',
};

function paintLangPrefs() {
  const host = document.getElementById('uiLangFlags');
  if (!host) return;
  const cur = getUiLang();
  const mark = String(UI_LANGS.length) + ':' + cur;
  if (host.dataset.painted === mark) return;
  host.innerHTML = '';
  UI_LANGS.forEach((L) => {
    const glyph = LANG_FLAGS[L.id] || L.native.slice(0, 2);
    const isGlyph = L.id === 'zh' || L.id === 'zh-TW';
    const b = document.createElement('button');
    b.type = 'button';
    b.className =
      'lang-flag' +
      (isGlyph ? ' is-glyph' : '') +
      (L.id === cur ? ' is-on' : '');
    b.dataset.lang = L.id;
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(L.id === cur));
    b.title = L.native;
    b.setAttribute('aria-label', L.native);
    b.textContent = glyph;
    b.addEventListener('click', async () => {
      if (L.id === getUiLang()) return;
      await refreshUiLang(L.id);
      paintTtsVoiceSelect();
      toast(`${t('langHint')}: ${L.native}`);
    });
    host.appendChild(b);
  });
  host.dataset.painted = mark;
}

function playAutoQuoteDemoOnce() {
  const demo = document.getElementById('autoQuoteDemo');
  if (!demo) return;
  demo.setAttribute('aria-hidden', 'false');
  demo.classList.remove('is-replay', 'is-play');
  void demo.offsetWidth;
  demo.classList.add('is-play');
  setTimeout(() => {
    demo.classList.remove('is-play');
    demo.classList.add('is-replay');
  }, 3800);
}

function syncNewPageDemoMode() {
  const demo = document.getElementById('newPageDemo');
  if (!demo) return;
  const mode = newPageActionPref === 'auto' ? 'auto' : 'tip';
  demo.classList.toggle('is-mode-tip', mode === 'tip');
  demo.classList.toggle('is-mode-auto', mode === 'auto');
}

function playNewPageDemoOnce() {
  const demo = document.getElementById('newPageDemo');
  if (!demo) return;
  syncNewPageDemoMode();
  demo.setAttribute('aria-hidden', 'false');
  demo.classList.remove('is-replay', 'is-play');
  void demo.offsetWidth;
  demo.classList.add('is-play');
  setTimeout(() => {
    demo.classList.remove('is-play');
    demo.classList.add('is-replay');
  }, 4000);
}

function openPrefsSheet() {
  const row = document.getElementById('sendKeyPrefs');
  row.querySelectorAll('label').forEach((lab) => {
    const v = lab.getAttribute('data-key');
    const on = v === sendShortcut;
    lab.classList.toggle('is-on', on);
    const input = lab.querySelector('input');
    if (input) input.checked = on;
  });
  paintLangPrefs();
  paintSilentReadPref();
  paintFollowPrefs();
  paintChatPrefs();
  paintTplList();
  setPrefsPage(prefsPage || 'chat');
  openSheet(sheetPrefs);
}

async function refreshUiLang(lang) {
  await saveUiLang(lang);
  applyUiLang();
  if (typeof paintUpdateDot === 'function') paintUpdateDot();
  // 内置模板标签随语言刷新（保留用户覆盖）
  try {
    const data = await chrome.storage.local.get([
      'lookon_templates',
    ]);
    rebuildTemplates(data.lookon_templates);
  } catch {
    rebuildTemplates([]);
  }
  paintChips();
  paintTplList();
  paintLangPrefs();
  paintSilentReadPref();
  paintBoostMaster();
  paintPortalIntegration();
  paintLogDayFilter();
  paintFollowPrefs();
  paintCatalogPrefs();
  catalogDemoCtrl.bump();
  refreshCmdShortcuts().catch(() => {});
  paintHistoryList().catch(() => {});
  paintStatus().catch(() => {});
  if (mpName && (!mpName.textContent || mpName.textContent === '通道' || mpName.textContent === 'Channel')) {
    mpName.textContent = t('lane');
  }
}

/** @type {string | null} */
let tplDragId = null;
/** @type {string | null} */
let tplTagDragId = null;

function normalizeTplTags(raw) {
  const out = [];
  const seen = new Set();
  (Array.isArray(raw) ? raw : []).forEach((x) => {
    if (!x || typeof x !== 'object') return;
    const id = String(x.id || '').trim();
    const label = String(x.label || '').trim().slice(0, 24);
    if (!id || !label) return;
    if (id === TPL_TAG_BUILTIN || id === TPL_TAG_MINE) return;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, label });
  });
  return out;
}

function effectiveTplTagId(tpl) {
  if (!tpl) return TPL_TAG_MINE;
  if (tpl.builtin) return TPL_TAG_BUILTIN;
  const id = String(tpl.tagId || '').trim();
  if (id && tplTags.some((x) => x.id === id)) return id;
  return TPL_TAG_MINE;
}

function tplTagOptions() {
  return [
    { id: TPL_TAG_BUILTIN, label: t('builtin'), virtual: true },
    { id: TPL_TAG_MINE, label: t('tplTagMine'), virtual: true },
    ...tplTags.map((x) => ({ ...x, virtual: false })),
  ];
}

async function saveTplTags() {
  tplTags = normalizeTplTags(tplTags);
  await chrome.storage.local.set({ [TPL_TAGS_KEY]: tplTags });
  paintTplTagBar();
  paintTplList();
}

function paintTplTagBar() {
  const bar = document.getElementById('tplTagBar');
  if (!bar) return;
  bar.innerHTML = '';
  const opts = tplTagOptions();
  if (!opts.some((x) => x.id === tplTagFilter)) tplTagFilter = TPL_TAG_BUILTIN;
  opts.forEach((tag) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tpl-tag-chip' + (tag.id === tplTagFilter ? ' is-on' : '');
    btn.textContent = tag.label;
    btn.dataset.tagId = tag.id;
    btn.draggable = !tag.virtual;
    btn.addEventListener('click', () => {
      tplTagFilter = tag.id;
      paintTplTagBar();
      paintTplList();
    });
    if (!tag.virtual) {
      btn.title = t('tplTagDragHint');
      btn.addEventListener('dragstart', (e) => {
        tplTagDragId = tag.id;
        try {
          e.dataTransfer.setData('text/plain', tag.id);
          e.dataTransfer.effectAllowed = 'move';
        } catch {
          /* ignore */
        }
        btn.classList.add('is-dragging');
      });
      btn.addEventListener('dragend', () => {
        tplTagDragId = null;
        btn.classList.remove('is-dragging');
        bar.querySelectorAll('.is-drop').forEach((el) => el.classList.remove('is-drop'));
      });
      btn.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!btn.classList.contains('is-dragging')) btn.classList.add('is-drop');
      });
      btn.addEventListener('dragleave', () => btn.classList.remove('is-drop'));
      btn.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.remove('is-drop');
        const from = tplTagDragId || '';
        if (!from || from === tag.id) return;
        const fromI = tplTags.findIndex((x) => x.id === from);
        const toI = tplTags.findIndex((x) => x.id === tag.id);
        if (fromI < 0 || toI < 0) return;
        const [moved] = tplTags.splice(fromI, 1);
        tplTags.splice(toI, 0, moved);
        await saveTplTags();
      });
    }
    bar.appendChild(btn);
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'tpl-tag-chip is-add';
  add.textContent = t('tplTagAdd');
  add.title = t('tplTagAdd');
  add.addEventListener('click', async () => {
    const label = String(window.prompt(t('tplTagAddPrompt'), '') || '')
      .trim()
      .slice(0, 24);
    if (!label) return;
    const id = `tag_${Date.now()}`;
    tplTags.push({ id, label });
    tplTagFilter = id;
    await saveTplTags();
  });
  bar.appendChild(add);
}

function paintTplList() {
  paintTplTagBar();
  const list = document.getElementById('tplList');
  if (!list) return;
  list.innerHTML = '';
  const pinMap = new Map(tplLayout.map((x) => [x.id, !!x.pinned]));
  orderedTemplates()
    .filter((tpl) => effectiveTplTagId(tpl) === tplTagFilter)
    .forEach((tpl) => {
    const pinned = pinMap.get(tpl.id) === true;
    const isDef = tpl.id === autoTemplateId;
    const row = document.createElement('div');
    row.className =
      'tpl-row' + (isDef ? ' is-on' : '') + (pinned ? '' : ' is-off');
    row.draggable = true;
    row.dataset.id = tpl.id;
    row.title = t('tplDragHint');

    const main = document.createElement('div');
    main.className = 'tpl-row-main';

    const grip = document.createElement('span');
    grip.className = 'grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.textContent = '⠿';

    const raw = String(tpl.prompt || '').replace(/\s+/g, ' ').trim();
    const hideHint = tpl.builtin || /^__[a-z0-9_]+__$/i.test(raw);
    const preview = hideHint ? '' : raw.slice(0, 72);
    const meta = document.createElement('div');
    meta.className = 'meta';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = tpl.label;
    meta.appendChild(name);
    if (isDef) {
      const tags = document.createElement('div');
      tags.className = 'tpl-tags';
      const d = document.createElement('span');
      d.className = 'tpl-tag is-def';
      d.textContent = t('isDefault');
      tags.appendChild(d);
      meta.appendChild(tags);
    }
    if (preview) {
      const hint = document.createElement('span');
      hint.className = 'hint';
      hint.textContent = preview + (raw.length > 72 ? '…' : '');
      meta.appendChild(hint);
    }
    const chev = document.createElement('span');
    chev.className = 'tpl-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '▸';
    main.appendChild(grip);
    main.appendChild(meta);
    main.appendChild(chev);

    const acts = document.createElement('div');
    acts.className = 'acts';
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'ghost pin' + (pinned ? ' is-on' : '');
    pin.textContent = pinned ? t('tplPinOn') : t('tplPinOff');
    pin.title = t('tplPinTitle');
    pin.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await toggleTplPin(tpl.id);
    });
    const def = document.createElement('button');
    def.type = 'button';
    def.className = 'ghost';
    def.textContent = isDef ? t('isDefault') : t('setDefault');
    def.disabled = isDef;
    def.title = t('setDefault');
    def.addEventListener('click', async (e) => {
      e.stopPropagation();
      await setDefaultTemplate(tpl.id);
      paintTplList();
    });
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'ghost';
    edit.textContent = t('edit');
    edit.title = t('edit');
    edit.addEventListener('click', (e) => {
      e.stopPropagation();
      openTplEditor(tpl.id);
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'ghost';
    del.textContent = t('del');
    del.title = t('del');
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      removeTemplate(tpl.id);
    });
    acts.appendChild(pin);
    acts.appendChild(def);
    acts.appendChild(edit);
    acts.appendChild(del);

    row.appendChild(main);
    row.appendChild(acts);

    main.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('button')) return;
      const open = row.classList.toggle('is-open');
      chev.textContent = open ? '▾' : '▸';
    });

    row.addEventListener('dragstart', (e) => {
      if (e.target && e.target.closest && e.target.closest('button')) {
        e.preventDefault();
        return;
      }
      tplDragId = tpl.id;
      try {
        e.dataTransfer.setData('text/plain', tpl.id);
        e.dataTransfer.effectAllowed = 'move';
      } catch {
        /* ignore */
      }
      row.classList.add('is-dragging');
    });
    row.addEventListener('dragend', () => {
      tplDragId = null;
      row.classList.remove('is-dragging');
      list.querySelectorAll('.is-drop').forEach((el) => el.classList.remove('is-drop'));
    });
    row.addEventListener('dragover', (e) => {
      e.preventDefault();
      try {
        e.dataTransfer.dropEffect = 'move';
      } catch {
        /* ignore */
      }
      if (!row.classList.contains('is-dragging')) row.classList.add('is-drop');
    });
    row.addEventListener('dragleave', () => row.classList.remove('is-drop'));
    row.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      row.classList.remove('is-drop');
      const from = tplDragId || '';
      if (!from || from === tpl.id) return;
      await moveTplLayoutItem(from, tpl.id);
    });

    list.appendChild(row);
  });
}

async function toggleTplPin(id) {
  const cur = tplLayout.find((x) => x.id === id);
  const want = !(cur && cur.pinned);
  let next = tplLayout.map((x) =>
    x.id === id ? { id: x.id, pinned: want } : { id: x.id, pinned: !!x.pinned }
  );
  if (want) {
    const pinnedIds = next.filter((x) => x.pinned).map((x) => x.id);
    if (pinnedIds.length > TPL_SIDEBAR_MAX) {
      // Keep newly pinned; demote oldest other pins
      let extra = pinnedIds.length - TPL_SIDEBAR_MAX;
      next = next.map((x) => {
        if (!x.pinned || x.id === id || extra <= 0) return x;
        extra -= 1;
        return { id: x.id, pinned: false };
      });
      toast(t('tplPinFull'));
    }
  }
  tplLayout = next;
  await saveTplLayout();
}

async function moveTplLayoutItem(fromId, beforeId) {
  const next = tplLayout.slice();
  const from = next.findIndex((x) => x.id === fromId);
  if (from < 0) return;
  const [item] = next.splice(from, 1);
  let to = next.findIndex((x) => x.id === beforeId);
  if (to < 0) next.push(item);
  else next.splice(to, 0, item);
  tplLayout = next;
  await saveTplLayout();
}

function fillHiddenSelects(s) {
  const list = s.providers || [];
  providerEl.innerHTML = list
    .map(
      (p) =>
        `<option value="${p.id}"${p.id === s.providerId ? ' selected' : ''}>${p.label}</option>`
    )
    .join('');
  const active = list.find((p) => p.id === s.providerId) || list[0];
  const models = (active && active.models) || [];
  const cur = s.model || (active && active.defaultModel);
  modelEl.innerHTML = models
    .map(
      (m) =>
        `<option value="${m.id}"${m.id === cur || (!cur && m.id === active.defaultModel) ? ' selected' : ''}>${m.label}</option>`
    )
    .join('');
}

function paintModelPick(s) {
  const list = s.providers || [];
  const active = list.find((p) => p.id === s.providerId) || list[0];
  const models = (active && active.models) || [];
  const cur = s.model || (active && active.defaultModel);
  const m = models.find((x) => x.id === cur) || models[0];
  const lane = shortLabel(active);
  // 卡片只显示短名：有模型优先模型，否则通道
  const modelLabel =
    m && (m.id === 'kilo-auto/free' ? t('modelFree') : m.label || m.id);
  const short = modelLabel || lane;
  const full = modelLabel ? `${lane} · ${modelLabel}` : lane;
  if (mpIco) mpIco.innerHTML = active ? providerIconSvg(active.id) : '';
  if (mpName) mpName.textContent = short;
  if (btnModelPick) {
    btnModelPick.title = active
      ? active.ready
        ? full
        : `${lane}${t('statusOff')}`
      : t('pickModel');
  }
}

function paintLanePop(s, opts) {
  s = s || {};
  opts = opts || {};
  const guideKilo = !!opts.guideKilo;
  const list = Array.isArray(s.providers) ? s.providers : [];
  const active = list.find((p) => p.id === s.providerId) || list[0];
  const cur = s.model || (active && active.defaultModel);
  if (!providerListEl) return;
  providerListEl.innerHTML = '';
  if (modelListEl) {
    modelListEl.innerHTML = '';
    modelListEl.hidden = true;
  }
  if (!list.length) {
    const tip = document.createElement('p');
    tip.className = 'sheet-note';
    tip.textContent = s.ok === false || s.error
      ? `通道列表加载失败：${s.error || 'unknown'}（关闭侧栏再开，或到 chrome://extensions 重新加载过目）`
      : '正在加载通道…若一直空白，请到 chrome://extensions 重新加载过目';
    providerListEl.appendChild(tip);
  }
  if (guideKilo && list.length) {
    const tip = document.createElement('p');
    tip.className = 'sheet-note';
    tip.style.marginBottom = '8px';
    tip.innerHTML = '推荐先点 <strong>Kilo 公共</strong>，再点下方「一键启用」。';
    providerListEl.appendChild(tip);
  }
  list.forEach((p) => {
    const on = p.id === (active && active.id);
    const b = document.createElement('button');
    b.type = 'button';
    b.className =
      'check-item' +
      (on ? ' is-on' : '') +
      (guideKilo && p.id === 'kilo' ? ' is-guide' : '');
    const status = p.ready
      ? t('statusReady')
      : p.unsupported || p.deviceUnsupported
        ? t('statusUnsupported')
        : t('statusOff');
    b.innerHTML = `<span class="dot"></span><span class="meta"><span class="name">${providerIconSvg(
      p.id
    )}<span>${shortLabel(p)}${status}</span></span></span>`;
    b.addEventListener('click', async () => {
      if (p.id === 'kimi_web' && !p.ready) {
        toast(t('kimiSyncOpening'));
        note(t('kimiConnecting'), 'sys');
      }
      const nextModel =
        on && cur
          ? cur
          : (p.models && p.models[0] && p.models[0].id) || p.defaultModel;
      await send('set_provider', { providerId: p.id, model: nextModel });
      await paintStatus();
      if (!p.ready) btnConnect.click();
    });
    providerListEl.appendChild(b);

    // nest models under the selected channel for quick pick
    if (on) {
      const models = p.models || [];
      if (!models.length) {
        const tip = document.createElement('p');
        tip.className = 'sheet-note';
        tip.style.marginLeft = '18px';
        tip.textContent = p.ready
          ? s.wbModelsError
            ? `模型同步失败：${s.wbModelsError}（再点「同步模型」）`
            : '暂无模型，请点「同步模型」'
          : s.wbPending
            ? '正在等待网页登录完成…'
            : '请先开通，登录成功后会自动同步模型';
        providerListEl.appendChild(tip);
      } else if (!p.ready) {
        const tip = document.createElement('p');
        tip.className = 'sheet-note';
        tip.style.marginLeft = '18px';
        tip.textContent =
          p.id === 'chrome_ai'
            ? p.unsupported || p.deviceUnsupported
              ? '此 Chrome/设备不支持 Gemini 本机。请升级桌面版 Chrome，或改用 Kilo / 波利公共；也可再点「检测并启用」重试。'
              : '点下方「检测并启用」，或从过目选 Gemini 打开专用开通页。老版本/设备不支持会标明。'
            : '通道未开通，开通后再选模型';
        providerListEl.appendChild(tip);
      } else {
        models.forEach((m) => {
          const mb = document.createElement('button');
          mb.type = 'button';
          mb.className = 'check-item is-model' + (m.id === cur ? ' is-on' : '');
          const mLabel = m.id === 'kilo-auto/free' ? t('modelFree') : m.label || m.id;
          mb.innerHTML = `<span class="dot"></span><span class="meta"><span class="name">${mLabel}</span></span>`;
          mb.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            await send('set_provider', { providerId: p.id, model: m.id });
            modelPop.hidden = true;
            await paintStatus();
            toast(t('switchedModel'));
          });
          providerListEl.appendChild(mb);
        });
      }
    }
  });

  if (active) {
    btnConnect.textContent =
      active.ready && active.id === 'workbuddy'
        ? t('syncModels')
        : active.ready
          ? t('reconnect')
          : s.wbPending && active.id === 'workbuddy'
            ? t('waitLogin')
            : t('oneTap');
    btnConnect.classList.toggle('primary', !active.ready);
    btnConnect.classList.toggle('ghost', !!active.ready);
  }
  paintModelPick(s);
}

function paintCheckLists(s) {
  paintLanePop(s);
}

async function refreshPageCtxMeta() {
  try {
    const page = await send('active_page_meta');
    if (page && page.ok) {
      paintPageHead(page.title, page.url, '', page.favIconUrl);
      return page;
    }
    paintPageHead('', '', t('pageSwitchHint'));
  } catch {
    paintPageHead('', '', t('pageSwitchHint'));
  }
  return null;
}

async function refreshPageCtx() {
  try {
    const page = await send('active_page');
    if (page && page.ok) {
      paintPageHead(page.title, page.url, '', page.favIconUrl);
      return page;
    }
    paintPageHead('', '', t('pageSwitchHint'));
  } catch {
    paintPageHead('', '', t('pageSwitchHint'));
  }
  return null;
}

async function paintStatus() {
  let s;
  try {
    s = await Promise.race([
      send('status'),
      new Promise((resolve) =>
        setTimeout(() => resolve({ ok: false, error: 'status_timeout', providers: [] }), 4000)
      ),
    ]);
  } catch (e) {
    s = { ok: false, error: String((e && e.message) || e || 'status_failed'), providers: [] };
  }
  if (!s || typeof s !== 'object') {
    s = { ok: false, error: 'no_response', providers: [] };
  }
  if (!Array.isArray(s.providers)) s.providers = [];
  lastStatus = s;
  portalIntegration = !!s.portalIntegration;
  paintPortalIntegration();
  // 更新提示属于附加能力；缺失或旧缓存脚本不能阻断通道列表加载。
  if (typeof applyUpdatePending === 'function') applyUpdatePending(s.updatePending);
  try {
    fillHiddenSelects(s);
    paintCheckLists(s);
  } catch (e) {
    note('通道列表绘制失败：' + String((e && e.message) || e), 'err');
  }
  if (guideEl) guideEl.hidden = true;
  // 恢复 / 续跑 WorkBuddy 轮询（关面板后仍继续）
  if (s.wbPending && s.wbPending.pendingId) {
    if (wbPendingId !== s.wbPending.pendingId || !wbPollTimer) {
      wbPendingId = s.wbPending.pendingId;
      if (s.wbPending.authUrl) pendingAuthUrl = s.wbPending.authUrl;
      pollWorkbuddy(wbPendingId);
    }
  }

  // 登录成功页由 showAuthSuccess 自行展示，勿在此强制关掉
  if (authOkHost && authOkHost.classList.contains('is-on')) return s;
  const active = (s.providers || []).find((p) => p.id === s.providerId);
  if (active && active.ready) {
    if (active.id === 'raccoon') hideQr();
    if (active.id === 'opencode_zen') hideZen();
    if (active.id === 'workbuddy') {
      hideWb();
      if (wbPollTimer) {
        clearTimeout(wbPollTimer);
        wbPollTimer = 0;
      }
      wbPendingId = '';
    }
  }
  return s;
}

function pollRaccoon(pendingId) {
  if (!pendingId || pendingId !== raccoonPendingId) return;
  send('raccoon_poll', { pendingId }).then(async (res) => {
    if (pendingId !== raccoonPendingId) return;
    const st = res && res.status;
    if (st === 'ok') {
      await paintStatus();
      showAuthSuccess(t('authScanOk'), t('authRaccoonReady'));
      return;
    }
    if (st === 'fail' || st === 'expired') {
      hideAllAuthUi();
      note(st === 'expired' ? t('authQrExpired') : t('authQrFailNote'), 'err');
      await paintStatus();
      return;
    }
    raccoonPollTimer = setTimeout(() => pollRaccoon(pendingId), 1600);
  });
}

function pollZen(pendingId) {
  if (!pendingId || pendingId !== zenPendingId) return;
  send('zen_poll', { pendingId }).then(async (res) => {
    if (pendingId !== zenPendingId) return;
    const st = res && res.status;
    if (st === 'ok') {
      await paintStatus();
      showAuthSuccess(t('authZenOk'), t('authZenReady'));
      return;
    }
    if (st === 'fail' || st === 'expired') {
      hideAllAuthUi();
      note(t('authZenFail'), 'err');
      await paintStatus();
      return;
    }
    zenPollTimer = setTimeout(() => pollZen(pendingId), 1800);
  });
}

function pollWorkbuddy(pendingId) {
  if (!pendingId || pendingId !== wbPendingId) return;
  send('workbuddy_poll', { pendingId }).then(async (res) => {
    if (pendingId !== wbPendingId) return;
    const st = res && res.status;
    if (st === 'ok') {
      await paintStatus();
      showAuthSuccess(t('authWbOk'), t('authWbReady'));
      return;
    }
    if (st === 'fail' || st === 'expired') {
      hideAllAuthUi();
      note(t('authWbFail'), 'err');
      await paintStatus();
      return;
    }
    wbPollTimer = setTimeout(() => pollWorkbuddy(pendingId), 1800);
  });
}

function startThinkBubble(auto) {
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap is-assistant';
  const when = Date.now();
  wrap.dataset.at = String(when);
  wrap.dataset.day = dayKeyFromTs(when);
  const bubble = document.createElement('div');
  bubble.className = 'msg is-thinking';
  let secs = 0;
  bubble.textContent = auto ? t('thinkingAuto') : t('thinking');
  wrap.appendChild(bubble);
  logEl.appendChild(wrap);
  ensureLogDateHeaders();
  scrollLogToEnd();
  paintLogNav();
  streamBubble = { wrap, bubble, gotText: false };
  if (thinkTimer) clearInterval(thinkTimer);
  thinkTimer = setInterval(() => {
    if (!streamBubble || streamBubble.gotText) return;
    secs += 1;
    streamBubble.bubble.textContent = auto
      ? t('thinkingAutoTick', { n: secs })
      : t('thinkingTick', { n: secs });
  }, 1000);
  return streamBubble;
}

function clearStreamIdleWatch() {
  if (streamIdleWatch) {
    clearTimeout(streamIdleWatch);
    streamIdleWatch = 0;
  }
}

function armStreamIdleWatch() {
  clearStreamIdleWatch();
  if (!streamBubble || !streamBubble.gotText) return;
  // SW / 网关挂死后 Promise 可能永不回；UI 侧兜底收束半截答案
  streamIdleWatch = setTimeout(() => {
    streamIdleWatch = 0;
    if (!streamBubble || !streamBubble.gotText) return;
    const raw = String(streamBubble.bubble.getAttribute('data-raw') || '').trim();
    if (raw.length < 40) return;
    finishStreamBubble(raw);
    note(t('streamStalled'), 'sys');
    paintFollowups(lastUserQuestion || '', { truncated: true, partial: raw });
    askGen += 1;
    setBusy(false);
  }, 20000);
}

function applyStreamText(text) {
  if (!streamBubble) return;
  const t = String(text || '');
  if (!t) return;
  streamBubble.gotText = true;
  streamBubble.bubble.classList.remove('is-thinking');
  streamBubble.bubble.classList.add('is-streaming');
  fillMsgBubble(streamBubble.bubble, t, 'assistant', true);
  armStreamIdleWatch();
  scrollLogToEnd();
}

const HISTORY_KEY = 'lookon_chat_history';
const HISTORY_MAX = 40;

async function pushChatHistory(answer) {
  try {
    const q = lastUserQuestion || '';
    const entry = {
      id: `h_${Date.now()}`,
      at: Date.now(),
      title: (pageSnap && pageSnap.title) || '',
      url: (pageSnap && pageSnap.url) || '',
      question: qLabel(q) || q || t('interpret'),
      answer: String(answer || '').slice(0, 4000),
    };
    const data = await chrome.storage.local.get(HISTORY_KEY);
    const list = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
    list.unshift(entry);
    await chrome.storage.local.set({ [HISTORY_KEY]: list.slice(0, HISTORY_MAX) });
  } catch {
    /* ignore */
  }
}

async function loadChatHistory() {
  try {
    const data = await chrome.storage.local.get(HISTORY_KEY);
    return Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
  } catch {
    return [];
  }
}

/** ponytail: 粗估每篇省 ~4 分钟精读；升级可按正文长度加权。 */
function historySavedMinutes(n) {
  return Math.max(0, Math.round(Number(n) || 0) * 4);
}

function formatHistoryEntryTxt(h) {
  const when = h.at ? new Date(h.at).toLocaleString() : '';
  return [
    `标题：${h.title || '（无标题）'}`,
    `链接：${h.url || ''}`,
    `时间：${when}`,
    `提问：${h.question || '解读'}`,
    '',
    String(h.answer || ''),
    '',
  ].join('\n');
}

function formatHistoryEntryMd(h) {
  const when = h.at ? new Date(h.at).toLocaleString() : '';
  return [
    `# ${h.title || h.question || '解读'}`,
    '',
    `- 链接：${h.url || ''}`,
    `- 时间：${when}`,
    `- 提问：${h.question || '解读'}`,
    '',
    String(h.answer || ''),
    '',
  ].join('\n');
}

function exportHistoryEntry(h, kind) {
  const safe = String(h.question || h.title || 'lookon')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .slice(0, 40);
  if (kind === 'md') {
    downloadText(`${safe || 'lookon'}.md`, formatHistoryEntryMd(h));
    toast(t('exportedMd'));
  } else {
    downloadText(`${safe || 'lookon'}.txt`, formatHistoryEntryTxt(h));
    toast(t('exportedTxt'));
  }
}

async function exportAllHistory(kind) {
  const list = await loadChatHistory();
  if (!list.length) {
    toast(t('histEmptyExport'));
    return;
  }
  if (kind === 'md') {
    const body = list.map(formatHistoryEntryMd).join('\n---\n\n');
    downloadText('lookon-history.md', `# ${t('histFileTitle')}\n\n${body}`);
    toast(t('exportedAllMd'));
  } else {
    const body = list.map(formatHistoryEntryTxt).join('\n----------\n\n');
    downloadText('lookon-history.txt', `${t('histFileTitle')}\n\n${body}`);
    toast(t('exportedAllTxt'));
  }
}

function openHistorySheet() {
  paintHistoryList();
  if (sheetHistory) openSheet(sheetHistory);
}

/** @type {Array<object>} */
let historyCache = [];
let historyQuery = '';
/** @type {string} '' = all */
let historyDayFilterKey = '';

function historyMatches(h, q) {
  if (!q) return true;
  const hay = [h.title, h.answer, h.question, h.url, hostFromUrl(h.url)]
    .map((s) => String(s || '').toLowerCase())
    .join('\n');
  return hay.includes(q);
}

function paintHistoryDayFilter() {
  const host = document.getElementById('historyDayFilter');
  if (!host) return;
  const keys = [];
  const seen = new Set();
  historyCache.forEach((h) => {
    const key = dayKeyFromTs(h && h.at);
    if (seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  });
  keys.sort();
  if (!keys.length) {
    host.hidden = true;
    host.innerHTML = '';
    historyDayFilterKey = '';
    return;
  }
  if (historyDayFilterKey && !seen.has(historyDayFilterKey)) historyDayFilterKey = '';
  host.hidden = false;
  host.innerHTML = '';
  const all = document.createElement('button');
  all.type = 'button';
  all.className = 'log-day-chip' + (!historyDayFilterKey ? ' is-on' : '');
  all.textContent = t('dayAll');
  all.addEventListener('click', () => {
    historyDayFilterKey = '';
    renderHistoryList();
  });
  host.appendChild(all);
  keys.forEach((key) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'log-day-chip' + (historyDayFilterKey === key ? ' is-on' : '');
    b.textContent = dayLabelFromKey(key);
    b.addEventListener('click', () => {
      historyDayFilterKey = key;
      renderHistoryList();
    });
    host.appendChild(b);
  });
}

function appendHistoryItem(host, h, open) {
  const item = document.createElement('details');
  item.className = 'hist-item';
  if (open) item.open = true;
  const when = h.at ? new Date(h.at).toLocaleString() : '';
  const answer = String(h.answer || '');
  const preview = answer.replace(/\s+/g, ' ').slice(0, 160);
  const sum = document.createElement('summary');
  // Title = page title (never user question); body preview = AI answer only.
  const title = String(h.title || '').trim() || t('interpret');
  sum.innerHTML = `<span class="hist-sum-main"><span class="hist-sum-title">${
    title
  }</span><span class="hist-sum-meta">${when}${h.url ? ' · ' + hostFromUrl(h.url) : ''}</span></span>`;
  item.appendChild(sum);
  const body = document.createElement('div');
  body.className = 'hist-item-body';
  const prev = document.createElement('p');
  prev.className = 'hist-preview';
  prev.textContent = preview + (answer.length > 160 ? '…' : '');
  body.appendChild(prev);
  const acts = document.createElement('div');
  acts.className = 'acts';
  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'ghost';
  openBtn.textContent = t('view');
  openBtn.addEventListener('click', (e) => {
    e.preventDefault();
    if (sheetHistory) closeSheet(sheetHistory);
    addChat(h.question || t('interpret'), 'user');
    addChat(h.answer || '', 'assistant');
    if (h.title || h.url) paintPageHead(h.title, h.url);
    toast(t('histLoaded'));
  });
  const expTxt = document.createElement('button');
  expTxt.type = 'button';
  expTxt.className = 'ghost';
  expTxt.textContent = 'TXT';
  expTxt.title = t('exportTxt');
  expTxt.addEventListener('click', (e) => {
    e.preventDefault();
    exportHistoryEntry(h, 'txt');
  });
  const expMd = document.createElement('button');
  expMd.type = 'button';
  expMd.className = 'ghost';
  expMd.textContent = 'MD';
  expMd.title = t('exportMd');
  expMd.addEventListener('click', (e) => {
    e.preventDefault();
    exportHistoryEntry(h, 'md');
  });
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'ghost';
  del.textContent = t('del');
  del.addEventListener('click', async (e) => {
    e.preventDefault();
    const data = await chrome.storage.local.get(HISTORY_KEY);
    const next = (Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : []).filter(
      (x) => x && x.id !== h.id
    );
    await chrome.storage.local.set({ [HISTORY_KEY]: next });
    paintHistoryList();
  });
  acts.appendChild(openBtn);
  acts.appendChild(expTxt);
  acts.appendChild(expMd);
  acts.appendChild(del);
  body.appendChild(acts);
  item.appendChild(body);
  host.appendChild(item);
}

function renderHistoryList() {
  const listEl = document.getElementById('historyList');
  const statsEl = document.getElementById('historyStats');
  if (!listEl) return;
  listEl.innerHTML = '';
  const n = historyCache.length;
  const mins = historySavedMinutes(n);
  if (statsEl) {
    statsEl.innerHTML = t('histStats', { n, mins });
  }
  paintHistoryDayFilter();
  if (!historyCache.length) {
    listEl.innerHTML = `<p class="sheet-note">${t('histEmpty')}</p>`;
    return;
  }
  const q = String(historyQuery || '').trim().toLowerCase();
  let filtered = q ? historyCache.filter((h) => historyMatches(h, q)) : historyCache.slice();
  if (historyDayFilterKey) {
    filtered = filtered.filter((h) => dayKeyFromTs(h && h.at) === historyDayFilterKey);
  }
  if (!filtered.length) {
    listEl.innerHTML = `<p class="sheet-note">${t('histSearchEmpty')}</p>`;
    return;
  }
  filtered.forEach((h, i) => appendHistoryItem(listEl, h, !q && !historyDayFilterKey && i === 0));
}

async function paintHistoryList() {
  historyCache = await loadChatHistory();
  renderHistoryList();
}

function bindHistorySearch() {
  const input = document.getElementById('historySearch');
  if (!input) return;
  input.addEventListener('input', () => {
    historyQuery = String(input.value || '');
    renderHistoryList();
  });
}

function finishStreamBubble(finalText) {
  clearStreamIdleWatch();
  if (thinkTimer) {
    clearInterval(thinkTimer);
    thinkTimer = 0;
  }
  const empty = t('emptyReply');
  const text = String(finalText || '').trim() || empty;
  if (streamBubble) {
    streamBubble.bubble.classList.remove('is-thinking', 'is-streaming');
    fillMsgBubble(streamBubble.bubble, text, 'assistant', false);
    bindMsgActions(streamBubble.wrap, 'assistant', text);
    streamBubble = null;
  } else {
    addChat(text, 'assistant');
  }
  activeStreamToken = '';
  paintLogNav();
  pushChatHistory(text).then(() => paintHistoryList()).catch(() => {});
  persistLiveSession().catch(() => {});
  if (ttsAutoOn && text && text !== empty) {
    try {
      const wraps = logEl.querySelectorAll('.msg-wrap.is-assistant');
      const last = wraps.length ? wraps[wraps.length - 1] : null;
      const speakBtn =
        last && last.querySelector
          ? last.querySelector('[data-act="speak"], [data-act="pauseSpeak"]')
          : null;
      speakText(text, speakBtn, last);
    } catch {
      /* ignore */
    }
  }
}

function dropStreamBubble() {
  clearStreamIdleWatch();
  if (thinkTimer) {
    clearInterval(thinkTimer);
    thinkTimer = 0;
  }
  if (streamBubble) {
    try {
      streamBubble.wrap.remove();
    } catch {
      /* ignore */
    }
    streamBubble = null;
  }
  activeStreamToken = '';
  paintLogNav();
}

try {
  if (chrome.runtime && chrome.runtime.id && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      try {
        if (!chrome.runtime || !chrome.runtime.id) return;
        if (!msg || msg.type !== 'chat_delta') return;
        if (!activeStreamToken || msg.streamToken !== activeStreamToken) return;
        applyStreamText(msg.text);
      } catch {
        /* ignore */
      }
    });
  }
} catch {
  /* ignore */
}

async function ask(question, opts) {
  opts = opts || {};
  if (busy && !opts.auto) {
    // 允许解读中切换下方模板：打断当前任务
    dropStreamBubble();
    activeStreamToken = '';
    busy = false;
    syncSendBtn();
  }
  if (!opts.auto) cancelAutoInterpret();
  const myGen = opts.gen != null ? opts.gen : autoGen;
  const myAskGen = ++askGen;

  // 手动解读：未授权时先出过目主题弹窗，再由用户点允许触发 Chrome 确认（避免一上来就黑底系统窗）
  if (!opts.auto && !opts.skipHostEnsure) {
    let meta = null;
    try {
      meta = await send('active_page_meta');
    } catch {
      meta = null;
    }
    if (meta && meta.ok && meta.url) {
      paintPageHead(meta.title, meta.url, '', meta.favIconUrl);
      if (/^https:\/\//i.test(meta.url)) {
        const ok = await hasHostAccess(meta.url);
        if (!ok) {
          openHostAccessSheet(meta.url, question, opts);
          return;
        }
      }
    }
  }

  setBusy(true);
  btnSend.classList.add('is-sending');
  const selectionText = String(opts.selectionText || '').trim();
  const isSelectionAsk = !!selectionText;
  const label =
    opts.userLabel ||
    qLabel(question) ||
    question ||
    t('qSummarize');
  lastUserQuestion = question;
  if (!opts.silentUser) {
    const quoteTitle = String(opts.quoteTitle || '').trim();
    if (isSelectionAsk) addQuotedUserChat(label, selectionText);
    else if (quoteTitle) addQuotedUserChat(label, quoteTitle);
    else addChat(label, 'user');
    persistLiveSession().catch(() => {});
  }
  startThinkBubble(!!opts.auto);
  const streamToken = `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  activeStreamToken = streamToken;
  try {
    let pageTitle = '';
    let pageUrl = '';
    let pageFav = '';
    let pageText = '';
    if (isSelectionAsk) {
      let meta = null;
      try {
        meta = await send('active_page_meta');
      } catch {
        meta = null;
      }
      pageTitle = (meta && meta.title) || '';
      pageUrl = (meta && meta.url) || '';
      pageFav = (meta && meta.favIconUrl) || '';
      pageText = selectionText;
      pageTitle = selectionChatTitle(pageTitle, hostFromUrl(pageUrl));
      paintPageHead(pageTitle, pageUrl, '', pageFav);
    } else {
      const page = await send('active_page');
      if (!page || !page.ok) {
        const err = new Error((page && page.error) || 'read_page_failed');
        if (page && page.url) err.url = page.url;
        if (page && page.host) err.host = page.host;
        if (page && page.code) err.code = page.code;
        throw err;
      }
      pageTitle = page.title;
      pageUrl = page.url;
      pageFav = page.favIconUrl;
      pageText = page.text;
      if (opts.auto && myGen !== autoGen) return;
      paintPageHead(page.title, page.url, '', page.favIconUrl);
    }

    let answer = '';
    if (providerEl.value === 'chrome_ai') {
      applyStreamText(t('localGenerating'));
      const local = await chromeAiChatOnce({
        title: pageTitle,
        text: pageText,
        question: question || '__summarize__',
        lang: getUiLang(),
        onProgress: (msg) => applyStreamText(String(msg || t('localGenerating'))),
      });
      answer = local && local.answer;
    } else {
    const res = await send('chat', {
      title: pageTitle,
      text: pageText,
      question: question || '__summarize__',
      providerId: providerEl.value,
      model: modelEl.value,
      uiLang: getUiLang(),
        streamToken,
    });
    if (opts.auto && myGen !== autoGen) return;
    if (!res.ok) throw new Error(res.error || 'chat_failed');
      answer = res.answer;
    }
    if (myAskGen !== askGen) return;
    if (opts.auto && myGen !== autoGen) return;
    finishStreamBubble(answer);
    if (!opts.auto) {
      paintFollowups(question, {
        selection: isSelectionAsk,
        truncated: looksTruncatedAnswer(answer),
        partial: answer,
      });
    }
    if (opts.auto && opts.doneKey) autoDoneKeys[opts.doneKey] = 1;
    pendingAskRetry = null;
    markOnboarded();
  } catch (e) {
    if (myAskGen !== askGen) return;
    if (opts.auto && myGen !== autoGen) return;
    const msg = String(e && e.message ? e.message : e);
    if (msg === 'chat_aborted' || (e && e.code === 'chat_aborted')) {
      const partial =
        streamBubble && streamBubble.gotText
          ? String(streamBubble.bubble.getAttribute('data-raw') || '').trim()
          : '';
      if (partial.length >= 20) finishStreamBubble(partial);
      else dropStreamBubble();
      return;
    }
    const partial =
      streamBubble && streamBubble.gotText
        ? String(streamBubble.bubble.getAttribute('data-raw') || '').trim()
        : '';
    const keptPartial = partial.length >= 40;
    if (keptPartial) {
      finishStreamBubble(partial);
      note(t('streamStalled'), 'sys');
      if (!opts.auto) {
        paintFollowups(question, {
          selection: isSelectionAsk,
          truncated: true,
          partial,
        });
      }
    } else {
      dropStreamBubble();
    }
    if (msg === 'not_logged_in') {
      const s = await paintStatus();
      const active = (s.providers || []).find((p) => p.id === s.providerId);
      if (active && active.ready) {
        note('通道刚开通成功，请再点一次发送', 'sys');
      } else {
        note(
        opts.auto
            ? '通道未开通，已跳过自动解读'
            : active && active.id === 'workbuddy' && s.wbPending
              ? 'WorkBuddy 仍在等待网页登录完成：浏览器显示登录成功后，回到侧栏等「已开通」再发'
              : '当前通道未开通，请先开通',
        'err'
      );
      }
      if (lastStatus) paintLanePop(lastStatus);
      modelPop.hidden = false;
      if (!opts.auto && active && !active.ready && !s.wbPending) {
        try {
          btnConnect.click();
        } catch {
          /* ignore */
        }
      }
    } else if (msg === 'chrome_ai_unavailable' || msg === 'chrome_ai_use_panel') {
      note('Gemini 本机不可用（需较新桌面版 Chrome）。可改用 Kilo / 波利公共', 'err');
      await send('set_ready', { providerId: 'chrome_ai', ready: false });
    } else if (msg === 'chrome_ai_need_gesture') {
      note(
        opts.auto
          ? 'Gemini 模型需先点侧栏「检测并启用」完成下载，已跳过自动解读'
          : 'Gemini 模型需在点击操作下开始下载：请打开通道列表点「检测并启用」',
        'err'
      );
      if (!opts.auto) {
        if (lastStatus) paintLanePop(lastStatus);
        modelPop.hidden = false;
      }
    } else if (msg === 'restricted_page' || msg === 'no_active_tab') {
      note(
        msg === 'no_active_tab'
          ? '还没找到要读的网页。请先打开一篇普通文章，再点下方的「页面解读」。'
          : '这一页过目读不到（浏览器商店、设置页、本地文件等）。请换到一篇普通网页后再试。',
        'err'
      );
    } else if (isHostPermissionFail(msg, e)) {
      if (opts.auto) {
        setAutoSkipHint('需先授权读取该站');
      } else {
        const url = (e && e.url) || (pageSnap && pageSnap.url) || '';
        openHostAccessSheet(url, question, opts);
        note(
          url
            ? `需要授权读取 ${hostFromUrl(url) || '当前网站'}：点「允许读取」后 Chrome 会确认，授权后自动继续解读`
            : '需要授权读取当前网站：点弹窗「允许读取」后 Chrome 会确认，授权后即可解读',
          'err'
        );
      }
    } else if (!opts.auto && !keptPartial) {
      const laneId =
        (lastStatus && lastStatus.providerId) ||
        (providerEl && providerEl.value) ||
        '';
      note(friendlyLaneError(msg, laneId) || `失败：${msg}`, 'err');
    }
  } finally {
    btnSend.classList.remove('is-sending');
    if (myAskGen === askGen && (!opts.auto || myGen === autoGen)) {
      setBusy(false);
      paintStatus();
    }
  }
}

function setAutoSkipHint(msg) {
  if (!pageHostEl || !msg) return;
  if (pageHostRow) pageHostRow.hidden = false;
  pageHostEl.textContent = msg;
  if (pageFaviconEl) pageFaviconEl.hidden = true;
}

async function maybeAutoPageInterpret() {
  // 仅侧栏已打开时跑（不会强弹侧栏）
  if (!autoFollowEnabled) return;
  if (busy || autoTimer) return;
  const s = lastStatus || (await paintStatus());
  let active = (s.providers || []).find((p) => p.id === s.providerId);
  // 当前通道未开通时，改用任意已开通通道（避免卡在未开通的 Kimi/OpenCode）
  if (!(active && active.ready)) {
    const ready = (s.providers || []).find((p) => p && p.ready && !p.unsupported);
    if (ready) {
      active = ready;
      try {
        providerEl.value = ready.id;
        const mid =
          (ready.models && ready.models[0] && ready.models[0].id) || ready.defaultModel || '';
        if (mid) modelEl.value = mid;
        await send('set_provider', { providerId: ready.id, model: mid || undefined });
        paintModelPick(s);
      } catch {
        /* ignore */
      }
    }
  }
  const meta = await send('active_page_meta').catch(() => null);
  if (!meta || !meta.ok) {
    if (meta && meta.error === 'restricted_page') paintPageHead('', '', '受限页面');
    return;
  }
  const url = meta.url || '';
  paintPageHead(meta.title, url, '', meta.favIconUrl);
  if (isGuomuReaderUrl(url)) {
    setAutoSkipHint('过目页请用站内 AI');
    return;
  }
  if (isSkipAutoUrl(url)) {
    setAutoSkipHint('当前页不支持自动解读');
    return;
  }
  if (!(active && active.ready)) {
    setAutoSkipHint('请先开通 Kilo / 波利等通道');
    if (btnModelPick) btnModelPick.title = '自动解读需要已开通的模型通道';
    return;
  }
  const page = await send('active_page').catch(() => null);
  if (!page || !page.ok) {
    setAutoSkipHint('无法读取正文');
    return;
  }
  if ((page.url || '') !== url) return;
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabId = tabs[0] && tabs[0].id != null ? tabs[0].id : 0;
  const text = String(page.text || '');
  const doneKey = autoCacheKey(tabId, url, text);
  if (autoDoneKeys[doneKey]) return;
  const shortKey = tabId + '|' + url;
  if (text.trim().length < MIN_AUTO_CHARS) {
    const n = autoShortRetries[shortKey] || 0;
    if (n >= AUTO_SHORT_RETRY_MAX) {
      setAutoSkipHint('正文过短，请手动点「页面解读」');
      return;
    }
    autoShortRetries[shortKey] = n + 1;
    setAutoSkipHint('等待正文加载…');
    autoTimer = setTimeout(() => {
      autoTimer = 0;
      maybeAutoPageInterpret();
    }, AUTO_SHORT_RETRY_MS);
    return;
  }
  autoShortRetries[shortKey] = 0;
  cancelAutoInterpret();
  const gen = autoGen;
  const tpl = templates.find((x) => x.id === autoTemplateId) || templates[0] || BUILTIN_TEMPLATES[0];
  const prompt = effectiveAskPrompt(tpl) || '__page_interpret__';
  setAutoSkipHint(hostFromUrl(url) || '即将自动解读…');
  autoTimer = setTimeout(() => {
    autoTimer = 0;
    if (gen !== autoGen) return;
    ask(prompt, { auto: true, gen, doneKey, silentUser: false });
  }, AUTO_DELAY_MS);
}

async function refreshPageCtxAndMaybeAuto() {
  const meta = await refreshPageCtxMeta();
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    const key = (tab && tab.id) + '|' + ((tab && tab.url) || '');
    if (key !== lastTabKey) {
      const hadKey = !!lastTabKey;
      lastTabKey = key;
      cancelAutoInterpret();
      if (wantsNewPageAuto()) {
        hidePageTip();
        maybeAutoPageInterpret();
      } else if (hadKey) {
        showPageTip(meta || { title: tab && tab.title, url: tab && tab.url });
      }
      return;
    }
    if (wantsNewPageAuto() && !busy && !autoTimer) maybeAutoPageInterpret();
  } catch {
    /* ignore */
  }
}

function paintClipColumnList(prefs) {
  const columns = (prefs && prefs.columns) || [];
  const cur = clipPick.columnKey || (prefs && prefs.columnKey) || '';
  clipColumnList.innerHTML = '';
  const items = [{ key: '', name: '默认（第一栏）' }].concat(
    columns.filter((c) => c && c.key).map((c) => ({ key: c.key, name: c.name || c.key }))
  );
  items.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'check-item' + (c.key === cur ? ' is-on' : '');
    b.innerHTML = `<span class="dot"></span><span class="meta"><span class="name">${c.name}</span></span>`;
    b.addEventListener('click', () => {
      clipPick.columnKey = c.key;
      paintClipColumnList(prefs);
    });
    clipColumnList.appendChild(b);
  });
}

async function openClipSheet() {
  clipPrefsCache = (await loadClipPrefs()) || clipPrefsCache || { columns: [], columnKey: '' };
  clipPick.columnKey = clipPrefsCache.columnKey || '';
  clipPick.mode = 'summary';
  paintClipColumnList(clipPrefsCache);
  sheetClip.querySelectorAll('[data-clip-mode]').forEach((el) => {
    el.classList.toggle('is-on', el.getAttribute('data-clip-mode') === clipPick.mode);
  });
  openSheet(sheetClip);
}

async function loadClipPrefs() {
  try {
    const res = await send('clip_prefs');
    if (res && res.ok && res.prefs) {
      clipPrefsCache = res.prefs;
      return res.prefs;
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function doClip(mode, columnKey) {
  if (busy) return;
  cancelAutoInterpret();
  setBusy(true);
  try {
    const res = await send('clip_page', {
      mode: mode === 'link' ? 'link' : 'summary',
      columnKey: columnKey != null ? columnKey : '',
      openPortal: false,
    });
    if (!res || !res.ok) throw new Error((res && res.error) || 'clip_failed');
    toast(`已收藏（待同步 ${res.pending || 1}）`);
    closeSheet(sheetClip);
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    if (msg === 'restricted_page' || msg === 'no_active_tab') note('当前标签页无法收藏', 'err');
    else if (msg === 'empty_article') note('正文过短，可改用「仅链接」', 'err');
    else note('收藏失败：' + msg, 'err');
  } finally {
    setBusy(false);
  }
}

function bindClick(idOrEl, fn) {
  const el = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
  if (!el || typeof fn !== 'function') return el;
  el.onclick = fn;
  return el;
}

try {
if (btnModelPick) btnModelPick.onclick = (e) => {
  e.stopPropagation();
  if (!modelPop) return;
  const opening = modelPop.hidden;
  if (!opening) {
    modelPop.hidden = true;
    if (dialogFocusReturn && document.contains(dialogFocusReturn)) {
      try {
        dialogFocusReturn.focus();
      } catch {
        /* ignore */
      }
    }
    dialogFocusReturn = null;
    return;
  }
  dialogFocusReturn = document.activeElement;
  modelPop.hidden = false;
  modelPop.setAttribute('role', 'dialog');
  modelPop.setAttribute('aria-modal', 'true');
  const providers = lastStatus && Array.isArray(lastStatus.providers) ? lastStatus.providers : [];
  if (providers.length) paintLanePop(lastStatus);
  else paintLanePop({ providers: [], error: lastStatus && lastStatus.error });
  if (!providers.length) {
    paintStatus().catch(() => {});
  }
  const focusTarget = document.getElementById('btnModelPopClose') || focusableIn(modelPop)[0];
  if (focusTarget) {
    try {
      focusTarget.focus();
    } catch {
      /* ignore */
    }
  }
};
const btnModelPopClose = document.getElementById('btnModelPopClose');
if (btnModelPopClose) {
  btnModelPopClose.onclick = (e) => {
    e.stopPropagation();
    modelPop.hidden = true;
    if (dialogFocusReturn && document.contains(dialogFocusReturn)) {
      try {
        dialogFocusReturn.focus();
      } catch {
        /* ignore */
      }
    }
    dialogFocusReturn = null;
  };
}

document.addEventListener('click', (e) => {
  if (!modelPop || modelPop.hidden) return;
  if (modelPop.contains(e.target)) return;
  if (btnModelPick && (e.target === btnModelPick || btnModelPick.contains(e.target))) return;
  modelPop.hidden = true;
});

async function connectProvider(providerId, opts) {
  opts = opts || {};
  const pid = providerId || (providerEl && providerEl.value) || '';
  if (pid === 'kimi_web') {
    if (opts.afterLogin) {
      toast(t('kimiSyncAfterLogin'));
      note(t('kimiSyncAfterLoginNote'), 'sys');
    } else {
      toast(t('kimiSyncOpening'));
      note(t('kimiConnecting'), 'sys');
    }
  }
  setBusy(true);
  try {
    const res = await send('connect', { providerId: pid });
    if (!res.ok) throw new Error(res.error || 'connect_failed');
    if (res.action === 'models_synced') {
      hideAllAuthUi();
      toast(t('modelsSynced', { n: (res.models && res.models.length) || 0 }));
      await paintStatus();
      return res;
    }
    if (res.action === 'models_sync_failed') {
      note(t('modelsSyncFail', { err: res.error || 'unknown' }), 'err');
      await paintStatus();
      return res;
    }
    if (res.action === 'one_tap') {
      hideAllAuthUi();
      modelPop.hidden = true;
      afterChannelReady(t('authPublicReady'));
    } else if (res.action === 'chrome_ai_probe' || res.action === 'chrome_ai') {
      const ai = await enableChromeAiWithProgress();
      if (ai && ai.ok) afterChannelReady(t('authGeminiReady'));
    } else if (res.action === 'synced') {
      hideAllAuthUi();
      toast(t('kimiSyncedToast'));
      afterChannelReady(t('kimiSyncedReady'));
    } else if (res.action === 'opened_login') {
      const hint = document.getElementById('apiHint');
      if (hint) hint.textContent = t('kimiLoginHint');
      showAuth('api', t('kimiLoginTitle'));
      toast(t('kimiLoginToast'));
      note(t('kimiLoginNote'), 'sys');
    } else if (res.action === 'wechat_qr') {
      raccoonPendingId = res.pendingId || '';
      showQr(res.authUrl);
      pollRaccoon(raccoonPendingId);
    } else if (res.action === 'device_oauth') {
      zenPendingId = res.pendingId || '';
      showZen(res.authUrl, res.userCode, !!res.opened);
      if (!res.opened) toast(t('authOpenAuthPage'));
      pollZen(zenPendingId);
    } else if (res.action === 'browser_oauth') {
      wbPendingId = res.pendingId || '';
      showWb(res.authUrl, !!res.opened);
      if (!res.opened) toast(t('authOpenLoginPage'));
      pollWorkbuddy(wbPendingId);
    }
    await paintStatus();
    return res;
  } catch (e) {
    const msg = String(e.message || e);
    if (msg === 'chrome_ai_unavailable') note(t('authChromeAiFail'), 'err');
    else note(t('authConnectFail', { err: msg }), 'err');
    throw e;
  } finally {
    setBusy(false);
    pendingStartInterpret = false;
  }
}

if (btnConnect) {
  btnConnect.onclick = async () => {
    try {
      await connectProvider(providerEl && providerEl.value);
    } catch {
      /* noted */
    }
  };
}

const btnZenOpen = document.getElementById('btnZenOpen');
const btnWbOpen = document.getElementById('btnWbOpen');
if (btnZenOpen) btnZenOpen.onclick = () => openPendingAuth();
if (btnWbOpen) btnWbOpen.onclick = () => openPendingAuth();
if (btnHistory) btnHistory.onclick = () => openHistorySheet();
const btnSaved = document.getElementById('btnSaved');
const sheetSaved = document.getElementById('sheetSaved');
if (btnSaved) {
  btnSaved.onclick = () => {
    if (typeof globalThis.LookonSavedPanel?.open === 'function') globalThis.LookonSavedPanel.open();
    else if (sheetSaved) openSheet(sheetSaved);
  };
}
/** @type {{ version: string, at: number } | null} */
let updatePending = null;

function paintUpdateDot() {
  if (!btnSettings) return;
  const on = !!(updatePending && updatePending.version);
  btnSettings.classList.toggle('has-update', on);
  const label = on
    ? t('updateAvailable').replace('{v}', updatePending.version)
    : t('settings');
  btnSettings.title = label;
  btnSettings.setAttribute('aria-label', label);
}

function applyUpdatePending(raw) {
  updatePending = normalizePending(raw);
  if (typeof paintUpdateDot === 'function') paintUpdateDot();
}

async function syncUpdatePending() {
  try {
    const r = await send('ext_update_status');
    applyUpdatePending(r && r.pending);
  } catch {
    applyUpdatePending(null);
  }
}

function applyExtUpdateNow() {
  const ver = updatePending && updatePending.version;
  toast(t('updateApplying').replace('{v}', ver || ''));
  send('ext_update_apply')
    .then((r) => {
      if (r && r.ok) return;
      try {
        chrome.runtime.reload();
      } catch {
        /* ignore */
      }
    })
    .catch(() => {
      try {
        chrome.runtime.reload();
      } catch {
        /* ignore */
      }
    });
}

if (btnSettings) {
  btnSettings.onclick = () => {
    if (updatePending && updatePending.version) {
      applyExtUpdateNow();
      return;
    }
    openPrefsSheet();
  };
}
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[UPDATE_PENDING_KEY]) return;
    if (typeof applyUpdatePending === 'function') {
      applyUpdatePending(changes[UPDATE_PENDING_KEY].newValue);
    }
  });
} catch {
  /* ignore */
}
bindReadActions();
bindTplSwitch();
bindLogScrollbar();
bindTplRailScroll();
bindHistorySearch();
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!busy && !activeStreamToken) return;
  e.preventDefault();
  stopAsk();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (closeTopOverlay()) {
      e.preventDefault();
      e.stopPropagation();
    }
    return;
  }
  if (e.key !== 'Tab' || !activeDialogEl || activeDialogEl.hidden) return;
  const card = activeDialogEl.querySelector('.sheet-card') || activeDialogEl;
  const list = focusableIn(card);
  if (list.length < 1) return;
  const first = list[0];
  const last = list[list.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
});

bindClick('btnAuthClose', () => {
  hideAllAuthUi();
  if (dialogFocusReturn && document.contains(dialogFocusReturn)) {
    try {
      dialogFocusReturn.focus();
    } catch {
      /* ignore */
    }
  }
  dialogFocusReturn = null;
});
bindClick('btnApiDone', async () => {
  try {
    await connectProvider('kimi_web', { afterLogin: true });
  } catch {
    /* noted */
  }
});
bindClick('btnApiOpenAgain', async () => {
  try {
    await connectProvider('kimi_web');
  } catch {
    /* noted */
  }
});
bindClick('btnAuthOk', () => hideAllAuthUi());
bindClick('btnLaneManage', () => openSheet(sheetManage));
bindClick('btnManageClose', () => closeSheet(sheetManage));
bindClick('btnLogoutConfirm', async () => {
  hideAllAuthUi();
  await send('logout');
  await paintStatus();
  closeSheet(sheetManage);
  toast('已退出当前通道');
});

if (btnClip) {
  btnClip.hidden = true;
  btnClip.onclick = async () => {
    if (!portalIntegration) {
      const ok = window.confirm(
        '收藏到过目需要开通站内同步。接下来 Chrome 会询问是否允许访问 my.onetone.app，请点「允许」。'
      );
      if (!ok) return;
      const enabled = await applyPortalIntegration(true);
      if (!enabled) return;
    }
    openClipSheet();
  };
}
bindClick('btnClipSheetClose', () => closeSheet(sheetClip));
bindClick('btnClipRegister', () => {
  chrome.tabs.create({ url: PORTAL_URL, active: true });
});
if (sheetClip) {
  sheetClip.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-clip-mode]');
    if (!modeBtn) return;
    clipPick.mode = modeBtn.getAttribute('data-clip-mode') || 'summary';
    sheetClip.querySelectorAll('[data-clip-mode]').forEach((el) => {
      el.classList.toggle('is-on', el === modeBtn);
    });
  });
}
bindClick('btnClipConfirm', async () => {
  await send('clip_prefs', { columnKey: clipPick.columnKey });
  await doClip(clipPick.mode, clipPick.columnKey);
});

bindClick('btnShareClose', () => closeSheet(sheetShare));
bindClick('btnExportClose', () => closeSheet(sheetExport));
bindClick('btnExportTxt', () => {
  downloadText('lookon.txt', exportTargetText || '');
  closeSheet(sheetExport);
  toast(t('exportedTxt'));
});
bindClick('btnExportMd', () => {
  downloadText('lookon.md', `# Lookon\n\n${exportTargetText || ''}\n`);
  closeSheet(sheetExport);
  toast(t('exportedMd'));
});

const closePrefs = () => closeSheet(sheetPrefs);
bindClick('btnPrefsClose', closePrefs);
const btnPrefsCloseRail = document.getElementById('btnPrefsCloseRail');
if (btnPrefsCloseRail) btnPrefsCloseRail.onclick = closePrefs;
const chkPortalIntegration = document.getElementById('chkPortalIntegration');
if (chkPortalIntegration) {
  chkPortalIntegration.addEventListener('change', async () => {
    if (chkPortalIntegration.checked) {
      const ok = window.confirm(
        '开启后可以把文章收藏到过目网站。Chrome 会询问是否允许 my.onetone.app，请点「允许」。确定开启？'
      );
      if (!ok) {
        paintPortalIntegration();
        return;
      }
      await applyPortalIntegration(true);
      return;
    }
    await applyPortalIntegration(false);
  });
}
const chkReadingBoost = document.getElementById('chkReadingBoost');
if (chkReadingBoost) {
  chkReadingBoost.addEventListener('change', async () => {
    if (chkReadingBoost.checked) {
      const ok = window.confirm(
        '打开后：切页会自动解读，正文抽不全时也会多试几种办法。可在卡片里单独关掉某一项。确定开启？'
      );
      if (!ok) {
        paintBoostMaster();
        return;
      }
      await applyReadingBoost(true);
      return;
    }
    await applyReadingBoost(false);
  });
}
const chkSelectionBar = document.getElementById('chkSelectionBar');
if (chkSelectionBar) {
  chkSelectionBar.addEventListener('change', async () => {
    selectionBarOn = !!chkSelectionBar.checked;
    await send('selection_bar_pref', { enable: selectionBarOn });
    toast(selectionBarOn ? t('selBarOn') : t('selBarOff'));
    paintFollowPrefs();
    // 关开关也要看到划选→弹窗，重播一圈即可
    selBarDemoCtrl.stop();
    syncPagePrefsDemos();
  });
}
const selBarTriggerPrefs = document.getElementById('selBarTriggerPrefs');
if (selBarTriggerPrefs) {
  selBarTriggerPrefs.addEventListener('click', async (e) => {
    const lab = e.target && e.target.closest ? e.target.closest('label[data-trigger]') : null;
    if (!lab) return;
    const next = selectionBarTriggerMode(lab.getAttribute('data-trigger'));
    if (next === selBarTrigger) return;
    selBarTrigger = next;
    await chrome.storage.local.set({ [SEL_BAR_TRIGGER_KEY]: selBarTrigger });
    paintSelBarCard();
    toast(t('selBarWhenSaved'));
  });
}
const btnSelBarDenyCurrent = document.getElementById('btnSelBarDenyCurrent');
if (btnSelBarDenyCurrent) {
  btnSelBarDenyCurrent.onclick = async () => {
    let h = hostFromPageUrl((pageSnap && pageSnap.url) || '');
    if (!h) {
      try {
        const meta = await send('active_page_meta');
        h = hostFromPageUrl((meta && meta.url) || '');
      } catch {
        /* ignore */
      }
    }
    h = normalizeDenyHost(h);
    if (!h) {
      toast(t('selBarDenyNoHost'));
      return;
    }
    if (selBarDenyHosts.includes(h)) {
      toast(t('selBarDenyExists'));
      return;
    }
    selBarDenyHosts = selectionBarDenyHosts(selBarDenyHosts.concat([h]));
    await chrome.storage.local.set({ [SEL_BAR_DENY_KEY]: selBarDenyHosts });
    paintSelBarDenyList();
    toast(t('selBarDenyAdded', { host: h }));
  };
}
const newPageActionPrefs = document.getElementById('newPageActionPrefs');
if (newPageActionPrefs) {
  newPageActionPrefs.addEventListener('click', async (e) => {
    const lab = e.target && e.target.closest ? e.target.closest('label[data-newpage]') : null;
    if (!lab) return;
    const next = newPageAction(lab.getAttribute('data-newpage'));
    if (next === newPageActionPref) {
      playNewPageDemoOnce();
      return;
    }
    if (next === 'auto' && !autoFollowEnabled) {
      const ok = window.confirm(t('newPageActionNeedFollow'));
      if (!ok) {
        paintFollowPrefs();
        return;
      }
      autoFollowEnabled = true;
      await chrome.storage.local.set({
        [AUTO_FOLLOW_KEY]: true,
        [AUTO_FOLLOW_CONSENT_V2_KEY]: true,
      });
    }
    newPageActionPref = next;
    pageTipOn = next === 'tip';
    await chrome.storage.local.set({
      [NEW_PAGE_ACTION_KEY]: newPageActionPref,
      [PAGE_TIP_PREF_KEY]: pageTipOn,
    });
    if (next === 'auto') {
      hidePageTip();
      toast(t('newPageActionAutoOn'));
      maybeAutoPageInterpret().catch(() => {});
    } else {
      cancelAutoInterpret();
      toast(t('newPageActionTipOn'));
    }
    paintFollowPrefs();
    playNewPageDemoOnce();
  });
}
const chkPageTip = document.getElementById('chkPageTip');
if (chkPageTip) {
  chkPageTip.addEventListener('change', async () => {
    pageTipOn = !!chkPageTip.checked;
    await chrome.storage.local.set({ [PAGE_TIP_PREF_KEY]: pageTipOn });
    if (!pageTipOn) hidePageTip();
    toast(pageTipOn ? t('pageTipOn') : t('pageTipOff'));
    paintFollowPrefs();
  });
}
const chkPageFab = document.getElementById('chkPageFab');
if (chkPageFab) {
  chkPageFab.addEventListener('change', async () => {
    pageFabOn = !!chkPageFab.checked;
    await send('page_fab_pref', { enable: pageFabOn });
    toast(pageFabOn ? t('pageFabOn') : t('pageFabOff'));
    paintFollowPrefs();
  });
}
const chkCatalogEnabled = document.getElementById('chkCatalogEnabled');
if (chkCatalogEnabled) {
  chkCatalogEnabled.addEventListener('change', async () => {
    catalogOn = !!chkCatalogEnabled.checked;
    await chrome.storage.local.set({ [CATALOG_ENABLED_KEY]: catalogOn });
    toast(catalogOn ? t('catalogEnableOn') : t('catalogEnableOff'));
    paintCatalogPrefs();
  });
}
function bindCatalogStyleRange(id, key, cast, valId) {
  const el = document.getElementById(id);
  if (!el) return;
  const paintVal = () => {
    const valEl = document.getElementById(valId);
    if (valEl) valEl.textContent = String(cast(el.value));
  };
  const apply = async () => {
    catalogStyle = normalizeCatalogStyle({
      ...catalogStyle,
      [key]: cast(el.value),
    });
    await persistCatalogStyle();
  };
  el.addEventListener('input', () => {
    paintVal();
    catalogStyle = normalizeCatalogStyle({
      ...catalogStyle,
      [key]: cast(el.value),
    });
    paintCatalogPreview();
  });
  el.addEventListener('change', () => {
    apply().catch(() => {});
  });
}
bindCatalogStyleRange('catalogStyleFont', 'fontSize', Number, 'catalogStyleFontVal');
bindCatalogStyleRange('catalogStylePad', 'pad', Number, 'catalogStylePadVal');
bindCatalogStyleRange('catalogStyleLh', 'lineHeight', Number, 'catalogStyleLhVal');
bindCatalogStyleRange('catalogStyleIndent', 'indent', Number, 'catalogStyleIndentVal');
const catalogStyleDisplay = document.getElementById('catalogStyleDisplay');
if (catalogStyleDisplay) {
  catalogStyleDisplay.addEventListener('click', async (e) => {
    const btn =
      e.target && e.target.closest ? e.target.closest('[data-catalog-display]') : null;
    if (!btn) return;
    const next = btn.getAttribute('data-catalog-display');
    if (!next || next === catalogStyle.display) return;
    catalogStyle = normalizeCatalogStyle({ ...catalogStyle, display: next });
    await persistCatalogStyle();
  });
}
const catalogPreviewTabs = document.getElementById('catalogPreviewTabs');
if (catalogPreviewTabs) {
  catalogPreviewTabs.addEventListener('click', (e) => {
    const btn =
      e.target && e.target.closest ? e.target.closest('[data-catalog-preview]') : null;
    if (!btn) return;
    const next = btn.getAttribute('data-catalog-preview');
    if (next !== 'bar' && next !== 'page') return;
    if (next === catalogPreviewMode) return;
    catalogPreviewMode = next;
    paintCatalogStyleControls();
    paintCatalogPreview();
    catalogDemoCtrl.bump();
  });
}
const btnFabDenyClear = document.getElementById('btnFabDenyClear');
if (btnFabDenyClear) {
  btnFabDenyClear.addEventListener('click', async () => {
    fabDenyPages = [];
    await chrome.storage.local.set({ [PAGE_FAB_DENY_KEY]: [] });
    toast(t('pageFabDenyCleared'));
    paintFollowPrefs();
    if (pageFabOn) {
      try {
        await send('page_fab_pref', { enable: true });
      } catch {
        /* ignore */
      }
    }
  });
}

const reopenPrefs = document.getElementById('reopenPrefs');
if (reopenPrefs) {
  reopenPrefs.addEventListener('click', async (e) => {
    const lab = e.target && e.target.closest ? e.target.closest('label[data-reopen]') : null;
    if (!lab) return;
    const next = reopenMode(lab.getAttribute('data-reopen'));
    if (next === reopenPref) return;
    reopenPref = next;
    await chrome.storage.local.set({ [REOPEN_KEY]: reopenPref });
    paintChatPrefs();
  });
}
const scrollPrefsEl = document.getElementById('scrollPrefs');
if (scrollPrefsEl) {
  scrollPrefsEl.addEventListener('click', async (e) => {
    const btn =
      e.target && e.target.closest ? e.target.closest('[data-scroll]') : null;
    if (!btn) return;
    const next = scrollMode(btn.getAttribute('data-scroll'));
    if (next === scrollPref) return;
    scrollPref = next;
    stickLogBottom = true;
    await chrome.storage.local.set({ [SCROLL_KEY]: scrollPref });
    paintChatPrefs();
  });
}
const streamFxPrefs = document.getElementById('streamFxPrefs');
if (streamFxPrefs) {
  streamFxPrefs.addEventListener('click', async (e) => {
    const card = e.target && e.target.closest ? e.target.closest('[data-fx]') : null;
    if (!card) return;
    const next = streamFxMode(card.getAttribute('data-fx'));
    if (next === streamFxPref) return;
    streamFxPref = next;
    await chrome.storage.local.set({ [STREAM_FX_KEY]: streamFxPref });
    paintChatPrefs();
  });
}
const appearancePrefs = document.getElementById('appearancePrefs');
if (appearancePrefs) {
  appearancePrefs.addEventListener('click', async (e) => {
    const btn =
      e.target && e.target.closest ? e.target.closest('[data-appearance]') : null;
    if (!btn) return;
    const next = appearanceMode(btn.getAttribute('data-appearance'));
    if (next === appearancePref) return;
    appearancePref = next;
    await chrome.storage.local.set({ [APPEARANCE_KEY]: appearancePref });
    paintAppearancePrefs();
    toast(t('appearanceSaved'));
  });
}
const msgFontPrefs = document.getElementById('msgFontPrefs');
if (msgFontPrefs) {
  msgFontPrefs.addEventListener('click', async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-font]') : null;
    if (!btn) return;
    const next = msgFontMode(btn.getAttribute('data-font'));
    if (next === msgFontPref) return;
    msgFontPref = next;
    await chrome.storage.local.set({ [MSG_FONT_KEY]: msgFontPref });
    paintMsgFontPrefs();
    toast(t('msgFontSaved'));
  });
}
const ttsRateRange = document.getElementById('ttsRateRange');
if (ttsRateRange) {
  const commitRate = async () => {
    const next = ttsRateValue(ttsRateRange.value);
    if (next === ttsRatePref) {
      paintTtsRatePrefs();
      return;
    }
    ttsRatePref = next;
    paintTtsRatePrefs();
    await chrome.storage.local.set({ [TTS_RATE_KEY]: ttsRatePref });
    toast(t('ttsRateSaved', { n: ttsRatePref.toFixed(1) }));
  };
  ttsRateRange.addEventListener('input', () => {
    const n = ttsRateValue(ttsRateRange.value);
    const val = document.getElementById('ttsRateVal');
    if (val) val.textContent = n.toFixed(1) + '×';
  });
  ttsRateRange.addEventListener('change', () => {
    commitRate().catch(() => {});
  });
}
const prefsRail = document.getElementById('prefsRail');
if (prefsRail) {
  prefsRail.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('[data-pref-page]') : null;
    if (!btn) return;
    setPrefsPage(btn.getAttribute('data-pref-page'));
  });
}
async function syncQuotedSelectionFromStorage() {
  if (!autoQuoteOn) return;
  try {
    const data = await chrome.storage.local.get(QUOTE_SELECTION_KEY);
    const v = data[QUOTE_SELECTION_KEY];
    if (v) setSelQuote(v);
  } catch {
    /* ignore */
  }
}

const chkAutoQuote = document.getElementById('chkAutoQuote');
if (chkAutoQuote) {
  chkAutoQuote.addEventListener('change', async () => {
    autoQuoteOn = !!chkAutoQuote.checked;
    await chrome.storage.local.set({ [AUTO_QUOTE_KEY]: autoQuoteOn });
    await send('auto_quote_pref', { enable: autoQuoteOn });
    toast(autoQuoteOn ? t('autoQuoteOn') : t('autoQuoteOff'));
    playAutoQuoteDemoOnce();
    if (!autoQuoteOn) {
      clearSelQuote();
      return;
    }
    await send('capture_selection_quote');
    await syncQuotedSelectionFromStorage();
  });
}
const btnSelQuoteClear = document.getElementById('btnSelQuoteClear');
if (btnSelQuoteClear) {
  btnSelQuoteClear.onclick = () => clearSelQuote({ dismiss: true });
}
const btnSelQuoteTr = document.getElementById('btnSelQuoteTr');
if (btnSelQuoteTr) {
  btnSelQuoteTr.onclick = () => {
    const sel = quotedSelection;
    if (!sel) return;
    ask('__translate_zh__', { auto: false, silentUser: false, selectionText: sel, userLabel: t('qZh') });
  };
}
const btnSelQuoteEx = document.getElementById('btnSelQuoteEx');
if (btnSelQuoteEx) {
  btnSelQuoteEx.onclick = () => {
    const sel = quotedSelection;
    if (!sel) return;
    ask('__eli5__', { auto: false, silentUser: false, selectionText: sel, userLabel: t('qEli5') });
  };
}
if (logEl) {
  let navSyncRaf = 0;
  logEl.addEventListener('scroll', () => {
    if (scrollPref === 'follow') {
      stickLogBottom = true;
    } else {
      stickLogBottom = isNearBottom(logEl, 80);
    }
    syncScrollBottomFab();
    if (navSyncRaf) return;
    navSyncRaf = requestAnimationFrame(() => {
      navSyncRaf = 0;
      syncLogNavActive();
    });
  }, { passive: true });
}
if (btnScrollBottom) {
  btnScrollBottom.addEventListener('click', () => {
    stickLogBottom = true;
    scrollLogToEnd(true, { smooth: true });
  });
}
if (btnStop) {
  btnStop.addEventListener('click', () => stopAsk());
}

try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes) return;
    if (changes[QUOTE_SELECTION_KEY]) {
      const v = changes[QUOTE_SELECTION_KEY].newValue;
      if (autoQuoteOn && v) setSelQuote(v);
    }
  });
} catch (_) {}

const ttsVoiceSelect = document.getElementById('ttsVoiceSelect');
if (ttsVoiceSelect) {
  ttsVoiceSelect.addEventListener('change', async () => {
    ttsVoicePref = String(ttsVoiceSelect.value || '');
    try {
      await chrome.storage.local.set({ [TTS_VOICE_PREF_KEY]: ttsVoicePref });
    } catch {
      /* ignore */
    }
  });
}
const btnTtsPause = document.getElementById('btnTtsPause');
if (btnTtsPause) {
  btnTtsPause.addEventListener('click', () => togglePauseSpeak());
}
const btnTtsStop = document.getElementById('btnTtsStop');
if (btnTtsStop) {
  btnTtsStop.addEventListener('click', () => stopSpeak());
}
document.addEventListener('click', (e) => {
  const menu = document.getElementById('ttsVoiceMenu');
  if (!menu || menu.hidden) return;
  const t = e.target;
  if (menu.contains(t)) return;
  if (t && t.closest && t.closest('[data-act="speakVoice"]')) return;
  hideTtsVoiceMenu();
});
try {
  if (window.speechSynthesis) {
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      paintTtsVoiceSelect();
    });
    listTtsVoices();
    paintTtsVoiceSelect();
  }
} catch {
  /* ignore */
}
paintTtsDock();
const btnChromeShortcuts = document.getElementById('btnChromeShortcuts');
if (btnChromeShortcuts) {
  btnChromeShortcuts.onclick = async () => {
    const err = document.getElementById('cmdShortcutErr');
    try {
      await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    } catch {
      if (err) {
        err.hidden = false;
        err.textContent = t('cmdKeysOpenFail');
      }
    }
  };
}
const btnRefreshShortcuts = document.getElementById('btnRefreshShortcuts');
if (btnRefreshShortcuts) {
  btnRefreshShortcuts.onclick = () => refreshCmdShortcuts().catch(() => {});
}
const chkTtsAuto = document.getElementById('chkTtsAuto');
if (chkTtsAuto) {
  chkTtsAuto.addEventListener('change', async () => {
    ttsAutoOn = !!chkTtsAuto.checked;
    await chrome.storage.local.set({ [TTS_AUTO_KEY]: ttsAutoOn });
    toast(ttsAutoOn ? t('ttsAutoOn') : t('ttsAutoOff'));
    paintFollowPrefs();
  });
}
async function hasAllUrlsAccess() {
  try {
    return !!(await chrome.permissions.contains({ origins: ['<all_urls>'] }));
  } catch {
    return false;
  }
}

/** Chrome captureVisibleTab 实际要求 all_urls 或 activeTab；https://* 不够。 */
async function ensureShotHostAccess() {
  if (await hasAllUrlsAccess()) return true;
  const ok = window.confirm(t('shotNeedAllUrls'));
  if (!ok) return false;
  let granted = false;
  try {
    granted = !!(await chrome.permissions.request({ origins: ['<all_urls>'] }));
  } catch (e) {
    note(String((e && e.message) || e), 'err');
    return false;
  }
  if (!granted) {
    note(t('shotNeedAllUrls'), 'err');
    return false;
  }
  // 同步静默读全网标记，避免设置页状态不一致
  try {
    await send('silent_read_enable', { all: true, alreadyGranted: true });
  } catch {
    /* ignore */
  }
  toast(t('silentEnabledToast'));
  paintSilentReadPref().catch(() => {});
  return true;
}

async function captureVisibleTabHere() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.windowId == null) {
    throw new Error('no_active_tab');
  }
  return {
    tab,
    dataUrl: await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'jpeg',
      quality: 72,
    }),
  };
}

async function runScreenshotAsk() {
  hidePageTip();
  const q = String(qEl.value || '').trim() || SCREENSHOT_DEFAULT_QUESTION;
  if (!(await ensureShotHostAccess())) {
    toast(t('shotNeedAllUrlsShort'));
    note(t('shotNeedAllUrls'), 'err');
    return;
  }
  toast(t('shotRegionHint'));
  const res = await send('region_capture_begin', { question: q });
  if (!res || !res.ok) {
    const need =
      res &&
      (res.code === 'need_https_all' ||
        res.error === 'need_https_all' ||
        res.code === 'capture_denied');
    toast(need ? t('shotNeedAllUrlsShort') : t('shotFail'));
    note(need ? t('shotNeedAllUrls') : (res && res.error) || t('shotFail'), 'err');
    return;
  }
  qEl.value = '';
  syncSendBtn();
  note(t('shotRegionHint'), 'sys');
}
const btnShot = document.getElementById('btnShot');
if (btnShot) {
  btnShot.onclick = () => {
    runScreenshotAsk().catch((e) => note(String((e && e.message) || e), 'err'));
  };
}
const pageTipClose = document.getElementById('pageTipClose');
const pageTipDismiss = document.getElementById('pageTipDismiss');
const pageTipSummarize = document.getElementById('pageTipSummarize');
const pageTipTranslate = document.getElementById('pageTipTranslate');
if (pageTipClose) pageTipClose.onclick = () => dismissPageTip(true);
if (pageTipDismiss) pageTipDismiss.onclick = () => dismissPageTip(true);
if (pageTipSummarize) {
  pageTipSummarize.onclick = () => {
    dismissPageTip(true);
    ask('__page_interpret__', { auto: false, silentUser: false, userLabel: t('pageTipSum') });
  };
}
if (pageTipTranslate) {
  pageTipTranslate.onclick = () => {
    dismissPageTip(true);
    ask('__translate_zh__', { auto: false, silentUser: false, userLabel: t('pageTipZh') });
  };
}
const chkAutoFollow = document.getElementById('chkAutoFollow');
if (chkAutoFollow) {
  chkAutoFollow.addEventListener('change', async () => {
    if (chkAutoFollow.checked) {
      const ok = window.confirm(
        '打开后，侧栏开着时换一篇文章就会自动解读。想自己点按钮再解读时请关掉。确定开启？'
      );
      if (!ok) {
        chkAutoFollow.checked = false;
        autoFollowEnabled = false;
        await chrome.storage.local.set({ [AUTO_FOLLOW_KEY]: false });
        paintBoostMaster();
        return;
      }
      autoFollowEnabled = true;
      await chrome.storage.local.set({
        [AUTO_FOLLOW_KEY]: true,
        [AUTO_FOLLOW_CONSENT_V2_KEY]: true,
      });
      toast('已开启跟随解读');
      paintBoostMaster();
      if (wantsNewPageAuto()) maybeAutoPageInterpret().catch(() => {});
      return;
    }
    autoFollowEnabled = false;
    await chrome.storage.local.set({ [AUTO_FOLLOW_KEY]: false });
    toast('已关闭跟随解读');
    cancelAutoInterpret();
    paintBoostMaster();
  });
}
const chkJinaConsent = document.getElementById('chkJinaConsent');
if (chkJinaConsent) {
  chkJinaConsent.addEventListener('change', async () => {
    if (chkJinaConsent.checked) {
      const ok = window.confirm(
        '正文经常抽不全时再开。会把文章链接发给 Jina 帮忙提取公开页。确定允许？'
      );
      if (!ok) {
        chkJinaConsent.checked = false;
        paintBoostMaster();
        return;
      }
    }
    jinaConsent = !!chkJinaConsent.checked;
    await chrome.storage.local.set({ [JINA_CONSENT_KEY]: jinaConsent });
    toast(jinaConsent ? '已允许 Jina 提取' : '已关闭 Jina 提取');
    paintBoostMaster();
  });
}
const chkBgTabExtract = document.getElementById('chkBgTabExtract');
if (chkBgTabExtract) {
  chkBgTabExtract.addEventListener('change', async () => {
    if (chkBgTabExtract.checked) {
      const ok = window.confirm(
        '前面办法都抽不到正文时再开。会短暂后台打开原文读一下（标签栏可能闪一下）。确定开启？'
      );
      if (!ok) {
        chkBgTabExtract.checked = false;
        paintBoostMaster();
        return;
      }
    }
    bgTabExtract = !!chkBgTabExtract.checked;
    await chrome.storage.local.set({ [BG_TAB_EXTRACT_KEY]: bgTabExtract });
    toast(bgTabExtract ? '已允许后台打开原文抽取' : '已关闭后台打开原文抽取');
    paintBoostMaster();
  });
}
async function finishHostAccessAndRetry(access) {
  paintSilentReadPref();
  if (!(access && access.granted)) return;
  if (sheetSilent) closeSheet(sheetSilent);
  const retry = pendingAskRetry;
  pendingAskRetry = null;
  if (retry && retry.question) {
    note('已授权，正在继续解读…', 'sys');
    ask(retry.question, { ...(retry.opts || {}), skipHostEnsure: true });
  }
}

const btnSilentAllow = document.getElementById('btnSilentAllow');
if (btnSilentAllow) {
  btnSilentAllow.onclick = async () => {
    btnSilentAllow.disabled = true;
    try {
      const st = await send('silent_read_status');
      const url =
        (pendingAskRetry && pendingAskRetry.url) ||
        (st && st.pendingUrl) ||
        (pageSnap && pageSnap.url) ||
        '';
      const access = url
        ? await ensureHostAccessForUrl(url)
        : { granted: await requestSilentRead({ url: '' }) };
      await finishHostAccessAndRetry(access);
    } finally {
      btnSilentAllow.disabled = false;
    }
  };
}
const btnSilentAllowAll = document.getElementById('btnSilentAllowAll');
if (btnSilentAllowAll) {
  btnSilentAllowAll.onclick = async () => {
    btnSilentAllowAll.disabled = true;
    try {
      const done = await requestSilentRead({ all: true });
      await finishHostAccessAndRetry({ granted: !!done });
      if (done) toast(t('silentEnabledToast'));
    } finally {
      btnSilentAllowAll.disabled = false;
    }
  };
}
const btnSilentLater = document.getElementById('btnSilentLater');
if (btnSilentLater) {
  btnSilentLater.onclick = () => {
    if (sheetSilent) closeSheet(sheetSilent);
    pendingAskRetry = null;
    chrome.storage.local.remove('lookon_prompt_silent').catch(() => {});
  };
}

const btnNetOnboardAllow = document.getElementById('btnNetOnboardAllow');
if (btnNetOnboardAllow) {
  btnNetOnboardAllow.onclick = async () => {
    btnNetOnboardAllow.disabled = true;
    try {
      const done = await requestSilentRead({ all: true });
      await markNetOfferDone();
      if (sheetNetOnboard) closeSheet(sheetNetOnboard);
      paintSilentReadPref();
      if (done) {
        toast(t('silentEnabledToast'));
        note(t('silentHintOn'), 'sys');
      } else {
        toast(t('silentDeniedToast'));
      }
      await maybeOfferFabOnboard();
    } finally {
      btnNetOnboardAllow.disabled = false;
    }
  };
}
const btnNetOnboardLater = document.getElementById('btnNetOnboardLater');
if (btnNetOnboardLater) {
  btnNetOnboardLater.onclick = async () => {
    await markNetOfferDone();
    if (sheetNetOnboard) closeSheet(sheetNetOnboard);
    toast('可随时在设置里开启全网权限');
    await maybeOfferFabOnboard();
  };
}

async function finishFabOnboard(enable) {
  await markFabOnboardDone();
  if (sheetFabOnboard) closeSheet(sheetFabOnboard);
  if (enable) {
    pageFabOn = true;
    const chk = document.getElementById('chkPageFab');
    if (chk) chk.checked = true;
    try {
      await send('page_fab_pref', { enable: true });
      toast(t('pageFabOn'));
    } catch (e) {
      note(String((e && e.message) || e), 'err');
    }
    paintFollowPrefs();
  }
}
const btnFabOnboardEnable = document.getElementById('btnFabOnboardEnable');
if (btnFabOnboardEnable) {
  btnFabOnboardEnable.onclick = () => finishFabOnboard(true);
}
const btnFabOnboardLater = document.getElementById('btnFabOnboardLater');
if (btnFabOnboardLater) {
  btnFabOnboardLater.onclick = () => finishFabOnboard(false);
}
const btnFabOnboardClose = document.getElementById('btnFabOnboardClose');
if (btnFabOnboardClose) {
  btnFabOnboardClose.onclick = () => finishFabOnboard(false);
}

const btnWelcomeStart = document.getElementById('btnWelcomeStart');
const btnWelcomeChannel = document.getElementById('btnWelcomeChannel');
const btnWelcomeAllow = document.getElementById('btnWelcomeAllow');
const btnWelcomeClose = document.getElementById('btnWelcomeClose');
if (btnWelcomeStart) {
  // 兼容旧按钮 id：等同开通通道
  btnWelcomeStart.onclick = () => {
    if (btnWelcomeChannel) btnWelcomeChannel.click();
  };
}
if (btnWelcomeChannel) {
  btnWelcomeChannel.onclick = () => openChannelGuide();
}
if (btnWelcomeAllow) {
  btnWelcomeAllow.onclick = async () => {
    await markOnboarded();
    if (sheetWelcome) closeSheet(sheetWelcome);
    await maybeOfferAllHttpsOnboard();
  };
}
if (btnWelcomeClose) {
  btnWelcomeClose.onclick = async () => {
    await markOnboarded();
    if (sheetWelcome) closeSheet(sheetWelcome);
    await maybeOfferAllHttpsOnboard();
  };
}
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.lookon_prompt_silent) return;
    maybePromptSilentSheet();
  });
} catch {
  /* ignore */
}
const sendKeyPrefsEl = document.getElementById('sendKeyPrefs');
if (sendKeyPrefsEl) {
  sendKeyPrefsEl.addEventListener('click', async (e) => {
    const lab = e.target.closest('label[data-key]');
    if (!lab) return;
    sendShortcut = normalizeSendShortcut(lab.getAttribute('data-key'));
    await chrome.storage.local.set({ [SEND_KEY]: sendShortcut });
    openPrefsSheet();
    const tip =
      sendShortcut === 'ctrlEnter'
        ? t('sendKeySetCtrl')
        : sendShortcut === 'shiftEnter'
          ? t('sendKeySetShift')
          : t('sendKeySetEnter');
    toast(tip);
  });
}
document.addEventListener('click', (e) => {
  const menu = document.getElementById('tplMenu');
  if (!menu || menu.hidden) return;
  if (menu.contains(e.target) || (e.target.closest && e.target.closest('#btnTplMore'))) return;
  menu.hidden = true;
});
const btnHistoryClose = document.getElementById('btnHistoryClose');
if (btnHistoryClose) btnHistoryClose.onclick = () => closeSheet(sheetHistory);
const btnHistoryExportTxt = document.getElementById('btnHistoryExportTxt');
if (btnHistoryExportTxt) {
  btnHistoryExportTxt.onclick = () => exportAllHistory('txt');
}
const btnHistoryExportMd = document.getElementById('btnHistoryExportMd');
if (btnHistoryExportMd) {
  btnHistoryExportMd.onclick = () => exportAllHistory('md');
}
const btnHistoryClear = document.getElementById('btnHistoryClear');
if (btnHistoryClear) {
  btnHistoryClear.onclick = async () => {
    if (!window.confirm(t('histClearConfirm'))) return;
    await chrome.storage.local.set({ [HISTORY_KEY]: [] });
    paintHistoryList();
    toast(t('histCleared'));
  };
}
bindClick('btnTplAdd', () => openTplEditor(''));
bindClick('btnFabTplImportOk', () => {
  confirmFabTplImport().catch(() => {});
});
bindClick('btnFabTplImportCancel', () => {
  tplImportTarget = 'fab';
  const panel = document.getElementById('fabTplImport');
  if (panel) panel.hidden = true;
});
bindClick('btnTplEditClose', () => closeSheet(sheetTplEdit));
bindClick('btnTplEditCancel', () => closeSheet(sheetTplEdit));
bindClick('btnTplSave', () => saveTplEditor());

if (btnSend) {
  btnSend.onclick = () => {
    if (!qEl) return;
    const q = qEl.value.trim();
    if (!q) return;
    const sel = String(quotedSelection || '').trim();
    qEl.value = '';
    syncSendBtn();
    if (busy) interruptAsk();
    else cancelAutoInterpret();
    if (sel) {
      clearSelQuote();
      ask(q, { selectionText: sel, userLabel: q });
    } else {
      ask(q);
    }
  };
}
if (qEl) {
  qEl.addEventListener('input', syncSendBtn);
  qEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (sendShortcut === 'ctrlEnter') {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (btnSend) btnSend.click();
      }
      return;
    }
    if (sendShortcut === 'shiftEnter') {
      if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (btnSend) btnSend.click();
      }
      return;
    }
    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (btnSend) btnSend.click();
    }
  });
}
if (btnClear) {
  btnClear.onclick = () => {
    if (!logEl || !logEl.querySelector('.msg-wrap')) return;
    openSheet(sheetClear);
  };
}
bindClick('btnClearCancel', () => closeSheet(sheetClear));
bindClick('btnClearConfirm', () => {
  // 只清当前侧栏会话；HISTORY_KEY（历史对话）不动
  if (logEl) logEl.innerHTML = '';
  logDayFilterKey = '';
  paintLogDayFilter();
  clearSelQuote();
  paintLogNav();
  syncScrollBottomFab();
  closeSheet(sheetClear);
  toast(t('chatCleared'));
  chrome.storage.local.remove(SESSION_KEY).catch(() => {});
});
bindClick('btnClearExport', () => {
  exportTargetText = collectChatText();
  closeSheet(sheetClear);
  openSheet(sheetExport);
});

[sheetClip, sheetManage, sheetPrefs, sheetSilent, sheetNetOnboard, sheetFabOnboard, sheetShare, sheetExport, sheetClear, sheetTplEdit, sheetWelcome, sheetHistory].forEach(
  (sheet) => {
    if (!sheet) return;
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) {
        if (sheet === sheetWelcome) {
          markOnboarded().then(() => maybeOfferAllHttpsOnboard());
        }
        if (sheet === sheetNetOnboard) {
          markNetOfferDone().then(() => maybeOfferFabOnboard());
        }
        if (sheet === sheetFabOnboard) markFabOnboardDone();
        closeSheet(sheet);
      }
    });
  }
);

try {
  if (!chrome.runtime || !chrome.runtime.id) {
    note('扩展已更新，请关闭侧栏后重新打开', 'err');
  }
} catch {
  note('扩展已更新，请关闭侧栏后重新打开', 'err');
}

  globalThis.__lookonSidepanelAlive = 1;
  globalThis.__lookonSidepanelBoot = 'bound';
} catch (e) {
  try {
    globalThis.__lookonLastErr = String((e && e.message) || e);
    console.error('[lookon] bind', e);
  } catch {
    /* ignore */
  }
}

/** Boot must not die if prefs/status/SW hang — otherwise 通道空白 + 无启动引导 + 假死. */
async function bootUi() {
  try {
    await loadPrefs();
  } catch (e) {
    try {
      note('偏好加载失败：' + String((e && e.message) || e), 'err');
    } catch {
      /* ignore */
    }
  }
  let st = null;
  try {
    st = await paintStatus();
  } catch (e) {
    st = { ok: false, error: String((e && e.message) || e), providers: [] };
    lastStatus = st;
    try {
      paintLanePop(st);
    } catch {
      /* ignore */
    }
  }
  try {
    await restoreLiveSessionIfNeeded();
  } catch {
    /* ignore */
  }
  if (portalIntegration) {
    send('ensure_bridge').catch(() => {});
    send('fulfill_pending_page_text')
      .then((r) => {
        if (r && r.ok) {
          note('已读取原文正文，过目站可继续解读', 'sys');
        } else if (r && r.needsActionClick) {
          note(r.error || '请在原文标签再点一次过目图标以授权读正文', 'sys');
        }
      })
      .catch(() => {});
  }
  try {
    maybePromptSilentSheet();
  } catch {
    /* ignore */
  }
  try {
    maybeFulfillChromeAiPending();
  } catch {
    /* ignore */
  }
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    lastTabKey = (tab && tab.id) + '|' + ((tab && tab.url) || '');
  } catch {
    /* ignore */
  }
  try {
    await maybeShowWelcome(st || lastStatus || { providers: [] });
  } catch {
    /* ignore */
  }
  send('selection_bar_ping')
    .then(async () => {
      if (autoQuoteOn) await syncQuotedSelectionFromStorage();
    })
    .catch(() => {});
  try {
    await maybeRunPendingAsk();
  } catch {
    /* ignore */
  }
  try {
    await maybeOpenFabTplNew();
    await maybeOpenFabTplImport();
  } catch {
    /* ignore */
  }
  try {
    await maybeRunPendingPageInterpret();
  } catch {
    /* ignore */
  }
  try {
    await syncUpdatePending();
  } catch {
    /* ignore */
  }
  if (wantsNewPageAuto()) maybeAutoPageInterpret().catch(() => {});
}

bootUi()
  .then(() => {
    globalThis.__lookonSidepanelAlive = 1;
    globalThis.__lookonSidepanelBoot = 'ready';
    const bootBanner = document.getElementById('lookonBootBanner');
    if (bootBanner) bootBanner.remove();
  })
  .catch((e) => {
    try {
      globalThis.__lookonLastErr = String((e && e.message) || e);
      note('启动失败：' + String((e && e.message) || e) + '（请关闭侧栏后重开）', 'err');
    } catch {
      /* ignore */
    }
  });
try {
  loadClipPrefs();
} catch (e) {
  console.error('[lookon] loadClipPrefs', e);
}
refreshPageCtxMeta().catch(() => {});
try {
  syncSendBtn();
} catch (e) {
  console.error('[lookon] syncSendBtn', e);
}
setInterval(() => {
  refreshPageCtxMeta().catch(() => {});
}, 4000);
let chipsResizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(chipsResizeTimer);
  chipsResizeTimer = setTimeout(() => paintChips(), 120);
});
try {
  chrome.tabs.onActivated.addListener(() => refreshPageCtxAndMaybeAuto());
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status !== 'complete' && !info.url) return;
    chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (tabs[0] && tabs[0].id === tabId) refreshPageCtxAndMaybeAuto();
    });
  });
} catch {
  /* ignore */
}
