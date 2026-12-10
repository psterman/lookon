/**
 * Shared pure helpers for B站 / YouTube learning UI:
 * search, SRT/TXT export, lang mode, translation merge, notes keys.
 */

import { secondsToTimestamp } from './bili-subtitle.js';

export const VIDEO_LANG_MODE_KEY = 'lookon_video_lang_mode';
/** Opt-in: auto-translate when switching to 中文/双语 or loading a new video. Default off (saves quota). */
export const VIDEO_AUTO_TRANSLATE_KEY = 'lookon_video_auto_translate';
export const VIDEO_NOTES_KEY = 'lookon_video_notes';
export const VIDEO_TRANSLATION_CACHE_KEY = 'lookon_video_translation_cache';
export const VIDEO_TRANSLATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const VIDEO_NOTES_MAX_PER_VIDEO = 100;
export const VIDEO_TRANSLATION_MAX_SEGS = 800;
/** Smaller batches: models often truncate JSON at ~50 lines; competitors stream partial results. */
export const TRANSLATE_BATCH_SIZE = 12;

/** @typedef {'orig' | 'zh' | 'bi'} LangMode */
/** @typedef {{ id: string, t: number, text: string, createdAt: number }} VideoNote */

export function normalizeLangMode(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'zh' || s === 'bi') return s;
  return 'orig';
}

/** Cue already looks like Chinese — translating again is wasteful. */
export function textLooksChinese(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  const cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
  if (cjk < 2) return false;
  const letters = (s.match(/[A-Za-z]/g) || []).length;
  return cjk >= letters;
}

/** Cue already looks like English. */
export function textLooksEnglish(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  const letters = (s.match(/[A-Za-z]/g) || []).length;
  if (letters < 4) return false;
  const cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
  const hiraKata = (s.match(/[\u3040-\u30ff]/g) || []).length;
  const hangul = (s.match(/[\uac00-\ud7af]/g) || []).length;
  return letters > cjk + hiraKata + hangul;
}

/** True when text already matches the translate target (skip re-translate). */
export function textLooksLikeTarget(text, target) {
  const t = String(target || 'zh-CN').toLowerCase();
  if (t.startsWith('zh')) return textLooksChinese(text);
  if (t === 'en' || t.startsWith('en-')) return textLooksEnglish(text);
  return false;
}

/**
 * True when most sampled cues are already Chinese (skip zh/bi network translate).
 * @param {unknown} segments
 * @param {number} [sample]
 * @param {number} [ratio] — default 0.7; B站中英夹杂字幕可用更低阈值
 */
export function segmentsMostlyChinese(segments, sample = 24, ratio = 0.7) {
  const list = (Array.isArray(segments) ? segments : []).filter((s) =>
    String(s?.content || '').trim(),
  );
  if (!list.length) return false;
  const take = list.slice(0, Math.max(1, sample));
  let hit = 0;
  for (const s of take) {
    if (textLooksChinese(s.content)) hit += 1;
  }
  const need = Math.max(1, Math.ceil(take.length * Math.min(1, Math.max(0.1, Number(ratio) || 0.7))));
  return hit >= need;
}

/** Map Lookon UI lang id → machine-translate target code. */
export function uiLangToTranslateTarget(uiLang) {
  const lang = String(uiLang || 'zh').trim();
  if (lang === 'zh-TW') return 'zh-TW';
  if (lang === 'zh') return 'zh-CN';
  return lang || 'zh-CN';
}

/**
 * Bilibili bilingual target:
 * - Chinese CC (incl. coding videos with English tokens) → English
 * - other languages → UI / browser language
 */
export function resolveBiliTranslateTarget(segments, uiTarget = 'zh-CN') {
  const list = (Array.isArray(segments) ? segments : []).filter((s) =>
    String(s?.content || '').trim(),
  );
  if (!list.length) return String(uiTarget || 'zh-CN').trim() || 'zh-CN';
  const take = list.slice(0, 24);
  let zh = 0;
  let other = 0;
  for (const s of take) {
    if (textLooksChinese(s.content)) zh += 1;
    else other += 1;
  }
  // Chinese-dominant (or tie): bilingual means 中文原文 + 英文译文.
  if (zh > 0 && zh >= other) return 'en';
  // Soft fallback for mixed tracks that still lean Chinese.
  if (segmentsMostlyChinese(segments, 24, 0.4)) return 'en';
  return String(uiTarget || 'zh-CN').trim() || 'zh-CN';
}

