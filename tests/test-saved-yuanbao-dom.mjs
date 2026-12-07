/** Yuanbao DOM catalog: md answers, --user/--human, pending turns, conversation UUID. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const kimiSrc = readFileSync(join(dir, 'src/saved/saved-kimi.js'), 'utf8');
const cnSrc = readFileSync(join(dir, 'src/saved/saved-cn-chats.js'), 'utf8');
const ybHtml = readFileSync(join(dir, 'fixtures/saved-yuanbao.html'), 'utf8');

assert.match(cnSrc, /yuanbaoCandidates/);
assert.match(cnSrc, /hyc-content-md-done/);

const linkedomPath = join(dir, '.tools/node_modules/linkedom/worker.js');
assert.ok(existsSync(linkedomPath), 'install linkedom under .tools for this check');

const { parseHTML } = await import(pathToFileURL(linkedomPath).href);
const { window, document } = parseHTML(ybHtml);
if (window.Node) {
  window.Node.DOCUMENT_POSITION_PRECEDING ??= 2;
  window.Node.DOCUMENT_POSITION_FOLLOWING ??= 4;
}
const box = {
  window,
  document,
  Node: window.Node,
  HTMLElement: window.HTMLElement,
  URL,
  location: {
    href: 'https://yuanbao.tencent.com/chat/naQivTmsDa/1150a49b-7479-4499-918a-f3410cb1a096',
    pathname: '/chat/naQivTmsDa/1150a49b-7479-4499-918a-f3410cb1a096',
  },
  globalThis: {},
};
box.globalThis = box;
vm.createContext(box);
vm.runInContext(kimiSrc, box, { filename: 'saved-kimi.js' });
vm.runInContext(cnSrc, box, { filename: 'saved-cn-chats.js' });

const yb = box.LookonSavedAdapters.yuanbao;
assert.equal(
  yb.conversationId(
    'https://yuanbao.tencent.com/chat/naQivTmsDa/1150a49b-7479-4499-918a-f3410cb1a096',
  ),
  '1150a49b-7479-4499-918a-f3410cb1a096',
);

const list = yb.candidates(document);
assert.equal(list.length, 3, JSON.stringify(list.map((c) => ({ q: c.question, t: c.text, p: !!c.pending }))));
assert.match(list[0].question, /收藏对话要点/);
assert.match(list[0].text, /Hello WORLD 123/);
assert.ok(!/正在思考/.test(list[0].text));
assert.match(list[1].question, /第二轮/);
assert.match(list[1].text, /bookmark|catalog/i);
assert.match(list[2].question, /目录完整性/);
assert.equal(list[2].pending, true);
assert.equal(list[2].text, '');

const fromApi = yb.detailToPrompts({
  convs: [
    {
      id: 'x_6',
      speaker: 'ai',
      index: 6,
      speechesV2: [{ content: [{ type: 'text', msg: '第三答' }] }],
    },
    {
      id: 'x_5',
      speaker: 'human',
      index: 5,
      displayPrompt: '把四个层面的具体优化思路分为操作',
    },
    {
      id: 'x_4',
      speaker: 'ai',
      index: 4,
      speechesV2: [
        {
          content: [
            { type: 'think', thought: 'Deep thinking' },
            { type: 'text', msg: '第二答正文' },
          ],
        },
      ],
    },
    {
      id: 'x_3',
      speaker: 'human',
      index: 3,
      displayPrompt: '继续深入思考，如何优化这个黑洞系统',
    },
    {
      id: 'x_2',
      speaker: 'ai',
      index: 2,
      speechesV2: [{ content: [{ type: 'text', msg: '第一答正文' }] }],
    },
    {
      id: 'x_1',
      speaker: 'human',
      index: 1,
      displayPrompt: '作为windows桌面软件，如何让用户拖动文件进入黑洞',
    },
  ],
});
assert.equal(fromApi.length, 3);
assert.match(fromApi[0].question, /windows桌面软件/i);
assert.match(fromApi[1].question, /继续深入思考/);
assert.match(fromApi[2].question, /四个层面/);
assert.match(fromApi[1].answer, /第二答正文/);
assert.doesNotMatch(fromApi[1].answer, /Deep thinking/);

console.log('saved yuanbao dom: ok');
