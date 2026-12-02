/**
 * Conversation source times — prefer dialog time over sync/scrape time.
 * Re-sync must not refresh old chats to "today".
 */

const TIME_SOURCE_RANK = {
  api: 4,
  message: 3,
  file_mtime: 2,
  first_seen: 1,
  unknown: 0,
};

/** @param {unknown} value */
export function parseSourceTimeMs(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    // Unix seconds (~2001–2286) → ms.
    if (value >= 1e9 && value < 1e12) return Math.round(value * 1000);
    // Wall-clock ms only — reject seq counters / relative ticks (< ~1973).
    if (value < 1e11) return 0;
    return Math.round(value);
  }
  const s = String(value).trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return parseSourceTimeMs(Number(s));
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 0 ? t : 0;
}

/** Prefer earlier createdAt / later lastActivityAt from message rows. */
export function timesFromMessages(messages) {
  let createdAt = 0;
  let lastActivityAt = 0;
  for (const m of Array.isArray(messages) ? messages : []) {
    const t = parseSourceTimeMs(m?.createdAt ?? m?.timestamp ?? m?.time);
    if (!t) continue;
    if (!createdAt || t < createdAt) createdAt = t;
    if (t > lastActivityAt) lastActivityAt = t;
  }
  return { createdAt, lastActivityAt };
}

function betterTimeSource(a, b) {
  const ra = TIME_SOURCE_RANK[a] ?? -1;
  const rb = TIME_SOURCE_RANK[b] ?? -1;
  return rb > ra ? b : a || b || 'unknown';
}

/**
 * Merge existing row + incoming payload into durable conversation times.
 * @param {{ existing?: object|null, incoming?: object, now?: number }} opts
 */
export function resolveConversationTimes({ existing = null, incoming = {}, now = Date.now() } = {}) {
  const incCreated = parseSourceTimeMs(incoming?.createdAt);
  const incActivity = parseSourceTimeMs(
    incoming?.lastActivityAt ?? incoming?.remoteUpdatedAt ?? incoming?.updatedAt,
  );
  const incSource = String(incoming?.timeSource || '').trim();
  const hasSourceTime = !!(incCreated || incActivity);

  if (!existing) {
    if (hasSourceTime) {
      const createdAt = incCreated || incActivity;
      const lastActivityAt = Math.max(incActivity || 0, incCreated || 0);
      const timeSource = incSource || 'unknown';
      return {
        createdAt,
        lastActivityAt,
        syncedAt: now,
        updatedAt: lastActivityAt,
        timeSource,
      };
    }
    return {
      createdAt: now,
      lastActivityAt: now,
      syncedAt: now,
      updatedAt: now,
      timeSource: 'first_seen',
    };
  }

  const prevCreated = parseSourceTimeMs(existing.createdAt);
  const prevActivity = parseSourceTimeMs(existing.lastActivityAt || existing.updatedAt);
  const prevSource = String(existing.timeSource || '').trim() || 'unknown';

  let createdAt = prevCreated;
  if (incCreated) {
    createdAt = createdAt ? Math.min(createdAt, incCreated) : incCreated;
  }
  if (!createdAt && hasSourceTime) createdAt = incCreated || incActivity;

  let lastActivityAt = prevActivity;
  if (incActivity) {
    lastActivityAt = Math.max(lastActivityAt || 0, incActivity);
  }
  if (!lastActivityAt) lastActivityAt = createdAt || prevActivity;

  // Never let a bare re-sync (no source times) bump activity to now.
  if (!hasSourceTime && lastActivityAt) {
    /* keep */
  } else if (!lastActivityAt) {
    lastActivityAt = prevActivity || createdAt || now;
  }

  if (!createdAt) createdAt = lastActivityAt || now;

  const timeSource = hasSourceTime
    ? betterTimeSource(prevSource, incSource || (incCreated || incActivity ? 'unknown' : prevSource))
    : prevSource;

  return {
    createdAt,
    lastActivityAt,
    syncedAt: now,
    updatedAt: lastActivityAt,
    timeSource,
  };
}

/**
 * Attach createdAt/lastActivityAt/timeSource onto an import conversation
 * from message rows that already carry createdAt or timestamp.
 */
export function withSourceTimes(conversation, messages) {
  const fromMsgs = timesFromMessages(
    (Array.isArray(messages) ? messages : []).map((m) => ({
      createdAt: m?.createdAt ?? m?.timestamp ?? m?.time,
    })),
  );
  const has = !!(fromMsgs.createdAt || fromMsgs.lastActivityAt);
  return {
    conversation: {
      ...(conversation || {}),
      createdAt: conversation?.createdAt || fromMsgs.createdAt || undefined,
      lastActivityAt: conversation?.lastActivityAt || fromMsgs.lastActivityAt || undefined,
      timeSource:
        conversation?.timeSource || (has ? 'message' : conversation?.timeSource),
    },
    messages: (Array.isArray(messages) ? messages : []).map((m) => {
      const createdAt = parseSourceTimeMs(m?.createdAt ?? m?.timestamp ?? m?.time) || undefined;
      return createdAt ? { ...m, createdAt } : { ...m };
    }),
  };
}

/** List sort key — source last activity, never syncedAt. */
export function conversationActivityMs(conv) {
  const activity = parseSourceTimeMs(conv?.lastActivityAt);
  if (activity) return activity;
  const created = parseSourceTimeMs(conv?.createdAt);
  if (created) return created;
  return parseSourceTimeMs(conv?.updatedAt);
}

/** Date filter key — prefer conversation start, then activity. */
export function conversationFilterMs(conv) {
  const created = parseSourceTimeMs(conv?.createdAt);
  if (created) return created;
  const activity = parseSourceTimeMs(conv?.lastActivityAt);
  if (activity) return activity;
  return parseSourceTimeMs(conv?.updatedAt);
}

const api = {
  parseSourceTimeMs,
  timesFromMessages,
  resolveConversationTimes,
  withSourceTimes,
  conversationActivityMs,
  conversationFilterMs,
};

export default api;

if (typeof globalThis !== 'undefined') {
  globalThis.LookonMemoryTime = api;
}
