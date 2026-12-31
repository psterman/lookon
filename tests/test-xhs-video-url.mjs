import assert from 'node:assert/strict';
import '../src/forum-vdir/forum-vdir-parse.js';

const extract = globalThis.LookonForumVdirParse.xhsVideoUrl;
const doc = (video, html = '', source = null) => ({
  querySelector: (selector) => selector === 'video' ? video : source,
  documentElement: { innerHTML: html },
});
assert.equal(extract(doc({ src: 'blob:page/player' },
  String.raw`{"masterUrl": "https:\u002F\u002Fcdn.example/video?id=1\u0026token=abc"}`)),
  'https://cdn.example/video?id=1&token=abc');
assert.equal(extract(doc({ src: '', currentSrc: 'https://cdn.example/current' })),
  'https://cdn.example/current');
assert.equal(extract(doc(null, '', { src: 'https://cdn.example/source' })),
  'https://cdn.example/source');
assert.equal(extract(doc({ src: 'blob:page/player' })), '');
assert.equal(extract(doc(null, '{"masterUrl":"javascript:alert(1)"}')), '');
console.log('XHS video URL regression checks passed');
