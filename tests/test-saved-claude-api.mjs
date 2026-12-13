/** node tests/test-saved-claude-api.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  pickChatOrg,
  selectActiveLineage,
  claudeDetailToOutlinePrompts,
  claudeApiToPayload,
  filterSummariesNeedingFetch,
} from '../src/saved/saved-claude-api.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = JSON.parse(readFileSync(join(dir, 'fixtures/saved-claude-api.json'), 'utf8'));

{
  const org = pickChatOrg(fixture.organizations);
  assert.equal(org.uuid, 'org-chat-1');
  assert.equal(pickChatOrg([]), null);
  assert.equal(pickChatOrg([{ uuid: 'only' }]).uuid, 'only');
}

{
  const lineage = selectActiveLineage(
    fixture.detail.chat_messages,
    fixture.detail.current_leaf_message_uuid,
  );
  assert.equal(lineage.length, 2);
  assert.equal(lineage[0].uuid, 'm-u1');
  assert.equal(lineage[1].uuid, 'm-a2');
  assert.equal(selectActiveLineage(fixture.detail.chat_messages, '').length, 3);
  assert.equal(selectActiveLineage(fixture.detail.chat_messages, 'missing').length, 3);
}

{
  const payload = claudeApiToPayload(fixture.detail);
  assert.ok(payload);
  assert.equal(payload.conversation.platform, 'claude');
  assert.equal(payload.conversation.source, 'web');
  assert.equal(payload.conversation.externalId, 'conv-branch');
  assert.equal(payload.conversation.sourceUrl, 'https://claude.ai/chat/conv-branch');
  assert.equal(payload.conversation.title, 'Branch demo');
  assert.equal(payload.messages.length, 2);
  assert.equal(payload.messages[0].role, 'user');
  assert.equal(payload.messages[0].content, 'Hello Claude');
  assert.equal(payload.messages[0].externalId, 'm-u1');
  assert.ok(payload.messages[0].legacyExternalIds?.includes('m-u1:user'));
  assert.equal(payload.messages[1].role, 'assistant');
  assert.equal(payload.messages[1].content, 'Active branch reply');
  assert.equal(payload.messages[1].externalId, 'm-a2');
  assert.ok(payload.messages[1].legacyExternalIds?.includes('m-u1:assistant'));
  assert.doesNotMatch(payload.messages[1].content, /secret/);
  assert.equal(payload.remoteUpdatedAt, '2026-11-30T12:00:00.000000Z');
  assert.equal(payload.conversation.timeSource, 'api');
  assert.equal(payload.conversation.createdAt, Date.parse('2026-11-20T12:00:00.000000Z'));
  assert.equal(payload.conversation.lastActivityAt, Date.parse('2026-11-30T12:00:00.000000Z'));
  assert.equal(claudeApiToPayload({}), null);
  assert.equal(claudeApiToPayload({ uuid: 'x', chat_messages: [] }), null);
}

{
  const prompts = claudeDetailToOutlinePrompts(fixture.detail);
  assert.equal(prompts.length, 1);
  assert.equal(prompts[0].question, 'Hello Claude');
  assert.equal(prompts[0].answer, 'Active branch reply');
  assert.equal(prompts[0].messageId, 'm-u1');
  assert.equal(prompts[0].answerMessageId, 'm-a2');
  assert.equal(prompts[0].outlineIndex, 0);
  assert.doesNotMatch(prompts[0].answer, /secret/);
  assert.equal(claudeDetailToOutlinePrompts({ chat_messages: [] }).length, 0);
}

{
  const need = filterSummariesNeedingFetch(fixture.summaries, {
    'conv-keep': '2026-11-01T10:00:00.000000Z',
  });
  assert.equal(need.length, 1);
  assert.equal(need[0].uuid, 'conv-new');
}

{
  const bg = readFileSync(join(dir, 'src/saved/saved-background.js'), 'utf8');
  assert.match(bg, /from '\.\/saved-claude-api\.js'/);
  assert.match(bg, /claudeApiToPayload/);
  assert.match(bg, /filterSummariesNeedingFetch/);
  // Quiet must reach ensureClaudeAiTab and never tabs.create when no Claude tab.
  assert.match(bg, /ensureClaudeAiTab\(\{\s*createIfMissing:\s*!quiet\s*\}\)/);
  assert.match(bg, /createIfMissing:\s*false|if \(!createIfMissing\) return null/);
  assert.match(bg, /syncClaudeApiSessions\(\{\s*quiet\s*\}\)/);
  assert.match(bg, /msg\.quiet/);
  // Partial = real errors among attempted rows, not incremental skips.
  assert.match(bg, /stats\.partial\s*=\s*stats\.errors\s*>\s*0\s*&&\s*stats\.sessions\s*>\s*0/);
  // localTruth must apply even when force:true.
  assert.match(bg, /isLocalTruthPlatformConnected\(conv\.platform\)/);
  assert.doesNotMatch(
    bg,
    /if\s*\(\s*!msg\.force\s*&&\s*\(await isLocalTruthPlatformConnected/,
  );
  assert.match(bg, /stats\.quota\s*=\s*true/);
  assert.match(bg, /error:\s*'quota'/);
  // No-op / all-skipped sync is success (upToDate), not failure.
  assert.match(bg, /stats\.upToDate\s*=/);
}

{
  const panel = readFileSync(join(dir, 'src/saved/saved-panel.js'), 'utf8');
  assert.match(panel, /type:\s*'saved:memorySyncClaudeApi',\s*quiet:\s*!!quiet/);
  assert.doesNotMatch(
    panel,
    /Number\(out\.sessions\)\s*<\s*Number\(out\.listed\)/,
  );
  assert.match(panel, /errN\s*>\s*0\s*&&\s*sessN\s*>\s*0/);
  // API fail + DOM fallback success → partial (not silent ok / not hard fail only).
  assert.match(panel, /api_failed_dom_ok/);
  assert.match(panel, /fallbackDom\s*&&\s*!quiet[\s\S]*partial:\s*true/);
  // Claude sync must not show bookmark storage「操作失败 / 释放存储空间」copy.
  assert.match(panel, /agentSyncFailed/);
  assert.match(panel, /agentSyncUpToDate/);
  {
    const start = panel.indexOf('async function syncClaudeSessionApi');
    const end = panel.indexOf('async function syncWebDomTabsOnly', start);
    const body = start >= 0 && end > start ? panel.slice(start, end) : '';
    assert.match(body, /tr\('agentSyncFailed'\)/);
    assert.match(body, /tr\('agentSyncUpToDate'\)/);
    assert.match(body, /upToDate/);
    assert.match(body, /hasLocal/);
    assert.match(body, /All listed rows already stamped|已是最新/);
    assert.doesNotMatch(body, /setImportChip\(\{\s*text:\s*tr\('failed'\)/);
  }
  {
    const i18nSaved = readFileSync(join(dir, 'src/saved/saved-i18n.js'), 'utf8');
    assert.match(i18nSaved, /agentSyncUpToDate/);
    assert.match(i18nSaved, /agentSyncPending/);
    assert.match(i18nSaved, /已是最新，无需更新/);
    assert.match(panel, /tr\('agentSyncPending'\)/);
  }
}

console.log('saved-claude-api: ok');
