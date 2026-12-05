/** Lookon must not TTL/warm-mint blank Kimi chats. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const bg = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'background.js'), 'utf8');
const core = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/providers/kimi-core.js'), 'utf8');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

assert(/purgeChatsNamed/.test(core), 'purgeChatsNamed missing');
assert(/scrubBlankLookonChats/.test(bg), 'scrub helper missing');
assert(/loadPersistedKimiChatId\(\)/.test(bg), 'warm must only load persisted id');
// warmKimiSession body must not mint chats; chatKimi.once() may call ensureLookonChatId after warm.
{
  const warmFn = bg.match(
    /async function warmKimiSession\b[\s\S]*?\nasync function chatKimi\b/,
  );
  assert(warmFn, 'warmKimiSession block missing');
  assert(
    !/ensureLookonChatId/.test(warmFn[0]),
    'warm must not ensureLookonChatId (creates blank chats)',
  );
}
assert(/ensureLookonChatId\(warm\.accessToken/.test(bg), 'real chat still creates lazily');
assert(
  /chat_stream_empty/.test(bg),
  'empty Kimi SSE should recreate chat like 404',
);
assert(!/KIMI_CHAT_TTL_MS/.test(bg), 'TTL recreate must stay gone');

console.log('kimi chat reuse: acceptance markers passed');
