/**
 * Gemini batchexecute → Lookon memory payloads (pure parse / filter).
 * RPC ids and array shapes are provisional until Phase 0 probe confirms them.
 */

/** @type {{ list: string, body: string }} */
export const GEMINI_RPC = {
  list: 'MaZiqc',
  body: 'hNvQHb',
};

const BATCH_PATH = '/_/BardChatUi/data/batchexecute';

/** Strip optional `c_` so externalId matches `/app/{id}` path segment. */
export function normalizeGeminiExternalId(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s.replace(/^c_/i, '');
}

/** RPC conversation id (list/body payloads expect `c_…`). */
export function toGeminiRpcCid(externalId) {
  const id = normalizeGeminiExternalId(externalId);
  return id ? `c_${id}` : '';
}

export function geminiSourceUrl(externalId) {
  const id = normalizeGeminiExternalId(externalId);
  return id ? `https://gemini.google.com/app/${id}` : '';
}

/** `[sec, ns]` → ms, or 0. */
export function pairToMs(pair) {
  if (!Array.isArray(pair) || pair.length < 1) return 0;
  const sec = Number(pair[0]);
  if (!Number.isFinite(sec) || sec <= 0) return 0;
  const ns = Number(pair[1]) || 0;
  return Math.floor(sec * 1000 + ns / 1e6);
}

/**
 * Decode batchexecute text → wrb.fr inner JSON for rpcId.
 * Frames are length-prefixed (UTF-16 units); we also accept line-split JSON.
 * @returns {{ ok: true, inner: any } | { ok: false, error: string }}
 */
