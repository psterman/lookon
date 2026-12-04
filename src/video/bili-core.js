/**
 * Lookon Bilibili helpers: URL parse, digest JSON, package markdown.
 * Network lives in bili-fetch.js (service worker).
 */

import {
  parseTimeToSeconds,
  secondsToTimestamp,
  segmentsToTranscriptText,
  snapToNearestSegment,
} from './bili-subtitle.js';

export const BILI_HOST_ORIGINS = [
  'https://www.bilibili.com/*',
  'https://api.bilibili.com/*',
  'https://*.hdslb.com/*',
  'https://aisubtitle.hdslb.com/*',
];

export const BILI_DIGEST_TOKEN = '__bili_digest__';

const BV_RE = /BV[0-9A-Za-z]{10}/i;

export function isBiliVideoUrl(url) {
  try {
    const u = new URL(String(url || ''));
    if (!/(^|\.)bilibili\.com$/i.test(u.hostname)) return false;
    return /\/video\/BV/i.test(u.pathname) || BV_RE.test(u.pathname);
  } catch {
    return false;
  }
}

export function parseBiliVideoUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const m = String(u.pathname || '').match(BV_RE);
    if (!m) return null;
    const bvid = m[0].replace(/^bv/i, 'BV');
    const page = Math.max(1, Number(u.searchParams.get('p')) || 1);
    return { bvid, page };
  } catch {
    return null;
  }
}

export function categoryFolderTitle(categoryName) {
  const name = String(categoryName || '').replace(/\s+/g, ' ').trim() || '未分类';
  return `B站 · ${name}`.slice(0, 200);
}

/** Shared digest JSON shape for B站 / YouTube / open-course sites. */
export const DIGEST_JSON_HINT = `{
  "summary": "150字以内的内容概要",
  "chapters": [{"title": "章节标题", "time": 起始时间}],
  "key_points": ["要点1", "要点2", "要点3"],
  "key_quotes": [{"text": "字幕原文中的金句", "time": 该句起始时间}],
  "mindmap": [{"level": 0, "text": "中心主题"}, {"level": 1, "text": "分支", "time": 秒数}, {"level": 2, "text": "细节"}],
  "flashcards": [{"q": "复习问句", "a": "简短答案", "time": 秒数}]
}`;

export function digestPromptForTranscript(transcript, sourceLabel = 'B站') {
  return `你是一名中文内容分析师。以下是 ${sourceLabel}视频字幕（每行格式：[mm:ss] 文本），请提炼可供复习的学习要点。

只输出一个 JSON 对象，不要输出 markdown 或任何多余文字，结构如下：
${DIGEST_JSON_HINT}

要求：
- summary 用简体中文，概括视频讲什么、结论是什么；
- chapters 必须切得细：10 分钟以内的视频至少 5 段，10 到 20 分钟 6 到 10 段，20 分钟以上 10 到 15 段；按内容自然分段，必须覆盖从开头到结尾的全部内容；
- chapters 的 time 是该段第一条字幕的真实起始时间：直接输出数字秒数（如 65），或 mm:ss 字符串（如 01:05）；禁止输出 [00:04] 这类带方括号的形式；
- key_points 3 到 6 条，是复习用的干货要点；
- key_quotes 3 到 5 句，text 必须是字幕里原样出现的话，只能删去明显口头语噪声；time 规则同 chapters；
- mindmap：8 到 16 个节点，level 0 为中心（仅 1 个），1 为分支，2 为细节；text 尽量短；有对应字幕时带 time；
- flashcards：4 到 8 张，q/a 简短可背诵，覆盖核心概念；有对应字幕时带 time。

字幕：
${transcript}`;
}

