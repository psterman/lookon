/** node tests/test-saved-family-sources.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  WEB_AGENT_REGISTRY,
  FAMILY_LOCAL_SOURCE_TYPES,
  LOCAL_ONLY_FAMILIES,
  LOCAL_CONNECT_RETIRED,
  VIDEO_FAMILIES,
  ADDABLE_CHAT_FAMILIES,
  isVideoFamily,
  isAddableChatFamily,
  buildFamilySourcesView,
  summarizeAgentState,
  formatAgentSummaryText,
  formatLastResultSummary,
  primaryActionLabel,
  familyOfPlatform,
  familyForLocalType,
  normalizeWebRuntime,
  splitCatalogBySyncLane,
} from '../src/saved/saved-family-sources.js';

assert.ok(WEB_AGENT_REGISTRY.claude, 'Claude must be in web registry');
assert.ok(WEB_AGENT_REGISTRY.chatgpt);
assert.ok(WEB_AGENT_REGISTRY.youtube);
assert.ok(WEB_AGENT_REGISTRY.bilibili);
assert.ok(WEB_AGENT_REGISTRY.ted);
assert.ok(WEB_AGENT_REGISTRY.khan);
assert.equal(WEB_AGENT_REGISTRY.youtube.icon, 'youtube');
assert.equal(WEB_AGENT_REGISTRY.bilibili.icon, 'bilibili');
assert.equal(WEB_AGENT_REGISTRY.ted.icon, 'ted');
assert.equal(WEB_AGENT_REGISTRY.khan.icon, 'khan');
assert.equal(VIDEO_FAMILIES.size, 4);
assert.equal(ADDABLE_CHAT_FAMILIES.size, 17, '≈17 chat agents match memory DB batch');
assert.ok(isVideoFamily('youtube'));
assert.ok(!isAddableChatFamily('youtube'));
assert.ok(isAddableChatFamily('claude'));
assert.ok(isAddableChatFamily('orca'));
assert.deepEqual(FAMILY_LOCAL_SOURCE_TYPES.claude, ['claude']);
assert.deepEqual(FAMILY_LOCAL_SOURCE_TYPES.marvis, ['marvis']);
assert.deepEqual(FAMILY_LOCAL_SOURCE_TYPES.opencode, ['opencode']);
assert.deepEqual(FAMILY_LOCAL_SOURCE_TYPES.orca, ['orca']);
assert.equal(FAMILY_LOCAL_SOURCE_TYPES.trae, undefined);
assert.equal(familyForLocalType('claude'), 'claude');
assert.equal(familyForLocalType('marvis'), 'marvis');
assert.equal(familyForLocalType('opencode'), 'opencode');
assert.equal(familyForLocalType('orca'), 'orca');
assert.equal(familyForLocalType('trae'), '');
assert.ok(LOCAL_ONLY_FAMILIES.has('cursor'));
assert.ok(LOCAL_ONLY_FAMILIES.has('marvis'));
assert.ok(LOCAL_ONLY_FAMILIES.has('opencode'));
assert.ok(LOCAL_ONLY_FAMILIES.has('orca'));
assert.ok(!LOCAL_ONLY_FAMILIES.has('trae'));
assert.ok(LOCAL_CONNECT_RETIRED.has('trae'));
{
  const view = buildFamilySourcesView({
    memorySources: [],
    conversations: [],
    visitedAgents: [],
    pinnedAgents: [],
  });
  assert.ok(view.catalog.some((r) => r.family === 'marvis'), 'Marvis must appear in 添加 AI');
  assert.ok(view.catalog.some((r) => r.family === 'cursor'), 'Cursor must appear in 添加 AI');
  assert.ok(view.catalog.some((r) => r.family === 'codebuddy'), 'CodeBuddy must appear in 添加 AI');
  assert.ok(view.catalog.some((r) => r.family === 'opencode'), 'OpenCode must appear in 添加 AI');
  assert.ok(view.catalog.some((r) => r.family === 'orca'), 'Orca must appear in 添加 AI');
  assert.ok(!view.catalog.some((r) => r.family === 'trae'), 'Trae must not appear in 添加 AI');
  // Video sites are not agents — never「添加 AI」.
  for (const id of VIDEO_FAMILIES) {
    assert.ok(!view.catalog.some((r) => r.family === id), `${id} must not appear in 添加 AI`);
  }
  assert.equal(view.catalog.length, 17, 'empty install lists the 17 chat agents');
  for (const row of view.catalog) {
    assert.ok(ADDABLE_CHAT_FAMILIES.has(row.family), `${row.family} must be in chat DB batch`);
  }
  const ocIdx = view.catalog.findIndex((r) => r.family === 'opencode');
  const orcaIdx = view.catalog.findIndex((r) => r.family === 'orca');
  assert.ok(ocIdx >= 0 && orcaIdx > ocIdx, 'Orca should sort after OpenCode');
}
// YouTube / video sites are not agents — never「我的 Agent」or「添加 AI」.
{
  const view = buildFamilySourcesView({
    memorySources: [],
    conversations: [{ platform: 'youtube', id: 'v1' }],
    visitedAgents: ['youtube'],
    pinnedAgents: ['youtube'],
  });
  assert.ok(!view.mine.some((r) => r.family === 'youtube'));
  assert.ok(!view.catalog.some((r) => r.family === 'youtube'));
  for (const id of VIDEO_FAMILIES) {
    assert.ok(!view.mine.some((r) => r.family === id), `${id} must not appear in 我的 Agent`);
  }
}
assert.equal(familyForLocalType('codex'), 'chatgpt');
assert.equal(familyOfPlatform('codex'), 'chatgpt');
assert.equal(familyOfPlatform('claude'), 'claude');

// Pure-web Claude: zero local sources, sessions present → update (not connect).
{
  const view = buildFamilySourcesView({
    memorySources: [],
    conversations: [{ platform: 'claude', id: 'c1' }],
    visitedAgents: [],
    pinnedAgents: [],
  });
  const claude = view.mine.find((r) => r.family === 'claude');
  assert.ok(claude, 'Claude with sessions must appear in 我的 Agent');
  assert.ok(claude.web);
  assert.equal(claude.locals.length, 0);
  assert.equal(claude.summary.primaryAction, 'update');
  assert.notEqual(claude.summary.primaryAction, 'connect');
}

// Dual-source Claude: local JSONL + web sessions.
{
  const view = buildFamilySourcesView({
    memorySources: [
      {
        id: 'source-claude',
        type: 'claude',
        name: 'Claude Code',
        displayName: 'projects',
        status: 'connected',
        lastSyncAt: Date.now() - 600_000,
      },
    ],
    conversations: [
      { platform: 'claude', id: 'w1', source: 'web' },
      { platform: 'claude', id: 'l1', source: 'agent' },
    ],
  });
  const claude = view.mine.find((r) => r.family === 'claude');
  assert.ok(claude);
  assert.ok(claude.web);
  assert.ok(claude.locals.length >= 1);
  assert.equal(claude.locals[0].type, 'claude');
  assert.equal(claude.summary.primaryAction, 'update');
}

// Claude web ok + local need_auth → reauth (required; already in 我的).
{
  const row = {
    family: 'claude',
    inMine: true,
    web: {
      runtime: normalizeWebRuntime({ status: 'ok', lastSyncAt: Date.now() }),
    },
    locals: [
      {
        connected: true,
        source: {
          type: 'claude',
          displayName: 'projects',
          needsReauth: true,
          permission: 'denied',
          status: 'need_auth',
        },
      },
    ],
    sessionCount: 2,
  };
  const s = summarizeAgentState(row);
  assert.equal(s.primaryAction, 'reauth');
  assert.equal(s.tone, 'warn');
}

// Visited Claude (no sessions yet) still in mine.
{
  const view = buildFamilySourcesView({
    memorySources: [],
    conversations: [],
    visitedAgents: ['claude'],
  });
  assert.ok(view.mine.some((r) => r.family === 'claude'));
}

// ChatGPT: web + Codex local, separate channel names in view model.
{
  const view = buildFamilySourcesView({
    memorySources: [
      {
        id: 'source-codex',
        type: 'codex',
        name: 'Codex Sessions',
        displayName: 'sessions',
        status: 'connected',
        lastSyncAt: Date.now() - 600_000,
      },
    ],
    conversations: [
      { platform: 'chatgpt', id: 'w1' },
      { platform: 'codex', id: 'l1' },
    ],
  });
  const row = view.mine.find((r) => r.family === 'chatgpt');
  assert.ok(row);
  assert.ok(row.web);
  assert.equal(row.locals.length, 1);
  assert.equal(row.locals[0].type, 'codex');
  assert.ok(row.summary.lines.includes('web_auto'));
  assert.ok(row.summary.lines.includes('local_codex'));
  assert.equal(row.summary.primaryAction, 'update');
}

// Local reauth must surface in summary; web ok + local fail.
{
  const row = {
    family: 'chatgpt',
    inMine: true,
    web: {
      runtime: normalizeWebRuntime({ status: 'ok', lastSyncAt: Date.now() }),
    },
    locals: [
      {
        connected: true,
        source: {
          type: 'codex',
          displayName: 'sessions',
          needsReauth: true,
          permission: 'denied',
          status: 'need_auth',
        },
      },
    ],
    sessionCount: 2,
  };
  const s = summarizeAgentState(row);
  assert.equal(s.code, 'web_ok_local_reauth');
  assert.equal(s.primaryAction, 'reauth');
  assert.equal(s.tone, 'warn');
}

// Claude need login → 去登录
{
  const row = {
    family: 'claude',
    web: { runtime: normalizeWebRuntime({ needLogin: true, status: 'need_login' }) },
    locals: [],
    sessionCount: 0,
    inMine: true,
  };
  const s = summarizeAgentState(row);
  assert.equal(s.primaryAction, 'login');
  assert.equal(s.code, 'need_login');
}

// Cursor / CodeBuddy: offered again in 添加 AI.
{
  const view = buildFamilySourcesView({
    memorySources: [],
    conversations: [],
    visitedAgents: [],
  });
  assert.ok(view.catalog.some((r) => r.family === 'cursor'), 'Cursor in 添加 AI');
  assert.ok(view.catalog.some((r) => r.family === 'codebuddy'), 'CodeBuddy in 添加 AI');
}

// Already-linked Cursor still appears under 我的 Agent (no connect CTA in catalog sense).
{
  const view = buildFamilySourcesView({
    memorySources: [
      {
        id: 'source-cursor',
        type: 'cursor',
        name: 'Cursor Agent',
        displayName: 'projects',
        status: 'connected',
      },
    ],
    conversations: [{ platform: 'cursor', id: 'c1' }],
  });
  const cursor = view.mine.find((r) => r.family === 'cursor');
  assert.ok(cursor, 'Linked Cursor stays in 我的 Agent');
  assert.equal(cursor.summary.primaryAction, 'update');
}

// Custom multi-source hangs under custom / bound family.
{
  const view = buildFamilySourcesView({
    memorySources: [
      {
        id: 'source-custom-1',
        type: 'custom',
        name: 'Project A',
        displayName: 'logs',
        platform: 'custom',
        status: 'connected',
      },
      {
        id: 'source-custom-2',
        type: 'custom',
        name: 'Bound ChatGPT',
        displayName: 'x',
        platform: 'chatgpt',
        status: 'connected',
      },
    ],
  });
  assert.ok(view.mine.some((r) => r.family === 'custom' && r.locals.length >= 1));
  const cg = view.mine.find((r) => r.family === 'chatgpt');
  assert.ok(cg?.locals.some((s) => s.type === 'custom'));
}

// User-facing formatter never leaks engineering codes.
{
  const tr = (k) =>
    ({
      agentSummaryWebAuto: '浏览时自动保存',
      agentSummaryLocalCodex: '已连接 Codex',
      agentSummaryLastUpdate: '最近更新 {ago}',
      agentActionUpdate: '更新',
      agentActionLogin: '去登录',
    })[k] || k;
  const text = formatAgentSummaryText(
    {
      lines: ['web_auto', 'local_codex'],
      lastSyncAt: Date.now(),
      primaryAction: 'update',
    },
    tr,
    { formatAgo: () => '10 分钟前' },
  );
  assert.match(text, /浏览时自动保存/);
  assert.match(text, /已连接 Codex/);
  assert.match(text, /最近更新 10 分钟前/);
  assert.doesNotMatch(text, /no_tabs|localTruth|source:/);
  assert.equal(primaryActionLabel('update', tr), '更新');
  assert.equal(primaryActionLabel('login', tr), '去登录');
  assert.equal(primaryActionLabel('add', (k) => ({ agentActionAdd: '添加' })[k] || k), '添加');

  const withResult = formatAgentSummaryText(
    { lines: ['local_connected'], lastSyncAt: Date.now(), primaryAction: 'update' },
    (k) =>
      ({
        agentSummaryLocalConnected: '已连接电脑版',
        agentSummaryLastUpdate: '最近更新 {ago}',
        agentSyncAdded: '新增 {n}',
        agentSyncUpdated: '更新 {n}',
        agentSyncWalFallback: 'WAL 回退（可能不完整）',
      })[k] || k,
    {
      formatAgo: () => '3 分钟前',
      lastResult: {
        addedSessions: 4,
        updatedSessions: 2,
        consistency: 'wal-fallback',
        fellBackMainOnly: true,
      },
      fillTpl: (tpl, vars) => {
        let s = String(tpl || '');
        for (const [k, v] of Object.entries(vars || {})) s = s.replace(`{${k}}`, String(v));
        return s;
      },
    },
  );
  assert.match(withResult, /新增 4/);
  assert.match(withResult, /更新 2/);
  assert.match(withResult, /WAL 回退/);

  const lr = formatLastResultSummary(
    { addedSessions: 1, completeness: 'partial' },
    (k) => ({ agentSyncAdded: '新增 {n}', agentSyncPartial: '部分完整' })[k] || k,
    {
      fillTpl: (tpl, vars) => {
        let s = String(tpl || '');
        for (const [k, v] of Object.entries(vars || {})) s = s.replace(`{${k}}`, String(v));
        return s;
      },
    },
  );
  assert.match(lr, /新增 1/);
  assert.match(lr, /部分完整/);
}

// First-user path: empty mine, catalog has web agents without「数据源」jargon in codes.
{
  const view = buildFamilySourcesView({ memorySources: [], conversations: [] });
  assert.equal(view.mine.length, 0);
  assert.ok(view.catalog.some((r) => r.family === 'claude'));
  assert.ok(view.catalog.some((r) => r.family === 'chatgpt'));
  for (const row of view.catalog) {
    assert.doesNotMatch(row.summary.code, /localTruth|channel|source_key/i);
    // Catalog uses one verb「添加」— not 更新 / 连接电脑版 / 打开网站.
    assert.equal(row.summary.primaryAction, 'add', `${row.family} catalog CTA must be add`);
    assert.match(row.summary.code, /^catalog_add_(web|local)$/);
  }
  const marvis = view.catalog.find((r) => r.family === 'marvis');
  assert.equal(marvis?.summary.code, 'catalog_add_local');
  const claude = view.catalog.find((r) => r.family === 'claude');
  assert.equal(claude?.summary.code, 'catalog_add_web');
  assert.equal(
    primaryActionLabel('add', (k) => ({ agentActionAdd: '添加' })[k] || k),
    '添加',
  );
}

// i18n keys exist for agent manage copy.
{
  const src = readFileSync(new URL('../src/saved/saved-i18n.js', import.meta.url), 'utf8');
  const sandbox = { globalThis: {} };
  vm.runInNewContext(src, sandbox);
  const packs = sandbox.globalThis.LookonSavedStrings;
  const need = [
    'agentManageTitle',
    'agentManageLead',
    'agentMineSection',
    'agentAddSection',
    'agentActionAdd',
    'agentActionUpdate',
    'agentActionLogin',
    'agentActionConnect',
    'agentSummaryWebAuto',
    'agentSummaryNeedLogin',
    'agentSummaryNeedReauth',
    'agentSummaryWebOkLocalFail',
    'agentSummaryCatalogAddLocal',
    'agentSummaryCatalogAddWeb',
    'agentLocalOptionalTitle',
    'agentLocalOptionalSub',
    'agentWebChannelTitle',
    'agentLocalChannelTitle',
    'agentLocalCodexTitle',
    'agentConnectDedupHint',
    'sourcesAddTitle',
  ];
  for (const lang of Object.keys(packs)) {
    for (const key of need) {
      assert.ok(packs[lang][key], `locale ${lang} missing ${key}`);
    }
    assert.doesNotMatch(String(packs[lang].agentManageLead || ''), /数据源|通道|localTruth|连接电脑版|Connect desktop/);
    assert.doesNotMatch(String(packs[lang].agentActionConnect || ''), /连接电脑版|Connect desktop/);
    assert.ok(String(packs[lang].agentActionAdd || '').trim(), `${lang} agentActionAdd`);
    assert.doesNotMatch(String(packs[lang].agentActionAdd || ''), /连接电脑版|Connect desktop|更新|Update/);
    assert.doesNotMatch(String(packs[lang].sourcesAddTitle || ''), /^添加 AI$|^Add AI$/);
    assert.doesNotMatch(String(packs[lang].agentManageTitle || ''), /数据源/);
    assert.match(
      String(packs[lang].agentSummaryCatalogAddWeb || ''),
      /自动同步|auto-sync|自動同期|자동 동기|sincroniza|Автосинхрон/i,
    );
  }
}

// Dual web+local products must appear in BOTH catalog lanes.
{
  const view = buildFamilySourcesView({
    memorySources: [],
    conversations: [],
    visitedAgents: [],
    pinnedAgents: [],
  });
  const { webCatalog, localCatalog } = splitCatalogBySyncLane(view.catalog);
  assert.ok(webCatalog.some((r) => r.family === 'workbuddy' && r.catalogLane === 'web'));
  assert.ok(localCatalog.some((r) => r.family === 'workbuddy' && r.catalogLane === 'local'));
  assert.ok(webCatalog.some((r) => r.family === 'claude' && r.catalogLane === 'web'));
  assert.ok(localCatalog.some((r) => r.family === 'claude' && r.catalogLane === 'local'));
  assert.ok(webCatalog.some((r) => r.family === 'chatgpt' && r.catalogLane === 'web'));
  assert.ok(localCatalog.some((r) => r.family === 'chatgpt' && r.catalogLane === 'local'));
  assert.ok(localCatalog.some((r) => r.family === 'codebuddy' && r.catalogLane === 'local'));
  assert.ok(!webCatalog.some((r) => r.family === 'codebuddy'), 'CodeBuddy is local-only');
  assert.ok(localCatalog.every((r) => r.summary?.code === 'catalog_add_local'));
}

console.log('test-saved-family-sources: ok');