export function parseBatchExecute(text, rpcId) {
  const raw = String(text || '');
  const id = String(rpcId || '').trim();
  if (!raw || !id) return { ok: false, error: 'empty' };

  const needle = `[["wrb.fr","${id}"`;
  let startIdx = raw.indexOf(needle);
  if (startIdx < 0) {
    // Some builds emit spaces after commas.
    const loose = raw.indexOf(`"wrb.fr","${id}"`);
    if (loose < 0) return { ok: false, error: 'no_wrb' };
    startIdx = raw.lastIndexOf('[', loose);
    if (startIdx < 0) return { ok: false, error: 'no_wrb' };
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

  const entry = Array.isArray(outer) ? outer[0] : null;
  if (!Array.isArray(entry) || entry[1] !== id) return { ok: false, error: 'rpc_mismatch' };
  // BardErrorInfo when payload slot is null: e.g. [13,null,[[…BardErrorInfo…,[code,null,msg]]]]
  if (entry[2] == null) {
    const errInfo = extractBardError(entry);
    return {
      ok: false,
      error: errInfo?.code ? `bard_${errInfo.code}` : 'no_inner',
      bardError: errInfo || undefined,
    };
  }
  if (typeof entry[2] !== 'string' || !entry[2]) return { ok: false, error: 'no_inner' };

  try {
    return { ok: true, inner: JSON.parse(entry[2]) };
  } catch {
    return { ok: false, error: 'inner_json' };
  }
}

/**
 * Pull BardErrorInfo code/message from a wrb.fr entry with null payload.
 * Live shape (2026-11-30): entry[4] = [13, null, [[typeUrl, [code, null, msg]]]]
 */
export function extractBardError(entry) {
  const visit = (node, depth = 0) => {
    if (!Array.isArray(node) || depth > 6) return null;
    const type = typeof node[0] === 'string' ? node[0] : '';
    if (/BardErrorInfo/i.test(type) && Array.isArray(node[1])) {
      const body = node[1];
      const code = Number(body[0]);
      const message = typeof body[2] === 'string' ? body[2] : '';
      return {
        code: Number.isFinite(code) ? code : null,
        message,
        retryable: code === 1096 || code === 1013,
      };
    }
    for (const child of node) {
      if (!Array.isArray(child)) continue;
      const hit = visit(child, depth + 1);
      if (hit) return hit;
    }
    return null;
  };
  try {
    return visit(entry?.[4]) || visit(entry) || null;
  } catch {
    return null;
  }
}

function listItemFromRow(row) {
  if (!Array.isArray(row)) return null;
  const id = normalizeGeminiExternalId(row[0]);
  if (!id) return null;
  const title = String(row[1] || '').trim() || 'Gemini';
  const discoveredRemoteUpdatedAt = pairToMs(row[5]) || undefined;
  return {
    id,
    title,
    discoveredRemoteUpdatedAt,
    // Compat alias — must NOT be used as skip/imported stamp.
    remoteUpdatedAt: discoveredRemoteUpdatedAt,
  };
}

/**
 * Parse MaZiqc inner payload → cursor + items.
 * Expected: [?, cursor|null, [rows…]] (cursor at [1], rows at [2]).
 */
export function parseGeminiListPage(inner) {
  if (!Array.isArray(inner)) {
    return { cursor: null, items: [], error: 'not_array' };
  }
  const cursorRaw = inner[1];
  const cursor =
    typeof cursorRaw === 'string' && cursorRaw.trim() ? cursorRaw.trim() : null;
  const rows = Array.isArray(inner[2]) ? inner[2] : [];
  const items = [];
  for (const row of rows) {
    const item = listItemFromRow(row);
    if (item) items.push(item);
  }
  return { cursor, items };
}

function turnStableId(turn) {
  if (!Array.isArray(turn)) return '';
  const a = Array.isArray(turn[0]) ? turn[0][1] : '';
  if (typeof a === 'string' && a.trim()) return a.trim();
  try {
    return JSON.stringify(turn[0] || turn.slice(0, 2));
  } catch {
    return '';
  }
}

function turnUserText(turn) {
  const user = Array.isArray(turn?.[2]) ? turn[2][0] : null;
  if (Array.isArray(user) && typeof user[0] === 'string') return user[0].trim();
  if (typeof user === 'string') return user.trim();
  return '';
}

function turnAssistantText(turn, chosenRcids) {
  const candidates = Array.isArray(turn?.[3]) && Array.isArray(turn[3][0]) ? turn[3][0] : [];
  let pick = null;
  if (chosenRcids && chosenRcids.size) {
    pick = candidates.find((c) => Array.isArray(c) && chosenRcids.has(c[0])) || null;
  }
  if (!pick) pick = candidates[0];
  if (!Array.isArray(pick)) return { text: '', rcid: '' };
  const rcid = typeof pick[0] === 'string' ? pick[0] : '';
  const text =
    Array.isArray(pick[1]) && typeof pick[1][0] === 'string' ? pick[1][0].trim() : '';
  return { text, rcid };
}

/**
 * Map turn records (any order) → chronological messages + integrity hints.
 * Newest-first input is reversed.
 */
export function parseGeminiTurns(turns) {
  const list = Array.isArray(turns) ? turns.slice() : [];
  const chosen = new Set();
  for (const turn of list) {
    const rcid = Array.isArray(turn?.[1]) && typeof turn[1][2] === 'string' ? turn[1][2] : '';
    if (rcid) chosen.add(rcid);
  }
  // API returns newest-first; chronological for storage.
  list.reverse();

  const messages = [];
  const stableIds = [];
  let turnIndex = 0;
  let unknownStructure = 0;

  for (const turn of list) {
    if (!Array.isArray(turn)) {
      unknownStructure += 1;
      continue;
    }
    const sid = turnStableId(turn);
    if (sid) stableIds.push(sid);
    const createdAt = pairToMs(turn[4]) || undefined;
    const userText = turnUserText(turn);
    if (userText) {
      /** @type {string[]} */
      const userLegacy = [];
      if (sid) {
        // Page auto-capture uses turn.id as native user id (+ legacy `${id}:user`).
        userLegacy.push(sid, `${sid}:user`);
      }
      messages.push({
        role: 'user',
        content: userText,
        externalId: sid ? `${sid}:u` : undefined,
        legacyExternalIds: userLegacy,
        turnIndex: turnIndex++,
        createdAt,
        contentSource: 'api',
        contentCompleteness: 'complete',
        complete: true,
      });
    }
    const { text: asst, rcid } = turnAssistantText(turn, chosen);
    if (asst) {
      /** @type {string[]} */
      const asstLegacy = [];
      if (sid) {
        // Page auto-capture often stores `${turnId}:assistant` before a real rcid exists.
        asstLegacy.push(`${sid}:assistant`, `${sid}:a`);
      }
      const asstExt = rcid || (sid ? `${sid}:a` : undefined);
      messages.push({
        role: 'assistant',
        content: asst,
        externalId: asstExt,
        legacyExternalIds: asstLegacy.filter((x) => x && x !== asstExt),
        turnIndex: turnIndex++,
        createdAt,
        contentSource: 'api',
        contentFormat: 'markdown',
        contentCompleteness: 'complete',
        complete: true,
      });
    }
    if (!userText && !asst) unknownStructure += 1;
  }

  return { messages, stableIds, unknownStructure };
}

/**
 * Parse hNvQHb inner → turns page + next cursor.
 * Expected: [turns[], cursor|null, …]
 */
export function parseGeminiConversationPage(inner) {
  if (!Array.isArray(inner)) {
    return {
      turns: [],
      cursor: null,
      messages: [],
      stableIds: [],
      paging: { complete: false, reason: 'not_array' },
      integrity: { ok: false, reason: 'not_array' },
    };
  }
  const turns = Array.isArray(inner[0]) ? inner[0] : [];
  const cursorRaw = inner[1];
  const cursor =
    typeof cursorRaw === 'string' && cursorRaw.trim() ? cursorRaw.trim() : null;
  const parsed = parseGeminiTurns(turns);
  return {
    turns,
    cursor,
    messages: parsed.messages,
    stableIds: parsed.stableIds,
    paging: {
      complete: !cursor,
      reason: cursor ? 'has_cursor' : 'cursor_empty',
    },
    integrity: {
      ok: true,
      reason: 'page',
      unknownStructure: parsed.unknownStructure,
    },
  };
}

/**
 * Integrity gate before replaceMessages.
 * emptyOk: true when a legitimately empty conversation is allowed.
 */
export function assertBodyIntegrity(parsed, { emptyOk = false, expectComplete = true } = {}) {
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, reason: 'null' };
  }
  if (parsed.error) return { ok: false, reason: String(parsed.error) };
  if (parsed.integrity && parsed.integrity.ok === false) {
    return { ok: false, reason: parsed.integrity.reason || 'integrity' };
  }
  if (expectComplete && parsed.paging && parsed.paging.complete === false) {
    return { ok: false, reason: parsed.paging.reason || 'incomplete_paging' };
  }
  if (parsed.paging?.reason === 'parse_fail' || parsed.paging?.reason === 'repeat_cursor') {
    return { ok: false, reason: parsed.paging.reason };
  }
  if (parsed.paging?.reason === 'page_cap') {
    return { ok: false, reason: 'page_cap' };
  }
  const messages = Array.isArray(parsed.messages) ? parsed.messages : [];
  if (!messages.length && !emptyOk) return { ok: false, reason: 'empty' };
  const unknown = Number(parsed.integrity?.unknownStructure) || 0;
  if (unknown > 0 && !messages.length) return { ok: false, reason: 'unknown_structure' };
  return { ok: true, reason: 'ok' };
}

