/** purgeChatsNamed deletes only Lookon-titled chats. */
import assert from 'node:assert/strict';
import { purgeChatsNamed } from '../src/providers/kimi-core.js';

const calls = [];
const store = [
  { id: 'a', name: '过目阅读' },
  { id: 'b', name: '正常对话' },
  { id: 'c', name: 'Lookon' },
  { id: 'd', name: '过目阅读' },
];

const fetchImpl = async (url, opts) => {
  calls.push({ url: String(url), method: opts?.method, body: opts?.body });
  if (String(url).endsWith('/api/chat/list')) {
    return {
      ok: true,
      async json() {
        // After deletes, only non-Lookon remains.
        const left = store.filter((c) => c.name !== '过目阅读' && c.name !== 'Lookon');
        return { items: left.length === store.length ? store.slice() : left };
      },
    };
  }
  if (/\/api\/chat\/[^/]+$/.test(String(url)) && opts?.method === 'DELETE') {
    const id = String(url).split('/').pop();
    const i = store.findIndex((c) => c.id === id);
    if (i >= 0) store.splice(i, 1);
    return { ok: true, async json() { return {}; } };
  }
  throw new Error('unexpected ' + url);
};

// First list returns all; purge loops until no Lookon names — simplify with mutating store.
// Reset and use sequential lists:
store.splice(0, store.length, 
  { id: 'a', name: '过目阅读' },
  { id: 'b', name: '正常对话' },
  { id: 'c', name: 'Lookon' },
);

let listRound = 0;
const fetch2 = async (url, opts) => {
  if (String(url).endsWith('/api/chat/list')) {
    listRound += 1;
    if (listRound === 1) {
      return {
        ok: true,
        async json() {
          return {
            items: [
              { id: 'a', name: '过目阅读' },
              { id: 'b', name: '正常对话' },
              { id: 'c', name: 'Lookon' },
            ],
          };
        },
      };
    }
    return { ok: true, async json() { return { items: [{ id: 'b', name: '正常对话' }] }; } };
  }
  if (opts?.method === 'DELETE') {
    return { ok: true, async json() { return {}; } };
  }
  throw new Error('unexpected ' + url);
};

const out = await purgeChatsNamed('tok', ['过目阅读', 'Lookon'], fetch2);
assert.equal(out.deleted, 2);
assert.ok(listRound >= 2);

console.log('kimi purge lookon: ok');
