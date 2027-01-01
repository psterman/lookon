import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const sitesSource = await readFile(join(root, 'src/forum-vdir/forum-sites.js'), 'utf8');
const source = await readFile(join(root, 'src/forum-vdir/forum-vdir-parse.js'), 'utf8');
globalThis.window = globalThis;
globalThis.document = undefined;
eval(sitesSource);
eval(source);
const P = globalThis.LookonForumVdirParse;

assert.equal(P.isV2exHost('www.v2ex.com'), true);
assert.equal(P.isV2exListUrl('https://www.v2ex.com/?tab=hot'), true);
assert.equal(P.isV2exThreadUrl('https://www.v2ex.com/t/123#reply4'), true);
assert.equal(P.isV2exPlanesUrl('https://www.v2ex.com/planes'), true);
assert.equal(P.isV2exMemberUrl('https://www.v2ex.com/member/tester'), true);
assert.equal(P.isV2exThreadUrl('https://www.v2ex.com/go/programmer'), false);

const doc = { querySelectorAll(selector) {
  if (selector.includes('/t/')) return [
    { href: 'https://www.v2ex.com/t/123', textContent: '主题一', closest: () => null, parentElement: null },
    { href: 'https://www.v2ex.com/t/456', textContent: '主题二', closest: () => null, parentElement: null },
  ];
  return [];
} };
const list = P.parseV2exList(doc, 'https://www.v2ex.com/?tab=hot');
assert.equal(list.threads.length, 2);
assert.equal(list.threads[0].tid, '123');
assert.equal(list.threads[0].url, 'https://www.v2ex.com/t/123');
assert.equal(list.threads[0].floor, null);
const nodes = P.parseV2exNodes({ querySelectorAll: () => [
  { pathname: '/go/programmer', href: 'https://www.v2ex.com/go/programmer', textContent: '程序员' },
  { pathname: '/go/programmer', href: 'https://www.v2ex.com/go/programmer', textContent: '程序员' },
] }, 'https://www.v2ex.com/planes');
assert.equal(nodes.nodes.length, 1);
assert.equal(nodes.nodes[0].name, 'programmer');
const v2Adapter = P.getForumAdapter('https://www.v2ex.com/go/create?p=2');
assert.equal(v2Adapter.siteId, 'v2ex');
assert.equal(v2Adapter.isList, true);
assert.match(v2Adapter.buildPageUrl('https://www.v2ex.com/go/create?p=2', 3), /[?&]p=3/);
const hipdaAdapter = P.getForumAdapter('https://www.4d4y.com/forum.php?mod=forumdisplay&fid=1');
assert.equal(hipdaAdapter.siteId, 'hipda');
console.log('v2ex parser tests passed');

