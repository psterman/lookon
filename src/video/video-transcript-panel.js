/**
 * Sidepanel helpers shared by yt-panel / bili-panel for search, export,
 * lang mode, notes, and translation cache.
 */

import {
  VIDEO_LANG_MODE_KEY,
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
} from './video-transcript-core.js';
import { secondsToTimestamp } from './bili-subtitle.js';
import { t } from '../i18n/i18n.js';

export { secondsToTimestamp };

export {
  VIDEO_LANG_MODE_KEY,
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
};

/** @type {LangMode} */
let sharedLangMode = 'orig';

/** @typedef {'orig' | 'zh' | 'bi'} LangMode */

export function getSharedLangMode() {
  return sharedLangMode;
}

export async function loadSharedLangMode() {
  try {
    const data = await chrome.storage.local.get(VIDEO_LANG_MODE_KEY);
    sharedLangMode = normalizeLangMode(data[VIDEO_LANG_MODE_KEY]);
  } catch {
    sharedLangMode = 'orig';
  }
  return sharedLangMode;
}

export async function setSharedLangMode(mode) {
  sharedLangMode = normalizeLangMode(mode);
  try {
    await chrome.storage.local.set({ [VIDEO_LANG_MODE_KEY]: sharedLangMode });
  } catch {
    /* ignore */
  }
  return sharedLangMode;
}

export function paintLangModeButtons(root, mode) {
  if (!root) return;
  const m = normalizeLangMode(mode);
  root.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.classList.toggle('is-on', btn.getAttribute('data-mode') === m);
    btn.setAttribute('aria-pressed', btn.getAttribute('data-mode') === m ? 'true' : 'false');
  });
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

export async function loadTranslationMap(platform, videoId) {
  const key = translationCacheKey(platform, videoId);
  try {
    const data = await chrome.storage.local.get(VIDEO_TRANSLATION_CACHE_KEY);
    return readTranslationCacheEntry(data[VIDEO_TRANSLATION_CACHE_KEY], key) || null;
  } catch {
    return null;
  }
}

export async function saveTranslationMap(platform, videoId, map) {
  const key = translationCacheKey(platform, videoId);
  try {
    const data = await chrome.storage.local.get(VIDEO_TRANSLATION_CACHE_KEY);
    const next = writeTranslationCacheEntry(data[VIDEO_TRANSLATION_CACHE_KEY], key, map);
    await chrome.storage.local.set({ [VIDEO_TRANSLATION_CACHE_KEY]: next });
  } catch {
    /* ignore */
  }
}

/**
 * Ensure segments have contentZh for zh/bi modes.
 * Progressive: paint after each batch (competitors stream partial results).
 * @param {object} opts
 * @param {Array} opts.segments
 * @param {string} opts.platform
 * @param {string} opts.videoId
 * @param {LangMode} opts.mode
 * @param {(prompt: string) => Promise<string>} opts.askModel — returns answer text
 * @param {(msg: string) => void} [opts.onProgress]
 * @param {(segs: Array, info: { done: number, total: number, batch: number }) => void} [opts.onBatch]
 * @param {number} [opts.aroundIndex] — prefer cues near playback
 * @param {() => boolean} [opts.shouldAbort]
 */
export async function ensureSegmentTranslations(opts) {
  const mode = normalizeLangMode(opts.mode);
  let segs = Array.isArray(opts.segments) ? opts.segments.map((s) => ({ ...s })) : [];
  if (mode === 'orig' || !segs.length) return segs;

  const cached = await loadTranslationMap(opts.platform, opts.videoId);
  if (cached) segs = mergeZhOntoSegments(segs, cached);

  const batches = translationBatches(segs, undefined, { aroundIndex: opts.aroundIndex });
  if (!batches.length) {
    opts.onBatch?.(segs, { done: segs.length, total: segs.length, batch: 0 });
    return segs;
  }

  if (typeof opts.askModel !== 'function') {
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
    await saveTranslationMap(opts.platform, opts.videoId, map);
    opts.onBatch?.(segs, { done, total: totalNeed, batch: batchNo });
    return true;
  };

  const translateOneBatch = async (batch) => {
    const prompt = buildTranslateBatchPrompt(batch);
    let answer = '';
    try {
      answer = await opts.askModel(prompt);
    } catch {
      return [];
    }
    return parseTranslateBatchAnswer(answer);
  };

  for (const batch of batches) {
    if (opts.shouldAbort?.()) break;
    batchNo += 1;
    opts.onProgress?.(
      `翻译字幕 ${Math.min(totalNeed, done + batch.length)}/${totalNeed}…`,
    );
    let rows = await translateOneBatch(batch);
    // Empty parse often means the model truncated a large JSON — retry halves, don't abort all.
    if (!rows.length && batch.length > 1) {
      const mid = Math.ceil(batch.length / 2);
      const left = await translateOneBatch(batch.slice(0, mid));
      if (left.length) {
        done += mid;
        await applyRows(left);
      }
      if (opts.shouldAbort?.()) break;
      const right = await translateOneBatch(batch.slice(mid));
      if (right.length) {
        done += batch.length - mid;
        await applyRows(right);
      }
      if (!left.length && !right.length) {
        opts.onProgress?.(`第 ${batchNo} 批暂失败，继续下一批…`);
      }
      continue;
    }
    if (!rows.length) {
      opts.onProgress?.(`第 ${batchNo} 批暂失败，继续下一批…`);
      continue;
    }
    done += batch.length;
    await applyRows(rows);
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
