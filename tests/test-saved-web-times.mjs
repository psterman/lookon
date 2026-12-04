/**
 * Web outline / DOM candidate → memory message times (mirrors saved-page helpers).
 */
import assert from 'node:assert/strict';
import { parseSourceTimeMs, timesFromMessages } from '../src/saved/saved-memory-time.js';

function sourceTimeMs(value) {
  return parseSourceTimeMs(value);
}

function memoryMessagesFromCandidates(list) {
  const out = [];
  for (const c of list || []) {
    const turnBase = Number.isInteger(c.outlineIndex)
      ? c.outlineIndex
      : Number.isInteger(c.turnIndex)
        ? c.turnIndex
        : Number.isInteger(c.order)
          ? c.order
          : null;
    const base = turnBase != null ? turnBase * 2 : out.length;
    const q = String(c.question || '').trim();
    const mid = c.messageId ? String(c.messageId) : '';
    const pairExt = mid || (Number.isInteger(c.outlineIndex) ? `ol:${c.outlineIndex}` : null);
    const userTs = sourceTimeMs(c?.userCreatedAt ?? c?.createdAt ?? c?.create_time) || 0;
    const answerTs = sourceTimeMs(c?.answerCreatedAt ?? c?.answerCreateTime) || 0;
    if (q && q !== '[attachment]') {
      out.push({
        role: 'user',
        content: q,
        externalId: pairExt ? `${pairExt}:user` : null,
        turnIndex: base,
        ...(userTs ? { createdAt: userTs } : {}),
      });
    }
    if (!c.pending) {
      const a = String(c.text || c.answer || '').trim();
      if (a && a !== q) {
        const aCreated = answerTs || userTs || 0;
        out.push({
          role: 'assistant',
          content: a,
          externalId: pairExt ? `${pairExt}:assistant` : null,
          turnIndex: base + 1,
          ...(aCreated ? { createdAt: aCreated } : {}),
        });
      }
    }
  }
  return out;
}

// ChatGPT create_time is unix seconds.
const userSec = 1700000000;
const answerSec = 1700000120;
const msgs = memoryMessagesFromCandidates([
  {
    question: 'hello',
    answer: 'world',
    messageId: 'msg-1',
    outlineIndex: 0,
    userCreatedAt: userSec,
    answerCreatedAt: answerSec,
  },
]);
assert.equal(msgs.length, 2);
assert.equal(msgs[0].createdAt, userSec * 1000);
assert.equal(msgs[1].createdAt, answerSec * 1000);

const from = timesFromMessages(msgs);
assert.equal(from.createdAt, userSec * 1000);
assert.equal(from.lastActivityAt, answerSec * 1000);

// DOM datetime string on candidate.
const iso = '2024-06-01T12:00:00.000Z';
const domMsgs = memoryMessagesFromCandidates([
  {
    question: 'from-dom',
    text: 'reply',
    order: 0,
    createdAt: iso,
  },
]);
assert.equal(domMsgs[0].createdAt, Date.parse(iso));
assert.equal(domMsgs[1].createdAt, Date.parse(iso));

// Pending outline row: user only.
const pending = memoryMessagesFromCandidates([
  {
    question: 'pending-q',
    pending: true,
    userCreatedAt: userSec,
    outlineIndex: 2,
    messageId: 'p',
  },
]);
assert.equal(pending.length, 1);
assert.equal(pending[0].role, 'user');
assert.equal(pending[0].createdAt, userSec * 1000);

// Perplexity-style entry times (unix seconds).
assert.equal(parseSourceTimeMs(1700000000), 1700000000 * 1000);

// Seq counters must not become conversation times.
assert.equal(parseSourceTimeMs(1), 0);
assert.equal(parseSourceTimeMs(1005), 0);

console.log('test-saved-web-times: ok');
