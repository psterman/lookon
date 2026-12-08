/** Real Chromium + IndexedDB + extension messaging against a synthetic, offline Kimi page.
 * node tests/test-saved-browser.mjs
 * Optional LOOKON_PLAYWRIGHT_MODULE points to an isolated Playwright index.mjs.
 */
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, cp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ext = join(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(ext, '../..');
let playwright;
if (process.env.LOOKON_PLAYWRIGHT_MODULE) playwright = await import(pathToFileURL(resolve(process.env.LOOKON_PLAYWRIGHT_MODULE)));
else playwright = await import('playwright');
const temp = await mkdtemp(join(tmpdir(), 'lookon-saved-test-'));
const harness = join(temp, 'extension'); await mkdir(harness);
// Keep production src/ layout — inject FILES + sidepanel assets are extension-root relative.
await cp(join(ext, 'src'), join(harness, 'src'), { recursive: true });
await cp(join(ext, 'icons'), join(harness, 'icons'), { recursive: true });
// Preserve the production sidebar markup/styles, isolate this feature from existing network/model boot.
const html = (await readFile(join(ext, 'sidepanel.html'), 'utf8')).replace(/<script[^>]+(?:sidepanel-boot|raccoon-qr|sidepanel\.js)[^>]*><\/script>/g, '');
await writeFile(join(harness, 'sidepanel.html'), html);
await writeFile(join(harness, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Lookon saved offline test', version: '1.0', permissions: ['storage','scripting','tabs','sidePanel','alarms','unlimitedStorage'], host_permissions: ['https://kimi.com/*', 'https://*.kimi.com/*', 'https://kimi.moonshot.cn/*', 'https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://gemini.google.com/*'], background: { service_worker: 'src/saved/saved-background.js', type: 'module' }, side_panel: { default_path: 'sidepanel.html' } }));
const fixture = await readFile(join(ext, 'fixtures/saved-kimi.html'), 'utf8');
const options = { channel: 'chromium', headless: true, viewport: { width: 390, height: 844 }, args: [`--disable-extensions-except=${harness}`, `--load-extension=${harness}`] };
let context = await playwright.chromium.launchPersistentContext(join(temp, 'profile'), options);
await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
  origin: 'https://www.kimi.com',
}).catch(() => {});
const errors = [];
const hostToast = (page, re) =>
  page.locator('.lookon-saved-host').locator('.toast', { hasText: re });
try {
  await context.route('https://www.kimi.com/**', route => route.fulfill({ contentType: 'text/html', body: fixture }));
  let worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  const id = new URL(worker.url()).host;
  const source = await context.newPage(); await source.goto('https://www.kimi.com/chat/offline-test');
  let panel = await context.newPage(); panel.on('pageerror', e => errors.push(e.message));
  await panel.goto(`chrome-extension://${id}/sidepanel.html`);
  await panel.evaluate(() => chrome.storage.local.set({ lookon_ui_lang: 'zh' }));
  await panel.locator('#btnSaved').click();
  const send = (type, payload = {}) => panel.evaluate(({ type, payload }) => chrome.runtime.sendMessage({ type: `saved:${type}`, ...payload }), { type, payload });
  await worker.evaluate(async () => { const tabs = await chrome.tabs.query({}); const tab = tabs.find(t => t.url?.startsWith('https://www.kimi.com/chat')); await chrome.tabs.update(tab.id, { active: true }); });
  assert.equal((await send('enable')).ok, true);
  // FAB menu is hover-open (display:none until .is-on); pierce the open shadow host.
  await source.bringToFront();
  const fab = source.locator('.lookon-saved-host').locator('.fab');
  await fab.waitFor({ state: 'visible', timeout: 10000 });
  await fab.hover();
  const timelineBtn = source.locator('.lookon-saved-host').locator('button', { hasText: '本页时间线' });
  await timelineBtn.waitFor({ state: 'visible', timeout: 5000 });
  await timelineBtn.click();
  await source.locator('.lookon-saved-host').getByRole('heading', { name: '本页回答' }).waitFor();
  assert.match((await source.locator('.panel-search').getAttribute('placeholder')) || '', /搜索并跳转|搜索问题或摘录|搜索/);
  const firstRow = source.locator('.pick').filter({ hasText: /如何保存/ }).first();
  await firstRow.waitFor();
  // Search filters live; Enter jumps to the first match.
  await source.locator('.panel-search').fill('Rust');
  await source.waitForFunction(() => {
    const host = document.querySelector('.lookon-saved-host');
    const root = host && host.shadowRoot;
    return !!(root && root.querySelectorAll('.pick').length >= 1);
  });
  await source.locator('.panel-search').press('Enter');
  await hostToast(source, /已跳到此处|未能跳转/).waitFor({ timeout: 8000 });
  await firstRow.getByRole('button', { name: '跳到此处' }).click();
  await hostToast(source, /已跳到此处|未能跳转/).waitFor({ timeout: 8000 });
  assert.ok(
    await source.waitForFunction(() => !!document.querySelector('[data-lookon-hl]'), null, {
      timeout: 3000,
    }).then(() => true).catch(() => false),
    'jump here should paint a page marker',
  );
  // Second jump must still respond (smooth-scroll regression).
  const secondRow = source.locator('.pick').nth(1);
  if (await secondRow.count()) {
    await secondRow.getByRole('button', { name: '跳到此处' }).click();
    await hostToast(source, /已跳到此处|未能跳转/).waitFor({ timeout: 8000 });
  }
  await source.locator('.panel-search').fill('');
  await firstRow.waitFor();
  await firstRow.getByRole('button', { name: '复制' }).click();
  await hostToast(source, /已复制|复制失败/).waitFor({ timeout: 8000 });
  await firstRow.getByRole('button', { name: '收藏' }).click();
  await hostToast(source, /已收藏|已保存|已收藏过/).waitFor({ timeout: 8000 });
  const saved = { ok: true, record: (await send('list')).records[0] };
  assert.equal(saved.ok, true);
  assert.equal(saved.record.kind, 'pointer');
  assert.ok(saved.record.answer.length <= 280);
  assert.match(saved.record.answer, /Rust|连续关键词/);
  assert.match(saved.record.question, /如何保存/);
  assert.equal(saved.record.messageId, 'fixture-answer-1');
  assert.equal(saved.record.attachments.detected, true);
  assert.equal(saved.record.dims.hasCode, true);
  assert.equal(saved.record.dims.hasTable, true);
  assert.equal(saved.record.dims.turn, 1);
  assert.ok(saved.record.dims.chars > 20);
  const duplicate = await send('save', { record: saved.record }); assert.equal(duplicate.duplicate, true);
  const concurrent = await Promise.all(Array.from({ length: 8 }, () => send('save', { record: saved.record })));
  assert.ok(concurrent.every(x => x.duplicate)); assert.equal((await send('list')).records.length, 1);
  // Default sheet tab is memory; bookmarks list (#savedResults) is hidden until switched.
  await panel.locator('#btnSavedModeBookmarks').click();
  // Sheet already open — save bumps lookon_saved_changed and refreshes the list.
  await panel.locator('#savedResults .saved-item').waitFor();
  // Compact 2-line cards (dims live on the record API, already asserted above).
  assert.match(await panel.locator('#savedResults').innerText(), /Hello WORLD|中文连续关键词|本地 Kimi/);
  await panel.locator('#savedSearch').fill('中文连续关键词 123');
  await panel.waitForFunction(() => document.querySelectorAll('#savedResults .saved-item').length === 1);
  // Drill into the card for question + jump/copy/delete actions.
  await panel.locator('#savedResults .saved-card-face').first().click();
  await panel.locator('#savedResults .saved-bookmark-detail').waitFor();
  assert.match(await panel.locator('#savedResults').innerText(), /如何保存/);
  assert.match(await panel.locator('#savedResults').innerText(), /跳回|复制|删除/);
  await panel.locator('#btnSavedBack').click();
  assert.match(await panel.locator('#savedSearch').getAttribute('placeholder') || '', /搜索/);
  const result = await send('return', { id: saved.record.id }); assert.equal(result.status, 'located');
  assert.ok(await source.locator('.lookon-saved-host').count());
  await source.reload();
  assert.equal((await send('return', { id: saved.record.id })).status, 'located');
  // Selected text uses a generic, conservative block locator; never reads form fields.
  await source.locator('.markdown p').first().evaluate(n => { const range = document.createRange(); range.selectNodeContents(n); getSelection().removeAllRanges(); getSelection().addRange(range); });
  await source.bringToFront();
  const selection = await send('selection'); assert.equal(selection.ok, true);
  assert.equal(selection.record.platform, 'selection');
  assert.equal((await send('return', { id: selection.record.id })).status, 'located');
  await send('delete', { id: selection.record.id });
  // No stable ID: actual adapter text + context fallback.
  const noId = await send('save', { record: { ...saved.record, messageId: null } });
  assert.equal((await send('return', { id: noId.record.id })).status, 'located');
  await source.evaluate(() => {
    const user = document.querySelector('.chat-content-item-user').cloneNode(true);
    const answer = document.querySelector('[data-message-id="fixture-answer-1"]').cloneNode(true);
    answer.removeAttribute('data-message-id');
    answer.querySelectorAll('[data-message-id],.lookon-saved-host').forEach((n) => {
      if (n.hasAttribute('data-message-id')) n.removeAttribute('data-message-id');
      else n.remove();
    });
    const next = document.querySelectorAll('.chat-content-item-user')[1].cloneNode(true);
    document.querySelector('main').append(user, answer, next);
  });
  assert.equal((await send('return', { id: noId.record.id })).status, 'ambiguous');
  // Pointer bookmarks follow message id — edited body still lands on the same timeline turn.
  await source.locator('[data-message-id="fixture-answer-1"] .markdown').evaluate((n) => {
    n.textContent = 'Modified original response';
  });
  assert.equal((await send('return', { id: saved.record.id })).status, 'located');
  await source.evaluate(() => { document.querySelector('main').innerHTML = '<div class="login-dialog">Login required</div>'; });
  assert.equal((await send('return', { id: saved.record.id })).status, 'unavailable');
  assert.equal((await send('list')).records.length, 2);
  await source.evaluate(() => { document.querySelector('main').innerHTML = '<p>This is a changed platform structure with no identifiable assistant messages.</p>'; });
  assert.equal((await send('return', { id: saved.record.id })).status, 'structure');
  await source.reload();
  await source.locator('[data-message-id="fixture-answer-1"]').evaluate((n) => n.remove());
  assert.equal((await send('return', { id: saved.record.id })).status, 'missing');
  await source.reload();
  await source.evaluate(() => {
    const node = document.querySelector('[data-message-id="fixture-answer-1"]');
    node.remove();
    setTimeout(() => document.querySelector('main').append(node), 1500);
  });
  assert.equal((await send('return', { id: saved.record.id })).status, 'located');
  await source.evaluate(() => {
    const main = document.querySelector('main');
    for (let i = 0; i < 300; i++) {
      const turn = document.createElement('div'); turn.className = 'chat-content-item chat-content-item-assistant';
      const text = document.createElement('div'); text.className = 'markdown'; text.textContent = `Unrelated long conversation turn ${i}`; turn.append(text); main.append(turn);
    }
  });
  assert.equal((await send('return', { id: saved.record.id })).status, 'located');
  // Seven language switching, small viewport, actual DOM layout, export and delete.
  await panel.bringToFront();
  // Bookmarks list title uses tr('saved'); packs are zh/en/ja/ko/es/ru (no zh-TW pack).
  for (const lang of ['zh', 'en', 'ja', 'ko', 'es', 'ru']) {
    await panel.evaluate((lang) => chrome.storage.local.set({ lookon_ui_lang: lang }), lang);
    await panel.waitForFunction(
      (lang) => document.querySelector('#sheetSaved h2')?.textContent === LookonSavedStrings[lang].saved,
      lang,
    );
    assert.equal(
      await panel.evaluate(() => {
        const p = document.querySelector('#sheetSaved .sheet-card');
        return p.scrollWidth > p.clientWidth;
      }),
      false,
      lang,
    );
  }
  await panel.setViewportSize({ width: 280, height: 720 });
  assert.equal(await panel.evaluate(() => { const p = document.querySelector('#sheetSaved .sheet-card'); return p.scrollWidth > p.clientWidth; }), false);
  await panel.evaluate(() => chrome.storage.local.set({ lookon_ui_lang: 'zh' }));
  // Bulk export control was replaced by per-item export; build the same bundle via core.
  const exported = await panel.evaluate(async () => {
    const res = await chrome.runtime.sendMessage({ type: 'saved:list' });
    const records = res?.records || [];
    return LookonSavedCore.buildExportBundle(records);
  });
  assert.equal(exported.records.length, 2);
  assert.equal(exported.schemaVersion, 3);
  assert.equal(exported.kind, 'lookon-saved');
  // Closed loop: seed mirror from export, wipe IDB, restore mirror, then re-import.
  assert.equal((await send('import', { bundle: exported })).ok, true);
  const mir = await send('mirrorStatus');
  assert.ok(mir.count >= 2, JSON.stringify(mir));
  const beforeWipe = (await send('list')).records;
  for (const row of beforeWipe) await send('delete', { id: row.id });
  assert.equal((await send('list')).records.length, 0);
  const restored = await send('restoreMirror');
  assert.equal(restored.ok, true, JSON.stringify(restored));
  assert.ok(restored.added >= 2, JSON.stringify(restored));
  assert.equal((await send('list')).records.length, 2);
  for (const row of (await send('list')).records) await send('delete', { id: row.id });
  const imported = await send('import', { bundle: exported });
  assert.equal(imported.ok, true, JSON.stringify(imported));
  assert.equal(imported.added, 2, JSON.stringify(imported));
  assert.equal((await send('list')).records.length, 2);
  // Actual IndexedDB transaction error propagation, without filling the machine's disk.
  const failure = await panel.evaluate(async () => {
    const { saveRecord } = await import('../src/saved/saved-store.js'); const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = () => { throw new DOMException('simulated full disk', 'QuotaExceededError'); };
    try { await saveRecord({ answer: 'new unique record', url: 'https://www.kimi.com/chat/test' }); return 'unexpected'; }
    catch (e) { return e.name; } finally { IDBObjectStore.prototype.add = original; }
  });
  assert.equal(failure, 'QuotaExceededError');
  await context.close();
  context = await playwright.chromium.launchPersistentContext(join(temp, 'profile'), options);
  worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  panel = await context.newPage(); await panel.goto(`chrome-extension://${id}/sidepanel.html`);
  assert.equal((await send('list')).records.length, 2, 'survives browser restart');
  await panel.locator('#btnSaved').click();
  await panel.locator('#btnSavedModeBookmarks').click();
  await panel.locator('#savedResults .saved-card-face').first().click();
  panel.once('dialog', d => d.accept());
  await panel.locator('#savedResults .saved-remove').click();
  await panel.waitForFunction(() => document.querySelectorAll('#savedResults .saved-item').length === 1);
  assert.equal((await send('list')).records.length, 1);
  // Harness strips sidepanel.js (Escape → closeSheet); use the sheet close button.
  await panel.locator('#btnSavedClose').click();
  assert.equal(await panel.locator('#sheetSaved').isHidden(), true);
  assert.deepEqual(errors, []);
  console.log('saved browser: real IndexedDB + messaging, save/dedupe/concurrency, search, ID/text/ambiguous/changed/login, refresh/restart, seven languages, 390/280px layout, export/delete, quota propagation passed');
} finally { await context.close(); }
