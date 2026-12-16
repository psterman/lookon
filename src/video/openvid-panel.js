/**
 * TED / Khan / open-course sidepanel: auto digest when transcript is available.
 */

import {
  OPENVID_DIGEST_TOKEN,
  isOpenvidUrl,
  parseOpenvidUrl,
  normalizeOverview,
  overviewToMarkdown,
  segmentsToTranscriptText,
  secondsToTimestamp,
} from './openvid-core.js';
import {
  videoNotesKey,
  addNoteForVideo,
  loadNotesBag,
  deleteNoteForVideo,
  paintNotesList,
  renderNoSubtitleEmptyHtml,
  bindNoSubtitleEmpty,
  escapeHtml,
} from './video-transcript-panel.js';

let state = null;
let lastAutoDigestKey = '';
export const OPENVID_AUTO_DIGEST_KEY = 'lookon_openvid_auto_digest';
export const OPENVID_SUB_CATALOG_KEY = 'lookon_openvid_sub_catalog';
let autoDigestOn = true;
let subCatalogOn = true;
let activeSegIndex = -1;
/** @type {ReturnType<typeof setInterval> | 0} */
let followTimer = 0;

/** @type {null | {
 *  sendAsk: (q: string, opts?: object) => void,
 *  t: (k: string, vars?: object) => string,
 *  toast: (msg: string) => void,
 *  hidePageTip?: () => void,
 * }} */
let apiRef = null;

function el(id) {
  return document.getElementById(id);
}

function send(type, payload) {
  return chrome.runtime.sendMessage({ type, payload });
}

export function getOpenvidState() {
  return state;
}

export function getOpenvidTranscriptText() {
  if (!state?.segments?.length) return '';
  return segmentsToTranscriptText(state.segments);
}

export function setOpenvidOverviewFromAnswer(raw) {
  if (!state) {
    state = {
      url: '',
      tabId: null,
      video: {},
      segments: [],
      overview: null,
    };
  }
  const overview = normalizeOverview(raw, state.segments || []);
  if (!overview) return null;
  state = { ...state, overview };
  return overview;
}

export function formatOpenvidOverviewMarkdown(overview, video) {
  const ov = overview || state?.overview;
  const v = video || state?.video || {};
  if (!ov) return '';
  return overviewToMarkdown(ov, { pageUrl: v.url || state?.url || '', includeLinks: true });
}

export function isOpenvidAutoDigestOn() {
  return !!autoDigestOn;
}

function setStatus(text, tone = '') {
  const status = el('openvidStatus');
  if (!status) return;
  const msg = String(text || '').trim();
  if (!msg || tone !== 'err') {
    status.hidden = true;
    status.textContent = '';
    status.removeAttribute('data-tone');
    return;
  }
  status.textContent = msg;
  status.dataset.tone = tone || '';
  status.hidden = false;
}

function paintDrawerVisibility(on) {
  const drawer = el('openvidDrawer');
  if (drawer) drawer.hidden = !on;
  paintCatalogToggle();
}

function paintSummary() {
  const sum = el('openvidSubsSummary');
  if (!sum) return;
  if (!state?.segments?.length) {
    sum.textContent = apiRef?.t('vidSubsIdle') || '字幕目录 · 待命';
    return;
  }
  const site = String(state.video?.site || '').toUpperCase() || 'OPEN';
  sum.textContent =
    apiRef?.t('vidSubSummary', { n: state.segments.length }) ||
    `字幕 · ${state.segments.length} 条 · ${site}`;
}

function paintAutoToggle() {
  const chk = el('chkOpenvidAutoDigest');
  const wrap = el('openvidAutoWrap');
  if (chk) chk.checked = !!autoDigestOn;
  const tip = autoDigestOn
    ? apiRef?.t('biliAutoDigestOn') || '已开启：下次进入自动总结'
    : apiRef?.t('biliAutoDigestOff') || '已关闭自动总结';
  if (wrap) {
    wrap.title = tip;
    wrap.setAttribute('aria-label', tip);
    wrap.classList.toggle('is-on', !!autoDigestOn);
  }
  if (chk) chk.setAttribute('aria-label', tip);
}

