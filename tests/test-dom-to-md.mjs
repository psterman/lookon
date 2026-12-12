/** node tests/test-dom-to-md.mjs */
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import '../src/saved/dom-to-md.js';

const { domToMarkdown, toSearchText } = globalThis.LookonDomToMd;
assert.ok(domToMarkdown);
assert.ok(toSearchText);

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let parseHTML;
try {
  ({ parseHTML } = require(join(root, '.tools/node_modules/linkedom/worker.js')));
} catch {
  console.log('test-dom-to-md: skip (no linkedom)');
  process.exit(0);
}

{
  const { document } = parseHTML(`<!doctype html><html><body>
    <article>
      <h2>Title</h2>
      <p>Hello <strong>world</strong> and <em>more</em>.</p>
      <ul><li>One</li><li>Two</li></ul>
      <blockquote><p>Quoted</p></blockquote>
      <pre><code class="language-js">const x = 1;</code></pre>
      <img alt="cat" src="https://example.com/a.png" />
      <span class="katex" data-latex="E=mc^2"><annotation encoding="application/x-tex">E=mc^2</annotation></span>
      <div class="katex-display" data-latex="x^2+y^2=z^2">
        <annotation encoding="application/x-tex">x^2+y^2=z^2</annotation>
      </div>
      <table>
        <tr><th>A</th><th>B</th></tr>
        <tr><td>1</td><td>2</td></tr>
      </table>
    </article>
  </body></html>`);
  const md = domToMarkdown(document.querySelector('article'));
  assert.match(md, /## Title/);
  assert.match(md, /\*\*world\*\*/);
  assert.match(md, /- One/);
  assert.match(md, /> Quoted/);
  assert.match(md, /```js[\s\S]*const x = 1/);
  assert.match(md, /!\[cat\]\(https:\/\/example\.com\/a\.png\)/);
  assert.match(md, /\$E=mc\^2\$/);
  assert.match(md, /\$\$[\s\S]*x\^2\+y\^2=z\^2/);
  assert.match(md, /\| A \| B \|/);
}

{
  const search = toSearchText(
    '## Newton\n\nSee $$E=mc^2$$ and `code` plus [link](https://x.test) and ![img](https://x.test/a.png)\n\n```js\nfoo()\n```',
  );
  assert.match(search, /Newton/);
  assert.match(search, /E=mc\^2/);
  assert.match(search, /code/);
  assert.match(search, /link/);
  assert.match(search, /img/);
  assert.match(search, /foo\(\)/);
  assert.doesNotMatch(search, /##/);
  assert.doesNotMatch(search, /\$\$/);
  assert.doesNotMatch(search, /```/);
  assert.doesNotMatch(search, /https:\/\//);
}

console.log('test-dom-to-md: ok');
