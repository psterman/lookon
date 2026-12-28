/**
 * Embed Douyin / Bilibili / Xiaohongshu / YouTube players under matching links on HiPDA posts.
 * Depends on forum-video-link.js (LookonForumVideo); short links resolved via background.
 */
(function () {
  'use strict';

  const api = globalThis.LookonForumVideo;
  if (!api || globalThis.__lookonForumVideoLoaded) return;
  globalThis.__lookonForumVideoLoaded = true;

  const ENABLED_KEY = api.ENABLED_KEY || 'lookon_forum_video_enabled';
  const CONTAINERS = [
    'div.postmessage',
    '[id^="postmessage_"]',
    'td.postcontent',
    '.postcontent',
    'td.t_f',
    '.t_msgfont',
    '.pcb',
    '.mainbox > div',
  ];
  const BLOCK_TAG_RE = /^(P|DIV|LI|ARTICLE|BLOCKQUOTE|SECTION|TD|DD|FIGURE)$/;
  const CELL_TAG_RE = /^(TD|TH)$/;
  const TABLE_TAG_RE = /^(TR|TBODY|THEAD|TFOOT|TABLE|CAPTION|COLGROUP)$/;
  const SKIP_SELECTOR = 'script,style,noscript,textarea,code,pre,.lookon-forum-video';
  const HINT_RE = /douyin|bilibili|b23\.tv|xiaohongshu|xhslink|youtube|youtu\.be/i;
  const MAX_FALLBACK_TEXT = 4000;
  const mounted = new WeakMap();

  function isEnabled(done) {
    try {
      chrome.storage.local.get(ENABLED_KEY, (obj) => {
        done(obj[ENABLED_KEY] !== false);
      });
    } catch {
      done(true);
    }
  }

  function ensureStyle() {
    if (document.getElementById('lookon-forum-video-style')) return;
    const style = document.createElement('style');
    style.id = 'lookon-forum-video-style';
    style.textContent = [
      '.lookon-forum-video{display:block;clear:both;float:none;margin:6px 0 10px;padding:8px;box-sizing:border-box;',
      'max-width:356px;background:#101010;',
      'border:1px solid #2c2c2c;border-radius:8px;color:#e8e8e8;font-size:13px;line-height:1.5;text-align:left;',
      'font-family:inherit;box-shadow:0 1px 4px rgba(0,0,0,.15)}',
      '.lookon-forum-video *{box-sizing:border-box}',
      '.lookon-forum-video-head{display:flex;align-items:center;gap:6px;margin:0 0 6px;font-size:12px;color:#d0d0d0}',
      '.lookon-forum-video-badge{flex:none;padding:0 5px;border-radius:3px;background:#fe2c55;color:#fff;',
      'font-size:11px;line-height:18px}',
      '.lookon-forum-video--bilibili .lookon-forum-video-badge{background:#00a1d6}',
      '.lookon-forum-video--xhs .lookon-forum-video-badge{background:#ff2442}',
      '.lookon-forum-video--youtube .lookon-forum-video-badge{background:#ff0000}',
      '.lookon-forum-video-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.lookon-forum-video-stage{position:relative;width:100%;height:740px;background:#000;',
      'border-radius:4px;overflow:hidden}',
      '.lookon-forum-video--bilibili,.lookon-forum-video--youtube{max-width:560px}',
      '.lookon-forum-video--bilibili .lookon-forum-video-stage,',
      '.lookon-forum-video--youtube .lookon-forum-video-stage{height:auto;aspect-ratio:16/9}',
      '.lookon-forum-video--xhs{max-width:460px}',
      '.lookon-forum-video--xhs .lookon-forum-video-stage{height:auto;background:#000}',
      '.lookon-forum-video-native{display:block;width:100%;height:auto;max-height:72vh;background:#000}',
      '.lookon-forum-video-image{display:block;width:100%;height:auto;max-height:560px;object-fit:contain;background:#000}',
      '.lookon-forum-video[data-state="loading"] .lookon-forum-video-stage,',
      '.lookon-forum-video[data-state="error"] .lookon-forum-video-stage,',
      '.lookon-forum-video[data-state="note"] .lookon-forum-video-stage{height:auto;min-height:64px;',
      'display:flex;align-items:center;justify-content:center;padding:14px 10px}',
      '.lookon-forum-video-frame{display:block;width:324px;max-width:100%;height:100%;margin:0 auto;border:0;',
      'background:#000}',
      '.lookon-forum-video--bilibili .lookon-forum-video-frame,',
      '.lookon-forum-video--youtube .lookon-forum-video-frame{width:100%}',
      '.lookon-forum-video-hint{margin:0;color:#b8b8b8;font-size:12px;text-align:center;word-break:break-all}',
      '.lookon-forum-video-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;',
      'margin-top:6px;font-size:12px;color:#a8a8a8}',
      '.lookon-forum-video-status{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#a8a8a8}',
      '.lookon-forum-video[data-state="error"] .lookon-forum-video-status{color:#ff8a8a}',
      '.lookon-forum-video-link{flex:none;color:#7fb2ff;text-decoration:none}',
      '.lookon-forum-video-link:hover{text-decoration:underline}',
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function findContainer(node) {
    const el = node.parentElement;
    if (!el) return null;
    for (let i = 0; i < CONTAINERS.length; i++) {
      const found = el.closest(CONTAINERS[i]);
      if (found) return found;
    }
    let block = el;
    while (block && block !== document.body && block.parentElement) {
      if (BLOCK_TAG_RE.test(block.tagName) && (block.textContent || '').length <= MAX_FALLBACK_TEXT) break;
      block = block.parentElement;
    }
    if (!block || block === document.body) return el;
    return block;
  }

  function hasFollowingContent(el) {
    let node = el.nextSibling;
    while (node) {
      if (node.nodeType === 3) {
        if (/\S/.test(node.nodeValue)) return true;
      } else {
        return true;
      }
      node = node.nextSibling;
    }
    return false;
  }

  function nextLineBreak(el) {
    let node = el.nextSibling;
    while (node) {
      if (node.nodeName === 'BR') return node;
      if (node.nodeType === 1) return null;
      node = node.nextSibling;
    }
    return null;
  }

  function insertAfterLine(el, card) {
    const br = nextLineBreak(el);
    if (br && hasFollowingContent(el)) {
      br.parentNode.insertBefore(card, br.nextSibling);
      return true;
    }
    let node = el;
    while (node && node.parentElement) {
      if (hasFollowingContent(node)) {
        node.parentNode.insertBefore(card, node.nextSibling);
        return true;
      }
      const parent = node.parentElement;
      if (CELL_TAG_RE.test(parent.tagName)) {
        parent.appendChild(card);
        return true;
      }
      if (TABLE_TAG_RE.test(parent.tagName)) return false;
      if (BLOCK_TAG_RE.test(parent.tagName)) {
        parent.insertAdjacentElement('afterend', card);
        return true;
      }
      node = parent;
    }
    return false;
  }

  function insertAtLink(card, node, share) {
    const el = node.parentElement;
    if (!el || share.index == null) return false;
    const text = node.nodeValue;
    const end = share.index + share.length;
    if (text.slice(share.index, end) !== share.raw) return false;

    const anchor = el.closest('a');
    if (anchor && anchor.textContent.indexOf(share.raw) >= 0) {
      return insertAfterLine(anchor, card);
    }

    const rest = node.splitText(end);
    const paragraph = el.closest('p');
    if (paragraph) {
      const whole = paragraph.textContent || '';
      const after = whole.slice(whole.indexOf(share.raw) + share.raw.length);
      if (!/\S/.test(after)) {
        paragraph.insertAdjacentElement('afterend', card);
        return true;
      }
    }
    const br = nextLineBreak(rest);
    if (br && /\S/.test(rest.nodeValue)) {
      br.parentNode.insertBefore(card, br.nextSibling);
      return true;
    }
    rest.parentNode.insertBefore(card, rest);
    return true;
  }

  function openLabel(platform) {
    if (platform === 'bilibili') return '在B站打开';
    if (platform === 'xhs') return '在小红书打开';
    if (platform === 'youtube') return '在 YouTube 打开';
    return '在抖音打开';
  }

  function createCard(share) {
    ensureStyle();
    const modifier =
      share.platform === 'bilibili'
        ? ' lookon-forum-video--bilibili'
        : share.platform === 'xhs'
          ? ' lookon-forum-video--xhs'
          : share.platform === 'youtube'
            ? ' lookon-forum-video--youtube'
            : '';
    const card = document.createElement('div');
    card.className = 'lookon-forum-video' + modifier;
    card.setAttribute('data-state', 'loading');

    const head = document.createElement('div');
    head.className = 'lookon-forum-video-head';
    const badge = document.createElement('span');
    badge.className = 'lookon-forum-video-badge';
    badge.textContent = api.platformLabel(share);
    const title = document.createElement('span');
    title.className = 'lookon-forum-video-title';
    head.appendChild(badge);
    head.appendChild(title);

    const stage = document.createElement('div');
    stage.className = 'lookon-forum-video-stage';
    const hint = document.createElement('p');
    hint.className = 'lookon-forum-video-hint';
    hint.textContent = '正在解析视频…';
    stage.appendChild(hint);

    const foot = document.createElement('div');
    foot.className = 'lookon-forum-video-foot';
    const status = document.createElement('span');
    status.className = 'lookon-forum-video-status';
    status.textContent = '正在解析分享链接';
    const link = document.createElement('a');
    link.className = 'lookon-forum-video-link';
    link.href = share.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = openLabel(share.platform);
    foot.appendChild(status);
    foot.appendChild(link);

    card.appendChild(head);
    card.appendChild(stage);
    card.appendChild(foot);
    return card;
  }

  function setStatus(card, text) {
    const status = card.querySelector('.lookon-forum-video-status');
    if (status) status.textContent = text;
  }

  function setTitle(card, text) {
    if (!text) return;
    const titleNode = card.querySelector('.lookon-forum-video-title');
    if (!titleNode) return;
    titleNode.textContent = text;
    titleNode.title = text;
  }

  function showError(card, message) {
    card.setAttribute('data-state', 'error');
    const hint = card.querySelector('.lookon-forum-video-hint');
    if (hint) hint.textContent = message || '无法解析该视频链接。';
    setStatus(card, message || '解析失败');
  }

  function showXhs(card, info) {
    const stage = card.querySelector('.lookon-forum-video-stage');
    const hint = card.querySelector('.lookon-forum-video-hint');
    if (hint) hint.remove();
    stage.textContent = '';
    setTitle(card, info.title || '');
    if (info.noteId) card.setAttribute('data-vid', info.noteId);

    if (info.kind === 'video' && info.videoUrl) {
      card.setAttribute('data-state', 'ready');
      const video = document.createElement('video');
      video.className = 'lookon-forum-video-native';
      video.controls = true;
      video.preload = 'metadata';
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.src = info.videoUrl;
      if (info.cover) video.poster = info.cover;
      video.addEventListener('error', () => {
        showError(card, '视频加载失败，请点击“在小红书打开”查看');
      });
      stage.appendChild(video);
      setStatus(card, '点击播放键播放（声音已开启）');
      return;
    }

    card.setAttribute('data-state', 'note');
    if (info.cover) {
      const image = document.createElement('img');
      image.className = 'lookon-forum-video-image';
      image.loading = 'lazy';
      image.alt = info.title || '小红书笔记';
      image.setAttribute('referrerpolicy', 'no-referrer');
      image.src = info.cover;
      image.addEventListener('error', () => {
        image.remove();
      });
      stage.appendChild(image);
      setStatus(card, '图文笔记，点击“在小红书打开”查看全文');
    } else {
      const noteHint = document.createElement('p');
      noteHint.className = 'lookon-forum-video-hint';
      noteHint.textContent = '该笔记是图文内容，没有可播放的视频。';
      stage.appendChild(noteHint);
      setStatus(card, '图文笔记');
    }
  }

  function showPlayer(card, share, info) {
    if (share.platform === 'xhs') {
      showXhs(card, info);
      return;
    }
    if (info.kind === 'live' || api.isDouyinLiveUrl?.(info.url) || api.isDouyinLiveUrl?.(share.url)) {
      showError(card, api.LIVE_UNSUPPORTED || '这是抖音直播链接，暂不支持内嵌播放，请点击「在抖音打开」');
      return;
    }
    if (info.kind === 'note') {
      card.setAttribute('data-state', 'note');
      const noteHint = card.querySelector('.lookon-forum-video-hint');
      if (noteHint) noteHint.textContent = '该分享是图文作品，暂不支持内嵌播放，可点击下方链接查看。';
      setStatus(card, '图文作品');
      return;
    }

    const src = api.playerUrl(info);
    if (!src) {
      showError(card, '暂不支持该视频链接');
      return;
    }

    const stage = card.querySelector('.lookon-forum-video-stage');
    const hint = card.querySelector('.lookon-forum-video-hint');
    if (hint) hint.remove();
    stage.textContent = '';

    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;inset:0;';
    const frame = document.createElement('iframe');
    frame.className = 'lookon-forum-video-frame';
    frame.src = src;
    frame.title =
      share.platform === 'bilibili'
        ? 'B站视频'
        : share.platform === 'youtube'
          ? 'YouTube 视频'
          : '抖音视频';
    frame.setAttribute('allow', 'fullscreen; encrypted-media; picture-in-picture');
    frame.setAttribute('allowfullscreen', '');
    frame.setAttribute('referrerpolicy', 'unsafe-url');
    frame.setAttribute('frameborder', '0');
    box.appendChild(frame);
    stage.appendChild(box);

    card.setAttribute('data-state', 'ready');
    card.setAttribute(
      'data-vid',
      info.id || info.bvid || info.aid || info.noteId || info.videoId || '',
    );

    if (share.platform === 'bilibili' || share.platform === 'youtube') {
      setTitle(card, info.title || '');
    } else if (share.author || share.desc) {
      setTitle(card, [share.author && '作者：' + share.author, share.desc].filter(Boolean).join(' · '));
    }

    setStatus(card, '点击视频中的播放键播放（声音已开启）');
  }

  function resolve(share, done) {
    if (!api.needsResolve(share)) {
      done(share);
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: 'forum-video:resolve', url: share.url }, (response) => {
        if (chrome.runtime.lastError) {
          done({ error: '解析失败：' + chrome.runtime.lastError.message });
          return;
        }
        done(response || { error: '解析失败：后台没有响应' });
      });
    } catch (error) {
      done({ error: '解析失败：' + (error.message || '扩展已失效，请刷新页面') });
    }
  }

  function mount(share, node, copiedText) {
    const container = findContainer(node);
    if (!container) return;

    let keys = mounted.get(container);
    if (!keys) {
      keys = Object.create(null);
      mounted.set(container, keys);
    }
    if (keys[share.url]) return;
    keys[share.url] = true;

    let copy = api.parseShareCopy(copiedText);
    if (!copy.author) copy = api.parseShareCopy(container.textContent || '');
    const card = createCard(share);
    if (!insertAtLink(card, node, share)) container.appendChild(card);

    resolve(share, (info) => {
      if (!info || info.error) {
        showError(card, info && info.error);
        return;
      }
      const vid = info.id || info.bvid || info.aid || info.noteId || info.videoId || '';
      if (vid) card.setAttribute('data-vid', vid);
      const scope = card.parentElement || container;
      if (vid) {
        const safeVid = String(vid).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const same = scope.querySelectorAll('.lookon-forum-video[data-vid="' + safeVid + '"]');
        for (let i = 0; i < same.length; i++) {
          if (same[i] !== card) same[i].remove();
        }
      }
      showPlayer(
        card,
        { platform: share.platform, author: copy.author, desc: copy.desc, url: share.url },
        info,
      );
    });
  }

  function scan() {
    if (!document.body) return;

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const value = node.nodeValue;
        if (!value || !HINT_RE.test(value)) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent || parent.closest(SKIP_SELECTOR)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const nodes = [];
    let current;
    while ((current = walker.nextNode())) nodes.push(current);

    nodes.forEach((node) => {
      const text = node.nodeValue;
      const shares = api.findInText(text);
      shares.sort((a, b) => b.index - a.index);
      shares.forEach((share) => {
        mount(share, node, text);
      });
    });
  }

  function start() {
    isEnabled((enabled) => {
      if (!enabled) return;
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', scan, { once: true });
      } else {
        scan();
      }
    });
  }

  window.addEventListener(
    'load',
    () => {
      isEnabled((enabled) => {
        if (enabled) setTimeout(scan, 800);
      });
    },
    { once: true },
  );

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[ENABLED_KEY]) return;
    if (changes[ENABLED_KEY].newValue === false) {
      document.querySelectorAll('.lookon-forum-video').forEach((el) => el.remove());
      return;
    }
    scan();
  });

  start();
})();
