/**
 * Bilibili sidepanel: auto digest on detect, subtitle catalog + click seek,
 * search / bilingual / notes / export.
 */

import {
  isBiliVideoUrl,
  normalizeOverview,
  overviewToMarkdown,
  parseBiliVideoUrl,
  segmentsToTranscriptText,
  BILI_DIGEST_TOKEN,
  BILI_HOST_ORIGINS,
} from './bili-core.js';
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
  segmentNeedsTranslation,
  resolveBiliTranslateTarget,
  uiLangToTranslateTarget,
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
import { getUiLang } from '../i18n/i18n.js';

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
export const BILI_AUTO_DIGEST_KEY = 'lookon_bili_auto_digest';
let autoDigestOn = true;
export const BILI_SUB_CATALOG_KEY = 'lookon_bili_sub_catalog';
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

export function getBiliState() {
  return state;
}

export function getBiliTranscriptText() {
  if (!state?.segments?.length) return '';
  return segmentsToTranscriptText(state.segments);
}

export function setBiliOverviewFromAnswer(raw) {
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

export function formatBiliOverviewMarkdown(overview, video) {
  const ov = overview || state?.overview;
  const v = video || state?.video || {};
  if (!ov) return '';
  return overviewToMarkdown(ov, { bvid: v.bvid || '', includeLinks: true });
}

function setStatus(text, tone = '') {
  const status = el('biliStatus');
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
  const bar = el('biliLearnBar');
  const hasSegs = !!state?.segments?.length;
  const showBar = !!on && hasSegs && subCatalogOn;
  if (bar) bar.hidden = !showBar;
  // Notes stay in right-click popover — never inline in the drawer.
  paintLangModeButtons(el('biliLangMode'), getSharedLangMode());
}

function hideNotesPop() {
  const pop = el('biliNotesPop');
  if (pop) pop.hidden = true;
  const ctx = el('biliNotesCtx');
  if (ctx) ctx.hidden = true;
}

function ensureNotesCtx() {
  let ctx = el('biliNotesCtx');
  if (ctx) return ctx;
  ctx = document.createElement('div');
  ctx.id = 'biliNotesCtx';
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
    if (act === 'add-stamp') {
      await addStampFromContext();
    } else if (act === 'manage-notes') {
      openNotesPop();
    }
  });
  return ctx;
}

async function addStampFromContext() {
  const key = biliVideoKey();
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
    (apiRef?.t('vidStampAdded') || '已加记忆播放点 {t}').replace(
      '{t}',
      secondsToTimestamp(t),
    ),
  );
  refreshNotesUi().catch(() => {});
}

function openNotesPop(anchor) {
  const pop = el('biliNotesPop');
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
  // Nudge into viewport after paint.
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
  const drawer = el('biliDrawer');
  if (!drawer) return;
  drawer.hidden = !on;
  if (!on) {
    const list = el('biliSubList');
    if (list) list.innerHTML = '';
    const details = el('biliSubsDetails');
    if (details) details.open = false;
    paintLearnChrome(false);
  }
  paintCatalogToggle();
}

function paintSummary() {
  const sum = el('biliSubsSummary');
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
  const chk = el('chkBiliAutoDigest');
  const wrap = el('biliAutoWrap');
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
  const chk = el('chkBiliCatalog');
  const wrap = el('biliCatalogWrap');
  const drawer = el('biliDrawer');
  const show = !!(drawer && !drawer.hidden);
  if (wrap) wrap.hidden = !show;
  if (chk) chk.checked = !!subCatalogOn;
  const tip = subCatalogOn
    ? apiRef?.t('biliCatalogOn') || '已开启页内字幕目录：悬停展开列表，可多选提问'
    : apiRef?.t('biliCatalogOff') || '已关闭页内字幕目录';
  if (wrap) {
    wrap.title = tip;
    wrap.setAttribute('aria-label', tip);
  }
  if (chk) chk.setAttribute('aria-label', tip);
  const details = el('biliSubsDetails');
  if (details) details.classList.toggle('is-catalog-off', !subCatalogOn);
  if (show) paintLearnChrome(!!state?.segments?.length);
  else paintLearnChrome(false);
  apiRef?.syncLogDayBarVisibility?.();
}

