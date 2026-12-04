/** Self-check: page_text URL normalize (silent path still uses this match). */
import assert from 'node:assert/strict';

function normalizePageTextUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    u.hash = '';
    let path = u.pathname || '/';
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    u.pathname = path;
    return u.toString();
  } catch {
    return String(url || '')
      .trim()
      .replace(/\/+$/, '')
      .split('#')[0];
  }
}

assert.equal(
  normalizePageTextUrl('https://www.infoq.cn/article/demo/'),
  normalizePageTextUrl('https://www.infoq.cn/article/demo')
);
assert.equal(
  normalizePageTextUrl('https://a.com/x#frag'),
  'https://a.com/x'
);
assert.notEqual(
  normalizePageTextUrl('https://a.com/x'),
  normalizePageTextUrl('https://a.com/y')
);

function originPatternFromUrl(url) {
  const u = new URL(String(url || '').trim());
  if (!/^https?:$/i.test(u.protocol)) throw new Error('invalid_url');
  return `${u.protocol}//${u.hostname}/*`;
}
assert.equal(
  originPatternFromUrl('https://www.36kr.com/p/123'),
  'https://www.36kr.com/*'
);
assert.notEqual(
  originPatternFromUrl('https://www.36kr.com/p/1'),
  '*://*/*'
);
assert.equal(
  originPatternFromUrl('https://www.36kr.com/p/1'),
  'https://www.36kr.com/*'
);
assert.notEqual('https://*/*', '*://*/*');

function extractEmbeddedFromHtml(html) {
  const raw = String(html || '');
  let best = '';
  const consider = (rawVal) => {
    const asText = String(rawVal || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (asText.length > best.length) best = asText;
  };
  const ldRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = ldRe.exec(raw))) {
    try {
      const data = JSON.parse(m[1].trim());
      if (data && data.articleBody) consider(data.articleBody);
    } catch {
      /* ignore */
    }
  }
  return { text: best };
}
const emb = extractEmbeddedFromHtml(
  `<html><script type="application/ld+json">{"@type":"Article","articleBody":"${'正文测试字'.repeat(20)}"}</script></html>`
);
assert.ok(emb.text.length >= 80);

function markdownImagesToHtml(md) {
  return String(md || '').replace(
    /!\[([^\]]*)\]\(\s*(https?:\/\/[\s\S]*?)\s*\)/g,
    (_, alt, src) => {
      const href = String(src).replace(/\s+/g, '');
      return `<img src="${href}" alt="${alt}">`;
    }
  );
}
const mdImg = markdownImagesToHtml(
  '![Image 1](https://img.36krcdn.com/hsossms/20261121/v2_abc\n?x-oss-process=image/format,jpg)'
);
assert.match(mdImg, /<img src="https:\/\/img\.36krcdn\.com\/hsossms\/20261121\/v2_abc\?x-oss-process=image\/format,jpg"/);
assert.doesNotMatch(mdImg, /!\[/);
console.log('test-page-text-url: ok');
