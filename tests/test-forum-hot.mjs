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
const first = H.briefing(rows, { hotSource: 'public-api', prev: null });
assert.equal(first.firstRun, true);
assert.equal(first.items.length, 0, 'first run builds baseline only, no old-post ranking');
assert.equal(Object.keys(first.baseline).length, 2);
const pub = H.briefing(rows, { hotSource: 'public-api', prev: { 1: 40, 2: 5 } });
assert.equal(pub.shareable, true);
assert.equal(pub.items.length, 2);
assert.equal(pub.items[0].tid, '1'); // reply velocity beats cumulative heat
assert.equal(pub.newCount, 0);
assert.equal(pub.risingCount, 2);
assert.ok(H.shareText(pub, 'V2EX').includes('V2EX 热点简报'));
const personal = H.briefing(rows, { hotSource: 'personal', prev: null });
assert.equal(personal.scope, 'personal');
assert.equal(personal.shareable, false);
assert.equal(H.shareText(personal, '4D4Y'), '', 'personal briefing must never be shareable');
const withNew = H.briefing([...rows, { tid: '3', title: 'C', replies: 7 }], { hotSource: 'public-api', prev: { 1: 50, 2: 10 } });
assert.equal(withNew.items.length, 1, 'new post intraday shows via its replies');
assert.equal(withNew.items[0].tid, '3');
assert.equal(withNew.newCount, 1);
console.log('test-forum-hot: ok');

import fs from 'node:fs';
const sp = fs.readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8');
const paint = sp.slice(sp.indexOf('async function paintHotBrief'), sp.indexOf('paintHotBrief(isThreadMode, rows).catch'));
assert.ok(paint.includes('dayChanged'), 'baseline rotates daily, not per repaint');
assert.ok(!paint.includes('hotBriefLastWrite[siteId] || 0) >'), 'no 10-min baseline rotation zeroing delta');
assert.ok(paint.indexOf('HOT_BRIEF_KEY') < paint.indexOf('if (!brief.items.length)'), 'baseline write precedes empty return');
assert.ok(paint.includes("pageKind === 'search'"), 'search results hide board hot brief');
assert.match(sp, /此处没有阅读记录/, 'empty read copy uses 此处');
assert.match(sp, /ensureForumVdirReadOverlay/, 'member/search lists overlay local read state');
const digitOnly = H.briefing(
  [{ tid: '9', title: '1', replies: 99 }, { tid: '8', title: '正常标题', replies: 3 }],
  { hotSource: 'personal', prev: {} },
);
assert.ok(!digitOnly.items.some((i) => i.title === '1'), 'digit-only titles excluded from briefing');
