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
  parseSubtitleImport,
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
