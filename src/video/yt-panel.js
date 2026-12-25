/**
 * YouTube sidepanel: auto digest on detect, subtitle catalog + click seek,
 * search / bilingual / notes / export.
 */

import {
  isYouTubeVideoUrl,
  normalizeOverview,
  overviewToMarkdown,
  parseYouTubeVideoUrl,
  segmentsToTranscriptText,
  YT_DIGEST_TOKEN,
  YT_HOST_ORIGINS,
} from './yt-core.js';
import {
  createSearchController,
  catalogRowHtml,
  escapeHtml,
  getSharedLangMode,
  loadSharedLangMode,
  setSharedLangMode,
  getAutoTranslatePref,
  setAutoTranslatePref,
  shouldNetworkTranslate,
  paintLangModeButtons,
  ensureSegmentTranslations,
  translateBatchFree,
  getLastFreeTranslateCode,
  loadTranslationMap,
  mergeZhOntoSegments,
  segmentNeedsZhTranslation,
  loadNotesBag,
  addNoteForVideo,
  deleteNoteForVideo,
  paintNotesList,
  videoNotesKey,
  secondsToTimestamp,
  VIDEO_LANG_MODE_KEY,
  VIDEO_NOTES_KEY,
  renderNoSubtitleEmptyHtml,
  bindNoSubtitleEmpty,
} from './video-transcript-panel.js';

/** @type {null | {
 *  url: string,
 *  tabId: number|null,
 *  video: object,
 *  segments: Array,
 *  overview: object|null,
 *  folderTitle: string,
 * }} */
let state = null;
let busy = false;
/** @type {string} last auto-digest key */
let lastAutoDigestKey = '';
export const YT_AUTO_DIGEST_KEY = 'lookon_yt_auto_digest';
let autoDigestOn = true;
export const YT_SUB_CATALOG_KEY = 'lookon_yt_sub_catalog';
let subCatalogOn = true;
let activeSegIndex = -1;
let translating = false;
let translateGen = 0;
/** Force dual-track reload once per video when bilingual has no contentZh. */
let biForceReloadFor = '';
/** Skip auto-resume spam after free translate quota/timeout (ms epoch). */
/** @type {Map<string, number>} */
const freeTranslateCoolUntil = new Map();
/** @type {null | ReturnType<typeof createSearchController>} */
let searchCtl = null;
/** @type {null | {
 *  sendAsk: (q: string, opts?: object) => void,
 *  t: (k: string, vars?: object) => string,
 *  toast: (msg: string) => void,
 *  note?: (msg: string, kind?: string) => void,
 *  hidePageTip?: () => void,
 * }} */
let apiRef = null;

function el(id) {
  return document.getElementById(id);
}

export function getYtState() {
  return state;
}

export function getYtTranscriptText() {
  if (!state?.segments?.length) return '';
  return segmentsToTranscriptText(state.segments);
}

export function setYtOverviewFromAnswer(raw) {
  if (!state) {
    state = {
      url: '',
      tabId: null,
      video: {},
      segments: [],
      overview: null,
      folderTitle: '',
    };
  }
  const overview = normalizeOverview(raw, state.segments || []);
  if (!overview) return null;
  state = { ...state, overview };
  return overview;
}

export function formatYtOverviewMarkdown(overview, video) {
  const ov = overview || state?.overview;
  const v = video || state?.video || {};
  if (!ov) return '';
  return overviewToMarkdown(ov, { videoId: v.videoId || '', includeLinks: true });
}

function setStatus(text, tone = '') {
  const status = el('ytStatus');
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

function paintLearnChrome(on) {
  const bar = el('ytLearnBar');
  const hasSegs = !!state?.segments?.length;
  const showBar = !!on && hasSegs && subCatalogOn;
  if (bar) bar.hidden = !showBar;
  // Notes stay in right-click popover — never inline in the drawer.
  paintLangModeButtons(el('ytLangMode'), getSharedLangMode());
}

function hideYtNotesPop() {
  const pop = el('ytNotesPop');
  if (pop) pop.hidden = true;
  const ctx = el('ytNotesCtx');
  if (ctx) ctx.hidden = true;
}

function ensureYtNotesCtx() {
  let ctx = el('ytNotesCtx');
  if (ctx) return ctx;
  ctx = document.createElement('div');
  ctx.id = 'ytNotesCtx';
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
    if (act === 'add-stamp') await addYtStampFromContext();
    else if (act === 'manage-notes') openYtNotesPop();
  });
  return ctx;
}

