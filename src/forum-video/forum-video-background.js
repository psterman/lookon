/**
 * Forum video embed — resolve short links / bangumi / XHS notes; register content scripts.
 */
import '../forum-vdir/forum-sites.js';
import './forum-video-link.js';

const Link = globalThis.LookonForumVideo;
const Sites = globalThis.LookonForumSites;

export const FORUM_VIDEO_SCRIPT_ID = 'lookon_forum_video';
export const FORUM_VIDEO_ENABLED_KEY = Link?.ENABLED_KEY || 'lookon_forum_video_enabled';

export const FORUM_VIDEO_PAGE_ORIGINS = [
  'https://www.hipda.com/*',
  'https://hipda.com/*',
  'https://*.hipda.com/*',
  'https://www.4d4y.com/*',
  'https://4d4y.com/*',
  'https://*.4d4y.com/*',
  'https://www.v2ex.com/*',
  'https://v2ex.com/*',
  'https://*.v2ex.com/*',
];

export const FORUM_VIDEO_RESOLVE_ORIGINS = [
  'https://v.douyin.com/*',
  'https://*.douyin.com/*',
  'https://www.iesdouyin.com/*',
  'https://*.iesdouyin.com/*',
  'https://*.douyinvod.com/*',
  'https://*.byteicdn.com/*',
  'https://*.douyinpic.com/*',
  'https://*.snssdk.com/*',
  'https://*.amemv.com/*',
  'https://*.bilibili.com/*',
  'https://api.bilibili.com/*',
  'https://b23.tv/*',
  'https://*.xiaohongshu.com/*',
  'https://xhslink.cn/*',
  'https://xhslink.com/*',
  'https://*.xhscdn.com/*',
  'https://*.youtube.com/*',
  'https://youtu.be/*',
  'https://*.youtube-nocookie.com/*',
];

const MATCHES = FORUM_VIDEO_PAGE_ORIGINS.slice();
const FILES = ['src/forum-video/forum-video-link.js', 'src/forum-video/forum-video-card.js'];

// v6: DNR mobile UA for iesdouyin SSR; only cache Douyin when videoUrl present
const VIDEO_CACHE_KEY = 'lookon_forum_video_cache_v6';
const VIDEO_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
const VIDEO_CACHE_LIMIT = 200;

const XHS_MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const XHS_UA_RULE = 77301;
const XHS_REFERER_RULE = 77302;
/** Rewrite Referer so YouTube embeds work from chrome-extension:// sidepanel (Error 150/153). */
const YT_EMBED_REFERER_RULE = 77303;
const YT_NOCOOKIE_EMBED_REFERER_RULE = 77304;
const DOUYIN_MEDIA_REFERER_RULE = 77305;
/** Extension fetch cannot set User-Agent — DNR injects mobile UA so iesdouyin returns _ROUTER_DATA. */
const DOUYIN_UA_RULE = 77306;

let videoRuleReady;

/** Chrome 88+ compatible timeout (AbortSignal.timeout needs 103+). */
function abortAfter(ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  const { signal } = ctrl;
  const clear = () => clearTimeout(t);
  signal.addEventListener('abort', clear, { once: true });
  return signal;
}

async function hasAllUrls() {
  try {
    if (await chrome.permissions.contains({ origins: ['https://*/*'] })) return true;
    if (await chrome.permissions.contains({ origins: ['<all_urls>'] })) return true;
  } catch {
    /* ignore */
  }
  return false;
}

