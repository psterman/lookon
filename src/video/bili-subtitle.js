/**
 * Bilibili subtitle JSON helpers (pure).
 */

export function parseSubtitleJson(json) {
  if (!json || !Array.isArray(json.body)) return [];
  return json.body
    .filter(
      (item) =>
        typeof item.from === 'number' && typeof item.to === 'number' && item.to > item.from,
    )
    .map((item) => ({
      from: item.from,
      to: item.to,
      content: String(item.content ?? '').trim(),
    }))
    .filter((segment) => segment.content.length > 0);
}

export function isZhBiliLan(lan) {
  const c = String(lan || '').toLowerCase();
  return (
    c === 'zh' ||
    c.startsWith('zh-') ||
    c === 'ai-zh' ||
    c.includes('chinese') ||
    c.includes('中')
  );
}

export function pickChineseTrack(tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const priority = ['zh-CN', 'zh-Hans', 'ai-zh', 'zh-Hant', 'zh'];
  for (const lang of priority) {
    const hit = tracks.find((track) => String(track.lan ?? '').toLowerCase() === lang.toLowerCase());
    if (hit) return hit;
  }
  return tracks.find((t) => isZhBiliLan(t?.lan)) || null;
}

/**
 * Prefer non-Chinese as original when a Chinese track also exists (bilingual).
 * Falls back to Chinese-only / first track.
 */
export function pickSourceTrack(tracks) {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const list = tracks.filter((t) => t && (t.subtitle_url || t.subtitleUrl));
  if (!list.length) return null;
  const zh = pickChineseTrack(list);
  const nonZh = list.find((t) => !isZhBiliLan(t.lan));
  // Dual-track: foreign original + Chinese translation.
  if (nonZh && zh && nonZh !== zh) return nonZh;
  if (zh) return zh;
  return list[0];
}

export function secondsToTimestamp(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function parseTimeToSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(0, Math.floor(value));
  }
  if (typeof value !== 'string') return null;

  const text = value.trim().replace(/[[\]]/g, '');
  if (/^\d{1,6}$/.test(text)) return Math.max(0, Math.floor(Number(text)));

  const clock = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})/.exec(text);
  if (clock) {
    const hours = clock[1] ? Number(clock[1]) : 0;
    const minutes = Number(clock[2]);
    const seconds = Number(clock[3]);
    if (minutes > 59 || seconds > 59) return null;
    return hours * 3600 + minutes * 60 + seconds;
  }
  return null;
}

export function snapToNearestSegment(seconds, segments, maxDrift = 60) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return seconds;
  if (!Array.isArray(segments) || segments.length === 0) return seconds;

  let nearest = segments[0].from;
  let bestDistance = Math.abs(seconds - nearest);
  for (const segment of segments) {
    const distance = Math.abs(seconds - segment.from);
    if (distance < bestDistance) {
      bestDistance = distance;
      nearest = segment.from;
    }
  }
  return bestDistance <= maxDrift ? nearest : seconds;
}

export function normalizeSubtitleUrl(url) {
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  return url;
}

export function segmentsToTranscriptText(segments, { maxChars = 48_000 } = {}) {
  const lines = (Array.isArray(segments) ? segments : []).map(
    (s) => `[${secondsToTimestamp(s.from)}] ${s.content}`,
  );
  let text = lines.join('\n');
  if (text.length > maxChars) text = text.slice(0, maxChars) + '\n\n…(字幕已截断)';
  return text;
}
