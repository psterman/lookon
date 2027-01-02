/**
 * Forum virtual directory — content script for registered forum sites
 * (forum-sites.js; adapters in forum-vdir-parse.js).
 * Guomu outer-edge dock (not Chrome sidepanel / not a drawer).
 */
(() => {
  // Only skip if a previous injection fully booted (deps + listeners).
  if (globalThis.__lookonForumVdirBooted === 1) return;

  const Sites = globalThis.LookonForumSites;
  const Core = globalThis.LookonForumVdirCore;
  const Parse = globalThis.LookonForumVdirParse;
  const RailApi = globalThis.LookonForumVdirRail;
  const Preview = globalThis.LookonForumVdirPreview;
  if (!Sites || !Core || !Parse || !RailApi || !Preview) {
    // Allow a later injection (after preview.js arrives) to boot.
    globalThis.__lookonForumVdirBooted = 0;
    return;
  }
  globalThis.__lookonForumVdirBooted = 1;

  const sourceId = Preview.newSourceId();
  let snapshotRev = 0;
  const previewPerf = Preview.createPerf();
  const previewCache = Preview.createPreviewCache();

  const PREF = Sites.ENABLED_KEY;
  const SITE_PREF = Sites.SITE_ENABLED_KEY;
  const site = Sites.siteForHost(location.hostname);
  const siteId = site?.id || '';
  const caps = site?.capabilities || {}; // capability gates, not site-name branches
  const FREEZE_CLASS = 'lookon-vdir-list-frozen';
  const GHOST_CLASS = 'lookon-vdir-ghost';
  const PAGE_STYLE_ID = 'lookon-forum-vdir-page-style';

  /** @type {any[]} */
  let threads = [];
  /**
   * Durable XHS 评/藏 cache by noteId. parseNow / MutationObserver rebuild
   * list cards as likes-only and would wipe hydrate — re-apply from here.
   * Local-only: never triggers signed /feed.
   * @type {Map<string, object>}
   */
  const xhsMetricsCache = new Map();
  let v2exNodes = [];
  let linuxdoTags = null;
  let v2exFavoriteNodes = null;
  let v2exFavoriteTimer = null;
  let v2exMember = null;
  let linuxdoMember = null;
  let graveEnabled = true;
  let thresholds = Core.normalizeThresholds(null);
  /** @type {Set<string>} */
  let readSet = new Set();
  /** @type {Set<string>} */
  let repliedSet = new Set();
  let prefOn = true;
  let filterTag = null;
  /** @type {ReturnType<typeof RailApi.createRail> | null} */
  let rail = null;
  /** @type {ShadowRoot | null} */
  let shadow = null;
  let ghostEl = null;
  let drawerGate = false;
  let mo = null;
  let lastUrl = '';
  let listPage = 1;
  let listLastPage = 1;
  let loadedThrough = 1;
  let loadingMore = false;
  /** @type {Record<number, 'ok' | 'loading' | 'error'>} */
  let pageStates = Object.create(null);
  /** @type {Record<string, string>} */
  let pagerUrls = Object.create(null);
  /** When true, observeFloors may scroll to saved lastPid (hero / hash resume). */
  let allowAutoResume = false;
  /** @type {'list' | 'thread' | null} */
  let mode = null;
  const SNAPSHOT_KEY = 'lookon_forum_vdir_snapshot';
  const VIEW_PREF_KEY = 'lookon_forum_vdir_view_prefs';
  const RESUME_KEY = 'lookon_forum_vdir_resume';
  const REF_STACK_KEY = 'lookon_forum_vdir_ref_stack';
  let resumeRecord = null;
  let refStack = [];
  let refBackButton = null;
  let threadModesBar = null;
  let galleryButton = null;
  let galleryPanel = null;
  let imageLightbox = null;
  let restoredResumeTid = '';
  let threadState = Object.create(null);
  let floorObserver = null;
  let floorPersistTimer = 0;
  const floorDwellTimers = new Map();
  let viewPrefs = { profile: 'hipda', layers: { heat: true, tags: true, read: true, new: true, star: true } };

  function isVdirUrl(url) {
    return !!Parse.getForumAdapter?.(url);
  }

  function detectMode(url) {
    const adapter = Parse.getForumAdapter?.(url);
    if (!adapter) return null;
    return adapter.isThread ? 'thread' : 'list';
  }

  function ensurePageStyle() {
    if (document.getElementById(PAGE_STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = PAGE_STYLE_ID;
    s.textContent = `
      .${FREEZE_CLASS} {
        opacity: 0.42 !important;
        pointer-events: none !important;
        overflow: hidden !important;
      }
      .${GHOST_CLASS} {
        outline: 2px dashed rgba(125, 111, 168, 0.7) !important;
        outline-offset: 2px !important;
      }
      .${GHOST_CLASS}.is-cancel {
        outline-color: #dc2626 !important;
      }
      body.lookon-vdir-compact .sign,
      body.lookon-vdir-compact .signature,
      body.lookon-vdir-compact .user-signature,
      body.lookon-vdir-compact .rate,
      body.lookon-vdir-compact .ratecl,
      body.lookon-vdir-compact .ratl,
      body.lookon-vdir-compact [id^="rate_"],
      body.lookon-vdir-compact .poi,
      body.lookon-vdir-compact .rateinfo { display: none !important; }
      .lookon-vdir-floor-hide { display: none !important; }
      .lookon-vdir-quote-badge {
        display: inline-block; margin-left: 8px; padding: 1px 7px; border-radius: 999px;
        background: #fff7ed; color: #c2410c; font: 600 11px/1.4 system-ui,sans-serif;
        vertical-align: middle;
      }
      .lookon-vdir-thread-modes {
        position: fixed; right: 70px; top: 56px; z-index: 2147483004;
        display: flex; flex-wrap: wrap; gap: 6px; max-width: min(420px, calc(100vw - 90px));
        padding: 6px; border-radius: 12px; background: rgba(255,255,255,0.94);
        border: 1px solid #bbf7d0; box-shadow: 0 4px 18px #0002;
      }
      .lookon-vdir-thread-modes button {
        appearance: none; border: 1px solid #dcfce7; background: #f0fdf4; color: #245842;
        border-radius: 999px; padding: 5px 10px; font: 600 12px system-ui,sans-serif; cursor: pointer;
      }
      .lookon-vdir-thread-modes button.is-on {
        background: #245842; color: #fff; border-color: transparent;
      }
      .lookon-vdir-thread-modes button.is-tree {
        background: #fff; border: 1.5px solid #a7b8ae; color: #3d5a4c;
      }
      .lookon-vdir-thread-modes button.is-tree.is-on {
        background: #e8f5ef; border-color: #245842; color: #245842;
      }
      .lookon-vdir-mode-tip {
        position: fixed; right: 70px; top: 100px; z-index: 2147483005;
        max-width: min(280px, calc(100vw - 90px)); padding: 8px 12px; border-radius: 10px;
        background: #245842; color: #fff; font: 600 12px/1.4 system-ui,sans-serif;
        box-shadow: 0 6px 20px #0003; opacity: 0; pointer-events: none;
        transition: opacity .2s ease;
      }
      .lookon-vdir-mode-tip.is-on { opacity: 1; }
      .lookon-vdir-tree-child { margin-left: 28px !important; border-left: 2px solid #bbf7d0 !important; padding-left: 10px !important; }
      .lookon-vdir-tree-child-2 { margin-left: 48px !important; }
      .lookon-vdir-ref-back,
      .lookon-vdir-trail {
        position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%);
        z-index: 2147483005; display: flex; flex-wrap: wrap; gap: 6px;
        justify-content: center; max-width: min(560px, calc(100vw - 24px));
      }
      .lookon-vdir-trail-btn,
      .lookon-vdir-ref-back {
        border: 1px solid #bbf7d0; border-radius: 999px; padding: 8px 12px;
        background: #fff; color: #245842; box-shadow: 0 4px 18px #0002;
        font: 600 12px system-ui,sans-serif; cursor: pointer; white-space: nowrap;
      }
      .lookon-vdir-trail-btn.is-accent { background: #245842; color: #fff; border-color: #245842; }
      .lookon-vdir-trail-btn.is-resume { background: #ecfdf5; color: #166534; border-color: #86efac; }
      .lookon-vdir-thread-modes button.is-mark-read {
        margin-left: 4px; background: #fff7ed; border-color: #fdba74; color: #c2410c;
      }
      .lookon-vdir-thread-modes button.is-mark-read.is-done {
        background: #e8f5ef; border-color: #245842; color: #245842;
      }
      .lookon-vdir-gallery-open { position: fixed; right: 70px; bottom: 20px; z-index: 2147483004; border: 1px solid #bbf7d0; border-radius: 999px; padding: 8px 12px; background: #fff; color: #245842; box-shadow: 0 4px 18px #0002; font: 600 12px system-ui,sans-serif; cursor: pointer; }
      .lookon-vdir-gallery { position: fixed; inset: 8vh 8vw; z-index: 2147483006; overflow: auto; padding: 16px; border-radius: 14px; background: #fff; box-shadow: 0 10px 40px #0005; display: none; }
      .lookon-vdir-gallery.is-on { display: block; }
      .lookon-vdir-gallery-grid { display: grid; grid-template-columns: repeat(auto-fill,minmax(150px,1fr)); gap: 10px; margin-top: 12px; }
      .lookon-vdir-gallery-item { border: 1px solid #e5e7eb; border-radius: 9px; padding: 5px; background: #fafafa; cursor: pointer; }
      .lookon-vdir-gallery-item img { width: 100%; height: 140px; object-fit: contain; display: block; }
      .lookon-vdir-gallery-item small { display:block; padding:4px; color:#687386; }
      .lookon-vdir-lightbox { position: fixed; inset: 0; z-index: 2147483007; display: none; place-items: center; background: #0b1020d9; padding: 5vh 5vw; }
      .lookon-vdir-lightbox.is-on { display: grid; }
      .lookon-vdir-lightbox img { max-width: 90vw; max-height: 80vh; object-fit: contain; }
      .lookon-vdir-lightbox button { border: 0; border-radius: 8px; padding: 8px 12px; margin: 8px 4px 0; cursor: pointer; }
      body.lookon-vdir-drawer-gate {
        overscroll-behavior-x: none;
      }
      @media (prefers-reduced-motion: reduce) {
        .lookon-vdir-thread-modes, .lookon-vdir-trail, .lookon-vdir-ref-back { transition: none !important; }
      }
    `;
    document.documentElement.appendChild(s);
  }

  function listScrollRoot() {
    return (
      document.querySelector('#postlist') ||
      document.querySelector('#threadlist') ||
      document.querySelector('div.searchlist') ||
      document.querySelector('body#search .datatable') ||
      document.querySelector('.bm_c') ||
      document.querySelector('#ct') ||
      document.scrollingElement ||
      document.documentElement
    );
  }

  function freezeList(on, ghost) {
    ensurePageStyle();
    const root = listScrollRoot();
    if (on) {
      root.classList.add(FREEZE_CLASS);
      if (ghost && ghost.classList) {
        if (ghostEl && ghostEl !== ghost) ghostEl.classList.remove(GHOST_CLASS, 'is-cancel');
        ghostEl = ghost;
        ghost.classList.add(GHOST_CLASS);
      }
    } else {
      root.classList.remove(FREEZE_CLASS);
      if (ghostEl) {
        ghostEl.classList.remove(GHOST_CLASS, 'is-cancel');
        ghostEl = null;
      }
    }
  }

  function gatePageDrawer(gate) {
    drawerGate = !!gate;
    document.body.classList.toggle('lookon-vdir-drawer-gate', drawerGate);
  }

  // Legacy: block page edge gestures while a drawer was open (rail-only now).
  function onTouchStartCapture(e) {
    if (!drawerGate) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    if (t.clientX < 24) {
      e.stopPropagation();
    }
  }
  document.addEventListener('touchstart', onTouchStartCapture, true);

  async function loadPrefs() {
    try {
      const data = await chrome.storage.local.get([
        PREF,
        SITE_PREF,
        Core.THRESHOLDS_KEY,
        Core.READ_KEY,
        Core.REPLIED_KEY,
        VIEW_PREF_KEY,
        RESUME_KEY,
        Core.THREAD_STATE_KEY,
        REF_STACK_KEY,
      ]);
      prefOn = Sites.isSiteEnabled(data, siteId);
      thresholds = Core.normalizeThresholds(data[Core.THRESHOLDS_KEY]);
      const reads = data[Core.READ_KEY];
      // Canonicalize to site-qualified keys; bare legacy tids are HiPDA's,
      // never the current site's (that was the cross-forum read leak).
      readSet = new Set((Array.isArray(reads) ? reads : []).map((k) => Sites.canonicalTopicKey(k)).filter(Boolean));
      const replied = data[Core.REPLIED_KEY];
      repliedSet = new Set((Array.isArray(replied) ? replied : []).map((k) => Sites.canonicalTopicKey(k)).filter(Boolean).slice(-2000));
      if (data[VIEW_PREF_KEY] && typeof data[VIEW_PREF_KEY] === 'object') viewPrefs = data[VIEW_PREF_KEY];
      resumeRecord = data[RESUME_KEY] && typeof data[RESUME_KEY] === 'object' ? data[RESUME_KEY] : null;
      threadState = Object.create(null);
      const rawState = data[Core.THREAD_STATE_KEY] && typeof data[Core.THREAD_STATE_KEY] === 'object' ? data[Core.THREAD_STATE_KEY] : {};
      for (const [rawKey, value] of Object.entries(rawState)) {
        const key = Sites.canonicalTopicKey(rawKey);
        if (!key || !value || typeof value !== 'object') continue;
        // hipda.com and 4d4y.com entries for one topic merge; keep newest.
        if (!threadState[key] || Number(value?.lastAccess || 0) >= Number(threadState[key]?.lastAccess || 0)) {
          threadState[key] = value;
        }
      }
      for (const key of readSet) {
        if (!threadState[key]) threadState[key] = { read: true, lastAccess: Date.now() };
      }
      refStack = (Array.isArray(data[REF_STACK_KEY]) ? data[REF_STACK_KEY] : [])
        .filter((x) => x && typeof x === 'object')
        .map((x) => ({ ...x, siteId: Sites.normalizeSiteId(x?.siteId) || 'hipda' }))
        .slice(-20);
      if (resumeRecord && !resumeRecord.siteId) resumeRecord = { ...resumeRecord, siteId: 'hipda' };
    } catch {
      /* ignore */
    }
  }

  async function markRead(tid, status = 'partial') {
    if (!tid) return;
    const key = stateKey(tid);
    const prev = threadState[key]?.read;
    // Never downgrade fully-read → partial via dwell.
    const next =
      status === 'read' || prev === 'read'
        ? 'read'
        : status === 'partial' || status === true
          ? 'partial'
          : prev || 'partial';
    readSet.add(stateKey(tid));
    updateThreadState(tid, { read: next }, true);
    try {
      await chrome.storage.local.set({ [Core.READ_KEY]: [...readSet].slice(-2000) });
    } catch {
      /* ignore */
    }
  }

  function stateKey(tid) { return Sites.topicKey(siteId, tid); }
  function hasRead(tid) { return readSet.has(stateKey(tid)); }
  /** Bare tids of this site only, for rail/panel which key rows by tid. */
  function siteTidSet(set) {
    const prefix = `${siteId}:`;
    return new Set([...set].filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)));
  }
  function activeTid() { return Parse.tidFromUrl(location.href); }
  function persistThreadStateSafe(state) {
    try {
      if (!chrome?.runtime?.id || !chrome?.storage?.local) return;
      chrome.storage.local.set({ [Core.THREAD_STATE_KEY]: state }).catch(() => {
        try {
          if (!chrome?.runtime?.id) return;
          threadState = Core.pruneThreadState(threadState, 1000);
          chrome.storage.local.set({ [Core.THREAD_STATE_KEY]: threadState }).catch(() => {});
        } catch {
          /* extension reloaded — content script is stale */
        }
      });
    } catch {
      /* Extension context invalidated after reload/update */
    }
  }

  function updateThreadState(tid, patch, persist = false) {
    if (!tid) return;
    const key = stateKey(tid);
    const prev = threadState[key] || {};
    threadState[key] = { ...prev, ...patch, lastAccess: Date.now() };
    if (!persist) return;
    clearTimeout(floorPersistTimer);
    floorPersistTimer = setTimeout(() => {
      threadState = Core.pruneThreadState(threadState, 5000);
      persistThreadStateSafe(threadState);
    }, 80);
  }

  function threadTitleForResume() {
    const title = Parse.getForumAdapter?.(location.href)?.threadTitle?.(document);
    return String(title || threads.find(t => t.kind === 'post' && t.threadTitle)?.threadTitle || '')
      .replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  /** Immediate persist of floor / resume — used on leave so debounce is not lost. */
  function flushReadingProgress() {
    if (mode !== 'thread') return;
    const tid = activeTid();
    if (!tid) return;
    const key = stateKey(tid);
    const state = threadState[key] || {};
    if (Number(state.lastFloor) > 0 && state.read !== 'read') {
      threadState[key] = { ...state, read: state.read || 'partial', lastAccess: Date.now() };
    }
    clearTimeout(floorPersistTimer);
    floorPersistTimer = 0;
    threadState = Core.pruneThreadState(threadState, 5000);
    const saved = threadState[key] || {};
    const resumePage = Math.max(1, Number(saved.lastPage) || listPage || 1);
    let resumeUrl = location.href.split('#')[0];
    try {
      resumeUrl = (Parse.getForumAdapter?.(location.href)?.buildPageUrl?.(location.href, resumePage, { pagerUrls }) || Parse.buildThreadPageUrl(location.href, resumePage, { pagerUrls }));
    } catch {
      /* keep */
    }
    if (saved.lastPid) {
      const hash = caps.apiPreview
        ? (Number(saved.lastFloor) > 0 ? `#reply${saved.lastFloor}` : `#r_${saved.lastPid}`)
        : `#pid${saved.lastPid}`;
      resumeUrl = `${String(resumeUrl).split('#')[0]}${hash}`;
    }
    resumeRecord = {
      siteId,
      tid: String(tid),
      title: threadTitleForResume(),
      url: resumeUrl,
      page: resumePage,
      floor: Number(saved.lastFloor) || null,
      pid: String(saved.lastPid || ''),
      at: Date.now(),
    };
    try {
      if (!chrome?.runtime?.id || !chrome?.storage?.local) return;
      chrome.storage.local.set({
        [Core.THREAD_STATE_KEY]: threadState,
        [RESUME_KEY]: resumeRecord,
        [Core.READ_KEY]: [...readSet].slice(-2000),
      }).catch(() => {});
    } catch {
      /* Extension context invalidated after reload/update */
    }
  }

  /** Manual「标记已读」— confirm current thread (or list tid) as fully read. */
  async function markThreadFullyRead(tid = activeTid()) {
    const id = String(tid || '').trim();
    if (!id) return { ok: false, error: 'no_tid' };
    const posts =
      mode === 'thread' && String(activeTid()) === id
        ? threads.filter((t) => t.kind === 'post')
        : [];
    const listRow = threads.find((t) => t.kind !== 'post' && String(t.tid) === id);
    const maxFloor = Math.max(
      0,
      ...posts.map((p) => Number(p.floor) || 0),
      Number(threadState[stateKey(id)]?.lastFloor) || 0,
    );
    const lastPost =
      posts.find((p) => Number(p.floor) === maxFloor) ||
      posts[posts.length - 1] ||
      null;
    const replies =
      listRow?.replies != null
        ? Number(listRow.replies)
        : Math.max(0, maxFloor > 0 ? maxFloor - 1 : 0);
    await markRead(id, 'read');
    updateThreadState(
      id,
      {
        read: 'read',
        lastFloor: maxFloor || Number(threadState[stateKey(id)]?.lastFloor) || 0,
        lastPid: String(lastPost?.pid || threadState[stateKey(id)]?.lastPid || ''),
        lastReplyCount: replies,
        seenAt: Date.now(),
      },
      true,
    );
    if (mode === 'thread' && String(activeTid()) === id) flushReadingProgress();
    else {
      clearTimeout(floorPersistTimer);
      floorPersistTimer = 0;
      threadState = Core.pruneThreadState(threadState, 5000);
      try {
        await chrome.storage.local.set({ [Core.THREAD_STATE_KEY]: threadState });
      } catch {
        /* ignore */
      }
    }
    publishSnapshot();
    rail?.paint();
    if (mode === 'thread') {
      const live = threads.filter((t) => t.kind === 'post');
      bindThreadHelpers(live);
    }
    return { ok: true, tid: id };
  }

  /**
   * Recompute quote/OP/hot derived fields for all loaded floors, then refresh
   * live-DOM badges/filters. Snapshot always rebuilds hotComments from this set.
   */
  function recomputeLoadedPostDerived() {
    if (mode !== 'thread') return;
    const posts = threads.filter((t) => t.kind === 'post');
    if (!posts.length) return;

    // Dedupe by pid (prefer live DOM row)
    const byPid = new Map();
    for (const post of posts) {
      const id = String(post.pid || post.tid || '');
      if (!id) continue;
      const prev = byPid.get(id);
      if (!prev || (post.element && !prev.element)) byPid.set(id, post);
    }
    const unique = Array.from(byPid.values());
    if (unique.length !== posts.length) {
      threads = threads.filter((t) => t.kind !== 'post').concat(unique);
    }

    if (typeof Parse.applyQuoteCounts === 'function') Parse.applyQuoteCounts(unique);

    const tid = activeTid();
    const opUid = String(
      unique.find((p) => Number(p.floor) === 1)?.authorId ||
        threadState[stateKey(tid)]?.opUid ||
        '',
    );
    if (opUid && tid) {
      const cur = threadState[stateKey(tid)] || {};
      if (cur.opUid !== opUid) updateThreadState(tid, { opUid }, true);
    }
    for (const post of unique) {
      post.isOp =
        Number(post.floor) === 1 ||
        (!!opUid && String(post.authorId || '') === opUid);
    }

    const hot = Parse.buildHotComments?.(unique, 3) || [];
    for (const post of unique) post.hotComments = hot;

    // DOM ops no-op when element is null (prefetched pages)
    applyThreadTreeIndent(unique);
    applyThreadFloorVisibility(unique);
    paintQuoteBadges(unique);
    paintThreadModesBar(unique);
  }

  /** @deprecated use recomputeLoadedPostDerived */
  function refreshThreadQuoteCounts() {
    recomputeLoadedPostDerived();
  }

  function postDomId(pid) {
    const id = String(pid || '');
    if (!id || id === 'op') return '';
    return caps.apiPreview ? `r_${id}` : `pid${id}`;
  }

  function findPostElement(pid, floor) {
    const domId = postDomId(pid);
    if (domId) {
      const el = document.getElementById(domId);
      if (el) return el;
    }
    if (caps.apiPreview && Number(floor) > 0) {
      const a = document.querySelector(`a[href$="#reply${Number(floor)}"], a[href*="#reply${Number(floor)}"]`);
      if (a?.closest?.('.cell')) return a.closest('.cell');
    }
    return threads.find((t) => t.kind === 'post' && String(t.pid) === String(pid))?.element || null;
  }

  function detectAllowAutoResume(tid) {
    const state = threadState[stateKey(tid)] || {};
    const lastPid = String(state.lastPid || '');
    if (!lastPid) return false;
    const hash = String(location.hash || '');
    const floor = Number(state.lastFloor) || 0;
    if (hash === `#pid${lastPid}` || hash === `#post_${lastPid}`) return true;
    if (caps.apiPreview && (hash === `#r_${lastPid}` || (floor > 0 && hash === `#reply${floor}`))) return true;
    try {
      if (new URL(location.href).searchParams.get('lookon_resume') === '1') return true;
    } catch {
      /* ignore */
    }
    return false;
  }

  function observeFloors(posts) {
    floorObserver?.disconnect();
    for (const timer of floorDwellTimers.values()) clearTimeout(timer);
    floorDwellTimers.clear();
    if (mode !== 'thread' || !posts?.length) return;
    const tid = activeTid();
    if (!tid) return;
    const state = threadState[stateKey(tid)] || {};
    if (allowAutoResume && state.lastPid && restoredResumeTid !== tid) {
      const el = findPostElement(state.lastPid, state.lastFloor);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        restoredResumeTid = tid;
        allowAutoResume = false;
      }
      // Missing target → do NOT mark restored; caller may load untilPage then retry
    }
    floorObserver = new IntersectionObserver((items) => {
      for (const item of items) {
        const post = posts.find((x) => x.element === item.target);
        if (!post?.pid) continue;
        const pid = String(post.pid);
        if (!item.isIntersecting || item.intersectionRatio < 0.5) {
          clearTimeout(floorDwellTimers.get(pid));
          floorDwellTimers.delete(pid);
          continue;
        }
        if (floorDwellTimers.has(pid)) continue;
        floorDwellTimers.set(pid, setTimeout(() => {
          floorDwellTimers.delete(pid);
          const rect = post.element.getBoundingClientRect();
          if (rect.bottom <= 0 || rect.top >= innerHeight || document.visibilityState === 'hidden') return;
        // Quote/peek trail: don't move the bookmark while user is temporarily off-path.
        if (refStack.some((x) => x.siteId === siteId && (!x.tid || String(x.tid) === String(tid)))) return;
        const floor = Number(post.floor) || 0;
        const oldFloor = Number(threadState[stateKey(tid)]?.lastFloor) || 0;
        if (floor < oldFloor) return;
        const lastPage = Number(post.listPage) || listPage;
        updateThreadState(
          tid,
          { lastPid: String(post.pid), lastFloor: floor, lastPage, position: floor },
          false,
        );
        markRead(tid);
        const maxFloor = Math.max(0, ...posts.map((x) => Number(x.floor) || 0));
        if (floor >= maxFloor && Number(parsedThreadPage()) >= Number(parsedThreadLastPage())) {
          updateThreadState(tid, {
            read: 'read',
            lastReplyCount: Math.max(0, floor - 1),
            lastPid: String(post.pid),
            lastFloor: floor,
            lastPage,
            seenAt: Date.now(),
          }, false);
        }
        updateThreadState(tid, {}, true);
        setTimeout(() => { rail?.paint(); publishSnapshot(); }, 90);
        }, 800));
      }
    }, { threshold: [0.5] });
    for (const post of posts) if (post.element) floorObserver.observe(post.element);
  }

  function saveViewLayers(patch) {
    const layers = { ...(viewPrefs.layers || {}), ...patch };
    viewPrefs = { ...viewPrefs, layers };
    chrome.storage.local.set({ [VIEW_PREF_KEY]: viewPrefs }).catch(() => {});
  }

  function applyThreadTreeIndent(posts) {
    const on = !!viewPrefs.layers?.tree;
    const byPid = new Map();
    for (const post of posts) {
      if (post?.pid) byPid.set(String(post.pid), post);
      post?.element?.classList.remove('lookon-vdir-tree-child', 'lookon-vdir-tree-child-2');
    }
    if (!on) return;
    for (const post of posts) {
      if (!post?.element) continue;
      const parentPid = String((post.quoteTargets && post.quoteTargets[0]) || '');
      if (!parentPid || !byPid.has(parentPid)) continue;
      const parent = byPid.get(parentPid);
      const parentHasParent = !!(parent?.quoteTargets && parent.quoteTargets[0] && byPid.has(String(parent.quoteTargets[0])));
      post.element.classList.add(parentHasParent ? 'lookon-vdir-tree-child-2' : 'lookon-vdir-tree-child');
    }
  }

  /** Filter chips (楼主/热评/含图) also hide floors on the live page — not only the rail. */
  function applyThreadFloorVisibility(posts) {
    const layers = viewPrefs.layers || {};
    for (const post of posts || []) {
      if (!post?.element) continue;
      let hide = false;
      if (layers.opOnly && !post.isOp) hide = true;
      if (layers.imageOnly && !post.withPic) hide = true;
      if (layers.quoteHot && Number(post.quoteCount) <= 0 && !post.isOp) hide = true;
      post.element.classList.toggle('lookon-vdir-floor-hide', hide);
    }
  }

  function paintQuoteBadges(posts) {
    for (const post of posts || []) {
      const el = post?.element;
      if (!el) continue;
      el.querySelectorAll('.lookon-vdir-quote-badge').forEach((n) => n.remove());
      const n = Number(post.quoteCount) || 0;
      if (n <= 0) continue;
      const badge = document.createElement('span');
      badge.className = 'lookon-vdir-quote-badge';
      badge.textContent = `▲ ${n}`;
      badge.title = `被引用 ${n} 次`;
      const anchor =
        el.querySelector('.pi strong') ||
        el.querySelector('a[id^="postnum"]') ||
        el.querySelector('.plc .pi') ||
        el.querySelector('.postinfo');
      if (anchor) anchor.appendChild(badge);
      else el.prepend(badge);
    }
  }

  let modeTipEl = null;
  let modeTipTimer = 0;
  let hotTipShownForTid = '';
  function flashModeTip(text) {
    ensurePageStyle();
    if (!modeTipEl) {
      modeTipEl = document.createElement('div');
      modeTipEl.className = 'lookon-vdir-mode-tip';
      document.documentElement.appendChild(modeTipEl);
    }
    modeTipEl.textContent = text;
    modeTipEl.classList.add('is-on');
    clearTimeout(modeTipTimer);
    modeTipTimer = setTimeout(() => modeTipEl?.classList.remove('is-on'), 3200);
  }

  /**
   * Page floating modes bar retired — filters + jump live in the sidepanel toolbar.
   * Keep mark-read tip once per thread when hot floors exist.
   */
  function paintThreadModesBar(posts) {
    threadModesBar?.remove();
    threadModesBar = null;
    if (mode !== 'thread') return;
    const tid = activeTid();
    const hotN = (posts || []).filter((p) => Number(p.quoteCount) > 0).length;
    if (hotN >= 2 && tid && hotTipShownForTid !== tid && !viewPrefs.layers?.quoteHot) {
      hotTipShownForTid = tid;
      flashModeTip('侧栏可筛「热评 / 楼主」，或点目录跳页跳楼');
    }
  }

  function forumListUrlFromDom() {
    const links = [...document.querySelectorAll('#pt a[href], .pgs a[href], .nvhm')];
    for (let i = links.length - 1; i >= 0; i--) {
      const href = links[i].getAttribute('href') || links[i].href || '';
      try {
        const u = new URL(href, location.href);
        if (Parse.isHipdaListUrl?.(u.href) || /forumdisplay\.php|forum-\d+|mod=forumdisplay/i.test(u.href)) {
          return u.href;
        }
      } catch {
        /* ignore */
      }
    }
    return '';
  }

  function clearRefStackForTid(tid) {
    const id = String(tid || '');
    refStack = refStack.filter((x) => x.tid && !(x.siteId === siteId && String(x.tid) === id));
    chrome.storage.local.set({ [REF_STACK_KEY]: refStack }).catch(() => {});
  }

  function scrollToOpFloor() {
    const tid = activeTid();
    clearRefStackForTid(tid);
    // Prefer isOp: V2EX OP is floor 0; Discuz OP is floor 1.
    const op =
      threads.find((t) => t.kind === 'post' && t.isOp) ||
      threads.find((t) => t.kind === 'post' && Number(t.floor) === 1) ||
      null;
    const el = op?.element || findPostElement(op?.pid, op?.floor);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      bindThreadHelpers(threads.filter((t) => t.kind === 'post'));
      return;
    }
    if (!caps.apiPreview && typeof rail?.jumpToFloorNumber === 'function') {
      Promise.resolve(rail.jumpToFloorNumber(1)).catch(() => {
        const base = Parse.buildThreadPageUrl(location.href, 1, { pagerUrls });
        location.assign(String(base).split('#')[0]);
      });
      return;
    }
    const adapter = Parse.getForumAdapter?.(location.href);
    const base = adapter?.buildPageUrl
      ? adapter.buildPageUrl(location.href, 1, { pagerUrls })
      : Parse.buildThreadPageUrl(location.href, 1, { pagerUrls });
    location.assign(String(base).split('#')[0]);
  }

  function goForumList() {
    const url = forumListUrlFromDom();
    if (url) location.assign(url);
    else history.back();
  }

  async function clearResumeBookmark(tid = activeTid()) {
    const id = String(tid || '').trim();
    if (resumeRecord && resumeRecord.siteId === siteId && (!id || String(resumeRecord.tid) === id)) {
      resumeRecord = null;
      try {
        await chrome.storage.local.remove(RESUME_KEY);
      } catch {
        /* ignore */
      }
    }
    if (id) {
      updateThreadState(id, { lastFloor: 0, lastPid: '', lastPage: 1, position: 0 }, true);
      clearRefStackForTid(id);
    }
    publishSnapshot();
    rail?.paint();
    bindThreadHelpers(threads.filter((t) => t.kind === 'post'));
    return { ok: true, tid: id };
  }

  function paintTrailDock(posts) {
    refBackButton?.remove();
    refBackButton = null;
    if (mode !== 'thread') return;
    const tid = activeTid();
    const stackForTid = refStack.filter((x) => x.siteId === siteId && (!x.tid || String(x.tid) === String(tid)));
    const state = threadState[stateKey(tid)] || {};
    const resumeFloor = Math.max(0, Number(state.lastFloor) || Number(resumeRecord?.siteId === siteId ? resumeRecord.floor : 0) || 0);
    const dock = document.createElement('div');
    dock.className = 'lookon-vdir-trail';
    const mk = (label, title, onClick, extraClass = '') => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lookon-vdir-trail-btn${extraClass ? ` ${extraClass}` : ''}`;
      btn.textContent = label;
      if (title) btn.title = title;
      btn.addEventListener('click', onClick);
      dock.appendChild(btn);
      return btn;
    };
    mk('← 版块', '返回版块帖子列表', () => goForumList());
    mk('回楼主', '回到主帖 / 1 楼', () => scrollToOpFloor());
    if (stackForTid.length) {
      mk(`↶ 返回引用 (${stackForTid.length})`, '回到点击引用前的楼层', () => {
        let entry = null;
        for (let i = refStack.length - 1; i >= 0; i--) {
          if (refStack[i].siteId === siteId && (!refStack[i].tid || String(refStack[i].tid) === String(tid))) {
            entry = refStack.splice(i, 1)[0];
            break;
          }
        }
        chrome.storage.local.set({ [REF_STACK_KEY]: refStack }).catch(() => {});
        if (!entry) {
          bindThreadHelpers(posts);
          return;
        }
        const goPid = String(entry.pid || '');
        if (goPid) {
          const el = findPostElement(goPid, entry.floor);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            bindThreadHelpers(threads.filter((t) => t.kind === 'post'));
            return;
          }
          const loaded = threads.find((t) => t.kind === 'post' && String(t.pid) === goPid);
          if (loaded) {
            jumpToThread(loaded);
            bindThreadHelpers(threads.filter((t) => t.kind === 'post'));
            return;
          }
          const page = Math.max(1, Number(entry.page) || 1);
          const adapter = Parse.getForumAdapter?.(location.href);
          const base = adapter?.buildPageUrl
            ? adapter.buildPageUrl(location.href, page, { pagerUrls })
            : Parse.buildThreadPageUrl(location.href, page, { pagerUrls });
          const floor = Number(entry.floor) || 0;
          const hash = caps.apiPreview
            ? (floor > 0 ? `#reply${floor}` : `#r_${goPid}`)
            : `#pid${goPid}`;
          location.assign(`${String(base).split('#')[0]}${hash}`);
          return;
        }
        window.scrollTo({ top: Number(entry.y) || 0, behavior: 'smooth' });
        bindThreadHelpers(threads.filter((t) => t.kind === 'post'));
      }, 'is-accent');
    }
    if (resumeFloor > 1) {
      mk(`续读 ${resumeFloor}楼`, '跳到书签进度（不会因临时点评论而改）', () => {
        const pid = String(state.lastPid || (resumeRecord?.siteId === siteId ? resumeRecord.pid : '') || '');
        if (pid) {
          const el = document.getElementById(`pid${CSS.escape(pid)}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }
        }
        if (typeof rail?.jumpToFloorNumber === 'function') {
          Promise.resolve(rail.jumpToFloorNumber(resumeFloor)).catch(() => {});
        }
      }, 'is-resume');
      mk('清除进度', '清除本帖续读书签', () => {
        clearResumeBookmark(tid).catch(() => {});
      });
    }
    refBackButton = dock;
    document.documentElement.appendChild(dock);
  }

  function bindThreadHelpers(posts) {
    document.body.classList.toggle('lookon-vdir-compact', !!viewPrefs.layers?.compact);
    applyThreadTreeIndent(posts);
    applyThreadFloorVisibility(posts);
    paintQuoteBadges(posts);
    paintThreadModesBar(posts);
    paintTrailDock(posts);
    galleryButton?.remove();
    galleryPanel?.remove();
    imageLightbox?.remove();
    const images = posts.flatMap((post) => (post.imageMap || []).map((img) => ({ ...img, floor: post.floor, isOp: !!post.isOp })));
    if (images.length) {
      galleryButton = document.createElement('button');
      galleryButton.className = 'lookon-vdir-gallery-open';
      galleryButton.textContent = `图片 ${images.length}`;
      galleryPanel = document.createElement('section');
      galleryPanel.className = 'lookon-vdir-gallery';
      const head = document.createElement('div');
      head.innerHTML = '<b>主题图片</b>';
      const close = document.createElement('button');
      close.type = 'button'; close.textContent = '关闭'; close.style.cssText = 'float:right;border:0;background:#f1f5f9;padding:5px 10px;border-radius:7px;cursor:pointer';
      close.onclick = () => galleryPanel?.classList.remove('is-on');
      head.appendChild(close);
      const filters = document.createElement('div'); filters.style.cssText = 'display:flex;gap:6px;margin:10px 0';
      const allBtn = document.createElement('button'); allBtn.type = 'button'; allBtn.textContent = `全部 ${images.length}`;
      const opBtn = document.createElement('button'); opBtn.type = 'button'; opBtn.textContent = `楼主 ${images.filter((x) => x.isOp).length}`;
      for (const btn of [allBtn, opBtn]) btn.style.cssText = 'border:1px solid #dcfce7;background:#f0fdf4;border-radius:999px;padding:5px 10px;cursor:pointer';
      const grid = document.createElement('div'); grid.className = 'lookon-vdir-gallery-grid';
      imageLightbox = document.createElement('div'); imageLightbox.className = 'lookon-vdir-lightbox';
      const lightboxBody = document.createElement('div'); lightboxBody.style.cssText = 'text-align:center;color:white';
      const largeImg = document.createElement('img');
      const returnFloor = document.createElement('button'); returnFloor.type = 'button'; returnFloor.textContent = '回到图片楼层';
      const closeLightbox = document.createElement('button'); closeLightbox.type = 'button'; closeLightbox.textContent = '关闭';
      let activeImage = null;
      returnFloor.onclick = () => { if (!activeImage) return; imageLightbox?.classList.remove('is-on'); galleryPanel?.classList.remove('is-on'); findPostElement(activeImage.pid, activeImage.floor)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
      closeLightbox.onclick = () => imageLightbox?.classList.remove('is-on');
      lightboxBody.append(largeImg, document.createElement('br'), returnFloor, closeLightbox);
      imageLightbox.appendChild(lightboxBody);
      function paintGallery(onlyOp = false) {
      grid.replaceChildren();
      for (const img of images.filter((x) => !onlyOp || x.isOp)) {
        const item = document.createElement('button'); item.type = 'button'; item.className = 'lookon-vdir-gallery-item';
        const image = document.createElement('img'); image.loading = 'lazy'; image.src = img.url; image.alt = `第${img.floor}楼图片`;
        const label = document.createElement('small'); label.textContent = `第 ${img.floor} 楼 · 返回原文`;
        item.append(image, label);
        item.onclick = () => { activeImage = img; largeImg.src = img.url; largeImg.alt = `第${img.floor}楼图片`; imageLightbox?.classList.add('is-on'); };
        grid.appendChild(item);
      }
      }
      allBtn.onclick = () => paintGallery(false);
      opBtn.onclick = () => paintGallery(true);
      paintGallery(false);
      filters.append(allBtn, opBtn);
      galleryPanel.append(head, filters, grid);
      galleryButton.onclick = () => galleryPanel?.classList.add('is-on');
      document.documentElement.append(galleryButton, galleryPanel, imageLightbox);
    }
  }
  function onThreadReferenceClick(e) {
    if (mode !== 'thread' || !(e.target instanceof Element)) return;
    const a = e.target.closest('.quote a[href], blockquote a[href], a[href*="#pid"], a[href*="pid="]');
    if (!a) return;
    let targetPid = '';
    let targetPage = 0;
    let targetHref = '';
    try {
      const u = new URL(a.getAttribute('href') || a.href, location.href);
      targetPid = u.hash.match(/pid(\d+)/i)?.[1] || u.searchParams.get('pid') || '';
      targetPage = Number(u.searchParams.get('page')) || Parse.pageFromHref?.(u.href) || 0;
      targetHref = u.href;
    } catch { return; }
    if (!targetPid) return;
    const posts = threads.filter((t) => t.kind === 'post');
    const onPageEl = findPostElement(targetPid);
    const viewportCenter = innerHeight / 2;
    const current = posts
      .map((t) => ({ t, d: Math.abs((t.element?.getBoundingClientRect().top || 0) - viewportCenter) }))
      .sort((a, b) => a.d - b.d)[0]?.t;
    refStack.push({
      siteId,
      tid: String(activeTid() || ''),
      pid: current?.pid || '',
      page: Number(current?.listPage) || listPage,
      y: scrollY,
      to: String(targetPid),
      toPage: targetPage || undefined,
      at: Date.now(),
    });
    refStack = refStack.slice(-20);
    chrome.storage.local.set({ [REF_STACK_KEY]: refStack }).catch(() => {});

    // Same-page: keep native hash jump; only refresh return chip.
    if (onPageEl) {
      setTimeout(() => bindThreadHelpers(posts), 0);
      return;
    }

    // Cross-page quote: push stack then navigate (or jump loaded remote floor).
    e.preventDefault();
    e.stopPropagation();
    const loaded = posts.find((t) => String(t.pid) === String(targetPid));
    if (loaded) {
      jumpToThread(loaded);
      setTimeout(() => bindThreadHelpers(threads.filter((t) => t.kind === 'post')), 0);
      return;
    }
    if (targetHref) {
      location.assign(targetHref);
      return;
    }
    const page = Math.max(1, targetPage || 1);
    const base = Parse.buildThreadPageUrl(location.href, page, { pagerUrls });
    location.assign(`${String(base).split('#')[0]}#pid${targetPid}`);
  }

  // LinuxDo tag probe: hover a tag chip -> Top5 hot titles (local first,
  // same-origin /tag/<slug>.json only when local data is short; gated+cached).
  const tagProbeGate = Parse.createTagProbeGate ? Parse.createTagProbeGate({}) : null;
  let tagProbeEl = null; let tagProbeTimer = null; let tagProbeSlug = '';
  function hideTagProbe() { tagProbeSlug = ''; if (tagProbeEl) tagProbeEl.style.display = 'none'; }
  function renderTagProbe(anchor, name, items, loading) {
    if (!tagProbeEl) {
      tagProbeEl = document.createElement('div');
      tagProbeEl.style.cssText = 'position:fixed;z-index:2147483646;width:320px;background:#fff;color:#0f172a;border:1px solid #a7f3d0;border-radius:14px;box-shadow:0 12px 32px rgba(0,0,0,.18);padding:10px 12px;font:13px/1.5 -apple-system,sans-serif;display:none';
      tagProbeEl.addEventListener('mouseleave', hideTagProbe);
      document.body.appendChild(tagProbeEl);
    }
    const esc = (x) => String(x || '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    tagProbeEl.innerHTML = `<div style="color:#059669;font-weight:700;margin-bottom:6px"># ${esc(name)} 热门</div>` +
      (items.length ? items.map((t) => `<a href="${esc(t.url)}" style="display:block;padding:5px 0;color:inherit;text-decoration:none;border-top:1px solid #ecfdf5"><span style="color:${hasRead(t.tid) ? '#94a3b8' : '#0f172a'}">${hasRead(t.tid) ? '已读 · ' : ''}${esc(t.title)}</span><br><span style="color:#64748b;font-size:11px">回复 ${t.replies} · 浏览 ${t.views}</span></a>`).join('')
        : `<div style="color:#64748b">${loading ? '加载中…' : '暂无数据'}</div>`);
    const r = anchor.getBoundingClientRect();
    tagProbeEl.style.left = `${Math.min(r.left, innerWidth - 336)}px`;
    tagProbeEl.style.top = `${Math.min(r.bottom + 6, innerHeight - 300)}px`;
    tagProbeEl.style.display = 'block';
  }
  async function showTagProbe(anchor, slug, name) {
    tagProbeSlug = slug;
    let items = Parse.discourseTagProbeRank(threads, name, 5);
    if (items.length < 5) {
      const cached = tagProbeGate?.get(slug);
      const pool = cached || Parse.discourseTagProbeRank(threads, slug, 5);
      const merged = new Map([...items, ...pool].map((t) => [t.tid, t]));
      items = [...merged.values()].sort((a, b) => b.replies - a.replies || b.views - a.views).slice(0, 5);
    }
    renderTagProbe(anchor, name, items, items.length < 5);
    if (items.length >= 5 || !tagProbeGate?.canFetch(slug)) return;
    tagProbeGate.begin(slug);
    try {
      const res = await fetch(`/tag/${encodeURIComponent(slug)}.json`, { credentials: 'same-origin' });
      if (!res.ok) return;
      const fetched = Parse.parseDiscourseTagTopics(await res.json(), location.href);
      const ranked = Parse.discourseTagProbeRank(fetched.map((t) => ({ ...t, kind: 'thread' })), name, 5);
      const finalItems = ranked.length ? ranked : fetched.slice(0, 5);
      tagProbeGate.put(slug, finalItems);
      if (tagProbeSlug === slug) renderTagProbe(anchor, name, finalItems, false);
    } catch { /* probe is best-effort */ } finally { tagProbeGate.end(slug); }
  }
  if (siteId === 'linuxdo') {
    document.addEventListener('mouseover', (e) => {
      const a = e.target?.closest?.('a[href*="/tag/"]');
      if (!a || tagProbeEl?.contains(e.target)) return;
      const slug = decodeURIComponent((a.getAttribute('href') || '').match(/\/tag\/([^/?#]+)/)?.[1] || '');
      if (!slug || slug === tagProbeSlug) return;
      clearTimeout(tagProbeTimer);
      tagProbeTimer = setTimeout(() => showTagProbe(a, slug, Parse.discourseTagName(a.getAttribute('data-tag-name')) || a.textContent.trim() || slug), 250);
    }, true);
    document.addEventListener('mouseout', (e) => {
      if (e.target?.closest?.('a[href*="/tag/"]') && !tagProbeEl?.contains(e.relatedTarget)) { clearTimeout(tagProbeTimer); setTimeout(() => { if (!tagProbeEl?.matches(':hover')) hideTagProbe(); }, 300); }
    }, true);
  }

  document.addEventListener('click', onThreadReferenceClick, true);

  function parsedThreadPage() { return listPage; }
  function parsedThreadLastPage() { return listLastPage; }

  function applyFilterDim() {
    for (const t of threads) {
      if (!filterTag) {
        t.__vdirDim = false;
        continue;
      }
      const cls = Core.classifyThread(t, { thresholds, graveEnabled });
      t.__vdirDim = !cls.tags.includes(filterTag);
      if (t.element && t.element.style) {
        t.element.style.opacity = t.__vdirDim ? '0.28' : '';
      }
    }
  }

  function clearFilterDimStyles() {
    for (const t of threads) {
      if (t.element && t.element.style) t.element.style.opacity = '';
      t.__vdirDim = false;
    }
  }

  /** Stash hydrated 赞/评/藏 so SPA re-parses cannot blank the rail/sidepanel. */
  function stashXhsMetrics(t) {
    if (siteId !== 'xiaohongshu' || !t) return;
    const tid = String(t.tid || '');
    if (!/^[0-9a-f]{24}$/i.test(tid)) return;
    const comments = String(t.commentsLabel ?? '').trim();
    const collects = String(t.collectsLabel ?? '').trim();
    const has =
      !!t.xhsMetricsHydrated ||
      comments !== '' ||
      collects !== '' ||
      t.commentsLabel === 0 ||
      t.collectsLabel === 0;
    if (!has) return;
    const prev = xhsMetricsCache.get(tid) || {};
    xhsMetricsCache.set(tid, {
      ...prev,
      likes: t.likes ?? prev.likes,
      likesLabel: t.likesLabel || prev.likesLabel || '',
      replies: t.replies ?? prev.replies,
      commentsLabel:
        t.commentsLabel != null && t.commentsLabel !== ''
          ? t.commentsLabel
          : prev.commentsLabel,
      collects: t.collects ?? prev.collects,
      collectsLabel:
        t.collectsLabel != null && t.collectsLabel !== ''
          ? t.collectsLabel
          : prev.collectsLabel,
      fans: t.fans || prev.fans || '',
      fansLabel: t.fansLabel || prev.fansLabel || '',
      author: t.author || t.authorName || prev.author || '',
      authorId: t.authorId || prev.authorId || '',
      authorXsecToken: t.authorXsecToken || prev.authorXsecToken || '',
      excerpt: t.excerpt || prev.excerpt || '',
      coverUrl: t.coverUrl || prev.coverUrl || '',
      imageUrls: Array.isArray(t.imageUrls) && t.imageUrls.length
        ? t.imageUrls
        : prev.imageUrls || [],
      xsecToken: t.xsecToken || prev.xsecToken || '',
      xsecSource: t.xsecSource || prev.xsecSource || '',
      xhsMetricsHydrated: true,
      at: Date.now(),
    });
  }

  function applyXhsMetricsCache(list) {
    if (siteId !== 'xiaohongshu' || !Array.isArray(list) || !xhsMetricsCache.size) return;
    for (const t of list) {
      const tid = String(t?.tid || '');
      const cached = xhsMetricsCache.get(tid);
      if (!cached) continue;
      const fill = (key, emptyOk = false) => {
        const cur = t[key];
        const next = cached[key];
        if (next == null || next === '') return;
        if (cur == null || cur === '' || (emptyOk && (cur === 0 || cur === '0') && next !== cur)) {
          t[key] = next;
        } else if (
          (key === 'commentsLabel' || key === 'collectsLabel' || key === 'likesLabel') &&
          !String(cur).trim() &&
          String(next).trim()
        ) {
          t[key] = next;
        }
      };
      // Prefer cached hydrate over likes-only re-parse.
      if (cached.likesLabel || cached.likes) {
        t.likes = cached.likes;
        t.likesLabel = cached.likesLabel || String(cached.likes || '');
      }
      if (cached.commentsLabel != null && cached.commentsLabel !== '') {
        t.replies = cached.replies;
        t.commentsLabel = cached.commentsLabel;
      }
      if (cached.collectsLabel != null && cached.collectsLabel !== '') {
        t.collects = cached.collects;
        t.collectsLabel = cached.collectsLabel;
      }
      fill('fans');
      fill('fansLabel');
      fill('author');
      fill('authorId');
      fill('authorXsecToken');
      fill('excerpt');
      fill('coverUrl');
      if (
        Array.isArray(cached.imageUrls) &&
        cached.imageUrls.length &&
        !(Array.isArray(t.imageUrls) && t.imageUrls.length >= cached.imageUrls.length)
      ) {
        t.imageUrls = cached.imageUrls;
      }
      fill('xsecToken');
      fill('xsecSource');
      t.xhsMetricsHydrated = true;
      if (cached.author && !t.authorName) t.authorName = cached.author;
    }
  }

  function parseNow({ resetExtras = true } = {}) {
    const nextMode = detectMode(location.href);
    if (!nextMode) {
      teardown();
      return false;
    }
    mode = nextMode;
    const pageAdapter = Parse.getForumAdapter?.(location.href);
    const currentTid =
      mode === 'thread'
        ? String(pageAdapter?.topicIdFromUrl?.(location.href) || Parse.tidFromUrl(location.href) || '')
        : '';
    const cachedOpUid = currentTid ? String(threadState[stateKey(currentTid)]?.opUid || '') : '';
    const useSealedParse =
      caps.cards ||
      pageAdapter?.engine === 'v2ex' ||
      pageAdapter?.engine === 'discourse';
    const parsed =
      Parse.isV2exPlanesUrl?.(location.href)
        ? Parse.parseV2exNodes(document, location.href)
        : Parse.isV2exMemberUrl?.(location.href)
        ? Parse.parseV2exMember(document, location.href)
        : useSealedParse
        ? Parse.parsePage(document, location.href)
        : mode === 'thread'
        ? Parse.parsePostList(document, { pageUrl: location.href, opAuthorId: cachedOpUid, onOpAuthor: (uid) => {
            if (!currentTid || !uid || threadState[stateKey(currentTid)]?.opUid === uid) return;
            updateThreadState(currentTid, { opUid: String(uid) }, true);
          } })
        : Parse.parseThreadList(document, { pageUrl: location.href });
    const pageThreads = parsed.threads || parsed.posts || [];
    if (Array.isArray(parsed.nodes)) v2exNodes = parsed.nodes;
    if (parsed.kind === 'linuxdo-tags' && Array.isArray(parsed.groups)) linuxdoTags = parsed.groups;
    // V2EX 首页把节点导航和主题流放在同一份 HTML 中；collect the
    // navigation separately so the sidepanel can render a node column even
    // when the current page is `/` or `/?p=...` rather than `/planes`.
    if (caps.nodes && Parse.getForumAdapter?.(location.href)) {
      const navNodes = Parse.parseV2exNodes?.(document, location.href)?.nodes;
      if (Array.isArray(navNodes) && navNodes.length) {
        const seenNodes = new Set((v2exNodes || []).map((n) => String(n.name || '')));
        v2exNodes = [...(v2exNodes || []), ...navNodes.filter((n) => n?.name && !seenNodes.has(String(n.name)))];
      }
    }
    v2exMember = Parse.isV2exMemberUrl?.(location.href) ? (parsed.member || null) : null;
    // Member subject survives SPA subpage switches; cleared off profile pages.
    linuxdoMember = Parse.isLinuxdoMemberUrl?.(location.href) ? (parsed.member || null) : null;
    graveEnabled = mode === 'list' ? parsed.graveEnabled !== false : false;
    listPage = parsed.page || 1;
    listLastPage = Math.max(parsed.lastPage || listPage, listLastPage || 1);
    // Prefer live pager hrefs (Discuz search.php needs searchid+searchsubmit)
    if (parsed.pagerUrls && typeof parsed.pagerUrls === 'object') {
      pagerUrls = { ...pagerUrls, ...parsed.pagerUrls };
    } else if (resetExtras) {
      pagerUrls = Parse.collectPagerUrls?.(document, location.href) || Object.create(null);
    }
    for (const t of pageThreads) t.listPage = listPage;
    if (resetExtras) {
      threads = pageThreads;
      loadedThrough = listPage;
      listLastPage = parsed.lastPage || listPage;
      pageStates = Object.create(null);
      pageStates[listPage] = 'ok';
      allowAutoResume = mode === 'thread' ? detectAllowAutoResume(currentTid) : false;
      if (mode === 'thread') restoredResumeTid = '';
    } else {
      // Keep infinitely-loaded remote pages; refresh live DOM rows
      const extras = threads.filter((t) => !t.element);
      const seen = new Set(pageThreads.map((t) => String(t.tid)));
      threads = pageThreads.concat(extras.filter((t) => !seen.has(String(t.tid))));
      pageStates[listPage] = 'ok';
    }
    // Re-apply durable XHS hydrate after likes-only list re-parse.
    applyXhsMetricsCache(threads);
    if (mode === 'thread') recomputeLoadedPostDerived();
    applyFilterDim();
    if (mode === 'thread') {
      const posts = threads.filter((t) => t.kind === 'post');
      observeFloors(pageThreads);
      bindThreadHelpers(posts);
      queueMicrotask(() => {
        maybeResumeAcrossPages(currentTid).catch(() => {});
      });
    }
    publishSnapshot();
    // V2EX can render node topics after the initial document_idle pass (and
    // the sidepanel can hydrate the stream through its JSON API). Keep the
    // adapter mounted for an otherwise valid V2EX page even when the first
    // DOM pass is temporarily empty; tearing down here prevents any snapshot
    // or later mutation observer from reaching the sidepanel.
    return threads.length > 0 || !!caps.nodes || !!caps.cards || parsed.kind === 'linuxdo-tags' || pageAdapter?.engine === 'discourse'; // Discourse SPA: first DOM pass may be empty; stay mounted so watchList MO reparses when Ember renders
  }

  /**
   * Intentional resume: if lastPid is on another loaded/unloaded page, fetch then scroll.
   * Normal opens (no hash / lookon_resume) skip this.
   */
  async function maybeResumeAcrossPages(tid) {
    if (!allowAutoResume || !tid || restoredResumeTid === tid) return;
    const state = threadState[stateKey(tid)] || {};
    const lastPid = String(state.lastPid || '');
    if (!lastPid) return;
    const live = findPostElement(lastPid, state.lastFloor);
    if (live) {
      live.scrollIntoView({ block: 'center' });
      restoredResumeTid = tid;
      allowAutoResume = false;
      return;
    }
    const targetPage = Math.max(1, Number(state.lastPage) || 0);
    if (targetPage >= 1 && targetPage !== listPage) {
      await loadMoreThreads({ pages: 3, untilPage: targetPage });
    }
    const loaded = threads.find((t) => t.kind === 'post' && String(t.pid) === lastPid);
    const loadedEl = loaded?.element || findPostElement(lastPid, loaded?.floor || state.lastFloor);
    if (loadedEl) {
      loadedEl.scrollIntoView({ block: 'center' });
      restoredResumeTid = tid;
      allowAutoResume = false;
      return;
    }
    if (loaded?.url || targetPage >= 1) {
      const adapter = Parse.getForumAdapter?.(location.href);
      const base = adapter?.buildPageUrl
        ? adapter.buildPageUrl(location.href, targetPage || listPage, { pagerUrls })
        : Parse.buildThreadPageUrl(location.href, targetPage || listPage, { pagerUrls });
      const floor = Number(loaded?.floor || state.lastFloor) || 0;
      const hash = caps.apiPreview
        ? (floor > 0 ? `#reply${floor}` : `#r_${lastPid}`)
        : `#pid${lastPid}`;
      location.assign(`${String(base).split('#')[0]}${hash}`);
      // Navigation will remount; don't mark restored yet
      return;
    }
    // Target still missing — leave restoredResumeTid unset so a later load can retry
  }

  function getOpts() {
    return {
      siteId,
      thresholds, graveEnabled,
      readSet: siteTidSet(readSet), repliedSet: siteTidSet(repliedSet), viewPrefs,
      laterSet: Object.entries(threadState).filter(([k, v]) => v?.later && k.startsWith(siteId + ':')).map(([k]) => k.slice(siteId.length + 1)),
      getThreadState: (t) => {
        const state = threadState[stateKey(t.kind === 'post' ? activeTid() : t.tid)] || {};
        const starred = t.kind === 'post' ? (state.starredPids || []).includes(String(t.pid || t.tid)) : !!state.starred;
        const newReplies = Number.isFinite(Number(t.replies)) && Number.isFinite(Number(state.lastReplyCount)) ? Math.max(0, Number(t.replies) - Number(state.lastReplyCount)) : 0;
        return { ...state, starred, newReplies };
      },
      isStarred: (t) => {
        const state = threadState[stateKey(t.kind === 'post' ? activeTid() : t.tid)] || {};
        return t.kind === 'post' ? (state.starredPids || []).includes(String(t.pid || t.tid)) : !!state.starred;
      }, mode: mode || 'list'
    };
  }

  function railThreads() {
    let rows = threads;
    const layers = viewPrefs.layers || {};
    if (mode === 'thread' && layers.opOnly) rows = rows.filter((t) => t.isOp);
    if (mode === 'thread' && layers.imageOnly) rows = rows.filter((t) => t.withPic);
    if (mode === 'thread' && layers.quoteHot) rows = rows.filter((t) => Number(t.quoteCount) > 0).sort((a, b) => Number(b.quoteCount) - Number(a.quoteCount));
    return rows;
  }

  function toggleStar(thread) {
    if (!thread) return;
    const tid = thread.kind === 'post' ? activeTid() : thread.tid;
    const key = stateKey(tid);
    const before = threadState[key] || {};
    if (thread.kind === 'post') {
      const pid = String(thread.pid || thread.tid);
      const ids = new Set((before.starredPids || []).map(String));
      if (ids.has(pid)) ids.delete(pid); else ids.add(pid);
      updateThreadState(tid, { starredPids: [...ids] }, true);
    } else updateThreadState(tid, { starred: !before.starred }, true);
    setTimeout(() => { rail?.paint(); publishSnapshot(); }, 100);
  }

  function toggleIgnore(thread) {
    if (!thread || thread.kind === 'post') return;
    const tid = String(thread.tid || '');
    if (!tid) return;
    const before = threadState[stateKey(tid)] || {};
    updateThreadState(tid, { ignored: !before.ignored }, true);
    setTimeout(() => { rail?.paint(); publishSnapshot(); }, 100);
  }

  function getPageMeta() {
    return {
      page: listPage,
      lastPage: listLastPage,
      loadedThrough,
      pageStates: { ...pageStates },
    };
  }

  let hipdaProfileCache = null;
  function buildSnapshotPayload() {
    const liveTid = mode === 'thread' ? Parse.tidFromUrl(location.href) : '';
    const threadTitle = mode === 'thread' ? threadTitleForResume() : '';
    const pageHotComments = (() => {
      if (mode !== 'thread') return [];
      // Always rebuild from merged loaded floors — never prefer stale per-page hotComments
      return (Parse.buildHotComments?.(threads.filter((t) => t.kind === 'post'), 3) || []).map((x) => ({
        text: String(x.text || '').slice(0, 80),
        likes: Number(x.likes) || 0,
        floor: Number(x.floor) || 0,
        pid: String(x.pid || ''),
      }));
    })();
    const hotFloorCount = mode === 'thread'
      ? threads.filter((t) => t.kind === 'post' && Number(t.quoteCount) > 0).length
      : 0;
    snapshotRev += 1;
    // Adapter-sealed site extras: page code does not branch on site here.
    const adapter = Parse.getForumAdapter?.(location.href);
    const extras = adapter?.siteExtras?.(document, location.href, {
      cachedWall: hipdaProfileCache?.wall,
      cachedUid: hipdaProfileCache?.uid,
      cachedKey: hipdaProfileCache?.key || hipdaProfileCache?.uid || hipdaProfileCache?.username || '',
    }) || { forumProfile: null, v2exReference: null, hipdaDataWall: null, hipdaIdentity: null };
    if (extras.v2exReference && v2exFavoriteNodes) extras.v2exReference.favoriteNodes = v2exFavoriteNodes;
    // Member/topic pages often omit the account box; fill identity/status from
    // the last /my/nodes hydrate so the own wall stays complete.
    if (extras.v2exReference && v2exAccountRef) {
      const ref = extras.v2exReference;
      if (!(ref.status || []).length && v2exAccountRef.status?.length) ref.status = v2exAccountRef.status;
      if (!ref.username && v2exAccountRef.username) ref.username = v2exAccountRef.username;
      if (!ref.avatarUrl && v2exAccountRef.avatarUrl) ref.avatarUrl = v2exAccountRef.avatarUrl;
      if (!ref.signOutUrl && v2exAccountRef.signOutUrl) ref.signOutUrl = v2exAccountRef.signOutUrl;
      if (!ref.signInUrl && v2exAccountRef.signInUrl) ref.signInUrl = v2exAccountRef.signInUrl;
      if (!ref.signStatus && v2exAccountRef.signStatus) ref.signStatus = v2exAccountRef.signStatus;
    }
    const context = adapter?.context?.(location.href, extras.v2exReference) || null;
    const snap = {
      sourceId,
      siteId,
      adapter: site?.engine || siteId,
      forumProfile: extras.forumProfile,
      context,
      v2exReference: extras.v2exReference,
      hipdaDataWall: extras.hipdaDataWall,
      hipdaIdentity: extras.hipdaIdentity,
      hipdaSubject: extras.hipdaSubject || null,
      nodes: v2exNodes.slice(0, 300),
      tags: Array.isArray(linuxdoTags) ? linuxdoTags : [],
      member: v2exMember || linuxdoMember,
      rev: snapshotRev,
      at: Date.now(),
      pageUrl: location.href,
      mode: mode || 'list',
      forumTitle: String(document.querySelector('#pt .z')?.textContent || document.querySelector('#pt')?.textContent || document.title || '论坛目录').trim(),
      forumListUrl: adapter?.listUrl?.(location.href, context, { mode, domListUrl: mode === 'thread' ? forumListUrlFromDom() : '' }) || '',
      threadTitle,
      hotFloorCount,
      hotComments: pageHotComments,
      resume: resumeRecord?.siteId === siteId ? resumeRecord : null,
      page: listPage,
      lastPage: listLastPage,
      loadedThrough,
      threads: threads.map((t) => {
        const cls = Core.classifyThread(t, { thresholds, graveEnabled });
        const saved = threadState[stateKey(t.kind === 'post' ? liveTid : t.tid)] || {};
        const added = Number.isFinite(Number(t.replies)) && Number.isFinite(Number(saved.lastReplyCount)) ? Math.max(0, Number(t.replies) - Number(saved.lastReplyCount)) : 0;
        // peek — do not touch LRU order during snapshot build
        const cached = t.kind !== 'post' ? previewCache.peek(String(t.tid || '')) : null; // per-instance cache: one site per content script
        const excerpt = String(t.excerpt || cached?.excerpt || '').slice(0, 220);
        const hotComments = Array.isArray(t.hotComments)
          ? t.hotComments.slice(0, 3)
          : Array.isArray(cached?.hotComments)
            ? cached.hotComments.slice(0, 3)
            : [];
        const previewStatus = String(
          t.previewStatus ||
            (cached?.status === 'ok'
              ? 'ok'
              : cached?.status === 'loading'
                ? 'loading'
                : cached?.status === 'error'
                  ? 'error'
                  : 'idle'),
        );
        const previewAt =
          Number(t.previewAt) ||
          (cached?.status === 'ok' ? Number(cached.at) || 0 : 0);
        return {
          tid: String(t.tid || ''),
          pid: String(t.pid || ''),
          title: String(t.title || ''),
          excerpt,
          author: String(t.author || t.authorName || ''),
          authorName: String(t.authorName || t.author || ''),
          authorId: String(t.authorId || ''),
          authorUrl: String(t.authorUrl || ''),
          authorXsecToken: String(t.authorXsecToken || ''),
          authorLevel: String(t.authorLevel || cached?.authorLevel || ''),
          authorPoints: String(t.authorPoints || cached?.authorPoints || ''),
          authorPosts: String(t.authorPosts || cached?.authorPosts || ''),
          authorOnline: String(t.authorOnline || cached?.authorOnline || ''),
          authorJoined: String(t.authorJoined || cached?.authorJoined || ''),
          authorTodayActive: String(t.authorTodayActive || cached?.authorTodayActive || ''),
          activityRank: String(t.activityRank || cached?.activityRank || ''),
          memberNumber: String(t.memberNumber || cached?.memberNumber || ''),
          url: String(t.url || ''),
          node: t.node || (t.category
            ? {
                title: String(t.category),
                name: String(t.category),
                color: String(t.categoryColor || t.node?.color || ''),
              }
            : null),
          category: String(t.category || t.node?.title || ''),
          categoryColor: String(t.categoryColor || t.node?.color || ''),
          categoryIconId: String(t.categoryIconId || ''),
          categoryIconHref: String(t.categoryIconHref || ''),
          categoryIconData: t.categoryIconData && typeof t.categoryIconData === 'object' ? t.categoryIconData : null,
          tagIcons: t.tagIcons && typeof t.tagIcons === 'object' ? t.tagIcons : null,
          avatarUrl: t.avatarUrl || '',
          replies: t.replies ?? t.replyCount,
          repliesKnown: t.repliesKnown !== false,
          views: t.views,
          timeCreate: t.timeCreate || '',
          timeUpdate: t.timeUpdate || '',
          listPage: Number(t.listPage) || listPage,
          floor: t.floor != null ? Number(t.floor) : null,
          kind: t.kind === 'post' ? 'post' : 'thread',
          isDigest: !!cls.isDigest,
          isNew: !!cls.isNeu,
          isPopular: !!cls.isPopular,
          isGrave: !!cls.isGrave,
          isSticky: !!t.isSticky,
          // Freeform tags (XHS / Discourse) first; keep classify chips too.
          tags: (() => {
            const nameOf = (x) => {
              if (x == null) return '';
              if (typeof x === 'string' || typeof x === 'number') {
                const s = String(x).trim();
                return !s || s === '[object Object]' ? '' : s;
              }
              if (typeof x === 'object') {
                const s = String(x.name || x.text || x.title || x.tag_name || x.slug || '').trim();
                return !s || s === '[object Object]' ? '' : s;
              }
              return '';
            };
            const free = Array.isArray(t.tags) ? t.tags.map((x) => {
              const name = nameOf(x);
              const icon = name && t.tagIcons && typeof t.tagIcons === 'object' ? t.tagIcons[name] : null;
              return name && icon
                ? {
                    name,
                    iconId: String(icon.iconId || ''),
                    iconHref: String(icon.iconHref || ''),
                    iconColor: String(icon.iconColor || ''),
                    iconViewBox: String(icon.viewBox || ''),
                    iconPaths: Array.isArray(icon.paths) ? icon.paths : [],
                  }
                : name;
            }).filter(Boolean) : [];
            const classify = Array.isArray(cls.tags) ? cls.tags.map(nameOf).filter(Boolean) : [];
            const out = [];
            for (const x of free.concat(classify)) {
              const name = nameOf(x);
              if (name && !out.some((item) => nameOf(item) === name)) out.push(x);
              if (out.length >= 12) break;
            }
            return out;
          })(),
          read: saved.read || (hasRead(t.kind === 'post' ? liveTid : t.tid) ? 'partial' : 'unread'),
          starred: !!saved.starred,
          later: !!saved.later,
          ignored: !!saved.ignored,
          tracked: !!saved.tracked,
          newReplies: added,
          lastFloor: Number(saved.lastFloor) || 0,
          lastPid: String(saved.lastPid || ''),
          isOp: !!t.isOp,
          quoteCount: Number(t.quoteCount) || 0,
          quoteTargets: Array.isArray(t.quoteTargets) ? t.quoteTargets.map(String) : [],
          mentions: Array.isArray(t.mentions) ? t.mentions.map(String) : [],
          depth: Number(t.depth) || 0,
          likes: Number(t.likes || t.thanks) || 0,
          likesLabel: String(t.likesLabel || ''),
          commentsLabel: String(t.commentsLabel || ''),
          collects: Number(t.collects) || 0,
          collectsLabel: String(t.collectsLabel || ''),
          fans: String(t.fans || t.fansLabel || ''),
          fansLabel: String(t.fansLabel || t.fans || ''),
          xhsMetricsHydrated: !!t.xhsMetricsHydrated,
          rateSummary: String(t.rateSummary || cached?.rateSummary || ''),
          hotComments,
          comments: Array.isArray(t.comments) ? t.comments.slice(0, 12) : [],
          previewStatus,
          previewAt,
          imageMap: Array.isArray(t.imageMap) ? t.imageMap.slice(0, 40) : [],
          // XHS download candidates; without these the rail button saw
          // t.videoUrl === undefined and silently did nothing.
          videoUrl: String(t.videoUrl || cached?.videoUrl || ''),
          coverUrl: String(t.coverUrl || ''),
          imageUrls: Array.isArray(t.imageUrls) ? t.imageUrls.filter((u) => /^https:\/\//i.test(u || '')).slice(0, 18) : [],
          // Preview cache may already hold share URLs while the live row is
          // still empty — merge so V2EX/4d4y sidepanel players still mount.
          videoUrls: (
            Array.isArray(t.videoUrls) && t.videoUrls.length
              ? t.videoUrls
              : Array.isArray(cached?.videoUrls)
                ? cached.videoUrls
                : []
          ).slice(0, 12),
          videoKeys: Array.isArray(t.videoKeys) ? t.videoKeys.slice(0, 12) : [],
          xsecToken: String(t.xsecToken || ''),
          xsecSource: String(t.xsecSource || ''),
        };
      }),
    };
    return globalThis.LookonForumSnapshot?.normalize(snap) || snap;
  }

  function isXhsGoneNoise(value) {
    return /你访问的页面不见了|页面不存在|内容不存在|笔记不存在|该笔记不存在/i.test(String(value || ''));
  }

  function applyPreviewPack(tid, pack) {
    const live = threads.find((t) => String(t.tid) === String(tid) && t.kind !== 'post');
    if (!live) return;
    const st = String(pack?.status || 'idle');
    live.previewStatus = st === 'err' ? 'error' : st;
    if (st === 'ok') {
      // Drop XHS 404 shells so they never overwrite a good list-card title.
      if (isXhsGoneNoise(pack.excerpt) || isXhsGoneNoise(pack.threadTitle)) {
        live.previewStatus = 'error';
        live._previewStatus = 'error';
        return;
      }
      // Prefer fetched excerpt even when empty string after trim elsewhere; keep prior if missing.
      if (pack.excerpt != null && String(pack.excerpt).trim()) live.excerpt = pack.excerpt;
      else if (pack.excerpt != null && !live.excerpt) live.excerpt = pack.excerpt;
      live.hotComments = Array.isArray(pack.hotComments) ? pack.hotComments : live.hotComments || [];
      live.rateSummary = pack.rateSummary || live.rateSummary;
      if (pack.threadTitle && !isXhsGoneNoise(pack.threadTitle)) {
        live.threadTitle = pack.threadTitle;
      }
      if (Array.isArray(pack.videoUrls) && pack.videoUrls.length) {
        live.videoUrls = pack.videoUrls.slice(0, 4);
      }
      if (pack.authorLevel) live.authorLevel = pack.authorLevel;
      if (pack.authorPoints) live.authorPoints = pack.authorPoints;
      if (pack.authorPosts) live.authorPosts = pack.authorPosts;
      if (pack.authorOnline) live.authorOnline = pack.authorOnline;
      if (pack.authorJoined) live.authorJoined = pack.authorJoined;
      if (pack.authorTodayActive) live.authorTodayActive = pack.authorTodayActive;
      if (pack.activityRank) live.activityRank = pack.activityRank;
      if (pack.memberNumber) live.memberNumber = pack.memberNumber;
      if (pack.author && !live.author) live.author = pack.author;
      if (pack.views != null) live.views = pack.views;
      if (pack.replies != null && Number.isFinite(Number(pack.replies))) {
        live.replies = Number(pack.replies);
        live.replyCount = Number(pack.replies);
      }
      if (pack.category && !live.category) {
        live.category = String(pack.category);
        if (!live.node) live.node = { title: live.category, name: live.category, color: '' };
      }
      if (pack.categoryColor && !live.categoryColor) {
        live.categoryColor = String(pack.categoryColor);
        if (live.node) live.node.color = live.categoryColor;
      }
      if (Array.isArray(pack.tags) && pack.tags.length) {
        const nameOf = (x) => {
          if (x == null) return '';
          if (typeof x === 'string' || typeof x === 'number') {
            const s = String(x).trim();
            return !s || s === '[object Object]' ? '' : s;
          }
          if (typeof x === 'object') {
                const s = String(x.name || x.text || x.title || x.tag_name || x.slug || '').trim();
            return !s || s === '[object Object]' ? '' : s;
          }
          return '';
        };
        const merged = [];
        for (const x of [...(Array.isArray(live.tags) ? live.tags : []), ...pack.tags]) {
          const s = nameOf(x);
          if (s && !merged.some((item) => nameOf(item) === s)) merged.push(x);
          if (merged.length >= 12) break;
        }
        live.tags = merged;
      }
      if (pack.authorUrl && !live.authorUrl) live.authorUrl = pack.authorUrl;
      if (pack.avatarUrl && !live.avatarUrl) live.avatarUrl = pack.avatarUrl;
      live.previewAt = Number(pack.at) || Date.now();
    } else if (st === 'idle') {
      live.previewAt = 0;
    }
    live._previewStatus = live.previewStatus;
  }

  function publishPreviewPatch(updates) {
    if (!Array.isArray(updates) || !updates.length) return;
    const payload = {
      sourceId,
      rev: snapshotRev,
      pageUrl: location.href,
      mode: mode || 'list',
      at: Date.now(),
      updates,
    };
    try {
      chrome.runtime.sendMessage({ type: 'forum-vdir:preview-patch', ...payload, payload });
    } catch {
      /* ignore */
    }
    // Only refresh rail UI when a fetch actually finished (ok/error), never on
    // loading — loading refresh re-entered showPreview → prefetch and froze the tab.
    const shouldRefresh = updates.some((u) => {
      const st = String(u?.previewStatus || '');
      return st === 'ok' || st === 'error';
    });
    if (shouldRefresh) {
      try {
        rail?.refreshFocusPreview?.();
      } catch {
        /* ignore */
      }
    }
  }

  const previewScheduler = Preview.createPreviewScheduler({
    cache: previewCache,
    perf: previewPerf,
    isLoadingMore: () => loadingMore,
    applyPack: applyPreviewPack,
    emitPatch: publishPreviewPatch,
    async fetchPreview(tid, signal) {
      const thread = threads.find((t) => String(t.tid) === String(tid) && t.kind !== 'post');
      const url = String(thread?.url || '').trim();
      if (!url) throw new Error('no_url');
      const tParse0 = performance.now();
      // Xiaohongshu explore HTML fetched without the live xsec_token returns the
      // site 404 shell ("你访问的页面不见了"). Discuz parsePostList then stamps
      // that into threadTitle and pollutes every card body. Keep the list-card
      // fields we already have — media comes from live MAIN state / download.
      if (caps.cards) {
        void signal;
        return {
          excerpt: String(thread?.excerpt || '').trim(),
          hotComments: Array.isArray(thread?.hotComments) ? thread.hotComments : [],
          rateSummary: '',
          threadTitle: String(thread?.title || '').trim(),
          videoUrls: Array.isArray(thread?.videoUrls) ? thread.videoUrls.slice(0, 4) : [],
          videoKeys: Array.isArray(thread?.videoKeys) ? thread.videoKeys.slice(0, 12) : [],
          coverUrl: String(thread?.coverUrl || ''),
          imageUrls: Array.isArray(thread?.imageUrls)
            ? thread.imageUrls.filter((u) => /^https:\/\//i.test(u || '')).slice(0, 18)
            : [],
          author: String(thread?.author || thread?.authorName || ''),
          parseMs: performance.now() - tParse0,
        };
      }
      const discoursePreviewResult = (pack, extras = {}) => ({
        excerpt: String(pack.excerpt || '').trim(),
        hotComments: Array.isArray(pack.hotComments) ? pack.hotComments : [],
        rateSummary: '',
        threadTitle: String(pack.threadTitle || thread?.title || '').trim(),
        videoUrls: [],
        authorUrl: String(pack.authorUrl || ''),
        avatarUrl: String(pack.avatarUrl || ''),
        author: String(pack.author || ''),
        views: pack.views ?? null,
        replies: pack.replyCount ?? pack.replies ?? null,
        category: String(pack.category || ''),
        categoryColor: String(pack.categoryColor || ''),
        tags: Parse.discourseTagNames
          ? Parse.discourseTagNames(pack.tags)
          : (Array.isArray(pack.tags)
              ? pack.tags
                  .map((x) =>
                    typeof x === 'object' && x
                      ? String(x.name || x.text || x.title || '').trim()
                      : String(x || '').trim(),
                  )
                  .filter((s) => s && s !== '[object Object]')
              : []),
        parseMs: performance.now() - tParse0,
        ...extras,
      });
      const fetchDiscourseJsonPreview = async () => {
        const previewAdapter = Parse.getForumAdapter?.(url);
        const jsonUrl =
          typeof previewAdapter?.previewJsonUrl === 'function'
            ? previewAdapter.previewJsonUrl(tid, url)
            : (() => {
                try {
                  return `${new URL(url).origin}/t/${encodeURIComponent(String(tid))}.json`;
                } catch {
                  return `https://linux.do/t/${encodeURIComponent(String(tid))}.json`;
                }
              })();
        const res = await fetch(jsonUrl, {
          credentials: 'include',
          signal,
          headers: { Accept: 'application/json' },
        });
        if (res.status === 429) {
          const retryAfter = Number(res.headers.get('Retry-After') || 0);
          const err = new Error('429');
          err.cooldownMs = (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60) * 1000;
          throw err;
        }
        if (res.status === 401 || res.status === 403 || !res.ok) {
          const err = new Error(String(res.status));
          err.retryable = true;
          throw err;
        }
        const ct = String(res.headers.get('content-type') || '');
        if (!/json/i.test(ct)) {
          // Cloudflare challenge / HTML interstitial — try HTML/raw fallbacks.
          const err = new Error('non_json');
          err.retryable = true;
          throw err;
        }
        const json = await res.json();
        if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        const pack = Parse.parseDiscourseTopicJson?.(json, url) || {};
        if (
          !String(pack.excerpt || '').trim() ||
          (Number(pack.replyCount) > 0 && !(Array.isArray(pack.hotComments) && pack.hotComments.length))
        ) {
          throw new Error('empty_topic');
        }
        return discoursePreviewResult(pack);
      };
      const fetchDiscourseRawPreview = async () => {
        let origin = 'https://linux.do';
        try {
          origin = new URL(url).origin;
        } catch {
          /* keep default */
        }
        const rawPost = async (floor) => {
          const res = await fetch(`${origin}/raw/${encodeURIComponent(String(tid))}/${floor}`, {
            credentials: 'include',
            signal,
          });
          if (!res.ok) return '';
          const text = String(await res.text() || '').trim();
          if (!text || /just a moment|cf-mitigated|challenge-platform/i.test(text.slice(0, 400))) return '';
          return text.replace(/\s+/g, ' ').trim();
        };
        const rawPosts = await Promise.all([1, 2, 3, 4].map(rawPost));
        if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        const excerpt = String(rawPosts[0] || '').slice(0, 8000);
        if (!excerpt) throw new Error('raw_blocked');
        const hotComments = rawPosts.slice(1).map((text, i) => ({
          text: text.slice(0, 180),
          likes: 0,
          floor: i + 2,
          pid: '',
          author: '',
        })).filter((x) => x.text);
        return discoursePreviewResult({
          excerpt,
          hotComments,
          threadTitle: thread?.title || '',
          author: thread?.author || '',
          views: thread?.views ?? null,
          replyCount: thread?.replies ?? null,
          category: thread?.category || '',
          tags: Array.isArray(thread?.tags) ? thread.tags : [],
        });
      };
      const fetchHtmlPreview = async () => {
        const res = await fetch(url, { credentials: 'include', signal });
        if (!res.ok) throw new Error(String(res.status));
        const html = await readFetchHtml(res);
        if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        // Yield so Chrome can paint / handle input before multi-MB GBK decode + DOMParser.
        await new Promise((r) => setTimeout(r, 0));
        if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        const doc = new DOMParser().parseFromString(html, 'text/html');
        await new Promise((r) => setTimeout(r, 0));
        if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        const parsed = Parse.isV2exThreadUrl?.(url)
          ? Parse.parseV2exPosts(doc, url)
          : Parse.isLinuxdoThreadUrl?.(url)
            ? Parse.parseDiscoursePosts(doc, url)
            : Parse.parsePostList(doc, { pageUrl: url });
        const op =
          parsed.posts?.find((p) => p.isOp) ||
          parsed.posts?.find((p) => Number(p.floor) === 1) ||
          parsed.posts?.[0];
        return {
          excerpt: String(op?.excerpt || '').trim(),
          hotComments: Array.isArray(parsed.hotComments)
            ? parsed.hotComments
            : Parse.buildHotComments?.(parsed.posts || [], 3) || [],
          rateSummary: String(op?.rateSummary || ''),
          threadTitle: String(parsed.threadTitle || op?.threadTitle || thread?.title || '').trim(),
          videoUrls: Array.isArray(op?.videoUrls) ? op.videoUrls.slice(0, 4) : [],
          authorUrl: String(op?.authorUrl || ''),
          avatarUrl: String(op?.avatarUrl || ''),
          authorLevel: String(op?.authorLevel || ''),
          authorPoints: String(op?.authorPoints || ''),
          authorPosts: String(op?.authorPosts || ''),
          authorOnline: String(op?.authorOnline || ''),
          authorJoined: String(op?.authorJoined || ''),
          authorTodayActive: String(op?.authorTodayActive || ''),
          activityRank: String(op?.activityRank || ''),
          memberNumber: String(op?.memberNumber || ''),
          author: String(op?.author || ''),
          views: parsed.views ?? null,
          parseMs: performance.now() - tParse0,
        };
      };
      // LinuxDo: prefer /t/{id}.json; fall back to topic HTML then /raw/{id}.
      // V2EX CF rate-limits /api/topics/show.json — HTML only.
      const previewEngine =
        Parse.getForumAdapter?.(url)?.engine || Sites?.siteForUrl?.(url)?.engine || '';
      if (previewEngine === 'discourse' || Parse.isLinuxdoThreadUrl?.(url)) {
        try {
          return await fetchDiscourseJsonPreview();
        } catch (err) {
          if (err?.name === 'AbortError') throw err;
          if (String(err?.message || '') === '429') throw err;
          try {
            const htmlPack = await fetchHtmlPreview();
            if (String(htmlPack.excerpt || '').trim() || (htmlPack.hotComments || []).length) {
              return {
                ...htmlPack,
                category: String(thread?.category || ''),
                tags: Array.isArray(thread?.tags) ? thread.tags : [],
                replies: thread?.replies ?? null,
              };
            }
          } catch (htmlErr) {
            if (htmlErr?.name === 'AbortError') throw htmlErr;
          }
          try {
            return await fetchDiscourseRawPreview();
          } catch (rawErr) {
            if (rawErr?.name === 'AbortError') throw rawErr;
            throw err;
          }
        }
      }
      return fetchHtmlPreview();
    },
  });

  /** Rail / legacy: enqueue focus preview for one thread. */
  function prefetchThreadPreview(thread) {
    if (!thread || thread.kind === 'post' || mode !== 'list') return Promise.resolve(thread);
    const tid = String(thread.tid || '');
    if (!tid) return Promise.resolve(thread);
    const st = String(thread.previewStatus || thread._previewStatus || '');
    // Already have a fresh body, or a fetch in flight — do not re-enter the scheduler.
    if (st === 'ok' || st === 'loading') return Promise.resolve(thread);
    if (previewCache.isFreshOk?.(tid)) {
      const hit = previewCache.peek(tid);
      if (hit?.status === 'ok') applyPreviewPack(tid, hit);
      return Promise.resolve(thread);
    }
    previewScheduler.enqueue({ tids: [tid], priority: 'focus' });
    return Promise.resolve(thread);
  }

  function publishSnapshot(payload) {
    const snap = payload || buildSnapshotPayload();
    try {
      const area = chrome.storage.session || chrome.storage.local;
      area.set({ [SNAPSHOT_KEY]: snap }).catch(() => {});
    } catch {
      /* ignore */
    }
    try {
      chrome.runtime.sendMessage({ type: 'forum-vdir:snapshot', payload: snap });
    } catch {
      /* ignore */
    }
    return snap;
  }

  /**
   * Discuz/HiPDA pages are often GBK while fetch() defaults to UTF-8 → �� titles.
   * Decode from bytes using Content-Type / meta / live document.characterSet,
   * and prefer the candidate with fewer U+FFFD replacements.
   */
  async function readFetchHtml(res) {
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const norm = (cs) => {
      const c = String(cs || '')
        .trim()
        .toLowerCase()
        .replace(/_/g, '-');
      if (!c) return '';
      if (/gbk|gb2312|windows-936/.test(c)) return 'gbk';
      if (/gb18030/.test(c)) return 'gb18030';
      if (/utf-?8/.test(c)) return 'utf-8';
      return c;
    };
    const fromHeader = (() => {
      const ct = res.headers.get('content-type') || '';
      const m = /charset\s*=\s*["']?([^\s;"']+)/i.exec(ct);
      return m ? norm(m[1]) : '';
    })();
    const fromMeta = (() => {
      try {
        const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
        const m =
          /<meta[^>]+charset\s*=\s*["']?\s*([a-z0-9\-]+)/i.exec(head) ||
          /charset\s*=\s*["']?\s*([a-z0-9\-]+)/i.exec(head);
        return m ? norm(m[1]) : '';
      } catch {
        return '';
      }
    })();
    const fromPage = (() => {
      try {
        return norm(document.characterSet || document.charset || '');
      } catch {
        return '';
      }
    })();
    const tryDecode = (label) => {
      try {
        return new TextDecoder(label).decode(bytes);
      } catch {
        return null;
      }
    };
    const score = (s) => (s ? (s.match(/\uFFFD/g) || []).length : 1e9);
    const order = [fromPage, fromMeta, fromHeader, 'gbk', 'gb18030', 'utf-8'].filter(Boolean);
    const seen = new Set();
    let best = null;
    let bestScore = 1e9;
    for (const label of order) {
      if (seen.has(label)) continue;
      seen.add(label);
      const text = tryDecode(label);
      if (text == null) continue;
      const sc = score(text);
      if (sc < bestScore) {
        best = text;
        bestScore = sc;
        if (sc === 0) break;
      }
    }
    return best != null ? best : tryDecode('utf-8') || '';
  }

  /**
   * Prefetch forum/thread pages in parallel, then merge.
   * - Default: contiguous forward from loadedThrough
   * - untilPage: fill missing pages toward a scrub target (both directions —
   *   needed on viewthread when DOM is mid-thread and rail jumps to P1 / PN)
   * @param {{ pages?: number, untilPage?: number }} [opts]
   */
  async function loadMoreThreads(opts = {}) {
    // V2EX list/node streams are API/sidepanel-driven. Topic pages still use
    // HTML ?p=N pagination — allow thread-mode load-more for long posts.
    if (caps.apiPreview && mode !== 'thread') {
      return { ok: true, done: true, skipped: 'api-pagination' };
    }
    if (loadingMore) return { ok: false, done: loadedThrough >= listLastPage };
    const batch = Math.max(1, Math.min(8, Number(opts.pages) || 1));
    const untilPage = Math.max(0, Number(opts.untilPage) || 0);
    const retryPage = Math.max(0, Number(opts.retryPage) || 0);
    const have = new Set();
    for (const t of threads) {
      const p = Number(t.listPage);
      if (Number.isFinite(p) && p > 0) have.add(p);
    }
    have.add(listPage);
    pageStates[listPage] = pageStates[listPage] || 'ok';

    /** @type {number[]} */
    let pageNums = [];
    if (retryPage >= 1) {
      pageNums = [Math.min(listLastPage, retryPage)];
    } else if (untilPage >= 1) {
      const target = Math.min(listLastPage, Math.max(1, untilPage));
      const candidates = [];
      for (let p = 1; p <= listLastPage; p++) {
        if (!have.has(p) || pageStates[p] === 'error') candidates.push(p);
      }
      candidates.sort(
        (a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b,
      );
      pageNums = candidates.slice(0, batch);
      if (!have.has(target) && !pageNums.includes(target) && target <= listLastPage) {
        pageNums = [target].concat(pageNums.filter((p) => p !== target)).slice(0, batch);
      }
      pageNums.sort((a, b) => a - b);
      if (!pageNums.length) {
        return { ok: true, done: have.size >= listLastPage, added: 0 };
      }
    } else {
      if (loadedThrough >= listLastPage) return { ok: true, done: true };
      const start = loadedThrough + 1;
      const end = Math.min(listLastPage, start + batch - 1);
      if (end < start) return { ok: true, done: true };
      for (let p = start; p <= end; p++) {
        if (!have.has(p) || pageStates[p] === 'error') pageNums.push(p);
      }
      if (!pageNums.length) {
        loadedThrough = Math.max(loadedThrough, end);
        return { ok: true, done: loadedThrough >= listLastPage, added: 0 };
      }
    }

    loadingMore = true;
    for (const p of pageNums) pageStates[p] = 'loading';
    rail?.paint?.();
    // Search + thread: wrong URL often re-fetches page 1 (dupes) — don't shrink lastPage.
    const keepLastPageOnEmpty =
      mode === 'thread' || !!(mode === 'list' && Parse.isHipdaSearchUrl?.(location.href));
    const opAuthorId =
      mode === 'thread'
        ? String(threadState[stateKey(activeTid())]?.opUid || '')
        : '';
    const buildUrl = (page) => {
      const adapter = Parse.getForumAdapter?.(location.href);
      if (adapter?.buildPageUrl && adapter.engine === 'v2ex') return adapter.buildPageUrl(location.href, page);
      if (mode === 'thread') {
        return Parse.buildThreadPageUrl(location.href, page, { pagerUrls });
      }
      return Parse.buildForumPageUrl(location.href, page, { pagerUrls });
    };
    const startMin = pageNums[0];
    try {
      const results = await Promise.all(
        pageNums.map(async (page) => {
          const url = buildUrl(page);
          try {
            const res = await fetch(url, { credentials: 'include' });
            if (!res.ok) return { page, ok: false, error: String(res.status), url };
            const html = await readFetchHtml(res);
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const parsed =
              mode === 'thread'
                ? (caps.apiPreview
                    ? Parse.parseV2exPosts(doc, url)
                    : Parse.parsePostList(doc, {
                        pageUrl: url,
                        opAuthorId,
                        onOpAuthor: (uid) => {
                          const tid = activeTid();
                          if (!tid || !uid) return;
                          if (threadState[stateKey(tid)]?.opUid === uid) return;
                          updateThreadState(tid, { opUid: String(uid) }, true);
                        },
                      }))
                : Parse.parseThreadList(doc, { pageUrl: url });
            return { page, ok: true, parsed, url };
          } catch (err) {
            return {
              page,
              ok: false,
              error: String(err && err.message ? err.message : err),
              url,
            };
          }
        }),
      );
      results.sort((a, b) => a.page - b.page);
      const rowKey = (t) =>
        t?.kind === 'post' || t?.floor != null || t?.pid
          ? `${t.tid}#${t.pid || t.floor || ''}`
          : String(t?.tid || '');
      const seen = new Set(threads.map((t) => rowKey(t)));
      let added = 0;
      let lastOk = loadedThrough;
      let firstError = '';
      let anyOk = false;
      for (const r of results) {
        if (!r.ok) {
          firstError = r.error || 'fetch_failed';
          pageStates[r.page] = 'error';
          // Keep sibling successes in the same batch (P2 fail / P3 ok)
          continue;
        }
        anyOk = true;
        pageStates[r.page] = 'ok';
        const parsed = r.parsed || {};
        if (parsed.pagerUrls && typeof parsed.pagerUrls === 'object') {
          pagerUrls = { ...pagerUrls, ...parsed.pagerUrls };
        }
        let pageAdded = 0;
        for (const t of parsed.threads || parsed.posts || []) {
          // Skip OP duplicates when merging later V2EX pages (OP only on p=1).
          if (caps.apiPreview && mode === 'thread' && t?.isOp && r.page > 1) continue;
          const id = rowKey(t);
          if (!id || seen.has(id)) continue;
          seen.add(id);
          t.element = null;
          t.listPage = r.page;
          threads.push(t);
          pageAdded += 1;
          added += 1;
        }
        lastOk = Math.max(lastOk, r.page);
        have.add(r.page);
        if (parsed.lastPage && parsed.lastPage >= r.page) {
          if (parsed.lastPage < 500 || parsed.lastPage <= listLastPage || pageAdded > 0) {
            listLastPage = Math.max(r.page, parsed.lastPage);
          }
        }
        // Empty / all-duplicate page in forward mode → treat as end of list.
        // Search/thread: do NOT shrink lastPage (bad URL / empty highlight= → page1 dupes).
        if (pageAdded === 0 && !untilPage && !retryPage) {
          if (!keepLastPageOnEmpty) {
            listLastPage = Math.max(listPage, lastOk);
            break;
          }
          if (r.page >= listLastPage) break;
          continue;
        }
      }
      // Contiguous loadedThrough from listPage — holes stay retryable
      let cursor = listPage;
      while (
        have.has(cursor + 1) &&
        pageStates[cursor + 1] !== 'error' &&
        cursor + 1 <= listLastPage
      ) {
        cursor += 1;
      }
      loadedThrough = Math.max(listPage, cursor);

      if (mode === 'thread') {
        recomputeLoadedPostDerived();
        bindThreadHelpers(threads.filter((t) => t.kind === 'post'));
      }
      applyFilterDim();
      publishSnapshot();
      rail && rail.paint();
      if (!anyOk && lastOk < startMin) {
        return { ok: false, error: firstError || 'fetch_failed', done: false, added: 0 };
      }
      return {
        ok: true,
        added,
        pages: pageNums.length,
        done: loadedThrough >= listLastPage,
        pageStates: { ...pageStates },
      };
    } catch (err) {
      for (const p of pageNums) {
        if (pageStates[p] === 'loading') pageStates[p] = 'error';
      }
      return { ok: false, error: String(err && err.message ? err.message : err) };
    } finally {
      loadingMore = false;
      rail?.paint?.();
      // Resume viewport body prefetch paused during page loads.
      previewScheduler.kick();
    }
  }

  function jumpToThread(thread, opts = {}) {
    if (!thread) return;
    // In-thread floor hops are browse/peek — never steal the reading bookmark.
    // Resume advances via dwell (observeFloors) or explicit「继续阅读」only.
    if (mode !== 'thread' && Number.isFinite(Number(thread.replies))) {
      const old = threadState[stateKey(thread.tid)] || {};
      if (!Number.isFinite(Number(old.lastReplyCount))) updateThreadState(thread.tid, { lastReplyCount: Number(thread.replies), lastPid: '', lastFloor: 0, seenAt: Date.now() }, true);
    }
    const isFloorHop = mode === 'thread' && thread.kind === 'post';
    if (!isFloorHop && opts.updateResume !== false) {
      const jumpPage = Number(thread.listPage) || listPage;
      const saved = threadState[stateKey(thread.tid)] || {};
      resumeRecord = {
        siteId,
        tid: String(thread.tid || ''),
        title: String(thread.title || thread.excerpt || threadTitleForResume() || ''),
        url: String(thread.url || location.href.split('#')[0]),
        page: Math.max(1, Number(saved.lastPage) || jumpPage),
        floor: Number(saved.lastFloor) > 0 ? Number(saved.lastFloor) : null,
        pid: String(saved.lastPid || ''),
        at: Date.now(),
      };
      chrome.storage.local.set({ [RESUME_KEY]: resumeRecord }).catch(() => {});
      publishSnapshot();
    }
    // Thread view: scroll to floor; list view: open thread URL
    if (mode === 'thread' || thread.kind === 'post') {
      const el = thread.element || findPostElement(thread.pid, thread.floor);
      if (el && typeof el.scrollIntoView === 'function') {
        freezeList(false, null);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add(GHOST_CLASS);
        setTimeout(() => el.classList.remove(GHOST_CLASS), 1200);
        return;
      }
      // Prefetched floor (no live DOM) → open that thread page + hash
      if (thread.url) {
        location.assign(thread.url);
        return;
      }
      const p = Number(thread.listPage) || listPage;
      const adapter = Parse.getForumAdapter?.(location.href);
      const base = adapter?.buildPageUrl
        ? adapter.buildPageUrl(location.href, p, { pagerUrls })
        : Parse.buildThreadPageUrl(location.href, p, { pagerUrls });
      const floor = Number(thread.floor) || 0;
      const hash = !thread.pid || thread.pid === 'op'
        ? ''
        : caps.apiPreview
          ? (floor > 0 ? `#reply${floor}` : `#r_${thread.pid}`)
          : `#pid${thread.pid}`;
      location.assign(`${String(base).split('#')[0]}${hash}`);
      return;
    }
    if (caps.cards && thread.tid) {
      // XHS 导览: scroll + highlight the explore card only.
      // Do NOT location.assign / el.click — opening the note switches snapshot to
      // thread mode and drops the sidepanel data wall; synthetic clicks trip 300031.
      // Sidepanel jumps pass pinRail:false — don't cover the page with a float card.
      if (opts.pinRail !== false) {
        window.__lookonXhsPinnedTid = String(thread.tid);
        try {
          rail?.showThread?.(thread, { pin: true });
        } catch {
          /* ignore */
        }
      } else {
        try {
          window.__lookonXhsPinnedTid = '';
          rail?.unpinPreview?.();
        } catch {
          /* ignore */
        }
      }
      const tid = String(thread.tid);
      const cover =
        document.querySelector(
          `a.cover[href*="/explore/${tid}"], a.cover[href*="/discovery/item/${tid}"]`,
        ) ||
        document.querySelector(
          `a[href*="/explore/${tid}"], a[href*="/discovery/item/${tid}"]`,
        );
      const el =
        thread.element ||
        cover?.closest?.('section.note-item, .note-item, section, [data-index]') ||
        cover;
      if (el && typeof el.scrollIntoView === 'function') {
        freezeList?.(false, null);
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList?.add?.(GHOST_CLASS);
        setTimeout(() => el.classList?.remove?.(GHOST_CLASS), 1200);
      }
      return;
    }
    if (thread.url) {
      location.assign(thread.url);
      return;
    }
    const el = thread.element;
    if (el && typeof el.scrollIntoView === 'function') {
      freezeList(false, null);
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add(GHOST_CLASS);
      setTimeout(() => el.classList.remove(GHOST_CLASS), 1200);
    }
  }

  function openBackground(thread) {
    if (!thread || !thread.url) return;
    try {
      chrome.runtime.sendMessage({ type: 'forum-vdir:open-tab', url: thread.url });
    } catch {
      window.open(thread.url, '_blank', 'noopener');
    }
  }

  function replyToPost(thread) {
    if (!thread) return;
    if (thread.element) {
      const a =
        thread.element.querySelector('a.fastre') ||
        thread.element.querySelector('a[onclick*="reply"]') ||
        thread.element.querySelector('a[href*="action=reply"]');
      if (a) {
        a.click();
        return;
      }
    }
    const box =
      document.querySelector('#fastpostmessage') ||
      document.querySelector('#f_pst textarea') ||
      document.querySelector('textarea[name="message"]');
    if (box) {
      freezeList(false, null);
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      try {
        box.focus();
      } catch {
        /* ignore */
      }
      return;
    }
    const tid = Parse.tidFromUrl(location.href);
    if (!tid) return;
    const page = Number(thread.listPage) || listPage || 1;
    const pid = thread.pid || thread.tid || '';
    const url = pid
      ? `forum.php?mod=post&action=reply&tid=${encodeURIComponent(tid)}&repquote=${encodeURIComponent(pid)}&extra=&page=${page}`
      : `forum.php?mod=post&action=reply&tid=${encodeURIComponent(tid)}&extra=&page=${page}`;
    try {
      location.assign(new URL(url, location.href).href);
    } catch {
      location.assign(url);
    }
  }

  function openProfile(thread) {
    if (!thread) return;
    const uid = String(thread.authorId || '').trim();
    let url = String(thread.authorUrl || '').trim();
    // Prefer parsed author link; never resolve home.php under /forum/
    if (!url && uid) {
      try {
        // Discuz space URLs only; V2EX / Discourse use authorUrl or username paths.
        url = caps.apiPreview || caps.nodes
          ? ''
          : `${location.origin}/home.php?mod=space&uid=${encodeURIComponent(uid)}`;
      } catch {
        return;
      }
    }
    if (!url && caps.nodes) {
      const name = String(thread.author || thread.authorName || '').trim();
      if (name) url = `${location.origin}/member/${encodeURIComponent(name)}`;
    }
    if (!url) return;
    try {
      const u = new URL(url, location.origin);
      if (/\/forum\/home\.php$/i.test(u.pathname)) u.pathname = '/home.php';
      if (/\/forum\/space[-_]uid[-_]/i.test(u.pathname)) {
        u.pathname = u.pathname.replace(/^\/forum\//i, '/');
      }
      url = u.href;
    } catch {
      /* keep */
    }
    try {
      chrome.runtime.sendMessage({ type: 'forum-vdir:open-tab', url });
    } catch {
      window.open(url, '_blank', 'noopener');
    }
  }

  function openV2exSocial(thread, kind) {
    if (!thread || siteId !== 'v2ex') return;
    const id = String(thread.memberNumber || thread.authorId || '').replace(/\D/g, '');
    const name = String(thread.author || thread.authorName || '').trim();
    let url = '';
    if (id) {
      url = `${location.origin}/${kind === 'block' ? 'block' : 'follow'}/${encodeURIComponent(id)}`;
    } else if (name) {
      url = `${location.origin}/member/${encodeURIComponent(name)}`;
    }
    if (!url) return;
    try {
      chrome.runtime.sendMessage({ type: 'forum-vdir:open-tab', url });
    } catch {
      window.open(url, '_blank', 'noopener');
    }
  }

  /** Page charset for form submit — HiPDA is usually GBK; UTF-8 GET → 乱码. */
  function pageAcceptCharset() {
    try {
      const c = String(document.characterSet || document.charset || '')
        .trim()
        .toLowerCase()
        .replace(/_/g, '-');
      if (/gb18030/.test(c)) return 'GB18030';
      if (/gbk|gb2312|windows-936/.test(c)) return 'GBK';
      if (/utf-?8/.test(c)) return 'UTF-8';
      if (c) return document.characterSet || 'GBK';
    } catch {
      /* ignore */
    }
    return 'GBK';
  }

  function resolveSearchAction() {
    const pick = (href) => {
      try {
        return new URL(String(href || ''), location.href).href;
      } catch {
        return '';
      }
    };
    const named = document.querySelector('input[name="srchtxt"]');
    if (named?.form) {
      const a = pick(named.form.getAttribute('action') || named.form.action || '');
      if (a) return a;
    }
    for (const form of document.querySelectorAll('form[action*="search"]')) {
      const a = pick(form.getAttribute('action') || form.action || '');
      if (a && /search\.php/i.test(a)) return a;
    }
    return pick('search.php') || `${location.origin}/forum/search.php`;
  }

  /**
   * V2EX daily mission redeem — same-origin fetch, user-gesture only (never auto).
   * @returns {Promise<{ ok: boolean, already?: boolean, signStatus?: string, error?: string, code?: string }>}
   */
  async function runV2exDailyCheckin() {
    if (!prefOn) return { ok: false, error: 'site_disabled', code: 'site_disabled' };
    if (!Sites?.siteForHost?.(location.hostname) || Sites.siteForHost(location.hostname)?.id !== 'v2ex') {
      return { ok: false, error: 'not_v2ex', code: 'not_v2ex' };
    }
    const missionUrl = new URL('/mission/daily', location.origin).href;
    let html = '';
    try {
      const res = await fetch(missionUrl, {
        credentials: 'include',
        headers: { Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (res.status === 401 || res.status === 403) {
        return { ok: false, error: 'need_login', code: 'need_login' };
      }
      if (!res.ok) return { ok: false, error: `mission_${res.status}` };
      html = await res.text();
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
    const already = /已成功领取|每日登录奖励已领取|已经领取过|今日已签到|already\s+completed/i.test(html);
    const redeem =
      html.match(/\/mission\/daily\/redeem\?once=[A-Za-z0-9_-]+/i)?.[0]
      || html.match(/location\.href\s*=\s*['"](\/mission\/daily\/redeem\?once=[^'"]+)['"]/i)?.[1]
      || '';
    if (already && !redeem) {
      return { ok: true, already: true, signStatus: '今日已签到' };
    }
    if (!redeem) {
      if (/登录|sign\s*in|signin|登入/i.test(html) && !/signout|登出/i.test(html)) {
        return { ok: false, error: 'need_login', code: 'need_login' };
      }
      return { ok: false, error: 'no_redeem' };
    }
    try {
      const redeemUrl = new URL(redeem, location.origin).href;
      const done = await fetch(redeemUrl, {
        credentials: 'include',
        headers: { Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest' },
        redirect: 'follow',
      });
      if (!done.ok && done.status !== 302) {
        return { ok: false, error: `redeem_${done.status}` };
      }
      const body = await done.text().catch(() => '');
      const signed = already
        || /已成功领取|每日登录奖励已领取|已经领取过|今日已签到/i.test(body)
        || done.ok;
      if (!signed) return { ok: false, error: 'redeem_failed' };
      // Refresh account wall fields for the next snapshot.
      try {
        await hydrateV2exFavoriteNodes();
      } catch {
        /* non-fatal */
      }
      if (v2exAccountRef) v2exAccountRef.signStatus = '今日已签到';
      publishSnapshot();
      return { ok: true, already: false, signStatus: '今日已签到' };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }

  /**
   * Discuz 7 add-buddy via POST (GET my.php?item=buddylist only opens the list).
   * @param {string} uid
   * @returns {{ ok: boolean, error?: string, run?: () => void }}
   */
  function submitAddBuddy(uid) {
    const id = String(uid || '').replace(/\D/g, '');
    if (!id) return { ok: false, error: 'no_uid' };
    let action = '';
    try {
      action = new URL('my.php?item=buddylist', location.href).href;
    } catch {
      action = `${location.origin}/forum/my.php?item=buddylist`;
    }
    const formhash =
      document.querySelector('input[name="formhash"]')?.value ||
      document.querySelector('#formhash')?.value ||
      '';
    const form = document.createElement('form');
    form.method = 'post';
    form.action = action;
    form.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none';
    const add = (name, value) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = String(value);
      form.appendChild(input);
    };
    if (formhash) add('formhash', formhash);
    add('newbuddyid', id);
    add('buddysubmit', 'yes');
    return {
      ok: true,
      run: () => {
        document.body.appendChild(form);
        form.submit();
      },
    };
  }

  /**
   * Submit Discuz search using the page charset (HiPDA is usually GBK).
   * Never navigate with UTF-8 encodeURIComponent query — that becomes 乱码.
   * Prefers the live header form so the document encoding is used as-is.
   * @param {{ srchtxt?: string, srchuname?: string, srchtype?: string }} opts
   * @returns {{ ok: boolean, error?: string, run?: () => void, via?: string, action?: string, charset?: string }}
   */
  function submitForumSearch(opts = {}) {
    const srchtxt = String(opts.srchtxt || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    const srchuname = String(opts.srchuname || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!srchtxt && !srchuname) return { ok: false, error: 'empty' };

    const fire = (fn, meta) => ({ ok: true, run: fn, ...meta });

    // Sites without Discuz search.php (V2EX / Discourse): native /search?q=.
    if (caps.nodes || caps.apiPreview) {
      const q = srchtxt || srchuname;
      return fire(() => {
        try {
          location.assign(new URL(`/search?q=${encodeURIComponent(q)}`, location.href).href);
        } catch {
          location.href = `/search?q=${encodeURIComponent(q)}`;
        }
      }, { via: 'native-search' });
    }

    // 1) Live header / page search form — inherits document GBK charset.
    const liveTxt = document.querySelector('#scbar_txt, input[name="srchtxt"]');
    const liveForm = liveTxt && liveTxt.form;
    if (liveForm && srchtxt && !srchuname) {
      return fire(() => {
        liveTxt.value = srchtxt;
        if (opts.srchtype) {
          const typeEl = liveForm.querySelector('select[name="srchtype"], input[name="srchtype"]');
          if (typeEl) typeEl.value = opts.srchtype;
        }
        let sub = liveForm.querySelector('input[name="searchsubmit"]');
        if (!sub) {
          sub = document.createElement('input');
          sub.type = 'hidden';
          sub.name = 'searchsubmit';
          sub.value = 'yes';
          liveForm.appendChild(sub);
        } else {
          sub.value = sub.value || 'yes';
        }
        const btn =
          liveForm.querySelector('#scbar_btn') ||
          liveForm.querySelector('button[type="submit"]') ||
          liveForm.querySelector('input[type="submit"]');
        if (btn && typeof btn.click === 'function') btn.click();
        else liveForm.submit();
      }, { via: 'live-form' });
    }

    // 2) Synthetic form — leave accept-charset unset so document.characterSet applies.
    //    Explicit GBK as a fallback when the document charset is already Latin-1/UTF-8 wrongly.
    const action = resolveSearchAction();
    const charset = pageAcceptCharset();
    const form = document.createElement('form');
    form.method = 'post';
    form.action = action;
    if (/GBK|GB18030/i.test(charset)) {
      form.acceptCharset = charset;
      form.setAttribute('accept-charset', charset);
    }
    form.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none';

    const add = (name, value) => {
      if (value == null || value === '') return;
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = String(value);
      form.appendChild(input);
    };

    const formhash =
      document.querySelector('input[name="formhash"]')?.value ||
      document.querySelector('#formhash')?.value ||
      '';
    if (formhash) add('formhash', formhash);

    const donor = liveForm || document.querySelector('form[action*="search"]');
    if (donor) {
      for (const el of donor.querySelectorAll('input[type="hidden"], select')) {
        const name = el.getAttribute('name');
        if (!name || name === 'srchtxt' || name === 'srchuname' || name === 'formhash') continue;
        if (name === 'searchsubmit') continue;
        const val = 'value' in el ? el.value : '';
        if (val != null && String(val) !== '') add(name, val);
      }
    }

    if (srchtxt) add('srchtxt', srchtxt);
    if (srchuname) add('srchuname', srchuname);
    if (opts.srchtype) add('srchtype', opts.srchtype);
    add('searchsubmit', 'yes');

    return fire(() => {
      document.body.appendChild(form);
      form.submit();
    }, { via: 'synthetic-form', action, charset });
  }

  let xhsObserver = null;
  function mount() {
    // XHS: open floating card on real click (not hover). Hover was noisy and
    // competed with preview/download; click follows the user's intent.
    if (caps.cards && !window.__lookonXhsClickCard) {
      window.__lookonXhsClickCard = true;
      document.addEventListener(
        'click',
        (e) => {
          if (e.button != null && e.button !== 0) return;
          if (e.target?.closest?.('.lookon-xhs-cover-dl, [data-xhs-act], [data-xhs-close]')) return;
          const a = e.target?.closest?.(
            'a.cover[href*="/explore/"], a.cover[href*="/discovery/item/"], a[href*="/explore/"], a[href*="/discovery/item/"]',
          );
          if (!a) return;
          const href = a.getAttribute('href') || a.href || '';
          const m = href.match(/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i);
          if (!m) return;
          const tid = m[1];
          // Let XHS open the note first, then refresh snapshot — do NOT auto-pin
          // the floating card (it blocks the note page). User opens rail on demand.
          setTimeout(() => {
            try {
              parseNow();
            } catch {
              /* ignore */
            }
            try {
              window.__lookonXhsPinnedTid = '';
              rail?.unpinPreview?.();
            } catch {
              /* ignore */
            }
            publishSnapshot();
          }, 160);
        },
        true,
      );
    }
    if (caps.cards && mode === 'thread') {
      // Note page: focus sidepanel data wall only — never auto-show floating card.
      try {
        window.__lookonXhsPinnedTid = '';
        rail?.unpinPreview?.();
      } catch {
        /* ignore */
      }
      if (!window.__lookonXhsWall) {
        window.__lookonXhsWall = location.href;
        chrome.runtime
          .sendMessage({ type: 'forum-vdir:focus-sidepanel', payload: buildSnapshotPayload() })
          .catch(() => {});
      }
    } else if (mode !== 'thread') {
      window.__lookonXhsWall = '';
    }
    if (caps.cards && !xhsObserver) {
      let timer = 0;
      xhsObserver = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => { parseNow(); rail?.refresh?.(); publishSnapshot(); }, 600); });
      xhsObserver.observe(document.body, { childList: true, subtree: true });
    }
    // Sidepanel /feed hydrate → patch list threads in place (no note navigation).
    if (caps.cards && !window.__lookonXhsHydratedBound) {
      window.__lookonXhsHydratedBound = true;
      document.documentElement.addEventListener('lookon-xhs-note-hydrated', (ev) => {
        const d = ev?.detail;
        const noteId = String(d?.noteId || '');
        if (!/^[0-9a-f]{24}$/i.test(noteId)) return;
        const label = (raw) => {
          const s = String(raw ?? '').replace(/\s+/g, '').trim();
          if (!s) return '';
          if (s === '0' || s === '0.0') return '0';
          return /[\d]/.test(s) ? s : '';
        };
        const num = (raw) => {
          const s = label(raw);
          if (!s) return 0;
          const m = s.match(/^([\d.]+)\s*([万wW亿])?/);
          if (!m) return Number(String(s).replace(/[^\d.]/g, '')) || 0;
          const n = Number(m[1]) || 0;
          if (/万|w/i.test(m[2] || '')) return Math.round(n * 10000);
          if (/亿/.test(m[2] || '')) return Math.round(n * 100000000);
          return Math.round(n);
        };
        let hit = false;
        for (const t of threads || []) {
          if (String(t.tid || '') !== noteId) continue;
          hit = true;
          const likesLabel = label(d.likedCount);
          const commentsLabel = label(d.commentCount);
          const collectsLabel = label(d.collectedCount);
          if (likesLabel) {
            t.likes = num(likesLabel);
            t.likesLabel = likesLabel;
          }
          if (commentsLabel !== '') {
            t.replies = num(commentsLabel);
            t.commentsLabel = commentsLabel;
          }
          if (collectsLabel !== '') {
            t.collects = num(collectsLabel);
            t.collectsLabel = collectsLabel;
          }
          if (d.desc) t.excerpt = String(d.desc);
          if (d.title && !String(t.title || '').trim()) t.title = String(d.title).slice(0, 120);
          if (d.nickname) {
            t.author = String(d.nickname);
            t.authorName = String(d.nickname);
          }
          if (d.userId) t.authorId = String(d.userId);
          if (d.authorXsecToken) t.authorXsecToken = String(d.authorXsecToken);
          if (d.fans) {
            t.fans = label(d.fans);
            t.fansLabel = t.fans;
          }
          if (d.token) t.xsecToken = String(d.token);
          if (d.xsecSource) t.xsecSource = String(d.xsecSource);
          t.xhsMetricsHydrated = true;
          stashXhsMetrics(t);
        }
        // Even if list row missing, keep cache so next parse/hover fills both UIs.
        if (!hit) {
          stashXhsMetrics({
            tid: noteId,
            likesLabel: label(d.likedCount),
            likes: num(d.likedCount),
            commentsLabel: label(d.commentCount),
            replies: num(d.commentCount),
            collectsLabel: label(d.collectedCount),
            collects: num(d.collectedCount),
            fans: label(d.fans),
            fansLabel: label(d.fans),
            author: d.nickname,
            authorId: d.userId,
            authorXsecToken: d.authorXsecToken,
            excerpt: d.desc,
            xsecToken: d.token,
            xsecSource: d.xsecSource,
            xhsMetricsHydrated: true,
          });
        }
        try {
          rail?.paint?.();
          // Preview metrics live in a separate paint path — ticks alone stay stale.
          rail?.refreshFocusPreview?.();
        } catch {
          /* ignore */
        }
        publishSnapshot();
      });
    }
    if (!prefOn) {
      teardown();
      return;
    }
    if (!parseNow()) {
      teardown();
      return;
    }
    if (!caps.apiPreview) {
      hydrateHipdaProfile().catch(() => {});
      if (!hipdaProfileTimer) hipdaProfileTimer = setInterval(() => {
        if (document.visibilityState === 'visible') hydrateHipdaProfile().catch(() => {});
      }, 60000);
    }
    else if (caps.nodes) {
      // V2EX only — LinuxDo also has apiPreview but no /my/nodes to hydrate.
      hydrateV2exFavoriteNodes().catch(() => {});
      if (!v2exFavoriteTimer) v2exFavoriteTimer = setInterval(() => {
        if (document.visibilityState === 'visible') hydrateV2exFavoriteNodes().catch(() => {});
      }, 60000);
    }

    const host = RailApi.ensureHost();
    if (!shadow) {
      shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
    }

    // Outer-edge rail only — do not mount the right drawer panel / sidepanel list as the directory.
    if (!rail) {
      rail = RailApi.createRail({
        shadow,
        getThreads: railThreads,
        getOpts,
        onOpenDirectory: () => {
          chrome.runtime.sendMessage({
            type: 'forum-vdir:focus-sidepanel',
            payload: buildSnapshotPayload(),
          }).catch(() => {});
        },
        onJump: (t) => jumpToThread(t),
        onBackground: (t) => openBackground(t),
        onReply: (t) => replyToPost(t),
        onProfile: (t) => openProfile(t),
        onAuthorSearch: (t) => {
          const name = String(t?.author || t?.authorName || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 40);
          if (!name) return;
          const r = submitForumSearch({ srchuname: name });
          if (r?.ok && typeof r.run === 'function') r.run();
        },
        onFollow: (t) => openV2exSocial(t, 'follow'),
        onBlock: (t) => openV2exSocial(t, 'block'),
        onToggleStar: toggleStar,
        onToggleIgnore: toggleIgnore,
        getNativeIgnoreButton: (thread) => {
          const tid = String(thread.tid || '');
          if (!caps.apiPreview || !/^\d+$/.test(tid)) return null;
          const topic = document.getElementById(`topic-link-${tid}`);
          const row = topic?.closest('.cell, .item, .topic') || thread.element;
          if (!row?.isConnected || row.ownerDocument !== document) return null;
          // V2EX binds list actions through a delegated click on plain span.btn.
          const controls = row.querySelectorAll('.topic_info span.btn, a, button, input[type="button"], [role="button"], [onclick]');
          for (const control of controls) {
            if (control.matches(':disabled, [aria-disabled="true"]')) continue;
            const labels = [control.textContent, control.title, control.value, control.getAttribute('aria-label')];
            if (labels.some((label) => /^(?:忽略(?:此|该)?(?:主题|帖子)?|隐藏(?:此|该)?(?:主题|帖子)?|(?:ignore|hide)(?: (?:this )?topic)?)$/i.test(String(label || '').trim()))) return control;
            const action = `${control.getAttribute('onclick') || ''} ${control.getAttribute('href') || ''}`;
            if (/\b(?:ignoreTopic|hideTopic)\s*\(|\/(?:ignore|hide)\/topic\//i.test(action)) return control;
          }
          return null;
        },
        // Neighbor entry / scrub pending → prefetch; rail viewPage ≠ DOM listPage
        onLoadMore: (o) =>
          loadMoreThreads({
            pages: (o && o.pages) || 3,
            untilPage: o && o.untilPage,
            retryPage: o && o.retryPage,
          }),
        onRetryPage: (page) => loadMoreThreads({ pages: 1, retryPage: page }),
        onPrefetchPreview: (t) => prefetchThreadPreview(t),
        // Rail filled 评/藏 from local DOM — stash + snapshot so sidepanel matches.
        // Do not refreshFocusPreview here (re-enters showPreview).
        onXhsMetricsLocal: (t) => {
          if (!t) return;
          stashXhsMetrics(t);
          applyXhsMetricsCache(threads);
          publishSnapshot();
        },
        // Float card open → pull sidepanel /feed hydrate from stash.
        applyXhsMetricsCache: (list) => applyXhsMetricsCache(list || threads),
        getPageMeta,
        freezeList,
      });
    } else {
      rail.paint();
    }

    try {
      chrome.runtime.sendMessage({
        type: 'forum-vdir:register-source',
        sourceId,
        payload: { sourceId },
      });
    } catch {
      /* ignore */
    }
    publishSnapshot();
    rail.scheduleIdleDim();
    watchList();
  }

  let hipdaProfileTimer = null;
  /** Status/identity scraped from /my/nodes when the current page has no account box. */
  let v2exAccountRef = null;
  async function hydrateV2exFavoriteNodes() {
    const pageUrl = location.href;
    const response = await fetch(new URL('/my/nodes', pageUrl), { credentials: 'include' });
    if (!response.ok || response.url.includes('/signin')) return;
    const doc = new DOMParser().parseFromString(await readFetchHtml(response), 'text/html');
    const nodes = Parse.parseV2exFavoriteNodes(doc, response.url);
    let accountRef = Parse.parseV2exReference?.(doc, response.url) || null;
    // /my/nodes often has favorites but no status counts; homepage rightbar does.
    if (!(accountRef?.status || []).length) {
      try {
        const home = await fetch(new URL('/', pageUrl), { credentials: 'include' });
        if (home.ok && !String(home.url || '').includes('/signin')) {
          const homeDoc = new DOMParser().parseFromString(await readFetchHtml(home), 'text/html');
          const homeRef = Parse.parseV2exReference?.(homeDoc, home.url) || null;
          if ((homeRef?.status || []).length || homeRef?.username || homeRef?.signOutUrl) {
            accountRef = { ...accountRef, ...homeRef, favoriteNodes: accountRef?.favoriteNodes || homeRef?.favoriteNodes };
          }
        }
      } catch { /* keep nodes-only */ }
    }
    if (location.href !== pageUrl) return;
    v2exFavoriteNodes = nodes;
    if (accountRef?.status?.length || accountRef?.username || accountRef?.signOutUrl) {
      v2exAccountRef = {
        status: accountRef.status || [],
        username: accountRef.username || '',
        avatarUrl: accountRef.avatarUrl || '',
        signOutUrl: accountRef.signOutUrl || '',
        signInUrl: accountRef.signInUrl || '',
        signStatus: accountRef.signStatus || '',
      };
    }
    const snap = buildSnapshotPayload();
    publishSnapshot(snap);
  }
  async function hydrateHipdaProfile() {
    const snap = buildSnapshotPayload();
    const identity = snap.identity;
    if (!identity || !(identity.profileUrl || identity.username)) return;
    const idKey = String(identity.uid || identity.username || '');
    if (identity.profileUrl && identity.profileUrl.split('#')[0] === location.href.split('#')[0]) {
      // Viewing own space: page body IS the wall.
      const wall = Parse.parseHipdaDataWall?.(document) || {};
      hipdaProfileCache = { uid: identity.uid, username: identity.username, key: idKey, wall };
      publishSnapshot(globalThis.LookonForumSnapshot?.normalize({
        ...snap, hipdaIdentity: identity, hipdaDataWall: wall, hipdaSubject: null, hipdaProfileLoaded: true,
      }) || { ...snap, hipdaProfileLoaded: true });
      return;
    }
    if (!identity.profileUrl) return;
    const response = await fetch(identity.profileUrl, { credentials: 'include' });
    if (!response.ok) return;
    const html = await readFetchHtml(response);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const wall = Parse.parseHipdaDataWall?.(doc) || {};
    const current = buildSnapshotPayload();
    const curKey = String(current.identity?.uid || current.identity?.username || '');
    if (!idKey || curKey !== idKey || location.href !== snap.pageUrl) return;
    hipdaProfileCache = { uid: identity.uid, username: identity.username, key: idKey, wall };
    // Keep subject from the live page extras; only fill own wall.
    const liveSubject = current.subject || null;
    publishSnapshot(globalThis.LookonForumSnapshot?.normalize({
      ...current,
      hipdaIdentity: {
        uid: identity.uid, username: identity.username, avatarUrl: identity.avatarUrl,
        profileUrl: identity.profileUrl, loggedIn: identity.loggedIn,
      },
      hipdaDataWall: wall,
      hipdaSubject: liveSubject ? {
        uid: liveSubject.uid, username: liveSubject.username, avatarUrl: liveSubject.avatarUrl,
        profileUrl: liveSubject.profileUrl, level: liveSubject.level, points: liveSubject.points,
        topicCount: liveSubject.topicCount, online: liveSubject.online, postsUrl: liveSubject.postsUrl,
        subpage: liveSubject.subpage,
      } : null,
      hipdaProfileLoaded: true,
    }) || { ...current, hipdaDataWall: wall, hipdaProfileLoaded: true });
  }

  function teardown() {
    if (v2exFavoriteTimer) { clearInterval(v2exFavoriteTimer); v2exFavoriteTimer = null; }
    v2exAccountRef = null;
    if (hipdaProfileTimer) { clearInterval(hipdaProfileTimer); hipdaProfileTimer = null; }
    if (mode === 'thread') flushReadingProgress();
    clearFilterDimStyles();
    floorObserver?.disconnect();
    for (const timer of floorDwellTimers.values()) clearTimeout(timer);
    floorDwellTimers.clear();
    refBackButton?.remove();
    refBackButton = null;
    threadModesBar?.remove();
    threadModesBar = null;
    modeTipEl?.remove();
    modeTipEl = null;
    clearTimeout(modeTipTimer);
    galleryButton?.remove();
    galleryButton = null;
    galleryPanel?.remove();
    galleryPanel = null;
    imageLightbox?.remove();
    imageLightbox = null;
    restoredResumeTid = '';
    document.body.classList.remove('lookon-vdir-compact');
    document.querySelectorAll('.lookon-vdir-floor-hide').forEach((el) => el.classList.remove('lookon-vdir-floor-hide'));
    document.querySelectorAll('.lookon-vdir-quote-badge').forEach((el) => el.remove());
    freezeList(false, null);
    gatePageDrawer(false);
    // Snapshot may still feed ask/sidepanel context; browse UX is the outer rail.
    if (mo) {
      mo.disconnect();
      mo = null;
    }
    if (rail) {
      rail.destroy();
      rail = null;
    }
    const host = document.getElementById(RailApi.HOST_ID);
    if (host) host.remove();
    shadow = null;
    mode = null;
    threads = [];
    xhsMetricsCache.clear();
    pagerUrls = Object.create(null);
    pageStates = Object.create(null);
    allowAutoResume = false;
  }

  function watchList() {
    if (mo) mo.disconnect();
    const root =
      document.querySelector('#postlist') ||
      document.querySelector('#Wrapper') ||
      document.querySelector('#threadlist') ||
      document.querySelector('div.searchlist') ||
      document.querySelector('#ct') ||
      document.body;
    if (!root) return;
    let timer = 0;
    mo = new MutationObserver((records) => {
      // Ignore Lookon video-card / float mounts — they used to re-enter parseNow
      // every 180ms and made rail/sidepanel 播放 buttons flicker.
      let meaningful = false;
      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        const target = rec.target;
        if (
          target?.closest?.(
            '.lookon-forum-video, .lookon-forum-video-float, #lookon-forum-vdir-host, #lookon-forum-vdir-rail',
          )
        ) {
          continue;
        }
        const nodes = [...(rec.addedNodes || []), ...(rec.removedNodes || [])];
        if (
          nodes.length &&
          nodes.every((n) => {
            if (n.nodeType !== 1) return true;
            return !!(
              n.matches?.(
                '.lookon-forum-video, .lookon-forum-video-float, #lookon-forum-video-style, #lookon-forum-video-float-style',
              ) ||
              n.closest?.(
                '.lookon-forum-video, .lookon-forum-video-float, #lookon-forum-vdir-host',
              )
            );
          })
        ) {
          continue;
        }
        meaningful = true;
        break;
      }
      if (!meaningful) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!isVdirUrl(location.href)) {
          teardown();
          return;
        }
        parseNow({ resetExtras: false });
        rail && rail.paint();
      }, 180);
    });
    mo.observe(root, { childList: true, subtree: true });
  }

  function onUrlMaybeChanged() {
    const url = location.href;
    if (url === lastUrl) return;
    const nextMode = detectMode(url);
    if (mode === 'thread' && nextMode !== 'thread') flushReadingProgress();
    lastUrl = url;
    if (isVdirUrl(url)) {
      // Mode switch (list ↔ thread) needs a fresh rail
      if (rail && mode && mode !== nextMode) {
        teardown();
      }
      mount();
    } else teardown();
  }

  window.addEventListener('pagehide', () => {
    if (mode === 'thread') flushReadingProgress();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && mode === 'thread') flushReadingProgress();
  });

  // SPA-ish / Discuz rewrite navigations
  const _push = history.pushState;
  const _replace = history.replaceState;
  history.pushState = function () {
    const r = _push.apply(this, arguments);
    queueMicrotask(onUrlMaybeChanged);
    return r;
  };
  history.replaceState = function () {
    const r = _replace.apply(this, arguments);
    queueMicrotask(onUrlMaybeChanged);
    return r;
  };
  window.addEventListener('popstate', onUrlMaybeChanged);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[PREF] || changes[SITE_PREF]) {
      chrome.storage.local.get([PREF, SITE_PREF]).then((data) => {
        prefOn = Sites.isSiteEnabled(data, siteId);
        if (prefOn) mount();
        else teardown();
      }).catch(() => {});
    }
    if (changes[Core.THRESHOLDS_KEY]) {
      thresholds = Core.normalizeThresholds(changes[Core.THRESHOLDS_KEY].newValue);
      rail && rail.paint();
    }
    if (changes[VIEW_PREF_KEY]) {
      viewPrefs = changes[VIEW_PREF_KEY].newValue || viewPrefs;
      if (mode === 'thread') bindThreadHelpers(threads.filter((t) => t.kind === 'post'));
      rail && rail.paint();
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'forum-vdir:load-more') {
      const pages = Math.max(1, Math.min(5, Number(msg.pages) || 3));
      loadMoreThreads({ pages })
        .then((r) => sendResponse(r || { ok: true }))
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }
    if (msg.type === 'forum-vdir:xhs-media') {
      // Live-DOM extract for background-tab download resolve: hidden tabs
      // throttle timers, so the MutationObserver reparse may never run;
      // parse on demand instead of relying on snapshot threads.
      try {
        parseNow();
      } catch {
        /* fall through to direct extract */
      }
      const media = Parse.extractXhsMedia?.(
        document.documentElement?.innerHTML || '',
        location.href,
        document.querySelector('video')?.src || '',
      );
      const fromThreads = (threads || []).find((t) => t.videoUrl || (t.videoUrls || []).length);
      sendResponse({
        ok: true,
        videoUrl: media?.videoUrl || fromThreads?.videoUrl || '',
        videoUrls: media?.videoUrls?.length ? media.videoUrls : fromThreads?.videoUrls || [],
        videoKeys: media?.videoKeys?.length ? media.videoKeys : fromThreads?.videoKeys || [],
        title: media?.title || fromThreads?.title || '',
      });
      return true;
    }
    if (msg.type === 'forum-vdir:get-snapshot') {
      const snap = msg.readOnly ? buildSnapshotPayload() : publishSnapshot();
      sendResponse({
        ok: true,
        payload: snap,
        count: Array.isArray(snap?.threads) ? snap.threads.length : 0,
      });
      return true;
    }
    if (msg.type === 'forum-vdir:simulate-day') {
      // Debug: lower reply baselines so newReplies lights up without waiting a day.
      let touched = 0;
      for (const t of threads) {
        if (t.kind === 'post' || t.replies == null) continue;
        const replies = Number(t.replies) || 0;
        if (replies <= 0) continue;
        const drop = Math.max(1, Math.min(20, Math.floor(replies * 0.15) || 1));
        updateThreadState(t.tid, {
          lastReplyCount: Math.max(0, replies - drop),
          read: threadState[stateKey(t.tid)]?.read || 'partial',
        }, false);
        touched += 1;
      }
      threadState = Core.pruneThreadState(threadState, 5000);
      persistThreadStateSafe(threadState);
      publishSnapshot();
      rail?.paint();
      sendResponse({ ok: true, touched });
      return true;
    }
    if (msg.type === 'forum-vdir:mark-read') {
      const tid = String(msg.tid || msg.payload?.tid || activeTid() || '').trim();
      markThreadFullyRead(tid)
        .then((r) => sendResponse(r || { ok: false }))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    if (msg.type === 'forum-vdir:toggle-later') {
      const tid = String(msg.tid || msg.payload?.tid || activeTid() || '').trim();
      if (!tid) { sendResponse({ ok: false, error: 'no_tid' }); return true; }
      const key = stateKey(tid);
      threadState[key] = Core.toggleLater(threadState[key]);
      persistThreadStateSafe(threadState);
      sendResponse({ ok: true, later: !!threadState[key].later });
      return true;
    }
    if (msg.type === 'forum-vdir:clear-resume') {
      const tid = String(msg.tid || msg.payload?.tid || activeTid() || '').trim();
      clearResumeBookmark(tid)
        .then((r) => sendResponse(r || { ok: false }))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    if (msg.type === 'forum-vdir:nav') {
      const action = String(msg.action || msg.payload?.action || '').trim();
      try {
        if (action === 'op') {
          scrollToOpFloor();
          sendResponse({ ok: true, action });
          return true;
        }
        if (action === 'list') {
          goForumList();
          sendResponse({ ok: true, action });
          return true;
        }
        sendResponse({ ok: false, error: 'bad_action' });
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
      return true;
    }
    if (msg.type === 'forum-vdir:jump') {
      const jumpMode = String(msg.mode || msg.payload?.mode || 'page');
      // Sidepanel XHS card → open matching note (cover href + token) for 导览.
      if (jumpMode === 'tid' || jumpMode === 'note') {
        const tid = String(
          msg.tid || msg.payload?.tid || msg.value || msg.payload?.value || '',
        ).trim();
        const jumpUrl = String(msg.url || msg.payload?.url || '').trim();
        if (!tid) {
          sendResponse({ ok: false, error: 'bad_tid' });
          return true;
        }
        try {
          const found = (threads || []).find((t) => String(t.tid) === tid);
          const thread = found
            ? { ...found, url: found.url || jumpUrl }
            : { tid, kind: 'topic', url: jumpUrl };
          // Sidepanel-initiated: scroll/highlight only — no floating card overlay.
          jumpToThread(thread, { pinRail: false });
          sendResponse({ ok: true, mode: jumpMode, tid });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
        return true;
      }
      const value = Math.max(1, Number(msg.value ?? msg.payload?.value) || 0);
      if (!value) {
        sendResponse({ ok: false, error: 'bad_value' });
        return true;
      }
      (async () => {
        try {
          if (!rail) {
            sendResponse({ ok: false, error: 'no_rail' });
            return;
          }
          if (jumpMode === 'floor' && mode === 'thread' && typeof rail.jumpToFloorNumber === 'function') {
            await Promise.resolve(rail.jumpToFloorNumber(value));
          } else if (typeof rail.goToPage === 'function') {
            await rail.goToPage(value);
          } else {
            await loadMoreThreads({ pages: 3, untilPage: value });
          }
          sendResponse({ ok: true, mode: jumpMode, value });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:search') {
      const srchtxt = String(msg.srchtxt ?? msg.payload?.srchtxt ?? '').trim();
      const srchuname = String(msg.srchuname ?? msg.payload?.srchuname ?? '').trim();
      const srchtype = String(msg.srchtype ?? msg.payload?.srchtype ?? '').trim();
      try {
        const r = submitForumSearch({ srchtxt, srchuname, srchtype: srchtype || undefined });
        // Ack before navigation so the message port is not killed mid-submit.
        sendResponse({ ok: !!r.ok, error: r.error, via: r.via, action: r.action, charset: r.charset });
        if (r.ok && typeof r.run === 'function') {
          setTimeout(() => {
            try {
              r.run();
            } catch {
              /* ignore */
            }
          }, 0);
        }
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
      return true;
    }
    if (msg.type === 'forum-vdir:add-friend') {
      const uid = String(msg.uid ?? msg.payload?.uid ?? '').trim();
      try {
        const r = submitAddBuddy(uid);
        sendResponse({ ok: !!r.ok, error: r.error });
        if (r.ok && typeof r.run === 'function') {
          setTimeout(() => {
            try {
              r.run();
            } catch {
              /* ignore */
            }
          }, 0);
        }
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
      return true;
    }
    if (msg.type === 'forum-vdir:daily-checkin') {
      if (!prefOn) {
        sendResponse({ ok: false, error: 'site_disabled', code: 'site_disabled' });
        return true;
      }
      runV2exDailyCheckin()
        .then((r) => sendResponse(r || { ok: false }))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    if (msg.type === 'forum-vdir:prefetch-previews') {
      const tids = Array.isArray(msg.tids || msg.payload?.tids) ? msg.tids || msg.payload.tids : [];
      const priority = String(msg.priority || msg.payload?.priority || 'viewport');
      const requestId = String(msg.requestId || msg.payload?.requestId || '');
      const r = previewScheduler.enqueue({
        tids: tids.slice(0, 4),
        priority: priority === 'focus' ? 'focus' : 'viewport',
        requestId: requestId || undefined,
      });
      sendResponse({ ok: true, ...r, sourceId });
      return true;
    }
    if (msg.type === 'forum-vdir:cancel-prefetch') {
      const requestId = String(msg.requestId || msg.payload?.requestId || '');
      const allLow = !!(msg.allLow || msg.payload?.allLow);
      const r = allLow
        ? previewScheduler.cancelLowPriority()
        : previewScheduler.cancelRequest(requestId);
      sendResponse({ ok: true, ...r });
      return true;
    }
    if (msg.type === 'forum-vdir:get-preview-perf') {
      sendResponse({
        ok: true,
        perf: { ...previewPerf, cacheSize: previewCache.size() },
        sourceId,
      });
      return true;
    }
  });

  loadPrefs().then(() => {
    lastUrl = location.href;
    if (prefOn && isVdirUrl(location.href)) mount();
  });
})();
