/**
 * Bilibili API fetch + transcript cache (service worker).
 */

import { encWbi, extractWbiKey, getMixinKey } from './bili-wbi.js';
import {
  normalizeSubtitleUrl,
  parseSubtitleJson,
  pickChineseTrack,
  pickSourceTrack,
  isZhBiliLan,
} from './bili-subtitle.js';
import {
  BILI_HOST_ORIGINS,
  categoryFolderTitle,
  buildBiliPackageMarkdown,
  parseBiliVideoUrl,
  isBiliVideoUrl,
} from './bili-core.js';
import { mergeZhByTime } from './video-transcript-core.js';

const TRANSCRIPT_CACHE_TTL_MS = 24 * 3600 * 1000;
const WBI_KEYS_TTL_MS = 12 * 3600 * 1000;
const WBI_KEYS_STORE = 'lookon_bili_wbi_keys';
/** v2: foreign original + Chinese contentZh when dual tracks exist. */
const TRANSCRIPT_PREFIX = 'lookon_bili_tx_v2:';

function buildBiliRequestOptions() {
  return {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    },
    referrer: 'https://www.bilibili.com/',
    referrerPolicy: 'strict-origin-when-cross-origin',
  };
}

async function fetchJson(url, { skipCodeCheck = false } = {}) {
  const response = await fetch(url, buildBiliRequestOptions());
  if (!response.ok) {
    throw Object.assign(new Error(`bili_http_${response.status}`), {
      code: 'bili_http',
      status: response.status,
    });
  }
  const data = await response.json();
  if (!skipCodeCheck && typeof data?.code === 'number' && data.code !== 0) {
    throw Object.assign(new Error(`bili_code_${data.code}`), {
      code: 'bili_api',
      biliCode: data.code,
      message: data.message || '',
    });
  }
  return data;
}

export async function hasBiliHostAccess() {
  try {
    return !!(await chrome.permissions.contains({ origins: BILI_HOST_ORIGINS }));
  } catch {
    return false;
  }
}

/** Call from extension page user gesture when possible; SW may also request after grant. */
export async function ensureBiliHosts({ alreadyGranted = false } = {}) {
  if (alreadyGranted || (await hasBiliHostAccess())) return { ok: true, granted: true };
  try {
    const granted = !!(await chrome.permissions.request({ origins: BILI_HOST_ORIGINS }));
    return { ok: granted, granted, code: granted ? undefined : 'bili_permission_denied' };
  } catch (e) {
    return {
      ok: false,
      granted: false,
      code: 'bili_permission_denied',
      error: String((e && e.message) || e || 'permission_denied'),
    };
  }
}

async function getMixinKeyCached(force = false) {
  const bag = await chrome.storage.local.get(WBI_KEYS_STORE);
  const cached = bag[WBI_KEYS_STORE];
  if (!force && cached?.mixinKey && Date.now() - (cached.fetchedAt || 0) < WBI_KEYS_TTL_MS) {
    return cached.mixinKey;
  }
  const nav = await fetchJson('https://api.bilibili.com/x/web-interface/nav', {
    skipCodeCheck: true,
  });
  const imgUrl = nav?.data?.wbi_img?.img_url;
  const subUrl = nav?.data?.wbi_img?.sub_url;
  if (!imgUrl || !subUrl) {
    throw Object.assign(new Error('wbi_keys_missing'), { code: 'wbi_keys_missing' });
  }
  const mixinKey = getMixinKey(extractWbiKey(imgUrl), extractWbiKey(subUrl));
  await chrome.storage.local.set({
    [WBI_KEYS_STORE]: { mixinKey, fetchedAt: Date.now() },
  });
  return mixinKey;
}

async function signedGet(path, params) {
  const attempt = async (forceRefresh) => {
    const mixinKey = await getMixinKeyCached(forceRefresh);
    const { w_rid, wts } = await encWbi(params, mixinKey);
    const qs = new URLSearchParams({ ...params, w_rid, wts });
    return fetchJson(`https://api.bilibili.com${path}?${qs.toString()}`);
  };
  try {
    return await attempt(false);
  } catch (error) {
    const message = String((error && error.message) || error || '');
    if (
      message.includes('-403') ||
      message.includes('-412') ||
      message.includes('bili_http_403') ||
      message.includes('bili_http_412') ||
      error?.status === 403 ||
      error?.status === 412
    ) {
      return attempt(true);
    }
    throw error;
  }
}

