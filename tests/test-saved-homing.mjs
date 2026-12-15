/**
 * Acceptance: Lookon timeline homing + DSH hostIndex absorb.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const page = readFileSync(join(root, 'src/saved/saved-page.js'), 'utf8');
const nav = readFileSync(join(root, 'src/saved/saved-timeline-nav.js'), 'utf8');
const bg = readFileSync(join(root, 'src/saved/saved-background.js'), 'utf8');
const chatgptSrc = readFileSync(join(root, 'src/saved/saved-chatgpt.js'), 'utf8');

assert.ok(existsSync(join(root, 'src/saved/saved-timeline-nav.js')), 'nav module file exists');

// Inject order: timeline-nav before saved-page.
assert.match(bg, /'src\/saved\/saved-timeline-nav\.js'/);
const navIdx = bg.indexOf("'src/saved/saved-timeline-nav.js'");
const pageIdx = bg.indexOf("'src/saved/saved-page.js'");
assert.ok(navIdx >= 0 && pageIdx > navIdx, 'saved-timeline-nav.js must inject before saved-page.js');

// Homing phases + policy table.
assert.match(nav, /homingPolicyFor/);
assert.match(nav, /['"]seek['"]/);
assert.match(nav, /waitOlder/);
assert.match(nav, /['"]align['"]/);
assert.match(nav, /['"]end['"]/);
assert.match(nav, /phases:\s*Object\.freeze\(\s*\[\s*['"]seek['"]\s*,\s*['"]waitOlder['"]\s*,\s*['"]align['"]\s*,\s*['"]end['"]/);

// chatgpt = step; dsh = hostIndex; doubao+perplexity bypass.
assert.match(nav, /id === ['"]chatgpt['"][\s\S]{0,200}mode:\s*['"]step['"]/);
assert.match(nav, /id === ['"]dsh['"][\s\S]{0,220}mode:\s*['"]hostIndex['"]/);
assert.match(nav, /id === ['"]doubao['"]\s*\|\|\s*id === ['"]perplexity['"][\s\S]{0,120}mode:\s*['"]bypass['"]/);
assert.doesNotMatch(nav, /id === ['"]doubao['"]\s*\|\|\s*id === ['"]dsh['"]\s*\|\|\s*id === ['"]perplexity['"]/);
assert.match(nav, /mode:\s*['"]bisect['"]/);
assert.match(nav, /hostNavigate/);
assert.match(nav, /getMountedTurns/);

// runSeek + merge export.
assert.match(nav, /async function runSeek/);
assert.match(nav, /function mergeMountedWindow/);
assert.match(nav, /LookonTimelineNav/);

// Page wiring.
assert.match(page, /LOOKON_SAVED_BUILD\s*=\s*['"]20261215-chatgpt-dots-v2['"]/);
assert.match(page, /ChatGPT virtualizes hard/);
assert.match(bg, /https:\/\/\*\.chatgpt\.com\/\*/);
assert.match(bg, /https:\/\/\*\.chat\.openai\.com\/\*/);
assert.match(bg, /Dots threads \/dots\//);
assert.match(chatgptSrc, /Dots threads|hex32ToUuid|listConversationIdCandidates/);
assert.match(page, /conversationIdCandidates/);
assert.match(nav, /__lookonNavBuild:\s*['"]20261215-chatgpt-dots-v2['"]/);
assert.match(page, /fabCmdTimeline|AI目录/);
assert.match(page, /function locateMounted\s*\(/);
assert.match(page, /homingPolicyFor/);
assert.match(page, /Nav\(\)\?\.runSeek|LookonTimelineNav/);
assert.match(page, /remountByQuestion/);
assert.match(page, /settleOntoQuestion/);
assert.match(page, /hostIndex|hostNavigate/);
assert.match(page, /homingMode !== ['"]bypass['"]/);
assert.match(page, /mode === ['"]bypass['"]/);
assert.match(page, /function dshRevealTurn/);
assert.match(page, /dshRevealTurn[\s\S]{0,900}remountByQuestion/);

// Must not remount via scrollIntoView as primary path (align comment).
assert.match(page, /never scrollIntoView/);

// merge + scroll delegated through nav when present.
assert.match(page, /mergeMountedWindow\(accum,\s*mounted,\s*reverse,\s*\{/);
assert.match(page, /forceScrollTo/);
assert.match(nav, /questionNode:\s*\n\s*live\.questionNode/);

console.log('saved-homing: acceptance markers passed');
