/**
 * Openvid transcript load (service worker): scrape TED / Khan / <track> in the page tab.
 * TED often embeds YouTube — when page transcript is missing, fall back to YT CC via temp tab.
 */

import {
  OPENVID_HOST_ORIGINS,
  categoryFolderTitle,
  isOpenvidUrl,
  parseOpenvidUrl,
  buildOpenvidPackageMarkdown,
} from './openvid-core.js';
import { fetchYtCaptionsViaTempTab, hasYtHostAccess } from './yt-fetch.js';
import { mergeZhByTime } from './video-transcript-core.js';

const TRANSCRIPT_CACHE_TTL_MS = 24 * 3600 * 1000;
const TRANSCRIPT_PREFIX = 'lookon_openvid_tx:';
/** rail_load + panel_load often race — share one inflight fetch per lesson. */
const openvidLoadInflight = new Map();

export { OPENVID_HOST_ORIGINS, categoryFolderTitle, isOpenvidUrl, parseOpenvidUrl };

export async function hasOpenvidHostAccess() {
  try {
    return !!(await chrome.permissions.contains({ origins: OPENVID_HOST_ORIGINS }));
  } catch {
    return false;
  }
}

export async function ensureOpenvidHosts({ alreadyGranted = false } = {}) {
  if (alreadyGranted || (await hasOpenvidHostAccess())) return { ok: true, granted: true };
  try {
    const granted = !!(await chrome.permissions.request({ origins: OPENVID_HOST_ORIGINS }));
    return { ok: granted, granted, code: granted ? undefined : 'openvid_permission_denied' };
  } catch (e) {
    return {
      ok: false,
      granted: false,
      code: 'openvid_permission_denied',
      error: String((e && e.message) || e || 'permission_denied'),
    };
  }
}