const { parseHTML } = await import(pathToFileURL(join(root, '.tools/node_modules/linkedom/worker.js')).href);
const home = parseHTML(`<div id="Rightbar">
  <div id="TopicsHot" class="box"><div class="cell">Today Top 10</div><a href="/t/999">Hot topic</a></div>
  <div class="box"><div>最近新增节点</div><a href="/go/new">New node</a></div>
  <div class="box"><div><a class="item_node" href="/go/popular">Popular node</a></div><a href="/index.xml">RSS</a></div>
  <div class="box"><div>Community Stats</div><table><tr><td>Replies</td><td>0</td></tr></table></div>
</div><div id="Main"><div id="Tabs"><a class="tab_current" href="/?tab=tech">Tech</a></div>
  <div class="cell item"><span class="item_title"><a href="/t/123">Current topic</a></span></div>
</div><div id="Bottom">0 Online Highest 42</div>`).document;
const reference = P.parseV2exReference(home, 'https://www.v2ex.com/?tab=tech');
assert.equal(reference.tab, 'Tech');
assert.deepEqual(reference.recentNodes.map((node) => node.title), ['New node']);
assert.deepEqual(reference.hotNodes.map((node) => node.title), ['Popular node']);
assert.deepEqual(reference.hotTopics.map((topic) => topic.title), ['Hot topic']);
assert.deepEqual(Array.from(reference.stats, (row) => row.join(':')), ['Replies:0', '在线人数:0', '最高记录:42']);
assert.deepEqual(Array.from(P.parseV2exList(home, 'https://www.v2ex.com/?tab=tech').threads, (row) => row.tid), ['123']);
const nodePage = parseHTML(`<div id="Rightbar">
  <div class="box"><a href="/my/nodes">1 节点收藏</a><div class="cell">0 未读提醒</div></div>
  <div id="nodes-sidebar"><node-sidebar nodeName="python" nodeTitle="Python"></node-sidebar></div>
  <div class="inner"><strong>Parent Node</strong><node-sidebar nodeName="geek" nodeTitle="Geek"></node-sidebar></div>
  <div class="cell-top"><span>Related Nodes</span></div>
  <div class="nodes-sidebar-container"><node-sidebar nodeName="openai" nodeTitle="OpenAI"></node-sidebar></div>
</div>`).document;
const nodeReference = P.parseV2exReference(nodePage, 'https://www.v2ex.com/go/create?p=2');
assert.deepEqual(nodeReference.favoriteNodes.map((node) => node.title), ['Python']);
assert.deepEqual(nodeReference.parentNodes.map((node) => node.url), ['https://www.v2ex.com/go/geek']);
assert.deepEqual(nodeReference.relatedNodes.map((node) => node.title), ['OpenAI']);
assert.ok(nodeReference.status.includes('0 未读提醒'));
const nodeHeader = parseHTML(`<div id="Main"><div class="page-content-header">
  <div class="node-breadcrumb"><a href="/">V2EX</a><span>›</span> 分享创造</div>
  <span class="topic-count"><strong>41,238</strong></span>
  <div class="intro">节点介绍</div>
  <span class="node-feed"><a href="/feed/create.json"><img alt="JSON Feed"></a></span>
</div></div>`).document;
const nodeFacts = P.parseV2exReference(nodeHeader, 'https://www.v2ex.com/go/create?p=2');
assert.equal(nodeFacts.nodeTitle, '分享创造');
assert.equal(nodeFacts.nodeTopics, '41,238');
assert.equal(nodeFacts.rss[0].title, 'JSON Feed');
for (const identity of [
  'V2EX member #636628, joined on 2023-06-30',
  'V2EX 第 636628 号会员，加入于 2023-06-30',
]) {
  const profilePage = parseHTML(`<div id="Main"><div class="box"><h1>alice</h1><span>${identity}</span><div>今日活跃度排名 7876</div>
    <a href="/follow/636628?once=9">加入特别关注</a>
    <a href="/block/636628?t=1">Block</a>
  </div>
    <div class="cell item"><span class="item_title"><a class="topic-link" href="/t/101">主题甲</a></span></div>
    <div class="cell item"><span class="item_title"><a class="topic-link" href="/t/101">主题甲</a></span></div>
    <div class="cell item"><span class="item_title"><a class="topic-link" href="/t/102">主题乙</a></span></div>
  </div>`).document;
  const { member, threads } = P.parseV2exMember(profilePage, 'https://www.v2ex.com/member/alice/replies');
  assert.equal(member.memberNumber, '636628');
  assert.equal(member.joinedDate, '2023-06-30');
  assert.equal(member.activityRank, '7876');
  assert.equal(member.profileUrl, 'https://www.v2ex.com/member/alice');
  assert.match(member.followUrl, /\/follow\/636628/);
  assert.match(member.blockUrl, /\/block\/636628/);
  assert.deepEqual(threads.map((t) => t.tid), ['101', '102'], 'member topics dedupe by tid');
}
const realistic = parseHTML(`<html><body><h1>示例主题</h1>
  <div class="cell"><div class="topic_content">正文内容，包含真实主题正文。https://www.bilibili.com/video/BV1xx411c7mD</div></div>
  <div class="cell" id="r_18439646"><a class="dark" href="/member/alice">alice</a><a href="#reply1" class="no">1</a><div class="reply_content">普通回复</div></div>
  <script type="application/ld+json">{"headline":"示例主题","comment":[{"text":"热评内容","interactionStatistic":{"userInteractionCount":12}}]}</script>
  </body></html>`).document;