async function addYtStampFromContext() {
  const key = ytVideoKey();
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

function openYtNotesPop(anchor) {
  const pop = el('ytNotesPop');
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
    state = {
      url: '',
      tabId: null,
      video: {},
      segments: [],
      overview: null,
      folderTitle: '',
    };
  }
  state = { ...state, segments: list.slice(0, 10000), overview: null };
  paintSummary();
  paintSegments();
  revealCatalogIfReady();
  setStatus('');
  apiRef?.toast?.(
    (apiRef.t('vidNoSubApplied') || '已导入 {n} 条字幕').replace('{n}', String(list.length)),
  );
}

function paintDrawerVisibility(on) {
  const drawer = el('ytDrawer');
  if (!drawer) return;
  drawer.hidden = !on;
  if (!on) {
    const list = el('ytSubList');
    if (list) list.innerHTML = '';
    const details = el('ytSubsDetails');
    if (details) details.open = false;
    paintLearnChrome(false);
  }
  paintCatalogToggle();
}

function paintSummary() {
  const sum = el('ytSubsSummary');
  if (!sum) return;
  if (!state?.segments?.length) {
    sum.textContent = apiRef?.t('vidSubsIdle') || '字幕目录 · 待命';
    return;
  }
  const bits = [
    apiRef?.t('vidSubSummary', { n: state.segments.length }) ||
      `字幕 · ${state.segments.length} 条`,
  ];
  const cat = String(state.video?.author || state.video?.categoryName || '').trim();
  if (cat) bits.push(cat);
  sum.textContent = bits.join(' · ');
}

function revealCatalogIfReady() {
  if (!subCatalogOn || !state?.segments?.length) return;
  // Keep drawer closed while browsing the sidepanel — user folds/expands explicitly.
  paintLearnChrome(true);
  apiRef?.syncLogDayBarVisibility?.();
}

function paintAutoToggle() {
  const chk = el('chkYtAutoDigest');
  const wrap = el('ytAutoWrap');
  if (chk) chk.checked = !!autoDigestOn;
  const tip = autoDigestOn
    ? apiRef?.t('ytAutoDigestOn') || '已开启：下次进入自动总结'
    : apiRef?.t('ytAutoDigestOff') || '已关闭自动总结';
  if (wrap) {
    wrap.title = tip;
    wrap.setAttribute('aria-label', tip);
    wrap.classList.toggle('is-on', !!autoDigestOn);
  }
  if (chk) chk.setAttribute('aria-label', tip);
}

function paintCatalogToggle() {
  const chk = el('chkYtCatalog');
  const wrap = el('ytCatalogWrap');
  const drawer = el('ytDrawer');
  const show = !!(drawer && !drawer.hidden);
  if (wrap) wrap.hidden = !show;
  if (chk) chk.checked = !!subCatalogOn;
  const tip = subCatalogOn
    ? apiRef?.t('ytCatalogOn') || '已开启页内字幕目录：悬停展开列表，可多选提问'
    : apiRef?.t('ytCatalogOff') || '已关闭页内字幕目录';
  if (wrap) {
    wrap.title = tip;
    wrap.setAttribute('aria-label', tip);
  }
  if (chk) chk.setAttribute('aria-label', tip);
  const details = el('ytSubsDetails');
  if (details) details.classList.toggle('is-catalog-off', !subCatalogOn);
  if (show) paintLearnChrome(!!state?.segments?.length);
  else paintLearnChrome(false);
  apiRef?.syncLogDayBarVisibility?.();
}

export function isYtAutoDigestOn() {
  return !!autoDigestOn;
}

export function isYtSubCatalogOn() {
  return !!subCatalogOn;
}

async function loadYtBarPrefs() {
  try {
    const data = await chrome.storage.local.get([YT_AUTO_DIGEST_KEY, YT_SUB_CATALOG_KEY]);
    if (data[YT_AUTO_DIGEST_KEY] === false) autoDigestOn = false;
    else if (data[YT_AUTO_DIGEST_KEY] === true) autoDigestOn = true;
    if (data[YT_SUB_CATALOG_KEY] === false) subCatalogOn = false;
    else if (data[YT_SUB_CATALOG_KEY] === true) subCatalogOn = true;
  } catch {
    /* ignore */
  }
  await loadSharedLangMode();
  paintAutoToggle();
  paintCatalogToggle();
  paintLangModeButtons(el('ytLangMode'), getSharedLangMode());
}