function transcriptKey(site, id) {
  return `${TRANSCRIPT_PREFIX}${site}:${String(id || '')}`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function tedPackLangCode(pack) {
  return String(
    pack?.language?.internalLanguageCode ||
      pack?.languageCode ||
      pack?.language?.code ||
      pack?.language ||
      '',
  ).toLowerCase();
}

function tedIsZhLang(code) {
  return /zh|chinese|cmn|\bcn\b/.test(String(code || ''));
}

function tedIsEnLang(code) {
  const c = String(code || '').toLowerCase();
  return c === 'en' || c.startsWith('en-') || c === 'english';
}

function tedLooksMostlyCjk(segs) {
  const sample = (Array.isArray(segs) ? segs : [])
    .slice(0, 16)
    .map((s) => String(s?.content || ''))
    .join('');
  if (!sample) return false;
  const cjk = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
  return cjk > sample.length * 0.18;
}

/** @deprecated use mergeZhByTime — kept for TED tests / callers */
export function mergeTedZhByTime(enList, zhList, windowSec = 1.75) {
  return mergeZhByTime(enList, zhList, windowSec);
}

/** Parse TED __NEXT_DATA__ / pageProps into cues. Rejects slug mismatches. */
export function parseTedPageProps(page, expectedSlug) {
  const clean = (raw) =>
    String(raw || '')
      .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const pushSeg = (list, from, content) => {
    const text = clean(content);
    let t = typeof from === 'number' && Number.isFinite(from) ? from : null;
    if (t == null) {
      const s = String(from || '').trim();
      if (/^\d+(\.\d+)?$/.test(s)) t = Math.max(0, Number(s));
      else {
        const m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:\.(\d+))?$/);
        if (m) t = Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
      }
    }
    if (text && t != null) list.push({ from: t, content: text });
  };
  const normalizeMs = (list) => {
    if (!list.length) return list;
    const max = Math.max(...list.map((s) => s.from));
    if (max >= 20000) return list.map((s) => ({ ...s, from: s.from / 1000 }));
    return list;
  };
  const parasToSegs = (paragraphs) => {
    const list = [];
    if (!Array.isArray(paragraphs)) return list;
    for (const p of paragraphs) {
      const cues = Array.isArray(p?.cues) ? p.cues : [];
      for (const c of cues) pushSeg(list, c?.time ?? c?.startTime, c?.text || c?.content);
    }
    return list;
  };
  const dedupeSegs = (list) => {
    const seen = new Set();
    return normalizeMs(list)
      .filter((s) => s && s.content)
      .sort((a, b) => a.from - b.from)
      .filter((s) => {
        const k = `${Math.round(s.from * 10)}:${s.content}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 2500);
  };

  const vd = page?.videoData || {};
  const slug = String(vd.slug || page?.slug || '').trim();
  const want = String(expectedSlug || '').trim();
  if (want && slug && slug !== want) {
    return { ok: false, mismatch: true, slug, title: '', youtubeId: '', segments: [] };
  }

  let youtubeId = '';
  let playerData = vd.videoPlayerData || vd.playerData || page?.videoPlayerData || null;
  if (typeof playerData === 'string') {
    try {
      playerData = JSON.parse(playerData);
    } catch {
      playerData = null;
    }
  }
  const external = playerData?.external || null;
  if (
    external &&
    /youtube/i.test(String(external.service || '')) &&
    /^[\w-]{11}$/.test(String(external.code || ''))
  ) {
    youtubeId = String(external.code);
  }

  /** @type {{ en: Array<{from:number,content:string}>, zh: Array<{from:number,content:string}>, other: Array<{from:number,content:string}> }} */
  const bucket = { en: [], zh: [], other: [] };
  const take = (segs, code) => {
    if (!segs.length) return;
    if (tedIsZhLang(code)) {
      if (segs.length >= bucket.zh.length) bucket.zh = segs;
    } else if (tedIsEnLang(code)) {
      if (segs.length >= bucket.en.length) bucket.en = segs;
    } else if (!bucket.other.length) {
      bucket.other = segs;
    }
  };

  const pageTrans = page?.transcriptData?.translation || null;
  const pageParas = pageTrans?.paragraphs || page?.transcriptData?.paragraphs;
  const pageSegs = dedupeSegs(parasToSegs(pageParas));
  const pageCode = tedPackLangCode(pageTrans || {});
  if (pageSegs.length) {
    if (pageCode) take(pageSegs, pageCode);
    else if (tedLooksMostlyCjk(pageSegs)) take(pageSegs, 'zh');
    else take(pageSegs, 'en');
  }

  const packs = page?.transcriptData?.translations || page?.transcripts;
  if (Array.isArray(packs)) {
    for (const pack of packs) {
      const segs = dedupeSegs(parasToSegs(pack?.paragraphs || pack?.translation?.paragraphs));
      take(segs, tedPackLangCode(pack));
    }
  }

  /** Prefer English as original; attach Chinese as contentZh for bilingual. */
  let segments;
  if (bucket.en.length && bucket.zh.length) {
    segments = mergeTedZhByTime(bucket.en, bucket.zh);
  } else if (bucket.en.length) {
    segments = bucket.en;
  } else if (bucket.zh.length) {
    segments = bucket.zh;
  } else {
    segments = bucket.other;
  }

  if (!youtubeId) {
    const blob = JSON.stringify(page || {});
    const m =
      blob.match(/"service"\s*:\s*"YouTube"\s*,\s*"code"\s*:\s*"([\w-]{11})"/i) ||
      blob.match(/"code"\s*:\s*"([\w-]{11})"\s*,\s*"service"\s*:\s*"YouTube"/i);
    if (m) youtubeId = m[1];
  }

  const title = clean(vd.title || vd.primaryImageObj?.alt || slug).slice(0, 200);
  return {
    ok: true,
    mismatch: false,
    slug: slug || want,
    title,
    youtubeId,
    segments,
  };
}

/** Fresh TED HTML (SPA leaves stale __NEXT_DATA__ in the tab). */
async function fetchTedTranscriptByUrl(url) {
  const parsed = parseOpenvidUrl(url);
  if (!parsed || parsed.site !== 'ted') return null;
  try {
    const href = String(parsed.url || '').split('#')[0];
    const res = await fetch(href, {
      credentials: 'omit',
      redirect: 'follow',
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
    if (!m) return null;
    const data = JSON.parse(m[1]);
    const page = data?.props?.pageProps || {};
    const out = parseTedPageProps(page, parsed.id);
    if (!out.ok || out.mismatch) return null;
    return out;
  } catch {
    return null;
  }
}

/** In-page scrape: TED / Khan / HTML5 track. Runs in the tab. */
async function scrapeTranscriptInTab(tabId) {
  if (tabId == null) return null;
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      func: async () => {
        const clean = (raw) =>
          String(raw || '')
            .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const parseClock = (raw) => {
          const s = String(raw || '').trim();
          if (!s) return null;
          if (/^\d+(\.\d+)?$/.test(s)) return Math.max(0, Number(s));
          const m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:\.(\d+))?$/);
          if (!m) return null;
          const h = Number(m[1] || 0);
          const min = Number(m[2] || 0);
          const sec = Number(m[3] || 0);
          return h * 3600 + min * 60 + sec;
        };

        const host = location.hostname.replace(/^www\./i, '').toLowerCase();
        const title = clean(document.title).replace(/\s*[|\-–—].*$/, '').slice(0, 200);
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

        const pushSeg = (list, from, content) => {
          const text = clean(content);
          let t = typeof from === 'number' && Number.isFinite(from) ? from : parseClock(from);
          if (text && t != null) list.push({ from: t, content: text });
        };

        /** TED cues are milliseconds — normalize a finished list. */
        const normalizeMs = (list) => {
          if (!list.length) return list;
          const max = Math.max(...list.map((s) => s.from));
          // Talks > ~20s in "seconds" would be rare with max>20000; TED times routinely hit 1e5+.
          if (max >= 20000) {
            return list.map((s) => ({ ...s, from: s.from / 1000 }));
          }
          return list;
        };

        const pickYtFromBlob = (blob) => {
          const m =
            String(blob || '').match(/youtube\.com\/(?:embed|watch\?v=)\/?([\w-]{11})/i) ||
            String(blob || '').match(/youtube-nocookie\.com\/embed\/([\w-]{11})/i) ||
            String(blob || '').match(
              /"(?:youtubeId|youTubeId|translatedYoutubeId|youtube_id|kaUserVideoYoutubeIdentifier)"\s*:\s*"([\w-]{11})"/i,
            );
          return m ? m[1] : '';
        };

        const pickYtFromDom = () => {
          const frames = document.querySelectorAll(
            'iframe[src*="youtube.com"], iframe[src*="youtu.be"], iframe[src*="youtube-nocookie.com"]',
          );
          for (const f of frames) {
            const id = pickYtFromBlob(f.getAttribute('src') || '');
            if (id) return id;
          }
          // Talkthrough pages expose a "Watch … on YouTube" link, not an embed iframe.
          for (const a of document.querySelectorAll(
            'a[href*="youtube.com"], a[href*="youtu.be"], a[href*="youtube-nocookie.com"]',
          )) {
            const id = pickYtFromBlob(a.getAttribute('href') || '');
            if (id) return id;
          }
          return pickYtFromBlob(document.documentElement?.innerHTML || '');
        };

        const packLangCode = (pack) =>
          String(
            pack?.language?.internalLanguageCode ||
              pack?.languageCode ||
              pack?.language?.code ||
              pack?.language ||
              '',
          ).toLowerCase();
        const isZhLang = (code) => /zh|chinese|cmn|\bcn\b/.test(String(code || ''));
        const isEnLang = (code) => {
          const c = String(code || '').toLowerCase();
          return c === 'en' || c.startsWith('en-') || c === 'english';
        };
        const looksMostlyCjk = (segs) => {
          const sample = (segs || [])
            .slice(0, 16)
            .map((s) => String(s?.content || ''))
            .join('');
          if (!sample) return false;
          const cjk = (sample.match(/[\u4e00-\u9fff]/g) || []).length;
          return cjk > sample.length * 0.18;
        };
        const parasToSegs = (paragraphs) => {
          const list = [];
          if (!Array.isArray(paragraphs)) return list;
          for (const p of paragraphs) {
            const cues = Array.isArray(p?.cues) ? p.cues : [];
            for (const c of cues) pushSeg(list, c?.time ?? c?.startTime, c?.text || c?.content);
          }
          return list;
        };
        const dedupeSegs = (list) => {
          const seen = new Set();
          return normalizeMs(list)
            .filter((s) => s && s.content)
            .sort((a, b) => a.from - b.from)
            .filter((s) => {
              const k = `${Math.round(s.from * 10)}:${s.content}`;
              if (seen.has(k)) return false;
              seen.add(k);
              return true;
            })
            .slice(0, 2500);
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

        const parseTedProps = (page, expectedSlug) => {
          const vd = page?.videoData || {};
          const slug = String(vd.slug || page?.slug || '').trim();
          const want = String(expectedSlug || '').trim();
          if (want && slug && slug !== want) {
            return { mismatch: true, slug, youtubeId: '', segments: [] };
          }
          let youtubeId = '';
          let playerData = vd.videoPlayerData || vd.playerData || page?.videoPlayerData || null;
          if (typeof playerData === 'string') {
            try {
              playerData = JSON.parse(playerData);
            } catch {
              playerData = null;
            }
          }
          const external = playerData?.external || null;
          if (
            external &&
            /youtube/i.test(String(external.service || '')) &&
            /^[\w-]{11}$/.test(String(external.code || ''))
          ) {
            youtubeId = String(external.code);
          }

          const bucket = { en: [], zh: [], other: [] };
          const take = (segs, code) => {
            if (!segs.length) return;
            if (isZhLang(code)) {
              if (segs.length >= bucket.zh.length) bucket.zh = segs;
            } else if (isEnLang(code)) {
              if (segs.length >= bucket.en.length) bucket.en = segs;
            } else if (!bucket.other.length) {
              bucket.other = segs;
            }
          };

          const pageTrans = page?.transcriptData?.translation || null;
          const pageSegs = dedupeSegs(
            parasToSegs(pageTrans?.paragraphs || page?.transcriptData?.paragraphs),
          );
          const pageCode = packLangCode(pageTrans || {});
          if (pageSegs.length) {
            if (pageCode) take(pageSegs, pageCode);
            else if (looksMostlyCjk(pageSegs)) take(pageSegs, 'zh');
            else take(pageSegs, 'en');
          }

          const packs = page?.transcriptData?.translations || page?.transcripts;
          if (Array.isArray(packs)) {
            for (const pack of packs) {
              const segs = dedupeSegs(
                parasToSegs(pack?.paragraphs || pack?.translation?.paragraphs),
              );
              take(segs, packLangCode(pack));
            }
          }

          let segments;
          if (bucket.en.length && bucket.zh.length) {
            segments = mergeZhByTime(bucket.en, bucket.zh);
          } else if (bucket.en.length) {
            segments = bucket.en;
          } else if (bucket.zh.length) {
            segments = bucket.zh;
          } else {
            segments = bucket.other;
          }

          if (!youtubeId) youtubeId = pickYtFromBlob(JSON.stringify(page || {}));
          return { mismatch: false, slug: slug || want, youtubeId, segments };
        };

        /** @type {{ from: number, content: string }[]} */
        let segments = [];
        let youtubeId = '';
        let pageSlug = '';

        // —— TED ——
        // Soft navigations leave stale __NEXT_DATA__; only trust matching slug,
        // then re-fetch the talk HTML for the current URL.
        if (host === 'ted.com') {
          const slugMatch = location.pathname.match(/^\/talks\/([^/?#]+)/i);
          const wantSlug = slugMatch ? decodeURIComponent(slugMatch[1]) : '';
          pageSlug = wantSlug;

          const applyTed = (parsed) => {
            if (!parsed || parsed.mismatch) return false;
            if (parsed.slug) pageSlug = parsed.slug;
            if (parsed.youtubeId && !youtubeId) youtubeId = parsed.youtubeId;
            if (parsed.segments?.length) {
              segments = parsed.segments;
              return true;
            }
            return false;
          };

          const next = document.getElementById('__NEXT_DATA__');
          if (next?.textContent) {
            try {
              const data = JSON.parse(next.textContent);
              applyTed(parseTedProps(data?.props?.pageProps || {}, wantSlug));
            } catch {
              /* fall through */
            }
          }

          if (!segments.length && wantSlug) {
            try {
              const href = `${location.origin}/talks/${encodeURIComponent(wantSlug)}`;
              const res = await fetch(href, {
                credentials: 'same-origin',
                headers: { Accept: 'text/html' },
                cache: 'no-store',
              });
              if (res.ok) {
                const html = await res.text();
                const m = html.match(
                  /<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
                );
                if (m) {
                  const data = JSON.parse(m[1]);
                  applyTed(parseTedProps(data?.props?.pageProps || {}, wantSlug));
                }
              }
            } catch {
              /* ignore */
            }
          }

          if (!youtubeId) youtubeId = pickYtFromDom();
          if (!segments.length) {
            document
              .querySelectorAll(
                '[data-time], [data-start], .talk-transcript__para, [class*="TranscriptParagraph"], a[href*="#t-"]',
              )
              .forEach((el) => {
                const href = el.getAttribute?.('href') || '';
                const hm = href.match(/#t-(\d+)/i);
                const t =
                  el.getAttribute('data-time') ||
                  el.getAttribute('data-start') ||
                  (hm ? hm[1] : '');
                pushSeg(segments, t, el.textContent);
              });
          }
          segments = normalizeMs(segments);
        }

        // —— Khan Academy ——
        // Hydration often lags document_idle — poll briefly for youtubeId / cues.
        if (host === 'khanacademy.org') {
          const ingestCueLike = (list, node) => {
            if (!node || typeof node !== 'object') return;
            if (Array.isArray(node)) {
              for (const x of node) ingestCueLike(list, x);
              return;
            }
            const text = node.text || node.content || node.line || node.caption || '';
            const t =
              node.startTime ??
              node.start_time ??
              node.startMs ??
              node.start_ms ??
              node.time ??
              node.start ??
              node.from;
            if (text && t != null) {
              const n = typeof t === 'number' ? t : parseClock(t);
              pushSeg(list, n, text);
            }
            for (const v of Object.values(node)) {
              if (v && typeof v === 'object') ingestCueLike(list, v);
            }
          };

          const collectOnce = async () => {
            /** @type {{ from: number, content: string }[]} */
            const segs = [];
            let yt = pickYtFromDom();

            const scripts = Array.from(document.querySelectorAll('script'));
            for (const sc of scripts) {
              const raw = sc.textContent || '';
              if (!raw || raw.length < 40) continue;
              if (!/transcript|youtubeId|subtitle|caption/i.test(raw)) continue;
              if (!yt) yt = pickYtFromBlob(raw) || yt;
              try {
                if (raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
                  ingestCueLike(segs, JSON.parse(raw));
                } else {
                  const m = raw.match(/\{[\s\S]*"(?:transcript|subtitles|captions)"[\s\S]*\}/);
                  if (m) ingestCueLike(segs, JSON.parse(m[0]));
                }
              } catch {
                /* ignore one script */
              }
              if (segs.length > 8) break;
            }

            if (!segs.length && yt) {
              try {
                const res = await fetch(
                  `https://www.khanacademy.org/api/internal/videos/${yt}/transcript`,
                  { credentials: 'include', headers: { Accept: 'application/json' } },
                );
                if (res.ok) ingestCueLike(segs, await res.json());
              } catch {
                /* ignore */
              }
            }

            if (!segs.length) {
              document
                .querySelectorAll(
                  '[data-testid*="transcript"] [data-time], .transcript-cue, [class*="transcript"] [data-start], [class*="Transcript"] li, .universal-subtitle-line, [class*="subtitle"]',
                )
                .forEach((el) => {
                  const t =
                    el.getAttribute('data-time') ||
                    el.getAttribute('data-start') ||
                    el.getAttribute('data-start-time') ||
                    el.querySelector?.('time')?.getAttribute?.('datetime') ||
                    '';
                  pushSeg(segs, t, el.textContent);
                });
            }
            return { segments: normalizeMs(segs), youtubeId: yt };
          };

          let got = await collectOnce();
          for (let i = 0; i < 8 && !got.segments.length && !got.youtubeId; i += 1) {
            await sleep(450);
            got = await collectOnce();
          }
          // youtubeId alone is enough — SW falls back to YouTube CC.
          if (!got.segments.length && got.youtubeId) {
            await sleep(600);
            got = await collectOnce();
          }
          segments = got.segments;
          youtubeId = got.youtubeId;
        }

        // —— Generic HTML5 tracks (text already loaded into cues) ——
        if (!segments.length) {
          const videos = Array.from(document.querySelectorAll('video'));
          for (const v of videos) {
            const tracks = Array.from(v.textTracks || []);
            for (const tr of tracks) {
              if (tr.mode === 'disabled') tr.mode = 'hidden';
              const cues = tr.cues ? Array.from(tr.cues) : [];
              for (const c of cues) {
                pushSeg(segments, c.startTime, c.text);
              }
            }
          }
        }

        // Dedupe + sort
        const seen = new Set();
        segments = segments
          .filter((s) => s && s.content)
          .sort((a, b) => a.from - b.from)
          .filter((s) => {
            const k = `${Math.round(s.from * 10)}:${s.content}`;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          })
          .slice(0, 2500);

        return {
          ok: true,
          title,
          youtubeId,
          slug: pageSlug,
          segments,
          empty: !segments.length,
        };
      },
    });
    return result || null;
  } catch {
    return null;
  }
}

