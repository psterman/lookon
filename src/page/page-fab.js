/** Lookon page FAB: drag + edge snap; hover menu; click opens side panel. */
(function () {
  // Kimi/ChatGPT/Gemini SPAs: saved-page owns the ball. Elsewhere keep this draggable FAB.
  try {
    if (
      /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$|^(www\.)?(chatgpt\.com|chat\.openai\.com)$|^gemini\.google\.com$/.test(
        location.hostname,
      ) ||
      ((location.hostname === '127.0.0.1' || location.hostname === 'localhost') &&
        location.port === '3080')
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
  var floatQuotedTabs = [];
  var floatQuotedFiles = [];
  var floatMentionItems = [];
  var floatMentionIdx = 0;
  var floatMentionRange = null;
  var floatMentionToken = 0;
  var floatMentionPane = 'tabs';
  var floatMentionCache = { tabs: [], tpls: [] };
  var floatPlusPane = 'files';
  var floatPlusToken = 0;
  var floatPlusCache = { tabs: [], tpls: [] };
  var FLOAT_FILE_MAX = 3;
  var FLOAT_FILE_BYTES = 200000;
  var FLOAT_FILE_CHARS = 24000;
  var FLOAT_TEXT_EXTS = {
    txt: 1,
    md: 1,
    markdown: 1,
    json: 1,
    csv: 1,
    tsv: 1,
    log: 1,
    yml: 1,
    yaml: 1,
    xml: 1,
    html: 1,
    htm: 1,
    css: 1,
    js: 1,
    mjs: 1,
    ts: 1,
    tsx: 1,
    jsx: 1,
    py: 1,
    sql: 1,
    toml: 1,
    ini: 1,
    env: 1,
  };

  function isFloatTextFile(name, mime) {
    var m = String(mime || '').toLowerCase();
    if (m.indexOf('text/') === 0 || m === 'application/json' || m === 'application/xml') return true;
    var base = String(name || '')
      .toLowerCase()
      .split(/[/\\]/)
      .pop();
    var ext = base && base.indexOf('.') >= 0 ? base.split('.').pop() : '';
    return !!FLOAT_TEXT_EXTS[ext];
  }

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
      configureAdd: '自定义菜单',
      askSend: '发送',
      askPh: '提问，或 @标签 / @模板…',
      promptsEmpty: '暂无提示词',
      mentionTabs: '打开的标签',
      mentionTpls: '提示词模板',
      mentionEmpty: '没有匹配项',
      mentionPaneTabs: '标签页',
      mentionPaneTpls: '提示词',
      mentionPaneFiles: '上传',
      mentionUploadBtn: '选择文本文件…',
      mentionUploadHint: '当前通道多为纯文本：支持 txt/md/json/csv。图片/PDF 暂不支持。',
      mentionUploadUnsupported: '暂不支持该文件类型',
      mentionUploadTooBig: '文件过大（上限约 200KB）',
      mentionUploadLimit: '最多 3 个文件',
      plusMenuTitle: '添加引用',
      plusAddFiles: '添加文件',
      plusAddFilesSub: '选择文本文件附加到提问（图片/PDF 暂不支持）',
      plusOpenTabs: '打开的标签',
      plusOpenTabsSub: '引用已打开网页的正文',
      plusTemplates: '提示词模板',
      plusTemplatesSub: '插入模板提示词',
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
      configureAdd: '自訂選單',
      askSend: '發送',
      askPh: '提問，或 @標籤 / @模板…',
      promptsEmpty: '暫無提示詞',
      mentionTabs: '開啟的標籤',
      mentionTpls: '提示詞模板',
      mentionEmpty: '沒有匹配項',
      mentionPaneTabs: '標籤頁',
      mentionPaneTpls: '提示詞',
      mentionPaneFiles: '上傳',
      mentionUploadBtn: '選擇文本檔…',
      mentionUploadHint: '目前通道多為純文字：支援 txt/md/json/csv。圖片/PDF 暫不支援。',
      mentionUploadUnsupported: '暫不支援該檔案類型',
      mentionUploadTooBig: '檔案過大（上限約 200KB）',
      mentionUploadLimit: '最多 3 個檔案',
      plusMenuTitle: '添加引用',
      plusAddFiles: '添加檔案',
      plusAddFilesSub: '選擇文本檔附加到提問（圖片/PDF 暫不支援）',
      plusOpenTabs: '開啟的標籤',
      plusOpenTabsSub: '引用已開啟網頁的正文',
      plusTemplates: '提示詞模板',
      plusTemplatesSub: '插入模板提示詞',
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
      configureAdd: 'Customize menu',
      askSend: 'Send',
      askPh: 'Ask, or @tab / @template…',
      promptsEmpty: 'No prompts yet',
      mentionTabs: 'Open tabs',
      mentionTpls: 'Prompt templates',
      mentionEmpty: 'No matches',
      mentionPaneTabs: 'Tabs',
      mentionPaneTpls: 'Prompts',
      mentionPaneFiles: 'Upload',
      mentionUploadBtn: 'Choose text file…',
      mentionUploadHint: 'Lanes are mostly text-only: txt/md/json/csv OK. Images/PDFs not supported yet.',
      mentionUploadUnsupported: 'File type not supported',
      mentionUploadTooBig: 'File too large (max ~200KB)',
      mentionUploadLimit: 'Up to 3 files',
      plusMenuTitle: 'Add context',
      plusAddFiles: 'Add files',
      plusAddFilesSub: 'Attach text files to your ask (images/PDFs not supported yet)',
      plusOpenTabs: 'Open tabs',
      plusOpenTabsSub: 'Quote body text from open pages',
      plusTemplates: 'Prompt templates',
      plusTemplatesSub: 'Insert a prompt template',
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
      configureAdd: 'メニューをカスタム',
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
      configureAdd: '메뉴 사용자 지정',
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
      configureAdd: 'Personalizar menú',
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
      configureAdd: 'Настроить меню',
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
      import_tpl: 1,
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
  function hideEdgeGuide() {
    if (!root || !root.shadowRoot) return;
    var guide = root.shadowRoot.querySelector('.edge-guide');
    var fabEl = root.shadowRoot.querySelector('.fab');
    if (guide) {
      guide.classList.remove('is-on', 'is-left', 'is-right');
      guide.style.removeProperty('--edge-op');
      guide.style.removeProperty('--edge-h');
      guide.style.removeProperty('--edge-w');
      guide.style.removeProperty('--edge-blur');
    }
    if (fabEl) {
      fabEl.classList.remove('is-attract');
      fabEl.style.removeProperty('--attract-x');
      fabEl.style.removeProperty('--attract-s');
      fabEl.style.removeProperty('--attract-g');
    }
  }

  function edgeProximity(t) {
    var x = Math.max(0, Math.min(1, t));
    return x * x * (3 - 2 * x);
  }

  function paintEdgeGuide(left, top) {
    if (!root || !root.shadowRoot) return;
    var guide = root.shadowRoot.querySelector('.edge-guide');
    var fabEl = root.shadowRoot.querySelector('.fab');
    if (!guide) return;
    var zone = 72;
    var nearLeft = left <= zone;
    var nearRight = left >= window.innerWidth - FAB - zone;
    if (!nearLeft && !nearRight) {
      hideEdgeGuide();
      return;
    }
    var dist = nearLeft ? left : Math.max(0, window.innerWidth - FAB - left);
    var strength = edgeProximity(1 - dist / zone);
    var guideH = 44 + 28 * strength;
    var guideW = 16 + 14 * strength;
    var y = Math.max(0, Math.min(window.innerHeight - guideH, top + (FAB - guideH) / 2));
    guide.style.top = y + 'px';
    guide.style.setProperty('--edge-op', String(0.12 + 0.78 * strength));
    guide.style.setProperty('--edge-h', guideH + 'px');
    guide.style.setProperty('--edge-w', guideW + 'px');
    guide.style.setProperty('--edge-blur', 8.5 - 4.5 * strength + 'px');
    guide.classList.toggle('is-left', nearLeft);
    guide.classList.toggle('is-right', !nearLeft && nearRight);
    guide.classList.add('is-on');
    // During drag, keep the ball under the cursor — attract transform makes
    // the visual stick to the pointer / edge and feels undraggable.
    if (fabEl && !fabEl.classList.contains('is-drag')) {
      var pull = 5 * strength;
      fabEl.classList.add('is-attract');
      fabEl.style.setProperty('--attract-x', (nearLeft ? -pull : pull) + 'px');
      fabEl.style.setProperty('--attract-s', String(1 + 0.04 * strength));
      fabEl.style.setProperty('--attract-g', String(strength));
    } else if (fabEl) {
      fabEl.classList.remove('is-attract');
      fabEl.style.removeProperty('--attract-x');
      fabEl.style.removeProperty('--attract-s');
      fabEl.style.removeProperty('--attract-g');
    }
  }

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
    hideEdgeGuide();
  }

  /** Flip menu / float-ask below the ball when upward would clip the viewport. */
  function placePopNearFab(el) {
    if (!el || !root) return;
    var fabTop = pos.top == null ? defaultTop() : clampTop(pos.top);
    var wasOn = el.classList.contains('is-on');
    if (!wasOn) {
      el.style.visibility = 'hidden';
      el.classList.add('is-on');
    }
    var h = el.offsetHeight || 160;
    var w = el.offsetWidth || 168;
    if (!wasOn) {
      el.classList.remove('is-on');
      el.style.visibility = '';
    }
    var spaceAbove = fabTop;
    var spaceBelow = Math.max(0, window.innerHeight - fabTop - FAB);
    var openBelow = spaceAbove < h + 16 && spaceBelow >= spaceAbove;
    el.classList.toggle('is-below', openBelow);
    var leftEdge = pos.edge === 'left';
    var hostLeft = leftEdge ? EDGE : Math.max(EDGE, window.innerWidth - FAB - EDGE);
    el.style.left = '';
    el.style.right = '';
    if (leftEdge) {
      el.style.left = '0';
      el.style.right = 'auto';
      if (hostLeft + w > window.innerWidth - 8) {
        el.style.left = -Math.min(Math.max(0, hostLeft - 8), Math.max(0, w - FAB)) + 'px';
      }
    } else if (hostLeft + FAB - w < 8) {
      el.style.right = 'auto';
      el.style.left = 8 - hostLeft + 'px';
    }
  }

  function showMenu(menu) {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = 0;
    }
    placePopNearFab(menu);
    menu.classList.add('is-on');
  }

  function scheduleHide(menu) {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      menu.classList.remove('is-on');
      menu.classList.remove('is-below');
      menu.style.left = '';
      menu.style.right = '';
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
    shortcutIds.forEach(function (act) {
      if (act === 'prompts') return; // painted separately with submenu
      var btn = document.createElement('button');
      btn.type = 'button';
      if (isFabTplId(act)) {
        btn.setAttribute('data-act', 'prompt_by_id');
        btn.setAttribute('data-tpl-id', act.slice(4));
        btn.textContent = shortcutLabels[act] || act.slice(4);
      } else if (act === 'import_tpl') {
        btn.setAttribute('data-act', 'import_tpl');
        btn.className = 'is-import';
        btn.textContent = labelFor('importTpl') || '导入模板';
        btn.title = labelFor('importTpl') || '导入模板';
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
    var cfgLabel = labelFor('configureAdd') || '自定义菜单';
    cfg.textContent = cfgLabel;
    cfg.setAttribute('aria-label', cfgLabel);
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
      b.setAttribute('data-tip', tip);
      hideRow.appendChild(b);
    });
    menu.appendChild(hideRow);
    Array.prototype.forEach.call(menu.children, function (el, i) {
      el.style.setProperty('--fab-i', String(i));
    });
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

  function hideFloatMention() {
    if (!root || !root.shadowRoot) return;
    var pop = root.shadowRoot.querySelector('.float-mention');
    if (!pop) return;
    pop.hidden = true;
    pop.classList.remove('is-on');
    pop.innerHTML = '';
    floatMentionItems = [];
    floatMentionRange = null;
    floatMentionIdx = 0;
  }

  function hideFloatPlus() {
    if (!root || !root.shadowRoot) return;
    var fly = root.shadowRoot.querySelector('.float-plus');
    var btn = root.shadowRoot.querySelector('.float-plus-btn');
    if (fly) {
      fly.hidden = true;
      fly.classList.remove('is-on');
      fly.innerHTML = '';
    }
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function isFloatPlusOpen() {
    if (!root || !root.shadowRoot) return false;
    var fly = root.shadowRoot.querySelector('.float-plus');
    return !!(fly && !fly.hidden && fly.classList.contains('is-on'));
  }

  function setFloatPlusPane(pane) {
    floatPlusPane = pane === 'tabs' || pane === 'tpls' ? pane : 'files';
    if (!root || !root.shadowRoot) return;
    var fly = root.shadowRoot.querySelector('.float-plus');
    if (!fly) return;
    fly.querySelectorAll('.float-plus-item').forEach(function (btn) {
      if (btn.getAttribute('data-pane') === floatPlusPane) btn.classList.add('is-on');
      else btn.classList.remove('is-on');
    });
    paintFloatPlusRight();
  }

  function paintFloatPlusLeft() {
    if (!root || !root.shadowRoot) return;
    var left = root.shadowRoot.querySelector('.float-plus-left');
    if (!left) return;
    left.innerHTML = '';
    [
      ['files', labelFor('plusAddFiles') || '添加文件'],
      ['tabs', labelFor('plusOpenTabs') || '打开的标签'],
      ['tpls', labelFor('plusTemplates') || '提示词模板'],
    ].forEach(function (pair) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'float-plus-item' + (floatPlusPane === pair[0] ? ' is-on' : '');
      btn.setAttribute('data-pane', pair[0]);
      btn.textContent = pair[1];
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        setFloatPlusPane(pair[0]);
      });
      left.appendChild(btn);
    });
  }

  function paintFloatPlusRight() {
    if (!root || !root.shadowRoot) return;
    var right = root.shadowRoot.querySelector('.float-plus-right');
    if (!right) return;
    right.innerHTML = '';
    var hd = document.createElement('div');
    hd.className = 'float-plus-hd';
    hd.textContent =
      floatPlusPane === 'tabs'
        ? labelFor('plusOpenTabs') || '打开的标签'
        : floatPlusPane === 'tpls'
          ? labelFor('plusTemplates') || '提示词模板'
          : labelFor('plusAddFiles') || '添加文件';
    right.appendChild(hd);
    var sub = document.createElement('div');
    sub.className = 'float-plus-sub';
    sub.textContent =
      floatPlusPane === 'tabs'
        ? labelFor('plusOpenTabsSub') || '引用已打开网页的正文'
        : floatPlusPane === 'tpls'
          ? labelFor('plusTemplatesSub') || '插入模板提示词'
          : labelFor('plusAddFilesSub') || '选择文本文件附加到提问（图片/PDF 暂不支持）';
    right.appendChild(sub);

    if (floatPlusPane === 'files') {
      var wrap = document.createElement('div');
      wrap.className = 'float-upload';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'float-upload-btn';
      btn.textContent = labelFor('mentionUploadBtn') || '选择文本文件…';
      var input = document.createElement('input');
      input.type = 'file';
      input.hidden = true;
      input.multiple = true;
      input.accept =
        '.txt,.md,.markdown,.json,.csv,.tsv,.log,.yml,.yaml,.xml,.html,.htm,.css,.js,.mjs,.ts,.tsx,.jsx,.py,.rb,.go,.rs,.java,.sql,.toml,.ini,.env,text/plain,application/json';
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        input.click();
      });
      input.addEventListener('change', function () {
        var files = Array.prototype.slice.call(input.files || []);
        input.value = '';
        readFloatFiles(files);
      });
      var hint = document.createElement('div');
      hint.className = 'float-upload-hint';
      hint.textContent =
        labelFor('mentionUploadHint') ||
        '当前通道多为纯文本：支持 txt/md/json/csv。图片/PDF 暂不支持。';
      wrap.appendChild(btn);
      wrap.appendChild(input);
      wrap.appendChild(hint);
      right.appendChild(wrap);
      return;
    }

    var items = floatPlusPane === 'tabs' ? floatPlusCache.tabs || [] : floatPlusCache.tpls || [];
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'float-mention-empty';
      empty.textContent = labelFor('mentionEmpty') || '没有匹配项';
      right.appendChild(empty);
      return;
    }
    items.forEach(function (item) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'float-mention-item';
      row.textContent =
        floatPlusPane === 'tabs'
          ? item.title || item.url || String(item.id)
          : item.label || item.id;
      row.title =
        floatPlusPane === 'tabs'
          ? String(item.url || '')
          : (function () {
              var raw = String(item.prompt || '').replace(/\s+/g, ' ').trim();
              if (!raw || /^__[a-z0-9_]+__$/i.test(raw)) return item.label || '';
              return raw.slice(0, 120);
            })();
      row.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (floatPlusPane === 'tabs') pickFloatPlusTab(item);
        else pickFloatPlusTpl(item);
      });
      right.appendChild(row);
    });
  }

  function pickFloatPlusTab(tab) {
    if (!tab || tab.id == null) return;
    var id = Number(tab.id);
    if (
      !floatQuotedTabs.some(function (t) {
        return t.id === id;
      })
    ) {
      floatQuotedTabs.push({
        id: id,
        title: String(tab.title || '').trim() || String(tab.url || id),
        url: String(tab.url || '').trim(),
      });
      if (floatQuotedTabs.length > 6) floatQuotedTabs = floatQuotedTabs.slice(-6);
    }
    paintFloatChips();
    hideFloatPlus();
    try {
      var input = root && root.shadowRoot && root.shadowRoot.querySelector('.float-input');
      if (input) input.focus();
    } catch (_) {
      /* ignore */
    }
  }

  function pickFloatPlusTpl(item) {
    if (!root || !root.shadowRoot || !item) {
      hideFloatPlus();
      return;
    }
    var input = root.shadowRoot.querySelector('.float-input');
    if (!input) {
      hideFloatPlus();
      return;
    }
    var insert = String(item.prompt || '').trim();
    if (!insert) {
      hideFloatPlus();
      return;
    }
    var start = input.selectionStart != null ? input.selectionStart : input.value.length;
    var end = input.selectionEnd != null ? input.selectionEnd : start;
    var before = input.value.slice(0, start);
    var after = input.value.slice(end);
    var needSpace = before && !/\s$/.test(before) ? ' ' : '';
    var next = before + needSpace + insert + after;
    var caret = (before + needSpace + insert).length;
    if (next.length > 500) next = next.slice(0, 500);
    input.value = next;
    try {
      input.setSelectionRange(Math.min(caret, input.value.length), Math.min(caret, input.value.length));
    } catch (_) {
      /* ignore */
    }
    hideFloatPlus();
    try {
      input.focus();
    } catch (_) {
      /* ignore */
    }
  }

  function openFloatPlus() {
    if (!root || !root.shadowRoot) return;
    hideFloatMention();
    var fly = root.shadowRoot.querySelector('.float-plus');
    var btn = root.shadowRoot.querySelector('.float-plus-btn');
    if (!fly) return;
    fly.innerHTML =
      '<div class="float-plus-left"></div><div class="float-plus-right"></div>';
    paintFloatPlusLeft();
    paintFloatPlusRight();
    fly.hidden = false;
    fly.classList.add('is-on');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    var token = ++floatPlusToken;
    Promise.all([
      runtimeSend('page_fab_action', { action: 'list_tabs' }),
      runtimeSend('page_fab_action', { action: 'list_prompts' }),
    ]).then(function (pair) {
      if (token !== floatPlusToken) return;
      var tabRes = pair[0] || {};
      var promptRes = pair[1] || {};
      var tabs = Array.isArray(tabRes.tabs)
        ? tabRes.tabs
            .filter(function (t) {
              return t && t.id != null && /^https?:\/\//i.test(String(t.url || ''));
            })
            .slice(0, 40)
            .map(function (t) {
              return {
                kind: 'tab',
                id: Number(t.id),
                title: String(t.title || '').trim() || String(t.url || ''),
                url: String(t.url || ''),
              };
            })
        : [];
      var tpls = Array.isArray(promptRes.prompts)
        ? promptRes.prompts
            .filter(function (p) {
              return p && p.id && String(p.prompt || '').trim();
            })
            .slice(0, 40)
            .map(function (p) {
              return {
                kind: 'tpl',
                id: String(p.id),
                label: String(p.label || p.id).trim().slice(0, 40),
                prompt: String(p.prompt || ''),
              };
            })
        : [];
      floatPlusCache = { tabs: tabs, tpls: tpls };
      if (isFloatPlusOpen()) paintFloatPlusRight();
    });
  }

  function paintFloatChips() {
    if (!root || !root.shadowRoot) return;
    var host = root.shadowRoot.querySelector('.float-chips');
    if (!host) return;
    host.innerHTML = '';
    if (!floatQuotedTabs.length && !floatQuotedFiles.length) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    floatQuotedTabs.forEach(function (tab) {
      var chip = document.createElement('span');
      chip.className = 'float-chip';
      chip.title = tab.url || tab.title || '';
      var lab = document.createElement('span');
      lab.textContent = tab.title || tab.url || String(tab.id);
      chip.appendChild(lab);
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'float-chip-x';
      x.textContent = '×';
      x.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        floatQuotedTabs = floatQuotedTabs.filter(function (t) {
          return t.id !== tab.id;
        });
        paintFloatChips();
      });
      chip.appendChild(x);
      host.appendChild(chip);
    });
    floatQuotedFiles.forEach(function (file) {
      var chip = document.createElement('span');
      chip.className = 'float-chip is-file';
      chip.title = file.name || '';
      var lab = document.createElement('span');
      lab.textContent = file.name || 'file';
      chip.appendChild(lab);
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'float-chip-x';
      x.textContent = '×';
      x.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        floatQuotedFiles = floatQuotedFiles.filter(function (f) {
          return f.id !== file.id;
        });
        paintFloatChips();
      });
      chip.appendChild(x);
      host.appendChild(chip);
    });
  }

  function setFloatMentionPane(pane) {
    floatMentionPane = pane === 'tpls' || pane === 'files' ? pane : 'tabs';
    if (!root || !root.shadowRoot) return;
    var pop = root.shadowRoot.querySelector('.float-mention');
    if (!pop) return;
    pop.querySelectorAll('.float-subtab').forEach(function (btn) {
      if (btn.getAttribute('data-pane') === floatMentionPane) btn.classList.add('is-on');
      else btn.classList.remove('is-on');
    });
    pop.querySelectorAll('.float-pane').forEach(function (el) {
      if (el.getAttribute('data-pane') === floatMentionPane) el.classList.add('is-on');
      else el.classList.remove('is-on');
    });
    rebuildFloatMentionFlat();
    floatMentionIdx = 0;
    syncFloatMentionActive();
  }

  function rebuildFloatMentionFlat() {
    floatMentionItems = [];
    if (!root || !root.shadowRoot) return;
    var pop = root.shadowRoot.querySelector('.float-mention');
    if (!pop) return;
    var pane = pop.querySelector('.float-pane.is-on');
    if (!pane) return;
    pane.querySelectorAll('.float-mention-item').forEach(function (el) {
      var kind = el.getAttribute('data-kind');
      var id = el.getAttribute('data-id');
      var hit =
        kind === 'tab'
          ? (floatMentionCache.tabs || []).find(function (row) {
              return String(row.id) === String(id);
            })
          : (floatMentionCache.tpls || []).find(function (row) {
              return String(row.id) === String(id);
            });
      if (hit) {
        floatMentionItems.push(hit);
        el.setAttribute('data-idx', String(floatMentionItems.length - 1));
      }
    });
  }

  function syncFloatMentionActive() {
    if (!root || !root.shadowRoot) return;
    var pop = root.shadowRoot.querySelector('.float-mention');
    if (!pop) return;
    pop.querySelectorAll('.float-mention-item').forEach(function (el) {
      var idx = Number(el.getAttribute('data-idx'));
      if (idx === floatMentionIdx) el.classList.add('is-active');
      else el.classList.remove('is-active');
    });
  }

  function fillFloatPaneList(pane, items, kind) {
    pane.innerHTML = '';
    if (!items.length) {
      var empty = document.createElement('div');
      empty.className = 'float-mention-empty';
      empty.textContent = labelFor('mentionEmpty') || '没有匹配项';
      pane.appendChild(empty);
      return;
    }
    items.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'float-mention-item';
      btn.setAttribute('data-kind', kind);
      btn.setAttribute('data-id', String(item.id));
      btn.textContent = kind === 'tab' ? item.title : item.label;
      btn.title = kind === 'tab' ? item.url || '' : item.prompt || '';
      btn.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();
        pickFloatMention(item);
      });
      pane.appendChild(btn);
    });
  }

  function paintFloatUploadPane(pane) {
    pane.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'float-upload';
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'float-upload-btn';
    btn.textContent = labelFor('mentionUploadBtn') || '选择文本文件…';
    var input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    input.multiple = true;
    input.accept = '.txt,.md,.json,.csv,.tsv,.log,.yml,.yaml,.xml,.js,.ts,.py,text/plain,application/json';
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
      readFloatFiles(files);
    });
    var hint = document.createElement('div');
    hint.className = 'float-upload-hint';
    hint.textContent =
      labelFor('mentionUploadHint') ||
      '当前通道多为纯文本：支持 txt/md/json/csv。图片/PDF 暂不支持。';
    wrap.appendChild(btn);
    wrap.appendChild(input);
    wrap.appendChild(hint);
    pane.appendChild(wrap);
  }

  function readFloatFiles(fileList) {
    var i = 0;
    function next() {
      if (i >= fileList.length) {
        if (floatMentionRange && root && root.shadowRoot) {
          var inputEl = root.shadowRoot.querySelector('.float-input');
          if (inputEl) {
            var cleared = replaceAtRange(inputEl.value, floatMentionRange, '');
            inputEl.value = cleared.text;
            try {
              inputEl.setSelectionRange(cleared.caret, cleared.caret);
            } catch (_) {
              /* ignore */
            }
          }
        }
        hideFloatMention();
        hideFloatPlus();
        paintFloatChips();
        return;
      }
      var file = fileList[i++];
      if (!file) return next();
      if (!isFloatTextFile(file.name, file.type)) {
        try {
          console.warn(labelFor('mentionUploadUnsupported'));
        } catch (_) {
          /* ignore */
        }
        return next();
      }
      if (file.size > FLOAT_FILE_BYTES) return next();
      if (floatQuotedFiles.length >= FLOAT_FILE_MAX) return next();
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '').slice(0, FLOAT_FILE_CHARS);
        if (text.trim()) {
          floatQuotedFiles.push({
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

  function paintFloatMention(groups) {
    if (!root || !root.shadowRoot) return;
    var pop = root.shadowRoot.querySelector('.float-mention');
    if (!pop) return;
    hideFloatPlus();
    var tabs = (groups && groups.tabs) || [];
    var tpls = (groups && groups.tpls) || [];
    floatMentionCache = { tabs: tabs, tpls: tpls };
    pop.innerHTML = '';
    floatMentionItems = [];

    var sub = document.createElement('div');
    sub.className = 'float-subtabs';
    [
      ['tabs', labelFor('mentionPaneTabs') || '标签页'],
      ['tpls', labelFor('mentionPaneTpls') || '提示词'],
      ['files', labelFor('mentionPaneFiles') || '上传'],
    ].forEach(function (pair) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'float-subtab' + (floatMentionPane === pair[0] ? ' is-on' : '');
      btn.setAttribute('data-pane', pair[0]);
      btn.textContent = pair[1];
      btn.addEventListener('mousedown', function (e) {
        e.preventDefault();
      });
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        setFloatMentionPane(pair[0]);
      });
      sub.appendChild(btn);
    });
    pop.appendChild(sub);

    var paneTabs = document.createElement('div');
    paneTabs.className = 'float-pane' + (floatMentionPane === 'tabs' ? ' is-on' : '');
    paneTabs.setAttribute('data-pane', 'tabs');
    fillFloatPaneList(paneTabs, tabs, 'tab');
    pop.appendChild(paneTabs);

    var paneTpls = document.createElement('div');
    paneTpls.className = 'float-pane' + (floatMentionPane === 'tpls' ? ' is-on' : '');
    paneTpls.setAttribute('data-pane', 'tpls');
    fillFloatPaneList(paneTpls, tpls, 'tpl');
    pop.appendChild(paneTpls);

    var paneFiles = document.createElement('div');
    paneFiles.className = 'float-pane' + (floatMentionPane === 'files' ? ' is-on' : '');
    paneFiles.setAttribute('data-pane', 'files');
    paintFloatUploadPane(paneFiles);
    pop.appendChild(paneFiles);

    pop.hidden = false;
    pop.classList.add('is-on');
    rebuildFloatMentionFlat();
    floatMentionIdx = 0;
    syncFloatMentionActive();
  }

  function pickFloatMention(item) {
    if (!root || !root.shadowRoot || !item || !floatMentionRange) {
      hideFloatMention();
      return;
    }
    var input = root.shadowRoot.querySelector('.float-input');
    if (!input) return;
    if (item.kind === 'tab') {
      if (
        !floatQuotedTabs.some(function (t) {
          return t.id === item.id;
        })
      ) {
        floatQuotedTabs.push({
          id: item.id,
          title: item.title,
          url: item.url,
          favIconUrl: item.favIconUrl || '',
        });
        if (floatQuotedTabs.length > 6) floatQuotedTabs = floatQuotedTabs.slice(-6);
      }
      paintFloatChips();
      var cleared = replaceAtRange(input.value, floatMentionRange, '');
      input.value = cleared.text;
      try {
        input.setSelectionRange(cleared.caret, cleared.caret);
      } catch (_) {
        /* ignore */
      }
    } else {
      var insert = String(item.prompt || '').trim();
      var next = replaceAtRange(input.value, floatMentionRange, insert);
      input.value = next.text;
      try {
        input.setSelectionRange(next.caret, next.caret);
      } catch (_) {
        /* ignore */
      }
    }
    hideFloatMention();
    try {
      input.focus();
    } catch (_) {
      /* ignore */
    }
  }

  function refreshFloatMention() {
    if (!root || !root.shadowRoot) return;
    var input = root.shadowRoot.querySelector('.float-input');
    if (!input) return;
    var caret = input.selectionStart != null ? input.selectionStart : input.value.length;
    var hit = findAtQuery(input.value, caret);
    if (!hit) {
      hideFloatMention();
      return;
    }
    floatMentionRange = { start: hit.start, end: hit.end };
    var token = ++floatMentionToken;
    Promise.all([
      runtimeSend('page_fab_action', { action: 'list_tabs' }),
      runtimeSend('page_fab_action', { action: 'list_prompts' }),
    ]).then(function (pair) {
      if (token !== floatMentionToken) return;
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
        if (floatMentionPane === 'tabs' && !filteredTabs.length && filteredTpls.length) {
          floatMentionPane = 'tpls';
        } else if (floatMentionPane === 'tpls' && !filteredTpls.length && filteredTabs.length) {
          floatMentionPane = 'tabs';
        } else if (
          floatMentionPane === 'files' &&
          (filteredTabs.length || filteredTpls.length)
        ) {
          floatMentionPane = filteredTabs.length ? 'tabs' : 'tpls';
        }
      }
      floatMentionIdx = 0;
      paintFloatMention({
        tabs: filteredTabs,
        tpls: filteredTpls,
      });
    });
  }

  function hideFloatAsk() {
    if (!root || !root.shadowRoot) return;
    var box = root.shadowRoot.querySelector('.float-ask');
    if (box) {
      box.classList.remove('is-on', 'is-below');
      box.style.left = '';
      box.style.right = '';
    }
    hideFloatMention();
    hideFloatPlus();
    floatQuotedTabs = [];
    floatQuotedFiles = [];
    paintFloatChips();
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
    var plusBtn = box.querySelector('.float-plus-btn');
    var title = String(document.title || '').trim() || location.hostname || '';
    floatQuotedTabs = [];
    floatQuotedFiles = [];
    floatMentionPane = 'tabs';
    floatPlusPane = 'files';
    paintFloatChips();
    hideFloatMention();
    hideFloatPlus();
    if (quote) {
      quote.textContent = title.length > 72 ? title.slice(0, 72) + '…' : title;
      quote.title = title;
    }
    if (send) send.textContent = labelFor('askSend');
    if (plusBtn) {
      var plusTip = labelFor('plusMenuTitle') || '添加引用';
      plusBtn.title = plusTip;
      plusBtn.setAttribute('aria-label', plusTip);
    }
    if (input) {
      input.placeholder = labelFor('askPh');
      input.value = '';
    }
    placePopNearFab(box);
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
    var tabs = floatQuotedTabs.slice();
    var files = floatQuotedFiles.slice();
    var titleParts = [];
    if (tabs.length === 1) titleParts.push(tabs[0].title);
    else if (tabs.length > 1) titleParts.push(tabs[0].title + ' +' + (tabs.length - 1));
    if (files.length === 1) titleParts.push(files[0].name);
    else if (files.length > 1) titleParts.push(files[0].name + ' +' + (files.length - 1));
    if (!titleParts.length) titleParts.push(String(document.title || '').trim());
    hideFloatAsk();
    runtimeSend('page_fab_action', {
      action: 'ask_submit',
      prompt: prompt,
      label: prompt,
      quoteTitle: titleParts.filter(Boolean).join(' · '),
      quoteTabIds: tabs.map(function (t) {
        return t.id;
      }),
      quoteFiles: files.map(function (f) {
        return { name: f.name, text: f.text };
      }),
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
      // Max stack with saved-page FAB; Doubao/DeepSeek hide the saved ball via preferDraggablePageFab.
      'position:fixed;z-index:2147483647;width:40px;height:40px;pointer-events:none;background:transparent;border:0;margin:0;padding:0;';
    var shadow = root.attachShadow({ mode: 'open' });
    shadow.innerHTML =
      '<style>' +
      ':host{all:initial}' +
      '.wrap{pointer-events:auto;position:relative;width:40px;height:40px;' +
      'font:12px/1.2 system-ui,-apple-system,sans-serif}' +
      /* Soft Apple/Material edge bloom — diffuse + specular via radial + blur. */
      '.edge-guide{position:fixed;top:0;width:var(--edge-w,22px);height:var(--edge-h,52px);pointer-events:none;z-index:2147483646;' +
      'opacity:0;visibility:hidden;border-radius:999px;filter:blur(var(--edge-blur,7px));will-change:opacity,top,filter;' +
      'background:radial-gradient(120% 80% at var(--edge-hot,0%) 50%,rgba(187,247,208,.95) 0%,rgba(74,222,128,.55) 28%,rgba(34,197,94,.18) 58%,transparent 78%);' +
      'transition:opacity .22s cubic-bezier(.22,1,.36,1),top .18s cubic-bezier(.22,1,.36,1),width .22s cubic-bezier(.22,1,.36,1),height .22s cubic-bezier(.22,1,.36,1),filter .22s cubic-bezier(.22,1,.36,1)}' +
      '.edge-guide.is-on{opacity:var(--edge-op,.4);visibility:visible}' +
      '.edge-guide.is-left{left:-2px;right:auto;--edge-hot:0%;mask-image:linear-gradient(90deg,#000 0%,#000 18%,transparent 92%);-webkit-mask-image:linear-gradient(90deg,#000 0%,#000 18%,transparent 92%)}' +
      '.edge-guide.is-right{right:-2px;left:auto;--edge-hot:100%;mask-image:linear-gradient(270deg,#000 0%,#000 18%,transparent 92%);-webkit-mask-image:linear-gradient(270deg,#000 0%,#000 18%,transparent 92%)}' +
      '@media (prefers-reduced-motion:reduce){.edge-guide{transition:opacity .12s linear}.fab{transition:none!important}}' +
      /* Surface tokens mirror sidepanel --bg/--ink/--shadow (green-gray, not flat iOS gray). */
      '.menu{display:none;position:absolute;bottom:48px;top:auto;right:0;flex-direction:column;gap:2px;' +
      'padding:6px;border-radius:16px;background:rgba(24,29,24,.92);color:#edf2ed;border:0;' +
      'box-shadow:0 18px 48px rgba(0,0,0,.45),0 2px 8px rgba(0,0,0,.2);' +
      'backdrop-filter:blur(22px) saturate(1.35);-webkit-backdrop-filter:blur(22px) saturate(1.35);' +
      'min-width:168px;z-index:2}' +
      '.menu.is-below{bottom:auto;top:48px}' +
      '.wrap.is-left .menu{right:auto;left:0;transform-origin:bottom left}' +
      '.menu.is-on{display:flex;animation:lookon-menu-in .22s cubic-bezier(.22,1,.36,1);transform-origin:bottom right}' +
      '.menu.is-on.is-below{transform-origin:top right;animation-name:lookon-menu-in-below}' +
      '.wrap.is-left .menu.is-on{transform-origin:bottom left}' +
      '.wrap.is-left .menu.is-on.is-below{transform-origin:top left}' +
      '.menu.is-on>*{animation:lookon-command-in .24s both cubic-bezier(.22,1,.36,1);' +
      'animation-delay:calc(var(--fab-i,0)*20ms)}' +
      '@keyframes lookon-menu-in{from{opacity:0;transform:translateY(6px) scale(.96)}to{opacity:1;transform:none}}' +
      '@keyframes lookon-menu-in-below{from{opacity:0;transform:translateY(-6px) scale(.96)}to{opacity:1;transform:none}}' +
      '@keyframes lookon-command-in{from{opacity:0;transform:translateX(6px)}to{opacity:1;transform:none}}' +
      '.menu button{appearance:none;border:0;border-radius:10px;padding:10px 12px;cursor:pointer;' +
      'background:transparent;color:#edf2ed;' +
      'font:510 13px/1.25 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",system-ui,sans-serif;' +
      'text-align:center;white-space:nowrap;' +
      'transition:background .16s ease,color .16s ease,transform .1s ease}' +
      '.menu button:hover{background:rgba(97,200,142,.16);color:#fff}' +
      '.menu button:active{transform:scale(.985)}' +
      '.menu button:focus-visible{outline:2px solid rgba(97,200,142,.7);outline-offset:1px}' +
      '.menu button.is-import{font-weight:560}' +
      '.menu button.is-muted{font-weight:520}' +
      '.prompts-sub{display:flex;flex-direction:column;gap:2px;margin:2px 0;padding:4px;' +
      'border-radius:12px;background:rgba(0,0,0,.28)}' +
      '.prompts-sub[hidden]{display:none!important}' +
      '.prompts-sub button{font-weight:500;padding:9px 12px;border-radius:8px}' +
      '.prompts-empty{padding:6px 8px;color:rgba(237,242,237,.55);font-size:11px}' +
      '.menu button.is-plus{text-align:center;font-size:12px;font-weight:560;line-height:1.2;padding:9px 12px;' +
      'margin-top:2px;color:rgba(237,242,237,.72);background:rgba(255,255,255,.06)}' +
      '.menu button.is-plus:hover{color:#fff;background:rgba(97,200,142,.18)}' +
      '.menu-hide{display:flex;gap:2px;margin-top:2px;padding:4px;' +
      'border-radius:12px;background:rgba(0,0,0,.22)}' +
      '.menu-hide button.is-icon{flex:1;display:flex;align-items:center;justify-content:center;' +
      'position:relative;padding:9px 4px;border-radius:9px;background:transparent;color:rgba(237,242,237,.7);overflow:visible}' +
      '.menu-hide button.is-icon:hover{background:rgba(97,200,142,.16);color:#fff}' +
      '.menu-hide button.is-icon svg{display:block;overflow:visible}' +
      '.menu-hide button.is-icon[data-tip]::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 6px);left:50%;' +
      'transform:translateX(-50%);padding:5px 8px;border-radius:8px;white-space:nowrap;pointer-events:none;' +
      'background:#173b27;color:#f9fafb;font:520 11px/1.2 -apple-system,system-ui,sans-serif;' +
      'box-shadow:0 6px 18px rgba(12,37,26,.28);opacity:0;transition:opacity .14s ease;z-index:5}' +
      '.menu-hide button.is-icon[data-tip]:hover::after,.menu-hide button.is-icon[data-tip]:focus-visible::after{opacity:1}' +
      '.float-ask{display:none;position:absolute;bottom:48px;top:auto;right:0;width:min(360px,86vw);' +
      'flex-direction:column;gap:8px;padding:10px;border-radius:16px;background:rgba(24,29,24,.94);color:#edf2ed;' +
      'border:0;box-shadow:0 18px 48px rgba(0,0,0,.42);' +
      'backdrop-filter:blur(20px) saturate(1.35);-webkit-backdrop-filter:blur(20px) saturate(1.35);z-index:3}' +
      '.float-ask.is-below{bottom:auto;top:48px}' +
      '.wrap.is-left .float-ask{right:auto;left:0}' +
      '.float-ask.is-on{display:flex}' +
      '.float-quote{font-size:11px;line-height:1.35;color:rgba(237,242,237,.55);border-left:2px solid #61c88e;' +
      'padding:2px 0 2px 8px;max-height:2.7em;overflow:hidden}' +
      '.float-chips{display:flex;flex-wrap:wrap;gap:4px}' +
      '.float-chips[hidden]{display:none!important}' +
      '.float-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 6px;' +
      'border-radius:999px;background:rgba(97,200,142,.18);color:#9be4b5;font:560 10px/1.2 -apple-system,system-ui,sans-serif}' +
      '.float-chip.is-file{background:rgba(255,255,255,.1);color:rgba(237,242,237,.85)}' +
      '.float-chip span{max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.float-chip-x{appearance:none;border:0;background:transparent;color:inherit;cursor:pointer;padding:0;font-size:12px;line-height:1}' +
      '.float-mention{display:none;flex-direction:column;gap:6px;max-height:220px;overflow:hidden;' +
      'padding:6px;border-radius:10px;background:rgba(0,0,0,.28)}' +
      '.float-mention.is-on{display:flex}' +
      '.float-mention[hidden]{display:none!important}' +
      '.float-subtabs{display:flex;gap:2px;padding:2px;border-radius:8px;background:rgba(255,255,255,.06);flex:none}' +
      '.float-subtab{appearance:none;border:0;background:transparent;color:rgba(237,242,237,.55);cursor:pointer;' +
      'flex:1;min-width:0;padding:5px 6px;border-radius:6px;font:650 10px/1.2 -apple-system,system-ui,sans-serif;' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.float-subtab.is-on{background:rgba(255,255,255,.1);color:#9be4b5}' +
      '.float-pane{display:none;flex-direction:column;gap:2px;min-height:0;flex:1;overflow:auto}' +
      '.float-pane.is-on{display:flex}' +
      '.float-mention-item{appearance:none;border:0;background:transparent;color:#edf2ed;text-align:left;' +
      'width:100%;padding:7px 8px;border-radius:8px;cursor:pointer;font:12px/1.25 -apple-system,system-ui,sans-serif;' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}' +
      '.float-mention-item:hover,.float-mention-item.is-active{background:rgba(97,200,142,.18)}' +
      '.float-mention-empty{padding:8px;font:12px/1.3 -apple-system,system-ui,sans-serif;color:rgba(237,242,237,.5);text-align:center}' +
      '.float-upload{display:flex;flex-direction:column;gap:6px;padding:4px}' +
      '.float-upload-btn{appearance:none;border:1px dashed rgba(237,242,237,.25);background:transparent;' +
      'border-radius:8px;padding:10px 8px;cursor:pointer;color:#9be4b5;font:650 11px/1.2 -apple-system,system-ui,sans-serif;width:100%}' +
      '.float-upload-hint{font:11px/1.35 -apple-system,system-ui,sans-serif;color:rgba(237,242,237,.5)}' +
      '.float-plus{display:none;max-height:240px;overflow:hidden;border-radius:10px;background:rgba(0,0,0,.28)}' +
      '.float-plus.is-on{display:flex}' +
      '.float-plus[hidden]{display:none!important}' +
      '.float-plus-left{flex:none;width:108px;display:flex;flex-direction:column;gap:2px;padding:6px;' +
      'border-right:1px solid rgba(255,255,255,.08);overflow:auto}' +
      '.float-plus-item{appearance:none;border:0;background:transparent;color:rgba(237,242,237,.7);cursor:pointer;' +
      'text-align:left;width:100%;padding:7px 8px;border-radius:8px;font:650 11px/1.2 -apple-system,system-ui,sans-serif}' +
      '.float-plus-item:hover,.float-plus-item.is-on{background:rgba(97,200,142,.18);color:#9be4b5}' +
      '.float-plus-right{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;padding:8px;overflow:auto}' +
      '.float-plus-hd{font:700 11px/1.2 -apple-system,system-ui,sans-serif;color:#edf2ed}' +
      '.float-plus-sub{font:11px/1.35 -apple-system,system-ui,sans-serif;color:rgba(237,242,237,.5)}' +
      '.float-row{display:flex;gap:6px;align-items:center}' +
      '.float-plus-btn{appearance:none;border:0;border-radius:10px;width:34px;height:34px;flex:none;cursor:pointer;' +
      'background:rgba(255,255,255,.08);color:#edf2ed;font:700 18px/1 -apple-system,system-ui,sans-serif;' +
      'display:grid;place-items:center;padding:0}' +
      '.float-plus-btn:hover{background:rgba(97,200,142,.18);color:#9be4b5}' +
      '.float-input{flex:1;min-width:0;appearance:none;border:0;border-radius:10px;padding:8px 10px;' +
      'background:rgba(255,255,255,.08);color:#edf2ed;font:12px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif}' +
      '.float-input::placeholder{color:rgba(237,242,237,.4)}' +
      '.float-send{appearance:none;border:0;border-radius:10px;padding:8px 10px;cursor:pointer;' +
      'background:#3d9b68;color:#fff;font:560 12px -apple-system,system-ui,sans-serif;white-space:nowrap;' +
      'transition:background .18s ease,transform .12s ease}' +
      '.float-send:hover{background:#4aad76}' +
      '.float-send:active{transform:scale(.98)}' +
      '.fab{position:absolute;inset:0;width:40px;height:40px;border-radius:999px;border:0;' +
      'cursor:grab;padding:0;background:transparent;overflow:visible;touch-action:none;user-select:none;' +
      'filter:drop-shadow(0 2px 4px rgba(15,40,25,.28));' +
      'transform:translate3d(var(--attract-x,0px),0,0) scale(var(--attract-s,1));' +
      'transition:transform .2s cubic-bezier(.22,1,.36,1),filter .2s cubic-bezier(.22,1,.36,1)}' +
      '.fab:active,.fab.is-drag{cursor:grabbing}' +
      '.fab.is-attract{filter:drop-shadow(0 2px 4px rgba(15,40,25,.28)) drop-shadow(0 0 calc(4px + 10px * var(--attract-g,0)) rgba(34,197,94,calc(.15 + .35 * var(--attract-g,0))))}' +
      '.fab svg{width:40px;height:40px;display:block;pointer-events:none;' +
      'shape-rendering:geometricPrecision}' +
      /* Light = lookon_appearance (default). Green-gray panel, pill rows — matches sidepanel. */
      '.wrap.is-light .menu{background:rgba(247,249,247,.94);color:#172019;border:0;' +
      'box-shadow:0 18px 48px rgba(22,65,42,.16),0 2px 8px rgba(22,65,42,.06)}' +
      '.wrap.is-light .menu button{background:transparent;color:#172019}' +
      '.wrap.is-light .menu button:hover{background:rgba(22,163,74,.1);color:#14532d}' +
      '.wrap.is-light .menu button:focus-visible{outline-color:#22c55e}' +
      '.wrap.is-light .menu button.is-import{background:transparent}' +
      '.wrap.is-light .menu button.is-import:hover{background:rgba(22,163,74,.1)}' +
      '.wrap.is-light .menu button.is-plus{color:#667067;background:rgba(238,241,236,.9)}' +
      '.wrap.is-light .menu button.is-plus:hover{color:#15803d;background:rgba(22,163,74,.12)}' +
      '.wrap.is-light .prompts-sub{background:rgba(23,65,40,.05)}' +
      '.wrap.is-light .prompts-empty{color:#667067}' +
      '.wrap.is-light .menu-hide{background:rgba(23,65,40,.05)}' +
      '.wrap.is-light .menu-hide button.is-icon{background:transparent;color:#667067}' +
      '.wrap.is-light .menu-hide button.is-icon:hover{background:rgba(22,163,74,.12);color:#15803d}' +
      '.wrap.is-light .menu-hide button.is-icon[data-tip]::after{background:#173b27;color:#f9fafb}' +
      '.wrap.is-light .float-ask{background:rgba(247,249,247,.96);color:#172019;border:0;' +
      'box-shadow:0 18px 48px rgba(22,65,42,.14)}' +
      '.wrap.is-light .float-quote{color:#667067;border-left-color:#16a34a}' +
      '.wrap.is-light .float-chip{background:rgba(22,163,74,.12);color:#15803d}' +
      '.wrap.is-light .float-chip.is-file{background:rgba(23,65,40,.08);color:#33413a}' +
      '.wrap.is-light .float-mention{background:rgba(23,65,40,.06)}' +
      '.wrap.is-light .float-subtabs{background:rgba(23,65,40,.06)}' +
      '.wrap.is-light .float-subtab{color:#8c958d}' +
      '.wrap.is-light .float-subtab.is-on{background:#fff;color:#15803d}' +
      '.wrap.is-light .float-mention-item{color:#172019}' +
      '.wrap.is-light .float-mention-item:hover,.wrap.is-light .float-mention-item.is-active{background:rgba(22,163,74,.12)}' +
      '.wrap.is-light .float-mention-empty{color:#8c958d}' +
      '.wrap.is-light .float-upload-btn{border-color:rgba(22,163,74,.35);color:#15803d}' +
      '.wrap.is-light .float-upload-hint{color:#8c958d}' +
      '.wrap.is-light .float-plus{background:rgba(23,65,40,.06)}' +
      '.wrap.is-light .float-plus-left{border-right-color:rgba(23,65,40,.1)}' +
      '.wrap.is-light .float-plus-item{color:#667067}' +
      '.wrap.is-light .float-plus-item:hover,.wrap.is-light .float-plus-item.is-on{background:rgba(22,163,74,.12);color:#15803d}' +
      '.wrap.is-light .float-plus-hd{color:#172019}' +
      '.wrap.is-light .float-plus-sub{color:#8c958d}' +
      '.wrap.is-light .float-plus-btn{background:rgba(238,241,236,.95);color:#33413a}' +
      '.wrap.is-light .float-plus-btn:hover{background:rgba(22,163,74,.12);color:#15803d}' +
      '.wrap.is-light .float-input{background:rgba(238,241,236,.95);color:#172019;border:0}' +
      '.wrap.is-light .float-input::placeholder{color:#8c958d}' +
      '.wrap.is-light .float-send{background:#16a34a;color:#fff}' +
      '.wrap.is-light .float-send:hover{background:#15803d}' +
      '@media (prefers-reduced-motion:reduce){.menu.is-on,.menu.is-on>*{animation:none}}' +
      '</style>' +
      '<div class="edge-guide" aria-hidden="true"></div>' +
      '<div class="wrap is-light">' +
      '<div class="menu" part="menu"></div>' +
      '<div class="float-ask" part="float-ask">' +
      '<div class="float-quote"></div>' +
      '<div class="float-chips" hidden></div>' +
      '<div class="float-mention" hidden></div>' +
      '<div class="float-plus" hidden></div>' +
      '<div class="float-row">' +
      '<button type="button" class="float-plus-btn" title="添加引用" aria-label="添加引用" aria-haspopup="dialog" aria-expanded="false">+</button>' +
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
    var floatPlusBtn = shadow.querySelector('.float-plus-btn');
    if (floatSend) {
      floatSend.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        submitFloatAsk();
      });
    }
    if (floatPlusBtn) {
      floatPlusBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (isFloatPlusOpen()) hideFloatPlus();
        else openFloatPlus();
      });
    }
    if (floatInput) {
      floatInput.addEventListener('input', function () {
        refreshFloatMention();
      });
      floatInput.addEventListener('click', function () {
        refreshFloatMention();
      });
      floatInput.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && isFloatPlusOpen()) {
          e.preventDefault();
          hideFloatPlus();
          return;
        }
        var mentionOn = floatMentionItems.length > 0;
        if (mentionOn && e.key === 'ArrowDown') {
          e.preventDefault();
          floatMentionIdx = (floatMentionIdx + 1) % floatMentionItems.length;
          syncFloatMentionActive();
          return;
        }
        if (mentionOn && e.key === 'ArrowUp') {
          e.preventDefault();
          floatMentionIdx =
            (floatMentionIdx - 1 + floatMentionItems.length) % floatMentionItems.length;
          syncFloatMentionActive();
          return;
        }
        if (mentionOn && (e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
          e.preventDefault();
          pickFloatMention(floatMentionItems[floatMentionIdx]);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          submitFloatAsk();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (mentionOn) hideFloatMention();
          else hideFloatAsk();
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

    var suppressClickUntil = 0;
    var openedAt = 0;

    function onDragMove(e) {
      if (!drag || drag.pointerId !== e.pointerId) return;
      var dx = e.clientX - drag.startX;
      var dy = e.clientY - drag.startY;
      if (!drag.moved && dx * dx + dy * dy < 25) return;
      drag.moved = true;
      var left = Math.max(0, Math.min(window.innerWidth - FAB, e.clientX - drag.offX));
      var top = clampTop(e.clientY - drag.offY);
      root.style.left = left + 'px';
      root.style.top = top + 'px';
      pos.top = top;
      var nearLeft = left <= 48;
      var nearRight = left >= window.innerWidth - FAB - 48;
      if (nearLeft) wrap.classList.add('is-left');
      else if (nearRight) wrap.classList.remove('is-left');
      paintEdgeGuide(left, top);
    }

    function openPanel() {
      var now = Date.now();
      if (now < suppressClickUntil) return;
      if (now - openedAt < 450) return;
      openedAt = now;
      runtimeSend('page_fab_action', { action: 'open' });
    }

    function endDrag(e) {
      if (!drag || (e && drag.pointerId !== e.pointerId)) return;
      window.removeEventListener('pointermove', onDragMove, true);
      window.removeEventListener('pointerup', endDrag, true);
      window.removeEventListener('pointercancel', endDrag, true);
      if (drag.pointerId != null) {
        try {
          fab.releasePointerCapture(drag.pointerId);
        } catch (_) {
          /* already released */
        }
      }
      fab.classList.remove('is-drag');
      var wasDrag = drag.moved;
      drag = null;
      hideEdgeGuide();
      if (wasDrag) {
        suppressClickUntil = Date.now() + 300;
        var r = root.getBoundingClientRect();
        var mid = r.left + r.width / 2;
        pos.edge = mid < window.innerWidth / 2 ? 'left' : 'right';
        pos.top = clampTop(r.top);
        applyPos();
        savePos();
        return;
      }
      // Long-press cancel must not toggle the side panel — only a clean tap.
      if (e && e.type === 'pointercancel') return;
      openPanel();
    }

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
        pointerId: e.pointerId,
        // Keep grab point relative to the ball — avoids jump/drift.
        offX: e.clientX - r.left,
        offY: e.clientY - r.top,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      fab.classList.add('is-drag');
      menu.classList.remove('is-on');
      // Window capture survives attract/transform + lost element capture.
      window.addEventListener('pointermove', onDragMove, true);
      window.addEventListener('pointerup', endDrag, true);
      window.addEventListener('pointercancel', endDrag, true);
    });
    fab.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() < suppressClickUntil) return;
    });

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
        runtimeSend('page_fab_action', { action: 'configure' });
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