async function hasOrigins(list) {
  if (await hasAllUrls()) return true;
  try {
    for (const o of list) {
      if (await chrome.permissions.contains({ origins: [o] })) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export async function hasForumVideoPageAccess() {
  return hasOrigins(FORUM_VIDEO_PAGE_ORIGINS);
}

export async function hasForumVideoResolveAccess() {
  return hasOrigins(FORUM_VIDEO_RESOLVE_ORIGINS);
}

export async function ensureForumVideoHosts({ alreadyGranted = false } = {}) {
  if (alreadyGranted || ((await hasForumVideoPageAccess()) && (await hasForumVideoResolveAccess()))) {
    return { ok: true, granted: true };
  }
  try {
    const origins = [...FORUM_VIDEO_PAGE_ORIGINS, ...FORUM_VIDEO_RESOLVE_ORIGINS];
    const granted = !!(await chrome.permissions.request({ origins }));
    return { ok: granted, granted };
  } catch (err) {
    return { ok: false, granted: false, error: String(err?.message || err) };
  }
}

export async function isForumVideoEnabled() {
  try {
    const data = await chrome.storage.local.get(FORUM_VIDEO_ENABLED_KEY);
    return data[FORUM_VIDEO_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setForumVideoEnabled(on) {
  await chrome.storage.local.set({ [FORUM_VIDEO_ENABLED_KEY]: !!on });
}

export async function registerForumVideoContentScript() {
  if (!chrome.scripting?.registerContentScripts) return;
  const granted = await hasForumVideoPageAccess().catch(() => false);
  const enabled = await isForumVideoEnabled();
  let prefs = {};
  try {
    prefs = await chrome.storage.local.get([
      FORUM_VIDEO_ENABLED_KEY,
      Sites?.ENABLED_KEY,
      Sites?.SITE_ENABLED_KEY,
    ]);
  } catch {
    prefs = {};
  }
  // Only HiPDA/4d4y + V2EX get page embeds (XHS uses its own note player).
  const videoSites = (Sites?.SITES || []).filter(
    (site) =>
      (site.id === 'hipda' || site.id === 'v2ex') &&
      (Sites?.isSiteEnabled ? Sites.isSiteEnabled(prefs, site.id) : true),
  );
  const matches = videoSites.length
    ? videoSites.flatMap((site) => [...(site.origins || [])])
    : MATCHES.slice();
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [FORUM_VIDEO_SCRIPT_ID] }).catch(() => {});
  } catch {
    /* ignore */
  }
  if (!granted || !enabled || !matches.length) return;
  try {
    await chrome.scripting.registerContentScripts([
      {
        id: FORUM_VIDEO_SCRIPT_ID,
        matches,
        js: FILES,
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
  try {
    const tabPatterns = matches.map((o) => String(o).replace(/^https:/, '*:')).filter(Boolean);
    const tabs = await chrome.tabs.query({
      url: tabPatterns.length ? tabPatterns : MATCHES.map((o) => o.replace(/^https:/, '*:')),
    });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      const site = Sites?.siteForUrl?.(tab.url || '');
      if (site && Sites?.isSiteEnabled && !Sites.isSiteEnabled(prefs, site.id)) continue;
      try {
        // Skip pages that already booted the card script (avoids duplicate players).
        const probe = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: () => !!globalThis.__lookonForumVideoLoaded,
        });
        if (probe?.[0]?.result) continue;
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

async function readVideoCache(key) {
  const state = await chrome.storage.local.get(VIDEO_CACHE_KEY);
  const entry = (state[VIDEO_CACHE_KEY] || {})[key];
  if (!entry) return null;
  if (Date.now() - entry.ts > VIDEO_CACHE_TTL) return null;
  const cached = { ...entry };
  delete cached.ts;
  return cached;
}

async function writeVideoCache(key, value) {
  const state = await chrome.storage.local.get(VIDEO_CACHE_KEY);
  const cache = state[VIDEO_CACHE_KEY] || {};
  cache[key] = { ...value, ts: Date.now() };
  const keys = Object.keys(cache);
  if (keys.length > VIDEO_CACHE_LIMIT) {
    keys
      .sort((a, b) => cache[a].ts - cache[b].ts)
      .slice(0, keys.length - VIDEO_CACHE_LIMIT)
      .forEach((oldKey) => {
        delete cache[oldKey];
      });
  }
  await chrome.storage.local.set({ [VIDEO_CACHE_KEY]: cache });
}

function normalizeError(error, prefix) {
  return prefix + ((error && error.message) || '网络错误');
}

function douyinLiveError() {
  return { error: Link.LIVE_UNSUPPORTED || '这是抖音直播链接，暂不支持内嵌播放，请点击「在抖音打开」' };
}

function decodeJsonishString(raw) {
  const value = String(raw || '');
  if (!value) return '';
  try {
    return JSON.parse('"' + value + '"');
  } catch {
    return value
      .replace(/\\u002F/gi, '/')
      .replace(/\\\//g, '/')
      .replace(/\\n/g, ' ')
      .replace(/&amp;/g, '&');
  }
}

function firstHttpUrl(...candidates) {
  for (const raw of candidates) {
    const value = decodeJsonishString(raw);
    if (/^https?:\/\//i.test(value)) return value;
  }
  return '';
}

/** GitHub: FanhuaAwA/douyin-direct-parser — iesdouyin SSR → play_addr.uri → snssdk. */
function buildDouyinPlayUrl(uriOrUrl, ratio = '720p') {
  let value = decodeJsonishString(uriOrUrl);
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) {
    return value.replace(/\/playwm\b/gi, '/play').replace(/playwm/gi, 'play');
  }
  // Internal media uri (v0d00fg…), not the numeric aweme id.
  return (
    'https://aweme.snssdk.com/aweme/v1/play/?video_id=' +
    encodeURIComponent(value) +
    '&ratio=' +
    encodeURIComponent(ratio) +
    '&line=0'
  );
}

function findDictWithKey(value, key) {
  if (!value || typeof value !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(value, key)) return value;
  if (Array.isArray(value)) {
    for (const child of value) {
      const found = findDictWithKey(child, key);
      if (found) return found;
    }
    return null;
  }
  for (const child of Object.values(value)) {
    const found = findDictWithKey(child, key);
    if (found) return found;
  }
  return null;
}

function firstResourceUrl(resource) {
  if (!resource) return '';
  if (typeof resource === 'string') return firstHttpUrl(resource);
  if (Array.isArray(resource)) return firstResourceUrl(resource[0]);
  if (typeof resource === 'object') {
    const list = resource.url_list;
    if (Array.isArray(list) && list[0]) return firstHttpUrl(list[0]);
    if (resource.url) return firstHttpUrl(resource.url);
  }
  return '';
}

/** Parse window._ROUTER_DATA → videoInfoRes.item_list[0] (share SSR). */
function extractDouyinRouterItem(html) {
  const marker = html.indexOf('window._ROUTER_DATA');
  if (marker < 0) return null;
  const eq = html.indexOf('=', marker);
  if (eq < 0) return null;
  let i = eq + 1;
  while (html[i] === ' ' || html[i] === '\n' || html[i] === '\r' || html[i] === '\t') i++;
  const end = html.indexOf('</script>', i);
  if (end < 0) return null;
  let raw = html.slice(i, end).trim();
  if (raw.endsWith(';')) raw = raw.slice(0, -1);
  try {
    const data = JSON.parse(raw);
    const page = findDictWithKey(data, 'videoInfoRes');
    const items = page?.videoInfoRes?.item_list;
    if (!Array.isArray(items) || !items[0] || typeof items[0] !== 'object') return null;
    return items[0];
  } catch {
    return null;
  }
}

function parseDouyinPageMedia(html, finalUrl, id) {
  const item = extractDouyinRouterItem(html);
  let cover = '';
  let title = '';
  let playUri = '';
  let playUrl = '';

  if (item) {
    const video = item.video || {};
    const playAddr = video.play_addr || {};
    playUri = String(playAddr.uri || '');
    title = String(item.desc || item.share_info?.share_title || '');
    cover =
      firstResourceUrl(video.origin_cover) ||
      firstResourceUrl(video.cover) ||
      firstResourceUrl(video.dynamic_cover) ||
      '';
    if (playUri && !/^\d{10,}$/.test(playUri)) {
      playUrl = buildDouyinPlayUrl(playUri);
    } else {
      const listed = firstResourceUrl(playAddr) || firstResourceUrl(video.download_addr);
      if (listed) playUrl = buildDouyinPlayUrl(listed);
    }
  }

  if (!cover) {
    cover = firstHttpUrl(
      (/property=["']og:image["']\s+content=["']([^"']+)["']/i.exec(html) || [])[1],
      (/content=["']([^"']+)["']\s+property=["']og:image["']/i.exec(html) || [])[1],
      (/"origin_cover"\s*:\s*\{\s*"url_list"\s*:\s*\[\s*"((?:\\.|[^"\\])*)"/i.exec(html) || [])[1],
      (/"cover"\s*:\s*\{\s*"url_list"\s*:\s*\[\s*"((?:\\.|[^"\\])*)"/i.exec(html) || [])[1],
    );
  }
  if (!title) {
    title = decodeJsonishString(
      (/property=["']og:title["']\s+content=["']([^"']+)["']/i.exec(html) ||
        /content=["']([^"']+)["']\s+property=["']og:title["']/i.exec(html) ||
        /"desc"\s*:\s*"((?:\\.|[^"\\])*)"/i.exec(html) ||
        [])[1] || '',
    );
  }

  // Regex fallback when _ROUTER_DATA is missing / truncated.
  if (!playUrl) {
    playUrl = firstHttpUrl(
      (/"play_addr"\s*:\s*\{[^]{0,4000}?"url_list"\s*:\s*\[\s*"((?:\\.|[^"\\])*)"/i.exec(html) ||
        [])[1],
      (/"download_addr"\s*:\s*\{[^]{0,4000}?"url_list"\s*:\s*\[\s*"((?:\\.|[^"\\])*)"/i.exec(html) ||
        [])[1],
      (/"playAddr"\s*:\s*"((?:\\.|[^"\\])*)"/i.exec(html) || [])[1],
    );
    if (playUrl) playUrl = buildDouyinPlayUrl(playUrl);
  }
  if (!playUrl) {
    const uri = decodeJsonishString(
      (/"play_addr"\s*:\s*\{[^]{0,2000}?"uri"\s*:\s*"([^"]+)"/i.exec(html) || [])[1] || '',
    );
    if (uri && !/^\d{10,}$/.test(uri)) playUrl = buildDouyinPlayUrl(uri);
  }

  const watchUrl = id
    ? 'https://www.douyin.com/video/' + encodeURIComponent(id)
    : finalUrl || '';
  return {
    cover: cover || '',
    title: title || '',
    videoUrl: playUrl || '',
    watchUrl,
  };
}

/** Prefer a CDN host we already request permission for; else keep snssdk play URL. */
function isPermittedDouyinMediaHost(hostname) {
  return /(^|\.)(douyinvod|byteicdn|snssdk|amemv|douyin|iesdouyin)\.com$/i.test(
    String(hostname || ''),
  );
}

/** Follow snssdk play URL → signed CDN MP4 when the host is in our permission set. */
async function resolveDouyinCdnUrl(playUrl) {
  if (!playUrl || !/snssdk\.com|douyinvod\.com|byteicdn\.com/i.test(playUrl)) {
    return playUrl || '';
  }
  try {
    const res = await fetch(playUrl, {
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'include',
      method: 'GET',
      headers: {
        accept: '*/*',
        referer: 'https://www.iesdouyin.com/',
        range: 'bytes=0-1',
      },
      signal: abortAfter(12000),
    });
    const finalUrl = res.url || playUrl;
    try {
      res.body?.cancel?.();
    } catch {
      /* ignore */
    }
    if (!(res.ok || res.status === 206)) return playUrl;
    try {
      const host = new URL(finalUrl).hostname;
      // Sidepanel &lt;video&gt; cannot follow redirects onto random CDN aliases.
      if (isPermittedDouyinMediaHost(host)) return finalUrl;
    } catch {
      /* keep playUrl */
    }
    return playUrl;
  } catch {
    return playUrl;
  }
}

async function douyinResult(id, kind, url, html = '') {
  const media = parseDouyinPageMedia(html, url, id);
  let videoUrl = media.videoUrl;
  if (videoUrl) {
    const cdn = await resolveDouyinCdnUrl(videoUrl);
    if (cdn) videoUrl = cdn;
  }
  return {
    platform: 'douyin',
    id: id || '',
    kind: kind || 'video',
    url: url || '',
    watchUrl: media.watchUrl || url || '',
    cover: media.cover,
    title: media.title,
    videoUrl,
  };
}

async function fetchDouyinShareHtml(id) {
  const pageUrl = 'https://www.iesdouyin.com/share/video/' + encodeURIComponent(id) + '/';
  // Do not set User-Agent here (forbidden header). DOUYIN_UA_RULE injects mobile UA.
  const request = () => fetch(pageUrl, {
    redirect: 'follow',
    cache: 'no-store',
    credentials: 'include',
    headers: {
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
      referer: 'https://www.iesdouyin.com/',
    },
    signal: abortAfter(15000),
  });
  let page = await request();
  let html = page.ok ? (await page.text()).slice(0, 500000) : '';
  // Douyin now frequently sends a shell first and sets ttwid. Re-request the
  // same share page with the browser's newly stored cookie before giving up.
  if (html && !/videoInfoRes|play_addr|url_list/i.test(html)) {
    page = await request();
    html = page.ok ? (await page.text()).slice(0, 500000) : html;
  }
  return { html, url: page.url || pageUrl };
}

/** Resolve aweme id → share SSR → playable videoUrl. */
async function resolveDouyinById(id, kind, fallbackUrl) {
  const packed = await fetchDouyinShareHtml(id);
  let result = await douyinResult(id, kind || 'video', packed.url || fallbackUrl, packed.html);
  if (!result.videoUrl || !result.cover) {
    try {
      const pageUrl = 'https://www.douyin.com/video/' + encodeURIComponent(id);
      const page = await fetch(pageUrl, {
        redirect: 'follow',
        cache: 'no-store',
        credentials: 'omit',
        headers: {
          accept: 'text/html,application/xhtml+xml',
        },
        signal: abortAfter(12000),
      });
      if (page.ok) {
        const extra = await douyinResult(
          id,
          kind || 'video',
          page.url || pageUrl,
          (await page.text()).slice(0, 400000),
        );
        result = {
          ...result,
          videoUrl: result.videoUrl || extra.videoUrl,
          cover: result.cover || extra.cover,
          title: result.title || extra.title,
          watchUrl: result.watchUrl || extra.watchUrl,
        };
      }
    } catch {
      /* keep share-page result */
    }
  }
  if (!result.videoUrl && !packed.html) {
    return {
      error:
        '无法读取抖音分享页（请到设置里重新授权论坛视频域名，含 iesdouyin / snssdk）',
    };
  }
  return result;
}

function pickAwemeIdFromText(text, finalUrl) {
  if (!text) return '';
  const matched =
    text.match(/"aweme_id"\s*:\s*"(\d{15,})"/) ||
    text.match(/\/(?:share\/)?video\/(\d{15,})/i) ||
    (/\.douyin\.com|iesdouyin\.com/i.test(finalUrl || '') &&
      text.match(/\/video\/(\d{6,})/));
  return matched ? matched[1] : '';
}

async function resolveDouyinShare(share) {
  if (share.kind === 'live' || Link.isDouyinLiveUrl?.(share.url)) {
    return douyinLiveError();
  }
  await ensureVideoRules();

  // Full /video/{id} or /share/video/{id} — skip short-link hop.
  if (share.id) {
    try {
      return await resolveDouyinById(share.id, share.kind || 'video', share.url);
    } catch (error) {
      return { error: normalizeError(error, '无法解析抖音作品：') };
    }
  }

  // Short links (v.douyin.com/xxx): follow redirects — redirect:manual often yields
  // opaqueredirect with empty Location in MV3, which falsely became「短链已失效」.
  try {
    const page = await fetch(share.url, {
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'include',
      headers: {
        accept: 'text/html,application/xhtml+xml',
        referer: 'https://www.douyin.com/',
      },
      signal: abortAfter(15000),
    });
    const finalUrl = page.url || share.url;
    if (Link.isDouyinLiveUrl?.(finalUrl)) return douyinLiveError();

    let html = '';
    try {
      if (page.ok) html = (await page.text()).slice(0, 500000);
    } catch {
      html = '';
    }

    const extracted = Link.extract(finalUrl);
    if (extracted?.platform === 'douyin') {
      if (extracted.kind === 'live') return douyinLiveError();
      if (extracted.id) {
        return await resolveDouyinById(
          extracted.id,
          extracted.kind || 'video',
          finalUrl,
        );
      }
    }

    // Location may still be readable on some Chrome builds; try one manual hop.
    try {
      const head = await fetch(share.url, {
        redirect: 'manual',
        cache: 'no-store',
        credentials: 'omit',
        headers: { accept: 'text/html,application/xhtml+xml' },
        signal: abortAfter(10000),
      });
      const location = head.headers.get('location') || '';
      if (location && Link.isDouyinLiveUrl?.(location)) return douyinLiveError();
      const fromLoc = Link.extract(location);
      if (fromLoc?.platform === 'douyin' && fromLoc.id) {
        return await resolveDouyinById(fromLoc.id, fromLoc.kind || 'video', location);
      }
      if (!html && head.ok) {
        html = (await head.text()).slice(0, 300000);
      }
    } catch {
      /* follow path already tried */
    }

    const awemeId = pickAwemeIdFromText(html, finalUrl);
    if (awemeId) {
      return await resolveDouyinById(awemeId, 'video', finalUrl || share.url);
    }

    return {
      error:
        '无法解析该抖音短链（请确认已授权 *.douyin.com / *.iesdouyin.com，并重新加载扩展）',
    };
  } catch (error) {
    return { error: normalizeError(error, '无法访问抖音短链：') };
  }
}

async function fetchBilibiliJson(url) {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'omit',
    headers: { accept: 'application/json' },
    signal: abortAfter(12000),
  });
  if (!response.ok) throw new Error('B站接口 HTTP ' + response.status);
  return response.json();
}

function pickBilibiliEpisode(season, epId) {
  const episodes = Array.isArray(season.episodes) ? season.episodes : [];
  const sections = Array.isArray(season.section)
    ? season.section.reduce((all, section) => all.concat(section.episodes || []), [])
    : [];
  const candidates = episodes.concat(sections);
  if (epId) return candidates.find((item) => String(item.ep_id) === String(epId)) || null;
  return episodes[0] || sections[0] || null;
}

/** Recover a full Bilibili entry from short-link fetch body / final URL. */
function recoverBilibiliFromShortResponse(response, bodyText) {
  const finalUrl = String(response?.url || '');
  let target = Link.extract(finalUrl);
  if (target && target.platform === 'bilibili' && target.kind !== 'short') return { entry: target };

  const text = String(bodyText || '');
  // Dead / expired short codes return JSON { code: -404, message: "啥都木有" }.
  if (
    /"code"\s*:\s*-404\b/.test(text) ||
    /啥都木有/.test(text) ||
    String(response?.headers?.get?.('bili-status-code') || '') === '-404'
  ) {
    return { error: 'B站短链已失效（过期或被删除），请改用完整 BV/av 链接' };
  }

  // HTML / JS redirects sometimes leave finalUrl on b23.tv — dig BV/av/ep out of body.
  const hrefMatch =
    /https?:\/\/(?:www\.)?bilibili\.com\/(?:video\/(?:BV[0-9A-Za-z]{10}|av\d+)|bangumi\/play\/(?:ep|ss)\d+)[^"'\\\s]*/i.exec(
      text,
    ) ||
    /(?:url|location|href)\s*[:=]\s*["']([^"']*bilibili\.com\/(?:video|bangumi)[^"']*)["']/i.exec(text);
  if (hrefMatch) {
    const raw = hrefMatch[1] || hrefMatch[0];
    target = Link.extract(raw.replace(/\\u002F/g, '/').replace(/\\\//g, '/'));
    if (target && target.platform === 'bilibili' && target.kind !== 'short') return { entry: target };
  }
  const bv = /\b(BV[0-9A-Za-z]{10})\b/.exec(text);
  if (bv) {
    target = Link.extract('https://www.bilibili.com/video/' + bv[1]);
    if (target) return { entry: target };
  }
  const av = /\bav(\d{3,})\b/i.exec(text);
  if (av) {
    target = Link.extract('https://www.bilibili.com/video/av' + av[1]);
    if (target) return { entry: target };
  }
  return { error: '无法解析 B 站短链' };
}

async function resolveBilibiliShare(share) {
  const originalUrl = share.url;
  let entry = share;
  let result = null;
  try {
    if (entry.kind === 'short') {
      const response = await fetch(entry.url, {
        redirect: 'follow',
        cache: 'no-store',
        credentials: 'omit',
        headers: {
          accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        },
        signal: abortAfter(12000),
      });
      const bodyText = await response.text().catch(() => '');
      const recovered = recoverBilibiliFromShortResponse(response, bodyText);
      if (recovered.error) return { error: recovered.error };
      entry = recovered.entry;
    }

    if (entry.kind === 'video') {
      let data = null;
      try {
        const query = entry.bvid
          ? 'bvid=' + encodeURIComponent(entry.bvid)
          : 'aid=' + encodeURIComponent(entry.aid);
        const payload = await fetchBilibiliJson('https://api.bilibili.com/x/web-interface/view?' + query);
        if (payload && payload.code === 0) data = payload.data;
      } catch {
        /* title optional */
      }
      result = {
        platform: 'bilibili',
        kind: 'video',
        url: originalUrl,
        bvid: (data && data.bvid) || entry.bvid || null,
        aid: data && data.aid ? String(data.aid) : entry.aid || null,
        cid: data && data.cid ? String(data.cid) : null,
        page: entry.page || 1,
        title: (data && data.title) || '',
      };
    } else if (entry.kind === 'bangumi-episode' || entry.kind === 'bangumi-season') {
      const query = entry.epId
        ? 'ep_id=' + encodeURIComponent(entry.epId)
        : 'season_id=' + encodeURIComponent(entry.seasonId);
      const payload = await fetchBilibiliJson('https://api.bilibili.com/pgc/view/web/season?' + query);
      if (!payload || payload.code !== 0) return { error: '无法获取 B 站番剧信息' };
      const season = payload.result || payload.data || {};
      const episode = pickBilibiliEpisode(season, entry.epId);
      if (!episode) return { error: '该番剧暂无可播放剧集' };
      const seasonTitle = season.season_title || season.title || '';
      const episodeTitle = episode.show_title || episode.title || episode.long_title || '';
      result = {
        platform: 'bilibili',
        kind: 'bangumi',
        url: originalUrl,
        aid: String(episode.aid),
        cid: String(episode.cid),
        bvid: episode.bvid || null,
        epId: String(episode.ep_id),
        title: [seasonTitle, episodeTitle].filter(Boolean).join(' · '),
      };
    } else {
      return { error: '暂不支持该 B 站链接' };
    }
  } catch (error) {
    return { error: normalizeError(error, '无法访问 B 站：') };
  }
  return result;
}

function decodeJsonString(value) {
  try {
    return JSON.parse('"' + value + '"');
  } catch {
    return value;
  }
}

function sliceStateObject(text, fromIndex) {
  const brace = text.indexOf('{', fromIndex);
  if (brace < 0) return null;
  let depth = 0;
  let inString = false;
  let quote = '';
  let escaped = false;
  for (let i = brace; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(brace, i + 1);
    }
  }
  return null;
}

function pickXhsImage(noteData) {
  const index = noteData.indexOf('"imageList"');
  const scope = index >= 0 ? noteData.slice(index, index + 30000) : noteData;
  const re = /"url":"((?:\\.|[^"\\])*)"/g;
  let match;
  while ((match = re.exec(scope)) !== null) {
    const url = decodeJsonString(match[1]).replace(/^http:/, 'https:');
    if (/sns-webpic|sns-img/i.test(url)) return url;
  }
  return '';
}

function parseXhsNote(html, expectedId = '') {
  const start = html.indexOf('__INITIAL_STATE__');
  if (start < 0) return null;
  const end = html.indexOf('</script>', start);
  const chunk = html.slice(start, end < 0 ? undefined : end);
  let scope = chunk;
  if (/^[0-9a-f]{24}$/i.test(expectedId)) {
    const entryIndex = chunk.search(new RegExp('"' + expectedId + '"\\s*:\\s*\\{', 'i'));
    if (entryIndex >= 0) scope = sliceStateObject(chunk, entryIndex) || chunk;
  }
  const fields = [...scope.matchAll(/"(?:noteData|note)"\s*:\s*\{/g)];
  const candidates = fields.map((match) => sliceStateObject(scope, match.index)).filter(Boolean);
  const noteData = candidates.find((item) => {
    const id = /"noteId"\s*:\s*"([0-9a-f]{24})"/i.exec(item)?.[1];
    return id && (!expectedId || id.toLowerCase() === expectedId.toLowerCase());
  }) || (!expectedId ? candidates[0] : null);
  if (!noteData) return null;

  const type = (/"type":"(video|normal)"/.exec(noteData) || [])[1] || 'normal';
  const title = decodeJsonString((/"title":"((?:\\.|[^"\\])*)"/.exec(noteData) || [])[1] || '');
  const desc = decodeJsonString((/"desc":"((?:\\.|[^"\\])*)"/.exec(noteData) || [])[1] || '');
  const noteId = (/"noteId":"([0-9a-f]{24})"/.exec(noteData) || [])[1] || '';
  const videoUrl = decodeJsonString((/"masterUrl"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(noteData) || [])[1] || '');
  const cover = pickXhsImage(noteData);

  return {
    noteId,
    kind: videoUrl ? 'video' : type === 'video' ? 'video' : 'note',
    title: title || desc.split('\n')[0].slice(0, 60),
    cover,
    videoUrl,
  };
}

async function ensureVideoRules() {
  if (videoRuleReady) return videoRuleReady;
  videoRuleReady = (async () => {
    try {
      const dnr = chrome.declarativeNetRequest;
      if (!dnr?.updateSessionRules) return;
      const rules = await dnr.getSessionRules();
      const hasRule = (id) => rules.some((rule) => rule.id === id);
      const pending = [];
      if (!hasRule(XHS_UA_RULE)) {
        pending.push({
          id: XHS_UA_RULE,
          priority: 1,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'user-agent', operation: 'set', value: XHS_MOBILE_UA }],
          },
          condition: {
            urlFilter: '||xiaohongshu.com/',
            resourceTypes: ['xmlhttprequest'],
            tabIds: [-1],
          },
        });
      }
      if (!hasRule(XHS_REFERER_RULE)) {
        pending.push({
          id: XHS_REFERER_RULE,
          priority: 1,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'referer', operation: 'remove' }],
          },
          condition: {
            requestDomains: ['xhscdn.com'],
            initiatorDomains: ['4d4y.com', 'hipda.com', 'v2ex.com'],
            resourceTypes: ['image', 'media', 'xmlhttprequest', 'other'],
          },
        });
      }
      // Only rewrite Referer for embeds initiated by this extension (sidepanel).
      // Unscoped rules previously broke HiPDA/4d4y page embeds (YouTube 152-4).
      // Prefer Lookon HTTPS origin as client identity (YouTube embed terms).
      const ytRefererAction = () => ({
        type: 'modifyHeaders',
        requestHeaders: [
          { header: 'Referer', operation: 'set', value: 'https://www.onetone.app/' },
        ],
      });
      const ytInitiator = { initiatorDomains: [chrome.runtime.id] };
      // Always refresh YT / Douyin media rules so prior unscoped rules cannot linger.
      pending.push(
        {
          id: YT_EMBED_REFERER_RULE,
          priority: 2,
          action: ytRefererAction(),
          condition: {
            urlFilter: '||youtube.com/embed/',
            resourceTypes: ['sub_frame'],
            ...ytInitiator,
          },
        },
        {
          id: YT_NOCOOKIE_EMBED_REFERER_RULE,
          priority: 2,
          action: ytRefererAction(),
          condition: {
            urlFilter: '||youtube-nocookie.com/embed/',
            resourceTypes: ['sub_frame'],
            ...ytInitiator,
          },
        },
        {
          id: DOUYIN_UA_RULE,
          priority: 2,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'user-agent', operation: 'set', value: XHS_MOBILE_UA }],
          },
          condition: {
            requestDomains: ['iesdouyin.com', 'douyin.com', 'snssdk.com', 'amemv.com'],
            resourceTypes: ['xmlhttprequest', 'other'],
            // Service worker / extension fetches (tabId -1).
            tabIds: [-1],
          },
        },
        {
          id: DOUYIN_MEDIA_REFERER_RULE,
          priority: 2,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [
              { header: 'Referer', operation: 'set', value: 'https://www.iesdouyin.com/' },
            ],
          },
          condition: {
            requestDomains: [
              'douyinvod.com',
              'byteicdn.com',
              'douyinpic.com',
              'ibyteimg.com',
              'douyin.com',
              'iesdouyin.com',
              'snssdk.com',
              'amemv.com',
            ],
            resourceTypes: ['media', 'xmlhttprequest', 'image', 'other'],
            // Sidepanel (extension) + forum post cards (hipda/4d4y/v2ex).
            initiatorDomains: [chrome.runtime.id, '4d4y.com', 'hipda.com', 'v2ex.com'],
          },
        },
      );
      if (!pending.length) return;
      await dnr.updateSessionRules({
        removeRuleIds: pending.map((rule) => rule.id),
        addRules: pending,
      });
    } catch (error) {
      console.warn('[lookon] forum-video DNR failed', error && error.message);
    }
  })();
  try {
    await videoRuleReady;
  } finally {
    videoRuleReady = undefined;
  }
}

