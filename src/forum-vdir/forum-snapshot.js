/**
 * Forum snapshot contract — one shape every forum adapter produces and the
 * sidepanel consumes, regardless of site. Legacy per-site fields
 * (hipdaDataWall / hipdaIdentity / v2exReference / member / nodes) stay on
 * the snapshot during migration; normalize() derives the contract fields
 * from them so old snapshots (storage, older content scripts) upgrade in
 * place. No DOM, no chrome.* APIs.
 *
 * Contract fields added by normalize(snap):
 *   identity: { uid, username, avatarUrl, loggedIn } | null
 *   wall:     { metrics: [{ label, value, href? }], action: { label, href } | null }
 *   nav:      { groups: [{ label, items: [{ title, url }] }] }
 *   cards:    [{ slot, title, groups: [{ label, layout, rows }] }] — aligned
 *             slots (nav/identity/community/stream), site-specific content.
 *             Data cards are NOT copied between sites: 4D4Y identity/board/
 *             reading vs V2EX node/user/community/stream.
 *   capabilities: from the site registry ({} for unknown sites)
 *
 * Unknown siteId => empty wall/nav, null identity. Never guess a forum.
 */
(function (root) {
  'use strict';

  const str = (v) => (v == null ? '' : String(v).trim());
  const metric = (label, value, href) => {
    const v = str(value);
    return v && v !== '0' || value === 0 ? { label, value: v || '0', ...(href ? { href } : {}) } : null;
  };
  const items = (rows) => (Array.isArray(rows) ? rows : [])
    .map((r) => (r && typeof r === 'object' ? { title: str(r.title || r.label || r.name), url: str(r.url || r.href) } : { title: str(r), url: '' }))
    .filter((r) => r.title);

  function hipdaContract(snap) {
    const id = snap.hipdaIdentity || {};
    const data = snap.hipdaDataWall || {};
    const threads = Array.isArray(snap.threads) ? snap.threads : [];
    const fallback = id.username ? [] : [
      metric('主题', threads.length || ''),
      metric('回复', threads.reduce((s, r) => s + Number(r.replies || r.replyCount || 0), 0) || ''),
    ];
    return {
      subject: snap.hipdaSubject?.uid || snap.hipdaSubject?.username
        ? { uid: str(snap.hipdaSubject.uid), username: str(snap.hipdaSubject.username), avatarUrl: str(snap.hipdaSubject.avatarUrl), profileUrl: str(snap.hipdaSubject.profileUrl), level: str(snap.hipdaSubject.level), points: str(snap.hipdaSubject.points), topicCount: str(snap.hipdaSubject.topicCount), online: str(snap.hipdaSubject.online), postsUrl: str(snap.hipdaSubject.postsUrl), subpage: str(snap.hipdaSubject.subpage) }
        : null,
      identity: id.username || id.uid ? { uid: str(id.uid), username: str(id.username), avatarUrl: str(id.avatarUrl), profileUrl: str(id.profileUrl), loggedIn: !!id.loggedIn || !!id.username, key: `hipda:${str(id.uid) || str(id.username)}` } : null,
      wall: {
        metrics: (snap.hipdaSubject?.username ? [
          metric('查询用户', snap.hipdaSubject.username),
          metric('发帖数级别', snap.hipdaSubject.level),
          metric('帖子', snap.hipdaSubject.topicCount),
          metric('积分', snap.hipdaSubject.points),
          metric('本月在线', snap.hipdaSubject.online),
        ] : [
          metric('用户', id.username || (id.loggedIn ? '身份未获取' : '')),
          metric('发帖数级别', data.level),
          metric('积分', data.points),
          metric('本月在线时长', data.onlineMonth),
          metric('最后访问时间', data.lastVisit),
          ...fallback,
        ]).filter(Boolean),
        action: null,
      },
      nav: { groups: [] },
      cards: [
        { slot: 'identity', title: '用户数据', groups: [
          { label: '我的 4D4Y', layout: 'metrics', rows: [
            ['用户', id.username], ['发帖数级别', data.level], ['积分', data.points],
            ['本月在线时长', data.onlineMonth], ['最后访问时间', data.lastVisit],
          ].filter((r) => str(r[1])) },
        ] },
        { slot: 'nav', title: '版块', groups: [
          { label: '当前版块', layout: 'tags', rows: snap.forumListUrl ? [{ title: str(snap.forumTitle) || '版块列表', url: str(snap.forumListUrl) }] : [] },
        ] },
        { slot: 'community', title: '阅读状态', groups: [
          { layout: 'metrics', rows: [
            ['稍后阅读', String(threads.filter((t) => t.later).length)],
            ['已读完', String(threads.filter((t) => t.read === 'read').length)],
            ['有新回复', String(threads.filter((t) => Number(t.newReplies) > 0).length)],
          ] },
        ] },
        { slot: 'stream', title: '主题流', groups: [
          { label: '当前页面', layout: 'topics', rows: threads.slice(0, 8).map((t) => ({ title: str(t.title), url: str(t.url) })).filter((r) => r.title) },
        ] },
      ],
    };
  }

  function v2exContract(snap) {
    const data = snap.v2exReference || {};
    const member = snap.member || {};
    const origin = (() => { try { return new URL(snap.pageUrl || '').origin; } catch { return 'https://www.v2ex.com'; } })();
    const fromStatus = (re) => (data.status || []).find((x) => re.test(x))?.match(/[\d,]+/)?.[0] || '0';
    return {
      // identity = logged-in user only; subject = profile being viewed.
      // Mixing them made another member's page impersonate "me".
      identity: data.username || data.avatarUrl || data.signOutUrl
        ? { uid: '', username: str(data.username), avatarUrl: str(data.avatarUrl), profileUrl: data.username ? `${origin}/member/${encodeURIComponent(data.username)}` : '', loggedIn: !!data.signOutUrl, key: `v2ex:${str(data.username)}` }
        : null,
      subject: member.username
        ? { username: str(member.username), avatarUrl: str(member.avatarUrl), profileUrl: str(member.profileUrl), memberNumber: str(member.memberNumber), joinedDate: str(member.joinedDate), bio: str(member.bio), topicCount: str(member.topicCount), replyCount: str(member.replyCount), subpage: str(member.subpage) }
        : null,
      wall: {
        metrics: [
          metric('节点', fromStatus(/节点收藏|Nodes/i) !== '0' ? fromStatus(/节点收藏|Nodes/i) : (data.favoriteNodes || []).length, `${origin}/my/nodes`),
          metric('主题', fromStatus(/主题收藏|Topics/i), `${origin}/my/topics`),
          metric('关注', fromStatus(/特别关注|Following/i), `${origin}/my/following`),
          metric('未读', fromStatus(/未读|Unread/i), `${origin}/notifications`),
        ].filter(Boolean),
        action: { label: str(data.signStatus) || (data.signOutUrl || data.username || (data.status||[]).length ? '今日签到' : '登录后签到'), href: `${origin}/mission/daily` },
      },
      nav: {
        groups: [
          ['我的收藏', data.favoriteNodes], ['当前页面', data.navigation], ['父节点', data.parentNodes],
          ['相关节点', data.relatedNodes], ['热门节点', data.hotNodes], ['最近新增', data.recentNodes],
        ].map(([label, rows]) => ({ label, items: items(rows) })).filter((g) => g.items.length),
      },
      cards: [
        { slot: 'nav', title: '节点', groups: [
          { rows: [snap.context?.nodeTitle && `当前浏览 · ${snap.context.nodeTitle}${snap.page > 1 ? ` · 第 ${snap.page} 页` : ''}`, data.nodeIntro].filter(Boolean) },
          { layout: 'metrics', rows: data.nodeTopics ? [['节点主题总数', data.nodeTopics]] : [] },
          ...[['页面导航', data.navigation], ['父节点', data.parentNodes], ['相关节点', data.relatedNodes],
              ['热门节点', data.hotNodes], ['最近新增', data.recentNodes]]
            .map(([label, rows]) => ({ label, layout: 'tags', rows: items(rows) })),
        ] },
        { slot: 'identity', title: '用户数据', groups: [
          { label: '我的 V2EX', layout: 'metrics', rows: (data.status || []).map((line) => {
            const m = String(line).match(/^([\d,]+)\s*(.+)$/); return m ? [m[2], m[1]] : line; }) },
          { label: '收藏节点', layout: 'tags', rows: items(data.favoriteNodes) },
          { label: str(member.username), layout: 'metrics', rows: [
            ['会员编号', member.memberNumber], ['加入日期', member.joinedDate],
          ].filter((r) => str(r[1])) },
        ] },
        { slot: 'community', title: '社区数据', groups: [
          { layout: 'metrics', rows: Array.isArray(data.stats) ? data.stats : [] },
          { label: '订阅', layout: 'tags', rows: items(data.rss) },
        ] },
        { slot: 'stream', title: '主题流', groups: [
          { label: '当前页面', layout: 'topics', rows: (snap.threads || []).slice(0, 8).map((t) => ({ title: str(t.title), url: str(t.url) })).filter((r) => r.title) },
          { label: data.hotPeriod || '站内热议', layout: 'topics', rows: items(data.hotTopics) },
        ] },
      ],
    };
  }

  function normalize(snap) {
    if (!snap || typeof snap !== 'object') return snap;
    const Sites = root.LookonForumSites;
    const siteId = Sites?.normalizeSiteId ? Sites.normalizeSiteId(snap.siteId) : str(snap.siteId);
    // Idempotent: page normalizes then strips legacy fields; sidepanel
    // normalizes again. Already-contract snapshots keep their fields,
    // otherwise the second pass derives an empty wall from missing legacy.
    const alreadyContract = !snap.v2exReference && !snap.hipdaDataWall && !snap.hipdaIdentity && !snap.hipdaSubject
      && (snap.wall || snap.identity || snap.cards);
    const contract = alreadyContract
      ? { identity: snap.identity || null, subject: snap.subject || null, wall: snap.wall || { metrics: [], action: null },
          nav: snap.nav || { groups: [] }, cards: snap.cards || [] }
      : siteId === 'hipda' ? hipdaContract(snap)
      : siteId === 'v2ex' ? v2exContract(snap)
      : { identity: null, subject: null, wall: { metrics: [], action: null }, nav: { groups: [] }, cards: [] };
    const me = str(contract.identity?.username).toLowerCase();
    const threads = Array.isArray(snap.threads) ? snap.threads : [];
    const myPids = new Set(threads.filter((t) => me && str(t.author || t.authorName).toLowerCase() === me).map((t) => String(t.pid)));
    const out = {
      ...snap,
      siteId: siteId || snap.siteId,
      pageKind: snap.pageKind || snap.mode || 'list',
      ...contract,
      threads: threads.map((t) => (myPids.size && (t.quoteTargets || []).some((pid) => myPids.has(String(pid)))
        ? { ...t, quotesMe: true } : t)),
      capabilities: Sites?.siteById?.(siteId)?.capabilities || {},
    };
    // Legacy per-site fields retire here: contract fields above carry
    // everything consumers need. Old snapshots still upgrade via derive.
    delete out.v2exReference; delete out.hipdaDataWall; delete out.hipdaIdentity; delete out.hipdaSubject;
    return out;
  }

  root.LookonForumSnapshot = Object.freeze({ normalize });
})(typeof globalThis !== 'undefined' ? globalThis : this);
