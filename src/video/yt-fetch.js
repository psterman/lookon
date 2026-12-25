/**
 * YouTube caption fetch + transcript cache (service worker).
 *
 * CRITICAL: Do NOT fetch youtubei / timedtext from the extension SW.
 * Chrome sends Origin: chrome-extension://… and YouTube returns Google's
 * "automated queries" interstitial (empty / HTML). All caption network I/O
 * must run in the watch tab MAIN world (Origin: https://www.youtube.com).
 *
 * 2026: plain captionTracks[].baseUrl timedtext often returns empty/HTML
 * without a player-minted PO token. Prefer InnerTube get_panel
 * (PAmodern_transcript_view) from the watch tab, then fall back to timedtext.
 */

import {
  YT_HOST_ORIGINS,
  categoryFolderTitle,
  isYouTubeVideoUrl,
  parseYouTubeVideoUrl,
  buildYtPackageMarkdown,
} from './yt-core.js';
import { pickCaptionTrack } from './yt-subtitle.js';

const TRANSCRIPT_CACHE_TTL_MS = 24 * 3600 * 1000;
/** v2: EN primary + contentZh bilingual; ignore pre-v2 zh-only caches. */
const TRANSCRIPT_PREFIX = 'lookon_yt_tx_v2:';

export async function hasYtHostAccess() {
  try {
    return !!(await chrome.permissions.contains({ origins: YT_HOST_ORIGINS }));
  } catch {
    return false;
  }
}

export async function ensureYtHosts({ alreadyGranted = false } = {}) {
  if (alreadyGranted || (await hasYtHostAccess())) return { ok: true, granted: true };
  try {
    const granted = !!(await chrome.permissions.request({ origins: YT_HOST_ORIGINS }));
    return { ok: granted, granted, code: granted ? undefined : 'yt_permission_denied' };
  } catch (e) {
    return {
      ok: false,
      granted: false,
      code: 'yt_permission_denied',
      error: String((e && e.message) || e || 'permission_denied'),
    };
  }
}

function transcriptKey(videoId, lan = '') {
  return `${TRANSCRIPT_PREFIX}${videoId}:${String(lan || '')}`;
}

function slimTrack(track) {
  if (!track) return null;
  return {
    languageCode: String(track.languageCode || ''),
    kind: String(track.kind || ''),
    baseUrl: String(track.baseUrl || ''),
    name: track.name?.simpleText ? { simpleText: String(track.name.simpleText) } : undefined,
  };
}

/**
 * Load captions inside the YouTube tab (MAIN world).
 * Uses ANDROID Innertube from the page origin, then falls back to player tracks.
 */
