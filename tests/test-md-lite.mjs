import assert from 'node:assert/strict';
import { renderMarkdownLite } from '../src/shared/md-lite.js';

const table = renderMarkdownLite('| A | B |\n| --- | --- |\n| 1 | 2 |');
assert.match(table, /<table class="md-table">/);
assert.match(table, /<th>A<\/th>/);
assert.match(table, /<td>1<\/td>/);

const img = renderMarkdownLite('see ![cat](https://example.com/a.png)');
assert.match(img, /<img class="md-img" src="https:\/\/example\.com\/a\.png"/);

const math = renderMarkdownLite('energy $E=mc^2$ and\n\n$$\nx^2\n$$');
assert.match(math, /<span class="md-math"[^>]*>E=mc\^2<\/span>/);
assert.match(math, /<div class="md-math-block"[^>]*>x\^2<\/div>/);

const bold = renderMarkdownLite('**hello** and `code`');
assert.match(bold, /<strong>hello<\/strong>/);
assert.match(bold, /<code>code<\/code>/);

console.log('md-lite: tables, images, math, inline passed');
