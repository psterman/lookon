import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import './saved-core.js';
import { CATALOG_AGENTS } from './catalog-acts-core.js';

const core = globalThis.LookonSavedCore;
assert.equal(CATALOG_AGENTS, core.AGENTS);
for (const agent of core.AGENTS) {
  assert.ok(existsSync(new URL(`./icons/providers/${agent.icon}`, import.meta.url)), agent.icon);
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
  ['https://kimi.com.evil.example/', null],
  ['https://example.com/?url=https://kimi.com', null],
  ['chrome://settings', null],
  ['ftp://kimi.com/', null],
  ['', null],
]) assert.equal(core.platformFromUrl(url), expected, url);

// Exercise the real renderer and asynchronous tab refresh with a minimal DOM.
const source = readFileSync(new URL('./sidepanel.js', import.meta.url), 'utf8');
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
const iconStart = source.indexOf('const SAVED_ENTRY_BOOKMARK_SVG');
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
assert.match(button.innerHTML, /<svg/);
assert.equal(button.dataset.agentFamily, '');
console.log('saved entry agent: matching, assets, tab races and fallback passed');