async function loadCaptionsViaTab(tabId, videoId) {
  if (tabId == null) return null;
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      args: [String(videoId || '')],
      func: async (vid) => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

        const clean = (raw) =>
          String(raw || '')
            .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
            .replace(/\n+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const parseJson3 = (json) => {
          const events = json && Array.isArray(json.events) ? json.events : [];
          const out = [];
          for (const ev of events) {
            if (!ev || !Array.isArray(ev.segs) || !ev.segs.length) continue;
            const startMs = Number(ev.tStartMs);
            if (!Number.isFinite(startMs)) continue;
            const durMs = Number(ev.dDurationMs);
            const text = clean(ev.segs.map((s) => String((s && s.utf8) || '')).join(''));
            if (!text) continue;
            const from = startMs / 1000;
            const to =
              Number.isFinite(durMs) && durMs > 0 ? from + durMs / 1000 : from + 0.01;
            const prev = out[out.length - 1];
            if (prev && prev.from === from && prev.content === text) continue;
            if (prev && prev.from === from && text.startsWith(prev.content)) {
              prev.content = text;
              prev.to = to;
              continue;
            }
            if (prev && prev.from === from && prev.content.startsWith(text)) continue;
            out.push({ from, to, content: text });
          }
          out.sort((a, b) => a.from - b.from || a.to - b.to);
          return out;
        };

        const forceJson3 = (url) => {
          try {
            const u = new URL(String(url || '').startsWith('//') ? `https:${url}` : String(url || ''));
            u.searchParams.set('fmt', 'json3');
            return u.toString();
          } catch {
            return String(url || '');
          }
        };

        const videoFrom = (player) => {
          const details = (player && player.videoDetails) || {};
          return {
            videoId: String(details.videoId || vid || ''),
            title: String(details.title || document.title || '').trim(),
            author: String(details.author || '').trim(),
            desc: String(details.shortDescription || '').trim().slice(0, 4000),
            categoryName:
              String(details.category || details.author || '').trim() || '未分类',
            lengthSeconds: Number(details.lengthSeconds) || 0,
          };
        };

        const parseClock = (raw) => {
          if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, raw);
          const s = String(raw || '').trim();
          if (!s) return null;
          if (/^\d+(\.\d+)?$/.test(s)) return Math.max(0, Number(s));
          const m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.(\d+))?$/);
          if (!m) return null;
          return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
        };

        const normalizeChapters = (list) => {
          const out = [];
          const seen = new Set();
          for (const c of list || []) {
            if (!c || typeof c !== 'object') continue;
            const title = String(c.title || c.name || c.content || '')
              .trim()
              .replace(/\s+/g, ' ')
              .slice(0, 120);
            let time = parseClock(c.time ?? c.from ?? c.start ?? c.startTime);
            if (time == null && Number.isFinite(Number(c.timeRangeStartMillis))) {
              time = Number(c.timeRangeStartMillis) / 1000;
            }
            if (time == null || !Number.isFinite(time) || time < 0) continue;
            const key = Math.round(time * 2) / 2;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ title: title || `§${out.length + 1}`, time });
          }
          out.sort((a, b) => a.time - b.time);
          return out;
        };

        const chaptersFromDesc = (desc) => {
          const text = String(desc || '');
          if (!text) return [];
          const re = /(?:^|\n)\s*((?:\d{1,2}:)?\d{1,2}:\d{2})\s+([^\n]+)/g;
          const bag = [];
          let m;
          while ((m = re.exec(text))) {
            const time = parseClock(m[1]);
            const title = String(m[2] || '').trim().replace(/\s+/g, ' ').slice(0, 120);
            if (time == null || !title) continue;
            bag.push({ title, time });
          }
          return normalizeChapters(bag);
        };

        const chaptersOf = (player) => {
          if (!player || typeof player !== 'object') return [];
          const bag = [];
          const titleOf = (node) => {
            if (!node || typeof node !== 'object') return '';
            if (typeof node.simpleText === 'string') return node.simpleText;
            if (Array.isArray(node.runs)) {
              return node.runs.map((r) => String((r && r.text) || '')).join('');
            }
            return '';
          };
          const push = (title, sec) => {
            const t = Number(sec);
            if (!Number.isFinite(t) || t < 0) return;
            bag.push({ title: String(title || '').trim(), time: t });
          };
          const ingest = (raw) => {
            const r =
              (raw && (raw.chapterRenderer || raw.macroMarkersListItemRenderer || raw.markerRenderer)) ||
              raw;
            if (!r || typeof r !== 'object') return;
            const title = titleOf(r.title);
            if (Number.isFinite(Number(r.timeRangeStartMillis))) {
              push(title, Number(r.timeRangeStartMillis) / 1000);
              return;
            }
            if (Number.isFinite(Number(r.startTimeMillis))) {
              push(title, Number(r.startTimeMillis) / 1000);
              return;
            }
            const sec = r.onTap && r.onTap.watchEndpoint && r.onTap.watchEndpoint.startTimeSeconds;
            if (Number.isFinite(Number(sec))) push(title, Number(sec));
          };
          try {
            const bar =
              player.playerOverlays &&
              player.playerOverlays.playerOverlayRenderer &&
              player.playerOverlays.playerOverlayRenderer.decoratedPlayerBarRenderer &&
              player.playerOverlays.playerOverlayRenderer.decoratedPlayerBarRenderer
                .decoratedPlayerBarRenderer &&
              player.playerOverlays.playerOverlayRenderer.decoratedPlayerBarRenderer
                .decoratedPlayerBarRenderer.playerBar &&
              player.playerOverlays.playerOverlayRenderer.decoratedPlayerBarRenderer
                .decoratedPlayerBarRenderer.playerBar.multiMarkersPlayerBarRenderer;
            const markersMap = bar && bar.markersMap;
            if (Array.isArray(markersMap)) {
              for (const entry of markersMap) {
                const value = (entry && entry.value) || entry;
                if (Array.isArray(value && value.chapters)) value.chapters.forEach(ingest);
                if (Array.isArray(value && value.markers)) value.markers.forEach(ingest);
              }
            }
          } catch {
            /* ignore */
          }
          try {
            const panels = Array.isArray(player.engagementPanels) ? player.engagementPanels : [];
            for (const p of panels) {
              const contents =
                p &&
                p.engagementPanelSectionListRenderer &&
                p.engagementPanelSectionListRenderer.content &&
                p.engagementPanelSectionListRenderer.content.macroMarkersListRenderer &&
                p.engagementPanelSectionListRenderer.content.macroMarkersListRenderer.contents;
              if (Array.isArray(contents)) contents.forEach(ingest);
            }
          } catch {
            /* ignore */
          }
          const fromMarkers = normalizeChapters(bag);
          if (fromMarkers.length >= 2) return fromMarkers;
          return chaptersFromDesc(
            player.videoDetails && player.videoDetails.shortDescription,
          );
        };

        const tracksOf = (player) =>
          (player &&
            player.captions &&
            player.captions.playerCaptionsTracklistRenderer &&
            player.captions.playerCaptionsTracklistRenderer.captionTracks) ||
          [];

        const rankTracks = (tracks) => {
          const list = (tracks || []).filter((t) => t && t.baseUrl);
          const codeOf = (t) => String(t.languageCode || '').toLowerCase();
          const isAsr = (t) => String(t.kind || '').toLowerCase() === 'asr';
          const ranked = [];
          // English first — bilingual needs EN as content, ZH as contentZh.
          for (const t of list) {
            if (codeOf(t).startsWith('en') && !isAsr(t)) ranked.push(t);
          }
          for (const t of list) {
            if (codeOf(t).startsWith('en') && isAsr(t)) ranked.push(t);
          }
          const zh = ['zh-hans', 'zh-cn', 'zh', 'zh-hant', 'zh-tw', 'zh-hk'];
          for (const code of zh) {
            const hit = list.find((t) => codeOf(t) === code && !isAsr(t));
            if (hit) ranked.push(hit);
          }
          for (const code of zh) {
            const hit = list.find((t) => codeOf(t) === code && isAsr(t));
            if (hit) ranked.push(hit);
          }
          for (const t of list) ranked.push(t);
          const seen = new Set();
          const out = [];
          for (const t of ranked) {
            const key = `${codeOf(t)}|${t.kind || ''}|${t.baseUrl}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(t);
          }
          return out;
        };

        const slim = (t) =>
          t
            ? {
                languageCode: String(t.languageCode || ''),
                kind: String(t.kind || ''),
                baseUrl: String(t.baseUrl || ''),
                name:
                  t.name && t.name.simpleText
                    ? { simpleText: String(t.name.simpleText) }
                    : undefined,
              }
            : null;

        const isZhCode = (code) => {
          const c = String(code || '').toLowerCase();
          return c === 'zh' || c.startsWith('zh-') || c.includes('chinese');
        };
        const mergeZhByTime = (enList, zhList, windowSec = 1.75) => {
          const en = Array.isArray(enList) ? enList : [];
          const zh = Array.isArray(zhList) ? zhList : [];
          if (!en.length) return zh.map((s) => ({ ...s }));
          if (!zh.length) return en.map((s) => ({ ...s }));
          let j = 0;
          return en.map((s) => {
            const t = Number(s.from) || 0;
            while (
              j + 1 < zh.length &&
              Math.abs((Number(zh[j + 1].from) || 0) - t) <=
                Math.abs((Number(zh[j].from) || 0) - t)
            ) {
              j += 1;
            }
            let best = j;
            let bestDist = Math.abs((Number(zh[j]?.from) || 0) - t);
            for (let k = Math.max(0, j - 4); k < Math.min(zh.length, j + 5); k += 1) {
              const d = Math.abs((Number(zh[k].from) || 0) - t);
              if (d < bestDist) {
                bestDist = d;
                best = k;
              }
            }
            const text = bestDist <= windowSec ? String(zh[best]?.content || '').trim() : '';
            return text && text !== s.content ? { ...s, contentZh: text } : { ...s };
          });
        };

        const withTlang = (baseUrl, tlang) => {
          try {
            const raw = String(baseUrl || '');
            const u = new URL(raw.startsWith('//') ? `https:${raw}` : raw);
            u.searchParams.set('fmt', 'json3');
            if (tlang) u.searchParams.set('tlang', String(tlang));
            else u.searchParams.delete('tlang');
            return u.toString();
          } catch {
            const base = forceJson3(baseUrl);
            return tlang ? `${base}&tlang=${encodeURIComponent(tlang)}` : base;
          }
        };

        const loadUrlSegs = async (url) => {
          const res = await fetch(url, { credentials: 'include' });
          if (!res.ok) throw new Error(`http_${res.status}`);
          const text = await res.text();
          // Empty body → usually missing PO token; HTML → bot / interstitial page.
          if (!text) throw new Error('empty_body');
          if (text.trimStart().startsWith('<')) throw new Error('empty_or_html');
          const json = JSON.parse(text);
          const segments = parseJson3(json);
          if (!segments.length) throw new Error('empty_segments');
          return segments.slice(0, 2500);
        };

        const loadTrackSegs = async (track, tlang = '') =>
          loadUrlSegs(tlang ? withTlang(track.baseUrl, tlang) : forceJson3(track.baseUrl));

        const attachZh = async (enSegs, enTrack, ordered) => {
          const zhTrack = ordered.find(
            (t) => isZhCode(t.languageCode) && t.baseUrl !== enTrack.baseUrl,
          );
          if (zhTrack) {
            try {
              const zhSegs = await loadTrackSegs(zhTrack);
              if (zhSegs.length) return mergeZhByTime(enSegs, zhSegs);
            } catch {
              /* fall through to tlang */
            }
          }
          // No Chinese track — use YouTube timedtext auto-translate.
          for (const tlang of ['zh-Hans', 'zh-CN', 'zh']) {
            try {
              const zhSegs = await loadTrackSegs(enTrack, tlang);
              if (zhSegs.length) return mergeZhByTime(enSegs, zhSegs);
            } catch {
              /* try next */
            }
          }
          return enSegs;
        };

        const fetchSegments = async (tracks) => {
          const ordered = rankTracks(tracks);
          let lastErr = 'no_track';
          let primary = null;
          let primaryTrack = null;
          for (const track of ordered.slice(0, 8)) {
            try {
              const segments = await loadTrackSegs(track);
              primary = segments;
              primaryTrack = track;
              break;
            } catch (e) {
              lastErr = String((e && e.message) || e || 'fetch_failed');
            }
          }
          if (!primary || !primaryTrack) {
            return { ok: false, error: lastErr, tracks: ordered.slice(0, 20).map(slim) };
          }

          let segments = primary;
          let usedTrack = primaryTrack;
          const code = String(primaryTrack.languageCode || '').toLowerCase();

          if (code.startsWith('en')) {
            segments = await attachZh(segments, primaryTrack, ordered);
          } else if (isZhCode(code)) {
            // ZH loaded first (or only ranked hit) — promote EN when available.
            const enTrack = ordered.find((t) =>
              String(t.languageCode || '')
                .toLowerCase()
                .startsWith('en'),
            );
            if (enTrack && enTrack.baseUrl !== primaryTrack.baseUrl) {
              try {
                const enSegs = await loadTrackSegs(enTrack);
                if (enSegs.length) {
                  segments = mergeZhByTime(enSegs, primary);
                  usedTrack = enTrack;
                }
              } catch {
                /* keep ZH-only */
              }
            }
          }

          return {
            ok: true,
            track: slim(usedTrack),
            lan: String(usedTrack.languageCode || ''),
            segments,
            tracks: ordered.slice(0, 20).map(slim),
          };
        };

        /** ANDROID Innertube from page origin — SW Origin:chrome-extension is blocked. */
        const fetchAndroidPlayer = async () => {
          const res = await fetch(
            'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                context: {
                  client: {
                    clientName: 'ANDROID',
                    clientVersion: '20.10.38',
                    androidSdkVersion: 30,
                    hl: 'zh-CN',
                    gl: 'US',
                  },
                },
                videoId: vid,
              }),
            },
          );
          if (!res.ok) throw new Error(`yt_http_${res.status}`);
          const text = await res.text();
          if (!text || text.trimStart().startsWith('<')) throw new Error('yt_blocked_html');
          return JSON.parse(text);
        };

        const readDomPlayer = () => {
          try {
            const el = document.querySelector('#movie_player, .html5-video-player');
            if (el && typeof el.getPlayerResponse === 'function') {
              const pr = el.getPlayerResponse();
              if (pr && typeof pr === 'object') return pr;
            }
          } catch {
            /* ignore */
          }
          if (window.ytInitialPlayerResponse && typeof window.ytInitialPlayerResponse === 'object') {
            return window.ytInitialPlayerResponse;
          }
          return null;
        };

        /**
         * Native "Show transcript" panel API — does not need timedtext PO tokens.
         * params = protobuf field 149 { 1: videoId, 3: kind } (kind 1 or 2).
         */
        const fetchPanelSegments = async () => {
          const ytcfg = window.ytcfg;
          const context =
            (ytcfg && typeof ytcfg.get === 'function' && ytcfg.get('INNERTUBE_CONTEXT')) ||
            {
              client: {
                clientName: 'WEB',
                clientVersion: '2.20261201.00.00',
                hl: 'zh-CN',
                gl: 'US',
              },
            };

          const buildParams = (kind) => {
            const id = String(vid || '');
            if (!/^[\w-]{11}$/.test(id)) return '';
            // tag 149 len-delim (0xAA 0x09), len 15, field1 string(11), field3 varint
            const bytes = [0xaa, 0x09, 15, 0x0a, 11];
            for (let i = 0; i < 11; i += 1) bytes.push(id.charCodeAt(i));
            bytes.push(0x18, kind & 0xff);
            let bin = '';
            for (const b of bytes) bin += String.fromCharCode(b);
            return btoa(bin);
          };

          const walk = function* (o, depth = 0) {
            if (!o || typeof o !== 'object' || depth > 24) return;
            yield o;
            if (Array.isArray(o)) {
              for (const v of o) yield* walk(v, depth + 1);
            } else {
              for (const v of Object.values(o)) yield* walk(v, depth + 1);
            }
          };

          const parsePanel = (data) => {
            const out = [];
            const seen = new Set();
            for (const node of walk(data)) {
              if (!node || typeof node !== 'object') continue;
              const seg = node.transcriptSegmentRenderer || node.transcriptCueRenderer;
              if (seg) {
                const snippet = seg.snippet || seg.cue;
                let text = '';
                if (snippet && typeof snippet.simpleText === 'string') text = snippet.simpleText;
                else if (snippet && Array.isArray(snippet.runs)) {
                  text = snippet.runs.map((r) => String((r && r.text) || '')).join('');
                }
                text = clean(text);
                const ms = Number(seg.startMs ?? seg.startOffsetMs);
                if (!text || !Number.isFinite(ms)) continue;
                const from = ms / 1000;
                const key = `${from}|${text}`;
                if (seen.has(key)) continue;
                seen.add(key);
                out.push({ from, to: from + 0.01, content: text });
                continue;
              }
              const modern = node.transcriptSegmentViewModel;
              if (!modern) continue;
              const text = clean(
                modern.simpleText ||
                  (Array.isArray(modern.runs)
                    ? modern.runs.map((r) => String((r && r.text) || '')).join('')
                    : ''),
              );
              let from = null;
              if (Number.isFinite(Number(modern.startMs))) from = Number(modern.startMs) / 1000;
              else if (Number.isFinite(Number(modern.startTimeMs))) {
                from = Number(modern.startTimeMs) / 1000;
              } else if (typeof modern.timestamp === 'string') {
                from = parseClock(modern.timestamp);
              } else if (modern.startTimeText) {
                from = parseClock(
                  typeof modern.startTimeText === 'string'
                    ? modern.startTimeText
                    : modern.startTimeText.simpleText ||
                        (Array.isArray(modern.startTimeText.runs)
                          ? modern.startTimeText.runs.map((r) => r.text || '').join('')
                          : ''),
                );
              }
              if (!text || from == null || !Number.isFinite(from)) continue;
              const key = `${from}|${text}`;
              if (seen.has(key)) continue;
              seen.add(key);
              out.push({ from, to: from + 0.01, content: text });
            }
            out.sort((a, b) => a.from - b.from || a.to - b.to);
            for (let i = 0; i < out.length; i += 1) {
              const next = out[i + 1];
              out[i].to = next
                ? Math.max(out[i].from + 0.01, next.from)
                : out[i].from + 2;
            }
            return out.slice(0, 2500);
          };

          let lastErr = 'get_panel_failed';
          for (const kind of [1, 2]) {
            try {
              const params = buildParams(kind);
              if (!params) {
                lastErr = 'bad_video_id';
                break;
              }
              const res = await fetch(
                'https://www.youtube.com/youtubei/v1/get_panel?prettyPrint=false',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'include',
                  body: JSON.stringify({
                    context,
                    panelId: 'PAmodern_transcript_view',
                    params,
                  }),
                },
              );
              if (!res.ok) {
                lastErr = `get_panel_http_${res.status}`;
                continue;
              }
              const text = await res.text();
              if (!text) {
                lastErr = 'get_panel_empty_body';
                continue;
              }
              if (text.trimStart().startsWith('<')) {
                lastErr = 'get_panel_html';
                continue;
              }
              const json = JSON.parse(text);
              const segments = parsePanel(json);
              if (segments.length) {
                return {
                  ok: true,
                  segments,
                  track: { languageCode: '', kind: 'panel', baseUrl: '' },
                  lan: '',
                  tracks: [],
                };
              }
              lastErr = 'get_panel_empty';
            } catch (e) {
              lastErr = String((e && e.message) || e || 'get_panel_failed');
            }
          }
          return { ok: false, error: lastErr };
        };

        let video = {
          videoId: vid,
          title: String(document.title || '').trim(),
          author: '',
          categoryName: '未分类',
          lengthSeconds: 0,
          desc: '',
        };
        /** @type {Array<{ title: string, time: number }>} */
        let chapters = [];

        // Seed meta/chapters from DOM early (get_panel has no videoDetails).
        {
          const early = readDomPlayer();
          if (early) {
            video = { ...video, ...videoFrom(early) };
            chapters = chaptersOf(early);
          }
        }

        // 1) get_panel — native transcript panel; works when timedtext needs PO tokens
        try {
          const panelGot = await fetchPanelSegments();
          if (panelGot.ok && panelGot.segments && panelGot.segments.length) {
            const domForChapters = readDomPlayer();
            if (domForChapters) {
              video = { ...video, ...videoFrom(domForChapters) };
              const domCh = chaptersOf(domForChapters);
              if (domCh.length >= 2 || chapters.length < 2) chapters = domCh;
            }
            return {
              ok: true,
              video,
              via: 'tab_get_panel',
              chapters,
              ...panelGot,
            };
          }
        } catch (e) {
          void e;
        }

        // 2) ANDROID Innertube timedtext (may still work on some clients / networks)
        try {
          const androidPlayer = await fetchAndroidPlayer();
          video = { ...video, ...videoFrom(androidPlayer) };
          chapters = chaptersOf(androidPlayer);
          const androidTracks = tracksOf(androidPlayer);
          if (androidTracks.length) {
            const got = await fetchSegments(androidTracks);
            if (got.ok) {
              const domForChapters = readDomPlayer();
              if (domForChapters) {
                const domCh = chaptersOf(domForChapters);
                if (domCh.length >= 2) chapters = domCh;
                else if (chapters.length < 2) chapters = chaptersOf(domForChapters);
              }
              return {
                ok: true,
                video,
                via: 'tab_android',
                chapters,
                ...got,
              };
            }
          }
        } catch (e) {
          /* fall through to DOM player */
          void e;
        }

        // 3) DOM / WEB player response (timedtext often empty without pot=)
        let player = readDomPlayer();
        for (let i = 0; i < 4 && !(player && tracksOf(player).length); i += 1) {
          await sleep(300);
          player = readDomPlayer();
        }
        if (player) {
          video = { ...video, ...videoFrom(player) };
          const domCh = chaptersOf(player);
          if (domCh.length >= 2 || chapters.length < 2) chapters = domCh;
        }
        const domTracks = tracksOf(player);
        if (domTracks.length) {
          const got = await fetchSegments(domTracks);
          if (got.ok) {
            return {
              ok: true,
              video,
              via: 'tab_dom',
              chapters,
              ...got,
            };
          }
          // Timedtext blocked/empty — retry get_panel once more after player is warm.
          try {
            const panelRetry = await fetchPanelSegments();
            if (panelRetry.ok && panelRetry.segments && panelRetry.segments.length) {
              return {
                ok: true,
                video,
                via: 'tab_get_panel_retry',
                chapters,
                ...panelRetry,
              };
            }
          } catch {
            /* ignore */
          }
          return {
            ok: false,
            code: 'yt_timedtext',
            error: got.error || 'yt_timedtext_failed',
            video,
            chapters,
            tracks: got.tracks || [],
          };
        }

        // No caption tracks listed — still try panel (some videos expose panel only).
        try {
          const panelOnly = await fetchPanelSegments();
          if (panelOnly.ok && panelOnly.segments && panelOnly.segments.length) {
            return {
              ok: true,
              video,
              via: 'tab_get_panel',
              chapters,
              ...panelOnly,
            };
          }
        } catch {
          /* ignore */
        }

        return {
          ok: false,
          code: 'no_subtitle',
          error: 'no_caption_tracks',
          video,
          chapters,
          tracks: [],
        };
      },
    });
    return result || null;
  } catch (e) {
    return {
      ok: false,
      code: /permission|Cannot access/i.test(String((e && e.message) || ''))
        ? 'needs_host_permission'
        : 'yt_tab_inject_failed',
      error: String((e && e.message) || e || 'yt_tab_inject_failed'),
    };
  }
}

/** Dedupe concurrent temp-tab fetches (rail + panel often fire together). */
const ytTempTabInflight = new Map();
/** Serialize temp tabs so we never open a pile of background watch pages. */
let ytTempTabChain = Promise.resolve();

async function readYtTranscriptCache(videoId) {
  // Prefer bilingual, then EN. Skip zh-only without contentZh so we refetch dual-track.
  const order = ['en', 'en-US', '', 'zh-Hans', 'zh-CN', 'zh', 'zh-Hant'];
  let zhOnly = null;
  for (const lan of order) {
    try {
      const key = transcriptKey(videoId, lan);
      const bag = await chrome.storage.local.get(key);
      const cached = bag[key];
      if (
        !cached ||
        !Array.isArray(cached.segments) ||
        !cached.segments.length ||
        Date.now() - (cached.fetchedAt || 0) >= TRANSCRIPT_CACHE_TTL_MS
      ) {
        continue;
      }
      const hasBi = cached.segments.some((s) => String(s?.contentZh || '').trim());
      const code = String(cached.lan || lan || '').toLowerCase();
      if (hasBi) {
        return {
          ok: true,
          ...cached,
          cached: true,
          via: cached.via || 'cache',
          empty: false,
        };
      }
      if (code.startsWith('en') || code === '') {
        // EN without zh may still gain tlang on next force; ok to serve for orig mode.
        return {
          ok: true,
          ...cached,
          cached: true,
          via: cached.via || 'cache',
          empty: false,
        };
      }
      if (!zhOnly) zhOnly = cached;
    } catch {
      /* ignore */
    }
  }
  // zh-only without contentZh: do not serve — force dual-track refetch.
  void zhOnly;
  return null;
}

/**
 * Load YouTube CC for a videoId from a temporary background watch tab.
 * Needed when the caller is not on youtube.com (e.g. TED / Khan embeds).
 * SW cannot call youtubei itself (Origin: chrome-extension is blocked).
 *
 * Concurrent callers for the same videoId share one inflight promise;
 * different videoIds still run one-at-a-time so the tab strip stays clean.
 */
export async function fetchYtCaptionsViaTempTab(videoId, { timeoutMs = 20000 } = {}) {
  const vid = String(videoId || '').trim();
  if (!/^[\w-]{11}$/.test(vid)) {
    return { ok: false, code: 'missing_video_id', segments: [], empty: true };
  }

  const cached = await readYtTranscriptCache(vid);
  if (cached) return cached;

  const existing = ytTempTabInflight.get(vid);
  if (existing) return existing;

  const run = (async () => {
    // Wait behind any other temp-tab job (even a different videoId).
    const prev = ytTempTabChain;
    let release = () => {};
    ytTempTabChain = new Promise((r) => {
      release = r;
    });
    try {
      await prev.catch(() => {});
      // Another waiter may have filled cache while we queued.
      const again = await readYtTranscriptCache(vid);
      if (again) return again;
      if (!(await hasYtHostAccess())) {
        return { ok: false, code: 'yt_permission_denied', segments: [], empty: true };
      }
      let tabId = null;
      try {
        const tab = await chrome.tabs.create({
          url: `https://www.youtube.com/watch?v=${vid}`,
          active: false,
        });
        tabId = tab?.id ?? null;
        if (tabId == null) {
          return { ok: false, code: 'no_yt_tab', segments: [], empty: true };
        }
        const deadline = Date.now() + Math.max(5000, Number(timeoutMs) || 20000);
        while (Date.now() < deadline) {
          let st = null;
          try {
            st = await chrome.tabs.get(tabId);
          } catch {
            break;
          }
          if (st.status === 'complete') break;
          await new Promise((r) => setTimeout(r, 250));
        }
        // Give Innertube / player a moment after complete.
        await new Promise((r) => setTimeout(r, 600));
        const tabRes = await loadCaptionsViaTab(tabId, vid);
        if (tabRes && tabRes.ok && Array.isArray(tabRes.segments) && tabRes.segments.length) {
          const lan = String(tabRes.lan || '');
          const record = {
            videoId: vid,
            track: slimTrack(tabRes.track),
            segments: tabRes.segments,
            lan,
            fetchedAt: Date.now(),
            video: tabRes.video || { videoId: vid },
            via: 'temp_tab',
          };
          try {
            await chrome.storage.local.set({ [transcriptKey(vid, lan)]: record });
          } catch {
            /* ignore */
          }
          return { ok: true, ...record, empty: false, cached: false };
        }
        return {
          ok: false,
          code: (tabRes && tabRes.code) || 'no_subtitle',
          segments: [],
          empty: true,
          error: tabRes && tabRes.error,
        };
      } catch (e) {
        return {
          ok: false,
          code: 'yt_temp_tab_failed',
          segments: [],
          empty: true,
          error: String((e && e.message) || e || 'yt_temp_tab_failed'),
        };
      } finally {
        if (tabId != null) {
          try {
            await chrome.tabs.remove(tabId);
          } catch {
            /* ignore */
          }
        }
      }
    } finally {
      release();
    }
  })();

  ytTempTabInflight.set(vid, run);
  try {
    return await run;
  } finally {
    ytTempTabInflight.delete(vid);
  }
}

