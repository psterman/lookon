/**
 * Sidepanel helpers shared by yt-panel / bili-panel for search, export,
 * lang mode, notes, and translation cache.
 */

import {
  VIDEO_LANG_MODE_KEY,
  VIDEO_AUTO_TRANSLATE_KEY,
  VIDEO_NOTES_KEY,
  VIDEO_TRANSLATION_CACHE_KEY,
  VIDEO_TRANSLATION_MAX_SEGS,
  normalizeLangMode,
  findSegmentMatches,
  nextMatch,
  highlightRangesHtml,
  segmentsToSrt,
  segmentsToTxt,
  mergeZhOntoSegments,
  segmentDisplayText,
  escapeHtml,
  exportFilenameStem,
  downloadTextFile,
  upsertVideoNote,
  removeVideoNote,
  normalizeNotesBag,
  videoNotesKey,
  translationCacheKey,
  readTranslationCacheEntry,
  writeTranslationCacheEntry,
  translationBatches,
  buildTranslateBatchPrompt,
  parseTranslateBatchAnswer,
  parseSubtitleImport,
  textLooksChinese,
  textLooksEnglish,
  segmentsMostlyChinese,
  segmentNeedsZhTranslation,
  segmentNeedsTranslation,
  uiLangToTranslateTarget,
  resolveBiliTranslateTarget,
} from './video-transcript-core.js';
import { secondsToTimestamp } from './bili-subtitle.js';
import { t, getUiLang } from '../i18n/i18n.js';

function preferCnLinks() {
  const lang = String(getUiLang?.() || '').toLowerCase();
  return lang.startsWith('zh');
}

export { secondsToTimestamp };

export {
  VIDEO_LANG_MODE_KEY,
  VIDEO_AUTO_TRANSLATE_KEY,
  VIDEO_NOTES_KEY,
  normalizeLangMode,
  findSegmentMatches,
  nextMatch,
  highlightRangesHtml,
  segmentsToSrt,
  segmentsToTxt,
  mergeZhOntoSegments,
  segmentDisplayText,
  escapeHtml,
  exportFilenameStem,
  downloadTextFile,
  videoNotesKey,
  translationCacheKey,
  parseSubtitleImport,
  textLooksChinese,
  textLooksEnglish,
  segmentsMostlyChinese,
  segmentNeedsZhTranslation,
  segmentNeedsTranslation,
  uiLangToTranslateTarget,
  resolveBiliTranslateTarget,
};

/** @type {LangMode} */
let sharedLangMode = 'orig';
/** Opt-in auto network translate. Default off — saves free-quota. */
let autoTranslateOn = false;

/** @typedef {'orig' | 'zh' | 'bi'} LangMode */

export function getSharedLangMode() {
  return sharedLangMode;
}

export function getAutoTranslatePref() {
  return !!autoTranslateOn;
}

export async function loadSharedLangMode() {
  try {
    const data = await chrome.storage.local.get([
      VIDEO_LANG_MODE_KEY,
      VIDEO_AUTO_TRANSLATE_KEY,
    ]);
    sharedLangMode = normalizeLangMode(data[VIDEO_LANG_MODE_KEY]);
    autoTranslateOn = data[VIDEO_AUTO_TRANSLATE_KEY] === true;
  } catch {
    sharedLangMode = 'orig';
    autoTranslateOn = false;
  }
  return sharedLangMode;
}

export async function setSharedLangMode(mode) {
  sharedLangMode = normalizeLangMode(mode);
  try {
    // Don't await — UI switch should feel instant; storage can catch up.
    void chrome.storage.local.set({ [VIDEO_LANG_MODE_KEY]: sharedLangMode });
  } catch {
    /* ignore */
  }
  return sharedLangMode;
}

export async function setAutoTranslatePref(on) {
  autoTranslateOn = !!on;
  try {
    void chrome.storage.local.set({ [VIDEO_AUTO_TRANSLATE_KEY]: autoTranslateOn });
  } catch {
    /* ignore */
  }
  return autoTranslateOn;
}

