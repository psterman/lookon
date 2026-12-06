import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n', 'i18n.js'),
  'utf8',
);

function extract(id) {
  const needle = id === 'zh-TW' ? "'zh-TW':" : `\n  ${id}:`;
  const start = src.indexOf(needle);
  if (start < 0) return '';
  const i = src.indexOf('{', start);
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') {
      depth--;
      if (depth === 0) return src.slice(i, j + 1);
    }
  }
  return '';
}

function keysIn(block) {
  const set = new Set();
  const re = /^\s{4}([A-Za-z][A-Za-z0-9_]*):/gm;
  let m;
  while ((m = re.exec(block))) set.add(m[1]);
  return set;
}

const zh = keysIn(extract('zh'));
const en = keysIn(extract('en'));
const missEn = [...zh].filter((k) => !en.has(k)).sort();
console.log('zh', zh.size, 'en', en.size);
console.log('en missing', missEn.length);
console.log(missEn.join('\n'));
