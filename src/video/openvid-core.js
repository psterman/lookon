/**
 * Open-course / talk sites with easy free transcripts: TED, Khan Academy, generic <track>.
 */

import {
  normalizeOverview,
  parseLooseJson,
  digestPromptForTranscript,
  appendLearnAidMarkdown,
} from './bili-core.js';
import {
  parseTimeToSeconds,
  secondsToTimestamp,
  segmentsToTranscriptText,
  snapToNearestSegment,
} from './bili-subtitle.js';

export const OPENVID_DIGEST_TOKEN = '__openvid_digest__';

export const OPENVID_HOST_ORIGINS = [
  'https://www.ted.com/*',
  'https://ted.com/*',
  'https://www.khanacademy.org/*',
  'https://khanacademy.org/*',
];

export function parseOpenvidUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'ted.com') {
      const m = u.pathname.match(/^\/talks\/([^/?#]+)/i);
      if (!m) return null;
      return { site: 'ted', id: decodeURIComponent(m[1]), url: u.href };
    }
    if (host === 'khanacademy.org') {
      // Content kinds: /v/ video, /a/ article, /e/ exercise, /pt/ programming talkthrough, /x/ …
      const path = u.pathname || '';
      if (!/\/(v|a|e|pt|x)\//i.test(path) && !/\/video\//i.test(path)) return null;
      const id = path.replace(/\/+/g, '/').replace(/^\/|\/$/g, '').slice(0, 180) || 'khan';
      return { site: 'khan', id, url: u.href };
    }
    return null;
  } catch {
    return null;
  }
}

export function isOpenvidUrl(url) {
  return !!parseOpenvidUrl(url);
}

export function categoryFolderTitle(site, label) {
  const prefix = site === 'ted' ? 'TED' : site === 'khan' ? 'Khan' : '公开课';
  const name = String(label || '').replace(/\s+/g, ' ').trim() || '未分类';
  return `${prefix} · ${name}`.slice(0, 200);
}

export function overviewToMarkdown(overview, { pageUrl = '', includeLinks = true } = {}) {
  if (!overview) return '';
  const base = String(pageUrl || '').split('#')[0];
  const jump = (sec) => {
    if (!includeLinks || !base) return '';
    const t = Math.max(0, Math.floor(Number(sec) || 0));
    return t > 0 ? `${base}#t=${t}` : base;
  };
  const lines = [];
  if (overview.summary) {
    lines.push('## 概要', '', overview.summary, '');
  }
  if (overview.chapters?.length) {
    lines.push('## 章节', '');
    for (const c of overview.chapters) {
      const ts = secondsToTimestamp(c.time);
      const link = jump(c.time);
      lines.push(`- ${link ? `[${ts}](${link})` : ts} ${c.title}`);
    }
    lines.push('');
  }
  if (overview.keyPoints?.length) {
    lines.push('## 要点', '');
    for (const p of overview.keyPoints) lines.push(`- ${p}`);
    lines.push('');
  }
  if (overview.keyQuotes?.length) {
    lines.push('## 金句', '');
    for (const q of overview.keyQuotes) {
      const ts = secondsToTimestamp(q.time);
      const link = jump(q.time);
      lines.push(`- ${link ? `[${ts}](${link})` : ts} ${q.text}`);
    }
    lines.push('');
  }
  appendLearnAidMarkdown(lines, overview, jump);
  return lines.join('\n').trim();
}

export function buildOpenvidPackageMarkdown({
  video = {},
  segments = [],
  overview = null,
  exportedAt = new Date(),
} = {}) {
  const title = String(video.title || video.id || '公开课视频');
  const pageUrl = String(video.url || '');
  const lines = [`# ${title}`, ''];
  const meta = [];
  if (video.site) meta.push(`来源：${video.site}`);
  if (video.author) meta.push(`作者：${video.author}`);
  meta.push(`导出时间：${exportedAt.toISOString()}`);
  lines.push(meta.join(' · '));
  if (pageUrl) lines.push('', pageUrl);
  if (overview) {
    lines.push('', overviewToMarkdown(overview, { pageUrl }), '');
  }
  if (segments.length) {
    lines.push('## 字幕', '');
    const capped = segments.slice(0, 800);
    for (const s of capped) {
      lines.push(`- [${secondsToTimestamp(s.from)}] ${s.content}`);
    }
    if (segments.length > capped.length) {
      lines.push(`- …另有 ${segments.length - capped.length} 条字幕未展开`);
    }
    lines.push('');
  }
  return lines.join('\n').trimEnd() + '\n';
}

export function buildDigestUserQuestion(segments) {
  return digestPromptForTranscript(segmentsToTranscriptText(segments), '公开课');
}

export {
  normalizeOverview,
  parseLooseJson,
  digestPromptForTranscript,
  segmentsToTranscriptText,
  secondsToTimestamp,
  parseTimeToSeconds,
  snapToNearestSegment,
};