/**
 * Whether this applyLangMode call should spend network/quota.
 * Cache hydrate always runs; network only on force / auto-on / same-mode retry.
 */
export function shouldNetworkTranslate({
  translate = true,
  fromResume = false,
  force = false,
  prevMode = 'orig',
  nextMode = 'orig',
} = {}) {
  if (!translate) return false;
  const m = normalizeLangMode(nextMode);
  if (m === 'orig') return false;
  if (force) return true;
  if (getAutoTranslatePref()) return true;
  // Re-clicking the same 中文/双语 = explicit retry / start (not a silent auto).
  if (!fromResume && normalizeLangMode(prevMode) === m) return true;
  return false;
}

export function paintLangModeButtons(root, mode) {
  if (!root) return;
  const m = normalizeLangMode(mode);
  let label = '';
  root.querySelectorAll('[data-mode]').forEach((btn) => {
    const on = btn.getAttribute('data-mode') === m;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) label = String(btn.textContent || '').trim();
  });
  const cur = root.querySelector?.('.bili-lang-cur');
  if (cur && label) cur.textContent = label;
  paintLangTranslateControls(root, m);
}

/** Sync「开始翻译」+「自动翻译」controls inside the lang dropdown. */
export function paintLangTranslateControls(root, mode) {
  if (!root) return;
  const m = normalizeLangMode(mode ?? getSharedLangMode());
  const startBtn = root.querySelector?.('[data-lang-act="start-translate"]');
  const autoLab = root.querySelector?.('[data-lang-act="auto-translate"]');
  const autoChk = autoLab?.querySelector?.('input[type="checkbox"]');
  const showStart = m === 'zh' || m === 'bi';
  if (startBtn instanceof HTMLElement) {
    startBtn.hidden = !showStart;
    startBtn.disabled = !showStart;
  }
  if (autoChk instanceof HTMLInputElement) {
    autoChk.checked = getAutoTranslatePref();
  }
  if (autoLab instanceof HTMLElement) {
    autoLab.classList.toggle('is-on', getAutoTranslatePref());
  }
}

/**
 * @param {object} opts
 * @param {() => Array} opts.getSegments
 * @param {(i: number, from: number) => void} opts.onSeek
 * @param {HTMLInputElement | null} opts.input
 * @param {HTMLElement | null} opts.countEl
 * @param {HTMLElement | null} [opts.metaEl]
 * @param {HTMLElement | null} opts.prevBtn
 * @param {HTMLElement | null} opts.nextBtn
 * @param {HTMLElement | null} opts.listEl
 * @param {string} [opts.rowSelector]
 * @param {(info: { query: string, matches: Array, cursor: number }) => void} [opts.onChange]
 */
