import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({ console, URL });
for (const f of ['src/forum-vdir/forum-sites.js', 'src/forum-vdir/forum-snapshot.js']) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
}
const { normalize } = ctx.LookonForumSnapshot;

// HiPDA legacy fields -> contract
const hipda = normalize({
  siteId: 'discuz', mode: 'list', pageUrl: 'https://www.4d4y.com/forum.php', threads: [{ replies: 3 }],
  hipdaIdentity: { uid: '42', username: 'ale', avatarUrl: 'https://x/a.png', loggedIn: true },
  hipdaDataWall: { level: 'VIP', points: '128', onlineMonth: '10h', lastVisit: '2026-12-29' },
});
assert.equal(hipda.siteId, 'hipda');
assert.equal(hipda.pageKind, 'list');
assert.deepEqual({ ...hipda.identity }, { uid: '42', username: 'ale', avatarUrl: 'https://x/a.png', loggedIn: true, profileUrl: '', key: 'hipda:42' });
assert.deepEqual(hipda.wall.metrics.map((m) => m.label), ['用户', '发帖数级别', '积分', '本月在线时长', '最后访问时间']);
assert.equal(hipda.wall.action, null);
assert.equal(hipda.capabilities.boards, true);

// HiPDA logged-out fallback metrics from threads
const anon = normalize({ siteId: 'hipda', threads: [{ replies: 2 }, { replyCount: 5 }] });
assert.equal(anon.identity, null);
assert.deepEqual(anon.wall.metrics.map((m) => [m.label, m.value]), [['主题', '2'], ['回复', '7']]);

// V2EX legacy fields -> contract
const v2ex = normalize({
  siteId: 'v2ex', mode: 'list', pageUrl: 'https://www.v2ex.com/go/tech', threads: [],
  member: { username: 'ale', memberNumber: '7' },
  v2exReference: {
    username: 'ale', avatarUrl: 'https://x/v.png', signOutUrl: '/signout', signStatus: '已签到', signInUrl: 'https://www.v2ex.com/mission/daily',
    favoriteNodes: [{ title: '技术', url: 'https://www.v2ex.com/go/tech' }],
    hotNodes: [{ title: '问与答', url: 'https://www.v2ex.com/go/qna' }],
    status: ['3 主题收藏', '2 特别关注', '1 未读提醒'],
  },
});
assert.equal(v2ex.identity.username, 'ale');
assert.deepEqual(v2ex.wall.metrics.map((m) => [m.label, m.value]), [['节点', '1'], ['主题', '3'], ['关注', '2'], ['未读', '1']]);
assert.equal(v2ex.wall.metrics[0].href, 'https://www.v2ex.com/my/nodes');
assert.equal(v2ex.wall.action.label, '已签到');
assert.deepEqual(v2ex.nav.groups.map((g) => g.label), ['我的收藏', '热门节点']);
assert.equal(v2ex.capabilities.nodes, true);

// LinuxDo member page: subject wall + badges + hot topics card.
const ldMember = normalize({ siteId: 'linuxdo', pageUrl: 'https://linux.do/u/alice',
  context: { kind: 'member', username: 'alice', subpage: 'summary' },
  member: { username: 'alice', name: 'Alice', avatarUrl: 'https://linux.do/a.png',
    profileUrl: 'https://linux.do/u/alice', trustLevel: 3, trustLabel: 'TL3 · 活跃用户',
    joinedDate: '2024-03-15', topicCount: 42, postCount: 1234, likesReceived: 3456,
    badgeCount: 18, badges: [{ name: '好话题' }, { title: '已归一徽章' }, { badge: { name: '嵌套徽章' } }, {}],
    tags: [{ name: '人工智能', count: 3 }, '分享'], daysVisited: 48, timeRead: 54000,
    gamificationScore: 484, profileViews: 142, inviter: 'system', lastActivity: '刚刚',
    topicsEntered: 794, postsRead: 7600, bio: '开源爱好者' },
  threads: [{ tid: '2001', title: '热门帖', url: 'https://linux.do/t/x/2001' }] });
assert.equal(ldMember.subject.username, 'alice');
assert.equal(ldMember.wall.mode, 'subject');
assert.deepEqual(ldMember.wall.metrics.map((m) => [m.label, m.value]),
  [['用户', 'alice'], ['信任等级', 'TL3 · 活跃用户'], ['加入', '24-03-15'],
   ['创建话题', '42'], ['创建帖子', '1234'], ['获赞', '3456'], ['徽章', '18'],
   ['点数', '484'], ['访问天数', '48'], ['阅读', '15 小时']]);
