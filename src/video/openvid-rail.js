/**
 * TED / Khan page rail — one light per subtitle cue.
 * Hover opens catalog panel: full list + multi-select ask.
 * Mirrors yt-rail.js; loads captions via openvid_rail_load.
 */
(() => {
  if (globalThis.__lookonOpenvidRailBooted) return;
  globalThis.__lookonOpenvidRailBooted = 1;

  const HOST_ID = 'lookon-openvid-rail-host';
  const PREF_KEY = 'lookon_openvid_sub_catalog';
  const MAX_DOTS = 320;
  const MAX_LIST = 400;
  const PEEK_MS = 150;
  const TIP_W = 720;
  const TIP_H = 560;

  /** @type {{ from: number, to?: number, content: string }[]} */
  let segments = [];
  /** @type {Set<number>} */
  let selected = new Set();
  let active = -1;
  let focusIdx = -1;
  let prefOn = true;
  let tipPinned = false;
  /** When true, catalog/rail do not auto-follow playback. */
  let followPaused = false;
  /** Ignore catalog scroll events caused by programmatic scrollIntoView. */
  let ignoreCatalogScroll = false;
  /** @type {number} generation token for seek/buffer loading UI */
  let seekLoadGen = 0;
  let seekLoadIndex = -1;
  /** @type {null | (() => void)} */
  let seekLoadCleanup = null;
  let lastAnchorIdx = -1;
  let root = null;
  /** @type {ShadowRoot | null} */
  let shadow = null;
  let railEl = null;
  let tipEl = null;
  let scrimEl = null;
  let hideTipTimer = 0;
  let bootGen = 0;
  let lastUrl = '';
  let tipBuiltFor = '';
  let lastPtr = { x: 0, y: 0 };
  let tplMenuOpen = false;
  const LANG_MODE_KEY = 'lookon_video_lang_mode';
  const NOTES_KEY = 'lookon_video_notes';
  /** @type {'orig'|'zh'|'bi'} */
  let langMode = 'orig';
  /** @type {Array<{ index: number, from: number, content: string }>} */
  let searchMatches = [];
  let searchCursor = -1;
  let searchQuery = '';
  let translating = false;
  let translateGen = 0;
  let loadingSegs = false;
  /** @type {{ done: number, total: number }} */
  let trProg = { done: 0, total: 0 };
  const CATALOG_STYLE_KEY = 'lookon_catalog_style';
  /** @type {'dot'|'bar'} */
  let railMark = 'dot';

  function applyRailMark() {
    if (!railEl) return;
    const mark = railMark === 'bar' ? 'bar' : 'dot';
    railEl.classList.toggle('is-mark-bar', mark === 'bar');
    railEl.classList.toggle('is-mark-dot', mark !== 'bar');
  }

  async function loadRailMark() {
    try {
      const data = await chrome.storage.local.get(CATALOG_STYLE_KEY);
      const raw = data[CATALOG_STYLE_KEY];
      const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      railMark = o.railMark === 'bar' ? 'bar' : 'dot';
    } catch {
      railMark = 'dot';
    }
    applyRailMark();
  }



  function L(key, vars) {
    const api = globalThis.LookonVideoRailI18n;
    if (api && typeof api.t === 'function') return api.t(key, vars);
    return key;
  }

  function parseOpenvidPage(href) {
    try {
      const u = new URL(String(href || location.href || ''));
      const host = u.hostname.replace(/^www\./i, '').toLowerCase();
      if (host === 'ted.com') {
        const m = u.pathname.match(/^\/talks\/([^/?#]+)/i);
        if (!m) return null;
        return { site: 'ted', id: decodeURIComponent(m[1]) };
      }
      if (host === 'khanacademy.org') {
        const path = u.pathname || '';
        if (!/\/(v|a|e|pt|x)\//i.test(path) && !/\/video\//i.test(path)) return null;
        const id = path.replace(/\/+/g, '/').replace(/^\/|\/$/g, '').slice(0, 180) || 'khan';
        return { site: 'khan', id };
      }
      return null;
    } catch {
      return null;
    }
  }

  function isVideoPage() {
    return !!parseOpenvidPage(location.href);
  }

  function pageKey() {
    const p = parseOpenvidPage(location.href);
    return p ? `${p.site}:${p.id}` : location.href;
  }

  function ts(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function clip(text, max) {
    const raw = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return '';
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max).replace(/\s+$/, '')}…`;
  }

  /** Latest time from cross-origin YouTube embeds (TED/Khan). */
  let ytIframeTime = -1;
  let ytIframeTimeAt = 0;
  let ytMsgBound = false;
  /** MAIN-world player bridge (shadow-DOM HLS + TED intro axis). */
  let bridgeTime = -1;
  let bridgeTimeAt = 0;
  let bridgePaused = true;
  let bridgeIntro = 0;
  let bridgeVia = '';
  let bridgeMsgBound = false;
  /** True after MAIN bridge has answered at least once (ready/time/seek_result). */
  let bridgeEverReady = false;
  /** MAIN-world probe fallback when iframe API is quiet. */
  let mainProbeTime = -1;
  let mainProbeAt = 0;
  let mainProbeInflight = false;
  /** @type {HTMLVideoElement | null} */
  let boundVideo = null;

  function postToPlayerBridge(type, extra) {
    const payload = { source: 'lookon-openvid-rail', type, ...(extra || {}) };
    try {
      window.postMessage(payload, location.origin);
    } catch {
      try {
        window.postMessage(payload, '*');
      } catch {
        /* ignore */
      }
    }
  }

  function bridgeFresh() {
    return bridgeTime >= 0 && Date.now() - bridgeTimeAt < 2500;
  }

  function bridgePlaying() {
    return (
      bridgeFresh() &&
      !bridgePaused &&
      (bridgeVia === 'video' || bridgeVia === 'yt_player' || bridgeVia === 'talkthrough')
    );
  }

  function bridgeHasClock() {
    return (
      bridgeFresh() &&
      (bridgeVia === 'video' || bridgeVia === 'yt_player' || bridgeVia === 'talkthrough')
    );
  }

  function bindPlayerBridge() {
    if (bridgeMsgBound) return;
    bridgeMsgBound = true;
    window.addEventListener('message', (ev) => {
      if (ev.source !== window) return;
      const data = ev.data;
      if (!data || data.source !== 'lookon-openvid-player') return;
      if (typeof data.intro === 'number' && data.intro >= 0) bridgeIntro = data.intro;
      if (data.type === 'ready' || data.type === 'time' || data.type === 'seek_result') {
        bridgeEverReady = true;
        if (data.via) bridgeVia = String(data.via);
        if (typeof data.paused === 'boolean') bridgePaused = data.paused;
        if (data.type === 'seek_result' && data.ok === false) return;
        const t = Number(data.t);
        if (Number.isFinite(t) && t >= 0) {
          bridgeTime = t;
          bridgeTimeAt = Date.now();
          if (prefOn && segments.length) syncActiveFromTime(t);
        }
      }
    });
    postToPlayerBridge('ping');
  }

  function videoEl() {
    const score = (v) => {
      if (!v) return -1;
      try {
        const r = v.getBoundingClientRect();
        const area = Math.max(0, r.width) * Math.max(0, r.height);
        const dur = Number(v.duration) || 0;
        const t = Number(v.currentTime) || 0;
        const playing = !v.paused && !v.ended ? 5e7 : 0;
        const alive = t > 0.25 ? 1e6 : 0;
        return playing + alive + area + (Number.isFinite(dur) && dur > 1 ? dur * 10 : 0);
      } catch {
        return 0;
      }
    };
    const list = [
      ...document.querySelectorAll('video.html5-main-video'),
      ...document.querySelectorAll('#movie_player video'),
      ...document.querySelectorAll('video'),
    ];
    const uniq = [...new Set(list)];
    uniq.sort((a, b) => score(b) - score(a));
    return uniq[0] || null;
  }

  function isTedHost() {
    try {
      return location.hostname.replace(/^www\./i, '').toLowerCase() === 'ted.com';
    } catch {
      return false;
    }
  }

  function isKhanHost() {
    try {
      return location.hostname.replace(/^www\./i, '').toLowerCase() === 'khanacademy.org';
    } catch {
      return false;
    }
  }

  /** Real playing media only — a paused poster <video> must not win over YT iframe. */
  function isLikelyActivePlayer(v) {
    if (!v) return false;
    const dur = Number(v.duration);
    const t = Number(v.currentTime) || 0;
    if (!v.paused && !v.ended) return true;
    if (Number.isFinite(dur) && dur > 5 && t > 0.5) return true;
    return false;
  }

  function collectDeep(root, selector, out) {
    if (!root) return out;
    try {
      root.querySelectorAll?.(selector)?.forEach((el) => out.push(el));
    } catch {
      /* ignore */
    }
    let nodes;
    try {
      nodes = root.querySelectorAll?.('*') || [];
    } catch {
      return out;
    }
    for (const el of nodes) {
      try {
        if (el.shadowRoot) collectDeep(el.shadowRoot, selector, out);
      } catch {
        /* closed shadow */
      }
    }
    return out;
  }

  const YT_IFRAME_SEL =
    'iframe[src*="youtube.com"], iframe[src*="youtube-nocookie.com"], iframe[src*="youtu.be"], iframe[data-src*="youtube.com"], iframe[data-src*="youtube-nocookie.com"], iframe[data-src*="youtu.be"]';

  function ytEmbedIframes() {
    // Khan often nests the YT embed inside open shadow / player chrome.
    return [...new Set(collectDeep(document, YT_IFRAME_SEL, []))];
  }

  function preferYtEmbed() {
    const frames = ytEmbedIframes();
    if (!frames.length) return false;
    // MAIN bridge owns live time (TED HLS / Khan YT.Player / Khan talkthrough).
    if (bridgePlaying()) return false;
    const v = videoEl();
    if (isTedHost()) {
      if (v && !v.paused && !v.ended) return false;
      // TED default player is HLS; YT is an alternate. Don't steal follow when bridge is live.
      if (bridgeHasClock()) return false;
      return true;
    }
    // Khan /pt/ talkthrough has no YT iframe player — never prefer embed.
    if (isKhanHost() && /\/pt\//i.test(location.pathname || '')) return false;
    // Khan /v/: page owns YT listening — follow via MAIN bridge.
    if (isKhanHost()) {
      if (bridgeHasClock()) return false;
      if (v && !v.paused && !v.ended) return false;
      return true;
    }
    return !isLikelyActivePlayer(v);
  }

  function postYtCommand(iframe, func, args) {
    try {
      iframe.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*',
      );
      return true;
    } catch {
      return false;
    }
  }

  /**
   * @returns {{ ready: boolean, reloading: boolean }}
   * ready=false + reloading=true means src was patched; wait for load before commands.
   */
  function ensureYtIframeApi(iframe) {
    if (!iframe) return { ready: false, reloading: false };
    let src = String(iframe.getAttribute('src') || iframe.getAttribute('data-src') || '');
    if (!src) return { ready: false, reloading: false };
    if (!iframe.getAttribute('src') && iframe.getAttribute('data-src')) {
      iframe.setAttribute('src', src);
    }
    try {
      const u = new URL(src, location.href);
      let changed = false;
      if (u.searchParams.get('enablejsapi') !== '1') {
        u.searchParams.set('enablejsapi', '1');
        changed = true;
      }
      if (!u.searchParams.get('origin')) {
        u.searchParams.set('origin', location.origin);
        changed = true;
      }
      if (changed) {
        const next = u.toString();
        if (iframe.dataset.lookonYtApiSrc !== next) {
          iframe.dataset.lookonYtApiSrc = next;
          iframe.dataset.lookonYtApi = 'pending';
          iframe.addEventListener(
            'load',
            () => {
              iframe.dataset.lookonYtApi = '1';
              try {
                iframe.contentWindow?.postMessage(
                  JSON.stringify({ event: 'listening', id: 1, channel: 'lookon' }),
                  '*',
                );
              } catch {
                /* ignore */
              }
              const pending = Number(iframe.dataset.lookonYtPendingSeek);
              if (Number.isFinite(pending) && pending >= 0) {
                postYtCommand(iframe, 'seekTo', [pending, true]);
                postYtCommand(iframe, 'playVideo', []);
                delete iframe.dataset.lookonYtPendingSeek;
              }
            },
            { once: true },
          );
          iframe.setAttribute('src', next);
          return { ready: false, reloading: true };
        }
      }
      iframe.dataset.lookonYtApi = '1';
      return { ready: true, reloading: false };
    } catch {
      iframe.dataset.lookonYtApi = '1';
      return { ready: true, reloading: false };
    }
  }

  function kickYtIframeListening() {
    for (const iframe of ytEmbedIframes()) {
      const st = ensureYtIframeApi(iframe);
      if (st.reloading) continue;
      try {
        iframe.contentWindow?.postMessage(
          JSON.stringify({ event: 'listening', id: 1, channel: 'lookon' }),
          '*',
        );
      } catch {
        /* ignore */
      }
    }
  }

  /** YT often stops infoDelivery until polled — needed for Khan follow. */
  function pollYtCurrentTime() {
    for (const iframe of ytEmbedIframes()) {
      const st = ensureYtIframeApi(iframe);
      if (st.reloading) continue;
      postYtCommand(iframe, 'getCurrentTime', []);
    }
  }

  function bindYtIframeTimeWatch() {
    if (ytMsgBound) return;
    ytMsgBound = true;
    window.addEventListener('message', (ev) => {
      try {
        const origin = String(ev.origin || '');
        if (!/youtube\.com|youtube-nocookie\.com|youtu\.be/i.test(origin)) return;
        let data = ev.data;
        if (typeof data === 'string') {
          if (data.charAt(0) !== '{' && data.charAt(0) !== '[') return;
          data = JSON.parse(data);
        }
        if (!data || typeof data !== 'object') return;
        const evName = String(data.event || '');
        if (evName === 'onReady' || evName === 'initialDelivery') {
          kickYtIframeListening();
        }
        const info = data.info && typeof data.info === 'object' ? data.info : data;
        const t = Number(info.currentTime);
        if (!Number.isFinite(t) || t < 0) return;
        ytIframeTime = t;
        ytIframeTimeAt = Date.now();
        if (prefOn && segments.length) syncActiveFromTime(t);
      } catch {
        /* ignore */
      }
    });
  }

  function seekYtIframes(sec) {
    const t = Math.max(0, Number(sec) || 0);
    const frames = ytEmbedIframes();
    let n = 0;
    for (const iframe of frames) {
      try {
        const st = ensureYtIframeApi(iframe);
        if (st.reloading) {
          // Command would be lost mid-reload — queue for onload.
          iframe.dataset.lookonYtPendingSeek = String(t);
          n += 1;
          continue;
        }
        postYtCommand(iframe, 'seekTo', [t, true]);
        postYtCommand(iframe, 'playVideo', []);
        ytIframeTime = t;
        ytIframeTimeAt = Date.now();
        n += 1;
      } catch {
        /* ignore */
      }
    }
    return n > 0;
  }

  function readPlaybackTime() {
    const ytFresh = ytIframeTime >= 0 && Date.now() - ytIframeTimeAt < 5000;
    const mainFresh = mainProbeTime >= 0 && Date.now() - mainProbeAt < 2500;
    const v = videoEl();
    const playingLocal = !!(v && !v.paused && !v.ended);

    // Bridge owns talk-relative time (TED intro / Khan YT.Player / talkthrough).
    if (bridgePlaying() || (bridgeHasClock() && !preferYtEmbed())) {
      return bridgeTime;
    }

    // TED/Khan: YT embed may be the real player; ignore dormant <video>.
    if (preferYtEmbed()) {
      if (ytFresh) return ytIframeTime;
      if (bridgeFresh()) return bridgeTime;
      if (mainFresh && mainProbeTime >= 0) return mainProbeTime;
      if (playingLocal) return Number(v.currentTime) || 0;
      return ytIframeTime >= 0 ? ytIframeTime : bridgeFresh() ? bridgeTime : mainProbeTime >= 0 ? mainProbeTime : -1;
    }
    if (bridgeHasClock()) return bridgeTime;
    if (isLikelyActivePlayer(v) && v) return Number(v.currentTime) || 0;
    if (ytFresh) return ytIframeTime;
    if (mainFresh) return mainProbeTime;
    if (v) return Number(v.currentTime) || 0;
    return ytIframeTime >= 0 ? ytIframeTime : bridgeFresh() ? bridgeTime : mainProbeTime >= 0 ? mainProbeTime : -1;
  }

  let mainProbeNextAt = 0;
  function probeMainWorldTime() {
    if (mainProbeInflight) return;
    if (Date.now() < mainProbeNextAt) return;
    // Only needed when local follow sources are weak.
    const ytFresh = ytIframeTime >= 0 && Date.now() - ytIframeTimeAt < 4000;
    if (isLikelyActivePlayer(videoEl()) || (preferYtEmbed() && ytFresh)) return;
    mainProbeInflight = true;
    mainProbeNextAt = Date.now() + 900;
    runtimeSend({ type: 'openvid_probe_time', payload: {} })
      .then((res) => {
        mainProbeInflight = false;
        if (!res || res.ok === false) return;
        const t = Number(res.t);
        if (!Number.isFinite(t) || t < 0) return;
        // video_weak at 0 with YT frames is not trustworthy.
        if (res.via === 'video_weak' && t < 0.2 && Number(res.ytFrames) > 0) return;
        mainProbeTime = t;
        mainProbeAt = Date.now();
        if (prefOn && segments.length) syncActiveFromTime(t);
      })
      .catch(() => {
        mainProbeInflight = false;
      });
  }

  function normalizeLangMode(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (s === 'zh' || s === 'bi') return s;
    return 'orig';
  }

  function segmentLineText(s) {
    const orig = String(s?.content || '');
    const zh = String(s?.contentZh || '');
    if (langMode === 'zh') return zh || orig;
    if (langMode === 'bi' && zh && zh !== orig) return `${orig}\n${zh}`;
    return orig;
  }

  function findMatches(query) {
    const q = String(query || '').trim();
    if (!q) return [];
    const terms = q
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!terms.length) return [];
    const out = [];
    for (let i = 0; i < segments.length; i += 1) {
      const s = segments[i];
      const hay = `${String(s.content || '')}\n${String(s.contentZh || '')}`.toLowerCase();
      if (!terms.every((t) => hay.includes(t))) continue;
      out.push({ index: i, from: Number(s.from) || 0, content: String(s.content || '') });
    }
    return out;
  }

  function nextSearchMatch(dir) {
    if (!searchMatches.length) return -1;
    const d = dir < 0 ? -1 : 1;
    if (searchCursor < 0) return d > 0 ? 0 : searchMatches.length - 1;
    let n = searchCursor + d;
    if (n < 0) n = searchMatches.length - 1;
    if (n >= searchMatches.length) n = 0;
    return n;
  }

  function notesVideoKey() {
    const key = pageKey();
    return key && key !== location.href ? `openvid:${key}` : '';
  }

  async function loadLangMode() {
    try {
      const data = await chrome.storage.local.get(LANG_MODE_KEY);
      langMode = normalizeLangMode(data[LANG_MODE_KEY]);
    } catch {
      langMode = 'orig';
    }
  }

  function syncLangButtons() {
    if (!tipEl) return;
    tipEl.querySelectorAll('[data-act^="lang-"]').forEach((btn) => {
      const mode = String(btn.getAttribute('data-act') || '').replace(/^lang-/, '');
      const on = mode === langMode;
      btn.classList.toggle('is-on', on);
      btn.classList.toggle('is-checked', on);
    });
  }

  function syncProvButtons() {
    if (!tipEl) return;
    const trApi = globalThis.LookonVideoRailTranslate;
    const cur =
      trApi && typeof trApi.getProvider === 'function' ? trApi.getProvider() : 'auto';
    tipEl.querySelectorAll('[data-act^="tr-prov-"]').forEach((btn) => {
      const id = String(btn.getAttribute('data-act') || '').replace(/^tr-prov-/, '');
      btn.classList.toggle('is-checked', id === cur);
    });
  }

  function cueNeedsZh(s) {
    const content = String(s?.content || '').trim();
    if (!content) return false;
    if (String(s?.contentZh || '').trim()) return false;
    const cjk = (content.match(/[\u4e00-\u9fff]/g) || []).length;
    if (cjk >= 2) {
      const letters = (content.match(/[A-Za-z]/g) || []).length;
      if (cjk >= letters) return false;
    }
    return true;
  }

  function countNeedZh() {
    const cap = Math.min(segments.length, 800);
    let n = 0;
    for (let i = 0; i < cap; i += 1) if (cueNeedsZh(segments[i])) n += 1;
    return n;
  }

  async function setLangMode(mode) {
    const next = normalizeLangMode(mode);
    const prev = langMode;
    langMode = next;
    // Soft switch: update texts in place — full tip rebuild feels laggy on long catalogs.
    tipBuiltFor = `${segments.length}:${lastUrl}:${langMode}:${L('exportSubs')}`;
    syncLangButtons();
    if (tipIsOpen()) paintCatalogTexts();
    try {
      void chrome.storage.local.set({ [LANG_MODE_KEY]: langMode });
    } catch {
      /* ignore */
    }
    if (langMode === 'orig') {
      translateGen += 1; // cancel in-flight run
      translating = false;
      paintTranslateProgress(0, 0);
      return;
    }
    // zh ↔ bi is display-only when nothing left to translate, or a run is already going.
    if (!countNeedZh()) {
      paintTranslateProgress(0, 0);
      if (
        prev === 'orig' &&
        segments.length &&
        !segments.some((s) => String(s?.contentZh || '').trim())
      ) {
        flashToast(L('alreadyZh') || '字幕已是中文，无需再译');
      }
      return;
    }
    // Display-only zh↔bi while in flight; re-click same mode may retry after quota fail.
    if (translating && (prev === 'zh' || prev === 'bi') && prev !== next) return;
    ensureRailTranslations().catch(() => {});
  }

  function parseTranslateBatchAnswer(raw) {
    const text = String(raw || '').trim();
    if (!text) return [];
    let jsonText = text;
    const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
    if (fence) jsonText = fence[1].trim();
    const start = jsonText.indexOf('[');
    const end = jsonText.lastIndexOf(']');
    if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      return [];
    }
    if (!Array.isArray(parsed)) return [];
    const out = [];
    for (const row of parsed) {
      const i = Number(row?.i ?? row?.index);
      const zh = String(row?.zh ?? row?.text ?? '').trim();
      if (!Number.isFinite(i) || i < 0 || !zh) continue;
      out.push({ i, zh });
    }
    return out;
  }

  function translateTargetCode() {
    const api = globalThis.LookonVideoRailTranslate;
    if (api && typeof api.targetLangCode === 'function') return api.targetLangCode();
    return 'zh-CN';
  }

  function cacheKeyForVideo(id) {
    return `openvid:${id}:${translateTargetCode()}`;
  }

  async function persistTranslationMap(id, map) {
    try {
      const data = await chrome.storage.local.get('lookon_video_translation_cache');
      const bag =
        data.lookon_video_translation_cache &&
        typeof data.lookon_video_translation_cache === 'object'
          ? { ...data.lookon_video_translation_cache }
          : {};
      bag[cacheKeyForVideo(id)] = {
        at: Date.now(),
        map: { ...map },
        target: translateTargetCode(),
      };
      await chrome.storage.local.set({ lookon_video_translation_cache: bag });
    } catch {
      /* ignore */
    }
  }

  async function translateBatchRowsViaChat(batch) {
    const target =
      (globalThis.LookonVideoRailTranslate &&
        globalThis.LookonVideoRailTranslate.targetLangLabel &&
        globalThis.LookonVideoRailTranslate.targetLangLabel()) ||
      '简体中文';
    const lines = batch.map(
      (b) => `${b.index}\t${String(b.content || '').replace(/\s+/g, ' ').trim()}`,
    );
    const prompt = `将下列字幕译成${target}。只输出 JSON 数组，不要 markdown，不要解释。格式：[{"i":数字,"zh":"译文"}]。i 必须与左侧序号一致。\n\n${lines.join('\n')}`;
    const res = await runtimeSend({
      type: 'chat',
      payload: {
        freeAsk: true,
        question: prompt,
        title: '字幕翻译',
        text: '',
      },
    });
    return parseTranslateBatchAnswer(String(res?.answer || res?.content || '').trim());
  }

  async function translateBatchRows(batch) {
    const api = globalThis.LookonVideoRailTranslate;
    const prov = api && typeof api.getProvider === 'function' ? api.getProvider() : 'auto';
    // LLM only when user explicitly picks AI — auto/Google/MyMemory must not hang on chat.
    if (prov === 'llm') return translateBatchRowsViaChat(batch);
    if (api && typeof api.translateBatch === 'function') {
      const freeRows = await api.translateBatch(batch);
      if (freeRows.some((r) => r && r.useLlm)) return translateBatchRowsViaChat(batch);
      return freeRows.filter((r) => r && Number.isFinite(r.i) && r.i >= 0 && r.zh);
    }
    return [];
  }

  function paintRailChip() {
    if (!shadow || !railEl || railEl.hidden) {
      shadow?.querySelector('.rail-chip')?.remove();
      return;
    }
    const msg = loadingSegs
      ? L('loadingSubs')
      : trProg.total > 0
        ? L('translatingProgress', { done: trProg.done, total: trProg.total })
        : '';
    let chip = shadow.querySelector('.rail-chip');
    if (!msg) {
      chip?.remove();
      return;
    }
    if (!chip) {
      chip = document.createElement('div');
      chip.className = 'rail-chip';
      railEl.prepend(chip);
    }
    chip.textContent = msg;
  }

  function paintTranslateProgress(done, total) {
    trProg = {
      done: Math.max(0, Number(done) || 0),
      total: Math.max(0, Number(total) || 0),
    };
    if (tipEl && tipIsOpen()) {
      let bar = tipEl.querySelector('.tip-tr-progress');
      if (trProg.total <= 0) {
        bar?.remove();
      } else {
        if (!bar) {
          bar = document.createElement('div');
          bar.className = 'tip-tr-progress';
          const head = tipEl.querySelector('.tip-head');
          if (head) head.after(bar);
          else tipEl.prepend(bar);
        }
        const pct = Math.max(
          0,
          Math.min(100, Math.round((trProg.done / Math.max(1, trProg.total)) * 100)),
        );
        bar.replaceChildren();
        const lab = document.createElement('span');
        lab.textContent = L('translatingProgress', {
          done: trProg.done,
          total: trProg.total,
        });
        const fill = document.createElement('i');
        fill.style.width = `${pct}%`;
        bar.append(lab, fill);
      }
    }
    paintRailChip();
  }

  function paintCatalogTexts() {
    if (!tipEl) return;
    const catalog = tipEl.querySelector('.tip-catalog');
    if (!catalog) return;
    catalog.querySelectorAll('.tip-row').forEach((row) => {
      const i = Number(row.dataset.i);
      const s = segments[i];
      if (!s) return;
      row.classList.toggle('is-bi', langMode === 'bi');
      const body = row.querySelector('.tip-row-body');
      if (!body) return;
      const qEl = body.querySelector('.tip-row-q');
      let zhEl = body.querySelector('.tip-row-zh');
      if (langMode === 'bi') {
        if (qEl) qEl.textContent = String(s.content || '');
        const zh = String(s.contentZh || '').trim();
        if (zh && zh !== String(s.content || '').trim()) {
          if (!zhEl) {
            zhEl = document.createElement('p');
            zhEl.className = 'tip-row-zh';
            body.append(zhEl);
          }
          zhEl.textContent = zh;
        } else if (zhEl) {
          zhEl.remove();
        }
      } else {
        if (zhEl) zhEl.remove();
        if (qEl) qEl.textContent = segmentLineText(s);
      }
    });
    paintDetail();
    if (trProg.total > 0) paintTranslateProgress(trProg.done, trProg.total);
  }

  async function ensureRailTranslations() {
    if (langMode === 'orig' || !segments.length) return;
    const gen = ++translateGen;
    translating = true;
    segments = await mergeCachedZh(segments);
    if (gen !== translateGen) return;
    paintCatalogTexts();
    const need = [];
    const cap = Math.min(segments.length, 800);
    for (let i = 0; i < cap; i += 1) {
      if (!cueNeedsZh(segments[i])) continue;
      need.push({ index: i, content: String(segments[i]?.content || '').trim() });
    }
    if (!need.length) {
      translating = false;
      paintTranslateProgress(0, 0);
      paintCatalogTexts();
      return;
    }
    const id = pageKey();
    if (!id || id === location.href) {
      translating = false;
      flashToast(L('translateNoVideo'));
      return;
    }
    // Near-playhead first, then remaining by index — finish the whole list.
    const around = active >= 0 ? active : focusIdx >= 0 ? focusIdx : 0;
    const near = need
      .filter((n) => Math.abs(n.index - around) <= 40)
      .sort((a, b) => Math.abs(a.index - around) - Math.abs(b.index - around) || a.index - b.index);
    const nearSet = new Set(near.map((n) => n.index));
    const rest = need.filter((n) => !nearSet.has(n.index)).sort((a, b) => a.index - b.index);
    const queue = [...near, ...rest];
    paintTranslateProgress(0, queue.length);
    flashToast(L('translatingProgress', { done: 0, total: queue.length }));
    try {
      /** @type {Record<string, string>} */
      const map = {};
      for (let i = 0; i < segments.length; i += 1) {
        const zh = String(segments[i]?.contentZh || '').trim();
        if (zh) map[String(i)] = zh;
      }
      const batchSize = 10;
      let done = 0;
      let gotAny = false;
      let failStreak = 0;
      for (let i = 0; i < queue.length; i += batchSize) {
        if (gen !== translateGen || langMode === 'orig') break;
        const batch = queue.slice(i, i + batchSize);
        let rows = await translateBatchRows(batch);
        if (!rows.length && batch.length > 1) {
          const mid = Math.ceil(batch.length / 2);
          const left = await translateBatchRows(batch.slice(0, mid));
          const right = await translateBatchRows(batch.slice(mid));
          rows = [...left, ...right];
        }
        if (!rows.length) {
          failStreak += 1;
          flashToast(L('translateBatchFail', { done, total: queue.length }));
          paintTranslateProgress(done, queue.length);
          // Soft skip; keep going so one bad pack doesn't abort the rest.
          if (failStreak >= 8) break;
          continue;
        }
        failStreak = 0;
        gotAny = true;
        for (const row of rows) map[String(row.i)] = row.zh;
        segments = segments.map((s, idx) => {
          const zh = map[String(idx)];
          return zh ? { ...s, contentZh: zh } : s;
        });
        done = Object.keys(map).filter((k) => {
          const idx = Number(k);
          return queue.some((q) => q.index === idx);
        }).length;
        // Also count cues that were already cached before this run.
        done = Math.max(
          done,
          queue.filter((q) => String(segments[q.index]?.contentZh || '').trim()).length,
        );
        await persistTranslationMap(id, map);
        paintTranslateProgress(Math.min(queue.length, done), queue.length);
        paintCatalogTexts();
      }
      if (gen === translateGen) {
        flashToast(
          gotAny
            ? langMode === 'bi'
              ? L('translateDoneBi')
              : L('translateDone')
            : L('translateFail'),
        );
      }
    } finally {
      if (gen === translateGen) {
        translating = false;
        paintTranslateProgress(0, 0);
        paintCatalogTexts();
      }
    }
  }

  async function saveTimestampNote(text) {
    const key = notesVideoKey();
    const body = String(text || '').trim().slice(0, 2000);
    if (!key || !body) return false;
    const v = videoEl();
    const t = Math.max(0, Number(v?.currentTime) || (segments[focusIdx]?.from ?? 0) || 0);
    let bag = {};
    try {
      const data = await chrome.storage.local.get(NOTES_KEY);
      bag = data[NOTES_KEY] && typeof data[NOTES_KEY] === 'object' ? data[NOTES_KEY] : {};
    } catch {
      bag = {};
    }
    const list = Array.isArray(bag[key]) ? bag[key].slice() : [];
    list.unshift({
      id: `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      t,
      text: body,
      createdAt: Date.now(),
    });
    bag[key] = list.slice(0, 100);
    try {
      await chrome.storage.local.set({ [NOTES_KEY]: bag });
    } catch {
      return false;
    }
    flashToast(`已加时间戳 ${ts(t)} · 打开侧栏字幕区可查看`);
    return true;
  }

  async function pushNotesToPortal() {
    const key = notesVideoKey();
    let notes = [];
    try {
      const data = await chrome.storage.local.get(NOTES_KEY);
      const bag = data[NOTES_KEY] && typeof data[NOTES_KEY] === 'object' ? data[NOTES_KEY] : {};
      notes = Array.isArray(bag[key]) ? bag[key] : [];
    } catch {
      notes = [];
    }
    if (!notes.length) {
      flashToast(L('noNotes') || '暂无笔记');
      return false;
    }
    const title = document.title.replace(/\s*[-–—|].*$/, '') || pageKey() || 'openvid';
    const Exp = globalThis.LookonExport;
    const body = Exp
      ? Exp.formatSubtitleNotesMarkdown({ title, url: location.href, notes })
      : notes.map((n) => `[${ts(n.t)}] ${n.text}`).join('\n');
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'clip_page',
        payload: {
          kind: 'subtitle_note',
          mode: 'summary',
          title,
          url: location.href,
          summary: String(notes[0]?.text || '').slice(0, 200),
          body,
          notes,
          sourceMeta: { platform: 'openvid', pageKey: pageKey() },
          openPortal: false,
        },
      });
      if (!res || !res.ok) {
        flashToast(L('clipPortalFail') || '推送失败');
        return false;
      }
      flashToast(L('clipPortalOk') || `已入队（待同步 ${res.pending || 1}）`);
      return true;
    } catch {
      flashToast(L('clipPortalFail') || '推送失败');
      return false;
    }
  }

  function safeExportStem(name) {
    return String(name || 'subtitles')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'subtitles';
  }

  function segmentsExportBody(kind) {
    const mode = langMode;
    const lines = [];
    if (kind === 'srt') {
      let n = 0;
      for (const s of segments) {
        const from = Number(s?.from);
        if (!Number.isFinite(from)) continue;
        const to =
          Number.isFinite(Number(s.to)) && Number(s.to) > from
            ? Number(s.to)
            : from + Math.max(1.2, String(s?.content || '').length * 0.06);
        const orig = String(s?.content || '').trim();
        const zh = String(s?.contentZh || '').trim();
        let body = orig;
        if (mode === 'zh') body = zh || orig;
        else if (mode === 'bi' && zh && zh !== orig) body = `${orig}\n${zh}`;
        if (!body) continue;
        n += 1;
        const clock = (sec) => {
          const totalMs = Math.max(0, Math.round(sec * 1000));
          const h = Math.floor(totalMs / 3600000);
          const m = Math.floor((totalMs % 3600000) / 60000);
          const s2 = Math.floor((totalMs % 60000) / 1000);
          const ms = totalMs % 1000;
          return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s2).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
        };
        lines.push(`${n}\n${clock(from)} --> ${clock(to)}\n${body}`);
      }
      return lines.join('\n\n') + (lines.length ? '\n' : '');
    }
    for (const s of segments) {
      const from = Number(s?.from);
      if (!Number.isFinite(from)) continue;
      const orig = String(s?.content || '').trim();
      const zh = String(s?.contentZh || '').trim();
      let body = orig;
      if (mode === 'zh') body = zh || orig;
      else if (mode === 'bi' && zh && zh !== orig) body = `${orig} / ${zh}`;
      if (!body) continue;
      lines.push(`[${ts(from)}] ${body}`);
    }
    return lines.join('\n') + (lines.length ? '\n' : '');
  }

  async function runExportDownload(kind, filename) {
    const body = segmentsExportBody(kind);
    if (!body) {
      flashToast(L('noExport'));
      return false;
    }
    const stem = safeExportStem(filename);
    const name = stem.toLowerCase().endsWith(`.${kind}`) ? stem : `${stem}.${kind}`;
    const mime =
      kind === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/plain;charset=utf-8';
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: name,
          types: [
            {
              description: kind.toUpperCase(),
              accept: { [mime.split(';')[0]]: [`.${kind}`] },
            },
          ],
        });
        const writable = await handle.createWritable();
        await writable.write(body);
        await writable.close();
        flashToast(L('saved'));
        return true;
      } catch (e) {
        if (String(e?.name || '') === 'AbortError') return false;
      }
    }
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    flashToast(L('downloadStarted'));
    return true;
  }

  async function runExportClipboard(kind) {
    const body = segmentsExportBody(kind);
    if (!body) {
      flashToast(L('noExport'));
      return false;
    }
    try {
      await navigator.clipboard.writeText(body);
      flashToast(L('copiedClip'));
      return true;
    } catch {
      flashToast(L('copyFail'));
      return false;
    }
  }

  function closeExportPop() {
    tipEl?.querySelector('.tip-export-pop')?.remove();
  }

  function openExportPop() {
    if (!tipEl || !segments.length) {
      flashToast(L('noSubs'));
      return;
    }
    tipPinned = true;
    closeExportPop();
    const pop = document.createElement('div');
    pop.className = 'tip-export-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', L('exportSubs'));
    const defaultName = safeExportStem(
      document.title.replace(/\s*[-–—|].*$/, '') || pageKey() || 'openvid',
    );
    pop.innerHTML = `
      <div class="tip-export-card">
        <h3>${L('exportSubs')}</h3>
        <fieldset class="tip-export-fmt">
          <legend>${L('exportFmt')}</legend>
          <label><input type="radio" name="lookonExportFmt" value="srt" checked /> SRT</label>
          <label><input type="radio" name="lookonExportFmt" value="txt" /> TXT</label>
          <label><input type="radio" name="lookonExportFmt" value="md" /> MD</label>
          <label><input type="radio" name="lookonExportFmt" value="notes" /> ${L('exportNotes') || '笔记 MD'}</label>
        </fieldset>
        <fieldset class="tip-export-where">
          <legend>${L('exportWhere')}</legend>
          <label><input type="radio" name="lookonExportWhere" value="download" checked /> ${L('exportDownload')}</label>
          <label><input type="radio" name="lookonExportWhere" value="clipboard" /> ${L('exportClipboard')}</label>
        </fieldset>
        <label class="tip-export-name">${L('exportFilename')}
          <input type="text" maxlength="80" value="${defaultName.replace(/"/g, '&quot;')}" />
        </label>
        <div class="tip-export-acts">
          <button type="button" data-act="cancel">${L('cancel')}</button>
          <button type="button" class="primary" data-act="save">${L('save')}</button>
        </div>
      </div>
    `;
    pop.addEventListener('click', (e) => {
      if (e.target === pop) closeExportPop();
    });
    pop.querySelector('[data-act="cancel"]')?.addEventListener('click', (e) => {
      e.preventDefault();
      closeExportPop();
    });
    pop.querySelector('[data-act="save"]')?.addEventListener('click', async (e) => {
      e.preventDefault();
      const fmt =
        /** @type {HTMLInputElement|null} */ (pop.querySelector('input[name="lookonExportFmt"]:checked'))
          ?.value || 'srt';
      const where =
        /** @type {HTMLInputElement|null} */ (pop.querySelector('input[name="lookonExportWhere"]:checked'))
          ?.value || 'download';
      const name =
        /** @type {HTMLInputElement|null} */ (pop.querySelector('.tip-export-name input'))?.value ||
        defaultName;
      if (fmt === 'md' || fmt === 'notes') {
        await runLookonMdExport(fmt, name, where);
      } else if (where === 'clipboard') await runExportClipboard(fmt === 'txt' ? 'txt' : 'srt');
      else await runExportDownload(fmt === 'txt' ? 'txt' : 'srt', name);
      closeExportPop();
    });
    tipEl.appendChild(pop);
  }

  async function runLookonMdExport(fmt, filename, where) {
    const Exp = globalThis.LookonExport;
    if (!Exp) {
      flashToast(L('noExport'));
      return false;
    }
    let body = '';
    const title = document.title.replace(/\s*[-–—|].*$/, '') || pageKey() || 'openvid';
    if (fmt === 'notes') {
      let notes = [];
      try {
        const key = notesVideoKey();
        const data = await chrome.storage.local.get(NOTES_KEY);
        const bag = data[NOTES_KEY] && typeof data[NOTES_KEY] === 'object' ? data[NOTES_KEY] : {};
        notes = Array.isArray(bag[key]) ? bag[key] : [];
      } catch {
        notes = [];
      }
      if (!notes.length) {
        flashToast(L('noNotes') || '暂无笔记');
        return false;
      }
      body = Exp.formatSubtitleNotesMarkdown({
        title,
        url: location.href,
        notes,
      });
    } else {
      const txt = segmentsExportBody('txt');
      if (!txt) {
        flashToast(L('noExport'));
        return false;
      }
      body = Exp.formatClipMarkdown({
        title,
        url: location.href,
        kind: 'page_summary',
        body: txt,
        summary: clip(title, 120),
      });
    }
    const stem = safeExportStem(filename || title);
    const name = stem.toLowerCase().endsWith('.md') ? stem : `${stem}.md`;
    if (where === 'clipboard') {
      try {
        await navigator.clipboard.writeText(body);
        flashToast(L('copiedClip'));
        return true;
      } catch {
        flashToast(L('copyFail'));
        return false;
      }
    }
    Exp.downloadText(name, body, 'text/markdown;charset=utf-8');
    flashToast(L('downloadStarted'));
    return true;
  }

  function paintSearchSummary() {
    const countEl = tipEl?.querySelector('.tip-search-count');
    const metaEl = tipEl?.querySelector('.tip-search-meta');
    const kicker = tipEl?.querySelector('.tip-kicker');
    if (countEl) {
      countEl.textContent = searchQuery
        ? searchMatches.length
          ? `${searchCursor + 1}/${searchMatches.length}`
          : L('searchNone')
        : '';
      countEl.title = searchQuery
        ? searchMatches.length
          ? L('searchHitTitle', { n: searchMatches.length })
          : L('searchNoneTitle')
        : '';
    }
    if (metaEl) {
      if (!searchQuery) {
        metaEl.hidden = true;
        metaEl.textContent = '';
      } else if (!searchMatches.length) {
        metaEl.hidden = false;
        metaEl.textContent = L('searchNoneTitle');
      } else {
        metaEl.hidden = false;
        metaEl.textContent = L('searchMeta', {
          n: searchMatches.length,
          i: searchCursor + 1,
        });
      }
    }
    if (kicker) {
      const bits = [L('segCount', { n: segments.length })];
      if (searchQuery) {
        bits.push(
          searchMatches.length
            ? L('foundCount', { n: searchMatches.length })
            : L('foundNone'),
        );
      }
      if (followPaused) bits.push(L('followPaused'));
      kicker.textContent = bits.join(' · ');
    }
  }

  function applySearchHits(query) {
    const prevInput = tipEl?.querySelector('.tip-search-row input');
    const keepFocus = document.activeElement === prevInput;
    const caret = keepFocus ? prevInput.selectionStart : null;
    searchQuery = String(query || '').trim();
    searchMatches = findMatches(searchQuery);
    searchCursor = searchMatches.length ? 0 : -1;
    if (tipIsOpen()) {
      tipBuiltFor = '';
      buildTipShell(true);
      const input = tipEl?.querySelector('.tip-search-row input');
      if (input) {
        input.value = searchQuery;
        if (keepFocus) {
          try {
            input.focus();
            if (caret != null) input.setSelectionRange(caret, caret);
          } catch {
            /* ignore */
          }
        }
      }
    } else {
      paintSearchSummary();
    }
    if (searchMatches[0]) {
      const hit = searchMatches[0];
      focusIdx = hit.index;
      const row = tipEl?.querySelector(`.tip-row[data-i="${hit.index}"]`);
      try {
        row?.scrollIntoView({ block: 'nearest' });
      } catch {
        /* ignore */
      }
    }
  }

  function jumpSearch(dir) {
    if (!searchMatches.length) return;
    searchCursor = nextSearchMatch(dir);
    const hit = searchMatches[searchCursor];
    if (!hit) return;
    paintSearchSummary();
    tipEl?.querySelectorAll('.tip-row.is-hit-on').forEach((r) => r.classList.remove('is-hit-on'));
    const row = tipEl?.querySelector(`.tip-row[data-i="${hit.index}"]`);
    row?.classList.add('is-hit-on');
    try {
      row?.scrollIntoView({ block: 'nearest' });
    } catch {
      /* ignore */
    }
    focusIdx = hit.index;
    active = hit.index;
    seekLocal(hit.from, { index: hit.index });
    paintCatalogFocus({ skipScroll: true });
  }

  function setSeekLoading(on, { index = -1 } = {}) {
    const active = !!on;
    if (active && index >= 0) seekLoadIndex = index;
    if (!active) seekLoadIndex = -1;
    tipEl?.classList.toggle('is-loading', active);
    railEl?.classList.toggle('is-loading', active);
    tipEl?.querySelectorAll('.tip-row.is-loading').forEach((row) => {
      row.classList.remove('is-loading');
    });
    railEl?.querySelectorAll('.rail-dot.is-loading').forEach((btn) => {
      btn.classList.remove('is-loading');
    });
    const markIdx = active ? (index >= 0 ? index : seekLoadIndex) : -1;
    if (markIdx >= 0) {
      tipEl?.querySelector(`.tip-row[data-i="${markIdx}"]`)?.classList.add('is-loading');
      railEl?.querySelector(`.rail-dot[data-i="${markIdx}"]`)?.classList.add('is-loading');
    }
  }

  function clearSeekLoadingWatch() {
    if (seekLoadCleanup) {
      try {
        seekLoadCleanup();
      } catch {
        /* ignore */
      }
      seekLoadCleanup = null;
    }
  }

  function watchSeekBuffer(v, gen, index) {
    clearSeekLoadingWatch();
    if (!v) {
      setSeekLoading(false);
      return;
    }

    const done = () => {
      if (gen !== seekLoadGen) return;
      // Still buffering / seeking — keep spinner.
      if (v.seeking || v.readyState < 3) {
        setSeekLoading(true, { index });
        return;
      }
      clearSeekLoadingWatch();
      setSeekLoading(false);
    };

    const onWaiting = () => {
      if (gen !== seekLoadGen) return;
      setSeekLoading(true, { index });
    };
    const onProgress = () => done();
    const onSeeked = () => done();
    const onCanPlay = () => done();
    const onPlaying = () => done();
    const onLoadedData = () => done();

    v.addEventListener('waiting', onWaiting);
    v.addEventListener('seeking', onWaiting);
    v.addEventListener('seeked', onSeeked);
    v.addEventListener('canplay', onCanPlay);
    v.addEventListener('playing', onPlaying);
    v.addEventListener('loadeddata', onLoadedData);
    v.addEventListener('progress', onProgress);

    const timer = setInterval(done, 280);
    const hardStop = setTimeout(() => {
      if (gen !== seekLoadGen) return;
      clearSeekLoadingWatch();
      setSeekLoading(false);
    }, 20_000);

    seekLoadCleanup = () => {
      clearInterval(timer);
      clearTimeout(hardStop);
      v.removeEventListener('waiting', onWaiting);
      v.removeEventListener('seeking', onWaiting);
      v.removeEventListener('seeked', onSeeked);
      v.removeEventListener('canplay', onCanPlay);
      v.removeEventListener('playing', onPlaying);
      v.removeEventListener('loadeddata', onLoadedData);
      v.removeEventListener('progress', onProgress);
    };

    // Immediate check — long-range seeks usually need a brief load.
    setSeekLoading(true, { index });
    requestAnimationFrame(() => {
      setTimeout(done, 60);
    });
  }

  function seekLocal(sec, { index = -1 } = {}) {
    const t = Math.max(0, Number(sec) || 0);
    const gen = ++seekLoadGen;
    const v = videoEl();
    const useYt = preferYtEmbed();
    const talkthrough = isKhanHost() && /\/pt\//i.test(location.pathname || '');
    setSeekLoading(true, { index });

    // One seek path only — dual bridge+SW seeks stack SoundManager audio (echo).
    postToPlayerBridge('seek', { t });
    bridgeTime = t;
    bridgeTimeAt = Date.now();
    bridgePaused = false;
    if (talkthrough) bridgeVia = 'talkthrough';
    else if (!useYt) bridgeVia = bridgeVia === 'yt_player' ? bridgeVia : 'video';

    // Optimistic local <video> only when bridge is not the clock (not talkthrough / YT).
    if (!talkthrough && !useYt && v && isLikelyActivePlayer(v) && !bridgeHasClock()) {
      try {
        watchSeekBuffer(v, gen, index);
        v.currentTime = t + (isTedHost() ? bridgeIntro : 0);
        v.play?.().catch(() => {});
      } catch {
        /* fall through */
      }
    } else if (!talkthrough && useYt && ytEmbedIframes().length && !bridgeHasClock()) {
      seekYtIframes(t);
    }

    // TED transcript deep-links use #t-<ms> (talk-relative, no intro).
    if (isTedHost()) {
      try {
        location.hash = `t-${Math.max(0, Math.round(t * 1000))}`;
      } catch {
        /* ignore */
      }
    }

    // Highlight immediately; bridge will correct playback.
    const idx = index >= 0 ? index : indexForTime(t);
    if (idx >= 0) {
      active = idx;
      focusIdx = idx;
      setRailClasses();
      if (tipIsOpen()) paintCatalogFocus({ skipScroll: false });
    }

    // SW inject only as fallback — never dual-seek once MAIN bridge is alive (echo).
    if (bridgeEverReady) {
      setTimeout(() => {
        if (gen === seekLoadGen) setSeekLoading(false);
      }, 350);
      return true;
    }

    runtimeSend({ type: 'openvid_seek_active', payload: { seconds: t } })
      .then((res) => {
        if (gen !== seekLoadGen) return;
        if (res && res.ok) {
          ytIframeTime = t;
          ytIframeTimeAt = Date.now();
          mainProbeTime = t;
          mainProbeAt = Date.now();
          bridgeTime = t;
          bridgeTimeAt = Date.now();
        }
        setSeekLoading(false);
        if (!res || res.ok === false) {
          if (!bridgeFresh()) flashToast(L('seekFail') || '跳播失败');
        }
      })
      .catch(() => {
        if (gen === seekLoadGen) setSeekLoading(false);
      });
    return true;
  }

  function runtimeSend(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(res || { ok: false });
        });
      } catch (e) {
        resolve({ ok: false, error: String((e && e.message) || e) });
      }
    });
  }

  function sortedSelectedIdx() {
    return [...selected].sort((a, b) => a - b);
  }

  function selectedPlainText() {
    return sortedSelectedIdx()
      .map((i) => segments[i])
      .filter(Boolean)
      .map((s) => segmentLineText(s).trim())
      .filter(Boolean)
      .join('\n');
  }

  function selectedTimedText() {
    return sortedSelectedIdx()
      .map((i) => segments[i])
      .filter(Boolean)
      .map((s) => `[${ts(s.from)}] ${segmentLineText(s)}`)
      .join('\n');
  }

  function focusPlainText() {
    const s = segments[focusIdx];
    return s ? segmentLineText(s).trim() : '';
  }

  function quoteSelectionText(withTime) {
    if (selected.size) {
      return (withTime ? selectedTimedText() : selectedPlainText()).slice(0, 8000);
    }
    const s = segments[focusIdx];
    if (!s) return '';
    const body = segmentLineText(s);
    return (withTime ? `[${ts(s.from)}] ${body}` : body).slice(0, 8000);
  }

  async function askWithSelection(prompt, draft, withTime = true) {
    const selection = quoteSelectionText(withTime);
    if (!selection) return { ok: false, error: 'empty' };
    return runtimeSend({
      type: 'selection_ask',
      payload: {
        selection,
        prompt: String(prompt || '').trim(),
        label: String(prompt || '').trim() || L('askLabel'),
        draft: !!draft,
      },
    });
  }

  async function copyPlain() {
    const text =
      selected.size > 0
        ? selectedPlainText()
        : focusPlainText();
    if (!text) {
      flashToast(L('nothingToCopy'));
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      flashToast(L('copiedPlain'));
    } catch {
      flashToast(L('copyFail'));
    }
  }

  /** Left acts: delete selected rows, or the focused/preview line if none selected. */
  function deleteSelectedOrFocus() {
    const kill = selected.size
      ? new Set(selected)
      : focusIdx >= 0
        ? new Set([focusIdx])
        : null;
    if (!kill || !kill.size) {
      flashToast(L('pickOrFocus'));
      return;
    }
    const n = deleteIndices(kill);
    if (n) flashToast(L('deletedN', { n }));
  }

  function selectAllInCatalog() {
    const n = Math.min(segments.length, MAX_LIST);
    for (let i = 0; i < n; i += 1) selected.add(i);
    paintCatalogFocus({ skipScroll: true });
    flashToast(n ? `已全选 ${n} 句` : '没有字幕');
    return n;
  }

  function remapIndexAfterDelete(idx, kill) {
    if (idx < 0) return -1;
    if (kill.has(idx)) return -1;
    let n = 0;
    for (let i = 0; i < idx; i += 1) {
      if (!kill.has(i)) n += 1;
    }
    return n;
  }

  /** Delete subtitle rows in place; keep tip position (no jump). */
  function deleteIndices(killRaw) {
    const kill = killRaw instanceof Set ? killRaw : new Set(killRaw || []);
    if (!kill.size) return 0;
    const nextSelected = new Set();
    for (const i of selected) {
      if (kill.has(i)) continue;
      nextSelected.add(remapIndexAfterDelete(i, kill));
    }
    let nextFocus = remapIndexAfterDelete(focusIdx, kill);
    let nextActive = remapIndexAfterDelete(active, kill);
    const removed = kill.size;
    segments = segments.filter((_, i) => !kill.has(i));
    selected = nextSelected;
    if (nextFocus < 0) nextFocus = Math.min(Math.max(0, focusIdx - 1), segments.length - 1);
    if (nextActive < 0) nextActive = Math.min(Math.max(0, active - 1), segments.length - 1);
    focusIdx = segments.length ? Math.max(0, Math.min(nextFocus, segments.length - 1)) : -1;
    active = segments.length ? Math.max(0, Math.min(nextActive, segments.length - 1)) : -1;
    lastAnchorIdx = focusIdx;
    tipBuiltFor = '';
    const keepLeft = tipEl?.style.left || '';
    const keepTop = tipEl?.style.top || '';
    const tipWasOn = tipEl?.classList.contains('is-on') && !tipEl.hidden;
    paintRail();
    if (tipWasOn && tipEl && segments.length) {
      buildTipShell(true);
      tipEl.hidden = false;
      tipEl.classList.add('is-on');
      if (scrimEl) scrimEl.hidden = false;
      // Restore prior coordinates — never re-anchor to the pointer.
      if (keepLeft) tipEl.style.left = keepLeft;
      if (keepTop) tipEl.style.top = keepTop;
      tipEl.style.right = 'auto';
      tipEl.style.transform = 'none';
    } else if (!segments.length) {
      hideTip();
    }
    return removed;
  }

  function deleteOneSegment(i) {
    if (i < 0 || i >= segments.length) return;
    const n = deleteIndices(new Set([i]));
    if (n) flashToast(L('deletedOne'));
  }

  function tearDown() {
    if (hideTipTimer) {
      clearTimeout(hideTipTimer);
      hideTipTimer = 0;
    }
    seekLoadGen += 1;
    clearSeekLoadingWatch();
    seekLoadIndex = -1;
    tipPinned = false;
    tplMenuOpen = false;
    selected = new Set();
    tipBuiltFor = '';
    if (root) {
      try {
        root.remove();
      } catch {
        /* ignore */
      }
    }
    root = null;
    shadow = null;
    railEl = null;
    tipEl = null;
    scrimEl = null;
  }

  function ensure() {
    if (root && document.documentElement.contains(root)) return true;
    tearDown();
    if (!document.documentElement) return false;
    root = document.createElement('div');
    root.id = HOST_ID;
    root.setAttribute(
      'style',
      'position:fixed;inset:0;width:auto;height:auto;z-index:2147483646;pointer-events:none;background:transparent;border:0;margin:0;padding:0;',
    );
    shadow = root.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        .rail, .tip, .scrim { pointer-events: auto; }
        .scrim {
          position: fixed; inset: 0; background: transparent; z-index: 2;
        }
        .scrim[hidden] { display: none !important; }
        .rail {
          position: fixed; top: 50%; right: 4px; transform: translateY(-50%);
          display: flex; flex-direction: column; align-items: flex-end; gap: 0;
          max-height: min(78vh, 640px); overflow-y: auto; overflow-x: visible;
          padding: 12px 2px 12px 18px; scrollbar-width: none; z-index: 3;
        }
        .rail::-webkit-scrollbar { display: none; }
        .rail[hidden] { display: none !important; }
        .rail-chip {
          pointer-events: none;
          align-self: flex-end;
          margin: 0 0 8px;
          padding: 5px 9px;
          border-radius: 999px;
          background: rgba(28, 50, 36, .9);
          color: #fff;
          font: 650 10px/1.25 system-ui, sans-serif;
          white-space: nowrap;
          max-width: 132px;
          overflow: hidden;
          text-overflow: ellipsis;
          box-shadow: 0 4px 14px rgba(0,0,0,.18);
        }
        .rail-dot {
          appearance: none; border: 0; background: transparent;
          padding: 7px 11px; min-height: 24px; min-width: 30px;
          cursor: pointer; display: grid; place-items: center;
          position: relative; touch-action: manipulation;
        }
        /* Invisible grab pad — hit target bigger than the mark. */
        .rail-dot::after {
          content: '';
          position: absolute; inset: -1px -8px -1px -14px;
        }
        .rail-dot i {
          display: block; width: 6px; height: 6px; border-radius: 999px;
          background: rgba(255,255,255,.36);
          transform-origin: center right;
          box-shadow: none;
          transition:
            width .28s cubic-bezier(.32,.72,0,1),
            height .28s cubic-bezier(.32,.72,0,1),
            background .2s ease,
            opacity .2s ease;
        }
        .rail:hover .rail-dot i {
          background: rgba(255,255,255,.52);
        }
        /* ±2 short cylinder — same height as dot, only longer */
        .rail-dot.is-near2 i {
          width: 11px; height: 6px;
          background: rgba(74,222,128,.45);
          animation: lookon-rail-breathe 1.2s ease-in-out infinite;
          animation-delay: .14s;
        }
        /* ±1 short thick cylinder */
        .rail-dot.is-near i {
          width: 15px; height: 6px;
          background: rgba(74,222,128,.7);
          animation: lookon-rail-breathe 1.2s ease-in-out infinite;
        }
        .rail-dot:hover i, .rail-dot.is-peek i {
          width: 18px; height: 6px;
          background: #4ade80;
          animation: none;
          opacity: 1;
        }
        /* Selected: long thick cylinder, flat highlight green */
        .rail-dot.is-on i {
          width: 24px; height: 6px;
          background: #22c55e;
          animation: none;
          opacity: 1;
        }
        .rail-dot.is-on:hover i,
        .rail-dot.is-on.is-peek i {
          width: 26px; height: 6px;
          background: #4ade80;
        }
        .rail-dot.is-sel:not(.is-on) i {
          background: #86efac;
        }
        :host(:not(.is-dark)) .rail-dot i {
          background: rgba(102,112,103,.38);
        }
        :host(:not(.is-dark)) .rail:hover .rail-dot i {
          background: rgba(102,112,103,.52);
        }
        :host(:not(.is-dark)) .rail-dot.is-near2 i {
          background: rgba(34,197,94,.4);
        }
        :host(:not(.is-dark)) .rail-dot.is-near i {
          background: rgba(34,197,94,.62);
        }
        :host(:not(.is-dark)) .rail-dot:hover i,
        :host(:not(.is-dark)) .rail-dot.is-peek i {
          background: #22c55e;
        }
        :host(:not(.is-dark)) .rail-dot.is-on i {
          background: #16a34a;
        }
        :host(:not(.is-dark)) .rail-dot.is-on:hover i,
        :host(:not(.is-dark)) .rail-dot.is-on.is-peek i {
          background: #22c55e;
        }
        :host(:not(.is-dark)) .rail-dot.is-sel:not(.is-on) i {
          background: #4ade80;
        }
        /* Pref bar mode: vertical cylinders, constant width */
        .rail.is-mark-bar .rail-dot i {
          width: 4px; height: 12px; border-radius: 999px;
          animation: none;
        }
        .rail.is-mark-bar .rail-dot.is-near2 i {
          width: 4px; height: 15px;
          animation: lookon-rail-breathe-bar 1.2s ease-in-out infinite;
          animation-delay: .14s;
        }
        .rail.is-mark-bar .rail-dot.is-near i {
          width: 4px; height: 18px;
          animation: lookon-rail-breathe-bar 1.2s ease-in-out infinite;
        }
        .rail.is-mark-bar .rail-dot:hover i,
        .rail.is-mark-bar .rail-dot.is-peek i {
          width: 4px; height: 20px; animation: none;
        }
        .rail.is-mark-bar .rail-dot.is-on i {
          width: 4px; height: 26px; animation: none;
          background: #22c55e;
        }
        :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot.is-on i {
          background: #16a34a;
        }
        .rail-dot.is-jumping i {
          animation: lookon-rail-pulse .5s cubic-bezier(.32,.72,0,1);
        }
        .rail-dot.is-loading i {
          width: 16px; height: 6px;
          background: #4ade80;
          animation: lookon-rail-load 0.9s ease-in-out infinite;
        }
        :host(:not(.is-dark)) .rail-dot.is-loading i {
          background: #22c55e;
        }
        .rail.is-mark-bar .rail-dot.is-loading i {
          width: 4px; height: 18px;
        }
        /* Breathe = length only, keep thickness — no scale ball */
        @keyframes lookon-rail-breathe {
          0%, 100% { opacity: .7; }
          50% { opacity: 1; }
        }
        @keyframes lookon-rail-breathe-bar {
          0%, 100% { opacity: .7; }
          50% { opacity: 1; }
        }
        @keyframes lookon-rail-pulse {
          0% { width: 12px; }
          45% { width: 28px; }
          100% { width: 24px; }
        }
        @keyframes lookon-rail-load {
          0%, 100% { opacity: .4; }
          50% { opacity: 1; }
        }
        .tip {
          position: fixed; left: 0; top: 0;
          width: min(${TIP_W}px, 88vw); max-width: min(${TIP_W}px, 88vw);
          max-height: min(78vh, ${TIP_H}px); padding: 0; border-radius: 12px;
          background: rgba(255,255,255,.98); color: #1c3224;
          border: 1px solid rgba(137,155,141,.45);
          box-shadow: 0 12px 28px rgba(28,50,36,.14);
          opacity: 0; visibility: hidden; pointer-events: none;
          display: flex; flex-direction: row; align-items: stretch;
          overflow: hidden; z-index: 4;
          font: 12.5px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
          transition: opacity .16s ease, visibility .16s;
          backdrop-filter: blur(8px);
        }
        .tip.is-on {
          opacity: 1; visibility: visible;
          pointer-events: auto;
        }
        .tip-detail {
          flex: 1 1 46%; min-width: 0; overflow: auto;
          padding: 12px 12px 10px; text-align: left;
          background: #f7faf8; border-right: 1px solid #d7e4da;
          display: flex; flex-direction: column; gap: 8px;
        }
        .tip-detail-lab {
          margin: 0; font: 600 10px/1.2 system-ui, sans-serif;
          letter-spacing: .04em; text-transform: uppercase; color: #6f8576;
        }
        .tip-detail-t {
          margin: 0; font: 700 12px/1.2 system-ui, sans-serif;
          color: #2f6b45; font-variant-numeric: tabular-nums;
        }
        .tip-detail-q {
          margin: 0; font: 650 13.5px/1.45 system-ui, sans-serif;
          color: #243b2c; white-space: pre-wrap; word-break: break-word;
        }
        .tip-detail-batch {
          margin: 0; padding-top: 8px; border-top: 1px dashed #d7e4da;
          font: 400 12px/1.45 system-ui, sans-serif; color: #5f7464;
          white-space: pre-wrap; max-height: 22vh; overflow: auto; flex: 1;
        }
        .tip-detail-acts {
          display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 8px;
        }
        .tip-detail-acts button,
        .tip-tools button,
        .tip-export-row button {
          min-height: 28px; padding: 4px 10px; border-radius: 999px; cursor: pointer;
          border: 1px solid #d1d5db; background: #fff; color: #111827;
          font: 600 11px system-ui, sans-serif;
        }
        .tip-detail-acts button:hover,
        .tip-tools button:hover,
        .tip-export-row button:hover { background: #f3f4f6; }
        .tip-detail-acts button.primary,
        .tip-tools button.primary,
        .tip-export-row button.primary {
          border-color: #111827; box-shadow: inset 0 0 0 1px #111827;
        }
        .tip-detail-acts button.is-on,
        .tip-tools button.is-on,
        .tip-export-row button.is-on {
          background: #e8f3eb; border-color: #2f6b45; color: #1c3224;
        }
        .tip-tpl {
          position: absolute; left: 12px; bottom: 58px; z-index: 6;
          width: min(260px, 40vw); max-height: 220px; overflow: auto;
          background: #fff; border: 1px solid #d7e4da; border-radius: 10px;
          box-shadow: 0 10px 24px rgba(28,50,36,.16); padding: 6px;
        }
        .tip-tpl[hidden] { display: none !important; }
        .tip-tpl button {
          display: block; width: 100%; text-align: left; border: 0; background: transparent;
          padding: 8px 10px; border-radius: 8px; cursor: pointer;
          font: 600 12px system-ui, sans-serif; color: #1c3224;
        }
        .tip-tpl button:hover { background: #f3f7f4; }
        .tip-side {
          flex: 1 1 54%; min-width: 0; display: flex; flex-direction: column;
          background: #fff; position: relative;
        }
        .tip-head {
          flex: none; padding: 12px 12px 8px;
          display: flex; flex-direction: column; align-items: stretch; gap: 8px;
        }
        .tip-head-top {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
        }
        .tip-kicker {
          margin: 0; font: 600 11px/1.3 system-ui, sans-serif;
          letter-spacing: .02em; color: #6f8576;
        }
        .tip-tools { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-start; }
        .tip-catalog {
          flex: 1 1 auto; min-height: 0; overflow: auto; padding: 2px 6px 8px;
          scrollbar-width: thin;
        }
        .tip-row {
          display: grid; grid-template-columns: 28px minmax(0,1fr) 28px; gap: 4px;
          align-items: start; width: 100%; text-align: left;
          padding: 7px 8px; border: 0; border-radius: 10px; background: transparent;
          cursor: pointer; color: #5a7262; font: inherit; user-select: none;
          transition: background .16s ease, box-shadow .16s ease, color .16s ease;
        }
        .tip-row:hover { background: #f3f7f4; color: #3d6a4c; }
        .tip-row.is-peek,
        .tip-row.is-on {
          background: #eef6ef;
          box-shadow: inset 0 0 0 1px #d5e6d9;
          color: #1c3224;
        }
        .tip-row.is-sel {
          background: #e8f3eb;
          box-shadow: inset 0 0 0 1px #cfe0d4;
        }
        .tip-row.is-on.is-sel,
        .tip-row.is-peek.is-sel {
          background: #e4f2e8;
          box-shadow: inset 0 0 0 1px #b9d4c0;
        }
        .tip-row-check-wrap {
          display: grid; place-items: center; width: 28px; height: 28px;
          margin: -4px 0 0 -4px; border-radius: 8px;
        }
        .tip-row-check-wrap:hover { background: rgba(47,107,69,.08); }
        .tip-row-check {
          width: 14px; height: 14px; accent-color: #2f6b45; cursor: pointer;
          pointer-events: auto;
        }
        .tip-row-body { min-width: 0; }
        .tip-row-del {
          appearance: none; border: 0; background: transparent; cursor: pointer;
          width: 28px; height: 28px; margin: -2px -4px 0 0; border-radius: 8px;
          display: none; place-items: center;
          color: #d94848; font: 700 16px/1 system-ui, sans-serif;
          opacity: .88;
        }
        .tip-row.is-sel .tip-row-del { display: grid; }
        .tip-row-del:hover { background: rgba(217,72,72,.12); opacity: 1; }
        .tip-row-t {
          display: block; font: 700 11px/1.2 system-ui, sans-serif;
          color: #2f6b45; font-variant-numeric: tabular-nums; margin-bottom: 2px;
        }
        .tip-row-q {
          margin: 0; font: 650 12.5px/1.4 system-ui, sans-serif; color: #243b2c;
          display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
          white-space: pre-wrap; word-break: break-word;
        }
        .tip-row.is-on .tip-row-q,
        .tip-row.is-peek .tip-row-q,
        .tip-row.is-hit .tip-row-q,
        .tip-row.is-bi .tip-row-q {
          -webkit-line-clamp: 6; color: #1c3224;
        }
        .tip-ask {
          flex: none; display: flex; gap: 6px; padding: 8px 10px 10px;
          border-top: 1px solid #e5ece7; background: #fafcfb;
        }
        .tip-ask-input {
          flex: 1; min-width: 0; height: 34px; border-radius: 10px;
          border: 1px solid #d1d5db; padding: 0 10px;
          font: 12.5px system-ui, sans-serif; color: #111827; background: #fff;
        }
        .tip-ask-input:focus { outline: none; border-color: #3d9b68; }
        .tip-ask-send {
          appearance: none; border: 0; border-radius: 10px; padding: 0 12px;
          background: #3d9b68; color: #fff; font: 600 12px system-ui, sans-serif;
          cursor: pointer; white-space: nowrap;
        }
        .tip-ask-send:hover { background: #4aad76; }
        .tip-ask-send:disabled { opacity: .65; cursor: wait; }
        .tip-toast {
          position: absolute; left: 12px; bottom: 52px; z-index: 7;
          padding: 6px 10px; border-radius: 8px; background: rgba(28,50,36,.9);
          color: #fff; font: 600 11px system-ui, sans-serif;
          opacity: 0; pointer-events: none; transition: opacity .18s ease;
        }
        .tip-toast.is-on { opacity: 1; }
        .tip-row.is-loading {
          background: rgba(61,155,104,.12);
          box-shadow: inset 3px 0 0 #3d9b68;
        }
        .tip-row.is-loading .tip-row-t {
          display: inline-flex; align-items: center; gap: 6px;
        }
        .tip-row.is-loading .tip-row-t::after {
          content: '';
          width: 10px; height: 10px; border-radius: 50%; flex: none;
          border: 1.5px solid rgba(61,155,104,.22);
          border-top-color: #3d9b68;
          animation: lookon-tip-spin .7s linear infinite;
        }
        .tip-row.is-loading .tip-row-q {
          animation: lookon-tip-pulse 1s ease-in-out infinite;
        }
        @keyframes lookon-tip-spin {
          to { transform: rotate(360deg); }
        }
        @keyframes lookon-tip-pulse {
          0%, 100% { opacity: .55; }
          50% { opacity: 1; }
        }
        .tip-search-row {
          display: flex; align-items: center; gap: 6px;
          padding: 0 12px 6px;
        }
        .tip-search-row input {
          flex: 1; min-width: 0; height: 30px; border-radius: 8px;
          border: 1px solid #d7e4da; background: #fff; padding: 0 10px;
          font: 12px/1.2 system-ui, sans-serif; color: #1c3224;
        }
        .tip-search-row input:focus { outline: none; border-color: #3d9b68; }
        .tip-search-count {
          font: 650 11px system-ui, sans-serif; color: #6f8576;
          min-width: 2.8em; text-align: center; font-variant-numeric: tabular-nums;
        }
        .tip-search-meta {
          margin: 0; padding: 0 12px 8px;
          font: 600 11px/1.35 system-ui, sans-serif; color: #6f8576;
        }
        .tip-search-meta[hidden] { display: none !important; }
        .tip-search-row button {
          min-height: 30px; padding: 2px 8px; border-radius: 8px; cursor: pointer;
          border: 1px solid #d1d5db; background: #fff; color: #111827;
          font: 600 11px system-ui, sans-serif;
        }
        .tip-row.is-hit { background: rgba(61,155,104,.07); }
        .tip-row.is-hit-on {
          background: #e8f3eb;
          box-shadow: inset 3px 0 0 #3d9b68;
        }
        .tip-row-zh {
          margin: 2px 0 0; font: 400 12px/1.35 system-ui, sans-serif; color: #6f8576;
          white-space: pre-wrap; word-break: break-word;
        }
        .tip-detail-zh {
          margin: 4px 0 0; font: 400 13px/1.45 system-ui, sans-serif; color: #4a6354;
          white-space: pre-wrap; word-break: break-word;
        }
        .tip-detail.is-bi .tip-detail-q {
          white-space: pre-wrap; word-break: break-word;
        }
        .tip-tr-progress {
          position: relative;
          margin: 0 12px 8px;
          padding: 7px 10px 9px;
          border-radius: 8px;
          background: #eef6f1;
          font: 650 11px/1.3 system-ui, sans-serif;
          color: #2f6b45;
          overflow: hidden;
        }
        .tip-tr-progress i {
          position: absolute; left: 0; bottom: 0; height: 3px;
          background: #3d9b68; border-radius: 0 2px 2px 0;
          display: block;
        }
        .tip-menubar {
          display: flex; align-items: center; gap: 2px; flex-wrap: wrap; min-width: 0;
        }
        .tip-menu {
          position: relative; flex: none;
        }
        .tip-menu > summary {
          list-style: none; cursor: default; user-select: none;
          min-height: 26px; padding: 3px 9px; border-radius: 6px;
          border: 0; background: transparent; color: #1c3224;
          font: 650 12px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
          display: inline-flex; align-items: center; gap: 4px;
        }
        .tip-menu > summary::-webkit-details-marker { display: none; }
        .tip-menu > summary:hover,
        .tip-menu[open] > summary {
          background: #e8f3eb; color: #1c3224;
        }
        .tip-menu-panel {
          position: absolute; left: 0; top: calc(100% + 2px); z-index: 12;
          min-width: 168px; padding: 5px;
          border-radius: 10px; background: #fff;
          border: 1px solid #d7e4da;
          box-shadow: 0 12px 28px rgba(28,50,36,.16);
          display: flex; flex-direction: column; gap: 1px;
        }
        .tip-menu-panel button {
          width: 100%; justify-content: flex-start !important;
          min-height: 28px; padding: 5px 10px 5px 26px; border-radius: 7px;
          border: 0 !important; background: transparent; color: #1c3224;
          font: 600 12px/1.25 system-ui, sans-serif; text-align: left;
          position: relative; box-shadow: none !important;
        }
        .tip-menu-panel button:hover {
          background: #eef6f1 !important;
        }
        .tip-menu-panel button.is-checked::before {
          content: "✓";
          position: absolute; left: 8px; top: 50%; transform: translateY(-50%);
          font-size: 11px; font-weight: 800; color: #2f6b45;
        }
        .tip-menu-sep {
          height: 1px; margin: 4px 6px; background: #e5ece7;
        }
        .tip-menu-label {
          margin: 2px 6px 1px; padding: 2px 4px;
          font: 700 10px/1.2 system-ui, sans-serif; color: #6f8576;
          letter-spacing: .04em; text-transform: uppercase;
        }
        .tip-bar-row {
          display: flex; align-items: center; justify-content: space-between;
          gap: 10px; width: 100%; flex-wrap: wrap;
        }
        .tip-select-row, .tip-primary-row { width: auto; flex: none; }
        .tip-export-row {
          display: flex; justify-content: flex-start; gap: 6px; padding-top: 2px;
        }
        .tip-export-pop {
          position: absolute; inset: 0; z-index: 20;
          display: grid; place-items: center;
          background: rgba(28,50,36,.28);
          padding: 16px;
        }
        .tip-export-card {
          width: min(320px, 92%);
          background: #fff; border: 1px solid #d7e4da; border-radius: 12px;
          box-shadow: 0 12px 28px rgba(28,50,36,.18);
          padding: 14px 14px 12px;
        }
        .tip-export-card h3 {
          margin: 0 0 10px; font: 700 14px/1.3 system-ui, sans-serif; color: #1c3224;
        }
        .tip-export-card fieldset {
          margin: 0 0 10px; padding: 8px 10px; border: 1px solid #e5ece7; border-radius: 8px;
        }
        .tip-export-card legend {
          padding: 0 4px; font: 650 11px system-ui, sans-serif; color: #6f8576;
        }
        .tip-export-card label {
          display: inline-flex; align-items: center; gap: 6px; margin-right: 12px;
          font: 600 12px system-ui, sans-serif; color: #1c3224; cursor: pointer;
        }
        .tip-export-name {
          display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px;
          font: 650 11px system-ui, sans-serif; color: #6f8576;
        }
        .tip-export-name input {
          height: 32px; border-radius: 8px; border: 1px solid #d7e4da;
          padding: 0 10px; font: 12.5px system-ui, sans-serif; color: #1c3224;
        }
        .tip-export-acts {
          display: flex; justify-content: flex-end; gap: 8px;
        }
        .tip-export-acts button {
          min-height: 30px; padding: 4px 12px; border-radius: 8px; cursor: pointer;
          border: 1px solid #d1d5db; background: #fff; color: #111827;
          font: 600 12px system-ui, sans-serif;
        }
        .tip-export-acts button.primary {
          border-color: #2f6b45; background: #3d9b68; color: #fff;
        }
      </style>
      <div class="scrim" part="scrim" hidden></div>
      <div class="rail" part="rail" hidden></div>
      <div class="tip" part="tip" hidden></div>
    `;
    document.documentElement.appendChild(root);
    railEl = shadow.querySelector('.rail');
    tipEl = shadow.querySelector('.tip');
    scrimEl = shadow.querySelector('.scrim');
    syncRailTheme();
    applyRailMark();
    scrimEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      tipPinned = false;
      hideTip();
    });
    tipEl.addEventListener('pointerenter', () => {
      if (hideTipTimer) {
        clearTimeout(hideTipTimer);
        hideTipTimer = 0;
      }
    });
    tipEl.addEventListener('pointerleave', () => {
      if (tipPinned || tplMenuOpen) return;
      hideTip(240);
    });
    return true;
  }

  /** Match agent AI-目录 rail: light marks on dark YouTube canvas. */
  function syncRailTheme() {
    if (!root) return;
    let dark = false;
    try {
      const docEl = document.documentElement;
      dark =
        docEl.classList.contains('dark') ||
        docEl.dataset.theme === 'dark' ||
        docEl.style.colorScheme === 'dark' ||
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const bg = getComputedStyle(document.body || docEl).backgroundColor || '';
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
        if (lum < 80) dark = true;
        if (lum > 200) dark = false;
      }
      // TED / Khan pages are usually light; prefer measured luminance above.
    } catch {
      /* ignore */
    }
    root.classList.toggle('is-dark', dark);
  }

  function tipIsOpen() {
    return !!(tipEl && tipEl.classList.contains('is-on') && !tipEl.hidden);
  }

  function flashToast(msg) {
    if (!tipEl) return;
    let el = tipEl.querySelector('.tip-toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'tip-toast';
      tipEl.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-on');
    setTimeout(() => el.classList.remove('is-on'), 1600);
  }

  function hideTip(delay = 0) {
    if (hideTipTimer) clearTimeout(hideTipTimer);
    const go = () => {
      hideTipTimer = 0;
      tipPinned = false;
      tplMenuOpen = false;
      if (tipEl) {
        tipEl.classList.remove('is-on');
        tipEl.hidden = true;
        const menu = tipEl.querySelector('.tip-tpl');
        if (menu) menu.hidden = true;
      }
      if (scrimEl) scrimEl.hidden = true;
      setRailClasses();
    };
    if (delay > 0) hideTipTimer = setTimeout(go, delay);
    else go();
  }

  function setRailClasses() {
    if (!railEl) return;
    const centers = [];
    if (active >= 0) centers.push(active);
    if (focusIdx >= 0 && focusIdx !== active) centers.push(focusIdx);
    railEl.querySelectorAll('.rail-dot').forEach((btn) => {
      const i = Number(btn.dataset.i);
      const isCenter = i === active || i === focusIdx;
      btn.classList.toggle('is-on', i === active);
      btn.classList.toggle('is-peek', i === focusIdx && i !== active);
      btn.classList.toggle('is-sel', selected.has(i));
      let dist = 99;
      for (const c of centers) dist = Math.min(dist, Math.abs(i - c));
      btn.classList.toggle('is-near', !isCenter && dist === 1);
      btn.classList.toggle('is-near2', !isCenter && dist === 2);
    });
  }

  function syncFollowBtn() {
    const btn = tipEl?.querySelector('[data-act="follow"]');
    if (!btn) return;
    btn.textContent = followPaused ? L('resume') : L('pause');
    btn.classList.toggle('is-on', followPaused);
    btn.title = followPaused ? L('resumeTitle') : L('pauseTitle');
  }

  function ensureDetailActs(detail) {
    if (detail.querySelector('.tip-detail-acts')) return;
    const acts = document.createElement('div');
    acts.className = 'tip-detail-acts';
    const mk = (label, cls, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (cls) b.className = cls;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        tipPinned = true;
        fn();
      });
      return b;
    };
    acts.append(
      mk(L('copy'), '', () => copyPlain()),
      mk(L('ask'), 'primary', async () => {
        if (!selected.size && focusIdx >= 0) selected.add(focusIdx);
        const out = await askWithSelection('', true, true);
        flashToast(out.panelOpened === false ? L('openPanel') : L('quotedPanel'));
      }),
      mk(L('bookmark'), '', async () => {
        if (!selected.size && focusIdx >= 0) selected.add(focusIdx);
        const out = await askWithSelection('', true, false);
        flashToast(out.panelOpened === false ? L('openPanelSave') : L('sentToPanel'));
      }),
      mk(L('delete'), '', () => deleteSelectedOrFocus()),
      mk(L('template'), '', () => openTplMenu()),
    );
    detail.append(acts);
  }

  function paintDetail() {
    if (!tipEl) return;
    const detail = tipEl.querySelector('.tip-detail');
    if (!detail) return;
    // Auto-follow: preview tracks playback (active). Paused: track hover/focus.
    const showIdx = !followPaused && active >= 0 ? active : focusIdx >= 0 ? focusIdx : active;
    const s = segments[showIdx] || null;
    const batch = selected.size ? selectedTimedText().split('\n') : [];

    let lab = detail.querySelector('.tip-detail-lab');
    if (!lab) {
      lab = document.createElement('p');
      lab.className = 'tip-detail-lab';
      detail.prepend(lab);
    }
    lab.textContent = selected.size
      ? L('selectedCount', { n: selected.size })
      : followPaused
        ? L('currentCue')
        : L('nowPlaying');

    let t = detail.querySelector('.tip-detail-t');
    let q = detail.querySelector('.tip-detail-q');
    if (!t) {
      t = document.createElement('p');
      t.className = 'tip-detail-t';
      lab.after(t);
    }
    if (!q) {
      q = document.createElement('p');
      q.className = 'tip-detail-q';
      t.after(q);
    }
    detail.classList.toggle('is-bi', langMode === 'bi' && !!s);
    let zhEl = detail.querySelector('.tip-detail-zh');
    if (s) {
      t.hidden = false;
      t.textContent = ts(s.from);
      q.style.color = '';
      if (langMode === 'bi') {
        q.textContent = String(s.content || '');
        const zh = String(s.contentZh || '').trim();
        if (zh && zh !== String(s.content || '').trim()) {
          if (!zhEl) {
            zhEl = document.createElement('p');
            zhEl.className = 'tip-detail-zh';
            q.after(zhEl);
          }
          zhEl.hidden = false;
          zhEl.textContent = zh;
        } else if (zhEl) {
          zhEl.remove();
          zhEl = null;
        }
      } else {
        if (zhEl) zhEl.remove();
        q.textContent = segmentLineText(s);
      }
    } else {
      t.hidden = true;
      q.style.color = '#6f8576';
      q.textContent = L('peekHint');
      if (zhEl) zhEl.remove();
    }

    let b = detail.querySelector('.tip-detail-batch');
    const afterEl = detail.querySelector('.tip-detail-zh') || q;
    if (batch.length) {
      if (!b) {
        b = document.createElement('pre');
        b.className = 'tip-detail-batch';
        afterEl.after(b);
      }
      b.hidden = false;
      b.textContent = batch.slice(0, 40).join('\n') + (batch.length > 40 ? '\n…' : '');
    } else if (b) {
      b.hidden = true;
      b.textContent = '';
    }

    ensureDetailActs(detail);
  }

  async function openTplMenu() {
    if (!tipEl) return;
    tipPinned = true;
    let menu = tipEl.querySelector('.tip-tpl');
    if (!menu) {
      menu = document.createElement('div');
      menu.className = 'tip-tpl';
      tipEl.appendChild(menu);
    }
    if (tplMenuOpen) {
      menu.hidden = true;
      tplMenuOpen = false;
      return;
    }
    menu.hidden = false;
    menu.textContent = L('loadTpls');
    tplMenuOpen = true;
    const res = await runtimeSend({
      type: 'page_fab_action',
      payload: { action: 'list_prompts' },
    });
    menu.replaceChildren();
    const prompts = Array.isArray(res?.prompts) ? res.prompts : [];
    if (!prompts.length) {
      const empty = document.createElement('button');
      empty.type = 'button';
      empty.textContent = L('noTpls');
      empty.disabled = true;
      menu.append(empty);
      return;
    }
    prompts.slice(0, 24).forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = String(p.label || p.id || L('tplFallback'));
      b.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!selected.size && focusIdx >= 0) selected.add(focusIdx);
        const selection = quoteSelectionText(true);
        if (!selection) {
          flashToast(L('selectFirst'));
          return;
        }
        const out = await runtimeSend({
          type: 'selection_ask',
          payload: {
            selection,
            prompt: String(p.prompt || '').trim(),
            label: String(p.label || L('tplAsk')),
            draft: false,
          },
        });
        menu.hidden = true;
        tplMenuOpen = false;
        flashToast(out.panelOpened === false ? L('openPanel') : L('tplApplied'));
      });
      menu.append(b);
    });
  }

  function pauseFollowFromUserScroll() {
    if (followPaused) return;
    followPaused = true;
    syncFollowBtn();
    paintCatalogFocus({ skipScroll: true });
    flashToast('已暂停跟随（可继续滚动浏览）');
  }

  function bindCatalogScrollGuard(catalog) {
    if (!catalog || catalog.dataset.scrollGuard) return;
    catalog.dataset.scrollGuard = '1';
    const onUser = () => {
      if (ignoreCatalogScroll) return;
      pauseFollowFromUserScroll();
    };
    catalog.addEventListener('wheel', onUser, { passive: true });
    catalog.addEventListener('touchmove', onUser, { passive: true });
    catalog.addEventListener('scroll', onUser, { passive: true });
  }

  function scrollCatalogRowIntoView(catalog, playIdx) {
    if (!catalog || playIdx < 0) return;
    const row = catalog.querySelector(`.tip-row[data-i="${playIdx}"]`);
    if (!row) return;
    ignoreCatalogScroll = true;
    try {
      row.scrollIntoView({ block: 'nearest' });
    } catch {
      /* ignore */
    }
    requestAnimationFrame(() => {
      setTimeout(() => {
        ignoreCatalogScroll = false;
      }, 120);
    });
  }

  function paintCatalogFocus(opts = {}) {
    if (!tipEl) return;
    const catalog = tipEl.querySelector('.tip-catalog');
    if (!catalog) return;
    bindCatalogScrollGuard(catalog);
    const skipScroll = !!opts.skipScroll || followPaused;
    const playIdx = active;
    catalog.querySelectorAll('.tip-row').forEach((row) => {
      const i = Number(row.dataset.i);
      // is-on = playback position (跟读); is-peek = hover when different
      row.classList.toggle('is-on', i === playIdx);
      row.classList.toggle(
        'is-peek',
        followPaused ? i === focusIdx : i === focusIdx && i !== playIdx,
      );
      row.classList.toggle('is-sel', selected.has(i));
      const chk = row.querySelector('.tip-row-check');
      if (chk) chk.checked = selected.has(i);
    });
    if (!skipScroll && playIdx >= 0) {
      scrollCatalogRowIntoView(catalog, playIdx);
    }
    paintDetail();
    setRailClasses();
    syncFollowBtn();
    paintSearchSummary();
  }

  function toggleSelect(i, on) {
    if (i < 0 || i >= segments.length) return;
    if (on == null) {
      if (selected.has(i)) selected.delete(i);
      else selected.add(i);
    } else if (on) selected.add(i);
    else selected.delete(i);
    paintCatalogFocus({ skipScroll: true });
  }

  function selectRange(a, b) {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    for (let i = lo; i <= hi; i += 1) selected.add(i);
    paintCatalogFocus({ skipScroll: true });
  }

  function selectVisibleInCatalog() {
    const catalog = tipEl?.querySelector('.tip-catalog');
    if (!catalog) return 0;
    const box = catalog.getBoundingClientRect();
    let n = 0;
    catalog.querySelectorAll('.tip-row').forEach((row) => {
      const r = row.getBoundingClientRect();
      const visible = r.bottom > box.top + 4 && r.top < box.bottom - 4;
      if (!visible) return;
      const i = Number(row.dataset.i);
      if (!Number.isFinite(i)) return;
      selected.add(i);
      n += 1;
    });
    paintCatalogFocus({ skipScroll: true });
    return n;
  }

  function positionTipNearPointer() {
    if (!tipEl) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = tipEl.getBoundingClientRect();
    const w = Math.min(TIP_W, vw * 0.88) || rect.width || 640;
    const h = Math.min(TIP_H, vh * 0.78) || rect.height || 420;
    let left = lastPtr.x - w - 18;
    if (left < 8) left = Math.min(lastPtr.x + 18, vw - w - 8);
    left = Math.max(8, Math.min(left, vw - w - 8));

    const spaceAbove = lastPtr.y;
    const spaceBelow = vh - lastPtr.y;
    let top;
    if (spaceBelow >= h + 12 || spaceBelow >= spaceAbove) {
      top = lastPtr.y - Math.min(80, h * 0.2);
    } else {
      top = lastPtr.y - h + Math.min(80, h * 0.2);
    }
    top = Math.max(8, Math.min(top, vh - h - 8));
    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(top)}px`;
    tipEl.style.right = 'auto';
    tipEl.style.transform = 'none';
  }

  function buildTipShell(force) {
    if (!tipEl) return;
    const key = `${segments.length}:${lastUrl}:${langMode}:${L('exportSubs')}`;
    if (!force && tipBuiltFor === key && tipEl.querySelector('.tip-catalog')) {
      paintCatalogFocus({ skipScroll: true });
      return;
    }
    tipBuiltFor = key;
    tipEl.replaceChildren();

    const detail = document.createElement('div');
    detail.className = 'tip-detail';

    const side = document.createElement('div');
    side.className = 'tip-side';

    const head = document.createElement('div');
    head.className = 'tip-head';
    const kicker = document.createElement('p');
    kicker.className = 'tip-kicker';
    kicker.textContent = L('segCount', { n: segments.length });
    const mkTool = (label, cls, act, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (cls) b.className = cls;
      if (act) b.dataset.act = act;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        tipPinned = true;
        fn(b);
      });
      return b;
    };

    const closeMenus = () => {
      menubar.querySelectorAll('details.tip-menu').forEach((d) => {
        d.open = false;
      });
    };

    const mkMenuItem = (label, cls, act, fn) => {
      const b = mkTool(label, cls || '', act || '', (btn) => {
        fn(btn);
        closeMenus();
      });
      return b;
    };

    const mkMenu = (title) => {
      const wrap = document.createElement('details');
      wrap.className = 'tip-menu';
      const sum = document.createElement('summary');
      sum.textContent = title;
      const panel = document.createElement('div');
      panel.className = 'tip-menu-panel';
      wrap.append(sum, panel);
      wrap.addEventListener('toggle', () => {
        if (!wrap.open) return;
        tipPinned = true;
        menubar.querySelectorAll('details.tip-menu').forEach((d) => {
          if (d !== wrap) d.open = false;
        });
      });
      return { wrap, panel };
    };

    const menubar = document.createElement('div');
    menubar.className = 'tip-menubar';
    menubar.addEventListener('click', (e) => e.stopPropagation());
    menubar.addEventListener('pointerover', (e) => {
      const sum = e.target && /** @type {Element} */ (e.target).closest?.('summary');
      if (!sum || !menubar.contains(sum)) return;
      const d = sum.parentElement;
      if (!(d instanceof HTMLDetailsElement) || !d.classList.contains('tip-menu')) return;
      const anyOpen = [...menubar.querySelectorAll('details.tip-menu')].some((x) => x.open);
      if (anyOpen && !d.open) {
        tipPinned = true;
        menubar.querySelectorAll('details.tip-menu').forEach((x) => {
          x.open = x === d;
        });
      }
    });

    const viewMenu = mkMenu(L('menuView') || '查看');
    ['orig', 'zh', 'bi'].forEach((mode) => {
      const tr = globalThis.LookonVideoRailTranslate;
      const lab =
        tr && typeof tr.langModeLabel === 'function'
          ? tr.langModeLabel(mode)
          : mode === 'orig'
            ? L('langOrig')
            : mode === 'zh'
              ? L('langZh')
              : L('langBi');
      const item = mkMenuItem(lab, langMode === mode ? 'is-checked' : '', `lang-${mode}`, () => {
        setLangMode(mode).catch(() => {});
      });
      viewMenu.panel.append(item);
    });
    const viewSep = document.createElement('div');
    viewSep.className = 'tip-menu-sep';
    viewMenu.panel.append(viewSep);
    const provLab = document.createElement('div');
    provLab.className = 'tip-menu-label';
    provLab.textContent = L('trProvTitle') || '翻译接口';
    viewMenu.panel.append(provLab);
    const trApi = globalThis.LookonVideoRailTranslate;
    const provIds =
      trApi && Array.isArray(trApi.PROVIDERS) ? trApi.PROVIDERS : ['auto', 'google', 'mymemory', 'llm'];
    const curProv =
      trApi && typeof trApi.getProvider === 'function' ? trApi.getProvider() : 'auto';
    const switchProvider = (id) => {
      if (!trApi || typeof trApi.setProvider !== 'function') return;
      const next = trApi.setProvider(id);
      syncProvButtons();
      flashToast(L('trProvSwitched', { name: trApi.providerLabel(next) }));
      if (langMode === 'orig') return;
      segments = segments.map((s) => {
        if (!s || !s.contentZh) return s;
        const { contentZh, ...rest } = s;
        return rest;
      });
      translating = false;
      paintCatalogTexts();
      ensureRailTranslations().catch(() => {});
    };
    for (const id of provIds) {
      const lab =
        trApi && typeof trApi.providerLabel === 'function' ? trApi.providerLabel(id) : id;
      viewMenu.panel.append(
        mkMenuItem(lab, id === curProv ? 'is-checked' : '', `tr-prov-${id}`, () => {
          switchProvider(id);
        }),
      );
    }
    const viewSep2 = document.createElement('div');
    viewSep2.className = 'tip-menu-sep';
    viewMenu.panel.append(viewSep2);
    viewMenu.panel.append(
      mkMenuItem(
        followPaused ? L('resume') : L('pause'),
        followPaused ? 'is-on' : '',
        'follow',
        () => {
          followPaused = !followPaused;
          syncFollowBtn();
          if (!followPaused) {
            focusIdx = active >= 0 ? active : focusIdx;
            paintCatalogFocus({ skipScroll: false });
            const on = railEl?.querySelector(`[data-i="${active}"]`);
            try {
              on?.scrollIntoView({ block: 'nearest' });
            } catch {
              /* ignore */
            }
            flashToast(L('followOn'));
          } else {
            flashToast(L('followOff'));
          }
        },
      ),
    );

    const selectMenu = mkMenu(L('menuSelect') || '选择');
    selectMenu.panel.append(
      mkMenuItem(L('selectAll'), '', '', () => {
        selectAllInCatalog();
      }),
      mkMenuItem(L('selectVisible'), '', '', () => {
        const n = selectVisibleInCatalog();
        flashToast(n ? L('visiblePicked', { n }) : L('visibleNone'));
      }),
      mkMenuItem(L('clearSel'), '', '', () => {
        selected = new Set();
        paintCatalogFocus({ skipScroll: true });
      }),
    );

    const toolsMenu = mkMenu(L('menuTools') || '工具');
    toolsMenu.panel.append(
      mkMenuItem(L('seekPlay'), '', '', () => {
        const s = segments[focusIdx];
        if (!s) return;
        active = focusIdx;
        seekLocal(s.from, { index: focusIdx });
        setRailClasses();
      }),
      mkMenuItem(L('timestamp'), '', '', async () => {
        const text = window.prompt(L('notePrompt'));
        if (text == null) return;
        const ok = await saveTimestampNote(text);
        if (!ok) flashToast(L('noteSaveFail'));
      }),
    );
    const toolsSep = document.createElement('div');
    toolsSep.className = 'tip-menu-sep';
    toolsMenu.panel.append(toolsSep);
    toolsMenu.panel.append(
      mkMenuItem(L('exportSubs'), '', 'export', () => {
        openExportPop();
      }),
      mkMenuItem(L('clipPortal') || '推送到过目', '', '', () => {
        pushNotesToPortal().catch(() => flashToast(L('clipPortalFail') || '推送失败'));
      }),
    );

    menubar.append(viewMenu.wrap, selectMenu.wrap, toolsMenu.wrap);

    const askBtn = mkTool(L('askSelected'), 'primary', '', async () => {
      if (!selected.size && focusIdx >= 0) selected.add(focusIdx);
      if (!selected.size) {
        flashToast(L('pickFirst'));
        return;
      }
      const out = await askWithSelection('', true, true);
      flashToast(out.panelOpened === false ? L('openPanel') : L('quotedPanel'));
    });

    const barRow = document.createElement('div');
    barRow.className = 'tip-bar-row tip-tools';
    barRow.append(menubar, askBtn);

    const headTop = document.createElement('div');
    headTop.className = 'tip-head-top';
    headTop.append(kicker);
    head.append(headTop, barRow);

    const searchRow = document.createElement('div');
    searchRow.className = 'tip-search-row';
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.placeholder = L('searchPh');
    searchInput.autocomplete = 'off';
    if (searchQuery) searchInput.value = searchQuery;
    const searchCount = document.createElement('span');
    searchCount.className = 'tip-search-count';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.textContent = '↑';
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.textContent = '↓';
    searchInput.addEventListener('input', () => {
      tipPinned = true;
      applySearchHits(searchInput.value);
    });
    searchInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        tipPinned = true;
        if (!searchMatches.length) applySearchHits(searchInput.value);
        jumpSearch(e.shiftKey ? -1 : 1);
      }
    });
    prevBtn.addEventListener('click', (e) => {
      e.preventDefault();
      tipPinned = true;
      jumpSearch(-1);
    });
    nextBtn.addEventListener('click', (e) => {
      e.preventDefault();
      tipPinned = true;
      jumpSearch(1);
    });
    searchRow.append(searchInput, searchCount, prevBtn, nextBtn);
    const searchMeta = document.createElement('p');
    searchMeta.className = 'tip-search-meta';
    searchMeta.hidden = true;

    const catalog = document.createElement('div');
    catalog.className = 'tip-catalog';
    catalog.setAttribute('role', 'listbox');
    /** @type {number[]} */
    let indices;
    if (searchQuery) {
      indices = searchMatches.map((m) => m.index);
    } else {
      const n = Math.min(segments.length, MAX_LIST);
      indices = Array.from({ length: n }, (_, i) => i);
    }
    for (const i of indices) {
      const s = segments[i];
      if (!s) continue;
      const row = document.createElement('div');
      row.className =
        'tip-row' +
        (langMode === 'bi' ? ' is-bi' : '') +
        (searchQuery ? ' is-hit' : '') +
        (searchMatches[searchCursor]?.index === i ? ' is-hit-on' : '');
      row.dataset.i = String(i);
      row.setAttribute('role', 'option');
      row.tabIndex = 0;

      const wrap = document.createElement('span');
      wrap.className = 'tip-row-check-wrap';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'tip-row-check';
      chk.checked = selected.has(i);
      chk.tabIndex = 0;
      // Prevent row seek on any interaction with the checkbox hit area.
      ['pointerdown', 'mousedown', 'dblclick'].forEach((ev) => {
        wrap.addEventListener(ev, (e) => e.stopPropagation());
      });
      wrap.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        tipPinned = true;
        if (e.shiftKey && lastAnchorIdx >= 0) {
          selectRange(lastAnchorIdx, i);
        } else {
          toggleSelect(i);
          lastAnchorIdx = i;
        }
        chk.checked = selected.has(i);
      });
      wrap.append(chk);

      const body = document.createElement('div');
      body.className = 'tip-row-body';
      const tEl = document.createElement('span');
      tEl.className = 'tip-row-t';
      tEl.textContent = ts(s.from);
      const qEl = document.createElement('p');
      qEl.className = 'tip-row-q';
      if (langMode === 'bi') {
        qEl.textContent = String(s.content || '');
        body.append(tEl, qEl);
        const zh = String(s.contentZh || '').trim();
        if (zh && zh !== s.content) {
          const zhEl = document.createElement('p');
          zhEl.className = 'tip-row-zh';
          zhEl.textContent = zh;
          body.append(zhEl);
        }
      } else {
        qEl.textContent = segmentLineText(s);
        body.append(tEl, qEl);
      }

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'tip-row-del';
      del.title = L('deleteCue');
      del.setAttribute('aria-label', L('deleteCue'));
      del.textContent = '×';
      ['pointerdown', 'mousedown', 'dblclick'].forEach((ev) => {
        del.addEventListener(ev, (e) => e.stopPropagation());
      });
      del.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        tipPinned = true;
        deleteOneSegment(i);
      });

      row.append(wrap, body, del);
      row.addEventListener('pointerenter', () => {
        focusIdx = i;
        // Don't rebuild/scroll while auto-following — mouse over scrolling list steals 跟读.
        if (!followPaused) {
          row.classList.add('is-peek');
          return;
        }
        paintCatalogFocus({ skipScroll: true });
      });
      row.addEventListener('pointerleave', () => {
        if (!followPaused) row.classList.remove('is-peek');
      });
      row.addEventListener('click', (e) => {
        if (e.target.closest('.tip-row-check-wrap, .tip-row-del')) return;
        tipPinned = true;
        focusIdx = i;
        if (e.shiftKey && lastAnchorIdx >= 0) {
          selectRange(lastAnchorIdx, i);
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          toggleSelect(i);
          lastAnchorIdx = i;
          return;
        }
        active = i;
        lastAnchorIdx = i;
        seekLocal(s.from, { index: i });
        paintCatalogFocus({ skipScroll: true });
        const railBtn = railEl?.querySelector(`[data-i="${i}"]`);
        railBtn?.classList.add('is-jumping');
        setTimeout(() => railBtn?.classList.remove('is-jumping'), 560);
      });
      catalog.append(row);
    }
    if (searchQuery && !searchMatches.length) {
      const empty = document.createElement('p');
      empty.className = 'tip-kicker';
      empty.style.padding = '8px 10px';
      empty.textContent = L('noMatchHints');
      catalog.append(empty);
    } else if (!searchQuery && segments.length > MAX_LIST) {
      const more = document.createElement('p');
      more.className = 'tip-kicker';
      more.style.padding = '6px 10px';
      more.textContent = L('moreCues', { n: segments.length - MAX_LIST });
      catalog.append(more);
    }

    const ask = document.createElement('div');
    ask.className = 'tip-ask';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'tip-ask-input';
    input.placeholder = L('askPh');
    const send = document.createElement('button');
    send.type = 'button';
    send.className = 'tip-ask-send';
    send.textContent = L('send');
    const submit = async () => {
      tipPinned = true;
      if (!selected.size && focusIdx >= 0) selected.add(focusIdx);
      if (!selected.size) {
        flashToast(L('pickOrFocus'));
        return;
      }
      send.disabled = true;
      input.disabled = true;
      try {
        const prompt = String(input.value || '').trim();
        const out = await askWithSelection(prompt, !prompt, true);
        input.value = '';
        flashToast(
          out.panelOpened === false
            ? '请打开侧栏'
            : prompt
              ? '已送到侧栏'
              : '已引用到侧栏输入框',
        );
      } finally {
        send.disabled = false;
        input.disabled = false;
      }
    };
    send.addEventListener('click', (e) => {
      e.preventDefault();
      submit();
    });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        tipPinned = false;
        hideTip();
      }
    });
    input.addEventListener('focus', () => {
      tipPinned = true;
    });
    ask.append(input, send);

    side.append(head, searchRow, searchMeta, catalog, ask);
    tipEl.append(detail, side);
    if (tipEl.classList.contains('is-loading') && seekLoadIndex >= 0) {
      setSeekLoading(true, { index: seekLoadIndex });
    }
    paintCatalogFocus({ skipScroll: true });
    paintSearchSummary();
    if (trProg.total > 0) paintTranslateProgress(trProg.done, trProg.total);
  }

  function showCatalog(focus) {
    if (!tipEl || !segments.length) return;
    if (hideTipTimer) {
      clearTimeout(hideTipTimer);
      hideTipTimer = 0;
    }
    if (!ensure()) return;
    focusIdx = focus >= 0 ? focus : active >= 0 ? active : 0;
    buildTipShell(false);
    tipEl.hidden = false;
    tipEl.classList.add('is-on');
    if (scrimEl) scrimEl.hidden = false;
    positionTipNearPointer();
    setRailClasses();
  }

  function paintRail() {
    if (!prefOn || !isVideoPage() || !segments.length) {
      if (railEl) {
        railEl.hidden = true;
        railEl.replaceChildren();
      }
      hideTip();
      return;
    }
    if (!ensure() || !railEl) return;
    syncRailTheme();
    applyRailMark();
    railEl.replaceChildren();
    railEl.hidden = false;
    tipBuiltFor = '';
    const n = Math.min(segments.length, MAX_DOTS);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < n; i += 1) {
      const s = segments[i];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rail-dot' + (i === active ? ' is-on' : '');
      btn.dataset.i = String(i);
      btn.dataset.from = String(s.from);
      btn.setAttribute('aria-label', `${ts(s.from)} ${clip(s.content, 40)}`);
      btn.innerHTML = '<i aria-hidden="true"></i>';
      let readyTimer = 0;
      btn.addEventListener('pointerenter', (e) => {
        lastPtr = { x: e.clientX, y: e.clientY };
        clearTimeout(readyTimer);
        focusIdx = i;
        setRailClasses();
        readyTimer = setTimeout(() => showCatalog(i), PEEK_MS);
      });
      btn.addEventListener('pointermove', (e) => {
        lastPtr = { x: e.clientX, y: e.clientY };
      });
      btn.addEventListener('pointerleave', (e) => {
        clearTimeout(readyTimer);
        const to = e.relatedTarget;
        if (tipEl && to && (to === tipEl || tipEl.contains(/** @type {Node} */ (to)))) return;
        if (!tipPinned) hideTip(240);
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        clearTimeout(readyTimer);
        lastPtr = { x: e.clientX, y: e.clientY };
        tipPinned = true;
        focusIdx = i;
        active = i;
        if (e.shiftKey && lastAnchorIdx >= 0) {
          selectRange(lastAnchorIdx, i);
          showCatalog(i);
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          toggleSelect(i);
          lastAnchorIdx = i;
          showCatalog(i);
          return;
        }
        lastAnchorIdx = i;
        showCatalog(i);
        seekLocal(s.from, { index: i });
        btn.classList.add('is-jumping');
        setTimeout(() => btn.classList.remove('is-jumping'), 560);
      });
      frag.appendChild(btn);
    }
    railEl.appendChild(frag);
  }

  function indexForTime(t) {
    if (!segments.length) return -1;
    let idx = 0;
    for (let i = 0; i < segments.length; i += 1) {
      const s = segments[i];
      const end =
        Number(s.to) > Number(s.from)
          ? Number(s.to)
          : Number(segments[i + 1]?.from) || s.from + 3;
      if (t >= s.from && t < end) return i;
      if (t >= s.from) idx = i;
    }
    return idx;
  }

  /** Small lag for cue-start anticipation; TED intro is handled by the MAIN bridge. */
  function followTimeOffset() {
    return isTedHost() ? 0.35 : 0;
  }

  function syncActiveFromTime(tRaw) {
    if (!segments.length) return;
    const t = Math.max(0, (Number(tRaw) || 0) - followTimeOffset());
    const idx = indexForTime(t);
    if (idx < 0) return;
    const changed = idx !== active;
    active = idx;
    setRailClasses();
    if (followPaused) {
      // Still refresh row highlight when tip is open, but never steal scroll.
      if (tipIsOpen()) paintCatalogFocus({ skipScroll: true });
      return;
    }
    // Keep focus with playback so detail + highlight stay in sync while 跟读.
    focusIdx = idx;
    if (tipIsOpen()) {
      paintCatalogFocus({ skipScroll: false });
    }
    if (changed && railEl) {
      const on = railEl.querySelector(`[data-i="${idx}"]`);
      try {
        // Only scroll the rail strip itself, not the page.
        const railBox = railEl.getBoundingClientRect();
        const rowBox = on?.getBoundingClientRect();
        if (
          on &&
          rowBox &&
          (rowBox.top < railBox.top || rowBox.bottom > railBox.bottom)
        ) {
          on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      } catch {
        /* ignore */
      }
    }
  }

  function syncActiveFromVideo() {
    const t = readPlaybackTime();
    if (t < 0) return;
    syncActiveFromTime(t);
  }

  function bindVideoWatch() {
    bindPlayerBridge();
    bindYtIframeTimeWatch();
    kickYtIframeListening();
    const v = videoEl();
    if (!v) return;
    if (boundVideo === v) return;
    boundVideo = v;
    v.addEventListener('timeupdate', () => {
      if (!prefOn) return;
      syncActiveFromVideo();
    });
    v.addEventListener('seeked', () => {
      if (!prefOn) return;
      syncActiveFromVideo();
    });
    v.addEventListener('play', () => {
      if (!prefOn) return;
      syncActiveFromVideo();
    });
  }

  // TED/Khan 常换 <video> 或嵌 YT iframe；定时补绑 + 兜底跟读 + 踢 iframe listening
  setInterval(() => {
    if (!prefOn || !isVideoPage()) return;
    bindVideoWatch();
    kickYtIframeListening();
    if (preferYtEmbed() || ytEmbedIframes().length) pollYtCurrentTime();
    if (!bridgeFresh()) {
      postToPlayerBridge('ping');
      probeMainWorldTime();
    }
    if (segments.length) syncActiveFromVideo();
  }, 400);

  bindPlayerBridge();

  async function loadPref() {
    try {
      await globalThis.LookonVideoRailI18n?.load?.();
    } catch {
      /* ignore */
    }
    try {
      const data = await chrome.storage.local.get(PREF_KEY);
      prefOn = data[PREF_KEY] !== false;
    } catch {
      prefOn = true;
    }
    await loadLangMode();
    await loadRailMark();
  }

  async function mergeCachedZh(list) {
    const id = pageKey();
    if (!id || id === location.href || !list.length) return list;
    try {
      const data = await chrome.storage.local.get('lookon_video_translation_cache');
      const bag = data.lookon_video_translation_cache;
      if (!bag || typeof bag !== 'object') return list;
      const keyed = bag[cacheKeyForVideo(id)];
      const legacy = bag[`openvid:${id}`];
      const entry =
        keyed && keyed.map
          ? keyed
          : translateTargetCode() === 'zh-CN' && legacy && legacy.map
            ? legacy
            : null;
      const map = entry && entry.map && typeof entry.map === 'object' ? entry.map : null;
      if (!map) return list;
      return list.map((s, i) => {
        if (String(s?.contentZh || '').trim()) return s;
        const zh = String(map[String(i)] || '').trim();
        return zh ? { ...s, contentZh: zh } : s;
      });
    } catch {
      return list;
    }
  }

  async function fetchSegments({ force = false } = {}) {
    if (!isVideoPage()) return [];
    const res = await runtimeSend({
      type: 'openvid_rail_load',
      payload: { url: location.href, force: !!force },
    });
    if (!res || !res.ok || !Array.isArray(res.segments)) return [];
    const mapped = res.segments
      .filter((s) => s && typeof s.from === 'number')
      .map((s) => {
        const content = String(s.content || '').trim();
        const contentZh = String(s.contentZh || '').trim();
        const row = {
          from: s.from,
          to: typeof s.to === 'number' ? s.to : undefined,
          content,
        };
        // Keep TED native bilingual zh when present; cache merge can still fill gaps.
        if (contentZh && contentZh !== content) row.contentZh = contentZh;
        return row;
      })
      .filter((s) => s.content);
    return mergeCachedZh(mapped);
  }

  /** Khan hydrates late; TED SPA needs a second pass after talk HTML settles. */
  let emptyRetryTimers = [];
  function clearEmptyRetries() {
    for (const t of emptyRetryTimers) clearTimeout(t);
    emptyRetryTimers = [];
  }
  function scheduleEmptyRetries(pageAtSchedule) {
    clearEmptyRetries();
    for (const ms of [1000, 2500, 5000]) {
      emptyRetryTimers.push(
        setTimeout(() => {
          if (pageKey() !== pageAtSchedule) return;
          if (segments.length) return;
          refresh(true);
        }, ms),
      );
    }
  }

  async function refresh(force) {
    const gen = ++bootGen;
    await loadPref();
    if (!prefOn || !isVideoPage()) {
      clearEmptyRetries();
      tearDown();
      segments = [];
      loadingSegs = false;
      paintTranslateProgress(0, 0);
      return;
    }
    const key = pageKey();
    if (!force && key === lastUrl && segments.length) {
      paintRail();
      paintRailChip();
      bindVideoWatch();
      if (langMode !== 'orig') ensureRailTranslations().catch(() => {});
      return;
    }
    // Show rail shell + loading chip immediately — no need to open sidepanel.
    ensure();
    if (railEl) {
      railEl.hidden = false;
      loadingSegs = true;
      paintRailChip();
    }
    let segs = [];
    try {
      segs = await fetchSegments({ force: !!force });
    } finally {
      if (gen === bootGen) loadingSegs = false;
    }
    if (gen !== bootGen) return;
    lastUrl = key;
    segments = segs;
    active = -1;
    focusIdx = -1;
    selected = new Set();
    tipBuiltFor = '';
    // New page / new talk — resume auto-follow so catalog tracks playback.
    followPaused = false;
    boundVideo = null;
    ytIframeTime = -1;
    ytIframeTimeAt = 0;
    bridgeTime = -1;
    bridgeTimeAt = 0;
    bridgePaused = true;
    bridgeVia = '';
    // Keep bridgeEverReady — MAIN bridge persists across SPA navigations.
    paintRail();
    paintRailChip();
    bindVideoWatch();
    syncActiveFromVideo();
    if (langMode !== 'orig' && segments.length) {
      ensureRailTranslations().catch(() => {});
    }
    if (!segments.length) scheduleEmptyRetries(key);
    else clearEmptyRetries();
  }

  globalThis.addEventListener?.('lookon-video-rail-lang', () => {
    segments = segments.map((s) => {
      if (!s || !s.contentZh) return s;
      const { contentZh, ...rest } = s;
      return rest;
    });
    tipBuiltFor = '';
    if (tipIsOpen()) buildTipShell(true);
    if (langMode !== 'orig') ensureRailTranslations().catch(() => {});
  });

  document.addEventListener(
    'pointerdown',
    (e) => {
      lastPtr = { x: e.clientX, y: e.clientY };
      if (!tipIsOpen()) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(tipEl) || path.includes(railEl) || path.includes(scrimEl)) return;
      // Outside host entirely
      if (root && (e.target === root || root.contains(/** @type {Node} */ (e.target)))) return;
      tipPinned = false;
      hideTip();
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && tipIsOpen()) {
        tipPinned = false;
        hideTip();
      }
    },
    true,
  );

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[PREF_KEY]) return;
    prefOn = changes[PREF_KEY].newValue !== false;
    if (!prefOn) tearDown();
    else refresh(true);
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'openvid_rail_push' && Array.isArray(msg.payload?.segments)) {
      if (!prefOn) return;
      const wantKey = String(msg.payload.pageKey || '').trim();
      if (wantKey && wantKey !== pageKey()) return;
      const mapped = msg.payload.segments
        .filter((s) => s && typeof s.from === 'number' && String(s.content || '').trim())
        .map((s) => ({
          from: s.from,
          to: typeof s.to === 'number' ? s.to : undefined,
          content: String(s.content || '').trim(),
        }));
      mergeCachedZh(mapped).then((withZh) => {
        if (wantKey && wantKey !== pageKey()) return;
        segments = withZh;
        lastUrl = pageKey();
        tipBuiltFor = '';
        selected = new Set();
        if (segments.length) clearEmptyRetries();
        paintRail();
        paintRailChip();
        bindVideoWatch();
        syncActiveFromVideo();
        if (langMode !== 'orig') ensureRailTranslations().catch(() => {});
      });
    }
    if (msg.type === 'openvid_rail_refresh') refresh(true);
  });

  // Sidepanel polls this for live cue follow on TED/Khan.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'openvid_rail_time') return;
    try {
      bindVideoWatch();
      const t = readPlaybackTime();
      sendResponse({
        ok: t >= 0,
        t: Math.max(0, t),
        active,
        followPaused,
        pageKey: pageKey(),
      });
    } catch (e) {
      sendResponse({ ok: false, error: String((e && e.message) || e) });
    }
    return true;
  });

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[CATALOG_STYLE_KEY]) {
        const raw = changes[CATALOG_STYLE_KEY].newValue;
        const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const next = o.railMark === 'bar' ? 'bar' : 'dot';
        if (next !== railMark) {
          railMark = next;
          applyRailMark();
        }
      }
      if (changes[LANG_MODE_KEY]) {
        const next = normalizeLangMode(changes[LANG_MODE_KEY].newValue);
        if (next === langMode) {
          syncLangButtons();
        } else {
          langMode = next;
          tipBuiltFor = `${segments.length}:${lastUrl}:${langMode}:${L('exportSubs')}`;
          syncLangButtons();
          if (tipIsOpen()) paintCatalogTexts();
          if (langMode !== 'orig' && countNeedZh()) {
            ensureRailTranslations().catch(() => {});
          }
        }
      }
      if (changes.lookon_video_translation_cache && segments.length) {
        mergeCachedZh(segments).then((withZh) => {
          segments = withZh;
          tipBuiltFor = `${segments.length}:${lastUrl}:${langMode}:${L('exportSubs')}`;
          if (tipIsOpen()) paintCatalogTexts();
        });
      }
    });
  } catch {
    /* ignore */
  }

  let hrefWatch = location.href;
  function onSpaNavigate() {
    const href = location.href;
    if (href === hrefWatch) return;
    hrefWatch = href;
    lastUrl = '';
    clearEmptyRetries();
    // Drop in-memory cues immediately so the rail doesn't keep the previous talk.
    segments = [];
    active = -1;
    focusIdx = -1;
    selected = new Set();
    tipBuiltFor = '';
    paintRail();
    paintRailChip();
    refresh(true);
  }

  setInterval(onSpaNavigate, 700);
  window.addEventListener('popstate', onSpaNavigate);
  window.addEventListener('hashchange', onSpaNavigate);
  // TED / Khan often pushState without popstate — patch history.
  try {
    const wrap = (fn) =>
      function patchedHistory(...args) {
        const ret = fn.apply(this, args);
        queueMicrotask(onSpaNavigate);
        return ret;
      };
    history.pushState = wrap(history.pushState.bind(history));
    history.replaceState = wrap(history.replaceState.bind(history));
  } catch {
    /* ignore */
  }

  // YouTube SPA: yt-navigate-finish fires after in-app navigations
  document.addEventListener('yt-navigate-finish', () => {
    lastUrl = '';
    refresh(true);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => refresh(false), { once: true });
  } else {
    refresh(false);
  }
})();
