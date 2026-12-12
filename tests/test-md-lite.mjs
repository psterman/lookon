import assert from 'node:assert/strict';
import '../src/shared/md-lite.js';

const { renderMarkdownLite, normalizeMarkdownSource } = globalThis.LookonMdLite;

const table = renderMarkdownLite('| A | B |\n| --- | --- |\n| 1 | 2 |');
assert.match(table, /<table class="md-table">/);
assert.match(table, /<th>A<\/th>/);
assert.match(table, /<td>1<\/td>/);

const img = renderMarkdownLite('see ![cat](https://example.com/a.png)');
assert.match(img, /<img class="md-img" src="https:\/\/example\.com\/a\.png"/);

const math = renderMarkdownLite('energy $E=mc^2$ and\n\n$$\nx^2\n$$');
assert.match(math, /<span class="md-math"[^>]*>E=mc\^2<\/span>/);
assert.match(math, /<div class="md-math-block"[^>]*>x\^2<\/div>/);
assert.equal(typeof globalThis.LookonMdLite.enhanceMath, 'function');
assert.equal(typeof globalThis.LookonMdLite.renderMarkdownLiteInto, 'function');
assert.equal(typeof globalThis.LookonMdLite.loadKatex, 'function');

const bold = renderMarkdownLite('**hello** and `code`');
assert.match(bold, /<strong>hello<\/strong>/);
assert.match(bold, /<code>code<\/code>/);

// Timed cues must stay one row each (not joined into a single <p>).
const cues = renderMarkdownLite('[00:00] 第一句\n[00:02] 第二句\n[00:30] 第三句');
assert.equal((cues.match(/class="md-cue"/g) || []).length, 3);
assert.match(cues, /\[00:00\].*第一句/);
assert.match(cues, /\[00:30\].*第三句/);
assert.doesNotMatch(cues, /第一句 第二句/);

// Video digest JSON → readable markdown sections, not a code fence.
const digest = renderMarkdownLite(
  JSON.stringify({
    summary: '本视频讲兰博基尼挑战',
    chapters: [{ title: '开场', time: '00:00' }, { title: '嘉宾', time: 65 }],
    key_points: ['要点甲', '要点乙'],
    key_quotes: [
      { text: '我会带着惊喜等你们', time: '00:30' },
      { text: '如果由我做主', time: '30:00' },
    ],
  }),
);
assert.match(digest, /<h2>概要<\/h2>/);
assert.match(digest, /本视频讲兰博基尼挑战/);
assert.match(digest, /<h2>章节<\/h2>/);
assert.match(digest, /\[00:00\].*开场/);
assert.match(digest, /\[01:05\].*嘉宾/);
assert.match(digest, /<h2>金句<\/h2>/);
assert.match(digest, /\[00:30\].*我会带着惊喜等你们/);
assert.doesNotMatch(digest, /<pre><code>/);

// Bare key_quotes array → cue lines
const quotesOnly = normalizeMarkdownSource(
  '[{"text":"你好","time":"00:01"},{"text":"世界","time":65}]',
);
assert.match(quotesOnly, /^\[00:01\] 你好\n\[01:05\] 世界$/);

// Generic non-overview JSON still pretty-fenced
const generic = renderMarkdownLite('{"foo":1,"bar":[2]}');
assert.match(generic, /<pre><code>/);
assert.match(generic, /&quot;foo&quot;/);

// Apple TV–shaped digest with Gemini preamble + fenced JSON must not stay a code dump.
const appleTv = {
  summary: 'Apple TV 4K 第四代重点升级。',
  chapters: [
    { title: '开箱与价格', time: '00:00' },
    { title: '硬件升级', time: '00:07' },
  ],
  key_points: ['A19 芯片', '8GB 内存', 'Wi-Fi 7'],
  key_quotes: [{ text: 'This is the biggest upgrade yet', time: '01:12' }],
};
const geminiPreamble = renderMarkdownLite(
  '以下是整理结果：\n\n```json\n' + JSON.stringify(appleTv, null, 2) + '\n```\n\n希望对你有帮助。',
);
assert.match(geminiPreamble, /<h2>概要<\/h2>/);
assert.match(geminiPreamble, /Apple TV 4K/);
assert.match(geminiPreamble, /<h2>章节<\/h2>/);
assert.match(geminiPreamble, /开箱与价格/);
assert.match(geminiPreamble, /<h2>要点<\/h2>/);
assert.match(geminiPreamble, /A19/);
assert.match(geminiPreamble, /<h2>金句<\/h2>/);
assert.doesNotMatch(geminiPreamble, /<pre><code>/);

