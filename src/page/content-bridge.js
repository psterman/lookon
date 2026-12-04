(function () {
  'use strict';

  // 代数：扩展重载后 executeScript 可再注入；旧 handler 见到代数变化即停手
  var myGen = (globalThis.__lookonBridgeGen = (globalThis.__lookonBridgeGen || 0) + 1);
  globalThis.__lookonBridgeInstalled = true;
  try {
    globalThis.__lookonBridgeVer = chrome.runtime.getManifest().version;
  } catch (_) {
    globalThis.__lookonBridgeVer = '';
  }

  var SOURCE_IN = 'lookon';
  var SOURCE_OUT = 'lookon-bridge';
  var GUOMU_CH = 'guomu-kimi-v1';
  /** Page→extension RPC allowlist (Lookon path). Privileged sidepanel-only types stay out. */
  var LOOKON_TYPES = {
    status: 1,
    login: 1,
    connect: 1,
    logout: 1,
    sync: 1,
    chat: 1,
    warm_kimi: 1,
    warm: 1,
    page_text: 1,
    pref: 1,
    sync_pref: 1,
    clips_pending: 1,
    clips_ack: 1,
    clip_prefs: 1,
    bookmarks_export: 1,
    bookmarks_ack: 1,
    memory_export: 1,
    domains_inventory: 1,
    domain_export: 1,
    portal_identity: 1,
    set_provider: 1,
    raccoon_poll: 1,
    zen_poll: 1,
    workbuddy_poll: 1,
    wb_poll: 1,
  };
  var GEN_BY_LANG = {
    zh: '（正在生成…）',
    'zh-TW': '（正在生成…）',
    en: '(Generating…)',
    ja: '（生成中…）',
    ko: '(생성 중…)',
    es: '(Generando…)',
    ru: '(Генерация…)',
  };

  function isCurrent() {
    return myGen === globalThis.__lookonBridgeGen;
  }

  function generatingLabel(lang) {
    var id = String(lang || '');
    if (GEN_BY_LANG[id]) return GEN_BY_LANG[id];
    var raw = '';
    try {
      raw = String((typeof navigator !== 'undefined' && navigator.language) || '').toLowerCase();
    } catch (_) {
      /* ignore */
    }
    if (raw.startsWith('zh')) {
      if (raw.indexOf('tw') >= 0 || raw.indexOf('hk') >= 0 || raw.indexOf('mo') >= 0 || raw.indexOf('hant') >= 0) {
        return GEN_BY_LANG['zh-TW'];
      }
      return GEN_BY_LANG.zh;
    }
    if (raw.startsWith('ja')) return GEN_BY_LANG.ja;
    if (raw.startsWith('ko')) return GEN_BY_LANG.ko;
    if (raw.startsWith('es')) return GEN_BY_LANG.es;
    if (raw.startsWith('ru')) return GEN_BY_LANG.ru;
    return GEN_BY_LANG.en;
  }

  /** 取可用的 sendMessage；上下文失效时返回 null，绝不抛. */
  function getSendMessage() {
    try {
      var rt = typeof chrome !== 'undefined' ? chrome.runtime : null;
      if (!rt || !rt.id) return null;
      var fn = rt.sendMessage;
      return typeof fn === 'function' ? { rt: rt, fn: fn } : null;
    } catch (_) {
      return null;
    }
  }

  function replyGuomu(id, result) {
    try {
      var out = {
        channel: GUOMU_CH,
        direction: 'response',
        id: id,
        ok: !!(result && result.ok),
        bridge: 'lookon',
      };
      if (result && result.content != null) out.content = result.content;
      else if (result && result.answer != null) out.content = result.answer;
      if (result && result.text != null) out.text = result.text;
      if (result && result.html != null) out.html = result.html;
      if (result && result.title != null) out.title = result.title;
      if (result && result.url != null) out.url = result.url;
      if (result && result.chars != null) out.chars = result.chars;
      if (result && result.error) out.error = result.error;
      if (result && result.code != null) out.code = result.code;
      if (result && result.clips) out.clips = result.clips;
      if (result && result.bookmarks) out.bookmarks = result.bookmarks;
      if (result && result.folders) out.folders = result.folders;
      if (result && result.bundle != null) out.bundle = result.bundle;
      if (result && result.domains) out.domains = result.domains;
      if (result && result.groups) out.groups = result.groups;
      if (result && result.domain != null) out.domain = result.domain;
      if (result && result.syncPolicy != null) out.syncPolicy = result.syncPolicy;
      if (result && result.destination != null) out.destination = result.destination;
      if (result && result.metadata) out.metadata = result.metadata;
      if (result && result.kind != null) out.kind = result.kind;
      if (result && result.version != null && out.version == null) out.version = result.version;
      if (result && result.note != null) out.note = result.note;
      if (result && result.total != null) out.total = result.total;
      if (result && result.totalAll != null) out.totalAll = result.totalAll;
      if (result && result.totalConversations != null) out.totalConversations = result.totalConversations;
      if (result && result.totalMessages != null) out.totalMessages = result.totalMessages;
      if (result && result.exportedConversations != null) {
        out.exportedConversations = result.exportedConversations;
      }
      if (result && result.exportedMessages != null) out.exportedMessages = result.exportedMessages;
      if (result && result.truncated != null) out.truncated = !!result.truncated;
      if (result && result.pending != null) out.pending = result.pending;
      if (result && result.syncedCount != null) out.syncedCount = result.syncedCount;
      if (result && result.synced != null && result.syncedCount == null) out.synced = result.synced;
      if (result && result.removed != null) out.removed = result.removed;
      if (result && result.syncPref) out.syncPref = result.syncPref;
      if (result && result.prefs) out.prefs = result.prefs;
      if (result && Array.isArray(result.providers)) out.providers = result.providers;
      if (result && result.providerId != null) out.providerId = result.providerId;
      if (result && result.model != null) out.model = result.model;
      if (result && result.version != null) out.version = result.version;
      if (result && result.loggedIn != null) out.loggedIn = !!result.loggedIn;
      // 开通/扫码：门户靠这些字段原地弹窗，漏传会变成「通道处理中」
      if (result && result.action != null) out.action = result.action;
      if (result && result.authUrl != null) out.authUrl = result.authUrl;
      if (result && result.pendingId != null) out.pendingId = result.pendingId;
      if (result && result.expiresAt != null) out.expiresAt = result.expiresAt;
      if (result && result.ready != null) out.ready = !!result.ready;
      if (result && result.status != null) out.status = result.status;
      if (result && result.userCode != null) out.userCode = result.userCode;
      if (result && result.openSidepanel != null) out.openSidepanel = !!result.openSidepanel;
      if (result && result.openSetup != null) out.openSetup = !!result.openSetup;
      if (!out.ok && !out.error) out.error = 'bridge_error';
      window.postMessage(out, location.origin);
    } catch (_) {
      /* ignore */
    }
  }

  function mapGuomuAction(action) {
    if (action === 'status') return 'status';
    if (action === 'login') return 'connect';
    if (action === 'chat') return 'chat';
    if (action === 'warm_kimi' || action === 'warm') return 'warm_kimi';
    if (action === 'page_text') return 'page_text';
    if (action === 'bg_tab_extract') return 'bg_tab_extract';
    if (action === 'reading_boost') return 'reading_boost';
    if (action === 'pref' || action === 'sync_pref') return 'pref';
    if (action === 'clips_pending') return 'clips_pending';
    if (action === 'clips_ack') return 'clips_ack';
    if (action === 'clip_prefs') return 'clip_prefs';
    if (action === 'bookmarks_export') return 'bookmarks_export';
    if (action === 'bookmarks_ack') return 'bookmarks_ack';
    if (action === 'memory_export') return 'memory_export';
    if (action === 'domains_inventory') return 'domains_inventory';
    if (action === 'domain_export') return 'domain_export';
    if (action === 'portal_identity') return 'portal_identity';
    if (action === 'set_provider') return 'set_provider';
    if (action === 'raccoon_poll') return 'raccoon_poll';
    if (action === 'zen_poll') return 'zen_poll';
    if (action === 'workbuddy_poll' || action === 'wb_poll') return 'workbuddy_poll';
    return '';
  }

  /** Lookon / page-client 路径：仅转发门户需要的类型，禁止打到侧栏特权 RPC。 */
  var LOOKON_ALLOWED = {
    status: 1,
    login: 1,
    connect: 1,
    logout: 1,
    sync: 1,
    chat: 1,
    warm_kimi: 1,
    page_text: 1,
    pref: 1,
    sync_pref: 1,
    clips_pending: 1,
    clips_ack: 1,
    clip_prefs: 1,
    bookmarks_export: 1,
    bookmarks_ack: 1,
    memory_export: 1,
    domains_inventory: 1,
    domain_export: 1,
    portal_identity: 1,
    set_provider: 1,
    raccoon_poll: 1,
    zen_poll: 1,
    workbuddy_poll: 1,
    wb_poll: 1,
    bg_tab_extract: 1,
    reading_boost: 1,
  };

  function mapLookonType(type) {
    var t = String(type || '');
    if (t === 'wb_poll') return 'workbuddy_poll';
    if (t === 'login') return 'login';
    if (t === 'sync_pref') return 'pref';
    return LOOKON_ALLOWED[t] ? t : '';
  }

  function isAllowedBridgeOrigin(origin) {
    try {
      var o = String(origin || '');
      if (o === 'https://my.onetone.app' || o === 'https://onetone.pages.dev') return true;
      if (o === 'http://localhost' || o === 'http://127.0.0.1') return true;
      // localhost with port
      if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  function sanitizeLookonPayload(type, raw) {
    var data = raw && typeof raw === 'object' ? raw : {};
    if (type === 'chat') {
      var payload = {};
      if (Array.isArray(data.messages)) payload.messages = data.messages;
      if (data.providerId) payload.providerId = String(data.providerId);
      if (data.model) payload.model = String(data.model);
      if (data.title) payload.title = String(data.title);
      if (data.text) payload.text = String(data.text);
      if (data.question) payload.question = String(data.question);
      if (data.streamToken) payload.streamToken = String(data.streamToken);
      if (data.uiLang) payload.uiLang = String(data.uiLang);
      return payload;
    }
    if (type === 'page_text') {
      return {
        url: data.url ? String(data.url) : '',
        progressId: data.progressId ? String(data.progressId) : '',
      };
    }
    if (type === 'bg_tab_extract' || type === 'reading_boost') {
      return { enable: !!data.enable };
    }
    if (type === 'login' || type === 'connect') {
      return {
        providerId: String(data.providerId || 'kilo').trim() || 'kilo',
        preferEmbed: !!data.preferEmbed,
      };
    }
    if (type === 'pref') {
      return {
        providerId: data.providerId ? String(data.providerId) : undefined,
        preferExtension: data.preferExtension !== false,
        columnKey: data.columnKey != null ? String(data.columnKey) : undefined,
        openPortalOnClip:
          data.openPortalOnClip === undefined ? undefined : !!data.openPortalOnClip,
        updatedAt: data.updatedAt || undefined,
      };
    }
    if (type === 'clips_ack') {
      return {
        ids: Array.isArray(data.ids) ? data.ids : [],
        urls: Array.isArray(data.urls) ? data.urls : [],
        all: !!data.all,
      };
    }
    if (type === 'clip_prefs') {
      return {
        columnKey: data.columnKey,
        openPortalOnClip: data.openPortalOnClip,
        columns: Array.isArray(data.columns) ? data.columns : undefined,
      };
    }
    if (type === 'set_provider') {
      return {
        providerId: data.providerId ? String(data.providerId) : undefined,
        model: data.model ? String(data.model) : undefined,
      };
    }
    if (type === 'raccoon_poll' || type === 'zen_poll' || type === 'workbuddy_poll') {
      return { pendingId: data.pendingId ? String(data.pendingId) : '' };
    }
    if (type === 'warm_kimi') {
      return { forceSync: !!data.forceSync };
    }
    if (type === 'portal_identity') {
      return {
        userId: data.userId != null ? String(data.userId) : '',
        email: data.email != null ? String(data.email) : '',
        displayName: data.displayName != null ? String(data.displayName) : '',
        avatarUrl: data.avatarUrl != null ? String(data.avatarUrl) : '',
      };
    }
    return null;
  }

  function safeCb(cb, payload) {
    try {
      cb(payload);
    } catch (_) {
      /* ignore */
    }
  }

  function runtimeSend(msg, cb) {
    var bridge = getSendMessage();
    if (!bridge) {
      safeCb(cb, { ok: false, error: 'extension_reloaded' });
      return;
    }
    // SW 挂死时 chrome 回调永不来；chat 必须有本地超时（别干等过目 210s）
    var done = false;
    var waitMs = msg && msg.type === 'chat' ? 60000 : msg && msg.type === 'page_text' ? 95000 : 20000;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      safeCb(cb, {
        ok: false,
        error: msg && msg.type === 'chat' ? 'openai_chat_timeout' : 'bridge_timeout',
      });
    }, waitMs);
    try {
      bridge.fn.call(bridge.rt, msg, function (resp) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          var alive = getSendMessage();
          if (!alive) {
            safeCb(cb, { ok: false, error: 'extension_reloaded' });
            return;
          }
          var lastErr = '';
          try {
            lastErr = (chrome.runtime && chrome.runtime.lastError && chrome.runtime.lastError.message) || '';
          } catch (_) {
            lastErr = 'extension_reloaded';
          }
          if (lastErr) {
            safeCb(cb, {
              ok: false,
              error: /context invalidated/i.test(lastErr) ? 'extension_reloaded' : lastErr,
            });
            return;
          }
          safeCb(cb, resp || { ok: false, error: 'no_response' });
        } catch (e) {
          safeCb(cb, {
            ok: false,
            error: String((e && e.message) || e || 'send_failed'),
          });
        }
      });
    } catch (e) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      safeCb(cb, {
        ok: false,
        error: String((e && e.message) || e || 'send_failed'),
      });
    }
  }

  function onWindowMessage(ev) {
    try {
      if (!isCurrent()) return;
      if (ev.source !== window) return;
      if (!isAllowedBridgeOrigin(ev.origin)) return;
      var data = ev.data;
      if (!data) return;

      if (
        data.channel === GUOMU_CH &&
        data.direction === 'request' &&
        data.id != null &&
        data.action
      ) {
        if (!getSendMessage()) {
          replyGuomu(data.id, {
            ok: false,
            error: 'Lookon 扩展已重载，请刷新本页后再试',
          });
          return;
        }
        var type = mapGuomuAction(String(data.action));
        if (!type) {
          replyGuomu(data.id, { ok: false, error: 'unknown_action' });
          return;
        }
        var payload = null;
        if (type === 'chat') {
          payload = {
            messages: Array.isArray(data.messages) ? data.messages : [],
          };
          if (data.providerId) payload.providerId = String(data.providerId);
          if (data.model) payload.model = String(data.model);
          if (data.title) payload.title = String(data.title);
          if (data.text) payload.text = String(data.text);
          if (data.question) payload.question = String(data.question);
          if (data.streamToken) payload.streamToken = String(data.streamToken);
          if (data.uiLang) payload.uiLang = String(data.uiLang);
          // 不等 SW：先推一包，过目页立刻离开「等待首包」（SW/delta 丢了也能动）
          if (payload.streamToken) {
            try {
              window.postMessage(
                {
                  channel: GUOMU_CH,
                  direction: 'delta',
                  streamToken: payload.streamToken,
                  text: generatingLabel(payload.uiLang),
                },
                location.origin
              );
            } catch (_) {
              /* ignore */
            }
          }
        } else if (type === 'page_text') {
          payload = {
            url: data.url ? String(data.url) : '',
            progressId: data.progressId ? String(data.progressId) : String(data.id || ''),
          };
        } else if (type === 'bg_tab_extract' || type === 'reading_boost') {
          payload = { enable: !!data.enable };
        } else if (type === 'connect') {
          payload = {
            providerId: String(data.providerId || 'kilo').trim() || 'kilo',
            preferEmbed: !!data.preferEmbed,
          };
        } else if (type === 'pref') {
          payload = {
            providerId: data.providerId ? String(data.providerId) : undefined,
            preferExtension: data.preferExtension !== false,
            columnKey: data.columnKey != null ? String(data.columnKey) : undefined,
            openPortalOnClip:
              data.openPortalOnClip === undefined ? undefined : !!data.openPortalOnClip,
            updatedAt: data.updatedAt || undefined,
          };
        } else if (type === 'clips_ack') {
          payload = {
            ids: Array.isArray(data.ids) ? data.ids : [],
            urls: Array.isArray(data.urls) ? data.urls : [],
            all: !!data.all,
          };
        } else if (type === 'bookmarks_export') {
          payload = {
            excludeSynced: data.excludeSynced !== false,
          };
        } else if (type === 'bookmarks_ack') {
          payload = {
            ids: Array.isArray(data.ids) ? data.ids : [],
          };
        } else if (type === 'memory_export') {
          payload = {
            maxConversations:
              data.maxConversations != null ? Number(data.maxConversations) : undefined,
            maxMessages: data.maxMessages != null ? Number(data.maxMessages) : undefined,
            maxChars: data.maxChars != null ? Number(data.maxChars) : undefined,
          };
        } else if (type === 'domain_export') {
          payload = {
            domain: data.domain != null ? String(data.domain) : '',
            excludeSynced: data.excludeSynced !== false,
            maxConversations:
              data.maxConversations != null ? Number(data.maxConversations) : undefined,
            maxMessages: data.maxMessages != null ? Number(data.maxMessages) : undefined,
            maxChars: data.maxChars != null ? Number(data.maxChars) : undefined,
          };
        } else if (type === 'domains_inventory') {
          payload = {};
        } else if (type === 'portal_identity') {
          payload = {
            userId: data.userId != null ? String(data.userId) : '',
            email: data.email != null ? String(data.email) : '',
            displayName: data.displayName != null ? String(data.displayName) : '',
            avatarUrl: data.avatarUrl != null ? String(data.avatarUrl) : '',
          };
        } else if (type === 'clip_prefs') {
          payload = {
            columnKey: data.columnKey,
            openPortalOnClip: data.openPortalOnClip,
            columns: Array.isArray(data.columns) ? data.columns : undefined,
          };
        } else if (type === 'set_provider') {
          payload = {
            providerId: data.providerId ? String(data.providerId) : undefined,
            model: data.model ? String(data.model) : undefined,
          };
        } else if (type === 'raccoon_poll' || type === 'zen_poll' || type === 'workbuddy_poll') {
          payload = { pendingId: data.pendingId ? String(data.pendingId) : '' };
        } else if (type === 'warm_kimi') {
          payload = { forceSync: !!data.forceSync };
        }
        runtimeSend({ id: data.id, type: type, payload: payload }, function (resp) {
          var r = resp || { ok: false, error: 'no_response' };
          if (r.error === 'extension_reloaded' || /context invalidated/i.test(String(r.error || ''))) {
            replyGuomu(data.id, {
              ok: false,
              error: 'Lookon 扩展已重载，请刷新本页后再试',
            });
            return;
          }
          if (type === 'status') {
            replyGuomu(data.id, {
              ok: true,
              bridge: 'lookon',
              loggedIn: !!(
                r.loggedIn ||
                (r.providers || []).some(function (p) {
                  return p && p.ready;
                })
              ),
              content: undefined,
              providers: r.providers,
              providerId: r.providerId,
              model: r.model || '',
              syncPref: r.syncPref || null,
              version: r.version || '',
              // 门户 Gemini 开通进度条依赖此字段；漏传则卡片一直「点此开通」无进度
              chromeAiProgress: r.chromeAiProgress || null,
              chromeAi: r.chromeAi || null,
              extensionId: r.extensionId || '',
              readingBoost: !!r.readingBoost,
            });
            return;
          }
          if (r && !r.ok && (r.error === 'not_logged_in' || r.code === 'not_logged_in')) {
            r.error = '通道未开通：请在 Lookon 侧栏一键启用公共通道后再试';
          }
          if (r && !r.ok && /openai_chat_402|\b402\b/i.test(String(r.error || ''))) {
            r.error = '波利 OpenAI 路由需额度（402），请改用 GPT-OSS 20B 或 Kilo';
          }
          if (r && !r.ok && /openai_chat_empty/i.test(String(r.error || ''))) {
            r.error = '模型没有返回内容，请换波利 GPT-OSS 或稍后重试';
          }
          if (r && !r.ok && /openai_chat_timeout|chat_stream_timeout/i.test(String(r.error || ''))) {
            r.error = '模型响应超时，请换波利 GPT-OSS / Kilo 或稍后重试';
          }
          replyGuomu(data.id, r);
        });
        return;
      }

      if (data.source !== SOURCE_IN || !data.type) return;
      var lookonType = mapLookonType(data.type);
      if (!lookonType) {
        try {
          window.postMessage(
            {
              source: SOURCE_OUT,
              id: data.id,
              ok: false,
              error: 'unknown_type',
            },
            location.origin
          );
        } catch (_) {
          /* ignore */
        }
        return;
      }
      if (!getSendMessage()) {
        try {
          window.postMessage(
            {
              source: SOURCE_OUT,
              id: data.id,
              ok: false,
              error: 'Lookon 扩展已重载，请刷新本页后再试',
            },
            location.origin
          );
        } catch (_) {
          /* ignore */
        }
        return;
      }
      runtimeSend(
        {
          id: data.id,
          type: lookonType,
          payload: sanitizeLookonPayload(lookonType, data.payload),
        },
        function (resp) {
          var out = resp || { id: data.id, ok: false, error: 'no_response' };
          out.source = SOURCE_OUT;
          if (data.id != null && out.id == null) out.id = data.id;
          if (
            out.error === 'extension_reloaded' ||
            /context invalidated/i.test(String(out.error || ''))
          ) {
            out.error = 'Lookon 扩展已重载，请刷新本页后再试';
          }
          try {
            window.postMessage(out, location.origin);
          } catch (_) {
            /* ignore */
          }
        }
      );
    } catch (_) {
      /* 绝不再向外抛 Uncaught */
    }
  }

  window.addEventListener('message', onWindowMessage);

  try {
    var bridge = getSendMessage();
    if (bridge && chrome.runtime.onMessage && chrome.runtime.onMessage.addListener) {
      chrome.runtime.onMessage.addListener(function (msg) {
        try {
          if (!isCurrent() || !getSendMessage()) return;
          if (!msg || !msg.type) return;
          if (msg.type === 'chat_delta' && msg.streamToken) {
            window.postMessage(
              {
                channel: GUOMU_CH,
                direction: 'delta',
                streamToken: String(msg.streamToken),
                text: String(msg.text || ''),
              },
              location.origin
            );
            return;
          }
          if (msg.type === 'page_text_progress' && msg.progressId) {
            window.postMessage(
              {
                channel: GUOMU_CH,
                direction: 'progress',
                progressId: String(msg.progressId),
                stage: String(msg.stage || ''),
                label: String(msg.label || ''),
                pct: Number(msg.pct) || 0,
              },
              location.origin
            );
          }
        } catch (_) {
          /* ignore */
        }
      });
    }
  } catch (_) {
    /* ignore */
  }

  try {
    window.postMessage({ source: SOURCE_OUT, type: 'ready', ok: true }, location.origin);
    window.postMessage(
      { channel: GUOMU_CH, direction: 'response', id: '__ready__', ok: true },
      location.origin
    );
  } catch (_) {
    /* ignore */
  }

})();