/**
 * Merge multi-page body fetch result.
 * Callers pass accumulated turns + final paging flags from the probe/runner.
 */
export function finalizeGeminiConversation({
  turns,
  paging = {},
  title = '',
  externalId = '',
  accountKey = null,
  discoveredRemoteUpdatedAt,
} = {}) {
  const parsedTurns = parseGeminiTurns(turns);
  const complete = paging.complete === true;
  const page = {
    messages: parsedTurns.messages,
    stableIds: parsedTurns.stableIds,
    paging: {
      complete,
      reason: paging.reason || (complete ? 'cursor_empty' : 'incomplete'),
    },
    integrity: {
      ok: true,
      reason: 'merged',
      unknownStructure: parsedTurns.unknownStructure,
    },
  };
  return page;
}

/**
 * After list phase: whether to still drain body queue despite a list pause.
 * Retryable list limits (bard_1096, captcha after some pages, repeat_cursor) must
 * not block bodies already discovered. Skip body only when auth/tab is unusable
 * or there is nothing to fetch.
 */
export function shouldFetchGeminiBodiesAfterList({
  paused = false,
  pauseReason = null,
  queueLength = 0,
} = {}) {
  const q = Number(queueLength) || 0;
  if (q <= 0) return false;
  if (!paused) return true;
  const reason = String(pauseReason || '');
  // Hard auth / no usable session — body RPCs will fail the same way.
  if (reason === 'no_tokens' || reason === 'need_login') return false;
  // Empty-queue hard failures already handled by q <= 0; captcha/1096 with a
  // queue still drain (list may have succeeded earlier in the same wake).
  return true;
}

/** Hard stops — panel / SW must not auto-resume (auth / explicit user pause / rate exhausted). */
export function isGeminiHardStopPause(reason) {
  const r = String(reason || '');
  return (
    r === 'no_tokens' ||
    r === 'need_login' ||
    r === 'account_switch' ||
    r === 'user' ||
    r === 'rate_exhausted'
  );
}

