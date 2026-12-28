/**
 * Forum video embed — resolve short links / bangumi / XHS notes; register content scripts.
 */
import './forum-video-link.js';

const Link = globalThis.LookonForumVideo;

export const FORUM_VIDEO_SCRIPT_ID = 'lookon_forum_video';
export const FORUM_VIDEO_ENABLED_KEY = Link?.ENABLED_KEY || 'lookon_forum_video_enabled';

export const FORUM_VIDEO_PAGE_ORIGINS = [
  'https://www.hipda.com/*',
  'https://hipda.com/*',
  'https://*.hipda.com/*',
  'https://www.4d4y.com/*',
  'https://4d4y.com/*',
  'https://*.4d4y.com/*',
];

export const FORUM_VIDEO_RESOLVE_ORIGINS = [
  'https://*.douyin.com/*',
  'https://*.iesdouyin.com/*',
  'https://*.bilibili.com/*',
  'https://api.bilibili.com/*',
  'https://b23.tv/*',
  'https://*.xiaohongshu.com/*',
  'https://xhslink.cn/*',
  'https://xhslink.com/*',
  'https://*.xhscdn.com/*',
  'https://*.youtube.com/*',
  'https://youtu.be/*',
];

const MATCHES = FORUM_VIDEO_PAGE_ORIGINS.slice();
const FILES = ['src/forum-video/forum-video-link.js', 'src/forum-video/forum-video-card.js'];

// v2: invalidate entries that wrongly cached live room ids as video aweme ids
const VIDEO_CACHE_KEY = 'lookon_forum_video_cache_v2';
const VIDEO_CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
const VIDEO_CACHE_LIMIT = 200;

const XHS_MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const XHS_UA_RULE = 77301;
const XHS_REFERER_RULE = 77302;

let xhsRuleReady;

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
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [FORUM_VIDEO_SCRIPT_ID] }).catch(() => {});
  } catch {
    /* ignore */
  }
  if (!granted || !enabled) return;
  try {
    await chrome.scripting.registerContentScripts([
      {
        id: FORUM_VIDEO_SCRIPT_ID,
        matches: MATCHES,
        js: FILES,
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  } catch {
    /* ignore */
  }
  try {
    const tabs = await chrome.tabs.query({
      url: [
        '*://www.hipda.com/*',
        '*://hipda.com/*',
        '*://*.hipda.com/*',
        '*://www.4d4y.com/*',
        '*://4d4y.com/*',
        '*://*.4d4y.com/*',
      ],
    });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      try {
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

async function resolveDouyinShare(share) {
  if (share.kind === 'live' || Link.isDouyinLiveUrl?.(share.url)) {
    return douyinLiveError();
  }
  if (share.id) return { platform: 'douyin', id: share.id, kind: share.kind || 'video', url: share.url };

  let result = null;
  try {
    // Inspect 302 Location first — live shares go to webcast.amemv.com (may lack host permission).
    const head = await fetch(share.url, {
      redirect: 'manual',
      cache: 'no-store',
      credentials: 'omit',
      headers: { accept: 'text/html,application/xhtml+xml' },
      signal: abortAfter(12000),
    });
    const location = head.headers.get('location') || '';
    if (Link.isDouyinLiveUrl?.(location) || Link.isDouyinLiveUrl?.(head.url)) {
      return douyinLiveError();
    }

    let finalUrl = location || head.url || share.url;
    let html = '';

    if (location && /^https?:\/\//i.test(location) && !Link.isDouyinLiveUrl(location)) {
      const target = Link.extract(location);
      if (target && target.platform === 'douyin') {
        if (target.kind === 'live') return douyinLiveError();
        if (target.id) {
          return { platform: 'douyin', id: target.id, kind: target.kind || 'video', url: location };
        }
      }
      // Follow only onto douyin / iesdouyin hosts we already have permission for.
      try {
        const locHost = new URL(location).hostname;
        if (/(^|\.)(douyin|iesdouyin)\.com$/i.test(locHost)) {
          const followed = await fetch(location, {
            redirect: 'follow',
            cache: 'no-store',
            credentials: 'omit',
            headers: { accept: 'text/html,application/xhtml+xml' },
            signal: abortAfter(12000),
          });
          finalUrl = followed.url || location;
          if (Link.isDouyinLiveUrl?.(finalUrl)) return douyinLiveError();
          if (followed.ok) html = (await followed.text()).slice(0, 300000);
          const extracted = Link.extract(finalUrl);
          if (extracted && extracted.platform === 'douyin') {
            if (extracted.kind === 'live') return douyinLiveError();
            if (extracted.id) {
              return {
                platform: 'douyin',
                id: extracted.id,
                kind: extracted.kind || 'video',
                url: finalUrl,
              };
            }
          }
        }
      } catch {
        /* fall through to HTML / short-body parse */
      }
    }

    if (!html && head.ok) {
      html = (await head.text()).slice(0, 300000);
      // 302 bodies often only contain the Location as an <a href>
      const hrefMatch = html.match(/href=["'](https?:\/\/[^"']+)["']/i);
      if (hrefMatch && Link.isDouyinLiveUrl?.(hrefMatch[1])) return douyinLiveError();
    }

    if (!result && html) {
      // Prefer explicit aweme_id; avoid loose /video/ matches on unrelated hosts.
      const matched =
        html.match(/"aweme_id"\s*:\s*"(\d{6,})"/) ||
        (/\.douyin\.com|iesdouyin\.com/i.test(finalUrl) && html.match(/\/video\/(\d{6,})/));
      if (matched) {
        result = {
          platform: 'douyin',
          id: matched[1],
          kind: 'video',
          url: finalUrl || share.url,
        };
      }
    }
  } catch (error) {
    return { error: normalizeError(error, '无法访问抖音短链：') };
  }

  if (!result) return { error: '短链已失效，或作品已被删除' };
  return result;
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
        headers: { accept: 'text/html' },
        signal: abortAfter(12000),
      });
      const finalUrl = response.url || '';
      const target = Link.extract(finalUrl);
      if (!target || target.platform !== 'bilibili' || target.kind === 'short') {
        return { error: '无法解析 B 站短链' };
      }
      entry = target;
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

function parseXhsNote(html) {
  const start = html.indexOf('__INITIAL_STATE__');
  if (start < 0) return null;
  const end = html.indexOf('</script>', start);
  const chunk = html.slice(start, end < 0 ? undefined : end);
  const noteIndex = chunk.indexOf('"noteData"');
  if (noteIndex < 0) return null;
  const noteData = sliceStateObject(chunk, noteIndex);
  if (!noteData) return null;

  const type = (/"type":"(video|normal)"/.exec(noteData) || [])[1] || 'normal';
  const title = decodeJsonString((/"title":"((?:\\.|[^"\\])*)"/.exec(noteData) || [])[1] || '');
  const desc = decodeJsonString((/"desc":"((?:\\.|[^"\\])*)"/.exec(noteData) || [])[1] || '');
  const noteId = (/"noteId":"([0-9a-f]{24})"/.exec(noteData) || [])[1] || '';
  const videoUrl = decodeJsonString((/"masterUrl":"((?:\\.|[^"\\])*)"/.exec(noteData) || [])[1] || '');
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
  if (xhsRuleReady) return xhsRuleReady;
  xhsRuleReady = (async () => {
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
            initiatorDomains: ['4d4y.com', 'hipda.com'],
            resourceTypes: ['image', 'media', 'xmlhttprequest', 'other'],
          },
        });
      }
      if (!pending.length) return;
      await dnr.updateSessionRules({
        removeRuleIds: [XHS_UA_RULE, XHS_REFERER_RULE],
        addRules: pending,
      });
    } catch (error) {
      console.warn('[lookon] forum-video DNR failed', error && error.message);
    }
  })();
  try {
    await xhsRuleReady;
  } finally {
    xhsRuleReady = undefined;
  }
}

