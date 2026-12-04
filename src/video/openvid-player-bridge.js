/**
 * MAIN-world bridge for TED / Khan playback.
 *
 * TED: HLS <video> often lives in open Shadow DOM; talk cues need intro offset.
 * Khan /v/: youtube-nocookie iframe — page owns YT listening (alreadyInitialized).
 *        Reuse page YT.Player via YT.get / React fiber; poll getCurrentTime().
 * Khan /pt/ talkthrough: Scratchpad live-editor + SoundManager2 MP3 (not YT).
 *        Official scrubber path: ScratchpadUI.onSeek(ms) → liveEditor.seekTo(ms).
 *        Time unit is milliseconds; we expose seconds to the rail.
 *
 * Protocol (window.postMessage, same frame):
 *   bridge → rail: { source:'lookon-openvid-player', type:'time'|'ready', t, intro, via }
 *   rail → bridge: { source:'lookon-openvid-rail', type:'seek'|'ping', t? }
 */
(() => {
  if (globalThis.__lookonOpenvidPlayerBridge) return;
  globalThis.__lookonOpenvidPlayerBridge = 1;

  const SOURCE_OUT = 'lookon-openvid-player';
  const SOURCE_IN = 'lookon-openvid-rail';

  let introSec = 0;
  let introResolved = false;
  let boundVideo = null;
  let cachedYtPlayer = null;
  let lastEmitted = -1;
  let lastEmitAt = 0;

  function isTalkthroughPage() {
    try {
      return /\/pt\//i.test(location.pathname || '');
    } catch {
      return false;
    }
  }

  /** Khan programming talkthrough — ScratchpadUI.liveEditor.record (ms timeline). */
  function findTalkthrough() {
    try {
      const ui = globalThis.ScratchpadUI;
      const le = ui && ui.liveEditor;
      const rec = le && le.record;
      if (!rec || typeof rec.currentTime !== 'function') return null;
      return { ui, le, rec, player: le.player || null };
    } catch {
      return null;
    }
  }

  function talkthroughSeconds(tt) {
    try {
      const ms = Number(tt.rec.currentTime()) || 0;
      return Math.max(0, ms / 1000);
    } catch {
      return -1;
    }
  }

  function talkthroughPaused(tt) {
    try {
      if (typeof tt.rec.playing === 'boolean') return !tt.rec.playing;
      const st = tt.player && tt.player.playState;
      // SM2: playState 1 = playing
      if (st != null) return st !== 1;
      return false;
    } catch {
      return false;
    }
  }

  /** Only kick playback if stopped — never stack play/resume (causes echo). */
  function ensureTalkthroughPlaying(tt) {
    if (!talkthroughPaused(tt)) return;
    try {
      const big = document.querySelector('.scratchpad-editor-bigplay-button');
      if (big && getComputedStyle(big).display !== 'none') {
        big.click();
        return;
      }
    } catch {
      /* ignore */
    }
    try {
      // liveEditor.seekTo already keeps SM2 on one sound; only resume if paused.
      if (tt.player && typeof tt.player.resume === 'function' && tt.player.paused) {
        tt.player.resume();
        return;
      }
      tt.rec.play?.();
    } catch {
      /* ignore */
    }
  }

  function emitTalkthroughTime(tt, force) {
    const t = talkthroughSeconds(tt);
    if (t < 0) return;
    const now = Date.now();
    if (!force && Math.abs(t - lastEmitted) < 0.12 && now - lastEmitAt < 250) return;
    lastEmitted = t;
    lastEmitAt = now;
    emit('time', {
      t,
      raw: t,
      paused: talkthroughPaused(tt),
      via: 'talkthrough',
    });
  }

  let lastTalkthroughSeekAt = 0;
  let lastTalkthroughSeekMs = -1;

  function seekTalkthrough(talkSec) {
    const tt = findTalkthrough();
    if (!tt) return { ok: false, error: 'no_talkthrough' };
    const ms = Math.max(0, Math.round((Number(talkSec) || 0) * 1000));
    const now = Date.now();
    // Dedup bridge + SW dual-seek (same cue click used to fire twice → echo).
    if (ms === lastTalkthroughSeekMs && now - lastTalkthroughSeekAt < 600) {
      emitTalkthroughTime(tt, true);
      return { ok: true, via: 'talkthrough', t: talkSec, ms, deduped: true };
    }
    lastTalkthroughSeekMs = ms;
    lastTalkthroughSeekAt = now;
    try {
      // Single official path: Record + one SoundManager setPosition (no extra play()).
      if (tt.ui && typeof tt.ui.onSeek === 'function') {
        tt.ui.onSeek(ms);
      } else if (typeof tt.le.seekTo === 'function') {
        tt.le.seekTo(ms);
      } else {
        tt.rec.seekTo(ms);
        try {
          tt.player?.setPosition?.(ms);
        } catch {
          /* ignore */
        }
      }
      // Resume only when paused — play() while playing stacks a second buffer.
      ensureTalkthroughPlaying(tt);
      emitTalkthroughTime(tt, true);
      return { ok: true, via: 'talkthrough', t: talkSec, ms };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  function emit(type, extra) {
    try {
      window.postMessage(
        { source: SOURCE_OUT, type, intro: introSec, ...(extra || {}) },
        location.origin,
      );
    } catch {
      try {
        window.postMessage({ source: SOURCE_OUT, type, intro: introSec, ...(extra || {}) }, '*');
      } catch {
        /* ignore */
      }
    }
  }

  function hostIsTed() {
    try {
      return location.hostname.replace(/^www\./i, '').toLowerCase() === 'ted.com';
    } catch {
      return false;
    }
  }

  function hostIsKhan() {
    try {
      return location.hostname.replace(/^www\./i, '').toLowerCase() === 'khanacademy.org';
    } catch {
      return false;
    }
  }

  function collectDeep(root, selector, out) {
    if (!root) return out;
    try {
      root.querySelectorAll?.(selector)?.forEach((el) => out.push(el));
    } catch {
      /* ignore */
    }
    let nodes;
    try {
      nodes = root.querySelectorAll?.('*') || [];
    } catch {
      return out;
    }
    for (const el of nodes) {
      try {
        if (el.shadowRoot) collectDeep(el.shadowRoot, selector, out);
      } catch {
        /* closed */
      }
    }
    return out;
  }

  function collectVideos(root, out) {
    return collectDeep(root, 'video', out);
  }

  function scoreVideo(v) {
    if (!v) return -1;
    try {
      const r = v.getBoundingClientRect?.() || { width: 0, height: 0 };
      const area = Math.max(0, r.width) * Math.max(0, r.height);
      const dur = Number(v.duration) || 0;
      const t = Number(v.currentTime) || 0;
      const playing = !v.paused && !v.ended ? 5e7 : 0;
      return playing + (t > 0.2 ? 1e6 : 0) + area + (dur > 1 ? dur * 10 : 0);
    } catch {
      return 0;
    }
  }

  function bestVideo() {
    const list = collectVideos(document, []);
    const uniq = [...new Set(list)];
    uniq.sort((a, b) => scoreVideo(b) - scoreVideo(a));
    return uniq[0] || null;
  }

  const YT_IFRAME_SEL =
    'iframe.ka-player-iframe, iframe[src*="youtube.com"], iframe[src*="youtube-nocookie.com"], iframe[src*="youtu.be"], iframe[data-src*="youtube.com"], iframe[data-src*="youtube-nocookie.com"], iframe[data-src*="youtu.be"]';

  function ytFrames() {
    const list = [...new Set(collectDeep(document, YT_IFRAME_SEL, []))];
    // Prefer Khan's player iframe first.
    list.sort((a, b) => {
      const ak = /ka-player-iframe/i.test(a.className) ? 1 : 0;
      const bk = /ka-player-iframe/i.test(b.className) ? 1 : 0;
      return bk - ak;
    });
    return list;
  }

  function isUsableYtPlayer(p) {
    return !!(p && typeof p.getCurrentTime === 'function' && typeof p.seekTo === 'function');
  }

  function reactFiberKey(node) {
    return Object.keys(node || {}).find(
      (k) => k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance'),
    );
  }

  /** Walk React fiber from Khan's iframe — page already holds a live YT.Player. */
  function findYtPlayerFromFiber(iframe) {
    if (!iframe) return null;
    let el = iframe;
    for (let up = 0; up < 16 && el; up += 1) {
      const key = reactFiberKey(el);
      let fiber = key ? el[key] : null;
      for (let d = 0; d < 60 && fiber; d += 1) {
        let hook = fiber.memoizedState;
        let hi = 0;
        while (hook && hi < 24) {
          const mem = hook.memoizedState;
          if (mem && isUsableYtPlayer(mem.player)) return mem.player;
          if (isUsableYtPlayer(mem)) return mem;
          hook = hook.next;
          hi += 1;
        }
        const props = fiber.memoizedProps || fiber.pendingProps;
        if (props) {
          if (isUsableYtPlayer(props.player)) return props.player;
          if (isUsableYtPlayer(props.ytPlayer)) return props.ytPlayer;
        }
        fiber = fiber.return;
      }
      el = el.parentElement;
    }
    return null;
  }

  function findYtPlayer() {
    if (isUsableYtPlayer(cachedYtPlayer)) return cachedYtPlayer;
    const frames = ytFrames();
    for (const iframe of frames) {
      if (iframe.id && globalThis.YT && typeof YT.get === 'function') {
        try {
          const p = YT.get(iframe.id);
          if (isUsableYtPlayer(p)) {
            cachedYtPlayer = p;
            return p;
          }
        } catch {
          /* ignore */
        }
      }
      const fromFiber = findYtPlayerFromFiber(iframe);
      if (fromFiber) {
        cachedYtPlayer = fromFiber;
        return fromFiber;
      }
    }
    return null;
  }

  function ytPaused(player) {
    try {
      const st = Number(player.getPlayerState?.());
      // 1 = PLAYING, 3 = BUFFERING — treat as not paused for follow.
      if (st === 1 || st === 3) return false;
      return true;
    } catch {
      return true;
    }
  }

  function emitYtTime(player, force) {
    if (!isUsableYtPlayer(player)) return;
    let t = 0;
    try {
      t = Math.max(0, Number(player.getCurrentTime()) || 0);
    } catch {
      return;
    }
    const now = Date.now();
    if (!force && Math.abs(t - lastEmitted) < 0.12 && now - lastEmitAt < 250) return;
    lastEmitted = t;
    lastEmitAt = now;
    emit('time', {
      t,
      raw: t,
      paused: ytPaused(player),
      via: 'yt_player',
    });
  }

  function seekYtPlayer(talkSec) {
    const player = findYtPlayer();
    if (!player) return { ok: false, error: 'no_yt_player' };
    try {
      player.seekTo(Math.max(0, Number(talkSec) || 0), true);
      try {
        player.playVideo?.();
      } catch {
        /* ignore */
      }
      emitYtTime(player, true);
      return { ok: true, via: 'yt_player', t: talkSec };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  function postYt(iframe, func, args) {
    try {
      iframe.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*',
      );
      return true;
    } catch {
      return false;
    }
  }

  /** Last-resort raw postMessage (often fails on Khan: alreadyInitialized). */
  function seekYtPostMessage(talkSec) {
    const frames = ytFrames();
    let n = 0;
    for (const iframe of frames) {
      postYt(iframe, 'seekTo', [talkSec, true]);
      postYt(iframe, 'playVideo', []);
      n += 1;
    }
    return n > 0 ? { ok: true, via: 'yt_iframe', posted: n, t: talkSec } : { ok: false, error: 'no_yt' };
  }

  async function resolveTedIntro() {
    if (introResolved || !hostIsTed()) {
      introResolved = true;
      return;
    }
    introResolved = true;
    try {
      let hls = '';
      const next = document.getElementById('__NEXT_DATA__');
      if (next?.textContent) {
        const data = JSON.parse(next.textContent);
        const page = data?.props?.pageProps || {};
        hls =
          page?.videoData?.hlsUrl ||
          page?.videoData?.videoPlayerData?.resources?.hls?.stream ||
          '';
      }
      if (!hls) {
        const html = document.documentElement?.innerHTML || '';
        const m = html.match(/https:\/\/hls\.ted\.com\/[^"'\s]+intro_master_id=\d+/i);
        if (m) hls = m[0].replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
      }
      if (!hls || !/intro_master_id=/i.test(hls)) return;
      const metaUrl = hls.replace(/manifest\.m3u8/i, 'metadata.json').split('#')[0];
      const res = await fetch(metaUrl, { credentials: 'omit' });
      if (!res.ok) return;
      const data = await res.json();
      const domains = Array.isArray(data?.domains) ? data.domains : [];
      const intro = domains.find((d) => d && d.primaryDomain === false);
      const n = Number(intro?.duration);
      if (Number.isFinite(n) && n > 0 && n < 120) introSec = n;
    } catch {
      /* ignore */
    }
  }

  function talkTimeFromVideo(v) {
    const raw = Math.max(0, Number(v?.currentTime) || 0);
    return Math.max(0, raw - introSec);
  }

  function videoTimeFromTalk(talkSec) {
    return Math.max(0, Number(talkSec) || 0) + introSec;
  }

  function emitTime(v, force) {
    if (!v) return;
    const t = talkTimeFromVideo(v);
    const now = Date.now();
    if (!force && Math.abs(t - lastEmitted) < 0.12 && now - lastEmitAt < 250) return;
    lastEmitted = t;
    lastEmitAt = now;
    emit('time', {
      t,
      raw: Math.max(0, Number(v.currentTime) || 0),
      paused: !!v.paused,
      via: 'video',
    });
  }

  function bindVideo(v) {
    if (!v || boundVideo === v) return;
    boundVideo = v;
    const bump = () => emitTime(v, false);
    v.addEventListener('timeupdate', bump);
    v.addEventListener('seeked', () => emitTime(v, true));
    v.addEventListener('play', () => emitTime(v, true));
    v.addEventListener('pause', () => emitTime(v, true));
    emitTime(v, true);
  }

  function seekToTalkTime(talkSec) {
    // Khan /pt/ talkthrough first (Scratchpad Record, not YT).
    if (isTalkthroughPage() || findTalkthrough()) {
      const tt = seekTalkthrough(talkSec);
      if (tt.ok) return tt;
      if (isTalkthroughPage()) return tt;
    }

    // Khan /v/ (and TED-with-YT): page YT.Player.
    if (hostIsKhan() || (!bestVideo() && ytFrames().length)) {
      const yt = seekYtPlayer(talkSec);
      if (yt.ok) return yt;
      const posted = seekYtPostMessage(talkSec);
      if (posted.ok) return posted;
      if (hostIsKhan()) return yt;
    }

    const v = bestVideo() || boundVideo;
    if (!v) {
      const yt = seekYtPlayer(talkSec);
      if (yt.ok) return yt;
      return seekYtPostMessage(talkSec);
    }
    bindVideo(v);
    const target = videoTimeFromTalk(talkSec);
    try {
      v.currentTime = target;
      v.play?.().catch?.(() => {});
      emitTime(v, true);
      return { ok: true, via: 'video', raw: target, t: talkSec };
    } catch (e) {
      const yt = seekYtPlayer(talkSec);
      if (yt.ok) return yt;
      const posted = seekYtPostMessage(talkSec);
      if (posted.ok) return posted;
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  function readTime() {
    const tt = findTalkthrough();
    if (tt) {
      const t = talkthroughSeconds(tt);
      if (t >= 0) {
        return {
          ok: true,
          t,
          raw: t,
          paused: talkthroughPaused(tt),
          intro: introSec,
          via: 'talkthrough',
        };
      }
    }
    const player = findYtPlayer();
    if (player) {
      try {
        const t = Math.max(0, Number(player.getCurrentTime()) || 0);
        return {
          ok: true,
          t,
          raw: t,
          paused: ytPaused(player),
          intro: introSec,
          via: 'yt_player',
        };
      } catch {
        /* fall through */
      }
    }
    const v = bestVideo() || boundVideo;
    if (!v) return { ok: false, t: -1, intro: introSec };
    return {
      ok: true,
      t: talkTimeFromVideo(v),
      raw: Math.max(0, Number(v.currentTime) || 0),
      paused: !!v.paused,
      intro: introSec,
      via: 'video',
    };
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window) return;
    const data = ev.data;
    if (!data || data.source !== SOURCE_IN) return;
    if (data.type === 'ping') {
      const cur = readTime();
      emit('ready', { t: cur.ok ? cur.t : -1, via: cur.via, paused: cur.paused });
      return;
    }
    if (data.type === 'seek') {
      const out = seekToTalkTime(data.t);
      emit('seek_result', out);
    }
  });

  globalThis.__lookonOpenvidPlayer = {
    seek(talkSec) {
      return seekToTalkTime(talkSec);
    },
    time() {
      return readTime();
    },
    intro() {
      return introSec;
    },
  };

  resolveTedIntro().finally(() => {
    const cur = readTime();
    emit('ready', { t: cur.ok ? cur.t : -1, via: cur.via });
  });

  setInterval(() => {
    // Khan /pt/ talkthrough — Record.currentTime() is ms.
    const tt = findTalkthrough();
    if (tt) {
      emitTalkthroughTime(tt, false);
      return;
    }
    // Khan /v/ — live YT.Player.
    const player = findYtPlayer();
    if (player) {
      emitYtTime(player, false);
      return;
    }
    const v = bestVideo();
    if (v) {
      bindVideo(v);
      emitTime(v, false);
    }
  }, 250);
})();
