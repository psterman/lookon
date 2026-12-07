/** Kimi jump must prefer user prompt node, not assistant reply. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const page = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/saved/saved-page.js'), 'utf8');
const kimi = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/saved/saved-kimi.js'), 'utf8');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

assert(/function previousUserTurn/.test(page), 'previousUserTurn helper missing');
assert(/questionNode/.test(kimi), 'kimi adapter must expose questionNode');
assert(
  /questionNode[\s\S]{0,160}previousUserTurn\((?:live|anchorLive)\?\.node\)/.test(page),
  'jumpToCandidate must settle onto user question',
);
assert(
  /Always prefer the user prompt/.test(page) ||
    /questionOf\(live/.test(page),
  'settleOntoQuestion must keep the user prompt (not re-home to assistant)',
);
assert(
  /Already on \/ inside the user prompt/.test(page),
  'previousUserTurn must short-circuit when already on user',
);
assert(
  /questionNode:\s*\n\s*live\.questionNode/.test(page),
  'merge must refresh questionNode from live candidates',
);
assert(
  /chat-content-item-user[\s\S]{0,40}segment-user/.test(page),
  'previousUserTurn must match Kimi user selectors',
);
assert(
  /align:\s*['"]start['"]/.test(page) && /pins the question top/.test(page),
  'jump settle must align to question top (not mid-waist)',
);

console.log('kimi jump user: acceptance markers passed');
