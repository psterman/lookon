/**
 * Acceptance self-check for Lookon timeline rail UX (no browser).
 * Fails if the shipped saved-page.js regresses to laggy / popup / duplicate patterns.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/saved/saved-page.js'), 'utf8');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Focus tracking: transform scrub, not width layout anim; coalesce pointer Y.
assert(/transform-origin:\s*right center/.test(src), 'rail pills must use scaleX (transform-origin)');
assert(!/width \.2[28]s/.test(src), 'must not animate pill width (layout lag)');
assert(/pendingY/.test(src), 'pointermove must coalesce latest Y');
assert(/rail\.onpointermove/.test(src), 'nearest-dot scrub via pointermove');
assert(/is-hold/.test(src), 'scrubbing tip must snap with is-hold (no chase anim)');
assert(!/top \.1[24]s/.test(src), 'tip must not transition top');

// Tip stay + rail leave only.
assert(/rail\.addEventListener\('pointerleave'/.test(src), 'dismiss only on whole-rail leave');
assert(/relatedInside\(tip/.test(src) || /relatedInside\(ui\?\.tip/.test(src), 'tip↔rail hover bridge');

// No duplicate jump label; bookmark in tip not panel.
assert(/mode === 'ready'[\s\S]*?bookmark[\s\S]*?saveCandidate/.test(src), 'ready tip bookmarks via saveCandidate');
assert(!/mode === 'ready'[\s\S]{0,400}showPicker\(railRows/.test(src), 'ready tip must not open showPicker');
assert(!/mode === 'ready'[\s\S]{0,200}tip-hint[\s\S]{0,80}jumpHere/.test(src), 'ready tip must not duplicate jumpHere hint');

// Shrink others while focused.
assert(/rail\.is-focus/.test(src), 'is-focus shrinks idle pills');
assert(/classList\.toggle\('is-focus'/.test(src), 'setRailClasses toggles is-focus');

console.log('saved rail ux: acceptance markers passed');
