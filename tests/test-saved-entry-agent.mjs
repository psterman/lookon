import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../src/saved/saved-core.js';
import { CATALOG_AGENTS } from '../src/shared/catalog-acts-core.js';

const core = globalThis.LookonSavedCore;
assert.equal(CATALOG_AGENTS, core.AGENTS);
for (const agent of core.AGENTS) {
  assert.ok(existsSync(new URL(`../icons/providers/${agent.icon}`, import.meta.url)), agent.icon);
}
for (const [url, expected] of [
  ['https://kimi.com/chat/123', 'kimi'],
  ['https://kimi.moonshot.cn/', 'kimi'],
  ['https://CHATGPT.com/c/123', 'chatgpt'],
  ['https://gemini.google.com/app/123', 'gemini'],
  ['https://chat.deepseek.com/', 'deepseek'],
  ['https://www.doubao.com/chat/', 'doubao'],
  ['https://www.yuanbao.tencent.com/', 'yuanbao'],
  ['https://workbuddy.ai/', 'workbuddy'],
  ['https://agent.minimax.io/', 'minimax'],
  ['https://chat.minimaxi.com/', 'minimax'],
  ['https://www.perplexity.ai/search/test', 'perplexity'],
  ['https://claude.ai/chat/abc-123', 'claude'],
  ['https://chat.qwen.ai/c/d04219a3-62a9-4bc6-8df3-eb485a71a73d', 'qwen'],
  ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'],
  ['https://youtu.be/dQw4w9WgXcQ', 'youtube'],
  ['https://m.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'],
  ['https://music.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube'],
  ['https://www.bilibili.com/video/BV1xx411c7mD', 'bilibili'],
  ['https://m.bilibili.com/video/BV1xx411c7mD', 'bilibili'],
  ['https://live.bilibili.com/123', 'bilibili'],
  ['https://space.bilibili.com/123', 'bilibili'],
  ['https://b23.tv/abcd123', 'bilibili'],
  ['https://www.ted.com/talks/foo_bar', 'ted'],
  ['https://ted.com/talks/foo_bar', 'ted'],
  ['https://www.khanacademy.org/math/algebra/v/intro', 'khan'],
  ['https://khanacademy.org/computing/computer-programming/programming/animation-basics/pt/making-animations', 'khan'],
  ['https://kimi.com.evil.example/', null],
  ['https://example.com/?url=https://kimi.com', null],
  ['chrome://settings', null],
  ['ftp://kimi.com/', null],
  ['', null],
]) assert.equal(core.platformFromUrl(url), expected, url);

assert.equal(core.AGENTS.find((a) => a.id === 'youtube')?.icon, 'YouTube.png');
assert.equal(core.AGENTS.find((a) => a.id === 'bilibili')?.icon, 'Bilibili.png');
assert.equal(core.AGENTS.find((a) => a.id === 'ted')?.icon, 'TED.png');
assert.equal(core.AGENTS.find((a) => a.id === 'khan')?.icon, 'Khan.png');

// Exercise the real renderer and asynchronous tab refresh with a minimal DOM.
const source = readFileSync(new URL('../src/ui/sidepanel.js', import.meta.url), 'utf8');
const button = { dataset: {}, innerHTML: '', querySelector() { return this.innerHTML.includes('<img') ? {} : null; } };
const pending = [];
const context = vm.createContext({
  LookonSavedCore: core,
  document: { getElementById: () => button },
  chrome: {
    windows: { getCurrent: async () => ({ id: 1 }) },
    tabs: { query: () => new Promise((resolve) => pending.push(resolve)) },
  },
});
const iconStart = source.indexOf('const SAVED_ENTRY_LOOKON_HTML');
const iconEnd = source.search(/\r?\ntry \{\r?\nif \(btnModelPick\)/);
assert.ok(iconStart >= 0 && iconEnd > iconStart, 'saved entry icon helpers must be module-scoped');
vm.runInContext(source.slice(iconStart, iconEnd), context);
const flush = () => new Promise((r) => setTimeout(r, 0));
const first = vm.runInContext('refreshSavedEntryIcon()', context);
const second = vm.runInContext('refreshSavedEntryIcon()', context);
// vm + windows.getCurrent await — tab queries land on the next macrotask.
await flush();
assert.equal(pending.length, 2, 'both tab queries should be queued');
pending[1]([{ url: 'https://kimi.com/chat/123' }]);
await second;
assert.match(button.innerHTML, /kimi\.png/);
pending[0]([{ url: 'https://chatgpt.com/' }]);
await first;
assert.match(button.innerHTML, /kimi\.png/, 'stale query must not replace current agent');
const third = vm.runInContext('refreshSavedEntryIcon()', context);
await flush();
assert.equal(pending.length, 3);
pending[2]([{ url: 'https://example.com/' }]);
await third;
assert.match(button.innerHTML, /icons\/icon48\.png/);
assert.match(button.innerHTML, /is-lookon/);
assert.equal(button.dataset.agentFamily, '');
assert.equal(button.dataset.entryIcon, 'lookon');

const yt = vm.runInContext('refreshSavedEntryIcon()', context);
await flush();
pending[pending.length - 1]([{ url: 'https://www.youtube.com/watch?v=abc' }]);
await yt;
assert.match(button.innerHTML, /YouTube\.png/);
assert.equal(button.dataset.agentFamily, 'youtube');

const bili = vm.runInContext('refreshSavedEntryIcon()', context);
await flush();
pending[pending.length - 1]([{ url: 'https://www.bilibili.com/video/BV1xx411c7mD' }]);
await bili;
assert.match(button.innerHTML, /Bilibili\.png/);
assert.equal(button.dataset.agentFamily, 'bilibili');

console.log('saved entry agent: matching, assets, tab races and fallback passed');
