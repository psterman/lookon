/**
 * Forum video link parse — Douyin / Bilibili / Xiaohongshu / YouTube.
 * Pure logic (no DOM / chrome.*). globalThis.LookonForumVideo for content scripts + tests.
 */
(function (root) {
  'use strict';

  // ---------- Douyin ----------
  // Include webcast.amemv.com — live share short links redirect there.
  const DOUYIN_HOST_RE = /(^|\.)(douyin|iesdouyin)\.com$/i;
  const DOUYIN_LIVE_HOST_RE = /(^|\.)(amemv)\.com$/i;
  const DOUYIN_LIVE_URL_RE =
    /(?:webcast\.amemv\.com|live\.douyin\.com|(?:www\.)?douyin\.com\/live\/|\/webcast\/(?:reflow|room)\/)/i;
  const DOUYIN_LINK_RE = new RegExp(
    '(?:https?:\\/\\/)?(?:' +
      'v\\.douyin\\.com\\/[A-Za-z0-9_-]+\\/?' +
      '|(?:(?:www|m)\\.)?(?:douyin|iesdouyin)\\.com\\/(?:share\\/)?(?:video|note|slides)\\/\\d+\\/?' +
      '|(?:(?:www|m)\\.)?douyin\\.com\\/live\\/\\d+' +
      '|(?:(?:www|m)\\.)?douyin\\.com\\/[^\\s"\'<>]*[?&](?:modal_id|vid)=\\d+' +
      ')',
    'gi',
  );

  // ---------- Bilibili ----------
  const BILI_HOST_RE = /(^|\.)(bilibili\.com|b23\.tv)$/i;
  const BILI_LINK_RE = new RegExp(
    '(?:https?:\\/\\/)?(?:' +
      'b23\\.tv\\/[A-Za-z0-9]+' +
      '|(?:(?:www|m)\\.)?bilibili\\.com\\/video\\/(?:BV[0-9A-Za-z]{10}|av\\d+)(?:\\?[^\\s"\'<>]*)?' +
      '|(?:(?:www|m)\\.)?bilibili\\.com\\/bangumi\\/play\\/(?:ep|ss)\\d+(?:\\?[^\\s"\'<>]*)?' +
      ')',
    'gi',
  );

  // ---------- Xiaohongshu ----------
  const XHS_HOST_RE = /(^|\.)(xiaohongshu\.com|xhslink\.cn|xhslink\.com)$/i;
  const XHS_LINK_RE = new RegExp(
    '(?:https?:\\/\\/)?(?:' +
      'xhslink\\.(?:cn|com)\\/[A-Za-z0-9/_-]+' +
      '|(?:(?:www|m)\\.)?xiaohongshu\\.com\\/(?:explore|discovery\\/item)\\/[0-9a-f]{24}(?:\\?[^\\s"\'<>]*)?' +
      ')',
    'gi',
  );

  // ---------- YouTube ----------
  const YT_HOST_RE = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i;
  const YT_LINK_RE = new RegExp(
    '(?:https?:\\/\\/)?(?:' +
      '(?:(?:www|m|music)\\.)?youtube\\.com\\/(?:watch\\?[^\\s"\'<>]*v=|shorts\\/|embed\\/|live\\/)[A-Za-z0-9_-]{6,}' +
      '|youtu\\.be\\/[A-Za-z0-9_-]{6,}' +
      '|(?:www\\.)?youtube-nocookie\\.com\\/embed\\/[A-Za-z0-9_-]{6,}' +
      ')(?:[?#][^\\s"\'<>]*)?',
    'gi',
  );

  const TRAILING_PUNCTUATION_RE = /[.,;:!?'")\]}，。；：、！？）】》”’…]+$/;
  const HINT_RE = /douyin|bilibili|b23\.tv|xiaohongshu|xhslink|youtube|youtu\.be/i;

  function normalize(raw) {
    if (!raw) return null;
    let value = String(raw).trim();
    if (!value) return null;
    value = value.replace(TRAILING_PUNCTUATION_RE, '');
    if (!/^https?:\/\//i.test(value)) {
      if (
        !/^(?:[a-z0-9-]+\.)+(?:douyin|iesdouyin|bilibili|b23|youtube)\.(?:com|tv)/i.test(value) &&
        !/^(?:[a-z0-9-]+\.)*(?:xiaohongshu\.com|xhslink\.(?:cn|com)|youtu\.be)/i.test(value)
      ) {
        return null;
      }
      value = 'https://' + value;
    }
    let url;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (
      !DOUYIN_HOST_RE.test(url.hostname) &&
      !DOUYIN_LIVE_HOST_RE.test(url.hostname) &&
      !BILI_HOST_RE.test(url.hostname) &&
      !XHS_HOST_RE.test(url.hostname) &&
      !YT_HOST_RE.test(url.hostname)
    ) {
      return null;
    }
    return url;
  }

  function isDouyinLiveUrl(raw) {
    return DOUYIN_LIVE_URL_RE.test(String(raw || ''));
  }

  function extractDouyin(url) {
    const href = url.href;
    let id = null;
    let kind = 'video';

    // Live room / webcast reflow — open.douyin.com/player cannot embed these.
    if (isDouyinLiveUrl(href) || /\/live\/(\d{6,})/i.test(url.pathname)) {
      const room =
        (/\/(?:live|reflow|room)\/(\d{6,})/i.exec(url.pathname) || [])[1] || null;
      return {
        platform: 'douyin',
        url: href,
        kind: 'live',
        id: room,
        short: false,
      };
    }

    const pathMatch = /\/(?:share\/)?(video|note|slides)\/(\d{6,})/i.exec(href);
    const modalMatch = /[?&](?:modal_id|vid)=(\d{6,})/i.exec(href);
    if (pathMatch) {
      id = pathMatch[2];
      if (pathMatch[1].toLowerCase() !== 'video') kind = 'note';
    } else if (modalMatch) {
      id = modalMatch[1];
    }

    const isShort = /^v\.douyin\.com$/i.test(url.hostname);
    return {
      platform: 'douyin',
      url: href,
      kind,
      id,
      short: Boolean(isShort && !id),
    };
  }

  function extractBilibili(url) {
    const href = url.href;
    const host = url.hostname.toLowerCase();

    if (host === 'b23.tv') {
      const code = url.pathname.replace(/^\//, '');
      if (!/^[A-Za-z0-9]+$/.test(code)) return null;
      return { platform: 'bilibili', url: href, kind: 'short', short: true, code };
    }

    const videoMatch = /\/video\/(BV[0-9A-Za-z]{10}|av(\d+))/i.exec(url.pathname);
    if (videoMatch) {
      const entry = {
        platform: 'bilibili',
        url: href,
        kind: 'video',
        page: Number(url.searchParams.get('p')) || 1,
      };
      if (/^BV/i.test(videoMatch[1])) entry.bvid = videoMatch[1];
      else entry.aid = videoMatch[2];
      return entry;
    }

    const bangumiMatch = /\/bangumi\/play\/(ep|ss)(\d+)/i.exec(url.pathname);
    if (bangumiMatch) {
      const isEpisode = bangumiMatch[1].toLowerCase() === 'ep';
      return {
        platform: 'bilibili',
        url: href,
        kind: isEpisode ? 'bangumi-episode' : 'bangumi-season',
        epId: isEpisode ? bangumiMatch[2] : null,
        seasonId: isEpisode ? null : bangumiMatch[2],
      };
    }

    return null;
  }

  function extractXhs(url) {
    const href = url.href;
    const host = url.hostname.toLowerCase();

    if (host === 'xhslink.cn' || host === 'xhslink.com') {
      const code = url.pathname.replace(/^\//, '').replace(/\/$/, '');
      if (!/^[A-Za-z0-9/_-]+$/.test(code)) return null;
      return { platform: 'xhs', url: href, kind: 'short', short: true, code };
    }

    const match = /\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i.exec(url.pathname);
    if (!match) return null;
    return {
      platform: 'xhs',
      url: href,
      kind: 'note',
      noteId: match[1],
      title: '',
    };
  }

  function extractYoutube(url) {
    const href = url.href;
    const host = url.hostname.toLowerCase();
    let id = '';

    if (host === 'youtu.be') {
      id = (url.pathname.split('/')[1] || '').split('?')[0];
    } else {
      id =
        url.searchParams.get('v') ||
        (/\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{6,})/i.exec(url.pathname) || [])[1] ||
        '';
    }
    if (!/^[A-Za-z0-9_-]{6,}$/.test(id)) return null;
    return {
      platform: 'youtube',
      url: href,
      kind: 'video',
      videoId: id,
    };
  }

  function extract(raw) {
    const url = normalize(raw);
    if (!url) return null;
    if (DOUYIN_HOST_RE.test(url.hostname) || DOUYIN_LIVE_HOST_RE.test(url.hostname)) {
      return extractDouyin(url);
    }
    if (BILI_HOST_RE.test(url.hostname)) return extractBilibili(url);
    if (XHS_HOST_RE.test(url.hostname)) return extractXhs(url);
    if (YT_HOST_RE.test(url.hostname)) return extractYoutube(url);
    return null;
  }

  function scanLinks(re, text, seen, out) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(text)) !== null) {
      const info = extract(match[0]);
      if (!info) continue;
      if (seen[info.url]) continue;
      seen[info.url] = true;
      info.index = match.index;
      info.length = match[0].length;
      info.raw = match[0];
      out.push(info);
    }
  }

  function findInText(text) {
    const found = [];
    if (!text) return found;
    if (!HINT_RE.test(text)) return found;
    const seen = Object.create(null);
    scanLinks(DOUYIN_LINK_RE, text, seen, found);
    scanLinks(BILI_LINK_RE, text, seen, found);
    scanLinks(XHS_LINK_RE, text, seen, found);
    scanLinks(YT_LINK_RE, text, seen, found);
    found.sort((a, b) => a.index - b.index);
    return found;
  }

  function playerUrl(entry) {
    if (!entry) return null;
    if (entry.platform === 'douyin') {
      // open.douyin.com/player frequently returns unknown_type — never iframe it.
      // Playback uses resolved videoUrl via <video> (see forum-video-background).
      return null;
    }
    if (entry.platform === 'bilibili') {
      const base =
        'https://player.bilibili.com/player.html?autoplay=0&danmaku=0&high_quality=1&as_wide=1';
      if (entry.aid && entry.cid) {
        return base + '&aid=' + encodeURIComponent(entry.aid) + '&cid=' + encodeURIComponent(entry.cid);
      }
      if (entry.bvid) return base + '&bvid=' + encodeURIComponent(entry.bvid) + '&page=' + (entry.page || 1);
      return null;
    }
    if (entry.platform === 'youtube') {
      if (!entry.videoId) return null;
      // Sidepanel rewrites Referer via DNR (chrome-extension:// → Error 150 otherwise).
      return (
        'https://www.youtube.com/embed/' +
        encodeURIComponent(entry.videoId) +
        '?rel=0&modestbranding=1&playsinline=1'
      );
    }
    return null;
  }

  function needsResolve(entry) {
    if (!entry) return true;
    if (entry.platform === 'douyin') {
      // Live: no resolve. Otherwise always resolve for play_addr → <video> (iframe is broken).
      if (entry.kind === 'live') return false;
      return true;
    }
    if (entry.platform === 'bilibili') return !(entry.bvid || (entry.aid && entry.cid));
    if (entry.platform === 'youtube') return !entry.videoId;
    return true; // xhs always
  }

  function platformLabel(entry) {
    if (!entry) return '抖音';
    if (entry.platform === 'bilibili') return 'B站';
    if (entry.platform === 'xhs') return '小红书';
    if (entry.platform === 'youtube') return 'YouTube';
    return '抖音';
  }

  /** Stable key so youtu.be / watch?v= and short/full Douyin links don't double-mount. */
  function dedupeKey(entry) {
    if (!entry) return '';
    if (entry.platform === 'youtube' && entry.videoId) return 'yt:' + entry.videoId;
    if (entry.platform === 'douyin' && entry.id) return 'dy:' + entry.id;
    if (entry.platform === 'douyin') {
      try {
        const u = new URL(String(entry.url || ''));
        if (/^v\.douyin\.com$/i.test(u.hostname)) {
          const code = u.pathname.replace(/\//g, '').toLowerCase();
          if (code) return 'dy:short:' + code;
        }
      } catch {
        /* fall through */
      }
    }
    if (entry.platform === 'bilibili' && entry.bvid) return 'bv:' + entry.bvid;
    if (entry.platform === 'bilibili' && entry.aid) return 'av:' + entry.aid;
    if (entry.platform === 'bilibili' && entry.kind === 'short' && entry.code) {
      return 'b23:' + String(entry.code).toLowerCase();
    }
    if (entry.platform === 'xhs' && entry.noteId) return 'xhs:' + entry.noteId;
    let url = String(entry.url || '')
      .trim()
      .replace(/\/+$/, '')
      .split('#')[0];
    try {
      const u = new URL(url);
      u.search = '';
      if (u.protocol === 'http:') u.protocol = 'https:';
      url = u.href.replace(/\/+$/, '');
    } catch {
      /* keep */
    }
    return (entry.platform || 'x') + ':' + url.toLowerCase();
  }

  function parseShareCopy(text) {
    if (!text) return { author: '', desc: '' };
    const authorMatch = /【([^】]{1,40})的作品】/.exec(text);
    const author = authorMatch ? authorMatch[1].trim() : '';
    let desc = '';
    if (authorMatch) {
      const rest = text.slice(authorMatch.index + authorMatch[0].length);
      desc = rest.split(/\s*(?:https?:\/\/|复制此链接|复制打开抖音)/)[0].trim();
    }
    return { author, desc };
  }

  const api = {
    ENABLED_KEY: 'lookon_forum_video_enabled',
    LIVE_UNSUPPORTED: '这是抖音直播链接，暂不支持内嵌播放，请点击「在抖音打开」',
    normalize,
    extract,
    findInText,
    playerUrl,
    needsResolve,
    platformLabel,
    dedupeKey,
    parseShareCopy,
    isDouyinLiveUrl,
  };

  root.LookonForumVideo = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
