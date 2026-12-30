import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const scope = {};
vm.runInNewContext(readFileSync(new URL('../src/forum-vdir/forum-reminders.js', import.meta.url), 'utf8'), scope);
const R = scope.LookonForumReminders;
const items = R.derive({
  identity: { username: 'ale' },
  wall: { metrics: [{ label: '未读', value: '3', href: 'https://www.v2ex.com/notifications' }] },
  threads: [
    { tid: '1', later: true, newReplies: 5 },
    { tid: '2', floor: 7, author: 'bob', mentions: ['ale'] },
    { tid: '3', read: 'partial', newReplies: 2 },
    { tid: '4', author: 'ale', mentions: ['ale'] },
  ],
});
assert.equal(items.map((i) => i.kind).join(','), 'notify,later-update,mention,resume');
assert.equal(R.derive({}).length, 0);
console.log('test-forum-reminders: ok');
