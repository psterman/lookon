/** DeepSeek / 豆包 / 元宝: wiring + supports + Doubao live-DOM fixture parse. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(dir, 'src/saved/saved-cn-chats.js'), 'utf8');
const bg = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
const page = readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8');
const pageFab = readFileSync(join(dir, 'src/page/page-fab.js'), 'utf8');
const background = readFileSync(join(dir, 'background.js'), 'utf8');
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
const doubaoHtml = readFileSync(join(dir, 'fixtures/saved-doubao.html'), 'utf8');

assert.match(page, /bag\.deepseek/);
assert.match(page, /bag\.doubao/);
assert.match(page, /tip-catalog\.is-scrolling/);
assert.match(bg, /saved-cn-chats\.js/);
assert.ok(!pageFab.includes('doubao'));
assert.match(pageFab, /getElementById\(HOST_ID\)/);
assert.match(pageFab, /2147483647/);
assert.match(page, /preferDraggablePageFab/);
assert.match(page, /isGeminiPage|gemini\.google\.com/);
assert.match(page, /promoteSavedHostLayer|2147483647/);
assert.match(page, /setPointerCapture/);
assert.match(page, /releasePointerCapture/);
assert.match(page, /pointerId/);
assert.match(page, /suppressClickUntil/);
assert.match(page, /fabDragWiredEl/);
assert.match(page, /fabDragWiredEl === fab/);
assert.doesNotMatch(page, /document\.addEventListener\(['"]mousemove/);
assert.doesNotMatch(page, /document\.addEventListener\(['"]mouseup/);
assert.match(page, /edge-guide|paintFabEdgeGuide|--edge-op|edgeProximity/);
assert.match(page, /attract-x|is-attract|smoothstep|3 - 2 \* x/);
assert.match(page, /radial-gradient|cubic-bezier\(\.22,\s*1/);
assert.doesNotMatch(page, /\.fab-wrap\.is-docked::before|\.fab-wrap\.is-near-edge::before/);
assert.doesNotMatch(page, /onDocPointerDown|pointOverFabBall/);
assert.doesNotMatch(page, /height:\s*100vh/);
assert.match(page, /menu-hide/);
assert.match(page, /hideSavedFabGlobal|hide_global/);
assert.match(pageFab, /menu-hide/);
assert.match(pageFab, /setPointerCapture/);
assert.match(pageFab, /releasePointerCapture/);
assert.match(pageFab, /pointerId/);
assert.match(pageFab, /suppressClickUntil/);
assert.match(pageFab, /edge-guide|paintEdgeGuide|--edge-op|edgeProximity/);
assert.match(pageFab, /attract-x|is-attract/);
assert.match(pageFab, /radial-gradient|cubic-bezier\(\.22,1/);
assert.doesNotMatch(pageFab, /\.wrap\.is-docked::before|\.wrap\.is-near-edge::before/);
assert.doesNotMatch(pageFab, /height:\s*100vh/);
assert.match(bg, /fragile/);
assert.match(bg, /__lookonPageFab = false/);
assert.match(src, /flow-markdown-body/);
assert.match(src, /ds-assistant-message-main-content/);
assert.match(src, /data-virtual-list-item-key/);
assert.match(src, /deepseekIsAssistant/);
assert.match(src, /inner-item-/);
assert.match(src, /bg-g-send-msg-bubble/);
assert.ok(manifest.host_permissions.includes('https://chat.deepseek.com/*'));
assert.ok(manifest.host_permissions.some((h) => h.includes('doubao.com')));
assert.ok(manifest.host_permissions.includes('https://yuanbao.tencent.com/*'));

const sandbox = { URL };
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'saved-cn-chats.js' });
const bag = sandbox.LookonSavedAdapters;
assert.ok(bag?.deepseek && bag?.doubao && bag?.yuanbao && bag?.dsh);

assert.equal(bag.deepseek.supports('https://chat.deepseek.com/a/chat/s/abc'), true);
assert.equal(bag.deepseek.supports('https://chat.deepseek.com/'), false);
assert.equal(bag.deepseek.conversationId('https://chat.deepseek.com/a/chat/s/abc'), 'abc');
assert.equal(typeof bag.deepseek.messagesToPrompts, 'function');
assert.equal(typeof bag.deepseek.messageText, 'function');
{
  const prompts = bag.deepseek.messagesToPrompts([
    { role: 'USER', message_id: 'u1', content: '第一轮：列出表格\n复制', inserted_at: 1700000001 },
    {
      role: 'ASSISTANT',
      message_id: 'a1',
      fragments: [
        { type: 'THINK', content: '思考过程' },
        { type: 'RESPONSE', content: '第一轮回答正文' },
      ],
      inserted_at: 1700000002,
    },
    { role: 'user', message_id: 'u2', content: '第二轮汇总', inserted_at: 1700000003 },
    { role: 'assistant', message_id: 'a2', content: '第二轮回答', inserted_at: 1700000004 },
    { role: 'user', message_id: 'u3', content: '还没答的提问', inserted_at: 1700000005 },
  ]);
  assert.equal(prompts.length, 3, JSON.stringify(prompts));
  assert.equal(prompts[0].question, '第一轮：列出表格');
  assert.equal(prompts[0].answer, '第一轮回答正文');
  assert.doesNotMatch(prompts[0].answer, /思考过程/);
  assert.equal(prompts[0].outlineIndex, 0);
  assert.equal(prompts[1].question, '第二轮汇总');
  assert.equal(prompts[2].question, '还没答的提问');
  assert.equal(prompts[2].answer, '');
}
assert.match(page, /fetchDeepseekOutline/);
assert.match(page, /history_messages\?chat_session_id/);
assert.match(page, /deepseekAccessToken/);
assert.match(page, /adapter\.id === 'deepseek'/);
assert.match(page, /deepseekFindMountedTurn/);
assert.match(src, /Nested preview nodes can be shorter/);
assert.match(src, /Orphan assistant \(user bubble virtualized away\)/);
assert.match(page, /Never keep prompt-less ghosts|未获取到对应问题/);
assert.match(page, /normBlob\(raw\)\.length >= 2/);
assert.match(src, /data-chat-group-key/);
assert.match(src, /Do NOT closest\(\)-exclude \[data-chat-group-key\]/);
assert.match(page, /tip-think/);
assert.match(page, /harvestThinkingText/);
assert.match(page, /thinkingFold/);
assert.match(src, /deepseekThinkingFromNode|thinkingFromNode/);
assert.match(src, /dshThinkingNear/);

assert.equal(bag.doubao.supports('https://www.doubao.com/chat/xyz'), true);
assert.equal(bag.doubao.supports('https://doubao.com/'), false);
assert.equal(bag.doubao.conversationId('https://www.doubao.com/chat/xyz'), 'xyz');

// IM outline helpers — full catalog bypasses Doubao virtual list.
assert.equal(typeof bag.doubao.imMessagesToPrompts, 'function');
assert.equal(typeof bag.doubao.imPullPayload, 'function');
assert.equal(typeof bag.doubao.imMessagesFromPayload, 'function');
assert.match(
  src,
  /v_list_scroller/,
  'doubao scrollContainer prefers inner v_list scroller',
);
assert.match(
  src,
  /scrollHeight > el\.clientHeight/,
  'doubao scrollContainer checks overflow-y scrollHeight',
);
assert.match(page, /function doubaoRevealRound/);
assert.match(page, /function doubaoFindMountedTurn/);
assert.match(page, /function doubaoGrowHistoryUntil/);
assert.match(page, /function doubaoMountedWindowMeta/);
assert.match(page, /function doubaoWaitMountedAnswer/);
assert.match(page, /function doubaoStrictHit/);
assert.match(page, /function doubaoHitMatchesQuestion/);
assert.match(page, /jumpFocusLock/);
assert.match(page, /jumpInFlightIndex/);
assert.match(page, /function playJumpLandedSound/);
assert.match(page, /function doubaoSiblingIsAssistant/);
assert.match(page, /never ping-pong|Short one-way scan|grow history at the top/);
assert.match(page, /targetOrder|minOrder|fingerprint/);
assert.match(page, /stallLimit/);
assert.match(page, /minOrder > targetOrder|stillNeedOlder/);
assert.match(src, /isAssistant:\s*doubaoIsAssistant/);
assert.doesNotMatch(page, /passes < 48/);
{
  const payload = bag.doubao.imPullPayload('38445881659781634', {
    anchorIndex: 100,
    direction: 1,
    limit: 50,
  });
  assert.equal(payload.cmd, 3100);
  assert.equal(
    payload.uplink_body.pull_singe_chain_uplink_body.conversation_id,
    '38445881659781634',
  );
  assert.equal(payload.uplink_body.pull_singe_chain_uplink_body.anchor_index, 100);
  const packed = bag.doubao.imMessagesFromPayload({
    downlink_body: {
      pull_singe_chain_downlink_body: {
        has_more: true,
        messages: [
          {
            message_id: 'u1',
            user_type: 1,
            index_in_conv: '1',
            create_time: '1700000001',
            content_block: [
              { block_type: 10000, content: { text_block: { text: '第一轮问题' } } },
            ],
          },
          {
            message_id: 'a1',
            user_type: 2,
            index_in_conv: '2',
            create_time: '1700000002',
            content_block: [
              { block_type: 10000, content: { text_block: { text: '第一轮回答很长很长' } } },
            ],
          },
          {
            message_id: 'u2',
            user_type: 1,
            index_in_conv: '3',
            create_time: '1700000003',
            content_block: [
              { block_type: 10000, content: { text_block: { text: '第二轮问题' } } },
            ],
          },
          {
            message_id: 'a2',
            user_type: 2,
            index_in_conv: '4',
            create_time: '1700000004',
            content_block: [
              { block_type: 10000, content: { text_block: { text: '第二轮回答' } } },
            ],
          },
        ],
      },
    },
  });
  assert.equal(packed.hasMore, true);
  assert.equal(packed.messages.length, 4);
  const prompts = bag.doubao.imMessagesToPrompts(packed.messages);
  assert.equal(prompts.length, 2, JSON.stringify(prompts));
  assert.match(prompts[0].question, /第一轮/);
  assert.match(prompts[0].answer, /第一轮回答/);
  assert.match(prompts[1].question, /第二轮/);
  assert.equal(prompts[0].outlineIndex, 0);
  assert.equal(prompts[1].outlineIndex, 1);

  // Attachment + prompt: entities JSON must not become the catalog question / jump needle.
  const withFile = bag.doubao.imMessagesToPrompts([
    {
      message_id: 'u-file',
      user_type: 1,
      index_in_conv: '10',
      create_time: '1700000100',
      content_block: [
        {
          block_type: 10000,
          content: {
            text_block: {
              text: JSON.stringify({
                entities: [
                  {
                    entity_type: 1,
                    entity_content: {
                      file: { file_name: '开屏广告-口播稿.md' },
                    },
                  },
                  {
                    entity_type: 2,
                    entity_content: { text: '帮我核验事实' },
                  },
                ],
              }),
            },
          },
        },
      ],
    },
    {
      message_id: 'a-file',
      user_type: 2,
      index_in_conv: '11',
      create_time: '1700000101',
      content_block: [
        { block_type: 10000, content: { text_block: { text: '核验结果如下' } } },
      ],
    },
  ]);
  assert.equal(withFile.length, 1, JSON.stringify(withFile));
  assert.equal(withFile[0].question, '帮我核验事实');
  assert.doesNotMatch(withFile[0].question, /entities|entity_type|file_name/);
  assert.match(withFile[0].answer, /核验结果/);

  const fileOnly = bag.doubao.imMessageText({
    content_block: [
      {
        content: {
          text_block: {
            text: '{"entities":[{"entity_type":1,"entity_content":{"file":{"file_name":"开屏广告-口播稿.md"}}}]}',
          },
        },
      },
    ],
  });
  assert.match(fileOnly, /开屏广告-口播稿/);
  assert.doesNotMatch(fileOnly, /"entities"/);
  assert.equal(typeof bag.doubao.normalizeQuestion, 'function');
  assert.equal(bag.doubao.normalizeQuestion(fileOnly), fileOnly);

  // Plain prompt envelope must unwrap to human text (round-1 catalog bug).
  const textEnv = bag.doubao.imMessageText({
    content_block: [
      {
        content: {
          text_block: { text: JSON.stringify({ text: '李跳跳官方已经停止更新了吗？' }) },
        },
      },
    ],
  });
  assert.equal(textEnv, '李跳跳官方已经停止更新了吗？');
  assert.equal(
    bag.doubao.normalizeQuestion('{"text":"李跳跳官方已经停止更新了吗？"}'),
    '李跳跳官方已经停止更新了吗？',
  );

  // File entity + separate typed prompt block → catalog shows the prompt, not only [附件].
  const filePlusAsk = bag.doubao.imMessageText({
    content_block: [
      {
        content: {
          text_block: {
            text: JSON.stringify({
              entities: [
                {
                  entity_type: 1,
                  entity_content: { file: { file_name: '开屏广告-口播稿-理性版与感性版.md' } },
                },
              ],
            }),
          },
        },
      },
      { content: { text_block: { text: '帮我核验事实' } } },
    ],
  });
  assert.equal(filePlusAsk, '帮我核验事实');

  // Search meta JSON must not become the left-pane MD preview body.
  const metaJson = JSON.stringify({
    multi_reference: {
      search_queries: ['摇一摇跳转广告'],
      search_references: [
        {
          title: '国家广播电视总局公告',
          sitename: 'example',
          doc_id: '1',
          logo_url: 'https://example.com/l.png',
          original_doc_rank: 1,
        },
      ],
    },
  });
  assert.equal(bag.doubao.imMessageText({
    content_block: [{ content: { text_block: { text: metaJson } } }],
  }), '');
  assert.equal(typeof bag.doubao.sanitizeAnswer, 'function');
  assert.equal(bag.doubao.sanitizeAnswer(metaJson), '');
  assert.equal(typeof bag.doubao.isTransientErrorText, 'function');
  assert.equal(bag.doubao.isTransientErrorText('出了点问题，请稍后重试。'), true);
  assert.equal(bag.doubao.sanitizeAnswer('出了点问题，请稍后重试。'), '');
  assert.equal(bag.doubao.isTransientErrorText('摇一摇广告的专利争议需要分开看。'), false);
  const withMetaAndMd = bag.doubao.imMessageText({
    user_type: 2,
    content_block: [
      { content: { text_block: { text: metaJson } } },
      {
        content: {
          markdown_block: {
            markdown: '摇一摇广告的专利争议需要分开看事实与情绪。',
          },
        },
      },
    ],
  });
  assert.match(withMetaAndMd, /摇一摇广告的专利争议/);
  assert.doesNotMatch(withMetaAndMd, /multi_reference|search_references/);
}
assert.match(page, /fetchDoubaoOutline/);
assert.match(page, /\/im\/chain\/single/);
assert.match(page, /agw-js-conv/);

assert.equal(bag.yuanbao.supports('https://yuanbao.tencent.com/chat/q1'), true);
assert.equal(bag.yuanbao.supports('https://yuanbao.tencent.com/chat'), true);
assert.equal(bag.yuanbao.supports('https://yuanbao.tencent.com/'), false);
assert.equal(bag.yuanbao.conversationId('https://yuanbao.tencent.com/chat/q1'), 'q1');
assert.equal(
  bag.yuanbao.conversationId(
    'https://yuanbao.tencent.com/chat/naQivTmsDa/1150a49b-7479-4499-918a-f3410cb1a096',
  ),
  '1150a49b-7479-4499-918a-f3410cb1a096',
);
assert.match(src, /yuanbaoCandidates|hyc-content-md-done|agent-chat__list__item--user/);
assert.match(src, /yuanbaoDetailToPrompts|detailToPrompts/);
assert.match(page, /fetchYuanbaoOutline/);
assert.match(page, /\/api\/user\/agent\/conversation\/v1\/detail/);
{
  const prompts = bag.yuanbao.detailToPrompts({
    convs: [
      {
        id: 'c_2',
        speaker: 'ai',
        index: 2,
        createTime: 1700000002,
        speechesV2: [{ content: [{ type: 'text', msg: '答一' }] }],
      },
      {
        id: 'c_1',
        speaker: 'human',
        index: 1,
        createTime: 1700000001,
        displayPrompt: '问一：元宝目录',
      },
      {
        id: 'c_4',
        speaker: 'ai',
        index: 4,
        createTime: 1700000004,
        speechesV2: [
          { content: [{ type: 'think', thought: '思考' }, { type: 'text', msg: '答二很长一些' }] },
        ],
      },
      {
        id: 'c_3',
        speaker: 'human',
        index: 3,
        createTime: 1700000003,
        displayPrompt: '问二继续',
        speechesV2: [{ content: [{ type: 'code', fileName: '软件介绍.md' }] }],
      },
    ],
  });
  assert.equal(prompts.length, 2);
  assert.match(prompts[0].question, /问一/);
  assert.match(prompts[0].answer, /答一/);
  assert.match(prompts[1].question, /问二/);
  assert.match(prompts[1].answer, /答二/);
  assert.doesNotMatch(prompts[1].answer, /思考/);
}

assert.equal(bag.dsh.supports('http://127.0.0.1:3080/'), true);
assert.equal(bag.dsh.supports('http://localhost:3080/chat/abc'), true);
assert.equal(bag.dsh.supports('https://chat.deepseek.com/a/chat/s/abc'), false);
assert.equal(bag.dsh.conversationId('http://127.0.0.1:3080/session/abc-1234'), 'abc-1234');
assert.equal(bag.dsh.conversationId('http://127.0.0.1:3080/?session=sess-xyz9'), 'sess-xyz9');
assert.match(page, /MEMORY_AUTO_PLATFORMS[\s\S]*'dsh'/);
assert.match(src, /dshConversationId|dsh-dom:/);
assert.match(
  readFileSync(join(dir, 'src/saved/saved-panel.js'), 'utf8'),
  /const WEB = new Set\(\[[\s\S]*?'dsh'/,
);
assert.match(page, /fetchDshOutline/);
assert.doesNotMatch(page, /paintDshDebug|dsh-debug|lookon_dsh_debug/);
assert.match(src, /data-chat-flow-kind/);
assert.match(src, /dshNativeCandidates/);
assert.ok(manifest.host_permissions.includes('http://127.0.0.1:3080/*'));
assert.ok(manifest.host_permissions.includes('http://localhost:3080/*'));

// Fixture DOM parse (Playwright Chromium when available).
let playwright;
try {
  if (process.env.LOOKON_PLAYWRIGHT_MODULE) {
    playwright = await import(pathToFileURL(process.env.LOOKON_PLAYWRIGHT_MODULE));
  } else {
    playwright = await import('playwright');
  }
} catch {
  playwright = null;
}

const deepseekHtml = readFileSync(join(dir, 'fixtures/saved-deepseek.html'), 'utf8');
const dshHtml = readFileSync(join(dir, 'fixtures/saved-dsh.html'), 'utf8');
{
  const kimiSrc = readFileSync(join(dir, 'src/saved/saved-kimi.js'), 'utf8');
  const sharedMdSrc = readFileSync(join(dir, 'src/saved/dom-to-md.js'), 'utf8');
  const injectSrc = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
  assert.match(kimiSrc, /LookonDomToMd\.readable/);
  assert.match(sharedMdSrc, /function tableToGfm/);
  assert.match(sharedMdSrc, /querySelectorAll\('table'\)/);
  assert.match(sharedMdSrc, /\| \$\{cells\.join\(' \| '\)\} \|/);
  assert.ok(injectSrc.indexOf('src/saved/dom-to-md.js') < injectSrc.indexOf('src/saved/saved-kimi.js'));
  assert.match(deepseekHtml, /<table>/);
  assert.match(deepseekHtml, /网友不快的原因/);
}

if (playwright?.chromium) {
  const browser = await playwright.chromium.launch({ headless: true }).catch(() => null);
  if (browser) {
    try {
      const page = await browser.newPage();
      await page.setContent(doubaoHtml, { waitUntil: 'domcontentloaded' });
      await page.addScriptTag({ content: src });
      const out = await page.evaluate(() => {
        const a = LookonSavedAdapters.doubao;
        const list = a.candidates();
        return {
          n: list.length,
          ids: list.map((c) => c.messageId),
          texts: list.map((c) => c.text),
          q0: list[0]?.question || '',
          platform: a.record(list[0], 'https://www.doubao.com/chat/offline-test').platform,
        };
      });
      assert.equal(out.n, 2, JSON.stringify(out));
      assert.equal(out.ids[0], 'db-answer-1');
      assert.match(out.texts[0], /Hello WORLD 123/);
      assert.match(out.q0, /豆包|关键词/);
      assert.equal(out.platform, 'doubao');

      // Load kimi first — cn-chats reuses LookonSavedAdapters.readable (GFM tables).
      const kimiSrc = readFileSync(join(dir, 'src/saved/saved-kimi.js'), 'utf8');
      await page.setContent(deepseekHtml, { waitUntil: 'domcontentloaded' });
      // Match production injection order: Kimi delegates tables to the shared reader.
      await page.addScriptTag({ content: readFileSync(join(dir, 'src/saved/dom-to-md.js'), 'utf8') });
      await page.addScriptTag({ content: kimiSrc });
      await page.addScriptTag({ content: src });
      const ds = await page.evaluate(() => {
        const a = LookonSavedAdapters.deepseek;
        const list = a.candidates();
        return {
          n: list.length,
          ids: list.map((c) => c.messageId),
          texts: list.map((c) => c.text),
          q0: list[0]?.question || '',
          hasTable: !!list[0]?.dims?.hasTable,
          platform: a.record(list[0], 'https://chat.deepseek.com/a/chat/s/offline-test').platform,
        };
      });
      assert.equal(ds.n, 2, JSON.stringify(ds));
      assert.equal(ds.ids[0], 'ds-answer-1');
      assert.match(ds.texts[0], /Hello WORLD 123/);
      assert.match(ds.texts[0], /\| 时间 \| 事件 \| 网友不快的原因 \|/);
      assert.match(ds.texts[0], /\| --- \| --- \| --- \|/);
      assert.match(ds.texts[0], /\| 2019\.2 \| 争议测试 \| 推背感表述 \|/);
      assert.equal(ds.hasTable, true);
      assert.match(ds.q0, /DeepSeek keywords/);
      assert.equal(ds.platform, 'deepseek');

      await page.setContent(dshHtml, { waitUntil: 'domcontentloaded' });
      await page.addScriptTag({ content: src });
      const dsh = await page.evaluate(() => {
        const a = LookonSavedAdapters.dsh;
        const list = a.candidates();
        const bare = 'http://127.0.0.1:3080/';
        return {
          n: list.length,
          ids: list.map((c) => c.messageId),
          texts: list.map((c) => c.text),
          thinks: list.map((c) => c.thinking || ''),
          qs: list.map((c) => c.question || ''),
          pending: list.map((c) => !!c.pending),
          platform: a.record(list[0], bare).platform,
          supports: a.supports('http://127.0.0.1:3080/session/abc'),
          convIdBare: a.conversationId(bare),
          convIdUrl: a.conversationId('http://127.0.0.1:3080/session/abc-xyz'),
        };
      });
      assert.equal(dsh.n, 4, JSON.stringify(dsh));
      assert.equal(dsh.ids[0], 'user-node-1');
      // Multi assistant-step seats must keep the opening sentence, not only the last block.
      assert.match(dsh.texts[0], /DeepSeek Harness opening line/);
      assert.match(dsh.texts[0], /Hello WORLD 123/);
      // First local-harness kickoff is often turn-trigger + bare URL.
      assert.match(dsh.qs[0], /http:\/\/127\.0\.0\.1:3080\//);
      assert.equal(dsh.pending[2], true);
      assert.match(dsh.qs[2], /Pending only question 999/);
      assert.equal(dsh.texts[2], '');
      assert.match(dsh.qs[3], /Grouped agent turn please/);
      assert.match(dsh.texts[3], /Grouped reply WORLD ok/);
      assert.ok(!dsh.texts.some((t) => /hidden reasoning/.test(t || '')));
      assert.match(String(dsh.thinks?.[3] || ''), /已完成，用时 47秒/);
      assert.match(String(dsh.thinks?.[3] || ''), /Direct fetch is blocked/);
      assert.match(String(dsh.thinks?.[3] || ''), /hidden reasoning should not catalog/);
      assert.ok(!dsh.qs.some((q) => /Context panel noise/.test(q)));
      assert.equal(dsh.platform, 'dsh');
      assert.equal(dsh.supports, true);
      assert.equal(dsh.convIdUrl, 'abc-xyz');
      assert.match(String(dsh.convIdBare || ''), /^dsh-dom:[0-9a-f]{8}$/);
      assert.match(src, /turn-trigger/);
      assert.match(src, /dshTriggerHasPrompt/);
      assert.match(src, /outlineSlot/);
      assert.match(src, /dshMaxTurnSeen|Monotonic maxTurn/);
      assert.match(src, /dshStickyDomId|dshResetStickyIdentity/);

      const loadedEarlier = await page.evaluate(async () => {
        const flow = document.querySelector('[data-chat-flow=""]');
        const control = document.createElement('div');
        const button = document.createElement('button');
        button.textContent = '加载更早';
        control.append(button);
        flow.before(control);
        button.onclick = () => {
          button.disabled = true;
          setTimeout(() => {
            const older = document.createElement('div');
            older.setAttribute('data-chat-node-key', 'earlier-page-marker');
            flow.prepend(older);
          }, 220);
        };
        const loaded = await LookonSavedAdapters.dsh.loadEarlierHistory();
        control.remove();
        flow.querySelector('[data-chat-node-key="earlier-page-marker"]')?.remove();
        return loaded;
      });
      assert.equal(loadedEarlier, true, 'wait for the host to prepend an earlier history page');

      // Virtualized window only mounts turns 23/24/25/27 — catalog must pad 0…27.
      const sparse = await page.evaluate(() => {
        // Detach the dense fixture column so scope picks the sparse window.
        document.querySelectorAll('[data-chat-flow]').forEach((n) => {
          if (n.id !== 'dsh-virtual-window') n.remove();
        });
        const win = document.getElementById('dsh-virtual-window');
        if (win) win.removeAttribute('hidden');
        const a = LookonSavedAdapters.dsh;
        const list = a.candidates();
        return {
          n: list.length,
          turns: list.map((c) => c.turnIndex),
          slots: list.filter((c) => c.outlineSlot).length,
          liveQs: list.filter((c) => !c.outlineSlot).map((c) => c.question || ''),
          liveTurns: list.filter((c) => !c.outlineSlot).map((c) => c.turnIndex),
          platforms: [...new Set(list.map((c) => c.platform))],
        };
      });
      assert.equal(sparse.n, 28, JSON.stringify(sparse));
      // Missing 0–22 and 26 → 24 ghosts; mounted 23/24/25/27 → 4 live.
      assert.equal(sparse.slots, 24, JSON.stringify(sparse));
      assert.deepEqual(sparse.liveTurns, [23, 24, 25, 27]);
      assert.deepEqual(sparse.turns.slice(0, 3), [0, 1, 2]);
      assert.equal(sparse.turns[27], 27);
      assert.ok(sparse.liveQs.some((q) => /继续123/.test(q)));
      assert.ok(sparse.liveQs.some((q) => /开源/.test(q)));
      assert.equal(sparse.platforms.join(','), 'dsh');
      assert.match(
        readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8'),
        /dshGrowHistory/,
      );
      assert.match(
        readFileSync(join(dir, 'src/saved/saved-page.js'), 'utf8'),
        /mergeMountedWindow\(timelineAccum/,
      );
    } finally {
      await browser.close();
    }
  }
}

console.log('test-cn-chats-adapters: ok');
