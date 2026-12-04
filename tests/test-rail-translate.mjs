/**
 * Unit checks for free rail-translate helpers (Google gtx parse + likely-target + pack).
 */
import assert from 'node:assert/strict';

function parseGoogleTranslatePayload(data) {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return '';
  return data[0]
    .map((part) => (Array.isArray(part) && part[0] != null ? String(part[0]) : ''))
    .join('')
    .trim();
}

function railTextLikelyTarget(text, target) {
  const t = String(text || '').trim();
  if (!t) return true;
  const han = (t.match(/[\u4e00-\u9fff]/g) || []).length;
  const hiraKata = (t.match(/[\u3040-\u30ff]/g) || []).length;
  const hangul = (t.match(/[\uac00-\ud7af]/g) || []).length;
  const cyr = (t.match(/[\u0400-\u04ff]/g) || []).length;
  const latin = (t.match(/[A-Za-z]/g) || []).length;
  const tl = String(target || '').toLowerCase();
  if (tl.startsWith('zh')) return han >= 2 && han >= Math.max(1, latin);
  if (tl === 'ja') return han + hiraKata >= 2 && latin < han + hiraKata;
  if (tl === 'ko') return hangul >= 2 && latin < hangul;
  if (tl === 'ru') return cyr >= 2 && latin < cyr;
  if (tl === 'en' || tl === 'es') return latin >= 4 && han === 0 && hangul === 0 && cyr === 0;
  return false;
}

function packRailTranslateMarked(items) {
  return items.map((it) => `[${it.i}] ${it.text}`).join('\n');
}

function unpackRailTranslateMarked(translated, fallbackItems) {
  const text = String(translated || '');
  const map = new Map();
  const re = /\[\s*(\d+)\s*\]\s*([^\[]*)/g;
  let m;
  while ((m = re.exec(text))) {
    const i = Number(m[1]);
    const zh = String(m[2] || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (Number.isFinite(i) && zh) map.set(i, zh);
  }
  if (map.size >= Math.max(1, Math.floor(fallbackItems.length * 0.5))) {
    return [...map.entries()].map(([i, zh]) => ({ i, zh }));
  }
  return [];
}

assert.equal(
  parseGoogleTranslatePayload([[['你好世界', 'Hello world', null, null, 10]], null, 'en']),
  '你好世界',
);
assert.equal(railTextLikelyTarget('这是中文字幕', 'zh-CN'), true);
assert.equal(railTextLikelyTarget('Hello everyone welcome', 'zh-CN'), false);

const items = [
  { i: 0, text: 'Hello' },
  { i: 3, text: 'World' },
];
assert.equal(packRailTranslateMarked(items), '[0] Hello\n[3] World');
assert.deepEqual(unpackRailTranslateMarked('[0] こんにちは\n[3] 世界', items), [
  { i: 0, zh: 'こんにちは' },
  { i: 3, zh: '世界' },
]);

console.log('test-rail-translate: ok');
