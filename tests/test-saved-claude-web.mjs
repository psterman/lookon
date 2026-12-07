/** Claude.ai web catalog adapter. */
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
const claudeHtml = readFileSync(join(dir, 'fixtures/saved-claude.html'), 'utf8');

assert.match(page, /bag\.claude/);
assert.match(page, /bag\.qwen/);
assert.doesNotMatch(page, /bag\.codebuddy/);
assert.match(page, /MEMORY_AUTO_PLATFORMS[\s\S]*'claude'/);
assert.doesNotMatch(page, /MEMORY_AUTO_PLATFORMS[\s\S]*'codebuddy'/);
assert.match(bg, /PAGE_MEMORY_PLATFORMS[\s\S]*'claude'/);
assert.doesNotMatch(bg, /PAGE_MEMORY_PLATFORMS[\s\S]*'codebuddy'/);
assert.doesNotMatch(bg, /7890/);
assert.match(bg, /p === 'claude'/);
assert.match(bg, /saved:memorySyncClaudeApi/);
assert.match(bg, /syncClaudeApiSessions/);
assert.match(bg, /lookon_claude_api_sync_meta_v1/);
assert.match(bg, /chat_conversations/);
assert.match(bg, /credentials:\s*['"]include['"]/);
assert.doesNotMatch(bg, /nativeMessaging|sessionKey\s*=/);
assert.match(core, /return 'claude'/);
assert.doesNotMatch(core, /7890/);
assert.match(store, /'claude'/);
assert.doesNotMatch(store, /POINTER_PLATFORMS[\s\S]*'codebuddy'/);
assert.ok(manifest.host_permissions.includes('https://claude.ai/*'));
assert.ok(!manifest.host_permissions.includes('http://127.0.0.1:7890/*'));

const sandbox = { URL, globalThis: {}, Node: { DOCUMENT_POSITION_PRECEDING: 2 } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'saved-web-extra.js' });
const bag = sandbox.LookonSavedAdapters || sandbox.globalThis.LookonSavedAdapters;
assert.ok(bag?.claude);
assert.equal(bag.codebuddy, undefined);

const claude = bag.claude;
assert.equal(claude.supports('https://claude.ai/chat/abc-123'), true);
assert.equal(claude.supports('https://claude.ai/new'), false);
assert.equal(claude.supports('http://127.0.0.1:7890/'), false);
assert.equal(claude.conversationId('https://claude.ai/chat/abc-123'), 'abc-123');
assert.match(src, /data-is-streaming/);
assert.match(src, /transcript-row/);
assert.match(src, /claudePickTurnNodes/);
assert.match(src, /claudeHtmlToMd/);
assert.match(page, /fetchClaudeOutline/);
assert.match(page, /fetchClaudeApiOutline/);
assert.match(page, /claudeDetailToOutlinePrompts/);
assert.match(page, /\/api\/organizations/);
assert.match(page, /chat_conversations/);
assert.match(page, /tree=True&rendering_mode=messages/);
assert.ok(
  /fetchClaudeApiOutline\(adapter\)[\s\S]{0,120}fetchMemoryPlatformOutline\(adapter,\s*'claude'\)/.test(
    page,
  ),
  'Claude outline prefers live API then memory fallback',
);
assert.ok(
  /Keep newlines in answer|never normBlob/.test(page),
  'Claude API outline must keep answer newlines for md-lite',
);
assert.doesNotMatch(
  page,
  /const t = normBlob\(claudeApiMessageText/,
  'Claude outline answers must not be normBlob-collapsed',
);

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
      await tab.setContent(claudeHtml, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const out = await tab.evaluate(() => {
        const list = LookonSavedAdapters.claude.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
          pending: list.map((c) => !!c.pending),
          platform: LookonSavedAdapters.claude.record(
            list[0],
            'https://claude.ai/chat/offline-test',
          ).platform,
        };
      });
      assert.equal(out.n, 4, JSON.stringify(out));
      assert.match(out.texts[0], /Hello WORLD 123/);
      assert.match(out.texts[0], /## 购买时机/);
      assert.match(out.texts[0], /- 红米4K/);
      assert.match(out.questions[0], /Claude catalog/);
      assert.match(out.texts[2], /Modern assistant reply WORLD ok/);
      assert.match(out.questions[2], /Modern DOM without assistant testid/);
      assert.equal(out.pending[3], true);
      assert.match(out.questions[3], /Pending only Claude question 999/);
      assert.equal(out.texts[3], '');
      assert.equal(out.platform, 'claude');
    } finally {
      await browser.close();
    }
  }
}

console.log('saved claude web: ok');