/** Strip ```json fences and parse loose model JSON. */
export function parseLooseJson(raw) {
  let text = String(raw || '').trim();
  if (!text) return null;
  const fence = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(text);
  if (fence) text = fence[1].trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) text = text.slice(start, end + 1);
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function normalizeOverview(raw, segments = []) {
  const data = raw && typeof raw === 'object' ? raw : parseLooseJson(raw);
  if (!data || typeof data !== 'object') return null;

  const summary = String(data.summary || '').trim();
  const chaptersIn = Array.isArray(data.chapters) ? data.chapters : [];
  const pointsIn = Array.isArray(data.key_points)
    ? data.key_points
    : Array.isArray(data.keyPoints)
      ? data.keyPoints
      : [];
  const quotesIn = Array.isArray(data.key_quotes)
    ? data.key_quotes
    : Array.isArray(data.keyQuotes)
      ? data.keyQuotes
      : [];

  const chapters = chaptersIn
    .map((c) => {
      const title = String((c && (c.title || c.name)) || '').trim();
      let time = parseTimeToSeconds(c && (c.time ?? c.from ?? c.start));
      if (time == null) return null;
      time = snapToNearestSegment(time, segments);
      if (!title) return null;
      return { title: title.slice(0, 120), time };
    })
    .filter(Boolean);

  const keyPoints = pointsIn
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .slice(0, 8);

  const keyQuotes = quotesIn
    .map((q) => {
      const text = String((q && (q.text || q.content || q.quote)) || '').trim();
      let time = parseTimeToSeconds(q && (q.time ?? q.from ?? q.start));
      if (!text) return null;
      if (time != null) time = snapToNearestSegment(time, segments);
      return { text: text.slice(0, 400), time: time == null ? 0 : time };
    })
    .filter(Boolean)
    .slice(0, 8);

  const mindIn = Array.isArray(data.mindmap)
    ? data.mindmap
    : Array.isArray(data.mind_map)
      ? data.mind_map
      : Array.isArray(data.mindMap)
        ? data.mindMap
        : [];
  const mindmap = mindIn
    .map((n) => {
      const text = String((n && (n.text || n.title || n.label || n.name)) || '').trim();
      if (!text) return null;
      let level = Number(n.level ?? n.depth ?? 1);
      if (!Number.isFinite(level)) level = 1;
      level = Math.max(0, Math.min(3, Math.floor(level)));
      let time = parseTimeToSeconds(n && (n.time ?? n.from ?? n.start));
      if (time != null) time = snapToNearestSegment(time, segments);
      return { level, text: text.slice(0, 80), time: time == null ? null : time };
    })
    .filter(Boolean)
    .slice(0, 24);

  const cardsIn = Array.isArray(data.flashcards)
    ? data.flashcards
    : Array.isArray(data.flash_cards)
      ? data.flash_cards
      : Array.isArray(data.cards)
        ? data.cards
        : [];
  const flashcards = cardsIn
    .map((c) => {
      const q = String((c && (c.q || c.question || c.front)) || '').trim();
      const a = String((c && (c.a || c.answer || c.back)) || '').trim();
      if (!q || !a) return null;
      let time = parseTimeToSeconds(c && (c.time ?? c.from ?? c.start));
      if (time != null) time = snapToNearestSegment(time, segments);
      return {
        q: q.slice(0, 160),
        a: a.slice(0, 280),
        time: time == null ? null : time,
      };
    })
    .filter(Boolean)
    .slice(0, 10);

  if (!summary && !chapters.length && !keyPoints.length && !mindmap.length && !flashcards.length) {
    return null;
  }
  return { summary, chapters, keyPoints, keyQuotes, mindmap, flashcards };
}

/** Append mindmap + flashcards sections (shared by B站 / YT / openvid markdown). */
export function appendLearnAidMarkdown(lines, overview, jump) {
  if (!overview || !Array.isArray(lines)) return;
  if (overview.mindmap?.length) {
    lines.push('## 思维导图', '');
    for (const n of overview.mindmap) {
      const pad = '  '.repeat(Math.max(0, Number(n.level) || 0));
      let suffix = '';
      if (n.time != null && typeof jump === 'function') {
        const ts = secondsToTimestamp(n.time);
        const link = jump(n.time);
        suffix = link ? ` · [${ts}](${link})` : ` · ${ts}`;
      }
      lines.push(`${pad}- ${n.text}${suffix}`);
    }
    lines.push('');
  }
  if (overview.flashcards?.length) {
    lines.push('## 闪卡', '');
    overview.flashcards.forEach((c, i) => {
      let head = `${i + 1}. **${c.q}**`;
      if (c.time != null && typeof jump === 'function') {
        const ts = secondsToTimestamp(c.time);
        const link = jump(c.time);
        head += link ? ` · [${ts}](${link})` : ` · ${ts}`;
      }
      lines.push(head, `   ${c.a}`, '');
    });
  }
}

export function overviewToMarkdown(overview, { bvid = '', includeLinks = true } = {}) {
  if (!overview) return '';
  const videoUrl = bvid ? `https://www.bilibili.com/video/${bvid}` : '';
  const jump = (sec) =>
    includeLinks && videoUrl ? `${videoUrl}?t=${Math.max(0, Number(sec) || 0)}` : '';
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

export function buildBiliPackageMarkdown({
  video = {},
  segments = [],
  overview = null,
  exportedAt = new Date(),
} = {}) {
  const bvid = String(video.bvid || '');
  const title = String(video.title || bvid || 'B站视频');
  const videoUrl = bvid ? `https://www.bilibili.com/video/${bvid}` : '';
  const lines = [`# ${title}`, ''];
  const meta = [];
  if (video.author) meta.push(`UP：${video.author}`);
  if (bvid) meta.push(`BV：${bvid}`);
  if (video.categoryName) meta.push(`分区：${video.categoryName}`);
  meta.push(`导出时间：${exportedAt.toISOString()}`);
  lines.push(meta.join(' · '));
  if (videoUrl) lines.push('', videoUrl);
  if (video.desc) lines.push('', '## 视频简介', '', String(video.desc), '');

  if (overview) {
    lines.push('', overviewToMarkdown(overview, { bvid }), '');
  }

  if (segments.length) {
    lines.push('## 字幕', '');
    // Cap export size for IndexedDB bookmark body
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

export { segmentsToTranscriptText, secondsToTimestamp, parseTimeToSeconds };