assert.deepEqual(ldMember.subject.badges.map((b) => b.title), ['好话题', '已归一徽章', '嵌套徽章'],
  'badge objects never render [object Object]');
// Re-normalizing an already-normalized snapshot keeps badge names.
assert.deepEqual(normalize(ldMember).subject.badges.map((b) => b.title), ['好话题', '已归一徽章', '嵌套徽章']);
const ldGroups = ldMember.cards[0].groups;
assert.deepEqual(ldGroups.find((g) => g.label === '他的标签').rows.map((r) => r.title), ['#人工智能 ×3', '#分享']);
assert.equal(ldGroups.find((g) => g.label === '他的标签').rows[0].url, 'https://linux.do/tag/%E4%BA%BA%E5%B7%A5%E6%99%BA%E8%83%BD');
assert.equal(ldMember.wall.action.href, 'https://linux.do/u/alice/activity');
assert.deepEqual(ldMember.wall.metrics.map((m) => m.group),
  ['身份', '身份', '身份', '创作', '创作', '互动', '互动', '互动', '活跃', '活跃'],
  'wall metrics grouped 身份/创作/互动/活跃');
assert.deepEqual(ldMember.wall.tabs.map((t) => [t.id, t.label, t.active]),
  [['summary', '总结', true], ['activity', '活动', false], ['badges', '徽章', false],
   ['portfolio', '作品集', false], ['following', '关注', false]], 'five profile tabs, current highlighted');
assert.equal(ldMember.wall.tabs[3].url, 'https://linux.do/u/alice/portfolio');
const ldBadges = normalize({ siteId: 'linuxdo', pageUrl: 'https://linux.do/u/alice/badges',
  context: { kind: 'member', username: 'alice', subpage: 'badges' },
  member: { username: 'alice', trustLevel: 2, joinedDate: '2026-11-13' }, threads: [] });
assert.equal(ldBadges.wall.tabs.find((t) => t.active).id, 'badges');
assert.equal(ldBadges.subject.trustLabel, 'TL2 · 成员', 'trust label derived from level when label missing');
assert.equal(ldBadges.wall.metrics.find((m) => m.label === '加入').value, '26-11-13', 'joined date short format');
assert.deepEqual(ldMember.cards.map((c) => c.slot), ['identity', 'stream']);
assert.equal(ldMember.cards[1].title, '他的热门帖子');
// Summary hydrate re-derives the wall from the updated member (not stale contract).
const ldHydrated = normalize({ ...ldMember, member: { ...ldMember.member, topicCount: 43 } });
assert.equal(ldHydrated.wall.metrics.find((m) => m.label === '创建话题').value, '43');
// LinuxDo non-member pages keep the empty contract.
const ldList = normalize({ siteId: 'linuxdo', pageUrl: 'https://linux.do/latest',
  context: { kind: 'stream', stream: 'latest' }, threads: [] });
assert.deepEqual(ldList.wall.metrics, []);

// Unknown site: empty contract, never a guessed forum
const unknown = normalize({ siteId: 'linuxdo', threads: [] });
assert.equal(unknown.identity, null);
assert.deepEqual(unknown.wall.metrics, []);
assert.deepEqual(unknown.nav.groups, []);

// Garbage in, garbage out (no throw)
assert.equal(normalize(null), null);
assert.equal(normalize('x'), 'x');

// Data cards: aligned slots, site-specific content, never copied across.
const hipdaCards = normalize({ siteId: 'hipda', pageUrl: 'https://www.4d4y.com/', threads: [{ tid: '1', title: 'T', url: 'https://www.4d4y.com/t1', later: true }],
  hipdaIdentity: { uid: '9', username: 'ale', profileUrl: '' }, hipdaDataWall: { points: '100' }, forumTitle: 'HiPDA', forumListUrl: 'https://www.4d4y.com/forum/' }).cards;
assert.deepEqual(hipdaCards.map((c) => c.slot), ['identity', 'nav', 'community', 'stream']);
assert.equal(hipdaCards[0].groups[0].rows.find((r) => r[0] === '积分')[1], '100');
assert.equal(hipdaCards[2].title, '阅读状态');
const v2exCards = normalize({ siteId: 'v2ex', pageUrl: 'https://www.v2ex.com/', threads: [],
  v2exReference: { status: ['3 主题收藏'], favoriteNodes: [{ title: '问与答', url: 'https://www.v2ex.com/go/qna' }], hotTopics: [] } }).cards;