function paintCatalogToggle() {
  const chk = el('chkOpenvidCatalog');
  const wrap = el('openvidCatalogWrap');
  const drawer = el('openvidDrawer');
  const show = !!(drawer && !drawer.hidden);
  if (wrap) wrap.hidden = !show;
  if (chk) chk.checked = !!subCatalogOn;
  const tip = subCatalogOn
    ? apiRef?.t('openvidCatalogOn') || '已开启页内字幕目录：悬停展开列表'
    : apiRef?.t('openvidCatalogOff') || '已关闭页内字幕目录';
  if (wrap) {
    wrap.title = tip;
    wrap.setAttribute('aria-label', tip);
  }
  if (chk) chk.setAttribute('aria-label', tip);
  const details = el('openvidSubsDetails');
  if (details) details.classList.toggle('is-catalog-off', !subCatalogOn);
  apiRef?.syncLogDayBarVisibility?.();
}

async function loadPrefs() {
  try {
    const data = await chrome.storage.local.get([
      OPENVID_AUTO_DIGEST_KEY,
      OPENVID_SUB_CATALOG_KEY,
    ]);
    if (data[OPENVID_AUTO_DIGEST_KEY] === false) autoDigestOn = false;
    else if (data[OPENVID_AUTO_DIGEST_KEY] === true) autoDigestOn = true;
    if (data[OPENVID_SUB_CATALOG_KEY] === false) subCatalogOn = false;
    else if (data[OPENVID_SUB_CATALOG_KEY] === true) subCatalogOn = true;
  } catch {
    /* ignore */
  }
  paintAutoToggle();
  paintCatalogToggle();
}

async function setAutoDigestPref(on) {
  autoDigestOn = !!on;
  paintAutoToggle();
  try {
    await chrome.storage.local.set({ [OPENVID_AUTO_DIGEST_KEY]: autoDigestOn });
  } catch {
    /* ignore */
  }
  apiRef?.toast?.(
    autoDigestOn
      ? apiRef.t('biliAutoDigestOn') || '已开启：下次进入自动总结'
      : apiRef.t('biliAutoDigestOff') || '已关闭自动总结',
  );
}

async function setSubCatalogPref(on) {
  subCatalogOn = !!on;
  paintCatalogToggle();
  try {
    await chrome.storage.local.set({ [OPENVID_SUB_CATALOG_KEY]: subCatalogOn });
  } catch {
    /* ignore */
  }
  apiRef?.toast?.(
    subCatalogOn
      ? apiRef.t('openvidCatalogOn') || '已开启页内字幕目录：悬停展开列表'
      : apiRef.t('openvidCatalogOff') || '已关闭页内字幕目录',
  );
  apiRef?.syncLogDayBarVisibility?.();
}

function runDigest({ auto = false } = {}) {
  if (!apiRef?.sendAsk) return;
  if (!state?.segments?.length) {
    if (!auto) {
      setStatus('');
      const details = el('openvidSubsDetails');
      if (details) details.open = true;
      paintSegments();
      paintNotesVisibility();
      apiRef?.toast?.(apiRef.t('openvidNoSubtitle') || '没有字幕，无法总结');
    }
    return;
  }
  const key = digestKey(state);
  if (auto) {
    if (!key || key === lastAutoDigestKey) return;
    lastAutoDigestKey = key;
  }
  apiRef.sendAsk(OPENVID_DIGEST_TOKEN, {
    auto: !!auto,
    silentUser: !!auto,
    userLabel: apiRef.t('tplOpenvidDigest') || '公开课概览',
    openvidTranscript: true,
    skipHostEnsure: true,
    doneKey: auto && key ? `openvid:${key}` : undefined,
  });
}

function digestKey(st) {
  const v = st?.video || {};
  return `${v.site || ''}:${v.id || ''}`;
}

