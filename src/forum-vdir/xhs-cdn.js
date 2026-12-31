/**
 * Xiaohongshu video CDN candidate builder.
 * Stream URLs from __INITIAL_STATE__ carry short-lived signatures bound to a
 * single CDN host. XHS serves the same pathname from any of its CDN nodes, so
 * we keep only the pathname and fan it out across the pool, best quality first.
 * Side effect: sets globalThis.LookonXhsCdn.
 */
(function (root) {
  'use strict';

  const XHS_VIDEO_CDNS = [
    'https://sns-video-ak.xhscdn.com',
    'https://sns-video-al.xhscdn.com',
    'https://sns-video-audit.xhscdn.com',
    'https://sns-video-bd.xhscdn.com',
    'https://sns-video-hw.xhscdn.com',
    'https://sns-video-qc.xhscdn.com',
    'https://sns-video-qn.xhscdn.com',
    'https://sns-video-v4.xhscdn.com',
  ];

  function xhsPathname(raw) {
    try {
      const u = new URL(String(raw || '').trim().replace(/^http:/i, 'https:'));
      if (!/^https:$/i.test(u.protocol) || !u.pathname || u.pathname === '/') return '';
      return u.pathname;
    } catch {
      return '';
    }
  }

  function xhsHttpsUrl(raw) {
    const value = String(raw || '').trim().replace(/^http:/i, 'https:');
    return /^https:\/\//i.test(value) ? value : '';
  }

  // Walk every codec key (EF4/EF5/h264/h265/...) and collect distinct paths.
  function xhsCollectPaths(stream, out = new Map()) {
    if (!stream || typeof stream !== 'object') return out;
    for (const [codec, list] of Object.entries(stream)) {
      if (!Array.isArray(list)) continue;
      for (const row of list) {
        const raws = [row?.masterUrl, row?.mediaUrl, ...(Array.isArray(row?.backupUrls) ? row.backupUrls : [])];
        const size = Number(row?.size || 0) || 0;
        const height = Number(row?.height || 0) || 0;
        const tag = String(row?.videoCodec || codec || '');
        for (const raw of raws) {
          const path = xhsPathname(raw);
          if (!path) continue;
          const prev = out.get(path);
          if (!prev || size > prev.size || (!prev.codec && tag)) {
            out.set(path, { path, size: Math.max(size, prev?.size || 0), height: Math.max(height, prev?.height || 0), codec: tag || prev?.codec || '' });
          }
        }
      }
    }
    return out;
  }

  function xhsSortKeys(keys) {
    const rank = (k) => (/^(EF4|h264|avc)$/i.test(k?.codec || '') ? 0 : 1);
    return [...keys].sort(
      (a, b) => rank(a) - rank(b) || Number(b.size || 0) - Number(a.size || 0) || Number(b.height || 0) - Number(a.height || 0),
    );
  }

  /**
   * Build an ordered download candidate list.
   * Accepts a media object ({ videoKeys, videoUrls }), a note object, or an
   * array of raw URLs. Signed originals are appended last as a fallback.
   */
  function xhsCdnCandidates(input, options = {}) {
    const maxPaths = Number(options.maxPaths || 4) || 4;
    const cdns = Array.isArray(options.cdns) && options.cdns.length ? options.cdns : XHS_VIDEO_CDNS;
    const keyMap = new Map();
    const rawUrls = [];

    const media = Array.isArray(input) ? { videoUrls: input } : (input || {});
    if (Array.isArray(media.videoUrls)) rawUrls.push(...media.videoUrls.filter(Boolean));
    if (Array.isArray(media.videoKeys)) {
      for (const k of media.videoKeys) {
        const path = xhsPathname(k?.path || k?.url || k);
        if (path) keyMap.set(path, { path, size: Number(k?.size || 0), height: Number(k?.height || 0), codec: String(k?.codec || '') });
      }
    }
    if (media.video?.media?.stream) xhsCollectPaths(media.video.media.stream, keyMap);

    // Paths derived from raw URLs (no size metadata) go after known-size paths.
    for (const raw of rawUrls) {
      const path = xhsPathname(raw);
      if (path && !keyMap.has(path)) keyMap.set(path, { path, size: 0, height: 0, codec: '' });
    }

    const ordered = xhsSortKeys([...keyMap.values()]).slice(0, maxPaths);
    const out = [];
    const seen = new Set();
    const push = (url) => {
      if (url && !seen.has(url)) { seen.add(url); out.push(url); }
    };
    for (const key of ordered) {
      for (const cdn of cdns) push(cdn.replace(/\/+$/, '') + key.path);
    }
    for (const raw of rawUrls) push(xhsHttpsUrl(raw));
    return out;
  }

  root.LookonXhsCdn = {
    XHS_VIDEO_CDNS,
    xhsPathname,
    xhsHttpsUrl,
    xhsCollectPaths,
    xhsSortKeys,
    xhsCdnCandidates,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
