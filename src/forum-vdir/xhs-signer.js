/**
 * MAIN-world Xiaohongshu request signer.
 * Registered as a MAIN-world content script at document_start (not a <script src>
 * tag — those race the first edith call and can be blocked by page CSP).
 * Signs every request freshly instead of replaying a frozen header (300015).
 *
 * api_406:-1 / headers_not_captured: gateway auth failed because x1 was never
 * seen on a live site request. Opening/playing a note forces that request;
 * with MAIN injection we normally catch homefeed on the list page instead.
 */
(function () {
  'use strict';
  // Re-inject after extension reload: keep hooks, but refresh the public API
  // when an older build was already installed on this tab.
  const SIGNER_REV = 3;
  if (window.__lookonXhsSignerRev >= SIGNER_REV && window.__lookonXhsApi?.call) return;
  const alreadyHooked = !!window.__lookonXhsSigner;
  window.__lookonXhsSigner = true;
  window.__lookonXhsSignerRev = SIGNER_REV;
  try {
    if (document.documentElement) document.documentElement.dataset.lookonXhsSignerMain = '1';
  } catch { /* ignore */ }

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);

  function md5(str) {
    const bytes = new TextEncoder().encode(String(str));
    const bitLen = bytes.length * 8;
    const len = ((bytes.length + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(len);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(len - 8, bitLen >>> 0, true);
    dv.setUint32(len - 4, Math.floor(bitLen / 4294967296), true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < len; off += 64) {
      const m = [];
      for (let j = 0; j < 16; j++) m.push(dv.getUint32(off + j * 4, true));
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (B & C) | (~B & D); g = i; }
        else if (i < 32) { f = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { f = C ^ (B | ~D); g = (7 * i) % 16; }
        const tmp = D;
        D = C;
        C = B;
        const sum = (A + f + K[i] + m[g]) >>> 0;
        B = (B + ((sum << S[i]) | (sum >>> (32 - S[i])))) >>> 0;
        A = tmp;
      }
      a0 = (a0 + A) >>> 0;
      b0 = (b0 + B) >>> 0;
      c0 = (c0 + C) >>> 0;
      d0 = (d0 + D) >>> 0;
    }
    const out = new Uint8Array(16);
    const odv = new DataView(out.buffer);
    odv.setUint32(0, a0, true);
    odv.setUint32(4, b0, true);
    odv.setUint32(8, c0, true);
    odv.setUint32(12, d0, true);
    return Array.from(out, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function b64(text) {
    const bytes = new TextEncoder().encode(String(text));
    let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    }
    return btoa(binary);
  }

  function unb64(value) {
    const binary = atob(String(value || ''));
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  // Shared across re-injects so late executeScript upgrades keep captured x1 / tokens.
  const ctx = window.__lookonXhsCtx || { x1: '', x4: '', rawCommon: '', extras: {} };
  window.__lookonXhsCtx = ctx;
  /** @type {Map<string, string>} noteId → xsecToken from live feed responses / state */
  const tokenByNote = window.__lookonXhsTokens instanceof Map
    ? window.__lookonXhsTokens
    : new Map();
  window.__lookonXhsTokens = tokenByNote;
  /** Harvested note_card bags from live XHR/fetch (homefeed / feed / search). */
  const noteCardById = window.__lookonXhsNotes instanceof Map
    ? window.__lookonXhsNotes
    : new Map();
  window.__lookonXhsNotes = noteCardById;
  const STORE_KEY = 'lookon_xhs_sign_v1';
  const origSet = XMLHttpRequest.prototype.setRequestHeader;
  const origFetch = window.fetch;

  function persistSign() {
    if (!ctx.x1 && !ctx.rawCommon) return;
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({
        x1: ctx.x1,
        x4: ctx.x4,
        rawCommon: ctx.rawCommon,
        extras: ctx.extras,
      }));
    } catch { /* private mode / quota */ }
  }

  function restoreSign() {
    try {
      const raw = sessionStorage.getItem(STORE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data?.x1) {
        ctx.x1 = String(data.x1);
        ctx.x4 = data.x4 == null ? '' : String(data.x4);
      }
      if (data?.rawCommon) ctx.rawCommon = String(data.rawCommon);
      if (data?.extras && typeof data.extras === 'object') {
        ctx.extras = { ...ctx.extras, ...data.extras };
      }
    } catch { /* ignore */ }
  }

  restoreSign();

  function stashToken(id, token) {
    const noteId = String(id || '');
    const value = String(token || '');
    if (/^[0-9a-f]{24}$/i.test(noteId) && value) tokenByNote.set(noteId, value);
  }

  function stashNoteCard(id, card) {
    const noteId = String(id || '');
    if (!/^[0-9a-f]{24}$/i.test(noteId) || !card || typeof card !== 'object') return;
    try {
      const plain = plainClone(card);
      if (plain) noteCardById.set(noteId, plain);
    } catch { /* ignore */ }
  }

  function getHarvestedNote(noteId) {
    const id = String(noteId || '');
    return noteCardById.get(id) || null;
  }

  function unwrapRef(value) {
    if (!value || typeof value !== 'object') return value;
    if ('_rawValue' in value) return value._rawValue;
    if ('_value' in value) return value._value;
    return value;
  }

  function walkTokens(node, depth, seen) {
    if (!node || typeof node !== 'object' || depth > 10) return;
    if (seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walkTokens(item, depth + 1, seen);
      return;
    }
    // Skip Vue internals / DOM-like junk that creates huge cyclic graphs.
    if (node.__v_isRef || node.__v_isReactive || node.nodeType || node.ownerDocument) return;
    const card = unwrapRef(node.noteCard || node.note_card || node.note) || node;
    const id =
      node.id ||
      card?.noteId ||
      card?.note_id ||
      node.noteId ||
      node.note_id ||
      '';
    const token = node.xsecToken || node.xsec_token || card?.xsecToken || card?.xsec_token;
    // Feed rows / detail wrappers only — skip author.user.xsecToken.
    const isNoteRow = !!(
      node.noteCard || node.note_card ||
      node.modelType === 'note' || node.model_type === 'note' ||
      (node.note && (node.note.noteId || node.note.type)) ||
      (card && (card.interactInfo || card.interact_info || card.imageList || card.type))
    );
    if (id && token && isNoteRow) stashToken(id, token);
    if (id && isNoteRow && card && typeof card === 'object') stashNoteCard(id, card);
    for (const value of Object.values(node)) walkTokens(unwrapRef(value), depth + 1, seen);
  }

  function resolveToken(noteId, fallback) {
    const id = String(noteId || '');
    const seed = String(fallback || '');
    if (seed) stashToken(id, seed);
    if (tokenByNote.has(id)) return tokenByNote.get(id) || '';
    try {
      const state = window.__INITIAL_STATE__;
      if (state) {
        const seen = new WeakSet();
        // Prefer known feed/detail pockets before a bounded full walk.
        const feeds = unwrapRef(state.feed?.feeds) || unwrapRef(state.feeds);
        if (feeds) walkTokens(feeds, 0, seen);
        const detailMap = unwrapRef(state.note?.noteDetailMap);
        if (detailMap && id && detailMap[id]) walkTokens(detailMap[id], 0, seen);
        if (!tokenByNote.has(id)) walkTokens(state, 0, seen);
      }
    } catch { /* ignore */ }
    return tokenByNote.get(id) || seed;
  }

  function captureCommon(value) {
    const raw = String(value || '');
    if (!raw) return;
    ctx.rawCommon = raw;
    try {
      const parsed = JSON.parse(unb64(raw));
      if (parsed && parsed.x1) {
        ctx.x1 = String(parsed.x1);
        ctx.x4 = parsed.x4 == null ? '' : String(parsed.x4);
      }
    } catch { /* keep prior x1/x4 */ }
    // Keep XHR/fetch hooks installed — SPA sessions rotate x-s-common and
    // late executeScript injects must still observe the next site request.
    persistSign();
  }

  /** Structured-clone–safe plain object for chrome.scripting results. */
  function plainClone(value, depth = 0, seen = new WeakMap()) {
    value = unwrapRef(value);
    if (value == null || typeof value !== 'object') return value;
    if (typeof value === 'function') return undefined;
    if (seen.has(value)) return seen.get(value);
    if (depth > 14) return undefined;
    if (Array.isArray(value)) {
      const arr = [];
      seen.set(value, arr);
      for (const item of value) arr.push(plainClone(item, depth + 1, seen));
      return arr;
    }
    if (value.nodeType || value.ownerDocument) return undefined;
    const out = {};
    seen.set(value, out);
    for (const key of Object.keys(value)) {
      if (key.startsWith('__') || key === 'dep') continue;
      try {
        const cloned = plainClone(value[key], depth + 1, seen);
        if (cloned !== undefined) out[key] = cloned;
      } catch { /* skip hostile getters */ }
    }
    return out;
  }

  /**
   * Read a note (with video streams) from live MAIN __INITIAL_STATE__.
   * Note overlays already hydrate detail map / feeds — prefer this over the
   * signed feed API so download works even when x-s-common was never captured.
   */
  /**
   * @param {string} noteId
   * @param {{ requireStream?: boolean }} [opts]
   *   requireStream true (default): download path — skip hollow list cards.
   *   requireStream false: metrics probe — accept 图文 notes with interactInfo.
   */
  function findNote(noteId, opts = {}) {
    try {
      const state = window.__INITIAL_STATE__;
      if (!state) return null;
      const id = String(noteId || '');
      const requireStream = opts.requireStream !== false;
      const bag = [];
      const detailMap = unwrapRef(unwrapRef(state.note)?.noteDetailMap);
      if (detailMap && typeof detailMap === 'object') {
        if (id && detailMap[id]) {
          const entry = unwrapRef(detailMap[id]);
          bag.push(unwrapRef(entry?.note) || entry);
        }
        for (const value of Object.values(detailMap)) {
          const entry = unwrapRef(value);
          bag.push(unwrapRef(entry?.note) || entry);
        }
      }
      bag.push(unwrapRef(unwrapRef(unwrapRef(state.noteData)?.data)?.noteData));
      bag.push(unwrapRef(unwrapRef(state.noteData)?.noteData));
      const feeds = unwrapRef(unwrapRef(state.feed)?.feeds) || unwrapRef(state.feeds);
      if (Array.isArray(feeds)) {
        for (const row of feeds) {
          const r = unwrapRef(row);
          bag.push(unwrapRef(r?.noteCard || r?.note_card));
          bag.push(unwrapRef(r?.note));
        }
      }
      const hasStream = (video) => {
        video = unwrapRef(video);
        if (!video || typeof video !== 'object') return false;
        const consumer = unwrapRef(video.consumer);
        if (consumer && (consumer.originVideoKey || consumer.origin_video_key)) return true;
        if (unwrapRef(video.media)?.stream) return true;
        if (video.mediaV2) return true;
        if (typeof video.url === 'string' && /^https?:\/\//i.test(video.url)) return true;
        const stream = unwrapRef(unwrapRef(video.media)?.stream);
        if (stream && typeof stream === 'object') {
          for (const list of Object.values(stream)) {
            if (!Array.isArray(list)) continue;
            if (list.some((row) => row && (row.masterUrl || row.mediaUrl))) return true;
          }
        }
        return false;
      };
      const match = (n) => {
        n = unwrapRef(n);
        if (!n || typeof n !== 'object') return false;
        const nid = n.noteId || n.note_id || n.id;
        if (id && nid && String(nid) !== id) return false;
        // List-feed noteCards often ship a hollow video object — skip those when
        // downloading so callers fall through to the signed /feed API.
        if (requireStream) return hasStream(n.video);
        // Metrics path: any real note bag with interact / media / type.
        return Boolean(n.interactInfo || n.interact_info || n.imageList || n.image_list || n.video || n.type || n.desc);
      };
      let hit = bag.find(match);
      if (!hit) {
        const seen = new WeakSet();
        const stack = [state];
        while (stack.length && !hit) {
          const cur = unwrapRef(stack.pop());
          if (!cur || typeof cur !== 'object' || seen.has(cur)) continue;
          seen.add(cur);
          if (match(cur)) { hit = cur; break; }
          const values = Array.isArray(cur) ? cur : Object.values(cur);
          for (const value of values) stack.push(value);
          if (seen.size > 4000) break;
        }
      }
      return hit ? plainClone(hit) : null;
    } catch {
      return null;
    }
  }

  function headerLookup(headers, name) {
    if (!headers) return '';
    const lower = name.toLowerCase();
    if (typeof headers.get === 'function') {
      return headers.get(name) || headers.get(lower) || '';
    }
    if (Array.isArray(headers)) {
      const hit = headers.find((h) => String(h?.[0] || '').toLowerCase() === lower);
      return hit ? String(hit[1] || '') : '';
    }
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === lower) return String(headers[key] || '');
    }
    return '';
  }

  function captureExtras(headers) {
    const xy = headerLookup(headers, 'xy-direction');
    const rap = headerLookup(headers, 'x-rap-param');
    if (xy) ctx.extras['xy-direction'] = xy;
    if (rap) ctx.extras['x-rap-param'] = rap;
  }

  function requestUrl(input) {
    try {
      if (typeof input === 'string') return input;
      if (input && typeof input.url === 'string') return input.url;
    } catch { /* ignore */ }
    return '';
  }

  function harvestFeedResponse(url, res) {
    if (!res || !/\/api\/sns\/web\/v1\/(feed|homefeed|search\/notes)/i.test(url || '')) return;
    try {
      res.clone().json().then((data) => walkTokens(data, 0, new WeakSet())).catch(() => {});
    } catch { /* ignore */ }
  }

  // Re-inject must not stack another fetch/XHR wrapper (breaks origFetch chain).
  if (!alreadyHooked) {
    XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
      try {
        const key = String(name).toLowerCase();
        if (key === 'x-s-common') captureCommon(value);
        if (key === 'xy-direction' || key === 'x-rap-param') ctx.extras[key] = String(value);
      } catch { /* keep the original setter intact */ }
      return origSet.apply(this, arguments);
    };

    window.fetch = function (input, init) {
      try {
        // Prefer init.headers; fall back to Request.headers when callers pass a Request.
        const headers = (init && init.headers) || (input && input.headers);
        const common = headerLookup(headers, 'X-S-Common');
        if (common) captureCommon(common);
        captureExtras(headers);
      } catch { /* ignore */ }
      const url = requestUrl(input);
      const pending = origFetch.apply(this, arguments);
      if (pending && typeof pending.then === 'function') {
        pending.then((res) => harvestFeedResponse(url, res)).catch(() => {});
      }
      return pending;
    };

    // Some bundles set headers on Headers objects before fetch/XHR sees them.
    // Also wrap the constructor — `new Headers({ 'X-S-Common': ... })` never
    // calls set/append, so prototype hooks alone miss the first edith call.
    try {
      const OrigHeaders = globalThis.Headers;
      const Hp = OrigHeaders && OrigHeaders.prototype;
      if (Hp && !Hp.__lookonXhsPatched) {
        Hp.__lookonXhsPatched = true;
        const origHeaderSet = Hp.set;
        const origHeaderAppend = Hp.append;
        Hp.set = function (name, value) {
          try {
            if (String(name).toLowerCase() === 'x-s-common') captureCommon(value);
          } catch { /* ignore */ }
          return origHeaderSet.apply(this, arguments);
        };
        Hp.append = function (name, value) {
          try {
            if (String(name).toLowerCase() === 'x-s-common') captureCommon(value);
          } catch { /* ignore */ }
          return origHeaderAppend.apply(this, arguments);
        };
        if (OrigHeaders && !OrigHeaders.__lookonXhsCtor) {
          const Wrapped = function Headers(...args) {
            const headers = new OrigHeaders(...args);
            try {
              const common = headers.get('X-S-Common') || headers.get('x-s-common');
              if (common) captureCommon(common);
              captureExtras(headers);
            } catch { /* ignore */ }
            return headers;
          };
          Wrapped.prototype = OrigHeaders.prototype;
          Object.setPrototypeOf(Wrapped, OrigHeaders);
          Wrapped.__lookonXhsCtor = true;
          globalThis.Headers = Wrapped;
        }
      }
    } catch { /* ignore */ }
  }

  function platformCode(os) {
    switch (os) {
      case 'Android': return 2;
      case 'iOS': return 1;
      case 'Mac OS': return 3;
      case 'Linux': return 4;
      default: return 5;
    }
  }

  function osFromUA() {
    const ua = navigator.userAgent || '';
    if (ua.includes('Win')) return 'Windows';
    if (ua.includes('Mac')) return 'Mac OS';
    if (ua.includes('Linux')) return 'Linux';
    if (ua.includes('Android')) return 'Android';
    if (ua.includes('like Mac')) return 'iOS';
    return 'Windows';
  }

  function ensureX1() {
    if (ctx.x1) return true;
    if (!ctx.rawCommon) return false;
    try {
      const parsed = JSON.parse(unb64(ctx.rawCommon));
      if (parsed?.x1) {
        ctx.x1 = String(parsed.x1);
        ctx.x4 = parsed.x4 == null ? '' : String(parsed.x4);
      }
    } catch { /* ignore */ }
    return !!ctx.x1;
  }

  function makeCommon() {
    const b1 = localStorage.getItem('b1');
    if (!b1) return ctx.rawCommon;
    if (!ensureX1()) return ctx.rawCommon;
    const os = osFromUA();
    // Read the page's counter; do not mutate it (native code owns sessionStorage.sc).
    const n = Number(sessionStorage.getItem('sc')) || 0;
    return b64(JSON.stringify({
      s0: platformCode(os),
      s1: '',
      x0: localStorage.getItem('b1b1') || '1',
      x1: ctx.x1,
      x2: os,
      x3: 'xhs-pc-web',
      x4: ctx.x4,
      x5: localStorage.getItem('a1') || '',
      x6: '',
      x7: '',
      x8: b1,
      x9: md5('' + b1),
      x10: n,
      x11: 'normal',
    }));
  }

  /** @returns {{ 'X-s': string, 'X-t': string } | null} */
  function makeSignedHeaders(uri, payload) {
    // Prefer the page's own signer when present — it tracks live xsec state.
    if (typeof window._webmsxyw === 'function') {
      try {
        const signed = window._webmsxyw(uri, payload);
        if (signed && signed['X-s']) {
          return {
            'X-s': signed['X-s'],
            'X-t': String(signed['X-t'] || Date.now()),
          };
        }
      } catch { /* fall through to mnsv2 */ }
    }
    if (typeof window.mnsv2 === 'function' && ensureX1()) {
      const body = payload && typeof payload === 'object'
        ? JSON.stringify(payload)
        : (typeof payload === 'string' ? payload : '');
      const o = uri + body;
      return {
        'X-s': 'XYS_' + b64(JSON.stringify({
          x0: ctx.x1,
          x1: 'xhs-pc-web',
          x2: window.xsecplatform || 'PC',
          x3: window.mnsv2(o, md5(o), md5(uri)),
          x4: payload ? typeof payload : '',
        })),
        'X-t': String(Date.now()),
      };
    }
    return null;
  }

  // Back-compat for tests / callers that only want the X-s string.
  function makeXs(uri, payload) {
    const signed = makeSignedHeaders(uri, payload);
    return signed ? signed['X-s'] : '';
  }

  function guessXsecSource() {
    const q = new URLSearchParams(location.search).get('xsec_source');
    if (q) return q;
    const p = location.pathname || '';
    if (p.includes('/search')) return 'pc_search';
    if (p.includes('/user/profile')) return 'pc_user';
    if (p.includes('/explore/') || p.includes('/discovery/item/')) return 'pc_browse';
    return 'pc_feed';
  }

  async function waitForX1(ms = 5000) {
    if (ensureX1()) return true;
    restoreSign();
    if (ensureX1()) return true;
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      await new Promise((r) => globalThis.setTimeout(r, 120));
      if (ensureX1()) return true;
    }
    return ensureX1();
  }

  async function call(uri, method, payload, xsecSource) {
    if (!localStorage.getItem('b1')) {
      return { ok: false, status: 0, code: -1, error: 'missing_b1' };
    }
    // Homefeed may still be in flight on a cold list page — wait briefly.
    // Page `_webmsxyw` can sign without our captured x1; mnsv2 still needs x1.
    const haveWebmsxyw = typeof window._webmsxyw === 'function';
    if (!(await waitForX1(haveWebmsxyw ? 1500 : 5000))) {
      if (!haveWebmsxyw) {
        return { ok: false, status: 0, code: -1, error: 'headers_not_captured' };
      }
    }
    const signed = makeSignedHeaders(uri, payload);
    if (!signed) {
      // Prefer the familiar headers_not_captured when x1 was never seen.
      if (!ensureX1() && !haveWebmsxyw) {
        return { ok: false, status: 0, code: -1, error: 'headers_not_captured' };
      }
      return { ok: false, status: 0, code: -1, error: 'sign_fn_missing' };
    }
    const headers = {
      'Content-Type': 'application/json;charset=UTF-8',
      'X-t': signed['X-t'],
      'X-s': signed['X-s'],
    };
    const common = makeCommon();
    if (common) headers['X-S-Common'] = common;
    if (ctx.extras['xy-direction']) headers['xy-direction'] = ctx.extras['xy-direction'];
    if (ctx.extras['x-rap-param']) headers['x-rap-param'] = ctx.extras['x-rap-param'];
    void xsecSource; // body already carries xsec_source from the caller
    const host = location.origin.includes('rednote.com')
      ? 'https://webapi.rednote.com'
      : 'https://edith.xiaohongshu.com';
    let res;
    const AbortCtl = globalThis.AbortController;
    const ctrl = AbortCtl ? new AbortCtl() : null;
    const timer = ctrl
      ? globalThis.setTimeout(() => ctrl.abort(), 15000)
      : 0;
    try {
      res = await origFetch.call(window, host + uri, {
        method: method || 'POST',
        credentials: 'include',
        headers,
        body: method === 'GET' || !payload ? undefined : JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined,
      });
    } catch (e) {
      const aborted = e?.name === 'AbortError';
      return { ok: false, status: 0, error: aborted ? 'feed_timeout' : 'fetch_failed:' + String(e?.message || e) };
    } finally {
      if (timer) globalThis.clearTimeout(timer);
    }
    let data = null;
    try { data = await res.json(); } catch { /* non-JSON */ }
    if (data && !('code' in data) && 'result' in data) data.code = data.result;
    return {
      ok: res.ok && data && (data.code === 0 || data.code === 200),
      status: res.status,
      code: data?.code,
      msg: data?.msg,
      data: data?.data || data,
    };
  }

  window.__lookonXhsApi = {
    md5,
    makeXs,
    makeSignedHeaders,
    makeCommon,
    guessXsecSource,
    resolveToken,
    findNote,
    getHarvestedNote,
    stashNoteCard,
    waitForX1,
    call,
    getState: () => ({
      x1: ctx.x1,
      x4: ctx.x4,
      hasCommon: !!ctx.rawCommon,
      tokens: tokenByNote.size,
      notes: noteCardById.size,
    }),
  };
})();