/**
 * True when contentZh is a real second-language line for `target`
 * (rejects same-text and Chinese-as-"English" fakes that break bilingual).
 */
export function segmentHasUsableTranslation(seg, target = 'zh-CN') {
  const content = String(seg?.content || '').trim();
  const zh = String(seg?.contentZh || '').trim();
  if (!zh || zh === content) return false;
  const t = String(target || 'zh-CN').toLowerCase();
  // Target English but "translation" is still Chinese → unusable.
  if ((t === 'en' || t.startsWith('en-')) && textLooksChinese(zh) && !textLooksEnglish(zh)) {
    return false;
  }
  // Target Chinese but "translation" is still English → unusable.
  if (t.startsWith('zh') && textLooksEnglish(zh) && !textLooksChinese(zh)) {
    return false;
  }
  return true;
}

/** Whether a cue still needs a translation into `target` for zh/bi modes. */
export function segmentNeedsTranslation(seg, target = 'zh-CN') {
  const content = String(seg?.content || '').trim();
  if (!content) return false;
  if (textLooksLikeTarget(content, target)) return false;
  return !segmentHasUsableTranslation(seg, target);
}

/** @deprecated use segmentNeedsTranslation(seg, 'zh-CN') */
export function segmentNeedsZhTranslation(seg) {
  return segmentNeedsTranslation(seg, 'zh-CN');
}

/**
 * Align Chinese cues onto a source list by nearest timestamp (TED / YT bilingual).
 * @param {Array<{ from?: number, content?: string, contentZh?: string }>} sourceList
 * @param {Array<{ from?: number, content?: string }>} zhList
 * @param {number} [windowSec]
 */
