/** chat.qwen.ai web catalog adapter. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(dir, 'src/saved/saved-web-extra.js'), 'utf8');
const bg = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
const page = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');
const core = readFileSync(join(dir, 'src/saved/saved-core.js'), 'utf8');
const store = readFileSync(join(dir, 'src/saved/saved-store.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const qwenHtml = readFileSync(join(dir, 'fixtures/saved-qwen.html'), 'utf8');

assert.match(page, /bag\.qwen/);
assert.match(page, /MEMORY_AUTO_PLATFORMS[\s\S]*'qwen'/);
assert.match(bg, /PAGE_MEMORY_PLATFORMS[\s\S]*'qwen'/);
assert.match(bg, /chat\.qwen\.ai/);
assert.match(bg, /p === 'qwen'/);
assert.match(core, /return 'qwen'/);
assert.match(store, /'qwen'/);
assert.ok(manifest.host_permissions.includes('https://chat.qwen.ai/*'));

const sandbox = { URL, globalThis: {}, Node: { DOCUMENT_POSITION_PRECEDING: 2 } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'saved-web-extra.js' });
const bag = sandbox.LookonSavedAdapters || sandbox.globalThis.LookonSavedAdapters;
assert.ok(bag?.qwen);

const q = bag.qwen;
assert.equal(
  q.supports('https://chat.qwen.ai/c/d04219a3-62a9-4bc6-8df3-eb485a71a73d'),
  true,
);
assert.equal(q.supports('https://chat.qwen.ai/'), false);
assert.equal(
  q.conversationId('https://chat.qwen.ai/c/d04219a3-62a9-4bc6-8df3-eb485a71a73d'),
  'd04219a3-62a9-4bc6-8df3-eb485a71a73d',
);
assert.match(src, /qwenHtmlToMd/);
assert.match(src, /qwenPickCodeLang/);
assert.match(src, /language\|lang/);
assert.match(src, /Lang badge \+ pre|pythonDASHSCOPE|glue/);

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
      await tab.setContent(qwenHtml, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const out = await tab.evaluate(() => {
        const list = LookonSavedAdapters.qwen.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
          platform: LookonSavedAdapters.qwen.record(
            list[0],
            'https://chat.qwen.ai/c/offline-test',
          ).platform,
        };
      });
      assert.equal(out.n, 2);
      assert.match(out.texts[0], /Hello WORLD 123/);
      assert.match(out.texts[0], /## 解决方案/);
      assert.match(out.texts[0], /\*\*config\.py\*\*/);
      assert.match(out.texts[0], /```python\nDASHSCOPE_API_KEY/);
      assert.match(out.texts[0], /```bash\npython app\.py/);
      assert.match(out.texts[0], /- 红米4K/);
      assert.doesNotMatch(out.texts[0], /pythonDASHSCOPE/);
      assert.doesNotMatch(out.texts[0], /bashpython/);
      // Filename badge must not leak as prose before the fence.
      assert.doesNotMatch(out.texts[0], /config\.py\s*```/);
      assert.match(out.questions[0], /Qwen/);
      assert.doesNotMatch(out.texts[0], /Copy/);
      assert.equal(out.platform, 'qwen');
    } finally {
      await browser.close();
    }
  }
}

console.log('saved qwen web: ok');
