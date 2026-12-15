/** Adapter smoke against local fixtures (Playwright Chromium, no live sites).
 * node tests/test-saved-adapters.mjs
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, cp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ext = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(ext, '../..');
let playwright;
if (process.env.LOOKON_PLAYWRIGHT_MODULE) {
  playwright = await import(pathToFileURL(resolve(process.env.LOOKON_PLAYWRIGHT_MODULE)));
} else {
  playwright = await import('playwright');
}

const temp = await mkdtemp(join(tmpdir(), 'lookon-adapters-'));
const harness = join(temp, 'extension');
await mkdir(harness);
for (const name of [
  'saved-core.js',
  'saved-kimi.js',
  'saved-chatgpt.js',
  'saved-gemini.js',
  'saved-cn-chats.js',
]) {
  await cp(join(ext, 'src/saved', name), join(harness, name));
}
await writeFile(
  join(harness, 'manifest.json'),
  JSON.stringify({
    manifest_version: 3,
    name: 'lookon-adapters',
    version: '1.0',
    permissions: ['scripting'],
    host_permissions: [
      'https://chatgpt.com/*',
      'https://gemini.google.com/*',
      'https://chat.deepseek.com/*',
      'https://www.doubao.com/*',
      'https://yuanbao.tencent.com/*',
    ],
    background: { service_worker: 'saved-core.js', type: 'module' },
  }),
);

const chatgptHtml = await readFile(join(ext, 'fixtures/saved-chatgpt.html'), 'utf8');
const geminiHtml = await readFile(join(ext, 'fixtures/saved-gemini.html'), 'utf8');
const deepseekHtml = await readFile(join(ext, 'fixtures/saved-deepseek.html'), 'utf8');
const doubaoHtml = await readFile(join(ext, 'fixtures/saved-doubao.html'), 'utf8');
const yuanbaoHtml = await readFile(join(ext, 'fixtures/saved-yuanbao.html'), 'utf8');

const context = await playwright.chromium.launchPersistentContext(join(temp, 'profile'), {
  channel: 'chromium',
  headless: true,
  args: [`--disable-extensions-except=${harness}`, `--load-extension=${harness}`],
});
try {
  await context.route('https://chatgpt.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: chatgptHtml }),
  );
  await context.route('https://gemini.google.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: geminiHtml }),
  );
  await context.route('https://chat.deepseek.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: deepseekHtml }),
  );
  await context.route('https://www.doubao.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: doubaoHtml }),
  );
  await context.route('https://yuanbao.tencent.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: yuanbaoHtml }),
  );

  const gpt = await context.newPage();
  await gpt.goto('https://chatgpt.com/c/offline-test');
  await gpt.addScriptTag({ path: join(harness, 'saved-kimi.js') });
  await gpt.addScriptTag({ path: join(harness, 'saved-chatgpt.js') });
  const gptOut = await gpt.evaluate(() => {
    const a = LookonSavedAdapters.chatgpt;
    const list = a.candidates();
    return {
      supports: a.supports(location.href),
      supportsWww: a.supports('https://www.chatgpt.com/c/x'),
      supportsDots: a.supports(
        'https://chatgpt.com/dots/0e4dc30cfdec54e02c160b22ece53af155dd0b8770274ecfbf164a8587bb47ac~6b1fd240e80883e886342cfae80ebde7',
      ),
      dotsId: a.conversationId(
        'https://chatgpt.com/dots/0e4dc30cfdec54e02c160b22ece53af155dd0b8770274ecfbf164a8587bb47ac~6b1fd240e80883e886342cfae80ebde7',
      ),
      badHome: a.supports('https://chatgpt.com/'),
      conversationId: a.conversationId(location.href),
      n: list.length,
      messageIds: list.map((c) => c.messageId),
      texts: list.map((c) => c.text),
      hasCode: list.some((c) => c.dims?.hasCode),
      platform: a.record(list[0]).platform,
    };
  });
  assert.equal(gptOut.supports, true);
  assert.equal(gptOut.supportsWww, true);
  assert.equal(gptOut.supportsDots, true);
  // Dots `<64hex>~<32hex>` → dashed UUID from the 32-hex segment for outline API.
  assert.equal(gptOut.dotsId, '6b1fd240-e808-83e8-8634-2cfae80ebde7');
  assert.equal(gptOut.badHome, false);
  assert.equal(gptOut.conversationId, 'offline-test');
  // Legacy + modern + app-shell turns must all surface (no silent miss).
  // messageId prefers the user-turn key so outline merge matches API user nodes.
  assert.ok(gptOut.n >= 6, JSON.stringify(gptOut));
  for (const id of [
    'turn-0',
    'turn-2',
    'turn-10:user',
    'turn-11:user',
    'shell-answer-1',
    'shell-answer-2',
  ]) {
    assert.ok(gptOut.messageIds.includes(id), `missing ${id}: ${JSON.stringify(gptOut.messageIds)}`);
  }
  assert.ok(gptOut.texts.some((t) => /Hello WORLD 123/.test(t)));
  assert.equal(gptOut.hasCode, true);
  assert.equal(gptOut.platform, 'chatgpt');

  const gem = await context.newPage();
  await gem.goto('https://gemini.google.com/app/offline-test');
  await gem.addScriptTag({ path: join(harness, 'saved-kimi.js') });
  await gem.addScriptTag({ path: join(harness, 'saved-gemini.js') });
  const gemOut = await gem.evaluate(() => {
    const a = LookonSavedAdapters.gemini;
    const list = a.candidates();
    return {
      supports: a.supports(location.href),
      // /app home shell is intentionally supported (SPA watcher); only id is empty.
      homeShell: a.supports('https://gemini.google.com/app'),
      homeId: a.conversationId('https://gemini.google.com/app'),
      conversationId: a.conversationId(location.href),
      n: list.length,
      messageId: list[0]?.messageId || null,
      question: list[0]?.question || '',
      text: list[0]?.text || '',
      platform: a.record(list[0]).platform,
    };
  });
  assert.equal(gemOut.supports, true);
  assert.equal(gemOut.homeShell, true);
  assert.equal(gemOut.homeId, null);
  assert.equal(gemOut.conversationId, 'offline-test');
  assert.equal(gemOut.n, 2);
  assert.equal(gemOut.messageId, 'gemini-turn-1');
  assert.match(gemOut.question, /Chinese keywords|Rust/);
  // Nested .query-text + .query-text-line must not tile the prompt twice.
  assert.equal(
    (gemOut.question.match(/Chinese keywords/g) || []).length,
    1,
    gemOut.question,
  );
  assert.ok(!/^你说/.test(gemOut.question), gemOut.question);
  assert.match(gemOut.text, /Hello WORLD 123/);
  assert.equal(gemOut.platform, 'gemini');

  async function checkCn(name, url, idKey, expectN = 2) {
    const page = await context.newPage();
    await page.goto(url);
    await page.addScriptTag({ path: join(harness, 'saved-kimi.js') });
    await page.addScriptTag({ path: join(harness, 'saved-cn-chats.js') });
    const out = await page.evaluate((key) => {
      const a = LookonSavedAdapters[key];
      const list = a.candidates();
      return {
        supports: a.supports(location.href),
        badHome: a.supports(location.origin + '/'),
        conversationId: a.conversationId(location.href),
        n: list.length,
        messageId: list[0]?.messageId || null,
        text: list[0]?.text || '',
        platform: a.record(list[0]).platform,
      };
    }, name);
    assert.equal(out.supports, true, name);
    assert.equal(out.badHome, false, name + ' home');
    assert.equal(out.conversationId, 'offline-test', name);
    assert.equal(out.n, expectN, name + ' ' + JSON.stringify(out));
    assert.equal(out.messageId, idKey, name);
    assert.match(out.text, /Hello WORLD 123/, name);
    assert.equal(out.platform, name);
    await page.close();
  }

  await checkCn('deepseek', 'https://chat.deepseek.com/a/chat/s/offline-test', 'ds-answer-1');
  await checkCn('doubao', 'https://www.doubao.com/chat/offline-test', 'db-answer-1');
  // Yuanbao fixture keeps a pending trailing user (+ collapses think fragment).
  await checkCn('yuanbao', 'https://yuanbao.tencent.com/chat/offline-test', 'yb-answer-1', 3);

  console.log('saved adapters: chatgpt + gemini + deepseek + doubao + yuanbao fixture parse passed');
} finally {
  await context.close();
}
void root;