export async function seekOpenvidTab(tabId, seconds) {
  if (tabId == null) return { ok: false };
  const t = Math.max(0, Number(seconds) || 0);
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      args: [t],
      func: (sec) => {
        const host = location.hostname.replace(/^www\./i, '').toLowerCase();
        const isTed = host === 'ted.com';

        // Prefer the registered player bridge (TED HLS / Khan YT / talkthrough).
        try {
          const api = globalThis.__lookonOpenvidPlayer;
          if (api && typeof api.seek === 'function') {
            const out = api.seek(sec);
            if (out && out.ok) {
              if (isTed) {
                try {
                  location.hash = `t-${Math.max(0, Math.round(sec * 1000))}`;
                } catch {
                  /* ignore */
                }
              }
              return { ok: true, via: 'bridge', ...(out || {}) };
            }
          }
        } catch {
          /* fall through */
        }

        // Khan /pt/ talkthrough — single onSeek only (no extra play; avoids echo).
        try {
          const ui = globalThis.ScratchpadUI;
          const le = ui && ui.liveEditor;
          if (le && (typeof ui.onSeek === 'function' || typeof le.seekTo === 'function')) {
            const ms = Math.max(0, Math.round(sec * 1000));
            if (typeof ui.onSeek === 'function') ui.onSeek(ms);
            else le.seekTo(ms);
            return { ok: true, via: 'talkthrough', t: sec, ms };
          }
        } catch {
          /* fall through */
        }

        const collectVideos = (root, out) => {
          if (!root) return out;
          try {
            root.querySelectorAll?.('video')?.forEach((v) => out.push(v));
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
              if (el.shadowRoot) collectVideos(el.shadowRoot, out);
            } catch {
              /* closed shadow */
            }
          }
          return out;
        };
        const score = (v) => {
          if (!v) return -1;
          const r = v.getBoundingClientRect?.() || { width: 0, height: 0 };
          const area = Math.max(0, r.width) * Math.max(0, r.height);
          const dur = Number(v.duration) || 0;
          const cur = Number(v.currentTime) || 0;
          const playing = !v.paused && !v.ended ? 5e7 : 0;
          const alive = cur > 0.25 ? 1e6 : 0;
          return playing + alive + area + (Number.isFinite(dur) && dur > 1 ? dur * 10 : 0);
        };
        const isActiveVideo = (v) => {
          if (!v) return false;
          const dur = Number(v.duration);
          const cur = Number(v.currentTime) || 0;
          if (!v.paused && !v.ended) return true;
          if (Number.isFinite(dur) && dur > 5 && cur > 0.5) return true;
          return false;
        };
        const collectDeep = (root, selector, out) => {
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
        };
        const videos = [...new Set(collectVideos(document, []))];
        videos.sort((a, b) => score(b) - score(a));
        const v = videos[0] || null;
        const frames = [
          ...new Set(
            collectDeep(
              document,
              'iframe[src*="youtube.com"], iframe[src*="youtu.be"], iframe[src*="youtube-nocookie.com"], iframe[data-src*="youtube"], iframe[data-src*="youtu.be"]',
              [],
            ),
          ),
        ];
        const postCmd = (iframe, func, args) => {
          try {
            iframe.contentWindow?.postMessage(
              JSON.stringify({ event: 'command', func, args }),
              '*',
            );
            return true;
          } catch {
            return false;
          }
        };
        const seekYt = () => {
          let posted = 0;
          for (const iframe of frames) {
            try {
              let src = String(iframe.getAttribute('src') || iframe.getAttribute('data-src') || '');
              if (!src) continue;
              if (!iframe.getAttribute('src') && iframe.getAttribute('data-src')) {
                iframe.setAttribute('src', src);
              }
              let reloading = false;
              try {
                const u = new URL(src, location.href);
                let changed = false;
                if (u.searchParams.get('enablejsapi') !== '1') {
                  u.searchParams.set('enablejsapi', '1');
                  changed = true;
                }
                if (!u.searchParams.get('origin')) {
                  u.searchParams.set('origin', location.origin);
                  changed = true;
                }
                if (changed) {
                  src = u.toString();
                  reloading = true;
                  iframe.addEventListener(
                    'load',
                    () => {
                      postCmd(iframe, 'seekTo', [sec, true]);
                      postCmd(iframe, 'playVideo', []);
                      try {
                        iframe.contentWindow?.postMessage(
                          JSON.stringify({ event: 'listening', id: 1, channel: 'lookon' }),
                          '*',
                        );
                      } catch {
                        /* ignore */
                      }
                    },
                    { once: true },
                  );
                  iframe.setAttribute('src', src);
                }
              } catch {
                if (!/[?&]enablejsapi=1\b/i.test(src)) {
                  src = src.includes('?') ? `${src}&enablejsapi=1` : `${src}?enablejsapi=1`;
                  reloading = true;
                  iframe.addEventListener(
                    'load',
                    () => {
                      postCmd(iframe, 'seekTo', [sec, true]);
                      postCmd(iframe, 'playVideo', []);
                    },
                    { once: true },
                  );
                  iframe.setAttribute('src', src);
                }
              }
              if (!reloading) {
                postCmd(iframe, 'seekTo', [sec, true]);
                postCmd(iframe, 'playVideo', []);
              }
              posted += 1;
            } catch {
              /* ignore */
            }
          }
          return posted;
        };

        // TED deep-link uses milliseconds: #t-3349 (talk-relative).
        if (isTed) {
          try {
            location.hash = `t-${Math.max(0, Math.round(sec * 1000))}`;
          } catch {
            /* ignore */
          }
        }

        // Also nudge the bridge via postMessage if API missing.
        try {
          window.postMessage({ source: 'lookon-openvid-rail', type: 'seek', t: sec }, '*');
        } catch {
          /* ignore */
        }

        // HLS on TED is the real player; only prefer YT when no active local video.
        const preferYt =
          frames.length > 0 && !(v && isActiveVideo(v)) && !(v && !v.paused && !v.ended);

        if (v && isActiveVideo(v) && !preferYt) {
          try {
            // Without bridge intro, TED stream time ≈ talk + ~3.5s; hash still talk-relative.
            v.currentTime = sec;
            v.play?.().catch?.(() => {});
            return { ok: true, via: 'video' };
          } catch {
            /* fall through */
          }
        }
        const posted = seekYt();
        if (posted) {
          if (v && isActiveVideo(v) && !preferYt) {
            try {
              v.currentTime = sec;
              v.play?.().catch?.(() => {});
            } catch {
              /* ignore */
            }
          }
          return { ok: true, via: 'yt_iframe', posted };
        }
        if (v) {
          try {
            v.currentTime = sec;
            v.play?.().catch?.(() => {});
            return { ok: true, via: 'video_fallback' };
          } catch {
            /* fall through */
          }
        }
        if (!isTed) {
          try {
            location.hash = `t=${Math.floor(sec)}`;
          } catch {
            /* ignore */
          }
        }
        return { ok: !!(isTed || posted), via: isTed ? 'ted_hash' : 'none' };
      },
    });
    const ok = !!(result && result.ok);
    return { ok, ...(result && typeof result === 'object' ? result : {}) };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