async function setAutoDigestPref(on) {
  autoDigestOn = !!on;
  paintAutoToggle();
  try {
    await chrome.storage.local.set({ [YT_AUTO_DIGEST_KEY]: autoDigestOn });
  } catch {
    /* ignore */
  }
  apiRef?.toast?.(
    autoDigestOn
      ? apiRef.t('ytAutoDigestOn') || '已开启：下次进入自动总结'
      : apiRef.t('ytAutoDigestOff') || '已关闭自动总结',
  );
}

async function setSubCatalogPref(on) {
  subCatalogOn = !!on;
  paintCatalogToggle();
  paintSegments();
  try {
    await chrome.storage.local.set({ [YT_SUB_CATALOG_KEY]: subCatalogOn });
  } catch {
    /* ignore */
  }
  apiRef?.toast?.(
    subCatalogOn
      ? apiRef.t('ytCatalogOn') || '已开启页内字幕目录：悬停展开列表，可多选提问'
      : apiRef.t('ytCatalogOff') || '已关闭页内字幕目录',
  );
  apiRef?.syncLogDayBarVisibility?.();
}

function runDigest({ auto = false } = {}) {
  if (!apiRef?.sendAsk) return;
  if (!state?.segments?.length) {
    if (!auto) {
      setStatus('');
      const details = el('ytSubsDetails');
      if (details) details.open = true;
      paintSegments();
      paintLearnChrome(true);
      apiRef?.toast?.(apiRef.t('ytNoSubtitle') || '没有字幕，无法总结');
    }
    return;
  }
  const key = digestKey(state);
  if (auto) {
    if (!key || key === lastAutoDigestKey) return;
    lastAutoDigestKey = key;
  }
  apiRef.sendAsk(YT_DIGEST_TOKEN, {
    auto: !!auto,
    silentUser: !!auto,
    userLabel: apiRef.t('tplYtDigest') || '视频概览',
    ytTranscript: true,
    skipHostEnsure: true,
    doneKey: auto && key ? `yt:${key}` : undefined,
  });
}

function ytVideoKey() {
  const id = String(state?.video?.videoId || '').trim();
  return id ? videoNotesKey('yt', id) : '';
}

function paintSegments() {
  const list = el('ytSubList');
  if (!list) return;
  list.innerHTML = '';
  list.classList.toggle('is-off', !subCatalogOn);
  paintLearnChrome(!!state?.segments?.length);
  const segs = state?.segments || [];
  if (!subCatalogOn) {
    list.innerHTML = `<p class="bili-empty">${escapeHtml(
      apiRef?.t('ytCatalogOffHint') ||
        '页内字幕目录已关。打开下方「目录」后，视频右侧会出现字幕条，悬停可展开列表',
    )}</p>`;
    return;
  }
  if (!segs.length) {
    list.innerHTML = renderNoSubtitleEmptyHtml(apiRef?.t?.bind(apiRef) || apiRef?.t, {
      reason: apiRef?.t?.('ytNoSubtitle') || '',
    });
    paintLearnChrome(false);
    return;
  }
  const mode = getSharedLangMode();
  const q = String(searchCtl?.getQuery?.() || '').trim();
  const hits = searchCtl?.getMatches?.() || [];
  const hitByIndex = new Map(hits.map((h) => [h.index, h]));
  const frag = document.createDocumentFragment();
  const kicker = document.createElement('p');
  kicker.className = 'bili-cat-kicker';
  if (q) {
    kicker.textContent = hits.length
      ? `搜索「${q}」· 找到 ${hits.length} 条（共 ${segs.length}）`
      : `搜索「${q}」· 无匹配（共 ${segs.length}）`;
  } else {
    kicker.textContent =
      apiRef?.t('ytCatalogCount', { n: segs.length }) || `字幕目录 · ${segs.length}`;
  }
  frag.appendChild(kicker);

  /** @type {number[]} */
  let indices;
  if (q) {
    indices = hits.map((h) => h.index);
  } else {
    const max = Math.min(segs.length, 5000);
    indices = Array.from({ length: max }, (_, i) => i);
  }
  const hitCursor = Number(searchCtl?.getCursor?.());
  const hitOnIndex =
    q && Number.isFinite(hitCursor) && hitCursor >= 0 ? hits[hitCursor]?.index : -1;
  for (const i of indices) {
    const s = segs[i];
    if (!s) continue;
    const hit = hitByIndex.get(i) || null;
    const painted = catalogRowHtml(s, i, mode, i === activeSegIndex, hit);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = painted.className + (i === hitOnIndex ? ' is-hit-on' : '');
    btn.dataset.from = String(s.from);
    btn.dataset.index = String(i);
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', i === activeSegIndex ? 'true' : 'false');
    btn.innerHTML = painted.html;
    frag.appendChild(btn);
  }
  if (!q && segs.length > 5000) {
    const more = document.createElement('p');
    more.className = 'bili-empty';
    more.textContent = `…另有 ${segs.length - 5000} 条`;
    frag.appendChild(more);
  } else if (q && !hits.length) {
    const empty = document.createElement('p');
    empty.className = 'bili-empty';
    empty.textContent = '没有匹配的字幕，试试其它关键词';
    frag.appendChild(empty);
  }
  list.appendChild(frag);
  const focusIdx = q
    ? hits[searchCtl?.getCursor?.() ?? 0]?.index
    : activeSegIndex;
  if (focusIdx >= 0) {
    const on = list.querySelector(`[data-index="${focusIdx}"]`);
    try {
      on?.scrollIntoView({ block: 'nearest' });
    } catch {
      /* ignore */
    }
  }
}

