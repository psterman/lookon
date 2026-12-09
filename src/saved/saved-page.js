(() => {
  // Isolated world only. Do not touch the page until saved:enable — and never mutate
  // React/Angular chat trees (that white-screens fragile SPAs).
  const LOOKON_SAVED_BUILD = '20261207-qwen-ticks';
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
      :host { font: 13px/1.4 system-ui, -apple-system, sans-serif; color: #1c3224; }
      * { box-sizing: border-box; }
      .fab, .fab-wrap, .fab-menu, .panel, .toast, .load, .rail, .tip,
      .tip-detail, .tip-side, .tip-head, .tip-catalog, .tip-row, .tip-acts, .tip-acts button, .tip-ask {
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
      .rail-dot:focus-visible { outline: none; }
      .rail-dot:focus-visible i {
        box-shadow: 0 0 0 3px rgba(74,222,128,.4);
      }
      /* Browse / pre-switch floating label (right-aligned like Voyager preview). */
      .tip {
        position: fixed; right: 30px; top: 50%;
        transform: translateY(-50%) translateX(6px);
        max-width: min(280px, 48vw);
        padding: 10px 12px; border-radius: 12px;
        background: rgba(255,255,255,.96); color: #1c3224;
        border: 1px solid rgba(137,155,141,.45);
        box-shadow: 0 12px 28px rgba(28,50,36,.14);
        opacity: 0; pointer-events: none;
        transition: opacity .18s ease, transform .22s cubic-bezier(.22,1,.36,1);
        backdrop-filter: blur(8px);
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
        width: 44px;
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
      /* Left answer pane: same pills, sticky under long replies. */
      .tip-detail > .tip-acts {
        justify-content: flex-start;
        flex-shrink: 0;
        position: sticky;
        bottom: 0;
        margin-top: 10px;
        padding: 8px 0 2px;
        background: linear-gradient(180deg, rgba(247,250,248,0), #f7faf8 28%);
      }
      .tip-acts button {
        min-height: 28px; padding: 4px 10px; border-radius: 999px; cursor: pointer;
        border: 1px solid #d1d5db; background: #fff; color: #111827;
        font: 600 11px system-ui, sans-serif;
        transition: background .18s ease, border-color .18s ease, color .18s ease, transform .12s ease, box-shadow .18s ease;
      }
      .tip-acts button:hover { background: #f3f4f6; border-color: #9ca3af; }
      .tip-acts button:active { transform: scale(.97); }
      /* Primary = emphasis border, not green fill (keep switch animation). */
      .tip-acts button.primary {
        background: #fff; color: #111827; border-color: #111827;
        box-shadow: inset 0 0 0 1px #111827;
      }
      .tip-acts button.primary:hover { background: #f9fafb; }
      .tip-acts button:disabled { opacity: .65; cursor: wait; }
      /* Catalog: left AI reply + right question directory.
       * Fixed height + pinned top (no translateY(-50%)): hovering rows only swaps
       * scrollable panes — the outer box must not resize or the panel bounces. */
      .tip.is-catalog {
        right: 28px;
        top: max(48px, calc((100vh - min(78vh, 640px)) / 2));
        width: min(760px, 90vw); max-width: min(760px, 90vw);
        height: min(78vh, 640px);
        max-height: min(78vh, 640px);
        min-height: min(78vh, 640px);
        padding: 0;
        display: flex; flex-direction: row; align-items: stretch; gap: 0;
        overflow: hidden;
        transform: none;
      }
      :host([data-rail-pos="top"]) .tip.is-catalog {
        top: max(48px, 8vh); bottom: auto;
        height: min(70vh, 560px);
        max-height: min(70vh, 560px);
        min-height: min(70vh, 560px);
      }
      :host([data-rail-pos="bottom"]) .tip.is-catalog {
        top: auto; bottom: max(48px, 8vh);
        height: min(70vh, 560px);
        max-height: min(70vh, 560px);
        min-height: min(70vh, 560px);
      }
      .tip-detail {
        flex: 1 1 56%; min-width: 0; overflow-y: auto; overflow-x: hidden;
        padding: var(--cat-pad, 14px) calc(var(--cat-pad, 14px) + 2px) calc(var(--cat-pad, 14px) + 2px);
        text-align: left;
        background: #f7faf8; border-right: 1px solid #d7e4da;
        --cat-page-sb: 6px;
        scrollbar-width: thin;
        scrollbar-color: transparent transparent;
        transition: scrollbar-width .12s ease;
      }
      .tip-detail::-webkit-scrollbar { width: var(--cat-page-sb, 6px); transition: width .12s ease; }
      .tip-detail::-webkit-scrollbar-track { background: transparent; }
      .tip-detail::-webkit-scrollbar-thumb {
        background: transparent;
        border-radius: 999px;
        transition: background .12s ease;
      }
      .tip-detail.is-scrolling {
        scrollbar-color: rgba(90,114,98,.42) transparent;
      }
      .tip-detail.is-scrolling::-webkit-scrollbar-thumb {
        background: rgba(90,114,98,.42);
      }
      :host([data-cat-display="compact"]) .tip-detail { --cat-page-sb: 3px; }
      :host([data-cat-display="normal"]) .tip-detail { --cat-page-sb: 6px; }
      :host([data-cat-display="detail"]) .tip-detail { --cat-page-sb: 10px; }
      .tip-detail.is-scroll-grab { --cat-page-sb: 3px; }
      .tip-detail.is-scroll-grab {
        scrollbar-width: thin;
        scrollbar-color: rgba(90,114,98,.62) transparent;
      }
      .tip-detail.is-scroll-grab::-webkit-scrollbar-thumb {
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
      }
      /* MD blocks: no first-line indent — indent makes multi-heading replies look flush/odd. */
      .tip-detail-a.md-lite { text-indent: 0; }
      .tip-detail-a.md-lite > :first-child { margin-top: 0; }
      .tip-detail-a.md-lite > :last-child { margin-bottom: 0; }
      .tip-detail-a.md-lite p { margin: 0 0 0.65em; }
      .tip-detail-a.md-lite h1,
      .tip-detail-a.md-lite h2,
      .tip-detail-a.md-lite h3 {
        margin: 0.85em 0 0.35em; font-size: 1.05em; line-height: 1.35; color: #1c3224;
        font-weight: 700;
      }
      .tip-detail-a.md-lite ul,
      .tip-detail-a.md-lite ol { margin: 0 0 0.65em; padding-left: 1.25em; }
      .tip-detail-a.md-lite li { margin: 0.18em 0; }
      .tip-detail-a.md-lite code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 0.9em; padding: 0.1em 0.35em; border-radius: 4px;
        background: rgba(28,50,36,.06);
      }
      .tip-detail-a.md-lite pre {
        margin: 0.55em 0; padding: 10px 12px; border-radius: 8px; overflow: auto;
        background: #eef3ef; border: 1px solid #d7e4da;
      }
      .tip-detail-a.md-lite pre code { padding: 0; background: transparent; font-size: 12px; line-height: 1.5; }
      .tip-detail-a.md-lite .md-table-wrap { overflow: auto; margin: 0.55em 0; }
      .tip-detail-a.md-lite .md-table { border-collapse: collapse; width: 100%; font-size: 0.95em; }
      .tip-detail-a.md-lite .md-table th,
      .tip-detail-a.md-lite .md-table td {
        border: 1px solid #d7e4da; padding: 6px 8px; text-align: left; vertical-align: top;
      }
      .tip-detail-a.md-lite .md-table th { background: #eef6ef; font-weight: 650; }
      .tip-detail-a.md-lite .md-img { max-width: 100%; height: auto; border-radius: 8px; }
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
        padding: calc(var(--cat-pad, 14px) * 0.65) calc(var(--cat-pad, 14px) * 0.75);
      }
      :host([data-cat-display="compact"]) .tip-detail-q { margin-bottom: 4px; font-size: 10px; }
      :host([data-cat-display="compact"]) .tip-detail-a {
        font-size: calc(var(--cat-fs, 12.5px) - 0.5px);
        line-height: calc(var(--cat-lh, 1.45) + 0.02);
      }
      :host([data-cat-display="compact"]) .tip-detail-a.md-lite p { margin-bottom: 0.4em; }
      :host([data-cat-display="compact"]) .tip-detail-a.md-lite pre { padding: 8px 10px; }
      :host([data-cat-display="detail"]) .tip-detail {
        padding: calc(var(--cat-pad, 14px) * 1.2) calc(var(--cat-pad, 14px) + 6px);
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
        padding: 10px 10px 12px; min-height: 0; max-height: min(78vh, 640px);
        box-sizing: border-box;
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
        padding: 2px 6px 2px 2px;
        --cat-bar-sb: 6px;
        scrollbar-width: thin;
        scrollbar-color: transparent transparent;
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
        border-radius: 10px;
        color: #5a7262;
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
      .tip-row:hover { background: #f3f7f4; }
      .tip-row.is-on, .tip-row.is-peek {
        background: #eef6ef;
        box-shadow: inset 0 0 0 1px #d5e6d9;
      }
      .tip-row:focus-visible { outline: 2px solid #9ad0ad; outline-offset: 1px; }
      .tip-ask {
        display: flex; gap: 6px; align-items: center;
        flex: 0 0 auto; margin-top: 2px; padding: 2px 2px 0;
      }
      .tip-ask-input {
        flex: 1; min-width: 0; padding: 7px 10px; border-radius: 999px;
        border: 1px solid #899b8d; background: #fff; color: #233b2b;
        font: 12px system-ui, sans-serif; text-align: left; direction: ltr;
      }
      .tip-ask-input:focus { outline: 2px solid #9ad0ad; outline-offset: 1px; }
      .tip-ask-input::placeholder { color: #8a9b8e; text-align: left; }
      .tip-ask button {
        flex: 0 0 auto; min-height: 30px; padding: 4px 12px; border-radius: 999px;
        border: 1px solid #235f38; background: #235f38; color: #fff;
        font: 600 11px system-ui, sans-serif; cursor: pointer;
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
      .toast, .load {
        display: inline-flex; align-items: center; gap: 8px;
        background: #fff; color: #233b2b; border: 1px solid #899b8d;
        padding: 8px 12px; border-radius: 999px;
        max-width: min(280px, 80vw); font: 600 12px system-ui, sans-serif;
        box-shadow: 0 8px 20px rgba(0,0,0,.12); white-space: pre-wrap; z-index: 2;
      }
      .toast {
        position: absolute; right: 0; bottom: 52px;
        animation: lookon-fade-in .18s ease-out;
      }
      .toast.toast-in {
        position: sticky; top: 0; bottom: auto; right: auto; width: 100%;
        max-width: none; margin: 0 0 8px; box-sizing: border-box;
        border-radius: 10px; justify-content: flex-start;
      }
      .load {
        position: absolute; right: 0; bottom: 52px;
        animation: lookon-fade-in .18s ease-out;
      }
      .load[hidden] { display: none !important; }
      .lookon-dots { display: inline-flex; gap: 3px; }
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
        .rail-dot i, .tip, .pick, .rail-dot.is-jumping i { transition: none !important; animation: none !important; }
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
      '<span class="lookon-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="load-text"></span>';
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
    // Click outside rail+tip dismisses a pinned catalog (hover leave must not).
    // Use composedPath — document targets are retargeted to the host in open shadow roots,
    // so a naive e.target check would force-close the tip on every click inside it.
    const onPtrDown = (e) => {
      if (!catalogPinned && !catalogIsOpen()) return;
      const path =
        typeof e.composedPath === 'function' ? e.composedPath() : [e.target, e.srcElement];
      for (const n of path) {
        if (!n) continue;
        if (n === rail || n === tip) return;
        if (relatedInside(rail, n) || relatedInside(tip, n)) return;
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

  function syncRailTheme() {
    if (!ui?.host) return;
    let dark = false;
    try {
      const root = document.documentElement;
      dark =
        root.classList.contains('dark') ||
        root.dataset.theme === 'dark' ||
        root.style.colorScheme === 'dark' ||
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      // ChatGPT often keeps .dark off while the canvas is still dark.
      const bg = getComputedStyle(document.body).backgroundColor || '';
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = (Number(m[1]) * 299 + Number(m[2]) * 587 + Number(m[3]) * 114) / 1000;
        if (lum < 80) dark = true;
        if (lum > 200) dark = false;
      }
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

  function setLoading(on, text) {
    if (!on) {
      if (ui?.load) ui.load.hidden = true;
      return;
    }
    const box = ensureUi();
    if (!box?.load) return;
    const label = box.load.querySelector('.load-text');
    if (label) label.textContent = text || labels().loading || labels().jumping || '…';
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
  const MEMORY_MIN_INTERVAL_MS = 1500;
  let memoryTimer = 0;
  let memoryObs = null;
  let memoryLastUrl = '';
  let memoryLastSnapshotHash = '';
  let memoryLastWriteAt = 0;
  let memoryWriteInFlight = false;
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

  /** Map outline/live candidate rows → memory upsert messages. */
  function memoryMessagesFromCandidates(list) {
    const out = [];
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
      if (q && q !== '[attachment]') {
        out.push({
          role: 'user',
          content: q,
          externalId: pairExt ? `${pairExt}:user` : null,
          turnIndex: base,
          ...(userTs ? { createdAt: userTs } : {}),
        });
      }
      if (!c.pending) {
        const a = String(c.text || c.answer || '').trim();
        if (a && a !== q) {
          const aExt =
            pairExt || (a ? `t:${memoryExtFingerprint(a)}` : null);
          const aCreated = answerTs || userTs || 0;
          out.push({
            role: 'assistant',
            content: a,
            externalId: aExt ? `${aExt}:assistant` : null,
            turnIndex: base + 1,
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
        if (outline?.length) {
          messages = memoryMessagesFromCandidates(mergeOutlineWithLive(outline, live));
        } else if (
          adapter.id === 'dsh' ||
          adapter.id === 'perplexity' ||
          adapter.id === 'doubao' ||
          adapter.id === 'deepseek' ||
          adapter.id === 'yuanbao'
        ) {
          const route = location.pathname;
          if (route !== timelineRoute) resetTimelineMemory(route);
          const seed = live[0]?.node || document.body;
          const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
          const reverse = !!(viewport && isReverseScroller(viewport));
          timelineAccum = mergeMountedWindow(timelineAccum, live, reverse);
          const list = sortTimeline(timelineAccum.slice(), reverse).map((c, i) => ({
            ...c,
            order: i,
            turnIndex: i,
          }));
          messages = memoryMessagesFromCandidates(list);
        }
      } else {
        // DOM hosts without outline API: grow timelineAccum across scroll/virtualization.
        // Reindex order by array position so viewport-relative candidate.order cannot collide.
        const route = location.pathname;
        if (route !== timelineRoute) resetTimelineMemory(route);
        const seed = live[0]?.node || document.body;
        const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
        const reverse = !!(viewport && isReverseScroller(viewport));
        timelineAccum = mergeMountedWindow(timelineAccum, live, reverse);
        const list = sortTimeline(timelineAccum.slice(), reverse).map((c, i) => ({
          ...c,
          order: i,
          turnIndex: i,
        }));
        messages = memoryMessagesFromCandidates(list);
      }
    } catch {
      /* fall back to visible DOM */
    }
    if (!messages.length && typeof adapter.transcriptMessages === 'function') {
      messages = adapter.transcriptMessages();
    }
    if (!messages.length) return;
    const fingerprint = messages.map((m) => `${m.role}:${m.externalId || ''}:${m.content}`).join('\n');
    const snapshotHash = await simpleSnapHash(fingerprint);
    if (!force) {
      if (snapshotHash === memoryLastSnapshotHash) return;
      if (Date.now() - memoryLastWriteAt < MEMORY_MIN_INTERVAL_MS) return;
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
      const out = await runtimeSend({
        type: 'saved:memoryUpsert',
        force: force || undefined,
        conversation: {
          source: 'web',
          platform: adapter.id,
          externalId,
          title: document.title || '',
          sourceUrl: url,
          ...(createdAt ? { createdAt } : {}),
          ...(lastActivityAt ? { lastActivityAt } : {}),
          ...(timeSource ? { timeSource } : {}),
        },
        messages,
      });
      if (out?.ok && !out.skipped) {
        memoryLastSnapshotHash = snapshotHash;
        memoryLastWriteAt = Date.now();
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

  function startMemoryWatch() {
    stopMemoryWatch();
    const adapter = adapterFor();
    if (!supportsMemoryAuto(adapter)) return;
    try {
      chrome.storage.local.get('lookon_memory_auto_web', (d) => {
        memoryAutoEnabled = !(d && d.lookon_memory_auto_web === false);
        if (!memoryAutoEnabled || !supportsMemoryAuto(adapterFor())) return;
        scheduleMemorySnapshot();
        try {
          memoryObs = new MutationObserver(() => scheduleMemorySnapshot());
          memoryObs.observe(document.body, { childList: true, subtree: true, characterData: true });
        } catch {
          /* ignore */
        }
      });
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
    if (!opts.force && (railPaintLock || railZoneHot || catalogPinned)) return;
    railZoneHot = false;
    catalogPinned = false;
    const tip = ui?.tip;
    if (!tip) return;
    tip.classList.remove('is-on', 'is-catalog');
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
    const qRaw = stripSpeakerChrome(qNorm) || L.unknownQuestion || '';
    // Directory lists questions only — AI reply lives in the left tip-detail pane.
    // Prefer full prompt + CSS line-clamp; firstSentence(96) clipped URLs at "." and titles mid-phrase.
    qEl.textContent = catalogQuestionTitle(qRaw);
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
   */
  function focusCatalogPeek(focusIndex) {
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
      catalogCtl.paintFocus(focus);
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
    // Pin catalog dock immediately — never inherit browse-tip top:50% + translateY(-50%).
    tip.style.bottom = 'auto';
    tip.style.transform = 'none';
    tip.style.height = 'min(78vh, 640px)';
    tip.style.maxHeight = 'min(78vh, 640px)';
    tip.style.minHeight = 'min(78vh, 640px)';
    if (!tip.style.top) {
      tip.style.top = 'max(48px, calc((100vh - min(78vh, 640px)) / 2))';
    }

    const head = document.createElement('div');
    head.className = 'tip-head';
    const kicker = document.createElement('p');
    kicker.className = 'tip-kicker';
    kicker.textContent = fill(L.timelineCount || L.pickAnswer || '{n}', {
      n: railRows.length,
    });
    // Per-reply bookmarks only — use each row's 「收藏」; no batch 全部收藏.
    head.append(kicker);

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
    bindLightScroll(detail);

    const paintDetail = (idx) => {
      // Hydrate before paint — Doubao attachment rows often lack outline answer text.
      softHydrateRailAnswer(idx);
      const c = railRows[idx];
      if (!c) {
        detail.replaceChildren();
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
      const aRaw = doubaoSanitizeAnswer(c.text || '');
      const aBody = stripSpeakerChrome(String(aRaw || '').replace(/\r\n/g, '\n'));
      const thinkBody = stripSpeakerChrome(String(c.thinking || '').replace(/\r\n/g, '\n')).trim();
      const hasAnswer = Boolean(aBody && aBody !== qBody && normBlob(aBody) !== normBlob(qBody));
      const hasThink = Boolean(thinkBody && normBlob(thinkBody).length >= 2);
      const sig = `${idx}|${hasAnswer ? 1 : 0}|${aBody.length}|${normBlob(aBody).slice(0, 48)}|t${thinkBody.length}`;
      // Avoid left-pane flicker when soft-hydrate finds nothing new.
      if (detail.dataset.paintSig === sig && detail.childElementCount) {
        // Soft path still needs answer acts (收藏/复制/…) under the reply.
        if (!detail.querySelector('.tip-acts')) mountCatalogRowActs(detail, c);
        return;
      }
      detail.dataset.paintSig = sig;
      detail.replaceChildren();
      // Left pane = AI reply (Markdown); right directory lists questions only.
      const label = document.createElement('p');
      label.className = 'tip-detail-q';
      label.textContent = fill(L.aiSaid || '{name}', { name: agentDisplayName() });
      detail.append(label);
      const render =
        globalThis.LookonMdLite && typeof globalThis.LookonMdLite.renderMarkdownLite === 'function'
          ? globalThis.LookonMdLite.renderMarkdownLite
          : null;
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
        if (render) body.innerHTML = render(thinkRender || thinkBody);
        else body.textContent = thinkRender || thinkBody;
        fold.append(sum, body);
        detail.append(fold);
      }
      if (hasAnswer) {
        const a = document.createElement('div');
        a.className = 'tip-detail-a md-lite';
        if (render) a.innerHTML = render(aBody);
        else a.textContent = aBody;
        detail.append(a);
      } else {
        const empty = document.createElement('p');
        empty.className = 'tip-detail-empty';
        // Do not use L.noAnswer for pending — i18n collapses both branches to the same string.
        empty.textContent = answerMissing(c)
          ? L.answerPending || '点击本轮以加载回复…'
          : L.noAnswer || '暂无回答正文';
        detail.append(empty);
      }
      // Function pills live under the AI answer (not the right-hand question row).
      mountCatalogRowActs(detail, c);
    };

    const paintPeekFocus = (idx, _opts = {}) => {
      const same = askFocusIdx === idx;
      askFocusIdx = idx;
      railTipIndex = idx;
      // Soft-fill answer from whatever is currently mounted (no scroll on hover).
      softHydrateRailAnswer(idx);
      if (!same) {
        catalog.querySelectorAll('.tip-row').forEach((el) => {
          const i = Number(el.dataset.railI);
          const on = i === railActive;
          const peek = i === idx && i !== railActive;
          el.classList.toggle('is-on', on);
          el.classList.toggle('is-peek', peek);
          el.setAttribute('aria-selected', on || peek ? 'true' : 'false');
          // Do not rewrite row text / expand clamp on peek — row growth ↔ pointer thrash.
        });
        // Acts moved to tip-detail; clear any leftover row pills from older builds.
        clearCatalogRowActs(catalog);
      }
      // paintDetail is paintSig-guarded — cheap when answer text unchanged.
      paintDetail(idx);
      // Never scrollIntoView on hover — it scrolls ancestors and makes the panel jump.
    };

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
        setRailClasses(railActive, i);
        paintPeekFocus(i, { soft: true });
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

    const side = document.createElement('div');
    side.className = 'tip-side';
    side.append(head, catalog, ask);
    // Left = AI reply (+ tip-acts); right = question directory.
    tip.replaceChildren(detail, side);
    catalogCtl = {
      paintFocus: paintPeekFocus,
      rowCount: railRows.length,
      kicker,
    };
    paintPeekFocus(focus, { soft: false });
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
    if (catalogIsOpen()) focusCatalogPeek(focusIndex);
    else openCatalogPeek(focusIndex);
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
    q.textContent = (c.question || L.unknownQuestion || '').slice(0, 160);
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

  /** Drop Doubao search-meta JSON (`multi_reference` etc.) from catalog MD preview. */
  function doubaoSanitizeAnswer(text) {
    const raw = String(text || '');
    if (!raw) return '';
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
    for (const p of outlineCache.prompts) {
      if (!p) continue;
      if (
        questionMatches(p.question, question) ||
        normBlob(p.question) === normBlob(question)
      ) {
        if (text.length > String(p.answer || '').length) p.answer = text.slice(0, 8000);
      }
    }
  }

  function patchRailAnswer(idx, live) {
    if (idx < 0 || idx >= railRows.length || !live) return false;
    const prev = railRows[idx];
    const question = preferCatalogQuestion(live.question, prev.question);
    const q = normBlob(question);
    const incoming = doubaoSanitizeAnswer(String(live.text || live.answer || '').trim());
    const keep = doubaoSanitizeAnswer(String(prev.text || '').trim());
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
    if ((!text || normBlob(text) === q) && !qChanged && !thinkChanged) return false;
    if (!text && !qChanged && !thinkChanged) return false;
    const next = {
      ...prev,
      ...live,
      question: question || prev.question,
      text: text || prev.text || '',
      thinking: nextThink || undefined,
      pending: text ? undefined : live.pending ?? prev.pending,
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
    return true;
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
      if (mounted && !answerMissing(mounted)) {
        // Prefer live human prompt over `[附件]…` catalog stub.
        const nextQ = preferCatalogQuestion(mounted.question, q);
        if (patchRailAnswer(idx, { ...mounted, question: nextQ })) return true;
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
    const live = resolveLiveCandidate({
      ...c,
      question: doubaoCatalogQuestion(c.question) || c.question,
    });
    if (live && !answerMissing(live) && patchRailAnswer(idx, live)) return true;
    const all = adapterFor()?.candidates?.() || [];
    const hit = all.find(
      (x) =>
        x &&
        !answerMissing(x) &&
        (questionMatches(x.question, c.question) ||
          questionMatches(x.question, doubaoCatalogQuestion(c.question)) ||
          (c.messageId && x.messageId && c.messageId === x.messageId) ||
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
    railActive = index;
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
    if (catalogIsOpen()) focusCatalogPeek(index);
    if (opts.jump !== false) {
      jumpToCandidate(c, { silent: !!opts.silent, railIndex: index });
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
    const prevCount = catalogCtl?.rowCount ?? -1;
    const prevSig = railRowsSignature(railRows);
    const nextSig = railRowsSignature(next);
    syncRailTheme();
    railRows = next;
    railActive = activeIndex >= 0 ? activeIndex : railRows.length ? railRows.length - 1 : -1;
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
      if (tipWasOpen && railRows.length && catalogCtl) {
        catalogCtl.rowCount = railRows.length;
        if (catalogCtl.kicker) {
          try {
            catalogCtl.kicker.textContent = fill(
              labels().timelineCount || labels().pickAnswer || '{n}',
              { n: railRows.length },
            );
          } catch {
            /* ignore */
          }
        }
        // Do NOT focusCatalogPeek here — remounting tip-acts every boot tick flickers preview.
        // Soft-fill left detail if hydrate found answer text; paintDetail is paintSig-guarded.
        const tipIdx = Math.max(
          0,
          Math.min(railRows.length - 1, prevTip >= 0 ? prevTip : railTipIndex),
        );
        softHydrateRailAnswer(tipIdx);
        const detail = box.tip?.querySelector?.('.tip-detail');
        if (detail && typeof catalogCtl.paintFocus === 'function') {
          try {
            catalogCtl.paintFocus(tipIdx, { soft: true });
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
          // Peek pill now; linger opens catalog list (no separate article-only float).
          cancelTipHide();
          setRailClasses(railActive, i);
          clearTimeout(readyTimer);
          readyTimer = setTimeout(() => {
            setRailClasses(railActive, -1, i);
            showCatalogPeek(i);
          }, 320);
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
          setRailClasses(railActive, -1, i);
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
      // Keep newest near visual center when many turns.
      if (railActive >= 0) {
        const on = rail.querySelector(`[data-rail-i="${railActive}"]`);
        try {
          on?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch {
          /* ignore */
        }
      }
      // Soft refresh: never hideTip mid-hover; rebuild or refocus catalog if it was open.
      if (tipWasOpen && railRows.length) {
        const idx = Math.max(0, Math.min(railRows.length - 1, prevTip >= 0 ? prevTip : railActive));
        if (prevCount !== railRows.length) openCatalogPeek(idx);
        else focusCatalogPeek(idx);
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

  function toast(text) {
    const box = ensureUi();
    if (!box) return;
    const msg = String(text || '').trim();
    if (!msg) return;
    box.root.querySelectorAll('.toast').forEach((n) => n.remove());
    if (box.panel) box.panel.querySelectorAll('.toast').forEach((n) => n.remove());
    const note = document.createElement('div');
    note.className = 'toast';
    note.setAttribute('role', 'status');
    const dots = document.createElement('span');
    dots.className = 'lookon-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.innerHTML = '<i></i><i></i><i></i>';
    const label = document.createElement('span');
    label.textContent = msg;
    note.append(dots, label);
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
    }, 2800);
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

    const refresh = (prev, live) => ({
      ...prev,
      node: live.node?.isConnected ? live.node : prev.node,
      questionNode:
        live.questionNode?.isConnected
          ? live.questionNode
          : prev.questionNode?.isConnected
            ? prev.questionNode
            : live.questionNode || prev.questionNode || null,
      text: (!live.pending && live.text) || prev.text,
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
      scrollHint: undefined,
      key: prev.key,
    });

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

  /** Best assistant reply under a user node, plus create_time when present. */
  function chatgptAnswerMetaForNode(nodeId, mapping) {
    const start = mapping?.[nodeId]?.children;
    if (!Array.isArray(start)) return { text: '', createTime: 0 };
    const queue = [...start];
    const seen = new Set();
    let best = '';
    let bestCreate = 0;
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
        }
      }
      const children = mapping[id]?.children;
      if (Array.isArray(children)) queue.push(...children);
    }
    return { text: best, createTime: bestCreate };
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

  /** Memory outline for a web/local platform when the live DOM is sparse / virtualized. */
  async function fetchMemoryPlatformOutline(adapter, platform) {
    if (adapter?.id !== platform) return null;
    const id = adapter.conversationId?.(location.href);
    if (!id) return null;
    const route = location.pathname + (location.search || '');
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
      const msgs = Array.isArray(pack?.messages) ? pack.messages : [];
      const prompts = [];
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
        prompts.push({
          question,
          answer,
          messageId: String(m.externalId || m.id || ''),
          outlineIndex: prompts.length,
          ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
          ...(answerCreatedAt ? { answerCreatedAt } : {}),
        });
      }
      if (!prompts.length) return null;
      outlineCache = { route, prompts, at: Date.now() };
      return prompts;
    } catch {
      return null;
    }
  }

  /** Outline from already-imported ~/.dsh/sessions (IndexedDB 会话), when DOM is virtualized. */
  async function fetchDshOutline(adapter) {
    return fetchMemoryPlatformOutline(adapter, 'dsh');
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
      for (let j = i + 1; j < lineage.length; j++) {
        const n = lineage[j];
        const role = claudeApiMapSender(n?.sender);
        if (role === 'user') break;
        if (role === 'assistant') {
          const t = String(claudeApiMessageText(n) || '').trim();
          if (t.length > answer.length) answer = t;
          const at = sourceTimeMs(n?.created_at);
          if (at > answerCreatedAt) answerCreatedAt = at;
        }
      }
      const userCreatedAt = sourceTimeMs(m?.created_at) || 0;
      prompts.push({
        question: questionRaw,
        answer,
        messageId: String(m?.uuid || ''),
        outlineIndex: prompts.length,
        ...(answer ? {} : { pending: true }),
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
        return md.slice(0, 8000);
      }
      if (!fallback || md.length > fallback.length) fallback = md;
    }
    if (fallback) return fallback.slice(0, 8000);
    return String(root.answer || root.text || root.final_answer || entry?.answer || '').trim().slice(0, 8000);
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
              .trim()
              .slice(0, 8000);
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
              answer: String(p.answer || '').slice(0, 8000),
              messageId: String(p.messageId || `pplx-${i}`),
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
            prev.answer = ans.slice(0, 8000);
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
          if (ans.length > String(prev.answer || '').length) prev.answer = ans.slice(0, 8000);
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

  async function fetchDoubaoOutline(adapter) {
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
  function mergeOutlineWithLive(outline, liveList) {
    if (!outline?.length) return liveList || [];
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
          text: (!hit.text || hit.pending) && p.answer ? p.answer : hit.text,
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
          key: candidateKey({
            messageId,
            question,
            outlineIndex: p.outlineIndex,
            turnIndex: hit.turnIndex,
          }),
        };
      }
      // Unmounted / not yet scanned — still show so the timeline is not short one.
      const q = doubaoCatalogQuestion(p.question) || p.question;
      return {
        question: q,
        text: p.answer || '',
        thinking: p.thinking || undefined,
        messageId: p.messageId,
        answerMessageId: p.answerMessageId || '',
        outlineIndex: p.outlineIndex,
        pending: p.answer ? undefined : true,
        node: null,
        order: p.outlineIndex,
        total: outline.length,
        userCreatedAt: p.userCreatedAt || p.createdAt,
        createdAt: p.createdAt || p.userCreatedAt,
        answerCreatedAt: p.answerCreatedAt,
        key: candidateKey({
          messageId: p.messageId,
          question: q,
          outlineIndex: p.outlineIndex,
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

  /** Collapse remount duplicates that share the same human prompt. */
  function dedupeTimelineByQuestion(list) {
    const out = [];
    for (const c of list || []) {
      const q = normBlob(c?.question);
      if (q.length >= 8) {
        const idx = out.findIndex((row) => {
          const rq = normBlob(row?.question);
          return rq && (rq === q || questionMatches(rq, q));
        });
        if (idx >= 0) {
          const prev = out[idx];
          out[idx] = {
            ...prev,
            ...c,
            question: preferCatalogQuestion(c.question, prev.question),
            text: (!c.pending && c.text) || prev.text,
            pending: c.text || prev.text ? undefined : c.pending || prev.pending,
            messageId:
              String(c.messageId || '').length >= String(prev.messageId || '').length
                ? c.messageId || prev.messageId
                : prev.messageId || c.messageId,
            node: c.node?.isConnected ? c.node : prev.node,
            questionNode: c.questionNode?.isConnected ? c.questionNode : prev.questionNode,
            outlineIndex: Number.isInteger(prev.outlineIndex) ? prev.outlineIndex : c.outlineIndex,
            order: Number.isInteger(prev.outlineIndex)
              ? prev.outlineIndex
              : Number.isInteger(prev.order)
                ? prev.order
                : c.order,
            key: prev.key || c.key || candidateKey(prev),
          };
          continue;
        }
      }
      out.push(c);
    }
    return out;
  }

  // Never scroll the host while harvesting — that is what blanks AI replies.
  async function sweepCandidates(adapter) {
    const route = location.pathname;
    if (route !== timelineRoute) resetTimelineMemory(route);

    const seedList = adapter.candidates?.() || [];
    const seed = seedList[0]?.node || document.body;
    const viewport = findScrollContainer(seed) || adapter.scrollContainer?.();
    const reverse = !!(viewport && isReverseScroller(viewport));

    timelineAccum = mergeMountedWindow(timelineAccum, seedList, reverse);

    const outline =
      (await fetchChatgptOutline(adapter)) ||
      (await fetchDshOutline(adapter)) ||
      (await fetchClaudeOutline(adapter)) ||
      (await fetchPerplexityOutline(adapter)) ||
      (await fetchDoubaoOutline(adapter)) ||
      (await fetchDeepseekOutline(adapter)) ||
      (await fetchYuanbaoOutline(adapter));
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
    list = list.filter((c) => {
      const raw = String(c?.question || '').trim();
      if (/^（续）|^\(续\)/.test(raw)) return false;
      return normBlob(raw).length >= 2;
    });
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
    marker.textContent = label || '•';
    const top = Math.max(8, Math.min(window.innerHeight - 40, r.top + 8));
    const left = Math.max(8, Math.min(window.innerWidth - 140, r.left + 8));
    marker.setAttribute(
      'style',
      [
        'position:fixed',
        'pointer-events:none',
        'z-index:2147483645',
        `top:${top}px`,
        `left:${left}px`,
        'padding:6px 10px',
        'border-radius:999px',
        'background:#235f38',
        'color:#fff',
        'font:600 12px system-ui,sans-serif',
        'box-shadow:0 8px 20px rgba(0,0,0,.18)',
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
    const gen = ++jumpGen;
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
      // Doubao v_list: calm reveal only (estimate + short scan). No remount thrash after.
      if (agentId === 'doubao' && tip.question) {
        // Attachment turns may still carry raw entities JSON from an older outline cache.
        tip.question = doubaoCatalogQuestion(tip.question) || tip.question;
        if (!silent) toast(L.jumping || L.loading || '…');
        await doubaoRevealRound(tip.question, tip);
        await frames(4);
      }

      const seed = tip.questionNode || tip.node || null;
      const viewport =
        (seed && findScrollContainer(seed)) ||
        adapterFor()?.scrollContainer?.() ||
        findScrollContainer(document.body);
      let live = resolveLiveCandidate(tip);
      if (!live?.node?.isConnected && agentId === 'doubao' && tip.question) {
        live = doubaoFindMountedTurn(tip.question);
      }
      if (!live?.node?.isConnected && agentId === 'deepseek' && tip.question) {
        live = deepseekFindMountedTurn(tip.question);
      }

      if (live?.node?.isConnected && tip.question && !questionMatches(live.question, tip.question)) {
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
      if (!live?.node?.isConnected && viewport && agentId !== 'doubao') {
        if (!silent) toast(L.jumping || L.loading || '…');
        live = await remountByQuestion(tip, viewport, gen);
      }

      if (gen !== jumpGen) return false;

      // After remount / round switch, re-harvest answer body into the catalog row.
      let refreshed =
        (adapterFor()?.id === 'perplexity'
          ? harvestPerplexityAnswer(tip.question)
          : null) ||
        resolveLiveCandidate(tip) ||
        (adapterFor()?.id === 'doubao' && tip.question
          ? doubaoFindMountedTurn(tip.question)
          : null) ||
        (adapterFor()?.id === 'deepseek' && tip.question
          ? deepseekFindMountedTurn(tip.question)
          : null) ||
        (adapterFor()?.candidates?.() || []).find(
          (x) => tip.question && questionMatches(x.question, tip.question) && !answerMissing(x),
        ) ||
        live;
      if (railIndex >= 0 && refreshed) {
        patchRailAnswer(railIndex, refreshed);
        if (catalogIsOpen()) {
          try {
            catalogCtl?.paintFocus?.(railIndex);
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
        return false;
      }

      const anchorLive =
        refreshed?.node?.isConnected || refreshed?.questionNode?.isConnected
          ? refreshed
          : live;
      // Homing target = user question (Kimi sibling / stored questionNode), not the answer.
      const qNode =
        (anchorLive.questionNode?.isConnected && anchorLive.questionNode) ||
        previousUserTurn(anchorLive.node) ||
        anchorLive.node;
      const node = await settleOntoQuestion(tip, qNode, viewport, gen);
      if (gen !== jumpGen) return false;
      if (!node) {
        if (!silent) toast(L.jumpFailed || L.missing || 'Jump failed');
        return false;
      }
      // One more hydrate after settle — answer often mounts a beat after the question.
      await frames(4);
      await new Promise((r) => setTimeout(r, 200));
      const after =
        (adapterFor()?.id === 'perplexity'
          ? harvestPerplexityAnswer(tip.question)
          : null) || resolveLiveCandidate(tip);
      if (railIndex >= 0 && after && !answerMissing(after)) {
        patchRailAnswer(railIndex, after);
        if (catalogIsOpen()) {
          try {
            catalogCtl?.paintFocus?.(railIndex);
          } catch {
            /* ignore */
          }
        }
      }
      if (!silent) toast(L.jumped || L.jumpHere || 'Jumped');
      paintJumpMarker(node, L.jumped || L.jumpHere || 'Here');
      return true;
    };

    run().catch(() => {
      if (gen === jumpGen && !silent) toast(L.jumpFailed || L.missing || 'Jump failed');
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
        .trim()
        .slice(0, 8000),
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
          text: text.slice(0, 8000),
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
        ].join(','),
      ),
    );
    let best = null;
    let bestScore = 0;
    let bestText = '';
    for (const el of nodes) {
      if (!el || !el.isConnected) continue;
      if (el.closest?.('.lookon-saved-host')) continue;
      if (el.closest?.('[data-testid="receive_message"]')) continue;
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
      const union = el.closest?.('[data-testid="union_message"], [class*="inner-item-"]') || el;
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
    for (let i = 0; sib && i < 5; i++, sib = sib.nextElementSibling) {
      const hit =
        sib.querySelector?.(
          '[data-testid="receive_message"], [data-message-role="assistant"]',
        ) ||
        (sib.matches?.('[data-testid="receive_message"], [data-message-role="assistant"]')
          ? sib
          : null);
      if (hit) {
        asst = hit.closest?.('[data-testid="union_message"], [class*="inner-item-"]') || hit;
        break;
      }
    }
    const asstBody =
      asst?.querySelector?.(
        '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, .markdown',
      ) || asst;
    const asstText = String(asstBody?.innerText || asstBody?.textContent || '').trim();
    return {
      questionNode,
      node: asst || questionNode,
      question: bestText.slice(0, 2000),
      text: asstText.slice(0, 8000),
      pending: asstText.length < 2 ? true : undefined,
    };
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
      text: asstText.slice(0, 8000),
      pending: asstText.length < 2 ? true : undefined,
    };
  }

  /**
   * Remount a Doubao virtual-list turn without thrashing the scrollbar.
   * Estimate by outline order, then a short one-way scan — never ping-pong for seconds.
   */
  async function doubaoRevealRound(question, tip) {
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

    const tryHit = () =>
      resolveLiveCandidate(tip || { question }) || doubaoFindMountedTurn(question);

    const settle = async (hit) => {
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

    // Light unpin only when we actually need to move (avoid entry-time jitter).
    try {
      sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true, cancelable: true }));
    } catch {
      /* ignore */
    }

    const view = Math.max(240, sc.clientHeight || 600);
    const step = view * 0.85;
    const total = Math.max(1, Number(tip?.total) || railRows.length || 1);
    const order = Number.isInteger(tip?.order)
      ? tip.order
      : Number.isInteger(tip?.outlineIndex)
        ? tip.outlineIndex
        : -1;
    const range = Math.max(0, (sc.scrollHeight || 0) - (sc.clientHeight || 0));
    if (range <= 0) {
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
    hit = tryHit();
    if (await settle(hit)) return true;

    // Short one-way scan around the estimate (up to ~8 steps each side) — no 12s ping-pong.
    const dirs = order >= total / 2 ? [-1, 1] : [1, -1];
    for (const dir of dirs) {
      for (let n = 1; n <= 8; n++) {
        const next = Math.max(0, Math.min(range, estimate + dir * n * step));
        try {
          if (typeof sc.scrollTo === 'function') sc.scrollTo({ top: next, behavior: 'auto' });
          else sc.scrollTop = next;
        } catch {
          sc.scrollTop = next;
        }
        await new Promise((r) => setTimeout(r, 90));
        hit = tryHit();
        if (await settle(hit)) return true;
        if ((dir < 0 && next <= 0) || (dir > 0 && next >= range)) break;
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
    // Silent auto-open only paints the rail — avoid covering the chat with the panel.
    if (!opts.silent) setLoading(true, labels().loading || '…');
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
        timelineAccum = rows.map((c) => ({ ...c, key: c.key || candidateKey(c) }));
        // Silent boot paints rail dots only — catalog preview opens on rail hover/focus.
        paintRail(rows, rows.length - 1, { silent: !!opts.silent });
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
        memoryAutoEnabled = changes.lookon_memory_auto_web.newValue !== false;
        if (memoryAutoEnabled && active) startMemoryWatch();
        else stopMemoryWatch();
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
    const scheduleHydrate = () => {
      if (hydrated || adapterFor()?.id !== 'perplexity') return;
      hydrated = true;
      setTimeout(() => {
        perplexityHydrateHistory().catch(() => {});
      }, 700);
    };
    const tryOnce = (attempt) => {
      if (gen !== railBootGen || !active) return;
      openTimeline({ silent: true, ...opts }).then((ok) => {
        if (gen !== railBootGen) return;
        const n = railRows.length;
        if (n > best) best = n;
        // Paint dots only — never auto-open catalog (hover/focus/explicit action only).
        if (attempt >= 8) {
          scheduleHydrate();
          return;
        }
        // Stop only after a few successful paints so outline can fill the missing turn.
        if (ok && n >= 1 && attempt >= 4 && n >= best) {
          scheduleHydrate();
          return;
        }
        setTimeout(() => tryOnce(attempt + 1), 700 + attempt * 350);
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
  // Include search so MiniMax /mavis?id=A → ?id=B still reboots the rail.
  const routeKey = () => `${location.pathname}${location.search || ''}`;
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
    if (route !== lastPath) {
      lastPath = route;
      resetTimelineMemory(location.pathname);
      markCurrentAgentVisited();
      try {
        paintFab();
      } catch {
        /* ignore */
      }
      bootRail();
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
          // Defer so Kimi/ChatGPT React trees finish hydrating, then mount the multi-dot rail.
          setTimeout(() => {
            try {
              paintFab();
            } catch {
              /* ignore */
            }
            bootRail();
            startMemoryWatch();
          }, 800);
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