function openvidVideoKey() {
  const v = state?.video || {};
  if (!v.site || !v.id) return '';
  return videoNotesKey('openvid', `${v.site}:${v.id}`);
}

async function refreshNotesUi() {
  const key = openvidVideoKey();
  const listEl = el('openvidNotesList');
  if (!key) {
    paintNotesList(listEl, [], () => {}, () => {});
    return;
  }
  const bag = await loadNotesBag();
  const notes = bag[key] || [];
  paintNotesList(
    listEl,
    notes,
    (n) => {
      seekTo(n.t);
    },
    async (id) => {
      await deleteNoteForVideo(key, id);
      refreshNotesUi().catch(() => {});
    },
  );
}

async function seekTo(seconds) {
  const tabId = state?.tabId;
  if (tabId == null) return;
  try {
    await send('openvid_seek', { tabId, seconds });
  } catch {
    /* ignore */
  }
}

async function hasHostsQuiet() {
  try {
    const st = await send('openvid_hosts_status');
    return !!(st && st.granted);
  } catch {
    return false;
  }
}

async function ensureHostsFromPanel() {
  const st = await send('openvid_hosts_ensure');
  const ok = !!(st && st.granted);
  // TED/Khan often need YouTube CC fallback — request YT hosts in the same gesture.
  if (ok) {
    try {
      await send('yt_hosts_enable', {});
    } catch {
      /* optional */
    }
  }
  return ok;
}

async function loadTranscript({ force = false, quiet = false } = {}) {
  const url = state?.url || '';
  if (!isOpenvidUrl(url)) return null;
  if (!quiet) setStatus('');
  try {
    const out = await send('openvid_load', {
      url,
      tabId: state?.tabId,
      force: !!force,
    });
    if (!out || !out.ok) {
      if (!quiet) {
        const needYt =
          out?.code === 'yt_permission_denied' ||
          (!!out?.video?.youtubeId && out?.code === 'no_subtitle');
        if (needYt) {
          setStatus(
            apiRef?.t('openvidNeedYtPerm') ||
              '未读到页内字幕；请授权 YouTube 后重试（公开课常用 YT 字幕）',
            'err',
          );
        } else {
          setStatus('');
        }
      }
      paintSummary();
      paintSegments();
      paintNotesVisibility();
      return null;
    }
    state = {
      url: out.url || url,
      tabId: out.tabId ?? state?.tabId ?? null,
      video: out.video || {},
      segments: Array.isArray(out.segments) ? out.segments : [],
      overview: state?.overview || null,
    };
    if (!state.segments.length) {
      if (!quiet) {
        const needYt =
          out?.code === 'yt_permission_denied' ||
          (!!out?.video?.youtubeId && out?.code === 'no_subtitle');
        if (needYt) {
          setStatus(
            apiRef?.t('openvidNeedYtPerm') ||
              '未读到页内字幕；请授权 YouTube 后重试（公开课常用 YT 字幕）',
            'err',
          );
        } else {
          setStatus('');
        }
      }
    } else {
      setStatus('');
    }
    paintSummary();
    paintSegments();
    paintNotesVisibility();
    refreshNotesUi().catch(() => {});
    return state;
  } catch {
    if (!quiet) setStatus(apiRef?.t('openvidNoSubtitle') || '读取失败', 'err');
    paintSegments();
    return null;
  }
}

function paintNotesVisibility() {
  // Notes live in the right-click popover — never inline in the drawer.
  const notes = el('openvidNotes');
  if (notes) notes.hidden = false;
}

function hideOpenvidNotesPop() {
  const pop = el('openvidNotesPop');
  if (pop) pop.hidden = true;
  const ctx = el('openvidNotesCtx');
  if (ctx) ctx.hidden = true;
}

