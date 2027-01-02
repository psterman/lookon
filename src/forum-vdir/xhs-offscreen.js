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

  function crc32(bytes) {
    let c = 0xffffffff;
    for (const b of bytes) {
      c ^= b;
      for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function zipStore(files) {
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    for (const file of files) {
      const name = enc.encode(file.name);
      const data = new Uint8Array(file.data);
      const head = new Uint8Array(30 + name.length);
      const v = new DataView(head.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true);
      v.setUint16(8, 0, true); v.setUint16(10, 0, true);
      v.setUint32(14, crc32(data), true); v.setUint32(18, data.length, true);
      v.setUint32(22, data.length, true); v.setUint16(26, name.length, true);
      head.set(name, 30); chunks.push(head, data);
      const cd = new Uint8Array(46 + name.length); const d = new DataView(cd.buffer);
      d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true);
      d.setUint32(16, crc32(data), true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true);
      d.setUint16(28, name.length, true); d.setUint32(42, offset, true); cd.set(name, 46);
      central.push(cd); offset += head.length + data.length;
    }
    const centralSize = central.reduce((n, x) => n + x.length, 0);
    const end = new Uint8Array(22); const e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, end], { type: 'application/zip' });
  }

  async function fetchZip({ urls, textFiles = [], rounds = 2, timeout = 45000, referer = '', allowHttp = false }) {
    const list = [...new Set((urls || []).filter((u) => /^https?:\/\//i.test(u || '')))].slice(0, 50);
    const files = (textFiles||[]).map(f=>({name:String(f.name||'note.md'),data:new TextEncoder().encode(String(f.text||'')).buffer}));
    for (let i = 0; i < list.length; i++) {
      const r = await fetchMedia({ urls: [list[i]], rounds, timeout, referer, allowHttp });
      if (!r?.ok) return r;
      const res = await fetch(r.objectUrl); const data = await res.arrayBuffer(); URL.revokeObjectURL(r.objectUrl);
      files.push({ name: (r.type||'').includes('video') ? `video-${String(i+1).padStart(2,'0')}.mp4` : `image-${String(i + 1).padStart(2, '0')}.${(r.type || '').includes('png') ? 'png' : 'jpg'}`, data });
    }
    return { ok: true, objectUrl: URL.createObjectURL(zipStore(files)), type: 'application/zip', size: files.length };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.channel !== 'lookon-xhs-offscreen') return;
    if (msg.action === 'fetch-media') {
      (msg.zip ? fetchZip(msg) : fetchMedia(msg)).then(sendResponse).catch((e) =>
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
