/** Gemini DOM: nested query-text must not tile catalog titles. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const kimiSrc = readFileSync(join(dir, 'src/saved/saved-kimi.js'), 'utf8');
const gemSrc = readFileSync(join(dir, 'src/saved/saved-gemini.js'), 'utf8');
const gemHtml = readFileSync(join(dir, 'fixtures/saved-gemini.html'), 'utf8');

assert.match(gemSrc, /collapseTiledPrompt|query-text-line/);
assert.match(gemHtml, /query-text-line/);

const linkedomPath = join(dir, '.tools/node_modules/linkedom/worker.js');
assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');

const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
const { window, document } = parseHTML(gemHtml);
const box = {
  window,
  document,
  Node: window.Node,
  HTMLElement: window.HTMLElement,
  URL,
  location: {
    href: 'https://gemini.google.com/app/offline-test',
    pathname: '/app/offline-test',
  },
  globalThis: {},
};
box.globalThis = box;
vm.createContext(box);
vm.runInContext(kimiSrc, box, { filename: 'saved-kimi.js' });
vm.runInContext(gemSrc, box, { filename: 'saved-gemini.js' });

const list = box.LookonSavedAdapters.gemini.candidates(document);
assert.equal(list.length, 2);
assert.equal((list[0].question.match(/Chinese keywords/g) || []).length, 1, list[0].question);
assert.ok(!/^你说/.test(list[0].question), list[0].question);
assert.match(list[0].question, /Chinese keywords/);
assert.match(list[0].text, /Hello WORLD 123/);

console.log('saved gemini dom: ok');