const thread = P.parseV2exPosts(realistic, 'https://www.v2ex.com/t/123');
assert.equal(thread.threadTitle, '示例主题');
assert.match(thread.posts[0].excerpt, /正文内容/);
assert.equal(thread.posts[0].isOp, true, 'OP marked isOp');
assert.equal(thread.posts[0].floor, 0, 'OP is not reply floor 1');
assert.equal(thread.posts[0].pid, 'op');
assert.ok(thread.hotComments.some((x) => /热评内容/.test(x.text)));
assert.equal(thread.posts[1]?.author || thread.posts[1]?.authorName, 'alice');
assert.equal(thread.posts[1].floor, 1, 'first reply is floor 1');
assert.equal(thread.posts[1].pid, '18439646', 'native reply id from r_*');
assert.match(thread.posts[1].url, /#reply1$/);
assert.ok(
  (thread.posts[0].videoUrls || []).some((u) => /bilibili\.com\/video\/BV1xx411c7mD/i.test(u)),
  'V2EX OP videoUrls from body text',
);

// V2EX turns youtu.be into iframe.embedded_video — must still surface for sidepanel play.
const ytEmbed = parseHTML(`<html><body><h1>码率</h1>
  <div class="cell"><div class="topic_content">比如极客湾的视频<br>
    <a href="http://b23.tv/HbGggzY">http://b23.tv/HbGggzY</a><br>
    <div class="embedded_video_wrapper">
      <iframe src="https://www.youtube.com/embed/QN3SAxTSt94" class="embedded_video"></iframe>
    </div>
    选择 4K
  </div></div>
</body></html>`).document;
const ytThread = P.parseV2exPosts(ytEmbed, 'https://www.v2ex.com/t/836650');
assert.ok(
  (ytThread.posts[0].videoUrls || []).some((u) => /b23\.tv\/HbGggzY/i.test(u)),
  'V2EX keeps b23 short link',
);
assert.ok(
  (ytThread.posts[0].videoUrls || []).some((u) => /youtube\.com\/embed\/QN3SAxTSt94/i.test(u)),
  'V2EX iframe.embedded_video YouTube src is collected',
);
assert.equal(
  (ytThread.posts[0].videoUrls || []).filter((u) => /b23\.tv\/HbGggzY/i.test(u)).length,
  1,
  'http/https b23 variants dedupe to one',
);

// After Lookon page cards inject, MutationObserver re-parses — must not pollute
// excerpt with error status text, and must not invent a second B站 from our footer.
const polluted = parseHTML(`<html><body><h1>码率</h1>
  <div class="cell"><div class="topic_content">比如极客湾的视频<br>
    <a href="http://b23.tv/HbGggzY">http://b23.tv/HbGggzY</a><br>
    <div class="lookon-forum-video lookon-forum-video--bilibili" data-url="https://b23.tv/HbGggzY">
      <span class="lookon-forum-video-badge">B站</span>
      <p class="lookon-forum-video-hint">B站短链已失效（过期或被删除），请改用完整 BV/av 链接</p>
      <a class="lookon-forum-video-link" href="https://b23.tv/HbGggzY">在B站打开</a>
    </div>
    <div class="embedded_video_wrapper">
      <iframe src="https://www.youtube.com/embed/QN3SAxTSt94" class="embedded_video"></iframe>
    </div>
    <div class="lookon-forum-video lookon-forum-video--youtube" data-url="https://www.youtube.com/watch?v=QN3SAxTSt94">
      <span class="lookon-forum-video-badge">YouTube</span>
      <iframe class="lookon-forum-video-frame" src="https://www.youtube.com/embed/QN3SAxTSt94"></iframe>
      <a class="lookon-forum-video-link" href="https://www.youtube.com/watch?v=QN3SAxTSt94">在 YouTube 打开</a>
    </div>
    选择 4K
  </div></div>
  <script type="application/ld+json">${JSON.stringify({
    headline: '码率',
    text: '比如极客湾的视频\nhttp://b23.tv/HbGggzY\nhttps://youtu.be/QN3SAxTSt94\n选择 4K',
  })}</script>
</body></html>`).document;
const pollutedThread = P.parseV2exPosts(polluted, 'https://www.v2ex.com/t/836650');
assert.ok(
  !/短链已失效|在B站打开|在 YouTube 打开/.test(pollutedThread.posts[0].excerpt || ''),
  'Lookon injected card text excluded from V2EX excerpt',
);
assert.equal(
  (pollutedThread.posts[0].videoUrls || []).filter((u) => /b23\.tv\/HbGggzY/i.test(u)).length,
  1,
  'Lookon B站 footer does not create a second b23 videoUrl',
);
assert.ok(
  (pollutedThread.posts[0].videoUrls || []).some(
    (u) => /youtube\.com\/(?:embed|watch)|youtu\.be\/QN3SAxTSt94/i.test(u),
  ),
  'YouTube still collected after Lookon inject + JSON-LD fallback',
);

// New skin: .markdown_body + #r_ cells; Rightbar member boxes must not become replies.
const newSkin = parseHTML(`<html><body>
  <div id="Rightbar"><div class="box"><div class="cell"><a href="/member/sidebar">sidebar</a>噪声</div></div></div>
  <div id="Main">
    <h1>新皮肤主题</h1>
    <a href="/go/python">Python</a>
    <div class="cell"><div class="markdown_body">楼主正文啊啊啊</div></div>
    <div class="cell" id="r_1001"><a href="/member/bob">bob</a><a href="#reply1">1</a><div class="markdown_body">评论一内容</div></div>
    <div class="cell" id="r_1002"><a href="/member/carol">carol</a><a href="#reply2">2</a><div class="markdown_body">评论二内容</div></div>
    <div class="cell"><a href="/t/999?p=1">1</a><a href="/t/999?p=3">3</a><span class="page_current">2</span></div>
  </div>
</body></html>`).document;
const newSkinThread = P.parseV2exPosts(newSkin, 'https://www.v2ex.com/t/999?p=2');
assert.equal(newSkinThread.posts.length, 3, 'new-skin OP + 2 replies');
assert.equal(newSkinThread.posts[0].floor, 0);
assert.equal(newSkinThread.posts[1].author || newSkinThread.posts[1].authorName, 'bob');
assert.equal(newSkinThread.posts[1].floor, 1);
assert.equal(newSkinThread.posts[1].pid, '1001');
assert.equal(newSkinThread.posts[2].author || newSkinThread.posts[2].authorName, 'carol');
assert.equal(newSkinThread.posts[2].floor, 2);
assert.equal(newSkinThread.posts[2].pid, '1002');
assert.ok(!newSkinThread.posts.some((p) => /sidebar|噪声/.test(p.excerpt || '')), 'Rightbar cells excluded');
assert.equal(newSkinThread.page, 2, 'topic pager page');
assert.ok(newSkinThread.lastPage >= 3, 'topic pager lastPage from links');

const normalized = P.normalizeV2exPreview(
  { id: 55, title: 'API 主题', content_rendered: '<p>主题正文<br>第二行</p><p>https://youtu.be/dQw4w9WgXcQ</p>' },
  [{ id: 8, content_rendered: '<p>感谢回复</p>', thanks: 9, member: { username: 'alice' } }],
);
assert.equal(normalized.profile.contentModel, 'topic-replies');
assert.match(normalized.excerpt, /主题正文/);
assert.equal(normalized.topicId, '55');
assert.equal(normalized.hotComments[0].author, 'alice');
assert.equal(normalized.hotComments[0].floor, 1, 'API replies start at floor 1');
assert.equal(normalized.hotComments[0].pid, '8');
assert.ok(
  (normalized.videoUrls || []).some((u) => /youtu\.be\/dQw4w9WgXcQ/i.test(u)),
  'API preview extracts videoUrls',
);

const parseSrc = source;
assert.ok(parseSrc.includes("pathOf(a) === '/signout'"), 'signout matched by pathname (absolute URLs)');
assert.ok(parseSrc.includes('accountText'), 'status scanned from whole account box');