export function mergeZhByTime(sourceList, zhList, windowSec = 1.75) {
  const src = Array.isArray(sourceList) ? sourceList : [];
  const zh = Array.isArray(zhList) ? zhList : [];
  if (!src.length) return zh.map((s) => ({ ...s }));
  if (!zh.length) return src.map((s) => ({ ...s }));
  let j = 0;
  return src.map((s) => {
    const t = Number(s.from) || 0;
    while (
      j + 1 < zh.length &&
      Math.abs((Number(zh[j + 1].from) || 0) - t) <= Math.abs((Number(zh[j].from) || 0) - t)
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
    if (text && text !== s.content) return { ...s, contentZh: text };
    return { ...s };
  });
}

export function translationCacheKey(platform, videoId, target = '') {
  const p = String(platform || '').trim() || 'vid';
  const id = String(videoId || '').trim() || 'unknown';
  const t = String(target || '').trim();
  return t ? `${p}:${id}:${t}` : `${p}:${id}`;
}

export function videoNotesKey(platform, videoId) {
  return translationCacheKey(platform, videoId);
}

/**
 * @param {Array<{ from?: number, to?: number, content?: string, contentZh?: string }>} segments
 * @param {string} query
 * @returns {Array<{ index: number, from: number, content: string, ranges: Array<{ start: number, end: number }> }>}
 */
export function findSegmentMatches(segments, query) {
  const q = String(query || '').trim();
  if (!q || !Array.isArray(segments) || !segments.length) return [];
  const terms = q
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (!terms.length) return [];

  const out = [];
  for (let i = 0; i < segments.length; i += 1) {
    const s = segments[i];
    const content = String(s?.content || '');
    const zh = String(s?.contentZh || '');
    const hay = `${content}\n${zh}`.toLowerCase();
    if (!terms.every((t) => hay.includes(t))) continue;
    const ranges = [];
    const lower = content.toLowerCase();
    for (const term of terms) {
      let from = 0;
      while (term && from <= lower.length) {
        const at = lower.indexOf(term, from);
        if (at < 0) break;
        ranges.push({ start: at, end: at + term.length });
        from = at + Math.max(1, term.length);
      }
    }
    ranges.sort((a, b) => a.start - b.start || a.end - b.end);
    out.push({
      index: i,
      from: Number(s?.from) || 0,
      content,
      ranges,
    });
  }
  return out;
}

/**
 * @param {Array<{ index: number }>} matches
 * @param {number} cursor index into matches (-1 = none)
 * @param {1 | -1} dir
 */
export function nextMatch(matches, cursor, dir = 1) {
  const list = Array.isArray(matches) ? matches : [];
  if (!list.length) return -1;
  const d = dir < 0 ? -1 : 1;
  if (!Number.isFinite(cursor) || cursor < 0) return d > 0 ? 0 : list.length - 1;
  const next = cursor + d;
  if (next < 0) return list.length - 1;
  if (next >= list.length) return 0;
  return next;
}

/**
 * Escape HTML and wrap match ranges in <mark>.
 * @param {string} text
 * @param {Array<{ start: number, end: number }>} ranges
 */
export function highlightRangesHtml(text, ranges) {
  const raw = String(text || '');
  const list = Array.isArray(ranges) ? ranges.slice() : [];
  if (!list.length) return escapeHtml(raw);
  // Merge overlapping
  list.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const r of list) {
    const start = Math.max(0, Math.min(raw.length, Number(r.start) || 0));
    const end = Math.max(start, Math.min(raw.length, Number(r.end) || 0));
    const last = merged[merged.length - 1];
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  let out = '';
  let cursor = 0;
  for (const r of merged) {
    if (r.start > cursor) out += escapeHtml(raw.slice(cursor, r.start));
    out += `<mark>${escapeHtml(raw.slice(r.start, r.end))}</mark>`;
    cursor = r.end;
  }
  if (cursor < raw.length) out += escapeHtml(raw.slice(cursor));
  return out;
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function srtClock(sec) {
  const totalMs = Math.max(0, Math.round((Number(sec) || 0) * 1000));
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

/**
 * @param {Array<{ from?: number, to?: number, content?: string, contentZh?: string }>} segments
 * @param {{ mode?: LangMode }} [opts]
 */
export function segmentsToSrt(segments, opts = {}) {
  const mode = normalizeLangMode(opts.mode);
  const list = Array.isArray(segments) ? segments : [];
  const blocks = [];
  let n = 0;
  for (const s of list) {
    const from = Number(s?.from);
    if (!Number.isFinite(from)) continue;
    const to =
      Number.isFinite(Number(s?.to)) && Number(s.to) > from
        ? Number(s.to)
        : from + Math.max(1.2, String(s?.content || '').length * 0.06);
    const orig = String(s?.content || '').trim();
    const zh = String(s?.contentZh || '').trim();
    let body = orig;
    if (mode === 'zh') body = zh || orig;
    else if (mode === 'bi') {
      if (zh && zh !== orig) body = `${orig}\n${zh}`;
      else body = orig;
    }
    if (!body) continue;
    n += 1;
    blocks.push(`${n}\n${srtClock(from)} --> ${srtClock(to)}\n${body}`);
  }
  return blocks.join('\n\n') + (blocks.length ? '\n' : '');
}

/**
 * @param {Array<{ from?: number, content?: string, contentZh?: string }>} segments
 * @param {{ mode?: LangMode }} [opts]
 */
export function segmentsToTxt(segments, opts = {}) {
  const mode = normalizeLangMode(opts.mode);
  const list = Array.isArray(segments) ? segments : [];
  const lines = [];
  for (const s of list) {
    const from = Number(s?.from);
    if (!Number.isFinite(from)) continue;
    const orig = String(s?.content || '').trim();
    const zh = String(s?.contentZh || '').trim();
    let body = orig;
    if (mode === 'zh') body = zh || orig;
    else if (mode === 'bi' && zh && zh !== orig) body = `${orig} / ${zh}`;
    if (!body) continue;
    lines.push(`[${secondsToTimestamp(from)}] ${body}`);
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}

/** @deprecated use segmentsToTxt({ mode: 'bi' }) */
export function segmentsToBilingualTxt(segments) {
  return segmentsToTxt(segments, { mode: 'bi' });
}

/**
 * @param {Array<{ from?: number, to?: number, content?: string, contentZh?: string }>} segments
 * @param {Record<string|number, string> | Array<{ i?: number, index?: number, zh?: string }>} zhMap
 */
export function mergeZhOntoSegments(segments, zhMap) {
  const list = Array.isArray(segments) ? segments.map((s) => ({ ...s })) : [];
  if (!zhMap) return list;
  if (Array.isArray(zhMap)) {
    for (const row of zhMap) {
      const i = Number(row?.i ?? row?.index);
      if (!Number.isFinite(i) || i < 0 || i >= list.length) continue;
      const zh = String(row?.zh || '').trim();
      if (zh) list[i].contentZh = zh;
    }
    return list;
  }
  if (typeof zhMap === 'object') {
    for (const [k, v] of Object.entries(zhMap)) {
      const i = Number(k);
      if (!Number.isFinite(i) || i < 0 || i >= list.length) continue;
      const zh = String(v || '').trim();
      if (zh) list[i].contentZh = zh;
    }
  }
  return list;
}

/**
 * Display text for a segment under lang mode.
 * @param {{ content?: string, contentZh?: string }} seg
 * @param {LangMode} mode
 */
export function segmentDisplayText(seg, mode) {
  const m = normalizeLangMode(mode);
  const orig = String(seg?.content || '');
  const zh = String(seg?.contentZh || '');
  if (m === 'zh') return zh || orig;
  if (m === 'bi') return zh && zh !== orig ? `${orig}\n${zh}` : orig;
  return orig;
}

/**
 * Prompt for one translation batch. Expects JSON array only.
 * @param {Array<{ index: number, content: string }>} batch
 */
export function buildTranslateBatchPrompt(batch, target = 'zh-CN') {
  const lines = (Array.isArray(batch) ? batch : []).map(
    (b) => `${b.index}\t${String(b.content || '').replace(/\s+/g, ' ').trim()}`,
  );
  const t = String(target || 'zh-CN').toLowerCase();
  const dest =
    t === 'en' || t.startsWith('en')
      ? 'English'
      : t === 'zh-tw'
        ? '繁體中文'
        : t.startsWith('zh')
          ? '简体中文'
          : t === 'ja'
            ? '日本語'
            : t === 'ko'
              ? '한국어'
              : t === 'es'
                ? 'español'
                : t === 'ru'
                  ? 'русский'
                  : String(target || 'zh-CN');
  return `Translate the following subtitles into ${dest}. Output JSON array only — no markdown, no explanation. Format: [{"i":number,"zh":"translation"}]. Keep each i identical to the left index.

${lines.join('\n')}`;
}

/**
 * Parse model answer into [{i, zh}].
 * @param {string} raw
 */
export function parseTranslateBatchAnswer(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  let jsonText = text;
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fence) jsonText = fence[1].trim();
  const start = jsonText.indexOf('[');
  const end = jsonText.lastIndexOf(']');
  if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out = [];
  for (const row of parsed) {
    const i = Number(row?.i ?? row?.index);
    const zh = String(row?.zh ?? row?.text ?? '').trim();
    if (!Number.isFinite(i) || i < 0 || !zh) continue;
    out.push({ i, zh });
  }
  return out;
}

/**
 * Chunk segment indices for translation (skip empty).
 * Prefer cues near playback so bilingual can show before the whole video is done.
 * @param {Array<{ content?: string, contentZh?: string }>} segments
 * @param {number} [batchSize]
 * @param {{ aroundIndex?: number }} [opts]
 */
export function translationBatches(segments, batchSize = TRANSLATE_BATCH_SIZE, opts = {}) {
  const size = Math.max(1, Math.min(40, Number(batchSize) || TRANSLATE_BATCH_SIZE));
  const target = String(opts.target || 'zh-CN');
  const list = Array.isArray(segments) ? segments : [];
  const need = [];
  const cap = Math.min(list.length, VIDEO_TRANSLATION_MAX_SEGS);
  for (let i = 0; i < cap; i += 1) {
    if (!segmentNeedsTranslation(list[i], target)) continue;
    need.push({ index: i, content: String(list[i]?.content || '').trim() });
  }
  const around = Number(opts?.aroundIndex);
  if (Number.isFinite(around) && around >= 0) {
    need.sort(
      (a, b) =>
        Math.abs(a.index - around) - Math.abs(b.index - around) || a.index - b.index,
    );
  }
  const batches = [];
  for (let i = 0; i < need.length; i += size) {
    batches.push(need.slice(i, i + size));
  }
  return batches;
}

/**
 * Normalize notes bag from storage.
 * @param {unknown} raw
 * @returns {Record<string, VideoNote[]>}
 */
export function normalizeNotesBag(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  /** @type {Record<string, VideoNote[]>} */
  const out = {};
  for (const [key, list] of Object.entries(src)) {
    if (!Array.isArray(list)) continue;
    out[key] = list
      .map((n) => ({
        id: String(n?.id || ''),
        t: Math.max(0, Number(n?.t) || 0),
        text: String(n?.text || '').trim().slice(0, 2000),
        createdAt: Number(n?.createdAt) || Date.now(),
      }))
      .filter((n) => n.id && n.text)
      .slice(0, VIDEO_NOTES_MAX_PER_VIDEO);
  }
  return out;
}

/**
 * @param {Record<string, VideoNote[]>} bag
 * @param {string} videoKey
 * @param {{ t: number, text: string, id?: string }} note
 */
export function upsertVideoNote(bag, videoKey, note) {
  const key = String(videoKey || '').trim();
  if (!key) return bag;
  const text = String(note?.text || '').trim().slice(0, 2000);
  if (!text) return bag;
  const next = { ...normalizeNotesBag(bag) };
  const list = Array.isArray(next[key]) ? next[key].slice() : [];
  const row = {
    id: String(note?.id || '').trim() || cryptoRandomId(),
    t: Math.max(0, Number(note?.t) || 0),
    text,
    createdAt: Date.now(),
  };
  list.unshift(row);
  next[key] = list.slice(0, VIDEO_NOTES_MAX_PER_VIDEO);
  return next;
}

/**
 * @param {Record<string, VideoNote[]>} bag
 * @param {string} videoKey
 * @param {string} noteId
 */
export function removeVideoNote(bag, videoKey, noteId) {
  const key = String(videoKey || '').trim();
  const id = String(noteId || '').trim();
  const next = { ...normalizeNotesBag(bag) };
  if (!key || !id || !next[key]) return next;
  next[key] = next[key].filter((n) => n.id !== id);
  if (!next[key].length) delete next[key];
  return next;
}

function cryptoRandomId() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Safe download filename stem.
 * @param {string} title
 * @param {string} fallback
 */
export function exportFilenameStem(title, fallback = 'subtitles') {
  const raw = String(title || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return raw || String(fallback || 'subtitles');
}

/**
 * Trigger browser download of text content.
 * @param {string} filename
 * @param {string} body
 * @param {string} [mime]
 */
export function downloadTextFile(filename, body, mime = 'text/plain;charset=utf-8') {
  const name = String(filename || 'export.txt');
  const blob = new Blob([String(body || '')], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Read/write helpers for translation cache shape:
 * { [key]: { at: number, map: Record<string, string> } }
 */
export function readTranslationCacheEntry(cache, key) {
  const bag = cache && typeof cache === 'object' ? cache : {};
  const entry = bag[key];
  if (!entry || typeof entry !== 'object') return null;
  const at = Number(entry.at) || 0;
  if (at && Date.now() - at > VIDEO_TRANSLATION_TTL_MS) return null;
  const map = entry.map && typeof entry.map === 'object' ? entry.map : null;
  return map;
}

export function writeTranslationCacheEntry(cache, key, map) {
  const bag = cache && typeof cache === 'object' ? { ...cache } : {};
  bag[key] = {
    at: Date.now(),
    map: { ...(map || {}) },
  };
  // Soft prune: keep newest 40 keys
  const keys = Object.keys(bag).sort(
    (a, b) => (Number(bag[b]?.at) || 0) - (Number(bag[a]?.at) || 0),
  );
  if (keys.length > 40) {
    for (const k of keys.slice(40)) delete bag[k];
  }
  return bag;
}

/**
 * Parse SRT / VTT / Lookon `[mm:ss] text` / plain paragraphs into segments.
 * Burned-in (hardcoded) subtitles cannot be recovered — this is the manual path.
 * @param {string} text
 * @param {{ maxSegs?: number }} [opts]
 * @returns {Array<{ from: number, to: number, content: string }>}
 */
export function parseSubtitleImport(text, opts = {}) {
  const maxSegs = Math.max(1, Number(opts.maxSegs) || 2500);
  const raw = String(text || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!raw) return [];

  if (/\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3}\s*-->\s*\d{1,2}:\d{2}/.test(raw) || /^WEBVTT/i.test(raw)) {
    const cues = parseCueBlocks(raw);
    if (cues.length) return cues.slice(0, maxSegs);
  }

  const timed = parseBracketTimedLines(raw);
  if (timed.length) return timed.slice(0, maxSegs);

  return parsePlainParagraphs(raw).slice(0, maxSegs);
}

/** @param {string} clock */
export function parseSubtitleClock(clock) {
  const s = String(clock || '')
    .trim()
    .replace(',', '.');
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? Math.max(0, n) : null;
  }
  const m = /^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?(?:\.(\d{1,3}))?$/.exec(s);
  if (!m) return null;
  let h = 0;
  let min = 0;
  let sec = 0;
  let ms = 0;
  if (m[3] != null) {
    h = Number(m[1]);
    min = Number(m[2]);
    sec = Number(m[3]);
  } else {
    min = Number(m[1]);
    sec = Number(m[2]);
  }
  if (m[4] != null) {
    const frac = m[4].padEnd(3, '0').slice(0, 3);
    ms = Number(frac);
  }
  if (![h, min, sec, ms].every((n) => Number.isFinite(n))) return null;
  if (min > 59 || sec > 59) return null;
  return h * 3600 + min * 60 + sec + ms / 1000;
}

function cleanCueText(body) {
  return String(body || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\\.*?\}/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCueBlocks(raw) {
  const body = String(raw || '').replace(/^WEBVTT[^\n]*\n+/i, '');
  const blocks = body.split(/\n{2,}/);
  const out = [];
  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!lines.length) continue;
    let timeLine = '';
    let textStart = 0;
    if (/-->/.test(lines[0])) {
      timeLine = lines[0];
      textStart = 1;
    } else if (lines.length > 1 && /-->/.test(lines[1])) {
      timeLine = lines[1];
      textStart = 2;
    } else continue;
    const tm = /^(.+?)\s*-->\s*(\S+)/.exec(timeLine);
    if (!tm) continue;
    const from = parseSubtitleClock(tm[1].split(/\s+/)[0]);
    const to = parseSubtitleClock(tm[2].split(/\s+/)[0]);
    if (from == null) continue;
    const content = cleanCueText(lines.slice(textStart).join(' '));
    if (!content) continue;
    const end =
      to != null && to > from ? to : from + Math.max(1.2, content.length * 0.06);
    out.push({ from, to: end, content });
  }
  out.sort((a, b) => a.from - b.from || a.to - b.to);
  return out;
}

function parseBracketTimedLines(raw) {
  const lines = String(raw || '').split('\n');
  const out = [];
  const re = /^\[(\d{1,3}:\d{2}(?::\d{2})?(?:\.\d{1,3})?)\]\s*(.+)$/;
  for (const line of lines) {
    const m = re.exec(line.trim());
    if (!m) continue;
    const from = parseSubtitleClock(m[1]);
    const content = cleanCueText(m[2]);
    if (from == null || !content) continue;
    out.push({
      from,
      to: from + Math.max(1.2, content.length * 0.06),
      content,
    });
  }
  if (!out.length) return [];
  for (let i = 0; i < out.length - 1; i += 1) {
    if (out[i].to > out[i + 1].from) out[i].to = out[i + 1].from;
  }
  return out;
}

function parsePlainParagraphs(raw) {
  const parts = String(raw || '')
    .split(/\n+/)
    .map((l) => cleanCueText(l))
    .filter(Boolean);
  if (!parts.length) return [];
  // If almost every line looks like a cue index only, skip
  if (parts.every((p) => /^\d+$/.test(p))) return [];
  const out = [];
  let t = 0;
  for (const content of parts) {
    if (/^\d+$/.test(content)) continue;
    const dur = Math.max(2, Math.min(12, content.length * 0.07));
    out.push({ from: t, to: t + dur, content });
    t += dur + 0.2;
  }
  return out;
}
