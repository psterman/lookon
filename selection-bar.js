/** Lookon selection floating bar (isolated world). Idempotent inject. */
(function () {
  // Kimi SPA white-screens if generic hosts mount — never run here.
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
  if (globalThis.__lookonSelectionBarV2) return;
  globalThis.__lookonSelectionBarV2 = true;
  // Allow re-bind after old v1 inject left a dead flag without listeners refresh.
  globalThis.__lookonSelectionBar = true;

  var HOST_ID = 'lookon-selection-bar-host';
  var hideTimer = 0;
  var showTimer = 0;
  var templates = [];
  var templatesAt = 0;
  var root = null;
  var bar = null;
  var lastText = '';
  var askInput = null;

  var UI_LANG_KEY = 'lookon_ui_lang';
  var TRIGGER_KEY = 'lookon_selection_bar_trigger';
  var DENY_KEY = 'lookon_selection_bar_deny';
  var BAR_PREF_KEY = 'lookon_selection_bar';
  var AUTO_QUOTE_KEY = 'lookon_auto_quote';
  var QUOTE_KEY = 'lookon_quoted_selection';
  var LAYOUT_KEY = 'lookon_selection_bar_layout';
  var uiLang = 'zh';
  var triggerMode = 'select';
  var denyHosts = [];
  var altHeld = false;
  var hostDenied = false;
  var barEnabled = false;
  var autoQuoteOn = false;
  var lastQuoteSent = '';
  var layout = [
    { id: 'tr', visible: true },
    { id: 'ex', visible: true },
    { id: 'ask', visible: true },
    { id: 'input', visible: true },
  ];
  var barLabels = {
    zh: { tr: '译', trL: '译成中文', ex: '解释', exL: '通俗讲解', ask: '追问', askL: '追问选区', ph: '追问选区…' },
    'zh-TW': { tr: '譯', trL: '譯成中文', ex: '解釋', exL: '通俗講解', ask: '追問', askL: '追問選區', ph: '追問選區…' },
    en: { tr: 'Tr', trL: 'Translate', ex: 'Explain', exL: 'Plain talk', ask: 'Ask', askL: 'Ask about selection', ph: 'Ask…' },
    ja: { tr: '訳', trL: '日本語へ', ex: '説明', exL: 'やさしく説明', ask: '質問', askL: '選択を質問', ph: '質問…' },
    ko: { tr: '번역', trL: '한국어로', ex: '설명', exL: '쉽게 설명', ask: '질문', askL: '선택 질문', ph: '질문…' },
    es: { tr: 'Tr', trL: 'Traducir', ex: 'Explicar', exL: 'En simple', ask: 'Preguntar', askL: 'Preguntar selección', ph: 'Preguntar…' },
    ru: { tr: 'Пер', trL: 'Перевести', ex: 'Объяснить', exL: 'Простыми словами', ask: 'Спросить', askL: 'Спросить о выделении', ph: 'Спросить…' },
  };

  function currentBarLabels() {
    return barLabels[uiLang] || barLabels.en;
  }

  function pageHost() {
    try {
      return String(location.hostname || '')
        .toLowerCase()
        .replace(/^www\./, '');
    } catch (_) {
      return '';
    }
  }

  function refreshDenied() {
    var host = pageHost();
    hostDenied = false;
    if (!host || !denyHosts.length) return;
    for (var i = 0; i < denyHosts.length; i++) {
      var d = String(denyHosts[i] || '').toLowerCase();
      if (!d) continue;
      if (host === d || host.slice(-(d.length + 1)) === '.' + d) {
        hostDenied = true;
        return;
      }
    }
  }

  function canShowBar() {
    if (!barEnabled) return false;
    if (hostDenied) return false;
    if (triggerMode === 'alt' && !altHeld) return false;
    return true;
  }

  function normalizeLayout(raw) {
    var builtins = { tr: 1, ex: 1, ask: 1, input: 1 };
    var out = [];
    var seen = {};
    var list = Array.isArray(raw) ? raw : null;
    if (!list) {
      return [
        { id: 'tr', visible: true },
        { id: 'ex', visible: true },
        { id: 'ask', visible: true },
        { id: 'input', visible: true },
      ];
    }
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var id = String((item && item.id) || '').trim();
      if (!id || seen[id]) continue;
      if (!builtins[id] && id.indexOf('tpl:') !== 0) continue;
      seen[id] = 1;
      out.push({ id: id, visible: !(item && item.visible === false) });
    }
    return out.slice(0, 16);
  }

  function publishQuote(text) {
    if (!autoQuoteOn) return;
    var s = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (s.length < 2) return;
    try {
      window.__lookonLastSel = s.slice(0, 2000);
    } catch (_) {
      /* ignore */
    }
    if (s === lastQuoteSent) return;
    lastQuoteSent = s;
    try {
      chrome.storage.local.set({ [QUOTE_KEY]: s.slice(0, 2000) });
    } catch (_) {
      /* ignore */
    }
  }

  function loadBarPrefs() {
    try {
      chrome.storage.local.get(
        [UI_LANG_KEY, TRIGGER_KEY, DENY_KEY, BAR_PREF_KEY, AUTO_QUOTE_KEY, LAYOUT_KEY],
        function (data) {
          uiLang = (data && data[UI_LANG_KEY]) || 'zh';
          triggerMode = data && data[TRIGGER_KEY] === 'alt' ? 'alt' : 'select';
          denyHosts = data && Array.isArray(data[DENY_KEY]) ? data[DENY_KEY] : [];
          barEnabled = !!(data && data[BAR_PREF_KEY] === true);
          autoQuoteOn = !!(data && data[AUTO_QUOTE_KEY] === true);
          layout = normalizeLayout(data && data[LAYOUT_KEY]);
          refreshDenied();
          if (hostDenied || !barEnabled) hide();
          else if (bar && bar.classList.contains('is-on')) paintButtons();
        }
      );
    } catch (_) {
      uiLang = 'zh';
      triggerMode = 'select';
      denyHosts = [];
      hostDenied = false;
      barEnabled = false;
      autoQuoteOn = false;
      layout = normalizeLayout(null);
    }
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

  function ensureHost() {
    if (root && document.documentElement.contains(root) && bar) return;
    var existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();
    root = document.createElement('div');
    root.id = HOST_ID;
    root.style.cssText =
      'position:fixed;z-index:2147483646;top:0;left:0;width:0;height:0;pointer-events:none;background:transparent;border:0;margin:0;padding:0;overflow:hidden;';
    var shadow = root.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<style>' +
      ':host{all:initial}' +
      '.bar{pointer-events:auto;display:none;position:fixed;align-items:center;gap:4px;flex-wrap:wrap;' +
      'max-width:min(420px,92vw);padding:4px;border-radius:10px;background:#fff;border:1px solid #d1e7dd;' +
      'box-shadow:0 4px 16px rgba(15,40,25,.12);font:12px/1.2 system-ui,-apple-system,sans-serif}' +
      '.bar.is-on{display:flex}' +
      'button{appearance:none;border:0;border-radius:8px;padding:5px 8px;cursor:pointer;' +
      'display:inline-flex;align-items:center;gap:4px;' +
      'background:transparent;color:#166534;font:inherit;font-weight:600;white-space:nowrap}' +
      'button:hover{background:#ecfdf3}' +
      'button.ask{color:#0f172a}' +
      'button .ico{display:inline-flex;width:13px;height:13px;flex:none}' +
      'button .ico svg{width:13px;height:13px;display:block}' +
      'button .lab{max-width:4.5em;overflow:hidden;text-overflow:ellipsis}' +
      'input.ask-in{flex:1;min-width:100px;max-width:200px;border:1px solid #d1e7dd;border-radius:8px;' +
      'padding:6px 8px;font:inherit;color:#0f172a;background:#f8faf9;outline:none}' +
      'input.ask-in:focus{border-color:#86efac;background:#fff}' +
      '</style>' +
      '<div class="bar" part="bar"></div>';
    bar = shadow.querySelector('.bar');
    document.documentElement.appendChild(root);
  }

  function isEditable(el) {
    if (!el || el === document.documentElement) return false;
    var tag = (el.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (el.isContentEditable) return true;
    return false;
  }

  function currentSelection() {
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    var text = String(sel.toString() || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || text.length < 2) return null;
    var anchor = sel.anchorNode;
    var el =
      anchor && anchor.nodeType === 1
        ? anchor
        : anchor && anchor.parentElement
          ? anchor.parentElement
          : null;
    if (isEditable(el)) return null;
    var range = sel.getRangeAt(0);
    var rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return null;
    return { text: text, rect: rect };
  }

  function tplById(id) {
    var want = String(id || '').replace(/^tpl:/, '');
    for (var i = 0; i < templates.length; i++) {
      if (templates[i] && String(templates[i].id) === want) return templates[i];
    }
    return null;
  }

  var ICON = {
    tr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M10 8h4M10 12h2"/></svg>',
    ex: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M15.09 14c.18-.98.52-1.9 1.05-2.7a6 6 0 1 0-8.28 0c.53.8.87 1.72 1.05 2.7"/></svg>',
    ask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    mind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z"/><path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z"/><path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4"/><path d="M12 18v4"/></svg>',
    tpl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/></svg>',
  };

  function iconKeyForId(id) {
    if (id === 'tr' || id === 'ex' || id === 'ask') return id;
    if (String(id).indexOf('tpl:') === 0) {
      var tid = String(id).slice(4);
      if (tid === '__page_interpret__') return 'page';
      if (tid === '__mindmap__') return 'mind';
    }
    return 'tpl';
  }

  function shortLab(s) {
    var t = String(s || '').trim();
    return t.length > 5 ? t.slice(0, 5) : t;
  }

  function paintButtons() {
    if (!bar) return;
    bar.innerHTML = '';
    askInput = null;
    function addBtn(label, cls, iconKey, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      if (cls) b.className = cls;
      var ico = document.createElement('span');
      ico.className = 'ico';
      ico.innerHTML = ICON[iconKey] || ICON.tpl;
      var lab = document.createElement('span');
      lab.className = 'lab';
      lab.textContent = shortLab(label);
      b.appendChild(ico);
      b.appendChild(lab);
      b.title = String(label || '');
      b.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var cur = currentSelection();
        if (cur && cur.text) lastText = cur.text;
      });
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      });
      bar.appendChild(b);
    }
    function addInput() {
      var L = currentBarLabels();
      var inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'ask-in';
      inp.placeholder = L.ph || '追问选区…';
      inp.addEventListener('mousedown', function (e) {
        e.stopPropagation();
        var cur = currentSelection();
        if (cur && cur.text) lastText = cur.text;
      });
      inp.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        submitInput();
      });
      askInput = inp;
      bar.appendChild(inp);
    }
    var L = currentBarLabels();
    for (var i = 0; i < layout.length; i++) {
      var item = layout[i];
      if (!item || item.visible === false) continue;
      var id = item.id;
      if (id === 'tr') {
        addBtn(L.tr, '', 'tr', function () {
          fireAsk('__translate_zh__', L.trL, false);
        });
      } else if (id === 'ex') {
        addBtn(L.ex, '', 'ex', function () {
          fireAsk('__eli5__', L.exL, false);
        });
      } else if (id === 'ask') {
        addBtn(L.ask, 'ask', 'ask', function () {
          fireAsk('', L.askL, true);
        });
      } else if (id === 'input') {
        addInput();
      } else if (id.indexOf('tpl:') === 0) {
        (function (sk, ik) {
          if (!sk) return;
          addBtn(sk.label || '模板', '', ik, function () {
            fireAsk(sk.prompt || '', sk.label || '模板', false);
          });
        })(tplById(id), iconKeyForId(id));
      }
    }
  }

  function submitInput() {
    var L = currentBarLabels();
    var q = askInput ? String(askInput.value || '').trim() : '';
    if (q) {
      fireAsk(q, q.length > 24 ? q.slice(0, 24) + '…' : q, false);
      return;
    }
    fireAsk('', L.askL, true);
  }

  function flashBar(msg) {
    if (!bar) return;
    var tip = document.createElement('span');
    tip.textContent = msg;
    tip.style.cssText =
      'padding:0 6px;color:#166534;font:11px/1.2 system-ui,sans-serif;white-space:nowrap';
    bar.appendChild(tip);
    setTimeout(function () {
      try {
        tip.remove();
      } catch (_) {
        /* ignore */
      }
    }, 2200);
  }

  function fireAsk(prompt, label, draft) {
    var cur = currentSelection();
    var text = (cur && cur.text) || lastText || '';
    if (!text) {
      hide();
      return;
    }
    lastText = text;
    hide();
    runtimeSend('selection_ask', {
      prompt: prompt,
      selection: text,
      label: label,
      draft: !!draft,
    }).then(function (res) {
      if (!res || res.ok === false) {
        ensureHost();
        showAt({ top: 48, left: 12, width: 1, height: 1 });
        flashBar(res && res.error === 'extension_reloaded' ? '请刷新页面后重试' : '未打开侧栏，请点过目图标');
        return;
      }
      if (res.panelOpened === false) {
        ensureHost();
        showAt({ top: 48, left: 12, width: 1, height: 1 });
        flashBar('请点工具栏过目图标打开侧栏');
      }
    });
  }

  function hide() {
    if (bar) bar.classList.remove('is-on');
  }

  function barHasFocus() {
    if (!root || !root.shadowRoot || !bar) return false;
    var ae = root.shadowRoot.activeElement;
    return !!(ae && bar.contains(ae));
  }

  function showAt(rect) {
    ensureHost();
    paintButtons();
    var top = Math.max(8, rect.top - 44);
    var left = Math.max(8, Math.min(rect.left, window.innerWidth - 280));
    bar.style.top = top + 'px';
    bar.style.left = left + 'px';
    bar.classList.add('is-on');
    var cur = currentSelection();
    if (cur && cur.text) lastText = cur.text;
  }

  function refreshTemplates() {
    if (Date.now() - templatesAt < 5000 && templates.length) return Promise.resolve();
    return runtimeSend('selection_bar_skills').then(function (res) {
      templatesAt = Date.now();
      templates = res && res.ok && Array.isArray(res.skills) ? res.skills : [];
    });
  }

  function onMaybeShow() {
    clearTimeout(hideTimer);
    clearTimeout(showTimer);
    showTimer = setTimeout(function () {
      var cur = currentSelection();
      if (!cur) {
        if (!barHasFocus()) hide();
        return;
      }
      publishQuote(cur.text);
      if (!canShowBar()) {
        hide();
        return;
      }
      // Show immediately — don't block on SW / skills.
      showAt(cur.rect);
      refreshTemplates().then(function () {
        if (!canShowBar() || !bar || !bar.classList.contains('is-on')) return;
        // Don't wipe the input while the user is typing.
        if (barHasFocus()) return;
        paintButtons();
      });
    }, 40);
  }

  loadBarPrefs();
  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes) return;
      if (
        changes[UI_LANG_KEY] ||
        changes[TRIGGER_KEY] ||
        changes[DENY_KEY] ||
        changes[BAR_PREF_KEY] ||
        changes[AUTO_QUOTE_KEY] ||
        changes[LAYOUT_KEY]
      ) {
        loadBarPrefs();
      }
    });
  } catch (_) {
    /* ignore */
  }
  document.addEventListener(
    'keydown',
    function (e) {
      if (e.key === 'Alt') {
        altHeld = true;
        onMaybeShow();
      }
    },
    true
  );
  document.addEventListener(
    'mouseup',
    function (e) {
      if (e && e.altKey) altHeld = true;
      onMaybeShow();
    },
    true
  );
  document.addEventListener(
    'keyup',
    function (e) {
      if (e.key === 'Escape') hide();
      if (e.key === 'Alt') {
        altHeld = false;
        if (triggerMode === 'alt') hide();
        return;
      }
      onMaybeShow();
    },
    true
  );
  document.addEventListener(
    'selectionchange',
    function () {
      var cur = currentSelection();
      if (!cur) {
        // Clicking the ask input collapses selection — keep the bar while focused.
        if (barHasFocus()) return;
        hide();
        return;
      }
      onMaybeShow();
    },
    true
  );
  document.addEventListener(
    'scroll',
    function () {
      hide();
    },
    true
  );
  document.addEventListener(
    'mousedown',
    function (e) {
      if (root && (e.target === root || (root.shadowRoot && root.shadowRoot.contains(e.target)))) {
        return;
      }
      hideTimer = setTimeout(hide, 0);
    },
    true
  );
})();
