/** Store update pending + settings red-dot wiring. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizePending, pendingFromDetails, UPDATE_PENDING_KEY } from '../src/shared/update-core.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const bg = readFileSync(join(dir, 'background.js'), 'utf8');
const sp = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const html = readFileSync(join(dir, 'sidepanel.html'), 'utf8');
const i18n = readFileSync(join(dir, 'src/i18n/i18n.js'), 'utf8');
const pkg = readFileSync(join(dir, 'scripts', 'package-lookon-store.mjs'), 'utf8');

assert.equal(UPDATE_PENDING_KEY, 'lookon_update_pending');
assert.equal(normalizePending(null), null);
assert.equal(normalizePending({}), null);
assert.equal(normalizePending({ version: '  ' }), null);
assert.deepEqual(normalizePending({ version: '0.10.96', at: 12 }), { version: '0.10.96', at: 12 });
assert.equal(normalizePending({ version: '1.0.0', at: 'x' }).at, 0);

const fromDetails = pendingFromDetails({ version: '0.11.0' });
assert.equal(fromDetails.version, '0.11.0');
assert.ok(fromDetails.at > 0);
assert.equal(pendingFromDetails({}), null);

assert.match(bg, /onUpdateAvailable/);
assert.match(bg, /ext_update_status/);
assert.match(bg, /ext_update_apply/);
assert.match(bg, /chrome\.runtime\.reload/);
assert.match(bg, /updatePending:/);
assert.match(bg, /clearUpdatePending/);

assert.match(sp, /has-update/);
assert.match(sp, /applyExtUpdateNow/);
assert.match(sp, /ext_update_apply/);
assert.match(sp, /UPDATE_PENDING_KEY/);
assert.match(html, /icon-btn\.has-update::after/);
assert.match(i18n, /updateAvailable:/);
assert.match(i18n, /updateApplying:/);

assert.match(pkg, /--edge/);
assert.match(pkg, /lookon-edge-store/);
assert.match(pkg, /lookon-edge-\$/);
assert.match(pkg, /default_locale/);
assert.match(pkg, /_locales/);

console.log('test-update-core: ok');
