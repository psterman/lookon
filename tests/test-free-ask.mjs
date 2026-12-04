/** Free ask vs page-grounded ask. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shouldGroundOnPage, buildPrompt, isMagicQuestion } from '../src/providers/kimi-core.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');

assert.equal(isMagicQuestion('__summarize__'), true);
assert.equal(shouldGroundOnPage('今天天气怎么样'), false);
assert.equal(shouldGroundOnPage('今天天气怎么样', { selectionText: 'foo' }), true);
assert.equal(shouldGroundOnPage('今天天气怎么样', { quoteTitle: 'bar' }), true);
assert.equal(shouldGroundOnPage('今天天气怎么样', { quoteTabs: [{ id: 1 }] }), true);
assert.equal(shouldGroundOnPage('今天天气怎么样', { quoteTabIds: [1] }), true);
assert.equal(shouldGroundOnPage('今天天气怎么样', { groundPage: true }), true);
assert.equal(shouldGroundOnPage('今天天气怎么样', { groundPage: false }), false);
assert.equal(shouldGroundOnPage('今天天气怎么样', { auto: true }), true);
assert.equal(shouldGroundOnPage('__page_interpret__'), true);
assert.equal(shouldGroundOnPage(''), true);
assert.equal(shouldGroundOnPage(null), true);

assert.equal(buildPrompt({ freeAsk: true, question: '你好' }), '你好');
assert.match(
  buildPrompt({ title: 'T', text: 'Body text here', question: '要点？', lang: 'zh' }),
  /请基于以下文章/
);
assert.doesNotMatch(
  buildPrompt({ freeAsk: true, title: 'T', text: 'Body', question: '要点？', lang: 'zh' }),
  /请基于以下文章/
);

const sp = readFileSync(join(dir, 'src/ui/sidepanel.js'), 'utf8');
const bg = readFileSync(join(dir, 'background.js'), 'utf8');
const cai = readFileSync(join(dir, 'src/providers/chrome-ai-core.js'), 'utf8');
assert.match(sp, /shouldGroundOnPage/);
assert.match(sp, /freeAsk/);
assert.match(sp, /groundPage:\s*true/);
assert.match(sp, /list_open_tabs|refreshMentionMenu|quoteTabs/);
assert.match(bg, /freeAsk && hasQuestion/);
assert.match(bg, /freeAsk: !!\(payload && payload\.freeAsk\)/);
assert.match(bg, /list_open_tabs|listOpenTabs/);
assert.match(bg, /page_by_tab|pageByTab/);
assert.match(cai, /freeAsk/);

console.log('test-free-ask: ok');
