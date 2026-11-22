(function () {
  'use strict';

  // 代数：扩展重载后 executeScript 可再注入；旧 handler 见到代数变化即停手
  var myGen = (globalThis.__lookonBridgeGen = (globalThis.__lookonBridgeGen || 0) + 1);
  globalThis.__lookonBridgeInstalled = true;

  var SOURCE_IN = 'lookon';
  var SOURCE_OUT = 'lookon-bridge';
  var GUOMU_CH = 'guomu-kimi-v1';

  function isCurrent() {
    return myGen === globalThis.__lookonBridgeGen;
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
      if (result && result.title != null) out.title = result.title;
      if (result && result.url != null) out.url = result.url;
      if (result && result.chars != null) out.chars = result.chars;
      if (result && result.error) out.error = result.error;
      if (result && result.clips) out.clips = result.clips;
      if (result && result.pending != null) out.pending = result.pending;
      if (result && result.removed != null) out.removed = result.removed;
      if (result && result.syncPref) out.syncPref = result.syncPref;
      if (result && result.prefs) out.prefs = result.prefs;
      if (result && Array.isArray(result.providers)) out.providers = result.providers;
      if (result && result.providerId != null) out.providerId = result.providerId;
      if (result && result.model != null) out.model = result.model;
      if (result && result.version != null) out.version = result.version;
      if (result && result.loggedIn != null) out.loggedIn = !!result.loggedIn;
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
    if (action === 'page_text') return 'page_text';
    if (action === 'pref' || action === 'sync_pref') return 'pref';
    if (action === 'clips_pending') return 'clips_pending';
    if (action === 'clips_ack') return 'clips_ack';
    if (action === 'clip_prefs') return 'clip_prefs';
    if (action === 'set_provider') return 'set_provider';
    return '';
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
    try {
      bridge.fn.call(bridge.rt, msg, function (resp) {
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
        } else if (type === 'page_text') {
          payload = { url: data.url ? String(data.url) : '' };
        } else if (type === 'connect') {
          payload = {
            providerId: String(data.providerId || 'kilo').trim() || 'kilo',
          };
        } else if (type === 'pref') {
          payload = {
            providerId: data.providerId ? String(data.providerId) : undefined,
            preferExtension: data.preferExtension !== false,
            updatedAt: data.updatedAt || undefined,
          };
        } else if (type === 'clips_ack') {
          payload = {
            ids: Array.isArray(data.ids) ? data.ids : [],
            urls: Array.isArray(data.urls) ? data.urls : [],
            all: !!data.all,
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
            });
            return;
          }
          if (r && !r.ok && (r.error === 'not_logged_in' || r.code === 'not_logged_in')) {
            r.error = '通道未开通：请在 Lookon 侧栏一键启用公共通道后再试';
          }
          if (r && !r.ok && /openai_chat_empty/i.test(String(r.error || ''))) {
            r.error = '模型没有返回内容，请换 Pollinations 或稍后重试';
          }
          if (r && !r.ok && /openai_chat_timeout/i.test(String(r.error || ''))) {
            r.error = '模型响应超时，请换 Pollinations 或稍后重试';
          }
          replyGuomu(data.id, r);
        });
        return;
      }

      if (data.source !== SOURCE_IN || !data.type) return;
      if (!getSendMessage()) {
        try {
          window.postMessage(
            {
              source: SOURCE_OUT,
              id: data.id,
              ok: false,
              error: 'Lookon 扩展已重载，请刷新本页后再试',
            },
            '*'
          );
        } catch (_) {
          /* ignore */
        }
        return;
      }
      runtimeSend(
        {
          id: data.id,
          type: data.type,
          payload: data.payload || null,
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
            window.postMessage(out, '*');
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
          if (!msg || msg.type !== 'chat_delta' || !msg.streamToken) return;
          window.postMessage(
            {
              channel: GUOMU_CH,
              direction: 'delta',
              streamToken: String(msg.streamToken),
              text: String(msg.text || ''),
            },
            location.origin
          );
        } catch (_) {
          /* ignore */
        }
      });
    }
  } catch (_) {
    /* ignore */
  }

  try {
    window.postMessage({ source: SOURCE_OUT, type: 'ready', ok: true }, '*');
    window.postMessage(
      { channel: GUOMU_CH, direction: 'response', id: '__ready__', ok: true },
      location.origin
    );
  } catch (_) {
    /* ignore */
  }
})();
