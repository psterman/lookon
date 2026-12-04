/** Perplexity adapter: URL gates + 2026 DOM fixtures (Playwright when available). */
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

assert.match(page, /bag\.perplexity/);
assert.match(page, /fetchPerplexityOutline/);
assert.match(page, /perplexityOutlineFromReact/);
assert.match(page, /perplexityOutlineFromMainWorld/);
assert.match(page, /perplexityAnswerFromEntry/);
assert.match(page, /softHydrateRailAnswer/);
assert.match(page, /saved:perplexityOutline/);
assert.match(page, /lookon-pplx-hint/);
assert.match(page, /20261130-source-times2/);
assert.match(page, /perplexityHarvestVisibleAnswer/);
assert.match(bg, /resolveSlugFromSessionList|list_ask_threads/);
assert.match(bg, /needsAnswers/);
assert.match(bg, /fromExport|parseExportMarkdown|\/rest\/thread\/export/);
assert.match(bg, /Plain first/);
assert.match(bg, /with_schematized_response=true/);
assert.match(src, /perplexityNearestAnswer/);
assert.match(page, /answerPending|点击本轮以加载回复/);
assert.match(page, /perplexityThreadScroller|WheelEvent/);
assert.match(page, /perplexityHarvestEntryAnswer|perplexityHydrateHistory/);
assert.match(src, /perplexityFollowingAnswer/);
assert.match(bg, /saved:perplexityOutline/);
assert.match(bg, /world:\s*'MAIN'/);
assert.match(bg, /__lookonPplxFetchHooked/);
assert.match(bg, /\/rest\/thread\//);
assert.match(bg, /markdown_block/);
assert.match(bg, /intended_usage/);
// React outline must pull answers from _entry.blocks, not hardcode empty.
assert.match(page, /perplexityAnswerFromEntry\(item\)/);
assert.doesNotMatch(page, /answer:\s*''\s*,\s*\n\s*messageId:\s*String\(item\._entry/);
// Must be on the page-message allowlist or outline always falls back to DOM.
assert.match(
  bg,
  /pageMemoryOk[\s\S]*saved:perplexityOutline|saved:perplexityOutline[\s\S]*pageMemoryOk|\[\s*[\s\S]*'saved:perplexityOutline'/,
);
assert.match(bg, /saved-web-extra\.js/);
assert.match(src, /group\/user-bubble/);
assert.match(src, /data-renderer="lm"/);
assert.match(src, /session/);
assert.ok(manifest.host_permissions.some((h) => h.includes('perplexity.ai')));

const sandbox = { URL, globalThis: {} };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'saved-web-extra.js' });
const bag = sandbox.LookonSavedAdapters || sandbox.globalThis.LookonSavedAdapters;
assert.ok(bag?.perplexity);

const p = bag.perplexity;
assert.equal(p.supports('https://www.perplexity.ai/search/abc-slug'), true);
assert.equal(p.supports('https://www.perplexity.ai/search/new'), true);
assert.equal(p.supports('https://www.perplexity.ai/session/bd1ba34a-f750-487b-8640-d2491123fcbb'), true);
assert.equal(p.supports('https://www.perplexity.ai/thread/x'), true);
assert.equal(p.supports('https://www.perplexity.ai/'), true);
assert.equal(p.supports('https://evil.perplexity.ai.attacker.com/search/x'), false);
assert.equal(
  p.conversationId('https://www.perplexity.ai/search/da-shou-ting-toraba-CG5SwgBvRti46_Hs1jFYAw'),
  'da-shou-ting-toraba-CG5SwgBvRti46_Hs1jFYAw',
);
assert.equal(
  p.conversationId('https://www.perplexity.ai/session/bd1ba34a-f750-487b-8640-d2491123fcbb'),
  'bd1ba34a-f750-487b-8640-d2491123fcbb',
);
assert.equal(p.conversationId('https://www.perplexity.ai/search/new'), null);

assert.match(bg, /session/);
assert.match(bg, /perplexity/);

const legacyHtml = `<!doctype html><html><body>
  <div class="group/query"><span class="select-text">legacy question</span></div>
  <div id="markdown-content-0"><div class="prose dark:prose-invert">legacy answer one</div></div>
  <div class="group/query"><span class="select-text">second q</span></div>
  <div id="markdown-content-1"><div class="prose dark:prose-invert">legacy answer two</div></div>
</body></html>`;

const liveHtml = `<!doctype html><html><body>
  <div class="group/user-bubble"><div class="prose" data-renderer="lm">live question</div></div>
  <div id="markdown-content-0"></div>
  <div class="prose dark:prose-invert inline" data-renderer="lm">live answer body</div>
  <div class="group/user-bubble"><div class="prose" data-renderer="lm">follow up</div></div>
  <div class="prose dark:prose-invert inline" data-renderer="lm">second live answer</div>
</body></html>`;

/** /session/ 2026: one data-workflow-final-text slot per turn (+ nested lm). */
const sessionHtml = `<!doctype html><html><body>
  <main>
    <div data-workflow-entry="0">
      <div class="group/user-bubble"><div class="prose" data-renderer="lm">session q one</div></div>
      <div data-workflow-final-text>
        <div class="prose dark:prose-invert" data-renderer="lm">session answer one about koreader</div>
      </div>
    </div>
    <div data-workflow-entry="1">
      <div class="group/user-bubble"><div class="prose" data-renderer="lm">session q two follow up</div></div>
      <div data-workflow-final-text>
        <div class="prose dark:prose-invert" data-renderer="lm">session answer two short path</div>
      </div>
    </div>
  </main>
</body></html>`;

/** One final-text wrapper holding multiple turns — old outermost collapsed this to 1. */
const megaWrapHtml = `<!doctype html><html><body>
  <div data-workflow-final-text>
    <div class="group/user-bubble"><div class="prose" data-renderer="lm">mega q1</div></div>
    <div class="prose" data-renderer="lm">mega answer A</div>
    <div class="group/user-bubble"><div class="prose" data-renderer="lm">mega q2</div></div>
    <div class="prose" data-renderer="lm">mega answer B</div>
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
      await tab.setContent(legacyHtml, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const legacy = await tab.evaluate(() => {
        const list = LookonSavedAdapters.perplexity.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
        };
      });
      assert.equal(legacy.n, 2);
      assert.match(legacy.texts[0], /legacy answer one/);
      assert.match(legacy.questions[0], /legacy question/);

      await tab.setContent(liveHtml, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const live = await tab.evaluate(() => {
        const list = LookonSavedAdapters.perplexity.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
        };
      });
      assert.equal(live.n, 2, 'empty markdown-content shell must not block live prose');
      assert.match(live.texts[0], /live answer body/);
      assert.match(live.questions[0], /live question/);
      assert.ok(!live.texts.some((t) => /live question|follow up/.test(t)));

      await tab.setContent(sessionHtml, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const session = await tab.evaluate(() => {
        const list = LookonSavedAdapters.perplexity.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
        };
      });
      assert.equal(session.n, 2, 'session final-text slots must not collapse via outermost');
      assert.match(session.texts[0], /session answer one/);
      assert.match(session.texts[1], /session answer two/);
      assert.match(session.questions[0], /session q one/);
      assert.match(session.questions[1], /session q two/);

      await tab.setContent(megaWrapHtml, { waitUntil: 'domcontentloaded' });
      await tab.addScriptTag({ content: src });
      const mega = await tab.evaluate(() => {
        const list = LookonSavedAdapters.perplexity.candidates();
        return {
          n: list.length,
          texts: list.map((c) => c.text),
          questions: list.map((c) => c.question),
        };
      });
      assert.equal(mega.n, 2, 'mega final-text wrapper must expand to each answer lm');
      assert.match(mega.texts[0], /mega answer A/);
      assert.match(mega.texts[1], /mega answer B/);
      assert.ok(!mega.texts.some((t) => /^mega q/.test(t)));
    } finally {
      await browser.close();
    }
  }
}

console.log('saved perplexity: ok');
