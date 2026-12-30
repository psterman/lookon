/**
 * Forum virtual directory — pure classify / encode / release FSM.
 * Side-effect: sets globalThis.LookonForumVdirCore (classic content scripts + tests).
 */
(function (root) {
  'use strict';

  const ENABLED_KEY = 'lookon_forum_vdir_enabled';
  const THRESHOLDS_KEY = 'lookon_forum_vdir_thresholds';
  const READ_KEY = 'lookon_forum_vdir_read';
  const REPLIED_KEY = 'lookon_forum_vdir_replied';
  const THREAD_STATE_KEY = 'lookon_forum_vdir_thread_state_v1';

  function forumThreadKey(host, tid) {
    return `${String(host || '').toLowerCase().replace(/^www\./, '')}:${String(tid || '')}`;
  }

  function pruneThreadState(state, limit = 5000) {
    const entries = Object.entries(state || {});
    const removable = entries.filter(([, v]) => !v?.starred && !v?.tracked && !v?.starredPids?.length).sort((a, b) => Number(a[1]?.lastAccess || 0) - Number(b[1]?.lastAccess || 0));
    let excess = Math.max(0, removable.length - Math.max(1, Number(limit) || 5000));
    const next = { ...(state || {}) };
    for (const [key] of removable) {
      if (!excess) break;
      delete next[key];
      excess -= 1;
    }
    return next;
  }

  /** Default thresholds — tunable, never hard-lock in UI code. */
  const DEFAULT_THRESHOLDS = Object.freeze({
    newHours: 24,
    graveAgeDays: 180,
    graveBumpDays: 7,
    popularReplies: 100,
    popularViews: 5000,
    releaseBgPx: 44,
    releaseCancelPx: 104,
    idleFadeMs: 1200,
    // Length encodes weight (short→long); height stays thin so ticks don't fuse
    markMinWidth: 14,
    markMaxWidth: 56,
    markMinHeight: 2.2,
    markMaxHeight: 3.6,
  });

  /** Purple depth alphas (one hue; five levels). Idle floor stays readable. */
  const ALPHA = Object.freeze({
    grave: 0.28,
    normal: 0.48,
    neu: 0.68,
    popular: 0.86,
    digest: 1.0,
  });

  const TAG = Object.freeze({
    digest: 'digest',
    popular: 'popular',
    neu: 'neu',
    grave: 'grave',
  });

  function clamp(n, lo, hi, fallback) {
    const x = Number(n);
    if (!Number.isFinite(x)) return fallback;
    return Math.min(hi, Math.max(lo, x));
  }

  function normalizeThresholds(raw) {
    const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      newHours: clamp(o.newHours, 1, 168, DEFAULT_THRESHOLDS.newHours),
      graveAgeDays: clamp(o.graveAgeDays, 30, 3650, DEFAULT_THRESHOLDS.graveAgeDays),
      graveBumpDays: clamp(o.graveBumpDays, 1, 90, DEFAULT_THRESHOLDS.graveBumpDays),
      popularReplies: clamp(o.popularReplies, 10, 100000, DEFAULT_THRESHOLDS.popularReplies),
      popularViews: clamp(o.popularViews, 100, 1e9, DEFAULT_THRESHOLDS.popularViews),
      releaseBgPx: clamp(o.releaseBgPx, 24, 120, DEFAULT_THRESHOLDS.releaseBgPx),
      releaseCancelPx: clamp(o.releaseCancelPx, 60, 240, DEFAULT_THRESHOLDS.releaseCancelPx),
      idleFadeMs: clamp(o.idleFadeMs, 400, 5000, DEFAULT_THRESHOLDS.idleFadeMs),
      markMinWidth: clamp(o.markMinWidth, 8, 36, DEFAULT_THRESHOLDS.markMinWidth),
      markMaxWidth: clamp(o.markMaxWidth, 24, 72, DEFAULT_THRESHOLDS.markMaxWidth),
      markMinHeight: clamp(o.markMinHeight, 1.5, 6, DEFAULT_THRESHOLDS.markMinHeight),
      markMaxHeight: clamp(o.markMaxHeight, 2, 8, DEFAULT_THRESHOLDS.markMaxHeight),
    };
  }

  /**
   * Parse Discuz-ish datetime strings: "2022-6-13", "2026-11-25 19:00", relative ignored → NaN.
   * @param {string | null | undefined} text
   * @returns {number} epoch ms or NaN
   */
  function parseForumTime(text) {
    const s = String(text || '').trim();
    if (!s) return NaN;
    const m = s.match(
      /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/,
    );
    if (!m) return NaN;
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const hh = Number(m[4] || 0);
    const mm = Number(m[5] || 0);
    const ss = Number(m[6] || 0);
    const t = Date.UTC(y, mo, d, hh, mm, ss);
    return Number.isFinite(t) ? t : NaN;
  }

  /**
   * @typedef {{
   *   tid: string,
   *   title?: string,
   *   author?: string,
   *   avatarUrl?: string | null,
   *   timeCreate?: string | null,
   *   timeUpdate?: string | null,
   *   replies?: number | null,
   *   views?: number | null,
   *   isDigest?: boolean,
   *   isNew?: boolean,
   *   url?: string,
   *   read?: boolean,
   * }} ForumThread
   */

  /**
   * Classify one thread. Tags are non-exclusive.
   * @param {ForumThread} thread
   * @param {{ thresholds?: object, nowMs?: number, graveEnabled?: boolean }} [opts]
   */
  function classifyThread(thread, opts = {}) {
    const th = normalizeThresholds(opts.thresholds);
    const now = Number(opts.nowMs) || Date.now();
    const graveEnabled = opts.graveEnabled !== false;

    const createMs = parseForumTime(thread?.timeCreate);
    const updateMs = parseForumTime(thread?.timeUpdate);
    const replies = Number.isFinite(Number(thread?.replies)) ? Number(thread.replies) : null;
    const views = Number.isFinite(Number(thread?.views)) ? Number(thread.views) : null;

    const isDigest = !!thread?.isDigest;
    const isNewFlag = !!thread?.isNew;
    const isNewByTime =
      Number.isFinite(createMs) && now - createMs <= th.newHours * 3600 * 1000;
    const isNeu = isNewFlag || isNewByTime;

    const isPopular =
      (replies != null && replies >= th.popularReplies) ||
      (views != null && views >= th.popularViews);

    let isGrave = false;
    let graveAvailable = graveEnabled;
    if (!Number.isFinite(createMs) || !Number.isFinite(updateMs)) {
      graveAvailable = false;
    } else {
      const ageMs = now - createMs;
      const bumpMs = now - updateMs;
      isGrave =
        ageMs > th.graveAgeDays * 86400 * 1000 && bumpMs <= th.graveBumpDays * 86400 * 1000;
    }

    /** @type {string[]} */
    const tags = [];
    if (isDigest) tags.push(TAG.digest);
    if (isPopular) tags.push(TAG.popular);
    if (isNeu) tags.push(TAG.neu);
    if (isGrave) tags.push(TAG.grave);

    /** Primary label for row: digest > popular > neu > grave > none */
    let primary = null;
    if (isDigest) primary = TAG.digest;
    else if (isPopular) primary = TAG.popular;
    else if (isNeu) primary = TAG.neu;
    else if (isGrave) primary = TAG.grave;

    /** Depth band for purple alpha (deepest wins). */
    let depth = 'normal';
    if (isDigest) depth = 'digest';
    else if (isPopular) depth = 'popular';
    else if (isNeu) depth = 'neu';
    else if (isGrave) depth = 'grave';

    return {
      tags,
      primary,
      depth,
      isDigest,
      isPopular,
      isNeu,
      isGrave,
      graveAvailable,
      replies,
      views,
      createMs,
      updateMs,
    };
  }

  /**
   * Mark visual encoding: alpha + width (reply/popularity).
   * @param {ReturnType<typeof classifyThread>} cls
   * @param {{ thresholds?: object, read?: boolean }} [opts]
   */
  function markStyle(cls, opts = {}) {
    const th = normalizeThresholds(opts.thresholds);
    let alpha = ALPHA[cls.depth] ?? ALPHA.normal;
    if (opts.read) alpha = Math.max(0.06, alpha * 0.55);

    const replies = cls.replies;
    let t = 0;
    if (replies != null && replies > 0) {
      // log scale so 0→min, ~popularReplies→~0.7, huge→1
      t = Math.min(1, Math.log10(1 + replies) / Math.log10(1 + th.popularReplies * 4));
    } else if (cls.isPopular) {
      t = 0.65;
    } else if (cls.isDigest) {
      t = 0.55;
    } else if (cls.isNeu) {
      t = 0.35;
    } else if (cls.isGrave) {
      t = 0.15;
    } else {
      t = 0.25;
    }
    const width = th.markMinWidth + (th.markMaxWidth - th.markMinWidth) * t;
    const height = th.markMinHeight + (th.markMaxHeight - th.markMinHeight) * (0.35 + t * 0.65);
    return { alpha, width, height, depth: cls.depth };
  }

  /**
   * Release tier from left push distance (positive = leftward).
   * 0 = jump in place, 1 = background open, 2 = cancel.
   * @param {number} leftPx
   * @param {object} [thresholds]
   * @returns {0|1|2}
   */
  function releaseTier(leftPx, thresholds) {
    const th = normalizeThresholds(thresholds);
    const x = Math.max(0, Number(leftPx) || 0);
    if (x >= th.releaseCancelPx) return 2;
    if (x >= th.releaseBgPx) return 1;
    return 0;
  }

  const RELEASE_VISUAL = Object.freeze({
    0: { frame: 'plain', strike: false, fade: false, purpleFrame: false, redDash: false },
    1: { frame: 'purple', strike: false, fade: false, purpleFrame: true, redDash: false },
    2: { frame: 'cancel', strike: true, fade: true, purpleFrame: false, redDash: true },
  });

  /**
   * Filter threads by tag. Non-exclusive tags: hit means include.
   * @param {ForumThread[]} threads
   * @param {string | null} tag
   * @param {{ thresholds?: object, nowMs?: number, graveEnabled?: boolean }} [opts]
   */
  function filterThreads(threads, tag, opts = {}) {
    const list = Array.isArray(threads) ? threads : [];
    if (!tag) {
      return {
        total: list.length,
        matched: list.length,
        items: list.map((t, i) => ({ thread: t, index: i, cls: classifyThread(t, opts) })),
      };
    }
    const items = [];
    for (let i = 0; i < list.length; i++) {
      const cls = classifyThread(list[i], opts);
      if (cls.tags.includes(tag)) items.push({ thread: list[i], index: i, cls });
    }
    return { total: list.length, matched: items.length, items };
  }

  /**
   * Counts per tag for legend.
   * @param {ForumThread[]} threads
   * @param {object} [opts]
   */
  function countTags(threads, opts = {}) {
    const counts = { digest: 0, popular: 0, neu: 0, grave: 0 };
    for (const t of threads || []) {
      const cls = classifyThread(t, opts);
      if (cls.isDigest) counts.digest += 1;
      if (cls.isPopular) counts.popular += 1;
      if (cls.isNeu) counts.neu += 1;
      if (cls.isGrave) counts.grave += 1;
    }
    return counts;
  }

  /**
   * Fisheye scale factor for mark at distance from focus (Gaussian).
   * @param {number} dist index distance
   * @param {number} [sigma]
   */
  function fisheyeGain(dist, sigma = 3) {
    const d = Math.abs(Number(dist) || 0);
    return Math.exp(-(d * d) / (2 * sigma * sigma));
  }

  /**
   * Heat score: thanks/likes dominate; replies break list ties;
   * quoteCount boosts floor heat (Discuz 引用 / V2EX @链).
   * Discuz rateSummary ("+12") maps into the votes channel.
   */
  function heatScore(t) {
    const votes = Number(t?.thanks || t?.likes || t?.votes || 0);
    const rate = Number(String(t?.rateSummary || '').replace(/[^\d+-]/g, '')) || 0;
    const replies = Number(t?.replies ?? t?.replyCount ?? 0);
    const quotes = Number(t?.quoteCount || 0);
    return (votes + Math.max(0, rate)) * 10 + replies + quotes * 2;
  }
  /** Long replies fold in the sidebar preview. */
  function shouldFoldReply(text, limit = 600) {
    return String(text || '').length > limit;
  }
  /** Toggle read-later flag on a thread-state entry (immutable-ish). */
  function toggleLater(entry, now = Date.now()) {
    const e = entry && typeof entry === 'object' ? { ...entry } : {};
    e.later = !e.later;
    e.lastAccess = now;
    return e;
  }

  root.LookonForumVdirCore = {
    ENABLED_KEY,
    THRESHOLDS_KEY,
    READ_KEY,
    REPLIED_KEY,
    THREAD_STATE_KEY,
    DEFAULT_THRESHOLDS,
    ALPHA,
    TAG,
    RELEASE_VISUAL,
    normalizeThresholds,
    parseForumTime,
    classifyThread,
    markStyle,
    releaseTier,
    filterThreads,
    countTags,
    fisheyeGain,
    heatScore,
    shouldFoldReply,
    toggleLater,
    forumThreadKey,
    pruneThreadState,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
