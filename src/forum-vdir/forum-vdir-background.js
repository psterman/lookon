/**
 * Forum virtual directory — service-worker helpers (permissions + inject).
 * Imported by background.js as ES module; also callable from messaging.
 */
import './forum-sites.js';
import './forum-snapshot.js';
import './forum-vdir-core.js';
import './forum-vdir-parse.js';

const Sites = globalThis.LookonForumSites;
const Core = globalThis.LookonForumVdirCore;
const Parse = globalThis.LookonForumVdirParse;

export const FORUM_VDIR_SCRIPT_ID = 'lookon_forum_vdir';
export const FORUM_VDIR_ENABLED_KEY = Sites?.ENABLED_KEY || Core?.ENABLED_KEY || 'lookon_forum_vdir_enabled';
export const FORUM_VDIR_SITE_ENABLED_KEY = Sites?.SITE_ENABLED_KEY || 'lookon_forum_site_enabled_v1';
export const FORUM_VDIR_HOST_ORIGINS = Sites.allOrigins();

const TAB_URL_PATTERNS = Sites.allTabUrlPatterns();

const XHS_SIGNER_SCRIPT_ID = 'lookon-xhs-signer-v1';
const XHS_SIGNER_ORIGINS = ['https://*.xiaohongshu.com/*', 'https://xiaohongshu.com/*'];

const FILES = [
  'src/forum-vdir/forum-sites.js',
  'src/forum-vdir/xhs-cdn.js',
  'src/forum-vdir/forum-snapshot.js',
  'src/forum-vdir/forum-vdir-core.js',
  'src/forum-vdir/forum-vdir-parse.js',
  'src/forum-vdir/forum-vdir-preview.js',
  // Share parse for rail preview video cards (same as sidepanel / 4d4y page embeds).
  'src/forum-video/forum-video-link.js',
  'src/forum-vdir/forum-vdir-rail.js',
  'src/forum-vdir/forum-vdir-panel.js',
  'src/forum-vdir/forum-vdir-page.js',
];

/** @type {{ tabId: number, sourceId: string } | null} */
let activeForumSource = null;

/** Cross-caller gate for signed XHS /feed — sidepanel + rail share this. */
const XHS_FEED_MIN_GAP_MS = 2800;
/** @type {Map<string, Promise<object>>} */
const xhsFeedInflight = new Map();
let xhsFeedLastAt = 0;
let xhsFeedRiskUntil = 0;

function rememberForumSource(tabId, sourceId) {
  const tid = Number(tabId);
  const sid = String(sourceId || '');
  if (!Number.isFinite(tid) || tid < 0 || !sid) return;
  activeForumSource = { tabId: tid, sourceId: sid };
}

async function resolveForumSourceTab(preferredSourceId) {
  const want = String(preferredSourceId || '');
  if (activeForumSource?.tabId != null) {
    if (!want || activeForumSource.sourceId === want) {
      try {
        const tab = await chrome.tabs.get(activeForumSource.tabId);
        if (tab?.id != null) return tab;
      } catch {
        activeForumSource = null;
      }
    }
  }
  // Fallback: active tab in last focused window (legacy path)
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.id != null) {
      try {
        const host = new URL(String(tab.url || '')).hostname;
        if (Sites.isForumHost(host)) return tab;
      } catch {
        /* not a forum tab */
      }
    }
  } catch {
    /* ignore */
  }
  // Sidepanel focus often leaves a non-forum tab "active" — pick any forum tab.
  try {
    const tabs = await chrome.tabs.query({ url: TAB_URL_PATTERNS });
    for (const tab of tabs) {
      if (tab?.id != null) return tab;
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function hasForumVdirHostAccess() {
  try {
    if (await chrome.permissions.contains({ origins: ['https://*/*'] })) return true;
    if (await chrome.permissions.contains({ origins: ['<all_urls>'] })) return true;
    for (const o of FORUM_VDIR_HOST_ORIGINS) {
      if (await chrome.permissions.contains({ origins: [o] })) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export async function ensureForumVdirHosts({ alreadyGranted = false } = {}) {
  if (alreadyGranted || (await hasForumVdirHostAccess())) {
    return { ok: true, granted: true };
  }
  // Prefer sidepanel chrome.permissions.request (keeps user gesture). SW fallback:
  try {
    const granted = !!(await chrome.permissions.request({ origins: FORUM_VDIR_HOST_ORIGINS }));
    return { ok: granted, granted };
  } catch (err) {
    return { ok: false, granted: false, error: String(err?.message || err) };
  }
}

export async function isForumVdirEnabled() {
  try {
    const data = await chrome.storage.local.get(FORUM_VDIR_ENABLED_KEY);
    // Default ON once hosts granted; storage false forces off
    return data[FORUM_VDIR_ENABLED_KEY] !== false;
  } catch {
    return true;
  }
}

export async function setForumVdirEnabled(on) {
  await chrome.storage.local.set({ [FORUM_VDIR_ENABLED_KEY]: !!on });
}

async function forumSitePrefs() {
  try {
    return await chrome.storage.local.get([FORUM_VDIR_ENABLED_KEY, FORUM_VDIR_SITE_ENABLED_KEY]);
  } catch {
    return {};
  }
}

export async function registerForumVdirContentScript() {
  if (!chrome.scripting?.registerContentScripts) return;
  const granted = await hasForumVdirHostAccess().catch(() => false);
  const prefs = await forumSitePrefs();
  const enabledSites = Sites.SITES.filter((site) => Sites.isSiteEnabled(prefs, site.id));
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [FORUM_VDIR_SCRIPT_ID] }).catch(() => {});
  } catch {
    /* ignore */
  }
  if (!granted || !enabledSites.length) return;
  const scripts = [
    {
      id: FORUM_VDIR_SCRIPT_ID,
      matches: enabledSites.flatMap((site) => [...site.origins]),
      js: FILES,
      runAt: 'document_idle',
      persistAcrossSessions: true,
    },
  ];
  try {
    await chrome.scripting.registerContentScripts(scripts);
  } catch {
    /* ignore */
  }
  // MAIN-world document_start — sync before page JS (unlike <script src> inject,
  // this bypasses page CSP and wins the race against the first edith XHR/fetch).
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [XHS_SIGNER_SCRIPT_ID] }).catch(() => {});
    await chrome.scripting.registerContentScripts([{
      id: XHS_SIGNER_SCRIPT_ID,
      matches: XHS_SIGNER_ORIGINS,
      js: ['src/forum-vdir/xhs-signer.js'],
      runAt: 'document_start',
      world: 'MAIN',
      persistAcrossSessions: true,
    }]);
  } catch {
    /* ignore */
  }
  // Inject into already-open tabs of enabled sites only.
  try {
    const tabs = await chrome.tabs.query({ url: TAB_URL_PATTERNS });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      const site = Sites.siteForUrl(tab.url || '');
      if (!site || !Sites.isSiteEnabled(prefs, site.id)) continue;
      try {
        if (site.id === 'xiaohongshu') {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            world: 'MAIN',
            files: ['src/forum-vdir/xhs-signer.js'],
          });
        }
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
}