function ensureOpenvidNotesCtx() {
  let ctx = el('openvidNotesCtx');
  if (ctx) return ctx;
  ctx = document.createElement('div');
  ctx.id = 'openvidNotesCtx';
  ctx.className = 'bili-notes-ctx';
  ctx.hidden = true;
  ctx.innerHTML = `
    <button type="button" data-act="add-stamp">${apiRef?.t('vidNoteAdd') || '记忆播放点'}</button>
    <button type="button" data-act="manage-notes">${apiRef?.t('vidNotesManage') || '管理记忆播放点'}</button>
  `;
  document.body.appendChild(ctx);
  ctx.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const act = btn.getAttribute('data-act');
    ctx.hidden = true;
    if (act === 'add-stamp') await addOpenvidStampFromContext();
    else if (act === 'manage-notes') openOpenvidNotesPop();
  });
  return ctx;
}

async function currentSeconds() {
  const tabId = state?.tabId;
  if (tabId == null) return 0;
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'openvid_rail_time' });
    const t = Number(res?.t);
    return Number.isFinite(t) && t >= 0 ? t : 0;
  } catch {
    return 0;
  }
}

async function addOpenvidStampFromContext() {
  const key = openvidVideoKey();
  if (!key) {
    apiRef?.toast?.(apiRef?.t('vidNoVideo') || '无法识别视频');
    return;
  }
  const t = await currentSeconds();
  const segs = state?.segments || [];
  let text = '';
  for (const s of segs) {
    if (Number(s.from) <= t) text = String(s.content || '').trim();
    else break;
  }
  if (!text) text = apiRef?.t('vidStampDefault') || '进度标记';
  await addNoteForVideo(key, { t, text: text.slice(0, 500) });
  apiRef?.toast?.(
    (apiRef?.t('vidStampAdded') || '已加记忆播放点 {t}').replace('{t}', secondsToTimestamp(t)),
  );
  refreshNotesUi().catch(() => {});
}

function openOpenvidNotesPop(anchor) {
  const pop = el('openvidNotesPop');
  if (!pop) return;
  refreshNotesUi().catch(() => {});
  pop.hidden = false;
  const rect =
    anchor && typeof anchor.getBoundingClientRect === 'function'
      ? anchor.getBoundingClientRect()
      : null;
  const pad = 10;
  let left = rect ? rect.left : Math.max(pad, window.innerWidth / 2 - 180);
  let top = rect ? rect.bottom + 8 : Math.max(pad, window.innerHeight * 0.2);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
  requestAnimationFrame(() => {
    const box = pop.getBoundingClientRect();
    if (box.right > window.innerWidth - pad) {
      pop.style.left = `${Math.round(window.innerWidth - box.width - pad)}px`;
    }
    if (box.bottom > window.innerHeight - pad) {
      pop.style.top = `${Math.round(Math.max(pad, window.innerHeight - box.height - pad))}px`;
    }
  });
}

function applyImportedSegments(segs) {
  const list = Array.isArray(segs) ? segs : [];
  if (!list.length) return;
  if (!state) {
    state = { url: '', tabId: null, video: {}, segments: [], overview: null };
  }
  state = { ...state, segments: list.slice(0, 10000), overview: null };
  paintSummary();
  paintSegments();
  paintNotesVisibility();
  setStatus('');
  apiRef?.toast?.(
    (apiRef.t('vidNoSubApplied') || '已导入 {n} 条字幕').replace('{n}', String(list.length)),
  );
}

export async function ensureOpenvidTranscript(opts = {}) {
  if (!opts.force && state?.segments?.length) return state;
  return loadTranscript({ force: !!opts.force, quiet: !!opts.quiet });
}

async function archiveOpenvidPack() {
  if (!state?.segments?.length) return;
  try {
    await send('openvid_archive', {
      video: state.video,
      segments: state.segments,
      overview: state.overview,
    });
    apiRef?.toast?.(apiRef.t('openvidSaved') || '已收藏公开课概览');
  } catch {
    apiRef?.toast?.(apiRef.t('failed') || 'Failed');
  }
}

