(() => {
  // Isolated world only. Do not touch the page until saved:enable — and never mutate
  // React/Angular chat trees (that white-screens fragile SPAs).
  const LOOKON_SAVED_BUILD = '20261213-dsh-catalog-v6';
  const bag = globalThis.LookonSavedAdapters || {};
  const adapters = () =>
    [
      bag.kimi,
      bag.chatgpt,
      bag.gemini,
      bag.deepseek,
      bag.dsh,
      bag.doubao,
      bag.yuanbao,
      bag.workbuddy,
      bag.minimax,
      bag.claude,
      bag.qwen,
      bag.perplexity,
    ].filter(Boolean);
  const adapterFor = (url = location.href) => adapters().find((a) => a.supports?.(url)) || null;
  if (!adapters().length) return;
  // Same build already live — keep running (adapters bag may still have been refreshed above).
  if (globalThis.__lookonSavedBuild === LOOKON_SAVED_BUILD && globalThis.__lookonSavedPage) return;
  // New build / first inject: shut down any prior instance so intervals do not stack.
  if (typeof globalThis.__lookonSavedShutdown === 'function') {
    try {
      globalThis.__lookonSavedShutdown();
    } catch {
      /* ignore */
    }
  }
  globalThis.__lookonSavedBuild = LOOKON_SAVED_BUILD;
  globalThis.__lookonSavedPage = true;

  let lang = 'en';
  let active = false;
  let ui = null;
  let jumpGen = 0;
  /** While a catalog jump is in flight, keep green focus on this index (ignore hover/scroll steal). */
  let jumpFocusLock = -1;
  /** Same-index re-clicks must not cancel an in-flight Doubao grow (felt like “click twice”). */
  let jumpInFlightIndex = -1;
  let jumpAudioCtx = null;
  /** In-flight multi-turn jump → scrub fill + rail loading (cleared on land/cancel). */
  let jumpProgressFrom = -1;
  let jumpProgressTo = -1;
  let jumpProgressRatio = 0;
  let jumpProgressLastUi = 0;
  /** Page scroller → right-rail follow (start at end, then track browsing). */
  let pageFollowBound = null;
  let pageFollowOnScroll = null;
  let pageFollowRaf = 0;
  // Grow-only marker list across virtualized windows (Voyager turnMerge idea).
  let timelineAccum = [];
  let timelineRoute = '';
  let outlineCache = { route: '', prompts: null, at: 0 };
  let railRows = [];
  let railActive = -1;
  let railTipIndex = -1;
  let tipHideTimer = 0;
  /** True while paintRail replaces dots — destroyed nodes fire bogus pointerleave. */
  let railPaintLock = false;
  /** Pointer is inside rail or catalog tip (survives relatedTarget=null gaps). */
  let railZoneHot = false;
  /**
   * Catalog tip stays open while reading — hover leave alone must not dismiss it.
   * Cleared on outside click / Esc / force-hide actions.
   */
  let catalogPinned = false;
  let lastPtr = { x: 0, y: 0 };
  /** Live catalog tip controller — set while tip is an open is-catalog panel. */
  let catalogCtl = null;
  /** Prevent rail↔tip-catalog scroll handlers from fighting each other. */
  let railCatalogSyncLock = false;

  function relatedInside(root, related) {
    if (!root || !related) return false;
    try {
      return root === related || root.contains(related);
    } catch {
      return false;
    }
  }

  function pointerInRailOrTip(related) {
    if (relatedInside(ui?.rail, related) || relatedInside(ui?.tip, related)) return true;
    // Crossing the rail↔tip gap often yields relatedTarget=null; probe under the cursor.
    try {
      const root = ui?.host?.shadowRoot;
      if (root && typeof root.elementFromPoint === 'function') {
        const inner = root.elementFromPoint(lastPtr.x, lastPtr.y);
        if (relatedInside(ui?.rail, inner) || relatedInside(ui?.tip, inner)) return true;
      }
      const stack = document.elementsFromPoint?.(lastPtr.x, lastPtr.y) || [];
      for (const el of stack) {
        if (relatedInside(ui?.rail, el) || relatedInside(ui?.tip, el)) return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  function cancelTipHide() {
    if (tipHideTimer) {
      clearTimeout(tipHideTimer);
      tipHideTimer = 0;
    }
  }

  function scheduleTipHide(delay = 320) {
    if (railPaintLock) return;
    // Open catalog is pinned — hover-gap leave must not close while reading the preview.
    if (catalogPinned || catalogIsOpen()) return;
    if (railZoneHot) return;
    cancelTipHide();
    tipHideTimer = setTimeout(() => {
      tipHideTimer = 0;
      // Re-check — pointer may have entered tip via the hit bridge during the delay.
      if (railPaintLock || catalogPinned || railZoneHot || pointerInRailOrTip(null)) return;
      hideTip(0);
    }, Math.max(0, delay));
  }

  function catalogIsOpen() {
    const tip = ui?.tip;
    return Boolean(
      tip && !tip.hidden && tip.classList.contains('is-catalog') && catalogCtl?.paintFocus,
    );
  }

  const labels = () => {
    if (!LookonSavedStrings) return {};
    const exact = LookonSavedStrings[lang];
    const base = String(lang || '').split(/[-_]/)[0];
    return exact || LookonSavedStrings[base] || LookonSavedStrings.en || {};
  };

  /**
   * Drop host chrome like「你说」/「Gemini 说：」so tip UI can re-label from LookOn lang pack.
   * Require a label delimiter after 说/said — bare「…说话…」must NOT be stripped
   * (that was clipping DeepSeek titles like「韩路…为车企说话，…」down to「话，…」).
   */
  function stripSpeakerChrome(text) {
    return String(text || '')
      .replace(/^\s*(你说|您说|你說|您說|You(?:\s+said|\s+say)?)\s*[:：]?\s*/i, '')
      .replace(
        /^\s*([A-Za-z][\w.+-]{0,24}|[\u4e00-\u9fff]{1,12})\s*(说|說|says?|said)\s*[:：]\s*/i,
        '',
      )
      .replace(
        /^\s*([A-Za-z][\w.+-]{0,24}|[\u4e00-\u9fff]{1,12})\s*(说|說|says?|said)\s+(?=["“‘'A-Za-z\u4e00-\u9fff])/i,
        '',
      )
      .trim();
  }

  function agentDisplayName() {
    const id = String(adapterFor()?.id || '').trim();
    const map = {
      chatgpt: 'ChatGPT',
      gemini: 'Gemini',
      kimi: 'Kimi',
      deepseek: 'DeepSeek',
      dsh: 'DeepSeek Harness',
      doubao: 'Doubao',
      yuanbao: 'Yuanbao',
      workbuddy: 'WorkBuddy',
      minimax: 'MiniMax',
      claude: 'Claude',
      qwen: 'Qwen',
      perplexity: 'Perplexity',
    };
    if (map[id]) return map[id];
    return id ? id.charAt(0).toUpperCase() + id.slice(1) : 'AI';
  }

  function agentFamilyId(raw = adapterFor()?.id) {
    const id = String(raw || '').trim();
    if (id === 'codex' || id === 'chatgpt') return 'chatgpt';
    if (id === 'doubao_agent') return 'doubao';
    return id;
  }

  /** Remember this product so the session library shows its icon (lazy rail). */
  function markCurrentAgentVisited() {
    const family = agentFamilyId();
    if (!family) return;
    runtimeSend({ type: 'saved:markAgentVisited', family }).catch(() => {});
  }

  function ensureUi() {
    if (ui?.host?.isConnected) return ui;
    // SPA/React often replaces body nodes — host disconnects without tearDown.
    // Remember open catalog so a remount can restore rail + preview (not blank both).
    const reopenIdx =
      (catalogPinned || railTipIndex >= 0) && railRows.length
        ? Math.max(0, Math.min(railRows.length - 1, railTipIndex))
        : -1;
    const keepRows = railRows.slice();
    const keepActive = railActive;
    // Drop stale drag wiring or the new fab mounts with fabDragWired=true and no listeners.
    try {
      if (typeof fabDragUnwire === 'function') fabDragUnwire();
    } catch {
      /* ignore */
    }
    fabDragWired = false;
    fabDragWiredEl = null;
    fabDragState = null;
    if (ui?.dismissCatalog) {
      try {
        document.removeEventListener('pointerdown', ui.dismissCatalog, true);
      } catch {
        /* ignore */
      }
    }
    if (ui?.host) {
      try {
        ui.host.remove();
      } catch {
        /* ignore */
      }
    }
    ui = null;
    catalogCtl = null;
    if (!document.body) return null;
    // Homepage / non-chat: never mount hosts (SPA blank-screen risk).
    if (!adapterFor()) return null;
    // Tear orphan hosts (inject race / prior instance) so Kimi never stacks two rails.
    try {
      document.querySelectorAll('.lookon-saved-host').forEach((n) => {
        n.remove();
      });
    } catch {
      /* ignore */
    }
    // Tiny anchor only — never a full-viewport host (that white-screened Kimi).
    // Never set color-scheme here: forcing light/normal on a body child breaks ChatGPT
    // dark mode (settings show Dark selected, page stays light, text washes out).
    const host = document.createElement('div');
    // Default light until lookon_appearance resolves (matches sidepanel default).
    host.className = 'lookon-saved-host is-fab-light';
    host.dataset.lookonSaved = 'true';
    // Max z-index: coexist with Voyager (and similar) overlays that also float at ~2^31-1.
    host.setAttribute(
      'style',
      'position:fixed;inset:0;width:auto;height:auto;z-index:2147483647;pointer-events:none;background:transparent;border:0;margin:0;padding:0;',
    );
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host {
        font: 13px/1.4 system-ui, -apple-system, sans-serif; color: #1c3224;
        /* One accent green for tip chrome (scrub / acts / row / toast). */
        --lo-g: #34c759;
        --lo-g-strong: #30d158;
        --lo-g-ink: #248a3d;
        --lo-g-soft: rgba(52,199,89,.16);
        --lo-g-mid: rgba(52,199,89,.28);
        --lo-g-fill: rgba(52,199,89,.55);
      }
      :host(.is-dark) {
        /* Same family as light — slightly brighter for dark surfaces, one ink tint. */
        --lo-g: #30d158;
        --lo-g-strong: #3dde67;
        --lo-g-ink: #8de4a8;
        --lo-g-soft: rgba(48,209,88,.14);
        --lo-g-mid: rgba(48,209,88,.26);
        --lo-g-fill: rgba(48,209,88,.48);
      }
      * { box-sizing: border-box; }
      .fab, .fab-wrap, .fab-menu, .panel, .toast, .load, .rail, .tip,
      .tip-detail, .tip-side, .tip-head, .tip-catalog, .tip-row, .tip-acts, .tip-acts button, .tip-ask,
      .tip-scrub, .tip-scrub-filters {
        pointer-events: auto;
      }
      .shell {
        position: fixed; right: 4px; bottom: 88px;
        display: flex; flex-direction: column; align-items: flex-end; gap: 10px;
        pointer-events: none;
      }
      .shell .panel, .shell .load { pointer-events: auto; }
      .fab-wrap {
        position: fixed; width: 40px; height: 40px; z-index: 2147483647; pointer-events: auto;
      }
      .fab-wrap.is-left .fab-menu { right: auto; left: 0; transform-origin: bottom left; }
      .fab-wrap.is-left .fab-float-ask { right: auto; left: 0; }
      /*
       * Edge adsorb: Apple/Material soft light — diffuse ambient bloom + thin specular,
       * no hard bar. Strength via --edge-op / --edge-h / --edge-blur (JS proximity).
       */
      .edge-guide {
        position: fixed; top: 0; width: var(--edge-w, 22px); height: var(--edge-h, 52px);
        pointer-events: none; z-index: 2147483646;
        opacity: 0; visibility: hidden;
        border-radius: 999px;
        /* Specular core (Material tonal) */
        background:
          radial-gradient(
            120% 80% at var(--edge-hot, 0%) 50%,
            rgba(187, 247, 208, 0.95) 0%,
            rgba(74, 222, 128, 0.55) 28%,
            rgba(34, 197, 94, 0.18) 58%,
            transparent 78%
          );
        filter: blur(var(--edge-blur, 7px));
        /* Apple-like spring settle; Material emphasized decelerate feel */
        transition:
          opacity .22s cubic-bezier(.22, 1, .36, 1),
          top .18s cubic-bezier(.22, 1, .36, 1),
          width .22s cubic-bezier(.22, 1, .36, 1),
          height .22s cubic-bezier(.22, 1, .36, 1),
          filter .22s cubic-bezier(.22, 1, .36, 1);
        will-change: opacity, top, filter;
      }
      .edge-guide.is-on { opacity: var(--edge-op, 0.4); visibility: visible; }
      .edge-guide.is-left {
        left: -2px; right: auto; --edge-hot: 0%;
        mask-image: linear-gradient(90deg, #000 0%, #000 18%, transparent 92%);
        -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 18%, transparent 92%);
      }
      .edge-guide.is-right {
        right: -2px; left: auto; --edge-hot: 100%;
        mask-image: linear-gradient(270deg, #000 0%, #000 18%, transparent 92%);
        -webkit-mask-image: linear-gradient(270deg, #000 0%, #000 18%, transparent 92%);
      }
      @media (prefers-reduced-motion: reduce) {
        .edge-guide { transition: opacity .12s linear; }
        .fab { transition: none !important; }
      }
      .fab {
        display: inline-flex; align-items: center; justify-content: center;
        width: 40px; height: 40px; padding: 0;
        border-radius: 999px; border: 0; cursor: grab;
        background: transparent; overflow: visible;
        filter: drop-shadow(0 2px 4px rgba(15,40,25,.28));
        touch-action: none; user-select: none;
        transform: translate3d(var(--attract-x, 0px), 0, 0) scale(var(--attract-s, 1));
        transition:
          transform .2s cubic-bezier(.22, 1, .36, 1),
          filter .2s cubic-bezier(.22, 1, .36, 1);
      }
      .fab:active, .fab.is-drag { cursor: grabbing; }
      .fab.is-attract {
        filter:
          drop-shadow(0 2px 4px rgba(15,40,25,.28))
          drop-shadow(0 0 calc(4px + 10px * var(--attract-g, 0)) rgba(34, 197, 94, calc(0.15 + 0.35 * var(--attract-g, 0))));
      }
      .fab svg { width: 40px; height: 40px; display: block; pointer-events: none; }
      .fab:focus-visible { outline: 3px solid #9ad0ad; outline-offset: 2px; }
      .fab[disabled] { opacity: .65; }
      /* Green-gray hover menu — mirrors sidepanel --bg/--ink/--shadow, not flat iOS gray. */
      .fab-menu {
        display: none; position: absolute; bottom: 48px; right: 0;
        flex-direction: column; gap: 2px; padding: 6px; min-width: 168px;
        border-radius: 16px;
        background: rgba(24,29,24,.92); color: #edf2ed; border: 0;
        box-shadow: 0 18px 48px rgba(0,0,0,.45), 0 2px 8px rgba(0,0,0,.2);
        backdrop-filter: blur(22px) saturate(1.35);
        -webkit-backdrop-filter: blur(22px) saturate(1.35);
        z-index: 4;
      }
      .fab-menu.is-on { display: flex; }
      .fab-menu.is-on { animation: lookon-menu-in .22s cubic-bezier(.22,1,.36,1); transform-origin: bottom right; }
      .fab-wrap.is-left .fab-menu.is-on { transform-origin: bottom left; }
      .fab-menu.is-on > * {
        animation: lookon-command-in .24s both cubic-bezier(.22,1,.36,1);
        animation-delay: calc(var(--fab-i, 0) * 20ms);
      }
      @keyframes lookon-menu-in { from { opacity: 0; transform: translateY(6px) scale(.96); } to { opacity: 1; transform: none; } }
      @keyframes lookon-command-in { from { opacity: 0; transform: translateX(6px); } to { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) { .fab-menu.is-on, .fab-menu.is-on > * { animation: none; } }
      .fab-menu button {
        appearance: none; border: 0; border-radius: 10px; padding: 10px 12px; cursor: pointer;
        background: transparent; color: #edf2ed;
        font: 510 13px/1.25 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", system-ui, sans-serif;
        text-align: center; white-space: nowrap;
        transition: background .16s ease, color .16s ease, transform .1s ease;
      }
      .fab-menu button:hover { background: rgba(97,200,142,.16); color: #fff; }
      .fab-menu button:active { transform: scale(.985); }
      .fab-menu button:focus-visible { outline: 2px solid rgba(97,200,142,.7); outline-offset: 1px; }
      .fab-menu button.is-import { font-weight: 560; }
      .fab-menu button.is-catalog-command { font-weight: 560; text-align: center; }
      .fab-menu button.is-catalog-command::after {
        content: 'AI'; display: inline; vertical-align: super; margin-left: 2px;
        color: rgba(237,242,237,.5); font-size: 9px; font-weight: 620;
        letter-spacing: .02em; line-height: 0;
      }
      .fab-menu button.is-muted { font-weight: 520; }
      .fab-menu button.is-plus {
        text-align: center; font-size: 12px; font-weight: 560; line-height: 1.2; padding: 9px 12px;
        margin-top: 2px; color: rgba(237,242,237,.72); background: rgba(255,255,255,.06);
      }
      .fab-menu button.is-plus:hover { color: #fff; background: rgba(97,200,142,.18); }
      .menu-hide {
        display: flex; gap: 2px; margin-top: 2px; padding: 4px;
        border-radius: 12px; background: rgba(0,0,0,.22);
      }
      .menu-hide button.is-icon {
        flex: 1; display: flex; align-items: center; justify-content: center;
        position: relative; padding: 9px 4px; border-radius: 9px;
        background: transparent; color: rgba(237,242,237,.7); overflow: visible;
      }
      .menu-hide button.is-icon:hover { background: rgba(97,200,142,.16); color: #fff; }
      .menu-hide button.is-icon svg { display: block; overflow: visible; }
      .menu-hide button.is-icon[data-tip]::after {
        content: attr(data-tip); position: absolute; bottom: calc(100% + 6px); left: 50%;
        transform: translateX(-50%); padding: 5px 8px; border-radius: 8px; white-space: nowrap;
        pointer-events: none; background: #173b27; color: #f9fafb;
        font: 520 11px/1.2 -apple-system, system-ui, sans-serif;
        box-shadow: 0 6px 18px rgba(12,37,26,.28); opacity: 0; transition: opacity .14s ease; z-index: 5;
      }
      .menu-hide button.is-icon[data-tip]:hover::after,
      .menu-hide button.is-icon[data-tip]:focus-visible::after { opacity: 1; }
      /* FAB menu follows lookon_appearance (default light). Soft green-gray panel + pill rows. */
      :host(.is-fab-light) .fab-menu {
        background: rgba(247,249,247,.94); color: #172019; border: 0;
        box-shadow: 0 18px 48px rgba(22,65,42,.16), 0 2px 8px rgba(22,65,42,.06);
      }
      :host(.is-fab-light) .fab-menu button { background: transparent; color: #172019; }
      :host(.is-fab-light) .fab-menu button:hover { background: rgba(22,163,74,.1); color: #14532d; }
      :host(.is-fab-light) .fab-menu button:focus-visible { outline-color: #22c55e; }
      :host(.is-fab-light) .fab-menu button.is-import { background: transparent; }
      :host(.is-fab-light) .fab-menu button.is-import:hover { background: rgba(22,163,74,.1); }
      :host(.is-fab-light) .fab-menu button.is-catalog-command { background: transparent; }
      :host(.is-fab-light) .fab-menu button.is-catalog-command::after { color: #8c958d; }
      :host(.is-fab-light) .fab-menu button.is-plus { color: #667067; background: rgba(238,241,236,.9); }
      :host(.is-fab-light) .fab-menu button.is-plus:hover { color: #15803d; background: rgba(22,163,74,.12); }
      :host(.is-fab-light) .menu-hide { background: rgba(23,65,40,.05); }
      :host(.is-fab-light) .menu-hide button.is-icon { background: transparent; color: #667067; }
      :host(.is-fab-light) .menu-hide button.is-icon:hover { background: rgba(22,163,74,.12); color: #15803d; }
      :host(.is-fab-light) .menu-hide button.is-icon[data-tip]::after { background: #173b27; color: #f9fafb; }
      :host(.is-fab-light) .fab-prompts { background: rgba(23,65,40,.05); }
      :host(.is-fab-light) .fab-prompts-empty { color: #667067; }
      :host(.is-fab-light) .fab-float-ask {
        background: rgba(247,249,247,.96); color: #172019; border: 0;
        box-shadow: 0 18px 48px rgba(22,65,42,.14);
        backdrop-filter: blur(20px) saturate(1.35);
        -webkit-backdrop-filter: blur(20px) saturate(1.35);
      }
      :host(.is-fab-light) .fab-float-quote { color: #667067; border-left-color: #16a34a; }
      :host(.is-fab-light) .fab-float-input {
        background: rgba(238,241,236,.95); color: #172019; border: 0;
      }
      :host(.is-fab-light) .fab-float-input::placeholder { color: #8c958d; }
      :host(.is-fab-light) .fab-float-send { background: #16a34a; color: #fff; }
      :host(.is-fab-light) .fab-float-send:hover { background: #15803d; }
      .fab-prompts {
        display: flex; flex-direction: column; gap: 2px; margin: 2px 0; padding: 4px;
        border-radius: 12px; background: rgba(0,0,0,.28);
      }
      .fab-prompts[hidden] { display: none !important; }
      .fab-prompts button { font-weight: 500; padding: 9px 12px; border-radius: 8px; }
      .fab-prompts-empty { padding: 6px 8px; color: rgba(237,242,237,.55); font-size: 11px; }
      .fab-float-ask {
        display: none; position: absolute; bottom: 48px; right: 0; width: min(280px, 72vw);
        flex-direction: column; gap: 8px; padding: 10px; border-radius: 16px;
        background: rgba(24,29,24,.94); color: #edf2ed;
        border: 0;
        box-shadow: 0 18px 48px rgba(0,0,0,.42);
        backdrop-filter: blur(20px) saturate(1.35);
        -webkit-backdrop-filter: blur(20px) saturate(1.35);
        z-index: 5;
      }
      .fab-float-ask.is-on { display: flex; }
      .fab-float-quote {
        font-size: 11px; line-height: 1.35; color: rgba(237,242,237,.55); border-left: 2px solid #61c88e;
        padding: 2px 0 2px 8px; max-height: 2.7em; overflow: hidden;
      }
      .fab-float-row { display: flex; gap: 6px; align-items: center; }
      .fab-float-input {
        flex: 1; min-width: 0; appearance: none; border: 0; border-radius: 10px; padding: 8px 10px;
        background: rgba(255,255,255,.08); color: #edf2ed; font: 12px/1.3 system-ui, sans-serif;
      }
      .fab-float-input::placeholder { color: rgba(237,242,237,.4); }
      .fab-float-send {
        appearance: none; border: 0; border-radius: 10px; padding: 8px 10px; cursor: pointer;
        background: #3d9b68; color: #fff; font: 560 12px system-ui, sans-serif; white-space: nowrap;
        transition: background .18s ease, transform .12s ease;
      }
      .fab-float-send:hover { background: #4aad76; }
      .fab-float-send:active { transform: scale(.98); }
      /* Workbuddy-style side pills — high contrast on ChatGPT dark canvas. */
      .rail {
        position: fixed; top: 50%; right: 4px; transform: translateY(-50%);
        display: flex; flex-direction: column; align-items: flex-end; gap: 0;
        max-height: min(72vh, 560px); overflow-y: auto; overflow-x: visible;
        padding: 12px 2px 12px 18px; scrollbar-width: none;
        z-index: 3;
      }
      /* DSH ships its own green turn navigator on the page edge — nudge Lookon left. */
      :host([data-host="dsh"][data-native-rail="1"]) .rail {
        right: 34px;
      }
      :host([data-host="dsh"][data-native-rail="1"]) .tip.is-catalog {
        right: 102px;
      }
      :host([data-rail-pos="top"]) .rail {
        top: max(72px, 10vh); bottom: auto; transform: none;
        max-height: min(58vh, 480px);
      }
      :host([data-rail-pos="bottom"]) .rail {
        top: auto; bottom: max(72px, 10vh); transform: none;
        max-height: min(58vh, 480px);
      }
      .rail::-webkit-scrollbar { display: none; }
      .rail[hidden] { display: none !important; }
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
      /* Always-on green ticks — scannable at rest; active lengthens for focus. */
      .rail-dot i {
        display: block; width: 14px; height: 5px; border-radius: 999px;
        background: rgba(74,222,128,.68);
        transform-origin: center right;
        box-shadow: none;
        transition:
          width .28s cubic-bezier(.32,.72,0,1),
          height .28s cubic-bezier(.32,.72,0,1),
          background .2s ease,
          opacity .2s ease;
      }
      .rail:hover .rail-dot i {
        background: rgba(74,222,128,.82);
      }
      /* ±2 short cylinder — same height as tick, only longer */
      .rail-dot.is-near2 i {
        width: 16px; height: 5px;
        background: rgba(74,222,128,.78);
        animation: lookon-rail-breathe 1.2s ease-in-out infinite;
        animation-delay: .14s;
      }
      /* ±1 short thick cylinder */
      .rail-dot.is-near i {
        width: 18px; height: 5px;
        background: rgba(74,222,128,.9);
        animation: lookon-rail-breathe 1.2s ease-in-out infinite;
      }
      .rail-dot:hover i, .rail-dot.is-peek i {
        width: 20px; height: 5px;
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
        background: rgba(22,163,74,.72);
      }
      :host(:not(.is-dark)) .rail:hover .rail-dot i {
        background: rgba(22,163,74,.86);
      }
      :host(:not(.is-dark)) .rail-dot.is-near2 i {
        background: rgba(22,163,74,.8);
      }
      :host(:not(.is-dark)) .rail-dot.is-near i {
        background: rgba(22,163,74,.92);
      }
      :host(:not(.is-dark)) .rail-dot:hover i,
      :host(:not(.is-dark)) .rail-dot.is-peek i {
        background: #16a34a;
      }
      :host(:not(.is-dark)) .rail-dot.is-on i {
        background: #15803d;
      }
      :host(:not(.is-dark)) .rail-dot.is-on:hover i,
      :host(:not(.is-dark)) .rail-dot.is-on.is-peek i {
        background: #16a34a;
      }
      :host(:not(.is-dark)) .rail-dot.is-sel:not(.is-on) i {
        background: #4ade80;
      }
      /* Pref bar mode: vertical cylinders, constant width — still green at rest */
      .rail.is-mark-bar .rail-dot i {
        width: 4px; height: 12px; border-radius: 999px;
        animation: none;
        background: rgba(74,222,128,.68);
      }
      :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot i {
        background: rgba(22,163,74,.72);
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
        background: #15803d;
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
      .rail-dot:focus-visible { outline: none; }
      .rail-dot:focus-visible i {
        box-shadow: 0 0 0 3px rgba(74,222,128,.4);
      }
      /* Browse / pre-switch floating label — iOS glass card. */
      .tip {
        position: fixed; right: 30px; top: 50%;
        transform: translateY(-50%) translateX(6px);
        max-width: min(280px, 48vw);
        padding: 12px 14px; border-radius: 18px;
        background: rgba(255,255,255,.96); color: #1c1c1e;
        border: 0.5px solid rgba(60,60,67,.12);
        box-shadow:
          0 18px 48px rgba(28, 28, 30, .12),
          0 1.5px 0 rgba(255,255,255,.8) inset;
        opacity: 0; pointer-events: none;
        transition: opacity .22s ease, transform .28s cubic-bezier(.22,1,.36,1);
        /* Low saturate — host page greens/darks used to tint the glass. */
        backdrop-filter: blur(18px) saturate(110%);
        -webkit-backdrop-filter: blur(18px) saturate(110%);
      }
      .tip.is-on {
        opacity: 1; transform: translateY(-50%) translateX(0);
        pointer-events: auto;
      }
      /* Hit bridge toward the rail so the pointer can reach tip actions. */
      .tip.is-on::after {
        content: ''; position: absolute; left: 100%; top: -24px; bottom: -24px;
        width: 48px;
      }
      .tip.is-catalog.is-on::after {
        width: 72px;
      }
      /* Catalog: never inherit browse-tip translateY(-50%) or its transform transition. */
      .tip.is-catalog,
      .tip.is-catalog.is-on {
        transform: none;
        transition: opacity .18s ease;
      }
      /* Rail hit bridge toward tip — covers the gap that yields relatedTarget=null. */
      .rail::before {
        content: ''; position: absolute; right: 100%; top: 0; bottom: 0;
        width: 28px;
      }
      .tip-kicker {
        margin: 0 0 4px; font: 600 10px/1.2 system-ui, sans-serif;
        letter-spacing: .04em; text-transform: uppercase; color: #6f8576;
      }
      .tip-q {
        margin: 0; font: 600 13px/1.35 system-ui, sans-serif; color: #1c3224;
        display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
        text-align: right;
      }
      .tip-hint {
        margin: 8px 0 0; font: 11px/1.3 system-ui, sans-serif; color: #6f8576; text-align: right;
      }
      .tip-acts {
        display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px;
      }
      /* Left answer pane: solid footer under the scroll body — never overlays prose. */
      .tip-detail > .tip-acts {
        justify-content: flex-start;
        flex: 0 0 auto;
        position: static;
        z-index: 1;
        margin: 0;
        padding: 8px calc(var(--cat-pad, 14px) + 2px) 8px;
        border-top: 0.5px solid rgba(60,60,67,.1);
        background: rgba(248,250,249,.97);
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
        box-shadow: none;
      }
      .tip-acts button {
        min-height: 30px; padding: 5px 12px; border-radius: 980px; cursor: pointer;
        border: 0; background: rgba(120,120,128,.12); color: #1c1c1e;
        font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
        letter-spacing: -.01em;
        transition: background .18s ease, color .18s ease, transform .14s cubic-bezier(.22,1,.36,1),
          box-shadow .18s ease;
      }
      .tip-acts button:hover { background: rgba(120,120,128,.2); }
      .tip-acts button:active { transform: scale(.96); }
      .tip-acts button.primary {
        background: var(--lo-g); color: #fff;
        box-shadow: 0 4px 12px var(--lo-g-mid);
      }
      .tip-acts button.primary:hover { background: var(--lo-g-strong); }
      .tip-acts button:disabled { opacity: .55; cursor: wait; }
      /* Catalog: left AI reply + right question directory.
       * Fixed height + pinned top (no translateY(-50%)): hovering rows only swaps
       * scrollable panes — the outer box must not resize or the panel bounces.
       * right:72px keeps a clear gap from the page-edge green rail (no overlap with cursor). */
      .tip.is-catalog {
        right: 72px;
        top: max(72px, calc((100vh - min(78vh, 640px)) / 2));
        width: min(760px, 88vw); max-width: min(760px, 88vw);
        height: min(78vh, 640px);
        max-height: min(78vh, 640px);
        min-height: min(78vh, 640px);
        padding: 0;
        display: flex; flex-direction: column; align-items: stretch; gap: 8px;
        overflow: visible;
        transform: none;
        background: transparent;
        border: 0;
        box-shadow: none;
        backdrop-filter: none;
      }
      :host([data-rail-pos="top"]) .tip.is-catalog {
        top: max(72px, 10vh); bottom: auto;
        height: min(70vh, 560px);
        max-height: min(70vh, 560px);
        min-height: min(70vh, 560px);
      }
      :host([data-rail-pos="bottom"]) .tip.is-catalog {
        top: auto; bottom: max(56px, 10vh);
        height: min(70vh, 560px);
        max-height: min(70vh, 560px);
        min-height: min(70vh, 560px);
      }
      /* Timeline sits IN tip flow — never overlays tip-body content. */
      .tip-scrub {
        position: relative; flex: 0 0 auto;
        left: auto; right: auto; top: auto;
        min-height: 0; height: auto;
        /* Top pad keeps .tip-scrub-tip inside the card (never clips out). */
        padding: 26px 12px 7px;
        display: flex; flex-direction: column; align-items: stretch; gap: 4px;
        border-radius: 16px;
        background: rgba(255,255,255,.97); color: #1c1c1e;
        border: 0.5px solid rgba(60,60,67,.1);
        box-shadow:
          0 8px 28px rgba(0, 0, 0, .08),
          0 1px 0 rgba(255,255,255,.9) inset;
        backdrop-filter: blur(16px) saturate(110%);
        -webkit-backdrop-filter: blur(16px) saturate(110%);
        pointer-events: auto;
        z-index: 3;
        overflow: visible;
      }
      .tip-scrub.is-find-open {
        top: auto;
        gap: 6px;
        padding-bottom: 8px;
      }
      .tip-scrub-head {
        display: flex; align-items: center; gap: 8px; min-width: 0;
      }
      .tip-scrub-preview {
        flex: 1 1 auto; min-width: 0; min-height: 15px;
        font: 590 12px/1.3 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
        letter-spacing: -.01em;
        color: #3a3a3c; white-space: nowrap;
        overflow: hidden; text-overflow: ellipsis;
        transition: opacity .2s ease;
      }
      .tip-scrub-find {
        flex: 0 0 auto; height: 28px; padding: 0 12px; border-radius: 980px;
        border: 0; background: #f2f2f7; color: #1c1c1e;
        font: 600 12px/1 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        letter-spacing: -.01em; cursor: pointer;
        white-space: nowrap;
      }
      .tip-scrub-find:hover { background: #e8e8ed; }
      .tip-scrub-find.is-on {
        background: var(--lo-g-soft); color: var(--lo-g-ink);
      }
      .tip-scrub-filters {
        display: none; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap;
      }
      .tip-scrub.is-find-open .tip-scrub-filters { display: flex; }
      .tip-scrub-filters-dates {
        display: flex; gap: 6px; flex: 0 0 auto;
      }
      .tip-scrub-filters-dates select {
        appearance: none; -webkit-appearance: none;
        width: auto; min-width: 4.6em; height: 28px;
        border: 0; background: #f2f2f7 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='%238E8E93' d='M1 1l4 4 4-4'/%3E%3C/svg%3E") no-repeat right 8px center;
        color: #1c1c1e; border-radius: 8px; padding: 0 22px 0 10px;
        font: 590 12px/1 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        letter-spacing: -.01em; cursor: pointer;
      }
      .tip-scrub-filters .tip-scrub-seg {
        flex: 0 0 auto; border-radius: 9px;
      }
      .tip-scrub-filters .tip-scrub-seg button {
        flex: 0 0 auto; padding: 5px 10px; white-space: nowrap;
      }
      .tip-scrub-filters-search {
        flex: 1 1 200px; min-width: 140px; height: 34px;
        border: 0; border-radius: 980px; padding: 0 14px;
        background: #f2f2f7; color: #1c1c1e;
        font: 400 15px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
        letter-spacing: -.02em;
      }
      .tip-scrub-filters-search::placeholder { color: #c7c7cc; }
      .tip-scrub-filters-search:focus {
        outline: none; background: #fff;
        box-shadow: 0 0 0 3px var(--lo-g-mid);
      }
      .tip-scrub-axis {
        position: relative; flex: 1 1 auto; min-width: 0; min-height: 0;
        display: flex; flex-direction: column; gap: 2px;
        padding: 0;
        overflow: visible;
      }
      .tip-scrub-track {
        /* margin (not padding): abspos thumb ignores padding; inset keeps it inside
         * the scrub card — border-radius + backdrop-filter otherwise clip the edge. */
        position: relative; flex: 0 0 auto;
        width: calc(100% - 20px); height: 16px;
        margin: 0 10px;
        border-radius: 999px; cursor: pointer;
        background:
          linear-gradient(90deg, var(--lo-g-soft), rgba(52,199,89,.04) 42%, var(--lo-g-soft)),
          #f2f2f7;
        box-shadow: inset 0 0 0 0.5px rgba(0,0,0,.06);
        touch-action: none;
        overflow: visible;
      }
      .tip-scrub-track:hover {
        box-shadow: inset 0 0 0 0.5px rgba(0,0,0,.1);
      }
      /* Jump progress — fills along the horizontal timeline toward the target turn. */
      .tip-scrub-fill {
        position: absolute; top: 0; bottom: 0; left: 0; width: 0;
        border-radius: inherit;
        background: linear-gradient(90deg, var(--lo-g-soft), var(--lo-g-fill));
        pointer-events: none;
        transition: left .22s cubic-bezier(.22,1,.36,1), width .22s cubic-bezier(.22,1,.36,1);
        z-index: 0;
        overflow: hidden;
      }
      .tip-scrub.is-jumping .tip-scrub-fill {
        background: linear-gradient(90deg, var(--lo-g-mid), var(--lo-g-fill));
        box-shadow: 0 0 12px var(--lo-g-mid);
      }
      .tip-scrub.is-jumping .tip-scrub-thumb {
        box-shadow: 0 0 0 3px var(--lo-g-mid), 0 2px 8px var(--lo-g-mid);
        animation: lookon-scrub-pulse 1s ease-in-out infinite;
      }
      .tip-scrub.is-jumping .tip-scrub-preview {
        color: var(--lo-g-ink);
      }
      .tip-scrub.is-jumping {
        /* Hands-off: ignore scrub/catalog pointer while 过目 pages history. */
        cursor: wait;
      }
      .tip-scrub.is-jumping .tip-scrub-track,
      .tip-scrub.is-jumping .tip-scrub-find,
      .tip-scrub.is-jumping .tip-scrub-filters,
      .tip-scrub.is-jumping .tip-scrub-filters-search,
      .tip-scrub.is-jumping .tip-scrub-filters-acts {
        pointer-events: none;
        opacity: .55;
      }
      .tip-jump-banner {
        display: none;
        flex-direction: column; align-items: stretch; gap: 7px;
        margin: 0 0 8px; padding: 10px 12px;
        border-radius: 14px;
        background: rgba(255,255,255,.92);
        border: 1px solid rgba(60,60,67,.12);
        box-shadow: 0 1px 0 rgba(255,255,255,.8) inset, 0 6px 18px rgba(28,28,30,.06);
        color: #1c1c1e;
        font: 590 12.5px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
        letter-spacing: -.015em;
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
      }
      .tip-scrub.is-jumping .tip-jump-banner { display: flex; }
      .tip-jump-banner-row {
        display: flex; align-items: center; gap: 8px; min-width: 0;
      }
      .tip-jump-banner .lookon-dots i { background: var(--lo-g); }
      .tip-jump-banner-text { flex: 1; min-width: 0; color: #3a3a3c; font-weight: 510; }
      .tip-jump-banner-pct {
        flex: none;
        font: 700 11px/1 system-ui, sans-serif;
        font-variant-numeric: tabular-nums;
        color: #1d1d1f;
        background: rgba(120,120,128,.12);
        border-radius: 999px;
        padding: 4px 8px;
        letter-spacing: 0;
      }
      .tip-jump-banner-pct:empty { display: none; }
      .tip-jump-banner-bar {
        display: block; height: 2.5px; border-radius: 999px;
        background: rgba(120,120,128,.14); overflow: hidden;
      }
      .tip-jump-banner-bar > i {
        display: block; height: 100%; width: 0%;
        border-radius: inherit;
        background: var(--lo-g);
        transition: width .2s cubic-bezier(.22,1,.36,1);
      }
      @keyframes lookon-scrub-pulse {
        0%, 100% { transform: translate(-50%, -50%) scale(1); }
        50% { transform: translate(-50%, -50%) scale(1.12); }
      }
      .tip-scrub-marks {
        position: absolute; inset: 0; pointer-events: none; z-index: 1;
      }
      /* Sparse day ticks only — no dense waveform. */
      .tip-scrub-marks i {
        position: absolute; top: 50%; left: 0;
        display: block; width: 1.5px; height: 7px; border-radius: 999px;
        background: var(--lo-g-mid);
        transform: translate(-50%, -50%);
        opacity: 0;
        transition: opacity .28s ease;
      }
      .tip-scrub.is-ready .tip-scrub-marks i { opacity: 1; }
      .tip-scrub-marks i.is-edge {
        height: 10px; width: 2px; background: var(--lo-g-fill);
      }
      .tip-scrub-scale {
        /* Match track inset so day labels line up with thumb %. */
        position: relative; height: 12px; pointer-events: none;
        width: calc(100% - 20px); margin: 0 10px;
      }
      .tip-scrub-scale span {
        position: absolute; top: 0; transform: translateX(-50%);
        font: 600 9px/1.2 system-ui, sans-serif;
        color: #6f8576; white-space: nowrap;
        font-variant-numeric: tabular-nums;
        opacity: 0; transition: opacity .28s ease;
      }
      .tip-scrub.is-ready .tip-scrub-scale span { opacity: 1; }
      /* Hover tip sits just above the track (child of track) — stays inside scrub card. */
      .tip-scrub-tip {
        position: absolute; left: 0; bottom: calc(100% + 4px); top: auto;
        transform: translateX(-50%);
        max-width: min(240px, 60vw);
        padding: 3px 8px; border-radius: 8px;
        background: rgba(28,28,30,.92); color: #fff;
        font: 600 11px/1.2 -apple-system, system-ui, sans-serif;
        letter-spacing: -.01em;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        pointer-events: none;
        opacity: 0;
        transition: opacity .16s ease, left .18s cubic-bezier(.22,1,.36,1);
        box-shadow: 0 6px 18px rgba(0,0,0,.22);
        z-index: 5;
      }
      .tip-scrub-tip.is-on { opacity: 1; }
      .tip-scrub-thumb {
        position: absolute; top: 50%; left: 0;
        width: 16px; height: 16px; margin: 0; padding: 0;
        border: 2.5px solid #fff; border-radius: 999px;
        background: var(--lo-g);
        box-shadow: 0 2px 8px var(--lo-g-mid);
        transform: translate(-50%, -50%);
        pointer-events: none;
        transition: left .18s cubic-bezier(.22,1,.36,1);
        z-index: 2;
      }
      .tip-scrub.is-scrubbing .tip-scrub-thumb,
      .tip-scrub.is-scrubbing .tip-scrub-tip { transition: none; }
      .tip-scrub.is-scrubbing .tip-scrub-fill { transition: none; }
      .tip-scrub.is-landed .tip-scrub-thumb {
        animation: lookon-scrub-land .45s cubic-bezier(.22,1,.36,1);
      }
      @keyframes lookon-scrub-land {
        0% { transform: translate(-50%, -50%) scale(1); }
        40% { transform: translate(-50%, -50%) scale(1.14); }
        100% { transform: translate(-50%, -50%) scale(1); }
      }
      .tip-scrub-seg {
        display: flex; gap: 2px; border-radius: 9px; overflow: hidden;
        background: #e8e8ed; border: 0; padding: 2px;
      }
      .tip-scrub-seg button {
        flex: 1 1 0; appearance: none; border: 0; background: transparent;
        padding: 5px 10px; cursor: pointer; border-radius: 7px;
        font: 600 12px/1.15 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        letter-spacing: -.01em; color: #3a3a3c;
      }
      .tip-scrub-seg button.is-on {
        background: #fff; color: #1c1c1e;
        box-shadow: 0 1px 3px rgba(0,0,0,.1), 0 0.5px 0 rgba(0,0,0,.04);
      }
      .tip-scrub-filters-acts {
        display: flex; gap: 6px; flex: 0 0 auto;
      }
      .tip-scrub-filters-acts button {
        height: 28px; padding: 0 12px; border-radius: 980px; cursor: pointer;
        font: 600 12px/1 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        letter-spacing: -.01em; border: 0;
      }
      .tip-scrub-filters-acts .is-clear {
        background: #f2f2f7; color: #1c1c1e;
      }
      .tip-scrub-filters-acts .is-apply {
        background: var(--lo-g); color: #fff;
      }
      /* Catalog filters in place — hide non-hits without a second popup. */
      .tip-catalog.is-filtering .tip-row[hidden] { display: none !important; }
      .tip-body {
        flex: 1 1 auto; min-height: 0; height: 100%;
        display: flex; flex-direction: row; align-items: stretch; gap: 0;
        overflow: hidden; border-radius: 20px;
        background: rgba(255,255,255,.97); color: #1c1c1e;
        border: 0.5px solid rgba(60,60,67,.12);
        box-shadow:
          0 24px 56px rgba(28, 28, 30, .14),
          0 1.5px 0 rgba(255,255,255,.8) inset;
        backdrop-filter: blur(18px) saturate(110%);
        -webkit-backdrop-filter: blur(18px) saturate(110%);
      }
      /* Dark chat hosts: solid-ish surfaces so page chrome cannot recolor the tip. */
      :host(.is-dark) .tip {
        background: rgba(28,28,30,.96); color: #f2f2f7;
        border-color: rgba(255,255,255,.12);
        box-shadow: 0 18px 48px rgba(0,0,0,.35), 0 1px 0 rgba(255,255,255,.06) inset;
      }
      :host(.is-dark) .tip-scrub {
        background: rgba(44,44,46,.96); color: #f2f2f7;
        border-color: rgba(255,255,255,.1);
        box-shadow: 0 8px 28px rgba(0,0,0,.28), 0 1px 0 rgba(255,255,255,.06) inset;
      }
      :host(.is-dark) .tip-scrub-preview { color: #d1d1d6; }
      :host(.is-dark) .tip-scrub-find,
      :host(.is-dark) .tip-scrub-filters-dates select,
      :host(.is-dark) .tip-scrub-filters-search,
      :host(.is-dark) .tip-scrub-filters-acts .is-clear {
        background: rgba(120,120,128,.36); color: #f2f2f7;
        border: 0.5px solid rgba(255,255,255,.12);
        box-shadow: inset 0 1px 0 rgba(255,255,255,.04);
      }
      :host(.is-dark) .tip-scrub-filters-search::placeholder { color: #aeaeb2; }
      :host(.is-dark) .tip-side {
        background: rgba(22,22,24,.55);
      }
      :host(.is-dark) .tip-scrub-track {
        background:
          linear-gradient(90deg, var(--lo-g-soft), rgba(48,209,88,.05) 42%, var(--lo-g-soft)),
          rgba(58,58,60,.95);
        box-shadow: inset 0 0 0 0.5px rgba(255,255,255,.1);
      }
      :host(.is-dark) .tip-scrub-thumb {
        border-color: #1c1c1e;
        background: var(--lo-g);
        box-shadow: 0 0 0 1px rgba(255,255,255,.12), 0 2px 10px var(--lo-g-mid);
      }
      :host(.is-dark) .tip-scrub-tip {
        background: rgba(58,58,60,.96); color: #f2f2f7;
        border: 0.5px solid rgba(255,255,255,.12);
        box-shadow: 0 8px 20px rgba(0,0,0,.4);
      }
      :host(.is-dark) .tip-scrub-scale span { color: #8e8e93; }
      :host(.is-dark) .tip-scrub-find.is-on {
        background: var(--lo-g-soft); color: var(--lo-g-ink);
      }
      :host(.is-dark) .tip-scrub.is-jumping .tip-scrub-preview {
        color: var(--lo-g-ink);
      }
      :host(.is-dark) .tip-body {
        background: rgba(28,28,30,.97); color: #f2f2f7;
        border-color: rgba(255,255,255,.1);
        box-shadow: 0 24px 56px rgba(0,0,0,.4), 0 1px 0 rgba(255,255,255,.06) inset;
      }
      :host(.is-dark) .tip-detail {
        background: rgba(38,38,40,.92); border-right-color: rgba(255,255,255,.1);
      }
      :host(.is-dark) .tip-detail-scroll {
        scrollbar-color: transparent transparent;
      }
      :host(.is-dark) .tip-detail-scroll.is-scrolling {
        scrollbar-color: rgba(142,142,147,.55) transparent;
      }
      :host(.is-dark) .tip-detail-scroll.is-scrolling::-webkit-scrollbar-thumb {
        background: rgba(142,142,147,.55);
      }
      :host(.is-dark) .tip-detail-scroll.is-scroll-grab {
        scrollbar-color: rgba(174,174,178,.7) transparent;
      }
      :host(.is-dark) .tip-detail-scroll.is-scroll-grab::-webkit-scrollbar-thumb {
        background: rgba(174,174,178,.7);
      }
      :host(.is-dark) .tip-detail-q,
      :host(.is-dark) .tip-kicker,
      :host(.is-dark) .tip-hint,
      :host(.is-dark) .tip-detail-empty { color: #aeaeb2; }
      :host(.is-dark) .tip-detail-a,
      :host(.is-dark) .tip-q { color: #f2f2f7; }
      :host(.is-dark) .tip-detail-a.md-lite h1,
      :host(.is-dark) .tip-detail-a.md-lite h2,
      :host(.is-dark) .tip-detail-a.md-lite h3,
      :host(.is-dark) .tip-detail-a.md-lite strong { color: #fff; }
      :host(.is-dark) .tip-detail-a.md-lite a { color: #64d2ff; }
      :host(.is-dark) .tip-detail-a.md-lite code {
        background: rgba(255,255,255,.1); color: #e5e5ea;
      }
      :host(.is-dark) .tip-detail-a.md-lite pre {
        background: rgba(0,0,0,.42); border-color: rgba(255,255,255,.12); color: #e5e5ea;
      }
      :host(.is-dark) .tip-detail-a.md-lite pre code { color: #e5e5ea; background: transparent; }
      :host(.is-dark) .tip-detail-a.md-lite .md-table th,
      :host(.is-dark) .tip-detail-a.md-lite .md-table td {
        border-color: rgba(255,255,255,.14);
      }
      :host(.is-dark) .tip-detail-a.md-lite .md-table th {
        background: rgba(255,255,255,.08); color: #f2f2f7;
      }
      :host(.is-dark) .tip-detail-a.md-lite .md-math,
      :host(.is-dark) .tip-detail-a.md-lite .md-math-block,
      :host(.is-dark) .tip-detail-a.md-lite blockquote {
        color: #d1d1d6;
      }
      :host(.is-dark) .tip-detail-a.md-lite .md-math-block {
        background: rgba(0,0,0,.35);
      }
      :host(.is-dark) .tip-detail-a.md-lite blockquote {
        border-left-color: var(--lo-g-fill);
      }
      :host(.is-dark) .tip-detail-a.md-lite .md-cue-t { color: #8e8e93; }
      :host(.is-dark) .tip-think {
        border-color: rgba(255,255,255,.14);
        background: rgba(44,44,46,.92);
      }
      :host(.is-dark) .tip-think > summary { color: #e5e5ea; }
      :host(.is-dark) .tip-think > summary::before { border-left-color: var(--lo-g-ink); }
      :host(.is-dark) .tip-think > summary:hover { background: rgba(120,120,128,.28); }
      :host(.is-dark) .tip-think-body { color: #d1d1d6; }
      :host(.is-dark) .tip-detail > .tip-acts {
        background: rgba(38,38,40,.98);
        border-top-color: rgba(255,255,255,.1);
      }
      /* Secondary acts: lifted gray chips so they read on dark panes. */
      :host(.is-dark) .tip-acts button {
        background: rgba(99,99,102,.88); color: #f2f2f7;
        box-shadow: inset 0 0 0 0.5px rgba(255,255,255,.18);
      }
      :host(.is-dark) .tip-acts button:hover {
        background: rgba(120,120,128,.95);
      }
      :host(.is-dark) .tip-acts button.primary {
        background: var(--lo-g); color: #0b1f10;
        box-shadow: 0 4px 14px var(--lo-g-mid);
      }
      :host(.is-dark) .tip-acts button.primary:hover { background: var(--lo-g-strong); }
      :host(.is-dark) .tip-ask-input:focus {
        background: rgba(58,58,60,.98);
        box-shadow: 0 0 0 3px var(--lo-g-mid);
      }
      :host(.is-dark) .tip-ask button {
        background: var(--lo-g); color: #0b1f10;
        box-shadow: 0 4px 14px var(--lo-g-mid);
      }
      :host(.is-dark) .tip-jump-banner {
        background: rgba(44,44,46,.94); color: #f2f2f7;
        border-color: rgba(255,255,255,.1);
        box-shadow: 0 1px 0 rgba(255,255,255,.06) inset, 0 6px 18px rgba(0,0,0,.25);
      }
      :host(.is-dark) .tip-jump-banner-text { color: #d1d1d6; }
      :host(.is-dark) .tip-jump-banner-pct {
        color: #f2f2f7; background: rgba(120,120,128,.28);
      }
      :host(.is-dark) .tip-jump-banner-bar { background: rgba(120,120,128,.28); }
      :host(.is-dark) .tip-row { color: #c7c7cc; }
      :host(.is-dark) .tip-row-turn { color: #8e8e93; }
      :host(.is-dark) .tip-row-q { color: #e5e5ea; }
      :host(.is-dark) .tip-row.is-on .tip-row-q,
      :host(.is-dark) .tip-row.is-peek .tip-row-q { color: #fff; }
      :host(.is-dark) .tip-row:hover { background: rgba(120,120,128,.22); }
      /* Directory: neutral wash + one accent bar (no second green slab). */
      :host(.is-dark) .tip-row.is-on,
      :host(.is-dark) .tip-row.is-peek {
        background: rgba(120,120,128,.24);
        box-shadow: inset 3px 0 0 var(--lo-g);
      }
      :host(.is-dark) .tip-row:focus-visible {
        outline-color: var(--lo-g-mid);
      }
      :host(.is-dark) .tip-ask-input {
        background: rgba(72,72,74,.9); color: #f2f2f7;
        box-shadow: inset 0 0 0 0.5px rgba(255,255,255,.12);
      }
      :host(.is-dark) .tip-ask-input:focus { background: rgba(58,58,60,.98); }
      :host(.is-dark) .tip-ask-input::placeholder { color: #8e8e93; }
      /* While catalog is open, dim page-edge rail so it stays auxiliary — not mixed with tip scrollbar. */
      :host(.is-catalog-open) .rail {
        opacity: .34;
        filter: saturate(.7);
        pointer-events: auto;
      }
      :host(.is-catalog-open) .rail:hover,
      :host(.is-catalog-open) .rail:focus-within {
        opacity: .85;
        filter: none;
      }
      .tip-detail {
        flex: 1 1 56%; min-width: 0;
        display: flex; flex-direction: column;
        overflow: hidden;
        padding: 0;
        text-align: left;
        background: rgba(248,250,249,.42); border-right: 0.5px solid rgba(60,60,67,.1);
        --cat-page-sb: 6px;
      }
      .tip-detail-scroll {
        flex: 1 1 auto; min-height: 0; min-width: 0;
        overflow-y: auto; overflow-x: hidden;
        padding: var(--cat-pad, 14px) calc(var(--cat-pad, 14px) + 2px);
        scrollbar-width: thin;
        scrollbar-color: transparent transparent;
        transition: scrollbar-width .12s ease;
      }
      .tip-detail-scroll::-webkit-scrollbar { width: var(--cat-page-sb, 6px); transition: width .12s ease; }
      .tip-detail-scroll::-webkit-scrollbar-track { background: transparent; }
      .tip-detail-scroll::-webkit-scrollbar-thumb {
        background: transparent;
        border-radius: 999px;
        transition: background .12s ease;
      }
      .tip-detail-scroll.is-scrolling {
        scrollbar-color: rgba(90,114,98,.42) transparent;
      }
      .tip-detail-scroll.is-scrolling::-webkit-scrollbar-thumb {
        background: rgba(90,114,98,.42);
      }
      :host([data-cat-display="compact"]) .tip-detail { --cat-page-sb: 3px; }
      :host([data-cat-display="normal"]) .tip-detail { --cat-page-sb: 6px; }
      :host([data-cat-display="detail"]) .tip-detail { --cat-page-sb: 10px; }
      .tip-detail-scroll.is-scroll-grab { --cat-page-sb: 3px; }
      .tip-detail-scroll.is-scroll-grab {
        scrollbar-width: thin;
        scrollbar-color: rgba(90,114,98,.62) transparent;
      }
      .tip-detail-scroll.is-scroll-grab::-webkit-scrollbar-thumb {
        background: rgba(90,114,98,.62);
      }
      /* Left AI reply = page surface typography. */
      .tip-detail-q {
        margin: 0 0 8px;
        font: 650 11px/1.3 system-ui, sans-serif;
        letter-spacing: .02em; color: #6f8576;
        text-indent: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .tip-detail-a {
        margin: 0;
        font: 400 var(--cat-fs, 12.5px)/calc(var(--cat-lh, 1.45) + 0.1) system-ui, sans-serif;
        color: #243b2c; text-indent: var(--cat-indent, 0px);
        word-break: break-word;
        overflow-wrap: anywhere;
        max-width: 100%;
      }
      /* MD blocks: no first-line indent — indent makes multi-heading replies look flush/odd. */
      .tip-detail-a.md-lite { text-indent: 0; max-width: 100%; overflow-x: hidden; }
      .tip-detail-a.md-lite > :first-child { margin-top: 0; }
      .tip-detail-a.md-lite > :last-child { margin-bottom: 0; }
      .tip-detail-a.md-lite p { margin: 0 0 0.65em; }
      .tip-detail-a.md-lite h1,
      .tip-detail-a.md-lite h2,
      .tip-detail-a.md-lite h3 {
        margin: 0.85em 0 0.35em; font-size: 1.05em; line-height: 1.35; color: #1c3224;
        font-weight: 700;
        overflow-wrap: anywhere;
      }
      .tip-detail-a.md-lite ul,
      .tip-detail-a.md-lite ol { margin: 0 0 0.65em; padding-left: 1.25em; max-width: 100%; }
      .tip-detail-a.md-lite li { margin: 0.18em 0; overflow-wrap: anywhere; }
      .tip-detail-a.md-lite code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 0.9em; padding: 0.1em 0.35em; border-radius: 4px;
        background: rgba(28,50,36,.06);
        word-break: break-word;
      }
      .tip-detail-a.md-lite pre {
        margin: 0.55em 0; padding: 10px 12px; border-radius: 8px;
        max-width: 100%; overflow-x: auto; overflow-y: hidden;
        background: #eef3ef; border: 1px solid #d7e4da;
        -webkit-overflow-scrolling: touch;
      }
      .tip-detail-a.md-lite pre code {
        padding: 0; background: transparent; font-size: 12px; line-height: 1.5;
        white-space: pre; word-break: normal; overflow-wrap: normal;
      }
      .tip-detail-a.md-lite .md-table-wrap {
        overflow-x: auto; max-width: 100%; margin: 0.55em 0;
        -webkit-overflow-scrolling: touch;
      }
      .tip-detail-a.md-lite .md-table { border-collapse: collapse; width: 100%; font-size: 0.95em; }
      .tip-detail-a.md-lite .md-table th,
      .tip-detail-a.md-lite .md-table td {
        border: 1px solid #d7e4da; padding: 6px 8px; text-align: left; vertical-align: top;
      }
      .tip-detail-a.md-lite .md-table th { background: #eef6ef; font-weight: 650; }
      .tip-detail-a.md-lite .md-img {
        max-width: 100%; height: auto; border-radius: 8px; display: block;
      }
      .tip-detail-a.md-lite .md-math,
      .tip-detail-a.md-lite .md-math-block {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        color: #3d5646;
      }
      .tip-detail-a.md-lite .md-math-block {
        margin: 0.55em 0; padding: 8px 10px; border-radius: 8px; background: #eef3ef;
        white-space: pre-wrap;
      }
      .tip-detail-a.md-lite a { color: #235f38; }
      .tip-detail-a.md-lite strong { font-weight: 700; color: #1c3224; }
      .tip-detail-a.md-lite blockquote {
        margin: 0.45em 0; padding: 0.35em 0 0.35em 0.75em;
        border-left: 3px solid #c5d9cb; color: #3d5646;
      }
      .tip-detail-a.md-lite .md-cue {
        margin: 0 0 0.35em;
        font-variant-numeric: tabular-nums;
      }
      .tip-detail-a.md-lite .md-cue-t {
        color: #6f8576; font-weight: 650; margin-right: 0.25em;
      }
      .tip-think {
        margin: 0 0 0.65em;
        border: 1px solid #d7e5db;
        border-radius: 10px;
        background: #f4faf5;
        overflow: hidden;
      }
      .tip-think > summary {
        list-style: none;
        cursor: pointer;
        user-select: none;
        padding: 7px 10px;
        font: 650 11px/1.35 system-ui, sans-serif;
        color: #4a6352;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .tip-think > summary::-webkit-details-marker { display: none; }
      .tip-think > summary::before {
        content: '';
        width: 0; height: 0;
        border-top: 4px solid transparent;
        border-bottom: 4px solid transparent;
        border-left: 5px solid #6f8576;
        transform: translateY(0.5px);
        transition: transform .12s ease;
      }
      .tip-think[open] > summary::before { transform: rotate(90deg) translateX(1px); }
      .tip-think > summary:hover { background: #eaf4ec; }
      .tip-think-body {
        margin: 0;
        padding: 0 10px 10px;
        max-height: min(36vh, 280px);
        overflow: auto;
        font: 12px/1.5 system-ui, sans-serif;
        color: #3d5646;
        white-space: pre-wrap;
        word-break: break-word;
      }
      .tip-think-body.md-lite p { margin: 0 0 0.45em; }
      .tip-think-body.md-lite > :last-child { margin-bottom: 0; }
      :host([data-cat-display="compact"]) .tip-detail {
        padding:
          calc(var(--cat-pad, 14px) * 0.65)
          calc(var(--cat-pad, 14px) * 0.75)
          calc(var(--cat-pad, 14px) * 0.65 + 52px);
      }
      :host([data-cat-display="compact"]) .tip-detail-q { margin-bottom: 4px; font-size: 10px; }
      :host([data-cat-display="compact"]) .tip-detail-a {
        font-size: calc(var(--cat-fs, 12.5px) - 0.5px);
        line-height: calc(var(--cat-lh, 1.45) + 0.02);
      }
      :host([data-cat-display="compact"]) .tip-detail-a.md-lite p { margin-bottom: 0.4em; }
      :host([data-cat-display="compact"]) .tip-detail-a.md-lite pre { padding: 8px 10px; }
      :host([data-cat-display="detail"]) .tip-detail {
        padding:
          calc(var(--cat-pad, 14px) * 1.2)
          calc(var(--cat-pad, 14px) + 6px)
          calc(var(--cat-pad, 14px) * 1.2 + 52px);
      }
      :host([data-cat-display="detail"]) .tip-detail-q { margin-bottom: 10px; }
      :host([data-cat-display="detail"]) .tip-detail-a {
        font-size: calc(var(--cat-fs, 12.5px) + 0.5px);
        line-height: calc(var(--cat-lh, 1.45) + 0.15);
      }
      .tip-detail-empty {
        margin: 0; font: 12px/1.45 system-ui, sans-serif; color: #8a9b8e;
      }
      .tip-side {
        flex: 0 0 min(280px, 40%); width: min(280px, 40vw);
        display: flex; flex-direction: column; gap: 8px;
        padding: 10px 10px 12px; min-height: 0; height: 100%; max-height: none;
        box-sizing: border-box; overflow: hidden;
        background: rgba(248,248,250,.72);
      }
      .tip-head {
        display: flex; align-items: center; justify-content: space-between;
        gap: 8px; margin: 0 4px 4px;
      }
      .tip.is-catalog .tip-kicker { margin: 0; text-align: left; flex: 1; min-width: 0; }
      .tip-acts { flex-wrap: wrap; }
      .tip-acts button { font-size: 11px; padding: 4px 7px; }
      .tip-catalog {
        display: flex; flex-direction: column; gap: 4px;
        flex: 1 1 auto; min-height: 0;
        max-height: none; overflow-y: auto; overflow-x: hidden;
        /* Extra bottom pad so the native thumb can reach the true last directory row. */
        padding: 2px 8px 8px 2px;
        scroll-padding-bottom: 64px;
        --cat-bar-sb: 6px;
        scrollbar-width: thin;
        scrollbar-color: transparent transparent;
      }
      /* Spacer after the last row — guarantees max scrollTop maps to the final turn. */
      .tip-catalog-end {
        flex: 0 0 auto;
        height: 56px;
        min-height: 56px;
        pointer-events: none;
      }
      .tip-catalog::-webkit-scrollbar { width: var(--cat-bar-sb, 6px); transition: width .12s ease; }
      .tip-catalog::-webkit-scrollbar-track { background: transparent; }
      .tip-catalog::-webkit-scrollbar-thumb {
        background: transparent;
        border-radius: 999px;
        transition: background .12s ease;
      }
      .tip-catalog.is-scrolling {
        scrollbar-color: rgba(90,114,98,.42) transparent;
      }
      .tip-catalog.is-scrolling::-webkit-scrollbar-thumb {
        background: rgba(90,114,98,.42);
      }
      :host([data-cat-bar-display="compact"]) .tip-catalog { --cat-bar-sb: 3px; }
      :host([data-cat-bar-display="normal"]) .tip-catalog { --cat-bar-sb: 6px; }
      :host([data-cat-bar-display="detail"]) .tip-catalog { --cat-bar-sb: 10px; }
      .tip-catalog.is-scroll-grab { --cat-bar-sb: 3px; }
      .tip-catalog.is-scroll-grab {
        scrollbar-color: rgba(90,114,98,.62) transparent;
      }
      .tip-catalog.is-scroll-grab::-webkit-scrollbar-thumb {
        background: rgba(90,114,98,.62);
      }
      /* Right question directory: bar surface vars (no answer preview). */
      .tip-row {
        appearance: none; border: 0; background: transparent; cursor: pointer;
        display: flex; flex-direction: column; align-items: stretch; gap: 3px;
        width: 100%; text-align: right;
        padding: calc(var(--cat-bar-pad, 10px) * 0.8) var(--cat-bar-pad, 10px);
        border-radius: 14px;
        color: #5a7262;
        transition: background .16s ease, box-shadow .16s ease;
      }
      .tip-row-turn {
        font: 600 10px/1.2 system-ui, sans-serif; color: #8a9b8e;
        letter-spacing: .02em;
      }
      .tip-row-q {
        margin: 0;
        font: 650 var(--cat-bar-fs, 12.5px)/var(--cat-bar-lh, 1.4) system-ui, sans-serif;
        color: #243b2c; text-indent: var(--cat-bar-indent, 0px);
        /* Left-align body: parent tip-row is text-align:right; right+line-clamp clips the start. */
        text-align: left;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
        overflow: hidden; white-space: pre-wrap; word-break: break-word;
      }
      .tip-row-a { display: none !important; }
      /* Highlight only — never change line-clamp on peek/on (row growth ↔ pointer leave thrash). */
      .tip-row.is-on .tip-row-q, .tip-row.is-peek .tip-row-q {
        color: #1c3224;
      }
      :host([data-cat-bar-display="compact"]) .tip-row {
        padding: calc(var(--cat-bar-pad, 10px) * 0.45) calc(var(--cat-bar-pad, 10px) * 0.7);
        gap: 1px;
      }
      :host([data-cat-bar-display="compact"]) .tip-row-turn { display: none; }
      :host([data-cat-bar-display="compact"]) .tip-row-q {
        -webkit-line-clamp: 1;
      }
      :host([data-cat-bar-display="normal"]) .tip-row-q { -webkit-line-clamp: 2; }
      :host([data-cat-bar-display="detail"]) .tip-row {
        padding: calc(var(--cat-bar-pad, 10px) * 1.05) calc(var(--cat-bar-pad, 10px) + 2px);
        gap: 5px;
      }
      :host([data-cat-bar-display="detail"]) .tip-row-q { -webkit-line-clamp: 4; }
      .tip-row .tip-acts { margin-top: 4px; justify-content: flex-end; }
      .tip-row:hover { background: rgba(120,120,128,.08); }
      .tip-row.is-on, .tip-row.is-peek {
        background: rgba(120,120,128,.12);
        box-shadow: inset 3px 0 0 var(--lo-g);
      }
      .tip-row:focus-visible { outline: 2px solid var(--lo-g-mid); outline-offset: 1px; }
      .tip-ask {
        display: flex; gap: 6px; align-items: center;
        flex: 0 0 auto; margin-top: 2px; padding: 2px 2px 0;
      }
      .tip-ask-input {
        flex: 1; min-width: 0; padding: 8px 12px; border-radius: 980px;
        border: 0; background: rgba(120,120,128,.12); color: #1c1c1e;
        font: 13px/1.3 -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
        text-align: left; direction: ltr;
      }
      .tip-ask-input:focus {
        outline: none;
        box-shadow: 0 0 0 3px var(--lo-g-mid);
        background: rgba(255,255,255,.88);
      }
      .tip-ask-input::placeholder { color: #8a9b8e; text-align: left; }
      .tip-ask button {
        flex: 0 0 auto; min-height: 32px; min-width: 32px; padding: 4px 14px; border-radius: 980px;
        border: 0; background: var(--lo-g); color: #fff;
        font: 600 12px -apple-system, BlinkMacSystemFont, system-ui, sans-serif; cursor: pointer;
        box-shadow: 0 4px 12px var(--lo-g-mid);
      }
      .tip-ask button:disabled { opacity: .65; cursor: wait; }
      .panel {
        position: absolute; right: 0; bottom: 52px;
        width: min(380px, 90vw); max-height: 58vh; overflow: auto;
        background: #fff; color: #233b2b; border: 1px solid #d5ddd7; border-radius: 14px;
        padding: 12px; box-shadow: 0 14px 36px rgba(28,50,36,.16);
      }
      .panel[hidden] { display: none !important; }
      .panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
      .panel h2 { margin: 0; font-size: 14px; color: #233b2b; }
      .panel .close {
        flex: 0 0 auto; width: auto; margin: 0; padding: 4px 10px;
        border-radius: 999px; border: 1px solid #899b8d; background: #fff;
        color: #233b2b; font: 12px system-ui, sans-serif; cursor: pointer;
      }
      .panel-meta { margin: 0 0 4px; font: 12px system-ui, sans-serif; color: #5a7262; }
      .panel-search {
        width: 100%; margin: 0 0 6px; padding: 8px 10px; border-radius: 8px;
        border: 1px solid #899b8d; background: #fff; color: #233b2b;
        font: 13px system-ui, sans-serif;
      }
      .panel-search:focus { outline: 2px solid #9ad0ad; outline-offset: 1px; }
      .panel-list { display: grid; gap: 0; }
      .pick {
        display: grid; gap: 4px; width: 100%; text-align: end; margin: 6px 0 0;
        padding: 8px 10px; border-radius: 10px; border: 1px solid transparent;
        background: transparent; color: #6f8576; font: inherit; cursor: pointer;
        transition: background .18s ease, color .18s ease, border-color .18s ease;
      }
      .pick:hover { background: #f3f7f4; color: #3d6a4c; }
      .pick.is-on {
        border-color: #cfe0d4; background: #eef6ef; color: #1c3224;
      }
      .pick-chips { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
      .chip {
        display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 999px;
        font: 600 10px/1.3 system-ui, sans-serif; background: #e3ece5; color: #2a4734;
      }
      .pick-q {
        font: 600 12.5px/1.35 system-ui, sans-serif; color: inherit;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      }
      .pick.is-on .pick-q { color: #1c3224; }
      .pick-a { display: none; }
      .pick-acts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; justify-content: flex-end; }
      .pick-acts button {
        min-height: 26px; padding: 3px 9px; border-radius: 999px; cursor: pointer;
        border: 1px solid #899b8d; background: #fff; color: #233b2b;
        font: 600 11px system-ui, sans-serif;
      }
      .pick-acts button.primary { background: #235f38; color: #fff; border-color: #235f38; }
      .pick-acts button:disabled { opacity: .65; cursor: wait; }
      .pick-acts button:focus-visible { outline: 3px solid #9ad0ad; outline-offset: 1px; }
      /*
       * Corner status chip — always horizontal. Absolute-in-collapsed-shell +
       * pre-wrap Chinese used to shrink-to-fit to 1em and stack vertically.
       */
      .toast, .load {
        display: flex; flex-direction: column; align-items: stretch; gap: 6px;
        background: rgba(255,255,255,.96); color: #1c3224;
        border: 1px solid rgba(60, 90, 70, .18);
        padding: 10px 12px 9px;
        border-radius: 14px;
        width: max-content;
        min-width: 168px;
        max-width: min(300px, calc(100vw - 88px));
        font: 600 12.5px/1.35 -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
        letter-spacing: -.01em;
        box-shadow: 0 10px 28px rgba(28, 50, 36, .14), 0 1px 0 rgba(255,255,255,.7) inset;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        z-index: 3;
        pointer-events: none;
      }
      .toast-row, .load-row {
        display: flex; align-items: center; gap: 8px; min-width: 0;
      }
      .toast-row > span:last-child, .load-text {
        flex: 1; min-width: 0;
        white-space: normal;
        overflow-wrap: anywhere;
        word-break: normal;
      }
      .load-pct {
        flex: none;
        font: 700 11px/1 system-ui, sans-serif;
        font-variant-numeric: tabular-nums;
        color: var(--lo-g-ink);
        background: var(--lo-g-soft);
        border-radius: 999px;
        padding: 3px 7px;
        letter-spacing: 0;
      }
      .load-pct:empty { display: none; }
      .load-bar {
        display: block; height: 3px; border-radius: 999px;
        background: var(--lo-g-soft);
        overflow: hidden;
      }
      .load-bar > i {
        display: block; height: 100%; width: calc(var(--pct, 0) * 1%);
        max-width: 100%;
        border-radius: inherit;
        background: linear-gradient(90deg, var(--lo-g), var(--lo-g-ink));
        transition: width .18s ease-out;
      }
      .load:not(.has-pct) .load-bar { display: none; }
      .toast {
        position: fixed; right: 56px; bottom: 108px;
        animation: lookon-fade-in .18s ease-out;
      }
      .toast.is-landed {
        background: rgba(255,255,255,.96);
        color: #1c1c1e;
        border-color: rgba(60,60,67,.12);
        box-shadow: 0 10px 28px rgba(28,28,30,.12), 0 1px 0 rgba(255,255,255,.8) inset;
      }
      .toast-check {
        flex: none;
        width: 18px; height: 18px;
        border-radius: 50%;
        background: var(--lo-g);
        color: #fff;
        font: 700 11px/18px system-ui, sans-serif;
        text-align: center;
        letter-spacing: 0;
      }
      .toast.is-landed .toast-row > span:last-child {
        color: #3a3a3c;
        font-weight: 510;
      }
      /* Dark toast must follow light toast rules (same file, later = wins without :host). */
      :host(.is-dark) .toast,
      :host(.is-dark) .load {
        background: rgba(44,44,46,.97); color: #f2f2f7;
        border-color: rgba(255,255,255,.14);
        box-shadow: 0 12px 32px rgba(0,0,0,.45), 0 1px 0 rgba(255,255,255,.06) inset;
      }
      :host(.is-dark) .toast.is-landed {
        background: rgba(44,44,46,.97); color: #f2f2f7;
        border-color: rgba(255,255,255,.14);
      }
      :host(.is-dark) .toast.is-landed .toast-row > span:last-child { color: #d1d1d6; }
      :host(.is-dark) .toast-check { background: var(--lo-g); }
      :host(.is-dark) .load-pct {
        color: var(--lo-g-ink); background: var(--lo-g-soft);
      }
      :host(.is-dark) .lookon-dots i { background: var(--lo-g); }
      .toast.toast-in {
        position: sticky; top: 0; bottom: auto; right: auto; width: 100%;
        max-width: none; margin: 0 0 8px; box-sizing: border-box;
        border-radius: 12px; pointer-events: auto;
      }
      .load {
        position: fixed; right: 56px; bottom: 108px;
        animation: lookon-fade-in .18s ease-out;
      }
      .load[hidden] { display: none !important; }
      .lookon-dots { display: inline-flex; gap: 3px; flex: none; }
      .lookon-dots i {
        width: 5px; height: 5px; border-radius: 50%; background: #398248;
        animation: lookon-dot 1s ease-in-out infinite;
      }
      .lookon-dots i:nth-child(2) { animation-delay: .15s; }
      .lookon-dots i:nth-child(3) { animation-delay: .3s; }
      @keyframes lookon-dot {
        0%, 80%, 100% { opacity: .25; transform: translateY(0); }
        40% { opacity: 1; transform: translateY(-2px); }
      }
      @keyframes lookon-fade-in {
        from { opacity: 0; transform: translateY(4px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @media (prefers-reduced-motion: reduce) {
        .rail-dot i, .tip, .pick, .rail-dot.is-jumping i,
        .tip-scrub-fill, .tip-scrub.is-jumping .tip-scrub-thumb,
        .tip-scrub.is-landed .tip-scrub-thumb {
          transition: none !important; animation: none !important;
        }
      }
    `;
    const shell = document.createElement('div');
    shell.className = 'shell';
    const fabWrap = document.createElement('div');
    fabWrap.className = 'fab-wrap';
    const fabMenu = document.createElement('div');
    fabMenu.className = 'fab-menu';
    fabMenu.hidden = true;
    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'fab';
    fabWrap.append(fabMenu, fab);
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    const load = document.createElement('div');
    load.className = 'load';
    load.hidden = true;
    load.setAttribute('role', 'status');
    load.innerHTML =
      '<div class="load-row">' +
      '<span class="lookon-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="load-text"></span>' +
      '<span class="load-pct" aria-hidden="true"></span>' +
      '</div>' +
      '<span class="load-bar" aria-hidden="true"><i></i></span>';
    const rail = document.createElement('nav');
    rail.className = 'rail';
    rail.hidden = true;
    rail.setAttribute('aria-label', 'Timeline');
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.setAttribute('role', 'status');
    tip.hidden = true;
    tip.addEventListener('pointerenter', () => {
      railZoneHot = true;
      cancelTipHide();
    });
    tip.addEventListener('pointerleave', (e) => {
      if (railPaintLock) return;
      if (pointerInRailOrTip(e.relatedTarget)) return;
      // Pinned catalog stays up — only outside click / Esc dismisses.
      if (catalogPinned || catalogIsOpen()) return;
      railZoneHot = false;
      scheduleTipHide(360);
    });
    tip.addEventListener('pointermove', (e) => {
      lastPtr = { x: e.clientX, y: e.clientY };
    });
    rail.addEventListener('pointerenter', () => {
      railZoneHot = true;
      cancelTipHide();
    });
    rail.addEventListener('pointerleave', (e) => {
      if (railPaintLock) return;
      if (pointerInRailOrTip(e.relatedTarget)) return;
      if (catalogPinned || catalogIsOpen()) return;
      railZoneHot = false;
      scheduleTipHide(360);
    });
    rail.addEventListener('pointermove', (e) => {
      lastPtr = { x: e.clientX, y: e.clientY };
    });
    // Keep tip-catalog scrolling in lockstep with the green rail (overflow + wheel).
    rail.addEventListener(
      'scroll',
      () => {
        if (railCatalogSyncLock || !catalogIsOpen()) return;
        const tipCat = tip.querySelector?.('.tip-catalog');
        if (!tipCat) return;
        const rMax = rail.scrollHeight - rail.clientHeight;
        const cMax = tipCat.scrollHeight - tipCat.clientHeight;
        if (rMax <= 0 || cMax <= 0) return;
        railCatalogSyncLock = true;
        try {
          tipCat.scrollTop = (rail.scrollTop / rMax) * cMax;
          followCatalogViewport(tipCat, { scrollCatalog: false, scrollRail: false });
        } finally {
          queueMicrotask(() => {
            railCatalogSyncLock = false;
          });
        }
      },
      { passive: true },
    );
    rail.addEventListener(
      'wheel',
      (e) => {
        if (!catalogIsOpen()) return;
        const tipCat = tip.querySelector?.('.tip-catalog');
        if (!tipCat) return;
        const canRailScroll = rail.scrollHeight > rail.clientHeight + 2;
        if (canRailScroll) return; // scroll listener syncs proportionally
        railCatalogSyncLock = true;
        try {
          tipCat.scrollTop += e.deltaY;
          followCatalogViewport(tipCat, { scrollCatalog: false, scrollRail: true });
        } finally {
          queueMicrotask(() => {
            railCatalogSyncLock = false;
          });
        }
      },
      { passive: true },
    );
    // Click outside rail+tip dismisses a pinned catalog (hover leave must not).
    // Use composedPath — document targets are retargeted to the host in open shadow roots,
    // so a naive e.target check would force-close the tip on every click inside it.
    // Native <select> menus paint outside the tip DOM; keep a short guard so picking
    // an option does not force-close the catalog mid-filter.
    let tipSelectGuardUntil = 0;
    const armTipSelectGuard = (ms = 1200) => {
      tipSelectGuardUntil = Date.now() + Math.max(0, ms);
    };
    tip.addEventListener(
      'pointerdown',
      (e) => {
        const t = e.target;
        if (t && (t.tagName === 'SELECT' || t.closest?.('select'))) armTipSelectGuard();
      },
      true,
    );
    tip.addEventListener('focusin', (e) => {
      if (e.target?.tagName === 'SELECT') armTipSelectGuard();
    });
    tip.addEventListener(
      'change',
      (e) => {
        if (e.target?.tagName === 'SELECT') armTipSelectGuard(600);
      },
      true,
    );
    const onPtrDown = (e) => {
      if (!catalogPinned && !catalogIsOpen()) return;
      if (Date.now() < tipSelectGuardUntil) return;
      const ae = document.activeElement;
      // Select still focused inside tip while its popup receives the click.
      if (ae?.tagName === 'SELECT' && relatedInside(tip, ae)) {
        armTipSelectGuard();
        return;
      }
      const path =
        typeof e.composedPath === 'function' ? e.composedPath() : [e.target, e.srcElement];
      for (const n of path) {
        if (!n) continue;
        if (n === rail || n === tip) return;
        if (relatedInside(rail, n) || relatedInside(tip, n)) return;
        if (n.tagName === 'SELECT' || n.tagName === 'OPTION') {
          armTipSelectGuard();
          return;
        }
      }
      hideTip(0, { force: true });
    };
    root.addEventListener('pointerdown', onPtrDown);
    try {
      document.addEventListener('pointerdown', onPtrDown, true);
    } catch {
      /* ignore */
    }
    const edgeGuide = document.createElement('div');
    edgeGuide.className = 'edge-guide';
    edgeGuide.setAttribute('aria-hidden', 'true');
    shell.append(panel, load, fabWrap);
    root.append(style, shell, rail, tip, edgeGuide);
    document.body.append(host);
    ui = {
      host,
      root,
      fab,
      fabWrap,
      fabMenu,
      panel,
      load,
      rail,
      tip,
      shell,
      edgeGuide,
      dismissCatalog: onPtrDown,
    };
    applyCatalogStyle();
    syncRailTheme();
    syncFabAppearance();
    if (!host.dataset.themeWatch) {
      host.dataset.themeWatch = '1';
      try {
        let themeRaf = 0;
        const resync = () => {
          if (themeRaf) return;
          themeRaf = requestAnimationFrame(() => {
            themeRaf = 0;
            if (ui?.host === host) syncRailTheme();
          });
        };
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', resync);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') resync();
        });
        const mo = new MutationObserver(resync);
        mo.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode'],
        });
        if (document.body) {
          mo.observe(document.body, {
            attributes: true,
            attributeFilter: ['class', 'style', 'data-theme', 'data-color-mode'],
          });
        }
      } catch {
        /* ignore */
      }
    }
    // Host was remounted mid-preview — restore dots + pinned catalog instead of blanking both.
    if (keepRows.length) {
      queueMicrotask(() => {
        if (!ui?.host?.isConnected) return;
        paintRail(keepRows, keepActive, { silent: true });
        if (reopenIdx >= 0) {
          catalogPinned = true;
          railZoneHot = true;
          try {
            openCatalogPeek(reopenIdx);
          } catch {
            /* ignore */
          }
        }
      });
    }
    return ui;
  }

  /** Mark host so CSS can clear DSH's native turn-nav (same edge as Lookon rail). */
  function syncHostAdapterChrome() {
    if (!ui?.host) return;
    const adapter = adapterFor();
    const id = String(adapter?.id || '');
    if (id) ui.host.dataset.host = id;
    else delete ui.host.dataset.host;
    let nativeRail = false;
    if (id === 'dsh') {
      try {
        nativeRail = !!adapter?.turnNavigator?.(document);
      } catch {
        nativeRail = false;
      }
    }
    if (nativeRail) ui.host.dataset.nativeRail = '1';
    else delete ui.host.dataset.nativeRail;
  }

  function syncRailTheme() {
    if (!ui?.host) return;
    syncHostAdapterChrome();
    let dark = false;
    try {
      const root = document.documentElement;
      const body = document.body;
      const flag = (el, key) => {
        if (!el) return '';
        const ds = el.dataset || {};
        return String(
          ds[key] ||
            ds.theme ||
            ds.colorMode ||
            el.getAttribute?.('data-theme') ||
            el.getAttribute?.('data-color-mode') ||
            '',
        ).toLowerCase();
      };
      const classDark =
        root.classList.contains('dark') ||
        body?.classList.contains('dark') ||
        flag(root, 'theme') === 'dark' ||
        flag(body, 'theme') === 'dark' ||
        root.style.colorScheme === 'dark' ||
        body?.style?.colorScheme === 'dark';
      const classLight =
        root.classList.contains('light') ||
        body?.classList.contains('light') ||
        flag(root, 'theme') === 'light' ||
        flag(body, 'theme') === 'light' ||
        root.style.colorScheme === 'light' ||
        body?.style?.colorScheme === 'light';
      // Opaque canvas only — transparent body used to read as lum≈0 and flip the tip dark.
      const sampleLum = () => {
        const nodes = [
          body,
          document.querySelector('main'),
          document.querySelector('#root'),
          document.querySelector('#__next'),
          document.querySelector('[data-testid="conversation"]'),
          document.querySelector('[class*="chat-"]'),
        ].filter(Boolean);
        for (const el of nodes) {
          let bg = '';
          try {
            bg = getComputedStyle(el).backgroundColor || '';
          } catch {
            continue;
          }
          const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);
          if (!m) continue;
          const a = m[4] != null ? Number(m[4]) : 1;
          if (!(a > 0.45)) continue;
          return (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
        }
        return null;
      };
      const lum = sampleLum();
      if (classLight && !classDark) dark = false;
      else if (classDark && !classLight) dark = true;
      else if (lum != null) dark = lum < 110;
      else dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      /* ignore */
    }
    ui.host.classList.toggle('is-dark', dark);
  }

  /** FAB popup follows Lookon appearance pref (default light), independent of page chrome. */
  function syncFabAppearance(raw) {
    if (!ui?.host) return;
    const apply = (v) => {
      ui.host.classList.toggle('is-fab-light', String(v || '') !== 'dark');
    };
    if (raw !== undefined) {
      apply(raw);
      return;
    }
    try {
      chrome.storage.local.get('lookon_appearance', (data) => {
        apply(data && data.lookon_appearance);
      });
    } catch {
      apply('light');
    }
  }

  function setLoading(on, text, opts = {}) {
    if (!on) {
      if (ui?.load) {
        ui.load.hidden = true;
        ui.load.classList.remove('has-pct');
        ui.load.style.removeProperty('--pct');
        const pctEl = ui.load.querySelector('.load-pct');
        if (pctEl) pctEl.textContent = '';
        const bar = ui.load.querySelector('.load-bar > i');
        if (bar) bar.style.width = '0%';
      }
      return;
    }
    const box = ensureUi();
    if (!box?.load) return;
    // Catalog tip already shows tip-jump-banner (+ ask bar). Corner chip
    // sits under tip-ask and gets clipped — skip it while the tip is open.
    if (opts.corner === false || (opts.corner !== true && catalogIsOpen())) {
      box.load.hidden = true;
      return;
    }
    const label = box.load.querySelector('.load-text');
    if (label) label.textContent = text || labels().loading || labels().jumping || '…';
    const pctRaw = Number(opts.pct);
    const pctEl = box.load.querySelector('.load-pct');
    const bar = box.load.querySelector('.load-bar > i');
    if (Number.isFinite(pctRaw) && pctRaw >= 0) {
      const pct = Math.max(0, Math.min(100, Math.round(pctRaw)));
      box.load.classList.add('has-pct');
      box.load.style.setProperty('--pct', String(pct));
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (bar) bar.style.width = `${pct}%`;
    } else {
      box.load.classList.remove('has-pct');
      box.load.style.removeProperty('--pct');
      if (pctEl) pctEl.textContent = '';
      if (bar) bar.style.width = '0%';
    }
    box.load.hidden = false;
    if (box.panel) box.panel.hidden = true;
  }

  function clearHighlight() {
    document.querySelectorAll('[data-lookon-hl]').forEach((n) => {
      try {
        n.remove();
      } catch {
        /* ignore */
      }
    });
  }

  function tearDown() {
    active = false;
    clearHighlight();
    resetTimelineMemory('');
    railRows = [];
    railActive = -1;
    railTipIndex = -1;
    catalogCtl = null;
    catalogPinned = false;
    railZoneHot = false;
    if (pageFollowBound && pageFollowOnScroll) {
      try {
        pageFollowBound.removeEventListener('scroll', pageFollowOnScroll);
      } catch {
        /* ignore */
      }
    }
    pageFollowBound = null;
    pageFollowOnScroll = null;
    if (pageFollowRaf) {
      try {
        cancelAnimationFrame(pageFollowRaf);
      } catch {
        /* ignore */
      }
      pageFollowRaf = 0;
    }
    stopMemoryWatch();
    if (tipHideTimer) {
      clearTimeout(tipHideTimer);
      tipHideTimer = 0;
    }
    try {
      if (typeof fabDragUnwire === 'function') fabDragUnwire();
    } catch {
      /* ignore */
    }
    try {
      stopFabLayerWatch();
    } catch {
      /* ignore */
    }
    if (ui?.dismissCatalog) {
      try {
        document.removeEventListener('pointerdown', ui.dismissCatalog, true);
      } catch {
        /* ignore */
      }
    }
    if (ui) {
      try {
        ui.host.remove();
      } catch {
        /* ignore */
      }
      ui = null;
    }
    fabDragWired = false;
    fabDragWiredEl = null;
    fabDragState = null;
  }

  // —— Web memory: full snapshot upsert (debounce + hash + write lock) ——
  // ChatGPT uses outline ∪ live; other chat hosts grow timelineAccum from DOM.
  /** Keep in sync with PAGE_MEMORY_PLATFORMS in saved-background.js.
   *  Auto DOM snapshots land in 会话 (memory) only — never 单条收藏. */
  const MEMORY_AUTO_PLATFORMS = new Set([
    'chatgpt',
    'kimi',
    'deepseek',
    'dsh',
    'gemini',
    'doubao',
    'yuanbao',
    'workbuddy',
    'minimax',
    'claude',
    'qwen',
    'perplexity',
  ]);
  const MEMORY_DEBOUNCE_MS = 800;
  /** While assistant text is still growing, throttle formal IDB writes. */
  const MEMORY_STREAMING_THROTTLE_MS = 2500;
  const MEMORY_MIN_INTERVAL_MS = 1500;
  let memoryTimer = 0;
  let memoryObs = null;
  let memoryLastUrl = '';
  let memoryLastSnapshotHash = '';
  let memoryLastWriteAt = 0;
  let memoryWriteInFlight = false;
  /** Last streaming fingerprint + when we last flushed a partial snapshot. */
  let memoryStreamingFp = '';
  let memoryStreamingFlushAt = 0;
  let memoryAutoEnabled = true;
  let memoryAgentFilter = 'all';
  const MEMORY_AGENT_FILTER_KEY = 'lookon_memory_agent_filter';

  function supportsMemoryAuto(adapter) {
    return Boolean(adapter && MEMORY_AUTO_PLATFORMS.has(adapter.id));
  }

  function stopMemoryWatch() {
    if (memoryTimer) {
      clearTimeout(memoryTimer);
      memoryTimer = 0;
    }
    if (memoryObs) {
      try {
        memoryObs.disconnect();
      } catch {
        /* ignore */
      }
      memoryObs = null;
    }
  }

  function scheduleMemorySnapshot() {
    const adapter = adapterFor();
    if (!supportsMemoryAuto(adapter) || !memoryAutoEnabled) return;
    if (memoryTimer) clearTimeout(memoryTimer);
    memoryTimer = setTimeout(() => {
      memoryTimer = 0;
      runMemorySnapshot().catch(() => {});
    }, MEMORY_DEBOUNCE_MS);
  }

  async function simpleSnapHash(text) {
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      let h = 0;
      for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
      return String(h);
    }
  }

  /** Short stable fingerprint for DOM rows that lack messageId (Doubao etc.). */
  function memoryExtFingerprint(text) {
    const t = String(text || '')
      .trim()
      .slice(0, 120);
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) {
      h ^= t.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  /** Normalize wall-clock / unix-seconds into ms (mirrors saved-memory-time). */
  function sourceTimeMs(value) {
    if (value == null || value === '') return 0;
    if (typeof value === 'number') {
      if (!Number.isFinite(value) || value <= 0) return 0;
      if (value >= 1e9 && value < 1e12) return Math.round(value * 1000);
      if (value < 1e11) return 0;
      return Math.round(value);
    }
    const s = String(value).trim();
    if (!s) return 0;
    if (/^\d+$/.test(s)) return sourceTimeMs(Number(s));
    const t = Date.parse(s);
    return Number.isFinite(t) && t > 0 ? t : 0;
  }

  /** Best-effort DOM datetime near a candidate node (time[datetime], data-*). */
  function candidateDomTimeMs(c) {
    const direct = sourceTimeMs(
      c?.userCreatedAt ?? c?.createdAt ?? c?.createTime ?? c?.create_time ?? c?.timestamp,
    );
    if (direct) return direct;
    const node = c?.node;
    if (!node || typeof node.querySelector !== 'function') return 0;
    try {
      const el =
        node.querySelector?.('time[datetime]') ||
        node.closest?.('time[datetime]') ||
        node.querySelector?.('[datetime]') ||
        null;
      if (el) {
        const raw = el.getAttribute?.('datetime') || el.dateTime || '';
        const t = sourceTimeMs(raw);
        if (t) return t;
      }
      const data =
        node.getAttribute?.('data-create-time') ||
        node.getAttribute?.('data-timestamp') ||
        node.getAttribute?.('data-time') ||
        '';
      return sourceTimeMs(data);
    } catch {
      return 0;
    }
  }

  /** Wall-clock for a rail row — used to place timeline ticks (no month/day labels). */
  function candidateTimeMs(c) {
    return (
      sourceTimeMs(c?.userCreatedAt ?? c?.createdAt ?? c?.createTime ?? c?.create_time ?? c?.timestamp) ||
      candidateDomTimeMs(c) ||
      0
    );
  }

  /**
   * Map each row to 0..1 along the edge timeline by time.
   * Missing stamps are interpolated between known neighbors; all-unknown → index order.
   */
  function railTimeRatios(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const n = list.length;
    if (n <= 0) return [];
    if (n === 1) return [0];
    const raw = list.map((c) => candidateTimeMs(c));
    const known = raw
      .map((t, i) => (t > 0 ? { i, t } : null))
      .filter(Boolean);
    const filled = raw.slice();
    if (known.length === 0) {
      return filled.map((_, i) => i / (n - 1));
    }
    if (known.length === 1) {
      // Single stamp: still spread by index so dense chats remain scannable.
      return filled.map((_, i) => i / (n - 1));
    }
    // Interpolate gaps between known anchors (and edges).
    for (let k = 0; k < known.length - 1; k++) {
      const a = known[k];
      const b = known[k + 1];
      const span = b.i - a.i;
      if (span <= 1) continue;
      for (let i = a.i + 1; i < b.i; i++) {
        if (filled[i] > 0) continue;
        const r = (i - a.i) / span;
        filled[i] = a.t + (b.t - a.t) * r;
      }
    }
    // Leading / trailing unknowns → clamp to nearest known.
    for (let i = 0; i < known[0].i; i++) {
      if (!(filled[i] > 0)) filled[i] = known[0].t;
    }
    for (let i = known[known.length - 1].i + 1; i < n; i++) {
      if (!(filled[i] > 0)) filled[i] = known[known.length - 1].t;
    }
    let min = Infinity;
    let max = -Infinity;
    for (const t of filled) {
      if (t > 0 && t < min) min = t;
      if (t > max) max = t;
    }
    if (!(min < Infinity) || !(max > min)) {
      return filled.map((_, i) => i / (n - 1));
    }
    const span = max - min;
    return filled.map((t) => {
      const x = t > 0 ? (t - min) / span : 0;
      // Keep a tiny edge inset so first/last ticks stay hittable inside the track.
      return 0.02 + x * 0.96;
    });
  }

  function railQuestionPreview(c, index = 0) {
    const L = labels();
    const qNorm =
      adapterFor()?.id === 'doubao' ? doubaoCatalogQuestion(c?.question) || c?.question : c?.question;
    const q = stripSpeakerChrome(String(qNorm || '').replace(/\s+/g, ' ').trim());
    if (q) return firstSentence(q, 64);
    // Never echo "第 N 轮" / click-to-load CTA as if it were the prompt.
    if (c?.outlineSlot || c?.pending) {
      return L.unknownQuestion || '…';
    }
    return firstSentence(L.unknownQuestion || `Turn ${index + 1}`, 64);
  }

  /** Filled wall-clock list aligned with rows (interpolated gaps). */
  function railFilledTimes(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const n = list.length;
    if (!n) return [];
    const raw = list.map((c) => candidateTimeMs(c));
    const known = raw
      .map((t, i) => (t > 0 ? { i, t } : null))
      .filter(Boolean);
    const filled = raw.slice();
    if (known.length === 0) return filled;
    // Single stamp: keep a flat clock so we don't invent fake month splits.
    if (known.length === 1) {
      const t = known[0].t;
      for (let i = 0; i < n; i++) filled[i] = t;
      return filled;
    }
    for (let k = 0; k < known.length - 1; k++) {
      const a = known[k];
      const b = known[k + 1];
      const span = b.i - a.i;
      if (span <= 1) continue;
      for (let i = a.i + 1; i < b.i; i++) {
        if (filled[i] > 0) continue;
        filled[i] = a.t + (b.t - a.t) * ((i - a.i) / span);
      }
    }
    for (let i = 0; i < known[0].i; i++) {
      if (!(filled[i] > 0)) filled[i] = known[0].t;
    }
    for (let i = known[known.length - 1].i + 1; i < n; i++) {
      if (!(filled[i] > 0)) filled[i] = known[known.length - 1].t;
    }
    return filled;
  }

  function formatScrubDay(ms) {
    if (!(ms > 0)) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function formatScrubMonth(ms, withYear = false) {
    if (!(ms > 0)) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const m = d.getMonth() + 1;
    if (withYear) return `${String(d.getFullYear()).slice(2)}/${m}`;
    return `${m}月`;
  }

  function formatScrubPrecise(ms) {
    if (!(ms > 0)) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
  }

  function scrubMonthKey(ms) {
    if (!(ms > 0)) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${d.getMonth() + 1}`;
  }

  function scrubDayKey(ms) {
    if (!(ms > 0)) return '';
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  function fidelityApi() {
    return globalThis.LookonContentFidelity || null;
  }

  /** Map outline/live candidate rows → memory upsert messages. */
  function memoryMessagesFromCandidates(list, opts = {}) {
    const F = fidelityApi();
    const out = [];
    const defaultSource = opts.contentSource || (opts.fromApi ? 'api' : opts.fromDom ? 'dom' : 'unknown');
    for (const c of list || []) {
      const turnBase = Number.isInteger(c.outlineIndex)
        ? c.outlineIndex
        : Number.isInteger(c.turnIndex)
          ? c.turnIndex
          : Number.isInteger(c.order)
            ? c.order
            : null;
      const base = turnBase != null ? turnBase * 2 : out.length;
      const q = String(c.question || '').trim();
      const mid = c.messageId ? String(c.messageId) : '';
      // Prefer real ids; then outline; then question fingerprint (not viewport-relative order).
      const pairExt = mid
        ? mid
        : Number.isInteger(c.outlineIndex)
          ? `ol:${c.outlineIndex}`
          : q && q !== '[attachment]'
            ? `q:${memoryExtFingerprint(q)}`
            : null;
      const userTs =
        sourceTimeMs(c?.userCreatedAt ?? c?.createdAt ?? c?.create_time) || candidateDomTimeMs(c) || 0;
      const answerTs =
        sourceTimeMs(c?.answerCreatedAt ?? c?.answerCreateTime ?? c?.answer_create_time) || 0;
      const rowSource =
        c.contentSource ||
        (c.fromApi || c.outlineApi ? 'api' : c.fromDom ? 'dom' : defaultSource);
      const streaming = !!(c.streaming || c.generating || c.pending);
      const completeness = streaming
        ? 'streaming'
        : c.truncated
          ? 'partial'
          : c.contentCompleteness ||
            (c.fromApi || opts.fromApi || rowSource === 'api' ? 'complete' : 'unknown');
      if (q && q !== '[attachment]') {
        const userIds = F?.resolveUserExternalId
          ? F.resolveUserExternalId(c, pairExt)
          : {
              externalId: pairExt
                ? F?.looksLikeNativeMessageId?.(pairExt)
                  ? pairExt
                  : `${pairExt}:user`
                : null,
              legacyExternalIds:
                pairExt && F?.looksLikeNativeMessageId?.(pairExt) ? [`${pairExt}:user`] : [],
            };
        out.push({
          role: 'user',
          content: q,
          externalId: userIds.externalId,
          legacyExternalIds: userIds.legacyExternalIds || [],
          turnIndex: base,
          contentSource: rowSource,
          contentFormat: F?.looksLikeMarkdown?.(q) ? 'markdown' : 'plain',
          contentCompleteness: completeness === 'streaming' ? 'unknown' : completeness,
          ...(completeness === 'complete' ? { complete: true } : {}),
          ...(userTs ? { createdAt: userTs } : {}),
        });
      }
      if (!c.pending || streaming) {
        const a = String(c.text || c.answer || '').trim();
        if (a && a !== q) {
          const aPack = F?.resolveAssistantExternalId
            ? F.resolveAssistantExternalId(c, pairExt, { structured: true })
            : {
                externalId: c.answerMessageId
                  ? String(c.answerMessageId)
                  : pairExt
                    ? `${pairExt}:assistant`
                    : a
                      ? `t:${memoryExtFingerprint(a)}`
                      : null,
                legacyExternalIds: pairExt ? [`${pairExt}:assistant`] : [],
              };
          const aExt = typeof aPack === 'string' ? aPack : aPack?.externalId;
          const legacy =
            typeof aPack === 'object' && aPack
              ? aPack.legacyExternalIds || []
              : pairExt && aExt && aExt !== `${pairExt}:assistant`
                ? [`${pairExt}:assistant`]
                : [];
          const aCreated = answerTs || userTs || 0;
          out.push({
            role: 'assistant',
            content: a,
            externalId: aExt,
            legacyExternalIds: legacy,
            turnIndex: base + 1,
            contentSource: rowSource,
            contentFormat: F?.looksLikeMarkdown?.(a) ? 'markdown' : 'plain',
            contentCompleteness: streaming ? 'streaming' : completeness,
            streaming: streaming || undefined,
            pending: streaming || undefined,
            ...(completeness === 'complete' && !streaming ? { complete: true } : {}),
            ...(aCreated ? { createdAt: aCreated } : {}),
          });
        }
      }
    }
    return out;
  }

  async function runMemorySnapshot({ force = false } = {}) {
    const adapter = adapterFor();
    if (!supportsMemoryAuto(adapter)) return;
    if (!force && !memoryAutoEnabled) return;
    if (memoryWriteInFlight) return;
    const url = location.href;
    const externalId = adapter.conversationId?.(url);
    if (!externalId) return;
    if (memoryLastUrl && memoryLastUrl !== url) {
      memoryLastSnapshotHash = '';
    }
    memoryLastUrl = url;
    // Prefer full conversation outline ∪ live DOM so virtualized history merges in.
    let messages = [];
    try {
      const live = typeof adapter.candidates === 'function' ? adapter.candidates() : [];
      if (
        adapter.id === 'chatgpt' ||
        adapter.id === 'dsh' ||
        adapter.id === 'perplexity' ||
        adapter.id === 'doubao' ||
        adapter.id === 'deepseek' ||
        adapter.id === 'yuanbao'
      ) {
        const outline =
          adapter.id === 'chatgpt'
            ? await fetchChatgptOutline(adapter)
            : adapter.id === 'dsh'
              ? await fetchDshOutline(adapter)
              : adapter.id === 'doubao'
                ? await fetchDoubaoOutline(adapter)
                : adapter.id === 'deepseek'
                  ? await fetchDeepseekOutline(adapter)
                  : adapter.id === 'yuanbao'
                    ? await fetchYuanbaoOutline(adapter)
                    : await fetchPerplexityOutline(adapter);
        if (adapter.id === 'dsh' && outline?.[0]?.nativeDshOutline) {
          // The host rail has only 50/120-character previews. Persist complete
          // mounted messages, never those clipped directory snippets.
          messages = memoryMessagesFromCandidates(
            live.filter((c) => !c.outlineSlot && (c.question || c.text)),
            { fromDom: true, contentSource: 'dom' },
          );
        } else if (outline?.length) {
          messages = memoryMessagesFromCandidates(mergeOutlineWithLive(outline, live), {
            fromApi: true,
            contentSource: 'api',
          });
        } else if (
          adapter.id === 'dsh' ||
          adapter.id === 'perplexity' ||
          adapter.id === 'doubao' ||
          adapter.id === 'deepseek' ||
          adapter.id === 'yuanbao'
        ) {
          const route = timelineSessionKey(adapter);
          if (route !== timelineRoute) resetTimelineMemory(route);
          const seed = live[0]?.node || document.body;
          const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
          const reverse = !!(viewport && isReverseScroller(viewport));
          timelineAccum = mergeMountedWindow(timelineAccum, live, reverse);
          const list = sortTimeline(timelineAccum.slice(), reverse).map((c, i) => ({
            ...c,
            order: i,
            turnIndex: i,
            fromDom: true,
          }));
          messages = memoryMessagesFromCandidates(list, { fromDom: true, contentSource: 'dom' });
        }
      } else {
        // DOM hosts without outline API: grow timelineAccum across scroll/virtualization.
        // Reindex order by array position so viewport-relative candidate.order cannot collide.
        const route = timelineSessionKey(adapter);
        if (route !== timelineRoute) resetTimelineMemory(route);
        const seed = live[0]?.node || document.body;
        const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
        const reverse = !!(viewport && isReverseScroller(viewport));
        timelineAccum = mergeMountedWindow(timelineAccum, live, reverse);
        const list = sortTimeline(timelineAccum.slice(), reverse).map((c, i) => ({
          ...c,
          order: i,
          turnIndex: i,
          fromDom: true,
        }));
        messages = memoryMessagesFromCandidates(list, { fromDom: true, contentSource: 'dom' });
      }
    } catch {
      /* fall back to visible DOM */
    }
    if (!messages.length && typeof adapter.transcriptMessages === 'function') {
      messages = adapter.transcriptMessages();
    }
    if (!messages.length) return;
    // Include completeness/source so streaming→complete (same body) is not deduped away.
    const fingerprint = messages
      .map(
        (m) =>
          `${m.role}:${m.externalId || ''}:${m.contentCompleteness || ''}:${m.contentSource || ''}:${m.content}`,
      )
      .join('\n');
    const snapshotHash = await simpleSnapHash(fingerprint);
    const anyStreaming = messages.some(
      (m) => m.streaming || m.contentCompleteness === 'streaming' || m.pending,
    );
    if (!force) {
      if (snapshotHash === memoryLastSnapshotHash) return;
      if (anyStreaming) {
        // Throttle mid-generation writes; still allow a sparse partial flush.
        if (
          fingerprint === memoryStreamingFp &&
          Date.now() - memoryStreamingFlushAt < MEMORY_STREAMING_THROTTLE_MS
        ) {
          return;
        }
        if (Date.now() - memoryLastWriteAt < MEMORY_STREAMING_THROTTLE_MS) return;
        memoryStreamingFp = fingerprint;
        memoryStreamingFlushAt = Date.now();
      } else if (Date.now() - memoryLastWriteAt < MEMORY_MIN_INTERVAL_MS) {
        return;
      }
    }
    if (location.href !== url) return;
    memoryWriteInFlight = true;
    try {
      const outlineTimes =
        outlineCache?.route === location.pathname ||
        outlineCache?.route === location.pathname + (location.search || '')
          ? outlineCache
          : null;
      const fromMsgs = messages.reduce(
        (acc, m) => {
          const t = sourceTimeMs(m?.createdAt);
          if (!t) return acc;
          if (!acc.createdAt || t < acc.createdAt) acc.createdAt = t;
          if (t > acc.lastActivityAt) acc.lastActivityAt = t;
          return acc;
        },
        { createdAt: 0, lastActivityAt: 0 },
      );
      const createdAt = fromMsgs.createdAt || outlineTimes?.createdAt || undefined;
      const lastActivityAt =
        fromMsgs.lastActivityAt || outlineTimes?.lastActivityAt || createdAt || undefined;
      const timeSource =
        fromMsgs.createdAt || fromMsgs.lastActivityAt
          ? outlineTimes?.timeSource === 'api'
            ? 'api'
            : 'message'
          : outlineTimes?.timeSource || undefined;
      const captureVersion = Date.now();
      for (const m of messages) {
        if (m && m.captureVersion == null) m.captureVersion = captureVersion;
      }
      if (anyStreaming) {
        for (const m of messages) {
          if (m?.role === 'assistant' && !m.contentCompleteness) {
            m.contentCompleteness = 'streaming';
            m.streaming = true;
          }
        }
      }
      try {
        const F = fidelityApi();
        if (F?.bumpQualityStat) {
          const apiN = messages.filter((m) => m.contentSource === 'api').length;
          const domN = messages.filter((m) => m.contentSource === 'dom').length;
          if (apiN) F.bumpQualityStat('apiManuscript', apiN);
          if (domN) F.bumpQualityStat('domFallback', domN);
        }
      } catch {
        /* ignore */
      }
      const out = await runtimeSend({
        type: 'saved:memoryUpsert',
        force: force || undefined,
        conversation: {
          source: 'web',
          platform: adapter.id,
          externalId,
          title: document.title || '',
          sourceUrl: url,
          sourceKind: 'web_snapshot',
          // Reopen / live page: merge-upgrade existing rows (P2.1); never clear-all.
          captureIntent: 'reopen_backfill',
          completeness: 'partial',
          ...(createdAt ? { createdAt } : {}),
          ...(lastActivityAt ? { lastActivityAt } : {}),
          ...(timeSource ? { timeSource } : {}),
        },
        messages,
      });
      if (out?.ok && !out.skipped) {
        memoryLastSnapshotHash = snapshotHash;
        memoryLastWriteAt = Date.now();
        if (!anyStreaming) {
          memoryStreamingFp = '';
        }
        // Intentionally memoryUpsert only → 会话. 单条收藏 stays manual per-reply.
      }
    } finally {
      memoryWriteInFlight = false;
    }
  }

  /** Panel「立即同步」: push current chat DOM into 会话 even if auto-web is off. */
  async function forceMemorySnapshot() {
    const adapter = adapterFor();
    if (!supportsMemoryAuto(adapter)) return { ok: false, skipped: true, reason: 'unsupported' };
    active = true;
    memoryLastSnapshotHash = '';
    memoryLastWriteAt = 0;
    await runMemorySnapshot({ force: true });
    return { ok: true, platform: adapter.id };
  }

  function flushMemoryOnLeave() {
    try {
      if (!supportsMemoryAuto(adapterFor()) || !memoryAutoEnabled) return;
      // Best-effort: persist in-flight streaming answer before tab close / hide.
      memoryLastSnapshotHash = '';
      memoryStreamingFlushAt = 0;
      runMemorySnapshot({ force: true }).catch(() => {});
    } catch {
      /* ignore */
    }
  }

  function startMemoryWatch() {
    stopMemoryWatch();
    const adapter = adapterFor();
    if (!supportsMemoryAuto(adapter)) return;
    // Web DOM → sessions is always on (no user toggle).
    memoryAutoEnabled = true;
    try {
      scheduleMemorySnapshot();
      try {
        memoryObs = new MutationObserver(() => scheduleMemorySnapshot());
        memoryObs.observe(document.body, { childList: true, subtree: true, characterData: true });
      } catch {
        /* ignore */
      }
      try {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') flushMemoryOnLeave();
        });
        window.addEventListener('pagehide', flushMemoryOnLeave);
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }

  function hideTip(delay = 0, opts = {}) {
    if (delay > 0) {
      scheduleTipHide(delay);
      return;
    }
    cancelTipHide();
    // Hover leave paths must not close while pinned / still in the rail/tip zone.
    // Explicit actions (总结/翻译/提问/Esc/点外侧) pass { force: true }.
    if (!opts.force && (railPaintLock || railZoneHot || catalogPinned || catalogIsOpen())) return;
    railZoneHot = false;
    catalogPinned = false;
    const tip = ui?.tip;
    if (!tip) return;
    tip.classList.remove('is-on', 'is-catalog');
    try {
      ui?.host?.classList.remove('is-catalog-open');
    } catch {
      /* ignore */
    }
    tip.hidden = true;
    tip.replaceChildren();
    tip.style.top = '';
    tip.style.bottom = '';
    tip.style.transform = '';
    tip.style.height = '';
    tip.style.maxHeight = '';
    tip.style.minHeight = '';
    railTipIndex = -1;
    catalogCtl = null;
  }

  function firstSentence(text, max = 72) {
    const raw = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return '';
    // Cut on CJK/strong terminators, or `.!?` only when they end a sentence
    // (not mid-URL like https://github.com/…).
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
        // Keep https://github.com/… intact; allow "end. Next"
        if (/[.!?]/.test(ch) && (next === '' || /\s/.test(next)) && /[^\s./:]/.test(prev)) {
          cut = i;
          break;
        }
      }
    }
    // Full first sentence keeps its terminator; ellipsis only when max-clipped.
    if (cut >= 0 && cut < max) {
      return raw.slice(0, cut + (/[。！？.!?]/.test(raw[cut]) ? 1 : 0));
    }
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max).replace(/\s+$/, '')}…`;
  }

  /** Catalog directory title — keep the full prompt; CSS line-clamp does visual trim. */
  function catalogQuestionTitle(text, max = 240) {
    const raw = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return '';
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max).replace(/\s+$/, '')}…`;
  }

  function clipPreview(text, max) {
    const raw = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return '';
    if (raw.length <= max) return raw;
    return `${raw.slice(0, max).replace(/\s+$/, '')}…`;
  }

  function answerPreview(c, max = 120) {
    const aText = String(c?.text || '')
      .replace(/\s+/g, ' ')
      .trim();
    const qText = String(c?.question || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!aText || aText === qText) return c?.pending ? '…' : '';
    return clipPreview(aText, max);
  }

  function fillCatalogRowBody(row, c, expanded) {
    if (!row || !c) return;
    const L = labels();
    // Prefer outlineIndex (API chronology) over a stale dims.turn left after a bad merge.
    const turn = Number.isInteger(c.outlineIndex)
      ? c.outlineIndex + 1
      : Number.isInteger(c.dims?.turn)
        ? c.dims.turn
        : null;
    let turnEl = row.querySelector('.tip-row-turn');
    if (turn != null) {
      if (!turnEl) {
        turnEl = document.createElement('span');
        turnEl.className = 'tip-row-turn';
        row.prepend(turnEl);
      }
      turnEl.textContent = fill(L.turn || 'Turn {n}', { n: turn });
    } else if (turnEl) {
      turnEl.remove();
    }

    let qEl = row.querySelector('.tip-row-q');
    if (!qEl) {
      qEl = document.createElement('p');
      qEl.className = 'tip-row-q';
      row.append(qEl);
    }
    const qNorm =
      adapterFor()?.id === 'doubao' ? doubaoCatalogQuestion(c.question) || c.question : c.question;
    const qRaw = stripSpeakerChrome(qNorm) || '';
    // Directory lists questions only — AI reply lives in the left tip-detail pane.
    // Prefer full prompt + CSS line-clamp; firstSentence(96) clipped URLs at "." and titles mid-phrase.
    // Empty / not-yet-mounted turns: keep the row quiet (turn badge already says 第 N 轮).
    // Never put answerPending CTA here — that belongs in the left detail pane only.
    if (qRaw) {
      qEl.textContent = catalogQuestionTitle(qRaw);
      row.classList.remove('is-slot');
    } else {
      qEl.textContent = '…';
      row.classList.add('is-slot');
    }
    // No native title tooltip — browser tooltips steal hover and feel like flicker.
    row.removeAttribute('title');
    row.querySelector('.tip-row-a')?.remove();
  }

  /** Bookmark + copy + common commands on the highlighted catalog row. */
  function mountCatalogRowActs(row, c) {
    if (!row || !c) return;
    const L = labels();
    let acts = row.querySelector('.tip-acts');
    if (!acts) {
      acts = document.createElement('div');
      acts.className = 'tip-acts';
      row.append(acts);
    } else {
      acts.replaceChildren();
    }

    const mk = (label, onClick, primary) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      if (primary) btn.className = 'primary';
      btn.textContent = label;
      // pointerdown: cancel tip hide; do NOT preventDefault (that suppresses click).
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (tipHideTimer) {
          clearTimeout(tipHideTimer);
          tipHideTimer = 0;
        }
      });
      btn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        jumpGen += 1;
        btn.disabled = true;
        try {
          await onClick();
        } catch (err) {
          toast(L[err.message] || L.copyFailed || L.failed || 'Failed');
        } finally {
          btn.disabled = false;
        }
      };
      return btn;
    };

    const handlers = {
      bookmark: {
        labelKey: 'bookmark',
        label: L.bookmark || L.save || 'Save',
        primary: true,
        run: async () => {
          const out = await saveCandidate(c);
          toast(L[out.duplicate ? 'duplicate' : 'success'] || 'Saved');
          jumpToCandidate(c, { silent: true });
        },
      },
      copy: {
        labelKey: 'copy',
        label: L.copy || 'Copy',
        run: async () => {
          await copyText(extractCopyPayload(c));
          toast(L.copied || 'Copied');
        },
      },
      summarize: {
        labelKey: 'cmdSummarize',
        label: L.cmdSummarize || '总结',
        run: async () => {
          await runtimeFab('summarize');
          hideTip(0, { force: true });
        },
      },
      translate: {
        labelKey: 'cmdTranslate',
        label: L.cmdTranslate || '翻译',
        run: async () => {
          await runtimeFab('translate');
          hideTip(0, { force: true });
        },
      },
      shot: {
        labelKey: 'cmdScreenshot',
        label: L.cmdScreenshot || '截图',
        run: async () => {
          await runtimeFab('screenshot');
          hideTip(0, { force: true });
        },
      },
      ask: {
        labelKey: 'cmdAsk',
        label: L.cmdAsk || '提问',
        run: async () => {
          await runtimeFab('ask');
          hideTip(0, { force: true });
        },
      },
    };

    /** Stock act labels across locales — ignore so UI lang switch wins over old renames. */
    function isStockActLabel(key, text) {
      const s = String(text || '').trim();
      if (!s || !key || !LookonSavedStrings) return false;
      return Object.keys(LookonSavedStrings).some((code) => {
        const pack = LookonSavedStrings[code];
        return pack && pack[key] === s;
      });
    }

    const layout = catalogActsForCurrentAgent();
    let primaryUsed = false;
    layout.forEach((item) => {
      if (!item || item.visible === false) return;
      if (isCatalogTplIdLocal(item.id)) {
        const label = item.label || item.id.slice(4);
        acts.append(
          mk(label, async () => {
            await runtimeFab('prompt_by_id', { tplId: item.id.slice(4), label });
            hideTip(0, { force: true });
          }, false),
        );
        return;
      }
      const def = handlers[item.id];
      if (!def) return;
      const primary = !!def.primary && !primaryUsed;
      if (primary) primaryUsed = true;
      const custom = String(item.label || '').trim();
      const label =
        custom && !isStockActLabel(def.labelKey, custom) ? custom : def.label;
      acts.append(mk(label, def.run, primary));
    });
  }

  function clearCatalogRowActs(catalog) {
    catalog?.querySelectorAll('.tip-acts').forEach((el) => el.remove());
  }

  /** Quote one timeline turn for sidepanel selection_ask (Q+A, capped). */
  function quoteTurnText(c) {
    const L = labels();
    const q = stripSpeakerChrome(c?.question);
    const a = stripSpeakerChrome(c?.text);
    const qMark = L.quoteQ || 'Q:';
    const aMark = L.quoteA || 'A:';
    const body = [q ? `${qMark}${q}` : '', a && a !== q ? `${aMark}${a}` : '']
      .filter(Boolean)
      .join('\n\n');
    return body.slice(0, 8000);
  }

  async function quoteTurnToAi(c, prompt) {
    const selection = quoteTurnText(c);
    if (!selection) throw Error('empty');
    const q = String(prompt || '').trim();
    const L = labels();
    const out = await runtimeSend({
      type: 'selection_ask',
      payload: {
        selection,
        prompt: q,
        label: q || L.askQuote || 'Ask Lookon',
        draft: !q,
      },
    });
    if (!out?.ok) throw Error(out?.error || 'failed');
    return out;
  }

  /** Thumb-only scrollbar: invisible until scroll; thumb shrinks while pressed. */
  function bindLightScroll(el) {
    if (!el) return;
    let hideTimer = 0;
    const bump = () => {
      el.classList.add('is-scrolling');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => el.classList.remove('is-scrolling'), 900);
    };
    const onThumbEdge = (e) => {
      const rect = el.getBoundingClientRect();
      return rect.right - e.clientX < 14;
    };
    el.addEventListener('wheel', bump, { passive: true });
    el.addEventListener('touchmove', bump, { passive: true });
    el.addEventListener('scroll', bump, { passive: true });
    el.addEventListener('pointerdown', (e) => {
      if (!onThumbEdge(e)) return;
      bump();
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

  /**
   * In-place focus when catalog tip is already open — avoids tip.replaceChildren flicker.
   * Default: do NOT auto-scroll the directory (hover/timeline browse). Pass
   * { scrollCatalog: true } for intentional click / scrub jumps.
   */
  function focusCatalogPeek(focusIndex, opts = {}) {
    if (!railRows.length) return;
    cancelTipHide();
    railZoneHot = true;
    catalogPinned = true;
    const focus = Math.max(
      0,
      Math.min(railRows.length - 1, focusIndex >= 0 ? focusIndex : railActive),
    );
    if (!catalogIsOpen()) {
      openCatalogPeek(focus);
      return;
    }
    railTipIndex = focus;
    try {
      catalogCtl.paintFocus(focus, {
        soft: true,
        scrollCatalog: opts.scrollCatalog === true,
        scrollRail: false,
        followRail: opts.followRail !== false,
      });
    } catch {
      openCatalogPeek(focus);
    }
  }

  /** First open: build tip DOM once. */
  function openCatalogPeek(focusIndex) {
    const box = ensureUi();
    const tip = box?.tip;
    if (!tip || !railRows.length) return;
    cancelTipHide();
    // Pin immediately — tip can appear under a stationary cursor without pointerenter,
    // and hover-leave must not blank the preview while the user is reading it.
    railZoneHot = true;
    catalogPinned = true;
    const L = labels();
    const focus = Math.max(
      0,
      Math.min(railRows.length - 1, focusIndex >= 0 ? focusIndex : railActive),
    );
    railTipIndex = focus;
    tip.classList.add('is-catalog');
    try {
      ui?.host?.classList.add('is-catalog-open');
    } catch {
      /* ignore */
    }
    // Pin catalog dock immediately — never inherit browse-tip top:50% + translateY(-50%).
    // Scrub is in-flow above tip-body (not absolute overlay).
    tip.style.bottom = 'auto';
    tip.style.transform = 'none';
    tip.style.height = 'min(78vh, 640px)';
    tip.style.maxHeight = 'min(78vh, 640px)';
    tip.style.minHeight = 'min(78vh, 640px)';
    if (!tip.style.top) {
      tip.style.top = 'max(72px, calc((100vh - min(78vh, 640px)) / 2))';
    }
    // Prefer CSS (:host[data-native-rail]) so DSH native turn-nav keeps a clear gap.
    // Inline right would override the host attribute rule and re-overlap the page rail.
    syncHostAdapterChrome();
    tip.style.right = ui?.host?.dataset?.nativeRail === '1' ? '102px' : '72px';

    const head = document.createElement('div');
    head.className = 'tip-head';
    const kicker = document.createElement('p');
    kicker.className = 'tip-kicker';
    kicker.textContent = fill(L.timelineCount || L.pickAnswer || '{n}', {
      n: railRows.length,
    });
    // Per-reply bookmarks only — use each row's 「收藏」; no batch 全部收藏.
    head.append(kicker);

    // Outer top timeline — filters on bar; results in a separate narrow panel.
    const scrub = document.createElement('div');
    scrub.className = 'tip-scrub';
    scrub.setAttribute('role', 'slider');
    scrub.setAttribute('aria-label', L.pickAnswer || L.saveLatest || 'Timeline');
    scrub.setAttribute('aria-valuemin', '1');
    scrub.setAttribute('aria-valuemax', String(railRows.length));

    const scrubHead = document.createElement('div');
    scrubHead.className = 'tip-scrub-head';
    const scrubPreview = document.createElement('div');
    scrubPreview.className = 'tip-scrub-preview';
    const scrubFind = document.createElement('button');
    scrubFind.type = 'button';
    scrubFind.className = 'tip-scrub-find';
    scrubFind.textContent = L.filterSearch || L.search || '筛选搜索';
    scrubHead.append(scrubPreview, scrubFind);
    const jumpBanner = document.createElement('div');
    jumpBanner.className = 'tip-jump-banner';
    jumpBanner.setAttribute('role', 'status');
    jumpBanner.innerHTML =
      '<div class="tip-jump-banner-row">' +
      '<span class="lookon-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span class="tip-jump-banner-text"></span>' +
      '<span class="tip-jump-banner-pct" aria-hidden="true"></span>' +
      '</div>' +
      '<span class="tip-jump-banner-bar" aria-hidden="true"><i></i></span>';
    const jumpBannerText = jumpBanner.querySelector('.tip-jump-banner-text');
    const jumpBannerPct = jumpBanner.querySelector('.tip-jump-banner-pct');
    const jumpBannerBar = jumpBanner.querySelector('.tip-jump-banner-bar > i');

    const scrubFilters = document.createElement('div');
    scrubFilters.className = 'tip-scrub-filters';
    const popFilters = document.createElement('div');
    popFilters.className = 'tip-scrub-filters-dates';
    const selYear = document.createElement('select');
    selYear.setAttribute('aria-label', L.allYears || '年');
    const selMonth = document.createElement('select');
    selMonth.setAttribute('aria-label', L.allMonths || '月');
    const selDay = document.createElement('select');
    selDay.setAttribute('aria-label', L.allDays || '日');
    popFilters.append(selYear, selMonth, selDay);

    const popTypeSeg = document.createElement('div');
    popTypeSeg.className = 'tip-scrub-seg';
    popTypeSeg.setAttribute('aria-label', L.contentType || '内容类型');
    const typeOpts = [
      { id: 'all', label: L.all || '全部' },
      { id: 'user', label: L.userQuestionsShort || '提问' },
      { id: 'ai', label: L.aiRepliesShort || '回复' },
    ];
    let contentType = 'all';
    typeOpts.forEach((opt) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.type = opt.id;
      b.textContent = opt.label;
      if (opt.id === 'all') b.className = 'is-on';
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        contentType = opt.id;
        popTypeSeg.querySelectorAll('button').forEach((x) => {
          x.classList.toggle('is-on', x.dataset.type === contentType);
        });
        paintSearchResults();
      });
      popTypeSeg.append(b);
    });

    const scrubInput = document.createElement('input');
    scrubInput.type = 'search';
    scrubInput.className = 'tip-scrub-filters-search';
    scrubInput.placeholder = L.searchAskedAi || '搜索我问过 AI 的内容';
    const scrubFilterActs = document.createElement('div');
    scrubFilterActs.className = 'tip-scrub-filters-acts';
    const scrubClear = document.createElement('button');
    scrubClear.type = 'button';
    scrubClear.className = 'is-clear';
    scrubClear.textContent = L.clear || '清空';
    const scrubClose = document.createElement('button');
    scrubClose.type = 'button';
    scrubClose.className = 'is-apply';
    scrubClose.textContent = L.done || '完成';
    scrubFilterActs.append(scrubClear, scrubClose);
    scrubFilters.append(popFilters, popTypeSeg, scrubInput, scrubFilterActs);

    const scrubAxis = document.createElement('div');
    scrubAxis.className = 'tip-scrub-axis';
    const scrubTrack = document.createElement('div');
    scrubTrack.className = 'tip-scrub-track';
    const scrubFill = document.createElement('i');
    scrubFill.className = 'tip-scrub-fill';
    scrubFill.setAttribute('aria-hidden', 'true');
    const scrubMarks = document.createElement('div');
    scrubMarks.className = 'tip-scrub-marks';
    scrubMarks.setAttribute('aria-hidden', 'true');
    const scrubScale = document.createElement('div');
    scrubScale.className = 'tip-scrub-scale';
    scrubScale.setAttribute('aria-hidden', 'true');
    const scrubTip = document.createElement('div');
    scrubTip.className = 'tip-scrub-tip';
    scrubTip.setAttribute('aria-hidden', 'true');
    const scrubThumb = document.createElement('i');
    scrubThumb.className = 'tip-scrub-thumb';
    scrubTrack.append(scrubFill, scrubMarks, scrubThumb, scrubTip);
    scrubAxis.append(scrubTrack, scrubScale);

    // Filters on scrub; matched rows show in tip-catalog (no separate results popup).
    scrub.append(jumpBanner, scrubHead, scrubFilters, scrubAxis);

    const nTurns = railRows.length;
    const scrubTimes = railFilledTimes(railRows);
    // Progress axis = turn index (full conversation). Pad edges for precise click.
    const indexPct = (i) =>
      nTurns <= 1 ? 0 : (Math.max(0, Math.min(nTurns - 1, i)) / (nTurns - 1)) * 100;
    const indexFromRatio = (ratio) => {
      if (nTurns <= 1) return 0;
      // Equal bins across the track — more precise than round() near edges.
      const i = Math.floor(Math.min(0.999999, Math.max(0, ratio)) * nTurns);
      return Math.min(nTurns - 1, Math.max(0, i));
    };

    const dayBuckets = [];
    {
      let dCur = null;
      let lastDk = '';
      for (let i = 0; i < nTurns; i++) {
        const ms = scrubTimes[i] || 0;
        const dk = scrubDayKey(ms) || lastDk || `t:${i}`;
        lastDk = dk;
        if (!dCur || dCur.key !== dk) {
          dCur = {
            key: dk,
            label: formatScrubDay(ms) || fill(L.turn || 'Turn {n}', { n: i + 1 }),
            year: ms > 0 ? new Date(ms).getFullYear() : 0,
            month: ms > 0 ? new Date(ms).getMonth() + 1 : 0,
            day: ms > 0 ? new Date(ms).getDate() : 0,
            firstIdx: i,
            lastIdx: i,
            count: 1,
            ms,
          };
          dayBuckets.push(dCur);
        } else {
          dCur.lastIdx = i;
          dCur.count += 1;
        }
      }
    }
    let hoverIdx = focus;
    let searchHits = [];
    let popOpen = false;
    /** Set after tip-catalog rows are mounted — filter paints into the directory. */
    let catalogFilterHost = null;

    const setThumbPct = (pct) => {
      scrubThumb.style.left = `${pct}%`;
    };

    const setFillRange = (fromPct, toPct) => {
      const a = Math.max(0, Math.min(100, Number(fromPct) || 0));
      const b = Math.max(0, Math.min(100, Number(toPct) || 0));
      const left = Math.min(a, b);
      const width = Math.max(Math.abs(b - a), scrub.classList.contains('is-jumping') ? 1.2 : 0);
      scrubFill.style.left = `${left}%`;
      scrubFill.style.width = `${width}%`;
    };

    /**
     * Drive the horizontal timeline during a multi-turn jump:
     * thumb + green fill track progress from the start turn toward the target.
     */
    const handsOffHint =
      L.jumpHandsOff ||
      '不用动鼠标，「过目」正在自动完成跳转';

    const setJumpProgress = (opts = {}) => {
      if (opts.active === false) {
        scrub.classList.remove('is-jumping');
        if (jumpBannerText) jumpBannerText.textContent = '';
        if (jumpBannerPct) jumpBannerPct.textContent = '';
        if (jumpBannerBar) jumpBannerBar.style.width = '0%';
        if (opts.landed && Number.isInteger(opts.index)) {
          const i = Math.max(0, Math.min(nTurns - 1, opts.index));
          hoverIdx = i;
          const pct = indexPct(i);
          setThumbPct(pct);
          setFillRange(0, pct);
          scrubPreview.textContent =
            opts.text ||
            railQuestionPreview(railRows[i], i) ||
            fill(L.turn || 'Turn {n}', { n: i + 1 });
          scrub.setAttribute('aria-valuenow', String(i + 1));
          scrub.classList.remove('is-landed');
          void scrub.offsetWidth;
          scrub.classList.add('is-landed');
          setTimeout(() => scrub.classList.remove('is-landed'), 480);
        } else {
          setFillRange(0, 0);
        }
        scrubTip.classList.remove('is-on');
        return;
      }
      scrub.classList.add('is-jumping');
      scrub.classList.remove('is-landed');
      const from = Math.max(
        0,
        Math.min(nTurns - 1, Number.isInteger(opts.from) ? opts.from : hoverIdx),
      );
      const to = Math.max(
        0,
        Math.min(nTurns - 1, Number.isInteger(opts.to) ? opts.to : from),
      );
      const ratio = Math.max(0, Math.min(1, Number(opts.ratio) || 0));
      const i = Number.isInteger(opts.index)
        ? Math.max(0, Math.min(nTurns - 1, opts.index))
        : Math.round(from + (to - from) * ratio);
      hoverIdx = i;
      const pct = indexPct(i);
      const fromPct = indexPct(from);
      setThumbPct(pct);
      setFillRange(fromPct, pct);
      scrub.setAttribute('aria-valuenow', String(i + 1));
      const turn = Number.isInteger(railRows[i]?.outlineIndex)
        ? railRows[i].outlineIndex + 1
        : i + 1;
      const pctLabel = Math.round(ratio * 100);
      // One status surface only: banner = hands-off + %. Preview = destination
      // turn/question. Scrub tip stays off — thumb + fill already show position.
      if (jumpBannerText) {
        jumpBannerText.textContent = opts.banner || handsOffHint;
      }
      if (jumpBannerPct) jumpBannerPct.textContent = `${pctLabel}%`;
      if (jumpBannerBar) jumpBannerBar.style.width = `${pctLabel}%`;
      const destPreview =
        railQuestionPreview(railRows[i], i) ||
        fill(L.turn || 'Turn {n}', { n: turn });
      scrubPreview.textContent = opts.preview || destPreview;
      scrubTip.classList.remove('is-on');
      scrubTip.textContent = '';
    };

    const paintMarks = () => {
      scrubMarks.replaceChildren();
      if (nTurns <= 0) return;
      // Sparse day-boundary ticks only (Apple-style scrub) — never a dense waveform.
      const maxTicks = 12;
      let picks = dayBuckets.map((d) => d.firstIdx);
      if (!picks.length) picks = [0];
      if (picks[picks.length - 1] !== nTurns - 1) picks.push(nTurns - 1);
      if (picks.length > maxTicks) {
        const slim = [];
        for (let k = 0; k < maxTicks; k++) {
          slim.push(picks[Math.round((k * (picks.length - 1)) / Math.max(1, maxTicks - 1))]);
        }
        picks = [...new Set(slim)];
      }
      picks.forEach((i) => {
        const tick = document.createElement('i');
        if (i === 0 || i === nTurns - 1) tick.className = 'is-edge';
        tick.style.left = `${indexPct(i)}%`;
        scrubMarks.append(tick);
      });
    };

    const paintScale = () => {
      scrubScale.replaceChildren();
      const steps = Math.min(6, Math.max(2, nTurns));
      let lastLeft = -Infinity;
      for (let k = 0; k < steps; k++) {
        const i = Math.round((k * (nTurns - 1)) / Math.max(1, steps - 1));
        const pct = indexPct(i);
        if (pct - lastLeft < 8) continue;
        lastLeft = pct;
        const ms = scrubTimes[i] || 0;
        const el = document.createElement('span');
        el.textContent = formatScrubDay(ms) || fill(L.turn || '{n}', { n: i + 1 });
        el.style.left = `${pct}%`;
        scrubScale.append(el);
      }
    };

    const previewIndex = (idx, opts = {}) => {
      const i = Math.max(0, Math.min(nTurns - 1, idx));
      if (opts.force !== true && i === hoverIdx && opts.showTip !== false) {
        scrubTip.classList.add('is-on');
        return i;
      }
      catalogPinned = true;
      railZoneHot = true;
      hoverIdx = i;
      const ms = scrubTimes[i] || candidateTimeMs(railRows[i]);
      const turn = Number.isInteger(railRows[i]?.outlineIndex)
        ? railRows[i].outlineIndex + 1
        : i + 1;
      scrubPreview.textContent =
        opts.previewText ||
        railQuestionPreview(railRows[i], i) ||
        fill(L.turn || 'Turn {n}', { n: turn });
      scrub.setAttribute('aria-valuenow', String(i + 1));
      const pct = indexPct(i);
      setThumbPct(pct);
      if (opts.showTip !== false) {
        const precise = formatScrubPrecise(ms);
        scrubTip.textContent = precise
          ? `${precise} · ${fill(L.turn || 'Turn {n}', { n: turn })}`
          : fill(L.turn || 'Turn {n}', { n: turn });
        // Keep tip inside the card horizontally.
        const tipPct = Math.min(92, Math.max(8, pct));
        scrubTip.style.left = `${tipPct}%`;
        scrubTip.classList.add('is-on');
      } else {
        scrubTip.classList.remove('is-on');
      }
      return i;
    };

    const syncScrub = (idx, opts = {}) =>
      previewIndex(idx, {
        showTip: !!opts.showTip,
        force: true,
        previewText: opts.previewText,
      });

    const commitIndex = (idx) => {
      const i = Math.max(0, Math.min(nTurns - 1, idx));
      scrubTip.classList.remove('is-on');
      // Force catalog scroll + page jump for precise landing.
      activateRailIndex(i, { jump: true, scrollCatalog: true });
      previewIndex(i, { showTip: false, force: true });
      // After Doubao reveal, re-scroll catalog once more when answer paints.
      requestAnimationFrame(() => {
        try {
          catalogCtl?.paintFocus?.(i, {
            soft: true,
            scrollCatalog: true,
            scrollRail: true,
            followRail: true,
          });
        } catch {
          /* ignore */
        }
      });
    };

    const scrubRatioFromClientX = (clientX) => {
      const rect = scrubTrack.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      // Inset by half-thumb so first/last turns are clickable.
      const pad = Math.min(10, rect.width * 0.02);
      const w = Math.max(1, rect.width - pad * 2);
      return Math.min(1, Math.max(0, (clientX - rect.left - pad) / w));
    };

    const scrubToClientX = (clientX, opts = {}) => {
      const i = indexFromRatio(scrubRatioFromClientX(clientX));
      catalogPinned = true;
      railZoneHot = true;
      if (opts.commit) {
        commitIndex(i);
        return i;
      }
      previewIndex(i, { showTip: true });
      return i;
    };

    let scrubDrag = false;
    let scrubDownX = 0;
    let scrubDownIdx = -1;
    scrubTrack.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      scrubDrag = true;
      scrubDownX = e.clientX;
      scrub.classList.add('is-scrubbing');
      catalogPinned = true;
      try {
        scrubTrack.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      scrubDownIdx = scrubToClientX(e.clientX, { commit: false });
    });
    scrubTrack.addEventListener('pointermove', (e) => {
      if (!scrubDrag) {
        // Hover preview without drag.
        if (e.buttons) return;
        scrubToClientX(e.clientX, { commit: false });
        return;
      }
      e.preventDefault();
      scrubToClientX(e.clientX, { commit: false });
    });
    scrubTrack.addEventListener('pointerleave', () => {
      if (!scrubDrag) scrubTip.classList.remove('is-on');
    });
    const endScrubDrag = (e) => {
      if (!scrubDrag) return;
      scrubDrag = false;
      scrub.classList.remove('is-scrubbing');
      try {
        if (e && e.pointerId != null) scrubTrack.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      const moved = e?.clientX != null ? Math.abs(e.clientX - scrubDownX) : 0;
      // Click (little move): commit the down index for precise jump.
      // Drag: commit the release position.
      if (moved < 5 && scrubDownIdx >= 0) commitIndex(scrubDownIdx);
      else if (e?.clientX != null) scrubToClientX(e.clientX, { commit: true });
      else commitIndex(hoverIdx);
    };
    scrubTrack.addEventListener('pointerup', endScrubDrag);
    scrubTrack.addEventListener('pointercancel', endScrubDrag);
    scrub.addEventListener('pointerenter', () => {
      railZoneHot = true;
      catalogPinned = true;
      cancelTipHide();
    });

    const setPopOpen = (on) => {
      popOpen = !!on;
      scrub.classList.toggle('is-find-open', popOpen);
      scrubFind.classList.toggle('is-on', popOpen);
      scrubTip.classList.remove('is-on');
      paintSearchResults();
      if (popOpen) {
        try {
          scrubInput.focus();
        } catch {
          /* ignore */
        }
      }
    };

    scrubFind.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setPopOpen(!popOpen);
    });
    scrubClose.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      setPopOpen(false);
    });

    // --- Filters on scrub bar; hits shown in tip-catalog ---
    const ALL = '';
    const fillSelect = (sel, items, allLabel) => {
      sel.replaceChildren();
      const optAll = document.createElement('option');
      optAll.value = ALL;
      optAll.textContent = allLabel;
      sel.append(optAll);
      items.forEach((it) => {
        const opt = document.createElement('option');
        opt.value = String(it.value);
        opt.textContent = it.label;
        sel.append(opt);
      });
    };
    const years = [...new Set(dayBuckets.map((d) => d.year).filter((y) => y > 0))].sort(
      (a, b) => a - b,
    );
    fillSelect(
      selYear,
      years.map((y) => ({ value: y, label: `${y}` })),
      L.allYears || '全部年',
    );
    const refreshMonthDayOptions = () => {
      const y = selYear.value ? Number(selYear.value) : 0;
      const months = [
        ...new Set(
          dayBuckets
            .filter((d) => d.month > 0 && (!y || d.year === y))
            .map((d) => d.month),
        ),
      ].sort((a, b) => a - b);
      const prevM = selMonth.value;
      fillSelect(
        selMonth,
        months.map((m) => ({ value: m, label: `${m}月` })),
        L.allMonths || '全部月',
      );
      if (months.some((m) => String(m) === prevM)) selMonth.value = prevM;
      const m = selMonth.value ? Number(selMonth.value) : 0;
      const days = dayBuckets.filter(
        (d) => d.day > 0 && (!y || d.year === y) && (!m || d.month === m),
      );
      const prevD = selDay.value;
      fillSelect(
        selDay,
        days.map((d) => ({ value: d.key, label: d.label })),
        L.allDays || '全部日',
      );
      if (days.some((d) => d.key === prevD)) selDay.value = prevD;
    };
    refreshMonthDayOptions();
    selYear.addEventListener('change', () => {
      refreshMonthDayOptions();
      paintSearchResults();
    });
    selMonth.addEventListener('change', () => {
      refreshMonthDayOptions();
      paintSearchResults();
    });
    selDay.addEventListener('change', () => paintSearchResults());

    const rowMatchesFilters = (i) => {
      const c = railRows[i];
      if (!c) return false;
      const ms = scrubTimes[i] || candidateTimeMs(c);
      const y = selYear.value ? Number(selYear.value) : 0;
      const m = selMonth.value ? Number(selMonth.value) : 0;
      const dk = selDay.value || '';
      if (y && !(ms > 0 && new Date(ms).getFullYear() === y)) return false;
      if (m && !(ms > 0 && new Date(ms).getMonth() + 1 === m)) return false;
      if (dk && scrubDayKey(ms) !== dk) return false;
      const q = String(scrubInput.value || '').trim().toLowerCase();
      const question = String(c.question || '').toLowerCase();
      const answer = String(c.text || c.answer || '').toLowerCase();
      if (contentType === 'user') {
        if (q && !question.includes(q)) return false;
        return true;
      }
      if (contentType === 'ai') {
        if (q && !answer.includes(q)) return false;
        return Boolean(answer);
      }
      if (q && !question.includes(q) && !answer.includes(q)) return false;
      return true;
    };

    const paintSearchResults = () => {
      searchHits = [];
      for (let i = 0; i < nTurns; i++) {
        if (rowMatchesFilters(i)) searchHits.push(i);
      }
      const host = catalogFilterHost;
      const q = String(scrubInput.value || '').trim();
      const hasFilter =
        !!(q || selYear.value || selMonth.value || selDay.value || contentType !== 'all');
      if (host) {
        const hitSet = new Set(searchHits);
        host.querySelectorAll('.tip-row').forEach((row) => {
          const i = Number(row.dataset.railI);
          // Find mode: hide non-hits. Exit find: show full directory again.
          row.hidden = popOpen ? !hitSet.has(i) : false;
        });
        host.classList.toggle('is-filtering', popOpen);
      }
      if (popOpen) {
        kicker.textContent = searchHits.length
          ? fill(L.searchHitCount || '共 {n} 条', { n: searchHits.length })
          : hasFilter
            ? L.noSearchHits || '无匹配结果'
            : fill(L.timelineCount || '{n}', { n: nTurns });
      } else {
        kicker.textContent = fill(L.timelineCount || L.pickAnswer || '{n}', {
          n: nTurns,
        });
      }
    };

    scrubClear.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      selYear.value = ALL;
      refreshMonthDayOptions();
      selMonth.value = ALL;
      selDay.value = ALL;
      scrubInput.value = '';
      contentType = 'all';
      popTypeSeg.querySelectorAll('button').forEach((x) => {
        x.classList.toggle('is-on', x.dataset.type === 'all');
      });
      paintSearchResults();
    });
    scrubInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        paintSearchResults();
        if (searchHits.length) commitIndex(searchHits[0]);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setPopOpen(false);
      }
    });
    scrubInput.addEventListener('input', () => {
      // Live filter list while typing — does not jump until Enter/row click.
      paintSearchResults();
    });
    scrubInput.addEventListener('click', (e) => e.stopPropagation());
    scrubFilters.addEventListener('pointerdown', (e) => e.stopPropagation());

    // Boot.
    paintMarks();
    paintScale();
    {
      const targetPct = indexPct(focus);
      hoverIdx = focus;
      scrubPreview.textContent =
        railQuestionPreview(railRows[focus], focus) ||
        fill(L.turn || 'Turn {n}', { n: focus + 1 });
      scrub.setAttribute('aria-valuenow', String(focus + 1));
      scrubThumb.style.transition = 'none';
      setThumbPct(0);
      requestAnimationFrame(() => {
        scrub.classList.add('is-ready');
        scrubThumb.style.transition = '';
        setThumbPct(targetPct);
      });
    }

    const catalog = document.createElement('div');
    catalog.className = 'tip-catalog';
    catalog.setAttribute('role', 'listbox');
    catalog.setAttribute('aria-label', L.pickAnswer || L.saveLatest || 'Timeline');
    bindLightScroll(catalog);

    // -1 so the first paintPeekFocus always applies row classes (same-idx short-circuit).
    let askFocusIdx = -1;
    const ask = document.createElement('div');
    ask.className = 'tip-ask';
    const askInput = document.createElement('input');
    askInput.type = 'text';
    askInput.className = 'tip-ask-input';
    askInput.placeholder = L.askQuotePh || '引用本轮问答，问问过目…';
    askInput.setAttribute('aria-label', L.askQuote || 'Ask Lookon');
    const askSend = document.createElement('button');
    askSend.type = 'button';
    askSend.textContent = L.askQuoteSend || '发送';
    const submitAsk = async () => {
      const c = railRows[askFocusIdx];
      if (!c) return;
      const prompt = String(askInput.value || '').trim();
      askSend.disabled = true;
      askInput.disabled = true;
      try {
        const out = await quoteTurnToAi(c, prompt);
        askInput.value = '';
        toast(
          out.panelOpened === false
            ? L.askQuoteNeedPanel || '请点过目图标打开侧栏'
            : prompt
              ? L.askQuoteSent || '已送到侧栏'
              : L.askQuoteDraft || '已引用到侧栏输入框',
        );
        if (out.panelOpened !== false) hideTip(0, { force: true });
      } catch (err) {
        toast(L[err.message] || L.failed || 'Failed');
      } finally {
        askSend.disabled = false;
        askInput.disabled = false;
      }
    };
    askSend.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      submitAsk();
    });
    askInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        submitAsk();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        hideTip(0, { force: true });
      }
    });
    askInput.addEventListener('click', (e) => e.stopPropagation());
    ask.append(askInput, askSend);

    const detail = document.createElement('div');
    detail.className = 'tip-detail';
    detail.setAttribute('role', 'article');
    detail.setAttribute('aria-label', L.pickAnswer || 'AI 回复');
    const detailScroll = document.createElement('div');
    detailScroll.className = 'tip-detail-scroll';
    detail.append(detailScroll);
    bindLightScroll(detailScroll);

    const paintDetail = (idx) => {
      // Hydrate before paint — Doubao attachment rows often lack outline answer text.
      softHydrateRailAnswer(idx);
      const c = railRows[idx];
      if (!c) {
        detailScroll.replaceChildren();
        detail.querySelector('.tip-acts')?.remove();
        return;
      }
      // Soft-fill thinking from live DOM when harvest skipped it.
      if (!String(c.thinking || '').trim()) {
        const thinkLive = harvestThinkingText(c);
        if (thinkLive) {
          c.thinking = thinkLive;
          railRows[idx] = c;
        }
      }
      const qNorm =
        adapterFor()?.id === 'doubao' ? doubaoCatalogQuestion(c.question) || c.question : c.question;
      const qBody = stripSpeakerChrome(String(qNorm || '').replace(/\r\n/g, '\n'));
      // Strip Doubao shell errors that were scraped as a fake reply.
      if (isDoubaoErrorShellText(c.text)) {
        c.text = '';
        c.pending = true;
        railRows[idx] = c;
      }
      const aRaw = doubaoSanitizeAnswer(c.text || '');
      const aBody = stripSpeakerChrome(String(aRaw || '').replace(/\r\n/g, '\n'));
      const thinkBody = stripSpeakerChrome(String(c.thinking || '').replace(/\r\n/g, '\n')).trim();
      const hasAnswer = Boolean(aBody && aBody !== qBody && normBlob(aBody) !== normBlob(qBody));
      const hasThink = Boolean(thinkBody && normBlob(thinkBody).length >= 2);
      const sig = `${idx}|${hasAnswer ? 1 : 0}|${aBody.length}|${normBlob(aBody).slice(0, 48)}|t${thinkBody.length}`;
      // Avoid left-pane flicker when soft-hydrate finds nothing new.
      if (detail.dataset.paintSig === sig && detailScroll.childElementCount) {
        // Soft path still needs answer acts (收藏/复制/…) under the reply.
        if (!detail.querySelector('.tip-acts')) mountCatalogRowActs(detail, c);
        return;
      }
      detail.dataset.paintSig = sig;
      detailScroll.replaceChildren();
      // Left pane = AI reply (Markdown); right directory lists questions only.
      const label = document.createElement('p');
      label.className = 'tip-detail-q';
      label.textContent = fill(L.aiSaid || '{name}', { name: agentDisplayName() });
      detailScroll.append(label);
      const paintMd = (el, src) => {
        if (!el) return;
        if (globalThis.LookonMdLite?.renderMarkdownLiteInto) {
          globalThis.LookonMdLite.renderMarkdownLiteInto(el, src);
          return;
        }
        if (globalThis.LookonMdLite?.renderMarkdownLite) {
          el.innerHTML = globalThis.LookonMdLite.renderMarkdownLite(src);
          return;
        }
        el.textContent = src;
      };
      if (hasThink) {
        const fold = document.createElement('details');
        fold.className = 'tip-think';
        // Stay collapsed by default — expand only when the reader asks.
        fold.open = false;
        const sum = document.createElement('summary');
        const headLine = thinkBody
          .split(/\n+/)
          .map((s) => s.trim())
          .find(Boolean);
        // Prefer DSH process title「已完成，用时 47秒」when present.
        sum.textContent =
          headLine && /已完成|用时|Completed|finished|took\s+\d/i.test(headLine)
            ? headLine.slice(0, 48)
            : L.thinkingFold || '思考过程';
        const body = document.createElement('div');
        body.className = 'tip-think-body md-lite';
        // Drop the header line from the body when it already labels the fold.
        let thinkRender = thinkBody;
        if (headLine && sum.textContent === headLine.slice(0, 48)) {
          thinkRender = thinkBody.slice(headLine.length).replace(/^\n+/, '');
        }
        paintMd(body, thinkRender || thinkBody);
        fold.append(sum, body);
        detailScroll.append(fold);
      }
      if (hasAnswer) {
        const a = document.createElement('div');
        a.className = 'tip-detail-a md-lite';
        paintMd(a, aBody);
        detailScroll.append(a);
      } else {
        const empty = document.createElement('p');
        empty.className = 'tip-detail-empty';
        // Do not use L.noAnswer for pending — i18n collapses both branches to the same string.
        const pending = answerMissing(c);
        const jumpingHere = jumpInFlightIndex === idx || jumpFocusLock === idx;
        empty.textContent = jumpingHere
          ? jumpHandsOffText()
          : pending
            ? L.answerPending || '点击本轮以加载回复…'
            : L.noAnswer || '暂无回答正文';
        if (pending && !jumpingHere) {
          empty.style.cursor = 'pointer';
          empty.title = L.answerPending || '点击本轮以加载回复…';
          empty.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            activateRailIndex(idx, { jump: true, scrollCatalog: true });
          });
        }
        detailScroll.append(empty);
      }
      // Function pills live in a solid footer under the scroll body (not over prose).
      mountCatalogRowActs(detail, c);
    };

    const scrollCatalogRowIntoView = (row) => {
      if (!catalog || !row) return;
      // Scroll only tip-catalog — never row.scrollIntoView (that thrash-scrolls page ancestors).
      const pad = 10;
      const top = row.offsetTop;
      const bottom = top + row.offsetHeight;
      const viewTop = catalog.scrollTop;
      const viewBottom = viewTop + catalog.clientHeight;
      const maxScroll = Math.max(0, catalog.scrollHeight - catalog.clientHeight);
      // Last row only: pin to max so the native thumb can reach the true end.
      const idx = Number(row.dataset.railI);
      if (Number.isFinite(idx) && idx >= railRows.length - 1) {
        catalog.scrollTop = maxScroll;
        return;
      }
      if (top < viewTop + pad) catalog.scrollTop = Math.max(0, top - pad);
      else if (bottom > viewBottom - pad) {
        catalog.scrollTop = Math.min(maxScroll, Math.max(0, bottom - catalog.clientHeight + pad));
      }
    };

    const paintPeekFocus = (idx, opts = {}) => {
      const same = askFocusIdx === idx;
      askFocusIdx = idx;
      railTipIndex = idx;
      // Follow-read: green is-on cursor tracks the catalog row being viewed.
      if (opts.followRail !== false) {
        railActive = idx;
        setRailClasses(idx);
        if (opts.scrollRail !== false) {
          const railBtn = ui?.rail?.querySelector(`[data-rail-i="${idx}"]`);
          if (railBtn) scrollRailDotIntoView(railBtn);
        }
      }
      // Soft-fill answer from whatever is currently mounted (no page scroll on hover).
      softHydrateRailAnswer(idx);
      if (!same) {
        catalog.querySelectorAll('.tip-row').forEach((el) => {
          const i = Number(el.dataset.railI);
          const on = i === idx;
          el.classList.toggle('is-on', on);
          el.classList.toggle('is-peek', false);
          el.setAttribute('aria-selected', on ? 'true' : 'false');
          // Do not rewrite row text / expand clamp on peek — row growth ↔ pointer thrash.
        });
        // Acts moved to tip-detail; clear any leftover row pills from older builds.
        clearCatalogRowActs(catalog);
      }
      // paintDetail is paintSig-guarded — cheap when answer text unchanged.
      paintDetail(idx);
      try {
        syncScrub(idx);
      } catch {
        /* ignore */
      }
      // Keep catalog list following the focused row — skip when user is already scrolling it.
      if (opts.scrollCatalog !== false) {
        const row = catalog.querySelector(`.tip-row[data-rail-i="${idx}"]`);
        if (row) scrollCatalogRowIntoView(row);
      }
    };

    // Before painting rows: stamp outline/memory titles onto DSH ghosts so the
    // directory does not open as a wall of empty "…" slots.
    if (adapterFor()?.id === 'dsh') {
      if (outlineCache?.prompts?.length) {
        railRows = fillDshSlotsFromOutline(railRows, outlineCache.prompts);
        railRows = dedupeTimelineByQuestion(railRows);
      }
      railRows.forEach((_, i) => {
        if (!railRows[i]?.question || answerMissing(railRows[i])) softHydrateRailAnswer(i);
      });
      // Async: native turn-nav tooltips / memory often arrive after first paint.
      void hydrateDshCatalogTitles(focus);
    }

    let focusBtn = null;
    railRows.forEach((c, i) => {
      // div + nested tip-acts buttons (button-in-button is invalid HTML).
      const row = document.createElement('div');
      row.className = 'tip-row' + (i === railActive ? ' is-on' : '');
      row.dataset.railI = String(i);
      row.setAttribute('role', 'option');
      row.setAttribute('tabindex', '0');
      row.setAttribute('aria-selected', i === railActive ? 'true' : 'false');
      fillCatalogRowBody(row, c, i === focus);
      row.addEventListener('pointerenter', () => {
        cancelTipHide();
        // While jumping to a locked turn, ignore hover steal (was moving 21 → 25).
        if (jumpFocusLock >= 0 && jumpFocusLock !== i) return;
        paintPeekFocus(i, { soft: true, scrollCatalog: false });
      });
      const jump = (e) => {
        if (e.target.closest('button, input, textarea, .tip-ask')) return;
        e.preventDefault();
        e.stopPropagation();
        activateRailIndex(i, { jump: true });
      };
      row.addEventListener('click', jump);
      row.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest('input, textarea')) return;
        jump(e);
      });
      catalog.append(row);
      if (i === focus) focusBtn = row;
    });
    // End spacer so scrollTop max reliably lands on the last directory row.
    const catalogEnd = document.createElement('div');
    catalogEnd.className = 'tip-catalog-end';
    catalogEnd.setAttribute('aria-hidden', 'true');
    catalog.append(catalogEnd);
    catalogFilterHost = catalog;
    // If find mode was toggled before rows mounted, apply once now.
    if (popOpen) paintSearchResults();

    // Directory scroll → green rail cursor follows (and rail list scrolls with it).
    catalog.addEventListener(
      'scroll',
      () => {
        catalogPinned = true;
        railZoneHot = true;
        if (railCatalogSyncLock) return;
        railCatalogSyncLock = true;
        try {
          const cMax = catalog.scrollHeight - catalog.clientHeight;
          const last = railRows.length - 1;
          const lastRow = last >= 0 ? catalog.querySelector(`.tip-row[data-rail-i="${last}"]`) : null;
          const mid = catalog.scrollTop + catalog.clientHeight / 2;
          // Only snap to last when its center is at/above mid — scrollTop near cMax alone
          // used to steal focus from N−1 (25↔26 scrub thrash with end spacer).
          const lastCentered =
            lastRow &&
            cMax > 0 &&
            catalog.scrollTop >= cMax - 12 &&
            lastRow.offsetTop + lastRow.offsetHeight / 2 <= mid + lastRow.offsetHeight * 0.25;
          if (lastCentered) {
            railTipIndex = last;
            railActive = last;
            setRailClasses(last);
            try {
              syncScrub(last);
            } catch {
              /* ignore */
            }
            try {
              catalogCtl?.paintFocus?.(last, {
                soft: true,
                scrollCatalog: false,
                scrollRail: false,
                followRail: false,
              });
            } catch {
              /* ignore */
            }
          } else {
            const best = followCatalogViewport(catalog, {
              scrollCatalog: false,
              scrollRail: false,
            });
            if (best >= 0) {
              try {
                syncScrub(best);
              } catch {
                /* ignore */
              }
            }
          }
          // Keep rail scroll proportion in sync for long lists (no follow feedback loop).
          const railEl = ui?.rail;
          if (railEl) {
            const rMax = railEl.scrollHeight - railEl.clientHeight;
            if (cMax > 0 && rMax > 0) {
              railEl.scrollTop = (catalog.scrollTop / cMax) * rMax;
            }
          }
        } finally {
          queueMicrotask(() => {
            railCatalogSyncLock = false;
          });
        }
      },
      { passive: true },
    );

    // Keep pin while using the left preview scrollbar / reading pane.
    detail.addEventListener('pointerdown', () => {
      catalogPinned = true;
      railZoneHot = true;
      cancelTipHide();
    });
    detail.addEventListener('scroll', () => {
      catalogPinned = true;
      railZoneHot = true;
    }, { passive: true });
    catalog.addEventListener('pointerdown', () => {
      catalogPinned = true;
      railZoneHot = true;
      cancelTipHide();
    });

    const side = document.createElement('div');
    side.className = 'tip-side';
    side.append(head, catalog, ask);
    const body = document.createElement('div');
    body.className = 'tip-body';
    // Left = AI reply (+ tip-acts); right = question directory.
    body.append(detail, side);
    tip.replaceChildren(scrub, body);
    catalogCtl = {
      paintFocus: paintPeekFocus,
      rowCount: railRows.length,
      kicker,
      syncScrub,
      setJumpProgress,
      applyFilter: paintSearchResults,
      isFiltering: () => popOpen,
    };
    // Open on the hovered/focused turn — never force-scroll to the newest turn.
    paintPeekFocus(focus, { soft: false, scrollCatalog: true, followRail: true });
    tip.hidden = false;
    // Sync is-on so pointer-events work before the first move (rAF-only left a dead gap).
    tip.classList.add('is-on');
    // Lock pixel geometry after layout — freeze top/height so hover never reflows the shell.
    requestAnimationFrame(() => {
      try {
        const r = tip.getBoundingClientRect();
        if (r.height > 0) {
          tip.style.top = `${Math.round(r.top)}px`;
          tip.style.bottom = 'auto';
          tip.style.transform = 'none';
          tip.style.height = `${Math.round(r.height)}px`;
          tip.style.maxHeight = `${Math.round(r.height)}px`;
          tip.style.minHeight = `${Math.round(r.height)}px`;
        }
        // Scroll catalog list only (not the page / tip shell).
        const catalogEl = tip.querySelector('.tip-catalog');
        if (focusBtn && catalogEl && catalogEl.contains(focusBtn)) {
          const cRect = catalogEl.getBoundingClientRect();
          const bRect = focusBtn.getBoundingClientRect();
          if (bRect.top < cRect.top || bRect.bottom > cRect.bottom) {
            catalogEl.scrollTop += bRect.top - cRect.top - cRect.height * 0.2;
          }
        }
      } catch {
        /* ignore */
      }
    });
  }

  /** Open or refocus catalog — hover / focus / explicit timeline entry. */
  function showCatalogPeek(focusIndex) {
    // Right-rail hover/focus should follow the mark in the directory (classic behavior).
    if (catalogIsOpen()) {
      focusCatalogPeek(focusIndex, { scrollCatalog: true });
    } else {
      openCatalogPeek(focusIndex);
    }
  }

  /**
   * Interaction map (Workbuddy rail):
   * - hover / focus → Q+A catalog immediately (no single-card browse tip)
   * - switch: click → jump, active morphs (is-on + pulse), tip confirms
   */
  function showTipFor(index, mode = 'browse') {
    const box = ensureUi();
    const tip = box?.tip;
    const c = railRows[index];
    if (!tip || !c) return;
    cancelTipHide();
    // Hover / focus / ready → full Q+A catalog (skip single-card preview).
    if (mode === 'ready' || mode === 'browse') {
      showCatalogPeek(index);
      return;
    }
    railTipIndex = index;
    tip.classList.remove('is-catalog');
    const L = labels();
    const turn = c.dims?.turn ?? index + 1;
    const kicker = document.createElement('p');
    kicker.className = 'tip-kicker';
    kicker.textContent = fill(L.turn || 'Turn {n}', { n: turn });
    const q = document.createElement('p');
    q.className = 'tip-q';
    q.textContent = (
      c.question ||
      (c.outlineSlot || c.pending ? '…' : L.unknownQuestion) ||
      ''
    ).slice(0, 160);
    tip.replaceChildren(kicker, q);
    if (mode === 'switched') {
      const hint = document.createElement('p');
      hint.className = 'tip-hint';
      hint.textContent = L.jumped || L.jumpHere || 'Here';
      tip.append(hint);
    }
    // Place tip near the hovered pill.
    const pill = box.rail?.querySelector(`[data-rail-i="${index}"]`);
    if (pill) {
      const r = pill.getBoundingClientRect();
      tip.style.top = `${Math.max(24, Math.min(window.innerHeight - 24, r.top + r.height / 2))}px`;
    }
    tip.hidden = false;
    requestAnimationFrame(() => tip.classList.add('is-on'));
  }

  function setRailClasses(activeIndex, peekIndex = -1, readyIndex = -1) {
    const rail = ui?.rail;
    if (!rail) return;
    const centers = [];
    if (activeIndex >= 0) centers.push(activeIndex);
    if (peekIndex >= 0 && peekIndex !== activeIndex) centers.push(peekIndex);
    rail.querySelectorAll('.rail-dot').forEach((btn) => {
      const i = Number(btn.dataset.railI);
      const isCenter = i === activeIndex || i === peekIndex;
      btn.classList.toggle('is-on', i === activeIndex);
      btn.classList.toggle('is-peek', i === peekIndex && i !== activeIndex);
      btn.classList.toggle('is-ready', i === readyIndex && i !== activeIndex);
      let dist = 99;
      for (const c of centers) dist = Math.min(dist, Math.abs(i - c));
      btn.classList.toggle('is-near', !isCenter && dist === 1);
      btn.classList.toggle('is-near2', !isCenter && dist === 2);
      btn.setAttribute('aria-current', i === activeIndex ? 'true' : 'false');
    });
  }

  /** Scroll a rail mark into the rail viewport only — never page.scrollIntoView. */
  function scrollRailDotIntoView(btn) {
    const rail = ui?.rail;
    if (!rail || !btn || !rail.contains(btn)) return;
    const maxScroll = Math.max(0, rail.scrollHeight - rail.clientHeight);
    const idx = Number(btn.dataset.railI);
    // Last mark: pin thumb to true end (same as tip-catalog last-row behavior).
    if (Number.isFinite(idx) && idx >= railRows.length - 1) {
      rail.scrollTop = maxScroll;
      return;
    }
    const pad = 12;
    const top = btn.offsetTop;
    const bottom = top + btn.offsetHeight;
    const viewTop = rail.scrollTop;
    const viewBottom = viewTop + rail.clientHeight;
    if (top < viewTop + pad) rail.scrollTop = Math.max(0, top - pad);
    else if (bottom > viewBottom - pad) {
      rail.scrollTop = Math.min(maxScroll, Math.max(0, bottom - rail.clientHeight + pad));
    }
  }

  /**
   * While browsing the catalog, keep the green cursor on the row being read —
   * not stuck on the newest turn after outline refresh.
   */
  function preferredRailActiveIndex(rowCount) {
    const last = Math.max(0, (rowCount || railRows.length || 1) - 1);
    if (jumpFocusLock >= 0) return Math.min(jumpFocusLock, last);
    if (catalogIsOpen() || catalogPinned || railZoneHot) {
      if (railTipIndex >= 0) return Math.min(railTipIndex, last);
      if (railActive >= 0) return Math.min(railActive, last);
    }
    if (railActive >= 0 && railActive <= last) return railActive;
    return last;
  }

  /**
   * After the directory first fills (short live window → full outline), the right rail
   * must start at the newest end — never reuse a short-window index like 19/20.
   * Explicit jumps keep jumpFocusLock; otherwise always the last turn.
   */
  function tipIndexAfterRowGrow(prevTip, prevCount, _prevMeta, nextLen) {
    const last = Math.max(0, (nextLen || railRows.length || 1) - 1);
    if (jumpFocusLock >= 0) return Math.min(jumpFocusLock, last);
    if (nextLen <= 0) return 0;
    const grew = prevCount > 0 && nextLen > prevCount;
    // While reading the catalog, keep the tip — grow must not yank 25↔26 to newest.
    if (catalogIsOpen() || catalogPinned || railZoneHot) {
      if (prevTip >= 0) return Math.min(prevTip, last);
      return preferredRailActiveIndex(nextLen);
    }
    // 起始目录加载后：右侧从最末尾对话起，再跟随用户浏览。
    if (grew || prevCount <= 0) return last;
    if (prevTip >= 0) return Math.min(prevTip, last);
    return preferredRailActiveIndex(nextLen);
  }

  function pageFollowScroller() {
    const adapter = adapterFor();
    return (
      adapter?.scrollContainer?.() ||
      findScrollContainer(
        document.querySelector(
          '[data-testid="message-list"], .v_list, [class*="message-list-"], main',
        ) || document.body,
      ) ||
      null
    );
  }

  function isNearScrollerBottom(sc, px = 64) {
    if (!sc) return true;
    try {
      // ChatGPT column-reverse: newest end is near scrollTop ≈ 0.
      if (isReverseScroller(sc)) {
        return Math.abs(Number(sc.scrollTop) || 0) <= px;
      }
      return sc.scrollHeight - sc.scrollTop - sc.clientHeight <= px;
    } catch {
      return true;
    }
  }

  /** Map the chat viewport to a rail index — newest when at bottom, else nearest mounted turn. */
  function railIndexFromPageViewport() {
    if (!railRows.length) return -1;
    const last = railRows.length - 1;
    const sc = pageFollowScroller();
    if (isNearScrollerBottom(sc)) return last;
    const focusY = sc
      ? sc.getBoundingClientRect().top + Math.min(120, (sc.clientHeight || 600) * 0.22)
      : Math.min(120, window.innerHeight * 0.22);
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < railRows.length; i++) {
      const n = railRows[i]?.questionNode || railRows[i]?.node;
      if (!n?.isConnected || !n.getBoundingClientRect) continue;
      try {
        const top = n.getBoundingClientRect().top;
        if (top > focusY + 48) continue;
        const d = Math.abs(top - focusY);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      } catch {
        /* ignore */
      }
    }
    if (best >= 0) return best;
    // Virtualized: match currently mounted user bubbles to catalog rows.
    try {
      const nodes = Array.from(
        document.querySelectorAll(
          [
            '[data-testid="send_message"]',
            '[data-message-role="user"]',
            '[class*="sendMessage"]',
            '[class*="bg-g-send-msg-bubble"]',
          ].join(','),
        ),
      ).filter((el) => el?.isConnected && !el.closest?.('.lookon-saved-host'));
      nodes.sort((a, b) => {
        try {
          return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
        } catch {
          return 0;
        }
      });
      let pick = -1;
      let pickDist = Infinity;
      for (const el of nodes) {
        const body =
          el.querySelector?.(
            '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, .markdown',
          ) || el;
        const text = String(body.innerText || body.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (text.length < 2) continue;
        let top = focusY;
        try {
          top = el.getBoundingClientRect().top;
        } catch {
          /* ignore */
        }
        if (top > focusY + 48) continue;
        for (let i = 0; i < railRows.length; i++) {
          const rq = railRows[i]?.question || '';
          if (!rq) continue;
          if (doubaoQuestionScore(text, rq) < 55 && !questionMatches(text, rq)) continue;
          const d = Math.abs(top - focusY);
          if (d < pickDist) {
            pickDist = d;
            pick = i;
          }
          break;
        }
      }
      if (pick >= 0) return pick;
    } catch {
      /* ignore */
    }
    return -1;
  }

  function syncRailFollowPage() {
    if (!active || !railRows.length) return;
    if (jumpFocusLock >= 0 || jumpInFlightIndex >= 0) return;
    // Catalog / rail hover: user is reading the directory — don't steal the green cursor.
    if (catalogIsOpen() || catalogPinned || railZoneHot) return;
    const idx = railIndexFromPageViewport();
    if (idx < 0 || idx === railActive) return;
    railActive = idx;
    setRailClasses(idx);
    const btn = ui?.rail?.querySelector(`[data-rail-i="${idx}"]`);
    if (btn) scrollRailDotIntoView(btn);
  }

  function bindPageFollowScroll(opts = {}) {
    const sc = pageFollowScroller();
    if (!sc) return;
    const syncNow = opts.syncNow !== false;
    if (pageFollowBound === sc && pageFollowOnScroll) {
      // Already wired — optional one-shot align (skip after directory first fill → stay at end).
      if (syncNow) syncRailFollowPage();
      return;
    }
    if (pageFollowBound && pageFollowOnScroll) {
      try {
        pageFollowBound.removeEventListener('scroll', pageFollowOnScroll);
      } catch {
        /* ignore */
      }
    }
    pageFollowOnScroll = () => {
      if (pageFollowRaf) return;
      pageFollowRaf = requestAnimationFrame(() => {
        pageFollowRaf = 0;
        syncRailFollowPage();
      });
    };
    pageFollowBound = sc;
    try {
      sc.addEventListener('scroll', pageFollowOnScroll, { passive: true });
    } catch {
      /* ignore */
    }
    // After directory load we keep the newest end; page scroll events take over from there.
    if (syncNow) syncRailFollowPage();
  }

  /** Tip-catalog viewport center → green rail cursor (+ optional rail scroll). */
  function followCatalogViewport(tipCat, opts = {}) {
    if (!tipCat || !railRows.length) return -1;
    // Jump in flight — don't let directory scroll steal focus to a nearby turn (e.g. 25 vs 21).
    if (jumpFocusLock >= 0) return jumpFocusLock;
    const mid = tipCat.scrollTop + tipCat.clientHeight / 2;
    let best = -1;
    let bestDist = Infinity;
    let prevDist = Infinity;
    const prev = railTipIndex;
    tipCat.querySelectorAll('.tip-row').forEach((row) => {
      const i = Number(row.dataset.railI);
      if (!Number.isFinite(i)) return;
      const center = row.offsetTop + row.offsetHeight / 2;
      const d = Math.abs(center - mid);
      if (i === prev) prevDist = d;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    if (best < 0) return -1;
    // Hysteresis: stick to current tip until another row is clearly closer (stops 25↔26 thrash).
    const stickPx = 28;
    if (
      prev >= 0 &&
      best !== prev &&
      Number.isFinite(prevDist) &&
      bestDist + stickPx >= prevDist
    ) {
      best = prev;
      bestDist = prevDist;
    }
    if (best === railTipIndex && best === railActive && opts.force !== true) {
      return best;
    }
    railTipIndex = best;
    railActive = best;
    setRailClasses(best);
    if (opts.scrollRail === true) {
      const btn = ui?.rail?.querySelector(`[data-rail-i="${best}"]`);
      if (btn) scrollRailDotIntoView(btn);
    }
    if (catalogCtl?.paintFocus) {
      try {
        catalogCtl.paintFocus(best, {
          soft: true,
          scrollCatalog: opts.scrollCatalog === true,
          followRail: false,
        });
      } catch {
        /* ignore */
      }
    }
    return best;
  }

  /** Doubao page/shell error scraped as a fake reply (left pane「出了点问题」). */
  function isDoubaoErrorShellText(text) {
    const raw = String(text || '');
    if (!raw.trim()) return false;
    try {
      const fn = adapterFor()?.isTransientErrorText;
      if (typeof fn === 'function' && fn(raw)) return true;
    } catch {
      /* ignore */
    }
    const s = raw.replace(/\s+/g, ' ').trim();
    if (s.length > 120) return false;
    if (/出了点问题/.test(s) && /稍后重试|稍后再试/.test(s)) return true;
    if (/^出了点问题/.test(s)) return true;
    if (/something went wrong/i.test(s) && /try again/i.test(s)) return true;
    if (/请稍后重试|请稍后再试/.test(s) && s.length < 40) return true;
    return false;
  }

  /** Drop Doubao search-meta JSON (`multi_reference` etc.) from catalog MD preview. */
  function doubaoSanitizeAnswer(text) {
    const raw = String(text || '');
    if (!raw) return '';
    if (isDoubaoErrorShellText(raw)) return '';
    try {
      const fn = adapterFor()?.sanitizeAnswer;
      if (typeof fn === 'function') {
        const out = fn(raw);
        if (out != null) return String(out);
      }
    } catch {
      /* ignore */
    }
    const s = raw.trim();
    if (
      s[0] === '{' &&
      (/"multi_reference"\s*:/.test(s) ||
        /"search_references"\s*:/.test(s) ||
        /"search_queries"\s*:/.test(s))
    ) {
      return '';
    }
    return raw;
  }

  /** Pull think/reasoning text for catalog tip fold (DeepSeek / DSH / generic). */
  function harvestThinkingText(c) {
    if (!c) return '';
    const existing = String(c.thinking || '').trim();
    if (existing.length >= 2) return existing.slice(0, 12000);
    const adapter = adapterFor();
    try {
      if (adapter?.id === 'deepseek') {
        const node = c.node?.isConnected
          ? c.node
          : c.question
            ? deepseekFindMountedTurn(c.question)?.node
            : null;
        const fn = globalThis.LookonSavedAdapters?.deepseek?.thinkingFromNode;
        if (typeof fn === 'function' && node) {
          const t = String(fn(node) || '').trim();
          if (t.length >= 2) return t.slice(0, 12000);
        }
        const think =
          node?.querySelector?.(
            '.ds-think-content, .ds-think, [class*="think-content"], details[class*="think"]',
          ) || null;
        if (think) {
          const t = String(think.innerText || think.textContent || '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
          if (t.length >= 2) return t.slice(0, 12000);
        }
      }
      if (adapter?.id === 'dsh') {
        const turn =
          Number.isFinite(c.turnIndex) ? c.turnIndex : Number.isFinite(c.outlineIndex) ? c.outlineIndex : NaN;
        const node = c.node?.isConnected ? c.node : null;
        const scope =
          document.querySelector('[data-chat-flow], [data-slot="conversation.chat.flow"], main') ||
          document;
        // Prefer adapter helper — harvests process body + reasoning trail.
        const near = globalThis.LookonSavedAdapters?.dsh?.thinkingNear;
        if (typeof near === 'function') {
          const t = String(near(scope, turn, node) || '').trim();
          if (t.length >= 2) return t.slice(0, 24000);
        }
        if (node) {
          let cur = node.previousElementSibling;
          for (let hop = 0; cur && hop < 10; hop++, cur = cur.previousElementSibling) {
            if (!cur.hasAttribute?.('data-chat-group-key') && !cur.hasAttribute?.('data-turn-process')) {
              const kind = String(cur.getAttribute?.('data-chat-flow-kind') || '');
              if (kind === 'user' || kind === 'steering') break;
              continue;
            }
            const header = cur.querySelector?.('[data-process-activity]') || cur;
            const body =
              cur.querySelector?.('[data-step-process-body], [data-step-process-content]') || null;
            const chunks = [
              String(header?.innerText || header?.textContent || '').trim(),
              String(body?.innerText || body?.textContent || '').trim(),
            ].filter((t) => t.length >= 2);
            if (chunks.length) return chunks.join('\n\n').slice(0, 24000);
          }
        }
      }
    } catch {
      /* ignore */
    }
    return '';
  }

  function answerMissing(c) {
    const q = normBlob(c?.question);
    const t = normBlob(doubaoSanitizeAnswer(c?.text));
    // Real answer text wins — pending must not hide an already-harvested body.
    if (t && t !== q) return false;
    return !t || t === q;
  }

  /** Patch rail + timeline with a live answer blob (keeps catalog detail filled). */
  function rememberOutlineAnswer(question, answer) {
    const text = String(answer || '').trim();
    if (!text || !outlineCache.prompts?.length) return;
    const F = fidelityApi();
    for (const p of outlineCache.prompts) {
      if (!p) continue;
      if (
        questionMatches(p.question, question) ||
        normBlob(p.question) === normBlob(question)
      ) {
        const prev = String(p.answer || '');
        if (F?.pickBetterContent) {
          const picked = F.pickBetterContent(
            prev,
            text,
            { contentSource: p.contentSource || 'api', contentCompleteness: 'complete' },
            { contentSource: 'dom', contentCompleteness: 'unknown' },
          );
          p.answer = picked.content;
          if (picked.contentSource) p.contentSource = picked.contentSource;
          if (picked.contentCompleteness) p.contentCompleteness = picked.contentCompleteness;
          if (picked.contentFormat) p.contentFormat = picked.contentFormat;
        } else {
          p.answer = text.length > prev.length ? text : prev || text;
        }
      }
    }
  }

  function patchRailAnswer(idx, live) {
    if (idx < 0 || idx >= railRows.length || !live) return false;
    const prev = railRows[idx];
    const question = preferCatalogQuestion(live.question, prev.question);
    const q = normBlob(question);
    const prevRaw = String(prev.text || '').trim();
    const prevWasError = isDoubaoErrorShellText(prevRaw);
    const incoming = doubaoSanitizeAnswer(String(live.text || live.answer || '').trim());
    const keep = doubaoSanitizeAnswer(prevRaw);
    // Allow answer fill, or question-only fix when outline has a clearer prompt.
    const text =
      incoming && normBlob(incoming) !== q
        ? incoming
        : keep && normBlob(keep) !== q
          ? keep
          : '';
    const qChanged = q && q !== normBlob(prev.question);
    const nextThink =
      String(live.thinking || '').trim() || String(prev.thinking || '').trim() || '';
    const thinkChanged =
      nextThink && normBlob(nextThink) !== normBlob(String(prev.thinking || ''));
    // Clear scraped Doubao shell errors so the left pane falls back to pending.
    const clearError = prevWasError && !text;
    if ((!text || normBlob(text) === q) && !qChanged && !thinkChanged && !clearError) return false;
    if (!text && !qChanged && !thinkChanged && !clearError) return false;
    const next = {
      ...prev,
      ...live,
      question: question || prev.question,
      text: text || '',
      thinking: nextThink || undefined,
      pending: text ? undefined : true,
      outlineSlot: q ? undefined : prev.outlineSlot || live.outlineSlot,
      node: live.node?.isConnected ? live.node : prev.node,
      questionNode: live.questionNode?.isConnected ? live.questionNode : prev.questionNode,
      key: prev.key || candidateKey(prev),
    };
    railRows[idx] = next;
    const tIdx = timelineAccum.findIndex(
      (c) => (c.key || candidateKey(c)) === (next.key || candidateKey(next)),
    );
    if (tIdx >= 0) timelineAccum[tIdx] = { ...timelineAccum[tIdx], ...next };
    if (text) rememberOutlineAnswer(next.question, text);
    refreshCatalogRowAt(idx);
    return true;
  }

  /** Update one open-catalog directory title after soft-hydrate / jump fill. */
  function refreshCatalogRowAt(idx) {
    if (!catalogIsOpen() || idx < 0 || idx >= railRows.length) return;
    try {
      const el = ui?.tip?.querySelector?.(`.tip-catalog .tip-row[data-rail-i="${idx}"]`);
      if (el) fillCatalogRowBody(el, railRows[idx], idx === railTipIndex);
    } catch {
      /* ignore */
    }
  }

  function refreshCatalogRowBodies() {
    if (!catalogIsOpen()) return;
    try {
      const catalog = ui?.tip?.querySelector?.('.tip-catalog');
      if (!catalog) return;
      catalog.querySelectorAll('.tip-row').forEach((el) => {
        const i = Number(el.dataset.railI);
        if (!(i >= 0) || !railRows[i]) return;
        fillCatalogRowBody(el, railRows[i], i === railTipIndex);
      });
    } catch {
      /* ignore */
    }
  }

  /** Fill answer (and fix weak questions) from outline / mounted DOM — no scrolling. */
  function softHydrateRailAnswer(idx) {
    const c = railRows[idx];
    if (!c) return false;
    // Outline / API may already have the full Q+A even when DOM is virtualized away.
    const fromOutline = (outlineCache.prompts || []).find(
      (p) =>
        p &&
        (questionMatches(p.question, c.question) ||
          questionMatches(doubaoCatalogQuestion(p.question), doubaoCatalogQuestion(c.question)) ||
          (c.messageId && p.messageId && c.messageId === p.messageId) ||
          (Number.isInteger(c.outlineIndex) && c.outlineIndex === p.outlineIndex)),
    );
    if (fromOutline) {
      const nextQ = preferCatalogQuestion(fromOutline.question, c.question);
      const nextA = String(fromOutline.answer || '').trim();
      const nextThink = String(fromOutline.thinking || '').trim();
      const needQ = nextQ && normBlob(nextQ) !== normBlob(c.question);
      const needA = answerMissing(c) && nextA;
      const needThink = nextThink && !String(c.thinking || '').trim();
      if (needQ || needA || needThink) {
        if (
          patchRailAnswer(idx, {
            ...c,
            question: nextQ || c.question,
            text: nextA || c.text,
            thinking: nextThink || c.thinking,
            pending: nextA ? undefined : c.pending,
            messageId: fromOutline.messageId || c.messageId,
            outlineIndex: Number.isInteger(fromOutline.outlineIndex)
              ? fromOutline.outlineIndex
              : c.outlineIndex,
          })
        ) {
          return true;
        }
      }
    }
    if (!answerMissing(c)) return false;
    if (adapterFor()?.id === 'perplexity') {
      // Visible turn: scrape answer from the matching workflow entry first.
      const fromEntry = perplexityHarvestEntryAnswer(c.question);
      if (fromEntry && patchRailAnswer(idx, fromEntry)) return true;
      const fromVisible = perplexityHarvestVisibleAnswer(c.question, idx);
      if (fromVisible && patchRailAnswer(idx, fromVisible)) return true;
    }
    if (adapterFor()?.id === 'doubao') {
      const q = doubaoCatalogQuestion(c.question) || c.question;
      const mounted = doubaoFindMountedTurn(q);
      if (mounted) {
        // Prefer live human prompt over `[附件]…` catalog stub.
        const nextQ = preferCatalogQuestion(mounted.question, q);
        // Fill answer when present; also refresh question even if reply still pending.
        if (
          patchRailAnswer(idx, {
            ...mounted,
            question: nextQ,
            text: answerMissing(mounted) ? c.text || mounted.text : mounted.text,
            pending: answerMissing(mounted) ? true : undefined,
          })
        ) {
          if (!answerMissing(railRows[idx])) return true;
        }
      }
    }
    if (adapterFor()?.id === 'deepseek' && c.question) {
      const mounted = deepseekFindMountedTurn(c.question);
      if (mounted) {
        const nextQ = preferCatalogQuestion(mounted.question, c.question);
        if (
          patchRailAnswer(idx, {
            ...mounted,
            question: nextQ,
            text: answerMissing(c) ? mounted.text : c.text || mounted.text,
          })
        ) {
          return true;
        }
      }
    }
    // DSH: empty-question ghosts still match remounted seats by data-chat-turn.
    if (adapterFor()?.id === 'dsh' && Number.isFinite(c.turnIndex)) {
      const mounted = resolveLiveCandidate(c);
      if (mounted) {
        const nextQ = preferCatalogQuestion(mounted.question, c.question);
        if (
          patchRailAnswer(idx, {
            ...mounted,
            question: nextQ,
            text: answerMissing(mounted) ? c.text || mounted.text : mounted.text,
            pending: answerMissing(mounted) ? true : undefined,
            outlineSlot: nextQ ? undefined : c.outlineSlot,
          })
        ) {
          if (!answerMissing(railRows[idx]) || nextQ) return true;
        }
      }
    }
    const live = resolveLiveCandidate({
      ...c,
      question: doubaoCatalogQuestion(c.question) || c.question,
    });
    if (live) {
      const nextQ = preferCatalogQuestion(live.question, c.question);
      const needQ = nextQ && normBlob(nextQ) !== normBlob(c.question);
      if ((!answerMissing(live) || needQ) && patchRailAnswer(idx, live)) return true;
    }
    const all = adapterFor()?.candidates?.() || [];
    const hit = all.find(
      (x) =>
        x &&
        !answerMissing(x) &&
        (questionMatches(x.question, c.question) ||
          questionMatches(x.question, doubaoCatalogQuestion(c.question)) ||
          (c.messageId && x.messageId && c.messageId === x.messageId) ||
          (Number.isFinite(c.turnIndex) &&
            Number.isFinite(x.turnIndex) &&
            c.turnIndex === x.turnIndex) ||
          (Number.isInteger(c.outlineIndex) &&
            Number.isInteger(x.outlineIndex) &&
            c.outlineIndex === x.outlineIndex) ||
          (Number.isInteger(c.order) && Number.isInteger(x.order) && c.order === x.order)),
    );
    if (hit && patchRailAnswer(idx, hit)) return true;
    // Last resort: single mounted answer — attach to this row when it is the active/latest turn
    // or the on-screen question matches (pairing often mislabels sidebar chips).
    if (adapterFor()?.id === 'perplexity') {
      const filled = all.filter((x) => x && !answerMissing(x));
      if (filled.length === 1) {
        const only = filled[0];
        const isFocus =
          idx === railActive ||
          idx === railTipIndex ||
          idx === railRows.length - 1 ||
          questionMatches(only.question, c.question);
        if (isFocus) {
          return patchRailAnswer(idx, {
            ...only,
            question: c.question || only.question,
            text: only.text,
            pending: undefined,
          });
        }
      }
    }
    return false;
  }

  function activateRailIndex(index, opts = {}) {
    const c = railRows[index];
    if (!c) return;
    // Capture browse position BEFORE focusing the target — otherwise from===to and
    // the scrub bar sits on turn 15 while the % climbs to a fake 92%.
    const fromBefore =
      Number.isInteger(opts.fromIndex)
        ? opts.fromIndex
        : railActive >= 0
          ? railActive
          : Math.max(0, (railRows.length || 1) - 1);
    railActive = index;
    const wantJump = opts.jump !== false;
    // Re-clicking the same row while Doubao is still growing must not bump jumpGen
    // (that cancelled the first attempt — user had to click twice to land).
    if (wantJump && jumpInFlightIndex === index && jumpFocusLock === index) {
      if (catalogIsOpen()) focusCatalogPeek(index, { scrollCatalog: !!opts.scrollCatalog });
      return;
    }
    if (wantJump) jumpFocusLock = index;
    setRailClasses(index);
    const btn = ui?.rail?.querySelector(`[data-rail-i="${index}"]`);
    if (btn) {
      btn.classList.remove('is-jumping');
      // reflow so pulse restarts
      void btn.offsetWidth;
      btn.classList.add('is-jumping');
      setTimeout(() => btn.classList.remove('is-jumping'), 600);
    }
    // Keep catalog open and refocus — avoid flash-close when switching nodes.
    // Top scrub may pass scrollCatalog; rail click defaults to scrolling the directory once.
    const shouldScrollCat =
      opts.scrollCatalog != null ? !!opts.scrollCatalog : wantJump;
    if (catalogIsOpen()) focusCatalogPeek(index, { scrollCatalog: shouldScrollCat });
    else if (shouldScrollCat) showCatalogPeek(index);
    if (wantJump) {
      jumpToCandidate(c, {
        silent: !!opts.silent,
        railIndex: index,
        fromIndex: fromBefore,
      });
    }
    ui?.panel?.querySelectorAll('.pick').forEach((el, i) => {
      el.classList.toggle('is-on', i === index);
    });
  }

  /**
   * Identity for in-place rail updates. Prefer stable ids / outlineIndex so soft-hydrate
   * question upgrades (`[附件]` → real prompt) do not rebuild dots mid-hover.
   */
  function railRowsSignature(rows) {
    return (rows || [])
      .map((c) => {
        const mid = String(c?.messageId || '').trim();
        if (mid.length >= 6) return `id:${mid}`;
        if (Number.isInteger(c?.outlineIndex) && c.outlineIndex >= 0) return `ol:${c.outlineIndex}`;
        if (Number.isFinite(c?.turnIndex) && c.turnIndex >= 0) return `ti:${c.turnIndex}`;
        if (Number.isInteger(c?.order) && c.order >= 0) return `or:${c.order}`;
        return candidateKey(c);
      })
      .join('|');
  }

  function paintRail(rows, activeIndex = -1, opts = {}) {
    const box = ensureUi();
    if (!box?.rail) return;
    const silent = !!opts.silent;
    const next = Array.isArray(rows) ? rows : [];
    // Silent empty harvest: keep last good rail (virtualized windows flicker empty).
    // Also keep rail+tip while the user is reading a pinned catalog preview.
    if (!next.length) {
      if (silent && railRows.length > 0) return;
      if ((catalogPinned || catalogIsOpen() || railZoneHot) && railRows.length > 0) return;
      syncRailTheme();
      railRows = [];
      railActive = -1;
      box.rail.replaceChildren();
      box.rail.hidden = true;
      railZoneHot = false;
      catalogPinned = false;
      hideTip(0, { force: true });
      return;
    }
    const tipWasOpen = catalogIsOpen();
    const prevTip = railTipIndex;
    const prevCount =
      catalogCtl?.rowCount >= 0 ? catalogCtl.rowCount : railRows.length > 0 ? railRows.length : -1;
    const prevTipRow =
      prevTip >= 0 && prevTip < railRows.length ? railRows[prevTip] : null;
    const prevTipMeta = prevTipRow
      ? {
          question: prevTipRow.question || '',
          messageId: prevTipRow.messageId || '',
          outlineIndex: prevTipRow.outlineIndex,
        }
      : null;
    const prevSig = railRowsSignature(railRows);
    const nextSig = railRowsSignature(next);
    syncRailTheme();
    railRows = next;
    const nextLen = railRows.length;
    const lastIdx = Math.max(0, nextLen - 1);
    const grew = prevCount > 0 && nextLen > prevCount;
    // 起始目录加载（空→首屏 / 短窗→完整 outline）：右侧从最末尾起，再跟页内滚动。
    const startAtNewestEnd = grew || (prevCount <= 0 && nextLen > 0);
    // While reading the catalog, keep the green cursor on the turn being viewed —
    // silent outline upgrades used to force "last turn" and jump the list.
    const browsing = tipWasOpen || catalogPinned || railZoneHot || catalogIsOpen();
    if (jumpFocusLock >= 0) {
      railActive = Math.min(jumpFocusLock, lastIdx);
    } else if (startAtNewestEnd && browsing && prevTip >= 0) {
      // Grow/outline filled more rows while catalog open — keep the turn being read
      // (otherwise 25↔26 scrub thrash as length flickers).
      railTipIndex = Math.min(prevTip, lastIdx);
      railActive = preferredRailActiveIndex(nextLen);
    } else if (startAtNewestEnd) {
      // Directory just filled: always start from the newest end (not short-window index 19).
      railActive = lastIdx;
      railTipIndex = lastIdx;
    } else if (browsing) {
      railActive = preferredRailActiveIndex(nextLen);
    } else if (activeIndex >= 0) {
      railActive = Math.min(activeIndex, lastIdx);
    } else {
      railActive = nextLen ? lastIdx : -1;
    }
    const rail = box.rail;
    rail.hidden = false;
    rail.setAttribute('aria-label', labels().saveLatest || labels().pickAnswer || 'Timeline');

    // Same turn keys: update classes in place — bootRail used to replaceChildren every
    // ~1s and that pointerleave(null) flicker-hid the catalog / blanked the rail.
    const dots = rail.querySelectorAll?.('.rail-dot');
    const sameStructure =
      prevSig === nextSig && dots && dots.length === railRows.length && railRows.length > 0;
    if (sameStructure) {
      cancelTipHide();
      dots.forEach((btn, i) => {
        const c = railRows[i];
        // Preserve peek/ready hover classes — only sync is-on from railActive.
        btn.classList.toggle('is-on', i === railActive);
        btn.dataset.railI = String(i);
        btn.setAttribute(
          'aria-label',
          (c?.question || labels().unknownQuestion || `Turn ${i + 1}`).slice(0, 80),
        );
        btn.removeAttribute('title');
      });
      if (railActive >= 0) {
        const on = rail.querySelector(`[data-rail-i="${railActive}"]`);
        if (on) scrollRailDotIntoView(on);
      }
      try {
        // Keep page→rail follow wired; don't yank away from newest right after directory fill.
        bindPageFollowScroll({ syncNow: !startAtNewestEnd });
      } catch {
        /* ignore */
      }
      if (tipWasOpen && railRows.length && catalogCtl) {
        catalogCtl.rowCount = railRows.length;
        if (catalogCtl.kicker) {
          try {
            // Don't clobber filtered "共 N 条" while find mode is active.
            if (typeof catalogCtl.isFiltering === 'function' && catalogCtl.isFiltering()) {
              catalogCtl.applyFilter?.();
            } else {
              catalogCtl.kicker.textContent = fill(
                labels().timelineCount || labels().pickAnswer || '{n}',
                { n: railRows.length },
              );
            }
          } catch {
            /* ignore */
          }
        }
        // Soft-fill left detail only — never scroll catalog back to tipIdx (causes last-turn jumps).
        const tipIdx = Math.max(
          0,
          Math.min(railRows.length - 1, prevTip >= 0 ? prevTip : railTipIndex),
        );
        softHydrateRailAnswer(tipIdx);
        refreshCatalogRowBodies();
        const detail = box.tip?.querySelector?.('.tip-detail');
        if (detail && typeof catalogCtl.paintFocus === 'function') {
          try {
            catalogCtl.paintFocus(tipIdx, {
              soft: true,
              scrollCatalog: false,
              scrollRail: false,
              followRail: false,
            });
          } catch {
            /* ignore */
          }
        }
      }
      return;
    }

    railPaintLock = true;
    cancelTipHide();
    try {
      rail.replaceChildren();
      railRows.forEach((c, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'rail-dot' + (i === railActive ? ' is-on' : '');
        btn.dataset.railI = String(i);
        btn.setAttribute(
          'aria-label',
          (c.question || labels().unknownQuestion || `Turn ${i + 1}`).slice(0, 80),
        );
        // Custom catalog tip only — never native title (OS tooltip = extra white bar).
        btn.removeAttribute('title');
        btn.innerHTML = '<i aria-hidden="true"></i>';
        let readyTimer = 0;
        btn.addEventListener('pointerenter', (e) => {
          lastPtr = { x: e.clientX, y: e.clientY };
          railZoneHot = true;
          // Open catalog quickly — long linger felt like "directory never loads".
          cancelTipHide();
          setRailClasses(railActive, i);
          clearTimeout(readyTimer);
          if (catalogIsOpen()) {
            showCatalogPeek(i);
            return;
          }
          readyTimer = setTimeout(() => {
            showCatalogPeek(i);
          }, 60);
        });
        btn.addEventListener('pointerleave', (e) => {
          clearTimeout(readyTimer);
          if (railPaintLock) return;
          // Shared rail+tip hover zone — leaving one dot for another must not hide.
          if (pointerInRailOrTip(e.relatedTarget)) return;
          if (catalogPinned || catalogIsOpen()) return;
          setRailClasses(railActive);
          scheduleTipHide(360);
        });
        btn.addEventListener('focus', () => {
          railZoneHot = true;
          cancelTipHide();
          showCatalogPeek(i);
        });
        btn.addEventListener('blur', (e) => {
          if (railPaintLock) return;
          if (pointerInRailOrTip(e.relatedTarget)) return;
          if (catalogPinned || catalogIsOpen()) return;
          setRailClasses(railActive);
          scheduleTipHide(360);
        });
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          clearTimeout(readyTimer);
          activateRailIndex(i, { jump: true });
        });
        rail.append(btn);
      });
      // Scroll the active mark inside the rail only — never page.scrollIntoView.
      if (railActive >= 0) {
        const on = rail.querySelector(`[data-rail-i="${railActive}"]`);
        if (on) scrollRailDotIntoView(on);
      }
      try {
        // Directory first fill / outline grow: stay on newest end; follow only after page scrolls.
        bindPageFollowScroll({ syncNow: !startAtNewestEnd });
      } catch {
        /* ignore */
      }
      // Soft refresh: never hideTip mid-hover; rebuild or refocus catalog if it was open.
      if (tipWasOpen && railRows.length) {
        // Outline grow (20 → N): remap tip by turn identity / keep newest — never raw index.
        const idx = tipIndexAfterRowGrow(prevTip, prevCount, prevTipMeta, railRows.length);
        railTipIndex = idx;
        // Row count grew (outline filled in): rebuild list on the remapped tip.
        if (prevCount !== railRows.length) openCatalogPeek(idx);
        else {
          try {
            catalogCtl?.paintFocus?.(idx, {
              soft: true,
              scrollCatalog: false,
              scrollRail: true,
              followRail: true,
            });
          } catch {
            focusCatalogPeek(idx);
          }
        }
        if (catalogCtl) catalogCtl.rowCount = railRows.length;
        if (catalogCtl?.kicker) {
          try {
            catalogCtl.kicker.textContent = fill(
              labels().timelineCount || labels().pickAnswer || '{n}',
              { n: railRows.length },
            );
          } catch {
            /* ignore */
          }
        }
      }
    } finally {
      queueMicrotask(() => {
        railPaintLock = false;
      });
    }
  }

  /**
   * Distinct “arrived” cue for catalog jumps (not the soft in-progress chime).
   * Three-note Lookon motif via Web Audio — no asset file.
   */
  function playJumpLandedSound() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!jumpAudioCtx || jumpAudioCtx.state === 'closed') jumpAudioCtx = new AC();
      const ctx = jumpAudioCtx;
      if (ctx.state === 'suspended') ctx.resume?.();
      const now = ctx.currentTime;
      const tone = (freq, t0, dur, gainPeak, type = 'sine') => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      };
      // Arrival motif: low confirm → bright land → soft resolve (recognizable vs loading).
      tone(392, now, 0.11, 0.04, 'triangle');
      tone(523.25, now + 0.09, 0.12, 0.055, 'sine');
      tone(784, now + 0.2, 0.18, 0.038, 'sine');
      tone(1046.5, now + 0.28, 0.1, 0.02, 'triangle');
    } catch {
      /* autoplay / AudioContext unavailable */
    }
  }

  function jumpHandsOffText() {
    const L = labels();
    return (
      L.jumpHandsOff ||
      '可先去做别的事，「过目」跳好转好会提醒你'
    );
  }

  function pageLooksAway() {
    try {
      if (document.visibilityState === 'hidden') return true;
      if (typeof document.hasFocus === 'function' && !document.hasFocus()) return true;
    } catch {
      /* ignore */
    }
    return false;
  }

  /** OS / Chrome toast when the user left the tab during a long jump. */
  function notifyJumpLandedOs(text, preview) {
    const L = labels();
    const title = L.jumpLandedNotifyTitle || '过目 · 跳转完成';
    const body = String(preview || text || L.jumped || '已跳到目标对话').trim().slice(0, 160);
    void runtimeSend({
      type: 'jump_landed_notify',
      payload: { title, message: body },
    }).catch(() => {});
  }

  function setRailDotLoading(index, on) {
    const rail = ui?.rail;
    if (!rail) return;
    rail.querySelectorAll('.rail-dot.is-loading').forEach((btn) => {
      btn.classList.remove('is-loading');
    });
    if (on && index >= 0) {
      const btn = rail.querySelector(`[data-rail-i="${index}"]`);
      if (btn) btn.classList.add('is-loading');
    }
  }

  /** Begin / update scrub+rail loading UI while paging across many turns. */
  function beginJumpProgress(fromIndex, toIndex, text) {
    const n = railRows.length;
    if (n <= 0) return;
    jumpProgressFrom = Math.max(0, Math.min(n - 1, fromIndex));
    jumpProgressTo = Math.max(0, Math.min(n - 1, toIndex));
    jumpProgressRatio = 0.04;
    jumpProgressLastUi = 0;
    const hands = jumpHandsOffText();
    setRailDotLoading(jumpProgressTo, true);
    // Tip open → banner only (corner chip would sit under tip-ask).
    setLoading(true, labels().jumping || '正在跳转…', { pct: 4 });
    if (!catalogIsOpen()) toast(text || hands);
    paintJumpProgressUi({
      ratio: jumpProgressRatio,
      text: text || hands,
      force: true,
    });
  }

  function paintJumpProgressUi(opts = {}) {
    const n = railRows.length;
    if (n <= 0 || jumpProgressTo < 0) return;
    const from = jumpProgressFrom >= 0 ? jumpProgressFrom : Math.max(0, n - 1);
    const to = jumpProgressTo;
    const ratio = Math.max(0, Math.min(1, Number(opts.ratio) || jumpProgressRatio || 0));
    const idx = Math.round(from + (to - from) * ratio);
    const now = Date.now();
    // Throttle DOM churn while Doubao pages quickly.
    if (
      !opts.force &&
      now - jumpProgressLastUi < 90 &&
      Math.abs(ratio - jumpProgressRatio) < 0.02
    ) {
      jumpProgressRatio = Math.max(jumpProgressRatio, ratio);
      return;
    }
    jumpProgressRatio = ratio;
    jumpProgressLastUi = now;
    const hands = jumpHandsOffText();
    try {
      catalogCtl?.setJumpProgress?.({
        active: true,
        from,
        to,
        ratio,
        index: idx,
        banner: hands,
      });
    } catch {
      /* ignore */
    }
    setLoading(true, labels().jumping || '正在跳转…', { pct: Math.round(ratio * 100) });
    setRailClasses(to);
    setRailDotLoading(to, true);
    const btn = ui?.rail?.querySelector(`[data-rail-i="${to}"]`);
    if (btn) scrollRailDotIntoView(btn);
  }

  function updateJumpProgress(partial = {}) {
    if (jumpProgressTo < 0) return;
    // Soft ceiling while paging — never park the UI at 99%. Land may set 1.
    const raw = Number(partial.ratio);
    const softMax = partial.force && Number.isFinite(raw) && raw >= 1 ? 1 : 0.94;
    const capped = Number.isFinite(raw)
      ? Math.max(0, Math.min(softMax, raw))
      : jumpProgressRatio;
    const ratio = Math.max(jumpProgressRatio, capped);
    paintJumpProgressUi({
      ratio,
      text: partial.text,
      force: !!partial.force,
    });
  }

  function endJumpProgress(opts = {}) {
    const landedIndex = Number.isInteger(opts.index) ? opts.index : jumpProgressTo;
    setRailDotLoading(-1, false);
    setLoading(false);
    try {
      catalogCtl?.setJumpProgress?.({
        active: false,
        landed: !!opts.landed,
        index: landedIndex,
        text: opts.text,
      });
    } catch {
      /* ignore */
    }
    jumpProgressFrom = -1;
    jumpProgressTo = -1;
    jumpProgressRatio = 0;
    jumpProgressLastUi = 0;
  }

  function toast(text, opts = {}) {
    const box = ensureUi();
    if (!box) return;
    const msg = String(text || '').trim();
    if (!msg) return;
    box.root.querySelectorAll('.toast').forEach((n) => n.remove());
    if (box.panel) box.panel.querySelectorAll('.toast').forEach((n) => n.remove());
    const note = document.createElement('div');
    note.className = 'toast' + (opts.landed ? ' is-landed' : '');
    note.setAttribute('role', 'status');
    const row = document.createElement('div');
    row.className = 'toast-row';
    const label = document.createElement('span');
    label.textContent = msg;
    // Arrival: soft check chip. In-flight: bouncing dots.
    if (!opts.landed) {
      const dots = document.createElement('span');
      dots.className = 'lookon-dots';
      dots.setAttribute('aria-hidden', 'true');
      dots.innerHTML = '<i></i><i></i><i></i>';
      row.append(dots, label);
    } else {
      const check = document.createElement('span');
      check.className = 'toast-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      row.append(check, label);
    }
    note.append(row);
    // Open panel covers the corner toast — stick status inside the panel instead.
    if (box.panel && !box.panel.hidden) {
      note.classList.add('toast-in');
      const head = box.panel.querySelector('.panel-head');
      if (head?.nextSibling) box.panel.insertBefore(note, head.nextSibling);
      else box.panel.prepend(note);
    } else {
      box.root.append(note);
    }
    setTimeout(() => {
      try {
        note.remove();
      } catch {
        /* ignore */
      }
    }, opts.landed ? 3200 : 2800);
  }

  /** User prompt is the previous sibling of the assistant bubble (Kimi / DeepSeek / …). */
  function previousUserTurn(node) {
    if (!node) return null;
    const USER =
      '.chat-content-item-user, .segment-user, .ds-message[data-role="user"], .ds-message.ds-message--user, .lookon-ds-user, .cr-self-message, .cr-user-content, .cb-user-message, .lookon-wb-user, .agent-chat__list__item--human, .agent-chat__list__item--user, .lookon-yb-user, [data-role="user"]';
    const ASSIST =
      '.chat-content-item-assistant, .segment-assistant, .ds-message[data-role="assistant"], .ds-message.ds-message--assistant, .lookon-ds-assistant, .cr-assistant-message, .cr-markdown, .cb-assistant-message, .lookon-wb-assistant, .agent-chat__list__item--ai, .lookon-yb-assistant, [data-role="assistant"]';
    const ROW = `${USER}, ${ASSIST}, .chat-content-item, .segment, .ds-message, .cr-text-block, .agent-chat__list__item, [data-virtual-list-item-key]`;
    try {
      // Already on / inside the user prompt — do not walk to an earlier turn.
      if (node.matches?.(USER)) return node;
      const nestedUser = node.closest?.(USER);
      if (nestedUser && !node.matches?.(ASSIST) && !node.closest?.(ASSIST)) {
        return nestedUser;
      }
      const assist = (node.matches?.(ASSIST) && node) || node.closest?.(ASSIST);
      let start =
        assist ||
        node.closest?.('[data-virtual-list-item-key]') ||
        node.closest?.(ROW) ||
        node;
      // DeepSeek virtual row wraps .ds-message — climb to the list item for sibling walk.
      const vl = start.closest?.('[data-virtual-list-item-key]');
      if (vl) start = vl;
      let prev = start.previousElementSibling;
      for (let i = 0; prev && i < 10; i++, prev = prev.previousElementSibling) {
        if (prev.matches?.(USER)) return prev;
        const inner = prev.querySelector?.(USER);
        if (inner) return inner;
        // Live DeepSeek: no data-role — user row is .ds-message without assistant markdown.
        const ds = prev.matches?.('.ds-message')
          ? prev
          : prev.querySelector?.('.ds-message');
        if (
          ds &&
          !ds.querySelector?.(
            '.ds-assistant-message-main-content, .ds-markdown, .ds-think-content',
          )
        ) {
          return ds;
        }
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  function jumpAnchor(node) {
    if (!node?.closest) return node;
    try {
      // Prefer explicit question node, then Kimi previous-user sibling, then ChatGPT ancestors.
      if (node.dataset?.lookonJumpUser === '1') return node;
      const kimiUser = previousUserTurn(node);
      if (kimiUser) return kimiUser;
      return (
        node.closest(
          [
            // User prompt first — jump target is the question, not the answer.
            '[data-user-message-bubble]',
            '[data-message-author-role="user"]',
            '[data-message-role="user"]',
            '[data-role="user"]',
            '[data-testid="send_message"]',
            '[data-testid="union_message"]',
            '[data-chatgpt-search-unit-key$=":user"]',
            '[data-content-search-unit-key$=":user"]',
            '[data-thread-user-message-navigation-content]',
            'article[data-turn="user"]',
            'section[data-turn="user"]',
            '[data-chatgpt-selection-message-id]',
            '[data-message-id]',
            '[data-testid^="conversation-turn-"]',
            '[data-test-id^="conversation-turn-"]',
            'article[data-turn]',
            'section[data-turn]',
            '.group\\/conversation-turn',
            '.chat-content-item-user',
            '.segment-user',
            '.ds-message[data-role="user"]',
            '.lookon-ds-user',
            '.ds-message',
            '.chat-content-item-assistant',
            '.chat-content-item',
            '[data-virtual-list-item-key]',
          ].join(','),
        ) || node
      );
    } catch {
      return node;
    }
  }

  function normBlob(s) {
    return String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Short prompts like「你看看」must NOT prefix-match a longer first turn.
  function questionMatches(stored, needle) {
    const q = normBlob(stored);
    const n = normBlob(needle);
    if (!q || !n || n.length < 2) return false;
    if (q === n) return true;
    if (n.length < 12) return false;
    if (q.startsWith(n) || n.startsWith(q)) return true;
    const slice = Math.min(40, n.length, q.length);
    return q.includes(n.slice(0, slice)) || n.includes(q.slice(0, slice));
  }

  function resolveLiveCandidate(c) {
    if (!c) return null;
    // Fresh scan first — ChatGPT remounts turns; cached nodes go stale.
    const adapter = adapterFor();
    const list = adapter?.candidates?.() || [];
    if (adapter?.id === 'dsh' && Number.isInteger(c.turnIndex)) {
      return list.find((x) => x.turnIndex === c.turnIndex && x.node?.isConnected) || null;
    }
    const qNeedle = normBlob(c.question);
    const ids = [c.messageId, c.answerMessageId, c.answerId]
      .map((x) => String(x || '').trim())
      .filter((x) => x.length >= 6);
    if (ids.length) {
      const byId = list.find(
        (x) => x.node?.isConnected && x.messageId && ids.includes(String(x.messageId)),
      );
      if (byId && (!qNeedle || questionMatches(byId.question, qNeedle) || !byId.question)) return byId;
    }
    if (qNeedle.length >= 2) {
      const hits = list.filter((x) => questionMatches(x.question, qNeedle) && x.node?.isConnected);
      if (hits.length === 1) return hits[0];
      if (hits.length > 1) {
        const exact = hits.find((x) => normBlob(x.question) === qNeedle);
        if (exact) return exact;
        if (Number.isInteger(c.turnIndex)) {
          const byTurn = hits.find((x) => x.turnIndex === c.turnIndex);
          if (byTurn) return byTurn;
        }
        if (Number.isInteger(c.outlineIndex)) {
          const byOl = hits.find((x) => x.outlineIndex === c.outlineIndex);
          if (byOl) return byOl;
        }
        if (Number.isInteger(c.order)) {
          const byOrder = hits.find((x) => x.order === c.order);
          if (byOrder) return byOrder;
        }
      }
      // Looser: leading sentence / prefix (API outline text often trims differently).
      if (!hits.length && qNeedle.length >= 8) {
        const lead = qNeedle.slice(0, Math.min(28, qNeedle.length));
        const soft = list.find((x) => {
          if (!x.node?.isConnected) return false;
          const lq = normBlob(x.question);
          if (!lq) return false;
          if (lq.includes(lead)) return true;
          // Catalog may hold the full prompt while live harvest only saw a suffix.
          const liveLead = lq.slice(0, Math.min(28, lq.length));
          return liveLead.length >= 8 && qNeedle.includes(liveLead);
        });
        if (soft) return soft;
      }
    }
    // DSH outlineSlot ghosts have turnIndex but no question yet — match remounted seats by turn.
    if (
      (adapter?.id === 'dsh' || c?.platform === 'dsh' || c?.outlineSlot) &&
      Number.isFinite(c?.turnIndex) &&
      c.turnIndex >= 0
    ) {
      const byTurn = list.find(
        (x) =>
          x?.node?.isConnected &&
          !x.outlineSlot &&
          Number.isFinite(x.turnIndex) &&
          x.turnIndex === c.turnIndex,
      );
      if (byTurn) return byTurn;
      const byOl =
        Number.isInteger(c.outlineIndex) && c.outlineIndex >= 0
          ? list.find(
              (x) =>
                x?.node?.isConnected &&
                !x.outlineSlot &&
                Number.isInteger(x.outlineIndex) &&
                x.outlineIndex === c.outlineIndex,
            )
          : null;
      if (byOl) return byOl;
    }
    if (c.node?.isConnected) return c;
    return null;
  }

  // Conversation viewport: ancestor of the turn first, else site hint.
  // ChatGPT uses column-reverse + pin (Voyager notes) — reimplemented, not copied.
  const SCROLL_ANCHOR = 0.45;
  const reverseScrollCache = new WeakMap();

  function isScrollableY(el) {
    if (!el) return false;
    let oy = '';
    try {
      oy = getComputedStyle(el).overflowY;
    } catch {
      return false;
    }
    if (!(oy === 'auto' || oy === 'scroll' || oy === 'overlay')) return false;
    return el.scrollHeight > el.clientHeight + 4;
  }

  function findScrollContainer(from) {
    let cur = from?.parentElement || null;
    let walked = null;
    for (let i = 0; cur && cur !== document.body && i < 28; i++, cur = cur.parentElement) {
      if (isScrollableY(cur)) {
        walked = cur;
        break;
      }
    }
    const hinted = adapterFor()?.scrollContainer?.();
    if (hinted?.isConnected && from && hinted.contains(from) && isScrollableY(hinted)) return hinted;
    if (walked) return walked;
    if (hinted?.isConnected) return hinted;
    return null;
  }

  function isReverseScroller(container) {
    let cached = reverseScrollCache.get(container);
    if (cached !== undefined) return cached;
    try {
      const style = getComputedStyle(container);
      cached = style.flexDirection === 'column-reverse' && /flex/.test(style.display);
    } catch {
      cached = false;
    }
    reverseScrollCache.set(container, cached);
    return cached;
  }

  function scrollRange(container) {
    return Math.max(0, container.scrollHeight - container.clientHeight);
  }

  // Logical offset from conversation start (handles ChatGPT column-reverse).
  function readScrollOffset(container) {
    if (!container) return window.scrollY || document.documentElement.scrollTop || 0;
    return isReverseScroller(container)
      ? container.scrollTop + scrollRange(container)
      : container.scrollTop;
  }

  function releaseScrollPin(container) {
    if (!container) return;
    try {
      container.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }),
      );
    } catch {
      /* ignore */
    }
  }

  function applyScrollOffset(container, logicalTop, opts = {}) {
    if (!container) {
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const top = Math.max(0, Math.min(max, logicalTop));
      try {
        window.scrollTo(0, top);
      } catch {
        document.documentElement.scrollTop = top;
      }
      return;
    }
    const range = scrollRange(container);
    const next = isReverseScroller(container)
      ? Math.min(0, Math.max(-range, logicalTop - range))
      : Math.max(0, Math.min(range, logicalTop));
    if (opts.unpin) releaseScrollPin(container);
    try {
      if (typeof container.scrollTo === 'function') container.scrollTo({ top: next, behavior: 'auto' });
      else container.scrollTop = next;
    } catch {
      container.scrollTop = next;
    }
  }

  function scrollNodeIntoView(node, opts = {}) {
    if (!node) return false;
    const target = jumpAnchor(node) || node;
    const viewport = findScrollContainer(target);
    // 'start' pins the question top into view — center lands mid-waist on long prompts.
    const alignStart = opts.align === 'start';
    const frac = alignStart ? 0.12 : SCROLL_ANCHOR;
    try {
      const tRect = target.getBoundingClientRect();
      const edge = alignStart ? Math.min(24, Math.max(0, tRect.height * 0.02)) : tRect.height / 2;
      if (viewport) {
        const vRect = viewport.getBoundingClientRect();
        const logical =
          readScrollOffset(viewport) + (tRect.top - vRect.top) + edge - viewport.clientHeight * frac;
        applyScrollOffset(viewport, logical, opts);
      } else {
        const logical =
          (window.scrollY || document.documentElement.scrollTop || 0) +
          tRect.top +
          edge -
          window.innerHeight * frac;
        applyScrollOffset(null, logical, opts);
      }
      return true;
    } catch {
      try {
        target.scrollIntoView({
          block: alignStart ? 'start' : 'center',
          inline: 'nearest',
          behavior: 'auto',
        });
        return true;
      } catch {
        return false;
      }
    }
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // Prefer stable ids; bare question text collapses repeats ("继续" / "你看看").
  function candidateKey(c) {
    // DSH data-chat-turn is session-stable — match ghost outline slots to remounted seats.
    if (
      (c?.platform === 'dsh' || c?.outlineSlot) &&
      Number.isFinite(c?.turnIndex) &&
      c.turnIndex >= 0
    ) {
      return `dsh:${c.turnIndex}`;
    }
    const mid = String(c?.messageId || '').trim();
    // DeepSeek virtual keys are short (`ds-vl-1`); still stable within a session.
    if (mid.length >= 6) return `id:${mid}`;
    // Outline index before turnIndex — API order is the full catalog when DOM is partial.
    if (Number.isInteger(c?.outlineIndex) && c.outlineIndex >= 0) {
      return `ol:${c.outlineIndex}:${normBlob(c?.question).slice(0, 40)}`;
    }
    if (Number.isFinite(c?.turnIndex) && c.turnIndex >= 0) {
      return `ti:${c.turnIndex}:${normBlob(c?.question).slice(0, 40)}`;
    }
    if (Number.isInteger(c?.order) && c.order >= 0 && normBlob(c?.question).length >= 2) {
      return `or:${c.order}:${normBlob(c?.question).slice(0, 40)}`;
    }
    const q = normBlob(c?.question).slice(0, 64);
    if (q.length >= 2) return `q:${q}`;
    return `t:${normBlob(c?.text).slice(0, 48)}`;
  }

  function resetTimelineMemory(route = location.pathname) {
    timelineAccum = [];
    timelineRoute = route;
    outlineCache = { route: '', prompts: null, at: 0 };
  }

  /** Path + search + conversation id — DSH often keeps pathname=/ while swapping sessions. */
  function timelineSessionKey(adapter = adapterFor()) {
    const path = `${location.pathname}${location.search || ''}`;
    let id = '';
    try {
      id = String(adapter?.conversationId?.(location.href, document) || '').trim();
    } catch {
      id = '';
    }
    return id ? `${path}|${id}` : path;
  }

  /**
   * True when the newly harvested window looks like a different chat
   * (near-zero key overlap) — e.g. DSH SPA session switch without URL change.
   */
  function railIdentityShift(prev, next) {
    const a = Array.isArray(prev) ? prev : [];
    const b = Array.isArray(next) ? next : [];
    if (!a.length || !b.length) return false;
    if (adapterFor()?.id === 'dsh') {
      // A different mounted window is not proof of a different session. Only
      // conflicting durable node ids at the same turn establish that here.
      const known = new Map(a.filter((c) => c.messageId && !c.outlineSlot)
        .map((c) => [c.turnIndex, c.messageId]));
      const comparable = b.filter((c) => Number.isFinite(c.turnIndex) &&
        c.messageId && !c.outlineSlot && known.has(c.turnIndex));
      return comparable.length > 0 && comparable.every((c) => known.get(c.turnIndex) !== c.messageId);
    }
    const prevKeys = new Set(a.map((c) => candidateKey(c)).filter(Boolean));
    if (!prevKeys.size) return false;
    let hit = 0;
    for (const c of b) {
      const k = candidateKey(c);
      if (k && prevKeys.has(k)) hit += 1;
    }
    const denom = Math.min(a.length, b.length, 8);
    return hit < 2 && hit / Math.max(1, denom) < 0.25;
  }

  function forceRailSessionReset(reason = '') {
    try {
      adapterFor()?.resetStickyIdentity?.();
    } catch {
      /* ignore */
    }
    resetTimelineMemory(timelineSessionKey());
    railRows = [];
    railActive = -1;
    railTipIndex = -1;
    jumpFocusLock = -1;
    jumpInFlightIndex = -1;
    try {
      if (catalogIsOpen()) hideTip(0, { force: true });
    } catch {
      /* ignore */
    }
    void reason;
  }

  function frames(n = 2) {
    return new Promise((resolve) => {
      let left = Math.max(1, n);
      const tick = () => {
        left -= 1;
        if (left <= 0) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  // One write + settle — retry loops rearrange ChatGPT's virtual list.
  async function forceScrollTo(viewport, logical) {
    if (!viewport) return;
    applyScrollOffset(viewport, logical, { unpin: true });
    await waitDomQuiet(viewport, 280);
  }

  // Wait for host remount after a scripted scroll (Voyager awaitAnswer idea).
  function waitDomQuiet(root, capMs = 320) {
    return new Promise((resolve) => {
      let done = false;
      let quietTimer = null;
      const finish = () => {
        if (done) return;
        done = true;
        try {
          obs.disconnect();
        } catch {
          /* ignore */
        }
        if (quietTimer) clearTimeout(quietTimer);
        clearTimeout(cap);
        resolve();
      };
      const bump = () => {
        if (done) return;
        if (quietTimer) clearTimeout(quietTimer);
        quietTimer = setTimeout(finish, 70);
      };
      const obs = new MutationObserver(bump);
      try {
        obs.observe(root || document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'data-turn-key', 'data-message-id'],
        });
      } catch {
        /* ignore */
      }
      const cap = setTimeout(finish, capMs);
      bump();
    });
  }

  function roughlyInView(node, viewport, opts = {}) {
    const target = jumpAnchor(node) || node;
    if (!target?.getBoundingClientRect) return false;
    const r = target.getBoundingClientRect();
    if (r.height < 4 && r.width < 4) return false;
    const top = viewport ? viewport.getBoundingClientRect().top : 0;
    const bottom = viewport ? viewport.getBoundingClientRect().bottom : window.innerHeight;
    if (opts.align === 'start') {
      // Long prompts: midpoint-in-view is still half-waist — require the top band.
      const band = top + Math.min((bottom - top) * 0.28, 180);
      return r.top >= top - 12 && r.top <= band + 24;
    }
    const mid = r.top + r.height / 2;
    return mid >= top + 32 && mid <= bottom - 32;
  }

  // ChatGPT thread: first DOM child is newest under column-reverse.
  function chronoCompare(a, b, reverse) {
    if (Number.isFinite(a.outlineIndex) && Number.isFinite(b.outlineIndex) && a.outlineIndex !== b.outlineIndex) {
      return a.outlineIndex - b.outlineIndex;
    }
    if (Number.isFinite(a.turnIndex) && Number.isFinite(b.turnIndex) && a.turnIndex !== b.turnIndex) {
      return a.turnIndex - b.turnIndex;
    }
    if (a.node?.isConnected && b.node?.isConnected) {
      const pos = a.node.compareDocumentPosition(b.node);
      // FOLLOWING = b after a in DOM. Reverse flex → later in DOM is older.
      if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return reverse ? 1 : -1;
      if (pos & Node.DOCUMENT_POSITION_PRECEDING) return reverse ? -1 : 1;
    }
    const ao = a.order ?? 0;
    const bo = b.order ?? 0;
    return reverse ? bo - ao : ao - bo;
  }

  function sortTimeline(list, reverse = false) {
    return list.slice().sort((a, b) => chronoCompare(a, b, reverse));
  }

  // Stitch a mounted window into the grow-only list (simplified Voyager turnMerge).
  function mergeMountedWindow(accum, mounted, reverse) {
    const win = sortTimeline(
      (mounted || [])
        .map((c) => {
          const key = candidateKey(c);
          if (!key || key === 'q:' || key === 't:') return null;
          return { ...c, key, scrollHint: undefined };
        })
        .filter(Boolean),
      reverse,
    );
    if (!win.length) return accum;

    if (!accum.length) return win;

    const indexByKey = new Map(accum.map((c, i) => [c.key, i]));
    const matched = win.map((c) => (indexByKey.has(c.key) ? indexByKey.get(c.key) : -1));
    const hasAnchor = matched.some((i) => i >= 0);

    const refresh = (prev, live) => {
      const F = fidelityApi();
      const liveText = String(live.text || '').trim();
      const prevText = String(prev.text || '').trim();
      let pickedText = prevText;
      let pickedSource = prev.contentSource || live.contentSource || 'unknown';
      let pickedCompleteness = prev.contentCompleteness;
      if (live.pending && !liveText) {
        pickedText = prevText;
      } else if (F?.pickBetterContent) {
        const picked = F.pickBetterContent(
          prevText,
          liveText,
          {
            contentSource: prev.contentSource || 'unknown',
            contentCompleteness: prev.pending
              ? 'streaming'
              : prev.contentCompleteness || 'unknown',
          },
          {
            contentSource: live.contentSource || 'dom',
            contentCompleteness: live.pending
              ? 'streaming'
              : live.contentCompleteness || 'unknown',
            pending: live.pending,
          },
        );
        pickedText = picked.content;
        pickedSource = picked.contentSource || pickedSource;
        pickedCompleteness = picked.contentCompleteness || pickedCompleteness;
      } else {
        pickedText = (!live.pending && liveText) || prevText;
        if (pickedText === liveText) pickedSource = live.contentSource || 'dom';
      }
      return {
        ...prev,
        node: live.node?.isConnected ? live.node : prev.node,
        questionNode:
          live.questionNode?.isConnected
            ? live.questionNode
            : prev.questionNode?.isConnected
              ? prev.questionNode
              : live.questionNode || prev.questionNode || null,
        text: pickedText,
        answerMessageId: live.answerMessageId || prev.answerMessageId,
        contentSource: pickedSource,
        contentCompleteness: pickedCompleteness,
        // Prefer the clearer human prompt — live virtual windows often truncate / chrome-pollute.
        question: preferCatalogQuestion(live.question, prev.question),
        // Keep the longer stable id (outline UUID > short ds-vl-* remount churn).
        messageId: (() => {
          const a = String(live.messageId || '').trim();
          const b = String(prev.messageId || '').trim();
          if (a.length >= b.length && a.length >= 6) return a;
          return b || a || prev.messageId;
        })(),
        turnIndex: Number.isFinite(live.turnIndex) ? live.turnIndex : prev.turnIndex,
        outlineIndex: Number.isFinite(live.outlineIndex) ? live.outlineIndex : prev.outlineIndex,
        pending: live.pending && prev.pending ? true : live.pending && !prev.text ? true : undefined,
        userCreatedAt: live.userCreatedAt || prev.userCreatedAt || live.createdAt || prev.createdAt,
        createdAt: live.createdAt || prev.createdAt || live.userCreatedAt || prev.userCreatedAt,
        answerCreatedAt: live.answerCreatedAt || prev.answerCreatedAt,
        // Clear ghost only when a real prompt lands — answer-only would drop the row
        // in filterTimelineQuestions (no Q + no outlineSlot) and shrink the rail.
        outlineSlot: (() => {
          const q = preferCatalogQuestion(live.question, prev.question);
          if (String(q || '').trim()) return undefined;
          return live.outlineSlot || prev.outlineSlot || undefined;
        })(),
        scrollHint: undefined,
        key: prev.key,
      };
    };

    if (!hasAnchor) {
      // Unexplored region: place by turn/outline, else after known (newer) or before (older guess).
      const first = win[0];
      const lastKnown = accum[accum.length - 1];
      const firstKnown = accum[0];
      const newer =
        (Number.isFinite(first.turnIndex) &&
          Number.isFinite(lastKnown.turnIndex) &&
          first.turnIndex > lastKnown.turnIndex) ||
        (Number.isFinite(first.outlineIndex) &&
          Number.isFinite(lastKnown.outlineIndex) &&
          first.outlineIndex > lastKnown.outlineIndex);
      const older =
        (Number.isFinite(first.turnIndex) &&
          Number.isFinite(firstKnown.turnIndex) &&
          first.turnIndex < firstKnown.turnIndex) ||
        (Number.isFinite(first.outlineIndex) &&
          Number.isFinite(firstKnown.outlineIndex) &&
          first.outlineIndex < firstKnown.outlineIndex);
      if (older && !newer) return [...win, ...accum];
      return [...accum, ...win];
    }

    const next = accum.map((c) => ({ ...c }));
    const insertBefore = new Map();
    let lastAnchor = -1;
    const beforeFirst = [];

    win.forEach((live, i) => {
      const knownIdx = matched[i];
      if (knownIdx >= 0) {
        next[knownIdx] = refresh(next[knownIdx], live);
        lastAnchor = knownIdx;
        return;
      }
      if (lastAnchor < 0) beforeFirst.push(live);
      else {
        const bag = insertBefore.get(lastAnchor) || [];
        bag.push(live);
        insertBefore.set(lastAnchor, bag);
      }
    });

    const out = [];
    if (beforeFirst.length) out.push(...beforeFirst);
    next.forEach((marker, index) => {
      out.push(marker);
      const bag = insertBefore.get(index);
      if (bag) out.push(...bag);
    });
    return out;
  }

  // ChatGPT parts: strings, or objects with .text / nested content (multimodal).
  function partsToText(parts) {
    if (!Array.isArray(parts)) return typeof parts === 'string' ? parts : '';
    return parts
      .map((p) => {
        if (typeof p === 'string') return p;
        if (p && typeof p === 'object') {
          if (typeof p.text === 'string') return p.text;
          if (typeof p.content === 'string') return p.content;
          if (typeof p.input_text === 'string') return p.input_text;
          if (Array.isArray(p.parts)) return partsToText(p.parts);
          if (Array.isArray(p.content)) return partsToText(p.content);
        }
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }

  function chatgptMessageText(msg) {
    const content = msg?.content;
    if (content == null) return '';
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return partsToText(content);
    return (
      partsToText(content.parts) ||
      (typeof content.text === 'string' ? content.text : '') ||
      (typeof content.value === 'string' ? content.value : '')
    );
  }

  function chatgptAnswerForNode(nodeId, mapping) {
    const meta = chatgptAnswerMetaForNode(nodeId, mapping);
    return meta.text;
  }

  /** Best assistant reply under a user node, plus create_time / answer id when present. */
  function chatgptAnswerMetaForNode(nodeId, mapping) {
    const start = mapping?.[nodeId]?.children;
    if (!Array.isArray(start)) return { text: '', createTime: 0, answerMessageId: '' };
    const queue = [...start];
    const seen = new Set();
    let best = '';
    let bestCreate = 0;
    let bestId = '';
    while (queue.length && seen.size < 80) {
      const id = queue.shift();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const msg = mapping[id]?.message;
      if (msg?.author?.role === 'assistant') {
        const text = chatgptMessageText(msg).trim();
        if (text.length > best.length) {
          best = text;
          bestCreate = sourceTimeMs(msg.create_time ?? msg.createTime ?? msg.update_time) || 0;
          bestId = String(msg.id || id || '').trim();
        }
      }
      const children = mapping[id]?.children;
      if (Array.isArray(children)) queue.push(...children);
    }
    return { text: best, createTime: bestCreate, answerMessageId: bestId };
  }

  async function chatgptAccessToken() {
    try {
      const res = await fetch('/api/auth/session', { credentials: 'include' });
      if (!res.ok) return '';
      const data = await res.json();
      return String(data?.accessToken || data?.access_token || '').trim();
    } catch {
      return '';
    }
  }

  /** DeepSeek web stores Bearer in localStorage / cookie (same-origin). */
  function deepseekAccessToken() {
    try {
      for (const k of ['userToken', 'token', 'authToken']) {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          const v = String(parsed?.value || parsed?.token || '').trim();
          if (v.length >= 16) return v;
        } catch {
          const v = String(raw || '').trim();
          if (v.length >= 16) return v;
        }
      }
      const m = document.cookie.match(/(?:^|;\s*)(?:auth_token|token)=([^;]+)/);
      if (m) {
        const v = decodeURIComponent(m[1] || '').trim();
        if (v.length >= 16) return v;
      }
    } catch {
      /* ignore */
    }
    return '';
  }

  /**
   * Full DeepSeek turn list via history_messages — fills virtualized gaps so the
   * catalog is not short one / waiting on click-to-remount.
   */
  async function fetchDeepseekOutline(adapter) {
    if (adapter?.id !== 'deepseek') return null;
    const id = adapter.conversationId?.(location.href);
    if (!id) return null;
    const route = location.pathname;
    if (outlineCache.route === route && outlineCache.prompts?.length && Date.now() - outlineCache.at < 15000) {
      return outlineCache.prompts;
    }
    const toPrompts =
      typeof adapter.messagesToPrompts === 'function'
        ? adapter.messagesToPrompts.bind(adapter)
        : null;
    if (!toPrompts) return null;
    try {
      const headers = {
        accept: '*/*',
        'x-client-platform': 'web',
        'x-client-version': '1.0.0-always',
        'x-app-version': '20241129.1',
      };
      const token = deepseekAccessToken();
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await fetch(
        `/api/v0/chat/history_messages?chat_session_id=${encodeURIComponent(id)}`,
        { method: 'GET', credentials: 'include', headers },
      );
      if (!res.ok) throw new Error(`http ${res.status}`);
      const data = await res.json();
      if (data?.code != null && Number(data.code) !== 0) throw new Error('biz');
      const biz = data?.data?.biz_data || data?.biz_data || data?.data || {};
      const messages = Array.isArray(biz.chat_messages)
        ? biz.chat_messages
        : Array.isArray(biz.messages)
          ? biz.messages
          : [];
      const prompts = toPrompts(messages);
      if (prompts?.length) {
        const fromMsgs = prompts.reduce(
          (acc, p) => {
            const u = sourceTimeMs(p.userCreatedAt || p.createdAt);
            const a = sourceTimeMs(p.answerCreatedAt);
            if (u && (!acc.createdAt || u < acc.createdAt)) acc.createdAt = u;
            if (a && a > acc.lastActivityAt) acc.lastActivityAt = a;
            if (u && u > acc.lastActivityAt) acc.lastActivityAt = u;
            return acc;
          },
          { createdAt: 0, lastActivityAt: 0 },
        );
        outlineCache = {
          route,
          prompts,
          at: Date.now(),
          createdAt: fromMsgs.createdAt || undefined,
          lastActivityAt: fromMsgs.lastActivityAt || fromMsgs.createdAt || undefined,
          timeSource: 'api',
        };
        return prompts;
      }
    } catch {
      /* fall through to memory / DOM */
    }
    // Fallback: previously snapped memory for this chat.
    try {
      const listed = await runtimeSend({
        type: 'saved:memoryList',
        platform: 'deepseek',
        query: id,
      });
      const convs = Array.isArray(listed?.conversations) ? listed.conversations : [];
      const conv =
        convs.find((c) => String(c.externalId || '') === id) ||
        convs.find((c) => String(c.externalId || '').includes(id)) ||
        null;
      if (!conv?.id) return null;
      const pack = await runtimeSend({ type: 'saved:memoryMessages', id: conv.id });
      const msgs = Array.isArray(pack?.messages) ? pack.messages : [];
      const fromMem = [];
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        if (String(m?.role || '') !== 'user') continue;
        if (m.hiddenAt) continue;
        const question = normBlob(m.content || m.text || '');
        if (question.length < 2) continue;
        let answer = '';
        let answerCreatedAt = 0;
        for (let j = i + 1; j < msgs.length; j++) {
          const n = msgs[j];
          if (String(n?.role || '') === 'user') break;
          if (String(n?.role || '') === 'assistant') {
            const t = normBlob(n.content || n.text || '');
            if (t.length > answer.length) answer = t;
            const at = sourceTimeMs(n.createdAt || n.timestamp);
            if (at > answerCreatedAt) answerCreatedAt = at;
          }
        }
        const userCreatedAt = sourceTimeMs(m.createdAt || m.timestamp) || 0;
        fromMem.push({
          question,
          answer,
          messageId: String(m.externalId || m.id || ''),
          outlineIndex: fromMem.length,
          ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
          ...(answerCreatedAt ? { answerCreatedAt } : {}),
        });
      }
      if (!fromMem.length) return null;
      outlineCache = { route, prompts: fromMem, at: Date.now(), timeSource: 'memory' };
      return fromMem;
    } catch {
      return null;
    }
  }

  /** Build catalog outline prompts from stored memory messages. */
  function memoryMessagesToOutlinePrompts(msgs) {
    const prompts = [];
    const list = Array.isArray(msgs) ? msgs : [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (String(m?.role || '') !== 'user') continue;
      if (m.hiddenAt) continue;
      const question = normBlob(m.content || m.text || '');
      if (question.length < 2) continue;
      let answer = '';
      let answerCreatedAt = 0;
      for (let j = i + 1; j < list.length; j++) {
        const n = list[j];
        if (String(n?.role || '') === 'user') break;
        if (String(n?.role || '') === 'assistant') {
          const t = normBlob(n.content || n.text || '');
          if (t.length > answer.length) answer = t;
          const at = sourceTimeMs(n.createdAt || n.timestamp);
          if (at > answerCreatedAt) answerCreatedAt = at;
        }
      }
      const userCreatedAt = sourceTimeMs(m.createdAt || m.timestamp) || 0;
      const outlineIndex = prompts.length;
      prompts.push({
        question,
        answer,
        messageId: String(m.externalId || m.id || ''),
        outlineIndex,
        // Imported turnIndex counts individual messages, including assistants.
        turnIndex: outlineIndex,
        platform: 'dsh',
        ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
        ...(answerCreatedAt ? { answerCreatedAt } : {}),
      });
    }
    return prompts;
  }

  /** Memory outline for a web/local platform when the live DOM is sparse / virtualized. */
  async function fetchMemoryPlatformOutline(adapter, platform) {
    if (adapter?.id !== platform) return null;
    const id = adapter.conversationId?.(location.href);
    if (!id) return null;
    const route = timelineSessionKey(adapter);
    if (outlineCache.route === route && outlineCache.prompts && Date.now() - outlineCache.at < 15000) {
      return outlineCache.prompts;
    }
    try {
      const listed = await runtimeSend({
        type: 'saved:memoryList',
        platform,
        query: id,
      });
      const convs = Array.isArray(listed?.conversations) ? listed.conversations : [];
      const conv =
        convs.find((c) => String(c.externalId || '') === id) ||
        convs.find((c) => String(c.externalId || '').includes(id)) ||
        null;
      if (!conv?.id) return null;
      const pack = await runtimeSend({ type: 'saved:memoryMessages', id: conv.id });
      const prompts = memoryMessagesToOutlinePrompts(pack?.messages);
      if (!prompts.length) return null;
      outlineCache = { route, prompts, at: Date.now() };
      return prompts;
    } catch {
      return null;
    }
  }

  /**
   * Live DSH often has conversationId `dsh-dom:<hash>` while imported ~/.dsh/sessions
   * store the real session UUID — exact externalId match fails. Score overlap between
   * mounted/live questions and stored user messages, then load that outline.
   */
  async function fetchDshOutlineByLiveOverlap(adapter) {
    if (adapter?.id !== 'dsh') return null;
    const liveQs = [];
    const pushQ = (raw) => {
      const q = normBlob(raw);
      if (q.length < 6) return;
      if (!liveQs.some((x) => x === q || questionMatches(x, q))) liveQs.push(q);
    };
    try {
      (adapter.candidates?.() || []).forEach((c) => pushQ(c?.question));
    } catch {
      /* ignore */
    }
    (railRows || []).forEach((c) => pushQ(c?.question));
    (timelineAccum || []).forEach((c) => pushQ(c?.question));
    if (!liveQs.length) return null;

    const route = location.pathname + (location.search || '');
    const convIds = [];
    const seen = new Set();
    const addConv = (id) => {
      const s = String(id || '').trim();
      if (!s || seen.has(s)) return;
      seen.add(s);
      convIds.push(s);
    };

    // Prefer indexed search on the longest distinctive live prompt.
    const needle = [...liveQs].sort((a, b) => b.length - a.length)[0].slice(0, 72);
    try {
      const searched = await runtimeSend({
        type: 'saved:memorySearch',
        query: needle,
        platform: 'dsh',
        limit: 24,
      });
      const hits = Array.isArray(searched?.hits) ? searched.hits : [];
      hits.forEach((h) => addConv(h?.conversationId));
    } catch {
      /* ignore */
    }
    try {
      const listed = await runtimeSend({
        type: 'saved:memoryList',
        platform: 'dsh',
        query: '',
      });
      (Array.isArray(listed?.conversations) ? listed.conversations : [])
        .slice(0, 32)
        .forEach((c) => addConv(c?.id));
    } catch {
      /* ignore */
    }
    if (!convIds.length) return null;

    let bestPrompts = null;
    let bestScore = 0;
    const railN = Math.max(railRows.length, timelineAccum.length, 0);
    for (const id of convIds.slice(0, 12)) {
      try {
        const pack = await runtimeSend({ type: 'saved:memoryMessages', id });
        const prompts = memoryMessagesToOutlinePrompts(pack?.messages);
        if (!prompts.length) continue;
        let score = 0;
        for (const lq of liveQs) {
          if (
            prompts.some(
              (p) =>
                normBlob(p.question) === lq ||
                questionMatches(p.question, lq) ||
                questionMatches(lq, p.question),
            )
          ) {
            score += 1;
          }
        }
        if (!score) continue;
        if (railN > 0 && Math.abs(prompts.length - railN) <= 2) score += 2;
        else if (railN > 0 && Math.abs(prompts.length - railN) <= 5) score += 1;
        if (score > bestScore) {
          bestScore = score;
          bestPrompts = prompts;
        }
      } catch {
        /* ignore */
      }
    }
    if (bestScore < 1 || !bestPrompts?.length) return null;
    outlineCache = {
      route,
      prompts: bestPrompts,
      at: Date.now(),
      timeSource: 'memory-overlap',
    };
    return bestPrompts;
  }

  /**
   * After catalog opens: pull native turn-nav previews (and memory if linked) so
   * ghost "…" rows get real titles without requiring ~/.dsh/sessions.
   */
  function dshExpectedTurnCount(adapter) {
    let maxNav = -1;
    try {
      adapter?.turnNavigator?.(document)?.querySelectorAll?.('button[data-index]')?.forEach((m) => {
        const i = Number(m.getAttribute('data-index'));
        if (Number.isFinite(i) && i > maxNav) maxNav = i;
      });
    } catch {
      /* ignore */
    }
    return Math.max(railRows.length, timelineAccum.length, maxNav >= 0 ? maxNav + 1 : 0);
  }

  let dshTitleHydrateGen = 0;
  async function hydrateDshCatalogTitles(focusIndex = -1) {
    const adapter = adapterFor();
    if (adapter?.id !== 'dsh') return;
    const gen = ++dshTitleHydrateGen;
    try {
      const outline = await fetchDshOutline(adapter);
      if (gen !== dshTitleHydrateGen || !outline?.length) return;
      outlineCache = {
        route: timelineSessionKey(adapter) || location.pathname + (location.search || ''),
        prompts: outline,
        at: Date.now(),
        timeSource: outline[0]?.nativeDshOutline ? 'native-rail' : outlineCache.timeSource || 'memory',
      };
      // Prefer in-place slot fill when row count already matches — avoids reopen thrash.
      if (railRows.length === outline.length || railRows.length >= outline.length - 1) {
        railRows = dedupeTimelineByQuestion(fillDshSlotsFromOutline(railRows, outline));
        timelineAccum = railRows.slice();
        if (catalogIsOpen()) refreshCatalogRowBodies();
      } else {
        const n = paintRailFromOutlinePrompts(adapter, outline, { silent: true, force: true });
        if (!n) return;
      }
      if (gen !== dshTitleHydrateGen || !catalogIsOpen()) return;
      const tipIdx =
        focusIndex >= 0
          ? Math.min(focusIndex, railRows.length - 1)
          : Math.max(0, Math.min(railTipIndex, railRows.length - 1));
      softHydrateRailAnswer(tipIdx);
      refreshCatalogRowBodies();
      try {
        const detail = ui?.tip?.querySelector?.('.tip-detail');
        if (detail) detail.dataset.paintSig = '';
        catalogCtl?.paintFocus?.(tipIdx, {
          soft: true,
          scrollCatalog: false,
          scrollRail: false,
          followRail: true,
        });
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
  }

  /** Outline from native turn-nav tooltips, then imported ~/.dsh/sessions when linked. */
  async function fetchDshOutline(adapter) {
    const expected = dshExpectedTurnCount(adapter);
    const native = await adapter?.readTurnOutline?.(document, expected);
    if (native?.length) {
      outlineCache = {
        route: timelineSessionKey(adapter) || location.pathname + (location.search || ''),
        prompts: native,
        at: Date.now(),
        timeSource: 'native-rail',
      };
      return native;
    }
    const exact = await fetchMemoryPlatformOutline(adapter, 'dsh');
    // Live upsert under dsh-dom:* is often a short virtual window — prefer a fuller
    // imported session matched by overlapping questions when the rail is longer.
    const railN = Math.max(railRows.length, timelineAccum.length, 0);
    if (exact?.length) {
      if (railN > 0 && exact.length + 3 < railN) {
        const overlapped = await fetchDshOutlineByLiveOverlap(adapter);
        if (overlapped && overlapped.length > exact.length) return overlapped;
      }
      return exact;
    }
    return fetchDshOutlineByLiveOverlap(adapter);
  }

  /** Prefer chat-capable org (mirrors LookonClaudeApi.pickChatOrg). */
  function claudePickChatOrg(orgs) {
    const list = Array.isArray(orgs) ? orgs : [];
    const withChat = list.find((o) => {
      const caps = o?.capabilities;
      return Array.isArray(caps) && caps.map(String).includes('chat') && o?.uuid;
    });
    if (withChat?.uuid) return withChat;
    return list.find((o) => o?.uuid) || null;
  }

  /** Walk parent_message_uuid leaf→root; return root→leaf (mirrors LookonClaudeApi). */
  function claudeSelectActiveLineage(messages, leafUuid) {
    const list = Array.isArray(messages) ? messages : [];
    if (!list.length) return [];
    const leaf = String(leafUuid || '').trim();
    if (!leaf) return list.slice();
    const byId = new Map();
    for (const m of list) {
      const id = String(m?.uuid || '').trim();
      if (id) byId.set(id, m);
    }
    if (!byId.has(leaf)) return list.slice();
    const chain = [];
    const seen = new Set();
    let cur = leaf;
    while (cur && byId.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      const msg = byId.get(cur);
      chain.push(msg);
      const parent = msg?.parent_message_uuid;
      cur =
        parent && parent !== '00000000-0000-4000-8000-000000000000' ? String(parent) : '';
    }
    chain.reverse();
    return chain.length ? chain : list.slice();
  }

  function claudeApiBlockText(blocks) {
    if (typeof blocks === 'string') return blocks.trim();
    if (!Array.isArray(blocks)) return '';
    return blocks
      .map((b) => {
        if (!b || typeof b !== 'object') return typeof b === 'string' ? b : '';
        const t = String(b.type || '').toLowerCase();
        if (t === 'text') return typeof b.text === 'string' ? b.text : '';
        return '';
      })
      .filter(Boolean)
      .join('\n')
      .trim();
  }

  function claudeApiMessageText(msg) {
    const fromBlocks = claudeApiBlockText(msg?.content);
    if (fromBlocks) return fromBlocks;
    return String(msg?.text || '').trim();
  }

  function claudeApiMapSender(sender) {
    const s = String(sender || '').toLowerCase();
    if (s === 'human' || s === 'user') return 'user';
    if (s === 'assistant' || s === 'claude') return 'assistant';
    return '';
  }

  /** chat_conversations detail → catalog outline prompts (one row per human turn). */
  function claudeDetailToOutlinePrompts(detail) {
    const lineage = claudeSelectActiveLineage(
      detail?.chat_messages,
      detail?.current_leaf_message_uuid,
    );
    const prompts = [];
    for (let i = 0; i < lineage.length; i++) {
      const m = lineage[i];
      if (claudeApiMapSender(m?.sender) !== 'user') continue;
      // Keep newlines in answer so tip md-lite can parse ## / lists (never normBlob).
      const questionRaw = String(claudeApiMessageText(m) || '').trim();
      if (normBlob(questionRaw).length < 2) continue;
      let answer = '';
      let answerCreatedAt = 0;
      let answerMessageId = '';
      for (let j = i + 1; j < lineage.length; j++) {
        const n = lineage[j];
        const role = claudeApiMapSender(n?.sender);
        if (role === 'user') break;
        if (role === 'assistant') {
          const t = String(claudeApiMessageText(n) || '').trim();
          if (t.length > answer.length) {
            answer = t;
            answerMessageId = String(n?.uuid || '').trim();
          }
          const at = sourceTimeMs(n?.created_at);
          if (at > answerCreatedAt) answerCreatedAt = at;
        }
      }
      const userCreatedAt = sourceTimeMs(m?.created_at) || 0;
      prompts.push({
        question: questionRaw,
        answer,
        messageId: String(m?.uuid || ''),
        answerMessageId,
        contentSource: 'api',
        contentCompleteness: answer ? 'complete' : 'streaming',
        contentFormat: 'markdown',
        outlineIndex: prompts.length,
        ...(answer ? { complete: true } : { pending: true }),
        ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
        ...(answerCreatedAt ? { answerCreatedAt } : {}),
      });
    }
    return prompts;
  }

  /**
   * Live Claude.ai session API outline — fills turns virtualized out of the DOM.
   * Same cookie session as the open tab (credentials: include).
   */
  async function fetchClaudeApiOutline(adapter) {
    if (adapter?.id !== 'claude') return null;
    const id = adapter.conversationId?.(location.href);
    if (!id) return null;
    const route = location.pathname + (location.search || '');
    if (outlineCache.route === route && outlineCache.prompts && Date.now() - outlineCache.at < 15000) {
      return outlineCache.prompts;
    }
    try {
      const headers = { accept: 'application/json' };
      const orgRes = await fetch('/api/organizations', {
        credentials: 'include',
        headers,
      });
      if (orgRes.status === 401 || orgRes.status === 403 || !orgRes.ok) return null;
      const orgs = await orgRes.json();
      const org = claudePickChatOrg(orgs);
      if (!org?.uuid) return null;
      const detailUrl =
        `/api/organizations/${encodeURIComponent(org.uuid)}/chat_conversations/${encodeURIComponent(id)}` +
        `?tree=True&rendering_mode=messages&render_all_tools=true`;
      const res = await fetch(detailUrl, { credentials: 'include', headers });
      if (res.status === 401 || res.status === 403 || !res.ok) return null;
      const detail = await res.json();
      const prompts = claudeDetailToOutlinePrompts(detail);
      if (!prompts.length) return null;
      const fromMsgs = prompts.reduce(
        (acc, p) => {
          const u = sourceTimeMs(p.userCreatedAt || p.createdAt);
          const a = sourceTimeMs(p.answerCreatedAt);
          if (u && (!acc.createdAt || u < acc.createdAt)) acc.createdAt = u;
          if (a && a > acc.lastActivityAt) acc.lastActivityAt = a;
          if (u && u > acc.lastActivityAt) acc.lastActivityAt = u;
          return acc;
        },
        { createdAt: 0, lastActivityAt: 0 },
      );
      const convCreated = sourceTimeMs(detail?.created_at) || 0;
      const convUpdated = sourceTimeMs(detail?.updated_at) || 0;
      outlineCache = {
        route,
        prompts,
        at: Date.now(),
        createdAt: fromMsgs.createdAt || convCreated || undefined,
        lastActivityAt: fromMsgs.lastActivityAt || convUpdated || convCreated || undefined,
        timeSource: 'api',
      };
      return prompts;
    } catch {
      return null;
    }
  }

  /** Live API first; fall back to synced Claude memory when cookies/API miss. */
  async function fetchClaudeOutline(adapter) {
    if (adapter?.id !== 'claude') return null;
    return (await fetchClaudeApiOutline(adapter)) || fetchMemoryPlatformOutline(adapter, 'claude');
  }

  /** Strip Perplexity clock prefixes from query strings. */
  function perplexityCleanQuery(raw) {
    return String(raw || '')
      .replace(/^\d{1,2}:\d{2}\s*[AP]M\s*/i, '')
      .replace(/^\d{1,2}:\d{2}\s+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2000);
  }

  /**
   * Full turn list for virtualized /session/ pages.
   * Prefer React fiber props (same source as page TOC), then REST, then mounted DOM.
   */
  function perplexityAnswerFromEntry(entry) {
    const root = entry?._entry && typeof entry._entry === 'object' ? entry._entry : entry;
    if (!root || typeof root !== 'object') return '';
    const blockText = (b) => {
      const mb = b?.markdown_block || b?.markdown || null;
      if (!mb || typeof mb !== 'object') return String(b?.answer || '').trim();
      const direct = String(mb.answer || '').trim();
      if (direct) return direct;
      if (Array.isArray(mb.chunks) && mb.chunks.length) {
        return mb.chunks.map((c) => String(c || '')).join('').trim();
      }
      return '';
    };
    const blocks = Array.isArray(root.blocks) ? root.blocks : [];
    let fallback = '';
    for (const b of blocks) {
      const usage = String(b?.intended_usage || '').toLowerCase();
      const md = blockText(b);
      if (!md) continue;
      if (usage === 'ask_text' || usage.includes('ask_text') || usage.includes('markdown')) {
        return md;
      }
      if (!fallback || md.length > fallback.length) fallback = md;
    }
    if (fallback) return fallback;
    return String(root.answer || root.text || root.final_answer || entry?.answer || '').trim();
  }

  function perplexityOutlineFromReact() {
    try {
      const el =
        document.querySelector('main [data-workflow-entry], [data-workflow-entry]') || null;
      if (!el) return null;
      const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
      let f = fk ? el[fk] : null;
      for (let d = 0; f && d < 80; d++, f = f.return) {
        const props = f.memoizedProps;
        if (!props || typeof props !== 'object') continue;
        for (const key of Object.keys(props)) {
          const v = props[key];
          if (!Array.isArray(v) || !v.some((i) => i && i._entry && typeof i._entry.query === 'string')) {
            continue;
          }
          const seen = new Set();
          const out = [];
          for (const item of v) {
            if (!item) continue;
            const sender = String(item.sender || item.role || '').toLowerCase();
            const ans = perplexityAnswerFromEntry(item);
            if (
              (sender === 'assistant' || sender === 'ai' || sender === 'model' || sender === 'bot') &&
              !item._entry?.query
            ) {
              if (ans && out.length) {
                const last = out[out.length - 1];
                if (!last.answer || ans.length > last.answer.length) last.answer = ans;
              }
              continue;
            }
            if (sender && sender !== 'user' && sender !== 'human') continue;
            if (!item._entry) continue;
            const idx = item._entry.idx;
            if (seen.has(idx)) {
              if (ans && out.length) {
                const prev = out.find((p) => p.turnIndex === idx);
                if (prev && (!prev.answer || ans.length > prev.answer.length)) prev.answer = ans;
              }
              continue;
            }
            seen.add(idx);
            const question = perplexityCleanQuery(item._entry.query);
            if (question.length < 2) continue;
            const userCreatedAt =
              sourceTimeMs(
                item._entry.created_at ??
                  item._entry.createdAt ??
                  item.created_at ??
                  item.createdAt ??
                  item.timestamp,
              ) || 0;
            const answerCreatedAt =
              sourceTimeMs(
                item._entry.updated_at ??
                  item._entry.updatedAt ??
                  item.updated_at ??
                  item.updatedAt,
              ) || 0;
            out.push({
              question,
              answer: ans,
              messageId: String(item._entry.entryUuid || item.id || `pplx-${idx}`),
              outlineIndex: -1,
              turnIndex: Number.isFinite(idx) ? idx : undefined,
              ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
              ...(answerCreatedAt ? { answerCreatedAt } : {}),
            });
          }
          out.sort((a, b) => (a.turnIndex ?? 0) - (b.turnIndex ?? 0));
          return out.length ? out.map((p, i) => ({ ...p, outlineIndex: i })) : null;
        }
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  function perplexityOutlineFromDom() {
    try {
      const entries = Array.from(
        document.querySelectorAll('main [data-workflow-entry], [data-workflow-entry]'),
      ).filter((e) =>
        e.querySelector?.(
          '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"]',
        ),
      );
      if (!entries.length) return null;
      const out = [];
      entries.forEach((e, i) => {
        const bubble =
          e.querySelector?.(
            '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"]',
          ) || null;
        const lm = bubble?.querySelector?.('[data-renderer="lm"], .prose, span.select-text');
        const question = perplexityCleanQuery(lm?.innerText || bubble?.innerText || '');
        if (question.length < 2) return;
        const ansNode =
          e.querySelector?.(
            '[data-workflow-final-text] [data-renderer="lm"], [data-workflow-final-text] .prose, [class*="group/final-text"] [data-renderer="lm"], [data-testid="answer-content"]',
          ) || null;
        let answer = '';
        if (ansNode) {
          try {
            answer = String(ansNode.innerText || ansNode.textContent || '')
              .replace(/\s+/g, ' ')
              .trim();
          } catch {
            answer = '';
          }
        }
        if (answer && answer === question) answer = '';
        const idxRaw = e.getAttribute?.('data-workflow-entry');
        const idx = idxRaw != null && idxRaw !== '' ? Number(idxRaw) : i;
        out.push({
          question,
          answer,
          messageId: `pplx-dom-${Number.isFinite(idx) ? idx : i}`,
          outlineIndex: -1,
          turnIndex: Number.isFinite(idx) ? idx : i,
        });
      });
      out.sort((a, b) => (a.turnIndex ?? 0) - (b.turnIndex ?? 0));
      return out.length ? out.map((p, i) => ({ ...p, outlineIndex: i })) : null;
    } catch {
      return null;
    }
  }

  async function perplexityOutlineFromMainWorld(threadId) {
    if (!threadId) return null;
    try {
      const out = await runtimeSend({
        type: 'saved:perplexityOutline',
        threadId,
      });
      if (!out?.ok) {
        return {
          prompts: null,
          source: `err:${out?.error || 'fail'}`,
          status: 0,
        };
      }
      const prompts = Array.isArray(out.prompts) ? out.prompts : null;
      if (prompts?.length) {
        return {
          prompts: prompts.map((p, i) => {
            const userCreatedAt =
              sourceTimeMs(p.userCreatedAt || p.createdAt || p.create_time) || 0;
            const answerCreatedAt = sourceTimeMs(p.answerCreatedAt) || 0;
            return {
              question: perplexityCleanQuery(p.question),
              answer: String(p.answer || ''),
              messageId: String(p.messageId || `pplx-${i}`),
              contentSource: 'api',
              outlineIndex: i,
              turnIndex: Number.isFinite(p.turnIndex) ? p.turnIndex : undefined,
              ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
              ...(answerCreatedAt ? { answerCreatedAt } : {}),
            };
          }),
          source: out.source || 'main',
          status: out.status || 0,
        };
      }
      return { prompts: null, source: out.source || 'main', status: out.status || 0 };
    } catch (e) {
      return {
        prompts: null,
        source: `err:${e?.message || 'throw'}`,
        status: 0,
      };
    }
  }

  /** Must append to document (not lookon host): host uses Shadow DOM with no slot. */
  function paintPerplexityOutlineHint(info) {
    try {
      if (!document.body) return;
      let el = document.getElementById('lookon-pplx-hint');
      if (!el) {
        el = document.createElement('div');
        el.id = 'lookon-pplx-hint';
        el.setAttribute('data-lookon-saved', '1');
        el.style.cssText =
          'position:fixed;right:12px;bottom:12px;z-index:2147483647;max-width:280px;' +
          'padding:8px 10px;border-radius:10px;font:12px/1.35 system-ui,sans-serif;' +
          'background:rgba(20,20,22,.94);color:#f2f2f0;border:1px solid rgba(255,255,255,.16);' +
          'box-shadow:0 8px 28px rgba(0,0,0,.35);pointer-events:none;';
        document.body.appendChild(el);
      }
      const live = Number(info.live || 0);
      const outline = Number(info.outline || 0);
      const rail = Number(info.rail || 0);
      const http =
        info.status === 429
          ? ' · 限流中'
          : info.status === 403
            ? ' · 需search链'
            : info.status
              ? ` · HTTP${info.status}`
              : '';
      const ansN = Number(info.answers || 0);
      el.textContent = `过目 Perplexity · 可见${live} · outline${outline}${
        ansN ? `/${ansN}答` : ''
      } · 轨${rail}${info.source ? ` · ${info.source}` : ''}${http} · ${LOOKON_SAVED_BUILD}`;
      el.hidden = false;
      clearTimeout(el._hide);
      el._hide = setTimeout(() => {
        el.hidden = true;
      }, 12000);
    } catch {
      /* ignore */
    }
  }

  async function fetchPerplexityOutline(adapter) {
    if (adapter?.id !== 'perplexity') return null;
    const id = adapter.conversationId?.(location.href);
    if (!id) {
      paintPerplexityOutlineHint({ live: 0, outline: 0, source: 'no-id', status: 0 });
      return null;
    }
    const route = location.pathname;
    // Only reuse a *rich* outline. A 1-turn cache is usually the SPA's truncated fetch.
    // Also skip answer-less caches quickly so API/slug resolve can fill replies.
    const cachedAns = (outlineCache.prompts || []).filter(
      (p) => String(p?.answer || '').trim().length >= 2,
    ).length;
    if (
      outlineCache.route === route &&
      outlineCache.prompts?.length >= 2 &&
      Date.now() - outlineCache.at < (cachedAns ? 15000 : 2500)
    ) {
      paintPerplexityOutlineHint({
        live: adapter.candidates?.()?.length || 0,
        outline: outlineCache.prompts.length,
        source: cachedAns ? 'cache' : 'cache-q',
        status: 0,
      });
      return outlineCache.prompts;
    }

    // Prefer MAIN-world API/React/cache (page cookies). Isolated fetch often empty on /session/.
    const main = await perplexityOutlineFromMainWorld(id);
    let prompts = main?.prompts || null;
    let source = main?.source || '';
    let status = main?.status || 0;

    if (!prompts?.length) {
      const domFallback = perplexityOutlineFromReact() || perplexityOutlineFromDom();
      if (domFallback?.length) {
        prompts = domFallback;
        // Keep main error source visible when DOM is only a truncated fallback.
        source = source?.startsWith('err:') ? `${source}+dom` : source || 'dom';
      }
    }

    const liveN = adapter.candidates?.()?.length || 0;
    const ansN = (prompts || []).filter((p) => String(p?.answer || '').trim().length >= 2).length;
    paintPerplexityOutlineHint({
      live: liveN,
      outline: prompts?.length || 0,
      answers: ansN,
      source: source || 'none',
      status,
    });

    if (!prompts?.length) return null;

    const extras = [
      ...(perplexityOutlineFromReact() || []),
      ...(perplexityOutlineFromDom() || []),
    ];
    if (extras.length) {
      const byQ = new Map(prompts.map((p) => [normBlob(p.question), p]));
      for (const p of extras) {
        const q = normBlob(p.question);
        if (!q) continue;
        const prev = byQ.get(q);
        const ans = String(p.answer || '').trim();
        if (prev) {
          // Fill empty / shorter answers from React/DOM extras.
          if (ans && ans.length > String(prev.answer || '').length) {
            prev.answer = ans;
          }
          continue;
        }
        const next = { ...p, outlineIndex: prompts.length };
        prompts.push(next);
        byQ.set(q, next);
      }
    }
    // Live DOM candidates often hold the only mounted reply — fold those in too.
    try {
      for (const live of adapter.candidates?.() || []) {
        const q = normBlob(live?.question);
        const ans = String(live?.text || live?.answer || '').trim();
        if (!q || !ans || ans.length < 2) continue;
        const prev = prompts.find((p) => normBlob(p.question) === q);
        if (prev) {
          if (ans.length > String(prev.answer || '').length) prev.answer = ans;
        }
      }
    } catch {
      /* ignore */
    }
    prompts = prompts.map((p, i) => ({ ...p, outlineIndex: i }));
    outlineCache = { route, prompts, at: Date.now() };
    return prompts;
  }

  // Authoritative oldest→newest user prompts from ChatGPT's own conversation graph.
  /**
   * Full Doubao turn list via /im/chain/single (cmd 3100).
   * Virtual list only mounts a viewport slice — DOM candidates alone miss older turns.
   */
  /**
   * Yuanbao full catalog via POST /api/user/agent/conversation/v1/detail.
   * Virtual list only mounts a window — outline bypasses that like Doubao/DeepSeek.
   */
  async function fetchYuanbaoOutline(adapter) {
    if (adapter?.id !== 'yuanbao') return null;
    const id = adapter.conversationId?.(location.href);
    if (!id || id.length < 8) return null;
    const route = location.pathname;
    if (outlineCache.route === route && outlineCache.prompts?.length && Date.now() - outlineCache.at < 15000) {
      return outlineCache.prompts;
    }
    const toPrompts =
      typeof adapter.detailToPrompts === 'function'
        ? adapter.detailToPrompts.bind(adapter)
        : null;
    if (!toPrompts) return null;

    const all = [];
    const seen = new Set();
    const pageSize = 50;
    try {
      for (let page = 0; page < 40; page++) {
        const res = await fetch('/api/user/agent/conversation/v1/detail', {
          method: 'POST',
          credentials: 'include',
          headers: {
            accept: 'application/json, text/plain, */*',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            conversationId: id,
            offset: page * pageSize,
            limit: pageSize,
          }),
        });
        if (!res.ok) break;
        let data = null;
        try {
          data = await res.json();
        } catch {
          break;
        }
        const convs = Array.isArray(data?.convs)
          ? data.convs
          : Array.isArray(data?.data?.convs)
            ? data.data.convs
            : [];
        if (!convs.length) break;
        let newCount = 0;
        for (const c of convs) {
          const mid = String(c?.id || '').trim();
          const key = mid || `ix:${c?.index || ''}`;
          if (seen.has(key)) continue;
          seen.add(key);
          all.push(c);
          newCount += 1;
        }
        if (!data?.hasMore || !newCount) break;
      }
    } catch {
      /* DOM timeline still used */
    }

    const prompts = toPrompts({ convs: all });
    if (!prompts?.length) return null;
    const fromMsgs = prompts.reduce(
      (acc, p) => {
        const u = sourceTimeMs(p.userCreatedAt || p.createdAt);
        const a = sourceTimeMs(p.answerCreatedAt);
        if (u && (!acc.createdAt || u < acc.createdAt)) acc.createdAt = u;
        if (a && a > acc.lastActivityAt) acc.lastActivityAt = a;
        if (u && u > acc.lastActivityAt) acc.lastActivityAt = u;
        return acc;
      },
      { createdAt: 0, lastActivityAt: 0 },
    );
    outlineCache = {
      route,
      prompts,
      at: Date.now(),
      createdAt: fromMsgs.createdAt || undefined,
      lastActivityAt: fromMsgs.lastActivityAt || fromMsgs.createdAt || undefined,
      timeSource: fromMsgs.createdAt || fromMsgs.lastActivityAt ? 'api' : undefined,
    };
    return prompts;
  }

  async function fetchDoubaoOutline(adapter, opts = {}) {
    if (adapter?.id !== 'doubao') return null;
    const id = adapter.conversationId?.(location.href);
    if (!id) return null;
    const route = location.pathname;
    if (outlineCache.route === route && outlineCache.prompts?.length && Date.now() - outlineCache.at < 15000) {
      return outlineCache.prompts;
    }
    const pull =
      typeof adapter.imPullPayload === 'function'
        ? adapter.imPullPayload.bind(adapter)
        : null;
    const fromPayload =
      typeof adapter.imMessagesFromPayload === 'function'
        ? adapter.imMessagesFromPayload.bind(adapter)
        : null;
    const toPrompts =
      typeof adapter.imMessagesToPrompts === 'function'
        ? adapter.imMessagesToPrompts.bind(adapter)
        : null;
    if (!pull || !fromPayload || !toPrompts) return null;
    const onPartial = typeof opts.onPartial === 'function' ? opts.onPartial : null;

    const all = [];
    const seen = new Set();
    let anchor = 9007199254740991;
    const maxPages = 30;
    try {
      for (let page = 0; page < maxPages; page++) {
        const body = pull(id, { anchorIndex: anchor, direction: 1, limit: 50 });
        const res = await fetch('/im/chain/single?aid=497858&device_platform=web&language=zh', {
          method: 'POST',
          credentials: 'include',
          headers: {
            accept: 'application/json, text/plain, */*',
            'content-type': 'application/json; encoding=utf-8',
            'agw-js-conv': 'str',
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) break;
        let data = null;
        try {
          data = await res.json();
        } catch {
          break;
        }
        if (data?.status_code != null && Number(data.status_code) !== 0) break;
        const pack = fromPayload(data);
        const batch = Array.isArray(pack?.messages) ? pack.messages : [];
        if (!batch.length) break;
        let newCount = 0;
        const indexes = [];
        for (const msg of batch) {
          const mid = String(msg?.message_id || msg?.messageId || '').trim();
          const key = mid || `ix:${msg?.index_in_conv || ''}:${doubaoMsgFingerprint(msg)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          all.push(msg);
          newCount += 1;
          const ix = Number(msg?.index_in_conv);
          if (Number.isFinite(ix)) indexes.push(ix);
        }
        // First page → paint rail early while older pages keep loading.
        if (page === 0 && onPartial && all.length) {
          try {
            const partial = toPrompts(all);
            if (partial?.length) onPartial(partial);
          } catch {
            /* ignore */
          }
        }
        if (!pack.hasMore || !newCount || !indexes.length) break;
        const next = Math.min(...indexes) - 1;
        if (next < 0 || next >= anchor) break;
        anchor = next;
      }
    } catch {
      /* fall through — DOM timeline still used */
    }

    const prompts = toPrompts(all);
    if (!prompts?.length) {
      // Fallback: previously snapped memory for this chat (if any).
      try {
        const listed = await runtimeSend({
          type: 'saved:memoryList',
          platform: 'doubao',
          query: id,
        });
        const convs = Array.isArray(listed?.conversations) ? listed.conversations : [];
        const conv =
          convs.find((c) => String(c.externalId || '') === id) ||
          convs.find((c) => String(c.externalId || '').includes(id)) ||
          null;
        if (conv?.id) {
          const pack = await runtimeSend({ type: 'saved:memoryMessages', id: conv.id });
          const msgs = Array.isArray(pack?.messages) ? pack.messages : [];
          const fromMem = [];
          for (let i = 0; i < msgs.length; i++) {
            const m = msgs[i];
            if (String(m?.role || '') !== 'user') continue;
            if (m.hiddenAt) continue;
            const question = normBlob(m.content || m.text || '');
            if (question.length < 2) continue;
            let answer = '';
            let answerCreatedAt = 0;
            for (let j = i + 1; j < msgs.length; j++) {
              const n = msgs[j];
              if (String(n?.role || '') === 'user') break;
              if (String(n?.role || '') === 'assistant') {
                const t = normBlob(n.content || n.text || '');
                if (t.length > answer.length) answer = t;
                const at = sourceTimeMs(n.createdAt || n.timestamp);
                if (at > answerCreatedAt) answerCreatedAt = at;
              }
            }
            const userCreatedAt = sourceTimeMs(m.createdAt || m.timestamp) || 0;
            fromMem.push({
              question,
              answer,
              messageId: String(m.externalId || m.id || ''),
              outlineIndex: fromMem.length,
              ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
              ...(answerCreatedAt ? { answerCreatedAt } : {}),
            });
          }
          if (fromMem.length) {
            outlineCache = { route, prompts: fromMem, at: Date.now(), timeSource: 'memory' };
            return fromMem;
          }
        }
      } catch {
        /* ignore */
      }
      return null;
    }

    const fromMsgs = prompts.reduce(
      (acc, p) => {
        const u = sourceTimeMs(p.userCreatedAt || p.createdAt);
        const a = sourceTimeMs(p.answerCreatedAt);
        if (u && (!acc.createdAt || u < acc.createdAt)) acc.createdAt = u;
        if (a && a > acc.lastActivityAt) acc.lastActivityAt = a;
        if (u && u > acc.lastActivityAt) acc.lastActivityAt = u;
        return acc;
      },
      { createdAt: 0, lastActivityAt: 0 },
    );
    outlineCache = {
      route,
      prompts,
      at: Date.now(),
      createdAt: fromMsgs.createdAt || undefined,
      lastActivityAt: fromMsgs.lastActivityAt || fromMsgs.createdAt || undefined,
      timeSource: 'api',
    };
    return prompts;
  }

  function doubaoMsgFingerprint(msg) {
    try {
      const t = String(
        msg?.content_block?.[0]?.content?.text_block?.text ||
          msg?.content ||
          msg?.tts_content ||
          '',
      ).slice(0, 48);
      return t;
    } catch {
      return '';
    }
  }

  async function fetchChatgptOutline(adapter) {
    if (adapter?.id !== 'chatgpt') return null;
    const id = adapter.conversationId?.(location.href);
    if (!id) return null;
    const route = location.pathname;
    if (outlineCache.route === route && outlineCache.prompts && Date.now() - outlineCache.at < 15000) {
      return outlineCache.prompts;
    }
    try {
      const headers = { accept: 'application/json' };
      const token = await chatgptAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`/backend-api/conversation/${encodeURIComponent(id)}`, {
        credentials: 'include',
        headers,
      });
      if (!res.ok) return null;
      const data = await res.json();
      const mapping = data?.mapping;
      if (!mapping || typeof mapping !== 'object') return null;
      let nodeId = data.current_node;
      const seen = new Set();
      const stack = [];
      while (nodeId && mapping[nodeId] && !seen.has(nodeId)) {
        seen.add(nodeId);
        const node = mapping[nodeId];
        const msg = node.message;
        if (msg?.author?.role === 'user') {
          // Skip chrome-only context nodes that never appear as a chat turn.
          const meta = msg.metadata || {};
          if (meta.is_visually_hidden_from_conversation) {
            nodeId = node.parent;
            continue;
          }
          const ctype = String(msg.content?.content_type || '');
          if (
            ctype === 'user_editable_context' ||
            ctype === 'model_editable_context' ||
            ctype === 'system_content' ||
            /context|instruction|memory/i.test(ctype)
          ) {
            nodeId = node.parent;
            continue;
          }
          const question = normBlob(chatgptMessageText(msg));
          const parts = Array.isArray(msg.content?.parts)
            ? msg.content.parts
            : Array.isArray(msg.content)
              ? msg.content
              : [];
          const hasAsset = parts.some(
            (p) =>
              p &&
              typeof p === 'object' &&
              /image|asset|file|audio|video|attachment/i.test(
                String(p.content_type || p.type || ''),
              ),
          );
          // Empty phantoms (no text, no file) used to become extra [attachment] rail dots.
          if (question.length < 2 && !hasAsset) {
            nodeId = node.parent;
            continue;
          }
          // Keep image-only turns as a placeholder so the rail count matches Voyager.
          const label = question.length >= 2 ? question : '[attachment]';
          const answerMeta = chatgptAnswerMetaForNode(nodeId, mapping);
          const userCreatedAt =
            sourceTimeMs(msg.create_time ?? msg.createTime ?? msg.update_time) || 0;
          stack.push({
            question: label,
            answer: answerMeta.text,
            messageId: String(msg.id || nodeId),
            answerMessageId: answerMeta.answerMessageId || '',
            contentSource: 'api',
            outlineIndex: -1,
            attachmentOnly: question.length < 2 || undefined,
            ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
            ...(answerMeta.createTime ? { answerCreatedAt: answerMeta.createTime } : {}),
          });
        }
        nodeId = node.parent;
      }
      const prompts = stack.reverse().map((p, i) => ({ ...p, outlineIndex: i }));
      const convCreated = sourceTimeMs(data.create_time ?? data.createTime) || 0;
      const convUpdated = sourceTimeMs(data.update_time ?? data.updateTime) || 0;
      const fromMsgs = prompts.reduce(
        (acc, p) => {
          const u = sourceTimeMs(p.userCreatedAt || p.createdAt);
          const a = sourceTimeMs(p.answerCreatedAt);
          if (u && (!acc.createdAt || u < acc.createdAt)) acc.createdAt = u;
          if (a && a > acc.lastActivityAt) acc.lastActivityAt = a;
          if (u && u > acc.lastActivityAt) acc.lastActivityAt = u;
          return acc;
        },
        { createdAt: 0, lastActivityAt: 0 },
      );
      outlineCache = {
        route,
        prompts,
        at: Date.now(),
        createdAt: fromMsgs.createdAt || convCreated || undefined,
        lastActivityAt: fromMsgs.lastActivityAt || convUpdated || convCreated || undefined,
        timeSource:
          fromMsgs.createdAt || fromMsgs.lastActivityAt || convCreated || convUpdated
            ? 'api'
            : undefined,
      };
      return prompts;
    } catch {
      return null;
    }
  }

  // Outline is the full conversation — include unmounted turns (Voyager catalog idea).
  // Live DOM only fills node/answer preview; missing live rows used to drop a turn.
  function mergeDshHistory(outline, live) {
    // Only a full, aligned history can supply missing absolute positions.
    // A cached suffix starting at zero would duplicate the last few turns.
    const mounted = live.filter((c) => c.question && Number.isInteger(c.turnIndex));
    const aligned =
      outline.length >= live.length &&
      (mounted.length || outline[0]?.nativeDshOutline) &&
      mounted.every((c) => {
        const q = normBlob(outline[c.turnIndex]?.question);
        const liveQ = normBlob(c.question);
        return q && liveQ && (q === liveQ || questionMatches(q, liveQ) || questionMatches(liveQ, q));
      });
    if (!aligned) {
      // Soft fill: stamp outline Q/A onto matching turnIndex ghosts without reordering.
      return fillDshSlotsFromOutline(live, outline);
    }
    const byTurn = new Map(live.map((c) => [c.turnIndex, c]));
    return outline.map((p, i) => {
      const row = byTurn.get(i);
      const text = row?.text || p.answer || '';
      return {
        ...p, ...row, platform: 'dsh', question: row?.question || p.question, text,
        messageId: row?.messageId || p.messageId, pending: !text || undefined,
        order: i, turnIndex: i, outlineIndex: i, key: 'dsh:' + i,
        dims: { ...row?.dims, turn: i + 1, chars: text.length },
        outlineSlot: !(row?.question || p.question) || undefined,
      };
    });
  }

  /** Overlay outline/memory prompts onto DSH ghost slots by turnIndex (no reorder). */
  function fillDshSlotsFromOutline(live, outline) {
    const list = Array.isArray(live) ? live : [];
    const prompts = Array.isArray(outline) ? outline : [];
    if (!list.length || !prompts.length) return list;
    const byTurn = new Map();
    prompts.forEach((p, i) => {
      const t = Number.isInteger(p?.turnIndex)
        ? p.turnIndex
        : Number.isInteger(p?.outlineIndex)
          ? p.outlineIndex
          : i;
      if (Number.isInteger(t) && t >= 0 && !byTurn.has(t)) byTurn.set(t, p);
    });
    return list.map((row) => {
      if (!row || !Number.isInteger(row.turnIndex)) return row;
      const p = byTurn.get(row.turnIndex);
      if (!p) return row;
      const nextQ = preferCatalogQuestion(p.question, row.question);
      const nextA = String(row.text || p.answer || p.text || '').trim();
      if (!nextQ && !nextA) return row;
      return {
        ...row,
        question: nextQ || row.question,
        text: nextA || row.text,
        pending: nextA ? undefined : row.pending,
        outlineSlot: nextQ ? undefined : row.outlineSlot,
        messageId: row.messageId || p.messageId,
      };
    });
  }

  function mergeOutlineWithLive(outline, liveList) {
    if (!outline?.length) return liveList || [];
    if (outline[0]?.platform === 'dsh' && liveList?.some((c) => Number.isInteger(c.turnIndex))) {
      return mergeDshHistory(outline, liveList);
    }
    const used = new Set();
    const coveredByOutline = (c) => {
      const q = normBlob(c?.question);
      return outline.some((p) => {
        if (c?.messageId && p.messageId && c.messageId === p.messageId) return true;
        const pq = normBlob(p.question);
        if (q && pq && q === pq) return true;
        // outlineIndex alone is not enough — stale viewport indexes falsely "covered" live rows.
        if (
          Number.isInteger(c?.outlineIndex) &&
          c.outlineIndex === p.outlineIndex &&
          q &&
          pq &&
          (questionMatches(q, pq) ||
            questionMatches(doubaoCatalogQuestion(q), doubaoCatalogQuestion(pq)))
        ) {
          return true;
        }
        if (!p.attachmentOnly && pq.length >= 12 && questionMatches(c?.question, p.question)) return true;
        return false;
      });
    };
    const ordered = outline.map((p) => {
      let hitIdx = (liveList || []).findIndex((c, i) => {
        if (used.has(i)) return false;
        if (p.messageId && c.messageId && p.messageId === c.messageId) return true;
        if (Number.isInteger(c.outlineIndex) && c.outlineIndex === p.outlineIndex) return true;
        return normBlob(c.question) === normBlob(p.question);
      });
      if (hitIdx < 0) {
        hitIdx = (liveList || []).findIndex(
          (c, i) =>
            !used.has(i) &&
            !p.attachmentOnly &&
            p.question.length >= 12 &&
            questionMatches(c.question, p.question),
        );
      }
      if (hitIdx < 0) {
        // Doubao attachment outline (`[附件] name.md`) ↔ live「帮我核验事实」+ file chip.
        // Only scan question/before — matching against answer text false-paired other turns.
        const pq = doubaoCatalogQuestion(p.question) || p.question || '';
        const fileNeedle = pq.startsWith('[附件]')
          ? pq
              .slice(4)
              .trim()
              .replace(/\.[a-z0-9]+$/i, '')
              .slice(0, 28)
          : '';
        if (fileNeedle.length >= 4) {
          hitIdx = (liveList || []).findIndex((c, i) => {
            if (used.has(i)) return false;
            const blob = normBlob(`${c.question || ''} ${c.before || ''}`);
            return blob.includes(fileNeedle);
          });
        }
      }
      // Do NOT match live `order` / dims.turn to outlineIndex — those are viewport-relative
      // and were swapping mixkit into early slots (第4轮 appearing between 第1/第2).
      if (hitIdx < 0 && Number.isInteger(p.outlineIndex)) {
        hitIdx = (liveList || []).findIndex(
          (c, i) =>
            !used.has(i) &&
            Number.isInteger(c.outlineIndex) &&
            c.outlineIndex === p.outlineIndex &&
            (!c.question ||
              !p.question ||
              questionMatches(c.question, p.question) ||
              questionMatches(
                doubaoCatalogQuestion(c.question),
                doubaoCatalogQuestion(p.question),
              )),
        );
      }
      if (hitIdx >= 0) {
        used.add(hitIdx);
        const hit = liveList[hitIdx];
        // Prefer outline user messageId — live often carries the assistant id.
        const messageId = p.messageId || hit.messageId;
        const question = preferCatalogQuestion(hit.question, p.question);
        return {
          ...hit,
          question,
          ...(() => {
            const F = fidelityApi();
            const liveText = String(hit.text || '').trim();
            const apiText = String(p.answer || '').trim();
            if ((!liveText || hit.pending) && apiText) {
              return {
                text: apiText,
                contentSource: p.contentSource || 'api',
                contentCompleteness: p.contentCompleteness || 'complete',
                contentFormat: p.contentFormat,
              };
            }
            if (!apiText) {
              return {
                text: liveText,
                contentSource: hit.contentSource || 'dom',
                contentCompleteness: hit.pending
                  ? 'streaming'
                  : hit.contentCompleteness || 'unknown',
              };
            }
            if (F?.pickBetterContent) {
              const picked = F.pickBetterContent(
                liveText,
                apiText,
                {
                  contentSource: hit.contentSource || 'dom',
                  contentCompleteness: hit.pending
                    ? 'streaming'
                    : hit.contentCompleteness || 'unknown',
                },
                {
                  contentSource: p.contentSource || 'api',
                  contentCompleteness: p.contentCompleteness || 'complete',
                  contentFormat: p.contentFormat || 'markdown',
                  complete: true,
                },
              );
              return {
                text: picked.content,
                contentSource: picked.contentSource,
                contentCompleteness: picked.contentCompleteness,
                contentFormat: picked.contentFormat,
              };
            }
            // Fallback: prefer non-empty API manuscript over DOM flatten.
            const useApi = apiText.length >= liveText.length;
            return {
              text: useApi ? apiText : liveText,
              contentSource: useApi
                ? p.contentSource || 'api'
                : hit.contentSource || 'dom',
            };
          })(),
          thinking: hit.thinking || p.thinking || undefined,
          pending: p.answer ? undefined : hit.pending,
          outlineIndex: p.outlineIndex,
          order: p.outlineIndex,
          messageId,
          answerMessageId: p.answerMessageId || hit.answerMessageId || '',
          // Prefer API/outline times; keep live DOM times only as fallback.
          userCreatedAt: p.userCreatedAt || hit.userCreatedAt || p.createdAt || hit.createdAt,
          createdAt: p.createdAt || p.userCreatedAt || hit.createdAt || hit.userCreatedAt,
          answerCreatedAt: p.answerCreatedAt || hit.answerCreatedAt,
          dims: { ...(hit.dims || {}), turn: p.outlineIndex + 1 },
          platform: hit.platform || p.platform,
          turnIndex: Number.isFinite(hit.turnIndex)
            ? hit.turnIndex
            : Number.isFinite(p.turnIndex)
              ? p.turnIndex
              : p.outlineIndex,
          outlineSlot: question ? undefined : hit.outlineSlot,
          key: candidateKey({
            platform: hit.platform || p.platform,
            messageId,
            question,
            outlineIndex: p.outlineIndex,
            turnIndex: Number.isFinite(hit.turnIndex)
              ? hit.turnIndex
              : Number.isFinite(p.turnIndex)
                ? p.turnIndex
                : p.outlineIndex,
            outlineSlot: question ? undefined : hit.outlineSlot,
          }),
        };
      }
      // Unmounted / not yet scanned — still show so the timeline is not short one.
      const q = doubaoCatalogQuestion(p.question) || p.question;
      const turnIndex = Number.isFinite(p.turnIndex) ? p.turnIndex : p.outlineIndex;
      return {
        question: q,
        text: p.answer || '',
        thinking: p.thinking || undefined,
        messageId: p.messageId,
        answerMessageId: p.answerMessageId || '',
        outlineIndex: p.outlineIndex,
        turnIndex,
        platform: p.platform || (adapterFor()?.id === 'dsh' ? 'dsh' : undefined),
        pending: p.answer ? undefined : true,
        outlineSlot: q ? undefined : true,
        node: null,
        order: p.outlineIndex,
        total: outline.length,
        userCreatedAt: p.userCreatedAt || p.createdAt,
        createdAt: p.createdAt || p.userCreatedAt,
        answerCreatedAt: p.answerCreatedAt,
        key: candidateKey({
          platform: p.platform || (adapterFor()?.id === 'dsh' ? 'dsh' : undefined),
          messageId: p.messageId,
          question: q,
          outlineIndex: p.outlineIndex,
          turnIndex,
          outlineSlot: q ? undefined : true,
        }),
        dims: { turn: p.outlineIndex + 1, chars: 0 },
      };
    });
    // Only append live rows that are truly new (streaming). Re-adding unmatched
    // mounted turns (assistant messageId ≠ user id) was stacking +N duplicate dots.
    (liveList || []).forEach((c, i) => {
      if (used.has(i)) return;
      if (coveredByOutline(c)) return;
      const cq = normBlob(c?.question);
      // Blank / orphan assistant rows become「未获取到对应问题」— never append.
      if (cq.length < 2) return;
      // Same prompt already in the outline map (virtual-list remount / short ds-vl keys).
      if (
        cq.length >= 8 &&
        ordered.some((row) => {
          const rq = normBlob(row?.question);
          return rq && (rq === cq || questionMatches(rq, cq));
        })
      ) {
        return;
      }
      // Drop stale outlineIndex from a prior wrong viewport match — append as newest.
      const outlineIndex = ordered.length;
      ordered.push({
        ...c,
        outlineIndex,
        order: outlineIndex,
        dims: { ...(c.dims || {}), turn: outlineIndex + 1 },
        key: c.key || candidateKey({ ...c, outlineIndex }),
      });
    });
    // Outline map is chronological, but live inserts / stale keys can shuffle — pin order.
    return sortTimeline(ordered, false);
  }

  /** Prefer the richer of two DSH rows for the same turn / prompt. */
  function preferDshRow(a, b) {
    if (!a) return b;
    if (!b) return a;
    const score = (r) =>
      (r?.question ? 4 : 0) +
      (r?.text && !r.pending ? 3 : 0) +
      (r?.outlineSlot ? 0 : 2) +
      (r?.node?.isConnected || r?.questionNode?.isConnected ? 1 : 0);
    const winner = score(b) > score(a) ? b : a;
    const other = winner === a ? b : a;
    return {
      ...other,
      ...winner,
      question: preferCatalogQuestion(winner.question, other.question),
      text: (!winner.pending && winner.text) || other.text || winner.text,
      pending:
        winner.text || other.text ? undefined : winner.pending || other.pending,
      outlineSlot:
        preferCatalogQuestion(winner.question, other.question) ? undefined : winner.outlineSlot,
      messageId: winner.messageId || other.messageId,
      node: winner.node?.isConnected ? winner.node : other.node,
      questionNode: winner.questionNode?.isConnected
        ? winner.questionNode
        : other.questionNode,
      turnIndex: Number.isInteger(winner.turnIndex) ? winner.turnIndex : other.turnIndex,
      outlineIndex: Number.isInteger(winner.outlineIndex)
        ? winner.outlineIndex
        : other.outlineIndex,
    };
  }

  /** Collapse remount duplicates that share the same human prompt. */
  function dedupeTimelineByQuestion(list) {
    const dshish = (list || []).filter(
      (c) => c?.platform === 'dsh' && Number.isInteger(c.turnIndex),
    );
    if (dshish.length && dshish.length === (list || []).length) {
      const turns = new Map();
      for (const row of list) {
        turns.set(row.turnIndex, preferDshRow(turns.get(row.turnIndex), row));
      }
      return [...turns.values()].sort((a, b) => a.turnIndex - b.turnIndex);
    }
    const out = [];
    for (const c of list || []) {
      // DSH rows with turnIndex still collapse even when mixed with other platforms.
      if (c?.platform === 'dsh' && Number.isInteger(c.turnIndex)) {
        const idx = out.findIndex(
          (row) => row?.platform === 'dsh' && row.turnIndex === c.turnIndex,
        );
        if (idx >= 0) {
          out[idx] = preferDshRow(out[idx], c);
          continue;
        }
      }
      const q = normBlob(c?.question);
      if (q.length >= 8) {
        const idx = out.findIndex((row) => {
          const rq = normBlob(row?.question);
          return rq && (rq === q || questionMatches(rq, q));
        });
        if (idx >= 0) {
          out[idx] = preferDshRow(out[idx], c);
          continue;
        }
      }
      out.push(c);
    }
    return out;
  }

  function filterTimelineQuestions(list) {
    return (list || []).filter((c) => {
      // Keep DSH ghost slots for virtualized-away early turns (filled later by grow).
      if (c?.outlineSlot && Number.isInteger(c.outlineIndex) && c.outlineIndex >= 0) return true;
      const raw = String(c?.question || '').trim();
      if (/^（续）|^\(续\)/.test(raw)) return false;
      return normBlob(raw).length >= 2;
    });
  }

  /** Apply an outline prompt list onto the live rail without waiting for remaining pages. */
  function paintRailFromOutlinePrompts(adapter, prompts, { silent = true, force = false } = {}) {
    if (!adapter || !prompts?.length) return 0;
    try {
      const session = timelineSessionKey(adapter);
      if (session && timelineRoute && session !== timelineRoute) {
        forceRailSessionReset('outline-session');
      }
      const seedList = adapter.candidates?.() || [];
      const seed = seedList[0]?.node || document.body;
      const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
      const reverse = !!(viewport && isReverseScroller(viewport));
      let list = mergeOutlineWithLive(prompts, mergeMountedWindow([], seedList, reverse));
      list = filterTimelineQuestions(dedupeTimelineByQuestion(list));
      if (!list.length) return 0;
      const chronological = sortTimeline(list, false);
      const rows = chronological.map((c, i) => {
        const outlineIndex = Number.isFinite(c.outlineIndex) ? c.outlineIndex : i;
        return {
          ...c,
          order: i,
          outlineIndex,
          total: chronological.length,
          scrollHint: undefined,
          dims: { ...(c.dims || {}), turn: outlineIndex + 1 },
          key: c.key || candidateKey(c),
        };
      });
      const shifted = railIdentityShift(railRows, rows);
      if (shifted) forceRailSessionReset('outline-identity');
      if (!force && !shifted && silent && railRows.length > rows.length) return railRows.length;
      paintRail(rows, preferredRailActiveIndex(rows.length), { silent: true });
      return rows.length;
    } catch {
      return 0;
    }
  }

  /** Only hit the matching site outline — avoid chaining unrelated adapters. */
  async function fetchOutlineForAdapter(adapter) {
    const id = String(adapter?.id || '');
    if (id === 'chatgpt') return fetchChatgptOutline(adapter);
    if (id === 'dsh') return fetchDshOutline(adapter);
    if (id === 'claude') return fetchClaudeOutline(adapter);
    if (id === 'perplexity') return fetchPerplexityOutline(adapter);
    if (id === 'doubao') {
      return fetchDoubaoOutline(adapter, {
        onPartial: (prompts) => {
          paintRailFromOutlinePrompts(adapter, prompts, { silent: true });
        },
      });
    }
    if (id === 'deepseek') return fetchDeepseekOutline(adapter);
    if (id === 'yuanbao') return fetchYuanbaoOutline(adapter);
    return null;
  }

  /** Instant rail from currently mounted DOM (before outline API returns). */
  function paintRailFromLiveDom(adapter, { silent = true, force = false } = {}) {
    if (!adapter) return 0;
    try {
      const session = timelineSessionKey(adapter);
      if (session && timelineRoute && session !== timelineRoute) {
        forceRailSessionReset('live-dom-session');
      } else if (!timelineRoute) {
        timelineRoute = session;
      }
      const seedList = adapter.candidates?.() || [];
      if (!seedList.length) return 0;
      const seed =
        seedList.find((c) => c?.node?.isConnected)?.node ||
        seedList[0]?.node ||
        document.body;
      const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
      const reverse = !!(viewport && isReverseScroller(viewport));
      // Grow across virtualized windows — restarting from [] kept only the mounted 4 turns.
      timelineAccum = mergeMountedWindow(timelineAccum, seedList, reverse);
      let list = filterTimelineQuestions(sortTimeline(timelineAccum.slice(), reverse));
      // Soft-stamp cached outline/memory titles onto DSH ghosts before the rail paints.
      if (
        adapter.id === 'dsh' &&
        outlineCache?.prompts?.length &&
        outlineCache.prompts[0]?.platform === 'dsh'
      ) {
        list = fillDshSlotsFromOutline(list, outlineCache.prompts);
      }
      list = dedupeTimelineByQuestion(list);
      if (!list.length) return 0;
      const rows = list.map((c, i) => {
        const outlineIndex = Number.isFinite(c.outlineIndex) ? c.outlineIndex : i;
        return {
          ...c,
          order: i,
          outlineIndex,
          total: list.length,
          scrollHint: undefined,
          dims: { ...(c.dims || {}), turn: outlineIndex + 1 },
          key: c.key || candidateKey(c),
        };
      });
      const shifted = railIdentityShift(railRows, rows);
      if (shifted) forceRailSessionReset('live-dom-identity');
      // Prefer growing the rail; never shrink a fuller outline-backed rail with a short DOM window.
      // Exception: session/identity shift must replace (SPA chat switch without URL change).
      if (!force && !shifted && silent && railRows.length > rows.length) {
        // Keep the longer timeline — do not assign the short `rows` into timelineAccum.
        return railRows.length;
      }
      timelineAccum = rows;
      paintRail(rows, preferredRailActiveIndex(rows.length), { silent: true });
      return rows.length;
    } catch {
      return 0;
    }
  }

  // Never scroll the host while harvesting — that is what blanks AI replies.
  async function sweepCandidates(adapter) {
    const route = timelineSessionKey(adapter);
    if (route !== timelineRoute) resetTimelineMemory(route);

    const seedList = adapter.candidates?.() || [];
    const seed = seedList[0]?.node || document.body;
    const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
    const reverse = !!(viewport && isReverseScroller(viewport));

    timelineAccum = mergeMountedWindow(timelineAccum, seedList, reverse);

    const outline = await fetchOutlineForAdapter(adapter);
    let list;
    if (outline?.length) {
      // Full prompt list from the API / imported jsonl, then overlay whatever is mounted.
      list = mergeOutlineWithLive(outline, timelineAccum);
      timelineAccum = mergeMountedWindow(
        list.map((c) => ({ ...c, key: c.key || candidateKey(c) })),
        seedList,
        reverse,
      );
      list = mergeOutlineWithLive(outline, timelineAccum);
    } else {
      list = sortTimeline(timelineAccum.slice(), reverse);
    }
    list = dedupeTimelineByQuestion(list);
    // Never keep prompt-less ghosts (show up as「未获取到对应问题」until click remounts).
    // Also drop Perplexity「（续）」orphan-answer ghosts that used to pad a fake last turn.
    list = filterTimelineQuestions(list);
    timelineAccum = dedupeTimelineByQuestion(
      list.map((c, i) => ({
        ...c,
        key: c.key || candidateKey(c),
        order: Number.isInteger(c.outlineIndex) ? c.outlineIndex : i,
      })),
    );

    scheduleMemorySnapshot();

    // Drop disconnected handles but keep the row (virtualized out ≠ deleted).
    return list.map((c) => ({
      ...c,
      node: c.node?.isConnected ? c.node : null,
      scrollHint: undefined,
    }));
  }

  // Binary / estimate homing with DOM quiet waits — avoids scrollIntoView thrash.
  async function remountByQuestion(tip, viewport, gen) {
    if (!viewport) return null;
    const range = scrollRange(viewport);
    const view = Math.max(1, viewport.clientHeight);
    let lo = 0;
    let hi = range;
    const total = Math.max(1, Number(tip.total) || railRows.length || 1);
    const tipOrder = Number.isInteger(tip.order)
      ? tip.order
      : Number.isInteger(tip.outlineIndex)
        ? tip.outlineIndex
        : Number.isFinite(tip.turnIndex)
          ? tip.turnIndex
          : -1;
    let estimate = range * 0.5;
    if (tipOrder >= 0 && total > 1) {
      estimate = (range * tipOrder) / Math.max(1, total - 1);
    }

    for (let hop = 0; hop < 16; hop++) {
      if (gen != null && gen !== jumpGen) return null;
      let live = resolveLiveCandidate(tip);
      if (!live?.node?.isConnected && adapterFor()?.id === 'doubao' && tip.question) {
        live = doubaoFindMountedTurn(tip.question);
      }
      if (!live?.node?.isConnected && adapterFor()?.id === 'deepseek' && tip.question) {
        live = deepseekFindMountedTurn(tip.question);
      }
      if (live?.node?.isConnected || live?.questionNode?.isConnected) return live;

      // Bracket using the grow-only list indexes, not live DOM order
      // (ChatGPT column-reverse puts newest first in the DOM).
      const tipKey = candidateKey(tip);
      if (tipOrder >= 0 && timelineAccum.length) {
        const liveKeys = new Set(
          (adapterFor()?.candidates?.() || [])
            .filter((c) => c.node?.isConnected)
            .map((c) => candidateKey(c)),
        );
        const mountedIdx = timelineAccum
          .map((c, i) => (liveKeys.has(c.key || candidateKey(c)) ? i : -1))
          .filter((i) => i >= 0);
        if (mountedIdx.length) {
          const first = Math.min(...mountedIdx);
          const last = Math.max(...mountedIdx);
          const cur = readScrollOffset(viewport);
          const target =
            tipOrder >= 0
              ? tipOrder
              : timelineAccum.findIndex((c) => (c.key || candidateKey(c)) === tipKey);
          if (target >= 0 && target < first) hi = Math.min(hi, cur);
          else if (target > last) lo = Math.max(lo, cur + view * 0.5);
        }
      }

      if (hi - lo < 8) break;
      const probe = hop === 0 ? estimate : (lo + hi) / 2;
      const clamped = Math.max(lo, Math.min(hi, probe));
      // Approach in sub-viewport steps when far — ChatGPT drops the target on huge jumps.
      const cur = readScrollOffset(viewport);
      const delta = clamped - cur;
      const step = view * 0.7;
      const next =
        Math.abs(delta) > step * 1.15 ? cur + Math.sign(delta || 1) * step : clamped;
      await forceScrollTo(viewport, next);
      await waitDomQuiet(viewport, 180);
      if (next <= lo + 1) lo = Math.min(lo + view * 0.2, hi);
      else if (next >= hi - 1) hi = Math.max(hi - view * 0.2, lo);
    }

    let hit =
      resolveLiveCandidate(tip) ||
      (adapterFor()?.id === 'doubao' && tip.question ? doubaoFindMountedTurn(tip.question) : null) ||
      (adapterFor()?.id === 'deepseek' && tip.question
        ? deepseekFindMountedTurn(tip.question)
        : null);
    if (hit?.node?.isConnected || hit?.questionNode?.isConnected) return hit;

    // Linear sweep from estimate when binary search stalls (virtual lists / Doubao).
    const sweepStart = Math.max(0, Math.min(range, estimate));
    const directions = [1, -1];
    for (const dir of directions) {
      for (let stepN = 1; stepN <= 12; stepN++) {
        if (gen != null && gen !== jumpGen) return null;
        const next = Math.max(0, Math.min(range, sweepStart + dir * stepN * view * 0.75));
        await forceScrollTo(viewport, next);
        await waitDomQuiet(viewport, 140);
        hit =
          resolveLiveCandidate(tip) ||
          (adapterFor()?.id === 'doubao' && tip.question
            ? doubaoFindMountedTurn(tip.question)
            : null) ||
          (adapterFor()?.id === 'deepseek' && tip.question
            ? deepseekFindMountedTurn(tip.question)
            : null);
        if (hit?.node?.isConnected || hit?.questionNode?.isConnected) return hit;
        if ((dir > 0 && next >= range) || (dir < 0 && next <= 0)) break;
      }
    }
    return (
      resolveLiveCandidate(tip) ||
      (adapterFor()?.id === 'doubao' && tip.question ? doubaoFindMountedTurn(tip.question) : null) ||
      (adapterFor()?.id === 'deepseek' && tip.question
        ? deepseekFindMountedTurn(tip.question)
        : null)
    );
  }

  // Align with scrollTo only — never scrollIntoView (reflows ChatGPT virtual list).
  // Always prefer the user prompt (questionNode / previous sibling), never re-home onto the assistant.
  async function settleOntoQuestion(tip, node, viewport, gen) {
    const align = (el) => {
      if (viewport) releaseScrollPin(viewport);
      scrollNodeIntoView(el, { unpin: false, align: 'start' });
    };
    const questionOf = (live, fallback) =>
      (live?.questionNode?.isConnected && live.questionNode) ||
      (tip?.questionNode?.isConnected && tip.questionNode) ||
      previousUserTurn(live?.node) ||
      previousUserTurn(fallback) ||
      fallback;

    let target = questionOf(null, node);
    if (!roughlyInView(target, viewport, { align: 'start' })) {
      align(target);
      await waitDomQuiet(viewport || document.body, 260);
    }
    if (gen !== jumpGen) return null;

    let live = resolveLiveCandidate(tip);
    target = questionOf(live, live?.node?.isConnected ? live.node : target);
    if (!roughlyInView(target, viewport, { align: 'start' })) {
      align(target);
      await waitDomQuiet(viewport || document.body, 220);
      if (gen !== jumpGen) return null;
      live = resolveLiveCandidate(tip);
      target = questionOf(live, live?.node?.isConnected ? live.node : target);
      // Remount can leave top still mid-waist — one more start-align after quiet.
      if (target && !roughlyInView(target, viewport, { align: 'start' })) align(target);
    }
    return target;
  }

  function paintJumpMarker(node, label) {
    clearHighlight();
    const target = jumpAnchor(node) || node;
    if (!target?.getBoundingClientRect) return false;
    const r = target.getBoundingClientRect();
    if (r.width < 8 && r.height < 8) return false;
    const marker = document.createElement('div');
    marker.dataset.lookonHl = '1';
    const dark = !!ui?.host?.classList?.contains('is-dark');
    const check = document.createElement('span');
    check.textContent = '✓';
    check.setAttribute(
      'style',
      dark
        ? 'flex:none;width:16px;height:16px;border-radius:50%;background:#30d158;color:#0b1f10;font:700 10px/16px system-ui,sans-serif;text-align:center'
        : 'flex:none;width:16px;height:16px;border-radius:50%;background:#34c759;color:#fff;font:700 10px/16px system-ui,sans-serif;text-align:center',
    );
    const text = document.createElement('span');
    text.textContent = String(label || '•');
    marker.append(check, text);
    const top = Math.max(8, Math.min(window.innerHeight - 40, r.top + 8));
    const left = Math.max(8, Math.min(window.innerWidth - 180, r.left + 8));
    marker.setAttribute(
      'style',
      [
        'position:fixed',
        'pointer-events:none',
        'z-index:2147483645',
        `top:${top}px`,
        `left:${left}px`,
        'display:inline-flex',
        'align-items:center',
        'gap:7px',
        'padding:7px 11px',
        'border-radius:999px',
        dark
          ? 'background:rgba(44,44,46,.97);color:#f2f2f7;border:1px solid rgba(255,255,255,.14);box-shadow:0 12px 28px rgba(0,0,0,.45),0 1px 0 rgba(255,255,255,.06) inset'
          : 'background:rgba(255,255,255,.96);color:#3a3a3c;border:1px solid rgba(60,60,67,.12);box-shadow:0 10px 24px rgba(28,28,30,.12),0 1px 0 rgba(255,255,255,.85) inset',
        'font:510 12px/1.2 -apple-system,BlinkMacSystemFont,system-ui,sans-serif',
        'letter-spacing:-.01em',
        'backdrop-filter:blur(10px)',
        '-webkit-backdrop-filter:blur(10px)',
        'animation:lookon-hl-in .2s ease-out',
      ].join(';'),
    );
    if (!document.getElementById('lookon-hl-style')) {
      const s = document.createElement('style');
      s.id = 'lookon-hl-style';
      s.textContent =
        '@keyframes lookon-hl-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}';
      document.documentElement.append(s);
    }
    document.documentElement.append(marker);
    setTimeout(() => {
      try {
        marker.style.opacity = '0';
        marker.style.transition = 'opacity .25s';
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        try {
          marker.remove();
        } catch {
          /* ignore */
        }
      }, 280);
    }, 1800);
    return true;
  }

  function jumpToCandidate(c, opts = {}) {
    const L = labels();
    const silent = !!opts.silent;
    const railIndex = Number.isInteger(opts.railIndex) ? opts.railIndex : -1;
    // Same row still growing/scanning — keep the first attempt (second click used to cancel it).
    if (railIndex >= 0 && jumpInFlightIndex === railIndex && jumpFocusLock === railIndex) {
      return true;
    }
    const gen = ++jumpGen;
    // Prefer caller-captured fromIndex — railActive is often already the target here.
    const fromIndex = Number.isInteger(opts.fromIndex)
      ? Math.max(0, Math.min((railRows.length || 1) - 1, opts.fromIndex))
      : railActive >= 0 && railActive !== railIndex
        ? railActive
        : Math.max(0, (railRows.length || 1) - 1);
    if (railIndex >= 0) {
      jumpFocusLock = railIndex;
      jumpInFlightIndex = railIndex;
    }
    const tip = {
      messageId: c?.messageId || null,
      answerMessageId: c?.answerMessageId || c?.answerId || null,
      text: c?.text || '',
      question: c?.question || '',
      order: Number.isInteger(c?.order)
        ? c.order
        : Number.isInteger(c?.outlineIndex)
          ? c.outlineIndex
          : c?.order,
      total: Number.isInteger(c?.total) && c.total > 0 ? c.total : railRows.length || c?.total,
      turnIndex: c?.turnIndex,
      outlineIndex: c?.outlineIndex,
      node: c?.node || null,
      questionNode: c?.questionNode || null,
    };
    const span =
      railIndex >= 0 ? Math.abs(railIndex - fromIndex) : Number.isInteger(tip.order) ? tip.order : 0;
    const longJump = !silent && (span >= 3 || adapterFor()?.id === 'doubao');
    if (longJump && railIndex >= 0) {
      beginJumpProgress(fromIndex, railIndex, jumpHandsOffText());
    }

    const harvestPerplexityAnswer = (question) => {
      // Prefer answer inside the matching data-workflow-entry (not sidebar chips).
      const fromEntry = perplexityHarvestEntryAnswer(question);
      if (fromEntry && !answerMissing(fromEntry)) return fromEntry;
      const fromVisible = perplexityHarvestVisibleAnswer(question, railIndex);
      if (fromVisible && !answerMissing(fromVisible)) return fromVisible;
      const all = adapterFor()?.candidates?.() || [];
      const exact = all.find(
        (x) => question && questionMatches(x.question, question) && !answerMissing(x),
      );
      if (exact) return exact;
      const qHit = all.find((x) => question && questionMatches(x.question, question));
      if (qHit && !answerMissing(qHit)) return qHit;
      // After remount, /session usually shows one filled answer — attach it to this tip.
      const filled = all.filter((x) => x && !answerMissing(x));
      if (filled.length === 1) {
        return {
          ...(qHit || {}),
          ...filled[0],
          question: question || filled[0].question,
          text: filled[0].text,
          pending: undefined,
        };
      }
      return qHit || resolveLiveCandidate(tip);
    };

    const run = async () => {
      const agentId = adapterFor()?.id;
      // Perplexity /session rounds: remount the matching entry, then harvest its answer.
      if (agentId === 'perplexity' && tip.question) {
        if (!silent && answerMissing(c)) {
          toast(L.answerPending || L.jumping || '正在加载回复…');
        }
        await perplexityRevealRound(tip.question);
        await frames(8);
        await new Promise((r) => setTimeout(r, 420));
      }
      // DSH: empty-question ghosts remount by data-chat-turn (not question text).
      if (agentId === 'dsh' && Number.isFinite(tip.turnIndex) && tip.turnIndex >= 0) {
        if (!silent && answerMissing(c)) {
          toast(L.answerPending || L.jumping || '正在加载回复…');
        }
        const revealed = await dshRevealTurn(tip.turnIndex, {
          gen,
          question: tip.question,
          total: tip.total || railRows.length,
        });
        await frames(4);
        if (revealed) {
          tip.question = preferCatalogQuestion(revealed.question, tip.question) || tip.question;
          tip.node = revealed.node || tip.node;
          tip.questionNode = revealed.questionNode || tip.questionNode;
          if (railIndex >= 0) patchRailAnswer(railIndex, revealed);
        }
      }
      // Doubao v_list: grow older window if needed, then estimate + short scan. No remount thrash.
      if (agentId === 'doubao' && tip.question) {
        // Attachment turns may still carry raw entities JSON from an older outline cache.
        tip.question = doubaoCatalogQuestion(tip.question) || tip.question;
        if (!silent && !longJump) toast(L.jumping || L.loading || '…');
        const onProgress = (p) => {
          if (gen !== jumpGen || silent) return;
          updateJumpProgress(p);
        };
        let revealed = await doubaoRevealRound(tip.question, tip, {
          silent,
          gen,
          onProgress,
        });
        await frames(4);
        // First pass often only pages the window closer; one automatic retry lands without
        // requiring the user to click the same row again.
        if (!revealed && gen === jumpGen) {
          if (!silent) {
            updateJumpProgress({
              ratio: Math.max(jumpProgressRatio, 0.35),
              text: L.jumping || L.loading || '正在加载更早对话…',
              force: true,
            });
            if (!longJump) toast(L.jumping || L.loading || '正在加载更早对话…');
          }
          revealed = await doubaoRevealRound(tip.question, tip, {
            silent,
            gen,
            onProgress,
          });
          await frames(4);
        }
      }

      const seed = tip.questionNode || tip.node || null;
      const viewport =
        (seed && findScrollContainer(seed)) ||
        adapterFor()?.scrollContainer?.() ||
        findScrollContainer(document.body);
      let live =
        agentId === 'doubao' && tip.question
          ? doubaoStrictHit(tip.question, tip)
          : resolveLiveCandidate(tip);
      if (!live?.node?.isConnected && agentId === 'deepseek' && tip.question) {
        live = deepseekFindMountedTurn(tip.question);
      }

      if (
        live?.node?.isConnected &&
        tip.question &&
        agentId !== 'doubao' &&
        !questionMatches(live.question, tip.question)
      ) {
        // Keep if soft prefix still matches (outline vs live wording drift).
        const q = normBlob(tip.question);
        const lq = normBlob(live.question);
        if (
          !(q.length >= 8 && lq.includes(q.slice(0, 20))) &&
          !(lq.length >= 8 && q.includes(lq.slice(0, 20)))
        ) {
          live = null;
        }
      }

      // Prefer still-mounted handle over scrolling the virtual list.
      if (!live?.node?.isConnected && tip.node?.isConnected) {
        const blob = normBlob(tip.node.innerText || tip.node.textContent);
        const q = normBlob(tip.question);
        if (!q || blob === q || (q.length >= 12 && blob.includes(q.slice(0, 32))) || (q.length < 12 && blob.includes(q))) {
          live = tip;
        }
      }
      if (!live?.node?.isConnected && tip.questionNode?.isConnected) {
        live = { ...tip, node: tip.questionNode, questionNode: tip.questionNode };
      }

      // Doubao: never fall through to remountByQuestion (binary + linear thrash).
      // Reveal already did a bounded estimate scan; miss → fail toast, don't sweep again.
      if (!live?.node?.isConnected && viewport && agentId !== 'doubao' && agentId !== 'dsh') {
        if (!silent && !longJump) toast(L.jumping || L.loading || '…');
        if (longJump) {
          updateJumpProgress({
            ratio: Math.max(jumpProgressRatio, 0.38),
            text: L.jumping || L.loading || '…',
            force: true,
          });
        }
        live = await remountByQuestion(tip, viewport, gen);
        if (longJump) updateJumpProgress({ ratio: Math.max(jumpProgressRatio, 0.68), force: true });
      }

      if (gen !== jumpGen) return false;

      // After remount / round switch, re-harvest answer body into the catalog row.
      let refreshed =
        (adapterFor()?.id === 'perplexity'
          ? harvestPerplexityAnswer(tip.question)
          : null) ||
        (adapterFor()?.id === 'doubao' && tip.question
          ? doubaoStrictHit(tip.question, tip)
          : null) ||
        (adapterFor()?.id === 'deepseek' && tip.question
          ? deepseekFindMountedTurn(tip.question)
          : null) ||
        (adapterFor()?.id !== 'doubao' ? resolveLiveCandidate(tip) : null) ||
        (adapterFor()?.candidates?.() || []).find(
          (x) => tip.question && questionMatches(x.question, tip.question) && !answerMissing(x),
        ) ||
        live;
      // Doubao: question often mounts before assistant markdown — wait briefly for reply body.
      if (
        agentId === 'doubao' &&
        tip.question &&
        (!refreshed || answerMissing(refreshed))
      ) {
        const waited = await doubaoWaitMountedAnswer(tip.question, { gen, tries: 8, gapMs: 140 });
        if (waited && doubaoHitMatchesQuestion(waited, tip.question)) {
          if (!refreshed || !answerMissing(waited)) refreshed = waited;
        }
      }
      if (railIndex >= 0 && refreshed && (agentId !== 'doubao' || doubaoHitMatchesQuestion(refreshed, tip.question))) {
        patchRailAnswer(railIndex, refreshed);
        if (catalogIsOpen()) {
          try {
            catalogCtl?.paintFocus?.(railIndex, {
              soft: true,
              scrollCatalog: true,
              scrollRail: true,
              followRail: true,
            });
          } catch {
            /* ignore */
          }
        }
      }

      if (
        !live?.node?.isConnected &&
        !live?.questionNode?.isConnected &&
        !refreshed?.node?.isConnected &&
        !refreshed?.questionNode?.isConnected
      ) {
        if (!silent) toast(L.jumpFailed || L.missing || 'Jump failed');
        endJumpProgress({ index: railIndex });
        return false;
      }

      const anchorLive =
        refreshed?.node?.isConnected || refreshed?.questionNode?.isConnected
          ? refreshed
          : live;
      // Doubao: never home onto a nearby turn (25) when the tip is another question (21).
      if (agentId === 'doubao' && tip.question && !doubaoHitMatchesQuestion(anchorLive, tip.question)) {
        if (!silent) toast(L.jumpFailed || L.missing || 'Jump failed');
        endJumpProgress({ index: railIndex });
        return false;
      }
      // Homing target = user question (Kimi sibling / stored questionNode), not the answer.
      const qNode =
        (anchorLive.questionNode?.isConnected && anchorLive.questionNode) ||
        previousUserTurn(anchorLive.node) ||
        anchorLive.node;
      if (longJump) {
        updateJumpProgress({
          ratio: Math.max(jumpProgressRatio, 0.82),
          text: L.jumping || L.loading || '正在定位…',
          force: true,
        });
      }
      const node = await settleOntoQuestion(tip, qNode, viewport, gen);
      if (gen !== jumpGen) return false;
      if (!node) {
        if (!silent) toast(L.jumpFailed || L.missing || 'Jump failed');
        endJumpProgress({ index: railIndex });
        return false;
      }
      // One more hydrate after settle — answer often mounts a beat after the question.
      await frames(4);
      await sleep(200);
      let after =
        (adapterFor()?.id === 'perplexity'
          ? harvestPerplexityAnswer(tip.question)
          : null) ||
        (adapterFor()?.id === 'doubao' && tip.question
          ? await doubaoWaitMountedAnswer(tip.question, { gen, tries: 10, gapMs: 160 })
          : null) ||
        (adapterFor()?.id === 'deepseek' && tip.question
          ? deepseekFindMountedTurn(tip.question)
          : null) ||
        (adapterFor()?.id !== 'doubao' ? resolveLiveCandidate(tip) : null);
      if (railIndex >= 0 && after) {
        if (
          answerMissing(after) &&
          agentId === 'doubao' &&
          tip.question &&
          doubaoHitMatchesQuestion(after, tip.question)
        ) {
          after =
            (await doubaoWaitMountedAnswer(tip.question, { gen, tries: 6, gapMs: 180 })) || after;
        }
        if (
          agentId === 'doubao' &&
          tip.question &&
          !doubaoHitMatchesQuestion(after, tip.question)
        ) {
          after = null;
        }
        if (after && (!answerMissing(after) || after?.questionNode || after?.node)) {
          patchRailAnswer(railIndex, after);
          if (catalogIsOpen()) {
            try {
              catalogCtl?.paintFocus?.(railIndex, {
                soft: true,
                scrollCatalog: true,
                scrollRail: true,
                followRail: true,
              });
            } catch {
              /* ignore */
            }
          }
        }
      }
      if (longJump) {
        updateJumpProgress({ ratio: 1, text: L.jumped || L.jumpHere || 'Jumped', force: true });
      }
      endJumpProgress({
        landed: true,
        index: railIndex >= 0 ? railIndex : undefined,
        text: L.jumped || L.jumpHere || 'Jumped',
      });
      // Keep filling left pane after land — never leave「出了点问题」as the reply.
      // DSH ghosts may jump with turnIndex only (empty question until remount harvest).
      if (railIndex >= 0 && (tip.question || Number.isFinite(tip.turnIndex))) {
        void finishJumpAnswerHydrate(railIndex, tip.question || '', gen);
      }
      if (!silent) {
        const pending =
          railIndex >= 0 &&
          (answerMissing(railRows[railIndex]) ||
            isDoubaoErrorShellText(railRows[railIndex]?.text));
        const landMsg = pending
          ? L.answerPending || '正在加载回复…'
          : L.jumped || L.jumpHere || '已到达';
        const preview =
          railIndex >= 0 ? railQuestionPreview(railRows[railIndex], railIndex) : '';
        if (pageLooksAway()) {
          notifyJumpLandedOs(landMsg, preview);
        } else {
          toast(landMsg, pending ? undefined : { landed: true });
          playJumpLandedSound();
        }
      }
      paintJumpMarker(node, L.jumped || L.jumpHere || 'Here');
      return true;
    };

    run()
      .catch(() => {
        if (gen === jumpGen && !silent) toast(L.jumpFailed || L.missing || 'Jump failed');
        if (gen === jumpGen) endJumpProgress({ index: railIndex });
      })
      .finally(() => {
        if (gen === jumpGen) {
          jumpFocusLock = -1;
          jumpInFlightIndex = -1;
          // Cancelled / superseded jumps still drop the loading chrome.
          if (jumpProgressTo >= 0) endJumpProgress({ index: railIndex });
        }
      });
    return true;
  }

  /** Click Perplexity round / history chip that matches the question (session UI). */
  function perplexityThreadScroller() {
    let e = document.querySelector('main [data-workflow-entry], [data-workflow-entry]');
    while (
      e &&
      !(
        e.scrollHeight > e.clientHeight + 10 &&
        /(auto|scroll)/.test(getComputedStyle(e).overflowY || '')
      )
    ) {
      e = e.parentElement;
    }
    return e || document.scrollingElement || document.documentElement;
  }

  /**
   * When the selected catalog row is the on-screen turn, take the largest non-user
   * prose in main — covers answers that sit outside data-workflow-entry.
   */
  function perplexityHarvestVisibleAnswer(question, railIndex = -1) {
    const want = normBlob(question);
    if (want.length < 2) return null;
    const main = document.querySelector('main') || document.body;
    if (!main) return null;
    // Prefer matching the visible user bubble to this catalog question.
    const bubbles = Array.from(
      main.querySelectorAll?.(
        '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"]',
      ) || [],
    );
    let matchedBubble = null;
    for (const b of bubbles) {
      const qt = perplexityCleanQuery(b.innerText || b.textContent || '');
      if (qt && (normBlob(qt) === want || questionMatches(qt, question))) {
        matchedBubble = b;
        break;
      }
    }
    const focusRow =
      railIndex === railActive ||
      railIndex === railTipIndex ||
      railIndex === railRows.length - 1;
    if (!matchedBubble && !focusRow) return null;

    const roots = Array.from(
      main.querySelectorAll?.(
        '[data-workflow-final-text], [class*="group/final-text"], [data-renderer="lm"], .prose, [data-testid="answer-content"], [id^="markdown-content-"]',
      ) || [],
    );
    let best = null;
    let bestLen = 0;
    for (const n of roots) {
      try {
        if (
          n.closest?.(
            '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"], .lookon-saved-host, #lookon-pplx-hint',
          )
        ) {
          continue;
        }
        // If we matched a bubble, prefer answers that follow it in the same entry/main column.
        if (matchedBubble) {
          const entry = matchedBubble.closest?.('[data-workflow-entry]') || main;
          if (!entry.contains(n)) continue;
          if (matchedBubble.contains(n)) continue;
        }
        const t = String(n.innerText || n.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        if (t.length < 40 || t === want) continue;
        if (t.length > bestLen) {
          best = n;
          bestLen = t.length;
        }
      } catch {
        /* ignore */
      }
    }
    if (!best || bestLen < 40) return null;
    return {
      question,
      text: String(best.innerText || best.textContent || '')
        .replace(/\s+/g, ' ')
        .trim(),
      node: best,
      questionNode: matchedBubble,
      pending: undefined,
    };
  }

  /** Scrape assistant prose from the matching data-workflow-entry only. */
  function perplexityHarvestEntryAnswer(question) {
    const want = normBlob(question);
    if (want.length < 2) return null;
    const entries = Array.from(
      document.querySelectorAll('main [data-workflow-entry], [data-workflow-entry]'),
    );
    for (const e of entries) {
      const bubble =
        e.querySelector?.(
          '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"]',
        ) || null;
      const qt = perplexityCleanQuery(bubble?.innerText || bubble?.textContent || '');
      if (!qt || (!questionMatches(qt, question) && normBlob(qt) !== want)) continue;
      let ansNode =
        e.querySelector?.(
          '[data-workflow-final-text] [data-renderer="lm"], [data-workflow-final-text] .prose, [class*="group/final-text"] [data-renderer="lm"], [data-testid="answer-content"]',
        ) || null;
      let text = '';
      if (ansNode) {
        try {
          text = String(ansNode.innerText || ansNode.textContent || '')
            .replace(/\s+/g, ' ')
            .trim();
        } catch {
          text = '';
        }
      }
      if (text.length < 2 || text === qt) {
        text = '';
        const lms = Array.from(e.querySelectorAll?.('[data-renderer="lm"], .prose') || []);
        for (const lm of lms) {
          if (bubble && (bubble === lm || bubble.contains(lm))) continue;
          let t = '';
          try {
            t = String(lm.innerText || lm.textContent || '')
              .replace(/\s+/g, ' ')
              .trim();
          } catch {
            t = '';
          }
          if (t.length > text.length && t !== qt) {
            text = t;
            ansNode = lm;
          }
        }
      }
      if (text.length >= 2 && text !== qt) {
        return {
          question: qt || question,
          text: text,
          node: ansNode || e,
          questionNode: bubble,
          pending: undefined,
        };
      }
    }
    return null;
  }

  let pplxHydrateGen = 0;
  /**
   * Walk the virtual list once and fold every mounted answer into rail + outline.
   * Latest turn already works from live DOM; this fills older pending rows.
   */
  async function perplexityHydrateHistory() {
    if (adapterFor()?.id !== 'perplexity') return;
    if (!railRows.some((c) => answerMissing(c))) return;
    const gen = ++pplxHydrateGen;
    const sc = perplexityThreadScroller();
    const startTop = Number(sc.scrollTop || 0);
    try {
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true, cancelable: true }));
    } catch {
      /* ignore */
    }

    const foldMounted = () => {
      let n = 0;
      const all = adapterFor()?.candidates?.() || [];
      for (let i = 0; i < railRows.length; i++) {
        if (!answerMissing(railRows[i])) continue;
        const q = railRows[i].question;
        const fromEntry = perplexityHarvestEntryAnswer(q);
        if (fromEntry && patchRailAnswer(i, fromEntry)) {
          n++;
          continue;
        }
        const hit = all.find(
          (x) => x && !answerMissing(x) && questionMatches(x.question, q),
        );
        if (hit && patchRailAnswer(i, hit)) n++;
      }
      return n;
    };

    foldMounted();
    const step = () => Math.max(240, (sc.clientHeight || 600) * 0.7);
    // Older turns load toward scrollTop 0 on /session/.
    for (let i = 0; i < 48 && gen === pplxHydrateGen; i++) {
      if (!railRows.some((c) => answerMissing(c))) break;
      const top = Number(sc.scrollTop || 0);
      if (top <= 2) break;
      try {
        sc.scrollTop = Math.max(0, top - step());
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, 160));
      if (gen !== pplxHydrateGen) return;
      foldMounted();
    }
    // One pass downward in case we started above the latest window.
    for (let i = 0; i < 24 && gen === pplxHydrateGen; i++) {
      if (!railRows.some((c) => answerMissing(c))) break;
      const top = Number(sc.scrollTop || 0);
      const max = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
      if (top >= max - 2) break;
      try {
        sc.scrollTop = Math.min(max, top + step());
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, 160));
      if (gen !== pplxHydrateGen) return;
      foldMounted();
    }

    try {
      sc.scrollTop = startTop;
    } catch {
      /* ignore */
    }
    const ans = railRows.filter((c) => !answerMissing(c)).length;
    paintPerplexityOutlineHint({
      live: adapterFor()?.candidates?.()?.length || 0,
      outline: railRows.length,
      answers: ans,
      rail: railRows.length,
      source: `hydrate:${ans}a`,
      status: 0,
    });
    if (catalogIsOpen()) {
      try {
        catalogCtl?.paintFocus?.(Math.max(0, railTipIndex));
      } catch {
        /* ignore */
      }
    }
  }

  let dshGrowGen = 0;
  /**
   * Scroll until a specific data-chat-turn remounts (empty-question catalog click).
   * Returns the live candidate or null.
   */
  async function dshRevealTurn(turnIndex, opts = {}) {
    if (!Number.isFinite(turnIndex) || turnIndex < 0) return null;
    const adapter = adapterFor();
    if (adapter?.id !== 'dsh') return null;
    const gen = opts.gen;
    const tryHit = () => {
      const tip = {
        platform: 'dsh',
        turnIndex,
        outlineIndex: turnIndex,
        outlineSlot: true,
        question: opts.question || '',
      };
      return resolveLiveCandidate(tip);
    };
    let hit = tryHit();
    if (hit?.node?.isConnected || hit?.questionNode?.isConnected) return hit;
    // DSH's own turn rail knows the exact history seq for unloaded turns.
    // Let it load through that seq instead of sweeping the entire transcript.
    if (await adapter.navigateToTurn?.(turnIndex, document)) {
      for (let i = 0; i < 24; i++) {
        if (gen != null && gen !== jumpGen) return null;
        await new Promise((resolve) => setTimeout(resolve, 100));
        hit = tryHit();
        if (hit?.node?.isConnected || hit?.questionNode?.isConnected) return hit;
      }
      return null;
    }

    const seed =
      railRows.find((c) => c?.node?.isConnected)?.node ||
      adapter?.candidates?.()?.find((c) => c?.node?.isConnected)?.node ||
      document.body;
    const sc = findScrollContainer(seed) || adapter?.scrollContainer?.();
    if (!sc) return null;

    const startTop = Number(sc.scrollTop || 0);
    const range = scrollRange(sc);
    const view = Math.max(1, sc.clientHeight || 600);
    const total = Math.max(1, Number(opts.total) || railRows.length || 1);
    let estimate = range * 0.5;
    if (total > 1) estimate = (range * turnIndex) / Math.max(1, total - 1);

    const probe = async (top) => {
      if (gen != null && gen !== jumpGen) return null;
      await forceScrollTo(sc, Math.max(0, Math.min(range, top)));
      await waitDomQuiet(sc, 160);
      try {
        paintRailFromLiveDom(adapter, { silent: true, force: false });
      } catch {
        /* ignore */
      }
      return tryHit();
    };

    hit = await probe(estimate);
    if (hit?.node?.isConnected || hit?.questionNode?.isConnected) return hit;

    // Binary approach then linear sweep (same idea as remountByQuestion).
    let lo = 0;
    let hi = range;
    for (let hop = 0; hop < 14; hop++) {
      if (gen != null && gen !== jumpGen) return null;
      const mounted = (adapter.candidates?.() || []).filter(
        (c) => c?.node?.isConnected && Number.isFinite(c.turnIndex),
      );
      if (mounted.length) {
        const turns = mounted.map((c) => c.turnIndex);
        const minT = Math.min(...turns);
        const maxT = Math.max(...turns);
        const cur = readScrollOffset(sc);
        if (turnIndex < minT) hi = Math.min(hi, cur);
        else if (turnIndex > maxT) lo = Math.max(lo, cur + view * 0.4);
      }
      if (hi - lo < 8) break;
      const mid = hop === 0 ? estimate : (lo + hi) / 2;
      const cur = readScrollOffset(sc);
      const delta = mid - cur;
      const step = view * 0.7;
      const next =
        Math.abs(delta) > step * 1.15 ? cur + Math.sign(delta || 1) * step : mid;
      hit = await probe(next);
      if (hit?.node?.isConnected || hit?.questionNode?.isConnected) return hit;
      if (next <= lo + 1) lo = Math.min(lo + view * 0.2, hi);
      else if (next >= hi - 1) hi = Math.max(hi - view * 0.2, lo);
    }

    const sweepStart = Math.max(0, Math.min(range, estimate));
    for (const dir of [1, -1]) {
      for (let stepN = 1; stepN <= 14; stepN++) {
        if (gen != null && gen !== jumpGen) return null;
        hit = await probe(sweepStart + dir * stepN * view * 0.75);
        if (hit?.node?.isConnected || hit?.questionNode?.isConnected) return hit;
      }
    }

    try {
      sc.scrollTop = startTop;
    } catch {
      /* ignore */
    }
    return tryHit();
  }

  /**
   * Scroll the DSH virtual list once so outlineSlot ghosts pick up real prompts.
   * Restores scrollTop — never leave the host parked at the top.
   */
  async function dshGrowHistory() {
    if (adapterFor()?.id !== 'dsh') return;
    const needsHydration = () => railRows.some((c) => c?.outlineSlot || answerMissing(c));
    if (!needsHydration()) return;
    const gen = ++dshGrowGen;
    const adapter = adapterFor();
    const session = timelineSessionKey();
    const jumpAtStart = jumpGen;
    const current = () =>
      gen === dshGrowGen && adapterFor() === adapter &&
      timelineSessionKey() === session && jumpGen === jumpAtStart;
    const seed =
      railRows.find((c) => c?.node?.isConnected)?.node ||
      adapter?.candidates?.()?.find((c) => c?.node?.isConnected)?.node ||
      document.body;
    const sc = findScrollContainer(seed) || adapter?.scrollContainer?.();
    if (!sc) return;
    let startTop = readScrollOffset(sc);
    const foldMounted = () => {
      try {
        // Never force-shrink: short early windows must merge into timelineAccum,
        // not replace a fuller hydrated rail (wiped titles above ~20).
        paintRailFromLiveDom(adapter, { silent: true, force: false });
        // paintRailFromLiveDom already merges the entire window by turn.
        refreshCatalogRowBodies();
      } catch {
        /* ignore */
      }
    };
    foldMounted();
    const step = () => Math.max(240, (sc.clientHeight || 600) * 0.75);
    try {
      // The page button is available even offscreen. DSH preserves its own
      // reading anchor during prepend, so capture the new offset afterwards.
      for (let page = 0; page < 50 && current() && railRows.some((c) => c.outlineSlot); page++) {
        if (!await adapter.loadEarlierHistory?.(document, current)) break;
        if (!current()) return;
        startTop = readScrollOffset(sc);
        foldMounted();
      }
      // Walk both sides of the initial window. Prompts may already be cached
      // while their answers are still unmounted, so ghosts alone are not enough.
      for (const direction of [-1, 1]) {
        for (let i = 0; i < 400 && current() && needsHydration(); i++) {
          const top = readScrollOffset(sc);
          const range = scrollRange(sc);
          const next = Math.max(0, Math.min(range, top + direction * step()));
          if (Math.abs(next - top) <= 2) {
            if (direction < 0 && await adapter.loadEarlierHistory?.(document, current)) {
              if (!current()) return;
              foldMounted();
              continue;
            }
            break;
          }
          await forceScrollTo(sc, next);
          if (!current()) return;
          foldMounted();
          // A host may reject scripted scrolling; avoid probing the same window.
          if (Math.abs(readScrollOffset(sc) - top) <= 2) break;
        }
      }
    } finally {
      // A user jump or session switch owns the viewport from that point onward.
      if (current()) {
        await forceScrollTo(sc, startTop);
        if (current()) foldMounted();
      }
    }
    if (!current()) return;
    if (catalogIsOpen()) {
      try {
        catalogCtl?.paintFocus?.(Math.max(0, railTipIndex), {
          soft: true,
          scrollCatalog: false,
          scrollRail: false,
          followRail: false,
        });
      } catch {
        /* ignore */
      }
    }
  }

  /** Drop Doubao `{"text":…}` / entities leftovers so catalog + jump match the visible prompt. */
  function doubaoCatalogQuestion(question) {
    let raw = String(question || '').trim();
    if (!raw) return '';
    try {
      const n = adapterFor()?.normalizeQuestion?.(raw);
      if (n && String(n).trim()) return String(n).trim();
    } catch {
      /* ignore */
    }
    // Plain envelope: {"text":"李跳跳官方已经停止更新了吗？"}
    if (/^\{\s*"text"\s*:/.test(raw)) {
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.text === 'string' && parsed.text.trim()) raw = parsed.text.trim();
      } catch {
        const m = raw.match(/^\{\s*"text"\s*:\s*"((?:\\.|[^"\\])*)"/);
        if (m) {
          try {
            raw = JSON.parse(`"${m[1]}"`);
          } catch {
            raw = m[1];
          }
        }
      }
    }
    if (/^\s*\{\s*"entities"\s*:/.test(raw) || (/"entity_type"\s*:/.test(raw) && /"file_name"\s*:/.test(raw))) {
      const texts = [];
      for (const m of raw.matchAll(/"(?:text|plain_text)"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
        try {
          texts.push(JSON.parse(`"${m[1]}"`));
        } catch {
          /* ignore */
        }
      }
      if (texts.length) return texts.join('\n').trim();
      const file = raw.match(/"file_name"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (file) {
        try {
          return `[附件] ${JSON.parse(`"${file[1]}"`)}`;
        } catch {
          return `[附件] ${file[1]}`;
        }
      }
      return '';
    }
    return raw;
  }

  /** Prefer a human prompt over `[附件]…` / JSON envelopes when merging outline ∪ live. */
  function preferCatalogQuestion(a, b) {
    const score = (q0) => {
      const q = doubaoCatalogQuestion(q0) || String(q0 || '').trim();
      if (!q) return -1;
      if (/^\s*\{/.test(q) && /"text"|"entities"|"entity_type"/.test(q)) return 0;
      if (q.startsWith('[附件]')) return 1;
      return 10 + Math.min(80, q.length);
    };
    const sa = score(a);
    const sb = score(b);
    if (sa === sb) return doubaoCatalogQuestion(a) || a || b || '';
    return sa > sb
      ? doubaoCatalogQuestion(a) || a || ''
      : doubaoCatalogQuestion(b) || b || '';
  }

  /** Score Doubao user-bubble text against a catalog question. */
  function doubaoQuestionScore(text, question) {
    const t = normBlob(text);
    const q = normBlob(doubaoCatalogQuestion(question));
    if (!t || !q || t.length < 2) return 0;
    if (t === q) return 100;
    if (questionMatches(t, q)) return 75;
    // Attachment-only catalog rows: match the file chip name in the user bubble.
    if (q.startsWith('[附件]')) {
      const name = q.slice(4).trim();
      const lead = name.slice(0, Math.min(24, name.length));
      if (lead.length >= 4 && t.includes(lead)) return 70;
    }
    const lead = q.slice(0, Math.min(32, q.length));
    if (lead.length >= 8 && t.includes(lead)) return 55;
    // Soft reverse-includes caused false settles onto assistant / sibling turns.
    return 0;
  }

  /** Reject false settles (e.g. stop on 第25轮「330」while jumping to 第21轮). */
  function doubaoHitMatchesQuestion(hit, question) {
    if (!hit) return false;
    const q = normBlob(doubaoCatalogQuestion(question) || question);
    if (q.length < 2) return false;
    const hq = normBlob(doubaoCatalogQuestion(hit.question) || hit.question || '');
    if (hq.length >= 2) {
      if (hq === q) return true;
      if (questionMatches(hq, q)) return true;
      return doubaoQuestionScore(hq, q) >= 55;
    }
    // No usable question on the hit — do not accept messageId-only / empty-question matches.
    return false;
  }

  function doubaoStrictHit(question, tip) {
    const q = doubaoCatalogQuestion(question) || question;
    const found = doubaoFindMountedTurn(q);
    if (found && doubaoHitMatchesQuestion(found, q)) return found;
    const live = resolveLiveCandidate(tip || { question: q });
    if (live?.node?.isConnected && doubaoHitMatchesQuestion(live, q)) return live;
    return null;
  }

  /** True when a Doubao sibling node looks like the assistant reply for this turn. */
  function doubaoSiblingIsAssistant(sib) {
    if (!sib || !sib.isConnected) return false;
    try {
      const isAsst = adapterFor()?.isAssistant;
      if (typeof isAsst === 'function' && isAsst(sib)) return true;
    } catch {
      /* ignore */
    }
    if (
      sib.matches?.(
        [
          '[data-testid="receive_message"]',
          '[data-testid*="receive_message"]',
          '[data-message-role="assistant"]',
          '[class*="receiveMessage"]',
          '[class*="bg-g-receive-msg-bubble"]',
          '[class*="receive-msg-bubble"]',
        ].join(','),
      )
    ) {
      return true;
    }
    if (
      sib.querySelector?.(
        [
          '[data-testid="receive_message"]',
          '[data-testid*="receive_message"]',
          '[data-message-role="assistant"]',
          '[class*="receiveMessage"]',
          '[class*="bg-g-receive-msg-bubble"]',
        ].join(','),
      )
    ) {
      return true;
    }
    // 2026-05+: assistant item often only has markdown body, no receive_* testid.
    const item = sib.matches?.('[class*="inner-item-"], [class*="top-item-"], [data-testid="union_message"]')
      ? sib
      : null;
    if (!item) return false;
    if (item.querySelector?.('[data-message-role="user"], [data-testid="send_message"], [class*="sendMessage"]')) {
      return false;
    }
    return Boolean(
      item.querySelector?.(
        '.flow-markdown-body, .md-box-root, [class*="md-box-root"], [data-testid="message_text_content"]',
      ),
    );
  }

  function doubaoAssistantTextFromNode(asst) {
    if (!asst) return '';
    const asstBody =
      asst.querySelector?.(
        '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, [class*="md-box-root"], .markdown',
      ) || asst;
    return doubaoSanitizeAnswer(
      String(asstBody?.innerText || asstBody?.textContent || '').trim(),
    );
  }

  /**
   * Doubao v_list often mounts the user bubble before the assistant reply.
   * Scan user DOM nodes only — never bare assistant unions (soft-match false hits).
   */
  function doubaoFindMountedTurn(question) {
    const q = normBlob(doubaoCatalogQuestion(question));
    if (q.length < 2) return null;
    const nodes = Array.from(
      document.querySelectorAll(
        [
          '[data-testid="send_message"]',
          '[data-message-role="user"]',
          '[class*="sendMessage"]',
          '[class*="bg-g-send-msg-bubble"]',
        ].join(','),
      ),
    );
    let best = null;
    let bestScore = 0;
    let bestText = '';
    for (const el of nodes) {
      if (!el || !el.isConnected) continue;
      if (el.closest?.('.lookon-saved-host')) continue;
      if (
        el.closest?.(
          '[data-testid="receive_message"], [data-message-role="assistant"], [class*="receiveMessage"]',
        )
      ) {
        continue;
      }
      const role =
        el.getAttribute?.('data-message-role') ||
        el.querySelector?.('[data-message-role]')?.getAttribute('data-message-role') ||
        '';
      if (role === 'assistant') continue;
      const body =
        el.querySelector?.(
          '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, .markdown',
        ) || el;
      const text = String(body.innerText || body.textContent || '').trim();
      // File chips often sit outside message_text_content — include union text for [附件] match.
      const union =
        el.closest?.('[data-testid="union_message"], [class*="inner-item-"], [class*="top-item-"]') ||
        el;
      const unionText = String(union?.innerText || union?.textContent || '').trim();
      if (text.length < 2 && unionText.length < 2) continue;
      if (text.length > 4000 && unionText.length > 4000) continue;
      const score = Math.max(
        doubaoQuestionScore(text, question),
        doubaoQuestionScore(unionText.slice(0, 2000), question),
      );
      if (score > bestScore) {
        bestScore = score;
        best = el;
        // Prefer the typed prompt body for catalog question, not the whole union chrome.
        bestText = text.length >= 2 ? text : unionText;
      }
    }
    // Require a firm match — soft 40s landed on the wrong turn and then remount thrashed.
    if (!best || bestScore < 55) return null;
    const questionNode =
      best.closest?.('[data-testid="union_message"], [class*="inner-item-"], [class*="top-item-"]') ||
      best;
    let asst = null;
    let sib = questionNode.nextElementSibling;
    for (let i = 0; sib && i < 8; i++, sib = sib.nextElementSibling) {
      if (!doubaoSiblingIsAssistant(sib)) continue;
      asst =
        sib.closest?.('[data-testid="union_message"], [class*="inner-item-"], [class*="top-item-"]') ||
        sib;
      break;
    }
    const asstText = doubaoAssistantTextFromNode(asst);
    return {
      questionNode,
      node: asst || questionNode,
      question: bestText.slice(0, 2000),
      text: asstText,
      pending: asstText.length < 2 ? true : undefined,
    };
  }

  /**
   * After reveal, user bubble often mounts a beat before the assistant markdown.
   * Poll briefly so catalog left pane can fill instead of staying on「点击本轮以加载回复».
   */
  async function doubaoWaitMountedAnswer(question, opts = {}) {
    const gen = opts.gen;
    const tries = Math.max(1, Number(opts.tries) || 10);
    const gapMs = Math.max(40, Number(opts.gapMs) || 160);
    let last = null;
    for (let i = 0; i < tries; i++) {
      if (gen != null && gen !== jumpGen) return last;
      last = doubaoStrictHit(question, { question });
      if (
        last &&
        doubaoHitMatchesQuestion(last, question) &&
        !answerMissing(last) &&
        !isDoubaoErrorShellText(last.text)
      ) {
        return last;
      }
      // Shell error / empty assistant: keep polling — reply often mounts a beat later.
      await sleep(gapMs);
    }
    if (!last || !doubaoHitMatchesQuestion(last, question)) return null;
    if (isDoubaoErrorShellText(last.text) || answerMissing(last)) {
      return { ...last, text: '', pending: true };
    }
    return last;
  }

  /**
   * After the page lands on a turn, keep filling the left pane until a real answer
   * appears (outline ∪ mounted DOM). Rejects Doubao「出了点问题」shell text.
   */
  async function finishJumpAnswerHydrate(railIndex, question, gen) {
    if (railIndex < 0) return;
    const tip0 = railRows[railIndex];
    if (!question && !Number.isFinite(tip0?.turnIndex)) return;
    const repaint = () => {
      if (!catalogIsOpen()) return;
      try {
        // Bust paintSig so cleared error / new answer redraws the left pane.
        const detail = ui?.tip?.querySelector?.('.tip-detail');
        if (detail) detail.dataset.paintSig = '';
        catalogCtl?.paintFocus?.(railIndex, {
          soft: true,
          scrollCatalog: false,
          scrollRail: true,
          followRail: true,
        });
      } catch {
        /* ignore */
      }
    };
    // Drop any scraped shell error immediately so UI shows pending, not「出了点问题」.
    if (railIndex < railRows.length && isDoubaoErrorShellText(railRows[railIndex]?.text)) {
      patchRailAnswer(railIndex, {
        ...railRows[railIndex],
        text: '',
        pending: true,
      });
      repaint();
    }
    for (let i = 0; i < 14; i++) {
      if (gen != null && gen !== jumpGen) return;
      softHydrateRailAnswer(railIndex);
      const row = railRows[railIndex];
      if (row && !answerMissing(row) && !isDoubaoErrorShellText(row.text)) {
        repaint();
        return;
      }
      // DSH: keep harvesting by turnIndex while question was still empty at jump start.
      if (adapterFor()?.id === 'dsh' && Number.isFinite(row?.turnIndex ?? tip0?.turnIndex)) {
        const live = resolveLiveCandidate(row || tip0);
        if (live && (preferCatalogQuestion(live.question, row?.question) || !answerMissing(live))) {
          patchRailAnswer(railIndex, live);
          if (!answerMissing(railRows[railIndex])) {
            repaint();
            return;
          }
          repaint();
        }
      }
      if (!question) {
        await sleep(220);
        continue;
      }
      const waited = await doubaoWaitMountedAnswer(question, {
        gen,
        tries: 3,
        gapMs: 180,
      });
      if (
        waited &&
        doubaoHitMatchesQuestion(waited, question) &&
        !answerMissing(waited) &&
        !isDoubaoErrorShellText(waited.text)
      ) {
        patchRailAnswer(railIndex, waited);
        repaint();
        return;
      }
      if (waited && answerMissing(waited)) {
        patchRailAnswer(railIndex, { ...waited, text: '', pending: true });
        repaint();
      }
      await sleep(220);
    }
    softHydrateRailAnswer(railIndex);
    if (railIndex < railRows.length && isDoubaoErrorShellText(railRows[railIndex]?.text)) {
      patchRailAnswer(railIndex, {
        ...railRows[railIndex],
        text: '',
        pending: true,
      });
    }
    repaint();
  }

  /**
   * DeepSeek virtual list: find a mounted user (+ following assistant) by prompt text.
   * Outline rows often lack node handles — jump must re-home via DOM scan.
   */
  function deepseekFindMountedTurn(question) {
    const q = normBlob(question);
    if (q.length < 2) return null;
    const readUser = (node) => {
      try {
        const full = normBlob(String(node?.innerText || node?.textContent || ''));
        const body =
          node.querySelector?.(
            '.ds-markdown, .f-markdown, [class*="user-message"], [class*="bubble"]',
          ) || null;
        if (!body) return full;
        const focused = normBlob(String(body.innerText || body.textContent || ''));
        if (focused.length >= 2 && full.includes(focused) && full.length > focused.length + 8) {
          return full;
        }
        return focused.length >= 2 ? focused : full;
      } catch {
        return normBlob(String(node?.innerText || node?.textContent || ''));
      }
    };
    const isAssist = (node) => {
      try {
        if (
          node.matches?.(
            '.ds-message[data-role="assistant"], .ds-message.ds-message--assistant, [data-role="assistant"], .lookon-ds-assistant',
          )
        ) {
          return true;
        }
        return Boolean(
          node.querySelector?.(
            '.ds-assistant-message-main-content, .ds-markdown, .ds-think-content',
          ),
        );
      } catch {
        return false;
      }
    };
    const isUser = (node) => {
      try {
        if (
          node.matches?.(
            '.ds-message[data-role="user"], .ds-message.ds-message--user, [data-role="user"], .lookon-ds-user',
          )
        ) {
          return true;
        }
        if (isAssist(node)) return false;
        return Boolean(node.matches?.('.ds-message') && readUser(node).length >= 1);
      } catch {
        return false;
      }
    };
    const roots = Array.from(
      document.querySelectorAll(
        '[data-virtual-list-item-key] .ds-message, .ds-message, .lookon-ds-user, .lookon-ds-assistant',
      ),
    );
    let best = null;
    let bestScore = 0;
    for (const node of roots) {
      if (!node?.isConnected || !isUser(node)) continue;
      if (node.closest?.('.lookon-saved-host')) continue;
      const text = readUser(node);
      if (text.length < 2) continue;
      let score = 0;
      if (text === q) score = 100;
      else if (questionMatches(text, q)) score = 80;
      else if (q.length >= 8 && text.includes(q.slice(0, Math.min(24, q.length)))) score = 70;
      else if (text.length >= 8 && q.includes(text.slice(0, Math.min(24, text.length)))) score = 65;
      if (score > bestScore) {
        bestScore = score;
        best = { node, text };
      }
    }
    if (!best || bestScore < 55) return null;
    const questionNode = best.node;
    const row =
      questionNode.closest?.('[data-virtual-list-item-key]') || questionNode;
    let asst = null;
    let sib = row.nextElementSibling;
    for (let i = 0; sib && i < 6; i++, sib = sib.nextElementSibling) {
      const ds =
        (sib.matches?.('.ds-message') && sib) || sib.querySelector?.('.ds-message');
      if (ds && isAssist(ds)) {
        asst = ds;
        break;
      }
    }
    const asstBody =
      asst?.querySelector?.(
        '.ds-assistant-message-main-content, .ds-markdown, .markdown-body',
      ) || asst;
    const asstText = String(asstBody?.innerText || asstBody?.textContent || '').trim();
    return {
      questionNode,
      node: asst || questionNode,
      question: best.text.slice(0, 2000),
      text: asstText,
      pending: asstText.length < 2 ? true : undefined,
    };
  }

  /**
   * Read the oldest-looking user prompts currently mounted in Doubao's v_list.
   * Virtual lists often keep scrollHeight flat while swapping older rows in —
   * so grow progress must track content / outline order, not height alone.
   */
  function doubaoMountedWindowMeta() {
    const nodes = Array.from(
      document.querySelectorAll(
        [
          '[data-testid="send_message"]',
          '[data-message-role="user"]',
          '[class*="sendMessage"]',
          '[class*="bg-g-send-msg-bubble"]',
        ].join(','),
      ),
    ).filter((el) => {
      if (!el?.isConnected) return false;
      if (el.closest?.('.lookon-saved-host')) return false;
      if (
        el.closest?.(
          '[data-testid="receive_message"], [data-message-role="assistant"], [class*="receiveMessage"]',
        )
      ) {
        return false;
      }
      return true;
    });
    nodes.sort((a, b) => {
      try {
        return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
      } catch {
        return 0;
      }
    });
    const tops = [];
    let minOrder = Infinity;
    for (const el of nodes.slice(0, 10)) {
      const body =
        el.querySelector?.(
          '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, .markdown',
        ) || el;
      const text = String(body.innerText || body.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (text.length < 2) continue;
      tops.push(normBlob(text).slice(0, 56));
      const rows = railRows.length ? railRows : outlineCache.prompts || [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rq = row?.question || row?.q || '';
        if (!rq) continue;
        if (doubaoQuestionScore(text, rq) < 55 && !questionMatches(text, rq)) continue;
        const ord = Number.isInteger(row.outlineIndex)
          ? row.outlineIndex
          : Number.isInteger(row.order)
            ? row.order
            : i;
        if (ord < minOrder) minOrder = ord;
        break;
      }
    }
    return {
      fingerprint: tops.join('|'),
      minOrder: Number.isFinite(minOrder) ? minOrder : -1,
      topCount: tops.length,
    };
  }

  /**
   * Pin Doubao v_list to the top until the target turn mounts, or the top window stops
   * moving older. Do NOT stop merely because scrollHeight stalled — v_list often keeps a
   * flat height while paging Sept↔Nov content.
   */
  async function doubaoGrowHistoryUntil(sc, tryHit, opts = {}) {
    if (!sc || typeof tryHit !== 'function') return { hit: null, grew: false };
    const gen = opts.gen;
    const targetOrder = Number.isInteger(opts.targetOrder) ? opts.targetOrder : -1;
    const stallLimit = Math.max(2, Number(opts.stallLimit) || 5);
    const heightEps = Math.max(1, Number(opts.heightEps) || 8);
    const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
    // Budget scales with how far above the mounted window the target sits.
    const seedMeta = doubaoMountedWindowMeta();
    const gap =
      targetOrder >= 0 && seedMeta.minOrder >= 0
        ? Math.max(0, seedMeta.minOrder - targetOrder)
        : targetOrder >= 0
          ? Math.max(80, targetOrder < 40 ? 200 : 120)
          : 120;
    const maxRounds = Math.min(
      140,
      Math.max(60, Number(opts.maxRounds) || Math.ceil(gap / 1.5) + 24),
    );
    const maxMs = Math.min(
      120000,
      Math.max(45000, Number(opts.maxMs) || gap * 160 + 20000),
    );
    const started = Date.now();
    let stall = 0;
    let lastH = sc.scrollHeight || 0;
    let lastFp = seedMeta.fingerprint;
    let lastMinOrder = seedMeta.minOrder;
    let grew = false;
    const startMinOrder = seedMeta.minOrder;

    const emitProgress = (meta, round, optsProg = {}) => {
      if (!onProgress) return;
      // Prefer order-distance progress; round only fills gaps. Soft stages so the
      // bar tracks work instead of slamming to 99% while still paging/settling.
      let ratio = 0.04 + (round / Math.max(1, maxRounds)) * 0.72;
      if (targetOrder >= 0 && startMinOrder > targetOrder && meta?.minOrder >= 0) {
        const span = Math.max(1, startMinOrder - targetOrder);
        const moved = Math.max(0, startMinOrder - meta.minOrder);
        // Map order progress into ~4%–85% so "in window" still has headroom.
        const byOrder = 0.04 + Math.min(1, moved / span) * 0.81;
        ratio = Math.max(ratio, byOrder);
      }
      if (targetOrder >= 0 && meta?.minOrder >= 0 && meta.minOrder <= targetOrder) {
        ratio = Math.max(ratio, 0.86);
      }
      if (optsProg.found) ratio = Math.max(ratio, 0.92);
      ratio = Math.max(0.04, Math.min(0.94, ratio));
      try {
        onProgress({
          ratio,
          minOrder: meta?.minOrder,
          round,
          maxRounds,
          text: labels().jumping || labels().loading || '正在加载更早对话…',
        });
      } catch {
        /* ignore */
      }
    };

    const liveHit = () => {
      const hit = tryHit();
      if (!(hit?.questionNode?.isConnected || hit?.node?.isConnected)) return null;
      return hit;
    };

    const stillNeedOlder = (meta) => {
      if (targetOrder < 0) return true;
      // Unknown mounted order — keep going until fingerprint stalls hard.
      if (!meta || meta.minOrder < 0) return true;
      // e.g. target 21 while window top is still 25 → must keep paging.
      return meta.minOrder > targetOrder;
    };

    let hit = liveHit();
    if (hit) return { hit, grew: false };
    emitProgress(seedMeta, 0);

    const pinTop = (wheel = 64) => {
      try {
        // Nudge away from absolute 0 first so some hosts re-fire edge fetch.
        if ((sc.scrollTop || 0) <= 0) {
          try {
            sc.scrollTop = 1;
          } catch {
            /* ignore */
          }
        }
        if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: 0, behavior: 'auto' });
        else sc.scrollTop = 0;
      } catch {
        try {
          sc.scrollTop = 0;
        } catch {
          /* ignore */
        }
      }
      try {
        sc.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: -Math.abs(wheel),
            bubbles: true,
            cancelable: true,
          }),
        );
      } catch {
        /* ignore */
      }
    };

    // Background tabs clamp timers (~1s). Prefer short intentional waits + multi-pin
    // bursts so each wake does more paging work toward early turns.
    const tabAway = () => {
      try {
        return document.visibilityState === 'hidden';
      } catch {
        return false;
      }
    };
    const quietMs = (moving) => (tabAway() ? (moving ? 140 : 260) : moving ? 160 : 280);
    const settleMs = (moving) => (tabAway() ? (moving ? 30 : 80) : moving ? 90 : 180);

    for (let round = 0; round < maxRounds; round++) {
      if (gen != null && gen !== jumpGen) return { hit: null, grew };
      if (Date.now() - started > maxMs) break;

      const away = tabAway();
      pinTop(away ? 160 + (round % 3) * 40 : round % 3 === 2 ? 140 : 72);
      // Hidden tab: several pin nudges per wake — Chrome will coalesce sleeps anyway.
      if (away) {
        for (let burst = 0; burst < 2; burst++) {
          pinTop(180 + burst * 48);
          await frames(2);
        }
      }
      await waitDomQuiet(sc, quietMs(stall === 0));
      await sleep(settleMs(stall === 0));

      hit = liveHit();
      if (hit) {
        emitProgress(doubaoMountedWindowMeta(), round, { found: true });
        return { hit, grew };
      }

      // Stay pinned — prepend often bumps scrollTop off 0.
      if ((sc.scrollTop || 0) > 2) {
        pinTop(away ? 160 : 96);
        await waitDomQuiet(sc, quietMs(true));
        await sleep(settleMs(true));
        hit = liveHit();
        if (hit) {
          emitProgress(doubaoMountedWindowMeta(), round, { found: true });
          return { hit, grew };
        }
      }

      const meta = doubaoMountedWindowMeta();
      const h = sc.scrollHeight || 0;
      const heightGrew = h > lastH + heightEps;
      const fpChanged = meta.fingerprint && meta.fingerprint !== lastFp;
      const orderImproved =
        meta.minOrder >= 0 && (lastMinOrder < 0 || meta.minOrder < lastMinOrder);
      emitProgress(meta, round);

      if (heightGrew || fpChanged || orderImproved) {
        grew = true;
        stall = 0;
        if (heightGrew) lastH = h;
        if (fpChanged) lastFp = meta.fingerprint;
        if (orderImproved || meta.minOrder >= 0) lastMinOrder = meta.minOrder;
        // Still newer than the target (stopped at 25 while needing 21) — keep paging.
        if (stillNeedOlder(meta)) continue;
        // Mounted window already covers target order but tryHit missed — stop grow; scan next.
        break;
      }

      // Flat window: Doubao often throttles older fetches — wait longer before stalling out
      // when the top is still newer than the jump target.
      if (stillNeedOlder(meta)) {
        if (away) {
          for (let burst = 0; burst < 3; burst++) {
            pinTop(200 + burst * 56);
            await frames(2);
          }
          await sleep(60);
          await waitDomQuiet(sc, 220);
        } else {
          await sleep(Math.min(900, 220 + stall * 110));
          pinTop(180);
          await waitDomQuiet(sc, 320);
          await sleep(180);
        }
        hit = liveHit();
        if (hit) return { hit, grew: true };
        const meta2 = doubaoMountedWindowMeta();
        const h2 = sc.scrollHeight || 0;
        if (
          (meta2.fingerprint && meta2.fingerprint !== lastFp) ||
          (meta2.minOrder >= 0 && (lastMinOrder < 0 || meta2.minOrder < lastMinOrder)) ||
          h2 > lastH + heightEps
        ) {
          grew = true;
          stall = 0;
          lastFp = meta2.fingerprint || lastFp;
          if (meta2.minOrder >= 0) lastMinOrder = meta2.minOrder;
          if (h2 > lastH) lastH = h2;
          if (stillNeedOlder(meta2)) continue;
          break;
        }
      }

      stall += 1;
      // Need more consecutive flat rounds when target is still above the window.
      const need = stillNeedOlder(meta) ? stallLimit + 4 : stallLimit;
      if (stall >= need) break;
    }

    return { hit: liveHit(), grew };
  }

  /**
   * Remount a Doubao virtual-list turn without thrashing the scrollbar.
   * Early turns: grow history at the top first (lazy window), then estimate + short scan.
   * Never ping-pong for seconds / never fall through to remountByQuestion.
   */
  async function doubaoRevealRound(question, tip, opts = {}) {
    const q = normBlob(doubaoCatalogQuestion(question));
    if (q.length < 4) return false;
    const adapter = adapterFor();
    const sc =
      adapter?.scrollContainer?.() ||
      document.querySelector(
        [
          '[data-testid="message-list"] .scroller',
          '.v_list .scroller',
          '[class*="v_list_scroller"]',
        ].join(', '),
      ) ||
      document.querySelector('[data-testid="message-list"], .v_list') ||
      null;
    if (!sc) return false;

    const gen = opts.gen != null ? opts.gen : jumpGen;
    const silent = !!opts.silent;
    // Strict match only — loose resolveLiveCandidate used to "succeed" on nearby turns (25 vs 21).
    const tryHit = () => doubaoStrictHit(question, tip || { question });

    const settle = async (hit) => {
      if (!doubaoHitMatchesQuestion(hit, question)) return false;
      const el = hit?.questionNode?.isConnected
        ? hit.questionNode
        : hit?.node?.isConnected
          ? hit.node
          : null;
      if (!el) return false;
      // Prefer scrollTop math over scrollIntoView — Doubao v_list fights native scrollIntoView.
      scrollNodeIntoView(el, { align: 'start', unpin: true });
      await frames(3);
      return true;
    };

    let hit = tryHit();
    if (await settle(hit)) return true;
    if (gen != null && gen !== jumpGen) return false;

    const total = Math.max(1, Number(tip?.total) || railRows.length || 1);
    const order = Number.isInteger(tip?.order)
      ? tip.order
      : Number.isInteger(tip?.outlineIndex)
        ? tip.outlineIndex
        : -1;
    // Outline fraction in the older ~70% usually sits above the loaded Nov-style window.
    const early =
      order < 0 || (total > 1 && order / Math.max(1, total - 1) <= 0.72);

    const growThen = async () => {
      if (!silent && typeof opts.onProgress !== 'function') {
        toast(labels().jumping || labels().loading || '正在加载更早对话…');
      }
      // Pass outline order so grow keeps paging while the mounted window is still newer
      // than the target (v_list scrollHeight often stays flat).
      const grown = await doubaoGrowHistoryUntil(sc, tryHit, {
        gen,
        targetOrder: order,
        // Early targets (e.g. 21 of 663) need patience past newer windows like 25.
        stallLimit: order >= 0 && order <= 40 ? 8 : 5,
        onProgress: opts.onProgress,
      });
      if (gen != null && gen !== jumpGen) return false;
      if (await settle(grown.hit)) return true;
      return null;
    };

    if (early) {
      const grownOk = await growThen();
      if (grownOk === false) return false;
      if (grownOk === true) return true;
    }

    // Light unpin only when we actually need to move (avoid entry-time jitter).
    try {
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true, cancelable: true }));
    } catch {
      /* ignore */
    }

    const view = Math.max(240, sc.clientHeight || 600);
    const step = view * 0.85;
    // Re-read after possible grow — scrollHeight expands as older pages mount.
    let range = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
    if (range <= 0) {
      if (!early) {
        const grownOk = await growThen();
        if (grownOk === false) return false;
        if (grownOk === true) return true;
        range = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
      }
      hit = tryHit();
      return settle(hit);
    }

    // Older turns near top — jump near the outline fraction once.
    let estimate = range * 0.5;
    if (order >= 0 && total > 1) {
      estimate = (range * order) / Math.max(1, total - 1);
    }
    try {
      if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: estimate, behavior: 'auto' });
      else sc.scrollTop = estimate;
    } catch {
      sc.scrollTop = estimate;
    }
    await waitDomQuiet(sc, 180);
    if (gen != null && gen !== jumpGen) return false;
    hit = tryHit();
    if (await settle(hit)) return true;

    // Short one-way scan around the estimate (up to ~8 steps each side) — no 12s ping-pong.
    const dirs = order >= total / 2 ? [-1, 1] : [1, -1];
    for (const dir of dirs) {
      for (let n = 1; n <= 8; n++) {
        if (gen != null && gen !== jumpGen) return false;
        const next = Math.max(0, Math.min(range, estimate + dir * n * step));
        try {
          if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: next, behavior: 'auto' });
          else sc.scrollTop = next;
        } catch {
          sc.scrollTop = next;
        }
        await sleep(90);
        hit = tryHit();
        if (await settle(hit)) return true;
        if ((dir < 0 && next <= 0) || (dir > 0 && next >= range)) break;
      }
    }

    // Estimate miss on a late-looking turn that was still outside the loaded window.
    if (!early) {
      const grownOk = await growThen();
      if (grownOk === false) return false;
      if (grownOk === true) return true;
      range = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
      if (range > 0 && order >= 0 && total > 1) {
        estimate = (range * order) / Math.max(1, total - 1);
        try {
          if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: estimate, behavior: 'auto' });
          else sc.scrollTop = estimate;
        } catch {
          sc.scrollTop = estimate;
        }
        await waitDomQuiet(sc, 180);
        hit = tryHit();
        if (await settle(hit)) return true;
      }
    }

    hit = tryHit();
    return settle(hit);
  }

  /**
   * Remount a virtualized /session turn the way Perplexity TOC does:
   * wheel once (disables stick-to-bottom), then scroll until the entry mounts.
   */
  async function perplexityRevealRound(question) {
    const q = normBlob(question);
    if (q.length < 4) return false;

    const findEntry = () => {
      const entries = Array.from(
        document.querySelectorAll('main [data-workflow-entry], [data-workflow-entry]'),
      );
      let best = null;
      let bestScore = 0;
      for (const e of entries) {
        const bubble =
          e.querySelector?.(
            '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"]',
          ) || e;
        const t = perplexityCleanQuery(bubble?.innerText || bubble?.textContent || '');
        if (t.length < 2) continue;
        let score = 0;
        if (normBlob(t) === q) score = 100;
        else if (questionMatches(t, question)) score = 70;
        else if (normBlob(t).includes(q.slice(0, Math.min(32, q.length)))) score = 50;
        if (score > bestScore) {
          bestScore = score;
          best = e;
        }
      }
      return bestScore >= 50 ? best : null;
    };

    const sc = perplexityThreadScroller();
    try {
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true, cancelable: true }));
    } catch {
      /* ignore */
    }

    let el = findEntry();
    if (el) {
      try {
        el.scrollIntoView({ block: 'start', behavior: 'instant' });
      } catch {
        try {
          el.scrollIntoView(true);
        } catch {
          /* ignore */
        }
      }
      await frames(3);
      return true;
    }

    // Not mounted — step the scroller so the virtual list loads older/newer turns.
    const until = Date.now() + 8000;
    while (Date.now() < until) {
      el = findEntry();
      if (el) {
        try {
          el.scrollIntoView({ block: 'start', behavior: 'instant' });
        } catch {
          /* ignore */
        }
        await frames(3);
        return true;
      }
      try {
        const step = Math.max(200, (sc.clientHeight || 600) * 0.75);
        // Prefer scrolling up first — older turns load from the top on /session/.
        sc.scrollTop = Math.max(0, (sc.scrollTop || 0) - step);
      } catch {
        break;
      }
      await new Promise((r) => setTimeout(r, 120));
    }

    // Fallback: click any chip/button that carries the question text.
    const needle = q.slice(0, Math.min(40, q.length));
    const nodes = Array.from(
      document.querySelectorAll(
        'button, [role="button"], [role="tab"], [role="option"], a, [data-testid], div[class*="round"], div[class*="turn"]',
      ),
    );
    let best = null;
    let bestScore = 0;
    for (const node of nodes) {
      if (!node || node.closest?.('.lookon-saved-host, #lookon-pplx-hint')) continue;
      const t = normBlob(node.innerText || node.textContent || node.getAttribute?.('aria-label') || '');
      if (t.length < 4 || t.length > 400) continue;
      let score = 0;
      if (t === q) score = 100;
      else if (t.includes(needle)) score = 60 + Math.min(20, needle.length / 2);
      else if (needle.length >= 12 && q.includes(t.slice(0, 24))) score = 40;
      if (score > bestScore) {
        bestScore = score;
        best = node;
      }
    }
    if (!best || bestScore < 40) return false;
    try {
      best.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      if (typeof best.click === 'function') best.click();
      return true;
    } catch {
      return false;
    }
  }

  function highlight(nodeOrCandidate) {
    if (nodeOrCandidate && nodeOrCandidate.node) {
      jumpToCandidate(nodeOrCandidate, { silent: true });
      return;
    }
    if (!nodeOrCandidate) return;
    jumpToCandidate({ node: nodeOrCandidate, text: '', messageId: null }, { silent: true });
  }

  function runtimeSend(payload) {
    return new Promise((resolve, reject) => {
      try {
        // Extension reload invalidates this page world — refresh, don't ask for site access.
        if (!chrome?.runtime?.id) {
          reject(Error('stale'));
          return;
        }
        chrome.runtime.sendMessage(payload, (res) => {
          const err = chrome.runtime.lastError;
          if (err) {
            reject(
              Error(/context invalidated|receiving end|extension context/i.test(err.message || '') ? 'stale' : 'failed'),
            );
            return;
          }
          resolve(res);
        });
      } catch (e) {
        reject(Error(/context invalidated|extension context/i.test(e?.message || '') ? 'stale' : 'failed'));
      }
    });
  }

  /** Plain JSON only — never ship DOM nodes (DataCloneError kills save silently). */
  function wireRecord(adapter, c) {
    const live = resolveLiveCandidate(c) || c;
    const source =
      live && String(live.text || '').trim()
        ? live
        : c && String(c.text || '').trim()
          ? c
          : live || c;
    if (!source || !String(source.text || '').trim()) throw Error('empty');
    const raw = adapter.record(source);
    return {
      platform: raw.platform || null,
      url: raw.url || location.href,
      title: raw.title || document.title || '',
      conversationId: raw.conversationId || null,
      messageId: raw.messageId || null,
      role: raw.role === 'user' ? 'user' : 'assistant',
      answer: String(raw.answer || source.text || '').trim(),
      question: raw.question || source.question || null,
      locator: {
        before: raw.locator?.before || null,
        after: raw.locator?.after || null,
        order: Number.isInteger(raw.locator?.order)
          ? raw.locator.order
          : Number.isInteger(source.order)
            ? source.order
            : null,
      },
      completeness: raw.completeness || 'possibly-incomplete',
      attachments: raw.attachments ? { detected: !!raw.attachments.detected } : null,
      dims: raw.dims
        ? {
            chars: raw.dims.chars ?? null,
            turn: raw.dims.turn ?? null,
            hasCode: !!raw.dims.hasCode,
            hasTable: !!raw.dims.hasTable,
          }
        : null,
    };
  }

  async function saveCandidate(c) {
    if (!c) throw Error('structure');
    const adapter = adapterFor();
    if (!adapter) throw Error('unsupported');
    const record = wireRecord(adapter, c);
    // Keep the wire small: page only needs ack + id.
    const out = await runtimeSend({ type: 'saved:save', record });
    if (!out?.ok) throw Error(out?.error || 'failed');
    return out;
  }

  function fill(template, vars) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));
  }

  function chip(text, cls) {
    const el = document.createElement('span');
    el.className = 'chip' + (cls ? ` ${cls}` : '');
    el.textContent = text;
    return el;
  }

  const TIMELINE_CAP = 50;

  function copyFallback(text) {
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.append(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) resolve();
        else reject(Error('failed'));
      } catch {
        reject(Error('failed'));
      }
    });
  }

  function copyText(text) {
    const body = String(text || '').trim();
    if (!body) return Promise.reject(Error('empty'));
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(body).catch(() => copyFallback(body));
    }
    return copyFallback(body);
  }

  function extractCopyPayload(c) {
    const q = String(c.question || '').trim();
    const a = String(c.text || '').trim();
    if (c.dims?.hasCode && c.node?.querySelector) {
      const pre = c.node.querySelector('pre');
      const code = pre ? String(pre.innerText || pre.textContent || '').trim() : '';
      if (code) return code;
    }
    return [q, a].filter(Boolean).join('\n\n');
  }

  function showPicker(candidates, title, opts = {}) {
    const box = ensureUi();
    if (!box) return;
    const L = labels();
    const { panel } = box;
    panel.hidden = false;
    panel.replaceChildren();
    const head = document.createElement('div');
    head.className = 'panel-head';
    const h = document.createElement('h2');
    h.textContent = title;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.textContent = L.close || 'Close';
    close.onclick = () => {
      panel.hidden = true;
    };
    head.append(h, close);
    panel.append(head);

    const meta = document.createElement('p');
    meta.className = 'panel-meta';
    panel.append(meta);

    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'panel-search';
    search.placeholder = L.searchJump || L.search || 'Search';
    search.setAttribute('aria-label', L.searchJump || L.search || 'Search');
    panel.append(search);

    const list = document.createElement('div');
    list.className = 'panel-list';
    panel.append(list);

    const baseRows = () => candidates.slice(0, TIMELINE_CAP);

    const paintMeta = (shown, total) => {
      const bits = [fill(L.timelineCount || '{n}', { n: total })];
      if (candidates.length > TIMELINE_CAP) {
        bits.push(fill(L.timelineTruncated || '{n}', { n: TIMELINE_CAP }));
      }
      if (shown !== total) bits.push(`${shown}/${total}`);
      meta.textContent = bits.join(' · ');
    };

    const paintRows = (rows) => {
      list.replaceChildren();
      paintMeta(rows.length, baseRows().length);
      rows.forEach((c, idx) => {
        const row = document.createElement('div');
        row.className = 'pick';
        const chips = document.createElement('div');
        chips.className = 'pick-chips';
        const turn = c.dims?.turn ?? (Number.isInteger(c.order) ? c.order + 1 : null);
        if (turn != null) chips.append(chip(fill(L.turn, { n: turn })));
        const q = document.createElement('span');
        q.className = 'pick-q';
        const qText = (c.question || L.unknownQuestion || '').slice(0, 100);
        q.textContent = qText;
        const a = document.createElement('span');
        a.className = 'pick-a';
        const aText = String(c.text || '')
          .replace(/\s+/g, ' ')
          .trim();
        // Don't repeat the question as the answer preview.
        a.textContent =
          !aText || aText === String(c.question || '').replace(/\s+/g, ' ').trim()
            ? c.pending
              ? '…'
              : ''
            : aText.slice(0, 160);
        const acts = document.createElement('div');
        acts.className = 'pick-acts';

        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'primary';
        jumpBtn.textContent = L.jumpHere || 'Jump';
        const selectThis = () => {
          panel.querySelectorAll('.pick.is-on').forEach((el) => el.classList.remove('is-on'));
          row.classList.add('is-on');
          activateRailIndex(idx, { jump: true });
        };
        jumpBtn.onclick = (e) => {
          e.preventDefault();
          e.stopPropagation();
          selectThis();
        };
        row.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          selectThis();
        });

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.textContent = L.bookmark || L.save || 'Save';
        saveBtn.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          jumpGen += 1; // cancel in-flight jump toasts
          saveBtn.disabled = true;
          try {
            const out = await saveCandidate(c);
            toast(L[out.duplicate ? 'duplicate' : 'success'] || 'Saved');
            jumpToCandidate(c, { silent: true });
          } catch (err) {
            toast(L[err.message] || L.failed || 'Failed');
          } finally {
            saveBtn.disabled = false;
          }
        };

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.textContent = L.copy || 'Copy';
        copyBtn.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          jumpGen += 1; // cancel in-flight jump toasts
          copyBtn.disabled = true;
          try {
            await copyText(extractCopyPayload(c));
            toast(L.copied || 'Copied');
          } catch {
            toast(L.copyFailed || L.failed || 'Failed');
          } finally {
            copyBtn.disabled = false;
          }
        };

        const askBtn = document.createElement('button');
        askBtn.type = 'button';
        askBtn.textContent = L.askQuote || '提问';
        askBtn.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          jumpGen += 1;
          askBtn.disabled = true;
          try {
            const out = await quoteTurnToAi(c, '');
            toast(
              out.panelOpened === false
                ? L.askQuoteNeedPanel || '请点过目图标打开侧栏'
                : L.askQuoteDraft || '已引用到侧栏输入框',
            );
          } catch (err) {
            toast(L[err.message] || L.failed || 'Failed');
          } finally {
            askBtn.disabled = false;
          }
        };

        // Face actions: jump / bookmark / copy / quote-ask.
        acts.append(jumpBtn, saveBtn, copyBtn, askBtn);
        row.append(chips, q, a, acts);
        list.append(row);
      });
    };

    const filtered = (q) => {
      const rows = baseRows();
      const needle = String(q || '')
        .trim()
        .toLowerCase();
      if (!needle) return rows;
      return rows.filter((c) => {
        const blob = `${c.question || ''} ${c.text || ''}`.toLowerCase();
        return blob.includes(needle);
      });
    };

    const jumpFirstMatch = () => {
      const rows = filtered(search.value);
      paintRows(rows);
      if (!rows[0]) {
        toast(L.missing || 'No match');
        return;
      }
      panel.querySelectorAll('.pick.is-on').forEach((el) => el.classList.remove('is-on'));
      const first = list.querySelector('.pick');
      if (first) first.classList.add('is-on');
      const idx = railRows.indexOf(rows[0]);
      activateRailIndex(idx >= 0 ? idx : 0, { jump: true });
    };

    // Filter while typing; jump only on Enter (auto-jump races with manual 跳到此处).
    search.addEventListener('input', () => {
      paintRows(filtered(search.value));
    });
    search.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      jumpFirstMatch();
    });
    paintRows(baseRows());
    if (Number.isInteger(opts.selectIndex) && opts.selectIndex >= 0) {
      const on = list.children[opts.selectIndex];
      if (on) on.classList.add('is-on');
    }
    if (opts.focusSearch !== false) {
      try {
        search.focus();
      } catch {
        /* ignore */
      }
    }
  }

  let openGen = 0;
  function openTimeline(opts = {}) {
    const live = adapterFor();
    if (!live) {
      if (!opts.silent) toast(labels().unsupported || labels().failed || 'Failed');
      return Promise.resolve(false);
    }
    const gen = ++openGen;
    const force = !!opts.force;
    // Silent auto-open only paints the rail — avoid covering the chat with the panel.
    if (!opts.silent) setLoading(true, labels().loading || '…');
    // First paint from live DOM so the green rail appears before outline API finishes.
    if (force || opts.silent || !railRows.length) {
      try {
        paintRailFromLiveDom(live, { silent: true, force });
      } catch {
        /* ignore */
      }
    }
    return sweepCandidates(live)
      .then((list) => {
        if (gen !== openGen) return false;
        if (!list.length) throw Error('missing');
        // Pin AI目录 to outline chronology (Doubao was showing 第4轮 between 第1/第2).
        const chronological = sortTimeline(list, false);
        const rows = chronological.map((c, i) => {
          const outlineIndex = Number.isFinite(c.outlineIndex) ? c.outlineIndex : i;
          return {
            ...c,
            order: i,
            outlineIndex,
            total: chronological.length,
            scrollHint: undefined,
            dims: { ...(c.dims || {}), turn: outlineIndex + 1 },
          };
        });
        if (railIdentityShift(railRows, rows)) forceRailSessionReset('open-identity');
        timelineAccum = rows.map((c) => ({ ...c, key: c.key || candidateKey(c) }));
        // Silent boot paints rail dots only — catalog preview opens on rail hover/focus.
        // Prefer the turn the user is reading when the catalog is open (avoid jump-to-last).
        paintRail(rows, preferredRailActiveIndex(rows.length), { silent: !!opts.silent });
        if (live.id === 'perplexity') {
          paintPerplexityOutlineHint({
            live: live.candidates?.()?.length || 0,
            outline: rows.filter((r) => Number.isInteger(r.outlineIndex)).length || rows.length,
            rail: rows.length,
            source: 'rail',
            status: 0,
          });
        }
        if (opts.panel || opts.focusSearch || opts.askMode) {
          const L = labels();
          showPicker(
            rows,
            opts.askMode
              ? L.askQuote || '提问'
              : L.pickAnswer || L.saveLatest || 'Answers',
            {
              focusSearch: opts.focusSearch === true,
              selectIndex: rows.length - 1,
              askMode: !!opts.askMode,
            },
          );
        }
        return true;
      })
      .catch((e) => {
        if (gen !== openGen) return false;
        if (opts.silent) return false;
        const key = e && e.message;
        toast((key && labels()[key]) || `${labels().failed || 'Failed'}${key ? ` (${key})` : ''}`);
        return false;
      })
      .finally(() => {
        if (gen === openGen) setLoading(false);
      });
  }

  const LOOKON_FAB_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="40" height="40" aria-hidden="true">' +
    '<defs><linearGradient id="lookonFabLg" x1="28" y1="6" x2="100" y2="122" gradientUnits="userSpaceOnUse">' +
    '<stop stop-color="#22c55e"/><stop offset="1" stop-color="#15803d"/></linearGradient></defs>' +
    '<circle cx="64" cy="64" r="64" fill="url(#lookonFabLg)"/>' +
    '<circle cx="46" cy="38" r="26" fill="#fff" opacity=".14"/>' +
    '<rect x="34" y="14" width="60" height="100" rx="30" ry="30" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<ellipse cx="64" cy="64" rx="22" ry="15" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>' +
    '<circle cx="64" cy="64" r="8.5" fill="#fff"/>' +
    '</svg>';

  const FAB_SHORTCUTS_KEY = 'lookon_fab_shortcuts';
  const FAB_DEFAULT_IDS = ['ask', 'summarize', 'translate', 'shot', 'timeline'];
  let fabShortcutIds = FAB_DEFAULT_IDS.slice();
  let fabShortcutLabels = {};
  /** @type {{ id: string, visible: boolean, label?: string }[]} */
  let catalogActsDefault = [
    { id: 'bookmark', visible: true },
    { id: 'copy', visible: true },
    { id: 'summarize', visible: true },
    { id: 'translate', visible: true },
    { id: 'shot', visible: true },
    { id: 'ask', visible: true },
  ];
  /** @type {Record<string, { id: string, visible: boolean, label?: string }[]>} */
  let catalogActsByAgent = {};

  function isCatalogTplIdLocal(id) {
    return /^tpl:[^\s:]+$/.test(String(id || ''));
  }

  function normalizeCatalogActsLocal(raw) {
    const known = new Set(['bookmark', 'copy', 'summarize', 'translate', 'shot', 'ask']);
    const list = Array.isArray(raw) ? raw : null;
    if (!list) {
      return [
        { id: 'bookmark', visible: true },
        { id: 'copy', visible: true },
        { id: 'summarize', visible: true },
        { id: 'translate', visible: true },
        { id: 'shot', visible: true },
        { id: 'ask', visible: true },
      ];
    }
    const out = [];
    const seen = new Set();
    let tplN = 0;
    for (const item of list) {
      const id = String((item && item.id) || '').trim();
      if (!id || seen.has(id)) continue;
      const tpl = isCatalogTplIdLocal(id);
      if (!known.has(id) && !tpl) continue;
      if (tpl) {
        if (tplN >= 16) continue;
        tplN += 1;
      }
      seen.add(id);
      const row = { id, visible: !(item && item.visible === false) };
      const label = String((item && item.label) || '')
        .trim()
        .slice(0, tpl ? 24 : 12);
      if (label) row.label = label;
      out.push(row);
    }
    for (const id of known) {
      if (seen.has(id)) continue;
      out.push({ id, visible: false });
    }
    return out;
  }

  let catalogStyle = {
    bar: { fontSize: 12.5, lineHeight: 1.4, pad: 10, indent: 0, display: 'normal' },
    page: { fontSize: 12.5, lineHeight: 1.4, pad: 10, indent: 0, display: 'normal' },
    railMark: 'dot',
    railPos: 'mid',
  };

  function normalizeCatalogStyleSurfaceLocal(raw) {
    const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const clamp = (n, lo, hi, d) => {
      const x = Number(n);
      if (!Number.isFinite(x)) return d;
      return Math.min(hi, Math.max(lo, x));
    };
    const display = String(o.display || 'normal');
    return {
      fontSize: clamp(o.fontSize, 10, 22, 12.5),
      lineHeight: clamp(o.lineHeight, 1.1, 2.2, 1.4),
      pad: clamp(o.pad, 4, 28, 10),
      indent: clamp(o.indent, 0, 40, 0),
      display: display === 'compact' || display === 'detail' ? display : 'normal',
    };
  }

  function normalizeCatalogRailPosLocal(raw) {
    const s = String(raw || '');
    if (s === 'top' || s === 'bottom') return s;
    return 'mid';
  }

  function normalizeCatalogStyleLocal(raw) {
    const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const railMark = o.railMark === 'bar' ? 'bar' : 'dot';
    const railPos = normalizeCatalogRailPosLocal(o.railPos);
    if (!(o.bar || o.page)) {
      const flat = normalizeCatalogStyleSurfaceLocal(o);
      return { bar: { ...flat }, page: { ...flat }, railMark, railPos };
    }
    return {
      bar: normalizeCatalogStyleSurfaceLocal(o.bar),
      page: normalizeCatalogStyleSurfaceLocal(o.page),
      railMark,
      railPos,
    };
  }

  function applyCatalogStyle() {
    const host = ui && ui.host;
    if (!host) return;
    const bar = catalogStyle.bar;
    const page = catalogStyle.page;
    host.style.setProperty('--cat-fs', `${page.fontSize}px`);
    host.style.setProperty('--cat-lh', String(page.lineHeight));
    host.style.setProperty('--cat-pad', `${page.pad}px`);
    host.style.setProperty('--cat-indent', `${page.indent}px`);
    host.style.setProperty('--cat-bar-fs', `${bar.fontSize}px`);
    host.style.setProperty('--cat-bar-lh', String(bar.lineHeight));
    host.style.setProperty('--cat-bar-pad', `${bar.pad}px`);
    host.style.setProperty('--cat-bar-indent', `${bar.indent}px`);
    host.dataset.catDisplay = page.display;
    host.dataset.catBarDisplay = bar.display;
    host.dataset.railPos = catalogStyle.railPos === 'top' || catalogStyle.railPos === 'bottom'
      ? catalogStyle.railPos
      : 'mid';
    const mark = catalogStyle.railMark === 'bar' ? 'bar' : 'dot';
    host.dataset.railMark = mark;
    const rail = ui && ui.rail;
    if (rail) {
      rail.classList.toggle('is-mark-bar', mark === 'bar');
      rail.classList.toggle('is-mark-dot', mark !== 'bar');
    }
  }

  function catalogActsForCurrentAgent() {
    const agentId = String(adapterFor()?.id || '').trim();
    if (agentId && catalogActsByAgent[agentId]) return catalogActsByAgent[agentId];
    return catalogActsDefault;
  }

  function isFabTplId(id) {
    return /^tpl:[^\s:]+$/.test(String(id || ''));
  }

  function normalizeAgentFabIds(raw) {
    const builtins = new Set([
      'ask',
      'summarize',
      'translate',
      'shot',
      'open',
      'timeline',
      'prompts',
      'import_tpl',
    ]);
    fabShortcutLabels = {};
    if (!Array.isArray(raw)) return FAB_DEFAULT_IDS.slice();
    const out = [];
    const seen = new Set();
    let tplN = 0;
    for (const item of raw) {
      const id = String((item && item.id) || '').trim();
      if (!id || seen.has(id)) continue;
      if (item && item.visible === false) continue;
      if (isFabTplId(id)) {
        if (tplN >= 16) continue;
        tplN += 1;
        seen.add(id);
        out.push(id);
        if (item.label) fabShortcutLabels[id] = String(item.label).slice(0, 24);
        continue;
      }
      if (!builtins.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out.length ? out : FAB_DEFAULT_IDS.slice();
  }

  function fabActLabel(act, L) {
    if (isFabTplId(act)) return fabShortcutLabels[act] || act.slice(4);
    if (act === 'ask') return L.askQuote || L.cmdAsk || 'Ask';
    if (act === 'summarize') return L.cmdSummarize || 'Summarize';
    if (act === 'translate') return L.cmdTranslate || 'Translate';
    if (act === 'shot') return L.cmdScreenshot || 'Screenshot';
    if (act === 'open') return L.openPanel || 'Open side panel';
    if (act === 'timeline') return L.saveLatest || L.pickAnswer || 'Timeline';
    if (act === 'prompts') return L.prompts || 'Prompts';
    if (act === 'import_tpl') return L.importTpl || '导入模板';
    if (act === 'configure') return '+';
    return act;
  }

  function hideFabFloatAsk(fabMenu) {
    const box = fabMenu && fabMenu.parentElement && fabMenu.parentElement.querySelector('.fab-float-ask');
    if (box) box.classList.remove('is-on');
  }

  function showFabFloatAsk(fabMenu) {
    if (!fabMenu) return;
    const wrap = fabMenu.parentElement;
    if (!wrap) return;
    const L = labels();
    let box = wrap.querySelector('.fab-float-ask');
    if (!box) {
      box = document.createElement('div');
      box.className = 'fab-float-ask';
      box.innerHTML =
        '<div class="fab-float-quote"></div>' +
        '<div class="fab-float-row">' +
        '<input class="fab-float-input" type="text" maxlength="500" autocomplete="off" />' +
        '<button type="button" class="fab-float-send"></button>' +
        '</div>';
      wrap.append(box);
      const input = box.querySelector('.fab-float-input');
      const send = box.querySelector('.fab-float-send');
      const submit = () => {
        const prompt = String((input && input.value) || '').trim();
        if (!prompt) {
          input?.focus();
          return;
        }
        const title = String(document.title || '').trim();
        box.classList.remove('is-on');
        runtimeFab('ask_submit', { prompt, label: prompt, quoteTitle: title });
      };
      send?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        submit();
      });
      input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          box.classList.remove('is-on');
        }
      });
      box.addEventListener('click', (e) => e.stopPropagation());
    }
    const quote = box.querySelector('.fab-float-quote');
    const input = box.querySelector('.fab-float-input');
    const send = box.querySelector('.fab-float-send');
    const title = String(document.title || '').trim() || location.hostname || '';
    if (quote) {
      quote.textContent = title.length > 72 ? `${title.slice(0, 72)}…` : title;
      quote.title = title;
    }
    if (send) send.textContent = L.askQuoteSend || 'Send';
    if (input) {
      input.placeholder = L.askQuotePh || 'Quote this turn and ask Lookon…';
      input.value = '';
    }
    fabMenu.classList.remove('is-on');
    box.classList.add('is-on');
    try {
      input?.focus();
    } catch {
      /* ignore */
    }
  }

  function runtimeFab(action, extra) {
    return new Promise((resolve) => {
      try {
        if (!chrome?.runtime?.id) {
          resolve({ ok: false });
          return;
        }
        chrome.runtime.sendMessage(
          { type: 'page_fab_action', payload: { action, ...(extra || {}) } },
          (res) => resolve(res || { ok: false }),
        );
      } catch {
        resolve({ ok: false });
      }
    });
  }

  /** Prefer the draggable page-fab on Doubao/DeepSeek/Yuanbao — hide this duplicate ball. */
  function preferDraggablePageFab() {
    try {
      return /^chat\.deepseek\.com$|^(www\.)?doubao\.com$|^yuanbao\.tencent\.com$/.test(
        location.hostname,
      );
    } catch {
      return false;
    }
  }

  const SAVED_FAB_DENY_KEY = 'lookon_saved_fab_deny';
  const FAB_HIDE_ICONS = {
    hide_global:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" overflow="visible"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>',
    hide_page:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" overflow="visible"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>',
    hide_session:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" overflow="visible"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>',
  };

  function fabHideTip(key) {
    const packs = {
      zh: {
        hideGlobal: '全局隐藏（彻底关闭）',
        hidePage: '本网页隐藏（记住此页）',
        hideSession: '本次隐藏（临时）',
      },
      'zh-TW': {
        hideGlobal: '全域隱藏（徹底關閉）',
        hidePage: '本網頁隱藏（記住此頁）',
        hideSession: '本次隱藏（臨時）',
      },
      en: {
        hideGlobal: 'Hide everywhere (turn off)',
        hidePage: 'Hide on this page',
        hideSession: 'Hide for this visit',
      },
    };
    const base = String(lang || '').split(/[-_]/)[0];
    const pack = packs[lang] || packs[base] || packs.en;
    return pack[key] || key;
  }

  function savedFabPageKey() {
    try {
      const u = new URL(location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      u.hash = '';
      u.search = '';
      let path = u.pathname || '/';
      if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
      u.pathname = path;
      return u.toString();
    } catch {
      return '';
    }
  }

  function isSavedFabPageDenied(denyList) {
    const key = savedFabPageKey();
    if (!key || !Array.isArray(denyList)) return false;
    return denyList.includes(key);
  }

  function hideSavedFabGlobal() {
    tearDown();
    try {
      chrome.storage.local.set({ lookon_saved_enabled: false });
    } catch {
      /* ignore */
    }
  }

  function hideSavedFabPage() {
    const key = savedFabPageKey();
    tearDown();
    if (!key) return;
    try {
      chrome.storage.local.get(SAVED_FAB_DENY_KEY, (data) => {
        let list = Array.isArray(data && data[SAVED_FAB_DENY_KEY])
          ? data[SAVED_FAB_DENY_KEY].slice()
          : [];
        if (!list.includes(key)) list.push(key);
        if (list.length > 100) list = list.slice(list.length - 100);
        chrome.storage.local.set({ [SAVED_FAB_DENY_KEY]: list });
      });
    } catch {
      /* ignore */
    }
  }

  function hideSavedFabSession() {
    globalThis.__lookonSavedFabSessionHide = true;
    tearDown();
  }

  /** Gemini + Voyager both pin bottom-right floats; keep Lookon's saved FAB (timeline). */
  function isGeminiPage() {
    try {
      return location.hostname === 'gemini.google.com';
    } catch {
      return false;
    }
  }

  const FAB_POS_KEY = 'lookon_fab_pos';
  const FAB_EDGE = 2;
  const FAB_SIZE = 40;
  const FAB_Z = '2147483647';
  /** @type {{ edge: 'left'|'right', top: number|null }} */
  let fabPos = { edge: 'right', top: null };
  /**
   * page-fab-style drag: setPointerCapture + permanent listeners on fab.
   * @type {null|{ id: number, startX: number, startY: number, offX: number, offY: number, moved: boolean }}
   */
  let fabDragState = null;
  let fabDragWired = false;
  /** @type {null|HTMLElement} element that currently owns pointer listeners */
  let fabDragWiredEl = null;
  /** @type {null|(() => void)} */
  let fabDragUnwire = null;

  function clampFabTop(t) {
    const max = Math.max(FAB_EDGE, window.innerHeight - FAB_SIZE - FAB_EDGE);
    return Math.min(max, Math.max(FAB_EDGE, Number(t) || FAB_EDGE));
  }

  function defaultFabTop() {
    // Stay above Voyager's bottom-right prompt ball (~18px) without fighting it in DOM order.
    const clearance = isGeminiPage() ? 148 : 88;
    return Math.max(FAB_EDGE, window.innerHeight - FAB_SIZE - clearance);
  }

  /** Raise z-index only — never appendChild (that jumped the ball / broke drag). */
  function promoteSavedHostLayer() {
    const host = ui?.host;
    if (!host?.isConnected) return;
    try {
      host.style.zIndex = FAB_Z;
      if (ui?.fabWrap) ui.fabWrap.style.zIndex = FAB_Z;
    } catch {
      /* ignore */
    }
  }

  function stopFabLayerWatch() {
    /* retained no-op for tearDown compatibility */
  }

  function applySavedFabPos() {
    const wrap = ui?.fabWrap;
    if (!wrap || wrap.hidden) return;
    const top = fabPos.top == null ? defaultFabTop() : clampFabTop(fabPos.top);
    fabPos.top = top;
    const left =
      fabPos.edge === 'left' ? FAB_EDGE : Math.max(FAB_EDGE, window.innerWidth - FAB_SIZE - FAB_EDGE);
    wrap.style.position = 'fixed';
    wrap.style.top = `${top}px`;
    wrap.style.left = `${left}px`;
    wrap.style.right = 'auto';
    wrap.style.bottom = 'auto';
    wrap.style.zIndex = FAB_Z;
    wrap.classList.toggle('is-left', fabPos.edge === 'left');
    wrap.classList.remove('is-near-edge');
    hideFabEdgeGuide();
    promoteSavedHostLayer();
  }

  function hideFabEdgeGuide() {
    const guide = ui?.edgeGuide;
    if (!guide) return;
    guide.classList.remove('is-on', 'is-left', 'is-right');
    ['--edge-op', '--edge-h', '--edge-w', '--edge-blur'].forEach((k) =>
      guide.style.removeProperty(k),
    );
    const fab = ui?.fab;
    if (fab) {
      fab.classList.remove('is-attract');
      fab.style.removeProperty('--attract-x');
      fab.style.removeProperty('--attract-s');
      fab.style.removeProperty('--attract-g');
    }
  }

  /** Smoothstep — gentle start, firm finish (Apple proximity / Material emphasize). */
  function edgeProximity(t) {
    const x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
  }

  /** Drag-only: soft edge bloom; attract only when not actively dragging. */
  function paintFabEdgeGuide(left, top) {
    const guide = ui?.edgeGuide;
    const fab = ui?.fab;
    if (!guide) return;
    const zone = 72;
    const nearLeft = left <= zone;
    const nearRight = left >= window.innerWidth - FAB_SIZE - zone;
    if (!nearLeft && !nearRight) {
      hideFabEdgeGuide();
      return;
    }
    const dist = nearLeft ? left : Math.max(0, window.innerWidth - FAB_SIZE - left);
    const strength = edgeProximity(1 - dist / zone);
    const guideH = 44 + 28 * strength;
    const guideW = 16 + 14 * strength;
    const y = Math.max(0, Math.min(window.innerHeight - guideH, top + (FAB_SIZE - guideH) / 2));
    guide.style.top = `${y}px`;
    guide.style.setProperty('--edge-op', String(0.12 + 0.78 * strength));
    guide.style.setProperty('--edge-h', `${guideH}px`);
    guide.style.setProperty('--edge-w', `${guideW}px`);
    // Closer → tighter specular (less blur), farther → softer ambient.
    guide.style.setProperty('--edge-blur', `${8.5 - 4.5 * strength}px`);
    guide.classList.toggle('is-left', nearLeft);
    guide.classList.toggle('is-right', !nearLeft && nearRight);
    guide.classList.add('is-on');
    // Keep ball under the cursor while dragging — attract transform felt "stuck".
    if (fab && !fab.classList.contains('is-drag')) {
      const pull = 5 * strength;
      fab.classList.add('is-attract');
      fab.style.setProperty('--attract-x', `${nearLeft ? -pull : pull}px`);
      fab.style.setProperty('--attract-s', String(1 + 0.04 * strength));
      fab.style.setProperty('--attract-g', String(strength));
    } else if (fab) {
      fab.classList.remove('is-attract');
      fab.style.removeProperty('--attract-x');
      fab.style.removeProperty('--attract-s');
      fab.style.removeProperty('--attract-g');
    }
  }

  function saveSavedFabPos() {
    try {
      chrome.storage.local.set({
        [FAB_POS_KEY]: { edge: fabPos.edge, top: fabPos.top },
      });
    } catch {
      /* ignore */
    }
  }

  function loadSavedFabPos() {
    try {
      chrome.storage.local.get(FAB_POS_KEY, (data) => {
        const raw = data && data[FAB_POS_KEY];
        if (raw && (raw.edge === 'left' || raw.edge === 'right')) {
          fabPos.edge = raw.edge;
          fabPos.top = Number.isFinite(Number(raw.top)) ? Number(raw.top) : null;
        }
        applySavedFabPos();
      });
    } catch {
      applySavedFabPos();
    }
  }

  /**
   * Pointer Capture + unified drag state: capture on down, move/up/cancel on fab,
   * open side panel on clean pointerup. No document mouse listeners (avoids
   * mouse+pointer double-firing). Host stays pointer-events:none; only fab/menu hit.
   */
  function wireSavedFabDrag() {
    const fab = ui?.fab;
    const wrap = ui?.fabWrap;
    if (!fab || !wrap) return;
    // Same node already wired — keep listeners. Remounted fab must rebind.
    if (fabDragWired && fabDragWiredEl === fab) return;
    try {
      if (typeof fabDragUnwire === 'function') fabDragUnwire();
    } catch {
      /* ignore */
    }
    fabDragWired = true;
    fabDragWiredEl = fab;
    fabDragState = null;
    fab.style.touchAction = 'none';
    fab.style.cursor = 'grab';
    fab.style.userSelect = 'none';
    let openedAt = 0;
    let suppressClickUntil = 0;

    const openPanel = () => {
      const now = Date.now();
      if (now < suppressClickUntil) return;
      if (now - openedAt < 450) return;
      openedAt = now;
      ui?.fabMenu?.classList.remove('is-on');
      runtimeFab('open');
    };

    const onMove = (e) => {
      if (!fabDragState || fabDragState.pointerId !== e.pointerId) return;
      const dx = e.clientX - fabDragState.startX;
      const dy = e.clientY - fabDragState.startY;
      if (!fabDragState.moved && dx * dx + dy * dy < 25) return;
      fabDragState.moved = true;
      fab.classList.add('is-drag');
      ui?.fabMenu?.classList.remove('is-on');
      const left = Math.max(
        FAB_EDGE,
        Math.min(window.innerWidth - FAB_SIZE - FAB_EDGE, e.clientX - fabDragState.offX),
      );
      const top = clampFabTop(e.clientY - fabDragState.offY);
      wrap.style.left = `${left}px`;
      wrap.style.top = `${top}px`;
      wrap.style.right = 'auto';
      wrap.style.bottom = 'auto';
      const nearLeft = left <= 48;
      const nearRight = left >= window.innerWidth - FAB_SIZE - 48;
      if (nearLeft) wrap.classList.add('is-left');
      else if (nearRight) wrap.classList.remove('is-left');
      paintFabEdgeGuide(left, top);
    };

    const endDrag = (e) => {
      if (!fabDragState || (e && fabDragState.pointerId !== e.pointerId)) return;
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
      if (fabDragState.pointerId != null) {
        try {
          fab.releasePointerCapture(fabDragState.pointerId);
        } catch {
          /* already released */
        }
      }
      fab.classList.remove('is-drag');
      const wasDrag = fabDragState.moved;
      fabDragState = null;
      fab.style.cursor = 'grab';
      hideFabEdgeGuide();
      if (wasDrag) {
        // Block the synthetic click that follows a drag so the side panel stays closed.
        suppressClickUntil = Date.now() + 300;
        const r = wrap.getBoundingClientRect();
        const mid = r.left + r.width / 2;
        fabPos.edge = mid < window.innerWidth / 2 ? 'left' : 'right';
        fabPos.top = clampFabTop(r.top);
        applySavedFabPos();
        saveSavedFabPos();
        return;
      }
      // Long-press / SPA cancel must not open — only a clean pointerup tap does.
      if (e && e.type === 'pointercancel') return;
      openPanel();
    };

    const onDown = (e) => {
      if (e.button != null && e.button !== 0) return;
      if (preferDraggablePageFab()) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        fab.setPointerCapture(e.pointerId);
      } catch {
        /* some hosts lack capture — ignore */
      }
      promoteSavedHostLayer();
      const r = wrap.getBoundingClientRect();
      fabDragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        offX: e.clientX - r.left,
        offY: e.clientY - r.top,
        moved: false,
      };
      fab.style.cursor = 'grabbing';
      fab.classList.add('is-drag');
      ui?.fabMenu?.classList.remove('is-on');
      // Window capture keeps drag alive when attract/transform would lose element events.
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', endDrag, true);
      window.addEventListener('pointercancel', endDrag, true);
    };

    // Swallow post-drag click; tap open stays on pointerup (preventDefault on down can kill click).
    const onClick = (e) => {
      if (preferDraggablePageFab()) return;
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() < suppressClickUntil) return;
    };

    const onResize = () => applySavedFabPos();

    fab.addEventListener('pointerdown', onDown);
    fab.addEventListener('click', onClick);
    window.addEventListener('resize', onResize, { passive: true });

    fabDragUnwire = () => {
      fab.removeEventListener('pointerdown', onDown);
      fab.removeEventListener('click', onClick);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
      window.removeEventListener('resize', onResize);
      fabDragUnwire = null;
      fabDragWired = false;
      fabDragWiredEl = null;
      fabDragState = null;
    };

    loadSavedFabPos();
  }

  function paintFab() {
    const adapter = adapterFor();
    if (!active || !adapter) {
      tearDown();
      return;
    }
    const box = ensureUi();
    if (!box?.fab || !box.fabMenu) return;
    const L = labels();
    const { fab, fabMenu, fabWrap } = box;
    if (preferDraggablePageFab()) {
      fabWrap.hidden = true;
      return;
    }
    fabWrap.hidden = false;
    fab.innerHTML = LOOKON_FAB_SVG;
    fab.setAttribute('aria-label', L.askQuote || '过目');
    fab.title = '过目：悬停菜单 · 点击开侧栏 · 拖动可移';
    syncFabAppearance();
    applySavedFabPos();
    wireSavedFabDrag();

    fabMenu.replaceChildren();
    fabMenu.hidden = false;
    const mk = (label, onClick, opts = {}) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (opts.muted) b.className = 'is-muted';
      if (opts.cls) b.classList.add(opts.cls);
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick(b, e);
      });
      if (opts.catalog || label === 'AI目录') b.classList.add('is-catalog-command');
      fabMenu.append(b);
      return b;
    };

    const runAct = (act) => {
      fabMenu.classList.remove('is-on');
      const sub = fabMenu.querySelector('.fab-prompts');
      if (sub) sub.hidden = true;
      if (act === 'timeline') {
        hideFabFloatAsk(fabMenu);
        openTimeline({ focusSearch: true, panel: true });
        return;
      }
      if (act === 'ask') {
        showFabFloatAsk(fabMenu);
        return;
      }
      hideFabFloatAsk(fabMenu);
      if (isFabTplId(act)) {
        runtimeFab('prompt_by_id', {
          tplId: act.slice(4),
          label: fabShortcutLabels[act] || act.slice(4),
        });
        return;
      }
      if (act === 'import_tpl') runtimeFab('import_tpl');
      else if (act === 'summarize') runtimeFab('summarize');
      else if (act === 'translate') runtimeFab('translate');
      else if (act === 'shot') runtimeFab('screenshot');
      else if (act === 'open') runtimeFab('open');
      else if (act === 'configure') runtimeFab('configure');
    };

    // Configurable commands only — no hardcoded import / session manage block.
    const menuActs = fabShortcutIds.slice();

    menuActs.forEach((act) => {
      if (act === 'prompts') return;
      mk(fabActLabel(act, L), () => runAct(act), {
        catalog: act === 'timeline',
        cls: act === 'import_tpl' ? 'is-import' : undefined,
      });
    });

    if (menuActs.includes('prompts')) {
      const promptsBtn = mk(fabActLabel('prompts', L), async () => {
        let sub = fabMenu.querySelector('.fab-prompts');
        if (!sub) {
          sub = document.createElement('div');
          sub.className = 'fab-prompts';
          promptsBtn.insertAdjacentElement('afterend', sub);
        }
        if (!sub.hidden && sub.childElementCount) {
          sub.hidden = true;
          return;
        }
        const res = await runtimeFab('list_prompts');
        const prompts = (res && res.ok && Array.isArray(res.prompts) && res.prompts) || [];
        sub.replaceChildren();
        if (!prompts.length) {
          const empty = document.createElement('div');
          empty.className = 'fab-prompts-empty';
          empty.textContent = '暂无提示词';
          sub.append(empty);
        } else {
          prompts.forEach((p) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = p.label || '提示词';
            b.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              fabMenu.classList.remove('is-on');
              sub.hidden = true;
              runtimeFab('prompt', { prompt: p.prompt || '', label: p.label || '' });
            });
            sub.append(b);
          });
        }
        sub.hidden = false;
      });
    }

    const plusByLang = {
      zh: '自定义菜单',
      'zh-TW': '自訂選單',
      en: 'Customize menu',
      ja: 'メニューをカスタム',
      ko: '메뉴 사용자 지정',
      es: 'Personalizar menú',
      ru: 'Настроить меню',
    };
    const plusLabel = plusByLang[lang] || plusByLang[String(lang || '').split(/[-_]/)[0]] || plusByLang.en;
    const plusBtn = mk(plusLabel, () => runAct('configure'), { muted: true });
    plusBtn.classList.add('is-plus');
    plusBtn.setAttribute('aria-label', plusLabel);

    // Same three hide icons as page-fab (global / this page / this visit).
    const hideRow = document.createElement('div');
    hideRow.className = 'menu-hide';
    [
      ['hide_global', 'hideGlobal', hideSavedFabGlobal],
      ['hide_page', 'hidePage', hideSavedFabPage],
      ['hide_session', 'hideSession', hideSavedFabSession],
    ].forEach(([act, tipKey, onClick]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'is-icon';
      b.innerHTML = FAB_HIDE_ICONS[act] || '';
      const tip = fabHideTip(tipKey);
      b.setAttribute('aria-label', tip);
      b.setAttribute('data-tip', tip);
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fabMenu.classList.remove('is-on');
        onClick();
      });
      hideRow.append(b);
    });
    fabMenu.append(hideRow);
    Array.from(fabMenu.children).forEach((el, i) => {
      el.style.setProperty('--fab-i', String(i));
    });

    let hideTimer = 0;
    const showMenu = () => {
      if (fabDragState) return;
      if (fabWrap.querySelector('.fab-float-ask.is-on')) return;
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = 0;
      }
      fabMenu.classList.add('is-on');
    };
    const scheduleHide = () => {
      if (fabWrap.querySelector('.fab-float-ask.is-on')) return;
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        fabMenu.classList.remove('is-on');
        const sub = fabMenu.querySelector('.fab-prompts');
        if (sub) sub.hidden = true;
        hideTimer = 0;
      }, 220);
    };
    fabWrap.onmouseenter = showMenu;
    fabWrap.onmouseleave = scheduleHide;
    // Click-to-open is handled in wireSavedFabDrag (tap vs drag).
  }

  function loadFabShortcuts() {
    try {
      chrome.storage.local.get(
        [
          FAB_SHORTCUTS_KEY,
          MEMORY_AGENT_FILTER_KEY,
          'lookon_catalog_acts',
          'lookon_catalog_acts_by_agent',
          'lookon_catalog_style',
        ],
        (data) => {
          fabShortcutIds = normalizeAgentFabIds(data && data[FAB_SHORTCUTS_KEY]);
          const filterStored = data?.[MEMORY_AGENT_FILTER_KEY];
          const filterList = Array.isArray(filterStored)
            ? filterStored.map(String)
            : [String(filterStored || 'all')];
          const filterRaw =
            filterList.length === 1
              ? filterList[0]
              : filterList.length > 1
                ? 'all'
                : 'all';
          memoryAgentFilter = [
            'all',
            'chatgpt',
            'workbuddy',
            'minimax',
            'perplexity',
            'kimi',
            'deepseek',
            'dsh',
            'gemini',
            'doubao',
            'yuanbao',
            'claude',
            'qwen',
          ].includes(filterRaw === 'web' || filterRaw === 'local' || filterRaw === 'codex' ? 'chatgpt' : filterRaw)
            ? filterRaw === 'web' || filterRaw === 'local' || filterRaw === 'codex'
              ? 'chatgpt'
              : filterRaw
            : 'all';
          catalogActsDefault = normalizeCatalogActsLocal(data && data.lookon_catalog_acts);
          const by = data && data.lookon_catalog_acts_by_agent;
          catalogActsByAgent = {};
          if (by && typeof by === 'object' && !Array.isArray(by)) {
            Object.keys(by).forEach((k) => {
              catalogActsByAgent[k] = normalizeCatalogActsLocal(by[k]);
            });
          }
          catalogStyle = normalizeCatalogStyleLocal(data && data.lookon_catalog_style);
          applyCatalogStyle();
          if (active) paintFab();
        },
      );
    } catch {
      fabShortcutIds = FAB_DEFAULT_IDS.slice();
    }
  }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.lookon_appearance) syncFabAppearance(changes.lookon_appearance.newValue);
      if (changes.lookon_ui_lang) applySavedUiLang(changes.lookon_ui_lang.newValue);
      if (changes.lookon_saved_enabled && changes.lookon_saved_enabled.newValue === false) {
        tearDown();
        return;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'lookon_memory_auto_web')) {
        memoryAutoEnabled = true;
        if (active) startMemoryWatch();
      }
      if (changes[MEMORY_AGENT_FILTER_KEY]) {
        const stored = changes[MEMORY_AGENT_FILTER_KEY].newValue;
        const list = Array.isArray(stored) ? stored.map(String) : [String(stored || 'all')];
        let filterRaw = list.length === 1 ? list[0] : 'all';
        if (filterRaw === 'web' || filterRaw === 'local' || filterRaw === 'codex') filterRaw = 'chatgpt';
        memoryAgentFilter = [
          'all',
          'chatgpt',
          'workbuddy',
          'minimax',
          'perplexity',
          'kimi',
          'deepseek',
          'dsh',
          'gemini',
          'doubao',
          'yuanbao',
        ].includes(filterRaw)
          ? filterRaw
          : 'all';
        if (active) paintFab();
      }
      let catalogDirty = false;
      if (changes.lookon_catalog_acts) {
        catalogActsDefault = normalizeCatalogActsLocal(changes.lookon_catalog_acts.newValue);
        catalogDirty = true;
      }
      if (changes.lookon_catalog_acts_by_agent) {
        const by = changes.lookon_catalog_acts_by_agent.newValue;
        catalogActsByAgent = {};
        if (by && typeof by === 'object' && !Array.isArray(by)) {
          Object.keys(by).forEach((k) => {
            catalogActsByAgent[k] = normalizeCatalogActsLocal(by[k]);
          });
        }
        catalogDirty = true;
      }
      if (changes.lookon_catalog_style) {
        catalogStyle = normalizeCatalogStyleLocal(changes.lookon_catalog_style.newValue);
        applyCatalogStyle();
      }
      if (changes[FAB_SHORTCUTS_KEY]) {
        fabShortcutIds = normalizeAgentFabIds(changes[FAB_SHORTCUTS_KEY].newValue);
        if (active) paintFab();
      }
      if (catalogDirty && active && railTipIndex >= 0) {
        const tip = ui?.tip;
        const detailEl = tip?.querySelector('.tip-detail');
        const c = railRows[railTipIndex];
        if (detailEl && c) mountCatalogRowActs(detailEl, c);
      }
    });
  } catch {
    /* ignore */
  }
  loadFabShortcuts();

  let railBootGen = 0;
  /** Keep retrying — first paint is often a virtualized window before the outline arrives. */
  function bootRail(opts = {}) {
    const gen = ++railBootGen;
    let best = 0;
    let hydrated = false;
    let upgraded = false;
    const force = !!opts.force;
    const scheduleHydrate = () => {
      if (hydrated) return;
      const id = adapterFor()?.id;
      if (id === 'perplexity') {
        hydrated = true;
        setTimeout(() => {
          perplexityHydrateHistory().catch(() => {});
        }, 700);
        return;
      }
      if (id === 'dsh') {
        hydrated = true;
        // Native turn-nav tooltips only — do not page the whole chat history on boot.
        setTimeout(() => {
          hydrateDshCatalogTitles().catch(() => {});
        }, 400);
        return;
      }
      // Other agents: avoid expensive history walks on boot.
    };
    // Instant DOM rail before any network outline (Doubao long-chat felt empty for seconds).
    try {
      const n0 = paintRailFromLiveDom(adapterFor(), { silent: true, force });
      if (n0 > best) best = n0;
    } catch {
      /* ignore */
    }
    const tryOnce = (attempt) => {
      if (gen !== railBootGen || !active) return;
      openTimeline({ silent: true, force, ...opts }).then((ok) => {
        if (gen !== railBootGen) return;
        const n = railRows.length;
        if (n > best) best = n;
        // Paint dots only — never auto-open catalog (hover/focus/explicit action only).
        if (attempt >= 5) {
          scheduleHydrate();
          return;
        }
        // First successful paint is enough to show the rail; one upgrade pass fills outline.
        if (ok && n >= 1) {
          if (!upgraded && n <= best) {
            upgraded = true;
            setTimeout(() => tryOnce(attempt + 1), 500);
            return;
          }
          scheduleHydrate();
          return;
        }
        setTimeout(() => tryOnce(attempt + 1), 280 + attempt * 180);
      });
    };
    tryOnce(0);
  }

  function normalizeSavedUiLang(raw) {
    const s = String(raw || '').trim();
    if (LookonSavedStrings && LookonSavedStrings[s]) return s;
    const base = s.split(/[-_]/)[0] || '';
    if (LookonSavedStrings && LookonSavedStrings[base]) return base;
    return 'en';
  }

  function applySavedUiLang(raw) {
    const next = normalizeSavedUiLang(raw);
    if (next === lang) return;
    lang = next;
    if (active) {
      try {
        paintFab();
      } catch {
        /* ignore */
      }
      if (railTipIndex >= 0 && ui?.tip && !ui.tip.hidden) {
        try {
          showCatalogPeek(railTipIndex);
        } catch {
          /* ignore */
        }
      }
    }
  }

  chrome.storage.local.get('lookon_ui_lang', (d) => {
    try {
      applySavedUiLang(
        (d && d.lookon_ui_lang) || (navigator.language || 'en')
      );
    } catch {
      lang = 'en';
    }
  });

  // SPA: home → chat must self-enable (background disable on home used to leave rail dead).
  // Include search + conversationId so MiniMax ?id= / DSH session swaps reboot the rail
  // even when pathname stays `/`.
  const routeKey = () => timelineSessionKey();
  let lastPath = routeKey();
  let arming = false;
  const spaTimer = setInterval(() => {
    const onChat = !!adapterFor();
    if (!onChat) {
      if (active || ui) {
        active = false;
        tearDown();
      }
      lastPath = routeKey();
      arming = false;
      return;
    }
    if (!active) {
      if (arming) return;
      if (globalThis.__lookonSavedFabSessionHide) return;
      arming = true;
      try {
        chrome.storage.local.get(['lookon_saved_enabled', SAVED_FAB_DENY_KEY], (d) => {
          arming = false;
          if (!adapterFor()) return;
          if (d && d.lookon_saved_enabled === false) return;
          if (isSavedFabPageDenied(d && d[SAVED_FAB_DENY_KEY])) return;
          active = true;
          lastPath = routeKey();
          markCurrentAgentVisited();
          try {
            paintFab();
          } catch {
            /* ignore */
          }
          bootRail();
          startMemoryWatch();
        });
      } catch {
        arming = false;
      }
      return;
    }
    const route = routeKey();
    let shifted = false;
    // DSH keeps href stable across chats — detect via live candidate identity.
    if (route === lastPath && adapterFor()?.id === 'dsh' && railRows.length) {
      try {
        const live = adapterFor()?.candidates?.() || [];
        shifted = railIdentityShift(railRows, live);
      } catch {
        shifted = false;
      }
    }
    if (route !== lastPath || shifted) {
      lastPath = route;
      forceRailSessionReset(shifted ? 'spa-identity' : 'spa-route');
      markCurrentAgentVisited();
      try {
        paintFab();
      } catch {
        /* ignore */
      }
      bootRail({ force: true });
      startMemoryWatch();
    }
  }, 800);

  globalThis.__lookonSavedShutdown = () => {
    try {
      openGen += 1;
      railBootGen += 1;
    } catch {
      /* ignore */
    }
    active = false;
    try {
      clearInterval(spaTimer);
    } catch {
      /* ignore */
    }
    try {
      stopMemoryWatch();
    } catch {
      /* ignore */
    }
    try {
      tearDown();
    } catch {
      /* ignore */
    }
    globalThis.__lookonSavedPage = false;
    globalThis.__lookonSavedBuild = '';
    try {
      delete globalThis.__lookonSavedShutdown;
    } catch {
      globalThis.__lookonSavedShutdown = undefined;
    }
  };

  // No MutationObserver. No work on inject. Wait for explicit enable/locate.
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'saved:disable') {
      openGen += 1;
      railBootGen += 1;
      setLoading(false);
      tearDown();
      reply({ ok: true });
      return;
    }
    if (msg.type === 'saved:enable') {
      if (globalThis.__lookonSavedFabSessionHide) {
        reply({ ok: true, skipped: 'session_hide' });
        return;
      }
      try {
        chrome.storage.local.get([SAVED_FAB_DENY_KEY, 'lookon_saved_enabled'], (d) => {
          if (d && d.lookon_saved_enabled === false) {
            reply({ ok: true, skipped: 'disabled' });
            return;
          }
          if (isSavedFabPageDenied(d && d[SAVED_FAB_DENY_KEY])) {
            reply({ ok: true, skipped: 'page_deny' });
            return;
          }
          active = true;
          lastPath = routeKey();
          markCurrentAgentVisited();
          // Short defer so React trees finish hydrating, then mount the multi-dot rail.
          setTimeout(() => {
            try {
              paintFab();
            } catch {
              /* ignore */
            }
            bootRail();
            startMemoryWatch();
          }, 120);
          reply({ ok: true });
        });
      } catch {
        reply({ ok: false });
      }
      return true;
    }
    if (msg.type === 'saved:memoryForceSnapshot') {
      forceMemorySnapshot()
        .then((out) => reply(out || { ok: true }))
        .catch((e) => reply({ ok: false, error: String(e?.message || e) }));
      return true;
    }
    if (msg.type !== 'saved:locate') return;
    (async () => {
      const r = msg.record;
      if (LookonSavedCore.canonicalUrl(location.href) !== r.url) return { status: 'unavailable' };
      active = true;
      setLoading(true, labels().jumping || labels().loading || '…');
      try {
      if (r.platform === 'selection') {
        const needle = LookonSavedCore.normalize(r.answer);
        if (needle.length < 16) return { status: 'missing' };
          const nodes = [...document.querySelectorAll('p,pre,li,td,blockquote')].slice(0, 5000).filter(
            (node) =>
              !node.closest('[contenteditable="true"],.lookon-saved-host') &&
              node.getClientRects().length &&
              LookonSavedCore.normalize(node.innerText).includes(needle),
          );
          const leaves = nodes.filter((n) => !nodes.some((other) => other !== n && n.contains(other)));
        const candidates = leaves.flatMap((node, order) => {
          const text = LookonSavedCore.normalize(node.innerText);
          const c = { node, order, text: r.answer };
          return text.indexOf(needle) !== text.lastIndexOf(needle) ? [c, c] : [c];
        });
          if (candidates.length === 1) {
            jumpToCandidate(candidates[0]);
            return { status: 'located' };
          }
          if (candidates.length) {
            showPicker(
              candidates.map((c) => ({ ...c, question: '', text: c.text || r.answer })),
              labels().ambiguous || 'Ambiguous',
            );
            return { status: 'ambiguous' };
          }
        return { status: 'missing' };
      }
        const adapter = adapterFor();
        if (!adapter) return { status: 'missing' };
        paintFab();
      for (let attempt = 0; attempt < 10; attempt++) {
          const candidates = adapter.candidates();
        const result = LookonSavedCore.match(r, candidates);
          if (result.status === 'located') {
            jumpToCandidate(result.candidates[0]);
            return { status: 'located' };
          }
          if (result.candidates.length) {
            showPicker(result.candidates, labels()[result.status] || labels().ambiguous || 'Ambiguous');
            return { status: result.status };
          }
          if (attempt === 9) return { status: candidates.length ? 'missing' : adapter.state() };
          await new Promise((resolve) => setTimeout(resolve, 900));
        }
      } finally {
        setLoading(false);
      }
    })()
      .then(reply)
      .catch(() => reply({ status: 'structure' }));
    return true;
  });
})();
