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
      identity: id.username || id.uid ? { uid: str(id.uid), username: str(id.username), avatarUrl: str(id.avatarUrl), loggedIn: !!id.loggedIn || !!id.username } : null,
      wall: {
        metrics: [
          metric('用户', id.username || (id.loggedIn ? '已登录' : '')),
          metric('发帖数级别', data.level),
          metric('积分', data.points),
          metric('本月在线时长', data.onlineMonth),
          metric('最后访问时间', data.lastVisit),
          ...fallback,
        ].filter(Boolean),
        action: null,
      },
      nav: { groups: [] },
    };
  }

  function v2exContract(snap) {
    const data = snap.v2exReference || {};
    const member = snap.member || {};
    const origin = (() => { try { return new URL(snap.pageUrl || '').origin; } catch { return 'https://www.v2ex.com'; } })();
    const fromStatus = (re) => (data.status || []).find((x) => re.test(x))?.match(/[\d,]+/)?.[0] || '0';
    return {
      identity: member.username || data.username || data.avatarUrl
        ? { uid: str(member.id || member.memberNumber), username: str(member.username || data.username), avatarUrl: str(data.avatarUrl || member.avatarUrl), loggedIn: !!(member.username || data.signOutUrl) }
        : null,
      wall: {
        metrics: [
          metric('节点', (data.favoriteNodes || []).length, `${origin}/my/nodes`),
          metric('主题', fromStatus(/主题收藏|Topics/i), `${origin}/my/topics`),
          metric('关注', fromStatus(/特别关注|Following/i), `${origin}/my/following`),
          metric('未读', fromStatus(/未读|Unread/i), `${origin}/notifications`),
        ].filter(Boolean),
        action: { label: str(data.signStatus) || (data.signOutUrl ? '今日签到' : '登录后签到'), href: str(data.signInUrl) || `${origin}/signin` },
      },
      nav: {
        groups: [
          ['我的收藏', data.favoriteNodes], ['页面导航', data.navigation], ['父节点', data.parentNodes],
          ['相关节点', data.relatedNodes], ['热门节点', data.hotNodes], ['最近新增', data.recentNodes],
        ].map(([label, rows]) => ({ label, items: items(rows) })).filter((g) => g.items.length),
      },
    };
  }

  function normalize(snap) {
    if (!snap || typeof snap !== 'object') return snap;
    const Sites = root.LookonForumSites;
    const siteId = Sites?.normalizeSiteId ? Sites.normalizeSiteId(snap.siteId) : str(snap.siteId);
    const contract = siteId === 'hipda' ? hipdaContract(snap)
      : siteId === 'v2ex' ? v2exContract(snap)
      : { identity: null, wall: { metrics: [], action: null }, nav: { groups: [] } };
    return {
      ...snap,
      siteId: siteId || snap.siteId,
      pageKind: snap.pageKind || snap.mode || 'list',
      ...contract,
      capabilities: Sites?.siteById?.(siteId)?.capabilities || {},
    };
  }

  root.LookonForumSnapshot = Object.freeze({ normalize });
})(typeof globalThis !== 'undefined' ? globalThis : this);
