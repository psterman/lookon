#!/usr/bin/env node
/**
 * Offline memory-search eval (slow path — not in run-tests.mjs by default).
 *
 *   node tests/eval-memory-search.mjs --baseline
 *   node tests/eval-memory-search.mjs --semantic
 *   node tests/eval-memory-search.mjs --compare
 *   node tests/eval-memory-search.mjs --compare --feature role|session|synonym|or|all
 *   node tests/eval-memory-search.mjs --layers
 *   node tests/eval-memory-search.mjs --layers --debug-fusion
 *
 * G1 gates strict-path semantic lift only (production default is strict).
 * relaxedWrong is a separate product metric for the opt-in relax CTA — not in G1.
 *
 * G1 is provisional until fixtures are retested on real local exports
 * (see FIXTURE_PROVISIONAL below).
 *
 * +role layer: judge by MRR@10 / nDCG@10 (ranking). Recall@10 membership is
 * set by unboosted RRF cut; role only permutes within top-k.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MemoryTextIndex,
  titleDocId,
  sessionDocId,
} from '../src/saved/saved-memory-index.js';
import { expandQueryTerms } from '../src/saved/memory-query-expand.js';
import {
  mergeHitsByConversation,
  reciprocalRankFusion,
  rerankHitsByBoost,
  fusedToHits,
} from '../src/saved/memory-search-fusion.js';

const root = join(dirname(fileURLToPath(import.meta.url)));
const args = new Set(process.argv.slice(2));
const featureFlag = (() => {
  const i = process.argv.indexOf('--feature');
  return i >= 0 ? String(process.argv[i + 1] || 'all') : 'all';
})();
const debugFusion = args.has('--debug-fusion');

/** Synthetic fixtures must not be treated as a final ship gate. */
const FIXTURE_PROVISIONAL = true;

