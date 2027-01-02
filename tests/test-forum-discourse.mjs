/** LinuxDo / Discourse adapter — routing, list DOM, topic JSON preview. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/forum-vdir/forum-sites.js';
import '../src/forum-vdir/forum-vdir-parse.js';

const Sites = globalThis.LookonForumSites;
const Parse = globalThis.LookonForumVdirParse;
assert.ok(Sites);
assert.ok(Parse);

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, '..');
const linkedomPath = join(root, '.tools/node_modules/linkedom/worker.js');
assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');
const { parseHTML } = await import(pathToFileURL(linkedomPath).href);

// Registry
const site = Sites.siteById('linuxdo');
assert.ok(site);
assert.equal(site.engine, 'discourse');
assert.notEqual(site.defaultEnabled, false);
assert.equal(Sites.siteForHost('linux.do').id, 'linuxdo');
assert.equal(Sites.siteForHost('www.linux.do').id, 'linuxdo');
assert.equal(Sites.siteForHost('evil-linux.do'), null);
assert.equal(Sites.isSiteEnabled({}, 'linuxdo'), true);
assert.equal(
  Sites.isSiteEnabled({ [Sites.SITE_ENABLED_KEY]: { linuxdo: true } }, 'linuxdo'),
  true,
);
assert.equal(
  Sites.isSiteEnabled(
    { [Sites.ENABLED_KEY]: false, [Sites.SITE_ENABLED_KEY]: { linuxdo: true } },
    'linuxdo',
  ),
  false,
);

// Routing
assert.equal(Parse.detectAdapter('https://linux.do/latest'), 'linuxdo-list');
assert.equal(Parse.detectAdapter('https://linux.do/'), 'linuxdo-list');
assert.equal(Parse.detectAdapter('https://linux.do/c/ai/42'), 'linuxdo-list');
assert.equal(Parse.detectAdapter('https://linux.do/t/sample-topic-one/1001'), 'linuxdo-thread');
assert.equal(Parse.detectAdapter('https://linux.do/t/sample-topic-one/1001/5'), 'linuxdo-thread');
assert.equal(Parse.detectAdapter('https://linux.do/t/1001'), 'linuxdo-thread');
assert.equal(Parse.detectAdapter('https://linux.do/u/alice'), 'linuxdo-member');
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/summary'), 'linuxdo-member');
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/activity/topics'), 'linuxdo-member');
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/badges'), 'linuxdo-member');
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/portfolio'), 'linuxdo-member');
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/following'), 'linuxdo-member');
assert.deepEqual(Parse.linuxdoMemberTabs('alice').map((t) => [t.label, t.url]),
  [['总结', 'https://linux.do/u/alice/summary'], ['活动', 'https://linux.do/u/alice/activity'],
   ['徽章', 'https://linux.do/u/alice/badges'], ['作品集', 'https://linux.do/u/alice/portfolio'],
   ['关注', 'https://linux.do/u/alice/following']]);
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/preferences'), null);
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/messages'), null);
assert.equal(Parse.detectAdapter('https://linux.do/u/alice/notifications'), null);
assert.equal(Parse.detectAdapter('https://linux.do/chat'), null);
assert.equal(Parse.detectAdapter('https://linux.do/login'), null);
assert.equal(Parse.discourseTopicId('https://linux.do/t/slug/1001/5'), '1001');
assert.equal(Parse.discourseTopicId('https://linux.do/t/1001'), '1001');
assert.equal(Parse.discourseTargetFloor('https://linux.do/t/slug/1001/5'), 5);
assert.equal(Parse.tidFromUrl('https://linux.do/t/slug/1001'), '1001');

const adapter = Parse.getForumAdapter('https://linux.do/t/slug/1001');
assert.equal(adapter.siteId, 'linuxdo');
assert.equal(adapter.engine, 'discourse');
assert.equal(adapter.isThread, true);
assert.equal(adapter.capabilities?.apiPreview, true);
assert.match(adapter.previewJsonUrl('1001', 'https://linux.do/t/slug/1001'), /\/t\/1001\.json$/);
assert.deepEqual(adapter.context('https://linux.do/t/slug/1001/7').targetFloor, 7);
assert.equal(adapter.context('https://linux.do/c/dev/7').kind, 'category');

const listAdapter = Parse.getForumAdapter('https://linux.do/latest');
assert.equal(listAdapter.isList, true);
assert.equal(listAdapter.context('https://linux.do/hot').stream, 'hot');

// Same numeric tid must not collide across forums in topic keys.
assert.notEqual(Sites.topicKey('linuxdo', '1001'), Sites.topicKey('v2ex', '1001'));
assert.notEqual(Sites.topicKey('linuxdo', '1001'), Sites.topicKey('hipda', '1001'));

// List DOM
const listHtml = readFileSync(join(dir, 'fixtures/linuxdo-list-sample.html'), 'utf8');
const { document: listDoc } = parseHTML(listHtml);
const list = Parse.parseDiscourseList(listDoc, 'https://linux.do/latest');
assert.equal(list.hasThreadRows, true);
assert.equal(list.threads.length, 2);
const t1 = list.threads.find((t) => t.tid === '1001');
assert.ok(t1);
assert.equal(t1.title, 'Sample topic one');
assert.equal(t1.author, 'alice'); // first poster, not last (bob)
assert.equal(t1.category, '开发调优');
assert.equal(t1.node?.title, '开发调优');
assert.equal(t1.categoryColor, '#3ab54a');
assert.deepEqual(t1.tags, ['公告', '年度回顾']);
assert.equal(t1.isSticky, true);
assert.equal(t1.timeUpdate, '17 分钟');
assert.equal(t1.replies, 12);
assert.equal(t1.views, 1345); // title="1345" beats visible 1.3k
assert.equal(Parse.parseDiscourseCount('1.3k', ''), 1300);
assert.equal(Parse.parseDiscourseCount('12.5K', ''), 12500);
assert.equal(Parse.discourseTagName('纯水'), '纯水');
assert.equal(Parse.discourseTagName({ name: '公告' }), '公告');
assert.equal(Parse.discourseTagName({ id: 'x', text: '年度回顾' }), '年度回顾');
assert.deepEqual(Parse.discourseTagNames(['纯水', { name: '公告' }, { foo: 1 }, '[object Object]']), [
  '纯水',
  '公告',
]);
assert.match(t1.url, /\/t\/sample-topic-one\/1001/);
const t2 = list.threads.find((t) => t.tid === '1002');
assert.ok(t2);
assert.equal(t2.unread, true);
assert.equal(t2.isNew, true);
assert.equal(t2.author, 'carol');
assert.deepEqual(t2.tags, ['分享']);
assert.equal(t2.isSticky, false);

const pageList = Parse.parsePage(listDoc, 'https://linux.do/latest');
assert.equal(pageList.kind, 'linuxdo-list');
assert.equal(pageList.threads.length, 2);

// Preload topic_list fills thin SPA rows (category/tags/counts).
const preloadBag = `<!DOCTYPE html><html><body>
<div id="data-preloaded" data-preloaded="${JSON.stringify({
  topic_list: JSON.stringify({
    topics: [
      {
        id: 3003,
        title: 'Preload only topic',
        slug: 'preload-only',
        reply_count: 8,
        views: 2100,
        tags: ['纯水', { name: '公告' }, { id: 'noise' }],
        category_id: 7,
        pinned: true,
        posters: [{ description: 'Original Poster', user: { username: 'erin' } }],
      },
    ],
  }),
  categories: JSON.stringify([{ id: 7, name: '搞七捻三', slug: 'water', color: 'AB5C2A' }]),
}).replace(/"/g, '&quot;')}"></div>
</body></html>`;
const { document: preloadDoc } = parseHTML(preloadBag);
const preload = Parse.parseDiscourseList(preloadDoc, 'https://linux.do/latest');
assert.equal(preload.threads.length, 1);
assert.equal(preload.threads[0].tid, '3003');
assert.equal(preload.threads[0].category, '搞七捻三');
assert.equal(preload.threads[0].categoryColor, '#AB5C2A');
assert.deepEqual(preload.threads[0].tags, ['纯水', '公告']);
assert.equal(preload.threads[0].replies, 8);
assert.equal(preload.threads[0].views, 2100);
assert.equal(preload.threads[0].isSticky, true);
assert.equal(preload.threads[0].author, 'erin');

// Topic JSON → preview pack (no HTML injection)
const topicJson = JSON.parse(readFileSync(join(dir, 'fixtures/linuxdo-topic-sample.json'), 'utf8'));
const pack = Parse.parseDiscourseTopicJson(topicJson, 'https://linux.do/t/sample-topic-one/1001');
assert.equal(pack.topicId, '1001');
assert.equal(pack.threadTitle, 'Sample topic one');
assert.match(pack.excerpt, /Opening post body/);
assert.ok(!/</.test(pack.excerpt), 'preview must be plain text');
assert.equal(pack.author, 'alice');
assert.equal(pack.views, 345);
assert.equal(pack.replyCount, 3);
assert.equal(pack.category, '运营反馈');
assert.equal(pack.categoryColor, '#0088CC');
assert.deepEqual(pack.tags, ['公告', '年度回顾']);
assert.equal(pack.hotComments.length, 3);
assert.equal(pack.hotComments[0].author, 'carol');
assert.equal(pack.hotComments[0].likes, 9);
assert.equal(pack.hotComments[0].floor, 3);
assert.equal(pack.posts[0].isOp, true);
assert.equal(pack.posts[1].replyToFloor, 1);
assert.equal(Parse.discourseLikeCount(topicJson.post_stream.posts[2]), 9);

// Thread DOM (partial virtual-scroll mount)
const threadHtml = readFileSync(join(dir, 'fixtures/linuxdo-thread-sample.html'), 'utf8');
const { document: threadDoc } = parseHTML(threadHtml);
const thread = Parse.parseDiscoursePosts(
  threadDoc,
  'https://linux.do/t/sample-topic-one/1001',
);
assert.equal(thread.threadTitle, 'Sample topic one');
assert.ok(thread.posts.length >= 2);
assert.equal(thread.posts[0].isOp, true);
assert.equal(thread.posts[0].pid, '90001');
assert.equal(thread.posts[0].floor, 1);
assert.match(thread.posts[0].excerpt, /Opening post body/);


// Tag probe ranking / JSON / gate
const probeThreads = [
  { kind:'thread', tid:'1', title:'A', url:'https://linux.do/t/a/1', replies:10, views:100, tags:['人工智能'] },
  { kind:'thread', tid:'2', title:'B', url:'https://linux.do/t/b/2', replies:10, views:900, tags:[{name:'人工智能'}] },
  { kind:'thread', tid:'3', title:'C', url:'https://linux.do/t/c/3', replies:50, views:10, tags:['Docker'] },
  { kind:'post', tid:'4', title:'D', replies:99, views:99, tags:['人工智能'] },
  { kind:'thread', tid:'1', title:'A dup', replies:99, views:99, tags:['人工智能'] },
];
assert.deepEqual(Parse.discourseTagProbeRank(probeThreads,'人工智能').map(t=>t.tid), ['2','1']);
assert.deepEqual(Parse.discourseTagProbeRank(probeThreads,'不存在'), []);
const tagJson = { topic_list:{ topics:[{id:7,slug:'x',title:'X',reply_count:3,views:40,tags:['人工智能']}] } };
assert.equal(Parse.parseDiscourseTagTopics(tagJson,'https://linux.do/')[0].url,'https://linux.do/t/x/7');
assert.deepEqual(Parse.parseDiscourseTagTopics({},'https://linux.do/'), []);
let clock = 10000;
const gate = Parse.createTagProbeGate({ ttlMs:1000, minGapMs:500, now:()=>clock });
assert.equal(gate.canFetch('ai'), true);
gate.begin('ai'); assert.equal(gate.canFetch('ai'), false); gate.end('ai');
assert.equal(gate.canFetch('docker'), false); // min gap
clock += 600; gate.put('ai',[{tid:'1'}]);
assert.equal(gate.get('ai')[0].tid,'1'); assert.equal(gate.canFetch('ai'), false); // cached
clock += 1001; assert.equal(gate.get('ai'), null); // TTL expired

const tagJson2 = { topic_list:{ topics:[
  {id:1,slug:'a',title:'A',reply_count:5,views:10,participant_count:3},
  {id:2,slug:'b',title:'B',reply_count:9,views:10,posters:[{},{},{}]},
  {id:3,slug:'c',title:'C',reply_count:9,views:99,participants:[{},{}]},
] } };
const ranked = Parse.parseDiscourseTagTopics(tagJson2,'https://linux.do/',2);
assert.deepEqual(ranked.map(t=>t.tid), ['3','2']); // replies desc, views tiebreak, limit
assert.equal(ranked[0].participants, 2);
assert.equal(ranked[1].participants, 3);
// V2EX ban guards: no per-row member API, no direct follow/block action URLs
const sidepanel = readFileSync(join(root,'src/ui/sidepanel.js'),'utf8');
const rail = readFileSync(join(root,'src/forum-vdir/forum-vdir-rail.js'),'utf8');
assert.ok(!sidepanel.includes('/api/members/show.json'), 'sidepanel per-row member API');
assert.ok(!rail.includes('/api/members/show.json'), 'rail per-author member API');
assert.ok(!sidepanel.includes("kind === 'block' ? 'block' : 'follow'"), 'direct follow/block URL');
// LinuxDo host temporarily required for device test (revert to optional pre-store)
const manifest = JSON.parse(readFileSync(join(root,'manifest.json'),'utf8'));
assert.ok(manifest.host_permissions.includes('https://linux.do/*'));
assert.ok(!manifest.optional_host_permissions.includes('https://linux.do/*'));
// Member page DOM → subject + hot rows
const memberHtml = readFileSync(join(dir, 'fixtures/linuxdo-member-sample.html'), 'utf8');
const { document: memberDoc } = parseHTML(memberHtml);
const memberPage = Parse.parseDiscourseMember(memberDoc, 'https://linux.do/u/alice');
assert.equal(memberPage.member.username, 'alice');
assert.equal(memberPage.member.name, 'Alice Liddell');
assert.match(memberPage.member.avatarUrl, /alice\/240/);
assert.equal(memberPage.member.profileUrl, 'https://linux.do/u/alice');
assert.equal(memberPage.member.trustLevel, 3);
assert.match(memberPage.member.trustLabel, /TL3/);
assert.equal(memberPage.member.joinedDate, '2024-03-15');
assert.equal(memberPage.member.topicCount, 3, '创建的话题, not 浏览的话题 794');
assert.equal(memberPage.member.postCount, 31, '创建的帖子, not 已读帖子 7.6k');
assert.equal(memberPage.member.likesReceived, 3456);
assert.equal(memberPage.member.badgeCount, 18);
assert.equal(memberPage.member.topicsEntered, 794);
assert.equal(memberPage.member.postsRead, 7600);
assert.equal(memberPage.member.daysVisited, 48);
assert.equal(memberPage.member.timeRead, 15 * 3600);
assert.equal(memberPage.member.likesGiven, 10);
assert.equal(memberPage.member.gamificationScore, 484);
assert.equal(memberPage.member.profileViews, 142);
assert.equal(memberPage.member.inviter, 'system');
assert.match(memberPage.member.lastActivity, /刚刚/);
assert.deepEqual(memberPage.member.badges.map((b) => b.name), ['好话题', '好回复']);
assert.match(memberPage.member.bio, /开源爱好者/);
assert.equal(memberPage.threads.length, 2);
assert.equal(memberPage.threads[0].author, 'alice');
assert.equal(memberPage.threads[0].replies, 88);
const memberParsed = Parse.parsePage(memberDoc, 'https://linux.do/u/alice/activity');
assert.equal(memberParsed.kind, 'linuxdo-member');
const summaryOnly = Parse.parseDiscourseMember(parseHTML('<div class="user-main"><div class="top-section"><ul><li><a href="/t/a/3001">Summary 热门帖一</a></li><li><a href="/t/b/3002">Summary 热门帖二</a></li></ul></div></div>').document, 'https://linux.do/u/word123/summary');
assert.equal(summaryOnly.threads.length, 2, 'summary top-topic links become rail threads');
assert.equal(summaryOnly.member.username, 'word123');
assert.equal(summaryOnly.threads[0].author, 'word123');
const memberAdapter = Parse.getForumAdapter('https://linux.do/u/alice');
assert.equal(memberAdapter.isMember, true);
assert.deepEqual(memberAdapter.context('https://linux.do/u/alice/activity'),
  { kind: 'member', username: 'alice', subpage: 'activity' });
assert.equal(site.capabilities.memberPages, true);
// Empty SPA first paint: username from URL still yields a subject.
const { document: emptyDoc } = parseHTML('<!DOCTYPE html><html><body></body></html>');
const emptyMember = Parse.parseDiscourseMember(emptyDoc, 'https://linux.do/u/bob_9');
assert.equal(emptyMember.member.username, 'bob_9');
assert.equal(emptyMember.member.profileUrl, 'https://linux.do/u/bob_9');
assert.equal(emptyMember.threads.length, 0);

// summary.json → counts/badges/hot topics (reply desc, views tiebreak)
const summaryJson = JSON.parse(readFileSync(join(dir, 'fixtures/linuxdo-user-summary-sample.json'), 'utf8'));
const summary = Parse.parseDiscourseUserSummary(summaryJson, 'https://linux.do/u/alice', 2);
assert.equal(summary.member.username, 'alice');
assert.equal(summary.member.topicCount, 42);
assert.equal(summary.member.postCount, 1234);
assert.equal(summary.member.likesReceived, 3456);
assert.deepEqual(summary.member.badges.map((b) => b.name), ['好话题', '好回复', '嵌套徽章']);
assert.equal(summary.member.daysVisited, 300);
assert.equal(summary.member.timeRead, 54000);
assert.equal(summary.member.topicsEntered, 900);
assert.equal(summary.member.postsRead, 8000);
assert.equal(summary.member.likesGiven, 120);
assert.equal(summary.member.gamificationScore, 484);
assert.equal(summary.member.trustLevel, 2);
assert.deepEqual(summary.member.tags[0], { name: '人工智能', count: 3 }, 'tags aggregated from summary topics');
assert.equal(Parse.discourseBadgeName({ title: '已归一' }), '已归一');
assert.equal(Parse.discourseBadgeName({ badge: { name: '嵌套' } }), '嵌套');
assert.equal(Parse.discourseBadgeName({}), '');
assert.deepEqual(summary.topics.map((t) => t.tid), ['2003', '2001']);
assert.equal(summary.topics[1].participants, 40);
assert.equal(summary.topics[0].participants, 3);
assert.equal(summary.topics[1].url, 'https://linux.do/t/alice-hot/2001');
// user.json shape
const userJson = Parse.parseDiscourseUserSummary(
  { user: { username: 'carol', name: 'Carol', trust_level: 2, created_at: '2023-01-02T00:00:00.000Z',
    badge_count: 7, avatar_template: '/user_avatar/linux.do/carol/{size}/3_2.png', bio_raw: 'hi <b>there</b>' } },
  'https://linux.do/u/carol',
);
assert.equal(userJson.member.trustLevel, 2);
assert.equal(userJson.member.joinedDate, '2023-01-02');
assert.equal(userJson.member.badgeCount, 7);
assert.equal(userJson.member.avatarUrl, 'https://linux.do/user_avatar/linux.do/carol/120/3_2.png');
assert.equal(userJson.member.bio, 'hi there');
assert.deepEqual(Parse.parseDiscourseUserSummary({}, 'https://linux.do/u/x').topics, []);

// Search page (/search?q=): routing, DOM parse, dedupe, keyword operators
assert.equal(Parse.detectAdapter('https://linux.do/search?q=AI'), 'linuxdo-search');
assert.equal(Parse.detectAdapter('https://linux.do/search'), 'linuxdo-search');
assert.equal(Parse.isLinuxdoSearchUrl('https://linux.do/search?q=x'), true);
assert.equal(Parse.isLinuxdoSearchUrl('https://evil-linux.do/search?q=x'), false);
assert.equal(Parse.isLinuxdoListUrl('https://linux.do/search?q=x'), false);
assert.deepEqual(Parse.linuxdoSearchKeywords('AI 网关 order:latest in:title @alice #人工智能 "本地 部署"'),
  ['本地 部署', 'AI', '网关', '人工智能']);
const searchAdapter = Parse.getForumAdapter('https://linux.do/search?q=AI%20%E7%BD%91%E5%85%B3');
assert.equal(searchAdapter.isSearch, true);
assert.equal(searchAdapter.isThread, false);
assert.deepEqual(searchAdapter.context('https://linux.do/search?q=AI%20%E7%BD%91%E5%85%B3'),
  { kind: 'search', query: 'AI 网关', keywords: ['AI', '网关'] });
const searchHtml = readFileSync(join(dir, 'fixtures/linuxdo-search-sample.html'), 'utf8');
const { document: searchDoc } = parseHTML(searchHtml);
const search = Parse.parsePage(searchDoc, 'https://linux.do/search?q=AI%20%E7%BD%91%E5%85%B3');
assert.equal(search.kind, 'linuxdo-search');
assert.equal(search.searchQuery, 'AI 网关');
assert.deepEqual(search.searchKeywords, ['AI', '网关']);
assert.equal(search.threads.length, 2, 'same-topic floor hits dedupe to one thread');
const s1 = search.threads[0];
assert.equal(s1.tid, '2001');
assert.equal(s1.title, '自建 AI 网关踩坑记录');
assert.equal(s1.author, 'alice');
assert.equal(s1.category, '开发调优');
assert.deepEqual(s1.tags, ['人工智能']);
assert.equal(s1.replies, 86);
assert.equal(s1.views, 3200);
assert.equal(s1.likes, 12);
assert.equal(s1.floor, 3);
assert.match(s1.excerpt, /统一转发多家模型/);
assert.ok(s1.element, 'row element kept for rail ticks');
const s2 = search.threads[1];
assert.equal(s2.tid, '2002');
assert.equal(s2.author, 'carol');
assert.equal(s2.category, 'AI');
assert.equal(s2.repliesKnown, false, 'counts absent in DOM are not invented');
assert.equal(s2.views, null);
const emptySearch = Parse.parseDiscourseSearch(parseHTML('<html><body></body></html>').document, 'https://linux.do/search?q=x');
assert.deepEqual(emptySearch.threads, []);
assert.equal(emptySearch.hasThreadRows, false);

console.log('test-forum-discourse: ok');
