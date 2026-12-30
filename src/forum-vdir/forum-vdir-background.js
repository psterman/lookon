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

const FILES = [
  'src/forum-vdir/forum-sites.js',
  'src/forum-vdir/forum-snapshot.js',
  'src/forum-vdir/forum-vdir-core.js',
  'src/forum-vdir/forum-vdir-parse.js',
  'src/forum-vdir/forum-vdir-preview.js',
  'src/forum-vdir/forum-vdir-rail.js',
  'src/forum-vdir/forum-vdir-panel.js',
  'src/forum-vdir/forum-vdir-page.js',
];

/** @type {{ tabId: number, sourceId: string } | null} */
let activeForumSource = null;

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
  try {
    await chrome.scripting.registerContentScripts([
      {
        id: FORUM_VDIR_SCRIPT_ID,
        matches: enabledSites.flatMap((site) => [...site.origins]),
        js: FILES,
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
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
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES });
      } catch {
        /* ignore */
      }
    }
  } catch {
    /* ignore */
  }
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
          const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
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
          const value = Math.max(1, Number(payload?.value ?? msg.value) || 0);
          const r = await chrome.tabs.sendMessage(tab.id, {
            type: 'forum-vdir:jump',
            mode,
            value,
            payload: { mode, value },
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