/** Read playback time from MAIN world (real <video> or last-known via page). */
export async function readOpenvidTabTime(tabId) {
  if (tabId == null) return { ok: false, t: -1 };
  try {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: () => {
        try {
          const api = globalThis.__lookonOpenvidPlayer;
          if (api && typeof api.time === 'function') {
            const out = api.time();
            if (out && out.ok && Number(out.t) >= 0) return out;
          }
        } catch {
          /* fall through */
        }
        const collectVideos = (root, out) => {
          if (!root) return out;
          try {
            root.querySelectorAll?.('video')?.forEach((v) => out.push(v));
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
              if (el.shadowRoot) collectVideos(el.shadowRoot, out);
            } catch {
              /* closed */
            }
          }
          return out;
        };
        const score = (v) => {
          if (!v) return -1;
          const r = v.getBoundingClientRect?.() || { width: 0, height: 0 };
          const area = Math.max(0, r.width) * Math.max(0, r.height);
          const dur = Number(v.duration) || 0;
          const cur = Number(v.currentTime) || 0;
          const playing = !v.paused && !v.ended ? 5e7 : 0;
          const alive = cur > 0.25 ? 1e6 : 0;
          return playing + alive + area + (Number.isFinite(dur) && dur > 1 ? dur * 10 : 0);
        };
        const isActiveVideo = (v) => {
          if (!v) return false;
          const dur = Number(v.duration);
          const cur = Number(v.currentTime) || 0;
          if (!v.paused && !v.ended) return true;
          if (Number.isFinite(dur) && dur > 5 && cur > 0.5) return true;
          return false;
        };
        const collectDeep = (root, selector, out) => {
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
        };
        const videos = [...new Set(collectVideos(document, []))];
        videos.sort((a, b) => score(b) - score(a));
        const v = videos[0] || null;
        const frames = [
          ...new Set(
            collectDeep(
              document,
              'iframe[src*="youtube.com"], iframe[src*="youtu.be"], iframe[src*="youtube-nocookie.com"], iframe[data-src*="youtube"]',
              [],
            ),
          ),
        ];
        const preferYt = frames.length > 0 && !(v && isActiveVideo(v));
        if (v && isActiveVideo(v) && !preferYt) {
          return {
            ok: true,
            t: Math.max(0, Number(v.currentTime) || 0),
            via: 'video',
            paused: !!v.paused,
          };
        }
        // Kick YT iframe API so the isolated rail can receive infoDelivery.
        for (const iframe of frames) {
          try {
            const src = String(iframe.getAttribute('src') || '');
            if (src && !/[?&]enablejsapi=1\b/i.test(src)) {
              try {
                const u = new URL(src, location.href);
                u.searchParams.set('enablejsapi', '1');
                if (!u.searchParams.get('origin')) u.searchParams.set('origin', location.origin);
                iframe.setAttribute('src', u.toString());
              } catch {
                /* ignore */
              }
            }
            iframe.contentWindow?.postMessage(
              JSON.stringify({ event: 'listening', id: 1, channel: 'lookon' }),
              '*',
            );
          } catch {
            /* ignore */
          }
        }
        if (v) {
          return {
            ok: true,
            t: Math.max(0, Number(v.currentTime) || 0),
            via: 'video_weak',
            paused: !!v.paused,
            ytFrames: frames.length,
          };
        }
        return { ok: frames.length > 0, t: -1, via: frames.length ? 'yt_only' : 'none', ytFrames: frames.length };
      },
    });
    if (!result || typeof result !== 'object') return { ok: false, t: -1 };
    return { ok: !!result.ok || result.t >= 0, ...result };
  } catch (e) {
    return { ok: false, t: -1, error: String((e && e.message) || e) };
  }
}

