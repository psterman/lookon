import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const js = readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8');
const sitesJs = readFileSync(new URL('../src/forum-vdir/forum-sites.js', import.meta.url), 'utf8');
const snapJs = readFileSync(new URL('../src/forum-vdir/forum-snapshot.js', import.meta.url), 'utf8');
let tab = { id: 1, url: 'https://www.4d4y.com/forum/' };
let fetchTab;
const cards = [];
const scope = {
  URL, document: { getElementById: () => ({ replaceChildren() { cards.length = 0; } }) },
  chrome: { tabs: { query: async () => [tab], sendMessage: id => fetchTab(id) } },
  forumVdirFilters: null, forumVdirList: null, v2exWorkbench: null,
  forumVdirSnap: null, forumVdirFilterId: 'x', forumVdirSelTid: '9',
  forumVdirActiveSourceId: 's', forumVdirOptimisticLoading: new Set(['1']),
  forumVdirVisibleTids: new Set(['1']), forumVdirRowByTid: new Map([['1', {}]]),
  forumVdirPaintedTids: ['1'], forumVdirHoverTid: '1', forumVdirHoverTimer: 0,
  clearTimeout,
  paintWallMetrics: (snap, variant) => cards.push(variant === 'v2ex' ? 'v2ex' : 'discuz'),
  paintForumVdirPane(snap) { scope.forumVdirSnap = snap; manager.render(snap); },
};
scope.globalThis = scope;
vm.runInNewContext(sitesJs, scope);
vm.runInNewContext(snapJs, scope);
const manager = vm.runInNewContext(js.slice(js.indexOf('const ForumContextManager ='), js.indexOf('function paintActiveForumSnapshot')) + '\nForumContextManager', scope);
const first = { tabId: 1, siteId: 'discuz', pageUrl: tab.url, threads: [], hipdaIdentity: { uid: '1', username: 'ale' } };
await manager.sync(first);
assert.deepEqual(cards, ['discuz']);
let finish;
fetchTab = () => new Promise(resolve => { finish = resolve; });
const pending = manager.sync();
await new Promise(resolve => setImmediate(resolve));
tab = { id: 2, url: 'https://www.v2ex.com/' };
await manager.sync({ tabId: 2, siteId: 'v2ex', pageUrl: tab.url, threads: [], v2exReference: { status: [] } });
finish({ ok: true, payload: first });
await pending;
await manager.sync(first);
assert.deepEqual(cards, ['v2ex']);
tab = { id: 3, url: 'https://example.org/' };
await manager.sync();
assert.deepEqual(cards, []);
assert.equal(manager.state.status, 'empty');
assert.equal(manager.state.siteId, '');
// Unknown site renders an empty wall, never another forum.
manager.render({ siteId: 'linuxdo', pageUrl: 'https://linux.do/' });
assert.deepEqual(cards, []);
// Async tokens expire on context change.
tab = { id: 4, url: 'https://www.v2ex.com/t/1' };
await manager.sync({ tabId: 4, siteId: 'v2ex', pageUrl: tab.url, mode: 'thread', threads: [] });
assert.equal(manager.state.status, 'ready');
assert.equal(manager.state.pageKind, 'thread');
const tok = manager.token();
assert.equal(manager.accepts(tok), true);
tab = { id: 5, url: 'https://www.4d4y.com/forum/' };
await manager.sync({ tabId: 5, siteId: 'hipda', pageUrl: tab.url, threads: [] });
assert.equal(manager.accepts(tok), false);
assert.equal(scope.forumVdirSelTid, '');
assert.match(js, /socialActions/, 'V2EX rows must gate Discuz social buttons');
assert.match(js, /我的主题/, 'self member view uses 我的主题 copy');
assert.doesNotMatch(js, /打开他的帖子搜索/, 'HiPDA member view no longer dumps bare post-search links');
assert.match(js, /wallMode === 'subject'|mode === 'subject'|dataset\.wallMode/, 'member view paints subject wall');
assert.doesNotMatch(js, /我 · \$\{norm\.identity/, 'subject wall no longer shows logged-in me chip');
assert.match(js, /hipda-data-name/, 'username sits under avatar');
assert.match(js, /v2ex-data-face|v2ex-data-name/, 'V2EX member username sits under avatar');
assert.match(js, /id: 'topics'/, 'V2EX member filters use topics/replies chips');
assert.match(js, /隐士/, 'stealth online paints 隐士');
assert.match(js, /navigateForumVdirSearch\(\{ srchuname/, '他的帖子 stays in-tab via author search');
console.log('test-forum-context: ok');