export function createSearchController(opts) {
  let query = '';
  let matches = [];
  let cursor = -1;
  const rowSelector = opts.rowSelector || '.bili-cat-row';

  const paintCount = () => {
    if (opts.countEl) {
      if (!query) {
        opts.countEl.textContent = '';
        opts.countEl.removeAttribute('title');
      } else if (!matches.length) {
        opts.countEl.textContent = t('vidSearchNone') || '无';
        opts.countEl.title = t('vidSearchNoneTitle') || '无匹配结果';
      } else {
        opts.countEl.textContent = `${cursor + 1}/${matches.length}`;
        opts.countEl.title = t('vidSubSummary', { n: matches.length });
      }
    }
    if (opts.metaEl) {
      if (!query) {
        opts.metaEl.hidden = true;
        opts.metaEl.textContent = '';
      } else if (!matches.length) {
        opts.metaEl.hidden = false;
        opts.metaEl.textContent = t('vidSearchNoneTitle') || '无匹配结果';
      } else {
        opts.metaEl.hidden = false;
        opts.metaEl.textContent = `${t('vidSubSummary', { n: matches.length })} · ${cursor + 1}`;
      }
    }
  };

  const clearRowMarks = () => {
    opts.listEl?.querySelectorAll(`${rowSelector}.is-hit`).forEach((row) => {
      row.classList.remove('is-hit', 'is-hit-on');
    });
  };

  const applyHighlights = () => {
    clearRowMarks();
    if (!opts.listEl || !matches.length) return;
    const byIndex = new Map(matches.map((m) => [m.index, m]));
    opts.listEl.querySelectorAll(rowSelector).forEach((row) => {
      const i = Number(row.dataset.index);
      const hit = byIndex.get(i);
      if (!hit) return;
      row.classList.add('is-hit');
      if (matches[cursor]?.index === i) row.classList.add('is-hit-on');
      // Body HTML (incl. bilingual + mark) is painted by catalogRowHtml; only classes here.
    });
  };

  const jumpCursor = (dir) => {
    if (!matches.length) return;
    cursor = nextMatch(matches, cursor, dir);
    const hit = matches[cursor];
    if (!hit) return;
    paintCount();
    applyHighlights();
    const row = opts.listEl?.querySelector(`${rowSelector}[data-index="${hit.index}"]`);
    try {
      row?.scrollIntoView({ block: 'nearest' });
    } catch {
      /* ignore */
    }
    opts.onSeek?.(hit.index, hit.from);
    opts.onChange?.({ query, matches, cursor });
  };

  const runQuery = (raw, { seek = false, notify = true } = {}) => {
    query = String(raw || '').trim();
    matches = findSegmentMatches(opts.getSegments() || [], query);
    cursor = matches.length ? 0 : -1;
    paintCount();
    if (!query) clearRowMarks();
    else applyHighlights();
    if (notify) opts.onChange?.({ query, matches, cursor });
    if (seek && matches[0]) {
      opts.onSeek?.(matches[0].index, matches[0].from);
      const row = opts.listEl?.querySelector(
        `${rowSelector}[data-index="${matches[0].index}"]`,
      );
      try {
        row?.scrollIntoView({ block: 'nearest' });
      } catch {
        /* ignore */
      }
    }
    return matches;
  };

  opts.input?.addEventListener('input', () => {
    runQuery(opts.input.value, { seek: false });
  });
  opts.input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!matches.length) runQuery(opts.input.value, { seek: true });
      else jumpCursor(e.shiftKey ? -1 : 1);
    }
  });
  opts.prevBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    jumpCursor(-1);
  });
  opts.nextBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    jumpCursor(1);
  });

  return {
    getQuery: () => query,
    getMatches: () => matches,
    getCursor: () => cursor,
    refresh: (seek = false) => runQuery(opts.input?.value || query, { seek, notify: false }),
    clear: () => {
      if (opts.input) opts.input.value = '';
      runQuery('', { seek: false });
    },
  };
}

export function exportSegmentsDownload(segments, { mode, title, kind, filename }) {
  const m = normalizeLangMode(mode);
  const stem = exportFilenameStem(filename || title, 'subtitles');
  if (kind === 'srt') {
    downloadTextFile(
      stem.toLowerCase().endsWith('.srt') ? stem : `${stem}.srt`,
      segmentsToSrt(segments, { mode: m }),
      'application/x-subrip;charset=utf-8',
    );
    return;
  }
  downloadTextFile(
    stem.toLowerCase().endsWith('.txt') ? stem : `${stem}.txt`,
    segmentsToTxt(segments, { mode: m }),
    'text/plain;charset=utf-8',
  );
}

/**
 * Build export body for a chosen format.
 * @param {Array} segments
 * @param {{ mode?: LangMode, kind?: 'srt'|'txt' }} opts
 */
export function exportSegmentsBody(segments, opts = {}) {
  const m = normalizeLangMode(opts.mode);
  const kind = opts.kind === 'srt' ? 'srt' : 'txt';
  if (kind === 'srt') return segmentsToSrt(segments, { mode: m });
  return segmentsToTxt(segments, { mode: m });
}

export async function loadNotesBag() {
  try {
    const data = await chrome.storage.local.get(VIDEO_NOTES_KEY);
    return normalizeNotesBag(data[VIDEO_NOTES_KEY]);
  } catch {
    return {};
  }
}

