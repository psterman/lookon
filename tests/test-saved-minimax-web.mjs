/** MiniMax Mavis web adapter: /mavis?id= + message-item[data-role] turns. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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
assert.match(src, /data-testid="message-item"/);
assert.match(src, /data-role="assistant"/);
assert.match(src, /mavis-user-message-bubble|message-container-user-text/);
assert.match(src, /matrix-markdown/);
assert.match(src, /\/mavis/);
assert.match(src, /Prefer per-turn|SINGLE \.message-container-chat-content/);
assert.match(bg, /\/mavis/);
assert.match(bg, /executeScript\(\{ target: \{ tabId \}, files: FILES \}/);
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

/** Live Mavis: one chat-content shell wrapping many message-item turns. */
const mavisFixture = `<!doctype html><html><body>
  <div class="message-container-viewport">
    <div class="mavis-chat-content-width message-container-chat-content">
      <div data-testid="message-item" data-role="user" data-message-id="msg-user-hello-0001"
           class="w-full flex justify-end message-animate-in group">
        <div data-testid="user-message-bubble">
          <div class="message-container-user-text">hello mavis</div>
        </div>
      </div>
      <div data-testid="message-item" data-role="assistant" data-message-id="msg-asst-reply-0001"
           class="w-full message-animate-in group relative">
        <div class="mavis-turn-process-disclosure">共执行 1 秒</div>
        <div class="mavis-process-blocks"><div class="mavis-single-activity">tool</div></div>
        <div class="matrix-markdown--thinking">thinking only</div>
        <div class="matrix-markdown message-content">
          <div class="matrix-markdown matrix-markdown--shifted">
            <div class="mavis-chat-markdown-flow"><p>assistant reply one</p></div>
          </div>
        </div>
      </div>
      <div data-testid="message-item" data-role="user" data-message-id="msg-user-follow-0002"
           class="w-full flex justify-end">
        <div class="message-container-user-text">follow up</div>
      </div>
      <div data-testid="message-item" data-role="assistant" data-message-id="msg-asst-reply-0002"
           class="w-full">
        <div class="matrix-markdown message-content"><p>assistant reply two</p></div>
      </div>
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

async function runWithLinkedom() {
  const linkedomPath = join(dir, '.tools/node_modules/linkedom/worker.js');
  if (!existsSync(linkedomPath)) return false;
  const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
  const run = (html) => {
    const { document, Node, window } = parseHTML(html);
    const sb = {
      URL,
      document,
      Node,
      window,
      location: { href: mavis },
      globalThis: {},
    };
    sb.globalThis = sb;
    vm.createContext(sb);
    vm.runInContext(src, sb, { filename: 'saved-web-extra.js' });
    const adapter = sb.LookonSavedAdapters?.minimax || sb.globalThis.LookonSavedAdapters?.minimax;
    return adapter.candidates(document);
  };

  const out = run(mavisFixture);
  assert.equal(out.length, 2, `Mavis message-item turns, got ${out.length}`);
  assert.match(out[0].text, /assistant reply one/);
  assert.match(out[0].question || '', /hello mavis/);
  assert.equal(out[0].messageId, 'msg-asst-reply-0001');
  assert.ok(!/thinking only/.test(out[0].text));
  assert.match(out[1].text, /assistant reply two/);
  assert.match(out[1].question || '', /follow up/);
  assert.equal(out[1].messageId, 'msg-asst-reply-0002');

  const legacy = run(legacyFixture);
  assert.equal(legacy.length, 1);
  assert.match(legacy[0].text, /legacy a/);
  return true;
}

let ranDom = false;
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
          ids: list.map((c) => c.messageId),
        };
      });
      assert.equal(out.n, 2, 'Mavis message-item turns');
      assert.match(out.texts[0], /assistant reply one/);
      assert.match(out.questions[0], /hello mavis/);
      assert.equal(out.ids[0], 'msg-asst-reply-0001');
      assert.ok(!out.texts.some((t) => /thinking only/.test(t)));
      assert.match(out.texts[1], /assistant reply two/);
      assert.match(out.questions[1], /follow up/);

      await tab.setContent(legacyFixture, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const legacy = await tab.evaluate(() => {
        const list = LookonSavedAdapters.minimax.candidates();
        return { n: list.length, texts: list.map((c) => c.text) };
      });
      assert.equal(legacy.n, 1);
      assert.match(legacy.texts[0], /legacy a/);
      ranDom = true;
    } finally {
      await browser.close();
    }
  }
}
if (!ranDom) {
  assert.ok(await runWithLinkedom(), 'MiniMax DOM catalog check requires linkedom (.tools) or Playwright');
}

console.log('saved minimax web: ok');
