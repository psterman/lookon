/** Forum virtual directory — HiPDA / Discuz list DOM parse. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/forum-vdir/forum-sites.js';
import '../src/forum-vdir/forum-vdir-parse.js';
import '../src/forum-vdir/forum-vdir-core.js';

const Parse = globalThis.LookonForumVdirParse;
const Core = globalThis.LookonForumVdirCore;
assert.ok(Parse);
assert.ok(Core);

assert.ok(Parse.isHipdaHost('www.4d4y.com'));
assert.ok(Parse.isHipdaHost('www.hipda.com'));
assert.ok(!Parse.isHipdaHost('example.com'));
assert.ok(Parse.isHipdaListUrl('https://www.4d4y.com/forumdisplay.php?fid=2'));
assert.ok(Parse.isHipdaSearchUrl('https://www.4d4y.com/forum/search.php?srchtxt=test'));
assert.ok(Parse.isHipdaSearchUrl('https://www.hipda.com/forum/search.php?searchid=1&orderby=lastpost'));
assert.ok(!Parse.isHipdaSearchUrl('https://www.4d4y.com/forumdisplay.php?fid=2'));
assert.ok(Parse.isHipdaThreadUrl('https://www.4d4y.com/viewthread.php?tid=1'));
assert.equal(Parse.detectAdapter('https://www.4d4y.com/forumdisplay.php?fid=2'), 'hipda-list');
assert.equal(Parse.detectAdapter('https://www.4d4y.com/forum/search.php?srchtxt=x'), 'hipda-search');
assert.equal(Parse.detectAdapter('https://www.4d4y.com/viewthread.php?tid=9'), 'hipda-thread');
assert.match(
  Parse.buildForumPageUrl('https://www.4d4y.com/forumdisplay.php?fid=2&page=1', 3),
  /[?&]page=3/,
);
assert.match(
  Parse.buildForumPageUrl(
    'https://www.4d4y.com/forum/search.php?srchtxt=test&searchsubmit=true&page=1',
    4,
  ),
  /[?&]page=4/,
);
assert.match(
  Parse.buildForumPageUrl('https://www.4d4y.com/forum-2-1.html', 4),
  /forum-2-4\.html/,
);
assert.match(
  Parse.buildThreadPageUrl('https://www.4d4y.com/viewthread.php?tid=9001&page=1', 3),
  /[?&]page=3/,
);
assert.match(
  Parse.buildThreadPageUrl('https://www.4d4y.com/thread-9001-1-1.html', 4),
  /thread-9001-4-1\.html/,
);
assert.equal(Parse.pageFromHref('forumdisplay.php?fid=2&page=7'), 7);
assert.equal(Parse.pageFromHref('forum-57-12.html'), 12);
assert.equal(Parse.pageFromHref('thread-9001-3-1.html'), 3);
assert.equal(Parse.tidFromUrl('https://www.4d4y.com/viewthread.php?tid=9001'), '9001');
assert.equal(Parse.parseIntLoose('下一页'), null);

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, '..');
const html = readFileSync(join(dir, 'fixtures/hipda-forum-list-sample.html'), 'utf8');
const linkedomPath = join(root, '.tools/node_modules/linkedom/worker.js');
assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');
const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
const { document } = parseHTML(html);
const page = Parse.parseThreadList(document, {
  pageUrl: 'https://www.4d4y.com/forumdisplay.php?fid=2',
});

assert.equal(page.hasThreadRows, true);
assert.equal(page.page, 1);
assert.equal(page.lastPage, 10);
assert.equal(page.threads.length, 5);

const digestRow = page.threads.find((t) => t.tid === '9002');
assert.ok(digestRow);
assert.equal(digestRow.isDigest, true);
assert.equal(digestRow.isNew, true);
assert.equal(digestRow.replies, 5);
assert.equal(digestRow.views, 88);
assert.ok(digestRow.timeUpdate);
assert.equal(digestRow.authorId, '54321');
assert.match(
  digestRow.avatarUrl,
  /^https:\/\/img02\.4d4y\.com\/forum\/uc_server\/data\/avatar\/000\/05\/43\/21_avatar_middle\.jpg$/,
);

const popular = page.threads.find((t) => t.tid === '9003');
assert.equal(popular.replies, 120);
assert.equal(popular.views, 6000);

const grave = page.threads.find((t) => t.tid === '9004');
assert.ok(grave.timeCreate);
assert.ok(grave.timeUpdate);

const missing = page.threads.find((t) => t.tid === '9005');
assert.equal(missing.timeUpdate, null);
assert.ok(page.missingTimeUpdate >= 1);
// Not all rows missing → grave still enabled at page level
assert.equal(page.graveEnabled, true);

const sticky = page.threads.find((t) => t.tid === '9001');
assert.equal(sticky.isSticky, true);
assert.equal(sticky.replies, null);

const now = Date.UTC(2026, 11, 28, 12, 0, 0);
const clsDigest = Core.classifyThread(digestRow, { nowMs: now, graveEnabled: page.graveEnabled });
assert.ok(clsDigest.isDigest);
assert.ok(clsDigest.isNeu);

const clsPop = Core.classifyThread(popular, { nowMs: now });
assert.ok(clsPop.isPopular);

const clsGrave = Core.classifyThread(grave, { nowMs: now });
assert.ok(clsGrave.isGrave);

// Thread / floor parse (Guomu dock on viewthread)
const threadHtml = readFileSync(join(dir, 'fixtures/hipda-thread-sample.html'), 'utf8');
const { document: threadDoc } = parseHTML(threadHtml);
const postsPage = Parse.parsePostList(threadDoc, {
  pageUrl: 'https://www.4d4y.com/viewthread.php?tid=9001',
});
assert.equal(postsPage.hasPosts, true);
assert.equal(postsPage.page, 1);
assert.equal(postsPage.lastPage, 5);
assert.equal(postsPage.tid, '9001');
assert.equal(postsPage.posts.length, 3);
assert.equal(postsPage.threads.length, 3);
const op = postsPage.posts.find((p) => p.tid === '10001');
assert.ok(op);
assert.equal(op.floor, 1);
assert.equal(op.isSticky, true);
assert.equal(op.kind, 'post');
assert.equal(op.author, '楼主甲');
assert.match(op.excerpt || op.title, /一楼正文/);
assert.ok(op.textLen > 10, 'full body length for tick width');
assert.equal(op.rateSummary, '+12');
assert.equal(op.authorPoints, '1280', 'post left column 积分');
assert.equal(op.authorPosts, '456', 'post left column 发帖数');
assert.equal(op.authorLevel, '中级会员', 'post left column 发帖数级别');
assert.equal(op.authorOnline, '36 小时', 'post left column 在线时间');
assert.equal(op.authorJoined, '2020-03-15', 'post left column 注册时间');
assert.equal(op.authorTodayActive, '12', 'post left column 今日活跃');
assert.equal(op.quoteCount, 2, 'quoted by floors 2 and 3');
assert.ok(Array.isArray(postsPage.hotComments));
assert.equal(postsPage.hotComments.length, 1);
assert.equal(postsPage.hotComments[0].likes, 2);
assert.match(postsPage.hotComments[0].text, /一楼正文/);
assert.ok(Array.isArray(op.hotComments));
assert.equal(op.hotComments.length, 1);
assert.match(String(postsPage.threadTitle || ''), /样例主题标题|NAS/);
const built = Parse.buildHotComments(postsPage.posts, 3);
const noHeading = parseHTML(threadHtml).document;
noHeading.querySelector('h1').remove();
noHeading.title = '原帖标题 - Discovery - 4D4Y';
assert.equal(Parse.parsePostList(noHeading).threadTitle, '原帖标题');
noHeading.title = '';
assert.equal(Parse.parsePostList(noHeading).threadTitle, '');
assert.equal(built.length, 1);
// Multipage quote aggregation: a later page quoting floor 1 bumps cross-page count.
const crossPagePosts = [
  { pid: '10001', quoteTargets: [], quoteCount: 0, floor: 1, excerpt: '一楼' },
  { pid: '10002', quoteTargets: ['10001'], quoteCount: 0, floor: 2, excerpt: '二楼' },
  { pid: '20001', quoteTargets: ['10001'], quoteCount: 0, floor: 12, excerpt: '跨页引用' },
];
Parse.applyQuoteCounts(crossPagePosts);
assert.equal(crossPagePosts[0].quoteCount, 2, 'cross-page quotes count toward floor 1');
assert.equal(crossPagePosts[1].quoteCount, 0);
assert.equal(crossPagePosts[2].quoteCount, 0);
const crossHot = Parse.buildHotComments(crossPagePosts, 3);
assert.equal(crossHot.length, 1);
assert.equal(crossHot[0].likes, 2);
assert.equal(Parse.parseRateSummary(op.element), '+12');
const p2 = postsPage.posts.find((p) => p.tid === '10002');
assert.equal(p2.floor, 2);
assert.equal(p2.author, '回帖乙');
assert.equal(p2.quoteCount, 0);
assert.ok((p2.quoteTargets || []).includes('10001'));
assert.ok(op.textLen > p2.textLen, 'longer floor → larger textLen');
assert.match(String(p2.url || ''), /#pid10002|viewthread.*pid=10002/i);
assert.ok(!/misc\.php|mod=report/i.test(String(p2.url || '')), 'floor url must not be 报告 link');
assert.match(String(op.url || ''), /#pid10001/);

const pageViaAdapter = Parse.parsePage(threadDoc, 'https://www.4d4y.com/thread-9001-1-1.html');
assert.equal(pageViaAdapter.kind, 'hipda-thread');
assert.equal(pageViaAdapter.threads.length, 3);
assert.equal(postsPage.lastPage, 5);
assert.ok(postsPage.pagerUrls['2'], 'thread pager href for page 2');
assert.match(postsPage.pagerUrls['2'], /thread-9001-2/);
// Empty highlight= from search must not poison multipage URLs
const withHighlight = Parse.buildThreadPageUrl(
  'https://www.4d4y.com/forum/viewthread.php?tid=2719537&highlight=',
  2,
);
assert.match(withHighlight, /[?&]page=2/);
assert.ok(!/[?&]highlight=(&|$)/.test(withHighlight), 'strip empty highlight=');
assert.match(
  Parse.buildThreadPageUrl(
    'https://www.4d4y.com/forum/viewthread.php?tid=2719537&highlight=',
    3,
    { pagerUrls: { '3': 'https://www.4d4y.com/forum/viewthread.php?tid=2719537&page=3' } },
  ),
  /[?&]page=3/,
);

// Search results — same rail as board list
const searchHtml = readFileSync(join(dir, 'fixtures/hipda-search-sample.html'), 'utf8');
const { document: searchDoc } = parseHTML(searchHtml);
const searchUrl =
  'https://www.4d4y.com/forum/search.php?searchid=99&orderby=lastpost&ascdesc=desc&searchsubmit=yes';
const searchPage = Parse.parsePage(searchDoc, searchUrl);
assert.equal(searchPage.kind, 'hipda-search');
assert.equal(searchPage.page, 1);
assert.equal(searchPage.lastPage, 3, 'prefer bottom pager with 1–3 over truncated top pager');
assert.equal(searchPage.threads.length, 3);
assert.ok(searchPage.threads.find((t) => t.tid === '8001'));
assert.ok(searchPage.threads.find((t) => t.tid === '8002'), 'tbody without id still parsed');
assert.ok(searchPage.threads.find((t) => t.tid === '8003'), 'rewrite thread-N link → tid');
assert.ok(searchPage.pagerUrls['2'], 'pager href for page 2');
assert.ok(searchPage.pagerUrls['3'], 'pager href for page 3');
assert.match(searchPage.pagerUrls['2'], /searchid=99/);
assert.match(searchPage.pagerUrls['2'], /[?&]page=2/);
assert.match(
  Parse.buildForumPageUrl(searchUrl, 3, { pagerUrls: searchPage.pagerUrls }),
  /[?&]page=3/,
);
assert.match(
  Parse.buildForumPageUrl(searchUrl, 2, { pagerUrls: searchPage.pagerUrls }),
  /searchsubmit=yes/,
);
// Without pager map, still inject searchsubmit
assert.match(Parse.buildForumPageUrl(searchUrl.replace('&searchsubmit=yes', ''), 2), /searchsubmit=yes/);

// Wiring: background + page scripts exist
const bg = readFileSync(join(root, 'background.js'), 'utf8');
assert.match(bg, /bootForumVdirBackground/);
assert.match(bg, /forum-vdir-background/);

const side = readFileSync(join(root, 'src/ui/sidepanel.js'), 'utf8');
assert.match(side, /forum-vdir:set-enabled/);
assert.match(side, /chkForumVdirEnabled/);

const htmlPanel = readFileSync(join(root, 'sidepanel.html'), 'utf8');
assert.match(htmlPanel, /chkForumVdirEnabled/);

const pageJs = readFileSync(join(root, 'src/forum-vdir/forum-vdir-page.js'), 'utf8');
assert.match(pageJs, /parsePostList/);
assert.match(pageJs, /getForumAdapter/);
assert.match(pageJs, /LookonForumSites/);
assert.match(pageJs, /searchlist/);
assert.match(pageJs, /flushReadingProgress/);
assert.match(pageJs, /markThreadFullyRead/);
assert.match(pageJs, /forum-vdir:mark-read/);
assert.match(pageJs, /refreshThreadQuoteCounts/);
assert.match(htmlPanel, /forumVdirMarkRead/);

// Space profile overview must not invent threads from unrelated tbody blocks.
const spaceHtml = `<html><body>
  <div id="uhd"><h2>TomYao</h2><div class="avt"><img src="/a.jpg"></div></div>
  <a href="/forum/search.php?srchuname=TomYao">搜索帖子</a>
  <table><tbody id="normalthread_1"><tr><th><a href="thread-1-1-1.html">noise</a></th></tr></tbody></table>
  <table><tbody id="normalthread_2"><tr><th><a href="thread-2-1-1.html">noise2</a></th></tr></tbody></table>
</body></html>`;
const { document: spaceDoc } = parseHTML(spaceHtml);
const spaceUrl = 'https://www.4d4y.com/home.php?mod=space&uid=42';
const spacePage = Parse.parsePage(spaceDoc, spaceUrl);
assert.equal(spacePage.kind, 'hipda-space');
assert.equal(spacePage.threads.length, 0, 'space profile overview has no thread list');
const spaceSubject = Parse.parseHipdaSubject(spaceDoc, spaceUrl);
assert.equal(spaceSubject.username, 'TomYao');
assert.match(spaceSubject.postsUrl, /srchuname=TomYao|搜索/);

console.log('test-forum-vdir-parse: ok');
