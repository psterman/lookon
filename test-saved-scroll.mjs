/** Minimal check for ChatGPT-style reverse scroller offset math + timeline order/merge.
 * node extensions/lookon/test-saved-scroll.mjs
 */
import assert from 'node:assert/strict';

function scrollRange(scrollHeight, clientHeight) {
  return Math.max(0, scrollHeight - clientHeight);
}

function toPhysical(logicalTop, scrollHeight, clientHeight, reverse) {
  const range = scrollRange(scrollHeight, clientHeight);
  if (!reverse) return Math.max(0, Math.min(range, logicalTop));
  return Math.min(0, Math.max(-range, logicalTop - range));
}

function toLogical(scrollTop, scrollHeight, clientHeight, reverse) {
  const range = scrollRange(scrollHeight, clientHeight);
  return reverse ? scrollTop + range : scrollTop;
}

function normBlob(s) {
  return String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function candidateKey(c) {
  if (c?.messageId && String(c.messageId).length >= 8) return `id:${c.messageId}`;
  if (Number.isInteger(c?.outlineIndex) && c.outlineIndex >= 0) {
    return `ol:${c.outlineIndex}:${normBlob(c?.question).slice(0, 40)}`;
  }
  if (Number.isFinite(c?.turnIndex) && c.turnIndex >= 0) {
    return `ti:${c.turnIndex}:${normBlob(c?.question).slice(0, 40)}`;
  }
  if (Number.isInteger(c?.order) && c.order >= 0 && normBlob(c?.question).length >= 2) {
    return `or:${c.order}:${normBlob(c?.question).slice(0, 40)}`;
  }
  const q = normBlob(c?.question).slice(0, 64);
  if (q.length >= 2) return `q:${q}`;
  return `t:${normBlob(c?.text).slice(0, 48)}`;
}

function chronoCompare(a, b, reverse) {
  if (Number.isFinite(a.outlineIndex) && Number.isFinite(b.outlineIndex) && a.outlineIndex !== b.outlineIndex) {
    return a.outlineIndex - b.outlineIndex;
  }
  if (Number.isFinite(a.turnIndex) && Number.isFinite(b.turnIndex) && a.turnIndex !== b.turnIndex) {
    return a.turnIndex - b.turnIndex;
  }
  const ao = a.order ?? 0;
  const bo = b.order ?? 0;
  return reverse ? bo - ao : ao - bo;
}

function sortTimeline(list, reverse = false) {
  return list.slice().sort((a, b) => chronoCompare(a, b, reverse));
}

function mergeMountedWindow(accum, mounted, reverse) {
  const win = sortTimeline(
    (mounted || [])
      .map((c) => {
        const key = candidateKey(c);
        if (!key || key === 'q:' || key === 't:') return null;
        return { ...c, key };
      })
      .filter(Boolean),
    reverse,
  );
  if (!win.length) return accum;
  if (!accum.length) return win;

  const indexByKey = new Map(accum.map((c, i) => [c.key, i]));
  const matched = win.map((c) => (indexByKey.has(c.key) ? indexByKey.get(c.key) : -1));
  const hasAnchor = matched.some((i) => i >= 0);

  const refresh = (prev, live) => ({
    ...prev,
    question: live.question || prev.question,
    messageId: live.messageId || prev.messageId,
    turnIndex: Number.isFinite(live.turnIndex) ? live.turnIndex : prev.turnIndex,
    outlineIndex: Number.isFinite(live.outlineIndex) ? live.outlineIndex : prev.outlineIndex,
    key: prev.key,
  });

  if (!hasAnchor) {
    const first = win[0];
    const lastKnown = accum[accum.length - 1];
    const firstKnown = accum[0];
    const newer =
      Number.isFinite(first.turnIndex) &&
      Number.isFinite(lastKnown.turnIndex) &&
      first.turnIndex > lastKnown.turnIndex;
    const older =
      Number.isFinite(first.turnIndex) &&
      Number.isFinite(firstKnown.turnIndex) &&
      first.turnIndex < firstKnown.turnIndex;
    if (older && !newer) return [...win, ...accum];
    return [...accum, ...win];
  }

  const next = accum.map((c) => ({ ...c }));
  const insertBefore = new Map();
  let lastAnchor = -1;
  const beforeFirst = [];

  win.forEach((live, i) => {
    const knownIdx = matched[i];
    if (knownIdx >= 0) {
      next[knownIdx] = refresh(next[knownIdx], live);
      lastAnchor = knownIdx;
      return;
    }
    if (lastAnchor < 0) beforeFirst.push(live);
    else {
      const bag = insertBefore.get(lastAnchor) || [];
      bag.push(live);
      insertBefore.set(lastAnchor, bag);
    }
  });

  const out = [];
  if (beforeFirst.length) out.push(...beforeFirst);
  next.forEach((marker, index) => {
    out.push(marker);
    const bag = insertBefore.get(index);
    if (bag) out.push(...bag);
  });
  return out;
}

function questionMatches(stored, needle) {
  const q = String(stored || '').replace(/\s+/g, ' ').trim();
  const n = String(needle || '').replace(/\s+/g, ' ').trim();
  if (!q || !n || n.length < 2) return false;
  if (q === n) return true;
  if (n.length < 12) return false;
  if (q.startsWith(n) || n.startsWith(q)) return true;
  const slice = Math.min(40, n.length, q.length);
  return q.includes(n.slice(0, slice)) || n.includes(q.slice(0, slice));
}

function mergeOutlineWithLive(outline, liveList) {
  if (!outline?.length) return liveList || [];
  const used = new Set();
  const coveredByOutline = (c) => {
    const q = normBlob(c?.question);
    return outline.some((p) => {
      if (c?.messageId && p.messageId && c.messageId === p.messageId) return true;
      if (Number.isInteger(c?.outlineIndex) && c.outlineIndex === p.outlineIndex) return true;
      const pq = normBlob(p.question);
      if (q && pq && q === pq) return true;
      if (!p.attachmentOnly && pq.length >= 12 && questionMatches(c?.question, p.question)) return true;
      return false;
    });
  };
  const ordered = outline.map((p) => {
    let hitIdx = (liveList || []).findIndex((c, i) => {
      if (used.has(i)) return false;
      if (p.messageId && c.messageId && p.messageId === c.messageId) return true;
      return normBlob(c.question) === normBlob(p.question);
    });
    if (hitIdx < 0) {
      hitIdx = (liveList || []).findIndex(
        (c, i) =>
          !used.has(i) &&
          !p.attachmentOnly &&
          p.question.length >= 12 &&
          questionMatches(c.question, p.question),
      );
    }
    if (hitIdx >= 0) {
      used.add(hitIdx);
      const hit = liveList[hitIdx];
      return {
        ...hit,
        outlineIndex: p.outlineIndex,
        question: hit.question || p.question,
        messageId: p.messageId || hit.messageId,
      };
    }
    return {
      question: p.question,
      text: '',
      messageId: p.messageId,
      outlineIndex: p.outlineIndex,
      pending: true,
      node: null,
    };
  });
  (liveList || []).forEach((c, i) => {
    if (used.has(i)) return;
    if (coveredByOutline(c)) return;
    ordered.push(c);
  });
  return ordered;
}

function partsToText(parts) {
  if (!Array.isArray(parts)) return typeof parts === 'string' ? parts : '';
  return parts
    .map((p) => {
      if (typeof p === 'string') return p;
      if (p && typeof p === 'object') {
        if (typeof p.text === 'string') return p.text;
        if (typeof p.content === 'string') return p.content;
        if (typeof p.input_text === 'string') return p.input_text;
        if (Array.isArray(p.parts)) return partsToText(p.parts);
        if (Array.isArray(p.content)) return partsToText(p.content);
      }
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

// Normal scroller: logical === physical.
assert.equal(toPhysical(120, 1000, 400, false), 120);
assert.equal(toLogical(120, 1000, 400, false), 120);

// column-reverse: newest at scrollTop 0, oldest at -range.
const range = scrollRange(1000, 400);
assert.equal(range, 600);
assert.equal(toPhysical(0, 1000, 400, true), -600); // conversation start
assert.equal(toPhysical(600, 1000, 400, true), 0); // newest
assert.equal(toLogical(-600, 1000, 400, true), 0);
assert.equal(toLogical(0, 1000, 400, true), 600);

const mid = 240;
const phys = toPhysical(mid, 1000, 400, true);
assert.equal(toLogical(phys, 1000, 400, true), mid);

// Native turn ids win.
const byTurn = sortTimeline([
  { question: 'third', turnIndex: 4, order: 0 },
  { question: 'first', turnIndex: 0, order: 2 },
  { question: 'second', turnIndex: 2, order: 1 },
]);
assert.deepEqual(
  byTurn.map((c) => c.question),
  ['first', 'second', 'third'],
);

// Reverse DOM order (ChatGPT): adapter order 0 = newest → chrono flips it.
const byReverse = sortTimeline(
  [
    { question: 'newest', order: 0 },
    { question: 'mid', order: 1 },
    { question: 'oldest', order: 2 },
  ],
  true,
);
assert.deepEqual(
  byReverse.map((c) => c.question),
  ['oldest', 'mid', 'newest'],
);

// Overlapping windows stitch into one chronological list.
let accum = mergeMountedWindow(
  [],
  [
    { question: 'A', messageId: 'msgid-aaa1', turnIndex: 0 },
    { question: 'B', messageId: 'msgid-bbb2', turnIndex: 1 },
  ],
  false,
);
accum = mergeMountedWindow(
  accum,
  [
    { question: 'B', messageId: 'msgid-bbb2', turnIndex: 1 },
    { question: 'C', messageId: 'msgid-ccc3', turnIndex: 2 },
  ],
  false,
);
assert.deepEqual(
  accum.map((c) => c.question),
  ['A', 'B', 'C'],
);

// Outline order beats scrambled live window order.
const outlined = mergeOutlineWithLive(
  [
    { question: '第一轮长问题', outlineIndex: 0, messageId: 'msgid-aaa1' },
    { question: '你看看', outlineIndex: 1, messageId: 'msgid-bbb2' },
    { question: '中间轮', outlineIndex: 2, messageId: 'msgid-ccc3' },
  ],
  [
    { question: '你看看', order: 0 },
    { question: '第一轮长问题', order: 1 },
    { question: '中间轮', order: 2 },
  ],
);
assert.deepEqual(
  outlined.map((c) => c.question),
  ['第一轮长问题', '你看看', '中间轮'],
);

// Unmounted outline turn must still appear (was the "漏了一条" bug).
const withGap = mergeOutlineWithLive(
  [
    { question: '第一轮', outlineIndex: 0, messageId: 'msgid-11111111' },
    { question: '漏掉的一轮', outlineIndex: 1, messageId: 'msgid-22222222' },
    { question: '最新一轮', outlineIndex: 2, messageId: 'msgid-33333333' },
  ],
  [
    { question: '第一轮', messageId: 'msgid-11111111' },
    { question: '最新一轮', messageId: 'msgid-33333333' },
  ],
);
assert.equal(withGap.length, 3);
assert.equal(withGap[1].question, '漏掉的一轮');
assert.equal(withGap[1].pending, true);

// Live rows with assistant messageIds must not stack as extra rail dots.
const noDup = mergeOutlineWithLive(
  [
    { question: '第一轮很长的用户提问内容', outlineIndex: 0, messageId: 'user-aaaaaaaa' },
    { question: '第二轮很长的用户提问内容', outlineIndex: 1, messageId: 'user-bbbbbbbb' },
    { question: '第三轮很长的用户提问内容', outlineIndex: 2, messageId: 'user-cccccccc' },
  ],
  [
    { question: '第一轮很长的用户提问内容', messageId: 'asst-11111111' },
    { question: '第二轮很长的用户提问内容', messageId: 'asst-22222222' },
    { question: '第三轮很长的用户提问内容', messageId: 'asst-33333333' },
  ],
);
assert.equal(noDup.length, 3);
assert.equal(noDup[0].messageId, 'user-aaaaaaaa');

// Brand-new streaming turn (not in outline) may still append once.
const withStream = mergeOutlineWithLive(
  [{ question: '已有很长的用户提问内容', outlineIndex: 0, messageId: 'user-aaaaaaaa' }],
  [
    { question: '已有很长的用户提问内容', messageId: 'asst-11111111' },
    { question: '全新流式提问还没进目录', messageId: 'asst-99999999' },
  ],
);
assert.equal(withStream.length, 2);
assert.equal(withStream[1].question, '全新流式提问还没进目录');

// Multimodal parts still yield text.
assert.equal(partsToText(['hello', { text: ' world' }]), 'hello\n world');
assert.equal(partsToText([{ content: '图注' }, { content_type: 'image_asset_pointer' }]), '图注');
assert.equal(partsToText([{ input_text: '短问' }]), '短问');
assert.equal(partsToText([{ parts: ['嵌套', { text: '段' }] }]), '嵌套\n段');

// Outline index keys beat bare question text (prevents collapsing two similar turns).
assert.equal(
  candidateKey({ question: '同一句', outlineIndex: 1 }),
  'ol:1:同一句',
);
assert.notEqual(
  candidateKey({ question: '同一句', outlineIndex: 1 }),
  candidateKey({ question: '同一句', outlineIndex: 2 }),
);

// Repeat prompts get distinct keys via turnIndex / messageId.
assert.notEqual(
  candidateKey({ question: '继续', turnIndex: 0 }),
  candidateKey({ question: '继续', turnIndex: 3 }),
);
assert.notEqual(
  candidateKey({ question: '继续', messageId: 'msgid-11111111' }),
  candidateKey({ question: '继续', messageId: 'msgid-22222222' }),
);

assert.equal(questionMatches('你看看', '你看看'), true);
assert.equal(questionMatches('你看看，我是一个ai助手，用户打开页面可以自动解读', '你看看'), false);
assert.equal(
  questionMatches(
    '我的模式是：打开一次 AI 侧边栏后，后续切换网页也会自动解读',
    '我的模式是：打开一次 AI 侧边栏后，后续切换网页也会自动解读',
  ),
  true,
);

console.log('saved scroll: reverse/normal offset math + order/merge passed');
