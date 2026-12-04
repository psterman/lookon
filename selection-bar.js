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
  var quotedTabs = [];
  var quotedFiles = [];
  var mentionPane = 'tabs';
  var mentionRange = null;
  var mentionIdx = 0;
  var mentionItems = [];
  var mentionToken = 0;
  var mentionCache = { tabs: [], tpls: [] };
  var FILE_MAX = 3;
  var FILE_BYTES = 200000;
  var FILE_CHARS = 24000;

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
    zh: {
      tr: '译',
      trL: '译成中文',
      ex: '解释',
      exL: '通俗讲解',
      ask: '追问',
      askL: '追问选区',
      ph: '追问选区，或 @标签 / @模板…',
      tabs: '标签页',
      tpls: '提示词',
      files: '上传',
      empty: '没有匹配项',
      upload: '选择文本文件…',
      uploadHint: '支持 txt/md/json/csv。图片/PDF 暂不支持。',
    },
    'zh-TW': {
      tr: '譯',
      trL: '譯成中文',
      ex: '解釋',
      exL: '通俗講解',
      ask: '追問',
      askL: '追問選區',
      ph: '追問選區，或 @標籤 / @模板…',
      tabs: '標籤頁',
      tpls: '提示詞',
      files: '上傳',
      empty: '沒有匹配項',
      upload: '選擇文本檔…',
      uploadHint: '支援 txt/md/json/csv。圖片/PDF 暫不支援。',
    },
    en: {
      tr: 'Tr',
      trL: 'Translate',
      ex: 'Explain',
      exL: 'Plain talk',
      ask: 'Ask',
      askL: 'Ask about selection',
      ph: 'Ask, or @tab / @template…',
      tabs: 'Tabs',
      tpls: 'Prompts',
      files: 'Files',
      empty: 'No matches',
      upload: 'Choose text files…',
      uploadHint: 'txt/md/json/csv. Images/PDF not supported.',
    },
    ja: {
      tr: '訳',
      trL: '日本語へ',
      ex: '説明',
      exL: 'やさしく説明',
      ask: '質問',
      askL: '選択を質問',
      ph: '質問、または @タブ / @テンプレ…',
      tabs: 'タブ',
      tpls: 'テンプレ',
      files: 'ファイル',
      empty: '一致なし',
      upload: 'テキストファイル…',
      uploadHint: 'txt/md/json/csv。画像/PDF 非対応。',
    },
    ko: {
      tr: '번역',
      trL: '한국어로',
      ex: '설명',
      exL: '쉽게 설명',
      ask: '질문',
      askL: '선택 질문',
      ph: '질문, 또는 @탭 / @템플릿…',
      tabs: '탭',
      tpls: '템플릿',
      files: '파일',
      empty: '일치 없음',
      upload: '텍스트 파일…',
      uploadHint: 'txt/md/json/csv. 이미지/PDF 미지원.',
    },
    es: {
      tr: 'Tr',
      trL: 'Traducir',
      ex: 'Explicar',
      exL: 'En simple',
      ask: 'Preguntar',
      askL: 'Preguntar selección',
      ph: 'Preguntar, o @pestaña / @plantilla…',
      tabs: 'Pestañas',
      tpls: 'Plantillas',
      files: 'Archivos',
      empty: 'Sin coincidencias',
      upload: 'Elegir texto…',
      uploadHint: 'txt/md/json/csv. Sin imágenes/PDF.',
    },
    ru: {
      tr: 'Пер',
      trL: 'Перевести',
      ex: 'Объяснить',
      exL: 'Простыми словами',
      ask: 'Спросить',
      askL: 'Спросить о выделении',
      ph: 'Спросить, или @вкладка / @шаблон…',
      tabs: 'Вкладки',
      tpls: 'Шаблоны',
      files: 'Файлы',
      empty: 'Нет совпадений',
      upload: 'Выбрать текст…',
      uploadHint: 'txt/md/json/csv. Без изображений/PDF.',
    },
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
      var meta = {
        title: String(document.title || '').trim(),
        url: String(location.href || '').trim(),
        favIconUrl: '',
      };
      try {
        var icon = document.querySelector('link[rel~="icon"]');
        if (icon && icon.href) meta.favIconUrl = String(icon.href);
      } catch (_) {
        /* ignore */
      }
      chrome.storage.local.set({
        [QUOTE_KEY]: s.slice(0, 2000),
        lookon_quoted_selection_meta: meta,
      });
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
      'max-width:min(460px,94vw);padding:4px;border-radius:10px;background:#fff;border:1px solid #d1e7dd;' +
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
      'input.ask-in{flex:1;min-width:120px;max-width:240px;border:1px solid #d1e7dd;border-radius:8px;' +
      'padding:6px 8px;font:inherit;color:#0f172a;background:#f8faf9;outline:none}' +
      'input.ask-in:focus{border-color:#86efac;background:#fff}' +
      '.chips{display:none;width:100%;flex-wrap:wrap;gap:4px;padding:0 2px 2px}' +
      '.chips.is-on{display:flex}' +
      '.chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 6px;' +
      'border-radius:999px;background:#ecfdf3;color:#166534;font-size:11px}' +
      '.chip img{width:12px;height:12px;border-radius:2px;flex:none;object-fit:cover}' +
      '.chip .lab{min-width:0;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.chip .x{border:0;background:transparent;color:#166534;cursor:pointer;padding:0 2px;font:inherit}' +
      '.mention{pointer-events:auto;display:none;position:fixed;z-index:1;min-width:220px;max-width:min(320px,92vw);' +
      'max-height:240px;overflow:auto;padding:6px;border-radius:10px;background:#fff;border:1px solid #d1e7dd;' +
      'box-shadow:0 8px 24px rgba(15,40,25,.14);font:12px/1.3 system-ui,-apple-system,sans-serif}' +
      '.mention.is-on{display:block}' +
      '.subtabs{display:flex;gap:4px;margin-bottom:6px}' +
      '.subtab{flex:1;justify-content:center;padding:4px 6px;border-radius:6px;color:#475569;font-weight:500}' +
      '.subtab.is-on{background:#ecfdf3;color:#166534}' +
      '.pane{display:none;flex-direction:column;gap:2px}' +
      '.pane.is-on{display:flex}' +
      '.mitem{width:100%;justify-content:flex-start;padding:6px 8px;border-radius:6px;color:#0f172a;font-weight:500;' +
      'overflow:hidden;text-overflow:ellipsis}' +
      '.mitem.is-active,.mitem:hover{background:#ecfdf3}' +
      '.mempty{padding:8px;color:#64748b}' +
      '.upload-btn{width:100%;justify-content:center;background:#ecfdf3;color:#166534;margin-bottom:4px}' +
      '.upload-hint{font-size:11px;color:#64748b;padding:2px 4px}' +
      '</style>' +
      '<div class="bar" part="bar"></div>' +
      '<div class="mention" hidden></div>';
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

  function findAtQuery(text, caret) {
    var s = String(text || '');
    var pos = Math.max(0, Math.min(Number(caret) || 0, s.length));
    var before = s.slice(0, pos);
    var at = before.lastIndexOf('@');
    if (at < 0) return null;
    if (at > 0 && !/[\s\n\r]/.test(before.charAt(at - 1))) return null;
    var query = before.slice(at + 1);
    if (/[\s\n\r]/.test(query)) return null;
    return { start: at, end: pos, query: query };
  }

  function replaceAtRange(text, range, insert) {
    var s = String(text || '');
    var start = Math.max(0, Number(range && range.start) || 0);
    var end = Math.max(start, Number(range && range.end) || start);
    var next = s.slice(0, start) + String(insert || '') + s.slice(end);
    return { text: next, caret: start + String(insert || '').length };
  }

  function filterMention(items, query) {
    var q = String(query || '')
      .trim()
      .toLowerCase();
    var list = Array.isArray(items) ? items : [];
    if (!q) return list.slice();
    return list.filter(function (item) {
      var hay = [item.title, item.url, item.label, item.prompt, item.id]
        .map(function (x) {
          return String(x || '').toLowerCase();
        })
        .join('\n');
      return hay.indexOf(q) >= 0;
    });
  }

  function isTextFile(name, mime) {
    var m = String(mime || '').toLowerCase();
    if (m.indexOf('text/') === 0) return true;
    if (
      m === 'application/json' ||
      m === 'application/xml' ||
      m === 'application/javascript' ||
      m === 'application/x-javascript' ||
      m === 'application/typescript'
    )
      return true;
    var base = String(name || '')
      .trim()
      .toLowerCase()
      .split(/[/\\]/)
      .pop();
    var ext = base && base.indexOf('.') >= 0 ? base.split('.').pop() : '';
    return (
      ' txt md markdown json csv tsv log yml yaml xml html htm css js mjs cjs ts tsx jsx py rb go rs java kt swift c h cpp hpp cs php sh bat ps1 sql ini toml env conf cfg rtf '
        .indexOf(' ' + String(ext || '') + ' ') >= 0
    );
  }

  function mentionPop() {
    return root && root.shadowRoot ? root.shadowRoot.querySelector('.mention') : null;
  }

  function hideMention() {
    var pop = mentionPop();
    if (!pop) return;
    pop.hidden = true;
    pop.classList.remove('is-on');
    pop.innerHTML = '';
    mentionItems = [];
    mentionRange = null;
    mentionIdx = 0;
  }

  function mentionOpen() {
    var pop = mentionPop();
    return !!(pop && !pop.hidden && pop.classList.contains('is-on'));
  }

  function paintChips() {
    if (!bar) return;
    var host = bar.querySelector('.chips');
    if (!host) return;
    host.innerHTML = '';
    if (!quotedTabs.length && !quotedFiles.length) {
      host.classList.remove('is-on');
      return;
    }
    host.classList.add('is-on');
    quotedTabs.forEach(function (tab) {
      var chip = document.createElement('span');
      chip.className = 'chip';
      chip.title = tab.url || tab.title || '';
      if (tab.favIconUrl) {
        var img = document.createElement('img');
        img.src = tab.favIconUrl;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', function () {
          img.remove();
        });
        chip.appendChild(img);
      }
      var lab = document.createElement('span');
      lab.className = 'lab';
      lab.textContent = (tab.title || tab.url || String(tab.id)).slice(0, 28);
      chip.appendChild(lab);
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'x';
      x.textContent = '×';
      x.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
      });
      x.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        quotedTabs = quotedTabs.filter(function (t) {
          return t.id !== tab.id;
        });
        paintChips();
      });
      chip.appendChild(x);
      host.appendChild(chip);
    });
    quotedFiles.forEach(function (file) {
      var chip = document.createElement('span');
      chip.className = 'chip';
      chip.title = file.name || '';
      var lab = document.createElement('span');
      lab.className = 'lab';
      lab.textContent = String(file.name || 'file').slice(0, 28);
      chip.appendChild(lab);
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'x';
      x.textContent = '×';
      x.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
      });
      x.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        quotedFiles = quotedFiles.filter(function (f) {
          return f.id !== file.id;
        });
        paintChips();
      });
      chip.appendChild(x);
      host.appendChild(chip);
    });
  }

  function syncMentionActive() {
    var pop = mentionPop();
    if (!pop) return;
    pop.querySelectorAll('.mitem').forEach(function (el) {
      var idx = Number(el.getAttribute('data-idx'));
      if (idx === mentionIdx) el.classList.add('is-active');
      else el.classList.remove('is-active');
    });
  }

  function setMentionPane(pane) {
    mentionPane = pane === 'tpls' || pane === 'files' ? pane : 'tabs';
    paintMention({ tabs: mentionCache.tabs || [], tpls: mentionCache.tpls || [] });
  }

  function fillMentionList(pane, items, kind) {
    var L = currentBarLabels();
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'mempty';
      empty.textContent = L.empty || '没有匹配项';
      pane.appendChild(empty);
      return;
    }
    items.forEach(function (item) {
      var idx = mentionItems.length;
      mentionItems.push(item);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mitem' + (idx === mentionIdx ? ' is-active' : '');
      btn.setAttribute('data-idx', String(idx));
      btn.textContent = kind === 'tab' ? item.title || item.url : item.label || item.id;
      btn.title = kind === 'tab' ? item.url || '' : String(item.prompt || '').slice(0, 120);
      btn.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
        pickMention(item);
      });
      pane.appendChild(btn);
    });
  }

  function paintUploadPane(pane) {
    var L = currentBarLabels();
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'upload-btn';
    btn.textContent = L.upload || '选择文本文件…';
    var input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    input.multiple = true;
    input.accept =
      '.txt,.md,.markdown,.json,.csv,.tsv,.log,.yml,.yaml,.xml,.html,.htm,.css,.js,.mjs,.ts,.tsx,.jsx,.py,.rb,.go,.rs,.java,.sql,.toml,.ini,.env,text/plain,application/json';
    btn.addEventListener('mousedown', function (e) {
      e.preventDefault();
    });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      input.click();
    });
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []);
      input.value = '';
      readMentionFiles(files);
    });
    var hint = document.createElement('div');
    hint.className = 'upload-hint';
    hint.textContent = L.uploadHint || '支持 txt/md/json/csv。图片/PDF 暂不支持。';
    pane.appendChild(btn);
    pane.appendChild(input);
    pane.appendChild(hint);
  }

  function readMentionFiles(fileList) {
    var i = 0;
    function next() {
      if (i >= fileList.length) {
        if (mentionRange && askInput) {
          var cleared = replaceAtRange(askInput.value, mentionRange, '');
          askInput.value = cleared.text;
          try {
            askInput.setSelectionRange(cleared.caret, cleared.caret);
          } catch (_) {
            /* ignore */
          }
        }
        hideMention();
        paintChips();
        try {
          if (askInput) askInput.focus();
        } catch (_) {
          /* ignore */
        }
        return;
      }
      var file = fileList[i++];
      if (!file) return next();
      if (!isTextFile(file.name, file.type)) return next();
      if (file.size > FILE_BYTES) return next();
      if (quotedFiles.length >= FILE_MAX) return next();
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '').slice(0, FILE_CHARS);
        if (text.trim()) {
          quotedFiles.push({
            id: 'f_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            name: String(file.name || 'file'),
            text: text,
          });
        }
        next();
      };
      reader.onerror = function () {
        next();
      };
      reader.readAsText(file);
    }
    next();
  }

  function paintMention(groups) {
    var pop = mentionPop();
    if (!pop || !bar) return;
    var L = currentBarLabels();
    var tabs = (groups && groups.tabs) || [];
    var tpls = (groups && groups.tpls) || [];
    mentionCache = { tabs: tabs, tpls: tpls };
    pop.innerHTML = '';
    mentionItems = [];

    var sub = document.createElement('div');
    sub.className = 'subtabs';
    [
      ['tabs', L.tabs || '标签页'],
      ['tpls', L.tpls || '提示词'],
      ['files', L.files || '上传'],
    ].forEach(function (pair) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'subtab' + (mentionPane === pair[0] ? ' is-on' : '');
      btn.textContent = pair[1];
      btn.addEventListener('mousedown', function (e) {
        e.preventDefault();
      });
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        setMentionPane(pair[0]);
      });
      sub.appendChild(btn);
    });
    pop.appendChild(sub);

    var paneTabs = document.createElement('div');
    paneTabs.className = 'pane' + (mentionPane === 'tabs' ? ' is-on' : '');
    fillMentionList(paneTabs, tabs, 'tab');
    pop.appendChild(paneTabs);

    var paneTpls = document.createElement('div');
    paneTpls.className = 'pane' + (mentionPane === 'tpls' ? ' is-on' : '');
    fillMentionList(paneTpls, tpls, 'tpl');
    pop.appendChild(paneTpls);

    var paneFiles = document.createElement('div');
    paneFiles.className = 'pane' + (mentionPane === 'files' ? ' is-on' : '');
    paintUploadPane(paneFiles);
    pop.appendChild(paneFiles);

    var rect = bar.getBoundingClientRect();
    pop.style.top = Math.min(window.innerHeight - 260, rect.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 240)) + 'px';
    pop.hidden = false;
    pop.classList.add('is-on');
    if (mentionIdx >= mentionItems.length) mentionIdx = 0;
    syncMentionActive();
  }

  function pickMention(item) {
    if (!askInput || !item || !mentionRange) {
      hideMention();
      return;
    }
    if (item.kind === 'tab') {
      if (
        !quotedTabs.some(function (t) {
          return t.id === item.id;
        })
      ) {
        quotedTabs.push({
          id: item.id,
          title: item.title,
          url: item.url,
          favIconUrl: item.favIconUrl || '',
        });
        if (quotedTabs.length > 6) quotedTabs = quotedTabs.slice(-6);
      }
      paintChips();
      var cleared = replaceAtRange(askInput.value, mentionRange, '');
      askInput.value = cleared.text;
      try {
        askInput.setSelectionRange(cleared.caret, cleared.caret);
      } catch (_) {
        /* ignore */
      }
    } else {
      var insert = String(item.prompt || '').trim();
      var next = replaceAtRange(askInput.value, mentionRange, insert);
      askInput.value = next.text;
      try {
        askInput.setSelectionRange(next.caret, next.caret);
      } catch (_) {
        /* ignore */
      }
    }
    hideMention();
    try {
      askInput.focus();
    } catch (_) {
      /* ignore */
    }
  }

  function refreshMention() {
    if (!askInput) return;
    var caret = askInput.selectionStart != null ? askInput.selectionStart : askInput.value.length;
    var hit = findAtQuery(askInput.value, caret);
    if (!hit) {
      hideMention();
      return;
    }
    mentionRange = { start: hit.start, end: hit.end };
    var token = ++mentionToken;
    Promise.all([
      runtimeSend('page_fab_action', { action: 'list_tabs' }),
      runtimeSend('page_fab_action', { action: 'list_prompts' }),
    ]).then(function (pair) {
      if (token !== mentionToken) return;
      var tabRes = pair[0] || {};
      var tplRes = pair[1] || {};
      var tabs = ((tabRes && tabRes.tabs) || [])
        .filter(function (t) {
          return t && t.id != null && /^https?:\/\//i.test(String(t.url || ''));
        })
        .slice(0, 40)
        .map(function (t) {
          return {
            kind: 'tab',
            id: t.id,
            title: String(t.title || t.url || '').trim(),
            url: String(t.url || ''),
            favIconUrl: String(t.favIconUrl || ''),
          };
        });
      var tpls = ((tplRes && tplRes.prompts) || [])
        .filter(function (p) {
          return p && String(p.prompt || '').trim();
        })
        .slice(0, 40)
        .map(function (p) {
          return {
            kind: 'tpl',
            id: String(p.id || p.label || ''),
            label: String(p.label || p.id || '模板'),
            prompt: String(p.prompt || ''),
          };
        });
      var filteredTabs = filterMention(tabs, hit.query);
      var filteredTpls = filterMention(tpls, hit.query);
      if (hit.query) {
        if (mentionPane === 'tabs' && !filteredTabs.length && filteredTpls.length) mentionPane = 'tpls';
        else if (mentionPane === 'tpls' && !filteredTpls.length && filteredTabs.length)
          mentionPane = 'tabs';
        else if (mentionPane === 'files' && (filteredTabs.length || filteredTpls.length))
          mentionPane = filteredTabs.length ? 'tabs' : 'tpls';
      }
      mentionIdx = 0;
      paintMention({ tabs: filteredTabs, tpls: filteredTpls });
    });
  }

  function paintButtons() {
    if (!bar) return;
    var keepValue = askInput ? String(askInput.value || '') : '';
    var keepTabs = quotedTabs.slice();
    var keepFiles = quotedFiles.slice();
    bar.innerHTML = '';
    askInput = null;
    quotedTabs = keepTabs;
    quotedFiles = keepFiles;
    hideMention();

    var chips = document.createElement('div');
    chips.className = 'chips';
    bar.appendChild(chips);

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
      inp.placeholder = L.ph || '追问选区，或 @标签 / @模板…';
      if (keepValue) inp.value = keepValue;
      inp.addEventListener('mousedown', function (e) {
        e.stopPropagation();
        var cur = currentSelection();
        if (cur && cur.text) lastText = cur.text;
      });
      inp.addEventListener('input', function () {
        refreshMention();
      });
      inp.addEventListener('click', function () {
        refreshMention();
      });
      inp.addEventListener('keydown', function (e) {
        if (mentionOpen()) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            if (mentionItems.length) {
              mentionIdx = (mentionIdx + 1) % mentionItems.length;
              syncMentionActive();
            }
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            if (mentionItems.length) {
              mentionIdx = (mentionIdx - 1 + mentionItems.length) % mentionItems.length;
              syncMentionActive();
            }
            return;
          }
          if (e.key === 'Enter' || e.key === 'Tab') {
            if (mentionItems[mentionIdx]) {
              e.preventDefault();
              e.stopPropagation();
              pickMention(mentionItems[mentionIdx]);
              return;
            }
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            hideMention();
            return;
          }
        }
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
    paintChips();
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
    var tabs = quotedTabs.slice();
    var files = quotedFiles.slice();
    var titleParts = [];
    if (tabs.length === 1) titleParts.push(tabs[0].title);
    else if (tabs.length > 1) titleParts.push(tabs[0].title + ' +' + (tabs.length - 1));
    if (files.length === 1) titleParts.push(files[0].name);
    else if (files.length > 1) titleParts.push(files[0].name + ' +' + (files.length - 1));
    hide();
    runtimeSend('selection_ask', {
      prompt: prompt,
      selection: text,
      label: label,
      draft: !!draft,
      quoteTitle: titleParts.filter(Boolean).join(' · '),
      quoteTabIds: tabs.map(function (t) {
        return t.id;
      }),
      quoteFiles: files.map(function (f) {
        return { name: f.name, text: f.text };
      }),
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
    hideMention();
    quotedTabs = [];
    quotedFiles = [];
    if (bar) bar.classList.remove('is-on');
  }

  function barHasFocus() {
    if (!root || !root.shadowRoot || !bar) return false;
    var ae = root.shadowRoot.activeElement;
    if (ae && (bar.contains(ae) || (mentionPop() && mentionPop().contains(ae)))) return true;
    return mentionOpen();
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
      if (mentionOpen()) {
        hideMention();
        return;
      }
      hideTimer = setTimeout(hide, 0);
    },
    true
  );
})();
