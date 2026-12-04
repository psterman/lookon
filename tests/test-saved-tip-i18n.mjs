/** Catalog tip ask / speaker labels must come from LookonSavedStrings. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const i18nSrc = readFileSync(join(root, 'src/saved/saved-i18n.js'), 'utf8');
const page = readFileSync(join(root, 'src/saved/saved-page.js'), 'utf8');

const sandbox = { globalThis: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(i18nSrc, sandbox);
const packs = sandbox.LookonSavedStrings;
assert.ok(packs && packs.en && packs.zh, 'LookonSavedStrings loaded');

const need = [
  'askQuote',
  'askQuotePh',
  'askQuoteSend',
  'askQuoteNeedPanel',
  'askQuoteSent',
  'askQuoteDraft',
  'reviewQuote',
  'noAnswer',
  'youSaid',
  'aiSaid',
  'quoteQ',
  'quoteA',
];
for (const lang of Object.keys(packs)) {
  for (const key of need) {
    assert.equal(typeof packs[lang][key], 'string', `${lang}.${key}`);
    assert.ok(packs[lang][key].length > 0, `${lang}.${key} non-empty`);
  }
}

assert.notEqual(packs.en.askQuoteSend, packs.zh.askQuoteSend);
assert.equal(packs.en.askQuoteSend, 'Send');
assert.equal(packs.zh.askQuoteSend, '发送');
assert.equal(packs.en.youSaid, 'You');
assert.equal(packs.zh.youSaid, '你说');
assert.match(packs.en.askQuotePh, /Quote this turn/i);
assert.match(packs.zh.askQuotePh, /引用本轮/);

assert.match(page, /function stripSpeakerChrome/);
assert.match(page, /L\.askQuoteSend/);
assert.match(page, /L\.askQuotePh/);
assert.match(page, /L\.youSaid/);
assert.match(page, /L\.aiSaid/);
assert.ok(!page.includes("fab-float-send\">发送"), 'fab send not hard-coded Chinese');
assert.ok(page.includes('showCatalogPeek(railTipIndex)'), 'lang switch rebuilds tip');

function stripSpeakerChrome(text) {
  return String(text || '')
    .replace(/^\s*(你说|您说|你說|您說|You(?:\s+said|\s+say)?)\s*[:：]?\s*/i, '')
    .replace(
      /^\s*([A-Za-z][\w.+-]{0,24}|[\u4e00-\u9fff]{1,16})\s*(说|說|says?|said)\s*[:：]?\s*/i,
      '',
    )
    .trim();
}
assert.equal(stripSpeakerChrome('你说\nwhat is ai?'), 'what is ai?');
assert.equal(stripSpeakerChrome('Gemini 说\nAI is…'), 'AI is…');
assert.equal(stripSpeakerChrome('You said\nhello'), 'hello');

console.log('ok saved-tip-i18n');
