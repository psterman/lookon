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
      const fullText = textOf(topic);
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
      const fullText = textOf(node);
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
    try {
      const raw = textOf(doc?.querySelector?.('script[type="application/ld+json"]'));
      const data = raw ? JSON.parse(raw) : null;
      if (data?.headline && !title) posts[0] && (posts[0].threadTitle = String(data.headline));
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
    // V2EX topics live at /t/{id}; Discuz uses ?tid= or thread-{id}-…
    if (isV2exThreadUrl(url)) return v2exTopicId(url);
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

  /** Pull share URLs from anchors + body text before excerpt truncate. */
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
      const href = url.href;
      if (seen[href]) return;
      seen[href] = true;
      out.push(href);
    };
    if (msgEl && msgEl.querySelectorAll) {
      for (const a of msgEl.querySelectorAll('a[href]')) {
        push(a.getAttribute('href') || a.href || '');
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
        'script, style, .quote, .blockcode, .pstatus, .tip, noscript',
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
   * Generic adapter registry — HiPDA first; more Discuz skins later.
   */
  function parseXhsPage(doc, pageUrl, kind) {
    const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
    const threads = [];
    if (kind === 'xhs-note') {
      const title = text(doc.querySelector('#detail-title, .note-content .title, .title'));
      const body = text(doc.querySelector('#detail-desc, .note-content .desc, .desc'));
      const authorEl = doc.querySelector('.author-wrapper .name, .author .name, a[href*="/user/profile/"]');
      threads.push({ kind: 'post', tid: '', floor: 1, title, videoUrl: doc.querySelector('video')?.src || (doc.documentElement.innerHTML.match(/masterUrl["']?\s*[:=]\s*["'](https?:[^"']+\.mp4[^"']*)/)?.[1] || '').replace(/\\u002F/g,'/'), excerpt: body.slice(0, 1200), author: text(authorEl), authorName: text(authorEl), isOp: true, url: pageUrl });
      const comments = [];
      doc.querySelectorAll('.comment-item, .comments-el .comment, .comment').forEach((el) => {
        const name = text(el.querySelector('.name, .author'));
        const content = text(el.querySelector('.content, .note-text'));
        const likeText = text(el.querySelector('.like .count, .like-wrapper, .count'));
        if (content) comments.push({ author: name, authorName: name, excerpt: content.slice(0, 1200), likes: Number(String(likeText).replace(/[^0-9.]/g, '')) || 0 });
      });
      comments.sort((a, b) => b.likes - a.likes);
      comments.forEach((c, i) => threads.push({ kind: 'post', tid: '', floor: i + 2, url: pageUrl, ...c }));
      if (threads[0]) { threads[0].replies = comments.length; threads[0].hotComments = comments.slice(0, 3).map((c) => ({ text: c.excerpt.slice(0, 160), likes: c.likes })); }
    } else {
      doc.querySelectorAll('a[href*="/explore/"], a[href*="/discovery/item/"]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        const m = href.match(/\/(?:explore|discovery\/item)\/([0-9a-f]+)/i);
        if (!m) return;
        const card = a.closest('section, .note-item, div') || a;
        const title = text(card.querySelector('.title, .footer .title')) || text(a);
        if (!title || threads.some((t) => t.tid === m[1])) return;
        const likeText = text(card.querySelector('.like-wrapper, .count'));
        threads.push({ kind: 'topic', tid: m[1], title, url: new URL(href, pageUrl).href,
          author: text(card.querySelector('.author .name, .name')), authorName: text(card.querySelector('.author .name, .name')),
          likes: Number(String(likeText).replace(/[^0-9.]/g, '')) || 0, replies: Number(String(likeText).replace(/[^0-9.]/g, '')) || 0,
          coverUrl: card.querySelector('img')?.src || '', videoUrl: card.querySelector('video')?.src || card.querySelector('video source')?.src || '', avatarUrl: card.querySelector('.author img, .avatar img, img.avatar')?.src || '' });
      });
      threads.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    }
    return { kind, threads, hasThreadRows: threads.length > 0, page: 1, lastPage: 1, graveEnabled: false, pagerUrls: {} };
  }
  function parseXhsAuthor(doc) {
    const text = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
    const fansEl = [...doc.querySelectorAll('*')].find((el) => /粉丝/.test(text(el)) && text(el).length < 30);
    return { name: text(doc.querySelector('.user-name, .name')), avatarUrl: doc.querySelector('.avatar img, img.avatar')?.src || '', fans: text(fansEl) };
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
  // V2EX semantics out of the Discuz/HiPDA branches while sharing transport.
  function getForumAdapter(url) {
    const kind = detectAdapter(url);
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
        threadTitle: (doc) => doc.querySelector('#detail-title, .title')?.textContent?.trim() || '',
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
    if (String(kind || '').startsWith('xhs-')) return parseXhsPage(doc, url, kind);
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

  root.LookonForumVdirParse = {
    HIPDA_HOST_ORIGINS,
    HIPDA_HOST_RE,
    isHipdaHost,
    isHipdaListUrl,
    isHipdaSearchUrl,
    isHipdaThreadUrl,
    isV2exHost, isV2exListUrl, isV2exThreadUrl, isV2exPlanesUrl, isV2exMemberUrl,
    detectAdapter,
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
    parseV2exList, parseV2exPosts, parseV2exNodes, parseV2exMember, parseV2exReference, parseV2exFavoriteNodes, parseHipdaDataWall, parseHipdaIdentity, parseHipdaSubject, isHipdaSpaceUrl, parsePostAuthorStats, parseAuthorStatsFromText,
    V2EX_PROFILE, normalizeV2exPreview,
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