export function isBiliAutoDigestOn() {
  return !!autoDigestOn;
}

export function isBiliSubCatalogOn() {
  return !!subCatalogOn;
}

async function loadBiliBarPrefs() {
  try {
    const data = await chrome.storage.local.get([BILI_AUTO_DIGEST_KEY, BILI_SUB_CATALOG_KEY]);
    if (data[BILI_AUTO_DIGEST_KEY] === false) autoDigestOn = false;
    else if (data[BILI_AUTO_DIGEST_KEY] === true) autoDigestOn = true;
    if (data[BILI_SUB_CATALOG_KEY] === false) subCatalogOn = false;
    else if (data[BILI_SUB_CATALOG_KEY] === true) subCatalogOn = true;
  } catch {
    /* ignore */
  }
  await loadSharedLangMode();
  paintAutoToggle();
  paintCatalogToggle();
  paintLangModeButtons(el('biliLangMode'), getSharedLangMode());
}

async function setAutoDigestPref(on) {
  autoDigestOn = !!on;
  paintAutoToggle();
  try {
    await chrome.storage.local.set({ [BILI_AUTO_DIGEST_KEY]: autoDigestOn });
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
  paintSegments();
  try {
    await chrome.storage.local.set({ [BILI_SUB_CATALOG_KEY]: subCatalogOn });
  } catch {
    /* ignore */
  }
  apiRef?.toast?.(
    subCatalogOn
      ? apiRef.t('biliCatalogOn') || '已开启页内字幕目录：悬停展开列表，可多选提问'
      : apiRef.t('biliCatalogOff') || '已关闭页内字幕目录',
  );
  apiRef?.syncLogDayBarVisibility?.();
}

function runDigest({ auto = false } = {}) {
  if (!apiRef?.sendAsk) return;
  if (!state?.segments?.length) {
    if (!auto) {
      setStatus('');
      const details = el('biliSubsDetails');
      if (details) details.open = true;
      paintSegments();
      paintLearnChrome(true);
      apiRef?.toast?.(apiRef.t('biliNoSubtitle') || '没有字幕，无法总结');
    }
    return;
  }
  const key = digestKey(state);
  if (auto) {
    if (!key || key === lastAutoDigestKey) return;
    lastAutoDigestKey = key;
  }
  apiRef.sendAsk(BILI_DIGEST_TOKEN, {
    auto: !!auto,
    silentUser: !!auto,
    userLabel: apiRef.t('tplBiliDigest') || '视频概览',
    biliTranscript: true,
    skipHostEnsure: true,
    doneKey: auto && key ? `bili:${key}` : undefined,
  });
}

function biliVideoKey() {
  const v = state?.video || {};
  const bvid = String(v.bvid || '').trim();
  // Keep bvid-only so sidepanel notes share the same bag as bili-rail tip saves.
  return bvid ? videoNotesKey('bili', bvid) : '';
}

function paintSegments() {
  const list = el('biliSubList');
  if (!list) return;
  list.innerHTML = '';
  list.classList.toggle('is-off', !subCatalogOn);
  paintLearnChrome(!!state?.segments?.length);
  const segs = state?.segments || [];
  if (!subCatalogOn) {
    list.innerHTML = `<p class="bili-empty">${escapeHtml(
      apiRef?.t('biliCatalogOffHint') ||
        '页内字幕目录已关。打开下方「目录」后，视频右侧会出现字幕条，悬停可展开列表',
    )}</p>`;
    return;
  }
  if (!segs.length) {
    list.innerHTML = renderNoSubtitleEmptyHtml(apiRef?.t?.bind(apiRef) || apiRef?.t, {
      reason: apiRef?.t?.('biliNoSubtitle') || '',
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
      apiRef?.t('biliCatalogCount', { n: segs.length }) || `字幕目录 · ${segs.length}`;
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
  const list = el('biliSubList');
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
  paintLangModeButtons(el('biliLangMode'), getSharedLangMode());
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

  const videoId = String(state.video?.bvid || '') + ':' + String(state.video?.cid || '');
  // After quota/timeout, auto-resume must not keep toasting「翻译字幕 0/n…」.
  if (
    doNetwork &&
    fromResume &&
    videoId !== ':' &&
    Date.now() < (freeTranslateCoolUntil.get(videoId) || 0)
  ) {
    return;
  }
  // Manual re-click / force clears cooldown so user can retry.
  if (doNetwork && !fromResume && videoId !== ':') freeTranslateCoolUntil.delete(videoId);

  const gen = ++translateGen;
  translating = true;
  try {
    // Chinese CC → English bilingual; other langs → UI language.
    let target = resolveBiliTranslateTarget(
      state.segments,
      uiLangToTranslateTarget(getUiLang?.() || 'zh'),
    );
    const cached = await loadTranslationMap('bili', videoId, target);
    if (gen !== translateGen) return;
    if (cached) {
      state = { ...state, segments: mergeZhOntoSegments(state.segments, cached) };
      paintSegments();
    }
    // Dual-track may already have contentZh — force refresh once if empty.
    let need = (state.segments || []).some((s) => segmentNeedsTranslation(s, target));
    let hasContentZh = (state.segments || []).some((s) =>
      String(s?.contentZh || '').trim(),
    );
    if (!hasContentZh && !need && videoId !== ':' && biForceReloadFor !== videoId) {
      biForceReloadFor = videoId;
      apiRef?.toast?.(apiRef?.t('biliLoading') || '拉取字幕中…');
      await loadTranscript({ force: true, quiet: true, resumeTranslate: false });
      if (gen !== translateGen) return;
      paintSegments();
      target = resolveBiliTranslateTarget(
        state.segments,
        uiLangToTranslateTarget(getUiLang?.() || 'zh'),
      );
      need = (state.segments || []).some((s) => segmentNeedsTranslation(s, target));
      hasContentZh = (state.segments || []).some((s) => String(s?.contentZh || '').trim());
      if (hasContentZh && !need) {
        translating = false;
        paintSegments();
        return;
      }
    }
    if (!need) {
      translating = false;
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
    apiRef?.toast?.(
      target === 'en'
        ? apiRef?.t('vidTranslatingEn') || '正在翻译成英文…'
        : apiRef?.t('vidTranslating') || '正在翻译字幕…',
    );
    // Free rails first; SW quietly falls back to public model (no chat「未完成」spam).
    // No onProgress toasts: they were stuck on「翻译字幕 0/18…」when free APIs die.
    const next = await ensureSegmentTranslations({
      segments: state.segments,
      platform: 'bili',
      videoId,
      mode: m,
      target,
      aroundIndex: activeSegIndex >= 0 ? activeSegIndex : 0,
      translateBatch: (batch) => translateBatchFree(batch, { target }),
      onBatch: (segs) => {
        if (gen !== translateGen || getSharedLangMode() === 'orig') return;
        state = { ...state, segments: segs };
        paintSegments();
      },
      shouldAbort: () => gen !== translateGen || getSharedLangMode() === 'orig',
    });
    if (gen === translateGen) {
      state = { ...state, segments: next };
      const stillNeed = (state.segments || []).some((s) =>
        segmentNeedsTranslation(s, target),
      );
      if (!stillNeed) {
        if (videoId !== ':') freeTranslateCoolUntil.delete(videoId);
      } else if (stillNeed) {
        if (videoId !== ':') freeTranslateCoolUntil.set(videoId, Date.now() + 3 * 60 * 1000);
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
  const key = biliVideoKey();
  const listEl = el('biliNotesList');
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
  const st = await send('bili_hosts_status');
  if (st && st.granted) return true;
  let granted = false;
  try {
    granted = !!(await chrome.permissions.request({ origins: BILI_HOST_ORIGINS }));
  } catch {
    granted = false;
  }
  if (granted) {
    await send('bili_hosts_enable', { alreadyGranted: true });
  }
  return granted;
}

async function hasHostsQuiet() {
  try {
    const st = await send('bili_hosts_status');
    return !!(st && st.granted);
  } catch {
    return false;
  }
}

async function loadTranscript({ force = false, quiet = false, resumeTranslate = true } = {}) {
  if (busy) return state;
  busy = true;
  if (!quiet) setStatus(apiRef?.t('biliLoading') || '拉取字幕中…');
  let shouldResume = false;
  try {
    const okHost = quiet ? await hasHostsQuiet() : await ensureHostsFromPanel();
    if (!okHost) {
      if (!quiet) setStatus(apiRef?.t('biliNeedPerm') || '需要授权 B站相关域名', 'err');
      return null;
    }
    const prevKey =
      String(state?.video?.bvid || '') + ':' + String(state?.video?.cid || '');
    const res = await send('bili_load', { force, alreadyGranted: true });
    if (!res || !res.ok) {
      const code = res && (res.code || res.error);
      const detail = String((res && res.error) || '').trim();
      const msg =
        code === 'not_bili_video' || code === 'missing_bvid'
          ? '当前不是 B站视频页'
          : code === 'bili_permission_denied' ||
              code === 'needsPermission' ||
              code === 'needs_host_permission'
            ? apiRef?.t('biliNeedPerm') || '未授予 B站权限'
            : code === 'no_subtitle' ||
                code === 'bili_http' ||
                code === 'bili_api' ||
                code === 'wbi_keys_missing' ||
                code === 'missing_cid'
              ? `${apiRef?.t('biliFetchFail') || '字幕拉取失败，请刷新视频页后重试'}${
                  detail && detail !== code ? `（${detail.slice(0, 60)}）` : ''
                }`
              : String((res && (res.error || res.code)) || '拉取失败');
      if (!quiet) setStatus(msg, 'err');
      else if (code !== 'not_bili_video' && code !== 'missing_bvid') {
        // 静默拉取时：非视频页不 toast，避免打断授权后的引导动画
        apiRef?.toast?.(msg);
      }
      return null;
    }
    const nextKey =
      String(res.video?.bvid || '') + ':' + String(res.video?.cid || '');
    // Switching videos: cancel in-flight translate from the previous page.
    if (prevKey && nextKey && prevKey !== nextKey) {
      translateGen += 1;
      translating = false;
    }
    state = {
      url: res.url,
      tabId: res.tabId,
      video: res.video || {},
      segments: res.segments || [],
      overview:
        state?.video?.bvid && res.video?.bvid && state.video.bvid === res.video.bvid && String(state.video?.cid||'') === String(res.video?.cid||'')
          ? state.overview || null
          : null,
      folderTitle: res.folderTitle || '',
    };
    // Hydrate cache only here — network translate resumes after busy unlock.
    if (getSharedLangMode() !== 'orig' && state.segments.length) {
      try {
        const target = resolveBiliTranslateTarget(
          state.segments,
          uiLangToTranslateTarget(getUiLang?.() || 'zh'),
        );
        const videoId = nextKey;
        const cached = await loadTranslationMap('bili', videoId, target);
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
    // New video while 中文/双语 is on — restart free translate (was cache-only before).
    if (shouldResume && getSharedLangMode() !== 'orig' && state?.segments?.length) {
      void applyLangMode(getSharedLangMode(), { translate: true, fromResume: true });
    }
  }
}

export async function ensureBiliTranscript(opts = {}) {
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
  const res = await send('bili_seek', { tabId, seconds });
  if (!res || !res.ok) {
    apiRef?.toast?.(apiRef?.t('biliSeekFail') || '跳转失败');
  }
}

async function currentSeconds() {
  const tabId = await ensureTabId();
  if (tabId == null) return 0;
  try {
    const res = await send('bili_now', { tabId });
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

export async function archiveBiliPack() {
  if (!state?.segments?.length && !state?.overview) {
    setStatus(apiRef?.t('biliArchiveNeed') || '请先生成概览', 'err');
    return { ok: false };
  }
  try {
    const res = await send('bili_archive', {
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
    const base = apiRef?.t('biliSavedHint') || '已写入历史，并可在「已保存」按分区查看';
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
  const v = st?.video || {};
  return `${v.bvid || ''}:${v.cid || ''}`;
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
export function initBiliPanel(api) {
  apiRef = api;
  const drawer = el('biliDrawer');
  if (!drawer || drawer.dataset.bound) return;
  drawer.dataset.bound = '1';

  loadBiliBarPrefs().catch(() => {});

  searchCtl = createSearchController({
    getSegments: () => state?.segments || [],
    onSeek: (index, from) => {
      markActiveSegment(index);
      seekTo(from);
    },
    input: /** @type {HTMLInputElement|null} */ (el('biliSubSearch')),
    countEl: el('biliSubSearchCount'),
    metaEl: el('biliSubSearchMeta'),
    prevBtn: null,
    nextBtn: null,
    listEl: el('biliSubList'),
    onChange: () => {
      paintSegments();
    },
  });

  el('biliLangMode')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const startBtn = e.target.closest('[data-lang-act="start-translate"]');
    if (startBtn) {
      e.preventDefault();
      applyLangMode(getSharedLangMode(), { translate: true, force: true }).catch(() => {});
      const details = el('biliLangMode');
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
    const details = el('biliLangMode');
    if (details instanceof HTMLDetailsElement) details.open = false;
  });
  el('chkBiliAutoTranslate')?.addEventListener('change', async (e) => {
    e.stopPropagation();
    const on = !!e.target?.checked;
    await setAutoTranslatePref(on);
    paintLangModeButtons(el('biliLangMode'), getSharedLangMode());
    apiRef?.toast?.(
      on
        ? apiRef?.t('vidTranslateAutoOn') || '已开启自动翻译'
        : apiRef?.t('vidTranslateAutoOff') || '已关闭自动翻译（省额度）',
    );
    if (on && getSharedLangMode() !== 'orig') {
      applyLangMode(getSharedLangMode(), { translate: true, force: true }).catch(() => {});
    }
  });
  el('chkBiliAutoTranslate')?.addEventListener('click', (e) => e.stopPropagation());

  el('btnBiliNoteAdd')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const key = biliVideoKey();
    const input = /** @type {HTMLInputElement|null} */ (el('biliNoteInput'));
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
      (apiRef?.t('vidStampAdded') || '已加记忆播放点 {t}').replace(
        '{t}',
        secondsToTimestamp(t),
      ),
    );
    refreshNotesUi().catch(() => {});
  });
  el('biliNoteInput')?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      el('btnBiliNoteAdd')?.click();
    }
  });
  el('btnBiliNotesSave')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const key = biliVideoKey();
    if (!key) return;
    const bag = await loadNotesBag();
    const notes = bag[key] || [];
    if (!notes.length) {
      apiRef?.toast?.(apiRef?.t('vidNotesEmptyHint') || '暂无记忆播放点，先添加');
      return;
    }
    const vid = String(state?.video?.bvid || '');
    const title = String(state?.video?.title || vid || 'B站');
    let added = 0;
    try {
      const { saveRecord } = await import('../saved/saved-store.js');
      for (const n of notes) {
        const url = vid
          ? `https://www.bilibili.com/video/${vid}?t=${Math.floor(n.t)}`
          : String(state?.url || '');
        try {
          await saveRecord({
            platform: 'bilibili',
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
        ? (apiRef?.t('vidStampsSavedN') || '已收藏 {n} 个记忆播放点').replace(
            '{n}',
            String(added),
          )
        : apiRef?.t('vidStampSaveFail') || '记忆播放点收藏失败',
    );
  });

  el('btnBiliDigest')?.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!state?.segments?.length) {
      const st = await loadTranscript({ force: false });
      if (!st?.segments?.length) return;
    }
    runDigest({ auto: false });
  });
  el('btnBiliSave')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    archiveBiliPack().catch(() => {});
  });
  const autoChk = el('chkBiliAutoDigest');
  autoChk?.addEventListener('click', (e) => e.stopPropagation());
  autoChk?.addEventListener('change', (e) => {
    e.stopPropagation();
    setAutoDigestPref(!!autoChk.checked);
  });
  el('biliAutoWrap')?.addEventListener('click', (e) => e.stopPropagation());

  const catChk = el('chkBiliCatalog');
  catChk?.addEventListener('click', (e) => e.stopPropagation());
  catChk?.addEventListener('change', (e) => {
    e.stopPropagation();
    setSubCatalogPref(!!catChk.checked);
  });
  el('biliCatalogWrap')?.addEventListener('click', (e) => e.stopPropagation());

  const subList = el('biliSubList');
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
    const ctx = ensureNotesCtx();
    ctx.hidden = false;
    ctx.style.left = `${Math.min(e.clientX, window.innerWidth - 180)}px`;
    ctx.style.top = `${Math.min(e.clientY, window.innerHeight - 90)}px`;
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      const ctx = el('biliNotesCtx');
      const pop = el('biliNotesPop');
      const t = e.target;
      if (ctx && !ctx.hidden && !(t instanceof Node && ctx.contains(t))) {
        ctx.hidden = true;
      }
      if (
        pop &&
        !pop.hidden &&
        !(t instanceof Node && pop.contains(t)) &&
        !(t instanceof Element && t.closest?.('[data-act="manage-notes"]'))
      ) {
        // Keep pop open when interacting inside it; close on outside click.
        if (!(t instanceof Node && pop.contains(t))) pop.hidden = true;
      }
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideNotesPop();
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
  if (log && !log.dataset.biliSeekBound) {
    log.dataset.biliSeekBound = '1';
    log.addEventListener('click', (e) => {
      const a = e.target.closest('a[href*="bilibili.com/video/"]');
      if (!a) return;
      try {
        const u = new URL(a.href);
        let sec = null;
        const tParam = u.searchParams.get('t');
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

export async function refreshBiliPanelForUrl(url) {
  await loadBiliBarPrefs();
  const on = isBiliVideoUrl(url);
  paintDrawerVisibility(on);
  if (!on) {
    if (state && !isBiliVideoUrl(state.url)) state = null;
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

  const nextBv = parseBiliVideoUrl(url)?.bvid || '';
  if (state?.segments?.length && nextBv && String(state.video?.bvid || '') === nextBv) {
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
    // 独立弹窗授权，不在侧栏塞失败选项 / 找授权按钮
    apiRef?.openVidAuthSheet?.({
      platform: 'bili',
      siteLabel: 'B站',
      ensureSite: () => ensureHostsFromPanel(),
      onGranted: () => {
        loadTranscript({ force: false, quiet: true }).then((st) => {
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

export function biliOverviewMarkdown() {
  return formatBiliOverviewMarkdown();
}

export function paintBiliChrome() {
  paintSummary();
  paintAutoToggle();
  paintCatalogToggle();
  paintLangModeButtons(el('biliLangMode'), getSharedLangMode());
  paintSegments();
}

export { BILI_DIGEST_TOKEN, isBiliVideoUrl, seekTo };