function markActiveSegment(index) {
  activeSegIndex = index;
  const list = el('ytSubList');
  if (!list) return;
  list.querySelectorAll('.bili-cat-row').forEach((row) => {
    const i = Number(row.dataset.index);
    const on = i === activeSegIndex;
    row.classList.toggle('is-on', on);
    row.classList.toggle('is-peek', false);
    row.setAttribute('aria-selected', on ? 'true' : 'false');
  });
}

async function send(type, payload) {
  return chrome.runtime.sendMessage({ type, payload });
}

async function applyLangMode(mode, { translate = true, fromResume = false, force = false } = {}) {
  const prev = getSharedLangMode();
  await setSharedLangMode(mode);
  paintLangModeButtons(el('ytLangMode'), getSharedLangMode());
  // Immediate repaint so orig/zh/bi switch doesn't wait on storage or batches.
  paintSegments();
  if (!state?.segments?.length) return;

  const m = getSharedLangMode();
  if (m === 'orig') {
    translateGen += 1;
    translating = false;
    return;
  }

  // zh ↔ bi display-only while a run is in flight — re-click same mode may retry.
  if (translating && (prev === 'zh' || prev === 'bi') && prev !== m) return;

  const doNetwork = shouldNetworkTranslate({
    translate,
    fromResume,
    force,
    prevMode: prev,
    nextMode: m,
  });

  const vid = String(state.video?.videoId || '');
  if (doNetwork && fromResume && vid && Date.now() < (freeTranslateCoolUntil.get(vid) || 0)) {
    return;
  }
  if (doNetwork && !fromResume && vid) freeTranslateCoolUntil.delete(vid);

  const gen = ++translateGen;
  translating = true;
  try {
    // Hydrate cache first so bilingual/zh shows cached lines before network batches.
    const cached = await loadTranslationMap('yt', vid);
    if (gen !== translateGen) return;
    if (cached) {
      state = { ...state, segments: mergeZhOntoSegments(state.segments, cached) };
      paintSegments();
    }
    let need = (state.segments || []).some((s) => segmentNeedsZhTranslation(s));
    let hasContentZh = (state.segments || []).some((s) =>
      String(s?.contentZh || '').trim(),
    );
    // No native bilingual yet — force refetch once (EN+ZH tracks / YouTube tlang).
    if (!hasContentZh && vid && biForceReloadFor !== vid) {
      biForceReloadFor = vid;
      apiRef?.toast?.(apiRef?.t('ytLoading') || '拉取字幕中…');
      await loadTranscript({ force: true, quiet: true, resumeTranslate: false });
      if (gen !== translateGen) return;
      paintSegments();
      hasContentZh = (state.segments || []).some((s) => String(s?.contentZh || '').trim());
      need = (state.segments || []).some((s) => segmentNeedsZhTranslation(s));
      if (hasContentZh && !need) {
        translating = false;
        paintSegments();
        return;
      }
    }
    if (!need) {
      translating = false;
      if (
        (m === 'zh' || m === 'bi') &&
        (state.segments || []).length &&
        !(state.segments || []).some((s) => String(s?.contentZh || '').trim())
      ) {
        apiRef?.toast?.(apiRef?.t('vidAlreadyZh') || '字幕已是中文，无需再译');
      }
      return;
    }
    if (!doNetwork) {
      translating = false;
      if (!fromResume) {
        apiRef?.toast?.(
          apiRef?.t('vidTranslateNeedStart') ||
            '已切换显示；点「开始翻译」或开启自动翻译',
        );
      }
      return;
    }
    apiRef?.toast?.(apiRef?.t('vidTranslating') || '正在翻译字幕…');
    // Free rails first; SW quietly falls back to public model (no chat「未完成」spam).
    const next = await ensureSegmentTranslations({
      segments: state.segments,
      platform: 'yt',
      videoId: vid,
      mode: m,
      aroundIndex: activeSegIndex >= 0 ? activeSegIndex : 0,
      translateBatch: translateBatchFree,
      onBatch: (segs) => {
        if (gen !== translateGen || getSharedLangMode() === 'orig') return;
        state = { ...state, segments: segs };
        paintSegments();
      },
      shouldAbort: () => gen !== translateGen || getSharedLangMode() === 'orig',
    });
    if (gen === translateGen) {
      state = { ...state, segments: next };
      const stillNeed = (state.segments || []).some((s) => segmentNeedsZhTranslation(s));
      if (!stillNeed) {
        if (vid) freeTranslateCoolUntil.delete(vid);
      } else if (stillNeed) {
        if (vid) freeTranslateCoolUntil.set(vid, Date.now() + 3 * 60 * 1000);
        const code = getLastFreeTranslateCode();
        apiRef?.toast?.(
          code === 'no_llm'
            ? apiRef?.t('vidTranslateNoLlm') ||
                '免费翻译不可用，且未开通公共模型，请先在设置里启用 Kilo 等通道'
            : code === 'quota' || code === 'timeout' || code === 'blocked'
              ? apiRef?.t('vidTranslateQuota') ||
                  '翻译通道繁忙，请稍后再试（可在字幕轨切到 AI）'
              : apiRef?.t('vidTranslateFail') || '翻译失败，仍显示原文',
        );
      }
    }
  } catch {
    if (translate && gen === translateGen) {
      apiRef?.toast?.(apiRef?.t('vidTranslateFail') || '翻译失败，仍显示原文');
    }
  } finally {
    if (gen === translateGen) translating = false;
  }
  if (gen === translateGen) paintSegments();
}