async function ensureXhsOffscreen() {
  if (!chrome.offscreen?.createDocument || !chrome.runtime?.getContexts) return false;
  const url = chrome.runtime.getURL('offscreen.html');
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [url],
  });
  if (contexts.length) return true;
  try {
    await chrome.offscreen.createDocument({
      url,
      reasons: [chrome.offscreen.Reason.BLOBS],
      justification: 'Fetch Xiaohongshu media and create object URLs for download',
    });
  } catch (e) {
    const after = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [url],
    });
    if (!after.length) throw e;
  }
  return true;
}

function xhsXsecSourceFromUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const q = u.searchParams.get('xsec_source');
    if (q) return q;
    if (u.pathname.includes('/search')) return 'pc_search';
    if (u.pathname.includes('/user/profile')) return 'pc_user';
    if (u.pathname.includes('/explore/') || u.pathname.includes('/discovery/item/')) return 'pc_browse';
  } catch { /* default below */ }
  return 'pc_feed';
}

function xhsSafeFilename(name) {
  return String(name || 'xiaohongshu')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'xiaohongshu';
}

export function bootForumVdirBackground() {
  registerForumVdirContentScript().catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[FORUM_VDIR_ENABLED_KEY] || changes[FORUM_VDIR_SITE_ENABLED_KEY]) {
      registerForumVdirContentScript().catch(() => {});
    }
  });

  if (chrome.permissions?.onAdded) {
    chrome.permissions.onAdded.addListener((perm) => {
      const origins = perm?.origins || [];
      if (origins.some((o) => FORUM_VDIR_HOST_ORIGINS.includes(o))) {
        registerForumVdirContentScript().catch(() => {});
      }
    });
  }
  if (chrome.permissions?.onRemoved) {
    chrome.permissions.onRemoved.addListener((perm) => {
      const origins = perm?.origins || [];
      if (origins.some((o) => FORUM_VDIR_HOST_ORIGINS.includes(o))) {
        registerForumVdirContentScript().catch(() => {});
      }
    });
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    const payload = msg.payload && typeof msg.payload === 'object' ? msg.payload : msg;
    if (msg.type === 'forum-vdir:close-tab') {
      (async () => {
        try {
          const tabId =
            (_sender && _sender.tab && _sender.tab.id) ||
            (await chrome.tabs.query({ active: true, lastFocusedWindow: true }).then((t) =>
              t && t[0] ? t[0].id : null,
            ));
          if (tabId == null) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          await chrome.tabs.remove(tabId);
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({
            ok: false,
            error: String(err && err.message ? err.message : err),
          });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:open-tab') {
      const url = String(payload.url || msg.url || '');
      const active = !!(payload.active ?? msg.active);
      const navigate = !!(payload.navigate ?? msg.navigate);
      if (!/^https?:\/\//i.test(url)) {
        sendResponse({ ok: false, error: 'bad_url' });
        return true;
      }
      try {
        const host = new URL(url).hostname;
        if (!Sites.isForumHost(host)) {
          sendResponse({ ok: false, error: 'host' });
          return true;
        }
      } catch {
        sendResponse({ ok: false, error: 'bad_url' });
        return true;
      }
      (async () => {
        // Prefer the registered forum source tab (sidepanel has no sender.tab).
        if (navigate) {
          const candidates = [];
          try {
            const sourceTab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
            if (sourceTab?.id != null) candidates.push(sourceTab);
          } catch {
            /* ignore */
          }
          if (_sender?.tab?.id != null) candidates.push(_sender.tab);
          try {
            const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
            if (activeTab && activeTab.id != null) candidates.push(activeTab);
          } catch {
            /* ignore */
          }
          const seen = new Set();
          for (const tab of candidates) {
            if (!tab?.id || seen.has(tab.id)) continue;
            seen.add(tab.id);
            const tabHost = (() => {
              try {
                return new URL(String(tab.url || '')).hostname;
              } catch {
                return '';
              }
            })();
            // Reuse only a tab already on the target forum; never hijack
            // a tab showing a different forum.
            if (!tabHost || Sites.siteForHost(tabHost)?.id !== Sites.siteForUrl(url)?.id) continue;
            try {
              const updated = await chrome.tabs.update(tab.id, { url, active: true });
              rememberForumSource(updated?.id ?? tab.id, payload?.sourceId ?? msg.sourceId);
              sendResponse({ ok: true, tabId: updated?.id ?? tab.id, navigated: true });
              return;
            } catch {
              /* try next */
            }
          }
        }
        try {
          const tab = await chrome.tabs.create({ url, active });
          sendResponse({ ok: true, tabId: tab?.id });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:xhs-feed') {
      // List-page / sidepanel XHS download: use the document_start MAIN-world
      // signer on the forum source tab (page content script or sidepanel via
      // resolveForumSourceTab) to read live state or call the feed API.
      const tid = String(payload.tid || msg.tid || '');
      const token = String(payload.token || msg.token || '');
      // Hot comments need a second signed call — NEVER auto-fetch on metrics enrich.
      // Dual callers (rail + sidepanel) + comment/page was kicking web_session on click #2.
      const wantComments = !!(payload.wantComments || msg.wantComments);
      const needBody = !!(payload.needBody || msg.needBody);
      const allowNetwork = payload.allowNetwork !== false && msg.allowNetwork !== false;
      (async () => {
        try {
          // Shared gate across sidepanel + rail so two UIs cannot burst /feed.
          if (Date.now() < xhsFeedRiskUntil) {
            sendResponse({ ok: false, error: 'risk_461' });
            return;
          }
          if (/^[0-9a-f]{24}$/i.test(tid) && xhsFeedInflight.has(tid)) {
            sendResponse(await xhsFeedInflight.get(tid));
            return;
          }
          let tabId = _sender?.tab?.id;
          let tabUrl = _sender?.tab?.url || '';
          if (tabId == null) {
            const sourceTab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
            tabId = sourceTab?.id;
            tabUrl = sourceTab?.url || '';
          }
          if (!/^[0-9a-f]{24}$/i.test(tid) || tabId == null) {
            sendResponse({ ok: false, error: 'bad_request' });
            return;
          }
          // Extension reload / late tabs often miss document_start signer — inject now.
          try {
            await chrome.scripting.executeScript({
              target: { tabId },
              world: 'MAIN',
              files: ['src/forum-vdir/xhs-signer.js'],
            });
          } catch {
            /* page may already have it, or host not injectable */
          }
          const xsecSource = String(payload.xsecSource || '') || xhsXsecSourceFromUrl(tabUrl);
          const runFeed = async () => {
          // Space signed POSTs — second-click logout was from back-to-back /feed(+comment).
          const since = Date.now() - xhsFeedLastAt;
          if (allowNetwork && since > 0 && since < XHS_FEED_MIN_GAP_MS) {
            await new Promise((r) => setTimeout(r, XHS_FEED_MIN_GAP_MS - since));
          }
          const [injected] = await chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            args: [tid, token, xsecSource, wantComments, allowNetwork, needBody],
            func: async (noteId, xsecToken, source, fetchComments, allowNet, needBody) => {
              const api = window.__lookonXhsApi;
              if (!api) return { ok: false, error: 'signer_missing' };
              // Prior soft-open / wind-control often leaves the tab on /404 — feed cannot recover here.
              if (
                /\/404\b/i.test(location.pathname || '') ||
                /error_code=300031/i.test(location.search || '')
              ) {
                return { ok: false, error: 'page_blocked_404' };
              }
              const noteHasStream = (note) => {
                const video = note && note.video;
                if (!video || typeof video !== 'object') return false;
                if (video.consumer && (video.consumer.originVideoKey || video.consumer.origin_video_key)) {
                  return true;
                }
                if (video.media && video.media.stream) return true;
                if (video.mediaV2) return true;
                if (typeof video.url === 'string' && /^https?:\/\//i.test(video.url)) return true;
                const stream = video.media && video.media.stream;
                if (stream && typeof stream === 'object') {
                  for (const list of Object.values(stream)) {
                    if (!Array.isArray(list)) continue;
                    if (list.some((row) => row && (row.masterUrl || row.mediaUrl))) return true;
                  }
                }
                return false;
              };
              const formatFeedFail = (res) => {
                if (res?.error) return String(res.error);
                const code = Number(res?.code);
                const status = Number(res?.status);
                if (code === 461 || status === 461) return 'risk_461';
                if (Number.isFinite(code) && code !== 0 && code !== 200) return 'api_' + code;
                if (Number.isFinite(status) && status) return 'api_' + status;
                return 'feed_failed';
              };
              const readLive = (requireStream) => {
                try {
                  if (!api.findNote) return null;
                  // Metrics need 图文 notes; download still prefers stream-bearing ones.
                  const live = api.findNote(noteId, { requireStream: !!requireStream });
                  if (!live) return null;
                  if (requireStream && !noteHasStream(live)) return null;
                  return live;
                } catch { /* ignore */ }
                return null;
              };
              /** Only when the user already opened this note — never synthesize a cover click. */
              const noteAlreadyOpen = () =>
                location.pathname.includes('/' + noteId) ||
                !!document.querySelector(
                  `.note-detail-mask, #noteContainer, .note-detail [id*="${noteId}"], .note-detail video`,
                );
              const readDomVideoNote = () => {
                if (!noteAlreadyOpen()) return null;
                const video = document.querySelector(
                  '.note-detail-mask video, #noteContainer video, .note-detail video, video',
                );
                const src = [video?.currentSrc, video?.src, video?.querySelector?.('source')?.src]
                  .find((u) => /^https?:\/\//i.test(u || '')) || '';
                if (!src) return null;
                return {
                  noteId,
                  title: document.querySelector('#detail-title, .note-content .title')?.textContent || '',
                  video: { url: src, media: { stream: { h264: [{ masterUrl: src }] } } },
                };
              };
              /** Prefer live cover ?xsec_token= — snapshot URLs go stale and cause feed/404. */
              const tokenFromCover = () => {
                const sel =
                  `a.cover[href*="/explore/${noteId}"], a.cover[href*="/discovery/item/${noteId}"],` +
                  `a[href*="/explore/${noteId}"], a[href*="/discovery/item/${noteId}"]`;
                const anchors = [...document.querySelectorAll(sel)];
                const ordered = [
                  ...anchors.filter((el) => el.classList.contains('cover')),
                  ...anchors,
                ];
                for (const a of ordered) {
                  try {
                    const u = new URL(a.href, location.origin);
                    const t = u.searchParams.get('xsec_token') || '';
                    if (t) {
                      return {
                        token: t,
                        source: u.searchParams.get('xsec_source') || '',
                      };
                    }
                  } catch { /* next */ }
                }
                return { token: '', source: '' };
              };

              /** Spider_XHS / MediaCrawler: hot comments live on comment/page, not /feed. */
              const attachComments = async (note, token) => {
                if (!note || !token || !api.call) return note;
                try {
                  const q = new URLSearchParams({
                    note_id: noteId,
                    cursor: '',
                    top_comment_id: '',
                    image_formats: 'jpg,webp,avif',
                    xsec_token: token,
                  });
                  const cRes = await api.call(
                    '/api/sns/web/v2/comment/page?' + q.toString(),
                    'GET',
                    null,
                  );
                  if (!cRes?.ok) return note;
                  const comments = Array.isArray(cRes.data?.comments)
                    ? cRes.data.comments
                    : [];
                  if (comments.length) note.comments = comments.slice(0, 8);
                } catch { /* comments optional */ }
                return note;
              };

              const pack = async (note, via, token, xsecSource) => {
                const tok = String(token || '');
                // Opt-in only — auto comment/page after every /feed was logging users out.
                if (fetchComments && tok) await attachComments(note, tok);
                // Cache full note so later probes / rail don't fall back to likes-only list cards.
                try {
                  if (note && api.stashNoteCard) api.stashNoteCard(noteId, note);
                } catch {
                  /* ignore */
                }
                // DOM event crosses MAIN → isolated content script (pass plain metrics only).
                try {
                  const interact = note?.interactInfo || note?.interact_info || {};
                  const user = note?.user || note?.userInfo || {};
                  document.documentElement.dispatchEvent(
                    new CustomEvent('lookon-xhs-note-hydrated', {
                      bubbles: true,
                      detail: {
                        noteId,
                        via,
                        token: tok,
                        xsecSource: String(xsecSource || '') || 'pc_feed',
                        title: String(note?.title || note?.displayTitle || ''),
                        desc: String(note?.desc || note?.description || ''),
                        likedCount: interact.likedCount ?? interact.liked_count ?? '',
                        commentCount: interact.commentCount ?? interact.comment_count ?? '',
                        collectedCount:
                          interact.collectedCount ??
                          interact.collected_count ??
                          interact.collectCount ??
                          '',
                        userId: user.userId || user.user_id || '',
                        nickname: user.nickname || user.nickName || '',
                        authorXsecToken: user.xsecToken || user.xsec_token || '',
                        fans: user.fans || user.followerCount || '',
                      },
                    }),
                  );
                } catch {
                  /* ignore */
                }
                return {
                  ok: true,
                  note,
                  via,
                  hasStream: noteHasStream(note),
                  token: tok,
                  xsecSource: String(xsecSource || '') || 'pc_feed',
                };
              };

              // List noteCards usually only ship likedCount (+ maybe desc/stream).
              // Only skip /feed when 评/藏 fields exist (including explicit "0").
              const metricsReady = (n) => {
                if (!n) return false;
                const interact = n.interactInfo || n.interact_info || {};
                const has = (v) => v != null && String(v).trim() !== '';
                if (has(interact.commentCount) || has(interact.comment_count)) return true;
                if (
                  has(interact.collectedCount) ||
                  has(interact.collected_count) ||
                  has(interact.collectCount) ||
                  has(interact.collect_count)
                ) {
                  return true;
                }
                return false;
              };

              // 1) Already hydrated (opened note / harvested XHR with full metrics).
              {
                const harvested =
                  (api.getHarvestedNote && api.getHarvestedNote(noteId)) || null;
                const live = readLive(false);
                const bodyReady = (n) => !needBody || String(n?.desc || n?.description || '').trim().length > 0;
                const candidate =
                  (metricsReady(harvested) && bodyReady(harvested) && harvested) ||
                  (metricsReady(live) && bodyReady(live) && live) ||
                  null;
                if (candidate) {
                  const fromCover = tokenFromCover();
                  const tok =
                    (api.resolveToken &&
                      api.resolveToken(noteId, fromCover.token || xsecToken || '')) ||
                    fromCover.token ||
                    xsecToken ||
                    '';
                  return await pack(
                    candidate,
                    harvested && candidate === harvested ? 'harvest' : 'live',
                    tok,
                    fromCover.source || source || api.guessXsecSource?.() || 'pc_feed',
                  );
                }
                // Dom-only video shell has no interactInfo — still fall through to /feed.
              }

              // 2) Signed /feed — list page works when xsec_token + signer are ready.
              // Do NOT soft-click covers: synthetic navigation hits XHS 300031 /404.
              // 图文 notes have no video stream but still carry interactInfo — return them.
              if (!allowNet) {
                return { ok: false, error: 'local_only' };
              }
              let feedError = '';
              try {
                if (api.waitForX1) await api.waitForX1(4000);
                const fromCover = tokenFromCover();
                const token =
                  (api.resolveToken &&
                    api.resolveToken(noteId, fromCover.token || xsecToken || '')) ||
                  fromCover.token ||
                  xsecToken ||
                  '';
                if (token) {
                  const uri = '/api/sns/web/v1/feed';
                  const body = {
                    source_note_id: noteId,
                    image_formats: ['jpg', 'webp', 'avif'],
                    extra: { need_body_topic: '1' },
                    xsec_source:
                      fromCover.source || source || api.guessXsecSource() || 'pc_feed',
                    xsec_token: token,
                  };
                  const res = await api.call(uri, 'POST', body, body.xsec_source);
                  if (res?.ok) {
                    const items = Array.isArray(res.data?.items) ? res.data.items : [];
                    const item = items[0];
                    const note = item && (item.note_card || item.noteCard);
                    // Align with Spider_XHS get_note_info: any note_card is success.
                    if (note) return await pack(note, 'feed', token, body.xsec_source);
                    feedError = formatFeedFail(res);
                  } else {
                    feedError = formatFeedFail(res);
                  }
                } else {
                  feedError = 'missing_xsec_token';
                }
              } catch (e) {
                feedError = String(e?.message || e || 'feed_exception');
              }

              return { ok: false, error: feedError || 'hydrate_failed' };
            },
          });
          const result = injected?.result || { ok: false, error: 'no_result' };
          if (allowNetwork) xhsFeedLastAt = Date.now();
          const err = String(result?.error || '');
          if (/risk_461|api_461|\b461\b|page_blocked_404|300031/i.test(err)) {
            xhsFeedRiskUntil = Date.now() + 90_000;
          }
          return result;
          };
          const pending = runFeed().finally(() => xhsFeedInflight.delete(tid));
          xhsFeedInflight.set(tid, pending);
          sendResponse(await pending);
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:xhs-user') {
      // Slow path for 粉丝: fetch author profile HTML (MediaCrawler-style) without
      // navigating the explore tab. Click-only from sidepanel; never burst.
      const userId = String(payload.userId || msg.userId || '');
      const token = String(payload.token || msg.token || '');
      (async () => {
        try {
          let tabId = _sender?.tab?.id;
          if (tabId == null) {
            const sourceTab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
            tabId = sourceTab?.id;
          }
          if (!/^[0-9a-f]{24}$/i.test(userId) || tabId == null) {
            sendResponse({ ok: false, error: 'bad_request' });
            return;
          }
          try {
            await chrome.scripting.executeScript({
              target: { tabId },
              world: 'MAIN',
              files: ['src/forum-vdir/xhs-signer.js'],
            });
          } catch {
            /* page may already have it */
          }
          const xsecSource = String(payload.xsecSource || msg.xsecSource || 'pc_feed') || 'pc_feed';
          const [injected] = await chrome.scripting.executeScript({
            target: { tabId },
            world: 'MAIN',
            args: [userId, token, xsecSource],
            func: async (uid, xsecToken, source) => {
              if (
                /\/404\b/i.test(location.pathname || '') ||
                /error_code=300031/i.test(location.search || '')
              ) {
                return { ok: false, error: 'page_blocked_404' };
              }
              const countLabel = (raw) => {
                const s = String(raw ?? '')
                  .replace(/\s+/g, '')
                  .trim();
                if (!s || s === '0' || s === '0.0') return '';
                return /[\d]/.test(s) ? s : '';
              };
              const unwrap = (value, depth = 0) => {
                if (!value || typeof value !== 'object' || depth > 4) return value;
                if ('value' in value && Object.keys(value).length <= 3) {
                  try {
                    return unwrap(value.value, depth + 1);
                  } catch {
                    return value;
                  }
                }
                return value;
              };
              const fansFromInteractions = (list) => {
                if (!Array.isArray(list)) return '';
                for (const item of list) {
                  const row = unwrap(item) || {};
                  if (String(row.type || '') === 'fans') {
                    return countLabel(row.count ?? row.value ?? '');
                  }
                }
                return '';
              };
              const fansFromState = (stateRaw) => {
                const state = unwrap(stateRaw) || {};
                const page =
                  unwrap(state.userPageData) ||
                  unwrap(unwrap(state.user)?.userPageData) ||
                  unwrap(state.user) ||
                  state;
                const fans =
                  fansFromInteractions(page?.interactions) ||
                  countLabel(
                    page?.fans ||
                      page?.followerCount ||
                      unwrap(page?.basicInfo)?.fans ||
                      '',
                  );
                const basic = unwrap(page?.basicInfo || page?.userBasicInfo || page) || {};
                return {
                  fans,
                  nickname: String(
                    basic.nickname || basic.nickName || basic.name || '',
                  ).trim(),
                };
              };
              const parseStateText = (text) => {
                const src = String(text || '');
                const m =
                  src.match(/__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*(?:;|<\/script>)/) ||
                  src.match(/__INITIAL_STATE__\s*=\s*(\{[\s\S]*)/);
                if (!m) return null;
                let json = m[1]
                  .replace(/undefined/g, 'null')
                  .replace(/:\s*Null\b/g, ':null');
                // Truncate trailing junk after balanced object if needed.
                try {
                  return JSON.parse(json);
                } catch {
                  /* fall through */
                }
                let depth = 0;
                let end = -1;
                for (let i = 0; i < json.length; i++) {
                  const ch = json[i];
                  if (ch === '{') depth += 1;
                  else if (ch === '}') {
                    depth -= 1;
                    if (depth === 0) {
                      end = i + 1;
                      break;
                    }
                  }
                }
                if (end > 0) {
                  try {
                    return JSON.parse(json.slice(0, end));
                  } catch {
                    return null;
                  }
                }
                return null;
              };

              // 1) Already on this author's profile — read live state (no fetch).
              try {
                if (location.pathname.includes(`/user/profile/${uid}`) && window.__INITIAL_STATE__) {
                  const live = fansFromState(window.__INITIAL_STATE__);
                  if (live.fans) return { ok: true, via: 'live', ...live, userId: uid };
                }
              } catch {
                /* ignore */
              }

              // 2) MediaCrawler-style: GET profile HTML with page cookies (no tab navigate).
              const q = new URLSearchParams();
              if (xsecToken) q.set('xsec_token', xsecToken);
              if (source) q.set('xsec_source', source);
              const path = `/user/profile/${uid}${q.toString() ? `?${q}` : ''}`;
              const url = `${location.origin}${path}`;
              let html = '';
              try {
                const res = await fetch(url, {
                  credentials: 'include',
                  headers: { Accept: 'text/html' },
                  redirect: 'follow',
                });
                if (res.status === 461) return { ok: false, error: 'risk_461' };
                if (!res.ok) return { ok: false, error: `http_${res.status}` };
                html = await res.text();
              } catch (e) {
                return { ok: false, error: String(e?.message || e || 'fetch_failed') };
              }
              if (/error_code=300031|你访问的页面不见了/i.test(html)) {
                return { ok: false, error: 'page_blocked_404' };
              }
              const state = parseStateText(html);
              if (!state) return { ok: false, error: 'no_state' };
              const parsed = fansFromState(state);
              if (!parsed.fans) return { ok: false, error: 'no_fans' };
              return { ok: true, via: 'html', ...parsed, userId: uid };
            },
          });
          sendResponse(injected?.result || { ok: false, error: 'no_result' });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:xhs-download') {
      // Fetch media in the offscreen document (extension host permissions,
      // CDN node rotation, length check) and save via chrome.downloads.
      const urls = Array.isArray(payload.urls)
        ? payload.urls.filter((u) => /^https:\/\//i.test(u || ''))
        : [];
      const filename = xhsSafeFilename(payload.filename || 'xiaohongshu.mp4');
      const noteTid = String(payload.tid || msg.tid || '');
      const emitDlProgress = (partial) => {
        chrome.runtime
          .sendMessage({
            type: 'forum-vdir:xhs-download-progress',
            tid: noteTid,
            ...partial,
          })
          .catch(() => {});
      };
      if (!urls.length && !(Array.isArray(payload.textFiles) && payload.textFiles.length)) {
        sendResponse({ ok: false, error: 'no_candidates' });
        return true;
      }
      (async () => {
        let objectUrl = '';
        try {
          emitDlProgress({ phase: 'fetch', pct: 15 });
          if (!(await ensureXhsOffscreen())) {
            emitDlProgress({ phase: 'error', pct: 100 });
            sendResponse({ ok: false, error: 'offscreen_unavailable' });
            return;
          }
          const r = await chrome.runtime.sendMessage({
            channel: 'lookon-xhs-offscreen',
            action: 'fetch-media',
            urls,
            rounds: 2,
            zip: String(filename).toLowerCase().endsWith('.zip'),
            textFiles: Array.isArray(payload.textFiles) ? payload.textFiles : [],
          });
          if (!r?.ok || !r.objectUrl) {
            emitDlProgress({ phase: 'error', pct: 100 });
            sendResponse({ ok: false, error: r?.error || 'fetch_failed', tried: r?.tried || urls.length });
            return;
          }
          objectUrl = r.objectUrl;
          emitDlProgress({ phase: 'save', pct: 55 });
          const downloadId = await chrome.downloads.download({
            url: objectUrl,
            filename,
            saveAs: false,
            conflictAction: 'uniquify',
          });
          // Track chrome.downloads bytes until complete.
          let settled = false;
          const finish = (phase) => {
            if (settled) return;
            settled = true;
            emitDlProgress({ phase, pct: 100, downloadId });
            try {
              chrome.downloads.onChanged.removeListener(onChanged);
            } catch {
              /* ignore */
            }
          };
          const onChanged = (delta) => {
            if (delta.id !== downloadId) return;
            const state = delta.state?.current;
            const received = Number(delta.bytesReceived?.current);
            const total = Number(delta.totalBytes?.current);
            if (Number.isFinite(received) && Number.isFinite(total) && total > 0) {
              const pct = Math.max(55, Math.min(99, Math.round(55 + (received / total) * 40)));
              emitDlProgress({ phase: 'save', pct, downloadId });
            }
            if (state === 'complete') finish('done');
            else if (state === 'interrupted') finish('error');
          };
          try {
            chrome.downloads.onChanged.addListener(onChanged);
          } catch {
            /* ignore */
          }
          // Fallback done if onChanged never fires (some Chromium builds).
          setTimeout(() => finish('done'), 8000);
          setTimeout(() => {
            chrome.runtime.sendMessage({
              channel: 'lookon-xhs-offscreen',
              action: 'revoke',
              url: objectUrl,
            }).catch(() => {});
          }, 120000);
          sendResponse({ ok: true, downloadId, size: r.size, source: r.source });
        } catch (err) {
          emitDlProgress({ phase: 'error', pct: 100 });
          if (objectUrl) {
            chrome.runtime.sendMessage({ channel: 'lookon-xhs-offscreen', action: 'revoke', url: objectUrl }).catch(() => {});
          }
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:ensure-hosts') {
      ensureForumVdirHosts()
        .then(async (r) => {
          if (r.granted) {
            await setForumVdirEnabled(true);
            await registerForumVdirContentScript();
          }
          sendResponse(r);
        })
        .catch((err) => sendResponse({ ok: false, granted: false, error: String(err) }));
      return true;
    }
    if (msg.type === 'forum-vdir:status') {
      Promise.all([hasForumVdirHostAccess(), isForumVdirEnabled()])
        .then(([granted, enabled]) => sendResponse({ ok: true, granted, enabled }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    if (msg.type === 'forum-vdir:set-enabled') {
      const on = !!(payload.enabled ?? msg.enabled);
      const alreadyGranted = !!(payload.alreadyGranted ?? msg.alreadyGranted);
      (async () => {
        if (on) {
          const r = await ensureForumVdirHosts({ alreadyGranted });
          if (!r.granted) {
            sendResponse({ ok: false, granted: false });
            return;
          }
        }
        await setForumVdirEnabled(on);
        await registerForumVdirContentScript();
        sendResponse({ ok: true, enabled: on, granted: await hasForumVdirHostAccess() });
      })().catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }
    if (msg.type === 'forum-vdir:register') {
      registerForumVdirContentScript()
        .then(async () =>
          sendResponse({
            ok: true,
            granted: await hasForumVdirHostAccess(),
            enabled: await isForumVdirEnabled(),
          }),
        )
        .catch((err) => sendResponse({ ok: false, error: String(err) }));
      return true;
    }
    if (msg.type === 'forum-vdir:focus-sidepanel') {
      // MUST open in the same user-gesture turn — no await before sidePanel.open.
      const tab = _sender && _sender.tab;
      // openSidepanelDirectory sends { payload: snap }; listener may already unwrap it.
      const snap =
        payload && Array.isArray(payload.threads)
          ? payload
          : msg.payload && Array.isArray(msg.payload.threads)
            ? msg.payload
            : null;
      if (snap && typeof snap === 'object' && Array.isArray(snap.threads)) {
        try {
          const area = chrome.storage.session || chrome.storage.local;
          area.set({ lookon_forum_vdir_snapshot: snap }).catch(() => {});
        } catch {
          /* ignore */
        }
        try {
          chrome.runtime
            .sendMessage({ type: 'forum-vdir:snapshot', payload: snap, focus: true })
            .catch(() => {});
        } catch {
          /* ignore */
        }
      }
      try {
        chrome.storage.local.set({ lookon_forum_vdir_focus: Date.now() }).catch(() => {});
      } catch {
        /* ignore */
      }
      if (!tab || tab.id == null) {
        sendResponse({ ok: false, error: 'no_tab' });
        return true;
      }
      const opts =
        tab.windowId != null ? { windowId: tab.windowId, tabId: tab.id } : { tabId: tab.id };
      try {
        chrome.sidePanel
          .open(opts)
          .then(() => sendResponse({ ok: true, opened: true }))
          .catch((err) =>
            sendResponse({ ok: false, error: String(err?.message || err || 'sidepanel_open_failed') }),
          );
      } catch (err) {
        sendResponse({ ok: false, error: String(err?.message || err || 'sidepanel_open_failed') });
      }
      return true;
    }
    if (msg.type === 'forum-vdir:snapshot') {
      // Track which content-script instance owns the live directory.
      if (_sender?.tab?.id != null && payload?.sourceId) {
        rememberForumSource(_sender.tab.id, payload.sourceId);
      } else if (_sender?.tab?.id != null && msg.payload?.sourceId) {
        rememberForumSource(_sender.tab.id, msg.payload.sourceId);
      }
      // Sidepanel listens via runtime.onMessage + storage; ack only.
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'forum-vdir:preview-patch') {
      if (_sender?.tab?.id != null && (payload?.sourceId || msg.sourceId)) {
        rememberForumSource(_sender.tab.id, payload?.sourceId || msg.sourceId);
      }
      // Fan-out to sidepanel (and any other extension pages).
      try {
        chrome.runtime
          .sendMessage({
            type: 'forum-vdir:preview-patch',
            sourceId: payload?.sourceId ?? msg.sourceId,
            rev: payload?.rev ?? msg.rev,
            pageUrl: payload?.pageUrl ?? msg.pageUrl,
            mode: payload?.mode ?? msg.mode,
            at: payload?.at ?? msg.at,
            updates: payload?.updates ?? msg.updates,
            payload: payload && typeof payload === 'object' ? payload : msg,
          })
          .catch(() => {});
      } catch {
        /* ignore */
      }
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'forum-vdir:register-source') {
      if (_sender?.tab?.id != null) {
        rememberForumSource(_sender.tab.id, payload?.sourceId ?? msg.sourceId);
      }
      sendResponse({ ok: true });
      return true;
    }
    if (msg.type === 'forum-vdir:pull-snapshot') {
      (async () => {
        try {
          const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          const tabs = active && Sites.siteForUrl(active.url || '') ? [active] : [];
          let best = null;
          for (const tab of tabs) {
            if (tab.id == null) continue;
            try {
              const r = await chrome.tabs.sendMessage(tab.id, { type: 'forum-vdir:get-snapshot' });
              if (r && r.ok && r.payload && Array.isArray(r.payload.threads)) {
                if (!best || r.payload.threads.length > (best.threads?.length || 0)) {
                  best = { ...r.payload, tabId: tab.id };
                }
              }
            } catch {
              /* tab may not be a list page */
            }
          }
          if (best) {
            try {
              const area = chrome.storage.session || chrome.storage.local;
              await area.set({ lookon_forum_vdir_snapshot: best });
            } catch {
              /* ignore */
            }
            try {
              const wantFocus = !!(payload.focus ?? msg.focus);
              chrome.runtime
                .sendMessage({
                  type: 'forum-vdir:snapshot',
                  payload: best,
                  focus: wantFocus,
                })
                .catch(() => {});
            } catch {
              /* ignore */
            }
            sendResponse({ ok: true, count: best.threads.length });
            return;
          }
          sendResponse({ ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:load-more') {
      // Forward to the registered forum source tab (not merely last-focused).
      (async () => {
        try {
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const pages = Math.max(
            1,
            Math.min(5, Number(payload.pages ?? msg.pages) || 3),
          );
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:load-more',
            pages,
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:simulate-day') {
      (async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const r = await chrome.tabs.sendMessage(tab.id, { type: 'forum-vdir:simulate-day' });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:mark-read' || msg.type === 'forum-vdir:toggle-later') {
      (async () => {
        try {
          // Sidepanel focus makes the active tab unreliable — resolve the forum source.
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const tid = String(payload?.tid ?? msg.tid ?? '').trim();
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: msg.type,
            tid,
            payload: { tid },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:clear-resume') {
      (async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const tid = String(payload?.tid ?? msg.tid ?? '').trim();
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:clear-resume',
            tid,
            payload: { tid },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:nav') {
      (async () => {
        try {
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const action = String(payload?.action ?? msg.action ?? '').trim();
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:nav',
            action,
            payload: { action },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:jump') {
      (async () => {
        try {
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const mode = String(payload?.mode ?? msg.mode ?? 'page');
          const tid = String(payload?.tid ?? msg.tid ?? '').trim();
          const url = String(payload?.url ?? msg.url ?? '').trim();
          const valueRaw = payload?.value ?? msg.value;
          const value =
            mode === 'tid' || mode === 'note'
              ? tid || String(valueRaw || '')
              : Math.max(1, Number(valueRaw) || 0);
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:jump',
            mode,
            value,
            tid: tid || (mode === 'tid' || mode === 'note' ? String(value) : ''),
            url,
            payload: {
              mode,
              value,
              tid: tid || (mode === 'tid' || mode === 'note' ? String(value) : ''),
              url,
            },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:search') {
      (async () => {
        try {
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const srchtxt = String(payload?.srchtxt ?? msg.srchtxt ?? '').trim();
          const srchuname = String(payload?.srchuname ?? msg.srchuname ?? '').trim();
          const srchtype = String(payload?.srchtype ?? msg.srchtype ?? '').trim();
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:search',
            srchtxt,
            srchuname,
            srchtype,
            payload: { srchtxt, srchuname, srchtype },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:add-friend') {
      (async () => {
        try {
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const uid = String(payload?.uid ?? msg.uid ?? '').trim();
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:add-friend',
            uid,
            payload: { uid },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:daily-checkin') {
      (async () => {
        try {
          const prefs = await forumSitePrefs();
          if (!Sites.isSiteEnabled(prefs, 'v2ex')) {
            sendResponse({ ok: false, error: 'site_disabled', code: 'site_disabled' });
            return;
          }
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          // Only forward to a V2EX tab — never fire mission on HiPDA.
          let host = '';
          try {
            host = new URL(String(tab.url || '')).hostname;
          } catch {
            host = '';
          }
          if (Sites.siteForHost(host)?.id !== 'v2ex') {
            sendResponse({ ok: false, error: 'not_v2ex', code: 'not_v2ex' });
            return;
          }
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:daily-checkin',
            payload: {},
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:prefetch-previews') {
      (async () => {
        try {
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const tids = Array.isArray(payload?.tids ?? msg.tids) ? payload?.tids ?? msg.tids : [];
          const requestId = String(payload?.requestId ?? msg.requestId ?? '');
          const priority = String(payload?.priority ?? msg.priority ?? 'viewport');
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:prefetch-previews',
            tids,
            requestId,
            priority,
            payload: { tids, requestId, priority },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
    if (msg.type === 'forum-vdir:cancel-prefetch') {
      (async () => {
        try {
          const tab = await resolveForumSourceTab(payload?.sourceId ?? msg.sourceId);
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'no_tab' });
            return;
          }
          const requestId = String(payload?.requestId ?? msg.requestId ?? '');
          const allLow = !!(payload?.allLow ?? msg.allLow);
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:cancel-prefetch',
            requestId,
            allLow,
            payload: { requestId, allLow },
          });
          sendResponse(r || { ok: false });
        } catch (err) {
          sendResponse({ ok: false, error: String(err?.message || err) });
        }
      })();
      return true;
    }
  });
}
