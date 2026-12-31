import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync(new URL('../src/forum-video/forum-video-background.js', import.meta.url), 'utf8');
const parser = vm.runInNewContext(src.slice(src.indexOf('function decodeJsonString('), src.indexOf('async function ensureVideoRules(')) + '\nparseXhsNote');
const id = '1234567890abcdef12345678';
const other = 'abcdef1234567890abcdef12';
const note = (noteId, masterUrl) => ({ noteId, type: 'video', video: { masterUrl } });
const html = '<script>window.__INITIAL_STATE__=' + JSON.stringify({
  note: { noteDetailMap: {
    [other]: { note: note(other, 'https://example.test/wrong') },
    [id]: { note: note(id, 'https://example.test/right') },
  } },
}) + '</script>';
assert.equal(parser(html, id).videoUrl, 'https://example.test/right');
assert.equal(parser(html, '000000000000000000000000'), null);
assert.equal(parser('<html>login</html>', id), null);
assert.equal(parser('<script>__INITIAL_STATE__=' + JSON.stringify({ noteData: note(id, 'https://example.test/legacy') }) + '</script>', id).videoUrl, 'https://example.test/legacy');
console.log('XHS target note state checks passed');
