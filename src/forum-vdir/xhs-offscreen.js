/**
 * Offscreen document for XHS media fetching.
 * Runs with extension host permissions (no page CORS), retries across CDN
 * candidates with backoff, verifies Content-Length, and hands back an object
 * URL (blob URLs cannot cross JSON runtime messages, but are usable by
 * chrome.downloads.download from the service worker).
 */
(function () {
  'use strict';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function fetchMedia({ urls, rounds = 2, timeout = 45000, referer = '', allowHttp = false }) {
    const okProto = allowHttp ? /^https?:\/\//i : /^https:\/\//i;
    const list = [...new Set((Array.isArray(urls) ? urls : [])
      .filter((u) => okProto.test(u || '')))].slice(0, 24);
    if (!list.length) return { ok: false, error: 'no_urls' };
    let lastError = 'fetch_failed';
    for (let round = 0; round < Math.max(1, Number(rounds) || 2); round++) {
      for (const url of list) {
        let ctrl;
        try {
          ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), Number(timeout) || 45000);
          const headers = referer ? { referer: String(referer) } : undefined;
          const res = await fetch(url, { credentials: 'omit', cache: 'no-store', headers, signal: ctrl.signal });
          clearTimeout(timer);
          if (!(res.ok || res.status === 206)) {
            lastError = 'HTTP ' + res.status;
            continue;
          }
          const expected = Number(res.headers.get('content-length')) || 0;
          const blob = await res.blob();
          // Some CDNs omit / mismatch Content-Length on range-ish responses.
          // Accept any non-empty body; only reject clearly truncated downloads.
          if (!blob.size) {
            lastError = 'empty';
            continue;
          }
          if (expected && blob.size + 1024 < expected * 0.85) {
            lastError = 'incomplete:' + blob.size + '/' + expected;
            continue;
          }
          return {
            ok: true,
            objectUrl: URL.createObjectURL(blob),
            size: blob.size,
            type: blob.type || 'video/mp4',
            source: url,
          };
        } catch (e) {
          lastError = e?.name === 'AbortError' ? 'timeout' : String(e?.message || e);
        } finally {
          if (ctrl) ctrl.abort();
        }
      }
      if (round < Math.max(1, Number(rounds) || 2) - 1) await sleep(1500 * (round + 1));
    }
    return { ok: false, error: lastError, tried: list.length };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.channel !== 'lookon-xhs-offscreen') return;
    if (msg.action === 'fetch-media') {
      fetchMedia(msg).then(sendResponse).catch((e) =>
        sendResponse({ ok: false, error: String(e?.message || e) }));
      return true;
    }
    if (msg.action === 'revoke') {
      try { if (msg.url) URL.revokeObjectURL(msg.url); } catch { /* ignore */ }
      sendResponse({ ok: true });
      return true;
    }
    if (msg.action === 'ping') {
      sendResponse({ ok: true });
    }
  });
})();
