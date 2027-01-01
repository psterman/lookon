/**
 * Forum virtual directory — preview cache + prefetch scheduler helpers (pure).
 * Side-effect: sets globalThis.LookonForumVdirPreview
 */
(function (root) {
  'use strict';

  const PREVIEW_CACHE_MAX = 200;
  const PREVIEW_CACHE_TTL = 30 * 60 * 1000;
  const PREVIEW_ERROR_COOLDOWN = 60 * 1000;

  /**
   * @typedef {'idle'|'loading'|'ok'|'error'} PreviewStatus
   * @typedef {{
   *   status: PreviewStatus,
   *   excerpt?: string,
   *   hotComments?: any[],
   *   rateSummary?: string,
   *   threadTitle?: string,
   *   at?: number,
   *   errorAt?: number,
   * }} PreviewPack
   */

  function createPerf() {
    return {
      previewReq: 0,
      previewAbort: 0,
      previewCacheHit: 0,
      previewMaxInflight: 0,
      previewMs: 0,
      parseMs: 0,
      fullPaint: 0,
      fullPaintMs: 0,
      patchPaint: 0,
      patchPaintMs: 0,
      snapshotDropped: 0,
      cacheSize: 0,
    };
  }

  /**
   * LRU + TTL preview cache. Snapshot reads must use peek (no LRU touch).
   */
  function createPreviewCache(opts = {}) {
    const max = Math.max(1, Number(opts.max) || PREVIEW_CACHE_MAX);
    // Allow short TTL in tests; production passes PREVIEW_CACHE_TTL (30min).
    const ttl = Math.max(1, Number(opts.ttl) || PREVIEW_CACHE_TTL);
    const errCooldown = Math.max(1, Number(opts.errorCooldown) || PREVIEW_ERROR_COOLDOWN);
    /** @type {Map<string, PreviewPack>} */
    const map = new Map();

    function size() {
      return map.size;
    }

    function trim() {
      while (map.size > max) {
        const first = map.keys().next().value;
        if (first == null) break;
        map.delete(first);
      }
    }

    /** Read without updating LRU (for snapshot build). */
    function peek(tid) {
      const key = String(tid || '');
      if (!key) return null;
      return map.get(key) || null;
    }

    /**
     * Touch LRU on hit. Does not extend TTL.
     * @returns {PreviewPack|null} usable pack, or null if miss/expired/cooldown
     */
    function get(tid, now = Date.now()) {
      const key = String(tid || '');
      if (!key) return null;
      const hit = map.get(key);
      if (!hit) return null;
      if (hit.status === 'ok') {
        const at = Number(hit.at) || 0;
        if (at && now - at > ttl) {
          map.delete(key);
          return null;
        }
        // Refresh LRU order
        map.delete(key);
        map.set(key, hit);
        return hit;
      }
      if (hit.status === 'error') {
        const errAt = Number(hit.errorAt) || 0;
        const cool = Math.max(errCooldown, Number(hit.cooldownMs) || 0);
        if (errAt && now - errAt < cool) return hit;
        map.delete(key);
        return null;
      }
      if (hit.status === 'loading') return hit;
      return hit;
    }

    function set(tid, pack) {
      const key = String(tid || '');
      if (!key || !pack) return;
      map.delete(key);
      map.set(key, pack);
      trim();
    }

    function del(tid) {
      map.delete(String(tid || ''));
    }

    function isFreshOk(tid, now = Date.now()) {
      const hit = peek(tid);
      if (!hit || hit.status !== 'ok') return false;
      const at = Number(hit.at) || 0;
      return !at || now - at <= ttl;
    }

    function isErrorCooling(tid, now = Date.now()) {
      const hit = peek(tid);
      if (!hit || hit.status !== 'error') return false;
      const errAt = Number(hit.errorAt) || 0;
      const cool = Math.max(errCooldown, Number(hit.cooldownMs) || 0);
      return !!(errAt && now - errAt < cool);
    }

    return {
      max,
      ttl,
      errCooldown,
      size,
      peek,
      get,
      set,
      del,
      isFreshOk,
      isErrorCooling,
      /** @internal test helper */
      _map: map,
    };
  }

  /**
   * Unified serial preview scheduler (one network fetch at a time).
   * Controllers live here; messaging only passes requestId + priority + tids.
   */
  function createPreviewScheduler(api) {
    const cache = api.cache || createPreviewCache();
    const perf = api.perf || createPerf();
    /** @type {null|{ tid: string, priority: string, requestId: string, controller: AbortController, upgraded?: boolean }} */
    let running = null;
    /** tid → last emitted ok `at` — breaks patch→re-enqueue→cache-hit storms */
    const lastEmittedOkAt = new Map();
    /** @type {null|{ tid: string, requestId: string }} */
    let focusPending = null;
    /** @type {{ tid: string, requestId: string }[]} */
    let viewportQueue = [];
    let draining = false;
    /** @type {Set<string>} cancelled requestIds */
    const cancelled = new Set();

    function trackInflight() {
      const n = running ? 1 : 0;
      if (n > perf.previewMaxInflight) perf.previewMaxInflight = n;
      perf.cacheSize = cache.size();
    }

    function applyPackToThread(tid, pack) {
      if (typeof api.applyPack === 'function') api.applyPack(tid, pack);
    }

    function emitPatch(updates) {
      if (typeof api.emitPatch === 'function') api.emitPatch(updates);
    }

    function isLoadingMore() {
      return typeof api.isLoadingMore === 'function' ? !!api.isLoadingMore() : false;
    }

    function cancelRequest(requestId) {
      const id = String(requestId || '');
      if (!id) return { ok: false };
      cancelled.add(id);
      if (focusPending && focusPending.requestId === id) focusPending = null;
      viewportQueue = viewportQueue.filter((x) => x.requestId !== id);
      if (running && running.requestId === id) {
        // Never abort a focus job that was upgraded from viewport unless cancel targets that id
        try {
          running.controller.abort();
        } catch {
          /* ignore */
        }
      }
      return { ok: true };
    }

    function cancelLowPriority() {
      // Drop viewport queue; abort running only if still low priority
      const dropped = viewportQueue.slice();
      viewportQueue = [];
      for (const d of dropped) cancelled.add(d.requestId);
      if (running && running.priority !== 'focus' && !running.upgraded) {
        cancelled.add(running.requestId);
        try {
          running.controller.abort();
        } catch {
          /* ignore */
        }
      }
      return { ok: true, dropped: dropped.length };
    }

    /**
     * @param {{ tids: string[], priority?: string, requestId?: string }} opts
     */
    function enqueue(opts) {
      const priority = opts.priority === 'focus' ? 'focus' : 'viewport';
      const requestId = String(opts.requestId || `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      const tids = (Array.isArray(opts.tids) ? opts.tids : [])
        .map((t) => String(t || '').trim())
        .filter(Boolean);
      if (!tids.length) return { ok: true, requestId, queued: 0 };

      if (priority === 'focus') {
        const tid = tids[0];
        const jobId = `${requestId}:${tid}`;
        // Same tid already running → upgrade, keep fetch
        if (running && String(running.tid) === tid) {
          running.priority = 'focus';
          running.upgraded = true;
          // Keep the in-flight requestId so a later cancel of the old viewport id cannot abort it.
          return { ok: true, requestId: running.requestId, queued: 0, upgraded: true };
        }
        // Different focus → cancel low-priority running only
        if (running && running.priority !== 'focus' && !running.upgraded) {
          cancelled.add(running.requestId);
          try {
            running.controller.abort();
          } catch {
            /* ignore */
          }
        }
        focusPending = { tid, requestId: jobId };
        // Remove tid from viewport queue (merged into focus)
        viewportQueue = viewportQueue.filter((x) => x.tid !== tid);
      } else {
        // Replace viewport batch with latest (max 4). Each tid gets its own requestId
        // so finishing/cancelling one cannot mark siblings (or the in-flight job) aborted.
        const next = [];
        const seen = new Set();
        for (const tid of tids.slice(0, 4)) {
          if (seen.has(tid)) continue;
          if (focusPending && focusPending.tid === tid) continue;
          if (running && String(running.tid) === tid) continue;
          seen.add(tid);
          next.push({ tid, requestId: `${requestId}:${tid}` });
        }
        // Cancel only queue entries that were dropped — never the running job's id.
        const runningId = running ? running.requestId : '';
        for (const old of viewportQueue) {
          if (seen.has(old.tid)) continue;
          if (old.requestId && old.requestId === runningId) continue;
          cancelled.add(old.requestId);
        }
        viewportQueue = next;
      }

      drain().catch(() => {});
      return { ok: true, requestId, queued: tids.length };
    }

    function nextJob() {
      if (focusPending) {
        const job = focusPending;
        focusPending = null;
        return { ...job, priority: 'focus' };
      }
      if (isLoadingMore()) return null;
      if (!viewportQueue.length) return null;
      return { ...viewportQueue.shift(), priority: 'viewport' };
    }

    async function drain() {
      if (draining) return;
      draining = true;
      try {
        while (true) {
          if (running) break;
          const job = nextJob();
          if (!job) break;
          if (cancelled.has(job.requestId)) {
            cancelled.delete(job.requestId);
            continue;
          }
          await runOne(job);
        }
      } finally {
        draining = false;
        // Focus may have arrived while finishing
        if (!running && (focusPending || (viewportQueue.length && !isLoadingMore()))) {
          drain().catch(() => {});
        }
      }
    }

    async function runOne(job) {
      const tid = String(job.tid);
      const now = Date.now();

      // Cache hit: apply + notify sidepanel once per cache generation.
      // Dedup emit breaks patch → re-enqueue → cache-hit storms that freeze the tab.
      const cached = cache.get(tid, now);
      if (cached?.status === 'ok') {
        perf.previewCacheHit += 1;
        applyPackToThread(tid, { ...cached, status: 'ok' });
        const at = Number(cached.at) || now;
        if (lastEmittedOkAt.get(tid) !== at) {
          lastEmittedOkAt.set(tid, at);
          emitPatch([
            {
              tid,
              previewStatus: 'ok',
              previewAt: at,
              excerpt: cached.excerpt || '',
              hotComments: Array.isArray(cached.hotComments) ? cached.hotComments : [],
              rateSummary: cached.rateSummary || '',
              threadTitle: cached.threadTitle || '',
              authorLevel: cached.authorLevel || '',
              authorPoints: cached.authorPoints || '',
              authorPosts: cached.authorPosts || '',
              authorOnline: cached.authorOnline || '',
              authorJoined: cached.authorJoined || '',
              authorTodayActive: cached.authorTodayActive || '',
              activityRank: cached.activityRank || '',
              memberNumber: cached.memberNumber || '',
              author: cached.author || '',
              views: cached.views ?? null,
              replies: cached.replies ?? null,
              category: cached.category || '',
              categoryColor: cached.categoryColor || '',
              tags: Array.isArray(cached.tags) ? cached.tags : [],
              authorUrl: cached.authorUrl || '',
              avatarUrl: cached.avatarUrl || '',
              videoUrls: Array.isArray(cached.videoUrls) ? cached.videoUrls.slice(0, 4) : [],
            },
          ]);
        }
        return;
      }
      if (cached?.status === 'error' && cache.isErrorCooling(tid, now)) {
        return;
      }
      if (cached?.status === 'loading') {
        // Stale loading with no owner (e.g. tab slept mid-flight) — clear and refetch.
        if (!running || String(running.tid) !== tid) {
          cache.del(tid);
        } else {
          return;
        }
      }

      const controller = new AbortController();
      running = {
        tid,
        priority: job.priority,
        requestId: job.requestId,
        controller,
        upgraded: false,
      };
      trackInflight();

      const loadingPack = { status: 'loading' };
      cache.set(tid, loadingPack);
      applyPackToThread(tid, loadingPack);
      emitPatch([{ tid, previewStatus: 'loading', previewAt: 0, excerpt: '', hotComments: [], rateSummary: '', threadTitle: '' }]);

      const t0 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
      try {
        perf.previewReq += 1;
        const result = await api.fetchPreview(tid, controller.signal);
        if (cancelled.has(job.requestId) || controller.signal.aborted) {
          throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        }
        const t1 = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
        perf.previewMs += Math.max(0, t1 - t0);
        if (Number.isFinite(result?.parseMs)) perf.parseMs += Number(result.parseMs);

        const pack = {
          status: 'ok',
          excerpt: String(result?.excerpt || ''),
          hotComments: Array.isArray(result?.hotComments) ? result.hotComments : [],
          rateSummary: String(result?.rateSummary || ''),
          threadTitle: String(result?.threadTitle || ''),
          authorLevel: String(result?.authorLevel || ''),
          authorPoints: String(result?.authorPoints || ''),
          authorPosts: String(result?.authorPosts || ''),
          authorOnline: String(result?.authorOnline || ''),
          authorJoined: String(result?.authorJoined || ''),
          authorTodayActive: String(result?.authorTodayActive || ''),
          activityRank: String(result?.activityRank || ''),
          memberNumber: String(result?.memberNumber || ''),
          author: String(result?.author || ''),
          views: result?.views ?? null,
          replies: result?.replies ?? null,
          category: String(result?.category || ''),
          categoryColor: String(result?.categoryColor || ''),
          tags: (() => {
            const out = [];
            for (const x of Array.isArray(result?.tags) ? result.tags : []) {
              let s = '';
              if (typeof x === 'string' || typeof x === 'number') s = String(x).trim();
              else if (x && typeof x === 'object') s = String(x.name || x.text || x.title || x.tag_name || x.slug || '').trim();
              if (s && s !== '[object Object]' && !out.some((tag) => (typeof tag === 'string' ? tag : tag.name) === s)) {
                out.push(x && typeof x === 'object'
                  ? { name: s, iconId: String(x.iconId || ''), iconHref: String(x.iconHref || ''), iconColor: String(x.iconColor || ''), iconViewBox: String(x.iconViewBox || x.viewBox || ''), iconPaths: Array.isArray(x.iconPaths) ? x.iconPaths : Array.isArray(x.paths) ? x.paths : [] }
                  : s);
              }
              if (out.length >= 12) break;
            }
            return out;
          })(),
          authorUrl: String(result?.authorUrl || ''),
          avatarUrl: String(result?.avatarUrl || ''),
          videoUrls: Array.isArray(result?.videoUrls) ? result.videoUrls.slice(0, 4) : [],
          at: Date.now(),
        };
        cache.set(tid, pack);
        applyPackToThread(tid, pack);
        lastEmittedOkAt.set(tid, pack.at);
        emitPatch([
          {
            tid,
            previewStatus: 'ok',
            previewAt: pack.at,
            excerpt: pack.excerpt,
            hotComments: pack.hotComments,
            rateSummary: pack.rateSummary,
            threadTitle: pack.threadTitle,
            authorLevel: pack.authorLevel,
            authorPoints: pack.authorPoints,
            authorPosts: pack.authorPosts,
            authorOnline: pack.authorOnline,
            authorJoined: pack.authorJoined,
            authorTodayActive: pack.authorTodayActive,
            activityRank: pack.activityRank,
            memberNumber: pack.memberNumber,
            author: pack.author,
            views: pack.views,
            replies: pack.replies,
            category: pack.category,
            categoryColor: pack.categoryColor,
            tags: pack.tags,
            tagIcons: pack.tagIcons,
            authorUrl: pack.authorUrl,
            avatarUrl: pack.avatarUrl,
            videoUrls: pack.videoUrls,
          },
        ]);
      } catch (err) {
        const aborted =
          err?.name === 'AbortError' ||
          String(err?.message || '') === 'aborted' ||
          controller.signal.aborted ||
          cancelled.has(job.requestId);
        if (aborted) {
          perf.previewAbort += 1;
          cache.del(tid);
          applyPackToThread(tid, { status: 'idle' });
          emitPatch([
            {
              tid,
              previewStatus: 'idle',
              previewAt: 0,
              excerpt: '',
              hotComments: [],
              rateSummary: '',
              threadTitle: '',
            },
          ]);
        } else {
          const cooldownMs = Number(err?.cooldownMs) || (/^429\b/.test(String(err?.message || '')) ? 5 * 60 * 1000 : 0);
          const pack = { status: 'error', errorAt: Date.now(), cooldownMs: cooldownMs || undefined };
          cache.set(tid, pack);
          applyPackToThread(tid, pack);
          emitPatch([
            {
              tid,
              previewStatus: 'error',
              previewAt: 0,
              excerpt: '',
              hotComments: [],
              rateSummary: '',
              threadTitle: '',
            },
          ]);
        }
      } finally {
        cancelled.delete(job.requestId);
        if (running && running.requestId === job.requestId) running = null;
        trackInflight();
      }
    }

    /** Resume after load-more finishes. */
    function kick() {
      drain().catch(() => {});
    }

    return {
      enqueue,
      cancelRequest,
      cancelLowPriority,
      kick,
      getRunning: () => running,
      getQueueSize: () => viewportQueue.length + (focusPending ? 1 : 0),
      cache,
      perf,
    };
  }

  /**
   * Merge snapshot thread row with a newer patch (by previewAt).
   */
  function mergeThreadPreview(existing, update) {
    const prev = existing && typeof existing === 'object' ? existing : {};
    const next = update && typeof update === 'object' ? update : {};
    const prevAt = Number(prev.previewAt) || 0;
    const nextAt = Number(next.previewAt) || 0;
    const status = String(next.previewStatus || prev.previewStatus || 'idle');
    // Prefer newer successful body; loading/idle/error from next always apply status
    if (status === 'ok' && nextAt < prevAt && String(prev.previewStatus) === 'ok') {
      return { ...prev };
    }
    const out = { ...prev };
    if (next.previewStatus != null) out.previewStatus = next.previewStatus;
    if (next.previewAt != null) out.previewAt = next.previewAt;
    // Only copy body fields on successful fetch — loading/idle patches must not wipe excerpt.
    if (status === 'ok') {
      if (next.excerpt != null) out.excerpt = next.excerpt;
      if (next.hotComments != null) out.hotComments = next.hotComments;
      if (next.rateSummary != null) out.rateSummary = next.rateSummary;
      if (next.threadTitle != null) out.threadTitle = next.threadTitle;
      // Author metrics: never let an empty patch wipe richer enrich/DOM values.
      const keep = (key) => {
        const n = next[key];
        if (n == null) return;
        if (String(n).trim()) out[key] = n;
        else if (prev[key] != null && String(prev[key]).trim()) out[key] = prev[key];
      };
      keep('authorLevel');
      keep('authorPoints');
      keep('authorPosts');
      keep('authorOnline');
      keep('authorJoined');
      keep('authorTodayActive');
      keep('activityRank');
      keep('memberNumber');
      if (!out.author) keep('author');
      keep('views');
      if (next.replies != null && Number.isFinite(Number(next.replies))) out.replies = Number(next.replies);
      keep('category');
      keep('categoryColor');
      if (Array.isArray(next.tags) && next.tags.length) {
        const nameOf = (x) => {
          if (x == null) return '';
          if (typeof x === 'string' || typeof x === 'number') {
            const s = String(x).trim();
            return !s || s === '[object Object]' ? '' : s;
          }
          if (typeof x === 'object') {
            const s = String(x.name || x.text || x.title || x.tag_name || x.slug || '').trim();
            return !s || s === '[object Object]' ? '' : s;
          }
          return '';
        };
        const merged = [];
        for (const x of [...(Array.isArray(prev.tags) ? prev.tags : []), ...next.tags]) {
          const s = nameOf(x);
          if (s && !merged.some((tag) => (typeof tag === 'string' ? tag : tag.name) === s)) {
            merged.push(x && typeof x === 'object'
              ? { name: s, iconId: String(x.iconId || ''), iconHref: String(x.iconHref || ''), iconColor: String(x.iconColor || ''), iconViewBox: String(x.iconViewBox || x.viewBox || ''), iconPaths: Array.isArray(x.iconPaths) ? x.iconPaths : Array.isArray(x.paths) ? x.paths : [] }
              : s);
          }
          if (merged.length >= 12) break;
        }
        out.tags = merged;
      }
      if (out.category && !out.node) {
        out.node = { title: out.category, name: out.category, color: out.categoryColor || '' };
      } else if (out.node && out.categoryColor && !out.node.color) {
        out.node = { ...out.node, color: out.categoryColor };
      }
      keep('authorUrl');
      keep('avatarUrl');
      if (Array.isArray(next.videoUrls) && next.videoUrls.length) {
        out.videoUrls = next.videoUrls.slice(0, 4);
      } else if (Array.isArray(prev.videoUrls) && prev.videoUrls.length) {
        out.videoUrls = prev.videoUrls.slice(0, 4);
      }
    }
    return out;
  }

  /**
   * Whether a list row still needs low-priority viewport prefetch.
   */
  function needsViewportPrefetch(row, now = Date.now(), ttl = PREVIEW_CACHE_TTL, errCooldown = PREVIEW_ERROR_COOLDOWN) {
    if (!row || row.kind === 'post') return false;
    const st = String(row.previewStatus || 'idle');
    if (st === 'loading') return false;
    if (st === 'ok') {
      const at = Number(row.previewAt) || 0;
      if (!at || now - at <= ttl) return false; // fresh ok including empty hot
      return false; // expired: only on focus, not low-priority background
    }
    if (st === 'error') {
      const at = Number(row.previewAt) || 0;
      // errorAt may live as previewAt=0; use error cooldown via separate field if present
      const errAt = Number(row.errorAt) || at || 0;
      if (errAt && now - errAt < errCooldown) return false;
      return true;
    }
    // idle / missing
    return true;
  }

  /**
   * Expand visible indices by neighbor radius, return tid list capped.
   * @param {{ tids: string[], visibleIndexes: number[], radius?: number, cap?: number, needFn?: (tid:string,i:number)=>boolean }} opts
   */
  function pickViewportTids(opts) {
    const tids = Array.isArray(opts.tids) ? opts.tids : [];
    const visible = Array.isArray(opts.visibleIndexes) ? opts.visibleIndexes.slice().sort((a, b) => a - b) : [];
    const radius = Math.max(0, Number(opts.radius) || 4);
    const cap = Math.max(1, Number(opts.cap) || 4);
    const needFn = typeof opts.needFn === 'function' ? opts.needFn : () => true;
    if (!tids.length || !visible.length) return [];
    const want = new Set();
    for (const i of visible) {
      for (let j = Math.max(0, i - radius); j <= Math.min(tids.length - 1, i + radius); j++) {
        want.add(j);
      }
    }
    const out = [];
    const ordered = Array.from(want).sort((a, b) => a - b);
    for (const i of ordered) {
      const tid = String(tids[i] || '');
      if (!tid) continue;
      if (!needFn(tid, i)) continue;
      out.push(tid);
      if (out.length >= cap) break;
    }
    return out;
  }

  function newSourceId() {
    try {
      if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    } catch {
      /* ignore */
    }
    return `src-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  /**
   * Snapshot consume gate: accept new source always; same source only if rev is newer
   * or equal with focus side-effect.
   * @returns {{ accept: boolean, paint: boolean, focusOnly: boolean }}
   */
  function decideSnapshotAccept(prev, incoming) {
    const p = prev || {};
    const n = incoming || {};
    const nSource = String(n.sourceId || '');
    const pSource = String(p.sourceId || '');
    const nRev = Number(n.rev);
    const pRev = Number(p.rev);
    const focus = !!n.focus;

    if (!nSource) {
      // Legacy snapshots without sourceId — accept paint once by at
      if (focus && Number(n.at) === Number(p.at) && pSource === '' && Number.isFinite(pRev) && nRev === pRev) {
        return { accept: true, paint: false, focusOnly: true };
      }
      return { accept: true, paint: true, focusOnly: false };
    }
    if (nSource !== pSource) {
      return { accept: true, paint: true, focusOnly: false };
    }
    if (!Number.isFinite(nRev)) {
      return { accept: true, paint: true, focusOnly: false };
    }
    if (Number.isFinite(pRev) && nRev < pRev) {
      return { accept: false, paint: false, focusOnly: false };
    }
    if (Number.isFinite(pRev) && nRev === pRev) {
      return { accept: true, paint: false, focusOnly: focus };
    }
    return { accept: true, paint: true, focusOnly: false };
  }

  const api = {
    PREVIEW_CACHE_MAX,
    PREVIEW_CACHE_TTL,
    PREVIEW_ERROR_COOLDOWN,
    createPerf,
    createPreviewCache,
    createPreviewScheduler,
    mergeThreadPreview,
    needsViewportPrefetch,
    pickViewportTids,
    newSourceId,
    decideSnapshotAccept,
  };

  root.LookonForumVdirPreview = api;
  try {
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
  } catch {
    /* ignore */
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
