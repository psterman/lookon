/** MiniMax Mavis web adapter: /mavis?id= + message-container-* / matrix-markdown. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(dir, 'src/saved/saved-web-extra.js'), 'utf8');
const bg = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
const page = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));

assert.match(page, /bag\.minimax/);
assert.match(page, /LOOKON_SAVED_BUILD/);
assert.match(page, /__lookonSavedShutdown/);
assert.match(page, /location\.search/);
assert.match(src, /message-container-chat-content/);
assert.match(src, /mavis-user-message-bubble/);
assert.match(src, /matrix-markdown/);
assert.match(src, /\/mavis/);
assert.match(bg, /\/mavis/);
assert.match(bg, /executeScript\(\{ target: \{ tabId \}, files: FILES \}/);
// After modules moved under src/, inject paths must stay extension-root relative.
assert.match(bg, /const FILES = \[[\s\S]*?'src\/saved\/saved-core\.js'/);
assert.match(bg, /'src\/saved\/saved-page\.js'/);
assert.doesNotMatch(bg, /const FILES = \[[\s\S]*?'saved-core\.js'/);
assert.ok(manifest.host_permissions.some((h) => h.includes('agent.minimax.cn')));

const sandbox = { URL, globalThis: {} };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'saved-web-extra.js' });
const bag = sandbox.LookonSavedAdapters || sandbox.globalThis.LookonSavedAdapters;
assert.ok(bag?.minimax);

const mm = bag.minimax;
const mavis = 'https://agent.minimax.cn/mavis?id=468170931122672';
assert.equal(mm.supports(mavis), true);
assert.equal(mm.supports('https://agent.minimax.io/mavis?id=abc1234'), true);
assert.equal(mm.supports('https://agent.minimaxi.com/share/xyz'), true);
assert.equal(mm.supports('https://evil.minimax.cn/mavis?id=1'), false);
assert.equal(mm.conversationId(mavis), '468170931122672');
assert.equal(mm.conversationId('https://agent.minimax.cn/mavis'), null);

const mavisFixture = `<!doctype html><html><body>
  <div class="message-container-viewport">
    <div class="mavis-user-message-bubble"><div class="message-container-user-text">hello mavis</div></div>
    <div class="message-container-chat-content">
      <div class="mavis-process-blocks"><div class="mavis-single-activity">tool</div></div>
      <div class="matrix-markdown--thinking">thinking only</div>
      <div class="message-content"><div class="matrix-markdown mavis-chat-markdown-flow"><p>assistant reply one</p></div></div>
    </div>
    <div class="message-container-user-text">follow up</div>
    <div class="message-container-chat-content">
      <div class="matrix-markdown"><p>assistant reply two</p></div>
    </div>
  </div>
</body></html>`;

const legacyFixture = `<!doctype html><html><body>
  <div class="messages-container">
    <div class="message sent"><div class="text-pretty">legacy q</div></div>
    <div class="message received"><div class="tool-name">read file</div></div>
    <div class="message received"><div class="matrix-markdown"><p>legacy a</p></div></div>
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
      await tab.setContent(mavisFixture, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const out = await tab.evaluate(() => {
        const list = LookonSavedAdapters.minimax.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
        };
      });
      assert.equal(out.n, 2, 'Mavis chat-content turns');
      assert.match(out.texts[0], /assistant reply one/);
      assert.match(out.questions[0], /hello mavis/);
      assert.ok(!out.texts.some((t) => /thinking only/.test(t)));

      await tab.setContent(legacyFixture, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const legacy = await tab.evaluate(() => {
        const list = LookonSavedAdapters.minimax.candidates();
        return { n: list.length, texts: list.map((c) => c.text) };
      });
      assert.equal(legacy.n, 1);
      assert.match(legacy.texts[0], /legacy a/);
    } finally {
      await browser.close();
    }
  }
}

console.log('saved minimax web: ok');