export async function fetchYtTranscript({ videoId, force = false, tabId = null } = {}) {
  if (!videoId) throw Object.assign(new Error('missing_video_id'), { code: 'missing_video_id' });

  async function readCache(lan) {
    if (force) return null;
    try {
      const key = transcriptKey(videoId, lan);
      const bag = await chrome.storage.local.get(key);
      const cached = bag[key];
      if (
        cached &&
        Array.isArray(cached.segments) &&
        cached.segments.length &&
        Date.now() - (cached.fetchedAt || 0) < TRANSCRIPT_CACHE_TTL_MS
      ) {
        return {
          ok: true,
          ...cached,
          cached: true,
          via: cached.via || 'cache',
        };
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  // Prefer bilingual/EN; skip zh-only without contentZh (force dual-track refetch).
  for (const lan of ['en', 'en-US', '', 'zh-Hans', 'zh-CN', 'zh', 'zh-Hant']) {
    const hit = await readCache(lan);
    if (!hit) continue;
    const hasBi = (hit.segments || []).some((s) => String(s?.contentZh || '').trim());
    const code = String(hit.lan || lan || '').toLowerCase();
    if (hasBi || code.startsWith('en') || code === '') return hit;
  }

  if (tabId == null) {
    return {
      ok: false,
      code: 'no_yt_tab',
      error: 'no_yt_tab',
      videoId,
      segments: [],
      empty: true,
    };
  }

  const tabRes = await loadCaptionsViaTab(tabId, videoId);
  if (tabRes && tabRes.ok && Array.isArray(tabRes.segments) && tabRes.segments.length) {
    const lan = String(tabRes.lan || '');
    const chapters = Array.isArray(tabRes.chapters) ? tabRes.chapters : [];
    const record = {
      videoId,
      track: slimTrack(tabRes.track),
      segments: tabRes.segments,
      chapters,
      lan,
      fetchedAt: Date.now(),
      video: tabRes.video || { videoId },
      via: tabRes.via || 'tab_main',
    };
    try {
      await chrome.storage.local.set({ [transcriptKey(videoId, lan)]: record });
    } catch {
      /* ignore */
    }
    return {
      ok: true,
      ...record,
      tracks: Array.isArray(tabRes.tracks) ? tabRes.tracks : [],
      cached: false,
      empty: false,
    };
  }

  if (tabRes && tabRes.code === 'no_subtitle') {
    return {
      ok: true,
      videoId,
      video: tabRes.video || { videoId },
      tracks: [],
      track: null,
      segments: [],
      empty: true,
      code: 'no_subtitle',
      via: 'tab_main',
      error: tabRes.error,
    };
  }

  throw Object.assign(
    new Error((tabRes && (tabRes.error || tabRes.code)) || 'yt_fetch_failed'),
    { code: (tabRes && tabRes.code) || 'yt_fetch_failed' },
  );
}

export async function loadActiveYtTranscript(opts = {}) {
  let tab = null;
  let url = '';
  if (opts.tabId != null) {
    try {
      tab = await chrome.tabs.get(opts.tabId);
    } catch {
      tab = null;
    }
    url = String((tab && tab.url) || opts.url || '');
  } else if (opts.url) {
    url = String(opts.url || '');
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = tabs[0] || null;
  } else {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = tabs[0];
    url = String((tab && tab.url) || '');
  }

  if (!isYouTubeVideoUrl(url) || !parseYouTubeVideoUrl(url)) {
    try {
      const ytTabs = await chrome.tabs.query({
        url: [
          '*://www.youtube.com/watch*',
          '*://youtube.com/watch*',
          '*://www.youtube.com/shorts/*',
          '*://m.youtube.com/watch*',
          '*://youtu.be/*',
        ],
      });
      const prefer =
        ytTabs.find((t) => t.active && isYouTubeVideoUrl(t.url)) ||
        ytTabs.find((t) => isYouTubeVideoUrl(t.url)) ||
        null;
      if (prefer) {
        tab = prefer;
        url = String(prefer.url || '');
      }
    } catch {
      /* ignore */
    }
  }

  if (!isYouTubeVideoUrl(url)) {
    return { ok: false, code: 'not_yt_video', error: 'not_yt_video' };
  }
  const parsed = parseYouTubeVideoUrl(url);
  if (!parsed) return { ok: false, code: 'missing_video_id', error: 'missing_video_id' };

  const host = await ensureYtHosts({ alreadyGranted: !!opts.alreadyGranted });
  if (!host.ok) return { ok: false, ...host, needsPermission: true };

  try {
    const tx = await fetchYtTranscript({
      videoId: parsed.videoId,
      force: !!opts.force,
      tabId: tab?.id ?? opts.tabId ?? null,
    });
    const video = tx.video || { videoId: parsed.videoId };
    return {
      ok: true,
      url,
      tabId: tab?.id ?? opts.tabId ?? null,
      video,
      ...tx,
      folderTitle: categoryFolderTitle(video.categoryName || video.author),
    };
  } catch (e) {
    return {
      ok: false,
      code: (e && e.code) || 'yt_fetch_failed',
      error: String((e && e.message) || e || 'yt_fetch_failed'),
      url,
      tabId: tab?.id ?? opts.tabId ?? null,
      video: { videoId: parsed.videoId },
    };
  }
}

export async function seekYtTab(tabId, seconds) {
  if (tabId == null) return { ok: false, error: 'no_tab' };
  const t = Math.max(0, Number(seconds) || 0);
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: (sec) => {
        const score = (v) => {
          if (!v) return -1;
          const r = v.getBoundingClientRect?.() || { width: 0, height: 0 };
          const area = Math.max(0, r.width) * Math.max(0, r.height);
          const dur = Number(v.duration) || 0;
          const cur = Number(v.currentTime) || 0;
          const playing = !v.paused && !v.ended ? 5e7 : 0;
          const main = v.classList?.contains('html5-main-video') ? 1e7 : 0;
          return playing + main + (cur > 0.25 ? 1e6 : 0) + area + (dur > 1 ? dur * 10 : 0);
        };
        const videos = [
          ...document.querySelectorAll('video.html5-main-video'),
          ...document.querySelectorAll('#movie_player video'),
          ...document.querySelectorAll('video'),
        ];
        const uniq = [...new Set(videos)];
        uniq.sort((a, b) => score(b) - score(a));
        const video = uniq[0] || null;
        if (video) {
          try {
            video.currentTime = sec;
            video.play?.().catch?.(() => {});
          } catch {
            /* fall through */
          }
        }
        try {
          const player = document.querySelector('#movie_player');
          if (player && typeof player.seekTo === 'function') {
            player.seekTo(sec, true);
            return { ok: true, via: video ? 'video+player' : 'player' };
          }
        } catch {
          /* ignore */
        }
        if (video) return { ok: true, via: 'video' };
        return { ok: false, error: 'no_player' };
      },
      args: [t],
    });
    return result && result.ok ? { ok: true, ...result } : { ok: false, ...(result || {}) };
  } catch (e) {
    return {
      ok: false,
      error: String((e && e.message) || e || 'seek_failed'),
      code: /permission|Cannot access/i.test(String((e && e.message) || ''))
        ? 'needs_host_permission'
        : 'seek_failed',
    };
  }
}