function maybeAutoDigest() {
  if (!autoDigestOn) return;
  if (!apiRef?.sendAsk) return;
  if (!state?.segments?.length) return;
  setTimeout(() => {
    try {
      runDigest({ auto: true });
    } catch {
      lastAutoDigestKey = '';
    }
  }, 120);
}

/**
 * @param {{
 *  sendAsk: (q: string, opts?: object) => void,
 *  t: (k: string, vars?: object) => string,
 *  toast: (msg: string) => void,
 *  hidePageTip?: () => void,
 * }} api
 */
export function initOpenvidPanel(api) {
  apiRef = api;
  const drawer = el('openvidDrawer');
  if (!drawer || drawer.dataset.bound) return;
  drawer.dataset.bound = '1';

  loadPrefs().catch(() => {});

  el('btnOpenvidDigest')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!state?.segments?.length) {
      const st = await loadTranscript({ force: false });
      if (!st?.segments?.length) return;
    }
    runDigest({ auto: false });
  });
  el('btnOpenvidSave')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    archiveOpenvidPack().catch(() => {});
  });
  const autoChk = el('chkOpenvidAutoDigest');
  autoChk?.addEventListener('click', (e) => e.stopPropagation());
  autoChk?.addEventListener('change', (e) => {
    e.stopPropagation();
    setAutoDigestPref(!!autoChk.checked);
  });
  el('openvidAutoWrap')?.addEventListener('click', (e) => e.stopPropagation());

  const catChk = el('chkOpenvidCatalog');
  catChk?.addEventListener('click', (e) => e.stopPropagation());
  catChk?.addEventListener('change', (e) => {
    e.stopPropagation();
    setSubCatalogPref(!!catChk.checked);
  });
  el('openvidCatalogWrap')?.addEventListener('click', (e) => e.stopPropagation());

  el('btnOpenvidNoteAdd')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const key = openvidVideoKey();
    const input = /** @type {HTMLInputElement|null} */ (el('openvidNoteInput'));
    const text = String(input?.value || '').trim();
    if (!key) {
      apiRef?.toast?.(apiRef?.t('vidNoVideo') || '无法识别视频');
      return;
    }
    if (!text) {
      apiRef?.toast?.(apiRef?.t('vidNoteNeedText') || '先写一句备注');
      return;
    }
    const t = await currentSeconds();
    await addNoteForVideo(key, { t, text });
    if (input) input.value = '';
    apiRef?.toast?.(
      (apiRef?.t('vidStampAdded') || '已加记忆播放点 {t}').replace('{t}', secondsToTimestamp(t)),
    );
    refreshNotesUi().catch(() => {});
  });
  el('openvidNoteInput')?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      el('btnOpenvidNoteAdd')?.click();
    }
  });
  el('btnOpenvidNotesSave')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const key = openvidVideoKey();
    if (!key) return;
    const bag = await loadNotesBag();
    const notes = bag[key] || [];
    if (!notes.length) {
      apiRef?.toast?.(apiRef?.t('vidNotesEmptyHint') || '暂无记忆播放点，先添加');
      return;
    }
    const site = String(state?.video?.site || 'openvid');
    const title = String(state?.video?.title || state?.url || site);
    let added = 0;
    try {
      const { saveRecord } = await import('../saved/saved-store.js');
      for (const n of notes) {
        try {
          await saveRecord({
            platform: 'openvid',
            kind: 'text',
            url: String(state?.url || ''),
            title,
            question: `[${secondsToTimestamp(n.t)}] ${title}`.slice(0, 200),
            answer: n.text,
          });
          added += 1;
        } catch {
          /* ignore one */
        }
      }
    } catch {
      /* ignore */
    }
    apiRef?.toast?.(
      added
        ? (apiRef?.t('vidStampsSavedN') || '已收藏 {n} 个记忆播放点').replace('{n}', String(added))
        : apiRef?.t('vidStampSaveFail') || '记忆播放点收藏失败',
    );
  });

  const subList = el('openvidSubList');
  bindNoSubtitleEmpty(subList, {
    t: (k, v) => apiRef?.t?.(k, v) || k,
    onRetry: () => {
      loadTranscript({ force: true }).then((st) => {
        if (st?.segments?.length) maybeAutoDigest();
      });
    },
    onApply: (segs) => applyImportedSegments(segs),
    onError: (msg) => apiRef?.toast?.(msg),
  });
  subList?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-from]');
    if (!row) return;
    if (e.target.closest('[data-nosub]')) return;
    const idx = Number(row.dataset.index);
    if (Number.isFinite(idx)) markActiveSegment(idx);
    seekTo(Number(row.dataset.from) || 0);
  });
  subList?.addEventListener('contextmenu', (e) => {
    if (!subCatalogOn) return;
    const row = e.target.closest('.bili-cat-row, [data-from]');
    if (!row || !subList.contains(row)) return;
    e.preventDefault();
    e.stopPropagation();
    const idx = Number(row.dataset.index);
    if (Number.isFinite(idx)) markActiveSegment(idx);
    const ctx = ensureOpenvidNotesCtx();
    ctx.hidden = false;
    ctx.style.left = `${Math.min(e.clientX, window.innerWidth - 180)}px`;
    ctx.style.top = `${Math.min(e.clientY, window.innerHeight - 90)}px`;
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      const ctx = el('openvidNotesCtx');
      const pop = el('openvidNotesPop');
      const t = e.target;
      if (ctx && !ctx.hidden && !(t instanceof Node && ctx.contains(t))) ctx.hidden = true;
      if (pop && !pop.hidden && !(t instanceof Node && pop.contains(t))) pop.hidden = true;
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideOpenvidNotesPop();
  });

  startFollowLoop();
}