export async function saveNotesBag(bag) {
  try {
    await chrome.storage.local.set({ [VIDEO_NOTES_KEY]: normalizeNotesBag(bag) });
  } catch {
    /* ignore */
  }
}

export async function addNoteForVideo(videoKey, note) {
  const bag = await loadNotesBag();
  const next = upsertVideoNote(bag, videoKey, note);
  await saveNotesBag(next);
  return next[videoKey] || [];
}

/**
 * Calm idle empty-state before / without a usable subtitle track.
 * Primary: tip AI chat or a sample video. Manual retry/import stays folded.
 * @param {(key: string, vars?: object) => string} [tFn]
 * @param {{ reason?: string }} [opts]
 */
export function renderNoSubtitleEmptyHtml(tFn = t, opts = {}) {
  const tr = typeof tFn === 'function' ? tFn : t;
  const cn = preferCnLinks();
  const aiHref = cn ? 'https://www.doubao.com/chat/' : 'https://chatgpt.com/';
  const aiSite = cn ? '豆包' : 'ChatGPT';
  const vidHref = cn
    ? 'https://www.bilibili.com/video/BV1GJ411x7h7'
    : 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
  const vidSite = cn ? 'B 站示例' : 'YouTube 示例';
  const title = escapeHtml(tr('vidIdleTitle') || '字幕目录待命中');
  const lead = escapeHtml(
    tr('vidIdleLead') || '不必现在操作。想看实际效果时，打开下面任一页面即可。',
  );
  const aiTitle = escapeHtml(tr('vidIdleAiTitle') || 'AI 对话页');
  const aiBody = escapeHtml(
    tr('vidIdleAiBody', { site: aiSite }) ||
      `在 ${aiSite} 等对话页，侧栏可同步会话目录`,
  );
  const vidTitle = escapeHtml(tr('vidIdleVidTitle') || '带字幕的视频');
  const vidBody = escapeHtml(
    tr('vidIdleVidBody', { site: vidSite }) ||
      `打开 ${vidSite}（需有字幕）即可看到字幕轨与目录`,
  );
  const more = escapeHtml(tr('vidIdleMore') || '当前页没有字幕？手动处理');
  const reason = escapeHtml(
    String(opts.reason || '').trim() ||
      tr('vidNoSubReason') ||
      '画面烧录字幕无法识别。请开启 CC / 自动字幕后重试，或手动导入字幕文件。',
  );
  const retry = escapeHtml(tr('vidNoSubRetry') || '重新拉取');
  const paste = escapeHtml(tr('vidNoSubPaste') || '粘贴字幕');
  const file = escapeHtml(tr('vidNoSubFile') || '导入文件');
  const apply = escapeHtml(tr('vidNoSubApply') || '应用');
  const cancel = escapeHtml(tr('vidNoSubCancel') || '取消');
  const hint = escapeHtml(
    tr('vidNoSubHint') ||
      '也可先在下方写时间戳笔记；导入支持 SRT / VTT / [分:秒] 文本。',
  );
  const ph = escapeHtml(
    tr('vidNoSubPastePh') ||
      '粘贴 SRT、VTT，或形如：\n[00:12] 第一句\n[00:18] 第二句',
  );
  return `<div class="bili-nosub is-idle" data-nosub>
  <p class="bili-nosub-title">${title}</p>
  <p class="bili-nosub-desc">${lead}</p>
  <div class="bili-nosub-tips">
    <a class="bili-nosub-tip" href="${aiHref}" target="_blank" rel="noopener">
      <strong>${aiTitle}</strong>
      <span>${aiBody}</span>
    </a>
    <a class="bili-nosub-tip" href="${escapeHtml(vidHref)}" target="_blank" rel="noopener">
      <strong>${vidTitle}</strong>
      <span>${vidBody}</span>
    </a>
  </div>
  <details class="bili-nosub-more">
    <summary>${more}</summary>
    <p class="bili-nosub-desc">${reason}</p>
    <div class="bili-nosub-acts">
      <button type="button" class="bili-nosub-btn" data-nosub-act="retry">${retry}</button>
      <button type="button" class="bili-nosub-btn" data-nosub-act="paste">${paste}</button>
      <label class="bili-nosub-btn bili-nosub-file">
        ${file}
        <input type="file" accept=".srt,.vtt,.txt,text/plain,text/vtt" data-nosub-file hidden />
      </label>
    </div>
    <p class="bili-nosub-hint">${hint}</p>
    <div class="bili-nosub-import" data-nosub-import hidden>
      <textarea class="bili-nosub-ta" data-nosub-ta rows="7" placeholder="${ph}"></textarea>
      <div class="bili-nosub-acts">
        <button type="button" class="bili-nosub-btn is-primary" data-nosub-act="apply">${apply}</button>
        <button type="button" class="bili-nosub-btn" data-nosub-act="cancel">${cancel}</button>
      </div>
    </div>
  </details>
</div>`;
}