async function readOpenXhsNote(share) {
  if (!/^[0-9a-f]{24}$/i.test(share.noteId || '')) return null;
  const tabs = await chrome.tabs.query({ url: ['https://*.xiaohongshu.com/*'] });
  for (const tab of tabs) {
    let tabNote;
    try { tabNote = Link.extract(tab.url || ''); } catch { continue; }
    if (tabNote?.noteId !== share.noteId || tab.id == null) continue;
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [share.noteId],
      func: (expectedId) => {
        if (!location.pathname.includes('/' + expectedId)) return null;
        const video = document.querySelector('.note-detail-mask video, #noteContainer video, video');
        const videoUrl = [video?.currentSrc, video?.src, video?.querySelector('source')?.src]
          .find((url) => /^https?:\/\//i.test(url || '')) || '';
        const state = [...document.scripts].filter((s) => s.textContent.includes('__INITIAL_STATE__'))
          .map((s) => '<script>' + s.textContent + '</script>').join('');
        return { videoUrl, state, title: document.querySelector('#detail-title')?.textContent || '' };
      },
    });
    const page = results?.[0]?.result;
    if (!page) continue;
    const note = parseXhsNote(page.state || '', share.noteId);
    const videoUrl = page.videoUrl || note?.videoUrl;
    if (videoUrl) return { platform: 'xhs', kind: 'video', url: share.url,
      noteId: share.noteId, title: page.title || note?.title || '', cover: note?.cover || '', videoUrl };
  }
  return null;
}