async function resolveXhsShare(share) {
  const originalUrl = share.url;
  let entry = share;
  try {
    await ensureVideoRules();
    const response = await fetch(entry.url, {
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'include',
      headers: { accept: 'text/html,application/xhtml+xml' },
      signal: abortAfter(15000),
    });
    const finalUrl = response.url || '';
    if (entry.kind === 'short') {
      const target = Link.extract(finalUrl);
      if (!target || target.platform !== 'xhs' || target.kind !== 'note') {
        return { error: '无法解析小红书短链' };
      }
      entry = target;
    }
    if (/\/login/i.test(finalUrl)) return { error: '小红书需要登录才能查看该笔记' };

    const note = parseXhsNote(await response.text());
    if (!note) return { error: '没能读取小红书笔记内容' };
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
  if (cached) return cached;

  let result;
  if (share.platform === 'douyin') result = await resolveDouyinShare(share);
  else if (share.platform === 'bilibili') result = await resolveBilibiliShare(share);
  else if (share.platform === 'xhs') result = await resolveXhsShare(share);
  else if (share.platform === 'youtube') result = await resolveYoutubeShare(share);
  else result = { error: '暂不支持该平台' };

  if (result && !result.error) await writeVideoCache(share.url, result);
  return result;
}

export function bootForumVideoBackground() {
  registerForumVideoContentScript().catch(() => {});
  ensureVideoRules().catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[FORUM_VIDEO_ENABLED_KEY]) {
      registerForumVideoContentScript().catch(() => {});
    }
  });

  if (chrome.permissions?.onAdded) {
    chrome.permissions.onAdded.addListener((perm) => {
      const origins = perm?.origins || [];
      if (
        origins.some((o) =>
          /hipda\.com|4d4y\.com|douyin|bilibili|b23\.tv|xiaohongshu|xhslink|youtube|youtu\.be/i.test(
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
      if (origins.some((o) => /hipda\.com|4d4y\.com/i.test(o))) {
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
