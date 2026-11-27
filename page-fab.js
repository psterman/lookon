/** Lookon page FAB: drag + edge snap; hover menu; click opens side panel. */
(function () {
  // Kimi/ChatGPT/Gemini SPAs: saved-page owns the ball. Elsewhere keep this draggable FAB.
  try {
    if (
      /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$|^(www\.)?(chatgpt\.com|chat\.openai\.com)$|^gemini\.google\.com$/.test(
        location.hostname,
      )
    )
      return;
  } catch (_) {
    /* ignore */
  }
  var HOST_ID = 'lookon-page-fab-host';
  // Temporary hide for this document load — survive re-inject until navigation.
  if (globalThis.__lookonPageFabSessionHide) return;
  // Remount if a prior inject set the flag then scrub/SPA wiped the host.
  if (globalThis.__lookonPageFab) {
    try {
      if (document.getElementById(HOST_ID)) return;
    } catch (_) {
      return;
    }
  }
  globalThis.__lookonPageFab = true;

  var POS_KEY = 'lookon_fab_pos';
  var SHORTCUTS_KEY = 'lookon_fab_shortcuts';
  var PAGE_FAB_PREF_KEY = 'lookon_page_fab';
  var PAGE_FAB_DENY_KEY = 'lookon_page_fab_deny';
  var APPEARANCE_KEY = 'lookon_appearance';
  var EDGE = 2;
  var FAB = 40;
  var root = null;
  var hideTimer = 0;
  var pos = { edge: 'right', top: null };
  var shortcutIds = ['ask', 'summarize', 'translate', 'shot'];
  var shortcutLabels = {};
  var promptItems = [];
  var appearanceLight = true;

  var UI_LANG_KEY = 'lookon_ui_lang';
  var menuLabels = {
    zh: {
      summarize: '总结此页',
      translate: '译成中文',
      shot: '框选截图',
      ask: '提问',
      open: '打开侧边栏',
      prompts: '提示词',
      importTpl: '导入模板',
      configure: '+',
      configureAdd: '新增模板',
      askSend: '发送',
      askPh: '针对此页提问…',
      promptsEmpty: '暂无提示词',
      hideGlobal: '全局隐藏（彻底关闭）',
      hidePage: '本网页隐藏（记住此页）',
      hideSession: '本次隐藏（临时）',
    },
    'zh-TW': {
      summarize: '總結此頁',
      translate: '譯成中文',
      shot: '框選截圖',
      ask: '提問',
      open: '開啟側邊欄',
      prompts: '提示詞',
      importTpl: '匯入模板',
      configure: '+',
      configureAdd: '新增模板',
      askSend: '發送',
      askPh: '針對此頁提問…',
      promptsEmpty: '暫無提示詞',
      hideGlobal: '全域隱藏（徹底關閉）',
      hidePage: '本網頁隱藏（記住此頁）',
      hideSession: '本次隱藏（臨時）',
    },
    en: {
      summarize: 'Summarize page',
      translate: 'Translate',
      shot: 'Region screenshot',
      ask: 'Ask',
      open: 'Open side panel',
      prompts: 'Prompts',
      importTpl: 'Import templates',
      configure: '+',
      configureAdd: 'Add template',
      askSend: 'Send',
      askPh: 'Ask about this page…',
      promptsEmpty: 'No prompts yet',
      hideGlobal: 'Hide everywhere (turn off)',
      hidePage: 'Hide on this page (remember)',
      hideSession: 'Hide for now (temporary)',
    },
    ja: {
      summarize: 'ページ解説',
      translate: '日本語へ',
      shot: '範囲キャプチャ',
      ask: '質問',
      open: 'サイドパネル',
      prompts: 'プロンプト',
      importTpl: 'テンプレ取込',
      configure: '+',
      configureAdd: 'テンプレート追加',
      askSend: '送信',
      askPh: 'このページについて…',
      promptsEmpty: 'プロンプトなし',
      hideGlobal: '全体非表示（完全オフ）',
      hidePage: 'このページを記憶して非表示',
      hideSession: '今回だけ非表示',
    },
    ko: {
      summarize: '페이지 요약',
      translate: '한국어로',
      shot: '영역 캡처',
      ask: '질문',
      open: '사이드 패널',
      prompts: '프롬프트',
      importTpl: '템플릿 가져오기',
      configure: '+',
      configureAdd: '템플릿 추가',
      askSend: '보내기',
      askPh: '이 페이지에 대해…',
      promptsEmpty: '프롬프트 없음',
      hideGlobal: '전역 숨기기 (완전 끄기)',
      hidePage: '이 페이지 기억하고 숨기기',
      hideSession: '이번만 숨기기',
    },
    es: {
      summarize: 'Resumir página',
      translate: 'Traducir',
      shot: 'Captura de región',
      ask: 'Preguntar',
      open: 'Abrir panel',
      prompts: 'Prompts',
      importTpl: 'Importar plantillas',
      configure: '+',
      configureAdd: 'Añadir plantilla',
      askSend: 'Enviar',
      askPh: 'Preguntar por esta página…',
      promptsEmpty: 'Sin prompts',
      hideGlobal: 'Ocultar en todas partes',
      hidePage: 'Ocultar en esta página',
      hideSession: 'Ocultar por ahora',
    },
    ru: {
      summarize: 'Кратко о странице',
      translate: 'Перевести',
      shot: 'Снимок области',
      ask: 'Спросить',
      open: 'Боковая панель',
      prompts: 'Промпты',
      importTpl: 'Импорт шаблонов',
      configure: '+',
      configureAdd: 'Добавить шаблон',
      askSend: 'Отправить',
      askPh: 'Спросить о странице…',
      promptsEmpty: 'Нет промптов',
      hideGlobal: 'Скрыть везде (выкл.)',
      hidePage: 'Скрыть на этой странице',
      hideSession: 'Скрыть сейчас',
    },
  };
  var uiLang = 'zh';

  function L() {
    return menuLabels[uiLang] || menuLabels.en;
  }

  function runtimeSend(type, payload) {
    return new Promise(function (resolve) {
      try {
        if (!chrome || !chrome.runtime || !chrome.runtime.id) {
          resolve({ ok: false, error: 'extension_reloaded' });
          return;
        }
        chrome.runtime.sendMessage({ type: type, payload: payload || {} }, function (res) {
          var err = chrome.runtime.lastError;
          if (err) {
            resolve({ ok: false, error: err.message || 'send_failed' });
            return;
          }
          resolve(res || { ok: false, error: 'no_response' });
        });
      } catch (e) {
        resolve({ ok: false, error: String((e && e.message) || e || 'send_failed') });
      }
    });
  }

  function isFabTplId(id) {
    return /^tpl:[^\s:]+$/.test(String(id || ''));
  }

  function normalizeLayout(raw) {
    var builtins = {
      ask: 1,
      summarize: 1,
      translate: 1,
      shot: 1,
      open: 1,
      timeline: 1,
      prompts: 1,
    };
    var def = ['ask', 'summarize', 'translate', 'shot'];
    shortcutLabels = {};
    if (!Array.isArray(raw)) return def.slice();
    var out = [];
    var seen = {};
    var tplN = 0;
    for (var i = 0; i < raw.length; i++) {
      var item = raw[i];
      var id = String((item && item.id) || '').trim();
      if (!id || seen[id] || id === 'timeline') continue;
      if (item && item.visible === false) continue;
      if (isFabTplId(id)) {
        if (tplN >= 16) continue;
        tplN += 1;
        seen[id] = 1;
        out.push(id);
        if (item && item.label) shortcutLabels[id] = String(item.label).slice(0, 24);
        continue;
      }
      if (!builtins[id]) continue;
      seen[id] = 1;
      out.push(id);
    }
    return out.length ? out : def;
  }

  function applyAppearance(raw) {
    // Match sidepanel: anything other than explicit "dark" is light.
    appearanceLight = String(raw || '') !== 'dark';
    if (!root || !root.shadowRoot) return;
    var wrap = root.shadowRoot.querySelector('.wrap');
    if (wrap) wrap.classList.toggle('is-light', appearanceLight);
  }

  function loadPrefs() {
    try {
      chrome.storage.local.get([UI_LANG_KEY, SHORTCUTS_KEY, APPEARANCE_KEY], function (data) {
        uiLang = (data && data[UI_LANG_KEY]) || 'zh';
        shortcutIds = normalizeLayout(data && data[SHORTCUTS_KEY]);
        applyAppearance(data && data[APPEARANCE_KEY]);
        paintMenu();
      });
    } catch (_) {
      applyAppearance('light');
      paintMenu();
    }
  }

  function loadPos() {
    try {
      chrome.storage.local.get(POS_KEY, function (data) {
        var p = data && data[POS_KEY];
        if (p && (p.edge === 'left' || p.edge === 'right') && typeof p.top === 'number') {
          pos = { edge: p.edge, top: p.top };
          applyPos();
        }
      });
    } catch (_) {
      /* ignore */
    }
  }

  function savePos() {
    try {
      chrome.storage.local.set({ [POS_KEY]: { edge: pos.edge, top: pos.top } });
    } catch (_) {
      /* ignore */
    }
  }

  function clampTop(t) {
    var max = Math.max(EDGE, window.innerHeight - FAB - EDGE);
    return Math.min(max, Math.max(EDGE, t));
  }

  function defaultTop() {
    return Math.max(EDGE, window.innerHeight - FAB - 20);
  }

  /** Always pin host by left+top so menu absolute pop doesn't shift the ball. */
  function applyPos() {
    if (!root) return;
    var wrap = root.shadowRoot && root.shadowRoot.querySelector('.wrap');
    var top = pos.top == null ? defaultTop() : clampTop(pos.top);
    pos.top = top;
    var left = pos.edge === 'left' ? EDGE : Math.max(EDGE, window.innerWidth - FAB - EDGE);
    root.style.top = top + 'px';
    root.style.left = left + 'px';
    root.style.right = 'auto';
    root.style.bottom = 'auto';
    if (wrap) wrap.classList.toggle('is-left', pos.edge === 'left');
  }

  function showMenu(menu) {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
    menu.classList.add('is-on');
  }

  function scheduleHide(menu) {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      menu.classList.remove('is-on');
      hideTimer = 0;
    }, 220);
  }

  function labelFor(act) {
    var map = L();
    return map[act] || act;
  }

  function pageKey() {
    try {
      var u = new URL(location.href);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      u.hash = '';
      u.search = '';
      var path = u.pathname || '/';
      if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
      u.pathname = path;
      return u.toString();
    } catch (_) {
      return '';
    }
  }

  function tearDown() {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
    if (root) {
      try {
        root.remove();
      } catch (_) {
        /* ignore */
      }
      root = null;
    }
  }

  function hideGlobal() {
    tearDown();
    runtimeSend('page_fab_pref', { enable: false });
  }

  function hidePage() {
    var key = pageKey();
    tearDown();
    if (!key) return;
    try {
      chrome.storage.local.get(PAGE_FAB_DENY_KEY, function (data) {
        var list = Array.isArray(data && data[PAGE_FAB_DENY_KEY]) ? data[PAGE_FAB_DENY_KEY].slice() : [];
        if (list.indexOf(key) < 0) list.push(key);
        // ponytail: keep newest 100; drop oldest when over.
        if (list.length > 100) list = list.slice(list.length - 100);
        chrome.storage.local.set({ [PAGE_FAB_DENY_KEY]: list });
      });
    } catch (_) {
      /* ignore */
    }
  }

  function hideSession() {
    globalThis.__lookonPageFabSessionHide = true;
    tearDown();
  }

  var HIDE_ICONS = {
    // Stroke inset from viewBox edges so round caps aren't clipped.
    hide_global:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" overflow="visible"><path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></svg>',
    hide_page:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" overflow="visible"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>',
    hide_session:
      '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" overflow="visible"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/></svg>',
  };

  function paintMenu() {
    if (!root || !root.shadowRoot) return;
    var menu = root.shadowRoot.querySelector('.menu');
    if (!menu) return;
    menu.innerHTML = '';
    var importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.setAttribute('data-act', 'import_tpl');
    importBtn.className = 'is-import';
    importBtn.textContent = labelFor('importTpl') || '导入模板';
    importBtn.title = labelFor('importTpl') || '导入模板';
    menu.appendChild(importBtn);
    shortcutIds.forEach(function (act) {
      if (act === 'prompts') return; // painted separately with submenu
      var btn = document.createElement('button');
      btn.type = 'button';
      if (isFabTplId(act)) {
        btn.setAttribute('data-act', 'prompt_by_id');
        btn.setAttribute('data-tpl-id', act.slice(4));
        btn.textContent = shortcutLabels[act] || act.slice(4);
      } else {
        btn.setAttribute('data-act', act);
        btn.textContent = labelFor(act);
      }
      menu.appendChild(btn);
    });
    if (shortcutIds.indexOf('prompts') >= 0) {
      var promptsBtn = document.createElement('button');
      promptsBtn.type = 'button';
      promptsBtn.setAttribute('data-act', 'prompts');
      promptsBtn.textContent = labelFor('prompts');
      menu.appendChild(promptsBtn);
      var sub = document.createElement('div');
      sub.className = 'prompts-sub';
      sub.hidden = true;
      menu.appendChild(sub);
    }
    var cfg = document.createElement('button');
    cfg.type = 'button';
    cfg.setAttribute('data-act', 'configure');
    cfg.className = 'is-muted is-plus';
    cfg.textContent = '+';
    cfg.setAttribute('aria-label', labelFor('configureAdd') || '新增模板');
    cfg.title = labelFor('configureAdd') || '新增模板';
    menu.appendChild(cfg);

    var hideRow = document.createElement('div');
    hideRow.className = 'menu-hide';
    [
      ['hide_global', 'hideGlobal'],
      ['hide_page', 'hidePage'],
      ['hide_session', 'hideSession'],
    ].forEach(function (pair) {
      var act = pair[0];
      var labKey = pair[1];
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-act', act);
      b.className = 'is-icon';
      b.innerHTML = HIDE_ICONS[act] || '';
      var tip = labelFor(labKey);
      b.setAttribute('aria-label', tip);
      b.title = tip;
      hideRow.appendChild(b);
    });
    menu.appendChild(hideRow);
  }

  function hideFloatAsk() {
    if (!root || !root.shadowRoot) return;
    var box = root.shadowRoot.querySelector('.float-ask');
    if (box) box.classList.remove('is-on');
  }

  function showFloatAsk() {
    if (!root || !root.shadowRoot) return;
    var shadow = root.shadowRoot;
    var menu = shadow.querySelector('.menu');
    var box = shadow.querySelector('.float-ask');
    if (!box) return;
    if (menu) menu.classList.remove('is-on');
    var quote = box.querySelector('.float-quote');
    var input = box.querySelector('.float-input');
    var send = box.querySelector('.float-send');
    var title = String(document.title || '').trim() || location.hostname || '';
    if (quote) {
      quote.textContent = title.length > 72 ? title.slice(0, 72) + '…' : title;
      quote.title = title;
    }
    if (send) send.textContent = labelFor('askSend');
    if (input) {
      input.placeholder = labelFor('askPh');
      input.value = '';
    }
    box.classList.add('is-on');
    if (input) {
      try {
        input.focus();
      } catch (_) {
        /* ignore */
      }
    }
  }

  function submitFloatAsk() {
    if (!root || !root.shadowRoot) return;
    var box = root.shadowRoot.querySelector('.float-ask');
    var input = box && box.querySelector('.float-input');
    var prompt = String((input && input.value) || '').trim();
    if (!prompt) {
      if (input) {
        try {
          input.focus();
        } catch (_) {
          /* ignore */
        }
      }
      return;
    }
    var title = String(document.title || '').trim();
    hideFloatAsk();
    runtimeSend('page_fab_action', {
      action: 'ask_submit',
      prompt: prompt,
      label: prompt,
      quoteTitle: title,
    });
  }

  function paintPromptsSub(sub) {
    sub.innerHTML = '';
    if (!promptItems.length) {
      var empty = document.createElement('div');
      empty.className = 'prompts-empty';
      empty.textContent = labelFor('promptsEmpty');
      sub.appendChild(empty);
      return;
    }
    promptItems.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-act', 'prompt');
      b.setAttribute('data-prompt', p.prompt || '');
      b.setAttribute('data-label', p.label || '');
      b.textContent = p.label || '提示词';
      sub.appendChild(b);
    });
  }

  function ensure() {
    if (root && document.documentElement.contains(root)) return;
    var existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();
    root = document.createElement('div');
    root.id = HOST_ID;
    root.style.cssText =
      // Above saved-page host (2147483646) so the draggable ball stays visible/clickable.
      'position:fixed;z-index:2147483647;width:40px;height:40px;pointer-events:none;background:transparent;border:0;margin:0;padding:0;';
    var shadow = root.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<style>' +
      ':host{all:initial}' +
      '.wrap{pointer-events:auto;position:relative;width:40px;height:40px;' +
      'font:12px/1.2 system-ui,-apple-system,sans-serif}' +
      '.menu{display:none;position:absolute;bottom:48px;right:0;flex-direction:column;gap:4px;' +
      'padding:6px;border-radius:12px;background:#111827;color:#fff;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.28);min-width:132px;z-index:2}' +
      '.wrap.is-left .menu{right:auto;left:0}' +
      '.menu.is-on{display:flex;animation:lookon-menu-in .22s cubic-bezier(.22,1,.36,1);transform-origin:bottom right}' +
      '.menu.is-on button{animation:lookon-command-in .24s both cubic-bezier(.22,1,.36,1)}' +
      '.menu.is-on button:nth-child(2){animation-delay:.025s}' +
      '.menu.is-on button:nth-child(3){animation-delay:.05s}' +
      '.menu.is-on button:nth-child(4){animation-delay:.075s}' +
      '.menu.is-on button:nth-child(5){animation-delay:.1s}' +
      '@keyframes lookon-menu-in{from{opacity:0;transform:translateY(6px) scale(.96)}to{opacity:1;transform:none}}' +
      '@keyframes lookon-command-in{from{opacity:0;transform:translateX(7px)}to{opacity:1;transform:none}}' +
      '.menu button{appearance:none;border:0;border-radius:8px;padding:8px 10px;cursor:pointer;' +
      'background:#1f2937;color:#fff;font:inherit;font-weight:600;text-align:left;white-space:nowrap;' +
      'transition:background .18s ease,color .18s ease,border-color .18s ease,transform .12s ease}' +
      '.menu button:hover{background:#374151}' +
      '.menu button:active{transform:scale(.98)}' +
      '.menu button.is-import{background:#374151;color:#fff;font-weight:700;box-shadow:inset 3px 0 0 #9ca3af}' +
      '.menu button.is-import:hover{background:#4b5563}' +
      '.menu button.is-muted{opacity:.85;font-weight:500}' +
      '.prompts-sub{display:flex;flex-direction:column;gap:3px;margin:2px 0 0;padding:4px;' +
      'border-radius:8px;background:#0b1220}' +
      '.prompts-sub[hidden]{display:none!important}' +
      '.prompts-sub button{font-weight:500;padding:7px 9px}' +
      '.prompts-empty{padding:6px 8px;color:#9ca3af;font-size:11px}' +
      '.menu button.is-plus{text-align:center;font-size:16px;font-weight:700;line-height:1;padding:6px 10px}' +
      '.menu-hide{display:flex;gap:4px;margin-top:2px;padding-top:6px;border-top:1px solid #374151}' +
      '.menu-hide button.is-icon{flex:1;display:flex;align-items:center;justify-content:center;' +
      'padding:7px 4px;background:#1f2937;color:#d1d5db;overflow:visible}' +
      '.menu-hide button.is-icon:hover{background:#374151;color:#fff}' +
      '.menu-hide button.is-icon svg{display:block;overflow:visible}' +
      '.float-ask{display:none;position:absolute;bottom:48px;right:0;width:min(280px,72vw);' +
      'flex-direction:column;gap:8px;padding:10px;border-radius:12px;background:#111827;color:#fff;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.28);z-index:3}' +
      '.wrap.is-left .float-ask{right:auto;left:0}' +
      '.float-ask.is-on{display:flex}' +
      '.float-quote{font-size:11px;line-height:1.35;color:#9ca3af;border-left:2px solid #9ca3af;' +
      'padding:2px 0 2px 8px;max-height:2.7em;overflow:hidden}' +
      '.float-row{display:flex;gap:6px;align-items:center}' +
      '.float-input{flex:1;min-width:0;appearance:none;border:0;border-radius:8px;padding:8px 10px;' +
      'background:#1f2937;color:#fff;font:12px/1.3 system-ui,-apple-system,sans-serif}' +
      '.float-input::placeholder{color:#9ca3af}' +
      '.float-send{appearance:none;border:0;border-radius:8px;padding:8px 10px;cursor:pointer;' +
      'background:#374151;color:#fff;font:600 12px system-ui,sans-serif;white-space:nowrap;' +
      'transition:background .18s ease,transform .12s ease}' +
      '.float-send:hover{background:#4b5563}' +
      '.float-send:active{transform:scale(.98)}' +
      '.fab{position:absolute;inset:0;width:40px;height:40px;border-radius:999px;border:0;' +
      'cursor:grab;padding:0;background:transparent;overflow:visible;touch-action:none;user-select:none;' +
      'filter:drop-shadow(0 2px 4px rgba(15,40,25,.28))}' +
      '.fab:active,.fab.is-drag{cursor:grabbing}' +
      '.fab svg{width:40px;height:40px;display:block;pointer-events:none;' +
      'shape-rendering:geometricPrecision}' +
      /* Light = lookon_appearance (default). Neutral surfaces — no green fills. */
      '.wrap.is-light .menu{background:#fff;color:#111827;border:1px solid #e5e7eb;' +
      'box-shadow:0 8px 24px rgba(15,23,42,.12)}' +
      '.wrap.is-light .menu button{background:#f3f4f6;color:#111827}' +
      '.wrap.is-light .menu button:hover{background:#e5e7eb}' +
      '.wrap.is-light .menu button.is-import{background:#fff;color:#111827;border:1px solid #d1d5db;' +
      'box-shadow:inset 3px 0 0 #6b7280}' +
      '.wrap.is-light .menu button.is-import:hover{background:#f9fafb}' +
      '.wrap.is-light .prompts-sub{background:#f9fafb}' +
      '.wrap.is-light .prompts-empty{color:#6b7280}' +
      '.wrap.is-light .menu-hide{border-top-color:#e5e7eb}' +
      '.wrap.is-light .menu-hide button.is-icon{background:#f3f4f6;color:#4b5563}' +
      '.wrap.is-light .menu-hide button.is-icon:hover{background:#e5e7eb;color:#111827}' +
      '.wrap.is-light .float-ask{background:#fff;color:#111827;border:1px solid #e5e7eb;' +
      'box-shadow:0 8px 24px rgba(15,23,42,.12)}' +
      '.wrap.is-light .float-quote{color:#6b7280;border-left-color:#9ca3af}' +
      '.wrap.is-light .float-input{background:#f9fafb;color:#111827;border:1px solid #e5e7eb}' +
      '.wrap.is-light .float-input::placeholder{color:#9ca3af}' +
      '.wrap.is-light .float-send{background:#111827;color:#fff}' +
      '.wrap.is-light .float-send:hover{background:#1f2937}' +
      '@media (prefers-reduced-motion:reduce){.menu.is-on,.menu.is-on button{animation:none}}' +
      '</style>' +
      '<div class="wrap is-light">' +
      '<div class="menu" part="menu"></div>' +
      '<div class="float-ask" part="float-ask">' +
      '<div class="float-quote"></div>' +
      '<div class="float-row">' +
      '<input class="float-input" type="text" maxlength="500" autocomplete="off" />' +
      '<button type="button" class="float-send">发送</button>' +
      '</div></div>' +
      '<button type="button" class="fab" part="fab" title="过目：悬停菜单 · 点击开/关侧栏 · 拖动可移" aria-label="过目快捷操作">' +
      // Keep in sync with icons/logo.svg (vector — sharper than PNG at 40px).
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="40" height="40" aria-hidden="true">' +
      '<defs><linearGradient id="lg" x1="28" y1="6" x2="100" y2="122" gradientUnits="userSpaceOnUse">' +
      '<stop stop-color="#22c55e"/><stop offset="1" stop-color="#15803d"/></linearGradient></defs>' +
      '<circle cx="64" cy="64" r="64" fill="url(#lg)"/>' +
      '<circle cx="46" cy="38" r="26" fill="#fff" opacity=".14"/>' +
      '<rect x="34" y="14" width="60" height="100" rx="30" ry="30" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<ellipse cx="64" cy="64" rx="22" ry="15" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>' +
      '<circle cx="64" cy="64" r="8.5" fill="#fff"/>' +
      '</svg>' +
      '</button>' +
      '</div>';
    document.documentElement.appendChild(root);
    var wrap = shadow.querySelector('.wrap');
    var menu = shadow.querySelector('.menu');
    var fab = shadow.querySelector('.fab');
    paintMenu();
    var drag = null;

    wrap.addEventListener('mouseenter', function () {
      if (drag) return;
      var floatOn = shadow.querySelector('.float-ask.is-on');
      if (floatOn) return;
      showMenu(menu);
    });
    wrap.addEventListener('mouseleave', function () {
      var floatOn = shadow.querySelector('.float-ask.is-on');
      if (floatOn) return;
      scheduleHide(menu);
      var sub = menu.querySelector('.prompts-sub');
      if (sub) sub.hidden = true;
    });

    var floatAsk = shadow.querySelector('.float-ask');
    var floatInput = shadow.querySelector('.float-input');
    var floatSend = shadow.querySelector('.float-send');
    if (floatSend) {
      floatSend.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        submitFloatAsk();
      });
    }
    if (floatInput) {
      floatInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitFloatAsk();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          hideFloatAsk();
        }
      });
    }
    if (floatAsk) {
      floatAsk.addEventListener('click', function (e) {
        e.stopPropagation();
      });
    }
    document.addEventListener(
      'pointerdown',
      function (e) {
        if (!floatAsk || !floatAsk.classList.contains('is-on')) return;
        var path = e.composedPath ? e.composedPath() : [];
        if (path.indexOf(root) >= 0 || path.indexOf(floatAsk) >= 0) return;
        hideFloatAsk();
      },
      true,
    );

    fab.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        fab.setPointerCapture(e.pointerId);
      } catch (_) {
        /* ignore */
      }
      var r = root.getBoundingClientRect();
      drag = {
        id: e.pointerId,
        // Keep grab point relative to the ball — avoids jump/drift.
        offX: e.clientX - r.left,
        offY: e.clientY - r.top,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      fab.classList.add('is-drag');
      menu.classList.remove('is-on');
    });

    fab.addEventListener('pointermove', function (e) {
      if (!drag || drag.id !== e.pointerId) return;
      var dx = e.clientX - drag.startX;
      var dy = e.clientY - drag.startY;
      if (!drag.moved && dx * dx + dy * dy < 25) return;
      drag.moved = true;
      var left = Math.max(0, Math.min(window.innerWidth - FAB, e.clientX - drag.offX));
      var top = clampTop(e.clientY - drag.offY);
      root.style.left = left + 'px';
      root.style.top = top + 'px';
      pos.top = top;
    });

    function endDrag(e) {
      if (!drag || (e && drag.id !== e.pointerId)) return;
      fab.classList.remove('is-drag');
      var wasDrag = drag.moved;
      drag = null;
      if (wasDrag) {
        var r = root.getBoundingClientRect();
        var mid = r.left + r.width / 2;
        pos.edge = mid < window.innerWidth / 2 ? 'left' : 'right';
        pos.top = clampTop(r.top);
        applyPos();
        savePos();
        return;
      }
      runtimeSend('page_fab_action', { action: 'open' });
    }

    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);

    menu.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      var act = btn.getAttribute('data-act');
      if (act === 'prompts') {
        var sub = menu.querySelector('.prompts-sub');
        if (!sub) return;
        if (sub.hidden) {
          runtimeSend('page_fab_action', { action: 'list_prompts' }).then(function (res) {
            promptItems = (res && res.ok && Array.isArray(res.prompts) && res.prompts) || [];
            paintPromptsSub(sub);
            sub.hidden = false;
          });
        } else {
          sub.hidden = true;
        }
        return;
      }
      menu.classList.remove('is-on');
      var subClose = menu.querySelector('.prompts-sub');
      if (subClose) subClose.hidden = true;
      if (act === 'ask') {
        showFloatAsk();
      } else if (act === 'summarize') {
        hideFloatAsk();
        runtimeSend('page_fab_action', { action: 'summarize' });
      } else if (act === 'translate') {
        hideFloatAsk();
        runtimeSend('page_fab_action', { action: 'translate' });
      } else if (act === 'shot') {
        hideFloatAsk();
        runtimeSend('page_fab_action', { action: 'screenshot' });
      } else if (act === 'open') {
        hideFloatAsk();
        runtimeSend('page_fab_action', { action: 'open' });
      } else if (act === 'prompt') {
        hideFloatAsk();
        runtimeSend('page_fab_action', {
          action: 'prompt',
          prompt: btn.getAttribute('data-prompt') || '',
          label: btn.getAttribute('data-label') || '',
        });
      } else if (act === 'prompt_by_id') {
        hideFloatAsk();
        runtimeSend('page_fab_action', {
          action: 'prompt_by_id',
          tplId: btn.getAttribute('data-tpl-id') || '',
          label: btn.textContent || '',
        });
      } else if (act === 'import_tpl') {
        hideFloatAsk();
        runtimeSend('page_fab_action', { action: 'import_tpl' });
      } else if (act === 'configure') {
        hideFloatAsk();
        runtimeSend('page_fab_action', { action: 'tpl_new' });
      } else if (act === 'hide_global') {
        hideFloatAsk();
        hideGlobal();
      } else if (act === 'hide_page') {
        hideFloatAsk();
        hidePage();
      } else if (act === 'hide_session') {
        hideFloatAsk();
        hideSession();
      }
    });

    window.addEventListener(
      'resize',
      function () {
        applyPos();
      },
      { passive: true }
    );

    try {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area !== 'local') return;
        if (changes[UI_LANG_KEY] || changes[SHORTCUTS_KEY] || changes[APPEARANCE_KEY]) loadPrefs();
        if (changes[PAGE_FAB_PREF_KEY] && changes[PAGE_FAB_PREF_KEY].newValue !== true) {
          tearDown();
        }
        if (changes[PAGE_FAB_DENY_KEY]) {
          var key = pageKey();
          var deny = changes[PAGE_FAB_DENY_KEY].newValue;
          if (key && Array.isArray(deny) && deny.indexOf(key) >= 0) tearDown();
        }
      });
    } catch (_) {
      /* ignore */
    }

    loadPrefs();
    loadPos();
    applyPos();
  }

  function boot() {
    if (globalThis.__lookonPageFabSessionHide) return;
    try {
      chrome.storage.local.get([PAGE_FAB_PREF_KEY, PAGE_FAB_DENY_KEY], function (data) {
        if (data && data[PAGE_FAB_PREF_KEY] !== true) return;
        var key = pageKey();
        var deny = (data && data[PAGE_FAB_DENY_KEY]) || [];
        if (key && Array.isArray(deny) && deny.indexOf(key) >= 0) return;
        ensure();
      });
    } catch (_) {
      ensure();
    }
  }

  boot();
})();