assert.deepEqual(v2exCards.map((c) => c.slot), ['nav', 'identity', 'community', 'stream']);
assert.equal(v2exCards[0].title, '节点');

// Paint layer reads the contract; only the V2EX reference view may still
// touch v2exReference site-specific fields (stats/rss/hotTopics/...).
const sidepanel = fs.readFileSync('src/ui/sidepanel.js', 'utf8');
assert.ok(!/hipdaDataWall|hipdaIdentity/.test(sidepanel), 'sidepanel still reads hipda legacy fields');
assert.equal((sidepanel.match(/v2exReference/g) || []).length, 0, 'v2exReference leaked into sidepanel');

// Legacy fields retire after normalize; quotesMe derives from identity.
const retired = normalize({ siteId: 'v2ex', pageUrl: 'https://www.v2ex.com/t/1',
  v2exReference: { username: 'ale', status: [] },
  threads: [{ tid: '1', pid: '10', author: 'ale' }, { tid: '1', pid: '11', author: 'bob', quoteTargets: ['10'] }] });
assert.equal(retired.v2exReference, undefined);
assert.equal(retired.threads[1].quotesMe, true);

// Double normalize (page -> sidepanel) must preserve user data both sites.
for (const legacy of [
  { siteId: 'v2ex', pageUrl: 'https://edge.v2ex.com/', threads: [], v2exReference: { username: 'me', signOutUrl: 'https://edge.v2ex.com/signout?once=1', status: ['6 节点收藏', '17 主题收藏', '2 特别关注', '0 未读提醒', '今日已自动签到'], favoriteNodes: [] } },
  { siteId: 'hipda', pageUrl: 'https://www.4d4y.com/', threads: [], hipdaIdentity: { uid: '9', username: 'me' }, hipdaDataWall: { posts: '10' } },
]) {
  const once = normalize(legacy);
  const twice = normalize(once);
  assert.equal(twice.identity?.username, 'me', legacy.siteId + ' identity survives double normalize');
  assert.ok(twice.wall.metrics.length > 0, legacy.siteId + ' wall survives double normalize');
}

// Stronger hero checks: no thread-count fallback; V2EX metrics stay exact.
const hipdaOnce = normalize({
  siteId: 'hipda', threads: [{ replies: 9 }, { replies: 1 }],
  hipdaIdentity: { uid: '1', username: 'ale', loggedIn: true },
  hipdaDataWall: { level: 'VIP', points: '9' },
});
const hipdaTwice = normalize(hipdaOnce);
assert.deepEqual(hipdaTwice.wall.metrics.map((m) => m.label), hipdaOnce.wall.metrics.map((m) => m.label));
assert.ok(!hipdaTwice.wall.metrics.some((m) => m.label === '主题'), 'idempotent normalize must not fall back to thread counts');
const vOnce = normalize({
  siteId: 'v2ex', pageUrl: 'https://www.v2ex.com/',
  v2exReference: {
    username: 'ale', signOutUrl: '/signout?once=1', avatarUrl: 'https://x/a.png',
    status: ['6 节点收藏', '3 主题收藏', '2 特别关注', '1 未读提醒'],
    favoriteNodes: [{ title: '创造', url: 'https://www.v2ex.com/go/create' }],
  },
});
const vTwice = normalize(vOnce);
assert.deepEqual(vTwice.wall.metrics.map((m) => [m.label, m.value]), [['节点', '6'], ['主题', '3'], ['关注', '2'], ['未读', '1']]);
assert.equal(vTwice.wall.action.label, '今日签到');
const subj = normalize({ siteId: 'v2ex', pageUrl: 'https://www.v2ex.com/member/other', threads: [],
  member: { username: 'other', memberNumber: '42' },
  v2exReference: { username: 'me', signOutUrl: '/signout?once=1', status: [], favoriteNodes: [] } });
