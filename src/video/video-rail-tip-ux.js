/**
 * Shared tip UX helpers for bili / yt / openvid rails (classic IIFE).
 * Icons, selection remap, nearby multi-select, extra CSS fragments.
 */
(() => {
  const SVG = (body) =>
    `<svg class="tip-ico" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

  const ICONS = {
    view: SVG('<circle cx="8" cy="8" r="2.2"/><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8s-2.4 4.5-6.5 4.5S1.5 8 1.5 8z"/>'),
    select: SVG('<rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M5 8.2l2 2 4-4.2"/>'),
    tools: SVG('<path d="M10.2 3.2l2.6 2.6-6.4 6.4H3.8v-2.6l6.4-6.4z"/><path d="M8.8 4.6l2.6 2.6"/>'),
    pause: SVG('<rect x="4" y="3.5" width="2.6" height="9" rx=".6"/><rect x="9.4" y="3.5" width="2.6" height="9" rx=".6"/>'),
    play: SVG('<path d="M5 3.2v9.6l7.2-4.8L5 3.2z" fill="currentColor" stroke="none"/>'),
    copy: SVG('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V3.8A1.3 1.3 0 009.2 2.5H3.8A1.3 1.3 0 002.5 3.8v5.4A1.3 1.3 0 003.8 10.5H5.5"/>'),
    ask: SVG('<path d="M3.5 12.5l1.2-3.2A4.6 4.6 0 118 12.6c0 .9-.3 1.7-.7 2.4"/><circle cx="6.2" cy="7.2" r=".7" fill="currentColor" stroke="none"/><circle cx="8" cy="7.2" r=".7" fill="currentColor" stroke="none"/><circle cx="9.8" cy="7.2" r=".7" fill="currentColor" stroke="none"/>'),
    bookmark: SVG('<path d="M4.5 2.5h7a1 1 0 011 1v10l-4.5-2.6L3.5 13.5v-10a1 1 0 011-1z"/>'),
    delete: SVG('<path d="M3.5 5h9M6.2 5V3.8A1.3 1.3 0 017.5 2.5h1A1.3 1.3 0 019.8 3.8V5m-.6 0v7.2a1 1 0 01-1 1H7.8a1 1 0 01-1-1V5"/>'),
    template: SVG('<path d="M3.5 3.5h9v9h-9z"/><path d="M3.5 6.5h9M6.8 3.5v9"/>'),
    stamp: SVG('<circle cx="8" cy="8" r="5.2"/><path d="M8 5.2v3.2l2 1.4"/>'),
    nearby: SVG('<path d="M3 4.5h10M3 8h10M3 11.5h7"/>'),
    all: SVG('<path d="M3.2 4.2h9.6M3.2 8h9.6M3.2 11.8h9.6"/>'),
    clear: SVG('<path d="M4 4l8 8M12 4L4 12"/>'),
    seek: SVG('<path d="M4 3.5v9l7.5-4.5L4 3.5z"/><path d="M12.5 3.5v9"/>'),
    export: SVG('<path d="M8 3v7.5M5.2 7.2L8 10l2.8-2.8M3.5 12.5h9"/>'),
  };

  function icon(name) {
    return ICONS[name] || '';
  }

  function labelWithIcon(name, text) {
    return `${icon(name)}<span class="tip-menu-txt">${escapeHtml(String(text || ''))}</span>`;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** Parse mm:ss / hh:mm:ss / plain seconds into seconds. */
  function parseClockToSeconds(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, raw);
    const s = String(raw || '').trim();
    if (!s) return null;
    if (/^\d+(\.\d+)?$/.test(s)) return Math.max(0, Number(s));
    const m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d+))?$/);
    if (!m) return null;
    return (
      Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)
    );
  }

  /**
   * Normalize chapter markers to `{ title, time }` (seconds), sorted + deduped.
   * @param {unknown} raw
   */
  function normalizeChapters(raw) {
    const list = Array.isArray(raw) ? raw : [];
    /** @type {Array<{ title: string, time: number }>} */
    const out = [];
    const seen = new Set();
    for (const c of list) {
      if (c == null) continue;
      if (typeof c !== 'object') continue;
      const title = String(c.title || c.name || c.content || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      let time = parseClockToSeconds(c.time ?? c.from ?? c.start ?? c.startTime);
      if (time == null && Number.isFinite(Number(c.timeRangeStartMillis))) {
        time = Number(c.timeRangeStartMillis) / 1000;
      }
      if (time == null && Number.isFinite(Number(c.startTimeMillis))) {
        time = Number(c.startTimeMillis) / 1000;
      }
      if (time == null || !Number.isFinite(time) || time < 0) continue;
      const key = Math.round(time * 2) / 2;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ title: title || `§${out.length + 1}`, time });
    }
    out.sort((a, b) => a.time - b.time);
    return out;
  }

  /** Pull `0:00 Title` style chapters from a description / show notes blob. */
  function parseDescriptionChapters(desc) {
    const text = String(desc || '');
    if (!text) return [];
    const re = /(?:^|\n)\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s+([^\n]+)/g;
    /** @type {Array<{ title: string, time: number }>} */
    const out = [];
    let m;
    while ((m = re.exec(text))) {
      const time = parseClockToSeconds(m[1]);
      const title = String(m[2] || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      if (time == null || !title) continue;
      out.push({ title, time });
    }
    return normalizeChapters(out);
  }

  /**
   * YouTube playerResponse → chapters (markersMap + engagement panel).
   * @param {object|null|undefined} player
   */
  function chaptersFromYtPlayer(player) {
    if (!player || typeof player !== 'object') return [];
    /** @type {Array<{ title: string, time: number }>} */
    const bag = [];
    const titleOf = (node) => {
      if (!node || typeof node !== 'object') return '';
      if (typeof node.simpleText === 'string') return node.simpleText;
      if (Array.isArray(node.runs)) {
        return node.runs.map((r) => String(r?.text || '')).join('');
      }
      return String(node || '');
    };
    const push = (title, sec) => {
      const t = Number(sec);
      if (!Number.isFinite(t) || t < 0) return;
      bag.push({ title: String(title || '').trim(), time: t });
    };

    const ingestChapterNode = (raw) => {
      const r =
        raw?.chapterRenderer ||
        raw?.macroMarkersListItemRenderer ||
        raw?.markerRenderer ||
        raw;
      if (!r || typeof r !== 'object') return;
      const title = titleOf(r.title);
      if (Number.isFinite(Number(r.timeRangeStartMillis))) {
        push(title, Number(r.timeRangeStartMillis) / 1000);
        return;
      }
      if (Number.isFinite(Number(r.startTimeMillis))) {
        push(title, Number(r.startTimeMillis) / 1000);
        return;
      }
      const sec = r?.onTap?.watchEndpoint?.startTimeSeconds;
      if (Number.isFinite(Number(sec))) push(title, Number(sec));
    };

    try {
      const bar =
        player.playerOverlays?.playerOverlayRenderer?.decoratedPlayerBarRenderer
          ?.decoratedPlayerBarRenderer?.playerBar?.multiMarkersPlayerBarRenderer;
      const markersMap = bar?.markersMap;
      if (Array.isArray(markersMap)) {
        for (const entry of markersMap) {
          const value = entry?.value || entry;
          const chapters = value?.chapters;
          if (Array.isArray(chapters)) chapters.forEach(ingestChapterNode);
          const markers = value?.markers;
          if (Array.isArray(markers)) markers.forEach(ingestChapterNode);
        }
      }
    } catch {
      /* ignore */
    }

    try {
      const panels = Array.isArray(player.engagementPanels)
        ? player.engagementPanels
        : [];
      for (const p of panels) {
        const contents =
          p?.engagementPanelSectionListRenderer?.content?.macroMarkersListRenderer
            ?.contents;
        if (!Array.isArray(contents)) continue;
        contents.forEach(ingestChapterNode);
      }
    } catch {
      /* ignore */
    }

    const fromMarkers = normalizeChapters(bag);
    if (fromMarkers.length >= 2) return fromMarkers;
    const desc = String(player.videoDetails?.shortDescription || '');
    return parseDescriptionChapters(desc);
  }

  /** Live page fallback for YouTube chapter markers. */
  function readYtChaptersFromPage() {
    try {
      let player = null;
      const el = document.querySelector('#movie_player, .html5-video-player');
      if (el && typeof /** @type {any} */ (el).getPlayerResponse === 'function') {
        player = /** @type {any} */ (el).getPlayerResponse();
      }
      if (!player && globalThis.ytInitialPlayerResponse) {
        player = globalThis.ytInitialPlayerResponse;
      }
      return chaptersFromYtPlayer(player);
    } catch {
      return [];
    }
  }

  /** Nearest cue index for a timestamp. */
  function indexForTimeIn(segments, t) {
    const segs = Array.isArray(segments) ? segments : [];
    if (!segs.length) return -1;
    const want = Number(t);
    if (!Number.isFinite(want)) return 0;
    let idx = 0;
    for (let i = 0; i < segs.length; i += 1) {
      const from = Number(segs[i]?.from) || 0;
      const end =
        Number(segs[i]?.to) > from
          ? Number(segs[i].to)
          : Number(segs[i + 1]?.from) || from + 3;
      if (want >= from && want < end) return i;
      if (want >= from) idx = i;
    }
    return idx;
  }

  function evenlyPick(count, lo, hi) {
    if (hi < lo) return [];
    const span = hi - lo + 1;
    const want = Math.max(0, Math.floor(Number(count) || 0));
    if (!want) return [];
    if (want >= span) {
      const all = [];
      for (let i = lo; i <= hi; i += 1) all.push(i);
      return all;
    }
    if (want === 1) return [lo];
    const out = [];
    for (let k = 0; k < want; k += 1) {
      out.push(lo + Math.round((k * (span - 1)) / (want - 1)));
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }

  /**
   * Map each chapter to the nearest cue index (deduped, ascending).
   * @param {Array<{ from?: number }>} segments
   * @param {unknown} chapters
   * @returns {Array<{ index: number, title: string, time: number }>}
   */
  function chapterCueAnchors(segments, chapters) {
    const segs = Array.isArray(segments) ? segments : [];
    const ch = normalizeChapters(chapters);
    if (!segs.length || ch.length < 1) return [];
    /** @type {Array<{ index: number, title: string, time: number }>} */
    const out = [];
    for (const c of ch) {
      const idx = indexForTimeIn(segs, c.time);
      if (idx < 0) continue;
      if (out.length && out[out.length - 1].index === idx) {
        // Prefer the later title when two chapters snap to the same cue.
        out[out.length - 1] = { index: idx, title: c.title, time: c.time };
        continue;
      }
      out.push({ index: idx, title: c.title, time: c.time });
    }
    return out;
  }

  /**
   * Interleave chapter headers into a cue-index list for the tip catalog.
   * @param {number[]} indices
   * @param {Array<{ from?: number }>} segments
   * @param {unknown} chapters
   * @returns {Array<{ type: 'chapter', title: string, time: number, index: number } | { type: 'cue', index: number }>}
   */
  function catalogEntriesWithChapters(indices, segments, chapters) {
    const idxs = Array.isArray(indices) ? indices : [];
    const anchors = chapterCueAnchors(segments, chapters);
    if (!anchors.length) {
      return idxs.map((index) => ({ type: /** @type {'cue'} */ ('cue'), index }));
    }
    const byIndex = new Map(anchors.map((a) => [a.index, a]));
    /** @type {Array<{ type: 'chapter', title: string, time: number, index: number } | { type: 'cue', index: number }>} */
    const out = [];
    for (const index of idxs) {
      const a = byIndex.get(index);
      if (a) {
        out.push({
          type: 'chapter',
          title: a.title,
          time: a.time,
          index: a.index,
        });
      }
      out.push({ type: 'cue', index });
    }
    return out;
  }

  /**
   * Bilibili page fallback: 播放器章节菜单 / __INITIAL_STATE__ / 简介时间戳.
   * Native UP「分段章节」正式数据在 player `view_points`；这里只作缺口补齐.
   */
  function readBiliChaptersFromPage() {
    /** @type {Array<{ title: string, time: number }>} */
    const bag = [];
    const push = (title, time) => {
      const t = Number(time);
      const name = String(title || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 120);
      if (!name || !Number.isFinite(t) || t < 0) return;
      bag.push({ title: name, time: t });
    };

    try {
      const nodes = document.querySelectorAll(
        [
          '.bpx-player-ctrl-viewpoint-menu li',
          '.bpx-player-ctrl-viewpoint-menu-item',
          '.bpx-player-ctrl-viewpoint-menu .bpx-player-ctrl-viewpoint-item',
          '.bpx-player-viewpoint-panel .bpx-player-viewpoint-item',
          '.bpx-player-viewpoint [class*="item"]',
        ].join(','),
      );
      nodes.forEach((el) => {
        if (!(el instanceof HTMLElement)) return;
        const text = String(el.textContent || '').replace(/\s+/g, ' ').trim();
        // Menu rows are usually "00:12 标题" or "标题 00:12".
        let m = text.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2})\s+(.+)$/);
        if (m) {
          push(m[2], parseClockToSeconds(m[1]));
          return;
        }
        m = text.match(/^(.+?)\s+((?:\d{1,2}:)?\d{1,2}:\d{2})$/);
        if (m) {
          push(m[1], parseClockToSeconds(m[2]));
          return;
        }
        const fromAttr =
          el.getAttribute('data-from') ||
          el.dataset?.from ||
          el.getAttribute('data-time') ||
          el.getAttribute('data-start');
        const titleEl =
          el.querySelector?.(
            '[class*="title"], [class*="content"], [class*="name"], .title',
          ) || null;
        const title = String(titleEl?.textContent || text || '').trim();
        if (fromAttr != null) push(title, fromAttr);
      });
    } catch {
      /* ignore */
    }

    let fromDom = normalizeChapters(bag);
    if (fromDom.length >= 2) return fromDom;

    try {
      const st = /** @type {any} */ (globalThis).__INITIAL_STATE__;
      const desc = String(
        st?.videoData?.desc || st?.videoData?.desc_v2?.[0]?.raw_text || '',
      );
      const fromDesc = parseDescriptionChapters(desc);
      if (fromDesc.length >= 2) return fromDesc;
      const vp = st?.player?.view_points || st?.view_points;
      fromDom = normalizeChapters(
        (Array.isArray(vp) ? vp : []).map((v) => ({
          title: v?.content || v?.title,
          time: v?.from ?? v?.time,
        })),
      );
      if (fromDom.length >= 2) return fromDom;
    } catch {
      /* ignore */
    }

    try {
      const meta = document.querySelector(
        'meta[name="description"], meta[property="og:description"]',
      );
      const fromMeta = parseDescriptionChapters(meta?.getAttribute('content') || '');
      if (fromMeta.length >= 2) return fromMeta;
    } catch {
      /* ignore */
    }
    return normalizeChapters(bag);
  }

  /** Read aid/cid/bvid from the live Bilibili page. */
  function readBiliPageIds() {
    try {
      const st = /** @type {any} */ (globalThis).__INITIAL_STATE__;
      const bvid =
        String(st?.bvid || st?.videoData?.bvid || '').trim() ||
        (location.pathname.match(/\/video\/(BV[\w]+)/i) || [])[1] ||
        '';
      const cid = Number(
        st?.cid ||
          st?.videoData?.cid ||
          st?.player?.cid ||
          st?.videoData?.pages?.[0]?.cid ||
          0,
      );
      const aid = Number(st?.aid || st?.videoData?.aid || 0);
      const page = Number(
        new URLSearchParams(location.search).get('p') || st?.p || 1,
      );
      if (page > 1 && Array.isArray(st?.videoData?.pages)) {
        const part = st.videoData.pages[page - 1];
        if (part?.cid) {
          return {
            bvid,
            cid: Number(part.cid) || cid,
            aid,
            page,
          };
        }
      }
      return { bvid, cid, aid, page: page || 1 };
    } catch {
      return { bvid: '', cid: 0, aid: 0, page: 1 };
    }
  }

  /**
   * Page-origin fetch of UP「分段章节」(view_points) — uses the tab's cookies.
   * Call from bili-rail when background chapters came back empty.
   */
  async function fetchBiliViewPointsFromPage() {
    const ids = readBiliPageIds();
    if (!ids.bvid || !ids.cid) return [];
    const qs = new URLSearchParams({
      bvid: ids.bvid,
      cid: String(ids.cid),
    });
    if (ids.aid) qs.set('aid', String(ids.aid));
    const urls = [
      `https://api.bilibili.com/x/player/v2?${qs}`,
      `https://api.bilibili.com/x/player/wbi/v2?${qs}`,
    ];
    for (const url of urls) {
      try {
        const res = await fetch(url, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) continue;
        const json = await res.json();
        if (typeof json?.code === 'number' && json.code !== 0) continue;
        const vp = json?.data?.view_points;
        const ch = normalizeChapters(
          (Array.isArray(vp) ? vp : []).map((v) => ({
            title: v?.content || v?.title,
            time: v?.from ?? v?.time,
          })),
        );
        if (ch.length >= 2) return ch;
      } catch {
        /* next */
      }
    }
    return readBiliChaptersFromPage();
  }

  /**
   * Plan which cue indices become virtual side-rail nodes.
   * Chaptered videos: keep every chapter start, fill remaining budget
   * proportionally inside each chapter so the rail mirrors the chapter map.
   * No chapters: even subsample across the full cue list (not first-N).
   * @param {Array<{ from?: number }>} segments
   * @param {unknown} chapters
   * @param {number} [maxDots]
   * @returns {Array<{ index: number, from: number, isChapter: boolean, title: string }>}
   */
  function planRailNodes(segments, chapters, maxDots = 320) {
    const segs = Array.isArray(segments) ? segments : [];
    const n = segs.length;
    if (!n) return [];
    const cap = Math.max(1, Math.min(Number(maxDots) || 320, n));

    const asNodes = (idxs, chapterMeta) =>
      idxs.map((index) => {
        const meta = chapterMeta && chapterMeta.get(index);
        return {
          index,
          from: Number(segs[index]?.from) || 0,
          isChapter: !!(meta && meta.isChapter),
          title: (meta && meta.title) || '',
        };
      });

    const ch = normalizeChapters(chapters);
    if (ch.length < 2) {
      return asNodes(evenlyPick(cap, 0, n - 1), null);
    }

    /** @type {Array<{ index: number, title: string, time: number }>} */
    const starts = [];
    for (const c of ch) {
      const idx = indexForTimeIn(segs, c.time);
      if (idx < 0) continue;
      if (starts.length && starts[starts.length - 1].index === idx) continue;
      starts.push({ index: idx, title: c.title, time: c.time });
    }
    if (starts.length && starts[0].index > 0) {
      starts.unshift({ index: 0, title: starts[0].title || '', time: 0 });
    }
    if (starts.length < 2) {
      return asNodes(evenlyPick(cap, 0, n - 1), null);
    }

    const ranges = starts.map((c, i) => {
      const start = c.index;
      const end =
        i + 1 < starts.length ? Math.max(start, starts[i + 1].index - 1) : n - 1;
      return {
        start,
        end,
        title: c.title,
        length: Math.max(1, end - start + 1),
      };
    });

    const reserved = ranges.length;
    let remain = Math.max(0, cap - reserved);
    const extra = new Array(ranges.length).fill(0);
    if (remain > 0) {
      const totalLen = ranges.reduce((s, r) => s + r.length, 0) || 1;
      const parts = ranges.map((r, i) => {
        const share = (remain * r.length) / totalLen;
        const base = Math.floor(share);
        return { i, base, frac: share - base };
      });
      let used = 0;
      for (const p of parts) {
        extra[p.i] = p.base;
        used += p.base;
      }
      parts.sort((a, b) => b.frac - a.frac);
      for (let k = 0, left = remain - used; k < parts.length && left > 0; k += 1, left -= 1) {
        extra[parts[k].i] += 1;
      }
    }

    /** @type {Map<number, { isChapter: boolean, title: string }>} */
    const meta = new Map();
    for (let ri = 0; ri < ranges.length; ri += 1) {
      const r = ranges[ri];
      meta.set(r.start, { isChapter: true, title: r.title });
      const fill = evenlyPick(1 + extra[ri], r.start, r.end);
      for (const idx of fill) {
        if (!meta.has(idx)) meta.set(idx, { isChapter: false, title: '' });
      }
    }

    let nodes = [...meta.keys()]
      .sort((a, b) => a - b)
      .map((index) => {
        const m = meta.get(index);
        return {
          index,
          from: Number(segs[index]?.from) || 0,
          isChapter: !!(m && m.isChapter),
          title: (m && m.title) || '',
        };
      });

    if (nodes.length > cap) {
      const must = nodes.filter((x) => x.isChapter);
      const soft = nodes.filter((x) => !x.isChapter);
      const keepSoft = evenlyPick(
        Math.max(0, cap - must.length),
        0,
        Math.max(0, soft.length - 1),
      ).map((i) => soft[i]);
      nodes = [...must, ...keepSoft].sort((a, b) => a.index - b.index);
    }
    return nodes;
  }

  /**
   * Remap selected indices after a segment list refresh (same page).
   * Match by rounded start time so push/reload does not wipe multi-select.
   * @param {Array<{ from?: number }>} oldSegs
   * @param {Array<{ from?: number }>} newSegs
   * @param {Set<number>|Iterable<number>} oldSelected
   */
  function remapSelectedByTime(oldSegs, newSegs, oldSelected) {
    const prev = oldSelected instanceof Set ? oldSelected : new Set(oldSelected || []);
    if (!prev.size || !Array.isArray(newSegs) || !newSegs.length) return new Set();
    const want = new Set();
    for (const i of prev) {
      const s = Array.isArray(oldSegs) ? oldSegs[i] : null;
      const from = Number(s && s.from);
      if (!Number.isFinite(from)) continue;
      want.add(Math.round(from * 20) / 20);
    }
    if (!want.size) return new Set();
    const next = new Set();
    newSegs.forEach((s, i) => {
      const from = Number(s && s.from);
      if (!Number.isFinite(from)) return;
      if (want.has(Math.round(from * 20) / 20)) next.add(i);
    });
    return next;
  }

  /**
   * Quick multi-select: window around the current cue.
   * @param {number} center
   * @param {number} length
   * @param {number} [radius]
   */
  function selectAround(center, length, radius = 3) {
    const n = Math.max(0, Number(length) || 0);
    if (!n) return [];
    const c = Number.isFinite(center) && center >= 0 ? Math.floor(center) : 0;
    const r = Math.max(1, Math.min(12, Number(radius) || 3));
    const lo = Math.max(0, c - r);
    const hi = Math.min(n - 1, c + r);
    const out = [];
    for (let i = lo; i <= hi; i += 1) out.push(i);
    return out;
  }

  /** True when Han characters dominate Latin letters (Chinese / mixed-CN cues). */
  function isChineseDominant(text) {
    const s = String(text || '').trim();
    if (!s) return false;
    const cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
    if (cjk < 2) return false;
    const letters = (s.match(/[A-Za-z]/g) || []).length;
    return cjk >= letters;
  }

  /**
   * Indices of rows currently visible inside a scrollport (top → bottom).
   * Used by「快速多选」to fill the on-screen catalog page.
   * @param {Element|null|undefined} scrollEl
   * @param {string} [rowSelector]
   */
  function selectVisibleInScroll(scrollEl, rowSelector = '[data-i]') {
    if (!scrollEl || typeof scrollEl.getBoundingClientRect !== 'function') return [];
    const crect = scrollEl.getBoundingClientRect();
    if (crect.height < 4) return [];
    /** @type {number[]} */
    const out = [];
    const seen = new Set();
    const rows = scrollEl.querySelectorAll(rowSelector);
    for (const row of rows) {
      const r = row.getBoundingClientRect();
      // Fully above / below the scrollport — skip; partial overlap counts.
      if (r.bottom <= crect.top + 1 || r.top >= crect.bottom - 1) continue;
      const i = Number(/** @type {HTMLElement} */ (row).dataset?.i);
      if (!Number.isFinite(i) || i < 0 || seen.has(i)) continue;
      seen.add(i);
      out.push(i);
    }
    out.sort((a, b) => a - b);
    return out;
  }

  /** Append ?t= / &t= for favorites deep-link seek. */
  function urlWithTime(href, seconds) {
    const t = Math.max(0, Math.floor(Number(seconds) || 0));
    try {
      const u = new URL(String(href || location.href || ''));
      u.searchParams.set('t', String(t));
      return u.toString();
    } catch {
      const base = String(href || '');
      const join = base.includes('?') ? '&' : '?';
      return `${base}${join}t=${t}`;
    }
  }

  /**
   * Keep Backspace/Delete/Enter inside tip inputs from bubbling to the host page
   * (some sites / Chromium history treat unbound Backspace as "back").
   * @param {HTMLElement|null|undefined} el
   */
  function guardEditableHistoryKeys(el) {
    if (!el || el.dataset.lookonNavGuard === '1') return;
    el.dataset.lookonNavGuard = '1';
    el.addEventListener(
      'keydown',
      (e) => {
        if (
          e.key === 'Backspace' ||
          e.key === 'Delete' ||
          e.key === 'Enter' ||
          e.key === 'Escape' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown'
        ) {
          e.stopPropagation();
        }
        if (e.key === 'Backspace') {
          try {
            e.stopImmediatePropagation();
          } catch {
            /* ignore */
          }
        }
      },
      true,
    );
  }

  /**
   * Nudge a fixed/absolute floating tip fully inside the (possibly shrunk) viewport —
   * e.g. after Chrome side panel opens for ask and steals right-side width.
   * @param {HTMLElement|null|undefined} el
   * @param {number} [pad]
   */
  function ensureFloatingInViewport(el, pad = 8) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const edge = Math.max(4, Number(pad) || 8);
    let left = rect.left;
    let top = rect.top;
    let moved = false;
    if (rect.right > vw - edge) {
      left = Math.max(edge, vw - rect.width - edge);
      moved = true;
    }
    if (left < edge) {
      left = edge;
      moved = true;
    }
    if (rect.bottom > vh - edge) {
      top = Math.max(edge, vh - rect.height - edge);
      moved = true;
    }
    if (top < edge) {
      top = edge;
      moved = true;
    }
    if (!moved) return false;
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
    el.style.right = 'auto';
    el.style.transform = 'none';
    return true;
  }

  function extraCss() {
    return `
        .tip-ico { flex: none; width: 14px; height: 14px; opacity: .88; }
        .tip-menu-txt { white-space: nowrap; }
        .tip-menu > summary {
          gap: 6px !important;
          border: 1px solid #e2e8f0 !important;
          background: #fff !important;
          color: #475569 !important;
          border-radius: 8px !important;
          min-height: 28px !important;
          padding: 3px 10px !important;
        }
        .tip-menu > summary .tip-ico { opacity: .75; }
        .tip-menu[open] > summary .tip-ico { opacity: 1; }
        .tip-menu > summary:hover,
        .tip-menu[open] > summary {
          background: #f1f5f9 !important; color: #0f172a !important; border-color: #cbd5e1 !important;
        }
        /* Primary tools trigger — Soft Green (ui 3) */
        .tip-menu.is-tools > summary,
        .tip-menu[data-menu="tools"] > summary {
          background: #ecfdf5 !important;
          border-color: #a7f3d0 !important;
          color: #047857 !important;
          font-weight: 650 !important;
        }
        .tip-menu.is-tools > summary:hover,
        .tip-menu.is-tools[open] > summary,
        .tip-menu[data-menu="tools"] > summary:hover,
        .tip-menu[data-menu="tools"][open] > summary {
          background: #d1fae5 !important;
          border-color: #6ee7b7 !important;
          color: #047857 !important;
        }
        .tip-menu-panel {
          transform-origin: top left;
          animation: lookon-tip-menu-in .14s ease-out;
          padding: 6px !important;
          border-radius: 12px !important;
          border: 1px solid #e2e8f0 !important;
          box-shadow: 0 10px 25px -5px rgba(0,0,0,.08), 0 8px 10px -6px rgba(0,0,0,.04) !important;
        }
        @keyframes lookon-tip-menu-in {
          from { opacity: 0; transform: translateY(-4px) scale(.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .tip-menu-panel button {
          display: inline-flex !important; align-items: center; gap: 8px;
          padding-left: 10px !important;
          border-radius: 8px !important;
        }
        .tip-menu-panel button.is-checked::before { display: none; }
        .tip-menu-panel button.is-checked {
          background: #ecfdf5 !important;
          border: 1px solid #a7f3d0 !important;
          color: #047857 !important;
          font-weight: 700;
        }
        .tip-menu-panel button.is-checked .tip-ico { color: #047857; }
        .tip-follow-btns {
          display: inline-flex; align-items: center; gap: 4px; margin-left: auto;
        }
        .tip-follow-btns button {
          min-height: 28px; padding: 3px 10px; border-radius: 8px; cursor: pointer;
          border: 1px solid #e2e8f0; background: #fff; color: #475569;
          font: 650 11px/1.2 system-ui, sans-serif;
          display: inline-flex; align-items: center; gap: 5px;
        }
        .tip-follow-btns button:hover { background: #f1f5f9; color: #0f172a; border-color: #cbd5e1; }
        .tip-follow-btns button.is-on {
          background: #ecfdf5; border-color: #a7f3d0; color: #065f46;
        }
        .tip-follow-btns button:disabled { opacity: .45; cursor: default; }
        .tip-detail-acts { display: none !important; }
        .tip-desk-list {
          margin: 0; padding: 0; list-style: none;
          display: flex; flex-direction: column; gap: 8px;
          flex: 1; min-height: 0; overflow: auto;
        }
        .tip-desk-item {
          margin: 0; padding: 8px 10px; border-radius: 10px;
          background: #fff; border: 1px solid #e2e8f0;
          box-shadow: none;
          cursor: pointer; user-select: none;
          transition: background .14s ease, box-shadow .14s ease, border-color .14s ease;
        }
        .tip-desk-item:hover {
          background: #f8fafc; border-color: #cbd5e1;
        }
        .tip-desk-item.is-sel {
          background: rgba(236,253,245,.85);
          border-color: rgba(167,243,208,.9);
          box-shadow: inset 0 0 0 1px rgba(167,243,208,.55);
        }
        .tip-desk-item.is-live {
          background: transparent; border-style: dashed; opacity: .88;
          position: sticky; top: 0; z-index: 1;
          backdrop-filter: blur(6px);
          background: rgba(248,250,252,.92);
        }
        .tip-desk-item.is-live.is-sel {
          opacity: 1;
          border-style: solid;
          background: rgba(236,253,245,.85);
        }
        .tip-tpl-sep {
          height: 1px; margin: 4px 6px; background: #f1f5f9;
        }
        .tip-tpl button.is-manage {
          font-weight: 700; color: #065f46;
        }
        .tip-desk-item-t {
          display: block; font: 700 11px/1.2 system-ui, sans-serif;
          color: #065f46; font-variant-numeric: tabular-nums; margin-bottom: 3px;
        }
        .tip-desk-item-q {
          margin: 0; font: 650 12.5px/1.4 system-ui, sans-serif; color: #243b2c;
          white-space: pre-wrap; word-break: break-word;
        }
        .tip-desk-item-note {
          margin: 4px 0 0; font: 400 11.5px/1.35 system-ui, sans-serif; color: #5f7464;
          white-space: pre-wrap; word-break: break-word;
        }
        .tip-desk-empty {
          margin: 0; font: 400 12.5px/1.45 system-ui, sans-serif; color: #6f8576;
        }
        .tip-ctx {
          position: fixed; z-index: 30; min-width: 168px; padding: 5px;
          border-radius: 10px; background: #fff; border: 1px solid #e5e7eb;
          box-shadow: 0 10px 25px -5px rgba(0,0,0,.06), 0 8px 10px -6px rgba(0,0,0,.03);
          display: flex; flex-direction: column; gap: 1px;
          animation: lookon-tip-menu-in .12s ease-out;
        }
        .tip-ctx button {
          display: inline-flex; align-items: center; gap: 8px;
          width: 100%; min-height: 30px; padding: 5px 10px; border: 0;
          border-radius: 7px; background: transparent; color: #0f172a;
          font: 600 12px/1.25 system-ui, sans-serif; text-align: left; cursor: pointer;
        }
        .tip-ctx button:hover { background: #f1f5f9; }
        .tip-ctx-sep { height: 1px; margin: 4px 6px; background: #f1f5f9; }
        .tip-note-pop {
          position: absolute; inset: 0; z-index: 22;
          display: grid; place-items: center;
          background: rgba(15,23,42,.28); padding: 16px;
        }
        .tip-note-card {
          width: min(360px, 94%);
          background: #fff; border-radius: 14px; border: 1px solid #e5e7eb;
          box-shadow: 0 16px 36px rgba(15,23,42,.14); padding: 14px 14px 12px;
          display: flex; flex-direction: column; gap: 10px;
        }
        .tip-note-card h3 {
          margin: 0; font: 750 14px/1.3 system-ui, sans-serif; color: #0f172a;
        }
        .tip-note-card .tip-note-cue {
          margin: 0; padding: 8px 10px; border-radius: 10px; background: #f8fafc;
          border: 1px solid #e2e8f0;
        }
        .tip-note-card .tip-note-cue-t {
          display: block; font: 700 11px/1.2 system-ui, sans-serif; color: #065f46;
          margin-bottom: 3px; font-variant-numeric: tabular-nums;
        }
        .tip-note-card .tip-note-cue-q {
          margin: 0; font: 650 12.5px/1.4 system-ui, sans-serif; color: #334155;
          white-space: pre-wrap; word-break: break-word; max-height: 12vh; overflow: auto;
        }
        .tip-note-card label {
          display: flex; flex-direction: column; gap: 5px;
          font: 650 11px/1.2 system-ui, sans-serif; color: #64748b;
        }
        .tip-note-card textarea {
          width: 100%; min-height: 64px; resize: vertical; box-sizing: border-box;
          border-radius: 10px; border: 1px solid #e2e8f0; padding: 8px 10px;
          font: 12.5px/1.4 system-ui, sans-serif; color: #0f172a; background: #fff;
        }
        .tip-note-card textarea:focus { outline: none; border-color: #6ee7b7; }
        .tip-note-acts {
          display: flex; justify-content: flex-end; gap: 8px; padding-top: 2px;
        }
        .tip-note-acts button {
          min-height: 32px; padding: 4px 14px; border-radius: 10px; cursor: pointer;
          border: 1px solid #e2e8f0; background: #fff; color: #475569;
          font: 650 12px system-ui, sans-serif;
        }
        .tip-note-acts button.primary {
          border-color: #a7f3d0; background: #ecfdf5; color: #065f46;
        }
        .tip-note-acts button.primary:hover { background: #d1fae5; border-color: #6ee7b7; }
        .tip-row.is-desk-hit {
          background: rgba(236,253,245,.8) !important;
          box-shadow: inset 0 0 0 1px rgba(167,243,208,.85) !important;
        }
        .tip-search-row button.tip-search-go {
          background: #ecfdf5 !important; border-color: #a7f3d0 !important; color: #065f46 !important;
          font-weight: 700 !important; padding: 2px 12px !important;
        }
        .tip-search-row button.tip-search-go:hover { background: #d1fae5 !important; border-color: #6ee7b7 !important; }
        .tip-search-row button.tip-search-clear {
          min-width: 30px; padding: 2px 0 !important; color: #64748b !important;
          border-color: transparent !important; background: transparent !important;
        }
        .tip-search-row button.tip-search-clear:hover {
          color: #0f172a !important; background: #f1f5f9 !important;
        }
        .tip-search-row button.tip-search-clear[hidden] { display: none !important; }
        .tip-desk-item { cursor: pointer; }
        .tip-desk-item.is-sel {
          background: rgba(236,253,245,.85) !important;
          border-color: rgba(167,243,208,.9) !important;
          box-shadow: inset 0 0 0 1px rgba(167,243,208,.55) !important;
        }
        .tip-desk-item {
          position: relative;
          padding-right: 28px !important;
        }
        .tip-desk-item-del {
          appearance: none; border: 0; background: transparent; cursor: pointer;
          position: absolute; top: 6px; right: 6px;
          width: 22px; height: 22px; border-radius: 7px;
          display: grid; place-items: center;
          color: #d94848; font: 700 14px/1 system-ui, sans-serif;
          opacity: 0; transition: opacity .12s ease, background .12s ease;
        }
        .tip-desk-item:hover .tip-desk-item-del,
        .tip-desk-item.is-sel .tip-desk-item-del { opacity: .88; }
        .tip-desk-item-del:hover { background: rgba(217,72,72,.12); opacity: 1; }
        /* Chapter landmarks: longer cylinder, same green ramp, no text badge */
        .rail-dot.is-chapter {
          position: relative;
          z-index: 2;
          margin: 5px 0;
        }
        .rail-dot.is-chapter i {
          width: 22px; height: 5px;
          border-radius: 999px;
          background: rgba(74,222,128,.38);
          box-shadow: none;
        }
        .rail:hover .rail-dot.is-chapter i {
          background: rgba(74,222,128,.48);
        }
        .rail-dot.is-chapter.is-near2 i {
          width: 24px; height: 5px;
          background: rgba(74,222,128,.52);
        }
        .rail-dot.is-chapter.is-near i {
          width: 26px; height: 5px;
          background: rgba(74,222,128,.72);
        }
        .rail-dot.is-chapter:hover i,
        .rail-dot.is-chapter.is-peek i {
          width: 28px; height: 5px;
          background: #4ade80;
        }
        .rail-dot.is-chapter.is-on i {
          width: 32px; height: 6px;
          background: #16a34a;
        }
        .rail-dot.is-chapter.is-on:hover i,
        .rail-dot.is-chapter.is-on.is-peek i {
          width: 34px; height: 6px;
          background: #15803d;
        }
        :host(:not(.is-dark)) .rail-dot.is-chapter i {
          background: rgba(22,163,74,.28);
        }
        :host(:not(.is-dark)) .rail:hover .rail-dot.is-chapter i {
          background: rgba(22,163,74,.4);
        }
        :host(:not(.is-dark)) .rail-dot.is-chapter.is-near2 i {
          background: rgba(22,163,74,.48);
        }
        :host(:not(.is-dark)) .rail-dot.is-chapter.is-near i {
          background: rgba(22,163,74,.68);
        }
        :host(:not(.is-dark)) .rail-dot.is-chapter:hover i,
        :host(:not(.is-dark)) .rail-dot.is-chapter.is-peek i {
          background: #16a34a;
        }
        :host(:not(.is-dark)) .rail-dot.is-chapter.is-on i {
          background: #14532d;
        }
        :host(:not(.is-dark)) .rail-dot.is-chapter.is-on:hover i,
        :host(:not(.is-dark)) .rail-dot.is-chapter.is-on.is-peek i {
          background: #14532d;
        }
        .rail.is-mark-bar .rail-dot.is-chapter i {
          width: 4px; height: 22px;
          border-radius: 999px;
          background: rgba(74,222,128,.38);
        }
        .rail.is-mark-bar .rail-dot.is-chapter.is-near2 i {
          width: 4px; height: 25px;
          background: rgba(74,222,128,.52);
        }
        .rail.is-mark-bar .rail-dot.is-chapter.is-near i {
          width: 4px; height: 28px;
          background: rgba(74,222,128,.72);
        }
        .rail.is-mark-bar .rail-dot.is-chapter:hover i,
        .rail.is-mark-bar .rail-dot.is-chapter.is-peek i {
          width: 4px; height: 30px;
          background: #4ade80;
        }
        .rail.is-mark-bar .rail-dot.is-chapter.is-on i {
          width: 4px; height: 34px;
          background: #16a34a;
        }
        :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot.is-chapter i {
          background: rgba(22,163,74,.28);
        }
        :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot.is-chapter.is-near2 i {
          background: rgba(22,163,74,.48);
        }
        :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot.is-chapter.is-near i {
          background: rgba(22,163,74,.68);
        }
        :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot.is-chapter:hover i,
        :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot.is-chapter.is-peek i {
          background: #16a34a;
        }
        :host(:not(.is-dark)) .rail.is-mark-bar .rail-dot.is-chapter.is-on i {
          background: #14532d;
        }
        /* Native chapter headers inside the tip catalog — Soft Green */
        .tip-chapter {
          display: flex; align-items: center; gap: 10px;
          margin: 10px 6px 6px; padding: 10px 12px;
          border-radius: 10px;
          cursor: pointer;
          color: #065f46;
          background: rgba(236,253,245,.75);
          border: 1px solid rgba(167,243,208,.75);
          box-shadow: none;
          width: calc(100% - 12px);
          text-align: left;
          font: inherit;
        }
        .tip-chapter:hover {
          background: #ecfdf5;
          border-color: #a7f3d0;
        }
        .tip-chapter-t {
          flex: none;
          font: 750 12px/1.2 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          color: #059669; letter-spacing: .02em;
        }
        .tip-chapter-q {
          margin: 0; min-width: 0; flex: 1;
          font: 800 15px/1.35 system-ui, sans-serif;
          color: #0f172a;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .tip-chapter-mark {
          flex: none;
          font: 800 12px/1 system-ui, sans-serif;
          letter-spacing: .08em;
          color: #065f46;
          background: #ecfdf5;
          border: 1px solid #a7f3d0;
          padding: 4px 7px;
          border-radius: 6px;
        }
        /* Soft Green dark — desk / search / menus (shared by bili/yt/openvid) */
        :host(.is-appearance-dark) .tip-search-row input {
          background: #202024 !important; border-color: #2e2e33 !important; color: #f4f4f5 !important;
        }
        :host(.is-appearance-dark) .tip-search-row input:focus {
          border-color: rgba(52,211,153,.5) !important; background: #202024 !important;
        }
        :host(.is-appearance-dark) .tip-search-count,
        :host(.is-appearance-dark) .tip-search-meta { color: #a1a1aa; }
        :host(.is-appearance-dark) .tip-search-row button,
        :host(.is-appearance-dark) .tip-search-row button.tip-search-go {
          background: rgba(16,185,129,.14) !important;
          border-color: rgba(52,211,153,.35) !important;
          color: #6ee7b7 !important;
        }
        :host(.is-appearance-dark) .tip-search-row button:hover,
        :host(.is-appearance-dark) .tip-search-row button.tip-search-go:hover {
          background: rgba(16,185,129,.22) !important;
          border-color: rgba(52,211,153,.5) !important;
        }
        :host(.is-appearance-dark) .tip-search-row button.tip-search-clear {
          color: #a1a1aa !important; background: transparent !important; border-color: transparent !important;
        }
        :host(.is-appearance-dark) .tip-search-row button.tip-search-clear:hover {
          color: #f4f4f5 !important; background: #27272a !important;
        }
        :host(.is-appearance-dark) .tip-menu > summary {
          background: #202024 !important; border-color: #2e2e33 !important; color: #d4d4d8 !important;
        }
        :host(.is-appearance-dark) .tip-menu > summary:hover,
        :host(.is-appearance-dark) .tip-menu[open] > summary {
          background: #27272a !important; color: #f4f4f5 !important; border-color: #3f3f46 !important;
        }
        :host(.is-appearance-dark) .tip-menu.is-tools > summary,
        :host(.is-appearance-dark) .tip-menu[data-menu="tools"] > summary,
        :host(.is-appearance-dark) .tip-menu.is-tools > summary:hover,
        :host(.is-appearance-dark) .tip-menu.is-tools[open] > summary,
        :host(.is-appearance-dark) .tip-menu[data-menu="tools"] > summary:hover,
        :host(.is-appearance-dark) .tip-menu[data-menu="tools"][open] > summary {
          background: rgba(16,185,129,.14) !important;
          border-color: rgba(52,211,153,.35) !important;
          color: #6ee7b7 !important;
        }
        :host(.is-appearance-dark) .tip-menu-panel {
          background: #18181b !important; border-color: #27272a !important;
          box-shadow: 0 20px 25px -5px rgba(0,0,0,.45) !important;
        }
        :host(.is-appearance-dark) .tip-menu-panel button { color: #e4e4e7; border: 0 !important; }
        :host(.is-appearance-dark) .tip-menu-panel button:hover { background: #27272a !important; }
        :host(.is-appearance-dark) .tip-menu-panel button.is-checked {
          background: rgba(16,185,129,.14) !important;
          border: 1px solid rgba(52,211,153,.35) !important;
          color: #6ee7b7 !important;
        }
        :host(.is-appearance-dark) .tip-menu-panel button.is-checked .tip-ico { color: #6ee7b7; }
        :host(.is-appearance-dark) .tip-menu-sep { background: #27272a; }
        :host(.is-appearance-dark) .tip-menu-label { color: #71717a; }
        :host(.is-appearance-dark) .tip-follow-btns button {
          background: #202024; border-color: #2e2e33; color: #d4d4d8;
        }
        :host(.is-appearance-dark) .tip-follow-btns button:hover {
          background: #27272a; color: #fff; border-color: #3f3f46;
        }
        :host(.is-appearance-dark) .tip-follow-btns button.is-on {
          background: rgba(16,185,129,.14); border-color: rgba(52,211,153,.35); color: #6ee7b7;
        }
        :host(.is-appearance-dark) .tip-desk-item {
          background: #18181b; border-color: #27272a; color: #e4e4e7;
        }
        :host(.is-appearance-dark) .tip-desk-item:hover {
          background: #202024; border-color: #3f3f46;
        }
        :host(.is-appearance-dark) .tip-desk-item.is-sel {
          background: rgba(16,185,129,.14) !important;
          border-color: rgba(52,211,153,.35) !important;
          box-shadow: inset 0 0 0 1px rgba(52,211,153,.28) !important;
        }
        :host(.is-appearance-dark) .tip-desk-item.is-live {
          background: rgba(24,24,27,.92); border-color: #3f3f46;
        }
        :host(.is-appearance-dark) .tip-desk-item.is-live.is-sel {
          background: rgba(16,185,129,.14);
        }
        :host(.is-appearance-dark) .tip-desk-item-t { color: #6ee7b7; }
        :host(.is-appearance-dark) .tip-desk-item-q { color: #e4e4e7; }
        :host(.is-appearance-dark) .tip-desk-item-note { color: #a1a1aa; }
        :host(.is-appearance-dark) .tip-desk-empty { color: #71717a; }
        :host(.is-appearance-dark) .tip-ctx {
          background: #18181b; border-color: #27272a;
          box-shadow: 0 20px 25px -5px rgba(0,0,0,.45);
        }
        :host(.is-appearance-dark) .tip-ctx button { color: #e4e4e7; }
        :host(.is-appearance-dark) .tip-ctx button:hover { background: #27272a; }
        :host(.is-appearance-dark) .tip-ctx-sep,
        :host(.is-appearance-dark) .tip-tpl-sep { background: #27272a; }
        :host(.is-appearance-dark) .tip-note-pop { background: rgba(0,0,0,.55); }
        :host(.is-appearance-dark) .tip-note-card {
          background: #18181b; border-color: #27272a;
        }
        :host(.is-appearance-dark) .tip-note-card h3 { color: #f4f4f5; }
        :host(.is-appearance-dark) .tip-note-card .tip-note-cue {
          background: #202024; border-color: #2e2e33;
        }
        :host(.is-appearance-dark) .tip-note-card .tip-note-cue-t { color: #6ee7b7; }
        :host(.is-appearance-dark) .tip-note-card .tip-note-cue-q { color: #e4e4e7; }
        :host(.is-appearance-dark) .tip-note-card label { color: #a1a1aa; }
        :host(.is-appearance-dark) .tip-note-card textarea {
          background: #202024; border-color: #2e2e33; color: #f4f4f5;
        }
        :host(.is-appearance-dark) .tip-note-acts button {
          background: #202024; border-color: #2e2e33; color: #d4d4d8;
        }
        :host(.is-appearance-dark) .tip-note-acts button.primary {
          background: rgba(16,185,129,.14); border-color: rgba(52,211,153,.35); color: #6ee7b7;
        }
        :host(.is-appearance-dark) .tip-chapter {
          color: #6ee7b7;
          background: rgba(16,185,129,.12);
          border-color: rgba(52,211,153,.32);
        }
        :host(.is-appearance-dark) .tip-chapter:hover {
          background: rgba(16,185,129,.18);
          border-color: rgba(52,211,153,.45);
        }
        :host(.is-appearance-dark) .tip-chapter-t { color: #6ee7b7; }
        :host(.is-appearance-dark) .tip-chapter-q { color: #f4f4f5; }
        :host(.is-appearance-dark) .tip-chapter-mark {
          color: #6ee7b7; background: rgba(16,185,129,.14); border-color: rgba(52,211,153,.35);
        }
        :host(.is-appearance-dark) .tip-row.is-desk-hit {
          background: rgba(16,185,129,.14) !important;
          box-shadow: inset 0 0 0 1px rgba(52,211,153,.35) !important;
        }
        :host(.is-appearance-dark) .tip-side::-webkit-scrollbar-track,
        :host(.is-appearance-dark) .tip-desk-list::-webkit-scrollbar-track {
          background: #18181b;
        }
        :host(.is-appearance-dark) .tip-side::-webkit-scrollbar-thumb,
        :host(.is-appearance-dark) .tip-desk-list::-webkit-scrollbar-thumb {
          background: #3f3f46; border-radius: 8px;
        }
    `;
  }

  globalThis.LookonVideoRailTipUx = {
    ICONS,
    icon,
    labelWithIcon,
    escapeHtml,
    parseClockToSeconds,
    normalizeChapters,
    parseDescriptionChapters,
    chaptersFromYtPlayer,
    readYtChaptersFromPage,
    readBiliChaptersFromPage,
    readBiliPageIds,
    fetchBiliViewPointsFromPage,
    indexForTimeIn,
    chapterCueAnchors,
    catalogEntriesWithChapters,
    planRailNodes,
    remapSelectedByTime,
    selectAround,
    selectVisibleInScroll,
    isChineseDominant,
    urlWithTime,
    guardEditableHistoryKeys,
    ensureFloatingInViewport,
    extraCss,
  };
})();