/**
 * Bind once on the subtitle list host. Safe to call repeatedly.
 * @param {HTMLElement | null} host
 * @param {{
 *   onRetry?: () => void | Promise<void>,
 *   onApply?: (segments: Array<{from:number,to:number,content:string}>) => void | Promise<void>,
 *   onError?: (msg: string) => void,
 *   t?: (key: string, vars?: object) => string,
 * }} handlers
 */
export function bindNoSubtitleEmpty(host, handlers = {}) {
  if (!host || host.dataset.nosubBound === '1') return;
  host.dataset.nosubBound = '1';
  const tr = typeof handlers.t === 'function' ? handlers.t : t;

  const showImport = (open, seed = '') => {
    const box = host.querySelector('[data-nosub-import]');
    const ta = /** @type {HTMLTextAreaElement|null} */ (host.querySelector('[data-nosub-ta]'));
    if (!box) return;
    box.hidden = !open;
    if (open && ta) {
      if (seed) ta.value = seed;
      ta.focus();
    }
  };

  const applyText = async (raw) => {
    const segs = parseSubtitleImport(raw);
    if (!segs.length) {
      handlers.onError?.(
        tr('vidNoSubParseFail') || '无法解析：请粘贴 SRT / VTT / [分:秒] 文本',
      );
      return;
    }
    await handlers.onApply?.(segs);
  };

  host.addEventListener('click', (e) => {
    const tEl = /** @type {HTMLElement|null} */ (e.target instanceof Element ? e.target : null);
    if (!tEl) return;
    const actBtn = tEl.closest('[data-nosub-act]');
    if (!actBtn || !host.contains(actBtn)) return;
    e.preventDefault();
    e.stopPropagation();
    const act = actBtn.getAttribute('data-nosub-act');
    if (act === 'retry') {
      handlers.onRetry?.();
      return;
    }
    if (act === 'paste') {
      showImport(true);
      return;
    }
    if (act === 'cancel') {
      showImport(false);
      return;
    }
    if (act === 'apply') {
      const ta = /** @type {HTMLTextAreaElement|null} */ (host.querySelector('[data-nosub-ta]'));
      applyText(ta?.value || '').catch(() => {});
    }
  });

  host.addEventListener('change', (e) => {
    const input = /** @type {HTMLInputElement|null} */ (
      e.target instanceof HTMLInputElement && e.target.matches('[data-nosub-file]')
        ? e.target
        : null
    );
    if (!input || !host.contains(input)) return;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      showImport(true, text);
      applyText(text).catch(() => {});
    };
    reader.onerror = () => {
      handlers.onError?.(tr('vidNoSubFileFail') || '读取文件失败');
    };
    reader.readAsText(file);
  });
}

export async function deleteNoteForVideo(videoKey, noteId) {
  const bag = await loadNotesBag();
  const next = removeVideoNote(bag, videoKey, noteId);
  await saveNotesBag(next);
  return next[videoKey] || [];
}

/**
 * Paint notes list.
 * @param {HTMLElement | null} listEl
 * @param {Array<{ id: string, t: number, text: string }>} notes
 * @param {(note: object) => void} onSeek
 * @param {(id: string) => void} onDelete
 */