/**
 * Cool-down after bard_1096 / captcha.
 * Zero-progress wakes (resume → immediate 1096) get a high floor so we stop
 * hammering Google every minute and climbing uselessly to a 10‑minute loop.
 */
export function computeGeminiRateCoolMs({
  strikes = 1,
  zeroProgressStreak = 0,
  baseMs = 180_000,
  maxMs = 900_000,
  zeroProgressFloorMs = 600_000,
} = {}) {
  const s = Math.max(1, Math.min(12, Number(strikes) || 1));
  const z = Math.max(0, Math.min(8, Number(zeroProgressStreak) || 0));
  const base = Math.max(30_000, Number(baseMs) || 180_000);
  const max = Math.max(base, Number(maxMs) || 900_000);
  const floorUnit = Math.max(base, Number(zeroProgressFloorMs) || 600_000);
  // 3m → ~4.5m → ~6.8m … capped (peers wait 5–15 min on hNvQHb limits).
  let cool = Math.min(max, Math.round(base * Math.pow(1.5, s - 1)));
  if (z > 0) {
    // 1st zero-progress: ≥10m; 2nd: ≥12.5m; 3rd+: ≥15m (or max).
    const floor = Math.min(max, Math.round(floorUnit * (1 + 0.25 * (z - 1))));
    cool = Math.max(cool, floor);
  }
  return cool;
}

/**
 * Delay until the next SW alarm wake. Prefer remaining coolUntil so we do not
 * wake early into another 1096; busy retries must pass coolUntil too.
 */
export function geminiImportWakeDelayMs({
  paused = false,
  waitMs = 0,
  coolUntil = 0,
  continue: canContinue = false,
  now = Date.now(),
  gapMs = 20_000,
  minPausedMs = 180_000,
  busyMs = 0,
} = {}) {
  const coolWait = Math.max(0, (Number(coolUntil) || 0) - now);
  const explicit = Math.max(0, Number(waitMs) || 0);
  const busy = Math.max(0, Number(busyMs) || 0);
  // Always honor an active cool clock — never schedule sooner than coolUntil.
  if (coolWait > 0) {
    return Math.max(coolWait, busy);
  }
  if (paused || explicit > 0) {
    const wait = Math.max(explicit, busy, Number(minPausedMs) || 0);
    return Math.max(5_000, wait);
  }
  if (busy > 0) return Math.max(5_000, busy);
  if (canContinue) return Math.max(5_000, Number(gapMs) || 20_000);
  return Math.max(5_000, Number(gapMs) || 20_000);
}

/**
 * Rate-limit / transient pauses — panel should backoff and resume, not stop forever.
 * Any pause with pending/queue work left is retryable unless it is a hard stop.
 */
export function isGeminiRetryablePause(reason, { queueLeft = 0, pending = 0 } = {}) {
  if (isGeminiHardStopPause(reason)) return false;
  const workLeft = Number(queueLeft) > 0 || Number(pending) > 0;
  const r = String(reason || '');
  if (
    r === 'bard_1096' ||
    r === 'captcha' ||
    r === 'bard_retry' ||
    r === 'repeat_cursor' ||
    r === 'retry_pending' ||
    r === 'list_failed' ||
    r === 'list_parse' ||
    /^bard_/.test(r) ||
    /^http_/.test(r)
  ) {
    return true;
  }
  // Unknown / empty reason but shells still pending → keep going.
  return workLeft;
}

/**
 * Progress from local conversation rows (panel IDB mirror).
 * `imported` = has body or import stamp; `pending` = still waiting for body.
 * `failed` = hard failures only (not ordinary pending).
 */
export function geminiLocalImportProgress(conversations) {
  const list = Array.isArray(conversations) ? conversations : [];
  let discovered = 0;
  let imported = 0;
  let pending = 0;
  let failed = 0;
  for (const c of list) {
    if (c?.platform !== 'gemini') continue;
    discovered += 1;
    const msgs = Number(c.messageCount) || 0;
    const hasStamp = c.importedRemoteUpdatedAt != null && c.importedRemoteUpdatedAt !== '';
    if (msgs > 0 || hasStamp) imported += 1;
    if (c.importStatus === 'pending') pending += 1;
    else if (c.importStatus === 'failed') failed += 1;
  }
  return { discovered, imported, pending, failed, retry: failed };
}

/**
 * Merge SW batch/meta stats with local IDB counts (take the higher watermarks).
 * `pending` = still need body; `retry` = hard failures only (never inflate with pending).
 */
