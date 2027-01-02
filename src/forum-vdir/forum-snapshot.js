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

  const str = (v) => (v == null || typeof v === 'object' ? '' : String(v).trim());
  const metric = (label, value, href, group) => {
    const v = str(value);
    return v && v !== '0' || value === 0
      ? { label, value: v || '0', ...(href ? { href } : {}), ...(group ? { group } : {}) } : null;
  };
  // V2EX member wall: join date shows the year only (2023-08-03 → 2023).
  const joinedYear = (raw) => {
    const m = str(raw).match(/(\d{4})/);
    return m ? m[1] : '';
  };
  // Discuz stealth: 「隐身」or a literal 0h must not read as real online time.
  const hipdaOnlineMetric = (raw, label = '本月在线') => {
    const s = str(raw);
    if (!s) return null;
    if (/隐身|隐士/i.test(s) || /^0+(\.0+)?\s*小时?$/i.test(s)) {
      return { label, value: '隐士', stealth: true };
    }
    return metric(label, s);
  };
  const items = (rows) => (Array.isArray(rows) ? rows : [])
    .map((r) => (r && typeof r === 'object' ? { title: str(r.title || r.label || r.name), url: str(r.url || r.href) } : { title: str(r), url: '' }))
    .filter((r) => r.title);

  function sameUser(a, b) {
    const x = str(a).toLowerCase();
    const y = str(b).toLowerCase();
    return !!(x && y && x === y);
  }

  function hipdaContract(snap) {
    const id = snap.hipdaIdentity || {};
    const data = snap.hipdaDataWall || {};
    const threads = Array.isArray(snap.threads) ? snap.threads : [];
    const subject = snap.hipdaSubject?.uid || snap.hipdaSubject?.username
      ? { uid: str(snap.hipdaSubject.uid), username: str(snap.hipdaSubject.username), avatarUrl: str(snap.hipdaSubject.avatarUrl), profileUrl: str(snap.hipdaSubject.profileUrl), level: str(snap.hipdaSubject.level), points: str(snap.hipdaSubject.points), topicCount: str(snap.hipdaSubject.topicCount), online: str(snap.hipdaSubject.online), postsUrl: str(snap.hipdaSubject.postsUrl), subpage: str(snap.hipdaSubject.subpage) }
      : null;
    const identity = id.username || id.uid
      ? { uid: str(id.uid), username: str(id.username), avatarUrl: str(id.avatarUrl), profileUrl: str(id.profileUrl), loggedIn: !!id.loggedIn || !!id.username, key: `hipda:${str(id.uid) || str(id.username)}` }
      : null;
    const viewingOther = !!(subject && !sameUser(subject.username || subject.uid, identity?.username || identity?.uid));
    const fallback = identity?.username ? [] : [
      metric('主题', threads.length || ''),
      metric('回复', threads.reduce((s, r) => s + Number(r.replies || r.replyCount || 0), 0) || ''),
    ];
    // Member/space pages: wall is the profile being viewed. Own account stays in identity.
    // Keep「用户」in the contract for empty-wall survival; paint puts the
    // name under the avatar and skips the duplicate metric cell.
    const wall = viewingOther
      ? {
          mode: 'subject',
          metrics: [
            metric('用户', subject.username || subject.uid),
            metric('发帖数级别', subject.level),
            metric('帖子', subject.topicCount),
            metric('积分', subject.points),
            hipdaOnlineMetric(subject.online, '本月在线'),
          ].filter(Boolean),
          action: subject.postsUrl ? { label: '他的帖子', href: subject.postsUrl } : null,
        }
      : {
          mode: 'self',
          metrics: [
            metric('用户', identity?.username || (id.loggedIn ? '身份未获取' : '')),
            metric('发帖数级别', data.level),
            metric('积分', data.points),
            hipdaOnlineMetric(data.onlineMonth, '本月在线时长'),
            metric('最后访问时间', data.lastVisit),
            ...fallback,
          ].filter(Boolean),
          action: null,
        };
    return {
      subject,
      identity,
      wall,
      nav: { groups: [] },
      cards: viewingOther
        ? [
            { slot: 'identity', title: '资料用户', groups: [
              { label: subject.username || '用户', layout: 'metrics', rows: [
                ['用户', subject.username], ['发帖数级别', subject.level], ['帖子', subject.topicCount],
                ['积分', subject.points], ['本月在线', subject.online],
              ].filter((r) => str(r[1])) },
            ] },
            { slot: 'stream', title: '他的主题', groups: [
              { label: '当前列表', layout: 'topics', rows: threads.slice(0, 8).map((t) => ({ title: str(t.title), url: str(t.url) })).filter((r) => r.title) },
            ] },
          ]
        : [
            { slot: 'identity', title: '用户数据', groups: [
              { label: '我的 4D4Y', layout: 'metrics', rows: [
                ['用户', identity?.username], ['发帖数级别', data.level], ['积分', data.points],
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
    const identity = data.username || data.avatarUrl || data.signOutUrl
      ? { uid: '', username: str(data.username), avatarUrl: str(data.avatarUrl), profileUrl: data.username ? `${origin}/member/${encodeURIComponent(data.username)}` : '', loggedIn: !!data.signOutUrl, key: `v2ex:${str(data.username)}` }
      : null;
    const subject = member.username
      ? {
          username: str(member.username),
          avatarUrl: str(member.avatarUrl),
          profileUrl: str(member.profileUrl) || `${origin}/member/${encodeURIComponent(str(member.username))}`,
          memberNumber: str(member.memberNumber),
          joinedDate: str(member.joinedDate),
          activityRank: str(member.activityRank),
          followUrl: str(member.followUrl),
          blockUrl: str(member.blockUrl),
          bio: str(member.bio),
          topicCount: str(member.topicCount),
          replyCount: str(member.replyCount),
          subpage: str(member.subpage),
        }
      : null;
    const viewingOther = !!(subject && !sameUser(subject.username, identity?.username));
    // Prefer live context/url — stale member leftovers on node pages must not
    // hijack the account wall into profile metrics.
    const onMemberPage = !!(subject && (
      snap.context?.kind === 'member' || /\/member\//i.test(String(snap.pageUrl || ''))
    ));
    const selfMember = onMemberPage && !viewingOther;
    const selfWall = {
      mode: 'self',
      metrics: [
        metric('节点', fromStatus(/节点收藏|Nodes/i) !== '0' ? fromStatus(/节点收藏|Nodes/i) : (data.favoriteNodes || []).length, `${origin}/my/nodes`),
        metric('主题', fromStatus(/主题收藏|Topics/i), `${origin}/my/topics`),
        metric('关注', fromStatus(/特别关注|Following/i), `${origin}/my/following`),
        metric('未读', fromStatus(/未读|Unread/i), `${origin}/notifications`),
      ].filter(Boolean),
      action: { label: str(data.signStatus) || (data.signOutUrl || data.username || (data.status||[]).length ? '今日签到' : '登录后签到'), href: `${origin}/mission/daily` },
    };
    // Member pages always paint the profile-in-view metrics (not 节点/收藏 counts).
    const joinYear = joinedYear(subject?.joinedDate);
    const subjectActions = subject && viewingOther ? [
      subject.followUrl && { label: '特别关注', href: subject.followUrl },
      subject.blockUrl && { label: 'Block', href: subject.blockUrl },
    ].filter(Boolean) : [];
    const subjectWall = subject ? {
      mode: viewingOther ? 'subject' : 'self',
      metrics: [
        metric('用户', subject.username),
        metric('会员编号', subject.memberNumber),
        metric('加入', joinYear),
        metric('活跃排名', subject.activityRank),
        metric('主题', subject.topicCount || String((snap.threads || []).length || '')),
      ].filter(Boolean),
      // Own page: keep「我的主题」. Other member: follow/block (replies chip is unused on V2EX).
      action: selfMember && subject.profileUrl
        ? { label: '我的主题', href: subject.profileUrl }
        : (subjectActions[0] || null),
      actions: subjectActions,
    } : null;
    return {
      // identity = logged-in user only; subject = profile being viewed.
      identity,
      subject,
      wall: onMemberPage ? subjectWall : selfWall,
      nav: {
        groups: [
          ['我的收藏', data.favoriteNodes], ['当前页面', data.navigation], ['父节点', data.parentNodes],
          ['相关节点', data.relatedNodes], ['热门节点', data.hotNodes], ['最近新增', data.recentNodes],
        ].map(([label, rows]) => ({ label, items: items(rows) })).filter((g) => g.items.length),
      },
      // Member wall already shows identity metrics — cards only carry the topic list
      // for reference views, not a second profile strip in the directory.
      cards: onMemberPage
        ? [
            { slot: 'stream', title: selfMember ? '我的主题' : '他的主题', groups: [
              { label: '会员记录', layout: 'topics', rows: (snap.threads || []).slice(0, 12).map((t) => ({ title: str(t.title), url: str(t.url) })).filter((r) => r.title) },
            ] },
          ]
        : [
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

  // LinuxDo (Discourse): only member pages carry a subject wall today;
  // list/thread/tags keep the empty contract (tag cards paint separately).
  function linuxdoContract(snap) {
    const member = snap.member || {};
    const origin = (() => { try { return new URL(snap.pageUrl || '').origin; } catch { return 'https://linux.do'; } })();
    const onMemberPage = snap.context?.kind === 'member' || /\/u\/[^/]+/.test(String(snap.pageUrl || ''));
    // Badges may be {name} (parse), {title} (already-normalized) or
    // {badge:{name}} — take the display field, never the object.
    const badgeTitle = (b) => (typeof b === 'string' ? str(b)
      : str(b?.name || b?.display_name || b?.title || b?.badge?.name || b?.badge?.display_name || b?.badge?.title));
    const badges = (Array.isArray(member.badges) ? member.badges : [])
      .map((b) => ({ title: badgeTitle(b), url: '' })).filter((b) => b.title && b.title !== '[object Object]').slice(0, 24);
    const tags = (Array.isArray(member.tags) ? member.tags : [])
      .map((t) => {
        const name = typeof t === 'string' ? str(t) : str(t?.name || t?.title);
        const n = Number(t?.count) || 0;
        return name ? { title: `#${name}${n > 1 ? ` ×${n}` : ''}`, url: `${origin}/tag/${encodeURIComponent(name)}` } : null;
      }).filter(Boolean).slice(0, 12);
    const subject = member.username
      ? {
          username: str(member.username),
          name: str(member.name),
          avatarUrl: str(member.avatarUrl),
          profileUrl: str(member.profileUrl) || `${origin}/u/${encodeURIComponent(str(member.username))}`,
          trustLevel: member.trustLevel ?? null,
          trustLabel: str(member.trustLabel)
            || (member.trustLevel != null && member.trustLevel !== ''
              ? `TL${member.trustLevel} · ${['新用户', '基本用户', '成员', '活跃用户', '领导者'][Math.min(4, Math.max(0, Number(member.trustLevel) || 0))]}` : ''),
          joinedDate: str(member.joinedDate),
          topicCount: member.topicCount ?? null,
          postCount: member.postCount ?? null,
          likesReceived: member.likesReceived ?? null,
          likesGiven: member.likesGiven ?? null,
          daysVisited: member.daysVisited ?? null,
          timeRead: member.timeRead ?? null,
          topicsEntered: member.topicsEntered ?? null,
          postsRead: member.postsRead ?? null,
          gamificationScore: member.gamificationScore ?? null,
          profileViews: member.profileViews ?? null,
          lastActivity: str(member.lastActivity),
          lastPostAt: str(member.lastPostAt),
          inviter: str(member.inviter),
          badgeCount: member.badgeCount ?? null,
          badges,
          tags,
          bio: str(member.bio),
          subpage: str(member.subpage) || str(snap.context?.subpage)
            || (String(snap.pageUrl || '').match(/\/u\/[^/]+\/(summary|activity|badges|portfolio|following|followers)/i)?.[1] || 'summary').toLowerCase(),
        }
      : null;
    if (!subject || !onMemberPage) {
      return { identity: null, subject: null, wall: { metrics: [], action: null }, nav: { groups: [] }, cards: [] };
    }
    const count = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? String(Number(v)) : '');
    const readTime = (sec) => {
      const n = Number(sec);
      if (!Number.isFinite(n) || n <= 0) return '';
      if (n >= 3600) return `${Math.round(n / 360) / 10} 小时`.replace('.0 ', ' ');
      return `${Math.max(1, Math.round(n / 60))} 分钟`;
    };
    const wall = {
      // Logged-in identity is unknown on Discourse pages; the profile in
      // view is always the subject (own page included).
      mode: 'subject',
      metrics: [
        metric('用户', subject.username, '', '身份'),
        metric('信任等级', subject.trustLabel, '', '身份'),
        // Short joined date (2026-11-13 -> 26-11-13) keeps the grid even.
        metric('加入', subject.joinedDate.replace(/^(\d{2})(\d{2})-/, '$2-'), '', '身份'),
        metric('创建话题', count(subject.topicCount), '', '创作'),
        metric('创建帖子', count(subject.postCount), '', '创作'),
        metric('获赞', count(subject.likesReceived), '', '互动'),
        metric('徽章', count(subject.badgeCount), '', '互动'),
        metric('点数', count(subject.gamificationScore), '', '互动'),
        metric('访问天数', count(subject.daysVisited), '', '活跃'),
        metric('阅读', readTime(subject.timeRead), '', '活跃'),
      ].filter(Boolean),
      tabs: ['summary|总结', 'activity|活动', 'badges|徽章', 'portfolio|作品集', 'following|关注']
        .map((s) => { const [id, label] = s.split('|'); return {
          id, label, url: `${origin}/u/${encodeURIComponent(subject.username)}/${id}`,
          active: subject.subpage === id || (id === 'following' && subject.subpage === 'followers'),
        }; }),
      action: { label: '他的活动', href: `${subject.profileUrl}/activity` },
    };
    const threads = Array.isArray(snap.threads) ? snap.threads : [];
    return {
      identity: null,
      subject,
      wall,
      nav: { groups: [] },
      cards: [
        { slot: 'identity', title: '资料用户', groups: [
          { label: subject.name || subject.username, layout: 'metrics', rows: [
            ['用户', subject.username], ['信任等级', subject.trustLabel], ['加入', subject.joinedDate],
            ['最后活动', subject.lastActivity], ['最后帖子', subject.lastPostAt],
            ['浏览量', count(subject.profileViews)], ['邀请人', subject.inviter],
            ['创建话题', count(subject.topicCount)], ['创建帖子', count(subject.postCount)],
            ['获赞', count(subject.likesReceived)], ['送出赞', count(subject.likesGiven)],
            ['徽章', count(subject.badgeCount)], ['点数', count(subject.gamificationScore)],
            ['访问天数', count(subject.daysVisited)], ['阅读时间', readTime(subject.timeRead)],
            ['浏览话题', count(subject.topicsEntered)], ['已读帖子', count(subject.postsRead)],
          ].filter((r) => str(r[1])) },
          ...(subject.bio ? [{ label: '简介', rows: [subject.bio] }] : []),
          ...(tags.length ? [{ label: '他的标签', layout: 'tags', rows: tags }] : []),
          ...(badges.length ? [{ label: '徽章', layout: 'tags', rows: badges }] : []),
        ] },
        { slot: 'stream', title: '他的热门帖子', groups: [
          { label: '热门主题', layout: 'topics', rows: threads.slice(0, 8).map((t) => ({ title: str(t.title), url: str(t.url) })).filter((r) => r.title) },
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
    const contract = siteId === 'linuxdo' && snap.member?.username
      ? linuxdoContract(snap)
      : alreadyContract
      ? { identity: snap.identity || null, subject: snap.subject || null,
          wall: snap.wall || { mode: 'self', metrics: [], action: null },
          nav: snap.nav || { groups: [] }, cards: snap.cards || [] }
      : siteId === 'hipda' ? hipdaContract(snap)
      : siteId === 'v2ex' ? v2exContract(snap)
      : siteId === 'linuxdo' ? linuxdoContract(snap)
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