export function paintNotesList(listEl, notes, onSeek, onDelete) {
  if (!listEl) return;
  listEl.replaceChildren();
  const list = Array.isArray(notes) ? notes : [];
  if (!list.length) {
    const empty = document.createElement('p');
    empty.className = 'bili-empty';
    empty.textContent = t('vidNotesEmpty') || '暂无笔记';
    listEl.appendChild(empty);
    return;
  }
  for (const n of list) {
    const row = document.createElement('div');
    row.className = 'bili-note-row';
    row.dataset.id = n.id;
    const tBtn = document.createElement('button');
    tBtn.type = 'button';
    tBtn.className = 'bili-note-t';
    tBtn.textContent = secondsToTimestamp(n.t);
    tBtn.addEventListener('click', () => onSeek?.(n));
    const body = document.createElement('p');
    body.className = 'bili-note-q';
    body.textContent = n.text;
    body.title = n.text;
    body.addEventListener('click', () => onSeek?.(n));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'bili-note-del';
    del.setAttribute('aria-label', t('vidDelete') || '删除');
    del.textContent = '×';
    del.addEventListener('click', (e) => {
      e.preventDefault();
      onDelete?.(n.id);
    });
    row.append(tBtn, body, del);
    listEl.appendChild(row);
  }
}

export async function loadTranslationMap(platform, videoId, target = '') {
  const key = translationCacheKey(platform, videoId, target);
  try {
    const data = await chrome.storage.local.get(VIDEO_TRANSLATION_CACHE_KEY);
    return readTranslationCacheEntry(data[VIDEO_TRANSLATION_CACHE_KEY], key) || null;
  } catch {
    return null;
  }
}

export async function saveTranslationMap(platform, videoId, map, target = '') {
  const key = translationCacheKey(platform, videoId, target);
  try {
    const data = await chrome.storage.local.get(VIDEO_TRANSLATION_CACHE_KEY);
    const next = writeTranslationCacheEntry(data[VIDEO_TRANSLATION_CACHE_KEY], key, map);
    await chrome.storage.local.set({ [VIDEO_TRANSLATION_CACHE_KEY]: next });
  } catch {
    /* ignore */
  }
}

/**
 * Free subtitle translate via background rail_translate (Google/MyMemory).
 * Avoids chat/LLM so bilingual switch does not spam Kilo or leave「未完成」chips.
 * @param {Array<{ index: number, content: string }>} batch
 * @param {{ target?: string, provider?: string }} [opts]
 * @returns {Promise<{ i: number, zh: string }[]>}
 */
/** Last free-translate failure code from translateBatchFree (quota/timeout/blocked). */
let lastFreeTranslateCode = '';

export function getLastFreeTranslateCode() {
  return lastFreeTranslateCode;
}

