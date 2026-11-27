/** DeepSeek / 豆包 / 元宝: wiring + supports + Doubao live-DOM fixture parse. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(dir, 'saved-cn-chats.js'), 'utf8');
const bg = readFileSync(join(dir, 'saved-background.js'), 'utf8');
const page = readFileSync(join(dir, 'saved-page.js'), 'utf8');
const pageFab = readFileSync(join(dir, 'page-fab.js'), 'utf8');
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
assert.ok(bag?.deepseek && bag?.doubao && bag?.yuanbao);

assert.equal(bag.deepseek.supports('https://chat.deepseek.com/a/chat/s/abc'), true);
assert.equal(bag.deepseek.supports('https://chat.deepseek.com/'), false);
assert.equal(bag.deepseek.conversationId('https://chat.deepseek.com/a/chat/s/abc'), 'abc');

assert.equal(bag.doubao.supports('https://www.doubao.com/chat/xyz'), true);
assert.equal(bag.doubao.supports('https://doubao.com/'), false);
assert.equal(bag.doubao.conversationId('https://www.doubao.com/chat/xyz'), 'xyz');

assert.equal(bag.yuanbao.supports('https://yuanbao.tencent.com/chat/q1'), true);
assert.equal(bag.yuanbao.supports('https://yuanbao.tencent.com/'), false);
assert.equal(bag.yuanbao.conversationId('https://yuanbao.tencent.com/chat/q1'), 'q1');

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
    } finally {
      await browser.close();
    }
  }
}

console.log('test-cn-chats-adapters: ok');
