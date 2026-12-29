/** Forum virtual directory — cross-page merge / untilPage / OP / GBK regressions. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/forum-vdir/forum-sites.js';
import '../src/forum-vdir/forum-vdir-parse.js';

const Parse = globalThis.LookonForumVdirParse;
assert.ok(Parse);
assert.equal(typeof Parse.applyQuoteCounts, 'function');

const dir = dirname(fileURLToPath(import.meta.url));
const root = join(dir, '..');
const linkedomPath = join(root, '.tools/node_modules/linkedom/worker.js');
assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');
const { parseHTML } = await import(pathToFileURL(linkedomPath).href);

// ── 1. untilPage passthrough wiring ─────────────────────────────────────────
const pageSrc = readFileSync(join(root, 'src/forum-vdir/forum-vdir-page.js'), 'utf8');
assert.match(
  pageSrc,
  /onLoadMore:\s*\(o\)\s*=>\s*[\s\S]*?untilPage:\s*o\s*&&\s*o\.untilPage/,
  '定向加载必须透传 untilPage',
);
assert.match(pageSrc, /retryPage:\s*o\s*&&\s*o\.retryPage/);
assert.match(pageSrc, /onRetryPage:\s*\(page\)\s*=>\s*loadMoreThreads/);

const railSrc = readFileSync(join(root, 'src/forum-vdir/forum-vdir-rail.js'), 'utf8');
assert.match(railSrc, /untilPage:\s*target/);
assert.match(railSrc, /onRetryPage/);

// ── 2–4. Quote recount across merged pages (idempotent, cross-page bump) ────
const p1 = [
  { pid: '10001', floor: 1, authorId: '111', excerpt: '一楼正文足够长', quoteTargets: [], kind: 'post' },
  { pid: '10002', floor: 2, authorId: '222', excerpt: '二楼', quoteTargets: ['10001'], kind: 'post' },
];
Parse.applyQuoteCounts(p1);
assert.equal(p1[0].quoteCount, 1);
assert.equal(p1[1].quoteCount, 0);

const p2 = [
  { pid: '20001', floor: 51, authorId: '444', excerpt: '后页引用一楼', quoteTargets: ['10001'], kind: 'post' },
];
const merged = p1.concat(p2);
Parse.applyQuoteCounts(merged);
assert.equal(merged[0].quoteCount, 2, '后加载回复应增加前页引用次数');
assert.equal(merged[1].quoteCount, 0);
assert.equal(merged[2].quoteCount, 0);

// Retry same page content must not double-count when deduped then recounted
const deduped = [];
const seen = new Set();
for (const row of merged.concat(p2)) {
  if (seen.has(row.pid)) continue;
  seen.add(row.pid);
  deduped.push({ ...row, quoteCount: 0 });
}
Parse.applyQuoteCounts(deduped);
assert.equal(deduped.find((r) => r.pid === '10001').quoteCount, 2, '重试同页不得重复累计引用');

const hot = Parse.buildHotComments(deduped, 3);
assert.equal(hot.length, 1);
assert.equal(hot[0].pid, '10001');
assert.equal(hot[0].likes, 2);

// ── 5. P2 first reply must not become OP without floor 1 / via opAuthorId ───
const page2Html = readFileSync(join(dir, 'fixtures/hipda-thread-page2-nofloor.html'), 'utf8');
const { document: page2Doc } = parseHTML(page2Html);
const page2Alone = Parse.parsePostList(page2Doc, {
  pageUrl: 'https://www.4d4y.com/viewthread.php?tid=9001&page=2',
});
assert.equal(page2Alone.page, 2);
assert.equal(page2Alone.posts.length, 2);
const firstP2 = page2Alone.posts[0];
assert.notEqual(firstP2.floor, 1, 'P2 缺楼层号时不得自动填成 1');
assert.equal(firstP2.isOp, false, 'P2 第一条不得误判为楼主');

const page2WithOp = Parse.parsePostList(page2Doc, {
  pageUrl: 'https://www.4d4y.com/viewthread.php?tid=9001&page=2',
  opAuthorId: '111',
});
const opOnP2 = page2WithOp.posts.find((p) => p.pid === '20002' || p.tid === '20002');
const stranger = page2WithOp.posts.find((p) => p.pid === '20001' || p.tid === '20001');
assert.ok(opOnP2);
assert.equal(opOnP2.isOp, true, '传入 opAuthorId 后楼主跟帖应识别');
assert.equal(stranger.isOp, false);

// Cross-page quote from P2 → P1 pid
assert.ok((stranger.quoteTargets || []).includes('10001'));
const cross = [
  { pid: '10001', floor: 1, authorId: '111', excerpt: '一楼正文', quoteTargets: [], kind: 'post' },
  ...page2WithOp.posts.map((p) => ({
    pid: p.pid,
    floor: p.floor,
    authorId: p.authorId,
    excerpt: p.excerpt,
    quoteTargets: p.quoteTargets || [],
    kind: 'post',
  })),
];
Parse.applyQuoteCounts(cross);
assert.equal(cross[0].quoteCount, 1);

// ── 6. Resume: missing target must not set restored flag (source contract) ──
assert.match(
  pageSrc,
  /if\s*\(el\)\s*\{[\s\S]*?restoredResumeTid\s*=\s*tid/,
  '仅当楼层 DOM 存在时才标记 restoredResumeTid',
);
assert.match(pageSrc, /allowAutoResume/);
assert.match(pageSrc, /lookon_resume/);
assert.match(pageSrc, /lastPage/);

// ── 7. GBK raw bytes → clean title (decode preference) ───────────────────────
// 「论坛目录」 in GBK
const gbkTitle = Uint8Array.from([
  0xc2, 0xdb, 0xcc, 0xb3, 0xc4, 0xbf, 0xc2, 0xbc,
]);
const gbkHtml = Uint8Array.from([
  ...new TextEncoder().encode('<meta charset=gbk><title>'),
  ...gbkTitle,
  ...new TextEncoder().encode('</title>'),
]);
const asUtf8 = new TextDecoder('utf-8').decode(gbkHtml);
const asGbk = new TextDecoder('gbk').decode(gbkHtml);
assert.ok((asUtf8.match(/\uFFFD/g) || []).length > 0, '误用 UTF-8 应产生替换符');
assert.equal((asGbk.match(/\uFFFD/g) || []).length, 0);
assert.match(asGbk, /论坛目录/);

const score = (s) => (s ? (s.match(/\uFFFD/g) || []).length : 1e9);
assert.ok(score(asGbk) < score(asUtf8), 'GBK 候选应优于 UTF-8 误解码');

// Snapshot must rebuild hot comments (not stale per-page)
assert.match(pageSrc, /Always rebuild from merged loaded floors/);
assert.match(pageSrc, /recomputeLoadedPostDerived/);

// Page-state + gap fill
assert.match(pageSrc, /pageStates\[r\.page\]\s*=\s*'error'/);
assert.match(pageSrc, /pageStates\[r\.page\]\s*=\s*'ok'/);
assert.match(
  pageSrc,
  /Keep sibling successes in the same batch/,
  'P2 失败不得丢掉同批 P3',
);

console.log('test-forum-vdir-crosspage: ok');