export async function fetchBiliVideoInfo(bvid, page = 1) {
  if (!bvid) throw Object.assign(new Error('missing_bvid'), { code: 'missing_bvid' });
  const params = { bvid };
  if (Number(page) > 1) params.p = String(Number(page));
  const view = await signedGet('/x/web-interface/wbi/view', params);
  const data = view.data || {};
  const pages = Array.isArray(data.pages)
    ? data.pages.map((p) => ({
        cid: p.cid,
        page: p.page,
        part: p.part,
      }))
    : [];
  const target = pages[Math.max(0, Number(page) - 1)] || pages[0];
  return {
    bvid,
    aid: data.aid,
    title: String(data.title || ''),
    desc: String(data.desc || ''),
    author: String(data.owner?.name || ''),
    authorMid: Number(data.owner?.mid) || 0,
    duration: Number(data.duration) || 0,
    cid: Number(target?.cid || data.cid) || 0,
    page: Number(page) || 1,
    partTitle: String(target?.part || ''),
    categoryId: Number(data.tid) || 0,
    categoryName: String(data.tname || '').trim() || '未分类',
    pages,
  };
}

function viewPointsCount(data) {
  return Array.isArray(data?.view_points) ? data.view_points.length : 0;
}

/**
 * Player payload — prefer signed WBI so UP「分段章节」view_points is present.
 * Unsigned /wbi/v2 sometimes returns code 0 with subtitles but empty chapters.
 */
async function fetchPlayerData(bvid, cid, aid = '') {
  const params = { bvid, cid: String(cid) };
  if (aid) params.aid = String(aid);
  const fallbackUrl =
    'https://api.bilibili.com/x/player/v2' +
    `?bvid=${encodeURIComponent(bvid)}` +
    `&cid=${encodeURIComponent(String(cid))}` +
    (aid ? `&aid=${encodeURIComponent(aid)}` : '');
  const unsignedWbi =
    'https://api.bilibili.com/x/player/wbi/v2' +
    `?aid=${encodeURIComponent(aid)}` +
    `&cid=${encodeURIComponent(String(cid))}` +
    `&bvid=${encodeURIComponent(bvid)}`;

  /** @type {object|null} */
  let best = null;
  try {
    best = (await signedGet('/x/player/wbi/v2', params)).data || null;
  } catch {
    /* try unsigned paths */
  }
  if (viewPointsCount(best) >= 2) return best;

  for (const url of [fallbackUrl, unsignedWbi]) {
    try {
      const data = (await fetchJson(url)).data || null;
      if (!data) continue;
      if (!best) best = data;
      else {
        best = {
          ...best,
          ...data,
          view_points:
            viewPointsCount(data) >= viewPointsCount(best)
              ? data.view_points
              : best.view_points,
          subtitle: data.subtitle || best.subtitle,
        };
      }
      if (viewPointsCount(best) >= 2) return best;
    } catch {
      /* next */
    }
  }
  return best;
}

async function fetchSubtitleTracks(bvid, cid, aid = '') {
  const playerData = await fetchPlayerData(bvid, cid, aid);
  return playerData?.subtitle?.subtitles || [];
}

/** Bilibili UP 主「分段章节」= player `view_points`. */
function chaptersFromViewPoints(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const title = String(v.content || v.title || v.name || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 120);
    const time = Number(v.from ?? v.time ?? v.start);
    if (!title || !Number.isFinite(time) || time < 0) continue;
    const key = Math.round(time * 2) / 2;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, time });
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

/** Fallback: `0:00 标题` style chapters from the video description. */
function chaptersFromDesc(desc) {
  const text = String(desc || '');
  if (!text) return [];
  const re = /(?:^|\n)\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s+([^\n]+)/g;
  const bag = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(text))) {
    const parts = String(m[1] || '').split(':').map(Number);
    let time = 0;
    if (parts.length === 3) time = parts[0] * 3600 + parts[1] * 60 + parts[2];
    else if (parts.length === 2) time = parts[0] * 60 + parts[1];
    else continue;
    const title = String(m[2] || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 120);
    if (!title || time < 0) continue;
    const key = Math.round(time * 2) / 2;
    if (seen.has(key)) continue;
    seen.add(key);
    bag.push({ title, time });
  }
  bag.sort((a, b) => a.time - b.time);
  return bag;
}

function resolveBiliNativeChapters(playerData, video) {
  const fromPoints = chaptersFromViewPoints(playerData?.view_points);
  if (fromPoints.length >= 2) return fromPoints;
  const desc = String(video?.desc || '');
  const fromDesc = chaptersFromDesc(desc);
  if (fromDesc.length >= 2) return fromDesc;
  return fromPoints.length ? fromPoints : fromDesc;
}

function transcriptKey(bvid, cid, lan = '') {
  return `${TRANSCRIPT_PREFIX}${bvid}:${cid}:${String(lan || '')}`;
}

