import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const scope = {};
vm.runInNewContext(readFileSync(new URL('../src/sync/version-check.js', import.meta.url), 'utf8'), scope);
const V = scope.LookonVersionCheck;
assert.equal(V.cmpVersion('0.11.64', '0.11.63'), 1);
assert.equal(V.cmpVersion('0.11.63', '0.11.63'), 0);
assert.ok(V.feedbackUrl({ version: '0.11.63', siteId: 'v2ex' }).includes('issues/new'));
// Error report is opt-in: disabled sends nothing; enabled sends only
// version/type/siteId.
let calls = [];
const fakeFetch = async (url, opts) => { calls.push([url, opts]); return { ok: true }; };
assert.equal((await V.reportError({ version: '0.11.63', type: 'TypeError', siteId: 'v2ex' }, false, fakeFetch)).sent, false);
assert.equal(calls.length, 0);
assert.equal((await V.reportError({ version: '0.11.63', type: 'TypeError', siteId: 'v2ex' }, true, fakeFetch)).sent, true);
assert.equal(calls.length, 1);
assert.deepEqual(JSON.parse(calls[0][1].body), { version: '0.11.63', type: 'TypeError', siteId: 'v2ex' });
assert.equal(typeof V.mountUpdateBar, 'function');
const html = readFileSync(new URL('../sidepanel.html', import.meta.url), 'utf8');
assert.ok(html.includes('src/sync/version-check.js'), 'sidepanel loads version-check.js');
assert.equal((html.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) || []).length, 0, 'sidepanel must not use inline scripts (CSP)');
console.log('test-version-check: ok');
