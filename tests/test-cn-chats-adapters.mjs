/** DeepSeek / 豆包 / 元宝: wiring + supports + Doubao live-DOM fixture parse. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(dir, 'src/saved/saved-cn-chats.js'), 'utf8');
const bg = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
const page = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');
const pageFab = readFileSync(join(dir, 'src/page/page-fab.js'), 'utf8');
const background = readFileSync(join(dir, 'background.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const doubaoHtml = readFileSync(join(dir, 'fixtures/saved-doubao.html'), 'utf8');

assert.match(page, /bag\.deepseek/);
assert.match(page, /bag\.doubao/);
assert.match(page, /tip-catalog\.is-scrolling/);
assert.match(bg, /saved-cn-chats\.js/);
assert.ok(!pageFab.includes('doubao'));
assert.match(pageFab, /getElementById\(HOST_ID\)/);
assert.match(pageFab, /2147483647/);
assert.match(page, /preferDraggablePageFab/);
assert.match(page, /isGeminiPage|gemini\.google\.com/);
assert.match(page, /promoteSavedHostLayer|2147483647/);
assert.match(page, /setPointerCapture/);
assert.match(page, /releasePointerCapture/);
assert.match(page, /pointerId/);
assert.match(page, /suppressClickUntil/);
assert.match(page, /fabDragWiredEl/);
assert.match(page, /fabDragWiredEl === fab/);
assert.doesNotMatch(page, /document\.addEventListener\(['"]mousemove/);
assert.doesNotMatch(page, /document\.addEventListener\(['"]mouseup/);
assert.match(page, /edge-guide|paintFabEdgeGuide|--edge-op|edgeProximity/);
assert.match(page, /attract-x|is-attract|smoothstep|3 - 2 \* x/);
assert.match(page, /radial-gradient|cubic-bezier\(\.22,\s*1/);
assert.doesNotMatch(page, /\.fab-wrap\.is-docked::before|\.fab-wrap\.is-near-edge::before/);
assert.doesNotMatch(page, /onDocPointerDown|pointOverFabBall/);
assert.doesNotMatch(page, /height:\s*100vh/);
assert.match(page, /menu-hide/);
assert.match(page, /hideSavedFabGlobal|hide_global/);
assert.match(pageFab, /menu-hide/);
assert.match(pageFab, /setPointerCapture/);
assert.match(pageFab, /releasePointerCapture/);
assert.match(pageFab, /pointerId/);
assert.match(pageFab, /suppressClickUntil/);
assert.match(pageFab, /edge-guide|paintEdgeGuide|--edge-op|edgeProximity/);
assert.match(pageFab, /attract-x|is-attract/);
assert.match(pageFab, /radial-gradient|cubic-bezier\(\.22,1/);
assert.doesNotMatch(pageFab, /\.wrap\.is-docked::before|\.wrap\.is-near-edge::before/);
assert.doesNotMatch(pageFab, /height:\s*100vh/);
assert.match(bg, /fragile/);
assert.match(bg, /__lookonPageFab = false/);
assert.match(src, /flow-markdown-body/);
assert.match(src, /ds-assistant-message-main-content/);
assert.match(src, /data-virtual-list-item-key/);
assert.match(src, /deepseekIsAssistant/);
assert.match(src, /inner-item-/);
assert.match(src, /bg-g-send-msg-bubble/);
assert.ok(manifest.host_permissions.includes('https://chat.deepseek.com/*'));
assert.ok(manifest.host_permissions.some((h) => h.includes('doubao.com')));
assert.ok(manifest.host_permissions.includes('https://yuanbao.tencent.com/*'));

const sandbox = { URL };
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'saved-cn-chats.js' });
const bag = sandbox.LookonSavedAdapters;
assert.ok(bag?.deepseek && bag?.doubao && bag?.yuanbao && bag?.dsh);

assert.equal(bag.deepseek.supports('https://chat.deepseek.com/a/chat/s/abc'), true);
assert.equal(bag.deepseek.supports('https://chat.deepseek.com/'), false);
assert.equal(bag.deepseek.conversationId('https://chat.deepseek.com/a/chat/s/abc'), 'abc');

assert.equal(bag.doubao.supports('https://www.doubao.com/chat/xyz'), true);
assert.equal(bag.doubao.supports('https://doubao.com/'), false);
assert.equal(bag.doubao.conversationId('https://www.doubao.com/chat/xyz'), 'xyz');

assert.equal(bag.yuanbao.supports('https://yuanbao.tencent.com/chat/q1'), true);
assert.equal(bag.yuanbao.supports('https://yuanbao.tencent.com/'), false);
assert.equal(bag.yuanbao.conversationId('https://yuanbao.tencent.com/chat/q1'), 'q1');

assert.equal(bag.dsh.supports('http://127.0.0.1:3080/'), true);
assert.equal(bag.dsh.supports('http://localhost:3080/chat/abc'), true);
assert.equal(bag.dsh.supports('https://chat.deepseek.com/a/chat/s/abc'), false);
assert.equal(bag.dsh.conversationId('http://127.0.0.1:3080/session/abc-1234'), 'abc-1234');
assert.equal(bag.dsh.conversationId('http://127.0.0.1:3080/?session=sess-xyz9'), 'sess-xyz9');
assert.match(page, /MEMORY_AUTO_PLATFORMS[\s\S]*'dsh'/);
assert.match(src, /dshConversationId|dsh-dom:/);
assert.match(
  readFileSync(join(dir, 'src/saved/saved-panel.js'), 'utf8'),
  /const WEB = new Set\(\[[\s\S]*?'dsh'/,
);
assert.match(page, /fetchDshOutline/);
assert.doesNotMatch(page, /paintDshDebug|dsh-debug|lookon_dsh_debug/);
assert.match(src, /data-chat-flow-kind/);
assert.match(src, /dshNativeCandidates/);
assert.ok(manifest.host_permissions.includes('http://127.0.0.1:3080/*'));
assert.ok(manifest.host_permissions.includes('http://localhost:3080/*'));

// Fixture DOM parse (Playwright Chromium when available).
let playwright;
try {
  if (process.env.LOOKON_PLAYWRIGHT_MODULE) {
    playwright = await import(pathToFileURL(process.env.LOOKON_PLAYWRIGHT_MODULE));
  } else {
    playwright = await import('playwright');
  }
} catch {
  playwright = null;
}

const deepseekHtml = readFileSync(join(dir, 'fixtures/saved-deepseek.html'), 'utf8');
const dshHtml = readFileSync(join(dir, 'fixtures/saved-dsh.html'), 'utf8');

if (playwright?.chromium) {
  const browser = await playwright.chromium.launch({ headless: true }).catch(() => null);
  if (browser) {
    try {
      const page = await browser.newPage();
      await page.setContent(doubaoHtml, { waitUntil: 'domcontentloaded' });
      await page.addScriptTag({ content: src });
      const out = await page.evaluate(() => {
        const a = LookonSavedAdapters.doubao;
        const list = a.candidates();
        return {
          n: list.length,
          ids: list.map((c) => c.messageId),
          texts: list.map((c) => c.text),
          q0: list[0]?.question || '',
          platform: a.record(list[0], 'https://www.doubao.com/chat/offline-test').platform,
        };
      });
      assert.equal(out.n, 2, JSON.stringify(out));
      assert.equal(out.ids[0], 'db-answer-1');
      assert.match(out.texts[0], /Hello WORLD 123/);
      assert.match(out.q0, /豆包|关键词/);
      assert.equal(out.platform, 'doubao');

      await page.setContent(deepseekHtml, { waitUntil: 'domcontentloaded' });
      await page.addScriptTag({ content: src });
      const ds = await page.evaluate(() => {
        const a = LookonSavedAdapters.deepseek;
        const list = a.candidates();
        return {
          n: list.length,
          ids: list.map((c) => c.messageId),
          texts: list.map((c) => c.text),
          q0: list[0]?.question || '',
          platform: a.record(list[0], 'https://chat.deepseek.com/a/chat/s/offline-test').platform,
        };
      });
      assert.equal(ds.n, 2, JSON.stringify(ds));
      assert.equal(ds.ids[0], 'ds-answer-1');
      assert.match(ds.texts[0], /Hello WORLD 123/);
      assert.match(ds.q0, /DeepSeek keywords/);
      assert.equal(ds.platform, 'deepseek');

      await page.setContent(dshHtml, { waitUntil: 'domcontentloaded' });
      await page.addScriptTag({ content: src });
      const dsh = await page.evaluate(() => {
        const a = LookonSavedAdapters.dsh;
        const list = a.candidates();
        const bare = 'http://127.0.0.1:3080/';
        return {
          n: list.length,
          ids: list.map((c) => c.messageId),
          texts: list.map((c) => c.text),
          qs: list.map((c) => c.question || ''),
          pending: list.map((c) => !!c.pending),
          platform: a.record(list[0], bare).platform,
          supports: a.supports('http://127.0.0.1:3080/session/abc'),
          convIdBare: a.conversationId(bare),
          convIdUrl: a.conversationId('http://127.0.0.1:3080/session/abc-xyz'),
        };
      });
      assert.equal(dsh.n, 3, JSON.stringify(dsh));
      assert.equal(dsh.ids[0], 'user-node-1');
      assert.match(dsh.texts[0], /Hello WORLD 123/);
      assert.match(dsh.qs[0], /DSH harness keywords/);
      assert.equal(dsh.pending[2], true);
      assert.match(dsh.qs[2], /Pending only question 999/);
      assert.equal(dsh.texts[2], '');
      assert.ok(!dsh.qs.some((q) => /Context panel noise/.test(q)));
      assert.equal(dsh.platform, 'dsh');
      assert.equal(dsh.supports, true);
      assert.equal(dsh.convIdUrl, 'abc-xyz');
      assert.match(String(dsh.convIdBare || ''), /^dsh-dom:[0-9a-f]{8}$/);
    } finally {
      await browser.close();
    }
  }
}

console.log('test-cn-chats-adapters: ok');
