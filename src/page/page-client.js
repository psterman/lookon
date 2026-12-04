/**
 * Drop-in helper for my.onetone.app reading page.
 * Requires the Lookon (过目) extension (content-bridge.js injects the channel).
 *
 * Usage:
 *   const lookon = LookonBridge;
 *   const st = await lookon.status();
 *   if (!st.loggedIn) await lookon.login();
 *   const { answer } = await lookon.chat({ title, text, question: '__summarize__' });
 */
(function (global) {
  'use strict';
  var SOURCE_IN = 'lookon';
  var SOURCE_OUT = 'lookon-bridge';
  var seq = 0;
  var pending = Object.create(null);
  var ready = false;

  function onMessage(ev) {
    if (ev.source !== global) return;
    var data = ev.data;
    if (!data || data.source !== SOURCE_OUT) return;
    if (data.type === 'ready') {
      ready = true;
      return;
    }
    if (data.id == null || !pending[data.id]) return;
    var p = pending[data.id];
    delete pending[data.id];
    if (data.ok) p.resolve(data);
    else p.reject(new Error(data.error || 'bridge_error'));
  }

  global.addEventListener('message', onMessage);

  function call(type, payload, timeoutMs) {
    var id = 'k' + ++seq;
    var ms = timeoutMs || (type === 'chat' ? 210000 : 15000);
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        delete pending[id];
        reject(new Error('bridge_timeout'));
      }, ms);
      pending[id] = {
        resolve: function (v) {
          clearTimeout(timer);
          resolve(v);
        },
        reject: function (e) {
          clearTimeout(timer);
          reject(e);
        },
      };
      var target =
        global.location && global.location.origin ? global.location.origin : '*';
      global.postMessage(
        { source: SOURCE_IN, id: id, type: type, payload: payload || null },
        target
      );
    });
  }

  var api = {
    isReady: function () {
      return ready;
    },
    status: function () {
      return call('status');
    },
    login: function () {
      return call('login');
    },
    logout: function () {
      return call('logout');
    },
    sync: function () {
      return call('sync');
    },
    chat: function (opts) {
      return call('chat', opts || {});
    },
    summarize: function (title, text) {
      return call('chat', { title: title, text: text, question: '__summarize__' });
    },
  };
  global.LookonBridge = api;
  // ponytail: alias for old page embeds; remove after callers migrate
  global.OneToneKimiBridge = api;
})(typeof window !== 'undefined' ? window : globalThis);
