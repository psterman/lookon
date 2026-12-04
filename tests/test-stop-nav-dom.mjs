/** Smoke: stop / scroll-bottom / log-nav / brand PNG / clear keeps history key. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const h = fs.readFileSync(path.join(dir, 'sidepanel.html'), 'utf8');
const js = fs.readFileSync(path.join(dir, 'src/ui/sidepanel.js'), 'utf8');
const bg = fs.readFileSync(path.join(dir, 'background.js'), 'utf8');

assert.ok(h.includes('id="btnStop"'));
assert.ok(h.includes('id="btnScrollBottom"'));
assert.ok(h.includes('id="logNav"'));
assert.ok(!h.includes('class="brand-mark"'));
assert.ok(h.includes('只清空当前侧栏对话') || h.includes('clearNote'));
assert.ok(js.includes('function stopAsk'));
assert.ok(js.includes('paintLogNav'));
assert.ok(js.includes('syncScrollBottomFab'));
assert.ok(js.includes("send('chat_abort'"));
assert.ok(js.includes('HISTORY_KEY'));
assert.ok(js.includes('只清当前侧栏会话'));
assert.ok(bg.includes("type === 'chat_abort'"));
assert.ok(bg.includes('abortChatByToken'));
assert.ok(bg.includes('_abortSignal'));
console.log('test-stop-nav-dom: ok');