async function refreshNotesUi() {
  const key = ytVideoKey();
  const listEl = el('ytNotesList');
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

async function ensureHostsFromPanel() {
  const st = await send('yt_hosts_status');
  if (st && st.granted) return true;
  let granted = false;
  try {
    granted = !!(await chrome.permissions.request({ origins: YT_HOST_ORIGINS }));
  } catch {
    granted = false;
  }
  if (granted) {
    await send('yt_hosts_enable', { alreadyGranted: true });
  }
  return granted;
}

async function hasHostsQuiet() {
  try {
    const st = await send('yt_hosts_status');
    return !!(st && st.granted);
  } catch {
    return false;
  }
}

async function loadTranscript({ force = false, quiet = false, resumeTranslate = true } = {}) {
  if (busy) return state;
  busy = true;
  if (!quiet) setStatus(apiRef?.t('ytLoading') || '拉取字幕中…');
  let shouldResume = false;
  try {
    const okHost = quiet ? await hasHostsQuiet() : await ensureHostsFromPanel();
    if (!okHost) {
      if (!quiet) setStatus(apiRef?.t('ytNeedPerm') || '需要授权 YouTube 相关域名', 'err');
      return null;
    }
    const prevId = String(state?.video?.videoId || '');
    const res = await send('yt_load', { force, alreadyGranted: true });
    if (!res || !res.ok) {
      const code = res && (res.code || res.error);
      const detail = String((res && res.error) || '').trim();
      const msg =
        code === 'not_yt_video'
          ? '当前不是 YouTube 视频页'
          : code === 'yt_permission_denied' ||
              code === 'needsPermission' ||
              code === 'needs_host_permission'
            ? apiRef?.t('ytNeedPerm') || '未授予 YouTube 权限'
            : code === 'yt_timedtext' ||
                code === 'yt_fetch_failed' ||
                code === 'yt_tab_inject_failed' ||
                detail === 'empty_or_html' ||
                detail === 'empty_body'
              ? `${apiRef?.t('ytFetchFail') || '字幕拉取失败，请刷新视频页后重试'}${
                  detail && detail !== code ? `（${detail.slice(0, 60)}）` : ''
                }`
              : String((res && (res.error || res.code)) || '拉取失败');
      if (!quiet) setStatus(msg, 'err');
      else if (code !== 'not_yt_video') {
        // 静默拉取时：非视频页不 toast，避免打断授权后的引导动画
        apiRef?.toast?.(msg);
      }
      return null;
    }
    const nextId = String(res.video?.videoId || '');
    if (prevId && nextId && prevId !== nextId) {
      translateGen += 1;
      translating = false;
    }
    state = {
      url: res.url,
      tabId: res.tabId,
      video: res.video || {},
      segments: res.segments || [],
      overview:
        state?.video?.videoId && res.video?.videoId && state.video.videoId === res.video.videoId
          ? state.overview || null
          : null,
      folderTitle: res.folderTitle || '',
    };
    // Cache hydrate only — free translate resumes after busy unlock.
    if (getSharedLangMode() !== 'orig' && state.segments.length) {
      try {
        const cached = await loadTranslationMap('yt', nextId);
        if (cached) {
          state = { ...state, segments: mergeZhOntoSegments(state.segments, cached) };
        }
        shouldResume = resumeTranslate;
      } catch {
        shouldResume = resumeTranslate;
      }
    }
    paintSummary();
    paintSegments();
    revealCatalogIfReady();
    refreshNotesUi().catch(() => {});
    if (res.empty || !state.segments.length) {
      // 无字幕：保持折叠 + 待命提示，勿强行展开挫败空态
      if (!quiet) setStatus('');
      paintLearnChrome(false);
      shouldResume = false;
    } else {
      setStatus('');
    }
    return state;
  } catch (e) {
    const msg = String((e && e.message) || e || '拉取失败');
    if (!quiet) setStatus(msg, 'err');
    else apiRef?.toast?.(msg);
    return null;
  } finally {
    busy = false;
    if (shouldResume && getSharedLangMode() !== 'orig' && state?.segments?.length) {
      void applyLangMode(getSharedLangMode(), { translate: true, fromResume: true });
    }
  }
}

export async function ensureYtTranscript(opts = {}) {
  if (!opts.force && state?.segments?.length) return state;
  return loadTranscript({ force: !!opts.force, quiet: !!opts.quiet });
}

async function ensureTabId() {
  if (state?.tabId) return state.tabId;
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tabs[0]?.id != null) {
      state = { ...(state || {}), tabId: tabs[0].id };
      return tabs[0].id;
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function seekTo(seconds) {
  const tabId = await ensureTabId();
  if (tabId == null) return;
  const res = await send('yt_seek', { tabId, seconds });
  if (!res || !res.ok) {
    apiRef?.toast?.(apiRef?.t('ytSeekFail') || '跳转失败');
  }
}

async function currentSeconds() {
  const tabId = await ensureTabId();
  if (tabId == null) return 0;
  try {
    const res = await send('yt_now', { tabId });
    if (res && res.ok && Number.isFinite(Number(res.seconds))) {
      return Math.max(0, Number(res.seconds));
    }
  } catch {
    /* ignore */
  }
  if (activeSegIndex >= 0 && state?.segments?.[activeSegIndex]) {
    return Number(state.segments[activeSegIndex].from) || 0;
  }
  return 0;
}

export async function archiveYtPack() {
  if (!state?.segments?.length && !state?.overview) {
    setStatus(apiRef?.t('ytArchiveNeed') || '请先生成概览', 'err');
    return { ok: false };
  }
  try {
    const res = await send('yt_archive', {
      video: state.video,
      segments: state.segments,
      overview: state.overview,
      url: state.url,
    });
    if (!res || !res.ok) {
      apiRef?.toast?.(String((res && (res.error || res.code)) || '收藏失败'));
      return { ok: false };
    }
    const name = res.folder?.title || state.folderTitle || '';
    const base = apiRef?.t('ytSavedHint') || '已写入历史，并可在「已保存」按频道查看';
    apiRef?.toast?.(
      res.duplicate
        ? name
          ? `已在「${name}」`
          : base
        : name
          ? `${base}（${name}）`
          : base,
    );
    return { ok: true, ...res };
  } catch (e) {
    apiRef?.toast?.(String((e && e.message) || e || '收藏失败'));
    return { ok: false };
  }
}

function digestKey(st) {
  return String(st?.video?.videoId || '');
}

async function maybeAutoDigest() {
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
 *  note?: (msg: string, kind?: string) => void,
 *  hidePageTip?: () => void,
 * }} api
 */
export function initYtPanel(api) {
  apiRef = api;
  const drawer = el('ytDrawer');
  if (!drawer || drawer.dataset.bound) return;
  drawer.dataset.bound = '1';

  loadYtBarPrefs().catch(() => {});

  searchCtl = createSearchController({
    getSegments: () => state?.segments || [],
    onSeek: (index, from) => {
      markActiveSegment(index);
      seekTo(from);
    },
    input: /** @type {HTMLInputElement|null} */ (el('ytSubSearch')),
    countEl: el('ytSubSearchCount'),
    metaEl: el('ytSubSearchMeta'),
    prevBtn: null,
    nextBtn: null,
    listEl: el('ytSubList'),
    onChange: () => {
      paintSegments();
    },
  });

  el('ytLangMode')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const startBtn = e.target.closest('[data-lang-act="start-translate"]');
    if (startBtn) {
      e.preventDefault();
      applyLangMode(getSharedLangMode(), { translate: true, force: true }).catch(() => {});
      const details = el('ytLangMode');
      if (details instanceof HTMLDetailsElement) details.open = false;
      return;
    }
    const autoLab = e.target.closest('[data-lang-act="auto-translate"]');
    if (autoLab) {
      // Let checkbox toggle naturally; change handler owns the pref.
      return;
    }
    const btn = e.target.closest('[data-mode]');
    if (!btn) return;
    e.preventDefault();
    applyLangMode(btn.getAttribute('data-mode') || 'orig').catch(() => {});
    const details = el('ytLangMode');
    if (details instanceof HTMLDetailsElement) details.open = false;
  });
  el('chkYtAutoTranslate')?.addEventListener('change', async (e) => {
    e.stopPropagation();
    const on = !!e.target?.checked;
    await setAutoTranslatePref(on);
    paintLangModeButtons(el('ytLangMode'), getSharedLangMode());
    apiRef?.toast?.(
      on
        ? apiRef?.t('vidTranslateAutoOn') || '已开启自动翻译'
        : apiRef?.t('vidTranslateAutoOff') || '已关闭自动翻译（省额度）',
    );
    if (on && getSharedLangMode() !== 'orig') {
      applyLangMode(getSharedLangMode(), { translate: true, force: true }).catch(() => {});
    }
  });

  el('btnYtNoteAdd')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const key = ytVideoKey();
    const input = /** @type {HTMLInputElement|null} */ (el('ytNoteInput'));
    const text = String(input?.value || '').trim();
    if (!key) {
      apiRef?.toast?.('无法识别视频');
      return;
    }
    if (!text) {
      apiRef?.toast?.('先写一句备注');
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
  el('ytNoteInput')?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      el('btnYtNoteAdd')?.click();
    }
  });
  el('btnYtNotesSave')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const key = ytVideoKey();
    if (!key) return;
    const bag = await loadNotesBag();
    const notes = bag[key] || [];
    if (!notes.length) {
      apiRef?.toast?.(apiRef?.t('vidNotesEmptyHint') || '暂无记忆播放点，先添加');
      return;
    }
    const vid = String(state?.video?.videoId || '');
    const title = String(state?.video?.title || vid || 'YouTube');
    let added = 0;
    try {
      const { saveRecord } = await import('../saved/saved-store.js');
      for (const n of notes) {
        const url = vid
          ? `https://www.youtube.com/watch?v=${vid}&t=${Math.floor(n.t)}s`
          : String(state?.url || '');
        try {
          await saveRecord({
            platform: 'youtube',
            kind: 'text',
            url,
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

  el('btnYtDigest')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!state?.segments?.length) {
      const st = await loadTranscript({ force: false });
      if (!st?.segments?.length) return;
    }
    runDigest({ auto: false });
  });
  el('btnYtSave')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    archiveYtPack().catch(() => {});
  });
  const autoChk = el('chkYtAutoDigest');
  autoChk?.addEventListener('click', (e) => e.stopPropagation());
  autoChk?.addEventListener('change', (e) => {
    e.stopPropagation();
    setAutoDigestPref(!!autoChk.checked);
  });
  el('ytAutoWrap')?.addEventListener('click', (e) => e.stopPropagation());

  const catChk = el('chkYtCatalog');
  catChk?.addEventListener('click', (e) => e.stopPropagation());
  catChk?.addEventListener('change', (e) => {
    e.stopPropagation();
    setSubCatalogPref(!!catChk.checked);
  });
  el('ytCatalogWrap')?.addEventListener('click', (e) => e.stopPropagation());

  const subList = el('ytSubList');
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
    if (e.target.closest('[data-nosub]')) return;
    const row = e.target.closest('[data-from]');
    if (!row || !subCatalogOn) return;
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
    const ctx = ensureYtNotesCtx();
    ctx.hidden = false;
    ctx.style.left = `${Math.min(e.clientX, window.innerWidth - 180)}px`;
    ctx.style.top = `${Math.min(e.clientY, window.innerHeight - 90)}px`;
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      const ctx = el('ytNotesCtx');
      const pop = el('ytNotesPop');
      const t = e.target;
      if (ctx && !ctx.hidden && !(t instanceof Node && ctx.contains(t))) ctx.hidden = true;
      if (pop && !pop.hidden && !(t instanceof Node && pop.contains(t))) pop.hidden = true;
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideYtNotesPop();
  });
  subList?.addEventListener('pointerover', (e) => {
    if (!subCatalogOn) return;
    const row = e.target.closest('.bili-cat-row');
    if (!row || !subList.contains(row)) return;
    subList.querySelectorAll('.bili-cat-row.is-peek').forEach((r) => {
      if (r !== row) r.classList.remove('is-peek');
    });
    if (!row.classList.contains('is-on')) row.classList.add('is-peek');
  });
  subList?.addEventListener('pointerleave', () => {
    subList.querySelectorAll('.bili-cat-row.is-peek').forEach((r) => {
      r.classList.remove('is-peek');
    });
  });

  const log = el('log');
  if (log && !log.dataset.ytSeekBound) {
    log.dataset.ytSeekBound = '1';
    log.addEventListener('click', (e) => {
      const a = e.target.closest('a[href*="youtube.com/watch"], a[href*="youtu.be/"]');
      if (!a) return;
      try {
        const u = new URL(a.href);
        let sec = null;
        const tParam = u.searchParams.get('t') || u.searchParams.get('start');
        if (tParam != null && tParam !== '') {
          const m = String(tParam).match(/^(\d+)/);
          if (m) sec = Number(m[1]);
        }
        if (sec == null) return;
        e.preventDefault();
        seekTo(sec);
      } catch {
        /* ignore */
      }
    });
  }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[VIDEO_NOTES_KEY]) refreshNotesUi().catch(() => {});
      if (changes[VIDEO_LANG_MODE_KEY] || changes.lookon_video_translation_cache) {
        loadSharedLangMode()
          .then(() => applyLangMode(getSharedLangMode(), { translate: false }))
          .catch(() => {});
      }
    });
  } catch {
    /* ignore */
  }
}