function loadJsonl(name) {
  const text = readFileSync(join(root, 'fixtures', name), 'utf8');
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

function buildIndex(convs, { sessionAgg = true } = {}) {
  const idx = new MemoryTextIndex();
  for (const c of convs) {
    const cid = c.convId;
    idx.upsert({
      id: titleDocId(cid),
      conversationId: cid,
      kind: 'title',
      role: 'title',
      turnIndex: -1,
      createdAt: 1,
      text: String(c.title || ''),
    });
    const users = [];
    (c.messages || []).forEach((m, i) => {
      idx.upsert({
        id: `${cid}:m${i}`,
        conversationId: cid,
        kind: 'message',
        role: m.role || 'assistant',
        turnIndex: i,
        createdAt: i + 1,
        text: String(m.text || ''),
      });
      if (m.role === 'user' && users.length < 3) users.push(String(m.text || ''));
    });
    if (sessionAgg) {
      const text = [c.title, ...users].filter(Boolean).join('\n');
      if (text) {
        idx.upsert({
          id: sessionDocId(cid),
          conversationId: cid,
          kind: 'session',
          role: 'session',
          turnIndex: -2,
          createdAt: 1,
          text,
        });
      }
    }
  }
  return idx;
}

/**
 * Run index search + conversation merge + RRF.
 * When detail=true, also return mergedAll / mergedLit / fused before cut.
 */
function searchIndex(idx, q, cfg, { detail = false } = {}) {
  const termSources = cfg.expand
    ? expandQueryTerms(q, { enabled: true })
    : undefined;
  const mode = cfg.mode === 'relaxed' ? 'relaxed' : 'strict';
  const roleBoost = cfg.roleBoost !== false;
  const hits = idx.search(q, {
    limit: 40,
    mode,
    roleBoost,
    termSources,
  });
  const relaxed = mode === 'relaxed';
  const litSources = termSources
    ? termSources.filter((t) => t.source === 'literal')
    : undefined;
  const litHits = litSources
    ? idx.search(q, {
        limit: 40,
        mode,
        roleBoost,
        termSources: litSources,
      })
    : hits;
  const mergedAll = mergeHitsByConversation(hits);
  const mergedLit = mergeHitsByConversation(litHits);
  const fused = reciprocalRankFusion([mergedAll, mergedLit]);
  let out = fusedToHits(fused, 10);
  if (roleBoost) out = rerankHitsByBoost(out);
  if (!detail) return { hits: out, relaxed };
  return {
    hits: out,
    relaxed,
    mergedAll,
    mergedLit,
    fused,
    rawHits: hits,
    litHits,
  };
}

function dcg(rels) {
  let s = 0;
  for (let i = 0; i < rels.length; i++) {
    s += rels[i] / Math.log2(i + 2);
  }
  return s;
}

function metricsForQuery(hits, expect) {
  const ranked = hits.map((h) => h.conversationId);
  const expectSet = new Set(expect || []);
  // Empty expect = noise probe (and_miss): success when no hits; not a recall query.
  if (!expectSet.size) {
    return {
      recall: null,
      mrr: null,
      ndcg: null,
      noise: ranked.length > 0 ? 1 : 0,
    };
  }
  let first = -1;
  const rels = ranked.slice(0, 10).map((id, i) => {
    const hit = expectSet.has(id) ? 1 : 0;
    if (hit && first < 0) first = i;
    return hit;
  });
  const recall = rels.some((r) => r > 0) ? 1 : 0;
  const mrr = first >= 0 ? 1 / (first + 1) : 0;
  const ideal = [...rels].sort((a, b) => b - a);
  const idcg = dcg(ideal);
  const ndcg = idcg > 0 ? dcg(rels) / idcg : 0;
  return { recall, mrr, ndcg, noise: null };
}

/** Probe rates independent of the cfg under test (fixed relaxed CTA path). */
function probeRates(idxStrict, idxRelaxed, q, expect) {
  const expectSet = new Set(expect || []);
  if (!expectSet.size) {
    return { strictMiss: null, relaxedWrong: null };
  }
  const strictHits = searchIndex(idxStrict, q, {
    mode: 'strict',
    expand: false,
    roleBoost: false,
  }).hits;
  const relaxedHits = searchIndex(idxRelaxed, q, {
    mode: 'relaxed',
    expand: false,
    roleBoost: false,
  }).hits;
  const strictMiss = strictHits.length === 0 ? 1 : 0;
  const relaxedWrong = relaxedHits
    .slice(0, 10)
    .some((h) => !expectSet.has(h.conversationId))
    ? 1
    : 0;
  return { strictMiss, relaxedWrong };
}

function topCids(rows, n = 10) {
  return (rows || []).slice(0, n).map((r) => r.conversationId);
}

function hasAnyGold(cids, expectSet) {
  return cids.some((id) => expectSet.has(id));
}

/**
 * Diagnose why full (strict stack) can lag +OR (relaxed).
 * Buckets:
 *   orHitsButFullMiss — retrieval-set (strict AND vs OR)
 *   bothHitButFullOutOfTop10 — ranking / RRF cut
 *   fusedWorseThanLit — gold in lit top-10 but not fused top-10 (lit noise hypothesis)
 */
function runDebugFusion(convs, queries) {
  const idxOr = buildIndex(convs, { sessionAgg: false });
  const idxFull = buildIndex(convs, { sessionAgg: true });
  const cfgOr = cfgFor('or');
  const cfgFull = cfgFor('semantic');

  const buckets = {
    scored: 0,
    orHasGold: 0,
    fullHasGold: 0,
    orHitsButFullMiss: 0,
    bothHitButFullOutOfTop10: 0,
    fusedWorseThanLit: 0,
    strictEmpty: 0,
    litOnlyHasGold: 0,
    allHasGold: 0,
    fusedDropsGold: 0,
  };

  console.log('\n--debug-fusion (scored queries; miss / disagreement samples)');
  let samples = 0;
  const maxSamples = 24;

  for (const row of queries) {
    const expect = row.expect || [];
    if (!expect.length) continue;
    const expectSet = new Set(expect);
    buckets.scored += 1;

    const orDetail = searchIndex(idxOr, row.q, cfgOr, { detail: true });
    const fullDetail = searchIndex(idxFull, row.q, cfgFull, { detail: true });

    const orTop = topCids(orDetail.hits);
    const fullTop = topCids(fullDetail.hits);
    const allTop = topCids(fullDetail.mergedAll);
    const litTop = topCids(fullDetail.mergedLit);
    const fusedTop = topCids(fullDetail.fused);

    const orHas = hasAnyGold(orTop, expectSet);
    const fullHas = hasAnyGold(fullTop, expectSet);
    const allHas = hasAnyGold(allTop, expectSet);
    const litHas = hasAnyGold(litTop, expectSet);
    const fusedHas = hasAnyGold(fusedTop, expectSet);
    // Gold present in either raw list (pre top-10 cut of fused membership via merged)
    const fullPoolHas =
      hasAnyGold(
        [
          ...fullDetail.mergedAll.map((r) => r.conversationId),
          ...fullDetail.mergedLit.map((r) => r.conversationId),
        ],
        expectSet,
      );

    if (orHas) buckets.orHasGold += 1;
    if (fullHas) buckets.fullHasGold += 1;
    if (fullDetail.mergedAll.length === 0) buckets.strictEmpty += 1;
    if (litHas) buckets.litOnlyHasGold += 1;
    if (allHas) buckets.allHasGold += 1;
    if (allHas && litHas && !fusedHas) buckets.fusedDropsGold += 1;

    if (orHas && !fullHas) {
      if (!fullPoolHas) buckets.orHitsButFullMiss += 1;
      else buckets.bothHitButFullOutOfTop10 += 1;
    }
    if (litHas && !fusedHas) buckets.fusedWorseThanLit += 1;

    const interesting =
      (orHas && !fullHas) ||
      (litHas && !fusedHas) ||
      (allHas && !fusedHas);
    if (interesting && samples < maxSamples) {
      samples += 1;
      const flags = [
        orHas ? 'orHasGold' : null,
        fullHas ? 'fullHasGold' : null,
        fullDetail.mergedAll.length === 0 ? 'strictEmpty' : null,
        litHas ? 'litHasGold' : null,
        allHas ? 'allHasGold' : null,
        fusedHas ? 'fusedHasGold' : null,
        litHas && !fusedHas ? 'fusedDropsGold' : null,
      ]
        .filter(Boolean)
        .join(',');
      console.log(
        `  q=${JSON.stringify(row.q).slice(0, 60)} expect=${[...expectSet].join('|')} [${flags}]`,
      );
      console.log(`    +OR     ${orTop.slice(0, 5).join(',')}`);
      console.log(`    fullAll ${allTop.slice(0, 5).join(',')}`);
      console.log(`    fullLit ${litTop.slice(0, 5).join(',')}`);
      console.log(`    fused   ${fusedTop.slice(0, 5).join(',')}`);
      console.log(`    full@10 ${fullTop.slice(0, 5).join(',')}`);
    }
  }

  console.log('\ndebug-fusion buckets');
  for (const [k, v] of Object.entries(buckets)) {
    console.log(`  ${k.padEnd(28)} ${v}`);
  }
  const miss = buckets.orHitsButFullMiss;
  const rank = buckets.bothHitButFullOutOfTop10;
  const litNoise = buckets.fusedWorseThanLit;
  let verdict = 'inconclusive';
  if (miss >= rank && miss >= litNoise && miss > 0) {
    verdict =
      'primary: strict-AND retrieval miss vs +OR (no dual-RRF skip needed for relaxed)';
  } else if (litNoise > miss && litNoise > rank) {
    verdict =
      'primary: fusedWorseThanLit — consider dual-RRF only on strict+synonym';
  } else if (rank > miss && rank >= litNoise) {
    verdict = 'primary: ranking/RRF cut (gold in pool but out of full@10)';
  } else if (miss === 0 && rank === 0 && litNoise === 0) {
    verdict = 'no +OR-vs-full disagreement on this fixture';
  }
  console.log(`\ndebug-fusion verdict: ${verdict}`);
  return buckets;
}

function runEval(label, cfg, convs, queries) {
  const idx = buildIndex(convs, { sessionAgg: cfg.sessionAgg !== false });
  // Fixed indexes for probe rates (strict/relaxed without expand/session noise).
  const idxProbeStrict = buildIndex(convs, { sessionAgg: false });
  const idxProbeRelaxed = buildIndex(convs, { sessionAgg: false });

  let recall = 0;
  let mrr = 0;
  let ndcg = 0;
  let n = 0;
  let noiseN = 0;
  let noiseHits = 0;
  let missN = 0;
  let missHits = 0;
  let wrongN = 0;
  let wrongHits = 0;
  let latencySum = 0;
  const byType = {};

  for (const row of queries) {
    const expect = row.expect || [];
    const isNoise = !expect.length;
    const t0 = Date.now();

    // Noise probes always force strict — never score under relaxed/OR.
    const searchCfg = isNoise
      ? { mode: 'strict', expand: false, roleBoost: false, sessionAgg: false }
      : cfg;
    const searchIdx = isNoise ? idxProbeStrict : idx;
    const { hits } = searchIndex(searchIdx, row.q, searchCfg);
    latencySum += Date.now() - t0;

    const m = metricsForQuery(hits, expect);
    const typ = row.type || 'other';
    if (!byType[typ]) byType[typ] = { n: 0, recall: 0, scored: 0 };
    byType[typ].n += 1;

    if (m.noise != null) {
      noiseN += 1;
      noiseHits += m.noise;
    } else {
      recall += m.recall;
      mrr += m.mrr;
      ndcg += m.ndcg;
      n += 1;
      byType[typ].scored += 1;
      byType[typ].recall += m.recall;

      const probe = probeRates(idxProbeStrict, idxProbeRelaxed, row.q, expect);
      if (probe.strictMiss != null) {
        missN += 1;
        missHits += probe.strictMiss;
      }
      if (probe.relaxedWrong != null) {
        wrongN += 1;
        wrongHits += probe.relaxedWrong;
      }
    }
  }

  return {
    label,
    n,
    recallAt10: n ? recall / n : 0,
    mrrAt10: n ? mrr / n : 0,
    ndcgAt10: n ? ndcg / n : 0,
    noiseRate: noiseN ? noiseHits / noiseN : 0,
    strictMissRate: missN ? missHits / missN : 0,
    // Product metric for opt-in relax CTA — not a G1 gate input.
    relaxedWrongRate: wrongN ? wrongHits / wrongN : 0,
    avgLatencyMs: n + noiseN ? latencySum / (n + noiseN) : 0,
    byType: Object.fromEntries(
      Object.entries(byType).map(([k, v]) => [
        k,
        {
          n: v.n,
          recallAt10: v.scored ? v.recall / v.scored : null,
        },
      ]),
    ),
  };
}

function cfgFor(kind) {
  const k = kind === 'semantic' && featureFlag !== 'all' ? featureFlag : kind;
  if (k === 'baseline') {
    return {
      mode: 'strict',
      expand: false,
      roleBoost: false,
      sessionAgg: false,
    };
  }
  if (k === 'or' || k === 'relaxed') {
    return {
      mode: 'relaxed',
      expand: false,
      roleBoost: false,
      sessionAgg: false,
    };
  }
  // Full semantic stack matches production defaults: strict + expand/role/session.
  const all = {
    mode: 'strict',
    expand: true,
    roleBoost: true,
    sessionAgg: true,
  };
  if (k === 'role') {
    return { ...all, expand: false, sessionAgg: false, roleBoost: true, mode: 'strict' };
  }
  if (k === 'session') {
    return { ...all, expand: false, roleBoost: false, sessionAgg: true, mode: 'strict' };
  }
  if (k === 'synonym') {
    return { ...all, expand: true, roleBoost: false, sessionAgg: false, mode: 'strict' };
  }
  return all;
}

function printRow(r) {
  console.log(
    `${r.label.padEnd(12)} Recall@10=${r.recallAt10.toFixed(3)}  MRR@10=${r.mrrAt10.toFixed(3)}  nDCG@10=${r.ndcgAt10.toFixed(3)}  noise=${r.noiseRate.toFixed(3)}  strictMiss=${r.strictMissRate.toFixed(3)}  avgMs=${r.avgLatencyMs.toFixed(2)}  n=${r.n}`,
  );
  for (const [typ, v] of Object.entries(r.byType)) {
    const rec = v.recallAt10 == null ? 'n/a' : v.recallAt10.toFixed(3);
    console.log(`  ${typ.padEnd(10)} recall=${rec} (n=${v.n})`);
  }
}

function fmt(n) {
  return Number.isFinite(n) ? n.toFixed(3) : '  —  ';
}

function printLayerTable(rows) {
  const labels = rows.map((r) => r.label);
  const pad = Math.max(14, ...labels.map((l) => l.length + 2));
  const head = `${'metric'.padEnd(14)}${labels.map((l) => l.padStart(pad)).join('')}`;
  console.log('\nlayers');
  console.log(head);
  // G1 / ranking metrics first. +role: prefer MRR@10 / nDCG@10 over Recall.
  const metrics = [
    ['Recall@10', (r) => r.recallAt10],
    ['strictMissRate', (r) => r.strictMissRate],
    ['noiseRate', (r) => r.noiseRate],
    ['MRR@10', (r) => r.mrrAt10],
    ['nDCG@10', (r) => r.ndcgAt10],
  ];
  for (const [name, get] of metrics) {
    console.log(
      `${name.padEnd(14)}${rows.map((r) => fmt(get(r)).padStart(pad)).join('')}`,
    );
  }
  console.log(
    '\n+role note: judge ranking via MRR@10 / nDCG@10; Recall@10 membership is RRF-cut (role only permutes within top-k).',
  );
}

/** Separate product metric: fixed relaxed-probe wrong-hit rate (not in G1). */
function printRelaxedQuality(rate) {
  console.log('\nrelaxedQuality (product metric — not in G1)');
  console.log(
    `  relaxedWrongRate=${rate.toFixed(3)}  (fixed probe: mode=relaxed, no expand/role; informs keep/copy of relax CTA)`,
  );
}

const convs = loadJsonl('memory-eval.jsonl');
const queries = loadJsonl('memory-eval-queries.jsonl');

const typeCounts = {};
for (const q of queries) {
  const t = q.type || 'other';
  typeCounts[t] = (typeCounts[t] || 0) + 1;
}
console.log(
  `fixtures: convs=${convs.length} queries=${queries.length} types=${JSON.stringify(typeCounts)}${FIXTURE_PROVISIONAL ? ' [PROVISIONAL synthetic]' : ''}`,
);

const wantBaseline = args.has('--baseline') || args.has('--compare') || args.has('--layers') || args.size === 0;
const wantSemantic = args.has('--semantic') || args.has('--compare') || args.size === 0;
const wantLayers = args.has('--layers') || args.has('--compare');

let base = null;
let sem = null;
if (wantBaseline) {
  base = runEval('baseline', cfgFor('baseline'), convs, queries);
  printRow(base);
}
if (wantSemantic) {
  const label =
    featureFlag === 'all' || !args.has('--feature')
      ? 'semantic'
      : `feat:${featureFlag}`;
  sem = runEval(label, cfgFor('semantic'), convs, queries);
  printRow(sem);
}

if (wantLayers) {
  const layers = [
    runEval('baseline', cfgFor('baseline'), convs, queries),
    runEval('+OR', cfgFor('or'), convs, queries),
    runEval('+session', cfgFor('session'), convs, queries),
    runEval('+synonym', cfgFor('synonym'), convs, queries),
    runEval('+role', cfgFor('role'), convs, queries),
    runEval('full', cfgFor('semantic'), convs, queries),
  ];
  printLayerTable(layers);
  if (!sem) sem = layers[layers.length - 1];
  if (!base) base = layers[0];
}

if (debugFusion) {
  runDebugFusion(convs, queries);
}

if ((args.has('--compare') || wantLayers) && base && sem) {
  const lift = (sem.recallAt10 - base.recallAt10) * 100;
  console.log('\ncompare');
  console.log(
    `              baseline   semantic   lift\n` +
      `Recall@10      ${base.recallAt10.toFixed(3)}      ${sem.recallAt10.toFixed(3)}    ${lift >= 0 ? '+' : ''}${lift.toFixed(1)}pp\n` +
      `MRR@10         ${base.mrrAt10.toFixed(3)}      ${sem.mrrAt10.toFixed(3)}\n` +
      `nDCG@10        ${base.ndcgAt10.toFixed(3)}      ${sem.ndcgAt10.toFixed(3)}\n` +
      `noiseRate      ${base.noiseRate.toFixed(3)}      ${sem.noiseRate.toFixed(3)}\n` +
      `strictMiss     ${base.strictMissRate.toFixed(3)}      ${sem.strictMissRate.toFixed(3)}`,
  );
  printRelaxedQuality(sem.relaxedWrongRate);
  // G1: strict-path semantic gain only. relaxedWrong is product metric, not a gate.
  const gate =
    lift >= 25 &&
    sem.noiseRate <= base.noiseRate + 0.05 + 1e-9 &&
    sem.mrrAt10 + 1e-9 >= base.mrrAt10 - 0.05 &&
    sem.ndcgAt10 + 1e-9 >= base.ndcgAt10 - 0.05;
  if (FIXTURE_PROVISIONAL) {
    console.log(
      '\nG1 soft-check: PROVISIONAL (synthetic fixtures — retest on real local exports before treating as ship gate)',
    );
  }
  console.log(
    gate
      ? '\nG1 soft-check: PASS (lift≥25pp; noise/MRR/nDCG guards)'
      : '\nG1 soft-check: FAIL / needs L2 tuning',
  );
  console.log(
    gate
      ? 'L3-a: eligible as explicit opt-in (not debounce hot path); embeddings store still deferred.'
      : 'L3-a: defer until L2 lift clears G1.',
  );
  process.exitCode = 0;
}

console.log('eval-memory-search: ok');
