(() => {
  /**
   * Timeline nav helpers for Lookon saved page (Apache-2.0).
   * Homing states inspired by common virtual-list remount patterns — reimplemented,
   * not copied from GPL sources.
   */
  if (globalThis.LookonTimelineNav?.__lookonNavBuild === '20261213-dsh-hostIndex-v1') return;

  const reverseScrollCache = new WeakMap();

  function homingPolicyFor(adapterId) {
    const id = String(adapterId || '');
    if (id === 'doubao' || id === 'perplexity') {
      return { mode: 'bypass', maxSeekHops: 0, maxSweepSteps: 0, stepViewports: 0.7 };
    }
    if (id === 'dsh') {
      return {
        mode: 'hostIndex',
        unpin: false,
        maxSeekHops: 14,
        maxSweepSteps: 10,
        stepViewports: 0.7,
        waitOlderMs: 2400,
        stallMs: 2800,
      };
    }
    if (id === 'chatgpt') {
      return {
        mode: 'step',
        unpin: true,
        maxSeekHops: 18,
        maxSweepSteps: 8,
        stepViewports: 0.7,
        waitOlderMs: 900,
        stallMs: 3200,
      };
    }
    return {
      mode: 'bisect',
      unpin: false,
      maxSeekHops: 16,
      maxSweepSteps: 10,
      stepViewports: 0.7,
      waitOlderMs: 600,
      stallMs: 2800,
    };
  }

  function isReverseScroller(container) {
    if (!container) return false;
    let cached = reverseScrollCache.get(container);
    if (cached !== undefined) return cached;
    try {
      const style = getComputedStyle(container);
      cached = style.flexDirection === 'column-reverse' && /flex/.test(style.display);
    } catch {
      cached = false;
    }
    reverseScrollCache.set(container, cached);
    return cached;
  }

  function scrollRange(container) {
    if (!container) return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    return Math.max(0, container.scrollHeight - container.clientHeight);
  }

  function readScrollOffset(container) {
    if (!container) return window.scrollY || document.documentElement.scrollTop || 0;
    return isReverseScroller(container)
      ? container.scrollTop + scrollRange(container)
      : container.scrollTop;
  }

  function releaseScrollPin(container) {
    if (!container) return;
    try {
      container.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }),
      );
    } catch {
      /* ignore */
    }
  }

  function applyScrollOffset(container, logicalTop, opts = {}) {
    if (!container) {
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const top = Math.max(0, Math.min(max, logicalTop));
      try {
        window.scrollTo(0, top);
      } catch {
        document.documentElement.scrollTop = top;
      }
      return;
    }
    const range = scrollRange(container);
    const next = isReverseScroller(container)
      ? Math.min(0, Math.max(-range, logicalTop - range))
      : Math.max(0, Math.min(range, logicalTop));
    if (opts.unpin) releaseScrollPin(container);
    try {
      if (typeof container.scrollTo === 'function') container.scrollTo({ top: next, behavior: 'auto' });
      else container.scrollTop = next;
    } catch {
      container.scrollTop = next;
    }
  }

  function waitDomQuiet(root, capMs = 320) {
    return new Promise((resolve) => {
      let done = false;
      let quietTimer = null;
      const finish = () => {
        if (done) return;
        done = true;
        try {
          obs.disconnect();
        } catch {
          /* ignore */
        }
        if (quietTimer) clearTimeout(quietTimer);
        clearTimeout(cap);
        resolve();
      };
      const bump = () => {
        if (done) return;
        if (quietTimer) clearTimeout(quietTimer);
        quietTimer = setTimeout(finish, 70);
      };
      const obs = new MutationObserver(bump);
      try {
        obs.observe(root || document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'data-turn-key', 'data-message-id'],
        });
      } catch {
        /* ignore */
      }
      const cap = setTimeout(finish, capMs);
      bump();
    });
  }

  async function forceScrollTo(viewport, logical, opts = {}) {
    if (viewport === undefined) return;
    applyScrollOffset(viewport, logical, { unpin: opts.unpin !== false });
    await waitDomQuiet(viewport || document.body, opts.quietMs ?? 280);
  }

  function tipOrderOf(tip) {
    if (Number.isInteger(tip?.order)) return tip.order;
    if (Number.isInteger(tip?.outlineIndex)) return tip.outlineIndex;
    if (Number.isFinite(tip?.turnIndex)) return tip.turnIndex;
    return -1;
  }

  function mountedHit(live) {
    return !!(live?.node?.isConnected || live?.questionNode?.isConnected);
  }

  /**
   * Seek an unmounted turn: seek → waitOlder → (optional sweep) → end.
   * hostIndex (DSH): hostNavigate first, then waitOlder, then index bisect/sweep.
   * Align (settle onto question) stays with the page caller.
   *
   * @returns {{ live: object|null, status: 'arrived'|'stalled'|'cancelled', phase: string }}
   */
  async function runSeek(tip, viewport, deps = {}) {
    const policy = deps.policy || homingPolicyFor(deps.adapterId);
    const isAlive = typeof deps.isAlive === 'function' ? deps.isAlive : () => true;
    const locate = typeof deps.locate === 'function' ? deps.locate : () => null;
    const getAccum = typeof deps.getAccum === 'function' ? deps.getAccum : () => [];
    const getLiveKeys =
      typeof deps.getLiveKeys === 'function'
        ? deps.getLiveKeys
        : () => new Set();
    const keyOf = typeof deps.candidateKey === 'function' ? deps.candidateKey : () => '';
    const hostNavigate =
      typeof deps.hostNavigate === 'function' ? deps.hostNavigate : null;
    const onProbe = typeof deps.onProbe === 'function' ? deps.onProbe : null;
    const turnIndex = Number.isFinite(deps.turnIndex)
      ? deps.turnIndex
      : Number.isFinite(tip?.turnIndex)
        ? tip.turnIndex
        : tipOrderOf(tip);

    if (policy.mode === 'bypass') {
      const live = locate();
      return {
        live: mountedHit(live) ? live : null,
        status: mountedHit(live) ? 'arrived' : 'stalled',
        phase: 'end',
      };
    }

    let cancelled = false;
    let phase = 'seek';
    const onCancel = () => {
      cancelled = true;
    };
    const cancelOpts = { capture: true, passive: true };
    const cancelRoot = viewport || (typeof window !== 'undefined' ? window : null);
    try {
      if (viewport) {
        viewport.addEventListener('wheel', onCancel, cancelOpts);
        viewport.addEventListener('pointerdown', onCancel, cancelOpts);
      }
      if (cancelRoot) {
        cancelRoot.addEventListener?.('wheel', onCancel, cancelOpts);
        cancelRoot.addEventListener?.('pointerdown', onCancel, cancelOpts);
      }
    } catch {
      /* ignore */
    }

    const cleanup = () => {
      try {
        if (viewport) {
          viewport.removeEventListener('wheel', onCancel, cancelOpts);
          viewport.removeEventListener('pointerdown', onCancel, cancelOpts);
        }
        if (cancelRoot) {
          cancelRoot.removeEventListener?.('wheel', onCancel, cancelOpts);
          cancelRoot.removeEventListener?.('pointerdown', onCancel, cancelOpts);
        }
      } catch {
        /* ignore */
      }
    };

    const checkCancel = () => {
      if (!isAlive() || cancelled) {
        phase = 'end';
        return true;
      }
      return false;
    };

    const waitForMount = async (waitMs) => {
      phase = 'waitOlder';
      const waitUntil = Date.now() + Math.max(200, waitMs || 600);
      while (Date.now() < waitUntil) {
        if (checkCancel()) return { live: null, status: 'cancelled' };
        await waitDomQuiet(viewport || document.body, 100);
        const hit = locate();
        if (mountedHit(hit)) return { live: hit, status: 'arrived' };
      }
      phase = 'seek';
      return { live: locate(), status: 'pending' };
    };

    try {
      let live = locate();
      if (mountedHit(live)) {
        cleanup();
        return { live, status: 'arrived', phase: 'end' };
      }

      // ---- hostIndex: prefer host TOC click, then wait for remount ----
      if (policy.mode === 'hostIndex' && hostNavigate && turnIndex >= 0) {
        phase = 'seek';
        let navigated = false;
        try {
          navigated = !!(await hostNavigate(turnIndex));
        } catch {
          navigated = false;
        }
        if (checkCancel()) {
          cleanup();
          return { live: null, status: 'cancelled', phase: 'end' };
        }
        if (navigated) {
          const waited = await waitForMount(policy.waitOlderMs || 2400);
          if (waited.status === 'cancelled') {
            cleanup();
            return { live: null, status: 'cancelled', phase: 'end' };
          }
          if (waited.status === 'arrived') {
            cleanup();
            return { live: waited.live, status: 'arrived', phase: 'end' };
          }
          live = waited.live;
          if (mountedHit(live)) {
            cleanup();
            return { live, status: 'arrived', phase: 'end' };
          }
        }
      }

      if (!viewport) {
        live = locate();
        cleanup();
        return {
          live: mountedHit(live) ? live : null,
          status: mountedHit(live) ? 'arrived' : 'stalled',
          phase: 'end',
        };
      }

      const range0 = scrollRange(viewport);
      const view = Math.max(1, viewport.clientHeight);
      let lo = 0;
      let hi = range0;
      const total = Math.max(1, Number(tip?.total) || 1);
      const tipOrder = tipOrderOf(tip);
      const indexTarget = turnIndex >= 0 ? turnIndex : tipOrder;
      let estimate = range0 * 0.5;
      if (indexTarget >= 0 && total > 1) {
        estimate = (range0 * indexTarget) / Math.max(1, total - 1);
      }

      const stepFrac = Number(policy.stepViewports) > 0 ? Number(policy.stepViewports) : 0.7;
      const maxHops = Math.max(1, Number(policy.maxSeekHops) || 16);
      let waitOlderUsed = false;
      let lastProgressAt = Date.now();
      let lastOffset = readScrollOffset(viewport);

      const updateBracket = () => {
        const tipKey = keyOf(tip);
        const accum = getAccum() || [];
        const cur = readScrollOffset(viewport);

        // hostIndex: bracket by mounted candidates' turnIndex (DSH data-chat-turn).
        if (policy.mode === 'hostIndex' && indexTarget >= 0 && typeof deps.getMountedTurns === 'function') {
          const turns = (deps.getMountedTurns() || []).filter((t) => Number.isFinite(t));
          if (turns.length) {
            const minT = Math.min(...turns);
            const maxT = Math.max(...turns);
            if (indexTarget < minT) hi = Math.min(hi, cur);
            else if (indexTarget > maxT) lo = Math.max(lo, cur + view * 0.4);
          }
          return;
        }

        if (tipOrder < 0 || !accum.length) return;
        const liveKeys = getLiveKeys();
        const mountedIdx = accum
          .map((c, i) => (liveKeys.has(c.key || keyOf(c)) ? i : -1))
          .filter((i) => i >= 0);
        if (!mountedIdx.length) return;
        const first = Math.min(...mountedIdx);
        const last = Math.max(...mountedIdx);
        const target =
          tipOrder >= 0
            ? tipOrder
            : accum.findIndex((c) => (c.key || keyOf(c)) === tipKey);
        if (target >= 0 && target < first) hi = Math.min(hi, cur);
        else if (target > last) lo = Math.max(lo, cur + view * 0.5);
      };

      const scrollToward = async (desired) => {
        const range = scrollRange(viewport);
        hi = Math.min(hi, range);
        const clamped = Math.max(lo, Math.min(hi, desired));
        const cur = readScrollOffset(viewport);
        const delta = clamped - cur;
        const step = view * stepFrac;
        let next =
          Math.abs(delta) > step * 1.15 ? cur + Math.sign(delta || 1) * step : clamped;
        if (policy.mode === 'step') {
          if (Math.abs(delta) > step * 0.85) {
            next = cur + Math.sign(delta || 1) * step;
          }
        }
        next = Math.max(0, Math.min(range, next));
        await forceScrollTo(viewport, next, { unpin: !!policy.unpin, quietMs: 180 });
        try {
          await onProbe?.();
        } catch {
          /* ignore */
        }
        const after = readScrollOffset(viewport);
        if (Math.abs(after - lastOffset) > 4) {
          lastProgressAt = Date.now();
          lastOffset = after;
        }
        if (next <= lo + 1) lo = Math.min(lo + view * 0.2, hi);
        else if (next >= hi - 1) hi = Math.max(hi - view * 0.2, lo);
        return next;
      };

      // ---- seek (scroll) ----
      phase = 'seek';
      for (let hop = 0; hop < maxHops; hop++) {
        if (checkCancel()) {
          cleanup();
          return { live: null, status: 'cancelled', phase: 'end' };
        }
        live = locate();
        if (mountedHit(live)) {
          cleanup();
          return { live, status: 'arrived', phase: 'end' };
        }

        updateBracket();
        const range = scrollRange(viewport);
        hi = Math.min(Math.max(hi, lo + 1), range);
        if (hi - lo < 8) break;

        let probe;
        if (policy.mode === 'step') {
          const cur = readScrollOffset(viewport);
          probe =
            cur +
            Math.sign(estimate - cur || (tipOrder >= total / 2 ? 1 : -1)) * view * stepFrac;
        } else {
          probe = hop === 0 ? estimate : (lo + hi) / 2;
        }

        await scrollToward(probe);
        live = locate();
        if (mountedHit(live)) {
          cleanup();
          return { live, status: 'arrived', phase: 'end' };
        }

        const cur = readScrollOffset(viewport);
        const atOlderEdge =
          (indexTarget >= 0 && indexTarget < (getAccum()?.length || total) * 0.5 && cur <= view * 0.35) ||
          cur <= 4 ||
          cur >= scrollRange(viewport) - 4;
        const stalled = Date.now() - lastProgressAt > (policy.stallMs || 2800);
        if (!waitOlderUsed && (atOlderEdge || stalled) && hop >= 2) {
          waitOlderUsed = true;
          const waited = await waitForMount(policy.waitOlderMs || 600);
          if (waited.status === 'cancelled') {
            cleanup();
            return { live: null, status: 'cancelled', phase: 'end' };
          }
          if (waited.status === 'arrived') {
            cleanup();
            return { live: waited.live, status: 'arrived', phase: 'end' };
          }
          lastProgressAt = Date.now();
        }
      }

      live = locate();
      if (mountedHit(live)) {
        cleanup();
        return { live, status: 'arrived', phase: 'end' };
      }

      // ---- stalled fallback: bounded linear sweep ----
      phase = 'seek';
      const maxSweep = Math.max(0, Number(policy.maxSweepSteps) || 0);
      if (maxSweep > 0) {
        const range = scrollRange(viewport);
        const sweepStart = Math.max(0, Math.min(range, estimate));
        for (const dir of [1, -1]) {
          for (let stepN = 1; stepN <= maxSweep; stepN++) {
            if (checkCancel()) {
              cleanup();
              return { live: null, status: 'cancelled', phase: 'end' };
            }
            const next = Math.max(0, Math.min(range, sweepStart + dir * stepN * view * 0.75));
            await forceScrollTo(viewport, next, { unpin: !!policy.unpin, quietMs: 140 });
            try {
              await onProbe?.();
            } catch {
              /* ignore */
            }
            live = locate();
            if (mountedHit(live)) {
              cleanup();
              return { live, status: 'arrived', phase: 'end' };
            }
            if ((dir > 0 && next >= range) || (dir < 0 && next <= 0)) break;
          }
        }
      }

      live = locate();
      phase = 'end';
      cleanup();
      return {
        live: mountedHit(live) ? live : null,
        status: mountedHit(live) ? 'arrived' : 'stalled',
        phase: 'end',
      };
    } catch (err) {
      cleanup();
      throw err;
    }
  }

  /**
   * Grow-only window stitch. deps: { candidateKey, chronoCompare, pickBetterContent?, preferCatalogQuestion? }
   */
  function sortTimeline(list, reverse, chronoCompare) {
    const cmp =
      typeof chronoCompare === 'function'
        ? chronoCompare
        : (a, b) => (a.order ?? 0) - (b.order ?? 0);
    return list.slice().sort((a, b) => cmp(a, b, reverse));
  }

  function mergeMountedWindow(accum, mounted, reverse, deps = {}) {
    const candidateKey = deps.candidateKey;
    const chronoCompare = deps.chronoCompare;
    const preferCatalogQuestion =
      typeof deps.preferCatalogQuestion === 'function'
        ? deps.preferCatalogQuestion
        : (a, b) => {
            const as = String(a || '').trim();
            const bs = String(b || '').trim();
            return as.length >= bs.length ? as || bs : bs || as;
          };
    const pickBetterContent = deps.pickBetterContent;

    const win = sortTimeline(
      (mounted || [])
        .map((c) => {
          const key = candidateKey?.(c);
          if (!key || key === 'q:' || key === 't:') return null;
          return { ...c, key, scrollHint: undefined };
        })
        .filter(Boolean),
      reverse,
      chronoCompare,
    );
    if (!win.length) return accum;
    if (!accum.length) return win;

    const indexByKey = new Map(accum.map((c, i) => [c.key, i]));
    const matched = win.map((c) => (indexByKey.has(c.key) ? indexByKey.get(c.key) : -1));
    const hasAnchor = matched.some((i) => i >= 0);

    const refresh = (prev, live) => {
      const liveText = String(live.text || '').trim();
      const prevText = String(prev.text || '').trim();
      let pickedText = prevText;
      let pickedSource = prev.contentSource || live.contentSource || 'unknown';
      let pickedCompleteness = prev.contentCompleteness;
      if (live.pending && !liveText) {
        pickedText = prevText;
      } else if (pickBetterContent) {
        const picked = pickBetterContent(
          prevText,
          liveText,
          {
            contentSource: prev.contentSource || 'unknown',
            contentCompleteness: prev.pending
              ? 'streaming'
              : prev.contentCompleteness || 'unknown',
          },
          {
            contentSource: live.contentSource || 'dom',
            contentCompleteness: live.pending
              ? 'streaming'
              : live.contentCompleteness || 'unknown',
            pending: live.pending,
          },
        );
        pickedText = picked.content;
        pickedSource = picked.contentSource || pickedSource;
        pickedCompleteness = picked.contentCompleteness || pickedCompleteness;
      } else {
        pickedText = (!live.pending && liveText) || prevText;
        if (pickedText === liveText) pickedSource = live.contentSource || 'dom';
      }
      return {
        ...prev,
        node: live.node?.isConnected ? live.node : prev.node,
        questionNode:
          live.questionNode?.isConnected
            ? live.questionNode
            : prev.questionNode?.isConnected
              ? prev.questionNode
              : live.questionNode || prev.questionNode || null,
        text: pickedText,
        answerMessageId: live.answerMessageId || prev.answerMessageId,
        contentSource: pickedSource,
        contentCompleteness: pickedCompleteness,
        question: preferCatalogQuestion(live.question, prev.question),
        messageId: (() => {
          const a = String(live.messageId || '').trim();
          const b = String(prev.messageId || '').trim();
          if (a.length >= b.length && a.length >= 6) return a;
          return b || a || prev.messageId;
        })(),
        turnIndex: Number.isFinite(live.turnIndex) ? live.turnIndex : prev.turnIndex,
        outlineIndex: Number.isFinite(live.outlineIndex) ? live.outlineIndex : prev.outlineIndex,
        pending: live.pending && prev.pending ? true : live.pending && !prev.text ? true : undefined,
        userCreatedAt: live.userCreatedAt || prev.userCreatedAt || live.createdAt || prev.createdAt,
        createdAt: live.createdAt || prev.createdAt || live.userCreatedAt || prev.userCreatedAt,
        answerCreatedAt: live.answerCreatedAt || prev.answerCreatedAt,
        outlineSlot: (() => {
          const q = preferCatalogQuestion(live.question, prev.question);
          if (String(q || '').trim()) return undefined;
          return live.outlineSlot || prev.outlineSlot || undefined;
        })(),
        scrollHint: undefined,
        key: prev.key,
      };
    };

    if (!hasAnchor) {
      const first = win[0];
      const lastKnown = accum[accum.length - 1];
      const firstKnown = accum[0];
      const newer =
        (Number.isFinite(first.turnIndex) &&
          Number.isFinite(lastKnown.turnIndex) &&
          first.turnIndex > lastKnown.turnIndex) ||
        (Number.isFinite(first.outlineIndex) &&
          Number.isFinite(lastKnown.outlineIndex) &&
          first.outlineIndex > lastKnown.outlineIndex);
      const older =
        (Number.isFinite(first.turnIndex) &&
          Number.isFinite(firstKnown.turnIndex) &&
          first.turnIndex < firstKnown.turnIndex) ||
        (Number.isFinite(first.outlineIndex) &&
          Number.isFinite(firstKnown.outlineIndex) &&
          first.outlineIndex < firstKnown.outlineIndex);
      if (older && !newer) return [...win, ...accum];
      return [...accum, ...win];
    }

    const next = accum.map((c) => ({ ...c }));
    const insertBefore = new Map();
    let lastAnchor = -1;
    const beforeFirst = [];

    win.forEach((live, i) => {
      const knownIdx = matched[i];
      if (knownIdx >= 0) {
        next[knownIdx] = refresh(next[knownIdx], live);
        lastAnchor = knownIdx;
        return;
      }
      if (lastAnchor < 0) beforeFirst.push(live);
      else {
        const bag = insertBefore.get(lastAnchor) || [];
        bag.push(live);
        insertBefore.set(lastAnchor, bag);
      }
    });

    const out = [];
    if (beforeFirst.length) out.push(...beforeFirst);
    next.forEach((marker, index) => {
      out.push(marker);
      const bag = insertBefore.get(index);
      if (bag) out.push(...bag);
    });
    return out;
  }

  globalThis.LookonTimelineNav = {
    __lookonNavBuild: '20261213-dsh-hostIndex-v1',
    homingPolicyFor,
    isReverseScroller,
    scrollRange,
    readScrollOffset,
    releaseScrollPin,
    applyScrollOffset,
    waitDomQuiet,
    forceScrollTo,
    runSeek,
    sortTimeline,
    mergeMountedWindow,
    // Explicit phase names for acceptance tests / debugging.
    phases: Object.freeze(['seek', 'waitOlder', 'align', 'end']),
  };
})();
