/** WorkBuddy web: /app/conversation/{id} + .cr-markdown / .cr-self-message. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(dir, 'src/saved/saved-web-extra.js'), 'utf8');
const bg = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
const page = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');

assert.match(page, /bag\.workbuddy/);
assert.match(src, /cr-markdown/);
assert.match(src, /cr-self-message/);
assert.match(src, /chat\|conversation/);
assert.match(bg, /chat\|conversation/);

const sandbox = { URL, globalThis: {} };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'saved-web-extra.js' });
const bag = sandbox.LookonSavedAdapters || sandbox.globalThis.LookonSavedAdapters;
assert.ok(bag?.workbuddy);

const wb = bag.workbuddy;
const share =
  'https://www.workbuddy.cn/app/conversation/2126599146943488000';
assert.equal(wb.supports(share), true);
assert.equal(wb.conversationId(share), '2126599146943488000');
assert.equal(
  wb.conversationId('https://www.workbuddy.cn/app/chat/abc123'),
  'abc123',
);
assert.notEqual(wb.conversationId(share), 'conversation');

const fixture = `<!doctype html><html><body>
  <div class="cr-message-list-viewport">
    <div class="cr-message-list__content">
      <div class="cr-document">
        <div class="cr-self-message"><div class="cr-self-bubble"><div class="cr-user-content">你好</div></div></div>
        <div class="cr-text-block"><div class="cr-markdown"><p>你好！我是智能助手</p></div></div>
        <div class="cr-self-message"><div class="cr-user-content">1</div></div>
        <div class="cr-text-block"><div class="cr-markdown"><p>你是想选第 1 项吗？</p></div></div>
      </div>
    </div>
  </div>
</body></html>`;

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

if (playwright?.chromium) {
  const browser = await playwright.chromium.launch({ headless: true }).catch(() => null);
  if (browser) {
    try {
      const tab = await browser.newPage();
      await tab.setContent(fixture, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const out = await tab.evaluate(() => {
        const list = LookonSavedAdapters.workbuddy.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
        };
      });
      assert.equal(out.n, 2);
      assert.match(out.texts[0], /智能助手/);
      assert.match(out.questions[0], /你好/);
      assert.match(out.texts[1], /第 1 项/);
    } finally {
      await browser.close();
    }
  }
}

console.log('saved workbuddy web: ok');
