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
    // V2EX topic / reply bodies
    '.topic_content',
    '.reply_content',
    '.markdown_body',
    '#Main .cell',
  ];
  const BLOCK_TAG_RE = /^(P|DIV|LI|ARTICLE|BLOCKQUOTE|SECTION|TD|DD|FIGURE)$/;
  const CELL_TAG_RE = /^(TD|TH)$/;
  const TABLE_TAG_RE = /^(TR|TBODY|THEAD|TFOOT|TABLE|CAPTION|COLGROUP)$/;
  const SKIP_SELECTOR = 'script,style,noscript,textarea,code,pre,.lookon-forum-video';
  const HINT_RE = /douyin|bilibili|b23\.tv|xiaohongshu|xhslink|youtube|youtu\.be/i;
  const MAX_FALLBACK_TEXT = 4000;
  // Document-level keys (not per-container) — Discuz nests the same URL under different wrappers.
  const mountedKeys = globalThis.__lookonForumVideoKeys || (globalThis.__lookonForumVideoKeys = Object.create(null));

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
      '.lookon-forum-video-focus{outline:2px solid #fe2c55;outline-offset:2px}',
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
    if (share.platform) card.setAttribute('data-platform', share.platform);
    if (share.url) card.setAttribute('data-url', share.url);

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

  function showDouyin(card, share, info) {
    const stage = card.querySelector('.lookon-forum-video-stage');
    const hint = card.querySelector('.lookon-forum-video-hint');
    if (hint) hint.remove();
    stage.textContent = '';
    setTitle(card, info.title || share.desc || '');
    if (info.id) card.setAttribute('data-vid', info.id);
    card.setAttribute('data-state', 'ready');

    const open = card.querySelector('.lookon-forum-video-link');
    if (open && (info.watchUrl || info.url)) {
      open.href = info.watchUrl || info.url;
    }

    // Never use open.douyin.com/player — it frequently shows unknown_type.
    if (info.videoUrl || info.playUrl) {
      const video = document.createElement('video');
      video.className = 'lookon-forum-video-native';
      video.controls = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'metadata';
      video.src = info.videoUrl || info.playUrl;
      if (info.cover) video.poster = info.cover;
      let retried = false;
      video.addEventListener('error', async () => {
        if (retried) {
          showError(card, '直链播放失败，请点击「在抖音打开」');
          return;
        }
        retried = true;
        setStatus(card, '正在使用侧栏代理加载…');
        try {
          const res = await chrome.runtime.sendMessage({
            type: 'forum-video:fetch-media',
            payload: { url: info.videoUrl || info.playUrl, referer: 'https://www.iesdouyin.com/' },
          });
          let localUrl = res?.objectUrl || '';
          if (localUrl) {
            const blob = await fetch(localUrl).then((r) => r.blob());
            localUrl = URL.createObjectURL(blob);
          } else if (res?.base64) {
            const raw = atob(res.base64); const bytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
            localUrl = URL.createObjectURL(new Blob([bytes], { type: res.type || 'video/mp4' }));
          }
          if (!localUrl) throw new Error(res?.error || '代理加载失败');
          video.src = localUrl;
          video.load();
          setStatus(card, '点击播放');
        } catch {
          showError(card, '视频加载失败，请点击「在抖音打开」');
        }
      });
      stage.appendChild(video);
      setStatus(card, '点击播放键播放');
      return;
    }

    if (info.cover) {
      const image = document.createElement('img');
      image.className = 'lookon-forum-video-image';
      image.loading = 'lazy';
      image.alt = info.title || '抖音视频';
      image.setAttribute('referrerpolicy', 'no-referrer');
      image.src = info.cover;
      stage.appendChild(image);
    } else {
      const noteHint = document.createElement('p');
      noteHint.className = 'lookon-forum-video-hint';
      noteHint.textContent = '抖音内嵌播放器不可用，请点击「在抖音打开」观看';
      stage.appendChild(noteHint);
    }
    setStatus(card, '请点击「在抖音打开」观看');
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

    if (share.platform === 'douyin') {
      showDouyin(card, share, info);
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
          : '视频';
    frame.setAttribute('allow', 'fullscreen; encrypted-media; picture-in-picture');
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
    // Douyin always resolve so we can fetch cover / direct play URL (iframe is broken).
    if (!api.needsResolve(share) && share.platform !== 'douyin') {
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

  function markMounted(share, extraId) {
    const key = api.dedupeKey ? api.dedupeKey(share) : share.url;
    if (key) mountedKeys[key] = true;
    if (share.url) mountedKeys['url:' + share.url] = true;
    if (extraId) {
      const prefix =
        share.platform === 'youtube'
          ? 'yt:'
          : share.platform === 'bilibili'
            ? 'bv:'
            : share.platform === 'xhs'
              ? 'xhs:'
              : 'dy:';
      mountedKeys[prefix + extraId] = true;
    }
  }

  function alreadyMounted(share) {
    const key = api.dedupeKey ? api.dedupeKey(share) : '';
    if (key && mountedKeys[key]) return true;
    if (share.url && mountedKeys['url:' + share.url]) return true;
    if (share.url) {
      const esc = share.url.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      if (document.querySelector('.lookon-forum-video[data-url="' + esc + '"]')) return true;
    }
    if (share.id || share.videoId || share.bvid || share.noteId) {
      const vid = String(share.id || share.videoId || share.bvid || share.noteId);
      const safe = vid.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      if (document.querySelector('.lookon-forum-video[data-vid="' + safe + '"]')) return true;
    }
    return false;
  }

  function pruneDuplicateCards() {
    const seen = Object.create(null);
    const shortDyParent = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
    const cards = Array.from(document.querySelectorAll('.lookon-forum-video'));
    for (const card of cards) {
      const platform = card.getAttribute('data-platform') || '';
      const vid = card.getAttribute('data-vid') || '';
      const url = card.getAttribute('data-url') || '';
      const key = (vid && 'vid:' + vid) || (url && 'url:' + url) || '';
      if (key) {
        if (seen[key]) {
          card.remove();
          continue;
        }
        seen[key] = true;
      }
      // Unresolved Douyin shorts often appear as short + full URL in one post —
      // keep a single Douyin card per post container until ids resolve.
      if (platform === 'douyin' && !vid && shortDyParent) {
        const parent =
          card.closest('[id^="postmessage_"], td.t_f, .t_f, .pcb, .pct, .topic_content, .reply_content, .markdown_body, .cell') ||
          card.parentElement;
        if (parent) {
          if (shortDyParent.has(parent)) {
            card.remove();
            continue;
          }
          shortDyParent.add(parent);
        }
      }
    }
  }

  function mount(share, node, copiedText) {
    const container = findContainer(node);
    if (!container) return;
    if (alreadyMounted(share)) return;
    // Same post: don't mount a second unresolved Douyin while one is already loading.
    if (share.platform === 'douyin' && !share.id) {
      const post =
        (node.parentElement &&
          node.parentElement.closest('[id^="postmessage_"], td.t_f, .t_f, .pcb, .pct, .topic_content, .reply_content, .markdown_body, .cell')) ||
        container;
      if (post && post.querySelector('.lookon-forum-video[data-platform="douyin"]')) return;
    }
    markMounted(share);

    let copy = api.parseShareCopy(copiedText);
    if (!copy.author) copy = api.parseShareCopy(container.textContent || '');
    const card = createCard(share);
    if (!insertAtLink(card, node, share)) container.appendChild(card);

    resolve(share, (info) => {
      if (!card.isConnected) return;
      if (!info || info.error) {
        showError(card, info && info.error);
        return;
      }
      const vid = info.id || info.bvid || info.aid || info.noteId || info.videoId || '';
      if (vid) {
        card.setAttribute('data-vid', vid);
        markMounted(share, vid);
        const safeVid = String(vid).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const same = document.querySelectorAll('.lookon-forum-video[data-vid="' + safeVid + '"]');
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

  function scanAnchors() {
    // V2EX / markdown often put the share only in href while link text is
    // "视频" / truncated — text-node scan alone misses those.
    const anchors = document.querySelectorAll('a[href]');
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      if (!anchor || anchor.closest(SKIP_SELECTOR)) continue;
      const href = anchor.getAttribute('href') || anchor.href || '';
      if (!href || !HINT_RE.test(href)) continue;
      const share = api.extract(href);
      if (!share) continue;
      mount(share, anchor, href + '\n' + (anchor.textContent || ''));
    }
  }

  function scanEmbeds() {
    // V2EX auto-embeds YouTube as iframe.embedded_video — no text/anchor left.
    const frames = document.querySelectorAll(
      'iframe.embedded_video[src], iframe.embedded_video[data-src], .embedded_video_wrapper iframe[src], .embedded_video_wrapper iframe[data-src], iframe[src*="youtube.com/embed/"], iframe[src*="youtube-nocookie.com/embed/"], iframe[src*="player.bilibili.com"]',
    );
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      if (!frame || frame.closest(SKIP_SELECTOR + ', .lookon-forum-video')) continue;
      const src = frame.getAttribute('src') || frame.getAttribute('data-src') || frame.src || '';
      if (!src || !HINT_RE.test(src)) continue;
      const share = api.extract(src);
      if (!share) continue;
      // Mount after the wrapper so we don't nest inside the native iframe box.
      const host =
        frame.closest('.embedded_video_wrapper, .topic_content, .reply_content, .markdown_body, .pcb, .t_f') ||
        frame.parentElement ||
        frame;
      mount(share, host, src);
    }
  }

  function scan() {
    if (!document.body) return;
    pruneDuplicateCards();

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
    scanAnchors();
    scanEmbeds();
    pruneDuplicateCards();
  }

  let scanTimer = 0;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = 0;
      isEnabled((enabled) => {
        if (enabled) scan();
      });
    }, 400);
  }

  /** True when a mutation is only our own player UI (must not re-enter scan). */
  function isSelfVideoMutation(rec) {
    const root =
      rec.target?.nodeType === 1
        ? rec.target
        : rec.target?.parentElement;
    if (root?.closest?.('.lookon-forum-video, .lookon-forum-video-float, #lookon-forum-video-style, #lookon-forum-video-float-style')) {
      return true;
    }
    const nodes = [];
    if (rec.addedNodes?.length) nodes.push(...rec.addedNodes);
    if (rec.removedNodes?.length) nodes.push(...rec.removedNodes);
    if (!nodes.length) return false;
    return nodes.every((n) => {
      if (n.nodeType === 3) {
        return !!n.parentElement?.closest?.(
          '.lookon-forum-video, .lookon-forum-video-float',
        );
      }
      if (n.nodeType !== 1) return true;
      return (
        n.matches?.('.lookon-forum-video, .lookon-forum-video-float, #lookon-forum-video-style, #lookon-forum-video-float-style') ||
        !!n.closest?.('.lookon-forum-video, .lookon-forum-video-float') ||
        !!n.querySelector?.('.lookon-forum-video, .lookon-forum-video-float')
      );
    });
  }

  function watchDom() {
    if (globalThis.__lookonForumVideoObserver || typeof MutationObserver !== 'function') return;
    try {
      const observer = new MutationObserver((records) => {
        for (let i = 0; i < records.length; i++) {
          const rec = records[i];
          // Mounting / resolving our own cards must not re-trigger scan — that
          // remounted players and made the 播放 control flicker.
          if (isSelfVideoMutation(rec)) continue;
          if (rec.type === 'childList' && (rec.addedNodes?.length || rec.removedNodes?.length)) {
            scheduleScan();
            return;
          }
          if (rec.type === 'characterData' && HINT_RE.test(rec.target?.nodeValue || '')) {
            scheduleScan();
            return;
          }
        }
      });
      observer.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      globalThis.__lookonForumVideoObserver = observer;
    } catch {
      /* ignore */
    }
  }

  function focusPlayer(url, videoId) {
    const cards = Array.from(document.querySelectorAll('.lookon-forum-video'));
    const urlStr = String(url || '');
    const idStr = String(videoId || '');
    let card =
      (urlStr &&
        cards.find((el) => {
          const dataUrl = el.getAttribute('data-url') || '';
          const link = el.querySelector('.lookon-forum-video-link');
          const href = link ? link.href || link.getAttribute('href') || '' : '';
          return dataUrl === urlStr || href === urlStr || (urlStr && dataUrl.includes(urlStr.slice(0, 32)));
        })) ||
      (idStr && cards.find((el) => el.getAttribute('data-vid') === idStr)) ||
      null;
    if (!card && urlStr) {
      try {
        const share = api.extract(urlStr);
        if (share) {
          let anchor = null;
          for (const a of document.querySelectorAll('a[href]')) {
            const href = a.getAttribute('href') || a.href || '';
            if (href === urlStr || href.includes(share.url) || share.url.includes(href)) {
              anchor = a;
              break;
            }
          }
          mount(share, anchor || document.body, urlStr);
          card =
            cards.find((el) => (el.getAttribute('data-url') || '') === share.url) ||
            Array.from(document.querySelectorAll('.lookon-forum-video')).find(
              (el) => (el.getAttribute('data-url') || '') === share.url,
            ) ||
            null;
        }
      } catch {
        /* ignore */
      }
    }
    if (!card) return { ok: false, error: 'not_found' };
    try {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card.classList.add('lookon-forum-video-focus');
      setTimeout(() => card.classList.remove('lookon-forum-video-focus'), 1800);
    } catch {
      /* ignore */
    }
    return { ok: true };
  }

  function ensureFloatingStyle() {
    if (document.getElementById('lookon-forum-video-float-style')) return;
    const style = document.createElement('style');
    style.id = 'lookon-forum-video-float-style';
    style.textContent = [
      '.lookon-forum-video-float{position:fixed;right:16px;bottom:16px;width:min(420px,92vw);',
      'z-index:2147483646;background:#101010;border:1px solid #333;border-radius:10px;',
      'box-shadow:0 8px 28px rgba(0,0,0,.45);overflow:hidden;color:#eee;',
      'font:12px/1.4 system-ui,sans-serif}',
      '.lookon-forum-video-float-hd{display:flex;align-items:center;justify-content:space-between;',
      'gap:8px;padding:6px 8px;background:#1a1a1a;cursor:move;user-select:none}',
      '.lookon-forum-video-float-hd b{font-weight:700}',
      '.lookon-forum-video-float-hd button{appearance:none;border:0;background:transparent;',
      'color:#ccc;font-size:16px;line-height:1;cursor:pointer;padding:2px 6px}',
      '.lookon-forum-video-float-hd button:hover{color:#fff}',
      '.lookon-forum-video-float-stage{position:relative;width:100%;aspect-ratio:16/9;background:#000}',
      '.lookon-forum-video-float-stage iframe,.lookon-forum-video-float-stage video{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}',
      '.lookon-forum-video-float-stage.portrait{aspect-ratio:9/16;max-height:min(70vh,560px)}',
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function bindFloatDrag(root, hd, close) {
    let drag = null;
    hd.addEventListener('pointerdown', (e) => {
      if (e.target === close) return;
      drag = {
        x: e.clientX,
        y: e.clientY,
        left: root.offsetLeft,
        top: root.offsetTop,
      };
      root.style.right = 'auto';
      root.style.bottom = 'auto';
      root.style.left = drag.left + 'px';
      root.style.top = drag.top + 'px';
      try {
        hd.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    });
    hd.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      root.style.left = Math.max(8, drag.left + dx) + 'px';
      root.style.top = Math.max(8, drag.top + dy) + 'px';
    });
    hd.addEventListener('pointerup', () => {
      drag = null;
    });
  }

  /** Native &lt;video&gt; float for Douyin / XHS direct URLs (page origin can follow CDN redirects). */
  function playFloatingNative(mediaUrl, label) {
    const src = String(mediaUrl || '').trim();
    if (!/^https?:\/\//i.test(src)) return { ok: false, error: 'bad_url' };

    ensureFloatingStyle();
    document.querySelectorAll('.lookon-forum-video-float').forEach((el) => el.remove());

    const root = document.createElement('div');
    root.className = 'lookon-forum-video-float';
    root.setAttribute('data-native', '1');

    const hd = document.createElement('div');
    hd.className = 'lookon-forum-video-float-hd';
    const title = document.createElement('b');
    title.textContent = (label || '视频') + ' · 贴边播放';
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭');
    close.textContent = '×';
    close.addEventListener('click', () => root.remove());
    hd.append(title, close);

    const stage = document.createElement('div');
    stage.className = 'lookon-forum-video-float-stage portrait';
    const video = document.createElement('video');
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'metadata';
    video.src = src;
    stage.appendChild(video);

    root.append(hd, stage);
    document.documentElement.appendChild(root);
    bindFloatDrag(root, hd, close);
    return { ok: true, via: 'native' };
  }

  function playFloating(videoId, url) {
    const mediaUrl = String(url || '').trim();
    // Direct MP4 / snssdk play URL from sidepanel Douyin resolve.
    if (
      /^https?:\/\//i.test(mediaUrl) &&
      (/snssdk\.com|douyinvod\.com|byteicdn\.com|\/aweme\/v1\/play/i.test(mediaUrl) ||
        /\.mp4(\?|$)/i.test(mediaUrl))
    ) {
      return playFloatingNative(mediaUrl, '抖音');
    }

    const id = String(videoId || '').trim();
    let vid = id;
    if (!vid && mediaUrl && api.extract) {
      const share = api.extract(mediaUrl);
      if (share && share.platform === 'youtube') vid = share.videoId || '';
    }
    if (!/^[A-Za-z0-9_-]{6,}$/.test(vid)) return { ok: false, error: 'bad_id' };

    ensureFloatingStyle();
    document.querySelectorAll('.lookon-forum-video-float').forEach((el) => el.remove());

    const root = document.createElement('div');
    root.className = 'lookon-forum-video-float';
    root.setAttribute('data-vid', vid);

    const hd = document.createElement('div');
    hd.className = 'lookon-forum-video-float-hd';
    const title = document.createElement('b');
    title.textContent = 'YouTube · 贴边播放';
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭');
    close.textContent = '×';
    close.addEventListener('click', () => root.remove());
    hd.appendChild(title);
    hd.appendChild(close);

    const stage = document.createElement('div');
    stage.className = 'lookon-forum-video-float-stage';
    const frame = document.createElement('iframe');
    frame.src =
      'https://www.youtube.com/embed/' +
      encodeURIComponent(vid) +
      '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
    frame.title = 'YouTube 贴边播放';
    frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
    frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    stage.appendChild(frame);

    root.appendChild(hd);
    root.appendChild(stage);
    document.documentElement.appendChild(root);
    bindFloatDrag(root, hd, close);

    return { ok: true, videoId: vid };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'forum-video:focus-player') {
      try {
        sendResponse(focusPlayer(msg.url || '', msg.videoId || ''));
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
      return true;
    }
    if (msg.type === 'forum-video:play-floating') {
      try {
        sendResponse(playFloating(msg.videoId || '', msg.url || ''));
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err) });
      }
      return true;
    }
  });

  function start() {
    isEnabled((enabled) => {
      if (!enabled) return;
      watchDom();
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
        if (enabled) {
          watchDom();
          setTimeout(scan, 800);
        }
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
    watchDom();
    scan();
  });

  start();
})();