assert.equal(subj.identity.username, 'me', 'identity stays logged-in user on profile page');
assert.equal(subj.subject.username, 'other');
assert.equal(normalize(subj).subject.username, 'other', 'subject survives double normalize');
const hsubj = normalize({ siteId: 'hipda', pageUrl: 'https://www.4d4y.com/home.php?mod=space&uid=42', threads: [],
  hipdaIdentity: { uid: '9', username: 'me' }, hipdaDataWall: { level: 'VIP', points: '8' },
  hipdaSubject: { uid: '42', username: 'other', topicCount: '12', level: '中级会员', points: '22', online: '1h' } });
assert.equal(hsubj.identity.username, 'me', 'identity stays logged-in user');
assert.equal(hsubj.subject.username, 'other');
assert.equal(hsubj.wall.mode, 'subject', 'viewing another user uses subject wall');
assert.deepEqual(hsubj.wall.metrics.map((m) => [m.label, m.value]), [
  ['用户', 'other'], ['发帖数级别', '中级会员'], ['帖子', '12'], ['积分', '22'], ['本月在线', '1h'],
], 'member/space wall shows the profile being viewed');
assert.equal(normalize(hsubj).wall.mode, 'subject', 'subject wall survives double normalize');
const hstealth = normalize({
  siteId: 'hipda', pageUrl: 'https://www.4d4y.com/home.php?mod=space&uid=42', threads: [],
  hipdaIdentity: { uid: '9', username: 'me' }, hipdaDataWall: {},
  hipdaSubject: { uid: '42', username: 'ghost', topicCount: '3', level: '初级', points: '1', online: '0 小时' },
});
assert.equal(hstealth.wall.metrics.find((m) => m.label === '本月在线')?.value, '隐士');
assert.equal(hstealth.wall.metrics.find((m) => m.label === '本月在线')?.stealth, true);

const vOther = normalize({
  siteId: 'v2ex', pageUrl: 'https://www.v2ex.com/member/other', threads: [{ title: 'T', url: '/t/1' }],
  member: {
    username: 'other', memberNumber: '42', joinedDate: '2020-01-01', activityRank: '7876',
    topicCount: '3', replyCount: '9',
    followUrl: 'https://www.v2ex.com/follow/42?once=1',
    blockUrl: 'https://www.v2ex.com/block/42?t=1',
  },
  v2exReference: { username: 'me', signOutUrl: '/signout?once=1', status: ['6 节点收藏', '17 主题收藏'], favoriteNodes: [] },
});
assert.equal(vOther.identity.username, 'me');
assert.equal(vOther.subject.username, 'other');
assert.equal(vOther.wall.mode, 'subject');
assert.equal(vOther.wall.metrics.find((m) => m.label === '用户')?.value, 'other');
assert.equal(vOther.wall.metrics.find((m) => m.label === '加入')?.value, '2020', 'join date shows year only');
assert.equal(vOther.wall.metrics.find((m) => m.label === '活跃排名')?.value, '7876');
assert.ok(!vOther.wall.metrics.some((m) => m.label === '节点'), 'other-member wall is not own account metrics');
assert.ok(!vOther.cards.some((c) => c.slot === 'identity'), 'member identity card not duplicated under the wall');
assert.equal(vOther.cards.find((c) => c.slot === 'stream')?.groups?.[0]?.label, '会员记录');
assert.deepEqual(vOther.wall.actions?.map((a) => a.label), ['特别关注', 'Block']);

// Own member page: still show profile metrics (not 节点/收藏), mode stays self.
const vSelfMember = normalize({
  siteId: 'v2ex', pageUrl: 'https://www.v2ex.com/member/ale', threads: [{ title: 'Mine', url: '/t/2' }],
  member: { username: 'ale', memberNumber: '7', joinedDate: '2019-01-01', topicCount: '4', replyCount: '11' },
  v2exReference: { username: 'ale', signOutUrl: '/signout?once=1', status: ['6 节点收藏', '17 主题收藏'], favoriteNodes: [] },
});
assert.equal(vSelfMember.wall.mode, 'self');
assert.equal(vSelfMember.wall.metrics.find((m) => m.label === '用户')?.value, 'ale');
assert.equal(vSelfMember.wall.metrics.find((m) => m.label === '会员编号')?.value, '7');
assert.equal(vSelfMember.wall.metrics.find((m) => m.label === '加入')?.value, '2019');
assert.ok(!vSelfMember.wall.metrics.some((m) => m.label === '节点'), 'own member page wall is profile metrics');
assert.equal(vSelfMember.wall.action?.label, '我的主题');
console.log('test-forum-snapshot: ok');
