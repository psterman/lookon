/**
 * YouTube timedtext helpers (pure).
 * Segment shape matches B站: { from, to, content } in seconds.
 */

import {
  parseTimeToSeconds,
  secondsToTimestamp,
  segmentsToTranscriptText,
  snapToNearestSegment,
} from './bili-subtitle.js';

/** Force timedtext URL to json3 (overwrite existing fmt). */
export function forceTimedtextJson3(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw.startsWith('//') ? `https:${raw}` : raw);
    u.searchParams.set('fmt', 'json3');
    return u.toString();
  } catch {
    return raw.includes('fmt=')
      ? raw.replace(/([?&])fmt=[^&]*/i, '$1fmt=json3')
      : `${raw}${raw.includes('?') ? '&' : '?'}fmt=json3`;
  }
}

/** Strip ZWSP / bidi marks common in YouTube auto captions. */
function cleanCaptionText(raw) {
  return String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse YouTube timedtext json3 payload into segments.
 * Dedupes karaoke-style repeated lines at the same timestamp.
 * @param {unknown} json
 */
export function parseTimedtextJson3(json) {
  const events = json && Array.isArray(json.events) ? json.events : [];
  const out = [];
  for (const ev of events) {
    if (!ev || !Array.isArray(ev.segs) || !ev.segs.length) continue;
    const startMs = Number(ev.tStartMs);
    if (!Number.isFinite(startMs)) continue;
    const durMs = Number(ev.dDurationMs);
    const text = cleanCaptionText(ev.segs.map((s) => String((s && s.utf8) || '')).join(''));
    if (!text) continue;
    const from = startMs / 1000;
    const to =
      Number.isFinite(durMs) && durMs > 0 ? from + durMs / 1000 : from + 0.01;
    const prev = out[out.length - 1];
    if (prev && prev.from === from && prev.content === text) continue;
    // Karaoke ASR often emits growing prefixes at the same start; keep the longest.
    if (prev && prev.from === from && text.startsWith(prev.content)) {
      prev.content = text;
      prev.to = to;
      continue;
    }
    if (prev && prev.from === from && prev.content.startsWith(text)) continue;
    out.push({ from, to, content: text });
  }
  out.sort((a, b) => a.from - b.from || a.to - b.to);
  return out;
}

/**
 * Prefer English as original (bilingual = EN + ZH), then Chinese, else first.
 * @param {Array<{ languageCode?: string, kind?: string, name?: { simpleText?: string }, baseUrl?: string }>} tracks
 */
export function pickCaptionTracksOrdered(tracks) {
  if (!Array.isArray(tracks) || !tracks.length) return [];
  const list = tracks.filter((t) => t && t.baseUrl);
  if (!list.length) return [];

  const codeOf = (t) => String(t.languageCode || '').toLowerCase();
  const isAsr = (t) => String(t.kind || '').toLowerCase() === 'asr';
  const ranked = [];

  // English first so catalog "原文" is source language; ZH attaches as contentZh when present.
  const enManual = list.find((t) => codeOf(t).startsWith('en') && !isAsr(t));
  if (enManual) ranked.push(enManual);
  const enAsr = list.find((t) => codeOf(t).startsWith('en') && isAsr(t));
  if (enAsr) ranked.push(enAsr);

  const zhPriority = ['zh-hans', 'zh-cn', 'zh', 'zh-hant', 'zh-tw', 'zh-hk'];
  for (const code of zhPriority) {
    const manual = list.find((t) => codeOf(t) === code && !isAsr(t));
    if (manual) ranked.push(manual);
  }
  for (const code of zhPriority) {
    const asr = list.find((t) => codeOf(t) === code && isAsr(t));
    if (asr) ranked.push(asr);
  }

  for (const t of list) {
    if (!isAsr(t)) ranked.push(t);
  }
  for (const t of list) ranked.push(t);

  const seen = new Set();
  const out = [];
  for (const t of ranked) {
    const key = `${codeOf(t)}|${String(t.kind || '')}|${t.baseUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

export function isZhCaptionCode(code) {
  const c = String(code || '').toLowerCase();
  return c === 'zh' || c.startsWith('zh-') || c.includes('chinese');
}

export function isEnCaptionCode(code) {
  const c = String(code || '').toLowerCase();
  return c === 'en' || c.startsWith('en-') || c === 'english';
}

export function pickCaptionTrack(tracks) {
  return pickCaptionTracksOrdered(tracks)[0] || null;
}

export {
  parseTimeToSeconds,
  secondsToTimestamp,
  segmentsToTranscriptText,
  snapToNearestSegment,
};
