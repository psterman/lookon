import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const js = readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8');
let tab = { id: 1, url: 'https://www.4d4y.com/forum/' };
let fetchTab;
const cards = [];
const scope = {
  URL, document: { getElementById: () => ({ replaceChildren() { cards.length = 0; } }) },
  chrome: { tabs: { query: async () => [tab], sendMessage: id => fetchTab(id) } },
  forumVdirFilters: null, forumVdirList: null, v2exWorkbench: null,
  paintHipdaDataWall: () => cards.push('discuz'),
  paintV2exHeaderMetrics: () => cards.push('v2ex'),
  paintForumVdirPane(snap) { scope.forumVdirSnap = snap; manager.render(snap); },
};
const manager = vm.runInNewContext(js.slice(js.indexOf('const ForumContextManager ='), js.indexOf('function paintActiveForumSnapshot')) + '\nForumContextManager', scope);
const first = { tabId: 1, siteId: 'discuz', pageUrl: tab.url };
await manager.sync(first);
assert.deepEqual(cards, ['discuz']);
let finish;
fetchTab = () => new Promise(resolve => { finish = resolve; });
const pending = manager.sync();
await new Promise(resolve => setImmediate(resolve));
tab = { id: 2, url: 'https://www.v2ex.com/' };
await manager.sync({ tabId: 2, siteId: 'v2ex', pageUrl: tab.url });
finish({ ok: true, payload: first });
await pending;
await manager.sync(first);
assert.deepEqual(cards, ['v2ex']);
tab = { id: 3, url: 'https://example.org/' };
await manager.sync();
assert.deepEqual(cards, []);
