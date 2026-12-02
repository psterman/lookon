/**
 * Phase 0 Gemini RPC probe — run in a logged-in gemini.google.com tab.
 *
 * Usage (DevTools console on https://gemini.google.com/app):
 *   1. Paste this file, OR
 *   2. From extension: chrome.scripting.executeScript({ world:'MAIN', files:['scripts/gemini-rpc-probe.js'] })
 *
 * Then: await LookonGeminiProbe.run({ maxListPages: 50, bodySamples: 3 })
 *
 * Output: summary object (also copied to window.__lookonGeminiProbeLast).
 * Does NOT write to Lookon memory — probe only.
 */
(() => {
  const RPC = { list: 'MaZiqc', body: 'hNvQHb' };
  const MAX_BODY_PAGES = 40;

  function normalizeId(raw) {
    return String(raw || '')
      .trim()
      .replace(/^c_/i, '');
  }

  function toCid(id) {
    const n = normalizeId(id);
    return n ? `c_${n}` : '';
  }

  function pairToMs(pair) {
    if (!Array.isArray(pair) || !pair.length) return 0;
    const sec = Number(pair[0]);
    if (!Number.isFinite(sec) || sec <= 0) return 0;
    return Math.floor(sec * 1000 + (Number(pair[1]) || 0) / 1e6);
  }

  function parseBatchExecute(text, rpcId) {
    const raw = String(text || '');
    const needle = `[["wrb.fr","${rpcId}"`;
    let startIdx = raw.indexOf(needle);
    if (startIdx < 0) {
      const loose = raw.indexOf(`"wrb.fr","${rpcId}"`);
      if (loose < 0) return { ok: false, error: 'no_wrb' };
      startIdx = raw.lastIndexOf('[', loose);
    }
    let depth = 0;
    let inString = false;
    let escaped = false;
    let endIdx = -1;
    for (let i = startIdx; i < raw.length; i++) {
      const ch = raw[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\' && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;
      if (ch === '[' || ch === '{') depth += 1;
      else if (ch === ']' || ch === '}') {
        depth -= 1;
        if (depth === 0) {
          endIdx = i;
          break;
        }
      }
    }
    if (endIdx < 0) return { ok: false, error: 'unclosed' };
    let outer;
    try {
      outer = JSON.parse(raw.slice(startIdx, endIdx + 1));
    } catch {
      return { ok: false, error: 'outer_json' };
    }
    const entry = outer?.[0];
    if (!Array.isArray(entry) || entry[1] !== rpcId || typeof entry[2] !== 'string') {
      return { ok: false, error: 'rpc_mismatch' };
    }
    try {
      return { ok: true, inner: JSON.parse(entry[2]) };
    } catch {
      return { ok: false, error: 'inner_json' };
    }
  }

  function readWiz() {
    const wiz = globalThis.WIZ_global_data || {};
    return {
      at: String(wiz.SNlM0e || ''),
      bl: String(wiz.cfb2h || ''),
      sid: String(wiz.FdrFJe || ''),
      wizKeys: Object.keys(wiz).slice(0, 80),
      accountCandidates: {
        oPEP7c: wiz.oPEP7c ?? null,
        S06Grb: wiz.S06Grb ?? null,
        YiZgSA: wiz.YiZgSA ?? null,
        WXhCUB: wiz.WXhCUB ?? null,
      },
    };
  }

  function accountKeyFromDom() {
    const emailEl =
      document.querySelector('[data-email]') ||
      document.querySelector('a[aria-label*="@"]') ||
      document.querySelector('img[src*="googleusercontent"][alt*="@"]');
    const email =
      emailEl?.getAttribute?.('data-email') ||
      emailEl?.getAttribute?.('aria-label') ||
      emailEl?.alt ||
      '';
    const m = String(email).match(/[\w.+-]+@[\w.-]+\.\w+/);
    return m ? m[0] : null;
  }

  async function batchExecute(rpcId, innerPayload, tokens) {
    const reqId = Math.floor(100000 + (Date.now() % 900000));
    const inner = JSON.stringify(innerPayload);
    const fReq = JSON.stringify([[[rpcId, inner, null, 'generic']]]);
    const qs = [
      `rpcids=${encodeURIComponent(rpcId)}`,
      `source-path=${encodeURIComponent(location.pathname || '/app')}`,
      tokens.bl ? `bl=${encodeURIComponent(tokens.bl)}` : '',
      tokens.sid ? `f.sid=${encodeURIComponent(tokens.sid)}` : '',
      `hl=${encodeURIComponent((navigator.language || 'en').split('-')[0])}`,
      `_reqid=${reqId}`,
      'rt=c',
    ]
      .filter(Boolean)
      .join('&');
    const url = `/_/BardChatUi/data/batchexecute?${qs}`;
    const started = Date.now();
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/x-www-form-urlencoded;charset=utf-8',
        'x-same-domain': '1',
      },
      body: `f.req=${encodeURIComponent(fReq)}&at=${encodeURIComponent(tokens.at)}`,
    });
    const text = await res.text();
    const ms = Date.now() - started;
    if (/google\.com\/sorry|captcha|unusual traffic/i.test(text) || res.url.includes('sorry')) {
      return { ok: false, error: 'captcha_or_sorry', status: res.status, ms, textHead: text.slice(0, 200) };
    }
    if (!res.ok) {
      return { ok: false, error: `http_${res.status}`, status: res.status, ms, textHead: text.slice(0, 200) };
    }
    const parsed = parseBatchExecute(text, rpcId);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error, status: res.status, ms, textHead: text.slice(0, 400) };
    }
    return { ok: true, inner: parsed.inner, status: res.status, ms, textLen: text.length };
  }

  function parseListInner(inner) {
    if (!Array.isArray(inner)) return { cursor: null, items: [], error: 'not_array' };
    const cursor = typeof inner[1] === 'string' && inner[1] ? inner[1] : null;
    const rows = Array.isArray(inner[2]) ? inner[2] : [];
    const items = [];
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const id = normalizeId(row[0]);
      if (!id) continue;
      items.push({
        id,
        title: String(row[1] || '').trim(),
        discoveredRemoteUpdatedAt: pairToMs(row[5]) || null,
        raw0: row[0],
      });
    }
    return { cursor, items };
  }

  async function paginateList(tokens, { maxPages = 50, pageSize = 20 } = {}) {
    const all = [];
    const seen = new Set();
    let cursor = null;
    let pages = 0;
    let stopReason = 'cursor_empty';
    const pageLogs = [];

    // Pinned best-effort
    try {
      const pinned = await batchExecute(RPC.list, [13, null, [1, null, 1]], tokens);
      if (pinned.ok) {
        const p = parseListInner(pinned.inner);
        for (const it of p.items) {
          if (seen.has(it.id)) continue;
          seen.add(it.id);
          all.push({ ...it, pinned: true });
        }
        pageLogs.push({ kind: 'pinned', count: p.items.length, ms: pinned.ms });
      } else {
        pageLogs.push({ kind: 'pinned', error: pinned.error });
      }
    } catch (e) {
      pageLogs.push({ kind: 'pinned', error: String(e?.message || e) });
    }

    while (pages < maxPages) {
      pages += 1;
      const payload = cursor ? [pageSize, cursor, [0, null, 1]] : [pageSize, null, [0, null, 1]];
      const res = await batchExecute(RPC.list, payload, tokens);
      if (!res.ok) {
        stopReason = res.error;
        pageLogs.push({ page: pages, error: res.error, ms: res.ms });
        break;
      }
      const parsed = parseListInner(res.inner);
      let added = 0;
      for (const it of parsed.items) {
        if (seen.has(it.id)) continue;
        seen.add(it.id);
        all.push(it);
        added += 1;
      }
      pageLogs.push({
        page: pages,
        added,
        rawCount: parsed.items.length,
        cursorOut: parsed.cursor ? 'yes' : 'null',
        ms: res.ms,
      });
      if (!parsed.cursor) {
        stopReason = 'cursor_empty';
        break;
      }
      if (parsed.cursor === cursor) {
        stopReason = 'repeat_cursor';
        break;
      }
      cursor = parsed.cursor;
      if (pages >= maxPages) stopReason = 'page_cap';
    }

    return { items: all, pages, stopReason, pageLogs };
  }

  function mapBodyPage(inner) {
    if (!Array.isArray(inner)) return { turns: [], cursor: null, error: 'not_array' };
    const turns = Array.isArray(inner[0]) ? inner[0] : [];
    const cursor = typeof inner[1] === 'string' && inner[1] ? inner[1] : null;
    return { turns, cursor };
  }

  function summarizeTurns(turns) {
    const stableIds = [];
    let userN = 0;
    let asstN = 0;
    const heads = [];
    const tails = [];
    for (const turn of turns) {
      const sid = Array.isArray(turn?.[0]) ? String(turn[0][1] || '') : '';
      if (sid) stableIds.push(sid);
      const u = turn?.[2]?.[0]?.[0];
      const a = turn?.[3]?.[0]?.[0]?.[1]?.[0];
      if (typeof u === 'string' && u.trim()) {
        userN += 1;
        if (heads.length < 2) heads.push({ role: 'user', text: u.trim().slice(0, 80) });
      }
      if (typeof a === 'string' && a.trim()) {
        asstN += 1;
        if (heads.length < 4) heads.push({ role: 'assistant', text: a.trim().slice(0, 80) });
      }
    }
    // chronological preview of last turns (API is newest-first)
    const chrono = turns.slice().reverse();
    for (let i = Math.max(0, chrono.length - 2); i < chrono.length; i++) {
      const turn = chrono[i];
      const u = turn?.[2]?.[0]?.[0];
      const a = turn?.[3]?.[0]?.[0]?.[1]?.[0];
      if (typeof u === 'string') tails.push({ role: 'user', text: u.trim().slice(0, 80) });
      if (typeof a === 'string') tails.push({ role: 'assistant', text: a.trim().slice(0, 80) });
    }
    return { stableIds, userN, asstN, turnCount: turns.length, heads, tails };
  }

  async function fetchBodyAll(tokens, externalId, { pageSize = 100 } = {}) {
    const cid = toCid(externalId);
    const allTurns = [];
    const seen = new Set();
    let cursor = null;
    let pages = 0;
    let stopReason = 'cursor_empty';
    const pageLogs = [];
    let firstInnerShape = null;

    while (pages < MAX_BODY_PAGES) {
      pages += 1;
      const payload = [cid, pageSize, cursor, 1, [0], [4], null, 1];
      const res = await batchExecute(RPC.body, payload, tokens);
      if (!res.ok) {
        // retry smaller page once on first failure
        if (pages === 1 && pageSize > 20) {
          pageSize = 20;
          pages = 0;
          continue;
        }
        stopReason = res.error;
        pageLogs.push({ page: pages, error: res.error, ms: res.ms, textHead: res.textHead });
        break;
      }
      if (!firstInnerShape) {
        firstInnerShape = {
          isArray: Array.isArray(res.inner),
          len: Array.isArray(res.inner) ? res.inner.length : null,
          t0: Array.isArray(res.inner?.[0]) ? res.inner[0].length : typeof res.inner?.[0],
          t1Type: res.inner?.[1] == null ? 'null' : typeof res.inner[1],
        };
      }
      const mapped = mapBodyPage(res.inner);
      if (mapped.error) {
        stopReason = mapped.error;
        break;
      }
      let added = 0;
      for (const turn of mapped.turns) {
        const sid = Array.isArray(turn?.[0]) ? String(turn[0][1] || '') : JSON.stringify(turn?.[0]);
        if (seen.has(sid)) continue;
        seen.add(sid);
        allTurns.push(turn);
        added += 1;
      }
      pageLogs.push({
        page: pages,
        added,
        rawCount: mapped.turns.length,
        cursorOut: mapped.cursor ? 'yes' : 'null',
        ms: res.ms,
      });
      if (!mapped.cursor) {
        stopReason = added || allTurns.length ? 'cursor_empty' : 'empty_and_no_cursor';
        break;
      }
      if (mapped.cursor === cursor) {
        stopReason = 'repeat_cursor';
        break;
      }
      cursor = mapped.cursor;
      if (pages >= MAX_BODY_PAGES) stopReason = 'page_cap';
    }

    // Repeat request of first page for stability check
    let repeat = null;
    try {
      const again = await batchExecute(RPC.body, [cid, pageSize, null, 1, [0], [4], null, 1], tokens);
      if (again.ok) {
        const m = mapBodyPage(again.inner);
        const ids = m.turns.map((t) => (Array.isArray(t?.[0]) ? t[0][1] : '')).filter(Boolean);
        const firstIds = allTurns
          .slice(0, Math.min(m.turns.length, allTurns.length))
          .map((t) => (Array.isArray(t?.[0]) ? t[0][1] : ''));
        // Compare first-page ids from second request vs first request's newest page
        repeat = {
          ok: true,
          firstPageTurnCount: m.turns.length,
          idOverlapWithAccumulated: ids.filter((id) => seen.has(id)).length,
          sampleIds: ids.slice(0, 3),
        };
        void firstIds;
      } else {
        repeat = { ok: false, error: again.error };
      }
    } catch (e) {
      repeat = { ok: false, error: String(e?.message || e) };
    }

    const summary = summarizeTurns(allTurns);
    const complete = stopReason === 'cursor_empty' && allTurns.length > 0;
    return {
      externalId: normalizeId(externalId),
      pages,
      stopReason,
      complete,
      pageLogs,
      firstInnerShape,
      repeat,
      ...summary,
      // DOM auxiliary only
      domTurnContainers: document.querySelectorAll(
        '.conversation-container, chat-turn, conversation-turn',
      ).length,
    };
  }

  function pickBodySamples(items, n) {
    if (!items.length) return [];
    const sorted = items.slice().sort((a, b) => (b.discoveredRemoteUpdatedAt || 0) - (a.discoveredRemoteUpdatedAt || 0));
    const picks = [];
    if (sorted[0]) picks.push({ ...sorted[0], sampleKind: 'recent' });
    // Prefer something that might be long: middle of list
    if (sorted.length > 5) {
      picks.push({ ...sorted[Math.floor(sorted.length / 2)], sampleKind: 'mid' });
    }
    if (sorted.length > 1) {
      picks.push({ ...sorted[sorted.length - 1], sampleKind: 'oldest_listed' });
    }
    // unique by id
    const out = [];
    const seen = new Set();
    for (const p of picks) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
      if (out.length >= n) break;
    }
    return out;
  }

  async function run(opts = {}) {
    const maxListPages = opts.maxListPages ?? 50;
    const bodySamples = opts.bodySamples ?? 3;
    const report = {
      at: new Date().toISOString(),
      href: location.href,
      gate: {
        listToEnd: false,
        bodyPagingOk: false,
        accountKeyFound: false,
        crossAccountIdUniqueness: 'unverified',
      },
      tokens: null,
      accountKey: null,
      list: null,
      bodies: [],
      notes: [],
    };

    if (!/gemini\.google\.com/i.test(location.hostname)) {
      report.notes.push('Not on gemini.google.com — abort');
      globalThis.__lookonGeminiProbeLast = report;
      return report;
    }

    const wiz = readWiz();
    report.tokens = {
      hasAt: !!wiz.at,
      hasBl: !!wiz.bl,
      hasSid: !!wiz.sid,
      wizKeyCount: wiz.wizKeys.length,
      wizKeysSample: wiz.wizKeys.slice(0, 40),
      accountCandidates: wiz.accountCandidates,
    };
    if (!wiz.at || !wiz.bl || !wiz.sid) {
      report.notes.push('Missing WIZ tokens (SNlM0e / cfb2h / FdrFJe)');
      globalThis.__lookonGeminiProbeLast = report;
      return report;
    }

    const email = accountKeyFromDom();
    report.accountKey = email;
    report.gate.accountKeyFound = !!email;
    if (!email) {
      report.notes.push(
        'No DOM email for accountKey — Phase 1+ must treat as ephemeral until verified',
      );
    }
    report.notes.push(
      'crossAccountIdUniqueness unverified (need second Google account) — keep accountKey on records',
    );

    const tokens = { at: wiz.at, bl: wiz.bl, sid: wiz.sid };
    report.list = await paginateList(tokens, { maxPages: maxListPages });
    report.gate.listToEnd =
      report.list.stopReason === 'cursor_empty' && report.list.items.length > 0;
    if (report.list.stopReason === 'page_cap') {
      report.notes.push('List hit page cap — not proof of full account history');
    }
    report.notes.push(
      `List enumeration: ${report.list.items.length} unique ids, stop=${report.list.stopReason} (≠ account completeness)`,
    );

    const samples = pickBodySamples(report.list.items, bodySamples);
    // If currently on a conversation, always include it
    const pathId = (location.pathname.match(/^\/app\/([^/]+)/) || [])[1];
    if (pathId && !samples.some((s) => s.id === normalizeId(pathId))) {
      samples.unshift({
        id: normalizeId(pathId),
        title: document.title,
        sampleKind: 'current_tab',
      });
    }

    let bodyOk = 0;
    for (const sample of samples.slice(0, bodySamples + 1)) {
      const body = await fetchBodyAll(tokens, sample.id);
      report.bodies.push({
        sampleKind: sample.sampleKind,
        title: sample.title,
        ...body,
      });
      if (body.complete && body.turnCount > 0) bodyOk += 1;
      if (body.stopReason === 'repeat_cursor' || body.stopReason === 'page_cap') {
        report.notes.push(`Body ${sample.id}: stop=${body.stopReason} — not normal complete`);
      }
    }
    report.gate.bodyPagingOk = bodyOk > 0 && report.bodies.every((b) => b.complete || b.turnCount === 0);

    report.notes.push(
      'DOM turn count is auxiliary (lazy load) — trust RPC paging + stable ids + repeat request',
    );
    report.passPhase0Gate = report.gate.listToEnd && bodyOk > 0;

    globalThis.__lookonGeminiProbeLast = report;
    console.log('[LookonGeminiProbe] done', report);
    console.log(
      '[LookonGeminiProbe] Phase0 gate:',
      report.passPhase0Gate ? 'PASS (list+body)' : 'FAIL/INCOMPLETE',
      report.gate,
    );
    return report;
  }

  globalThis.LookonGeminiProbe = { run, RPC, parseBatchExecute, readWiz };
  console.log('[LookonGeminiProbe] ready — await LookonGeminiProbe.run()');
})();