function indexForTime(t) {
  const segs = state?.segments || [];
  if (!segs.length) return -1;
  // TED cue starts often fire slightly before speech.
  let clock = Math.max(0, Number(t) || 0);
  if (String(state?.video?.site || '') === 'ted') clock = Math.max(0, clock - 0.85);
  let idx = 0;
  for (let i = 0; i < segs.length; i += 1) {
    const s = segs[i];
    const end =
      Number(s.to) > Number(s.from)
        ? Number(s.to)
        : Number(segs[i + 1]?.from) || s.from + 3;
    if (clock >= s.from && clock < end) return i;
    if (clock >= s.from) idx = i;
  }
  return idx;
}

function markActiveSegment(index, { scroll = true } = {}) {
  activeSegIndex = index;
  const list = el('openvidSubList');
  if (!list) return;
  list.querySelectorAll('.bili-cat-row').forEach((row) => {
    const i = Number(row.dataset.index);
    const on = i === activeSegIndex;
    row.classList.toggle('is-on', on);
    row.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (scroll && activeSegIndex >= 0) {
    const on = list.querySelector(`[data-index="${activeSegIndex}"]`);
    try {
      on?.scrollIntoView({ block: 'nearest' });
    } catch {
      /* ignore */
    }
  }
}

async function pollPlaybackFollow() {
  const drawer = el('openvidDrawer');
  if (!drawer || drawer.hidden || !state?.segments?.length) return;
  const tabId = state?.tabId;
  if (tabId == null) return;
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: 'openvid_rail_time' });
    if (!res || res.ok === false) return;
    const t = Number(res.t);
    if (!Number.isFinite(t) || t < 0) return;
    const idx = indexForTime(t);
    if (idx < 0 || idx === activeSegIndex) return;
    markActiveSegment(idx, { scroll: true });
  } catch {
    /* content script may be missing */
  }
}

function startFollowLoop() {
  if (followTimer) return;
  followTimer = setInterval(() => {
    pollPlaybackFollow().catch(() => {});
  }, 500);
}