async function resolveXhsShare(share) {
  const originalUrl = share.url;
  let entry = share;
  try {
    const openNote = await readOpenXhsNote(share).catch(() => null);
    if (openNote) return openNote;
    await ensureVideoRules();
    const response = await fetch(entry.url, {
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'include',
      headers: { accept: 'text/html,application/xhtml+xml' },
      signal: abortAfter(15000),
    });
    const finalUrl = response.url || '';
    if (!response.ok) return { error: '小红书页面请求失败：HTTP ' + response.status };
    if (entry.kind === 'short') {
      const target = Link.extract(finalUrl);
      if (!target || target.platform !== 'xhs' || target.kind !== 'note') {
        return { error: '无法解析小红书短链' };
      }
      entry = target;
    }
    if (/\/login/i.test(finalUrl)) return { error: '小红书返回登录页：请在已登录的小红书标签页打开这篇笔记，等待视频加载后重试' };

    const note = parseXhsNote(await response.text(), entry.noteId);
    if (!note) return { error: '分享页未返回该笔记内容，请在小红书打开笔记后重试，并保留完整分享链接' };
    return {
      platform: 'xhs',
      kind: note.kind,
      url: originalUrl,
      noteId: note.noteId || entry.noteId || '',
      title: note.title || '',
      cover: note.cover || '',
      videoUrl: note.videoUrl || '',
    };
  } catch (error) {
    return { error: normalizeError(error, '无法访问小红书：') };
  }
}

