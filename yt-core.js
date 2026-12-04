/**
 * YouTube helpers: URL parse, digest JSON, package markdown.
 * Network lives in yt-fetch.js (service worker).
 */

import { normalizeOverview, parseLooseJson } from './bili-core.js';
import {
  parseTimeToSeconds,
  secondsToTimestamp,
  segmentsToTranscriptText,
  snapToNearestSegment,
} from './yt-subtitle.js';

export const YT_HOST_ORIGINS = [
  'https://www.youtube.com/*',
  'https://youtube.com/*',
  'https://m.youtube.com/*',
  'https://youtu.be/*',
];

export const YT_DIGEST_TOKEN = '__yt_digest__';

const VIDEO_ID_RE = /^[\w-]{11}$/;

export function isYouTubeVideoUrl(url) {
  return !!parseYouTubeVideoUrl(url);
}

export function parseYouTubeVideoUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = String(u.pathname || '')
        .split('/')
        .filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host.endsWith('.youtube.com')) {
      const path = String(u.pathname || '');
      if (path === '/watch' || path.startsWith('/watch')) {
        videoId = u.searchParams.get('v') || '';
      } else {
        const m = path.match(/^\/(shorts|embed|live|v)\/([\w-]{11})/i);
        if (m) videoId = m[2];
      }
    }

    videoId = String(videoId || '').trim();
    if (!VIDEO_ID_RE.test(videoId)) return null;
    return { videoId };
  } catch {
    return null;
  }
}

export function watchUrlForVideoId(videoId, seconds) {
  const id = String(videoId || '').trim();
  if (!VIDEO_ID_RE.test(id)) return '';
  const base = `https://www.youtube.com/watch?v=${id}`;
  const t = Math.max(0, Math.floor(Number(seconds) || 0));
  return t > 0 ? `${base}&t=${t}s` : base;
}

export function categoryFolderTitle(label) {
  const name = String(label || '').replace(/\s+/g, ' ').trim() || '未分类';
  return `YouTube · ${name}`.slice(0, 200);
}

export function digestPromptForTranscript(transcript) {
  return `你是一名中文内容分析师。以下是 YouTube 视频字幕（每行格式：[mm:ss] 文本），请提炼可供复习的学习要点。

只输出一个 JSON 对象，不要输出 markdown 或任何多余文字，结构如下：
{
  "summary": "150字以内的内容概要",
  "chapters": [{"title": "章节标题", "time": 起始时间}],
  "key_points": ["要点1", "要点2", "要点3"],
  "key_quotes": [{"text": "字幕原文中的金句", "time": 该句起始时间}]
}

要求：
- summary 用简体中文，概括视频讲什么、结论是什么；
- chapters 必须切得细：10 分钟以内的视频至少 5 段，10 到 20 分钟 6 到 10 段，20 分钟以上 10 到 15 段；按内容自然分段，必须覆盖从开头到结尾的全部内容；
- chapters 的 time 是该段第一条字幕的真实起始时间：直接输出数字秒数（如 65），或 mm:ss 字符串（如 01:05）；禁止输出 [00:04] 这类带方括号的形式；
- key_points 3 到 6 条，是复习用的干货要点；
- key_quotes 3 到 5 句，text 必须是字幕里原样出现的话，只能删去明显口头语噪声；time 规则同 chapters。

字幕：
${transcript}`;
}

export function overviewToMarkdown(overview, { videoId = '', includeLinks = true } = {}) {
  if (!overview) return '';
  const jump = (sec) =>
    includeLinks && videoId ? watchUrlForVideoId(videoId, sec) : '';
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
  return lines.join('\n').trim();
}

export function buildYtPackageMarkdown({
  video = {},
  segments = [],
  overview = null,
  exportedAt = new Date(),
} = {}) {
  const videoId = String(video.videoId || '');
  const title = String(video.title || videoId || 'YouTube 视频');
  const videoUrl = watchUrlForVideoId(videoId);
  const lines = [`# ${title}`, ''];
  const meta = [];
  if (video.author) meta.push(`频道：${video.author}`);
  if (videoId) meta.push(`ID：${videoId}`);
  if (video.categoryName) meta.push(`分类：${video.categoryName}`);
  meta.push(`导出时间：${exportedAt.toISOString()}`);
  lines.push(meta.join(' · '));
  if (videoUrl) lines.push('', videoUrl);
  if (video.desc) lines.push('', '## 视频简介', '', String(video.desc), '');

  if (overview) {
    lines.push('', overviewToMarkdown(overview, { videoId }), '');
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
  const transcript = segmentsToTranscriptText(segments);
  return digestPromptForTranscript(transcript);
}

export {
  normalizeOverview,
  parseLooseJson,
  segmentsToTranscriptText,
  secondsToTimestamp,
  parseTimeToSeconds,
  snapToNearestSegment,
};