export async function nowYtTab(tabId) {
  if (tabId == null) return { ok: false, error: 'no_tab' };
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        const score = (v) => {
          if (!v) return -1;
          const r = v.getBoundingClientRect?.() || { width: 0, height: 0 };
          const area = Math.max(0, r.width) * Math.max(0, r.height);
          const dur = Number(v.duration) || 0;
          const cur = Number(v.currentTime) || 0;
          const playing = !v.paused && !v.ended ? 5e7 : 0;
          const main = v.classList?.contains('html5-main-video') ? 1e7 : 0;
          return playing + main + (cur > 0.25 ? 1e6 : 0) + area + (dur > 1 ? dur * 10 : 0);
        };
        const videos = [
          ...document.querySelectorAll('video.html5-main-video'),
          ...document.querySelectorAll('#movie_player video'),
          ...document.querySelectorAll('video'),
        ];
        const uniq = [...new Set(videos)];
        uniq.sort((a, b) => score(b) - score(a));
        const video = uniq[0] || null;
        if (!video) return { ok: false, error: 'no_player' };
        const seconds = Math.max(0, Number(video.currentTime) || 0);
        return { ok: true, seconds, t: seconds, via: 'video', paused: !!video.paused };
      },
    });
    return result && result.ok ? { ok: true, ...result } : { ok: false, ...(result || {}) };
  } catch (e) {
    return {
      ok: false,
      error: String((e && e.message) || e || 'now_failed'),
      code: /permission|Cannot access/i.test(String((e && e.message) || ''))
        ? 'needs_host_permission'
        : 'now_failed',
    };
  }
}

export function packageMarkdownFromState(state) {
  return buildYtPackageMarkdown({
    video: state.video || {},
    segments: state.segments || [],
    overview: state.overview || null,
  });
}

export { YT_HOST_ORIGINS, categoryFolderTitle, isYouTubeVideoUrl, parseYouTubeVideoUrl, pickCaptionTrack };
