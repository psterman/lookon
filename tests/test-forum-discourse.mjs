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
assert.equal(site.defaultEnabled, false);
assert.equal(Sites.siteForHost('linux.do').id, 'linuxdo');
assert.equal(Sites.siteForHost('www.linux.do').id, 'linuxdo');
assert.equal(Sites.siteForHost('evil-linux.do'), null);
assert.equal(Sites.isSiteEnabled({}, 'linuxdo'), false);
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
assert.equal(Parse.detectAdapter('https://linux.do/u/alice'), null);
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

console.log('test-forum-discourse: ok');