export function mergeGeminiImportProgress(sw = {}, local = {}) {
  const discovered = Math.max(Number(sw.discovered) || 0, Number(local.discovered) || 0);
  const imported = Math.max(Number(sw.imported) || 0, Number(local.imported) || 0);
  const pending = Math.max(
    Number(sw.pending) || 0,
    Number(sw.queueLeft) || 0,
    Number(local.pending) || 0,
  );
  const retry = Math.max(Number(sw.retry) || 0, Number(local.failed) || 0, Number(local.retry) || 0);
  const queueLeft = Math.max(Number(sw.queueLeft) || 0, Number(local.pending) || 0);
  return { discovered, imported, pending, retry, queueLeft };
}

/** Chip bar ratio from discovered/imported (0.08–0.95 while running). */
export function geminiImportChipRatio({ discovered = 0, imported = 0, done = false } = {}) {
  if (done) return 1;
  const d = Math.max(Number(discovered) || 0, 0);
  const i = Math.max(Number(imported) || 0, 0);
  if (d <= 0 && i <= 0) return 0.08;
  const total = Math.max(d, i, 1);
  return Math.min(0.95, 0.1 + (i / total) * 0.85);
}

/**
 * Filter list rows that still need a body fetch.
 * ONLY compares against importedRemoteUpdatedAt (never discovered).
 * Missing / untrusted imported stamp → must fetch.
 */
export function filterGeminiNeedingFetch(summaries, knownImportedRemoteUpdatedAt = {}) {
  const list = Array.isArray(summaries) ? summaries : [];
  const known =
    knownImportedRemoteUpdatedAt && typeof knownImportedRemoteUpdatedAt === 'object'
      ? knownImportedRemoteUpdatedAt
      : {};
  return list.filter((row) => {
    const id = normalizeGeminiExternalId(row?.id || row?.externalId);
    if (!id) return false;
    const remote = Number(
      row?.discoveredRemoteUpdatedAt ?? row?.remoteUpdatedAt ?? 0,
    );
    const prev = known[id];
    const prevN = prev == null || prev === '' ? NaN : Number(prev);
    if (Number.isFinite(prevN) && Number.isFinite(remote) && remote > 0 && prevN === remote) {
      return false;
    }
    // No trusted imported stamp, or times disagree → fetch.
    return true;
  });
}

export function geminiImportedUpdatedAtMap(conversations) {
  const out = {};
  for (const c of Array.isArray(conversations) ? conversations : []) {
    if (c?.platform !== 'gemini') continue;
    const id = normalizeGeminiExternalId(c.externalId);
    if (!id) continue;
    if (c.importedRemoteUpdatedAt != null && c.importedRemoteUpdatedAt !== '') {
      out[id] = c.importedRemoteUpdatedAt;
    }
  }
  return out;
}

/**
 * Build memory upsert payload after a successful integrity-gated body import.
 * Does NOT set importedRemoteUpdatedAt — caller stamps after upsert succeeds.
 */
export function geminiRpcToPayload(detail, summary = {}, { accountKey = null } = {}) {
  const externalId = normalizeGeminiExternalId(
    detail?.externalId || summary?.id || summary?.externalId,
  );
  if (!externalId) return null;
  const messages = Array.isArray(detail?.messages) ? detail.messages : [];
  const gate = assertBodyIntegrity(
    {
      messages,
      paging: detail?.paging || { complete: true, reason: 'cursor_empty' },
      integrity: detail?.integrity || { ok: true },
    },
    { emptyOk: detail?.emptyOk === true },
  );
  if (!gate.ok) return null;

  const title =
    String(summary?.title || detail?.title || '').trim() ||
    String(messages.find((m) => m.role === 'user')?.content || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) ||
    'Gemini';

  let createdAt = 0;
  let lastActivityAt = 0;
  let messageTimes = 0;
  for (const m of messages) {
    const t = Number(m?.createdAt) || 0;
    if (!t) continue;
    messageTimes += 1;
    if (!createdAt || t < createdAt) createdAt = t;
    if (t > lastActivityAt) lastActivityAt = t;
  }
  const discovered =
    Number(summary?.discoveredRemoteUpdatedAt ?? summary?.remoteUpdatedAt) || undefined;
  if (!lastActivityAt && discovered) lastActivityAt = discovered;
  if (!createdAt && lastActivityAt) createdAt = lastActivityAt;

  const timeSource = messageTimes > 0 ? 'message' : discovered ? 'list' : undefined;

  const stampedMessages = messages.map((m) => ({
    ...m,
    contentSource: m.contentSource || 'api',
    contentFormat: m.contentFormat || 'markdown',
    contentCompleteness: m.contentCompleteness || 'complete',
  }));

  return {
    conversation: {
      source: 'web',
      platform: 'gemini',
      externalId,
      title,
      sourceUrl: geminiSourceUrl(externalId),
      accountKey: accountKey || summary?.accountKey || null,
      createdAt: createdAt || undefined,
      lastActivityAt: lastActivityAt || undefined,
      discoveredRemoteUpdatedAt: discovered,
      // Display alias of discovered — not an import stamp.
      remoteUpdatedAt: discovered,
      timeSource,
      sourceKind: 'remote_history',
      // Only after assertBodyIntegrity — evidence-gated, not “API ⇒ full”.
      completeness: 'full',
    },
    messages: stampedMessages,
    discoveredRemoteUpdatedAt: discovered,
  };
}

