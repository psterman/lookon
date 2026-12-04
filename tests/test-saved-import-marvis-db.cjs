/** node tests/test-saved-import-marvis-db.cjs — sql.js path (must stay CommonJS). */
'use strict';

const fs = require('fs');
const path = require('path');
const { createSqlJs } = require('./helpers/load-sqljs.cjs');
const api = require('../src/saved/saved-import-marvis.js');

const root = path.join(__dirname, '..');
const fixtureDb = path.join(root, 'tests', 'fixtures', 'marvis-mini.db');

async function main() {
  if (!fs.existsSync(fixtureDb)) {
    throw new Error('missing tests/fixtures/marvis-mini.db — run scripts/_mk_marvis_fixture.py');
  }

  const { SQL, initSqlJs, wasmUrl } = await createSqlJs();
  const bytes = fs.readFileSync(fixtureDb);
  const db = new SQL.Database(bytes);
  const pairs = api.extractPairsFromSqlJsDb(db);
  db.close();

  if (pairs.length !== 1) throw new Error('synth pairs ' + pairs.length);
  if (pairs[0].question !== '你好 Marvis') throw new Error('synth q');
  if (pairs[0].answer !== '最终回答') throw new Error('synth a ' + pairs[0].answer);
  if (pairs[0].answer_source !== 'isFinal') throw new Error('synth source');

  const out = await api.buildMarvisDbImportPayloads(bytes, {
    initSqlJs,
    wasmUrl,
    fileName: 'data.db',
  });
  if (out.stats.sessions !== 1 || out.stats.pairs !== 1) {
    throw new Error('db build stats ' + JSON.stringify(out.stats));
  }
  if (out.payloads[0].conversation.platform !== 'marvis') throw new Error('db platform');
  if (out.payloads[0].messages[1].content !== '最终回答') throw new Error('db answer');

  const appdata = process.env.APPDATA || '';
  const userRoot = path.join(appdata, 'Tencent', 'Marvis', 'User');
  if (fs.existsSync(userRoot)) {
    const dbs = [];
    for (const name of fs.readdirSync(userRoot)) {
      const p = path.join(userRoot, name, 'database', 'data.db');
      if (!fs.existsSync(p)) continue;
      dbs.push({ path: p, size: fs.statSync(p).size });
    }
    // Prefer richer mid-size profiles; skip empty shells and 1GB+ monsters.
    dbs.sort((a, b) => b.size - a.size);
    const candidates = dbs.filter((d) => d.size >= 1 * 1024 * 1024 && d.size <= 120 * 1024 * 1024);
    let smoked = false;
    for (const candidate of candidates) {
      const liveBytes = fs.readFileSync(candidate.path);
      const live = await api.buildMarvisDbImportPayloads(liveBytes, {
        initSqlJs,
        wasmUrl,
        fileName: 'data.db',
      });
      if (!live.payloads.length) {
        console.log('live db skip empty', candidate.path, 'MB', (candidate.size / 1e6).toFixed(1));
        continue;
      }
      console.log(
        'live db ok',
        candidate.path,
        'MB',
        (candidate.size / 1e6).toFixed(1),
        'sessions',
        live.stats.sessions,
        'pairs',
        live.stats.pairs,
      );
      smoked = true;
      break;
    }
    if (candidates.length && !smoked) {
      throw new Error('live db candidates had no sessions');
    }
  }

  console.log('test-saved-import-marvis-db: ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
