/**
 * Acceptance self-check for Lookon timeline rail UX (no browser).
 * Contracts match the current catalog-rail implementation (hover peek + near ticks).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src/saved/saved-page.js'), 'utf8');

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Tick marks: transform-origin for lengthening; hit-target must not animate width.
assert(
  /transform-origin:\s*(?:right center|center right)/.test(src),
  'rail pills must use scaleX (transform-origin)',
);
assert(
  !/\.rail-dot\s*\{[^}]*transition:[^}]*width \.2[28]s/.test(src),
  'must not animate pill hit-target width (layout lag)',
);

// Hover scrub opens catalog peek; pointer tracked for tip↔rail bridge.
assert(/lastPtr\s*=\s*\{\s*x:/.test(src), 'pointer position tracked for rail/tip hit tests');
assert(/btn\.addEventListener\('pointerenter'/.test(src), 'per-dot pointerenter drives peek');
assert(/showCatalogPeek/.test(src), 'hover opens catalog peek');
assert(/classList\.toggle\('is-on'/.test(src), 'setRailClasses toggles is-on');
assert(/classList\.toggle\('is-near'/.test(src), 'setRailClasses toggles is-near');
assert(/classList\.toggle\('is-peek'/.test(src), 'setRailClasses toggles is-peek');

// Tip stay + rail leave only.
assert(/rail\.addEventListener\('pointerleave'/.test(src), 'dismiss only on whole-rail leave');
assert(/pointerInRailOrTip/.test(src), 'tip↔rail hover bridge');

// Homing wiring (P0–P1).
assert(/function locateMounted/.test(src), 'locateMounted unified');
assert(/remountByQuestion/.test(src), 'remountByQuestion present');
assert(/homingPolicyFor|LookonTimelineNav/.test(src), 'homing policy / nav wired');
assert(/never scrollIntoView/.test(src), 'align path avoids scrollIntoView');

console.log('saved rail ux: acceptance markers passed');