export async function loadActiveOpenvidTranscript(opts = {}) {
  const parsed = parseOpenvidUrl(opts.url || '');
  if (!parsed) {
    return { ok: false, code: 'not_openvid', empty: true, segments: [] };
  }
  const force = !!opts.force;
  const key = transcriptKey(parsed.site, parsed.id);
  if (!force) {
    try {
      const bag = await chrome.storage.local.get(key);
      const cached = bag[key];
      if (cached && Date.now() - (cached.fetchedAt || 0) < TRANSCRIPT_CACHE_TTL_MS) {
        let tabId = opts.tabId;
        if (tabId == null) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        return { ok: true, ...cached, tabId: tabId ?? cached.tabId ?? null, cached: true };
      }
    } catch {
      /* ignore */
    }
  }

  if (!force) {
    const inflight = openvidLoadInflight.get(key);
    if (inflight) return inflight;
  }

  const run = (async () => {
    let tabId = opts.tabId;
    if (tabId == null) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      tabId = tab?.id;
    }
    let scraped = await scrapeTranscriptInTab(tabId);
    // Khan hydration can lag the first inject; one more pass after a short wait.
    if (
      parsed.site === 'khan' &&
      (!scraped?.segments?.length && !String(scraped?.youtubeId || '').trim())
    ) {
      await sleep(900);
      scraped = (await scrapeTranscriptInTab(tabId)) || scraped;
    }

    let segments = Array.isArray(scraped?.segments) ? scraped.segments : [];
    let youtubeId = String(scraped?.youtubeId || '').trim();
    let title = String(scraped?.title || '').trim();
    let via = segments.length ? 'page_scrape' : '';
    let code = segments.length ? undefined : 'no_subtitle';

    // TED SPA: in-tab __NEXT_DATA__ may belong to the previous talk — drop mismatches.
    if (parsed.site === 'ted') {
      const scrapedSlug = String(scraped?.slug || '').trim();
      if (scrapedSlug && scrapedSlug !== parsed.id) {
        segments = [];
        youtubeId = '';
        via = '';
        code = 'no_subtitle';
      }
      if (!segments.length) {
        const net = await fetchTedTranscriptByUrl(parsed.url);
        if (net && Array.isArray(net.segments) && net.segments.length) {
          segments = net.segments;
          if (net.youtubeId) youtubeId = net.youtubeId;
          if (net.title) title = net.title;
          via = 'ted_html';
          code = undefined;
        } else if (net?.youtubeId && !youtubeId) {
          youtubeId = net.youtubeId;
          if (net.title) title = net.title;
        }
      }
    }

    // TED / Khan often ship YouTube CC (incl. talk-through video mirrors); pull via temp YT tab.
    if (!segments.length && /^[\w-]{11}$/.test(youtubeId)) {
      try {
        if (await hasYtHostAccess()) {
          const yt = await fetchYtCaptionsViaTempTab(youtubeId);
          if (yt && yt.ok && Array.isArray(yt.segments) && yt.segments.length) {
            segments = yt.segments;
            via = 'youtube_cc';
            code = undefined;
          } else {
            code = (yt && yt.code) || 'no_subtitle';
          }
        } else {
          code = 'yt_permission_denied';
        }
      } catch {
        /* ignore */
      }
    }

    const video = {
      site: parsed.site,
      id: parsed.id,
      url: parsed.url,
      title: title || parsed.id,
      youtubeId: youtubeId || '',
    };
    const record = {
      site: parsed.site,
      id: parsed.id,
      url: parsed.url,
      tabId,
      video,
      segments,
      fetchedAt: Date.now(),
      empty: !segments.length,
      code,
      via: via || undefined,
    };
    if (segments.length) {
      try {
        await chrome.storage.local.set({ [key]: record });
      } catch {
        /* ignore */
      }
    }
    return { ok: true, ...record, cached: false };
  })();

  openvidLoadInflight.set(key, run);
  try {
    return await run;
  } finally {
    openvidLoadInflight.delete(key);
  }
}

export function packageMarkdownFromState(state) {
  return buildOpenvidPackageMarkdown(state || {});
}