async function resolveYoutubeShare(share) {
  await ensureVideoRules();
  if (share.videoId) {
    return {
      platform: 'youtube',
      kind: 'video',
      url: share.url,
      videoId: share.videoId,
      title: '',
    };
  }
  return { error: '无法解析 YouTube 链接' };
}

export async function resolveForumVideoShare(rawUrl) {
  const share = Link.extract(rawUrl);
  if (!share) return { error: '不是有效的抖音/B站/小红书/YouTube 链接' };

  const cached = await readVideoCache(share.url);
  // Signed Douyin CDN URLs can expire long before the general 30-day cache.
  // Resolve a fresh stream instead of replaying yesterday's cached URL.
  if (cached && !['xhs', 'douyin'].includes(share.platform)) return cached;

  let result;
  if (share.platform === 'douyin') result = await resolveDouyinShare(share);
  else if (share.platform === 'bilibili') result = await resolveBilibiliShare(share);
  else if (share.platform === 'xhs') result = await resolveXhsShare(share);
  else if (share.platform === 'youtube') result = await resolveYoutubeShare(share);
  else result = { error: '暂不支持该平台' };

  // Don't cache incomplete Douyin (no videoUrl) — sidepanel would keep falling back to popup.
  const cacheable =
    result &&
    !result.error &&
    !['xhs', 'douyin'].includes(share.platform) &&
    (share.platform !== 'douyin' || !!result.videoUrl);
  if (cacheable) await writeVideoCache(share.url, result);
  return result;
}

