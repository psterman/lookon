(() => {
  // Isolated world only. Do not touch the page until saved:enable — and never mutate
  // React/Angular chat trees (that white-screens fragile SPAs).
  const bag = globalThis.LookonSavedAdapters || {};
  const adapters = () =>
    [bag.kimi, bag.chatgpt, bag.gemini, bag.deepseek, bag.doubao, bag.yuanbao].filter(Boolean);
  const adapterFor = (url = location.href) => adapters().find((a) => a.supports?.(url)) || null;
  if (!adapters().length) return;
  // After adapters exist: refuse re-entry (re-inject would stack intervals and upset themes).
  if (globalThis.__lookonSavedPage) return;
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

  function relatedInside(root, related) {
    if (!root || !related) return false;
    try {
      return root === related || root.contains(related);
    } catch {
      return false;
    }
  }

  const labels = () => {
    if (!LookonSavedStrings) return {};
    const exact = LookonSavedStrings[lang];
    const base = String(lang || '').split(/[-_]/)[0];
    return exact || LookonSavedStrings[base] || LookonSavedStrings.en || {};
  };

  /** Drop host chrome like「你说」/「Gemini 说」so tip UI can re-label from LookOn lang pack. */
  function stripSpeakerChrome(text) {
    return String(text || '')
      .replace(/^\s*(你说|您说|你說|您說|You(?:\s+said|\s+say)?)\s*[:：]?\s*/i, '')
      .replace(
        /^\s*([A-Za-z][\w.+-]{0,24}|[\u4e00-\u9fff]{1,16})\s*(说|說|says?|said)\s*[:：]?\s*/i,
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
      doubao: 'Doubao',
      yuanbao: 'Yuanbao',
    };
    if (map[id]) return map[id];
    return id ? id.charAt(0).toUpperCase() + id.slice(1) : 'AI';
  }

  function ensureUi() {
    if (ui?.host?.isConnected) return ui;
    if (!document.body) return null;
    // Homepage / non-chat: never mount hosts (SPA blank-screen risk).
    if (!adapterFor()) return null;
    // Tear orphan hosts (inject race / prior instance) so Kimi never stacks two rails.
    try {
      document.querySelectorAll('.lookon-saved-host').forEach((n) => {
        if (n !== ui?.host) n.remove();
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
    host.setAttribute(
      'style',
      'position:fixed;inset:0;width:auto;height:auto;z-index:2147483646;pointer-events:none;background:transparent;border:0;margin:0;padding:0;',
    );
    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host { font: 13px/1.4 system-ui, -apple-system, sans-serif; color: #1c3224; }
      * { box-sizing: border-box; }
      .fab, .fab-wrap, .fab-menu, .panel, .toast, .load, .rail, .tip,
      .tip-side, .tip-head, .tip-save-all, .tip-catalog, .tip-row, .tip-acts, .tip-acts button, .tip-ask {
        pointer-events: auto;
      }
      .shell {
        position: fixed; right: 4px; bottom: 88px;
        display: flex; flex-direction: column; align-items: flex-end; gap: 10px;
      }
      .fab-wrap { position: relative; width: 40px; height: 40px; }
      .fab {
        display: inline-flex; align-items: center; justify-content: center;
        width: 40px; height: 40px; padding: 0;
        border-radius: 999px; border: 0; cursor: pointer;
        background: transparent; overflow: visible;
        filter: drop-shadow(0 2px 4px rgba(15,40,25,.28));
      }
      .fab svg { width: 40px; height: 40px; display: block; pointer-events: none; }
      .fab:focus-visible { outline: 3px solid #9ad0ad; outline-offset: 2px; }
      .fab[disabled] { opacity: .65; }
      .fab-menu {
        display: none; position: absolute; bottom: 48px; right: 0;
        flex-direction: column; gap: 4px; padding: 6px; min-width: 148px;
        border-radius: 12px; background: #111827; color: #fff;
        box-shadow: 0 8px 24px rgba(0,0,0,.28); z-index: 4;
      }
      .fab-menu.is-on { display: flex; }
      .fab-menu.is-on { animation: lookon-menu-in .22s cubic-bezier(.22,1,.36,1); transform-origin: bottom right; }
      .fab-menu.is-on button { animation: lookon-command-in .24s both cubic-bezier(.22,1,.36,1); }
      .fab-menu.is-on button:nth-child(2) { animation-delay: .025s; }
      .fab-menu.is-on button:nth-child(3) { animation-delay: .05s; }
      .fab-menu.is-on button:nth-child(4) { animation-delay: .075s; }
      .fab-menu.is-on button:nth-child(5) { animation-delay: .1s; }
      @keyframes lookon-menu-in { from { opacity: 0; transform: translateY(6px) scale(.96); } to { opacity: 1; transform: none; } }
      @keyframes lookon-command-in { from { opacity: 0; transform: translateX(7px); } to { opacity: 1; transform: none; } }
      @media (prefers-reduced-motion: reduce) { .fab-menu.is-on, .fab-menu.is-on button { animation: none; } }
      .fab-menu button {
        appearance: none; border: 0; border-radius: 8px; padding: 8px 10px; cursor: pointer;
        background: #1f2937; color: #fff; font: 600 12px system-ui, sans-serif;
        text-align: left; white-space: nowrap;
        transition: background .18s ease, color .18s ease, border-color .18s ease, transform .12s ease;
      }
      .fab-menu button:hover { background: #374151; }
      .fab-menu button:active { transform: scale(.98); }
      .fab-menu button.is-import {
        background: #374151; color: #fff; font-weight: 700; box-shadow: inset 3px 0 0 #9ca3af;
      }
      .fab-menu button.is-import:hover { background: #4b5563; }
      .fab-menu button.is-catalog-command { background: #374151; color: #f9fafb; box-shadow: inset 3px 0 0 #9ca3af; }
      .fab-menu button.is-catalog-command::after { content: 'AI'; float: right; margin-left: 12px; color: #d1d5db; font-size: 10px; font-weight: 700; letter-spacing: .04em; }
      .fab-menu button.is-muted { opacity: .85; font-weight: 500; }
      .fab-menu button.is-plus { text-align: center; font-size: 16px; font-weight: 700; line-height: 1; padding: 6px 10px; }
      /* FAB menu follows lookon_appearance (default light). Neutral — no green fills. */
      :host(.is-fab-light) .fab-menu {
        background: #fff; color: #111827;
        border: 1px solid #e5e7eb; box-shadow: 0 8px 24px rgba(15,23,42,.12);
      }
      :host(.is-fab-light) .fab-menu button {
        background: #f3f4f6; color: #111827;
      }
      :host(.is-fab-light) .fab-menu button:hover { background: #e5e7eb; }
      :host(.is-fab-light) .fab-menu button.is-import {
        background: #fff; color: #111827; border: 1px solid #d1d5db; box-shadow: inset 3px 0 0 #6b7280;
      }
      :host(.is-fab-light) .fab-menu button.is-import:hover { background: #f9fafb; }
      :host(.is-fab-light) .fab-menu button.is-catalog-command {
        background: #fff; color: #111827; border: 1px solid #d1d5db; box-shadow: inset 3px 0 0 #6b7280;
      }
      :host(.is-fab-light) .fab-menu button.is-catalog-command::after { color: #6b7280; }
      :host(.is-fab-light) .fab-prompts { background: #f9fafb; }
      :host(.is-fab-light) .fab-prompts-empty { color: #6b7280; }
      :host(.is-fab-light) .fab-float-ask {
        background: #fff; color: #111827; border: 1px solid #e5e7eb;
        box-shadow: 0 8px 24px rgba(15,23,42,.12);
      }
      :host(.is-fab-light) .fab-float-quote { color: #6b7280; }
      :host(.is-fab-light) .fab-float-input {
        background: #f9fafb; color: #111827; border: 1px solid #e5e7eb;
      }
      :host(.is-fab-light) .fab-float-input::placeholder { color: #9ca3af; }
      .fab-prompts {
        display: flex; flex-direction: column; gap: 3px; margin: 2px 0 0; padding: 4px;
        border-radius: 8px; background: #0b1220;
      }
      .fab-prompts[hidden] { display: none !important; }
      .fab-prompts button { font-weight: 500; padding: 7px 9px; }
      .fab-prompts-empty { padding: 6px 8px; color: #9ca3af; font-size: 11px; }
      .fab-float-ask {
        display: none; position: absolute; bottom: 48px; right: 0; width: min(280px, 72vw);
        flex-direction: column; gap: 8px; padding: 10px; border-radius: 12px;
        background: #111827; color: #fff; box-shadow: 0 8px 24px rgba(0,0,0,.28); z-index: 5;
      }
      .fab-float-ask.is-on { display: flex; }
      .fab-float-quote {
        font-size: 11px; line-height: 1.35; color: #9ca3af; border-left: 2px solid #6ee7a0;
        padding: 2px 0 2px 8px; max-height: 2.7em; overflow: hidden;
      }
      .fab-float-row { display: flex; gap: 6px; align-items: center; }
      .fab-float-input {
        flex: 1; min-width: 0; appearance: none; border: 0; border-radius: 8px; padding: 8px 10px;
        background: #1f2937; color: #fff; font: 12px/1.3 system-ui, sans-serif;
      }
      .fab-float-input::placeholder { color: #9ca3af; }
      .fab-float-send {
        appearance: none; border: 0; border-radius: 8px; padding: 8px 10px; cursor: pointer;
        background: #15803d; color: #fff; font: 600 12px system-ui, sans-serif; white-space: nowrap;
      }
      /* Workbuddy-style side pills — high contrast on ChatGPT dark canvas. */
      .rail {
        position: fixed; top: 50%; right: 8px; transform: translateY(-50%);
        display: flex; flex-direction: column; align-items: flex-end; gap: 10px;
        max-height: min(72vh, 560px); overflow-y: auto; overflow-x: visible;
        padding: 14px 6px 14px 14px; scrollbar-width: none;
        z-index: 3;
      }
      .rail::-webkit-scrollbar { display: none; }
      .rail[hidden] { display: none !important; }
      .rail-dot {
        appearance: none; border: 0; background: transparent; padding: 5px 3px;
        cursor: pointer; display: grid; place-items: center; min-height: 20px;
      }
      .rail-dot i {
        display: block; width: 12px; height: 3px; border-radius: 999px;
        background: rgba(255,255,255,.38);
        box-shadow: 0 0 0 1px rgba(0,0,0,.25);
        transform-origin: right center;
        transition:
          height .22s ease,
          background-color .22s ease,
          opacity .2s ease,
          transform .28s cubic-bezier(.22,1,.36,1),
          box-shadow .28s ease;
      }
      .rail-dot:hover i, .rail-dot.is-peek i {
        width: 17px; height: 3.5px; background: rgba(255,255,255,.72);
        transform: scaleX(1.05);
      }
      .rail-dot.is-ready i {
        width: 20px; height: 4px; background: #9ad0ad;
        box-shadow: 0 0 0 3px rgba(154,208,173,.28);
      }
      .rail-dot.is-on i {
        width: 24px; height: 5px; background: #e8f6ec;
        box-shadow: 0 0 0 4px rgba(35,95,56,.45);
      }
      /* Light canvas (host class toggled from page theme). */
      :host(:not(.is-dark)) .rail-dot i {
        background: rgba(28,50,36,.32);
        box-shadow: none;
      }
      :host(:not(.is-dark)) .rail-dot:hover i,
      :host(:not(.is-dark)) .rail-dot.is-peek i {
        background: rgba(28,50,36,.55);
      }
      :host(:not(.is-dark)) .rail-dot.is-ready i {
        background: #3d6a4c;
        box-shadow: 0 0 0 3px rgba(35,95,56,.12);
      }
      :host(:not(.is-dark)) .rail-dot.is-on i {
        background: #1c3224;
        box-shadow: 0 0 0 4px rgba(35,95,56,.16);
      }
      .rail-dot:focus-visible { outline: none; }
      .rail-dot:focus-visible i {
        box-shadow: 0 0 0 3px #9ad0ad;
      }
      .rail-dot.is-jumping i {
        animation: lookon-rail-pulse .55s cubic-bezier(.22,1,.36,1);
      }
      @keyframes lookon-rail-pulse {
        0% { transform: scaleX(.7); }
        45% { transform: scaleX(1.35); }
        100% { transform: scaleX(1); }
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
        content: ''; position: absolute; left: 100%; top: -10px; bottom: -10px;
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
      /* Catalog + left detail pane: full Q&A reflow left of the directory list. */
      .tip.is-catalog {
        right: 28px; top: 50%;
        width: min(760px, 90vw); max-width: min(760px, 90vw);
        max-height: min(78vh, 640px); padding: 0;
        display: flex; flex-direction: row; align-items: stretch; gap: 0;
        overflow: hidden;
      }
      .tip-detail {
        flex: 1 1 56%; min-width: 0; overflow-y: auto; overflow-x: hidden;
        padding: var(--cat-pad, 14px) calc(var(--cat-pad, 14px) + 2px) calc(var(--cat-pad, 14px) + 2px);
        text-align: left;
        background: #f7faf8; border-right: 1px solid #d7e4da;
        scrollbar-width: thin;
        scrollbar-color: transparent transparent;
        transition: scrollbar-width .12s ease;
      }
      .tip-detail::-webkit-scrollbar { width: 6px; transition: width .12s ease; }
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
      .tip-detail.is-scroll-grab::-webkit-scrollbar { width: 3px; }
      .tip-detail.is-scroll-grab {
        scrollbar-width: thin;
        scrollbar-color: rgba(90,114,98,.62) transparent;
      }
      .tip-detail.is-scroll-grab::-webkit-scrollbar-thumb {
        background: rgba(90,114,98,.62);
      }
      /* Left detail = same typography language as tip-row, driven by catalog style vars. */
      .tip-detail-q {
        margin: 0 0 12px;
        font: 650 calc(var(--cat-fs, 12.5px) + 1.5px)/var(--cat-lh, 1.45) system-ui, sans-serif;
        color: #243b2c; text-indent: var(--cat-indent, 0px);
        white-space: pre-wrap; word-break: break-word;
      }
      .tip-detail-a {
        margin: 0;
        font: 400 var(--cat-fs, 12.5px)/calc(var(--cat-lh, 1.45) + 0.1) system-ui, sans-serif;
        color: #5f7464; text-indent: var(--cat-indent, 0px);
        white-space: pre-wrap; word-break: break-word;
      }
      :host([data-cat-display="compact"]) .tip-detail {
        padding: calc(var(--cat-pad, 14px) * 0.7) calc(var(--cat-pad, 14px) * 0.8);
      }
      :host([data-cat-display="compact"]) .tip-detail-q { margin-bottom: 8px; }
      :host([data-cat-display="detail"]) .tip-detail {
        padding: calc(var(--cat-pad, 14px) * 1.15) calc(var(--cat-pad, 14px) + 4px);
      }
      :host([data-cat-display="detail"]) .tip-detail-q { margin-bottom: 14px; }
      .tip-detail-empty {
        margin: 0; font: 12px/1.45 system-ui, sans-serif; color: #8a9b8e;
      }
      .tip-side {
        flex: 0 0 min(300px, 42%); width: min(300px, 42vw);
        display: flex; flex-direction: column; gap: 8px;
        padding: 10px 10px 12px; min-height: 0; max-height: min(78vh, 640px);
        box-sizing: border-box;
      }
      .tip-head {
        display: flex; align-items: center; justify-content: space-between;
        gap: 8px; margin: 0 4px 4px;
      }
      .tip.is-catalog .tip-kicker { margin: 0; text-align: left; flex: 1; min-width: 0; }
      .tip-save-all {
        flex: none; min-height: 28px; padding: 4px 10px; border-radius: 8px;
        border: 1px solid #2f7a45; background: #e8f6ec; color: #1f5a32;
        font: 600 11px/1.2 system-ui, sans-serif; cursor: pointer;
      }
      .tip-save-all:disabled { opacity: .65; cursor: wait; }
      .tip-acts { flex-wrap: wrap; }
      .tip-acts button { font-size: 11px; padding: 4px 7px; }
      .tip-catalog {
        display: flex; flex-direction: column; gap: 4px;
        flex: 1 1 auto; min-height: 0;
        max-height: none; overflow-y: auto; overflow-x: hidden;
        padding: 2px 6px 2px 2px;
        scrollbar-width: thin;
        scrollbar-color: transparent transparent;
      }
      .tip-catalog::-webkit-scrollbar { width: 6px; transition: width .12s ease; }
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
      .tip-catalog.is-scroll-grab::-webkit-scrollbar { width: 3px; }
      .tip-catalog.is-scroll-grab {
        scrollbar-color: rgba(90,114,98,.62) transparent;
      }
      .tip-catalog.is-scroll-grab::-webkit-scrollbar-thumb {
        background: rgba(90,114,98,.62);
      }
      /* Floating-bar rows: fixed look — catalog style vars must not spill here. */
      .tip-row {
        appearance: none; border: 0; background: transparent; cursor: pointer;
        display: flex; flex-direction: column; align-items: stretch; gap: 4px;
        width: 100%; text-align: right;
        padding: 8px 10px; border-radius: 10px;
        color: #5a7262;
      }
      .tip-row-turn {
        font: 600 10px/1.2 system-ui, sans-serif; color: #8a9b8e;
        letter-spacing: .02em;
      }
      .tip-row-q {
        margin: 0; font: 650 12.5px/1.4 system-ui, sans-serif; color: #243b2c;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
        overflow: hidden; white-space: pre-wrap; word-break: break-word;
      }
      .tip-row-a {
        margin: 0; font: 400 11.5px/1.45 system-ui, sans-serif; color: #5f7464;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
        overflow: hidden; white-space: pre-wrap; word-break: break-word;
      }
      .tip-row.is-on .tip-row-q, .tip-row.is-peek .tip-row-q {
        -webkit-line-clamp: 3; color: #1c3224;
      }
      .tip-row.is-on .tip-row-a, .tip-row.is-peek .tip-row-a {
        -webkit-line-clamp: 5; color: #3d5646;
      }
      .tip-row .tip-acts { margin-top: 4px; }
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
      if (tipHideTimer) {
        clearTimeout(tipHideTimer);
        tipHideTimer = 0;
      }
    });
    tip.addEventListener('pointerleave', (e) => {
      if (relatedInside(rail, e.relatedTarget)) return;
      hideTip(180);
    });
    shell.append(panel, load, fabWrap);
    root.append(style, shell, rail, tip);
    document.body.append(host);
    ui = { host, root, fab, fabWrap, fabMenu, panel, load, rail, tip, shell };
    applyCatalogStyle();
    syncRailTheme();
    syncFabAppearance();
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
    if (tipHideTimer) {
      clearTimeout(tipHideTimer);
      tipHideTimer = 0;
    }
    if (ui) {
      try {
        ui.host.remove();
      } catch {
        /* ignore */
      }
      ui = null;
    }
  }

  function hideTip(delay = 0) {
    if (tipHideTimer) clearTimeout(tipHideTimer);
    tipHideTimer = 0;
    const tip = ui?.tip;
    if (!tip) return;
    const go = () => {
      tip.classList.remove('is-on', 'is-catalog');
      tip.hidden = true;
      tip.replaceChildren();
      railTipIndex = -1;
    };
    if (delay > 0) tipHideTimer = setTimeout(go, delay);
    else go();
  }

  function firstSentence(text, max = 72) {
    const raw = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!raw) return '';
    const cut = raw.search(/[。！？.!?\n]/);
    // Full first sentence keeps its terminator; ellipsis only when max-clipped.
    if (cut >= 0 && cut < max) {
      return raw.slice(0, cut + (/[。！？.!?]/.test(raw[cut]) ? 1 : 0));
    }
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
    const turn = c.dims?.turn;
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
    const qRaw = stripSpeakerChrome(c.question) || L.unknownQuestion || '';
    qEl.textContent = expanded ? clipPreview(qRaw, 160) : firstSentence(qRaw, 72);

    let aEl = row.querySelector('.tip-row-a');
    const aText = answerPreview(
      { ...c, text: stripSpeakerChrome(c.text), question: stripSpeakerChrome(c.question) },
      expanded ? 220 : 100,
    );
    if (aText) {
      if (!aEl) {
        aEl = document.createElement('p');
        aEl.className = 'tip-row-a';
        qEl.after(aEl);
      }
      aEl.textContent = aText;
    } else if (aEl) {
      aEl.remove();
    }

    // Full Q&A lives in the left tip-detail pane — no native title tooltip.
    row.removeAttribute('title');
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
          hideTip();
        },
      },
      translate: {
        labelKey: 'cmdTranslate',
        label: L.cmdTranslate || '翻译',
        run: async () => {
          await runtimeFab('translate');
          hideTip();
        },
      },
      shot: {
        labelKey: 'cmdScreenshot',
        label: L.cmdScreenshot || '截图',
        run: async () => {
          await runtimeFab('screenshot');
          hideTip();
        },
      },
      ask: {
        labelKey: 'cmdAsk',
        label: L.cmdAsk || '提问',
        run: async () => {
          await runtimeFab('ask');
          hideTip();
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
            hideTip();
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

  /** Memory-only catalog of every turn's first sentence — no network, no DOM harvest. */
  function showCatalogPeek(focusIndex) {
    const box = ensureUi();
    const tip = box?.tip;
    if (!tip || !railRows.length) return;
    if (tipHideTimer) {
      clearTimeout(tipHideTimer);
      tipHideTimer = 0;
    }
    const L = labels();
    const focus = focusIndex >= 0 ? focusIndex : railActive;
    railTipIndex = focus;
    tip.classList.add('is-catalog');
    tip.style.top = '50%';

    const head = document.createElement('div');
    head.className = 'tip-head';
    const kicker = document.createElement('p');
    kicker.className = 'tip-kicker';
    kicker.textContent = fill(L.timelineCount || L.pickAnswer || '{n}', {
      n: railRows.length,
    });
    const saveAll = document.createElement('button');
    saveAll.type = 'button';
    saveAll.className = 'tip-save-all';
    saveAll.textContent = L.saveAll || '全部收藏';
    saveAll.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (tipHideTimer) {
        clearTimeout(tipHideTimer);
        tipHideTimer = 0;
      }
    });
    saveAll.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      saveAll.disabled = true;
      try {
        const adapter = adapterFor();
        if (!adapter) throw Error('unsupported');
        // Prefer a fresh harvest so virtualized-off turns still carry answer text.
        let source = railRows;
        try {
          const live = adapter.candidates?.() || [];
          if (live.length) source = live;
        } catch {
          /* keep railRows */
        }
        const list = source
          .map((c) => {
            try {
              return wireRecord(adapter, c);
            } catch {
              return null;
            }
          })
          .filter((r) => r && r.answer);
        if (!list.length) throw Error('empty');
        const out = await runtimeSend({
          type: 'saved:saveBatch',
          createFolder: true,
          folderTitle: document.title || '',
          sourceUrl: location.href,
          records: list,
        });
        if (!out?.ok) throw Error(out?.error || 'failed');
        toast(
          fill(L.batchSaved || '已收藏 {added} 条', {
            added: out.added ?? 0,
            skipped: out.skipped ?? 0,
          }),
        );
      } catch (err) {
        toast(L[err.message] || L.failed || 'Failed');
      } finally {
        saveAll.disabled = false;
      }
    });
    head.append(kicker, saveAll);

    const catalog = document.createElement('div');
    catalog.className = 'tip-catalog';
    catalog.setAttribute('role', 'listbox');
    catalog.setAttribute('aria-label', L.pickAnswer || L.saveLatest || 'Timeline');
    bindLightScroll(catalog);

    let askFocusIdx = focus;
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
        if (out.panelOpened !== false) hideTip();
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
        hideTip();
      }
    });
    askInput.addEventListener('click', (e) => e.stopPropagation());
    ask.append(askInput, askSend);

    const detail = document.createElement('div');
    detail.className = 'tip-detail';
    detail.setAttribute('role', 'article');
    detail.setAttribute('aria-label', L.pickAnswer || '问答预览');
    bindLightScroll(detail);

    const paintDetail = (idx) => {
      const c = railRows[idx];
      detail.replaceChildren();
      if (!c) return;
      const qBody = stripSpeakerChrome(String(c.question || '').replace(/\r\n/g, '\n'));
      const aBody = stripSpeakerChrome(String(c.text || '').replace(/\r\n/g, '\n'));
      const you = L.youSaid || 'You';
      const ai = fill(L.aiSaid || '{name}', { name: agentDisplayName() });
      const q = document.createElement('p');
      q.className = 'tip-detail-q';
      q.textContent = qBody ? `${you}\n${qBody}` : you + '\n' + (L.unknownQuestion || '…');
      detail.append(q);
      if (aBody && aBody !== qBody) {
        const a = document.createElement('p');
        a.className = 'tip-detail-a';
        a.textContent = `${ai}\n${aBody}`;
        detail.append(a);
      } else {
        const empty = document.createElement('p');
        empty.className = 'tip-detail-empty';
        empty.textContent = c.pending ? '…' : L.noAnswer || 'No answer text yet';
        detail.append(empty);
      }
    };

    const paintPeekFocus = (idx) => {
      askFocusIdx = idx;
      catalog.querySelectorAll('.tip-row').forEach((el) => {
        const i = Number(el.dataset.railI);
        const on = i === railActive;
        const peek = i === idx && i !== railActive;
        el.classList.toggle('is-on', on);
        el.classList.toggle('is-peek', peek);
        fillCatalogRowBody(el, railRows[i], on || peek);
      });
      clearCatalogRowActs(catalog);
      const row = catalog.querySelector(`.tip-row[data-rail-i="${idx}"]`);
      const c = railRows[idx];
      if (row && c) mountCatalogRowActs(row, c);
      paintDetail(idx);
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
        setRailClasses(railActive, i);
        paintPeekFocus(i);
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
    tip.replaceChildren(detail, side);
    paintPeekFocus(focus);
    tip.hidden = false;
    requestAnimationFrame(() => {
      tip.classList.add('is-on');
      try {
        focusBtn?.scrollIntoView({ block: 'nearest' });
      } catch {
        /* ignore */
      }
    });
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
    if (tipHideTimer) {
      clearTimeout(tipHideTimer);
      tipHideTimer = 0;
    }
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
    rail.querySelectorAll('.rail-dot').forEach((btn) => {
      const i = Number(btn.dataset.railI);
      btn.classList.toggle('is-on', i === activeIndex);
      btn.classList.toggle('is-peek', i === peekIndex && i !== activeIndex);
      btn.classList.toggle('is-ready', i === readyIndex && i !== activeIndex);
      btn.setAttribute('aria-current', i === activeIndex ? 'true' : 'false');
    });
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
    hideTip();
    if (opts.jump !== false) jumpToCandidate(c, { silent: !!opts.silent });
    ui?.panel?.querySelectorAll('.pick').forEach((el, i) => {
      el.classList.toggle('is-on', i === index);
    });
  }

  function paintRail(rows, activeIndex = -1) {
    const box = ensureUi();
    if (!box?.rail) return;
    syncRailTheme();
    railRows = Array.isArray(rows) ? rows : [];
    railActive = activeIndex >= 0 ? activeIndex : railRows.length ? railRows.length - 1 : -1;
    const rail = box.rail;
    rail.replaceChildren();
    if (!railRows.length) {
      rail.hidden = true;
      hideTip();
      return;
    }
    rail.hidden = false;
    rail.setAttribute('aria-label', labels().saveLatest || labels().pickAnswer || 'Timeline');
    railRows.forEach((c, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rail-dot' + (i === railActive ? ' is-on' : '');
      btn.dataset.railI = String(i);
      btn.setAttribute('aria-label', (c.question || labels().unknownQuestion || `Turn ${i + 1}`).slice(0, 80));
      btn.innerHTML = '<i aria-hidden="true"></i>';
      let readyTimer = 0;
      btn.addEventListener('pointerenter', () => {
        // Peek pill now; linger opens catalog list (no separate article-only float).
        setRailClasses(railActive, i);
        clearTimeout(readyTimer);
        readyTimer = setTimeout(() => {
          setRailClasses(railActive, -1, i);
          showCatalogPeek(i);
        }, 380);
      });
      btn.addEventListener('pointerleave', (e) => {
        clearTimeout(readyTimer);
        if (relatedInside(ui?.tip, e.relatedTarget)) return;
        setRailClasses(railActive);
        hideTip(280);
      });
      btn.addEventListener('focus', () => {
        setRailClasses(railActive, -1, i);
        showCatalogPeek(i);
      });
      btn.addEventListener('blur', (e) => {
        if (relatedInside(ui?.tip, e.relatedTarget)) return;
        setRailClasses(railActive);
        hideTip(180);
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

  /** Kimi stores the assistant bubble as candidate.node — user prompt is the previous sibling. */
  function previousUserTurn(node) {
    if (!node) return null;
    try {
      // Already on / inside the user prompt — do not walk to an earlier turn.
      if (node.matches?.('.chat-content-item-user, .segment-user')) return node;
      const nestedUser = node.closest?.('.chat-content-item-user, .segment-user');
      if (
        nestedUser &&
        !node.matches?.('.chat-content-item-assistant, .segment-assistant') &&
        !node.closest?.('.chat-content-item-assistant, .segment-assistant')
      ) {
        return nestedUser;
      }
      const assist =
        (node.matches?.('.chat-content-item-assistant, .segment-assistant') && node) ||
        node.closest?.('.chat-content-item-assistant, .segment-assistant');
      const start =
        assist || node.closest?.('.chat-content-item, .segment') || node;
      let prev = start.previousElementSibling;
      for (let i = 0; prev && i < 8; i++, prev = prev.previousElementSibling) {
        if (prev.matches?.('.chat-content-item-user, .segment-user')) return prev;
        const inner = prev.querySelector?.('.chat-content-item-user, .segment-user');
        if (inner) return inner;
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
            '.chat-content-item-assistant',
            '.chat-content-item',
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
        if (Number.isInteger(c.order)) {
          const byOrder = hits.find((x) => x.order === c.order);
          if (byOrder) return byOrder;
        }
      }
    }
    if (c.messageId) {
      const byId = list.find((x) => x.messageId && x.messageId === c.messageId && x.node?.isConnected);
      if (byId && (!qNeedle || questionMatches(byId.question, qNeedle) || !byId.question)) return byId;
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
    if (c?.messageId && String(c.messageId).length >= 8) return `id:${c.messageId}`;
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
      question: live.question || prev.question,
      messageId: live.messageId || prev.messageId,
      turnIndex: Number.isFinite(live.turnIndex) ? live.turnIndex : prev.turnIndex,
      outlineIndex: Number.isFinite(live.outlineIndex) ? live.outlineIndex : prev.outlineIndex,
      pending: live.pending && prev.pending ? true : live.pending && !prev.text ? true : undefined,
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
    const start = mapping?.[nodeId]?.children;
    if (!Array.isArray(start)) return '';
    const queue = [...start];
    const seen = new Set();
    let best = '';
    while (queue.length && seen.size < 80) {
      const id = queue.shift();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const msg = mapping[id]?.message;
      if (msg?.author?.role === 'assistant') {
        const text = chatgptMessageText(msg).trim();
        if (text.length > best.length) best = text;
      }
      const children = mapping[id]?.children;
      if (Array.isArray(children)) queue.push(...children);
    }
    return best;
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

  // Authoritative oldest→newest user prompts from ChatGPT's own conversation graph.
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
          stack.push({
            question: label,
            answer: chatgptAnswerForNode(nodeId, mapping),
            messageId: String(msg.id || nodeId),
            outlineIndex: -1,
            attachmentOnly: question.length < 2 || undefined,
          });
        }
        nodeId = node.parent;
      }
      const prompts = stack.reverse().map((p, i) => ({ ...p, outlineIndex: i }));
      outlineCache = { route, prompts, at: Date.now() };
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
        if (Number.isInteger(c?.outlineIndex) && c.outlineIndex === p.outlineIndex) return true;
        const pq = normBlob(p.question);
        if (q && pq && q === pq) return true;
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
      if (hitIdx >= 0) {
        used.add(hitIdx);
        const hit = liveList[hitIdx];
        // Prefer outline user messageId — live often carries the assistant id.
        const messageId = p.messageId || hit.messageId;
        return {
          ...hit,
          question: hit.question || p.question,
          text: (!hit.text || hit.pending) && p.answer ? p.answer : hit.text,
          pending: p.answer ? undefined : hit.pending,
          outlineIndex: p.outlineIndex,
          messageId,
          key: candidateKey({
            messageId,
            question: hit.question || p.question,
            outlineIndex: p.outlineIndex,
            turnIndex: hit.turnIndex,
          }),
        };
      }
      // Unmounted / not yet scanned — still show so the timeline is not short one.
      return {
        question: p.question,
        text: p.answer || (p.attachmentOnly ? p.question : ''),
        messageId: p.messageId,
        outlineIndex: p.outlineIndex,
        pending: p.answer ? undefined : true,
        node: null,
        order: p.outlineIndex,
        key: candidateKey({
          messageId: p.messageId,
          question: p.question,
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
      ordered.push({
        ...c,
        outlineIndex: Number.isFinite(c.outlineIndex) ? c.outlineIndex : ordered.length,
        key: c.key || candidateKey(c),
      });
    });
    return ordered;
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

    const outline = await fetchChatgptOutline(adapter);
    let list;
    if (outline?.length) {
      // Full prompt list from the API, then overlay whatever is mounted.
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
    let estimate = range * 0.5;
    if (Number.isInteger(tip.order) && tip.total > 1) {
      estimate = (range * tip.order) / Math.max(1, tip.total - 1);
    } else if (Number.isFinite(tip.outlineIndex) && tip.total > 1) {
      estimate = (range * tip.outlineIndex) / Math.max(1, tip.total - 1);
    } else if (Number.isFinite(tip.turnIndex) && tip.turnIndex >= 0) {
      estimate = Math.min(range, tip.turnIndex * view * 0.75);
    }

    for (let hop = 0; hop < 10; hop++) {
      if (gen != null && gen !== jumpGen) return null;
      const live = resolveLiveCandidate(tip);
      if (live?.node?.isConnected) return live;

      // Bracket using the grow-only list indexes, not live DOM order
      // (ChatGPT column-reverse puts newest first in the DOM).
      const tipOrder = Number.isInteger(tip.order) ? tip.order : tip.outlineIndex;
      const tipKey = candidateKey(tip);
      if (Number.isInteger(tipOrder) && timelineAccum.length) {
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
      const step = view * 0.85;
      const next =
        Math.abs(delta) > step * 1.2 ? cur + Math.sign(delta || 1) * step : clamped;
      await forceScrollTo(viewport, next);
      if (next <= lo + 1) lo = Math.min(lo + view * 0.25, hi);
      else if (next >= hi - 1) hi = Math.max(hi - view * 0.25, lo);
    }
    return resolveLiveCandidate(tip);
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
    const gen = ++jumpGen;
    const tip = {
      messageId: c?.messageId || null,
      text: c?.text || '',
      question: c?.question || '',
      order: c?.order,
      total: c?.total,
      turnIndex: c?.turnIndex,
      outlineIndex: c?.outlineIndex,
      node: c?.node || null,
      questionNode: c?.questionNode || null,
    };

    const run = async () => {
      const seed = tip.questionNode || tip.node || document.body;
      const viewport = findScrollContainer(seed) || adapterFor()?.scrollContainer?.();
      let live = resolveLiveCandidate(tip);

      if (live?.node?.isConnected && tip.question && !questionMatches(live.question, tip.question)) {
        live = null;
      }

      // Prefer still-mounted handle over scrolling the virtual list.
      if (!live?.node?.isConnected && tip.node?.isConnected) {
        const blob = normBlob(tip.node.innerText || tip.node.textContent);
        const q = normBlob(tip.question);
        if (!q || blob === q || (q.length >= 12 && blob.includes(q.slice(0, 32))) || (q.length < 12 && blob.includes(q))) {
          live = tip;
        }
      }

      if (!live?.node?.isConnected && viewport) {
        if (!silent) toast(L.jumping || L.loading || '…');
        live = await remountByQuestion(tip, viewport, gen);
      }

      if (gen !== jumpGen) return false;
      if (!live?.node?.isConnected) {
        if (!silent) toast(L.jumpFailed || L.missing || 'Jump failed');
        return false;
      }

      // Homing target = user question (Kimi sibling / stored questionNode), not the answer.
      const qNode =
        (live.questionNode?.isConnected && live.questionNode) ||
        previousUserTurn(live.node) ||
        live.node;
      const node = await settleOntoQuestion(tip, qNode, viewport, gen);
      if (gen !== jumpGen) return false;
      if (!node) {
        if (!silent) toast(L.jumpFailed || L.missing || 'Jump failed');
        return false;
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
        const rows = list.map((c, i) => ({
          ...c,
          order: i,
          outlineIndex: Number.isFinite(c.outlineIndex) ? c.outlineIndex : i,
          total: list.length,
          scrollHint: undefined,
          dims: { ...(c.dims || {}), turn: i + 1 },
        }));
        timelineAccum = rows.map((c) => ({ ...c, key: c.key || candidateKey(c) }));
        paintRail(rows, rows.length - 1);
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

  let catalogStyle = { fontSize: 12.5, lineHeight: 1.4, pad: 10, indent: 0, display: 'normal' };

  function normalizeCatalogStyleLocal(raw) {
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

  function applyCatalogStyle() {
    const host = ui && ui.host;
    if (!host) return;
    const st = catalogStyle;
    host.style.setProperty('--cat-fs', `${st.fontSize}px`);
    host.style.setProperty('--cat-lh', String(st.lineHeight));
    host.style.setProperty('--cat-pad', `${st.pad}px`);
    host.style.setProperty('--cat-indent', `${st.indent}px`);
    host.dataset.catDisplay = st.display;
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
    fab.title = '过目：悬停菜单 · 点击开侧栏';
    syncFabAppearance();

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
      else if (act === 'configure') runtimeFab('tpl_new');
    };

    mk(L.importTpl || '导入模板', () => runAct('import_tpl'), { cls: 'is-import' });

    fabShortcutIds.forEach((act) => {
      if (act === 'prompts') return;
      mk(fabActLabel(act, L), () => runAct(act), { catalog: act === 'timeline' });
    });

    if (fabShortcutIds.includes('prompts')) {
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

    const plusBtn = mk('+', () => runAct('configure'), { muted: true });
    plusBtn.classList.add('is-plus');
    plusBtn.setAttribute('aria-label', L.tplAdd || '新增模板');
    plusBtn.title = L.tplAdd || '新增模板';

    let hideTimer = 0;
    const showMenu = () => {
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
    fab.onclick = (e) => {
      e.preventDefault();
      fabMenu.classList.remove('is-on');
      runtimeFab('open');
    };
  }

  function loadFabShortcuts() {
    try {
      chrome.storage.local.get(
        [
          FAB_SHORTCUTS_KEY,
          'lookon_catalog_acts',
          'lookon_catalog_acts_by_agent',
          'lookon_catalog_style',
        ],
        (data) => {
          fabShortcutIds = normalizeAgentFabIds(data && data[FAB_SHORTCUTS_KEY]);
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
        const row = tip?.querySelector('.tip-row.is-on') || tip?.querySelector('.tip-row');
        const c = railRows[railTipIndex];
        if (row && c) mountCatalogRowActs(row, c);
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
    let autoCatalogShown = false;
    const tryOnce = (attempt) => {
      if (gen !== railBootGen || !active) return;
      openTimeline({ silent: true, ...opts }).then((ok) => {
        if (gen !== railBootGen) return;
        const n = railRows.length;
        if (n > best) best = n;
        // On AI chat pages the conversation directory is the primary affordance:
        // reveal it once after the first real rows arrive, without fetching twice.
        if (ok && n >= 1 && !autoCatalogShown) {
          autoCatalogShown = true;
          setTimeout(() => {
            if (gen !== railBootGen || !active || !railRows.length) return;
            showCatalogPeek(Math.max(0, railRows.length - 1));
          }, 260);
        }
        if (attempt >= 8) return;
        // Stop only after a few successful paints so outline can fill the missing turn.
        if (ok && n >= 1 && attempt >= 4 && n >= best) return;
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
  let lastPath = location.pathname;
  let arming = false;
  setInterval(() => {
    const onChat = !!adapterFor();
    if (!onChat) {
      if (active || ui) {
        active = false;
        tearDown();
      }
      lastPath = location.pathname;
      arming = false;
      return;
    }
    if (!active) {
      if (arming) return;
      arming = true;
      try {
        chrome.storage.local.get('lookon_saved_enabled', (d) => {
          arming = false;
          if (!adapterFor()) return;
          if (d && d.lookon_saved_enabled === false) return;
          active = true;
          lastPath = location.pathname;
          try {
            paintFab();
          } catch {
            /* ignore */
          }
          bootRail();
        });
      } catch {
        arming = false;
      }
      return;
    }
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      resetTimelineMemory(lastPath);
      try {
        paintFab();
      } catch {
        /* ignore */
      }
      bootRail();
    }
  }, 800);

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
      active = true;
      lastPath = location.pathname;
      // Defer so Kimi/ChatGPT React trees finish hydrating, then mount the multi-dot rail.
      setTimeout(() => {
        try {
          paintFab();
        } catch {
          /* ignore */
        }
        bootRail();
      }, 800);
      reply({ ok: true });
      return;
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
