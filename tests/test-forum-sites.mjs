import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const load = (rel) => {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  new Function('globalThis', src)(globalThis);
};
load('../src/forum-vdir/forum-sites.js');
load('../src/forum-vdir/forum-vdir-parse.js');
const Sites = globalThis.LookonForumSites;
const Parse = globalThis.LookonForumVdirParse;

// Registry shape: unique ids / origins, every site reachable by host.
assert.deepEqual(Sites.SITES.map((s) => s.id), ['hipda', 'v2ex', 'xiaohongshu', 'linuxdo']);
assert.equal(new Set(Sites.allOrigins()).size, Sites.allOrigins().length);
for (const site of Sites.SITES) {
  assert.ok(site.origins.length, site.id);
  assert.ok(site.capabilities, site.id);
}
assert.equal(Sites.siteForHost('www.4d4y.com').id, 'hipda');
assert.equal(Sites.siteForHost('hipda.com').id, 'hipda');
assert.equal(Sites.siteForHost('www.v2ex.com').id, 'v2ex');
assert.equal(Sites.siteForHost('linux.do').id, 'linuxdo');
assert.equal(Sites.siteForHost('www.xiaohongshu.com').id, 'xiaohongshu');
assert.equal(Sites.siteForHost('xiaohongshu.com.evil.example'), null);
assert.equal(Sites.siteForHost('evil-v2ex.com'), null);
assert.equal(Sites.siteForHost('v2ex.com.evil.example'), null);
assert.equal(Sites.siteForUrl('https://www.v2ex.com/t/123').id, 'v2ex');
assert.equal(Sites.siteForUrl('https://linux.do/t/slug/9').id, 'linuxdo');
assert.equal(Sites.siteForUrl('not a url'), null);

// Legacy id alias.
assert.equal(Sites.normalizeSiteId('discuz'), 'hipda');
assert.equal(Sites.normalizeSiteId('nope'), '');

// Topic keys are site-qualified and legacy keys canonicalize.
assert.equal(Sites.topicKey('hipda', '123'), 'hipda:123');
assert.notEqual(Sites.topicKey('hipda', '123'), Sites.topicKey('v2ex', '123'));
assert.equal(Sites.canonicalTopicKey('123'), 'hipda:123'); // bare = pre-V2EX HiPDA
assert.equal(Sites.canonicalTopicKey('4d4y.com:123'), 'hipda:123');
assert.equal(Sites.canonicalTopicKey('www.hipda.com:123'), 'hipda:123');
assert.equal(Sites.canonicalTopicKey('www.v2ex.com:123'), 'v2ex:123');
assert.equal(Sites.canonicalTopicKey('discuz:123'), 'hipda:123');
assert.equal(Sites.canonicalTopicKey('example.org:123'), '');
assert.deepEqual(Sites.parseTopicKey('v2ex:456'), { siteId: 'v2ex', topicId: '456' });

// Enablement: master switch wins, per-site can only opt out.
assert.equal(Sites.isSiteEnabled({}, 'v2ex'), true);
assert.equal(Sites.isSiteEnabled({ [Sites.ENABLED_KEY]: false }, 'v2ex'), false);
assert.equal(Sites.isSiteEnabled({ [Sites.ENABLED_KEY]: false }, 'hipda'), false);
assert.equal(
  Sites.isSiteEnabled({ [Sites.SITE_ENABLED_KEY]: { v2ex: false } }, 'v2ex'),
  false,
);
assert.equal(
  Sites.isSiteEnabled({ [Sites.SITE_ENABLED_KEY]: { v2ex: false } }, 'hipda'),
  true,
);
assert.equal(Sites.isSiteEnabled({}, 'linuxdo'), true);
assert.equal(
  Sites.isSiteEnabled({ [Sites.SITE_ENABLED_KEY]: { linuxdo: true } }, 'linuxdo'),
  true,
);
assert.equal(Sites.isSiteEnabled({}, 'nga'), false);

// Adapter contract is uniform across sites.
const v2 = Parse.getForumAdapter('https://www.v2ex.com/t/123');
assert.equal(v2.siteId, 'v2ex');
assert.equal(v2.topicIdFromUrl('https://www.v2ex.com/t/123#reply4'), '123');
assert.equal(Parse.tidFromUrl('https://www.v2ex.com/t/123'), '123');
const hipda = Parse.getForumAdapter('https://www.4d4y.com/forum.php?mod=viewthread&tid=99');
assert.equal(hipda.siteId, 'hipda');
assert.equal(hipda.engine, 'discuz');
assert.equal(hipda.topicIdFromUrl('https://www.4d4y.com/thread-99-1-1.html'), '99');
const hipdaList = Parse.getForumAdapter('https://www.4d4y.com/forum-2-1.html');
assert.match(hipdaList.buildPageUrl('https://www.4d4y.com/forum-2-1.html', 3), /forum-2-3\.html/);
const linuxdo = Parse.getForumAdapter('https://linux.do/t/slug/99');
assert.equal(linuxdo.siteId, 'linuxdo');
assert.equal(linuxdo.engine, 'discourse');
assert.equal(linuxdo.topicIdFromUrl('https://linux.do/t/slug/99/4'), '99');
assert.equal(Parse.getForumAdapter('https://example.org/t/123'), null);

// Manifest must not statically inject a forum (switch-off must mean off);
// host_permissions still cover every registered origin.
const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
assert.equal(manifest.content_scripts, undefined);
for (const origin of Sites.allOrigins()) {
  // New sites may ride optional_host_permissions wildcard (runtime request)
  // to avoid update-disable; existing sites stay in host_permissions.
  const covered = manifest.host_permissions.includes(origin) ||
    (manifest.optional_host_permissions || []).includes('https://*/*');
  assert.ok(covered, `host_permissions missing ${origin}`);
}

// Adapter sealing: page code consumes siteExtras/context/listUrl/threadTitle
// and capability gates; it must not branch on site names.
for (const a of [v2, hipda, linuxdo]) {
  for (const m of ['siteExtras', 'context', 'listUrl', 'threadTitle', 'buildPageUrl', 'parse', 'topicIdFromUrl']) {
    assert.equal(typeof a[m], 'function', `${a.siteId} adapter missing ${m}`);
  }
}
assert.equal(typeof linuxdo.previewJsonUrl, 'function');
assert.deepEqual(v2.context('https://www.v2ex.com/planes'), { kind: 'planes' });
assert.deepEqual(v2.context('https://www.v2ex.com/member/ale'), { kind: 'member', username: 'ale', subpage: 'topics' });
assert.equal(v2.context('https://www.v2ex.com/go/tech', { nodeTitle: '技术' }).nodeTitle, '技术');
assert.equal(v2.listUrl('https://www.v2ex.com/t/1', { nodeName: 'tech' }), 'https://www.v2ex.com/go/tech');
assert.equal(hipda.context().kind, 'topic');
const pageSrc = readFileSync(new URL('../src/forum-vdir/forum-vdir-page.js', import.meta.url), 'utf8');
assert.ok(!/siteId === '(v2ex|hipda)'|isV2exHost|isHipdaHost/.test(pageSrc), 'page still branches on site names');

console.log('test-forum-sites: ok');