export function bootForumVideoBackground() {
  registerForumVideoContentScript().catch(() => {});
  ensureVideoRules().catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (
      changes[FORUM_VIDEO_ENABLED_KEY] ||
      changes[Sites?.ENABLED_KEY] ||
      changes[Sites?.SITE_ENABLED_KEY]
    ) {
      registerForumVideoContentScript().catch(() => {});
    }
  });

  if (chrome.permissions?.onAdded) {
    chrome.permissions.onAdded.addListener((perm) => {
      const origins = perm?.origins || [];
      if (
        origins.some((o) =>
          /hipda\.com|4d4y\.com|v2ex\.com|douyin|bilibili|b23\.tv|xiaohongshu|xhslink|youtube|youtu\.be/i.test(
            o,
          ),
        )
      ) {
        registerForumVideoContentScript().catch(() => {});
        ensureVideoRules().catch(() => {});
      }
    });
  }
  if (chrome.permissions?.onRemoved) {
    chrome.permissions.onRemoved.addListener((perm) => {
      const origins = perm?.origins || [];
      if (origins.some((o) => /hipda\.com|4d4y\.com|v2ex\.com/i.test(o))) {
        registerForumVideoContentScript().catch(() => {});
      }
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : msg;

    if (msg.type === 'forum-video:resolve') {
      const url = payload.url || msg.url;
      resolveForumVideoShare(url)
        .then((r) => sendResponse(r))
        .catch((err) => sendResponse({ error: String(err?.message || err) }));
      return true;
    }

    // Sidepanel <video> cannot follow redirects onto random CDN hosts — SW fetch can.
    if (msg.type === 'forum-video:fetch-media') {
      const url = String(payload.url || msg.url || '');
      if (!/^https?:\/\//i.test(url)) {
        sendResponse({ ok: false, error: 'bad_url' });
        return true;
      }
      const isXhs = /xhscdn\.com|xiaohongshu\.com|xhslink\./i.test(url);
      const referer = String(
        payload.referer ||
          msg.referer ||
          (isXhs ? 'https://www.xiaohongshu.com/' : 'https://www.iesdouyin.com/'),
      );
      const timeoutMs = Math.max(5000, Math.min(90000, Number(payload.timeout || msg.timeout) || 90000));
      (async () => {
        // Offscreen document fetches and returns an extension-origin blob URL,
        // avoiding Chrome runtime message size limits on large videos.
        try {
          if (chrome.offscreen?.createDocument && chrome.runtime?.getContexts) {
            const docUrl = chrome.runtime.getURL('offscreen.html');
            const ctxs = await chrome.runtime.getContexts({
              contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
              documentUrls: [docUrl],
            });
            if (!ctxs.length) {
              try {
                await chrome.offscreen.createDocument({
                  url: docUrl,
                  reasons: [chrome.offscreen.Reason.BLOBS],
                  justification: 'Fetch inline video and create an object URL',
                });
              } catch (e) {
                const after = await chrome.runtime.getContexts({
                  contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
                  documentUrls: [docUrl],
                });
                if (!after.length) throw e;
              }
              // Give the offscreen listener a tick to attach before messaging.
              await new Promise((r) => setTimeout(r, 50));
            }
            const r = await chrome.runtime.sendMessage({
              channel: 'lookon-xhs-offscreen',
              action: 'fetch-media',
              urls: [url],
              rounds: 1,
              timeout: timeoutMs,
              referer,
              allowHttp: true,
            });
            if (r?.ok && r.objectUrl) {
              sendResponse({ ok: true, objectUrl: r.objectUrl, type: r.type || 'video/mp4', size: r.size });
              return;
            }
          }
        } catch { /* fall through to direct SW fetch */ }
        await ensureVideoRules();
        const res = await fetch(url, {
          redirect: 'follow',
          cache: 'no-store',
          credentials: 'omit',
          headers: {
            accept: '*/*',
            referer,
          },
          signal: abortAfter(timeoutMs),
        });
        if (!(res.ok || res.status === 206)) {
          sendResponse({ ok: false, error: 'http_' + res.status });
          return;
        }
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 90 * 1024 * 1024) {
          sendResponse({ ok: false, error: 'too_large' });
          return;
        }
        sendResponse({
          ok: true,
          type: res.headers.get('content-type') || 'video/mp4',
          // Chrome runtime messaging uses JSON serialization, not structured clone.
          base64: (() => {
            const bytes = new Uint8Array(buf);
            let binary = '';
            for (let i = 0; i < bytes.length; i += 32768) {
              binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
            }
            return btoa(binary);
          })(),
        });
      })().catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }

    if (msg.type === 'forum-video:open-window') {
      const url = String(payload.url || msg.url || '');
      const width = Math.max(360, Number(payload.width || msg.width) || 560);
      const height = Math.max(320, Number(payload.height || msg.height) || 420);
      if (!url) {
        sendResponse({ ok: false, error: 'no_url' });
        return true;
      }
      (async () => {
        try {
          if (chrome.windows?.create) {
            const win = await chrome.windows.create({
              url,
              type: 'popup',
              width,
              height,
              focused: true,
            });
            sendResponse({ ok: true, windowId: win?.id, via: 'window' });
            return;
          }
          const tab = await chrome.tabs.create({ url, active: true });
          sendResponse({ ok: true, tabId: tab?.id, via: 'tab' });
        } catch (err) {
          try {
            const tab = await chrome.tabs.create({ url, active: true });
            sendResponse({ ok: true, tabId: tab?.id, via: 'tab' });
          } catch (err2) {
            sendResponse({ ok: false, error: String(err2?.message || err?.message || err2) });
          }
        }
      })();
      return true;
    }

    if (
      msg.type === 'forum-video:focus-page-player' ||
      msg.type === 'forum-video:play-floating'
    ) {
      const url = String(payload.url || msg.url || '');
      const videoId = String(payload.videoId || msg.videoId || '');
      const pageType =
        msg.type === 'forum-video:play-floating'
          ? 'forum-video:play-floating'
          : 'forum-video:focus-player';
      (async () => {
        try {
          const tabs = await chrome.tabs.query({
            url: [
              '*://*.4d4y.com/*',
              '*://4d4y.com/*',
              '*://*.hipda.com/*',
              '*://hipda.com/*',
              '*://*.v2ex.com/*',
              '*://v2ex.com/*',
            ],
          });
          const active = tabs.find((t) => t.active) || tabs[0];
          if (!active?.id) {
            sendResponse({ ok: false, error: 'no_forum_tab' });
            return;
          }
          const res = await chrome.tabs.sendMessage(active.id, {
            type: pageType,
            url,
            videoId,
            reason: payload.reason || msg.reason || '',
          });
          sendResponse(res || { ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }

    if (msg.type === 'forum-video:ensure-hosts') {
      ensureForumVideoHosts()
        .then(async (r) => {
          if (r.granted) {
            await setForumVideoEnabled(true);
            await registerForumVideoContentScript();
            await ensureVideoRules();
          }
          sendResponse(r);
        })
        .catch((err) => sendResponse({ ok: false, granted: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'forum-video:status') {
      Promise.all([hasForumVideoPageAccess(), hasForumVideoResolveAccess(), isForumVideoEnabled()])
        .then(([pageGranted, resolveGranted, enabled]) =>
          sendResponse({
            ok: true,
            granted: pageGranted,
            resolveGranted,
            enabled,
          }),
        )
        .catch(() => sendResponse({ ok: false }));
      return true;
    }

    if (msg.type === 'forum-video:set-enabled') {
      const on = !!(payload.enabled ?? msg.enabled);
      const alreadyGranted = !!(payload.alreadyGranted ?? msg.alreadyGranted);
      (async () => {
        if (on) {
          const r = await ensureForumVideoHosts({ alreadyGranted });
          if (!r.granted) {
            sendResponse({ ok: false, granted: false });
            return;
          }
          await ensureVideoRules();
        }
        await setForumVideoEnabled(on);
        await registerForumVideoContentScript();
        sendResponse({
          ok: true,
          enabled: on,
          granted: await hasForumVideoPageAccess(),
        });
      })().catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }

    if (msg.type === 'forum-video:register') {
      registerForumVideoContentScript()
        .then(async () =>
          sendResponse({
            ok: true,
            granted: await hasForumVideoPageAccess(),
            enabled: await isForumVideoEnabled(),
          }),
        )
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }
  });
}