export async function refreshYtPanelForUrl(url) {
  await loadYtBarPrefs();
  const on = isYouTubeVideoUrl(url);
  paintDrawerVisibility(on);
  if (!on) {
    if (state && !isYouTubeVideoUrl(state.url)) state = null;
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

  const nextId = parseYouTubeVideoUrl(url)?.videoId || '';
  if (state?.segments?.length && nextId && String(state.video?.videoId || '') === nextId) {
    paintSummary();
    paintSegments();
    revealCatalogIfReady();
    refreshNotesUi().catch(() => {});
    maybeAutoDigest();
    return;
  }
  activeSegIndex = -1;

  const granted = await hasHostsQuiet();
  if (!granted) {
    setStatus('');
    paintSummary();
    apiRef?.openVidAuthSheet?.({
      platform: 'yt',
      siteLabel: 'YouTube',
      ensureSite: () => ensureHostsFromPanel(),
      onGranted: () => {
        loadTranscript({ quiet: true }).then((st) => {
          if (st?.segments?.length) {
            paintSummary();
            paintSegments();
            revealCatalogIfReady();
            refreshNotesUi().catch(() => {});
            maybeAutoDigest();
          } else {
            paintSummary();
            paintSegments();
            paintLearnChrome(false);
          }
        });
      },
    });
    return;
  }

  const st = await loadTranscript({ quiet: true });
  if (!st?.segments?.length) {
    paintSummary();
    return;
  }
  paintSummary();
  paintSegments();
  revealCatalogIfReady();
  refreshNotesUi().catch(() => {});
  maybeAutoDigest();
}

export function ytOverviewMarkdown() {
  return formatYtOverviewMarkdown();
}

export function paintYtChrome() {
  paintSummary();
  paintAutoToggle();
  paintCatalogToggle();
  paintLangModeButtons(el('ytLangMode'), getSharedLangMode());
  paintSegments();
}

export { YT_DIGEST_TOKEN, isYouTubeVideoUrl, seekTo };