function paintSegments() {
  const list = el('openvidSubList');
  if (!list) return;
  list.replaceChildren();
  const segs = state?.segments || [];
  if (!segs.length) {
    list.innerHTML = renderNoSubtitleEmptyHtml(apiRef?.t?.bind(apiRef) || apiRef?.t, {
      reason: apiRef?.t?.('openvidNoSubtitle') || '',
    });
    paintNotesVisibility();
    return;
  }
  const frag = document.createDocumentFragment();
  const n = Math.min(segs.length, 5000);
  for (let i = 0; i < n; i += 1) {
    const s = segs[i];
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'bili-cat-row' + (i === activeSegIndex ? 'is-on' : '');
    row.dataset.from = String(s.from);
    row.dataset.index = String(i);
    row.setAttribute('aria-selected', i === activeSegIndex ? 'true' : 'false');
    row.innerHTML = `<span class="bili-cat-t">${escapeHtml(secondsToTimestamp(s.from))}</span><span class="bili-cat-c"></span>`;
    row.querySelector('.bili-cat-c').textContent = s.content;
    frag.appendChild(row);
  }
  if (segs.length > 5000) {
    const more = document.createElement('p');
    more.className = 'bili-empty';
    more.textContent = `…另有 ${segs.length - 5000} 条`;
    frag.appendChild(more);
  }
  list.appendChild(frag);
  paintNotesVisibility();
  if (activeSegIndex >= 0) {
    const on = list.querySelector(`[data-index="${activeSegIndex}"]`);
    try {
      on?.scrollIntoView({ block: 'nearest' });
    } catch {
      /* ignore */
    }
  }
}

async function activeTabId() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.id ?? null;
  } catch {
    return null;
  }
}

export async function refreshOpenvidPanelForUrl(url) {
  await loadPrefs();
  const on = isOpenvidUrl(url);
  paintDrawerVisibility(on);
  if (!on) {
    if (state && !isOpenvidUrl(state.url)) state = null;
    activeSegIndex = -1;
    setStatus('');
    return;
  }
  if (autoDigestOn) {
    try {
      apiRef?.hidePageTip?.();
    } catch {
      /* ignore */
    }
  }

  const parsed = parseOpenvidUrl(url);
  const tabId = await activeTabId();
  const same =
    state?.segments?.length &&
    parsed &&
    String(state.video?.site || '') === parsed.site &&
    String(state.video?.id || '') === parsed.id;
  if (same) {
    if (tabId != null) state = { ...state, tabId, url };
    paintSummary();
    paintSegments();
    refreshNotesUi().catch(() => {});
    maybeAutoDigest();
    startFollowLoop();
    return;
  }

  activeSegIndex = -1;
  state = {
    url,
    tabId,
    video: { site: parsed?.site, id: parsed?.id, url },
    segments: [],
    overview: null,
  };

  const granted = await hasHostsQuiet();
  if (!granted) {
    setStatus('');
    paintSummary();
    apiRef?.openVidAuthSheet?.({
      platform: 'openvid',
      siteLabel: 'TED / Khan',
      ensureSite: () => ensureHostsFromPanel(),
      onGranted: () => {
        loadTranscript({ quiet: true, force: true }).then((st) => {
          if (st?.segments?.length) {
            paintSummary();
            paintSegments();
            refreshNotesUi().catch(() => {});
            maybeAutoDigest();
            startFollowLoop();
          } else {
            paintSummary();
            paintSegments();
            paintNotesVisibility();
          }
        });
      },
    });
    return;
  }

  // New talk / lesson — force so SPA-stale or cross-talk cache cannot stick.
  const st = await loadTranscript({ quiet: true, force: true });
  if (!st?.segments?.length) {
    paintSummary();
    paintSegments();
    paintNotesVisibility();
    return;
  }
  if (tabId != null && state) state = { ...state, tabId };
  paintSummary();
  paintSegments();
  refreshNotesUi().catch(() => {});
  maybeAutoDigest();
  startFollowLoop();
}

export function paintOpenvidChrome() {
  paintSummary();
  paintAutoToggle();
  paintCatalogToggle();
  paintSegments();
}

export { OPENVID_DIGEST_TOKEN, isOpenvidUrl, seekTo };
