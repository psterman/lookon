import assert from 'node:assert/strict';
import '../src/saved/saved-import-chatgpt.js';

const {
  parseConversationsJson,
  looksLikeConversationsJson,
  buildChatgptImportPayloads,
  selectActiveLineage,
  extractConversationsFromZip,
  conversationToPayload,
  conversationImportRevision,
} = globalThis.LookonChatgptImport;

function sampleConversation({
  id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  title = 'Force laws',
  current = 'n-asst-1',
} = {}) {
  return {
    title,
    create_time: 1700000000,
    update_time: 1700001000,
    conversation_id: id,
    current_node: current,
    mapping: {
      'client-created-root': {
        id: 'client-created-root',
        parent: null,
        children: ['n-user-1'],
      },
      'n-user-1': {
        id: 'n-user-1',
        parent: 'client-created-root',
        children: ['n-asst-1', 'n-asst-alt'],
        message: {
          id: 'msg-user-1',
          author: { role: 'user' },
          create_time: 1700000000,
          content: { content_type: 'text', parts: ['Explain F=ma'] },
        },
      },
      'n-asst-1': {
        id: 'n-asst-1',
        parent: 'n-user-1',
        children: [],
        message: {
          id: 'msg-asst-1',
          author: { role: 'assistant' },
          create_time: 1700000100,
          content: {
            content_type: 'text',
            parts: ['## Newton\n\n**F = ma**'],
          },
        },
      },
      'n-asst-alt': {
        id: 'n-asst-alt',
        parent: 'n-user-1',
        children: [],
        message: {
          id: 'msg-asst-alt',
          author: { role: 'assistant' },
          create_time: 1700000200,
          content: { content_type: 'text', parts: ['Alternate branch answer'] },
        },
      },
    },
  };
}

// Re-import an unchanged export can skip; a newer export of the same conversation must run.
{
  const first = conversationToPayload(sampleConversation());
  const changed = conversationToPayload(sampleConversation());
  changed.messages[1].content += '\nAdded later';
  assert.equal(conversationImportRevision(first), conversationImportRevision(first));
  assert.notEqual(conversationImportRevision(first), conversationImportRevision(changed));
}

// Detect official export shape
{
  const json = JSON.stringify([sampleConversation()]);
  assert.equal(looksLikeConversationsJson(json), true);
  assert.equal(looksLikeConversationsJson('{"hello":1}'), false);
}

// Active lineage only (current_node wins; alt branch not swallowed)
{
  const row = sampleConversation();
  const lineage = selectActiveLineage(row.mapping, row.current_node);
  const ids = lineage.map((n) => n.id);
  assert.ok(ids.includes('n-asst-1'));
  assert.ok(!ids.includes('n-asst-alt'), 'inactive branch must stay out of active lineage');
  const payload = conversationToPayload(row);
  assert.equal(payload.conversation.platform, 'chatgpt');
  assert.equal(payload.conversation.source, 'web');
  assert.equal(payload.conversation.sourceKind, 'chatgpt_export');
  assert.equal(payload.conversation.externalId, row.conversation_id);
  assert.equal(payload.messages.length, 2);
  assert.equal(payload.messages[0].externalId, 'msg-user-1');
  assert.equal(payload.messages[1].externalId, 'msg-asst-1');
  assert.ok(payload.messages[1].content.includes('## Newton'));
  assert.equal(payload.messages[1].contentFormat, 'markdown');
  // Native ids retained; legacy aliases present for P0.8
  assert.ok(payload.messages[0].legacyExternalIds.includes('msg-user-1:user'));
  assert.ok(payload.messages[1].legacyExternalIds.includes('msg-user-1:assistant'));
}

// Array + single-object + wrapped conversations key
{
  const a = parseConversationsJson(JSON.stringify([sampleConversation()]));
  assert.equal(a.payloads.length, 1);
  const b = parseConversationsJson(JSON.stringify(sampleConversation()));
  assert.equal(b.payloads.length, 1);
  const c = parseConversationsJson(
    JSON.stringify({ conversations: [sampleConversation(), sampleConversation({ id: 'ffffffff-1111-2222-3333-444444444444', title: 'Two' })] }),
  );
  assert.equal(c.payloads.length, 2);
}

// Chunked multi-file build (idempotent payloads; upsert dedupes by externalId)
{
  const text = JSON.stringify([
    sampleConversation({ id: '11111111-2222-3333-4444-555555555555' }),
    sampleConversation({ id: '66666666-7777-8888-9999-aaaaaaaaaaaa', title: 'B' }),
  ]);
  const once = buildChatgptImportPayloads([{ name: 'conversations.json', text }]);
  assert.equal(once.payloads.length, 2);
  assert.equal(once.stats.sessions, 2);
  const twice = buildChatgptImportPayloads([
    { name: 'conversations.json', text },
    { name: 'conversations-copy.json', text },
  ]);
  assert.equal(twice.payloads.length, 4);
  const ids = twice.payloads.map((p) => p.conversation.externalId);
  assert.equal(new Set(ids).size, 2, 'duplicate files share externalIds for merge upsert');
}

// Stored ZIP (method 0) containing conversations.json
{
  const json = JSON.stringify([sampleConversation({ id: 'zzzzzzzz-yyyy-xxxx-wwww-vvvvvvvvvvvv' })]);
  const name = 'chatgpt-export/conversations.json';
  const nameBytes = new TextEncoder().encode(name);
  const dataBytes = new TextEncoder().encode(json);
  const local = new Uint8Array(30 + nameBytes.length + dataBytes.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true);
  lv.setUint16(8, 0, true); // stored
  lv.setUint32(18, dataBytes.length, true);
  lv.setUint32(22, dataBytes.length, true);
  lv.setUint16(26, nameBytes.length, true);
  local.set(nameBytes, 30);
  local.set(dataBytes, 30 + nameBytes.length);

  const central = new Uint8Array(46 + nameBytes.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true);
  cv.setUint16(10, 0, true);
  cv.setUint32(20, dataBytes.length, true);
  cv.setUint32(24, dataBytes.length, true);
  cv.setUint16(28, nameBytes.length, true);
  cv.setUint32(42, 0, true); // local header at 0
  central.set(nameBytes, 46);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, central.length, true);
  ev.setUint32(16, local.length, true);

  const zip = new Uint8Array(local.length + central.length + eocd.length);
  zip.set(local, 0);
  zip.set(central, local.length);
  zip.set(eocd, local.length + central.length);

  const extracted = await extractConversationsFromZip(zip.buffer);
  const parsed = parseConversationsJson(extracted);
  assert.equal(parsed.payloads.length, 1);
  assert.equal(parsed.payloads[0].conversation.externalId, 'zzzzzzzz-yyyy-xxxx-wwww-vvvvvvvvvvvv');
}

console.log('test-saved-import-chatgpt: ok');