/**
 * Best-effort account key from page-observable fields (WIZ / DOM).
 * Returns null when unknown → caller must use ephemeral task (no cross-task resume).
 */
/**
 * Stable account key from WIZ / DOM.
 * Probe 2026-11-30: prefer numeric GAIA `S06Grb`, then email `oPEP7c`.
 * Returns null when unknown → ephemeral task (no cross-task resume).
 */
export function accountKeyFromPage(wiz = {}, docHints = {}) {
  const candidates = [
    wiz.S06Grb,
    docHints.accountId,
    wiz.oPEP7c,
    docHints.email,
    wiz.YiZgSA,
    wiz.WXhCUB,
  ];
  for (const c of candidates) {
    const s = String(c || '').trim();
    if (s && s.length >= 3 && s.length < 320 && s !== 'null' && s !== 'undefined') {
      return s.slice(0, 320);
    }
  }
  return null;
}

/** Build list-page f.req inner arg (provisional). */
export function buildGeminiListPayload({ pageSize = 20, cursor = null, pinned = false } = {}) {
  const flag = pinned ? [1, null, 1] : [0, null, 1];
  if (cursor) return [pageSize, cursor, flag];
  return [pageSize, null, flag];
}

/** Build body-page f.req inner arg (provisional). */
export function buildGeminiBodyPayload({ externalId, pageSize = 100, cursor = null } = {}) {
  const cid = toGeminiRpcCid(externalId);
  return [cid, pageSize, cursor, 1, [0], [4], null, 1];
}

export function buildBatchExecuteForm({ rpcId, innerPayload, at, bl, sid, hl = 'en', sourcePath = '/app' } = {}) {
  const reqId = Math.floor(100000 + (Date.now() % 900000));
  const inner = typeof innerPayload === 'string' ? innerPayload : JSON.stringify(innerPayload);
  const fReq = JSON.stringify([[[rpcId, inner, null, 'generic']]]);
  const qs = [
    `rpcids=${encodeURIComponent(rpcId)}`,
    `source-path=${encodeURIComponent(sourcePath)}`,
    bl ? `bl=${encodeURIComponent(bl)}` : '',
    sid ? `f.sid=${encodeURIComponent(sid)}` : '',
    `hl=${encodeURIComponent(hl)}`,
    `_reqid=${reqId}`,
    'rt=c',
  ]
    .filter(Boolean)
    .join('&');
  return {
    url: `${BATCH_PATH}?${qs}`,
    body: `f.req=${encodeURIComponent(fReq)}&at=${encodeURIComponent(at || '')}`,
  };
}

const api = {
  GEMINI_RPC,
  normalizeGeminiExternalId,
  toGeminiRpcCid,
  geminiSourceUrl,
  pairToMs,
  parseBatchExecute,
  parseGeminiListPage,
  parseGeminiConversationPage,
  parseGeminiTurns,
  assertBodyIntegrity,
  finalizeGeminiConversation,
  shouldFetchGeminiBodiesAfterList,
  isGeminiHardStopPause,
  isGeminiRetryablePause,
  computeGeminiRateCoolMs,
  geminiImportWakeDelayMs,
  geminiLocalImportProgress,
  mergeGeminiImportProgress,
  geminiImportChipRatio,
  filterGeminiNeedingFetch,
  geminiImportedUpdatedAtMap,
  geminiRpcToPayload,
  accountKeyFromPage,
  buildGeminiListPayload,
  buildGeminiBodyPayload,
  buildBatchExecuteForm,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonGeminiApi = api;
}