export async function fetchBiliTranscript({ bvid, cid, aid, page = 1, force = false } = {}) {
  if (!bvid) throw Object.assign(new Error('missing_bvid'), { code: 'missing_bvid' });
  let video = null;
  if (!cid || !aid) {
    video = await fetchBiliVideoInfo(bvid, page);
    cid = cid || video.cid;
    aid = aid || video.aid;
  }
  if (!cid) throw Object.assign(new Error('missing_cid'), { code: 'missing_cid' });

  const playerData = await fetchPlayerData(bvid, cid, aid);
  const tracks = playerData?.subtitle?.subtitles || [];
  // Prefer live view_points; when cid/aid were pre-filled, video may be null — fetch desc then.
  if (!video) {
    try {
      video = await fetchBiliVideoInfo(bvid, page);
    } catch {
      /* keep null */
    }
  }
  const chapters = resolveBiliNativeChapters(playerData, video);
  if (!tracks.length) {
    return {
      ok: true,
      bvid,
      cid,
      aid,
      video,
      tracks: [],
      track: null,
      segments: [],
      chapters,
      empty: true,
      code: 'no_subtitle',
    };
  }

  const track = pickSourceTrack(tracks);
  const zhTrack = pickChineseTrack(tracks);
  const lan = String(track?.lan || '');
  const key = transcriptKey(bvid, cid, lan);
  if (!force) {
    const bag = await chrome.storage.local.get(key);
    const cached = bag[key];
    if (
      cached &&
      Array.isArray(cached.segments) &&
      cached.segments.length &&
      Date.now() - (cached.fetchedAt || 0) < TRANSCRIPT_CACHE_TTL_MS
    ) {
      // Prefer cached bilingual; skip stale single-lang when dual tracks exist.
      const hasBi = cached.segments.some((s) => String(s?.contentZh || '').trim());
      const dual = !!(zhTrack && track && zhTrack !== track && !isZhBiliLan(track.lan));
      if (hasBi || !dual) {
        return {
          ok: true,
          ...cached,
          chapters:
            Array.isArray(cached.chapters) && cached.chapters.length >= 2
              ? cached.chapters
              : chapters,
          video: video || cached.video || null,
          cached: true,
        };
      }
    }
  }

  if (!track?.subtitle_url) {
    return {
      ok: true,
      bvid,
      cid,
      aid,
      video,
      tracks,
      track: track || null,
      segments: [],
      chapters,
      empty: true,
      code: 'no_subtitle',
    };
  }

  const subtitleUrl = normalizeSubtitleUrl(track.subtitle_url);
  const json = await fetchJson(subtitleUrl, { skipCodeCheck: true });
  let segments = parseSubtitleJson(json);

  // Dual-track bilingual: foreign original + Chinese as contentZh.
  if (
    segments.length &&
    zhTrack?.subtitle_url &&
    zhTrack !== track &&
    !isZhBiliLan(track.lan)
  ) {
    try {
      const zhUrl = normalizeSubtitleUrl(zhTrack.subtitle_url);
      const zhJson = await fetchJson(zhUrl, { skipCodeCheck: true });
      const zhSegs = parseSubtitleJson(zhJson);
      if (zhSegs.length) segments = mergeZhByTime(segments, zhSegs);
    } catch {
      /* keep source-only */
    }
  }

  const record = {
    bvid,
    cid,
    aid,
    tracks,
    track,
    segments,
    chapters,
    lan,
    fetchedAt: Date.now(),
    video: video || null,
  };
  await chrome.storage.local.set({ [key]: record });
  return { ok: true, ...record, cached: false, empty: !segments.length };
}

/** Resolve tab bilibili video + transcript (active tab unless tabId/url given). */
export async function loadActiveBiliTranscript(opts = {}) {
  let tab = null;
  let url = '';
  if (opts.tabId != null) {
    try {
      tab = await chrome.tabs.get(opts.tabId);
    } catch {
      tab = null;
    }
    url = String((tab && tab.url) || opts.url || '');
  } else if (opts.url) {
    url = String(opts.url || '');
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = tabs[0] || null;
  } else {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = tabs[0];
    url = String((tab && tab.url) || '');
  }
  if (!isBiliVideoUrl(url)) {
    return { ok: false, code: 'not_bili_video', error: 'not_bili_video' };
  }
  const parsed = parseBiliVideoUrl(url);
  if (!parsed) return { ok: false, code: 'missing_bvid', error: 'missing_bvid' };

  const host = await ensureBiliHosts({ alreadyGranted: !!opts.alreadyGranted });
  if (!host.ok) return { ok: false, ...host, needsPermission: true };

  const video = await fetchBiliVideoInfo(parsed.bvid, parsed.page);
  const tx = await fetchBiliTranscript({
    bvid: parsed.bvid,
    cid: video.cid,
    aid: video.aid,
    page: parsed.page,
    force: !!opts.force,
  });
  return {
    ok: true,
    url,
    tabId: tab?.id ?? opts.tabId ?? null,
    video: tx.video || video,
    ...tx,
    folderTitle: categoryFolderTitle((tx.video || video).categoryName),
  };
}

