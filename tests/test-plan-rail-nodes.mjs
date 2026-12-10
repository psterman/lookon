/**
 * Unit test for chapter-aware rail node planning (LookonVideoRailTipUx.planRailNodes).
 * Loads the IIFE by evaluating the file in a minimal globalThis.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'src/video/video-rail-tip-ux.js'), 'utf8');
const sandbox = { globalThis: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(src, sandbox);
const Ux = sandbox.LookonVideoRailTipUx || sandbox.globalThis.LookonVideoRailTipUx;
assert.ok(Ux && typeof Ux.planRailNodes === 'function', 'planRailNodes exported');

const segs = Array.from({ length: 100 }, (_, i) => ({
  from: i * 10,
  content: `cue ${i}`,
}));

// No chapters → even subsample, not first-N only.
{
  const nodes = Ux.planRailNodes(segs, [], 11);
  assert.equal(nodes.length, 11);
  assert.equal(nodes[0].index, 0);
  assert.equal(nodes[nodes.length - 1].index, 99);
  assert.ok(nodes.some((n) => n.index > 50), 'spans whole timeline');
  assert.ok(nodes.every((n) => !n.isChapter));
}

// Chapters → every chapter start kept + proportional fill.
{
  const chapters = [
    { title: 'Intro', time: 0 },
    { title: 'Middle', time: 300 },
    { title: 'End', time: 700 },
  ];
  const nodes = Ux.planRailNodes(segs, chapters, 20);
  const chapterNodes = nodes.filter((n) => n.isChapter);
  assert.ok(chapterNodes.length >= 3, 'keeps chapter landmarks');
  assert.ok(
    chapterNodes.some((n) => n.title === 'Middle'),
    'preserves chapter title',
  );
  assert.ok(nodes.length <= 20);
  assert.ok(nodes[0].index === 0);
  // Middle chapter (~index 30) must appear.
  assert.ok(nodes.some((n) => n.index === 30));
}

// Tip catalog interleaves chapter headers before cue rows.
{
  const chapters = [
    { title: 'Intro', time: 0 },
    { title: 'Middle', time: 300 },
  ];
  const entries = Ux.catalogEntriesWithChapters([0, 1, 30, 31], segs, chapters);
  assert.equal(entries[0].type, 'chapter');
  assert.equal(entries[0].title, 'Intro');
  assert.equal(entries[1].type, 'cue');
  assert.equal(entries[1].index, 0);
  const mid = entries.findIndex((e) => e.type === 'chapter' && e.title === 'Middle');
  assert.ok(mid >= 0);
  assert.equal(entries[mid + 1].type, 'cue');
  assert.equal(entries[mid + 1].index, 30);
}

console.log('test-plan-rail-nodes: ok');