export async function translateBatchFree(batch, opts = {}) {
  const list = Array.isArray(batch) ? batch : [];
  if (!list.length) return [];
  const target = String(opts.target || 'zh-CN');
  lastFreeTranslateCode = '';
  try {
    const send = chrome.runtime.sendMessage({
      type: 'rail_translate',
      payload: {
        items: list.map((b) => ({
          i: Number(b.index),
          text: String(b.content || '').replace(/\s+/g, ' ').trim(),
        })),
        target,
        provider: String(opts.provider || 'auto'),
      },
    });
    // Allow free rails (~10s) + quiet public-LLM fallback (~55s) inside SW.
    const res = await Promise.race([
      send,
      new Promise((_, reject) => {
        setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), 60000);
      }),
    ]);
    if (!res || res.code === 'use_llm') return [];
    if (res.code === 'no_llm' && !(Array.isArray(res.rows) && res.rows.length)) {
      lastFreeTranslateCode = 'no_llm';
      throw Object.assign(new Error('no_llm'), { code: 'no_llm', fatal: true });
    }
    const byIndex = new Map(
      list.map((b) => [Number(b.index), String(b.content || '').replace(/\s+/g, ' ').trim()]),
    );
    const rows = Array.isArray(res.rows) ? res.rows : [];
    const filtered = rows
      .map((r) => ({
        i: Number(r?.i),
        zh: String(r?.zh || '').trim(),
      }))
      .filter((r) => {
        if (!Number.isFinite(r.i) || r.i < 0 || !r.zh) return false;
        const src = byIndex.get(r.i) || '';
        if (!src || r.zh === src) return false;
        // Reject Chinese-as-English (and inverse) so bilingual can retry later.
        if (
          (target === 'en' || target.startsWith('en')) &&
          /[\u4e00-\u9fff]/.test(r.zh) &&
          !/[A-Za-z]{4,}/.test(r.zh)
        ) {
          return false;
        }
        return true;
      });
    const code = String(res.code || '');
    if (
      !filtered.length &&
      (code === 'quota' || code === 'timeout' || code === 'blocked' || code === 'rail_translate_timeout')
    ) {
      lastFreeTranslateCode = code === 'rail_translate_timeout' ? 'timeout' : code;
      const err = Object.assign(new Error(lastFreeTranslateCode), {
        code: lastFreeTranslateCode,
        fatal: true,
      });
      throw err;
    }
    if (!filtered.length && code) lastFreeTranslateCode = code;
    return filtered;
  } catch (e) {
    if (e?.fatal) throw e;
    lastFreeTranslateCode = e?.code === 'timeout' ? 'timeout' : lastFreeTranslateCode || 'blocked';
    const err = Object.assign(new Error(lastFreeTranslateCode), {
      code: lastFreeTranslateCode,
      fatal: true,
    });
    throw err;
  }
}

/**
 * Ensure segments have contentZh for zh/bi modes.
 * Progressive: paint after each batch (competitors stream partial results).
 * Prefer translateBatch / free rail_translate over LLM chat.
 * @param {object} opts
 * @param {Array} opts.segments
 * @param {string} opts.platform
 * @param {string} opts.videoId
 * @param {LangMode} opts.mode
 * @param {(batch: Array<{index:number,content:string}>) => Promise<{i:number,zh:string}[]>} [opts.translateBatch]
 * @param {(prompt: string) => Promise<string>} [opts.askModel] — LLM fallback only
 * @param {(msg: string) => void} [opts.onProgress]
 * @param {(segs: Array, info: { done: number, total: number, batch: number }) => void} [opts.onBatch]
 * @param {string} [opts.target] — machine-translate target (zh-CN / en / …)
 * @param {number} [opts.aroundIndex] — prefer cues near playback
 * @param {() => boolean} [opts.shouldAbort]
 */
