/** chrome.i18n store locales: default zh_CN + __MSG_ for Partner Center. */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const zhPath = join(dir, '_locales', 'zh_CN', 'messages.json');
const enPath = join(dir, '_locales', 'en', 'messages.json');
assert.ok(existsSync(zhPath), 'zh_CN messages');
assert.ok(existsSync(enPath), 'en messages');
const zh = JSON.parse(readFileSync(zhPath, 'utf8'));
const en = JSON.parse(readFileSync(enPath, 'utf8'));

assert.equal(manifest.default_locale, 'zh_CN');
assert.match(manifest.name, /^__MSG_(\w+)__$/);
assert.match(manifest.description, /^__MSG_(\w+)__$/);
assert.match(manifest.short_name, /^__MSG_(\w+)__$/);
assert.match(manifest.action.default_title, /^__MSG_(\w+)__$/);

const nameKey = manifest.name.slice(6, -2);
const descKey = manifest.description.slice(6, -2);
assert.equal(zh[nameKey].message, '过目');
assert.ok(zh[descKey].message.includes('AI'));
assert.equal(en[nameKey].message, 'Lookon');
assert.ok(en[descKey].message.length > 10);
assert.ok([...zh[nameKey].message].length <= 45);
assert.ok([...zh[descKey].message].length <= 132);

const pkg = readFileSync(join(dir, '..', '..', 'scripts', 'package-lookon-store.mjs'), 'utf8');
assert.match(pkg, /default_locale/);
assert.match(pkg, /_locales/);
assert.match(pkg, /__MSG_/);

console.log('test-store-locales: ok');
