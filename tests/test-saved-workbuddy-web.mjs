/** WorkBuddy web: /app/conversation/{id} + .cr-markdown / .cr-self-message. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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
assert.match(src, /nearestPrecedingUser|nodeAppearsBefore/);
assert.match(src, /pending:\s*true/);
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
        <!-- Extra tool/stream fragment: must NOT steal users[1] via index pairing -->
        <div class="cr-text-block"><div class="cr-markdown"><p>工具调用中…</p></div></div>
        <div class="cr-text-block"><div class="cr-markdown"><p>你好！我是智能助手</p></div></div>
        <div class="cr-self-message"><div class="cr-user-content">选第1项</div></div>
        <div class="cr-text-block"><div class="cr-markdown"><p>你是想选第 1 项吗？</p></div></div>
        <!-- Trailing user with no answer yet → pending catalog row -->
        <div class="cr-self-message"><div class="cr-user-content">再解释一下目录完整性</div></div>
      </div>
    </div>
  </div>
</body></html>`;

function assertCatalog(out) {
  // 2 answered turns (tool fragment collapsed into first) + 1 pending user.
  assert.equal(out.n, 3, JSON.stringify(out));
  assert.match(out.texts[0], /智能助手/);
  assert.match(out.questions[0], /你好/);
  assert.ok(!/工具调用/.test(out.texts[0]) || /智能助手/.test(out.texts[0]));
  assert.match(out.texts[1], /第 1 项/);
  assert.match(out.questions[1], /选第1项/);
  assert.match(out.questions[2], /目录完整性/);
  assert.equal(out.pending[2], true);
  assert.equal(out.texts[2], '');
}

let ranDom = false;

const linkedomPath = join(dir, '.tools/node_modules/linkedom/worker.js');
if (existsSync(linkedomPath)) {
  const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
  const { window, document } = parseHTML(fixture);
  if (window.Node) {
    window.Node.DOCUMENT_POSITION_PRECEDING ??= 2;
    window.Node.DOCUMENT_POSITION_FOLLOWING ??= 4;
  }
  const box = {
    window,
    document,
    Node: window.Node,
    HTMLElement: window.HTMLElement,
    URL,
    location: {
      href: share,
      pathname: '/app/conversation/2126599146943488000',
    },
    globalThis: {},
  };
  box.globalThis = box;
  vm.createContext(box);
  vm.runInContext(src, box, { filename: 'saved-web-extra.js' });
  const list = box.LookonSavedAdapters.workbuddy.candidates(document);
  assertCatalog({
    n: list.length,
    texts: list.map((c) => c.text),
    questions: list.map((c) => c.question),
    pending: list.map((c) => !!c.pending),
  });
  ranDom = true;
}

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
          pending: list.map((c) => !!c.pending),
        };
      });
      assertCatalog(out);
      ranDom = true;
    } finally {
      await browser.close();
    }
  }
}

assert.ok(ranDom, 'WorkBuddy DOM catalog check requires linkedom (.tools) or Playwright');

console.log('saved workbuddy web: ok');
