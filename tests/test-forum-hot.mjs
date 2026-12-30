import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const scope = {};
vm.runInNewContext(readFileSync(new URL('../src/forum-vdir/forum-sites.js', import.meta.url), 'utf8'), scope);
vm.runInNewContext(readFileSync(new URL('../src/forum-vdir/forum-hot.js', import.meta.url), 'utf8'), scope);
const H = scope.LookonForumHot, S = scope.LookonForumSites;
assert.equal(S.siteById('v2ex').capabilities.hotSource, 'public-api');
assert.equal(S.siteById('hipda').capabilities.hotSource, 'personal');
const rows = [
  { tid: '1', title: 'A', url: 'https://www.v2ex.com/t/1', replies: 50 },
  { tid: '2', title: 'B', url: 'https://www.v2ex.com/t/2', replies: 10, thanks: 9 },
  { tid: '2', title: 'dup', replies: 999 },
];
const pub = H.briefing(rows, { hotSource: 'public-api', prev: { 1: 40 } });
assert.equal(pub.shareable, true);
assert.equal(pub.items.length, 2);
assert.equal(pub.items[0].tid, '2'); // thanks-weighted heat wins
assert.equal(pub.newCount, 1);
assert.equal(pub.risingCount, 1);
assert.ok(H.shareText(pub, 'V2EX').includes('V2EX 热点简报'));
const personal = H.briefing(rows, { hotSource: 'personal', prev: null });
assert.equal(personal.scope, 'personal');
assert.equal(personal.shareable, false);
assert.equal(H.shareText(personal, '4D4Y'), '', 'personal briefing must never be shareable');
console.log('test-forum-hot: ok');
