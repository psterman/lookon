/** Cross-site routing: Discourse / V2EX / Discuz adapters stay isolated. */
import assert from 'node:assert/strict';
import '../src/forum-vdir/forum-sites.js';
import '../src/forum-vdir/forum-vdir-parse.js';

const Sites = globalThis.LookonForumSites;
const Parse = globalThis.LookonForumVdirParse;

assert.equal(Parse.detectAdapter('https://linux.do/t/x/9'), 'linuxdo-thread');
assert.equal(Parse.detectAdapter('https://www.v2ex.com/t/9'), 'v2ex-thread');
assert.equal(Parse.detectAdapter('https://www.4d4y.com/viewthread.php?tid=9'), 'hipda-thread');

assert.equal(Parse.getForumAdapter('https://linux.do/t/x/9').siteId, 'linuxdo');
assert.equal(Parse.getForumAdapter('https://www.v2ex.com/t/9').siteId, 'v2ex');
assert.equal(Parse.getForumAdapter('https://www.4d4y.com/viewthread.php?tid=9').siteId, 'hipda');

// Host suffix matching must not leak across brands.
assert.equal(Sites.siteForHost('notlinux.do'), null);
assert.equal(Sites.siteForHost('linux.do.evil.example'), null);
assert.equal(Parse.getForumAdapter('https://example.org/t/slug/9'), null);

// Opt-in site stays off until explicitly enabled.
assert.equal(Sites.isSiteEnabled({}, 'linuxdo'), false);
assert.equal(Sites.isSiteEnabled({}, 'v2ex'), true);
assert.equal(Sites.isSiteEnabled({}, 'hipda'), true);

console.log('test-forum-routing: ok');