// One-level wrapper + trailing comma / smart quotes
const wrapped = normalizeMarkdownSource(
  '整理如下：{"data":{"summary":"概要甲","chapters":[{"title":"一","time":"00:01",}],"key_points":["点"],"key_quotes":[]}}',
);
assert.match(wrapped, /## 概要/);
assert.match(wrapped, /概要甲/);
assert.match(wrapped, /## 章节/);
assert.doesNotMatch(wrapped, /^```json/);

// CN agent patterns: bold headers, tight lists, blockquotes, CJK line breaks.
const cn = renderMarkdownLite(
  [
    '先说结论：**该做**，但别做错量级。',
    '',
    '**方案 A:改插线板位置(用桌边夹/桌下挂架)**——桌子侧面装个夹式排插',
    '**方案 B:3D打印支架+延长线**——支架把充电器抬高',
    '**方案 C:退货/转转出，换桌面充**——最干净',
    '',
    '> 这是设计取舍',
    '',
    '1.第一点',
    '2.第二点',
    '•无需空格的圆点',
    '·中点列表',
  ].join('\n'),
);
assert.match(cn, /<strong>该做<\/strong>/);
assert.match(cn, /<strong>方案 A:改插线板位置/);
assert.doesNotMatch(cn, /\*\*方案 A/);
assert.match(cn, /<blockquote>/);
assert.match(cn, /<ol>/);
assert.match(cn, /<ul>/);
assert.match(cn, /第一点/);
assert.match(cn, /无需空格的圆点/);
assert.match(cn, /中点列表/);
// Standalone bold lines should not be space-glued into one wall.
assert.match(cn, /方案 A[\s\S]*方案 B/);

// Recover ATX headings smashed into one paragraph (Claude API normBlob / copy).
const smashed = renderMarkdownLite(
  '先买显示器。 ## 2月购买时机分析 二月更合适。 - 红米4K - Dell UltraSharp',
);
assert.match(smashed, /<h2>2月购买时机分析<\/h2>/);
assert.match(smashed, /<ul>/);
assert.match(smashed, /红米4K/);
assert.doesNotMatch(smashed, /## 2月/);

// One-line / broken Qwen fences: ``config.py pythonDASHSCOPE… ``
const qwenFence = renderMarkdownLite(
  "``config.py pythonDASHSCOPE_API_KEY = 'sk-x' DASHSCOPE_MODEL = 'qwen-plus' ``",
);
assert.match(qwenFence, /<pre><code>/);
assert.match(qwenFence, /DASHSCOPE_API_KEY/);
assert.doesNotMatch(qwenFence, /pythonDASHSCOPE/);
assert.doesNotMatch(qwenFence, /``config\.py/);

// ``url`` must not leave stray backticks (CommonMark double-tick spans).
const dblUrl = renderMarkdownLite(
  '完整路径：``https://coding.dashscope.aliyuncs.com/v1/chat/completions``。',
);
assert.match(dblUrl, /<code>https:\/\/coding\.dashscope/);
assert.doesNotMatch(dblUrl, /`https:/);
assert.doesNotMatch(dblUrl, /completions`/);

// Long ``curl …`` → fence block, not leftover ticks.
const dblCurl = renderMarkdownLite(
  '``curl -X POST https://coding.dashscope.aliyuncs.com/v1/chat/completions \\ -H "Authorization: Bearer $KEY"``',
);
assert.match(dblCurl, /<pre><code>/);
assert.match(dblCurl, /curl -X POST/);
assert.doesNotMatch(dblCurl, /``/);

console.log('md-lite: tables, images, math, cues, overview, cn-md passed');
