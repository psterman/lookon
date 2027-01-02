/**
 * Forum list/thread DOM parsers — one adapter per registered site
 * (see forum-sites.js; load it before this file).
 * Side-effect: sets globalThis.LookonForumVdirParse.
 */
(function (root) {
  'use strict';

  const Sites = root.LookonForumSites || null;
  const HIPDA_HOST_RE = /(^|\.)(hipda\.com|4d4y\.com)$/i;
  const V2EX_HOST_RE = /(^|\.)v2ex\.com$/i;

  // Derived from the site registry; literals only as a load-order fallback.
  const HIPDA_HOST_ORIGINS = Sites?.originsForSite('hipda') || [
    'https://www.hipda.com/*',
    'https://hipda.com/*',
    'https://*.hipda.com/*',
    'https://www.4d4y.com/*',
    'https://4d4y.com/*',
    'https://*.4d4y.com/*',
  ];

  const STICKY_SRC = '/pin_';
  const NEW_SRC = 'new';
  const DIGEST_SRC = /digest/i;
  const ATTACH_IMAGE_SUFFIX = 'image_s.gif';

  function isHipdaHost(hostname) {
    if (Sites) return Sites.siteForHost(hostname)?.id === 'hipda';
    try {
      return HIPDA_HOST_RE.test(String(hostname || ''));
    } catch {
      return false;
    }
  }

  function isHipdaListUrl(url) {
    try {
      const u = new URL(String(url || ''));
      if (!isHipdaHost(u.hostname)) return false;
      const p = u.pathname || '';
      // Classic Discuz forumdisplay; also forum-N-N.html rewrite
      if (/forumdisplay\.php/i.test(p)) return true;
      if (/\/forum[-_]\d+/i.test(p)) return true;
      if (/forum\.php/i.test(p) && /mod=forumdisplay/i.test(u.search)) return true;
      return false;
    } catch {
      return false;
    }
  }

  /** Discuz search result pages (title / fulltext) — same row shape as board lists. */
  function isHipdaSearchUrl(url) {
    try {
      const u = new URL(String(url || ''));
      if (!isHipdaHost(u.hostname)) return false;
      const p = u.pathname || '';
      if (/search\.php/i.test(p)) return true;
      if (/forum\.php/i.test(p) && /mod=search/i.test(u.search)) return true;
      return false;
    } catch {
      return false;
    }
  }

  function isHipdaThreadUrl(url) {
    try {
      const u = new URL(String(url || ''));
      if (!isHipdaHost(u.hostname)) return false;
      const p = u.pathname || '';
      if (/viewthread\.php/i.test(p)) return true;
      if (/\/thread[-_]\d+/i.test(p)) return true;
      if (/forum\.php/i.test(p) && /mod=viewthread/i.test(u.search)) return true;
      return false;
    } catch {
      return false;
    }
  }

  function isV2exHost(hostname) { return Sites ? Sites.siteForHost(hostname)?.id === 'v2ex' : V2EX_HOST_RE.test(String(hostname || '')); }
  function isV2exListUrl(url) {
    try { const u = new URL(String(url || '')); return isV2exHost(u.hostname) && !/^\/t\/\d+/i.test(u.pathname); } catch { return false; }
  }
  function isV2exThreadUrl(url) {
    try { const u = new URL(String(url || '')); return isV2exHost(u.hostname) && /^\/t\/\d+/i.test(u.pathname); } catch { return false; }
  }
  function isV2exPlanesUrl(url) {
    try { const u = new URL(String(url || '')); return isV2exHost(u.hostname) && /^\/planes\/?$/i.test(u.pathname); } catch { return false; }
  }
  function isV2exMemberUrl(url) {
    try { const u = new URL(String(url || '')); return isV2exHost(u.hostname) && /^\/member\/[^/]+/i.test(u.pathname); } catch { return false; }
  }
  function v2exTopicId(href) { const m = String(href || '').match(/\/t\/(\d+)/i); return m ? m[1] : ''; }

  const LINUXDO_HOST_RE = /(^|\.)linux\.do$/i;
  function isLinuxdoHost(hostname) {
    if (Sites) return Sites.siteForHost(hostname)?.id === 'linuxdo';
    try {
      return LINUXDO_HOST_RE.test(String(hostname || ''));
    } catch {
      return false;
    }
  }
  /** Discourse topic id from /t/slug/123(/45) or /t/123. */
  function discourseTopicId(href) {
    const s = String(href || '');
    const withSlug = s.match(/\/t\/[^/?#]+\/(\d+)/i);
    if (withSlug) return withSlug[1];
    const bare = s.match(/\/t\/(\d+)(?:\/|$|\?|#)/i);
    return bare ? bare[1] : '';
  }
  function discourseTargetFloor(href) {
    try {
      const u = new URL(String(href || ''), 'https://linux.do/');
      const parts = u.pathname.split('/').filter(Boolean);
      // /t/slug/id/floor
      if (parts[0] === 't' && parts.length >= 4 && /^\d+$/.test(parts[2]) && /^\d+$/.test(parts[3])) {
        return Number(parts[3]) || 0;
      }
      if (parts[0] === 't' && parts.length >= 3 && /^\d+$/.test(parts[1]) && /^\d+$/.test(parts[2])) {
        return Number(parts[2]) || 0;
      }
    } catch {
      /* ignore */
    }
    return 0;
  }
  function isLinuxdoExcludedPath(pathname) {
    const p = String(pathname || '');
    return (
      /^\/(login|signup|session|admin|chat|about|faq|guidelines|tos|privacy|badges|g|groups|u|my|users|user-api-key|email|auth|invites?|q|search|new-topic|new-message)(\/|$)/i.test(p) ||
      /^\/t\/[^/]+\/\d+\/whisper/i.test(p)
    );
  }
  function isLinuxdoThreadUrl(url) {
    try {
      const u = new URL(String(url || ''));
      if (!isLinuxdoHost(u.hostname)) return false;
      if (isLinuxdoExcludedPath(u.pathname)) return false;
      return !!discourseTopicId(u.href);
    } catch {
      return false;
    }
  }
  function isLinuxdoListUrl(url) {
    try {
      const u = new URL(String(url || ''));
      if (!isLinuxdoHost(u.hostname)) return false;
      if (/^\/tags\/?$/i.test(u.pathname)) return false;
      if (isLinuxdoExcludedPath(u.pathname)) return false;
      if (discourseTopicId(u.href)) return false;
      return true;
    } catch {
      return false;
    }
  }
  function isLinuxdoTagsUrl(url) {
    try {
      const u = new URL(String(url || ''));
      return isLinuxdoHost(u.hostname) && /^\/tags\/?$/i.test(u.pathname);
    } catch { return false; }
  }
  /**
   * Discourse profile pages: /u/<username>[/summary|/activity[/...]|/badges].
   * Private subpages (preferences/messages/notifications/…) stay unadapted —
   * no rail, no snapshot, nothing read from them.
   */
  function linuxdoMemberFromUrl(url) {
    try {
      const u = new URL(String(url || ''));
      if (!isLinuxdoHost(u.hostname)) return null;
      const m = u.pathname.match(/^\/u\/([^/]+)(?:\/(summary|activity|badges|portfolio|following|followers)(?:\/([^/]+))?)?\/?$/i);
      if (!m) return null;
      const username = decodeURIComponent(m[1]);
      if (!username || /^(preferences|messages|notifications|invites?|password-reset)$/i.test(username)) return null;
      const subpage = (m[2] || 'summary').toLowerCase();
      return { username, subpage, activityTab: (m[3] || '').toLowerCase() };
    } catch { return null; }
  }
  function isLinuxdoMemberUrl(url) { return !!linuxdoMemberFromUrl(url); }
  /** Native profile tabs （总结/活动/徽章/作品集/关注） for the sidebar. */
  const LINUXDO_MEMBER_TABS = Object.freeze([
    { id: 'summary', label: '总结' },
    { id: 'activity', label: '活动' },
    { id: 'badges', label: '徽章' },
    { id: 'portfolio', label: '作品集' },
    { id: 'following', label: '关注' },
  ]);
  function linuxdoMemberTabs(username, origin = 'https://linux.do') {
    const name = encodeURIComponent(String(username || '').trim());
    if (!name) return [];
    const base = String(origin || 'https://linux.do').replace(/\/$/, '');
    return LINUXDO_MEMBER_TABS.map((t) => ({ ...t, url: `${base}/u/${name}/${t.id}` }));
  }

  /** Full-page search: /search?q=… (Discourse fps). DOM-only, no extra fetch. */
  function isLinuxdoSearchUrl(url) {
    try {
      const u = new URL(String(url || ''));
      return isLinuxdoHost(u.hostname) && /^\/search\/?$/i.test(u.pathname);
    } catch { return false; }
  }
  function linuxdoSearchQuery(url) {
    try { return String(new URL(String(url || '')).searchParams.get('q') || '').trim(); } catch { return ''; }
  }
  /** Highlight terms from q: drop Discourse operators (order:, in:, @user…). */
  function linuxdoSearchKeywords(query) {
    const raw = String(query || '');
    const terms = [];
    for (const m of raw.matchAll(/"([^"]+)"|'([^']+)'/g)) {
      const t = String(m[1] || m[2] || '').trim();
      if (t) terms.push(t);
    }
    const rest = raw.replace(/"[^"]*"|'[^']*'/g, ' ');
    for (const tok of rest.split(/\s+/)) {
      const t = tok.replace(/^#+/, '').trim();
      if (!t || t.includes(':') || t.startsWith('@') || /^(and|or|not)$/i.test(t)) continue;
      terms.push(t);
    }
    return [...new Set(terms)].slice(0, 8);
  }

  /** Reproduce the native LinuxDo tag directory as grouped, navigable data. */
  function parseDiscourseTags(doc, pageUrl) {
    const groups = [];
    const byTitle = new Map();
    const links = Array.from(doc?.querySelectorAll?.('a[href*="/tag/"]') || []);
    for (const link of links) {
      let slug = '';
      try { slug = decodeURIComponent(String(link.getAttribute?.('href') || '').match(/\/tag\/([^/?#]+)/)?.[1] || ''); } catch { slug = ''; }
      const name = discourseTagName(link.getAttribute?.('data-tag-name')) || discourseTagName(link.textContent);
      if (!name || !slug) continue;
      const text = String(link.textContent || '').replace(/\s+/g, ' ').trim();
      const countMatch = text.match(/(?:x|×)\s*([\d,.]+)/i);
      const count = countMatch ? parseDiscourseCount(countMatch[1]) : null;
      let heading = link.closest?.('section, .tag-group, .directory-column, .tag-list')?.querySelector?.('h2,h3,h4') || null;
      if (!heading) {
        let node = link.parentElement;
        for (let i = 0; node && i < 5; i += 1, node = node.previousElementSibling) {
          if (/^H[2-4]$/.test(node.tagName || '')) { heading = node; break; }
        }
      }
      const groupTitle = String(heading?.textContent || '全部标签').replace(/\s+/g, ' ').trim() || '全部标签';
      let group = byTitle.get(groupTitle);
      if (!group) { group = { title: groupTitle, tags: [] }; byTitle.set(groupTitle, group); groups.push(group); }
      if (!group.tags.some((tag) => tag.slug === slug)) {
        group.tags.push({ name, slug, count, url: absUrl(`/tag/${encodeURIComponent(slug)}`, pageUrl) });
      }
    }
    return { kind: 'linuxdo-tags', groups, tags: groups.flatMap((group) => group.tags) };
  }
  /** Native reply id from `r_18439646`, `#r_18439646`, or `#replyN` href (replyN is floor, not id). */
  function v2exPostId(raw) {
    const s = String(raw || '');
    const id = s.match(/(?:^|[#/?&])r_(\d+)\b/i) || s.match(/\br_(\d+)\b/i);
    return id ? id[1] : '';
  }
  /** V2EX reply floor number (#replyN / .no), not the OP body. */
  function v2exReplyFloorNo(container, fallback) {
    const href = String(container?.querySelector?.('a[href*="#reply"]')?.getAttribute?.('href') || '');
    const fromHref = href.match(/#reply(\d+)/i);
    if (fromHref) return Math.max(1, Number(fromHref[1]) || 0) || fallback;
    const noText = textOf(container?.querySelector?.('.no, a.no'));
    const fromNo = noText.match(/^#?\s*(\d+)\s*$/);
    if (fromNo) return Math.max(1, Number(fromNo[1]) || 0) || fallback;
    return fallback;
  }
  function parseV2exTopicPager(doc, pageUrl) {
    let page = 1;
    try { page = Math.max(1, Number(new URL(pageUrl).searchParams.get('p') || 1) || 1); } catch { /* keep */ }
    let lastPage = page;
    const roots = [doc?.querySelector?.('.page_normal, .page_current')?.parentElement, doc?.querySelector?.('#Main'), doc].filter(Boolean);
    for (const root of roots) {
      for (const a of Array.from(root.querySelectorAll?.('a[href]') || [])) {
        const href = String(a.getAttribute('href') || '');
        if (!/\/t\/\d+/i.test(href) && !/[?&]p=\d+/i.test(href)) continue;
        try {
          const u = new URL(href, pageUrl);
          if (v2exTopicId(u.href) && v2exTopicId(pageUrl) && v2exTopicId(u.href) !== v2exTopicId(pageUrl)) continue;
          const p = Number(u.searchParams.get('p') || 0);
          if (p > lastPage) lastPage = p;
        } catch { /* ignore */ }
      }
      const cur = textOf(root.querySelector?.('.page_current'));
      const n = Number((cur.match(/(\d+)/) || [])[1] || 0);
      if (n > 0) page = n;
    }
    return { page, lastPage: Math.max(page, lastPage) };
  }
  function parseV2exList(doc, pageUrl) {
    doc = doc?.querySelector?.('#TopicsNode, #Main') || doc;
    const threads = [];
    // V2EX uses `.cell` for node-topic rows (the home page may add the
    // `item` class, but `/go/:node` pages do not). Keep the row scope so
    // sidebar/navigation topic links are not mistaken for stream entries.
    let links = Array.from(doc?.querySelectorAll?.('.cell .item_title a.topic-link, .cell .item_title a[href*="/t/"]') || []);
    // The homepage also contains a “Today Top 10” block with topic links. Those
    // links are navigation, not topic rows and must not become rail entries.
    if (!links.length) links = Array.from(doc?.querySelectorAll?.('.cell a[href*="/t/"]') || []);
    if (!links.length) links = Array.from(doc?.querySelectorAll?.('a.topic-link[href*="/t/"], a[id^="topic-link-"][href*="/t/"]') || []);
    const seen = new Set();
    for (const link of links) {
      const tid = v2exTopicId(link.href); if (!tid || seen.has(tid) || link.closest?.('#TopicsHot')) continue;
      const title = textOf(link); if (!title) continue; seen.add(tid);
      const row = link.closest('.cell, .item, .topic') || link.closest('tr') || link.parentElement;
      const text = textOf(row || link);
      const author = row?.querySelector?.('.topic_info a[href*="/member/"]') || row?.querySelector?.('a[href*="/member/"]');
      const avatar = row?.querySelector?.('img.avatar, img[src*="avatar"]');
      const nodeLink = row?.querySelector?.('a[href^="/go/"]');
      const countEl = row?.querySelector?.('.count_livid, .count') || null;
      const count = text.match(/(?:回复|repl(?:y|ies))\s*[:：]?\s*(\d+)/i) || text.match(/\b(\d+)\s*$/);
      const nodeName = nodeLink?.pathname?.split('/').filter(Boolean)[1] || '';
      let page = 1; try { page = Number(new URL(pageUrl).searchParams.get('p') || 1) || 1; } catch {}
      const authorHref = author?.getAttribute?.('href') || author?.href || '';
      const authorName = textOf(author) || avatar?.getAttribute?.('alt') || authorHref.match(/\/member\/([\w-]+)/i)?.[1] || '';
      const avatarSrc = avatar?.getAttribute?.('src') || avatar?.src || avatar?.getAttribute?.('data-src') || '';
      threads.push({
        kind: 'thread', tid, pid: '', floor: null, url: new URL(`/t/${tid}`, pageUrl).href, title,
        excerpt: '',
        timeCreate: row?.querySelector?.('.topic_info span[title]')?.getAttribute('title') || '',
        lastPostAuthor: textOf(Array.from(row?.querySelectorAll?.('.topic_info a[href*="/member/"]') || []).slice(1).pop()),
        node: nodeName ? { name: nodeName, title: textOf(nodeLink), url: absUrl(nodeLink.href, pageUrl) } : null,
        author: authorName, authorName, authorUrl: authorHref ? absUrl(authorHref, pageUrl) : '',
        avatarUrl: avatarSrc ? absUrl(avatarSrc, pageUrl) : '',
        replyCount: countEl ? Number.parseInt(textOf(countEl), 10) || 0 : (count ? Number(count[1]) : 0),
        replies: countEl ? Number.parseInt(textOf(countEl), 10) || 0 : (count ? Number(count[1]) : 0),
        listPage: page, element: row || link,
      });
    }
    let page = 1; try { page = Number(new URL(pageUrl).searchParams.get('p') || 1) || 1; } catch {}
    return { threads, posts: [], page, lastPage: page, graveEnabled: false, pagerUrls: {} };
  }
  function parseV2exReference(doc, pageUrl) {
    const links = (root, selector) => Array.from(root?.querySelectorAll(selector) || []).flatMap((a) => {
      try {
        const u = new URL(a.getAttribute('href'), pageUrl);
        const title = textOf(a) || a.querySelector('img[alt]')?.getAttribute('alt')?.trim();
        return isV2exHost(u.hostname) && u.protocol === 'https:' && title ? [{ title, url: u.href }] : [];
      } catch { return []; }
    });
    const boxes = Array.from(doc.querySelectorAll('#Rightbar .box'));
    const box = (pattern) => boxes.find((el) => pattern.test(textOf(el.firstElementChild)));
    const nodeEntries = (root) => {
      const entries = new Map(links(root, 'a[href^="/go/"]').map((entry) => [entry.url, entry]));
      for (const node of root?.querySelectorAll('node-sidebar') || []) {
        const name = node.getAttribute('nodename') ?? node.getAttribute('nodeName');
        const title = (node.getAttribute('nodetitle') ?? node.getAttribute('nodeTitle'))?.trim();
        if (!name || !title) continue;
        const url = new URL(`/go/${encodeURIComponent(name)}`, pageUrl).href;
        entries.set(url, { title, url });
      }
      return [...entries.values()];
    };
    const parent = Array.from(doc.querySelectorAll('#Rightbar .inner')).find((el) =>
      /^(?:父节点|Parent Node)$/i.test(textOf(el.querySelector('strong'))));
    const relatedHeading = Array.from(doc.querySelectorAll('#Rightbar .cell-top')).find((el) =>
      /相关节点|Related Nodes/i.test(textOf(el)));
    const favorites = doc.querySelector('#nodes-sidebar, #Rightbar #nodes-sidebar') ||
      box(/我收藏的节点|My Favorite Nodes|Favorite Nodes/i);
    const hot = doc.querySelector('#TopicsHot') || box(/热议主题|Today Top/i);
    const hotNodeBox = box(/最热节点|热门节点|Hot Nodes/i) ||
      doc.querySelector('#Rightbar a[href="/index.xml"]')?.closest('.box');
    const stats = Array.from(box(/社区运行状况|Community Stats/i)?.querySelectorAll('tr') || [])
      .map((tr) => Array.from(tr.cells || tr.querySelectorAll('td'), textOf))
      .filter(([label, value]) => label && value);
    const footer = textOf(doc.querySelector('#Bottom'));
    const online = footer.match(/([\d,]+)\s*(?:Online|人在线)/i)?.[1];
    const peak = footer.match(/(?:Highest|最高记录)\s*([\d,]+)/i)?.[1];
    if (online) stats.push(['在线人数', online]);
    if (peak) stats.push(['最高记录', peak]);
    // Top-bar links are often absolute URLs; match by pathname, never href prefix.
    const pathOf = (a) => { try { return new URL(a.getAttribute('href') || '', pageUrl).pathname; } catch { return ''; } };
    const allLinks = Array.from(doc.querySelectorAll('a[href]'));
    const account = allLinks.find((a) => pathOf(a) === '/my/nodes')?.closest('.box');
    const accountText = textOf(account);
    const status = [...accountText.matchAll(/([\d,]+)\s*(节点收藏|主题收藏|特别关注|未读提醒|Nodes|Topics|Following|Unread Notifications?)/gi)]
      .map((m) => `${m[1]} ${m[2]}`);
    if (/今日已(?:自动)?签到/.test(accountText)) status.push('今日已自动签到');
    // Identity only from account box or #Top; Rightbar avatar on a profile
    // page belongs to the subject.
    const avatar = account?.querySelector('img') || doc.querySelector('#Top img.avatar');
    const memberLink = Array.from(account?.querySelectorAll('a[href]') || []).find((a) => /^\/member\//.test(pathOf(a)))
      || Array.from(doc.querySelectorAll('#Top a[href]')).find((a) => /^\/member\//.test(pathOf(a)));
    const username = memberLink ? decodeURIComponent(pathOf(memberLink).split('/member/')[1]?.split('/')[0] || '') : (doc.querySelector('#Top img.avatar')?.alt || '').trim();
    const signIn = allLinks.find((a) => pathOf(a) === '/signin');
    const signOut = allLinks.find((a) => pathOf(a) === '/signout');
    const signStatus = [...status].find((value) => /签到|check.?in/i.test(value)) || '';
    const header = doc.querySelector('#Main .page-content-header');
    const breadcrumb = header?.querySelector('.node-breadcrumb');
    const nodeTitle = Array.from(breadcrumb?.childNodes || [])
      .filter((part) => part.nodeType === 3).map((part) => part.textContent).join('').trim();
    const nodeTopics = textOf(header?.querySelector('.topic-count strong'));
    return {
      tab: textOf(doc.querySelector('#Tabs .tab_current')),
      avatarUrl: avatar?.src ? absUrl(avatar.src, pageUrl) : '',
      username,
      signInUrl: signIn?.href ? absUrl(signIn.href, pageUrl) : '',
      signOutUrl: signOut?.href ? absUrl(signOut.href, pageUrl) : '',
      signStatus,
      nodeTitle,
      nodeIntro: textOf(header?.querySelector('.intro')),
      nodeTopics: /^[\d,]+$/.test(nodeTopics) ? nodeTopics : '',
      favoriteNodes: nodeEntries(favorites),
      parentNodes: nodeEntries(parent),
      relatedNodes: nodeEntries(relatedHeading?.nextElementSibling),
      navigation: links(doc, '#Tabs a[href*="tab="], #SecondaryTabs a[href^="/go/"]'),
      recentNodes: links(box(/最近新增节点|Recent Nodes/i), 'a[href^="/go/"]'),
      hotNodes: links(hotNodeBox, 'a.item_node[href^="/go/"]'),
      hotTopics: links(hot, 'a[href^="/t/"]:not(.count_livid)'),
      hotPeriod: textOf(hot?.querySelector('select option:checked, .cell:first-child')),
      rss: links(doc, '#Rightbar a[href*="/feed/"], #Rightbar a[href*="/index.xml"], #Main .node-feed a[href^="/feed/"]'),
      stats, status: [...new Set(status)],
    };
  }
  function parseV2exFavoriteNodes(doc, pageUrl) {
    const entries = new Map();
    for (const a of doc.querySelectorAll('a[href*="/go/"]')) {
      try {
        const url = new URL(a.getAttribute('href'), pageUrl);
        if (!isV2exHost(url.hostname) || !/^\/go\/[^/]+\/?$/.test(url.pathname)) continue;
        const title = textOf(a) || a.querySelector('img[alt]')?.alt?.trim();
        if (title) entries.set(url.pathname, { title, url: url.href });
      } catch {}
    }
    return [...entries.values()];
  }
  function pickAuthorStat(text, pattern) {
    return String(text || '').match(pattern)?.[1]?.replace(/\s+/g, ' ').trim() || '';
  }

  /**
   * Author stats from a scoped text blob (space page body or post left column).
   * Labels match the sidepanel / preview card contract.
   */
  function parseAuthorStatsFromText(raw) {
    const text = String(raw || '').replace(/\u00a0/g, ' ');
    return {
      level: pickAuthorStat(text, /发帖数级别[:：]?\s*([^\n]+?)(?=\s*(?:阅读权限|积分|帖子|在线时间|注册时间|加入时间|今日活跃|$))/i),
      points: pickAuthorStat(text, /(?:^|[\s\n])积分[:：]?\s*([\d,]+)/i),
      posts: pickAuthorStat(text, /(?:^|[\s\n])帖子[:：]?\s*([\d,]+)/i),
      online: pickAuthorStat(text, /在线时间[:：]?\s*((?:[\d,.]+\s*小时?)|隐身|隐士)/i),
      onlineMonth: pickAuthorStat(text, /(?:本月在线|本月时长)[:：]?\s*((?:[\d,.]+\s*小时?)|隐身|隐士)/i),
      joinedDate: pickAuthorStat(
        text,
        /(?:注册时间|注册日期|加入时间|加入于)[:：]?\s*(\d{4}[-\/年]\d{1,2}[-\/月]\d{1,2}日?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)/i,
      ) || pickAuthorStat(text, /(?:注册|加入)[:：]?\s*(\d{4}[-\/]\d{1,2}[-\/]\d{1,2})/i),
      todayActive: pickAuthorStat(text, /今日活跃(?:度)?[:：]?\s*([^\n]+)/i)
        || pickAuthorStat(text, /平均每日发帖[:：]?\s*([\d,.]+)/i),
    };
  }

  function parseHipdaDataWall(doc) {
    const body = textOf(doc?.body || doc);
    const stats = parseAuthorStatsFromText(body);
    const pick = (pattern) => body.match(pattern)?.[1] || '';
    return {
      userGroup: pick(/用户组[:：]?\s*([^\n]+)/i),
      level: stats.level || pick(/发帖数级别[:：]?\s*([^\n]+?)(?=\s*(?:阅读权限|积分|帖子|$))/i),
      reads: pick(/阅读权限[:：]?\s*([\d,]+)/i),
      posts: stats.posts || pick(/帖子[:：]?\s*([\d,]+)/i),
      points: stats.points || pick(/(?:^|\s)积分[:：]?\s*([\d,]+)/i),
      lastVisit: pick(/(?:最后访问时间|最后访问|最后登录)[:：]?\s*(\d{4}[-\/]\d{1,2}[-\/]\d{1,2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?)/i),
      averagePosts: pick(/平均每日发帖[:：]?\s*([\d,.]+)/i),
      digest: pick(/精华[:：]?\s*([\d,]+)/i),
      visits: pick(/页面访问量[:：]?\s*([\d,]+)/i),
      online: stats.online || pick(/在线时间[:：]?\s*((?:[\d,.]+\s*小时?)|隐身|隐士)/i),
      onlineTotal: pick(/(?:总计在线|总在线时间)[:：]?\s*([\d,.]+\s*小时?)/i),
      // Stealth profiles often render 「隐身」; never invent a bare zero here.
      onlineMonth: stats.onlineMonth || pick(/(?:本月在线|本月时长)[:：]?\s*((?:[\d,.]+\s*小时?)|隐身|隐士)/i),
      joinedDate: stats.joinedDate,
      todayActive: stats.todayActive,
    };
  }

  /** Discuz post left column → author metrics for comment / preview cards. */
  function parsePostAuthorStats(root) {
    if (!root || !root.querySelector) return null;
    const cell =
      first(root, 'td.pls') ||
      first(root, 'td.postauthor') ||
      first(root, '.pls') ||
      first(root, '.postauthor');
    if (!cell) return null;
    const clone = cell.cloneNode(true);
    for (const junk of clone.querySelectorAll?.('script, style, .avatar, img, .pi, .authi') || []) {
      junk.remove();
    }
    // Prefer labeled dl/ul pairs when present (Discuz skins vary).
    const labeled = [];
    for (const dt of clone.querySelectorAll?.('dt, th, em, .xg1, .xi2') || []) {
      const lab = textOf(dt).replace(/[:：]\s*$/, '');
      const dd = dt.nextElementSibling;
      const val = textOf(dd);
      if (lab && val) labeled.push(`${lab}:${val}`);
    }
    const stats = parseAuthorStatsFromText(`${labeled.join('\n')}\n${textOf(clone)}`);
    if (!stats.level && !stats.points && !stats.online && !stats.onlineMonth && !stats.joinedDate && !stats.todayActive) {
      return null;
    }
    return {
      level: stats.level,
      points: stats.points,
      online: stats.onlineMonth || stats.online,
      joinedDate: stats.joinedDate,
      todayActive: stats.todayActive,
      posts: stats.posts,
    };
  }
  function parseHipdaIdentity(doc, pageUrl) {
    const links = Array.from(doc?.querySelectorAll?.('a[href]') || []);
    const header = doc?.querySelector?.('#um, #userinfo, .userinfo, .logininfo, #header, #hd');
    const candidates = Array.from(header?.querySelectorAll?.('a[href]') || []);
    let profileLink = candidates.find((link) => /(?:space\.php\?uid=\d+|home\.php\?mod=space|space-uid-\d+)/i.test(link.getAttribute('href') || ''));
    if (!profileLink) {
      // Discovery / portal pages: header ids differ. Search whole page for own
      // space link, excluding thread-author containers and space subject (#uhd).
      profileLink = links.find((link) => /(?:space\.php\?uid=\d+|home\.php\?mod=space(?:&uid=\d+)?|space-uid-\d+)/i.test(link.getAttribute('href') || '')
        && !link.closest?.('.tl, .threadlist, .postlist, .plhin, table, .bm_c, #uhd, .uhd'));
    }
    const href = profileLink?.getAttribute('href') || '';
    const uid = href.match(/(?:uid[=/-])([\d]+)/i)?.[1] || '';
    // Never fall back to #ct h1 / page h1 — on space pages that is the subject.
    const username = textOf(profileLink)
      || textOf(header?.querySelector?.('.vwmy a, .userinfo a, .logininfo a'))
      || '';
    const body = textOf(doc?.body || doc);
    const loggedIn = !!links.find((link) => /(?:logout|\u9000\u51fa|space\.php\?do=home)/i.test(link.getAttribute('href') || link.textContent || '')) || /\u9000\u51fa/.test(body);
    const avatar = header?.querySelector?.('.avatar img, .avt img, img[src*="avatar"], img[src*="uc_server"]');
    const currentUid = uid; // never page uid: on a space page that is the subject, not me
    const avatarUrl = avatar?.src ? absUrl(avatar.src, pageUrl) : (currentUid ? avatarFromUid(currentUid, resolveAvatarBase(null, pageUrl)) : '');
    return { uid: currentUid, username, profileUrl: profileLink?.href ? absUrl(profileLink.href, pageUrl) : (currentUid ? new URL(`/forum/space.php?uid=${encodeURIComponent(currentUid)}`, pageUrl).href : ''), avatarUrl, loggedIn, siteId: 'discuz' };
  }
  function isHipdaSpaceUrl(url) {
    try { const u = new URL(String(url || ''));
      return /space\.php$/i.test(u.pathname)
        || (/home\.php$/i.test(u.pathname) && /mod=space/i.test(u.search))
        || /space-uid-\d+/i.test(u.pathname); } catch { return false; }
  }
  function parseHipdaSubject(doc, pageUrl) {
    if (!isHipdaSpaceUrl(pageUrl)) return null;
    const u = new URL(pageUrl);
    const uid = u.searchParams.get('uid') || u.pathname.match(/space-uid-(\d+)/i)?.[1] || '';
    const nameEl = doc?.querySelector?.('#uhd h2, .uhd h2, #ct h1, .mt');
    const username = textOf(nameEl).split(/\s/)[0] || textOf(doc?.body).match(/([^\s»]+)的个人资料/)?.[1] || '';
    const wall = parseHipdaDataWall(doc);
    const avatar = doc?.querySelector?.('#uhd .avt img, .avt img, img[src*="uc_server"]');
    return { uid, username, profileUrl: pageUrl,
      avatarUrl: avatar?.src ? absUrl(avatar.src, pageUrl) : (uid ? avatarFromUid(uid, resolveAvatarBase(null, pageUrl)) : ''),
      level: wall.level, points: wall.points, topicCount: wall.posts, online: wall.onlineMonth || wall.online,
      joinedDate: wall.joinedDate, todayActive: wall.todayActive,
      postsUrl: absUrl(Array.from(doc?.querySelectorAll?.('a[href]')||[]).find(a=>/搜索帖子/.test(a.textContent||''))?.getAttribute('href')||'', pageUrl), subpage: /do=thread|view=me/i.test(u.search) ? 'topics' : 'profile' };
  }
  function parseV2exNodes(doc, pageUrl) {
    const nodes = []; const seen = new Set();
    for (const link of Array.from(doc?.querySelectorAll?.('a[href^="/go/"]') || [])) {
      const name = String(link.pathname || '').split('/').filter(Boolean)[1] || '';
      if (!name || seen.has(name)) continue;
      seen.add(name);
      nodes.push({ name, title: textOf(link), url: absUrl(link.href, pageUrl), element: link });
    }
    return { threads: [], nodes, page: 1, lastPage: 1, graveEnabled: false, pagerUrls: {} };
  }
  function parseV2exMember(doc, pageUrl) {
    const u = new URL(pageUrl); const username = decodeURIComponent((u.pathname.match(/^\/member\/([^/]+)/i) || [,''])[1]);
    const header = doc?.querySelector?.('#Main h1')?.closest('.box');
    const avatar = header?.querySelector('img.avatar, img[src*="avatar"]');
    const identity = textOf(header).match(/V2EX\s*(?:member\s*#\s*|第\s*)([\d,]+)(?:\s*号会员)?[,，\s]*(?:joined on|加入于)\s*(\d{4}-\d{2}-\d{2})/i);
    const headerText = textOf(header);
    const countOf = (re) => headerText.match(re)?.[1]?.replace(/,/g, '') || '';
    // Activity rank is approximate on V2EX ("尽量"); keep the digit only.
    const activityRank = (headerText.match(/(?:今日)?活跃度排名\s*([\d,]+)/i) || headerText.match(/activity\s*rank(?:ing)?\s*#?\s*([\d,]+)/i))?.[1]?.replace(/,/g, '') || '';
    const memberId = identity?.[1]?.replace(/,/g, '') || '';
    // Prefer live once-token links from the profile actions; fall back to bare paths.
    const actionHref = (re) => {
      const hit = Array.from(header?.querySelectorAll?.('a[href]') || []).find((a) => re.test(a.getAttribute('href') || '') || re.test(textOf(a)));
      if (hit?.getAttribute?.('href')) return absUrl(hit.getAttribute('href'), pageUrl);
      const onclick = Array.from(header?.querySelectorAll?.('[onclick]') || []).find((el) => re.test(el.getAttribute('onclick') || '') || re.test(el.value || textOf(el)));
      const m = String(onclick?.getAttribute?.('onclick') || '').match(/['`](\/(?:follow|unfollow|block|unblock)\/[^'`]+)['`]/i);
      return m ? absUrl(m[1], pageUrl) : '';
    };
    const followUrl = actionHref(/\/(?:un)?follow\//i) || (memberId ? new URL(`/follow/${memberId}`, u).href : '');
    const blockUrl = actionHref(/\/(?:un)?block\//i) || (memberId ? new URL(`/block/${memberId}`, u).href : '');
    const list = parseV2exList(doc, pageUrl);
    const pages = parseForumPages(header?.parentElement || doc?.querySelector?.('#Main') || doc);
    const page = Number(u.searchParams.get('p') || list.page || pages.page || 1) || 1;
    const profile = {
      username, profileUrl: new URL(`/member/${encodeURIComponent(username)}`, u).href,
      avatarUrl: avatar?.src ? absUrl(avatar.src, pageUrl) : '', siteId: 'v2ex',
      memberNumber: memberId, joinedDate: identity?.[2] || '',
      activityRank,
      followUrl, blockUrl,
      bio: textOf(header?.querySelector('.tagline, .bio, .intro')),
      topicCount: countOf(/([\d,]+)\s*(?:个主题|主题|topics?)/i),
      topicUrl: new URL(`/member/${encodeURIComponent(username)}/topics`, u).href,
      onlineStatus: /(?:当前在线|在线中|online now)/i.test(headerText) ? '在线' : /(?:当前离线|离线中|offline)/i.test(headerText) ? '离线' : '',
      replyCount: countOf(/([\d,]+)\s*(?:条回复|回复|replies)/i),
      subpage: /\/replies\/?$/i.test(u.pathname) ? 'replies' : 'topics',
    };
    // Member pages can list the same /t/ id in timeline + topic rows.
    const seen = new Set();
    const topics = (list.threads || []).filter((row) => {
      const tid = String(row.tid || '');
      if (!tid || seen.has(tid)) return false;
      seen.add(tid);
      return true;
    });
    // lastPage 0 = pager absent / unknown (sidepanel may probe); else hard bound.
    const parsedLast = Number(pages.lastPage) || 0;
    return {
      threads: topics,
      member: profile,
      nodes: [],
      page,
      lastPage: parsedLast > page ? parsedLast : (parsedLast === page && page > 1 ? page : 0),
      graveEnabled: false,
      pagerUrls: {},
    };
  }
  function parseV2exPosts(doc, pageUrl) {
    const tid = v2exTopicId(pageUrl); const posts = [];
    const header = doc?.querySelector?.('#Main .header, .header');
    const views = parseIntLoose(textOf(header).match(/([\d,]+)\s*(?:views?\b|次点击|次浏览)/i)?.[1]?.replace(/,/g, ''));
    const title = textOf(doc?.querySelector?.('h1') || doc?.querySelector?.('.topic-title'));
    const nodeLink = Array.from(doc?.querySelectorAll?.('a[href]') || []).find((a) => /\/go\//.test(a.getAttribute('href') || ''));
    const topicNode = nodeLink ? { name: String(nodeLink.pathname || '').split('/').filter(Boolean)[1] || '', title: textOf(nodeLink), url: absUrl(nodeLink.href, pageUrl) } : null;
    const topicUrl = new URL(`/t/${tid}`, pageUrl).href;
    const topic = doc?.querySelector?.('.topic_content') || doc?.querySelector?.('#Main .topic .markdown_body, #Main .cell .markdown_body');
    const opContainer = topic ? (topic.closest('.cell') || topic.parentElement || topic) : null;
    // OP is not a V2EX reply floor — keep floor 0 / isOp, then number replies from #1.
    if (topic && opContainer) {
      const author = opContainer.querySelector?.('.dark, .username') || Array.from(opContainer.querySelectorAll?.('a[href]') || []).find((a) => /\/member\//.test(a.getAttribute('href') || ''));
      const avatar = opContainer.querySelector?.('img.avatar, img[src*="avatar"]');
      const authorName = textOf(author);
      const authorUrl = author?.href ? absUrl(author.href, pageUrl) : '';
      const avatarUrl = avatar?.src ? absUrl(avatar.src, pageUrl) : '';
      const fullText = cleanPostText(topic);
      posts.push({
        kind: 'post', tid, pid: 'op', floor: 0, url: topicUrl,
        excerpt: fullText.slice(0, 8000), author: authorName, authorName, authorUrl, avatarUrl,
        node: topicNode, profile: { siteId: 'v2ex', username: authorName, profileUrl: authorUrl, avatarUrl },
        isOp: true, likes: 0, thanks: 0, threadTitle: title, videoUrls: collectVideoUrls(topic, fullText),
        mentions: [...new Set([...fullText.matchAll(/@([A-Za-z0-9_-]+)/g)].map((m) => m[1]))],
        floorRefs: [], quoteTargets: [], depth: 0, element: opContainer, listPage: 1,
      });
    }
    const replyNodes = Array.from(doc?.querySelectorAll?.('.reply_content') || []);
    if (!replyNodes.length) {
      // New skin: prefer explicit reply cells; never scan Rightbar `.box .cell`
      // (account / hot boxes also contain /member/ links).
      const opCell = opContainer;
      let cells = Array.from(doc?.querySelectorAll?.('#Main .cell[id^="r_"]') || []);
      if (!cells.length) {
        cells = Array.from(doc?.querySelectorAll?.('#Main .cell') || []).filter((cell) => {
          if (cell === opCell) return false;
          if (cell.closest?.('#Rightbar, #Tabs, #SecondaryTabs, #Top, #Bottom')) return false;
          return Array.from(cell.querySelectorAll('a[href]')).some((a) => /\/member\//.test(a.getAttribute('href') || ''));
        });
      }
      for (const cell of cells) {
        if (cell === opCell) continue;
        const body = cell.querySelector('.markdown_body, .reply_content');
        if (body && body !== topic && textOf(body).length > 1) replyNodes.push(body);
      }
    }
    const hotComments = [];
    let replySeq = 0;
    for (const node of replyNodes) {
      if (node === topic) continue;
      const container = node.closest?.('.cell') || node.parentElement || node;
      if (container === opContainer) continue;
      replySeq += 1;
      const author = container.querySelector?.('.dark, .username') || Array.from(container.querySelectorAll?.('a[href]') || []).find((a) => /\/member\//.test(a.getAttribute('href') || ''));
      const avatar = container.querySelector?.('img.avatar, img[src*="avatar"]');
      const floor = v2exReplyFloorNo(container, replySeq);
      const pid = v2exPostId(container.id || '') || v2exPostId(container.querySelector?.('a[href*="#r_"]')?.getAttribute?.('href') || '') || String(floor);
      const votes = Number((textOf(container).match(/(?:感谢|thanks|赞|♥)\s*[:：]?\s*(\d+)/i) || [])[1] || 0);
      const authorName = textOf(author);
      const authorUrl = author?.href ? absUrl(author.href, pageUrl) : '';
      const avatarUrl = avatar?.src ? absUrl(avatar.src, pageUrl) : '';
      const fullText = cleanPostText(node);
      const post = {
        kind: 'post', tid, pid, floor,
        url: `${topicUrl}#reply${floor}`,
        excerpt: fullText.slice(0, 8000), author: authorName, authorName, authorUrl, avatarUrl,
        node: topicNode, profile: { siteId: 'v2ex', username: authorName, profileUrl: authorUrl, avatarUrl },
        isOp: false, likes: votes, thanks: votes, threadTitle: title, videoUrls: collectVideoUrls(node, fullText),
        element: container, listPage: 1,
      };
      post.mentions = [...new Set([...post.excerpt.matchAll(/@([A-Za-z0-9_-]+)/g)].map((m) => m[1]))];
      post.floorRefs = [...new Set([...post.excerpt.matchAll(/#(\d+)\b/g)].map((m) => Number(m[1])))].filter((n) => n > 0);
      posts.push(post);
      if (post.excerpt) hotComments.push({ text: post.excerpt.slice(0, 160), likes: votes, floor, pid });
    }
    // JSON-LD is present on V2EX pages and supplies reliable body/comment text when DOM skins change.
    // Also keeps youtu.be share URLs that V2EX already turned into iframe.embedded_video
    // (textContent of the OP no longer contains the original link).
    try {
      const raw = textOf(doc?.querySelector?.('script[type="application/ld+json"]'));
      const data = raw ? JSON.parse(raw) : null;
      if (data?.headline && !title) posts[0] && (posts[0].threadTitle = String(data.headline));
      if (posts[0] && data?.text) {
        const fromLd = collectVideoUrls(null, String(data.text));
        if (fromLd.length) {
          const merged = collectVideoUrls(null, [...(posts[0].videoUrls || []), ...fromLd].join('\n'));
          posts[0].videoUrls = merged;
        }
      }
      for (const [i, c] of (data?.comment || []).entries()) {
        if (!c?.text || posts.some((p) => p.excerpt === c.text || p.excerpt?.startsWith(String(c.text).slice(0, 80)))) continue;
        hotComments.push({ text: String(c.text).slice(0, 160), likes: Number(c.interactionStatistic?.userInteractionCount || 0), floor: i + 1, pid: String(i + 1) });
      }
    } catch { /* malformed JSON-LD is non-fatal */ }
    // Multi-layer floors: V2EX replies are flat, but @user and #floor refs
    // form quote chains. Resolve to quoteTargets + depth so the sidebar can
    // indent layers like Discuz quote trees.
    const byFloor = new Map(posts.filter((p) => !p.isOp).map((p) => [p.floor, p]));
    const lastByAuthor = new Map();
    for (const post of posts) {
      const targets = new Set();
      for (const f of post.floorRefs || []) { const t = byFloor.get(f); if (t && t !== post) targets.add(String(t.pid)); }
      for (const m of post.mentions || []) { const t = lastByAuthor.get(m.toLowerCase()); if (t && t !== post) targets.add(String(t.pid)); }
      post.quoteTargets = [...targets];
      post.depth = post.quoteTargets.length
        ? Math.min(4, Math.max(...post.quoteTargets.map((pid) => (posts.find((p) => String(p.pid) === pid)?.depth || 0) + 1)))
        : 0;
      if (post.authorName) lastByAuthor.set(post.authorName.toLowerCase(), post);
    }
    for (const post of posts) post.quoteCount = posts.filter((p) => (p.quoteTargets || []).includes(String(post.pid))).length;
    hotComments.sort((a, b) => Number(b.likes) - Number(a.likes));
    const pager = parseV2exTopicPager(doc, pageUrl);
    for (const post of posts) post.listPage = pager.page;
    return {
      threads: posts, posts, views, threadTitle: title, hotComments: hotComments.slice(0, 3),
      page: pager.page, lastPage: pager.lastPage, graveEnabled: false, pagerUrls: {},
    };
  }

  // V2EX profile: topic-centric, API-backed and deliberately independent of
  // Discuz heat/digest/reply semantics.
  const V2EX_PROFILE = Object.freeze({
    siteId: 'v2ex',
    contentModel: 'topic-replies',
    listModel: 'topic-list',
    replyModel: 'reply',
    supports: Object.freeze({ thanks: true, node: true, member: true, quoteTree: false, pages: false }),
  });
  function v2exHtmlText(html) {
    return String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function normalizeV2exPreview(topic, replies = []) {
    const rendered = String(topic?.content_rendered || topic?.content || '');
    const body = v2exHtmlText(rendered);
    const comments = (Array.isArray(replies) ? replies : []).map((r, i) => ({
      text: v2exHtmlText(r?.content_rendered || r?.content || '').slice(0, 180),
      likes: Number(r?.thanks || r?.likes || r?.member?.thanks || 0),
      // API replies exclude OP — floors start at 1. Never use `once` (CSRF token).
      floor: Number(r?.floor || i + 1),
      pid: String(r?.id || i + 1),
      author: String(r?.member?.username || r?.username || ''),
      authorUrl: r?.member?.username ? `/member/${encodeURIComponent(r.member.username)}` : '',
    })).filter((x) => x.text).sort((a, b) => b.likes - a.likes || a.floor - b.floor);
    return {
      profile: V2EX_PROFILE,
      threadTitle: String(topic?.title || ''),
      excerpt: body.slice(0, 8000),
      hotComments: comments.slice(0, 3),
      replies: comments,
      videoUrls: collectVideoUrls(null, `${rendered}\n${body}`),
      topicId: topic?.id != null ? String(topic.id) : '',
      views: topic?.views != null && topic.views !== '' && Number.isFinite(Number(topic.views)) ? Number(topic.views) : null,
    };
  }

  const DISCOURSE_PROFILE = Object.freeze({
    siteId: 'linuxdo',
    contentModel: 'topic-posts',
    listModel: 'topic-list',
    replyModel: 'post',
    supports: Object.freeze({ likes: true, categories: true, quoteTree: true, pages: false }),
  });

  function discourseHtmlText(html) {
    return String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Discourse like action id is conventionally 2. */
  function discourseLikeCount(post) {
    const explicit = Number(post?.like_count);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const actions = Array.isArray(post?.actions_summary) ? post.actions_summary : [];
    for (const a of actions) {
      if (Number(a?.id) === 2 && Number(a?.count) > 0) return Number(a.count);
    }
    return Number.isFinite(explicit) ? explicit : 0;
  }

  function discourseTopicUrl(pageUrl, tid, slug = '', floor = 0) {
    try {
      const origin = new URL(String(pageUrl || 'https://linux.do/')).origin;
      const base = slug
        ? `${origin}/t/${encodeURIComponent(slug)}/${tid}`
        : `${origin}/t/${tid}`;
      return floor > 1 ? `${base}/${floor}` : base;
    } catch {
      return `/t/${tid}`;
    }
  }

  /**
   * List rows from Discourse topic-list DOM (desktop table / card list).
   * Author: prefer first poster / creator — never substitute last poster.
   */
  function parseDiscourseList(doc, pageUrl) {
    const threads = [];
    const seen = new Set();
    const rows = Array.from(
      doc?.querySelectorAll?.(
        'tr.topic-list-item[data-topic-id], .topic-list-item[data-topic-id], .topic-list-body tr.topic-list-item, .latest-topic-list-item[data-topic-id], .topic-list .topic-list-item',
      ) || [],
    );
    for (const row of rows) {
      const tid = String(
        row.getAttribute('data-topic-id') ||
          discourseTopicId(row.querySelector?.('a.title, a.raw-topic-link, a[href*="/t/"]')?.getAttribute?.('href') || '') ||
          '',
      );
      if (!tid || seen.has(tid)) continue;
      const titleLink =
        row.querySelector?.('a.title.raw-link, a.title.raw-topic-link, a.raw-topic-link, a.title[href*="/t/"]') ||
        row.querySelector?.('a[href*="/t/"]');
      const title = textOf(titleLink);
      if (!title || !titleLink) continue;
      seen.add(tid);
      const href = titleLink.getAttribute?.('href') || titleLink.href || '';
      const url = absUrl(href, pageUrl) || discourseTopicUrl(pageUrl, tid);
      const catEl =
        row.querySelector?.(
          '.badge-category__name, .badge-category .category-name, .badge-category__wrapper .badge-category__name, span.category-name, a.badge-category',
        ) || row.querySelector?.('[data-category-id]');
      const category = textOf(catEl);
      const categoryColor = discourseCategoryColor(catEl);
      const categoryIconSvg = row.querySelector?.('svg.badge-category__icon, .badge-category__icon svg, .badge-category svg.d-icon, .badge-category__wrapper svg');
      const categoryIconUse = categoryIconSvg?.querySelector?.('use');
      const categoryIconRef = String(categoryIconUse?.getAttribute?.('href') || categoryIconUse?.getAttribute?.('xlink:href') || '');
      const categoryIconHref = categoryIconRef;
      const categoryIconClass = String(categoryIconSvg?.getAttribute?.('class') || '').match(/(?:^|\s)d-icon-([\w-]+)/)?.[1] || '';
      const categoryIconId = categoryIconRef.match(/#([\w-]+)$/)?.[1] || categoryIconClass;
      const svgIconData = (svg, ref) => {
        const refId = String(ref || '').match(/#([\w-]+)$/)?.[1] || '';
        const sprite = refId ? doc?.getElementById?.(refId) : null;
        const source = sprite?.querySelectorAll ? sprite : svg;
        const viewBox = String(source?.getAttribute?.('viewBox') || svg?.getAttribute?.('viewBox') || '0 0 24 24');
        const paths = Array.from(source?.querySelectorAll?.('path') || []).slice(0, 8)
          .map((path) => ({ d: String(path.getAttribute?.('d') || '').slice(0, 5000), fillRule: String(path.getAttribute?.('fill-rule') || '') }))
          .filter((path) => path.d);
        return paths.length ? { viewBox, paths } : null;
      };
      const categoryIconData = svgIconData(categoryIconSvg, categoryIconRef);
      const catHref =
        (catEl?.closest?.('a[href*="/c/"]') ||
          row.querySelector?.('a.badge-category__wrapper[href*="/c/"], a.badge-category[href*="/c/"]'))?.getAttribute?.(
          'href',
        ) || '';
      const catSlug = String(catHref.match(/\/c\/([^/?#]+)/)?.[1] || '').trim();
      const tagEls = Array.from(
        row.querySelectorAll?.(
          '.discourse-tags .discourse-tag, a.discourse-tag, .link-bottom-line a[href*="/tag/"], .discourse-tag.box',
        ) || [],
      );
      const tags = [];
      const tagIcons = Object.create(null);
      for (const el of tagEls) {
        let tagSlug = '';
        try {
          tagSlug = decodeURIComponent(String(el.getAttribute?.('href') || '').match(/\/tag\/([^/?#]+)/)?.[1] || '').trim();
        } catch {
          tagSlug = '';
        }
        const visibleTagName = discourseTagName(textOf(el));
        const dataTagName = discourseTagName(el.getAttribute?.('data-tag-name'));
        const name = visibleTagName || dataTagName || tagSlug;
        if (name && name !== category) {
          const iconSvg = el.querySelector?.('svg') ||
            (el.previousElementSibling?.matches?.('.tag-icon, svg')
              ? (el.previousElementSibling.matches('svg') ? el.previousElementSibling : el.previousElementSibling.querySelector('svg'))
              : null);
          const iconUse = iconSvg?.querySelector?.('use');
          const iconRef = String(iconUse?.getAttribute?.('href') || iconUse?.getAttribute?.('xlink:href') || '');
          const iconClass = String(iconSvg?.getAttribute?.('class') || '').match(/(?:^|\s)d-icon-([\w-]+)/)?.[1] || '';
          const iconId = (iconRef.match(/#([\w-]+)$/)?.[1] || iconClass).replace(/^d-icon-/, '');
          const iconStyle = `${String(el.getAttribute?.('style') || '')};${String(el.querySelector?.('.tag-icon')?.getAttribute?.('style') || '')}`;
          const iconColor = iconStyle.match(/(?:--color1|color):\s*([^;]+)/i)?.[1]?.trim() || '';
          const iconData = svgIconData(iconSvg, iconRef);
          if (!tags.includes(name)) tags.push(name);
          if (iconId || iconData || iconRef) {
            const iconInfo = { iconId, iconHref: iconRef, iconColor, ...(iconData || {}) };
            tagIcons[name] = iconInfo;
            if (tagSlug) tagIcons[tagSlug] = iconInfo;
            if (dataTagName) tagIcons[dataTagName] = iconInfo;
          }
        }
        if (tags.length >= 12) break;
      }
      const isSticky =
        row.classList?.contains?.('pinned') ||
        row.classList?.contains?.('pinned-globally') ||
        row.classList?.contains?.('sticky') ||
        !!row.querySelector?.(
          '.topic-status .d-icon-thumbtack, .topic-statuses .d-icon-thumbtack, svg.d-icon-thumbtack, .topic-status[title*="置顶"], .topic-status[title*="pin" i]',
        );
      const posters = Array.from(row.querySelectorAll?.('.posters a, .topic-list-item-poster a, a[data-user-card]') || []);
      const firstPoster = posters[0];
      const author =
        textOf(firstPoster) ||
        String(firstPoster?.getAttribute?.('data-user-card') || firstPoster?.getAttribute?.('title') || '').trim();
      const authorUrl = firstPoster?.href ? absUrl(firstPoster.href, pageUrl) : '';
      const avatar = firstPoster?.querySelector?.('img') || row.querySelector?.('.posters img, img.avatar');
      const avatarUrl = avatar?.getAttribute?.('src') || avatar?.src || '';
      const replyEl =
        row.querySelector?.(
          'a.badge-posts .number, .posts-map .number, .num.posts .number, a.badge-posts, td.num.posts-map, .posts .number',
        ) || null;
      const replies = Math.max(
        0,
        Number(
          parseDiscourseCount(textOf(replyEl), replyEl?.getAttribute?.('title') || '') ||
            parseDiscourseCount(textOf(row.querySelector?.('.posts-map, .num.posts')), '') ||
            0,
        ),
      );
      const viewsEl = row.querySelector?.('.views .number, .num.views .number, td.num.views .number, td.num.views');
      const views = parseDiscourseCount(
        textOf(viewsEl),
        viewsEl?.getAttribute?.('title') || viewsEl?.querySelector?.('[title]')?.getAttribute?.('title') || '',
      );
      const activityEl =
        row.querySelector?.('.age .relative-date, .activity .relative-date, td.age .relative-date, td.activity .relative-date, td.age, td.activity') ||
        null;
      const timeUpdate =
        textOf(activityEl) ||
        String(activityEl?.getAttribute?.('title') || activityEl?.getAttribute?.('data-time') || '').trim();
      const unread =
        row.classList?.contains?.('unread') ||
        row.classList?.contains?.('unread-posts') ||
        !!row.querySelector?.('.badge-notification.unread-posts, .unread-posts');
      threads.push({
        kind: 'thread',
        tid,
        pid: '',
        floor: null,
        url,
        title,
        excerpt: '',
        category,
        categoryColor,
        categoryIconId,
        categoryIconHref,
        categoryIconData,
        node: category ? { title: category, name: catSlug || category, color: categoryColor || '' } : null,
        tags,
        tagIcons,
        author,
        authorName: author,
        authorUrl,
        avatarUrl: avatarUrl ? absUrl(avatarUrl, pageUrl) : '',
        replies,
        replyCount: replies,
        views: views == null ? null : views,
        timeUpdate,
        isSticky,
        isNew: unread,
        unread,
        listPage: 1,
        element: row,
      });
    }
    // SPA / first paint: merge preloaded topic_list so tags/category/counts survive thin DOM.
    for (const pre of parseDiscoursePreloadTopics(doc, pageUrl)) {
      if (!pre?.tid || seen.has(pre.tid)) {
        if (!pre?.tid) continue;
        const live = threads.find((t) => t.tid === pre.tid);
        if (!live) continue;
        if (!live.category && pre.category) {
          live.category = pre.category;
          live.node = pre.node;
        }
        if (!live.categoryColor && pre.categoryColor) {
          live.categoryColor = pre.categoryColor;
          if (live.node) live.node.color = pre.categoryColor;
        }
        if ((!Array.isArray(live.tags) || !live.tags.length) && pre.tags?.length) live.tags = pre.tags.slice();
        else if (Array.isArray(live.tags) && live.tags.some((x) => typeof x !== 'string')) {
          live.tags = discourseTagNames(live.tags);
        }
        if ((live.views == null || live.views === 0) && pre.views != null) live.views = pre.views;
        if ((live.replies == null || live.replies === 0) && pre.replies != null) {
          live.replies = pre.replies;
          live.replyCount = pre.replies;
        }
        if (!live.excerpt && pre.excerpt) live.excerpt = pre.excerpt;
        if (!live.isSticky && pre.isSticky) live.isSticky = true;
        continue;
      }
      if (!pre.title) continue;
      seen.add(pre.tid);
      threads.push(pre);
    }
    return {
      threads,
      hasThreadRows: threads.length > 0,
      page: 1,
      lastPage: 1,
      graveEnabled: false,
      pagerUrls: {},
    };
  }

  /**
   * Search results from Discourse full-page search DOM (.fps-result).
   * One thread per topic (first/best-ranked hit wins; later floors of the
   * same topic are dropped so rail ticks stay 1:1 with topics).
   * Replies/views only when the row actually shows them — never invented.
   */
  function parseDiscourseSearch(doc, pageUrl) {
    const query = linuxdoSearchQuery(pageUrl);
    const keywords = linuxdoSearchKeywords(query);
    const threads = [];
    const seen = new Set();
    let rows = Array.from(doc?.querySelectorAll?.(
      '.search-results .fps-result, .fps-result, .search-result, .fps-topic',
    ) || []);
    if (!rows.length) {
      rows = Array.from(doc?.querySelectorAll?.('.search-results a.search-link[href*="/t/"], a.search-link[href*="/t/"]') || [])
        .map((a) => a.closest?.('.fps-result, .search-result, li, .topic') || a.parentElement || a);
    }
    const countFrom = (row, selectors, labelRe) => {
      for (const sel of selectors) {
        const el = row.querySelector?.(sel);
        if (!el) continue;
        const n = parseDiscourseCount(textOf(el), el.getAttribute?.('title') || '');
        if (n != null) return n;
      }
      const meta = textOf(row.querySelector?.('.search-meta, .fps-meta, .result-meta'));
      const m = meta.match(labelRe);
      return m ? parseDiscourseCount(m[1], '') : null;
    };
    for (const row of rows) {
      if (!row?.querySelector) continue;
      const titleLink = row.querySelector(
        'a.search-link[href*="/t/"], .topic-title a[href*="/t/"], a.topic-title[href*="/t/"], a.title[href*="/t/"], a[href*="/t/"]',
      );
      const href = titleLink?.getAttribute?.('href') || titleLink?.href || '';
      const tid = discourseTopicId(href);
      if (!tid || seen.has(tid)) continue;
      const title = textOf(row.querySelector('.topic-title')) || textOf(titleLink);
      if (!title) continue;
      seen.add(tid);
      const floor = discourseTargetFloor(href);
      const authorEl = row.querySelector('[data-user-card], .author a[href*="/u/"], a[href*="/u/"]');
      const authorHref = authorEl?.getAttribute?.('href') || authorEl?.href || '';
      const author = String(authorEl?.getAttribute?.('data-user-card') || '').trim()
        || textOf(authorEl)
        || decodeURIComponent(authorHref.match(/\/u\/([^/?#]+)/)?.[1] || '');
      const avatar = row.querySelector('.author img, img.avatar');
      const avatarUrl = avatar?.getAttribute?.('src') || avatar?.src || '';
      const catEl = row.querySelector(
        '.search-category .badge-category__name, .badge-category__name, .badge-category .category-name, span.category-name, a.badge-category',
      );
      const category = textOf(catEl);
      const categoryColor = discourseCategoryColor(catEl);
      const catHref = (catEl?.closest?.('a[href*="/c/"]')
        || row.querySelector('a.badge-category__wrapper[href*="/c/"], a.badge-category[href*="/c/"]'))
        ?.getAttribute?.('href') || '';
      const catSlug = String(catHref.match(/\/c\/([^/?#]+)/)?.[1] || '').trim();
      const tags = [];
      for (const el of Array.from(row.querySelectorAll('.discourse-tags .discourse-tag, a.discourse-tag, a[href*="/tag/"]') || [])) {
        const name = discourseTagName(el.getAttribute?.('data-tag-name')) || discourseTagName(textOf(el));
        if (name && name !== category && !tags.includes(name)) tags.push(name);
        if (tags.length >= 12) break;
      }
      const blurbEl = row.querySelector('.blurb');
      let excerpt = textOf(blurbEl);
      const date = textOf(row.querySelector('.blurb .date, .date, time'));
      if (date && excerpt.startsWith(date)) excerpt = excerpt.slice(date.length).replace(/^\s*[-–—]\s*/, '').trim();
      const replies = countFrom(row,
        ['a.badge-posts .number', '.posts-map .number', '.num.posts .number', '.replies .number', '[data-replies]'],
        /(?:回复|replies?)\s*[:：]?\s*([\d,.]+[kKmM]?)/i);
      const views = countFrom(row,
        ['.views .number', '.num.views .number', 'td.num.views', '[data-views]'],
        /(?:浏览|views?)\s*[:：]?\s*([\d,.]+[kKmM]?)/i);
      const likes = countFrom(row, ['.like-count', '.likes .number', '[data-likes]'],
        /(?:点赞|获赞|likes?)\s*[:：]?\s*([\d,.]+[kKmM]?)/i);
      threads.push({
        kind: 'thread',
        tid,
        pid: '',
        floor: floor || null,
        url: absUrl(href, pageUrl) || discourseTopicUrl(pageUrl, tid, '', floor),
        title,
        excerpt: excerpt.slice(0, 500),
        category,
        categoryColor,
        node: category ? { title: category, name: catSlug || category, color: categoryColor || '' } : null,
        tags,
        author,
        authorName: author,
        authorUrl: authorHref ? absUrl(authorHref, pageUrl) : (author ? absUrl(`/u/${encodeURIComponent(author)}`, pageUrl) : ''),
        avatarUrl: avatarUrl ? absUrl(avatarUrl, pageUrl) : '',
        replies: replies == null ? 0 : replies,
        replyCount: replies == null ? 0 : replies,
        repliesKnown: replies != null,
        views: views == null ? null : views,
        likes: likes == null ? 0 : likes,
        timeUpdate: date,
        isSticky: !!row.querySelector?.('.topic-status .d-icon-thumbtack, svg.d-icon-thumbtack'),
        listPage: 1,
        element: row,
      });
    }
    return {
      threads,
      hasThreadRows: threads.length > 0,
      searchQuery: query,
      searchKeywords: keywords,
      page: 1,
      lastPage: 1,
      graveEnabled: false,
      pagerUrls: {},
    };
  }

  /** Visible Discourse posts currently mounted in the thread DOM (virtual scroll partial). */
  function parseDiscoursePosts(doc, pageUrl) {
    const tid = discourseTopicId(pageUrl);
    const posts = [];
    const title =
      textOf(doc?.querySelector?.('.fancy-title, h1.fancy-title, .topic-title h1, #topic-title h1')) ||
      textOf(doc?.querySelector?.('h1'));
    const nodes = Array.from(
      doc?.querySelectorAll?.(
        'article[data-post-id], .topic-post article, .post-stream .topic-post, div[data-post-id].topic-post',
      ) || [],
    );
    for (const node of nodes) {
      const article = node.matches?.('article') ? node : node.querySelector?.('article') || node;
      const pid = String(
        article.getAttribute?.('data-post-id') ||
          node.getAttribute?.('data-post-id') ||
          article.id?.replace(/^post_/i, '') ||
          '',
      );
      const floor = Number(
        article.getAttribute?.('data-post-number') ||
          node.getAttribute?.('data-post-number') ||
          textOf(article.querySelector?.('.post-info .post-date + a, a.post-date, .post-number'))?.match(/(\d+)/)?.[1] ||
          0,
      );
      if (!pid && !floor) continue;
      const cooked = article.querySelector?.('.cooked') || node.querySelector?.('.cooked');
      const fullText = cooked ? cleanPostText(cooked) : textOf(article);
      if (!fullText) continue;
      const userLink =
        article.querySelector?.('a[data-user-card], .names a, .username a, a.username') ||
        node.querySelector?.('a[data-user-card]');
      const authorName =
        String(userLink?.getAttribute?.('data-user-card') || '').trim() || textOf(userLink);
      const authorUrl = userLink?.href ? absUrl(userLink.href, pageUrl) : '';
      const avatar = article.querySelector?.('img.avatar, .post-avatar img') || node.querySelector?.('img.avatar');
      const avatarUrl = avatar?.src ? absUrl(avatar.src, pageUrl) : '';
      const likeBtn = article.querySelector?.('button.like, button[title*="like" i], .like-count');
      const likes = Number(parseIntLoose(textOf(likeBtn)) || 0);
      const isOp = floor === 1 || article.classList?.contains?.('boxed') && posts.length === 0;
      posts.push({
        kind: 'post',
        tid,
        pid: pid || String(floor || 'op'),
        floor: floor || (posts.length === 0 ? 1 : posts.length + 1),
        url: discourseTopicUrl(pageUrl, tid, '', floor || 0),
        excerpt: fullText.slice(0, 8000),
        author: authorName,
        authorName,
        authorUrl,
        avatarUrl,
        isOp: isOp || posts.length === 0,
        likes,
        quoteCount: 0,
        threadTitle: title,
        videoUrls: collectVideoUrls(cooked, fullText),
        element: article,
        listPage: 1,
      });
    }
    if (posts.length && !posts.some((p) => p.isOp)) posts[0].isOp = true;
    return {
      posts,
      threads: posts,
      threadTitle: title,
      hotComments: buildHotComments(posts, 3),
      views: null,
      page: 1,
      lastPage: 1,
      graveEnabled: false,
      pagerUrls: {},
    };
  }

  /**
   * Map Discourse /t/{id}.json (first pack) to a preview pack.
   * Pure data transform — no network. cooked → plain text only.
   */
  function parseDiscourseTopicJson(json, pageUrl = 'https://linux.do/') {
    const topic = json && typeof json === 'object' ? json : {};
    const tid = topic.id != null ? String(topic.id) : discourseTopicId(pageUrl);
    const title = String(topic.title || topic.fancy_title || '');
    const slug = String(topic.slug || '');
    const tags = discourseTagNames(topic.tags);
    const category = String(
      topic.category_name ||
        topic.categoryName ||
        topic.details?.category?.name ||
        '',
    ).trim();
    const categoryColorRaw = String(
      topic.category_color || topic.details?.category?.color || '',
    ).trim();
    const categoryColor = categoryColorRaw
      ? categoryColorRaw.startsWith('#') || categoryColorRaw.includes('(')
        ? categoryColorRaw
        : `#${categoryColorRaw.replace(/^#/, '')}`
      : '';
    const streamPosts = Array.isArray(topic.post_stream?.posts) ? topic.post_stream.posts : [];
    const posts = streamPosts.map((p) => {
      const floor = Number(p?.post_number) || 0;
      const pid = p?.id != null ? String(p.id) : '';
      const text = discourseHtmlText(p?.cooked || '');
      const likes = discourseLikeCount(p);
      return {
        kind: 'post',
        tid,
        pid,
        floor,
        url: discourseTopicUrl(pageUrl, tid, slug, floor),
        excerpt: text.slice(0, 8000),
        author: String(p?.username || p?.display_username || ''),
        authorName: String(p?.username || p?.display_username || ''),
        authorUrl: p?.username ? absUrl(`/u/${encodeURIComponent(p.username)}`, pageUrl) : '',
        avatarUrl: '',
        isOp: floor === 1,
        likes,
        quoteCount: Number(p?.reply_count) || 0,
        replyToFloor: p?.reply_to_post_number != null ? Number(p.reply_to_post_number) || 0 : 0,
        threadTitle: title,
      };
    });
    const op = posts.find((p) => p.isOp) || posts[0] || null;
    const hotComments = posts
      .filter((p) => !p.isOp && p.excerpt)
      .sort((a, b) => b.likes - a.likes || a.floor - b.floor)
      .slice(0, 3)
      .map((p) => ({
        text: String(p.excerpt || '').slice(0, 180),
        likes: Number(p.likes) || 0,
        floor: Number(p.floor) || 0,
        pid: String(p.pid || ''),
        author: String(p.author || ''),
      }));
    const replyCount =
      topic.reply_count != null && Number.isFinite(Number(topic.reply_count))
        ? Number(topic.reply_count)
        : topic.posts_count != null && Number.isFinite(Number(topic.posts_count))
          ? Math.max(0, Number(topic.posts_count) - 1)
          : posts.filter((p) => !p.isOp).length;
    return {
      profile: DISCOURSE_PROFILE,
      threadTitle: title,
      excerpt: String(op?.excerpt || '').slice(0, 8000),
      hotComments,
      posts,
      replies: posts.filter((p) => !p.isOp),
      replyCount,
      topicId: tid,
      slug,
      category,
      categoryColor,
      tags,
      views: topic.views != null && Number.isFinite(Number(topic.views)) ? Number(topic.views) : null,
      author: String(op?.author || topic.details?.created_by?.username || ''),
      authorUrl: op?.authorUrl || '',
      rateSummary: '',
      videoUrls: [],
    };
  }

  function queryParam(href, key) {
    try {
      const u = new URL(href, 'https://example.invalid/');
      return u.searchParams.get(key) || '';
    } catch {
      const m = String(href || '').match(new RegExp('[?&]' + key + '=([^&#]*)', 'i'));
      return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
    }
  }

  function decodeEntities(text) {
    const s = String(text || '');
    if (!s.includes('&')) return s;
    // Lightweight: numeric + common named; avoid DOM for Node tests
    return s
      .replace(/&#(\d+);/g, (_, n) => {
        const c = Number(n);
        return Number.isFinite(c) ? String.fromCodePoint(c) : _;
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
        const c = parseInt(h, 16);
        return Number.isFinite(c) ? String.fromCodePoint(c) : _;
      })
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, ' ');
  }

  function first(el, sel) {
    if (!el || !el.querySelector) return null;
    return el.querySelector(sel);
  }

  function textOf(el) {
    return el ? String(el.textContent || '').trim() : '';
  }

  /**
   * Body text for excerpts / video scan — strip Lookon injected players so a
   * re-parse after card mount does not pollute V2EX OP text with
   * 「B站短链已失效…」 / badge labels, and does not re-collect our own links.
   */
  function cleanPostText(el) {
    if (!el) return '';
    if (!el.querySelector?.('.lookon-forum-video, script, style, noscript')) {
      return textOf(el);
    }
    try {
      const clone = el.cloneNode(true);
      clone
        .querySelectorAll?.('.lookon-forum-video, script, style, noscript')
        ?.forEach?.((node) => node.remove());
      return String(clone.textContent || '').trim();
    } catch {
      return textOf(el);
    }
  }

  function parseIntLoose(text) {
    const n = String(text || '')
      .trim()
      .replace(/,/g, '');
    if (!n || n === '-') return null;
    // Reject non-numeric labels like "下一页"
    if (!/^\d+$/.test(n)) return null;
    const v = Number.parseInt(n, 10);
    return Number.isFinite(v) ? v : null;
  }

  /** Discourse tag field may be a string or `{ name }` / `{ id, name }`. */
  function discourseTagName(raw) {
    if (raw == null) return '';
    if (typeof raw === 'string' || typeof raw === 'number') {
      const s = String(raw).trim();
      return !s || s === '[object Object]' ? '' : s;
    }
    if (typeof raw === 'object') {
      // Prefer display fields only — bare `id` is often numeric / noise.
      const s = String(raw.name || raw.text || raw.title || raw.tag_name || raw.slug || '').trim();
      return !s || s === '[object Object]' ? '' : s;
    }
    return '';
  }

  function discourseTagNames(list, limit = 12) {
    const out = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const name = discourseTagName(raw);
      if (name && !out.includes(name)) out.push(name);
      if (out.length >= Math.max(1, Number(limit) || 12)) break;
    }
    return out;
  }

  /** Prefer Discourse badge CSS var / inline background; else empty. */
  function discourseCategoryColor(el, fallbackColor = '') {
    const nodes = [
      el,
      el?.closest?.('.badge-category__wrapper, .badge-category, a.badge-category'),
      el?.querySelector?.('.badge-category, .badge-category__wrapper'),
    ].filter(Boolean);
    for (const node of nodes) {
      const styleAttr = String(node.getAttribute?.('style') || '');
      const cssVar = styleAttr.match(/--category-badge-color\s*:\s*([^;]+)/i)?.[1]?.trim();
      if (cssVar) return cssVar.startsWith('#') || cssVar.includes('(') ? cssVar : `#${cssVar.replace(/^#/, '')}`;
      const bg = styleAttr.match(/background(?:-color)?\s*:\s*([^;]+)/i)?.[1]?.trim();
      if (bg && !/transparent|none|inherit|initial/i.test(bg)) return bg;
      try {
        if (typeof getComputedStyle === 'function') {
          const cs = getComputedStyle(node);
          const fromVar = String(cs.getPropertyValue?.('--category-badge-color') || '').trim();
          if (fromVar) return fromVar.startsWith('#') || fromVar.includes('(') ? fromVar : `#${fromVar.replace(/^#/, '')}`;
        }
      } catch {
        /* computed style unavailable in some parsers */
      }
    }
    const fb = String(fallbackColor || '').trim();
    if (!fb) return '';
    return fb.startsWith('#') || fb.includes('(') ? fb : `#${fb.replace(/^#/, '')}`;
  }

  /** Discourse list counts: `67`, `1.3k`, `12.5K`, title="1,345". */
  function parseDiscourseCount(text, titleAttr) {
    const titled = String(titleAttr || '').replace(/,/g, '');
    const titledNum = titled.match(/(\d{2,})/);
    if (titledNum) {
      const v = Number(titledNum[1]);
      if (Number.isFinite(v)) return v;
    }
    const s = String(text || '')
      .trim()
      .replace(/,/g, '')
      .replace(/\s+/g, '');
    if (!s || s === '-') return null;
    const plain = parseIntLoose(s);
    if (plain != null) return plain;
    const m = s.match(/^([\d.]+)\s*([kKmMwW万亿])?$/);
    if (!m) return null;
    let n = Number(m[1]);
    if (!Number.isFinite(n)) return null;
    const unit = m[2] || '';
    if (/k/i.test(unit)) n *= 1e3;
    else if (/m/i.test(unit)) n *= 1e6;
    else if (/万/.test(unit)) n *= 1e4;
    else if (/亿/.test(unit)) n *= 1e8;
    return Math.round(n);
  }

  /** Topic rows from Discourse `#data-preloaded` topic_list (SPA / first paint). */
  function parseDiscoursePreloadTopics(doc, pageUrl) {
    try {
      const raw =
        doc?.querySelector?.('#data-preloaded')?.getAttribute?.('data-preloaded') ||
        doc?.documentElement?.getAttribute?.('data-preloaded') ||
        '';
      if (!raw) return [];
      const bag = JSON.parse(raw);
      const topicListRaw =
        bag.topic_list ||
        bag.topicList ||
        (typeof bag === 'object'
          ? Object.values(bag).find((v) => {
              try {
                const parsed = typeof v === 'string' ? JSON.parse(v) : v;
                return parsed && Array.isArray(parsed.topics);
              } catch {
                return false;
              }
            })
          : null);
      const list =
        typeof topicListRaw === 'string'
          ? JSON.parse(topicListRaw)
          : topicListRaw && typeof topicListRaw === 'object'
            ? topicListRaw
            : null;
      const topics = Array.isArray(list?.topics) ? list.topics : [];
      const catNameById = new Map();
      const catColorById = new Map();
      for (const key of Object.keys(bag || {})) {
        if (!/categor/i.test(key)) continue;
        try {
          const block = typeof bag[key] === 'string' ? JSON.parse(bag[key]) : bag[key];
          const cats = Array.isArray(block)
            ? block
            : Array.isArray(block?.category_list?.categories)
              ? block.category_list.categories
              : Array.isArray(block?.categories)
                ? block.categories
                : [];
          for (const c of cats) {
            if (c?.id != null && c?.name) catNameById.set(Number(c.id), String(c.name));
            if (c?.id != null && c?.color) {
              const color = String(c.color).trim();
              catColorById.set(Number(c.id), color.startsWith('#') ? color : `#${color.replace(/^#/, '')}`);
            }
            for (const sub of c?.subcategory_list || c?.subcategories || []) {
              if (sub?.id != null && sub?.name) catNameById.set(Number(sub.id), String(sub.name));
              if (sub?.id != null && sub?.color) {
                const color = String(sub.color).trim();
                catColorById.set(Number(sub.id), color.startsWith('#') ? color : `#${color.replace(/^#/, '')}`);
              }
            }
          }
        } catch {
          /* ignore bad preload blob */
        }
      }
      return topics
        .map((t) => {
          const tid = t?.id != null ? String(t.id) : '';
          if (!tid) return null;
          const slug = String(t.slug || '');
          const tags = discourseTagNames(t.tags);
          const category =
            String(t.category_name || t.categoryName || catNameById.get(Number(t.category_id)) || '').trim();
          const categoryColor = String(
            t.category_color || t.categoryColor || catColorById.get(Number(t.category_id)) || '',
          ).trim();
          const replies =
            t.reply_count != null
              ? Number(t.reply_count)
              : t.posts_count != null
                ? Math.max(0, Number(t.posts_count) - 1)
                : null;
          const views = t.views != null && Number.isFinite(Number(t.views)) ? Number(t.views) : null;
          const posters = Array.isArray(t.posters) ? t.posters : [];
          const opPoster =
            posters.find((p) => /Original Poster|发帖人|楼主/i.test(String(p?.description || ''))) ||
            posters[0] ||
            null;
          const author = String(
            opPoster?.user?.username || opPoster?.username || t.creator?.username || '',
          ).trim();
          return {
            kind: 'thread',
            tid,
            pid: '',
            floor: null,
            url: discourseTopicUrl(pageUrl, tid, slug),
            title: String(t.title || t.fancy_title || '').trim(),
            excerpt: String(t.excerpt || '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 220),
            category,
            categoryColor,
            node: category
              ? { title: category, name: String(t.category_slug || category), color: categoryColor || '' }
              : null,
            tags,
            author,
            authorName: author,
            authorUrl: author ? absUrl(`/u/${encodeURIComponent(author)}`, pageUrl) : '',
            avatarUrl: '',
            replies: Number.isFinite(replies) ? replies : null,
            replyCount: Number.isFinite(replies) ? replies : null,
            views,
            timeUpdate: String(t.bumped_at || t.last_posted_at || t.created_at || ''),
            isSticky: !!(t.pinned || t.pinned_globally),
            isNew: !!t.unseen,
            unread: !!t.unseen,
            listPage: 1,
            element: null,
          };
        })
        .filter(Boolean);
    } catch {
      return [];
    }
  }

  /**
   * Extract forum list page number from a Discuz href.
   * Supports ?page=N and rewrite forum-FID-PAGE.html.
   */
  function pageFromHref(href) {
    const fromQ = parseIntLoose(queryParam(href, 'page'));
    if (fromQ != null && fromQ > 0) return fromQ;
    const m = String(href || '').match(/forum[-_]\d+[-_](\d+)(?:\.html?)?(?:[#?]|$)/i);
    if (m) return parseIntLoose(m[1]);
    // Thread rewrite: thread-TID-PAGE-1.html
    const tm = String(href || '').match(/thread[-_]\d+[-_](\d+)(?:[-_]\d+)?(?:\.html?)?(?:[#?]|$)/i);
    if (tm) return parseIntLoose(tm[1]);
    return null;
  }

  /** Tid from viewthread / rewrite URL. */
  function tidFromUrl(url) {
    // V2EX / Discourse topics live at /t/{id}; Discuz uses ?tid= or thread-{id}-…
    if (isV2exThreadUrl(url)) return v2exTopicId(url);
    if (isLinuxdoThreadUrl(url) || (isLinuxdoHost((() => { try { return new URL(String(url || '')).hostname; } catch { return ''; } })()) && discourseTopicId(url))) {
      return discourseTopicId(url);
    }
    const fromQ = queryParam(url, 'tid');
    if (fromQ) return String(fromQ);
    const m = String(url || '').match(/thread[-_](\d+)/i);
    return m ? m[1] : '';
  }

  /**
   * Floor permalink for a post. Prefer #pid / viewthread anchors; skip report/misc
   * links that also contain pid= (those open Discuz 报告 instead of the floor).
   * @param {Element} root
   * @param {string} pid
   * @param {string} pageUrl
   * @param {number} [page]
   */
  function pickPostFloorHref(root, pid, pageUrl, page = 1) {
    const want = String(pid || '');
    const fallback = `viewthread.php?tid=${tidFromUrl(pageUrl)}&page=${page || 1}#pid${want}`;
    if (!want || !root?.querySelectorAll) return fallback;
    const bad = /misc\.php|mod=report|action=report|mod=post&action=edit|moderator/i;
    /** @type {string[]} */
    const ranked = [];
    for (const a of root.querySelectorAll(`a[href*="pid=${want}"], a[href*="#pid${want}"]`)) {
      const h = String(a.getAttribute('href') || '').trim();
      if (!h || bad.test(h)) continue;
      // Prefer in-thread floor anchors over quote / cross links.
      if (/#pid/i.test(h) && /viewthread|thread[-_]|tid=/i.test(h)) ranked.unshift(h);
      else if (/viewthread|thread[-_]|tid=/i.test(h)) ranked.push(h);
      else if (/forum\.php/i.test(h) && !bad.test(h)) ranked.push(h);
    }
    if (ranked.length) return ranked[0];
    // Safe default: current thread page + hash (no navigation to a foreign pid= URL).
    try {
      const base = String(pageUrl || '').split('#')[0];
      if (base && tidFromUrl(pageUrl)) return `${base}#pid${want}`;
    } catch {
      /* ignore */
    }
    return fallback;
  }

  /** Candidate multipage containers — search / viewthread often have top + bottom pagers. */
  function findPagesDivs(root) {
    if (!root || !root.querySelectorAll) return [];
    const sels = [
      'div.pages_btns div.pages',
      '.pages_btns > .pages',
      '#ct .pages_btns .pages',
      '.forumcontrol .pages',
      '#pgt .pages',
      '#pgt .pg',
      '.pgs .pages',
      '#postlist .pages',
      'body#search div.pages_btns div.pages',
      'body#search div.pages',
      '.searchlist ~ div.pages_btns div.pages',
      '.searchlist ~ div.pages',
      '#postlist ~ .pages_btns .pages',
      '#postlist ~ div.pages',
    ];
    const out = [];
    const seen = new Set();
    for (const sel of sels) {
      for (const el of root.querySelectorAll(sel)) {
        if (seen.has(el)) continue;
        seen.add(el);
        out.push(el);
      }
    }
    // Classic HiPDA / Discuz 7: bare div.pages with real thread/list page links
    if (root.querySelector('#postlist, table[id^="pid"], div.searchlist, #threadlist')) {
      for (const el of root.querySelectorAll('div.pages, div.pg')) {
        if (seen.has(el)) continue;
        if (
          !el.querySelector(
            'a[href*="page="], a[href*="thread-"], a[href*="forum-"], a[href*="viewthread"], a[href*="forumdisplay"], a[href*="search.php"]',
          )
        ) {
          continue;
        }
        seen.add(el);
        out.push(el);
      }
    }
    return out;
  }

  /** Drop empty query values like highlight= that break Discuz multipage fetches. */
  function scrubEmptyParams(u) {
    try {
      const drop = [];
      u.searchParams.forEach((v, k) => {
        if (v == null || String(v).trim() === '') drop.push(k);
      });
      for (const k of drop) u.searchParams.delete(k);
    } catch {
      /* ignore */
    }
    return u;
  }

  /**
   * Map page number → absolute href from Discuz pager links (best source for search.php).
   * @param {Document | Element | null} root
   * @param {string} [pageUrl]
   * @returns {Record<string, string>}
   */
  function collectPagerUrls(root, pageUrl) {
    /** @type {Record<string, string>} */
    const map = Object.create(null);
    if (!root || !root.querySelectorAll) return map;
    const base = pageUrl || (typeof location !== 'undefined' ? location.href : '');
    for (const pagesDiv of findPagesDivs(root)) {
      for (const a of pagesDiv.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href') || '';
        if (!href || /^javascript:/i.test(href)) continue;
        let p = pageFromHref(href);
        const label = textOf(a);
        if (p == null && /^\d+$/.test(label)) p = parseIntLoose(label);
        if (p == null || p < 1) continue;
        const abs = absUrl(href, base);
        if (abs) map[String(p)] = abs;
      }
    }
    return map;
  }

  /**
   * Parse Discuz multipage controls carefully — bare `div.pages` can match
   * unrelated widgets and invent absurd lastPage (e.g. 1000).
   * Prefer the pager that exposes the most page numbers (bottom search pager).
   * @param {Element | null} root
   */
  function parseForumPages(root) {
    let page = 1;
    let lastPage = 1;
    if (!root || !root.querySelector) return { page, lastPage };

    const pagesDivs = findPagesDivs(root);
    if (!pagesDivs.length) return { page, lastPage };

    let best = { page: 1, lastPage: 1, score: -1 };
    for (const pagesDiv of pagesDivs) {
      let cur = 1;
      const strong = pagesDiv.querySelector('strong');
      const strongN = parseIntLoose(textOf(strong));
      if (strongN != null && strongN > 0) cur = strongN;

      const found = [cur];
      const blob = textOf(pagesDiv);
      const mTotal = blob.match(/共\s*(\d+)\s*页/);
      if (mTotal) {
        const total = parseIntLoose(mTotal[1]);
        if (total != null) found.push(total);
      }

      for (const a of pagesDiv.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href') || '';
        let p = pageFromHref(href);
        const label = textOf(a);
        if (p == null && /^\d+$/.test(label)) p = parseIntLoose(label);
        if (p != null && p > 0) found.push(p);
      }

      let last = Math.max(...found);
      // Lone spike (e.g. only current + a bogus 1000) → distrust without 共N页
      if (!mTotal && last >= 500) {
        const modest = found.filter((n) => n < 500);
        const highNear = found.filter((n) => n >= last - 15).length;
        if (modest.length >= 1 && highNear <= 1 && found.length <= 8) {
          last = Math.max(...modest);
        }
      }
      if (!mTotal && last >= 200) {
        const modest = found.filter((n) => n < 200);
        if (modest.length) last = Math.max(cur, ...modest);
      }

      const score = found.length * 10 + last;
      if (score > best.score) {
        best = { page: Math.max(1, cur), lastPage: Math.max(1, last), score };
      }
    }

    return { page: best.page, lastPage: best.lastPage };
  }

  /** HiPDA CDN default (Discuz uc_server middle avatar). */
  const HIPDA_AVATAR_BASE = 'https://img02.4d4y.com/forum/uc_server/data/avatar/';

  function avatarFromUid(uid, base) {
    const id = String(uid || '').replace(/\D/g, '');
    if (!id) return null;
    const pad = id.padStart(9, '0');
    const path = `${pad.slice(0, 3)}/${pad.slice(3, 5)}/${pad.slice(5, 7)}/${pad.slice(7)}_avatar_middle.jpg`;
    const b = String(base || HIPDA_AVATAR_BASE).replace(/\/?$/, '/');
    return b + path;
  }

  /**
   * Resolve avatar base from page imgs, or HiPDA default.
   * @param {Document | Element | null} doc
   * @param {string} [pageUrl]
   */
  function resolveAvatarBase(doc, pageUrl) {
    try {
      const root = doc && doc.querySelectorAll ? doc : null;
      if (root) {
        const img = root.querySelector('img[src*="uc_server/data/avatar"]');
        const src = img && (img.getAttribute('src') || '');
        const m = String(src).match(/^(https?:\/\/[^"'?\s]+)\/\d{3}\/\d{2}\/\d{2}\/\d{2}_avatar_/i);
        if (m) {
          const base = m[1];
          return base.endsWith('/') ? base : `${base}/`;
        }
      }
    } catch {
      /* ignore */
    }
    try {
      const host = new URL(pageUrl || (typeof location !== 'undefined' ? location.href : '')).hostname;
      if (isHipdaHost(host)) return HIPDA_AVATAR_BASE;
    } catch {
      /* ignore */
    }
    return HIPDA_AVATAR_BASE;
  }

  function absUrl(href, pageUrl) {
    try {
      return new URL(String(href || ''), pageUrl || location?.href || 'https://www.4d4y.com/').href;
    } catch {
      return String(href || '');
    }
  }

  /**
   * Detect digest icon with multiple candidates (Discuz templates vary).
   * @param {Element} subjectTh
   * @param {Element} [row]
   */
  function detectDigest(subjectTh, row) {
    const roots = [subjectTh, row].filter(Boolean);
    for (const root of roots) {
      const imgs = root.querySelectorAll('img');
      for (const img of imgs) {
        const src = img.getAttribute('src') || '';
        const alt = img.getAttribute('alt') || '';
        const title = img.getAttribute('title') || '';
        const cls = img.className || '';
        if (DIGEST_SRC.test(src) || DIGEST_SRC.test(alt) || DIGEST_SRC.test(title)) return true;
        if (/digest/i.test(cls)) return true;
        if (/精华/.test(alt) || /精华/.test(title)) return true;
      }
      // Text badge fallback
      if (/精华/.test(root.textContent || '') && root.querySelector('.digest, .badge, em')) {
        /* too noisy — skip bare text */
      }
    }
    return false;
  }

  /**
   * Parse one tbody[id] row (Discuz classic).
   * @param {Element} tbody
   * @param {{ pageUrl?: string, avatarBaseUrl?: string | null }} [opts]
   */
  function parseThreadRow(tbody, opts = {}) {
    if (!tbody) return null;
    const id = tbody.id || '';
    if (/separator/i.test(id)) return null;

    const folderImg = first(tbody, 'td.folder img');
    const folderSrc = folderImg ? folderImg.getAttribute('src') || '' : '';
    const isSticky = folderSrc.includes(STICKY_SRC);
    const isNew = /new/i.test(folderSrc) || folderSrc.includes(NEW_SRC);

    const subjectTh = first(tbody, 'th.subject') || first(tbody, 'th');
    if (!subjectTh) return null;

    const titleLink =
      first(subjectTh, 'span a[href*="tid="]') ||
      first(subjectTh, 'a[href*="tid="]') ||
      first(subjectTh, 'span a') ||
      first(subjectTh, 'a');
    if (!titleLink) return null;

    const href = titleLink.getAttribute('href') || '';
    const tid = queryParam(href, 'tid') || tidFromUrl(href);
    if (!tid) return null;

    const title = decodeEntities(textOf(titleLink));
    const isDigest = detectDigest(subjectTh, tbody);

    const authorTd = first(tbody, 'td.author');
    if (!authorTd) return null;
    const authorLink = first(authorTd, 'cite a') || first(authorTd, 'a');
    if (!authorLink) return null;
    const pageUrl = opts.pageUrl || (typeof location !== 'undefined' ? location.href : '');
    const author = textOf(authorLink);
    const authorHref = authorLink.getAttribute('href') || '';
    const authorId =
      queryParam(authorHref, 'uid') ||
      (String(authorHref).match(/space[-_]uid[-_](\d+)/i) || [])[1] ||
      '';
    let authorUrl = '';
    if (authorHref) {
      authorUrl = absUrl(authorHref, pageUrl);
      try {
        const u = new URL(authorUrl);
        if (/\/forum\/home\.php$/i.test(u.pathname)) u.pathname = '/home.php';
        if (/\/forum\/space[-_]uid[-_]/i.test(u.pathname)) {
          u.pathname = u.pathname.replace(/^\/forum\//i, '/');
        }
        authorUrl = u.href;
      } catch {
        /* keep */
      }
    }
    const timeCreate = textOf(first(authorTd, 'em')) || null;
    if (!timeCreate) return null;

    const lastPostTd = first(tbody, 'td.lastpost');
    const timeUpdateEl = lastPostTd ? first(lastPostTd, 'em a') || first(lastPostTd, 'em') : null;
    // Prefer linked last-post time; plain em without link may be empty
    let timeUpdate = null;
    if (lastPostTd) {
      const linked = first(lastPostTd, 'em a');
      if (linked) timeUpdate = textOf(linked);
    }

    const numsTd = first(tbody, 'td.nums');
    if (!numsTd) return null;
    const replyText = textOf(first(numsTd, 'strong'));
    const viewText = textOf(first(numsTd, 'em'));
    if (!replyText && replyText !== '0') {
      // strong missing — try whole nums "12/340"
      const raw = textOf(numsTd);
      const parts = raw.split('/');
      if (parts.length >= 2) {
        /* handled below via fallbacks */
      } else if (!raw) return null;
    }

    const replies =
      parseIntLoose(replyText) ??
      parseIntLoose(String(textOf(numsTd)).split('/')[0]);
    const views =
      parseIntLoose(viewText) ??
      parseIntLoose(String(textOf(numsTd)).split('/')[1]);

    const lastPostAuthor = lastPostTd
      ? textOf(first(lastPostTd, 'cite a') || first(lastPostTd, 'cite'))
      : '';

    const withPic = Array.from(tbody.querySelectorAll('img.attach')).some((img) => {
      const src = img.getAttribute('src') || '';
      return src.endsWith(ATTACH_IMAGE_SUFFIX);
    });

    const url = absUrl(href, pageUrl);
    // Prefer in-row avatar img if Discuz skin already rendered one
    let avatarUrl = null;
    const rowAv =
      first(tbody, 'img[src*="avatar"]') ||
      first(authorTd, 'img') ||
      first(tbody, 'td.icon img[src*="http"]');
    if (rowAv) {
      const src = rowAv.getAttribute('src') || '';
      if (/avatar|uc_server/i.test(src) && !/noavatar|folder|pin_|digest|poll|attach/i.test(src)) {
        avatarUrl = absUrl(src, pageUrl);
      }
    }
    if (!avatarUrl && authorId) {
      avatarUrl = avatarFromUid(authorId, opts.avatarBaseUrl || resolveAvatarBase(null, pageUrl));
    }

    return {
      tid: String(tid),
      title,
      author,
      authorId: authorId || '',
      authorUrl,
      avatarUrl,
      timeCreate,
      timeUpdate,
      replies: replies,
      views: views,
      replyCountText: replyText || String(replies ?? ''),
      viewCountText: viewText || String(views ?? ''),
      isDigest,
      isNew,
      isSticky,
      withPic,
      lastPostAuthor,
      url,
      element: tbody,
    };
  }

  /**
   * Parse list page document.
   * @param {Document | Element} doc
   * @param {{ pageUrl?: string, avatarBaseUrl?: string | null }} [opts]
   */
  function parseThreadList(doc, opts = {}) {
    const root = doc && doc.querySelectorAll ? doc : null;
    if (!root) {
      return {
        threads: [],
        hasThreadRows: false,
        graveEnabled: false,
        missingTimeUpdate: 0,
        page: 1,
        lastPage: 1,
      };
    }

    const pageUrl = opts.pageUrl || (typeof location !== 'undefined' ? location.href : '');
    const avatarBaseUrl = opts.avatarBaseUrl || resolveAvatarBase(root, pageUrl);
    const rowOpts = { ...opts, pageUrl, avatarBaseUrl };

    /** Prefer board list rows with ids; search pages use div.searchlist / datatable. */
    let tbodies = Array.from(root.querySelectorAll('tbody[id]'));
    if (!tbodies.length || isHipdaSearchUrl(pageUrl)) {
      const searchRows = Array.from(
        root.querySelectorAll(
          'div.searchlist tbody, body#search table.datatable tbody, table.datatable tbody',
        ),
      );
      if (searchRows.length) tbodies = searchRows;
    }
    const threads = [];
    const seen = new Set();
    let missingTimeUpdate = 0;
    for (const tb of tbodies) {
      const row = parseThreadRow(tb, rowOpts);
      if (!row || seen.has(row.tid)) continue;
      seen.add(row.tid);
      if (!row.timeUpdate) missingTimeUpdate += 1;
      threads.push(row);
    }

    const graveEnabled = threads.length > 0 && missingTimeUpdate < threads.length;
    const { page, lastPage } = parseForumPages(root);
    const pagerUrls = collectPagerUrls(root, pageUrl);

    return {
      threads,
      hasThreadRows: threads.length > 0 || tbodies.length > 0,
      graveEnabled,
      missingTimeUpdate,
      page,
      lastPage,
      pagerUrls,
    };
  }

  const VIDEO_URL_HOST_RE =
    /(youtube\.com|youtu\.be|youtube-nocookie\.com|douyin\.com|iesdouyin\.com|bilibili\.com|b23\.tv|xiaohongshu\.com|xhslink\.(?:cn|com))/i;
  const VIDEO_URL_IN_TEXT_RE = new RegExp(
    '(?:https?:\\/\\/)?(?:' +
      'v\\.douyin\\.com\\/[A-Za-z0-9_-]+\\/?' +
      '|(?:(?:www|m)\\.)?(?:douyin|iesdouyin)\\.com\\/[^\\s"\'<>]+' +
      '|(?:(?:www|m)\\.)?bilibili\\.com\\/[^\\s"\'<>]+' +
      '|b23\\.tv\\/[A-Za-z0-9]+' +
      '|(?:(?:www|m|music)\\.)?youtube\\.com\\/[^\\s"\'<>]+' +
      '|youtu\\.be\\/[A-Za-z0-9_-]+' +
      '|(?:(?:www|m)\\.)?xiaohongshu\\.com\\/[^\\s"\'<>]+' +
      '|xhslink\\.(?:cn|com)\\/[^\\s"\'<>]+' +
      ')',
    'gi',
  );

  /** Pull share URLs from anchors + embeds + body text before excerpt truncate. */
  function collectVideoUrls(msgEl, fullText) {
    const out = [];
    const seen = Object.create(null);
    const push = (raw) => {
      let value = String(raw || '').trim();
      if (!value) return;
      value = value.replace(/[.,;:!?'")\]}，。；：、！？）】》”’…]+$/g, '');
      if (!/^https?:\/\//i.test(value)) value = 'https://' + value;
      let url;
      try {
        url = new URL(value);
      } catch {
        return;
      }
      if (!VIDEO_URL_HOST_RE.test(url.hostname)) return;
      // Prefer https so http://b23.tv/x and https://b23.tv/x don't double-mount.
      if (url.protocol === 'http:') url.protocol = 'https:';
      const href = url.href;
      const key = href.replace(/\/+$/, '').toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push(href);
    };
    if (msgEl && msgEl.querySelectorAll) {
      for (const a of msgEl.querySelectorAll('a[href]')) {
        // Skip Lookon-injected footers ("在B站打开") — they duplicate real anchors
        // and can inflate sidepanel into two B站 cards after MutationObserver reparse.
        if (a.closest?.('.lookon-forum-video')) continue;
        push(a.getAttribute('href') || a.href || '');
      }
      // V2EX turns youtu.be / youtube links into <iframe class="embedded_video"> —
      // textContent loses the src, so scan embeds explicitly.
      for (const frame of msgEl.querySelectorAll(
        'iframe[src], iframe[data-src], video[src], source[src]',
      )) {
        if (frame.closest?.('.lookon-forum-video')) continue;
        push(
          frame.getAttribute('src') ||
            frame.getAttribute('data-src') ||
            frame.src ||
            '',
        );
      }
    }
    if (fullText) {
      VIDEO_URL_IN_TEXT_RE.lastIndex = 0;
      let match;
      while ((match = VIDEO_URL_IN_TEXT_RE.exec(fullText)) !== null) {
        push(match[0]);
      }
    }
    return out.slice(0, 4);
  }

  /**
   * Parse one Discuz viewthread floor into a rail-compatible row
   * (same shape as list threads so the Guomu dock can reuse paint/hit).
   * @param {Element} root
   * @param {{ pageUrl?: string, avatarBaseUrl?: string | null, page?: number }} [opts]
   */
  function parsePostRow(root, opts = {}) {
    if (!root || !root.querySelector) return null;
    const pageUrl = opts.pageUrl || '';
    const idAttr = root.id || '';
    let pid =
      queryParam(pageUrl, 'pid') ||
      (idAttr.match(/^pid(\d+)$/i) || [])[1] ||
      (idAttr.match(/^post_(\d+)$/i) || [])[1] ||
      '';
    if (!pid) {
      const msg = first(root, '[id^="postmessage_"]');
      const mm = msg && (msg.id || '').match(/postmessage_(\d+)/i);
      if (mm) pid = mm[1];
    }
    if (!pid) {
      const a = first(root, 'a[href*="pid="]');
      if (a) pid = queryParam(a.getAttribute('href') || '', 'pid') || '';
    }
    if (!pid) return null;

    // Floor number: "1#", "#2", "电梯直达" etc.
    let floor = null;
    const floorCandidates = [
      first(root, '.postinfo strong a'),
      first(root, '.pi strong a'),
      first(root, 'a[id^="postnum"]'),
      first(root, '.plc .pi strong'),
    ];
    for (const el of floorCandidates) {
      const raw = textOf(el).replace(/[#＃号楼楼层\s]/g, '');
      const n = parseIntLoose(raw);
      if (n != null && n > 0) {
        floor = n;
        break;
      }
    }

    const authorLink =
      first(root, '.authi .xw1') ||
      first(root, 'td.pls .authi a') ||
      first(root, '.postauthor cite a') ||
      first(root, '.pls .pi a') ||
      first(root, 'a[href*="uid="]');
    const author = textOf(authorLink) || '匿名';
    const authorHref = (authorLink && authorLink.getAttribute('href')) || '';
    const authorId =
      queryParam(authorHref, 'uid') ||
      (String(authorHref).match(/space[-_]uid[-_](\d+)/i) || [])[1] ||
      '';
    // HiPDA home lives at site root, not under /forum/
    let authorUrl = '';
    if (authorHref) {
      authorUrl = absUrl(authorHref, pageUrl);
      try {
        const u = new URL(authorUrl);
        if (/\/forum\/home\.php$/i.test(u.pathname)) u.pathname = '/home.php';
        if (/\/forum\/space[-_]uid[-_]/i.test(u.pathname)) {
          u.pathname = u.pathname.replace(/^\/forum\//i, '/');
        }
        authorUrl = u.href;
      } catch {
        /* keep */
      }
    }

    let timeCreate = null;
    const timeEl =
      first(root, '[id^="authorposton"]') ||
      first(root, '.authi em') ||
      first(root, '.pti em') ||
      first(root, '.postinfo em');
    if (timeEl) {
      const raw = textOf(timeEl).replace(/^发表于\s*/i, '').trim();
      timeCreate = raw || null;
    }

    const msgEl =
      first(root, `[id="postmessage_${pid}"]`) ||
      first(root, 'td.t_f') ||
      first(root, '.t_f') ||
      first(root, '.pcb');
    let excerpt = '';
    /** Full body length (before truncate) — drives Guomu tick width. */
    let textLen = 0;
    /** Full video share URLs (anchors + body) — excerpt truncate must not drop these. */
    let videoUrls = [];
    if (msgEl) {
      const clone = msgEl.cloneNode(true);
      for (const junk of clone.querySelectorAll(
        'script, style, .quote, .blockcode, .pstatus, .tip, noscript, .lookon-forum-video',
      )) {
        junk.remove();
      }
      const full = textOf(clone).replace(/\s+/g, ' ').trim();
      textLen = full.length;
      // Keep enough body for sidebar long-fold expand (was 120 → expand always empty).
      excerpt = textLen > 8000 ? full.slice(0, 8000) : full;
      videoUrls = collectVideoUrls(msgEl, full);
    }

    let avatarUrl = null;
    const avImg =
      first(root, '.avatar img') ||
      first(root, 'td.pls img[src*="avatar"]') ||
      first(root, 'img[src*="uc_server/data/avatar"]');
    if (avImg) {
      const src = avImg.getAttribute('src') || '';
      if (src && !/noavatar|icon|smilies/i.test(src)) avatarUrl = absUrl(src, pageUrl);
    }
    if (!avatarUrl && authorId) {
      avatarUrl = avatarFromUid(authorId, opts.avatarBaseUrl || resolveAvatarBase(null, pageUrl));
    }

    // Never take the first a[href*="pid="] — Discuz report/misc links also carry pid=
    // and would send sidepanel clicks to the 报告 page.
    const href = pickPostFloorHref(root, pid, pageUrl, opts.page || 1);
    const url = absUrl(href, pageUrl);

    const title =
      excerpt ||
      (floor != null ? `#${floor} ${author}` : `${author} 的回复`);
    const imageMap = msgEl ? Array.from(msgEl.querySelectorAll('img')).map((img) => ({ url: absUrl(img.getAttribute('src') || img.getAttribute('file') || '', pageUrl), pid: String(pid) })).filter((x) => x.url) : [];
    const quoteTargets = msgEl ? Array.from(msgEl.querySelectorAll('.quote a[href], blockquote a[href], a[href*="#pid"], a[href*="pid="]')).map((a) => {
      try { const u = new URL(a.href, pageUrl); return u.hash.match(/pid(\d+)/i)?.[1] || u.searchParams.get('pid') || ''; } catch { return ''; }
    }).filter(Boolean) : [];

    const authorStats = parsePostAuthorStats(root) || {};

    return {
      tid: String(pid),
      pid: String(pid),
      floor: floor != null ? floor : null,
      title,
      excerpt,
      textLen,
      videoUrls,
      author,
      authorId,
      authorUrl,
      avatarUrl,
      authorLevel: authorStats.level || '',
      authorPoints: authorStats.points || '',
      authorPosts: authorStats.posts || '',
      authorOnline: authorStats.online || '',
      authorJoined: authorStats.joinedDate || '',
      authorTodayActive: authorStats.todayActive || '',
      timeCreate,
      timeUpdate: null,
      replies: null,
      views: null,
      isDigest: false,
      isNew: false,
      isSticky: floor === 1,
      withPic: !!(msgEl && msgEl.querySelector('img')),
      imageMap,
      quoteTargets,
      quoteCount: 0,
      rateSummary: parseRateSummary(root),
      lastPostAuthor: '',
      url,
      element: root,
      kind: 'post',
    };
  }

  /**
   * Discuz rate / score block → short preview line (e.g. "+12").
   * @param {Element} root
   */
  function parseRateSummary(root) {
    if (!root || !root.querySelector) return '';
    const rateEl =
      first(root, '.rate') ||
      first(root, '.rateinfo') ||
      first(root, '.ratecl') ||
      first(root, '.ratl') ||
      first(root, '[id^="rate_"]');
    if (!rateEl) return '';
    const raw = textOf(rateEl).replace(/\s+/g, ' ').trim();
    if (!raw) return '';
    const scored = raw.match(/([+\-]\d+)/);
    if (scored) return scored[1];
    const labeled = raw.match(/(?:总评分|评分|威望|金钱|魅力)[^\d+\-]*([+\-]?\d+)/);
    if (labeled) {
      const n = Number(labeled[1]);
      if (Number.isFinite(n)) return n > 0 ? `+${n}` : String(n);
    }
    return raw.length > 28 ? `${raw.slice(0, 26)}…` : raw;
  }

  /**
   * Recompute quoteCount across a post set (same page or multipage merge).
   * @param {Array<{ pid?: string, quoteTargets?: string[], quoteCount?: number }>} posts
   */
  function applyQuoteCounts(posts) {
    const rows = Array.isArray(posts) ? posts : [];
    const quoteCounts = new Map();
    for (const post of rows) {
      for (const target of post.quoteTargets || []) {
        const key = String(target || '');
        if (!key) continue;
        quoteCounts.set(key, (quoteCounts.get(key) || 0) + 1);
      }
    }
    for (const post of rows) {
      post.quoteCount = quoteCounts.get(String(post.pid || '')) || 0;
    }
    return rows;
  }

  /**
   * Top quoted floors on the current page → preview hot-comment rows.
   * @param {Array<{ excerpt?: string, title?: string, quoteCount?: number, floor?: number|null, pid?: string }>} posts
   * @param {number} [limit]
   */
  function buildHotComments(posts, limit = 3) {
    const cap = Math.max(1, Number(limit) || 3);
    return (Array.isArray(posts) ? posts : [])
      .filter((p) => Number(p?.quoteCount) > 0)
      .sort((a, b) => Number(b.quoteCount) - Number(a.quoteCount) || Number(a.floor) - Number(b.floor))
      .slice(0, cap)
      .map((p) => ({
        text: String(p.excerpt || p.title || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        likes: Number(p.quoteCount) || 0,
        floor: Number(p.floor) || 0,
        pid: String(p.pid || ''),
      }))
      .filter((row) => row.text);
  }

  /**
   * Parse Discuz viewthread post list into rail rows.
   * @param {Document | Element} doc
   * @param {{ pageUrl?: string, avatarBaseUrl?: string | null }} [opts]
   */
  function discuzThreadTitle(root) {
    const subject = textOf(root.querySelector('#thread_subject')) ||
      textOf(root.querySelector('h1.ts, #ct h1, #postlist h1, #nav h1, .viewthread h1')) ||
      root.querySelector('meta[property="og:title"]')?.getAttribute('content');
    const title = String(root.title || textOf(root.querySelector('title')) || '')
      .replace(/\s*[-|]\s*(?:HiPDA|4D4Y|Powered by Discuz!).*$/i, '')
      .replace(/\s+-\s+Discovery$/i, '');
    return String(subject || title).replace(/\s+/g, ' ').trim();
  }

  function parsePostList(doc, opts = {}) {
    const root = doc && doc.querySelectorAll ? doc : null;
    if (!root) {
      return {
        posts: [],
        threads: [],
        hasPosts: false,
        page: 1,
        lastPage: 1,
        tid: '',
        graveEnabled: false,
      };
    }
    const pageUrl = opts.pageUrl || (typeof location !== 'undefined' ? location.href : '');
    const avatarBaseUrl = opts.avatarBaseUrl || resolveAvatarBase(root, pageUrl);
    const { page, lastPage } = parseForumPages(root);
    const tid = tidFromUrl(pageUrl);

    /** @type {Element[]} */
    let nodes = Array.from(root.querySelectorAll('#postlist > table[id^="pid"]'));
    if (!nodes.length) {
      nodes = Array.from(root.querySelectorAll('#postlist table[id^="pid"]'));
    }
    if (!nodes.length) {
      nodes = Array.from(root.querySelectorAll('#postlist [id^="post_"]'));
    }
    if (!nodes.length) {
      nodes = Array.from(root.querySelectorAll('table[id^="pid"]'));
    }

    const seen = new Set();
    const posts = [];
    for (const node of nodes) {
      const row = parsePostRow(node, { pageUrl, avatarBaseUrl, page });
      if (!row || seen.has(row.tid)) continue;
      seen.add(row.tid);
      row.listPage = page;
      posts.push(row);
    }
    // Fill missing floors by document order.
    // Never invent floor 1 on page > 1 — that would mis-tag the first reply as OP.
    const pageNum = Math.max(1, Number(page) || 1);
    let auto = pageNum > 1 ? null : 1;
    for (const p of posts) {
      if (p.floor == null) {
        if (auto != null) {
          p.floor = auto;
          auto += 1;
        }
      } else {
        auto = Math.max(auto || 0, Number(p.floor) || 0) + 1;
      }
      if (p.floor != null && (!p.title || p.title === `${p.author} 的回复`)) {
        p.title = `#${p.floor} ${p.author}${p.excerpt ? ' · ' + p.excerpt : ''}`;
      }
    }
    const floor1Author = String(posts.find((post) => Number(post.floor) === 1)?.authorId || '');
    const firstAuthorId = String(floor1Author || opts.opAuthorId || '');
    if (firstAuthorId && opts.onOpAuthor) opts.onOpAuthor(firstAuthorId);
    for (const post of posts) {
      // Floor-1 OP only when we actually saw floor 1 (not an auto-fill on later pages)
      post.isOp =
        (!!floor1Author && Number(post.floor) === 1) ||
        (!!firstAuthorId && String(post.authorId || '') === firstAuthorId);
    }
    applyQuoteCounts(posts);
    const hotComments = buildHotComments(posts, 3);
    const threadTitle = discuzThreadTitle(root);
    for (const post of posts) {
      post.hotComments = hotComments;
      if (!post.threadTitle) post.threadTitle = threadTitle;
    }

    const pagerUrls = collectPagerUrls(root, pageUrl);

    return {
      posts,
      // Alias so list rail / snapshot code can treat floors as "threads"
      threads: posts,
      hasPosts: posts.length > 0,
      hasThreadRows: posts.length > 0,
      page,
      lastPage,
      tid,
      threadTitle,
      hotComments,
      graveEnabled: false,
      pagerUrls,
    };
  }

  /**
   * Xiaohongshu media extraction. The note page's <video src> is usually a
   * blob: MSE URL (truthy, but not downloadable), and __INITIAL_STATE__
   * escapes slashes as \u002F, so a plain masterUrl regex never matches.
   * Parse the state properly and collect every candidate, best first:
   * originVideoKey CDN pool -> h264 master/backup -> h265/av1 -> mediaV2.
   */
  const XHS_VIDEO_CDNS = [
    'https://sns-video-bd.xhscdn.com',
    'https://sns-video-qc.xhscdn.com',
    'https://sns-video-hw.xhscdn.com',
    'https://sns-video-qn.xhscdn.com',
  ];

  function xhsHttpsUrl(raw) {
    const value = String(raw || '').trim().replace(/^http:/i, 'https:');
    return /^https:\/\//i.test(value) ? value : '';
  }

  function xhsSliceObject(text, fromIndex) {
    const brace = text.indexOf('{', fromIndex);
    if (brace < 0) return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = brace; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) return text.slice(brace, i + 1);
    }
    return null;
  }

  function xhsFindNote(state, noteId) {
    if (!state || typeof state !== 'object') return null;
    // Live MAIN `__INITIAL_STATE__` is Vue-reactive; unwrap `{ value }` bags.
    const rootNote = xhsUnwrap(state.note) || {};
    const detailMap = xhsUnwrap(rootNote.noteDetailMap) || {};
    const noteDataRoot = xhsUnwrap(state.noteData) || {};
    const direct = [
      noteId && xhsUnwrap(xhsUnwrap(detailMap[noteId])?.note),
      xhsUnwrap(xhsUnwrap(noteDataRoot.data)?.noteData),
      xhsUnwrap(noteDataRoot.noteData),
      ...Object.values(detailMap).map((v) => xhsUnwrap(xhsUnwrap(v)?.note)),
    ];
    const isNote = (nRaw) => {
      const n = xhsUnwrap(nRaw);
      if (!n || typeof n !== 'object' || Array.isArray(n)) return false;
      const nid = n.noteId || n.note_id || n.id;
      if (noteId && String(nid || '') !== String(noteId)) return false;
      // Feed/detail bags may use snake_case, or ship interact before media hydrates.
      return Boolean(
        n.video ||
          n.imageList ||
          n.image_list ||
          n.interactInfo ||
          n.interact_info ||
          n.type ||
          n.desc,
      ) && Boolean(nid || n.type || n.title || n.desc);
    };
    for (const node of direct) if (isNote(node)) return xhsUnwrap(node);
    let fallback = null;
    const stack = [state];
    const seen = new Set();
    while (stack.length) {
      const cur = xhsUnwrap(stack.pop());
      if (!cur || typeof cur !== 'object' || seen.has(cur)) continue;
      seen.add(cur);
      if (isNote(cur)) {
        const n = xhsUnwrap(cur);
        const nid = n.noteId || n.note_id || n.id;
        if (!noteId || String(nid) === String(noteId)) return n;
        fallback = fallback || n;
      }
      stack.push(...(Array.isArray(cur) ? cur : Object.values(cur)));
      if (seen.size > 4000) break;
    }
    return fallback;
  }

  /** Prefer SPA-updated window state; frozen script tags lag after in-place opens. */
  function xhsLiveState(doc) {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.__INITIAL_STATE__) {
        return globalThis.__INITIAL_STATE__;
      }
    } catch {
      /* ignore */
    }
    const stateScript = [...(doc?.querySelectorAll?.('script') || [])].find((s) =>
      (s.textContent || '').includes('__INITIAL_STATE__'),
    );
    return xhsParseState(stateScript?.textContent || '');
  }

  /** Resolve a usable https image URL from cover / imageList item shapes. */
  function xhsImageUrl(raw) {
    const img = xhsUnwrap(raw) || {};
    if (typeof img === 'string') return xhsHttpsUrl(img);
    const info0 = xhsUnwrap((img.infoList || img.info_list || [])[0]) || {};
    return (
      xhsHttpsUrl(img.urlDefault || img.url_default) ||
      xhsHttpsUrl(img.urlPre || img.url_pre) ||
      xhsHttpsUrl(img.url) ||
      xhsHttpsUrl(info0.url) ||
      ''
    );
  }

  /** All distinct image URLs from a note/card (cover + imageList), order preserved. */
  function xhsImageListUrls(note) {
    const n = xhsUnwrap(note) || {};
    const out = [];
    const push = (raw) => {
      const url = xhsImageUrl(raw);
      if (url && !out.includes(url)) out.push(url);
    };
    push(n.cover);
    const list = n.imageList || n.image_list;
    if (Array.isArray(list)) {
      for (const item of list) push(item);
    }
    const video = xhsUnwrap(n.video) || {};
    push(video.image);
    return out;
  }

  function xhsStreamUrls(stream, out) {
    // Stream keys are not just h264/h265: current PC pages use EF4 (h264),
    // EF5 (hevc), EF6/EF7 (often empty), and there is no consumer/
    // originVideoKey at all. Walk every key. Default download is the free,
    // compatible path: EF4/h264 MP4 straight from the CDN, no server and
    // no transcoding. Higher HEVC renditions stay as later candidates.
    if (!stream || typeof stream !== 'object') return;
    const rows = [];
    for (const [codec, list] of Object.entries(stream)) {
      if (Array.isArray(list)) {
        for (const row of list) rows.push({ ...row, _codec: row?.videoCodec || codec });
      }
    }
    const rank = (row) => (/^(EF4|h264|avc)$/i.test(row?._codec || '') ? 0 : 1);
    rows.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Number(b?.height || 0) - Number(a?.height || 0) ||
        Number(b?.videoBitrate || 0) - Number(a?.videoBitrate || 0),
    );
    for (const row of rows) {
      const master = xhsHttpsUrl(row?.masterUrl || row?.mediaUrl);
      if (master) out.push(master);
      for (const backup of row?.backupUrls || []) {
        const url = xhsHttpsUrl(backup);
        if (url) out.push(url);
      }
    }
  }

  function isXhsGoneNoise(value) {
    return /你访问的页面不见了|页面不存在|内容不存在|笔记不存在|该笔记不存在/i.test(String(value || ''));
  }

  function extractXhsMedia(html, pageUrl, domVideoSrc = '') {
    const noteId =
      String(pageUrl || '').match(/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i)?.[1] || '';
    const source = String(html || '');
    const urls = [];
    let coverUrl = '';
    let imageUrls = [];
    let title = '';
    let desc = '';

    const stateAt = source.indexOf('__INITIAL_STATE__');
    if (stateAt >= 0) {
      const raw = xhsSliceObject(source, stateAt);
      let state = null;
      try {
        // State is JS, not strict JSON: bare `undefined` appears.
        state = raw ? JSON.parse(raw.replace(/:\s*undefined(?=[,}\]])/g, ':null')) : null;
      } catch {
        state = null;
      }
      const note = xhsFindNote(state, noteId);
      if (note) {
        title = String(note.title || '');
        desc = String(note.desc || note.description || '');
        imageUrls = xhsImageListUrls(note);
        coverUrl =
          imageUrls[0] ||
          xhsImageUrl(note.cover) ||
          xhsImageUrl((note.imageList || note.image_list || [])[0]) ||
          xhsImageUrl(note.video?.image);
        const video = note.video || {};
        const originKey = String(
          video.consumer?.originVideoKey || video.consumer?.origin_video_key || '',
        ).replace(/^\/+/, '');
        if (originKey && !/^https?:/i.test(originKey)) {
          for (const cdn of XHS_VIDEO_CDNS) urls.push(`${cdn}/${originKey}`);
        }
        xhsStreamUrls(video.media?.stream, urls);
        // mediaV2 is a JSON string on newer pages; streams hide inside it.
        let mediaV2 = video.mediaV2;
        if (typeof mediaV2 === 'string') {
          try { mediaV2 = JSON.parse(mediaV2); } catch { mediaV2 = null; }
        }
        const v2Stream = mediaV2?.video?.media?.stream || mediaV2?.media?.stream || mediaV2?.stream;
        if (v2Stream) xhsStreamUrls(v2Stream, urls);
        const direct = xhsHttpsUrl(video.url);
        if (direct) urls.push(direct);
      }
    }

    if (!urls.length) {
      // Fallback for state shapes JSON.parse still rejects: unescape first,
      // the old regex required https:// right after the quote and never hit.
      const flat = source.replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
      const originKey = flat.match(/"originVideoKey"\s*:\s*"([^"]+)"/)?.[1];
      if (originKey) for (const cdn of XHS_VIDEO_CDNS) urls.push(`${cdn}/${originKey.replace(/^\/+/, '')}`);
      for (const m of flat.matchAll(/"masterUrl"\s*:\s*"(https?:[^"]+)"/g)) {
        const url = xhsHttpsUrl(m[1]);
        if (url) urls.push(url);
      }
    }

    // DOM <video> only as a last resort, and never blob:/data: (MSE player).
    const domUrl = xhsHttpsUrl(domVideoSrc);
    if (domUrl) urls.push(domUrl);

    const videoUrls = [...new Set(urls)];
    const keyMap = new Map();
    if (stateAt >= 0) {
      try {
        const state = JSON.parse((xhsSliceObject(source, stateAt) || '').replace(/:\s*undefined(?=[,}\]])/g, ':null'));
        const note = xhsFindNote(state, noteId);
        if (note?.video) {
          root.LookonXhsCdn?.xhsCollectPaths?.(note.video.media?.stream, keyMap);
          let mv2 = note.video.mediaV2;
          if (typeof mv2 === 'string') { try { mv2 = JSON.parse(mv2); } catch { mv2 = null; } }
          root.LookonXhsCdn?.xhsCollectPaths?.(mv2?.video?.media?.stream || mv2?.media?.stream || mv2?.stream, keyMap);
        }
      } catch { /* state parse already guarded above */ }
    }
    const videoKeys = root.LookonXhsCdn?.xhsSortKeys?.([...keyMap.values()]) || [];
    if (coverUrl && !imageUrls.includes(coverUrl)) imageUrls = [coverUrl, ...imageUrls];
    return {
      noteId,
      title,
      desc,
      coverUrl,
      imageUrls,
      videoUrl: videoUrls[0] || '',
      videoUrls,
      videoKeys,
    };
  }

  function xhsParseState(source) {
    const stateAt = String(source || '').indexOf('__INITIAL_STATE__');
    if (stateAt < 0) return null;
    const raw = xhsSliceObject(String(source), stateAt);
    try { return raw ? JSON.parse(raw.replace(/:\s*undefined(?=[,}\]])/g, ':null')) : null; }
    catch { return null; }
  }

  // Auth for /api/sns/web/v1/feed. Prefer note-level token; user tokens inside
  // noteCard are a different scope and will 406.
  function xhsAuthFromUrl(raw, base) {
    try {
      const u = new URL(String(raw || ''), base || 'https://www.xiaohongshu.com/');
      return {
        token: u.searchParams.get('xsec_token') || '',
        source: u.searchParams.get('xsec_source') || '',
      };
    } catch {
      return { token: '', source: '' };
    }
  }

  // Feed items carry the note xsecToken at item level ({id, noteCard,
  // xsecToken}). Explore card hrefs also carry ?xsec_token= — see xhsAuthFromUrl.
  // The user object inside noteCard has its own xsecToken; ignore that.
  function extractXhsToken(html, tid) {
    const state = xhsParseState(html);
    let found = '';
    const walk = (node, depth) => {
      if (found || !node || typeof node !== 'object' || depth > 12) return;
      const id = node.id || node.noteId || node.note_id;
      if (id === tid) {
        const token = node.xsecToken || node.xsec_token;
        if (typeof token === 'string' && token && (node.noteCard || node.note_card || node.modelType === 'note')) {
          found = token;
          return;
        }
      }
      for (const v of Object.values(node)) walk(v, depth + 1);
    };
    walk(state, 0);
    if (found) return found;
    // Last resort: scrape the note's own explore/discovery href from HTML.
    if (tid) {
      const re = new RegExp(
        String.raw`/(?:explore|discovery/item)/${tid}[^"'\\s>]*[?&]xsec_token=([^&"'\\s#]+)`,
        'i',
      );
      const m = String(html || '').match(re);
      if (m) {
        try { return decodeURIComponent(m[1]); } catch { return m[1]; }
      }
    }
    return found;
  }

  function extractXhsMediaFromNote(note) {
    const urls = [];
    const video = note?.video || {};
    const originKey = String(video.consumer?.originVideoKey || video.consumer?.origin_video_key || '').replace(/^\/+/, '');
    if (originKey && !/^https?:/i.test(originKey)) {
      for (const cdn of XHS_VIDEO_CDNS) urls.push(`${cdn}/${originKey}`);
    }
    xhsStreamUrls(video.media?.stream, urls);
    let mediaV2 = video.mediaV2;
    if (typeof mediaV2 === 'string') { try { mediaV2 = JSON.parse(mediaV2); } catch { mediaV2 = null; } }
    const v2Stream = mediaV2?.video?.media?.stream || mediaV2?.media?.stream || mediaV2?.stream;
    if (v2Stream) xhsStreamUrls(v2Stream, urls);
    const direct = xhsHttpsUrl(video.url);
    if (direct) urls.push(direct);
    const videoUrls = [...new Set(urls)];
    const keyMap = root.LookonXhsCdn?.xhsCollectPaths?.(video.media?.stream) || new Map();
    let mv2 = video.mediaV2;
    if (typeof mv2 === 'string') { try { mv2 = JSON.parse(mv2); } catch { mv2 = null; } }
    root.LookonXhsCdn?.xhsCollectPaths?.(mv2?.video?.media?.stream || mv2?.media?.stream || mv2?.stream, keyMap);
    const videoKeys = root.LookonXhsCdn?.xhsSortKeys?.([...keyMap.values()]) || [];
    const imageUrls = xhsImageListUrls(note);
    const coverUrl =
      imageUrls[0] ||
      xhsImageUrl(note?.cover) ||
      xhsImageUrl((note?.imageList || note?.image_list || [])[0]) ||
      xhsImageUrl(video?.image) ||
      '';
    return {
      title: String(note?.title || note?.displayTitle || ''),
      desc: String(note?.desc || note?.description || ''),
      coverUrl,
      imageUrls: coverUrl && !imageUrls.includes(coverUrl) ? [coverUrl, ...imageUrls] : imageUrls,
      videoUrl: videoUrls[0] || '',
      videoUrls,
      videoKeys,
      tags: xhsTagList(note, note?.title, note?.desc),
    };
  }

  /** Build explore URL that keeps the note-scoped xsec_token (bare /explore/id 404s). */
  function xhsNoteUrl(tid, token, source, base) {
    const id = String(tid || '');
    if (!/^[0-9a-f]{24}$/i.test(id)) return '';
    try {
      const u = new URL(`/explore/${id}`, base || 'https://www.xiaohongshu.com/');
      const tok = String(token || '').trim();
      if (tok) {
        u.searchParams.set('xsec_token', tok);
        u.searchParams.set('xsec_source', String(source || '').trim() || 'pc_feed');
      }
      return u.href;
    } catch {
      return `https://www.xiaohongshu.com/explore/${id}`;
    }
  }

  /** Unwrap Vue ref-ish `{ value: T }` bags that appear in live MAIN state. */
  function xhsUnwrap(value, depth = 0) {
    if (!value || typeof value !== 'object' || depth > 4) return value;
    if ('value' in value && Object.keys(value).length <= 3) {
      try {
        return xhsUnwrap(value.value, depth + 1);
      } catch {
        return value;
      }
    }
    return value;
  }

  function xhsFeedRowsFromState(state) {
    if (!state || typeof state !== 'object') return [];
    const root = xhsUnwrap(state);
    const candidates = [
      xhsUnwrap(root.feed)?.feeds,
      root.feeds,
      xhsUnwrap(xhsUnwrap(root.feed)?.value)?.feeds,
      xhsUnwrap(root.search)?.feeds,
      xhsUnwrap(root.homefeed)?.feeds,
      xhsUnwrap(root.homeFeed)?.feeds,
    ];
    for (const raw of candidates) {
      const list = xhsUnwrap(raw);
      if (Array.isArray(list) && list.length) return list;
    }
    return [];
  }

  /** Keep XHS count labels like `1.2万` / `999+` readable in the sidepanel. */
  function xhsCountLabel(raw) {
    const s = String(raw ?? '')
      .replace(/\s+/g, '')
      .trim();
    if (!s || s === '0' || s === '0.0') return '';
    if (!/[\d]/.test(s)) return '';
    return s;
  }

  function xhsCountNumber(raw) {
    const label = xhsCountLabel(raw);
    if (!label) return 0;
    const m = label.match(/^([\d.]+)\s*([万wW亿])?/);
    if (!m) return Number(String(label).replace(/[^\d.]/g, '')) || 0;
    const n = Number(m[1]) || 0;
    const unit = m[2] || '';
    if (/万|w/i.test(unit)) return Math.round(n * 10000);
    if (/亿/.test(unit)) return Math.round(n * 100000000);
    return Math.round(n);
  }

  /** Topic / hash tags from note card or #hashtags in title/desc. */
  function xhsTagList(cardRaw, ...textBits) {
    const card = xhsUnwrap(cardRaw) || {};
    const out = [];
    const seen = new Set();
    const push = (raw) => {
      let s = String(raw || '')
        .replace(/^#/, '')
        .replace(/\s+/g, '')
        .trim();
      if (!s || s.length > 24) return;
      const key = s.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(s);
    };
    const bags = [
      card.tagList,
      card.tag_list,
      card.hashTag,
      card.hash_tag,
      card.topics,
      card.topicList,
      card.topic_list,
    ];
    for (const bag of bags) {
      const list = xhsUnwrap(bag);
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const row = xhsUnwrap(item) || {};
        push(
          row.name ||
            row.tagName ||
            row.tag_name ||
            row.title ||
            row.id ||
            (typeof item === 'string' ? item : ''),
        );
        if (out.length >= 8) return out;
      }
    }
    const blob = textBits
      .map((x) => String(x || ''))
      .join(' ');
    for (const m of blob.matchAll(/#([^\s#　]{1,24})/g)) {
      push(m[1]);
      if (out.length >= 8) break;
    }
    return out;
  }

  /** Author id + optional user-scoped xsec from noteCard.user. */
  function xhsAuthorFromUser(userRaw) {
    const user = xhsUnwrap(userRaw) || {};
    const authorId = String(
      user.userId || user.user_id || user.id || '',
    ).trim();
    const authorXsecToken = String(user.xsecToken || user.xsec_token || '').trim();
    return {
      authorId: /^[0-9a-f]{24}$/i.test(authorId) ? authorId : '',
      authorXsecToken,
      nickname: String(user.nickname || user.nickName || user.name || '').trim(),
    };
  }

  /**
   * MediaCrawler / xiaohongshu-mcp shape:
   * interactions: [{ type: 'fans'|'follows'|'interaction', count }]
   */
  function xhsFansFromInteractions(interactionsRaw) {
    const list = xhsUnwrap(interactionsRaw);
    if (!Array.isArray(list)) return '';
    for (const item of list) {
      const row = xhsUnwrap(item) || {};
      if (String(row.type || '') === 'fans') {
        return xhsCountLabel(row.count ?? row.value ?? '');
      }
    }
    return '';
  }

  /** Fans (+ nickname) from a user-profile __INITIAL_STATE__ bag. */
  function xhsFansFromProfileState(stateRaw) {
    const state = xhsUnwrap(stateRaw) || {};
    const page =
      xhsUnwrap(state.userPageData) ||
      xhsUnwrap(xhsUnwrap(state.user)?.userPageData) ||
      xhsUnwrap(state.user) ||
      state;
    const fans =
      xhsFansFromInteractions(page?.interactions) ||
      xhsCountLabel(
        page?.fans ||
          page?.followerCount ||
          page?.basicInfo?.fans ||
          '',
      );
    const basic = xhsUnwrap(page?.basicInfo || page?.userBasicInfo || page) || {};
    return {
      fans,
      fansLabel: fans,
      nickname: String(basic.nickname || basic.nickName || basic.name || '').trim(),
    };
  }

  /** likes / comments / collects (+ optional fans) from note interact + user bags. */
  function xhsInteractMetrics(interactRaw, userRaw, cardRaw) {
    const interact = xhsUnwrap(interactRaw) || {};
    const user = xhsUnwrap(userRaw) || {};
    const card = xhsUnwrap(cardRaw) || {};
    const likesLabel = xhsCountLabel(
      interact.likedCount ||
        interact.liked_count ||
        card.likedCount ||
        card.liked_count ||
        '',
    );
    const commentsLabel = xhsCountLabel(
      interact.commentCount ||
        interact.comment_count ||
        card.commentCount ||
        card.comment_count ||
        '',
    );
    const collectsLabel = xhsCountLabel(
      interact.collectedCount ||
        interact.collected_count ||
        interact.collectCount ||
        interact.collect_count ||
        card.collectedCount ||
        card.collected_count ||
        '',
    );
    const fansLabel = xhsCountLabel(
      user.fans ||
        user.fan ||
        user.followerCount ||
        user.follower_count ||
        user.fansCount ||
        user.fans_count ||
        card.fans ||
        card.followerCount ||
        xhsFansFromInteractions(user.interactions) ||
        '',
    );
    return {
      likesLabel,
      commentsLabel,
      collectsLabel,
      fansLabel,
      likes: xhsCountNumber(likesLabel),
      replies: xhsCountNumber(commentsLabel),
      collects: xhsCountNumber(collectsLabel),
      fans: fansLabel,
    };
  }

  /** Hot comments nested on a feed/detail note (when the payload includes them). */
  function xhsHotCommentsFromNote(noteRaw, limit = 3) {
    const note = xhsUnwrap(noteRaw) || {};
    const bags = [
      note.comments,
      note.commentList,
      note.comment_list,
      note.hotComments,
      note.hot_comments,
      note.topComments,
      note.top_comments,
      xhsUnwrap(note.comment)?.comments,
      xhsUnwrap(note.comment)?.commentList,
    ];
    const out = [];
    const seen = new Set();
    for (const bag of bags) {
      const list = xhsUnwrap(bag);
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const row = xhsUnwrap(item) || {};
        const content =
          xhsUnwrap(row.content) ||
          xhsUnwrap(row.comment) ||
          row;
        const text = String(
          content?.content ||
            content?.text ||
            content?.desc ||
            row.content ||
            row.text ||
            row.excerpt ||
            '',
        )
          .replace(/\s+/g, ' ')
          .trim();
        if (!text || isXhsGoneNoise(text) || seen.has(text)) continue;
        seen.add(text);
        const user = xhsUnwrap(content?.user || row.user || row.userInfo) || {};
        const likes = xhsCountNumber(
          content?.likeCount ||
            content?.like_count ||
            content?.likedCount ||
            content?.liked_count ||
            row.likeCount ||
            row.like_count ||
            row.likedCount ||
            row.likes ||
            '',
        );
        out.push({
          text: text.slice(0, 160),
          likes,
          author: String(user.nickname || user.nickName || user.name || row.author || '').trim(),
        });
        if (out.length >= Math.max(1, Number(limit) || 3)) return out;
      }
    }
    return out;
  }

  /**
   * Explore / search feed cards from __INITIAL_STATE__ — covers + note tokens live
   * here. DOM imgs are often lazy/empty until scrolled, which used to blank the
   * sidepanel masonry. Prefer live `window.__INITIAL_STATE__` (SPA-updated) over
   * the frozen script tag.
   */
  function parseXhsListFromState(doc, pageUrl) {
    const state = xhsLiveState(doc);
    if (!state) return [];
    const feeds = xhsFeedRowsFromState(state);
    const threads = [];
    const seen = new Set();
    for (const rawRow of feeds) {
      const row = xhsUnwrap(rawRow);
      if (!row || typeof row !== 'object') continue;
      const card = xhsUnwrap(row.noteCard || row.note_card || row.note || row);
      if (!card || typeof card !== 'object') continue;
      const tid = String(
        row.id || card.noteId || card.note_id || card.id || '',
      );
      if (!/^[0-9a-f]{24}$/i.test(tid) || seen.has(tid)) continue;
      seen.add(tid);
      const user = xhsUnwrap(card.user || card.userInfo || {}) || {};
      const interact = xhsUnwrap(card.interactInfo || card.interact_info || {}) || {};
      const video = xhsUnwrap(card.video || {}) || {};
      const metrics = xhsInteractMetrics(interact, user, card);
      const imageUrls = xhsImageListUrls(card);
      const coverUrl =
        imageUrls[0] ||
        xhsImageUrl(card.cover) ||
        xhsImageUrl((card.imageList || card.image_list || [])[0]) ||
        xhsImageUrl(video.image) ||
        '';
      const token = String(row.xsecToken || row.xsec_token || '').trim();
      const source = 'pc_feed';
      const desc = String(card.desc || card.description || '')
        .replace(/\s+/g, ' ')
        .trim();
      const title = String(
        card.displayTitle || card.title || desc || '',
      )
        .replace(/\s+/g, ' ')
        .trim();
      if (!title || isXhsGoneNoise(title)) continue;
      const authorInfo = xhsAuthorFromUser(user);
      const author = authorInfo.nickname;
      const tags = xhsTagList(card, title, desc);
      const excerpt = !desc || isXhsGoneNoise(desc) || desc === title
        ? ''
        : desc.slice(0, 480);
      threads.push({
        kind: 'topic',
        tid,
        title: title.slice(0, 120),
        excerpt,
        url: xhsNoteUrl(tid, token, source, pageUrl),
        xsecToken: token,
        xsecSource: source,
        author,
        authorName: author,
        authorId: authorInfo.authorId,
        authorXsecToken: authorInfo.authorXsecToken,
        likes: metrics.likes,
        likesLabel: metrics.likesLabel,
        replies: metrics.replies,
        commentsLabel: metrics.commentsLabel,
        collects: metrics.collects,
        collectsLabel: metrics.collectsLabel,
        fans: metrics.fans,
        fansLabel: metrics.fansLabel,
        tags,
        coverUrl,
        imageUrls: coverUrl && !imageUrls.includes(coverUrl) ? [coverUrl, ...imageUrls] : imageUrls,
        videoUrl: '',
        avatarUrl: xhsHttpsUrl(user.avatar || user.images || user.image),
        comments: [],
        hotComments: [],
      });
    }
    return threads;
  }

  function xhsCoverFromDomCard(card, avatarUrl) {
    const coverEl =
      card?.querySelector?.(
        '.cover img, a.cover img, .note-item img, section img, a[href*="/explore/"] img, a[href*="/discovery/item/"] img',
      ) ||
      [...(card?.querySelectorAll?.('img') || [])].find((img) => {
        const src = img.currentSrc || img.src || img.getAttribute?.('data-src') || '';
        return src && src !== avatarUrl && !/avatar/i.test(src);
      });
    let url =
      coverEl?.currentSrc ||
      coverEl?.src ||
      coverEl?.getAttribute?.('data-src') ||
      '';
    if (!url && coverEl?.srcset) {
      url = String(coverEl.srcset).split(',')[0]?.trim().split(/\s+/)[0] || '';
    }
    if (!url) {
      const bgHost =
        card?.querySelector?.('a.cover, .cover, [class*="cover"]') || card;
      const style = String(bgHost?.getAttribute?.('style') || '');
      const m = style.match(/url\(\s*['"]?(https?:[^'")\s]+)/i);
      if (m) url = m[1];
    }
    return xhsHttpsUrl(url);
  }

  /**
   * Generic adapter registry — HiPDA first; more Discuz skins later.
   */
  function xhsVideoUrl(root) {
    const video = root.querySelector('video');
    for (const raw of [video?.currentSrc, video?.src, root.querySelector('video source')?.src]) {
      if (/^https?:\/\//i.test(raw || '')) return raw;
    }
    // Inspect serialized page data, never execute page scripts. Blob URLs belong
    // to the page player and cannot be used as downloadable media addresses.
    const html = root.documentElement?.innerHTML || root.innerHTML || '';
    for (const match of html.matchAll(/"masterUrl"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
      try {
        const url = JSON.parse('"' + match[1] + '"');
        if (/^https?:\/\//i.test(url)) return url;
      } catch { /* malformed state: keep looking */ }
    }
    return '';
  }

  /**
   * Read a count node. Unlike xhsCountLabel, keep explicit `0` so 评/藏=0 is
   * distinguishable from "not scraped yet" (which the UI shows as —).
   */
  function xhsDomCount(wrap) {
    if (!wrap) return { label: '', known: false };
    const countEl =
      wrap.matches?.('.count, span.count') ? wrap :
      wrap.querySelector?.('.count, span.count') || wrap;
    const s = String(countEl?.textContent || '')
      .replace(/\s+/g, '')
      .trim();
    if (s === '0' || s === '0.0') return { label: '0', known: true };
    const label = xhsCountLabel(s);
    if (label) return { label, known: true };
    // Wrapper found with an empty .count — XHS often hides a literal 0.
    if (wrap.querySelector?.('.count, span.count') && !s) {
      return { label: '0', known: true };
    }
    return { label: '', known: false };
  }

  /** Note-detail engage bar (赞/藏/评) — same wrappers as feed cards. */
  function xhsInteractFromNoteDom(doc) {
    // Prefer the bottom engage bar — never climb into the comment list.
    const roots = [
      doc?.querySelector?.('.note-detail-mask .engage-bar'),
      doc?.querySelector?.('.note-container .engage-bar'),
      doc?.querySelector?.('#noteContainer .engage-bar'),
      doc?.querySelector?.('.engage-bar-container .engage-bar'),
      doc?.querySelector?.('.engage-bar, .buttons.engage-bar, .interactions'),
      doc?.querySelector?.('#noteContainer, .note-detail, .note-container, .note-content'),
      doc,
    ].filter(Boolean);
    const pick = (sels) => {
      for (const root of roots) {
        for (const sel of sels) {
          const wrap = root.querySelector?.(sel);
          const hit = xhsDomCount(wrap);
          if (hit.known) return hit;
        }
      }
      return { label: '', known: false };
    };
    const like = pick([
      '.like-wrapper',
      '.like-lottie + .count',
      '[class*="like-wrapper"]',
    ]);
    const comment = pick([
      '.chat-wrapper',
      '.comment-wrapper',
      '[class*="chat-wrapper"]',
    ]);
    const collect = pick([
      '.collect-wrapper',
      '.star-wrapper',
      '[class*="collect-wrapper"]',
    ]);
    const numKeepZero = (label) =>
      label === '0' || label === '0.0' ? 0 : xhsCountNumber(label);
    return {
      likesLabel: like.label,
      commentsLabel: comment.label,
      collectsLabel: collect.label,
      likes: numKeepZero(like.label),
      replies: numKeepZero(comment.label),
      collects: numKeepZero(collect.label),
      likesKnown: like.known,
      commentsKnown: comment.known,
      collectsKnown: collect.known,
    };
  }

  /**
   * Merge live MAIN state + engage-bar DOM into a thread (rail + parse share this).
   * Free / no API — call before any signed /feed.
   */
  function xhsApplyLiveMetrics(thread, doc, noteId) {
    if (!thread || typeof thread !== 'object') return false;
    const tid = String(noteId || thread.tid || '');
    let changed = false;
    const state = xhsLiveState(doc);
    const note = (tid && xhsFindNote(state, tid)) || {};
    const user = xhsUnwrap(note.user || note.userInfo) || {};
    let metrics = xhsInteractMetrics(
      note.interactInfo || note.interact_info,
      user,
      note,
    );
    const urlTid = String((doc?.location?.pathname || '')).match(/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i)?.[1] || '';
    const dom = urlTid && tid && urlTid === tid
      ? xhsInteractFromNoteDom(doc || (typeof document !== 'undefined' ? document : null))
      : {};
    if (!metrics.likesLabel && dom.likesLabel) {
      metrics = { ...metrics, likesLabel: dom.likesLabel, likes: dom.likes };
    }
    if (!metrics.commentsLabel && (dom.commentsLabel || dom.commentsKnown)) {
      metrics = {
        ...metrics,
        commentsLabel: dom.commentsLabel || '0',
        replies: dom.commentsLabel === '0' ? 0 : dom.replies,
      };
    }
    if (!metrics.collectsLabel && (dom.collectsLabel || dom.collectsKnown)) {
      metrics = {
        ...metrics,
        collectsLabel: dom.collectsLabel || '0',
        collects: dom.collectsLabel === '0' ? 0 : dom.collects,
      };
    }
    const interact = note.interactInfo || note.interact_info || {};
    const hydrated = !!(
      interact.commentCount != null ||
      interact.comment_count != null ||
      interact.collectedCount != null ||
      interact.collected_count != null ||
      interact.collectCount != null ||
      interact.collect_count != null ||
      dom.commentsKnown ||
      dom.collectsKnown ||
      metrics.commentsLabel ||
      metrics.collectsLabel
    );

    const setLabel = (key, labelKey, n, label) => {
      if (label == null || label === '') return;
      if (String(thread[labelKey] || '') === String(label) && Number(thread[key] || 0) === Number(n || 0)) {
        return;
      }
      thread[key] = n;
      thread[labelKey] = label;
      changed = true;
    };
    if (metrics.likesLabel) setLabel('likes', 'likesLabel', metrics.likes, metrics.likesLabel);
    else if (metrics.likes > 0) setLabel('likes', 'likesLabel', metrics.likes, String(metrics.likes));
    if (metrics.commentsLabel || (hydrated && (interact.commentCount != null || interact.comment_count != null || dom.commentsKnown))) {
      setLabel(
        'replies',
        'commentsLabel',
        metrics.replies,
        metrics.commentsLabel || String(metrics.replies || 0),
      );
    }
    if (metrics.collectsLabel || (hydrated && (interact.collectedCount != null || interact.collected_count != null || interact.collectCount != null || dom.collectsKnown))) {
      setLabel(
        'collects',
        'collectsLabel',
        metrics.collects,
        metrics.collectsLabel || String(metrics.collects || 0),
      );
    }
    if (hydrated && !thread.xhsMetricsHydrated) {
      thread.xhsMetricsHydrated = true;
      changed = true;
    }
    if (Object.keys(note).length) {
      const media = extractXhsMediaFromNote(note);
      if (media.coverUrl && !thread.coverUrl) {
        thread.coverUrl = media.coverUrl;
        changed = true;
      }
      if (
        Array.isArray(media.imageUrls) &&
        media.imageUrls.length &&
        !(Array.isArray(thread.imageUrls) && thread.imageUrls.length >= media.imageUrls.length)
      ) {
        thread.imageUrls = media.imageUrls;
        if (!thread.coverUrl) thread.coverUrl = media.imageUrls[0];
        changed = true;
      }
      const noteDesc = String(note.desc || note.description || '').trim();
      if (noteDesc && noteDesc.length > String(thread.excerpt || '').length) {
        thread.excerpt = noteDesc;
        changed = true;
      }
      if (media.title && !String(thread.title || '').trim()) {
        thread.title = media.title;
        changed = true;
      }
      const author = xhsAuthorFromUser(user);
      if (author.nickname && !String(thread.author || '').trim()) {
        thread.author = author.nickname;
        thread.authorName = author.nickname;
        changed = true;
      }
      if (author.authorId && !thread.authorId) {
        thread.authorId = author.authorId;
        changed = true;
      }
    }
    return changed;
  }

  function parseXhsPage(doc, pageUrl, kind) {
    const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
    const threads = [];
    if (kind === 'xhs-note') {
      // Prefer note-scoped selectors — bare `.title` / `.desc` match site chrome
      // and the 404 shell ("你访问的页面不见了") during SPA transitions.
      const titleEl = doc.querySelector(
        '#detail-title, .note-content .title, #noteContainer .title, .note-detail .title',
      );
      const bodyEl = doc.querySelector(
        '#detail-desc, .note-content .desc, #noteContainer .desc, .note-detail .desc, .note-text',
      );
      let title = text(titleEl);
      let body = text(bodyEl);
      const stateScript = [...doc.querySelectorAll('script')].find((s) =>
        (s.textContent || '').includes('__INITIAL_STATE__'),
      );
      const noteIdFromUrl =
        String(pageUrl || '').match(/\/(?:explore|discovery\/item)\/([0-9a-f]{24})/i)?.[1] || '';
      // SPA in-place open updates window.__INITIAL_STATE__; the script tag stays
      // on the feed shell and often lacks this note's interactInfo / imageList.
      const noteState = xhsLiveState(doc);
      const noteCard = xhsUnwrap(xhsFindNote(noteState, noteIdFromUrl)) || {};
      const fromNote = Object.keys(noteCard).length
        ? extractXhsMediaFromNote(noteCard)
        : null;
      const fromScript = extractXhsMedia(
        stateScript?.textContent || '',
        pageUrl,
        doc.querySelector('#noteContainer video, .note-detail-mask video, video')?.src || '',
      );
      const media = {
        noteId: noteIdFromUrl || fromScript.noteId || String(noteCard.noteId || noteCard.note_id || ''),
        title: fromNote?.title || fromScript.title || '',
        desc: fromNote?.desc || fromScript.desc || '',
        coverUrl: fromNote?.coverUrl || fromScript.coverUrl || '',
        imageUrls: (fromNote?.imageUrls && fromNote.imageUrls.length
          ? fromNote.imageUrls
          : fromScript.imageUrls) || [],
        videoUrl: fromNote?.videoUrl || fromScript.videoUrl || '',
        videoUrls: (fromNote?.videoUrls && fromNote.videoUrls.length
          ? fromNote.videoUrls
          : fromScript.videoUrls) || [],
        videoKeys: (fromNote?.videoKeys && fromNote.videoKeys.length
          ? fromNote.videoKeys
          : fromScript.videoKeys) || [],
        tags: fromNote?.tags || [],
      };
      if (!title || isXhsGoneNoise(title)) title = media.title || '';
      if (!body || isXhsGoneNoise(body)) body = media.desc || '';
      const auth = xhsAuthFromUrl(pageUrl, pageUrl);
      const noteUser = xhsUnwrap(noteCard.user || noteCard.userInfo) || {};
      const authorInfo = xhsAuthorFromUser(noteUser);
      // Prefer note-scoped author nodes — bare a[href*=/user/profile/] often hits
      // the logged-in "我" in the site header and poisons the data wall.
      const authorEl = doc.querySelector(
        '#noteContainer .author-wrapper .name, .note-detail .author-wrapper .name, .author-wrapper .username, .author-wrapper .name, .note-content .name',
      );
      const authorProfile = parseXhsAuthor(doc);
      const authorName =
        authorInfo.nickname ||
        text(authorEl) ||
        authorProfile.name ||
        '';
      const coverUrl =
        media.coverUrl ||
        xhsCoverFromDomCard(
          doc.querySelector('#noteContainer, .note-detail, .note-container, .note-detail-mask') ||
            doc,
          authorProfile.avatarUrl || '',
        ) ||
        '';
      const imageUrls = Array.isArray(media.imageUrls) && media.imageUrls.length
        ? media.imageUrls
        : coverUrl
          ? [coverUrl]
          : [];
      if (coverUrl && !imageUrls.includes(coverUrl)) imageUrls.unshift(coverUrl);
      const noteTitle = title || media.title || '';
      const noteBody = body.slice(0, 1200);
      const draft = {
        kind: 'post',
        tid: media.noteId,
        floor: 1,
        title: noteTitle,
        videoUrl: media.videoUrl || xhsVideoUrl(doc),
        videoUrls: media.videoUrls,
        videoKeys: media.videoKeys,
        coverUrl,
        imageUrls,
        xsecToken: auth.token,
        xsecSource: auth.source,
        excerpt: noteBody,
        author: authorName,
        authorName,
        authorId: authorInfo.authorId,
        authorXsecToken: authorInfo.authorXsecToken,
        likes: 0,
        likesLabel: '',
        replies: 0,
        commentsLabel: '',
        collects: 0,
        collectsLabel: '',
        fans: '',
        fansLabel: '',
        tags: (media.tags && media.tags.length)
          ? media.tags
          : xhsTagList(noteCard, noteTitle, noteBody),
        isOp: true,
        url: pageUrl,
      };
      // Live state + engage-bar DOM first (free). Signed /feed stays a last resort.
      xhsApplyLiveMetrics(draft, doc, media.noteId);
      if (!draft.fans && !draft.fansLabel) {
        const fans = xhsCountLabel(authorProfile.fans) || '';
        draft.fans = fans;
        draft.fansLabel = fans;
      }
      threads.push(draft);
      const comments = [];
      doc.querySelectorAll('.comment-item, .comments-el .comment, .comment').forEach((el) => {
        const name = text(el.querySelector('.name, .author'));
        const content = text(el.querySelector('.content, .note-text'));
        const likeText = text(el.querySelector('.like .count, .like-wrapper, .count'));
        if (content && !isXhsGoneNoise(content)) {
          comments.push({
            author: name,
            authorName: name,
            excerpt: content.slice(0, 1200),
            likes: Number(String(likeText).replace(/[^0-9.]/g, '')) || 0,
          });
        }
      });
      comments.sort((a, b) => b.likes - a.likes);
      // Keep comments on the cover card — do not explode into forum floor rows.
      if (threads[0]) {
        if (!threads[0].replies) threads[0].replies = comments.length;
        if (!threads[0].commentsLabel && comments.length) {
          threads[0].commentsLabel = String(comments.length);
        }
        threads[0].comments = comments;
        threads[0].hotComments = comments.slice(0, 8).map((c) => ({
          text: c.excerpt.slice(0, 160),
          likes: c.likes,
          author: c.author || c.authorName || '',
        }));
      }
    } else {
      // Prefer __INITIAL_STATE__ feed (covers + note tokens). DOM imgs are often
      // lazy-empty; bare /explore/{id} without xsec_token 404s on open.
      const fromState = parseXhsListFromState(doc, pageUrl);
      const byTid = new Map(fromState.map((t) => [t.tid, t]));
      // Preserve DOM order (= visible XHS feed order). Do not re-rank by likes.
      doc.querySelectorAll('a[href*="/explore/"], a[href*="/discovery/item/"], a[href*="/search_result/"]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        const m = href.match(/\/(?:explore|discovery\/item|search_result)\/([0-9a-f]+)/i);
        if (!m) return;
        // Never fall back to bare `div` — that climbs into page chrome and can
        // pick up a global 404 toast as every card's title.
        const card = a.closest('section.note-item, .note-item, section, [data-index]') || a;
        const title = text(card.querySelector('.footer .title, .title span, .title')) || text(a);
        if (!title || isXhsGoneNoise(title) || threads.some((t) => t.tid === m[1])) return;
        const likeText = text(card.querySelector('.like-wrapper .count, .like-wrapper, .count'));
        const commentText = text(
          card.querySelector(
            '.comment-wrapper .count, .chat-wrapper .count, [class*="comment"] .count',
          ),
        );
        const collectText = text(
          card.querySelector(
            '.collect-wrapper .count, .star-wrapper .count, [class*="collect"] .count',
          ),
        );
        const absolute = new URL(href, pageUrl).href;
        const auth = xhsAuthFromUrl(absolute, pageUrl);
        const feed = byTid.get(m[1]);
        byTid.delete(m[1]);
        const avatarEl = card.querySelector('.author img, .avatar img, img.avatar');
        const avatarUrl =
          avatarEl?.currentSrc ||
          avatarEl?.src ||
          avatarEl?.getAttribute?.('data-src') ||
          feed?.avatarUrl ||
          '';
        const coverUrl = xhsCoverFromDomCard(card, avatarUrl) || feed?.coverUrl || '';
        const author =
          text(card.querySelector('.author .name, .name, .author-wrapper .name')) ||
          feed?.author ||
          '';
        const token = auth.token || feed?.xsecToken || '';
        const source = auth.source || feed?.xsecSource || 'pc_feed';
        const likesLabel = xhsCountLabel(likeText) || feed?.likesLabel || '';
        const commentsLabel = xhsCountLabel(commentText) || feed?.commentsLabel || '';
        const collectsLabel = xhsCountLabel(collectText) || feed?.collectsLabel || '';
        const likes = xhsCountNumber(likesLabel) || feed?.likes || 0;
        const replies = xhsCountNumber(commentsLabel) || feed?.replies || 0;
        const collects = xhsCountNumber(collectsLabel) || feed?.collects || 0;
        threads.push({
          kind: 'topic',
          tid: m[1],
          title: title.slice(0, 120),
          excerpt: feed?.excerpt || '',
          url: token ? xhsNoteUrl(m[1], token, source, pageUrl) : absolute,
          xsecToken: token,
          xsecSource: source,
          author,
          authorName: author,
          likes,
          likesLabel: likesLabel || (likes ? String(likes) : ''),
          replies,
          commentsLabel: commentsLabel || (replies ? String(replies) : ''),
          collects,
          collectsLabel: collectsLabel || (collects ? String(collects) : ''),
          fans: feed?.fans || '',
          fansLabel: feed?.fansLabel || feed?.fans || '',
          tags: Array.isArray(feed?.tags) && feed.tags.length
            ? feed.tags
            : xhsTagList(null, title, feed?.excerpt || ''),
          coverUrl,
          imageUrls: Array.isArray(feed?.imageUrls) && feed.imageUrls.length
            ? feed.imageUrls
            : coverUrl
              ? [coverUrl]
              : [],
          videoUrl: xhsHttpsUrl(xhsVideoUrl(card)),
          avatarUrl: xhsHttpsUrl(avatarUrl) || avatarUrl,
          comments: [],
          hotComments: [],
        });
      });
      // State-only notes (DOM not painted yet) — keep feed completeness.
      for (const t of fromState) {
        if (!threads.some((x) => x.tid === t.tid)) threads.push(t);
      }
    }
    return { kind, threads, hasThreadRows: threads.length > 0, page: 1, lastPage: 1, graveEnabled: false, pagerUrls: {} };
  }
  function parseXhsAuthor(doc) {
    const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
    // Scope to note chrome — global `.name` / `.user-name` often hits header「我」.
    const root =
      doc.querySelector('#noteContainer, .note-detail, .note-container, .note-content') || doc;
    const nameEl = root.querySelector(
      '.author-wrapper .username, .author-wrapper .name, .author .name, .user-name',
    );
    let name = text(nameEl);
    if (!name || name === '我' || /^登录|注册/.test(name)) name = '';
    const fansEl = [...root.querySelectorAll('*')].find(
      (el) => /粉丝/.test(text(el)) && text(el).length < 30,
    );
    const avatarUrl =
      root.querySelector('.author-wrapper img, .avatar img, img.avatar')?.src || '';
    return { name, avatarUrl, fans: text(fansEl) };
  }
  function isXhsUrl(url) { try { return /(^|\.)xiaohongshu\.com$/i.test(new URL(String(url||'')).hostname); } catch { return false; } }
  function detectAdapter(url) {
    if (isXhsUrl(url)) {
      try { const u = new URL(String(url||''));
        if (/^\/explore\/[0-9a-f]+/i.test(u.pathname)) return 'xhs-note';
        if (/^\/user\/profile\//i.test(u.pathname)) return 'xhs-member';
        return 'xhs-list';
      } catch { return 'xhs-list'; }
    }
    if (isLinuxdoSearchUrl(url)) return 'linuxdo-search';
    if (isLinuxdoTagsUrl(url)) return 'linuxdo-tags';
    if (isLinuxdoMemberUrl(url)) return 'linuxdo-member';
    if (isLinuxdoThreadUrl(url)) return 'linuxdo-thread';
    if (isLinuxdoListUrl(url)) return 'linuxdo-list';
    if (isV2exThreadUrl(url)) return 'v2ex-thread';
    if (isV2exPlanesUrl(url)) return 'v2ex-planes';
    if (isV2exMemberUrl(url)) return 'v2ex-member';
    if (isV2exListUrl(url)) return 'v2ex-list';
    if (isHipdaSpaceUrl(url)) return 'hipda-space';
    if (isHipdaListUrl(url)) return 'hipda-list';
    if (isHipdaSearchUrl(url)) return 'hipda-search';
    if (isHipdaThreadUrl(url)) return 'hipda-thread';
    return null;
  }

  // Explicit site boundary consumed by page/sidepanel code. The adapter keeps
  // V2EX / Discourse semantics out of the Discuz/HiPDA branches while sharing transport.
  function getForumAdapter(url) {
    const kind = detectAdapter(url);
    if (String(kind || '').startsWith('linuxdo-')) {
      return Object.freeze({
        siteId: 'linuxdo',
        engine: 'discourse',
        kind,
        profile: DISCOURSE_PROFILE,
        capabilities: Sites?.siteById('linuxdo')?.capabilities || null,
        topicIdFromUrl: (u) => discourseTopicId(u) || tidFromUrl(u),
        isThread: kind === 'linuxdo-thread',
        isList: kind === 'linuxdo-list' || kind === 'linuxdo-search',
        isTags: kind === 'linuxdo-tags',
        isSearch: kind === 'linuxdo-search',
        isMember: kind === 'linuxdo-member',
        filters: kind === 'linuxdo-thread' ? ['all', 'op', 'hot', 'recent'] : ['all', 'hot', 'latest', 'saved'],
        parse: (doc, pageUrl, opts) => parsePage(doc, pageUrl, opts),
        // Discourse list is infinite-scroll; keep URL stable for MVP.
        buildPageUrl: (pageUrl) => String(pageUrl || ''),
        context: (pageUrl) => {
          try {
            const u = new URL(String(pageUrl || ''));
            // Prefer the URL itself so one adapter instance can answer category/stream/topic.
            if (discourseTopicId(u.href)) {
              return {
                kind: 'topic',
                topicId: discourseTopicId(u.href),
                targetFloor: discourseTargetFloor(u.href) || null,
              };
            }
            const cat = u.pathname.match(/^\/c\/([^/]+)(?:\/(\d+))?/i);
            if (cat) {
              return {
                kind: 'category',
                categorySlug: decodeURIComponent(cat[1]),
                categoryId: cat[2] || '',
              };
            }
            const member = linuxdoMemberFromUrl(u.href);
            if (member) return { kind: 'member', username: member.username, subpage: member.subpage };
            if (/^\/search\/?$/i.test(u.pathname)) {
              const q = linuxdoSearchQuery(u.href);
              return { kind: 'search', query: q, keywords: linuxdoSearchKeywords(q) };
            }
            if (/^\/tags\/?$/i.test(u.pathname)) return { kind: 'tags' };
            if (/^\/tag\//i.test(u.pathname)) return { kind: 'tag' };
            if (/^\/(top|hot|latest|categories)/i.test(u.pathname)) {
              return { kind: 'stream', stream: u.pathname.split('/').filter(Boolean)[0] || 'latest' };
            }
            return { kind: 'stream', stream: 'latest' };
          } catch {
            return { kind: 'stream' };
          }
        },
        threadTitle: (doc) =>
          textOf(doc?.querySelector?.('.fancy-title, h1.fancy-title, #topic-title h1, .topic-title h1')) ||
          textOf(doc?.querySelector?.('h1')),
        siteExtras: () => ({
          forumProfile: DISCOURSE_PROFILE,
          v2exReference: null,
          hipdaDataWall: null,
          hipdaIdentity: null,
        }),
        listUrl: (pageUrl) => {
          try {
            return new URL(pageUrl).origin + '/latest';
          } catch {
            return 'https://linux.do/latest';
          }
        },
        previewJsonUrl: (tid, pageUrl) => {
          try {
            const origin = new URL(String(pageUrl || 'https://linux.do/')).origin;
            return `${origin}/t/${encodeURIComponent(String(tid || ''))}.json`;
          } catch {
            return `https://linux.do/t/${encodeURIComponent(String(tid || ''))}.json`;
          }
        },
      });
    }
    if (String(kind || '').startsWith('v2ex-')) {
      return Object.freeze({ siteId: 'v2ex', engine: 'v2ex', kind, profile: V2EX_PROFILE,
        capabilities: Sites?.siteById('v2ex')?.capabilities || null,
        topicIdFromUrl: (u) => tidFromUrl(u),
        isThread: kind === 'v2ex-thread', isList: kind === 'v2ex-list',
        isNode: kind === 'v2ex-planes', isMember: kind === 'v2ex-member',
        filters: kind === 'v2ex-thread'
          ? ['all', 'op', 'thanks', 'recent', 'unread']
          : ['all', 'hot', 'latest', 'node', 'saved'],
        parse: (doc, pageUrl, opts) => parsePage(doc, pageUrl, opts),
        buildPageUrl: (pageUrl, page) => { try { const u = new URL(pageUrl); u.searchParams.set('p', String(Math.max(1, Number(page) || 1))); return u.href; } catch { return pageUrl; } },
        context: (pageUrl, reference) => { try { const u = new URL(pageUrl);
          if (/^\/planes\/?$/i.test(u.pathname)) return { kind: 'planes' };
          const member = u.pathname.match(/^\/member\/([^/]+)/i);
          if (member) return { kind: 'member', username: decodeURIComponent(member[1]), subpage: /\/replies\/?$/i.test(u.pathname) ? 'replies' : 'topics' };
          const m = u.pathname.match(/^\/go\/([^/]+)/i);
          return m ? { kind: 'node', nodeName: decodeURIComponent(m[1]), nodeTitle: reference?.nodeTitle || decodeURIComponent(m[1]) }
            : { kind: kind === 'v2ex-thread' ? 'topic' : 'stream' }; } catch { return { kind: 'stream' }; } },
        // Sealed site extras for the snapshot: page code must not branch on site.
        threadTitle: (doc) => doc.querySelector('#Main .header h1')?.textContent || '',
        siteExtras: (doc, pageUrl) => {
          const v2exReference = parseV2exReference(doc, pageUrl);
          return { forumProfile: V2EX_PROFILE, v2exReference, hipdaDataWall: null, hipdaIdentity: null };
        },
        listUrl: (pageUrl, context) => { try { const u = new URL(pageUrl); return context?.nodeName ? `${u.origin}/go/${encodeURIComponent(context.nodeName)}` : `${u.origin}/`; } catch { return ''; } }
      });
    }
    if (String(kind || '').startsWith('xhs-')) {
      return Object.freeze({ siteId: 'xiaohongshu', engine: 'xiaohongshu', kind, profile: null,
        capabilities: Sites?.siteById('xiaohongshu')?.capabilities || null,
        topicIdFromUrl: (u) => { try { return new URL(String(u||'')).pathname.match(/^\/explore\/([0-9a-f]+)/i)?.[1] || ''; } catch { return ''; } },
        isThread: kind === 'xhs-note', isList: kind === 'xhs-list', isMember: kind === 'xhs-member',
        filters: ['all', 'hot', 'latest', 'saved'],
        parse: (doc, pageUrl) => parseXhsPage(doc, pageUrl, kind),
        buildPageUrl: (pageUrl) => pageUrl,
        context: () => ({ kind: kind === 'xhs-note' ? 'topic' : kind === 'xhs-member' ? 'member' : 'stream' }),
        threadTitle: (doc) =>
          doc.querySelector('#detail-title, .note-content .title, #noteContainer .title')?.textContent?.trim() || '',
        siteExtras: () => ({ forumProfile: null, v2exReference: null, hipdaDataWall: null, hipdaIdentity: null }),
        listUrl: (pageUrl) => { try { return new URL(pageUrl).origin + '/explore'; } catch { return ''; } } });
    }
    if (kind) return Object.freeze({ siteId: 'hipda', engine: 'discuz', kind, profile: null,
      capabilities: Sites?.siteById('hipda')?.capabilities || null,
      topicIdFromUrl: (u) => tidFromUrl(u),
      isThread: kind === 'hipda-thread', isList: kind !== 'hipda-thread',
      buildPageUrl: (pageUrl, page, opts) => (kind === 'hipda-thread'
        ? buildThreadPageUrl(pageUrl, page, opts)
        : buildForumPageUrl(pageUrl, page, opts)),
      context: (pageUrl) => kind === 'hipda-space' ? { kind: 'member', uid: new URL(pageUrl).searchParams.get('uid') || '', subpage: 'topics' } : ({ kind: kind === 'hipda-thread' ? 'topic' : kind === 'hipda-search' ? 'search' : 'board' }),
      siteExtras: (doc, pageUrl, opts = {}) => {
        const hipdaIdentity = parseHipdaIdentity(doc, pageUrl);
        // Cache key must accept username: many header links omit uid in the href.
        const idKey = String(hipdaIdentity?.uid || hipdaIdentity?.username || '');
        const cacheKey = String(opts.cachedKey || opts.cachedUid || '');
        const cached = !!(opts.cachedWall && idKey && cacheKey && cacheKey === idKey);
        return { forumProfile: null, v2exReference: null, hipdaIdentity,
          hipdaDataWall: isHipdaSpaceUrl(pageUrl)
            ? (cached ? opts.cachedWall : {})
            : (cached ? opts.cachedWall : parseHipdaDataWall(doc)),
          hipdaSubject: parseHipdaSubject(doc, pageUrl) };
      },
      threadTitle: (doc) => discuzThreadTitle(doc),
      listUrl: (pageUrl, context, opts = {}) => (opts.mode === 'thread' ? (opts.domListUrl || '') : ''),
      parse: (doc, pageUrl, opts) => parsePage(doc, pageUrl, opts) });
    return null;
  }

  function parsePage(doc, url, opts = {}) {
    const kind = detectAdapter(url);
    if (kind === 'linuxdo-tags') return { kind, ...parseDiscourseTags(doc, url) };
    if (String(kind || '').startsWith('xhs-')) return parseXhsPage(doc, url, kind);
    if (kind === 'linuxdo-member') return { kind, ...parseDiscourseMember(doc, url) };
    if (kind === 'linuxdo-search') return { kind, ...parseDiscourseSearch(doc, url) };
    if (kind === 'linuxdo-list') return { kind, ...parseDiscourseList(doc, url) };
    if (kind === 'linuxdo-thread') return { kind, ...parseDiscoursePosts(doc, url) };
    // Space profile overview has many unrelated tbody[id] blocks; parsing them
    // invents a fake thread list and blocks the sidepanel post hydrate.
    // Only the explicit topics tab has a real thread table.
    if (kind === 'hipda-space') {
      try {
        const u = new URL(String(url || ''));
        const topicsTab = /do=thread|view=me|type=thread/i.test(u.search);
        if (!topicsTab) {
          return {
            kind,
            threads: [],
            hasThreadRows: false,
            page: 1,
            lastPage: 1,
            graveEnabled: false,
            pagerUrls: {},
          };
        }
      } catch { /* fall through to list parse */ }
      return { kind, ...parseThreadList(doc, { ...opts, pageUrl: url }) };
    }
    if (kind === 'hipda-list' || kind === 'hipda-search') {
      return { kind, ...parseThreadList(doc, { ...opts, pageUrl: url }) };
    }
    if (kind === 'hipda-thread') {
      return { kind, ...parsePostList(doc, { ...opts, pageUrl: url }) };
    }
    if (kind === 'v2ex-list') return { kind, ...parseV2exList(doc, url) };
    if (kind === 'v2ex-thread') return { kind, ...parseV2exPosts(doc, url) };
    if (kind === 'v2ex-planes') return { kind, ...parseV2exNodes(doc, url) };
    if (kind === 'v2ex-member') return { kind, ...parseV2exMember(doc, url) };
    return { kind: null, threads: [], hasThreadRows: false, graveEnabled: false };
  }

  /**
   * Build Discuz forumdisplay / search URL for a given page number.
   * Search results need searchid + searchsubmit=yes; prefer collectPagerUrls when available.
   * @param {string} pageUrl
   * @param {number} page
   * @param {{ pagerUrls?: Record<string, string> }} [opts]
   */
  function buildForumPageUrl(pageUrl, page, opts = {}) {
    const p = Math.max(1, Number(page) || 1);
    const fromPager = opts.pagerUrls && opts.pagerUrls[String(p)];
    if (fromPager) return fromPager;
    try {
      const u = new URL(String(pageUrl || ''), 'https://www.4d4y.com/');
      const path = u.pathname || '';
      // Rewrite: forum-2-3.html → forum-2-{page}.html
      const m = path.match(/^(.*\/)?forum[-_](\d+)[-_]\d+(\.html?)?$/i);
      if (m) {
        const ext = m[3] || '.html';
        u.pathname = `${m[1] || ''}forum-${m[2]}-${p}${ext}`;
        return u.href;
      }
      u.searchParams.set('page', String(p));
      // Discuz search multipage often ignores page without searchsubmit
      if (isHipdaSearchUrl(u.href)) {
        if (!u.searchParams.get('searchsubmit')) {
          u.searchParams.set('searchsubmit', 'yes');
        }
      }
      return u.href;
    } catch {
      return String(pageUrl || '');
    }
  }

  /**
   * Build Discuz viewthread URL for a given page number.
   * Prefer live pager hrefs; strip empty highlight= etc. that break multipage.
   * @param {string} pageUrl
   * @param {number} page
   * @param {{ pagerUrls?: Record<string, string> }} [opts]
   */
  function buildThreadPageUrl(pageUrl, page, opts = {}) {
    const p = Math.max(1, Number(page) || 1);
    const fromPager = opts.pagerUrls && opts.pagerUrls[String(p)];
    if (fromPager) return fromPager;
    try {
      const u = scrubEmptyParams(new URL(String(pageUrl || ''), 'https://www.4d4y.com/'));
      const path = u.pathname || '';
      // Rewrite: thread-12345-1-1.html → thread-12345-{page}-1.html
      const m = path.match(/^(.*\/)?thread[-_](\d+)[-_]\d+(?:[-_](\d+))?(\.html?)?$/i);
      if (m) {
        const ext = m[4] || '.html';
        const extra = m[3] != null ? `-${m[3]}` : '-1';
        u.pathname = `${m[1] || ''}thread-${m[2]}-${p}${extra}${ext}`;
        u.hash = '';
        return u.href;
      }
      u.searchParams.set('page', String(p));
      u.hash = '';
      return u.href;
    } catch {
      return String(pageUrl || '');
    }
  }


  /** Discourse avatar_template ("/user_avatar/linux.do/alice/{size}/1_2.png") → URL. */
  function discourseAvatarUrl(template, pageUrl = 'https://linux.do/', size = 120) {
    const raw = String(template || '').trim();
    if (!raw) return '';
    const sized = raw.replace('{size}', String(size));
    return absUrl(sized, pageUrl) || sized;
  }

  const DISCOURSE_TRUST_LABELS = ['新用户', '基本用户', '成员', '活跃用户', '领导者'];
  function discourseTrustLabel(level) {
    if (level == null || level === '' || !Number.isFinite(Number(level))) return '';
    const n = Number(level);
    if (n < 0) return '';
    const name = DISCOURSE_TRUST_LABELS[Math.min(4, Math.floor(n))] || '';
    return name ? `TL${Math.floor(n)} · ${name}` : `TL${Math.floor(n)}`;
  }
  // Badge rows arrive as strings, {name}, {title} (snapshot-normalized) or
  // {badge:{name}} (user_badges) — never stringify the object itself.
  function discourseBadgeName(raw) {
    if (raw == null) return '';
    if (typeof raw === 'string' || typeof raw === 'number') {
      const t = String(raw).trim();
      return t && t !== '[object Object]' ? t.slice(0, 40) : '';
    }
    if (typeof raw === 'object') {
      return discourseBadgeName(raw.name || raw.display_name || raw.title
        || raw.badge?.name || raw.badge?.display_name || raw.badge?.title || '');
    }
    return '';
  }
  function discourseBadgeList(rows) {
    const out = [];
    for (const b of Array.isArray(rows) ? rows : []) {
      const name = discourseBadgeName(b);
      if (name && !out.some((x) => x.name === name)) out.push({ name });
      if (out.length >= 24) break;
    }
    return out;
  }
  // Aggregate a user's frequent tags from their topics (summary topics carry
  // tags as strings or {name} objects), most-used first.
  function discourseMemberTags(topics, limit = 12) {
    const counts = new Map();
    for (const t of Array.isArray(topics) ? topics : []) {
      for (const name of discourseTagNames(t?.tags, 12)) {
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, Math.max(1, Number(limit) || 12));
  }

  /**
   * Profile DOM (/u/<username>[/summary|/activity|/badges]).
   * Username always comes from the URL so an empty SPA first paint still
   * yields a subject wall; Ember-rendered fields fill in on reparse.
   * Hot topics reuse the topic-list row parser (summary/activity rows).
   */
  function parseDiscourseMember(doc, pageUrl) {
    const fromUrl = linuxdoMemberFromUrl(pageUrl) || { username: '', subpage: 'summary' };
    const origin = (() => { try { return new URL(String(pageUrl || '')).origin; } catch { return 'https://linux.do'; } })();
    const root =
      doc?.querySelector?.('.user-profile, .user-main, .about, #user-card, .user-content') || doc;
    const q = (sel) => root?.querySelector?.(sel) || doc?.querySelector?.(sel) || null;
    const username =
      textOf(q('.user-profile-names .username, .username .username, h1 .username, .user-profile .username')) ||
      String(q('[data-user-card]')?.getAttribute?.('data-user-card') || '').trim() ||
      fromUrl.username;
    const name = textOf(q('.user-profile-names .full-name, .full-name, .user-profile .name'));
    const avatarEl = q('.user-profile-avatar img, .profile-avatar img, img.avatar, .user-profile img.avatar');
    const avatarUrl = avatarEl
      ? absUrl(avatarEl.getAttribute?.('src') || avatarEl.src || '', pageUrl)
      : '';
    const bio = textOf(q('.user-profile .bio, .bio, .user-bio')).slice(0, 300);
    // Trust level: explicit data attr, then「信任等级 TL3」/「Trust Level 3」text.
    let trustLevel = null;
    const trustAttr = q('[data-trust-level]')?.getAttribute?.('data-trust-level');
    if (trustAttr != null && trustAttr !== '' && Number.isFinite(Number(trustAttr))) trustLevel = Number(trustAttr);
    const rootText = String(root?.textContent || '').replace(/\s+/g, ' ');
    if (trustLevel == null) {
      const trustRe = /(?:信任级别|信任等级|Trust Level)\s*[:：]?\s*(?:TL\s*[0-4]|新用户|基本用户|成员|活跃用户|领导者|[0-4])/i;
      const trustText = textOf(q('.trust-level, .user-trust-level')) ||
        (rootText.match(trustRe)?.[0] || '') ||
        // Header line （信任级别 成员） can sit outside the profile root.
        (String(doc?.body?.textContent || doc?.textContent || '').replace(/\s+/g, ' ').match(trustRe)?.[0] || '');
      const named = trustText.match(/新用户|基本用户|成员|活跃用户|领导者/);
      const m = String(trustText).match(/TL\s*([0-4])\b/i) || String(trustText).match(/(?:信任级别|信任等级|Trust Level)\s*[:：]?\s*([0-4])\b/i);
      if (named) trustLevel = DISCOURSE_TRUST_LABELS.indexOf(named[0]);
      else if (m) trustLevel = Number(m[1]);
    }
    // Profile header line: 最后活动 / 浏览量 / 邀请人 / 点数 (gamification).
    const headerField = (re) => (rootText.match(re)?.[1] || '').trim();
    const lastActivity = headerField(/最后活动\s*[:：]?\s*([^\s]+(?:\s*(?:分钟|小时|天|月|年)前?)?)/);
    const lastPostAt = headerField(/最后(?:一个)?帖子\s*[:：]?\s*([^\s]+(?:\s*(?:分钟|小时|天|月|年)前?)?)/);
    const profileViewsRaw = headerField(/(?:个人)?浏览量\s*[:：]?\s*([\d,.]+[kKmMwW万亿]?)/);
    const profileViews = profileViewsRaw ? parseDiscourseCount(profileViewsRaw) : null;
    const inviter = headerField(/邀请人\s*[:：]?\s*([A-Za-z0-9_.-]+)/);
    const pointsRaw = headerField(/(?:点数|积分)\s*[:：]?\s*([\d,.]+[kKmMwW万亿]?)/);
    // Joined: <time datetime> near 加入/joined, else a bare date in profile chrome.
    let joinedDate = '';
    const timeEl = q('.user-profile time[datetime], .created-at time[datetime], time[datetime]');
    const dt = String(timeEl?.getAttribute?.('datetime') || '');
    if (/^\d{4}-\d{2}-\d{2}/.test(dt)) joinedDate = dt.slice(0, 10);
    if (!joinedDate) {
      const m = rootText.match(/(?:加入日期|加入于|加入时间|加入|Joined)\s*[:：]?\s*(\d{4})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})/i);
      if (m) joinedDate = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    }
    // Stat cells: .stats-section li / .user-stat with .value + .label (either order).
    const stats = {};
    const statEls = Array.from(root?.querySelectorAll?.('.stats-section li, .user-stat, .stats li, .user-profile .stat') || []);
    for (const el of statEls) {
      const label = textOf(el.querySelector?.('.label, .stat-label, small')) ||
        textOf(el).replace(/[\d,.kKmMwW万亿\s]/g, '');
      const valueText = textOf(el.querySelector?.('.value, .stat-value, strong, b')) || textOf(el);
      // "15 小时" (reading time) carries a unit — fall back to its number.
      const value = parseDiscourseCount(valueText, el.getAttribute?.('title') || '')
        ?? parseDiscourseCount((valueText.match(/[\d,.]+[kKmMwW万亿]?/) || [''])[0]);
      if (!label || value == null) continue;
      // Order matters: 浏览的话题/已读帖子 are reading stats, NOT created
      // counts — they must be claimed before the generic 主题/帖子 rules.
      const set = (key) => { if (stats[key] == null) stats[key] = value; };
      if (/浏览的话题|话题浏览|topics?\s*entered/i.test(label)) set('topicsEntered');
      else if (/已读帖子|帖子已读|posts?\s*read/i.test(label)) set('postsRead');
      else if (/创建的话题|创建的主题|^(主题|话题|topics?)$/i.test(label.trim())) set('topicCount');
      else if (/创建的帖子|^(帖子|posts?)$/i.test(label.trim())) set('postCount');
      else if (/已收到|获赞|likes?\s*received/i.test(label)) set('likesReceived');
      else if (/已送出|送出.*赞|likes?\s*given/i.test(label)) set('likesGiven');
      else if (/访问天数|days?\s*visited/i.test(label)) set('daysVisited');
      else if (/阅读时间|time\s*read/i.test(label)) {
        if (stats.timeRead == null) {
          const raw = textOf(el);
          const unit = /天|days?/i.test(raw) ? 86400 : /分钟|minutes?|mins?/i.test(raw) && !/小时|hours?/i.test(raw) ? 60 : 3600;
          stats.timeRead = value * unit; // seconds, like summary time_read
        }
      }
      else if (/点数|积分|gamification/i.test(label)) set('gamificationScore');
      else if (/徽章|badges?/i.test(label)) set('badgeCount');
    }
    // Badges: display names only (icons are sprite refs, not portable).
    const badges = [];
    const badgeEls = Array.from(
      root?.querySelectorAll?.('.user-badge, .badge-card, .badges .badge, a[href*="/badges/"]') || [],
    );
    for (const el of badgeEls) {
      const badgeName =
        textOf(el.querySelector?.('.badge-display-name, .badge-name, .name')) ||
        String(el.getAttribute?.('title') || '').trim() ||
        textOf(el);
      const clean = discourseBadgeName(String(badgeName || '').replace(/\s+/g, ' ').trim());
      if (clean && !badges.some((b) => b.name === clean)) badges.push({ name: clean });
      if (badges.length >= 24) break;
    }
    const list = parseDiscourseList(doc, pageUrl);
    let rawThreads = list.threads || [];
    // Summary (/u/<name>/summary) top topics are plain link lists, not
    // .topic-list-item rows — without this fallback threads=[] and the
    // floating rail has no ticks (looks unmounted) on profile pages.
    if (!rawThreads.length) {
      const seenTid = new Set();
      const links = Array.from(doc?.querySelectorAll?.(
        '.top-section a[href*="/t/"], .summary-topic-list a[href*="/t/"], .top-topics a[href*="/t/"], .user-summary a[href*="/t/"], .user-content a[href*="/t/"]',
      ) || []);
      for (const a of links) {
        const href = a.getAttribute?.('href') || '';
        const tid = discourseTopicId(href);
        const title = textOf(a);
        if (!tid || seenTid.has(tid) || title.length < 3 || /^\d+$/.test(title)) continue;
        seenTid.add(tid);
        const row = a.closest?.('li, tr, .topic-list-item') || a;
        rawThreads.push({
          tid, title, url: absUrl(href, pageUrl) || discourseTopicUrl(pageUrl, tid),
          excerpt: '', category: '', tags: [], replies: 0, replyCount: 0,
          views: null, listPage: 1, element: row,
        });
        if (rawThreads.length >= 30) break;
      }
    }
    const threads = rawThreads.map((t) => ({
      ...t,
      author: t.author || username,
      authorName: t.authorName || username,
      authorUrl: t.authorUrl || `${origin}/u/${encodeURIComponent(username)}`,
    }));
    return {
      member: {
        username,
        name: name && name !== username ? name : '',
        avatarUrl,
        profileUrl: username ? `${origin}/u/${encodeURIComponent(username)}` : '',
        trustLevel,
        trustLabel: discourseTrustLabel(trustLevel),
        joinedDate,
        topicCount: stats.topicCount ?? null,
        postCount: stats.postCount ?? null,
        likesReceived: stats.likesReceived ?? null,
        likesGiven: stats.likesGiven ?? null,
        daysVisited: stats.daysVisited ?? null,
        timeRead: stats.timeRead ?? null,
        topicsEntered: stats.topicsEntered ?? null,
        postsRead: stats.postsRead ?? null,
        gamificationScore: stats.gamificationScore ?? (pointsRaw ? parseDiscourseCount(pointsRaw) : null),
        profileViews,
        lastActivity,
        lastPostAt,
        inviter,
        badgeCount: stats.badgeCount ?? (badges.length || null),
        badges,
        tags: discourseMemberTags(threads),
        bio,
        subpage: fromUrl.subpage,
      },
      threads,
      hasThreadRows: threads.length > 0,
      page: 1,
      lastPage: 1,
      graveEnabled: false,
      pagerUrls: {},
    };
  }

  /**
   * Same-origin profile JSON. Accepts both shapes:
   *  - /u/<name>/summary.json → { user_summary, topics, badges }
   *  - /u/<name>.json         → { user }
   * Returns { member, topics } — topics are the user's hot/top topics,
   * reply→view ranked like tag cards. Pure: caller owns fetch + caching.
   */
  function parseDiscourseUserSummary(json, pageUrl = 'https://linux.do/', limit = 8) {
    const origin = (() => { try { return new URL(String(pageUrl || '')).origin; } catch { return 'https://linux.do'; } })();
    const user = json?.user && typeof json.user === 'object' ? json.user : {};
    const summary = json?.user_summary && typeof json.user_summary === 'object' ? json.user_summary : {};
    const username = String(user.username || summary.username || linuxdoMemberFromUrl(pageUrl)?.username || '');
    const num = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
    const badgeRows = [json?.badges, json?.user_badges, summary.badges, user.badges]
      .find((rows) => Array.isArray(rows) && rows.length) || [];
    const badges = discourseBadgeList(badgeRows);
    const created = String(user.created_at || summary.created_at || '');
    const member = {
      username,
      name: String(user.name || '').trim(),
      avatarUrl: discourseAvatarUrl(user.avatar_template, pageUrl),
      profileUrl: username ? `${origin}/u/${encodeURIComponent(username)}` : '',
      trustLevel: num(user.trust_level ?? summary.trust_level),
      trustLabel: discourseTrustLabel(user.trust_level ?? summary.trust_level),
      joinedDate: /^\d{4}-\d{2}-\d{2}/.test(created) ? created.slice(0, 10) : '',
      // user_summary口径: topic/post_count = created; topics_entered /
      // posts_read_count = reading stats — never swap them.
      topicCount: num(summary.topic_count ?? user.topic_count),
      postCount: num(summary.post_count ?? user.post_count),
      likesReceived: num(summary.likes_received ?? user.likes_received),
      likesGiven: num(summary.likes_given ?? user.likes_given),
      daysVisited: num(summary.days_visited ?? user.days_visited),
      timeRead: num(summary.time_read ?? user.time_read),
      topicsEntered: num(summary.topics_entered),
      postsRead: num(summary.posts_read_count),
      gamificationScore: num(summary.gamification_score ?? user.gamification_score),
      profileViews: num(user.profile_view_count ?? summary.profile_view_count),
      lastActivity: String(user.last_seen_at || '').slice(0, 10),
      lastPostAt: String(user.last_posted_at || '').slice(0, 10),
      inviter: String(user.invited_by?.username || user.invited_by || ''),
      badgeCount: num(user.badge_count ?? summary.badge_count) ?? (badges.length || null),
      badges,
      tags: discourseMemberTags(Array.isArray(json?.topics) ? json.topics : []),
      bio: discourseHtmlText(user.bio_cooked || user.bio_raw || '').slice(0, 300),
      subpage: 'summary',
    };
    const rawTopics = Array.isArray(json?.topics) ? json.topics : [];
    const topics = rawTopics
      .filter((t) => t?.id != null && String(t.title || t.fancy_title || '').trim())
      .map((t) => ({
        kind: 'thread',
        tid: String(t.id),
        pid: '',
        floor: null,
        title: String(t.title || t.fancy_title || '').trim(),
        url: discourseTopicUrl(pageUrl, String(t.id), String(t.slug || '')),
        author: username,
        authorName: username,
        authorUrl: member.profileUrl,
        avatarUrl: member.avatarUrl,
        replies: Number(t.reply_count ?? (t.posts_count != null ? t.posts_count - 1 : 0)) || 0,
        replyCount: Number(t.reply_count ?? (t.posts_count != null ? t.posts_count - 1 : 0)) || 0,
        views: Number(t.views) || 0,
        likes: Number(t.like_count) || 0,
        participants: Number(t.participant_count)
          || (Array.isArray(t.participants) ? t.participants.length : 0)
          || (Array.isArray(t.posters) ? t.posters.length : 0),
        tags: discourseTagNames(t.tags),
        listPage: 1,
      }))
      .sort((a, b) => b.replies - a.replies || b.views - a.views || b.likes - a.likes)
      .slice(0, Math.max(1, Number(limit) || 8));
    return { member, topics };
  }

  /** Tag probe: rank already-parsed threads carrying `tag` (name or slug). */
  function discourseTagProbeRank(threads, tag, limit = 5) {
    const want = String(tag || '').trim().toLowerCase();
    if (!want) return [];
    const seen = new Set(); const out = [];
    for (const t of Array.isArray(threads) ? threads : []) {
      if (!t || t.kind === 'post' || !t.tid || seen.has(String(t.tid))) continue;
      const tags = discourseTagNames(t.tags).map((x) => x.toLowerCase());
      if (!tags.includes(want)) continue;
      seen.add(String(t.tid));
      out.push({ tid: String(t.tid), title: String(t.title || ''), url: String(t.url || ''),
        replies: Number(t.replies ?? t.replyCount) || 0, views: Number(t.views) || 0,
        participants: Number(t.participants ?? t.participantCount) || 0, tags: discourseTagNames(t.tags) });
    }
    out.sort((a, b) => b.replies - a.replies || b.views - a.views);
    return out.slice(0, Math.max(1, Number(limit) || 5));
  }
  /** Topics from same-origin /tag/<slug>.json (topic_list.topics). */
  function parseDiscourseTagTopics(json, pageUrl = 'https://linux.do/', limit = 5) {
    const topics = json?.topic_list?.topics;
    if (!Array.isArray(topics)) return [];
    return topics.filter((t) => t?.id != null).map((t) => ({
      tid: String(t.id), title: String(t.title || t.fancy_title || '').trim(),
      url: discourseTopicUrl(pageUrl, String(t.id), String(t.slug || '')),
      replies: Number(t.reply_count ?? (t.posts_count != null ? t.posts_count - 1 : 0)) || 0,
      views: Number(t.views) || 0,
      // 发言人数: participant_count when present, else participants/posters list length.
      participants: Number(t.participant_count)
        || (Array.isArray(t.participants) ? t.participants.length : 0)
        || (Array.isArray(t.posters) ? t.posters.length : 0),
      tags: discourseTagNames(t.tags),
    })).sort((a, b) => b.replies - a.replies || b.views - a.views)
      .slice(0, Math.max(1, Number(limit) || 5));
  }
  /** Low-frequency gate + TTL cache decision for tag probe fetches. */
  function createTagProbeGate({ ttlMs = 300000, minGapMs = 1500, now = () => Date.now() } = {}) {
    const cache = new Map(); let lastFetchAt = 0; const inflight = new Set();
    return {
      get(slug) { const e = cache.get(slug); return e && now() - e.at < ttlMs ? e.items : null; },
      put(slug, items) { cache.set(slug, { at: now(), items }); },
      canFetch(slug) { return !inflight.has(slug) && !this.get(slug) && now() - lastFetchAt >= minGapMs; },
      begin(slug) { inflight.add(slug); lastFetchAt = now(); },
      end(slug) { inflight.delete(slug); },
    };
  }

  root.LookonForumVdirParse = {
    HIPDA_HOST_ORIGINS,
    HIPDA_HOST_RE,
    isHipdaHost,
    isHipdaListUrl,
    isHipdaSearchUrl,
    isHipdaThreadUrl,
    isV2exHost, isV2exListUrl, isV2exThreadUrl, isV2exPlanesUrl, isV2exMemberUrl,
    isLinuxdoHost, isLinuxdoListUrl, isLinuxdoTagsUrl, isLinuxdoThreadUrl, isLinuxdoMemberUrl, isLinuxdoSearchUrl, linuxdoSearchQuery, linuxdoSearchKeywords, linuxdoMemberFromUrl, linuxdoMemberTabs, LINUXDO_MEMBER_TABS,
    discourseTopicId, discourseTargetFloor, discourseLikeCount,
    detectAdapter,
    xhsVideoUrl,
    getForumAdapter,
    parseThreadList,
    parseThreadRow,
    discuzThreadTitle,
    parsePostList,
    parsePostRow,
    parseRateSummary,
    applyQuoteCounts,
    buildHotComments,
    parsePage,
    extractXhsMedia, extractXhsToken, extractXhsMediaFromNote, xhsAuthFromUrl,
    xhsImageUrl, xhsImageListUrls,
    xhsNoteUrl, parseXhsListFromState, xhsCountLabel, xhsCountNumber, xhsInteractMetrics,
    xhsInteractFromNoteDom, xhsApplyLiveMetrics, xhsFindNote, xhsLiveState,
    xhsAuthorFromUser, xhsFansFromInteractions, xhsFansFromProfileState,
    xhsHotCommentsFromNote, xhsTagList,
    xhsCdnCandidates: (...args) => root.LookonXhsCdn?.xhsCdnCandidates?.(...args) || [],
    parseV2exList, parseV2exPosts, parseV2exNodes, parseV2exMember, parseV2exReference, parseV2exFavoriteNodes, parseDiscourseTags, parseHipdaDataWall, parseHipdaIdentity, parseHipdaSubject, isHipdaSpaceUrl, parsePostAuthorStats, parseAuthorStatsFromText,
    parseDiscourseList, parseDiscourseSearch, parseDiscoursePosts, parseDiscourseTopicJson,
    parseDiscourseCount, parseDiscoursePreloadTopics, discourseTagName, discourseTagNames,
    discourseTagProbeRank, parseDiscourseTagTopics, createTagProbeGate,
    parseDiscourseMember, parseDiscourseUserSummary, discourseAvatarUrl, discourseBadgeName, discourseMemberTags,
    V2EX_PROFILE, DISCOURSE_PROFILE, normalizeV2exPreview,
    buildForumPageUrl,
    buildThreadPageUrl,
    tidFromUrl,
    pageFromHref,
    parseForumPages,
    collectPagerUrls,
    findPagesDivs,
    detectDigest,
    parseIntLoose,
    queryParam,
    decodeEntities,
    avatarFromUid,
    resolveAvatarBase,
    HIPDA_AVATAR_BASE,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