export async function seekBiliTab(tabId, seconds) {
  if (tabId == null) return { ok: false, error: 'no_tab' };
  const t = Math.max(0, Number(seconds) || 0);
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: (sec) => {
        const score = (v) => {
          if (!v) return -1;
          const r = v.getBoundingClientRect?.() || { width: 0, height: 0 };
          const area = Math.max(0, r.width) * Math.max(0, r.height);
          const dur = Number(v.duration) || 0;
          const cur = Number(v.currentTime) || 0;
          const playing = !v.paused && !v.ended ? 5e7 : 0;
          const inPlayer = v.closest?.('.bpx-player-container, .bilibili-player, #bilibili-player')
            ? 1e7
            : 0;
          return playing + inPlayer + (cur > 0.25 ? 1e6 : 0) + area + (dur > 1 ? dur * 10 : 0);
        };
        const videos = [
          ...document.querySelectorAll('.bpx-player-video-wrap video'),
          ...document.querySelectorAll('#bilibili-player video'),
          ...document.querySelectorAll('video'),
        ];
        const uniq = [...new Set(videos)];
        uniq.sort((a, b) => score(b) - score(a));
        const video = uniq[0] || null;
        if (video) {
          try {
            video.currentTime = sec;
            video.play?.().catch?.(() => {});
          } catch {
            /* fall through */
          }
        }
        // Bilibili player window hook (MAIN world only)
        try {
          const p = window.player || window.__PLAYER__ || null;
          if (p && typeof p.seek === 'function') {
            p.seek(sec);
            return { ok: true, via: video ? 'video+player' : 'player' };
          }
        } catch {
          /* ignore */
        }
        if (video) return { ok: true, via: 'video' };
        return { ok: false, error: 'no_player' };
      },
      args: [t],
    });
    return result && result.ok ? { ok: true, ...result } : { ok: false, ...(result || {}) };
  } catch (e) {
    return {
      ok: false,
      error: String((e && e.message) || e || 'seek_failed'),
      code: /permission|Cannot access/i.test(String((e && e.message) || ''))
        ? 'needs_host_permission'
        : 'seek_failed',
    };
  }
}

export async function nowBiliTab(tabId) {
  if (tabId == null) return { ok: false, error: 'no_tab' };
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        const score = (v) => {
          if (!v) return -1;
          const r = v.getBoundingClientRect?.() || { width: 0, height: 0 };
          const area = Math.max(0, r.width) * Math.max(0, r.height);
          const dur = Number(v.duration) || 0;
          const cur = Number(v.currentTime) || 0;
          const playing = !v.paused && !v.ended ? 5e7 : 0;
          const inPlayer = v.closest?.('.bpx-player-container, .bilibili-player, #bilibili-player')
            ? 1e7
            : 0;
          return playing + inPlayer + (cur > 0.25 ? 1e6 : 0) + area + (dur > 1 ? dur * 10 : 0);
        };
        const videos = [
          ...document.querySelectorAll('.bpx-player-video-wrap video'),
          ...document.querySelectorAll('#bilibili-player video'),
          ...document.querySelectorAll('video'),
        ];
        const uniq = [...new Set(videos)];
        uniq.sort((a, b) => score(b) - score(a));
        const video = uniq[0] || null;
        if (!video) return { ok: false, error: 'no_player' };
        const seconds = Math.max(0, Number(video.currentTime) || 0);
        return { ok: true, seconds, t: seconds, via: 'video', paused: !!video.paused };
      },
    });
    return result && result.ok ? { ok: true, ...result } : { ok: false, ...(result || {}) };
  } catch (e) {
    return {
      ok: false,
      error: String((e && e.message) || e || 'now_failed'),
      code: /permission|Cannot access/i.test(String((e && e.message) || ''))
        ? 'needs_host_permission'
        : 'now_failed',
    };
  }
}

export function packageMarkdownFromState(state) {
  return buildBiliPackageMarkdown({
    video: state.video || {},
    segments: state.segments || [],
    overview: state.overview || null,
  });
}

export { BILI_HOST_ORIGINS, categoryFolderTitle, isBiliVideoUrl, parseBiliVideoUrl };