export async function ensureSegmentTranslations(opts) {
  const mode = normalizeLangMode(opts.mode);
  let segs = Array.isArray(opts.segments) ? opts.segments.map((s) => ({ ...s })) : [];
  if (mode === 'orig' || !segs.length) return segs;

  const target = String(opts.target || 'zh-CN').trim() || 'zh-CN';
  const cached = await loadTranslationMap(opts.platform, opts.videoId, target);
  if (cached) segs = mergeZhOntoSegments(segs, cached);

  const batches = translationBatches(segs, undefined, {
    aroundIndex: opts.aroundIndex,
    target,
  });
  if (!batches.length) {
    opts.onBatch?.(segs, { done: segs.length, total: segs.length, batch: 0 });
    return segs;
  }

  const hasFree = typeof opts.translateBatch === 'function';
  const hasLlm = typeof opts.askModel === 'function';
  if (!hasFree && !hasLlm) {
    opts.onBatch?.(segs, { done: 0, total: 0, batch: 0 });
    return segs;
  }

  /** @type {Record<string, string>} */
  const map = { ...(cached || {}) };
  const totalNeed = batches.reduce((n, b) => n + b.length, 0);
  let done = 0;
  let batchNo = 0;

  const applyRows = async (rows) => {
    if (!rows.length) return false;
    for (const row of rows) map[String(row.i)] = row.zh;
    segs = mergeZhOntoSegments(segs, rows);
    await saveTranslationMap(opts.platform, opts.videoId, map, target);
    opts.onBatch?.(segs, { done, total: totalNeed, batch: batchNo });
    return true;
  };

  let fatalFree = false;
  const translateOneBatch = async (batch) => {
    if (hasFree && !fatalFree) {
      try {
        const freeRows = await opts.translateBatch(batch);
        if (Array.isArray(freeRows) && freeRows.length) {
          return freeRows
            .map((r) => ({
              i: Number(r?.i),
              zh: String(r?.zh || '').trim(),
            }))
            .filter((r) => Number.isFinite(r.i) && r.i >= 0 && r.zh);
        }
        // Empty free result — channel dead; skip half-retries that spam「0/18…」.
        fatalFree = !hasLlm;
        if (!hasLlm) return [];
      } catch (e) {
        fatalFree = !hasLlm || !!e?.fatal;
        if (!hasLlm) return [];
        /* fall through to LLM only if provided */
      }
    }
    if (!hasLlm) return [];
    const prompt = buildTranslateBatchPrompt(batch, target);
    let answer = '';
    try {
      answer = await opts.askModel(prompt);
    } catch {
      return [];
    }
    return parseTranslateBatchAnswer(answer);
  };

  for (const batch of batches) {
    if (opts.shouldAbort?.() || fatalFree) break;
    batchNo += 1;
    let rows = await translateOneBatch(batch);
    // LLM path only: empty parse often means truncated JSON — retry halves.
    if (!rows.length && batch.length > 1 && hasLlm && !fatalFree) {
      const mid = Math.ceil(batch.length / 2);
      const left = await translateOneBatch(batch.slice(0, mid));
      if (left.length) {
        done += left.length;
        await applyRows(left);
        opts.onProgress?.(`翻译字幕 ${Math.min(totalNeed, done)}/${totalNeed}…`);
      }
      if (opts.shouldAbort?.()) break;
      const right = await translateOneBatch(batch.slice(mid));
      if (right.length) {
        done += right.length;
        await applyRows(right);
        opts.onProgress?.(`翻译字幕 ${Math.min(totalNeed, done)}/${totalNeed}…`);
      }
      continue;
    }
    if (!rows.length) {
      // Free channel dead — stop immediately (avoids「翻译字幕 0/18…」spam).
      if (hasFree && !hasLlm) break;
      continue;
    }
    done += rows.length;
    await applyRows(rows);
    // Only toast after real progress — start toast already comes from applyLangMode.
    opts.onProgress?.(`翻译字幕 ${Math.min(totalNeed, done)}/${totalNeed}…`);
  }
  await saveTranslationMap(opts.platform, opts.videoId, map);
  return segs;
}

/**
 * Build row HTML for sidepanel catalog under lang mode.
 * @param {object} s
 * @param {number} i
 * @param {LangMode} mode
 * @param {boolean} active
 * @param {{ content?: string, ranges?: Array } | null} [hit]
 */
export function catalogRowHtml(s, i, mode, active, hit) {
  const m = normalizeLangMode(mode);
  const t = escapeHtml(secondsToTimestamp(s.from));
  let body;
  if (m === 'bi') {
    const orig = hit?.ranges?.length
      ? highlightRangesHtml(String(s.content || ''), hit.ranges)
      : escapeHtml(String(s.content || ''));
    const zh = String(s.contentZh || '').trim();
    body =
      zh && zh !== String(s.content || '')
        ? `${orig}<span class="bili-cat-zh">${escapeHtml(zh)}</span>`
        : orig;
  } else if (m === 'zh') {
    const text = String(s.contentZh || s.content || '');
    body = hit?.ranges?.length && !s.contentZh
      ? highlightRangesHtml(text, hit.ranges)
      : escapeHtml(text);
  } else if (hit?.ranges?.length) {
    body = highlightRangesHtml(String(s.content || ''), hit.ranges);
  } else {
    body = escapeHtml(String(s.content || ''));
  }
  const cls =
    'bili-cat-row' +
    (active ? ' is-on' : '') +
    (hit ? ' is-hit' : '') +
    (m === 'bi' ? ' is-bi' : '');
  return {
    className: cls,
    html: `<span class="bili-cat-t">${t}</span><p class="bili-cat-q">${body}</p>`,
  };
}
