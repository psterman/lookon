/** Chrome Built-in AI (Prompt / Summarizer) — no key, on-device. */

import { buildPrompt } from './kimi-core.js';

/** Chrome 当前官方支持的输出语言（无 zh；中文靠 system prompt 引导）。 */
const OUT_LANG = 'en';
const IN_LANGS = ['en', 'ja', 'es', 'de', 'fr'];

function getLanguageModel() {
  return (
    globalThis.LanguageModel ||
    (globalThis.ai && globalThis.ai.languageModel) ||
    null
  );
}

function getSummarizer() {
  return (
    globalThis.Summarizer ||
    (globalThis.ai && globalThis.ai.summarizer) ||
    null
  );
}

function usable(s) {
  return s === 'available' || s === 'downloadable' || s === 'downloading';
}

function needsDownload(s) {
  return s === 'downloadable' || s === 'downloading';
}

function hasUserGesture() {
  try {
    return !!(navigator.userActivation && navigator.userActivation.isActive);
  } catch {
    return true;
  }
}

function lmOptions(extra = {}) {
  // 官方必填 expectedOutputs.languages；部分构建也会读顶层 outputLanguage
  const base = {
    expectedInputs: [{ type: 'text', languages: [OUT_LANG, ...IN_LANGS.filter((l) => l !== OUT_LANG)] }],
    expectedOutputs: [{ type: 'text', languages: [OUT_LANG] }],
  };
  const merged = { ...base, ...extra };
  if (!merged.expectedOutputs) merged.expectedOutputs = base.expectedOutputs;
  if (!merged.expectedInputs) merged.expectedInputs = base.expectedInputs;
  return merged;
}

function sumOptions(base = {}) {
  return {
    type: 'tldr',
    length: 'short',
    format: 'plain-text',
    ...base,
    expectedInputLanguages: IN_LANGS.slice(),
    expectedContextLanguages: IN_LANGS.slice(),
    outputLanguage: OUT_LANG,
  };
}

function pctFromProgress(e) {
  const loaded = Number(e && e.loaded);
  const total = Number(e && e.total);
  if (Number.isFinite(loaded) && Number.isFinite(total) && total > 0) {
    return Math.min(100, Math.round((loaded / total) * 100));
  }
  if (Number.isFinite(loaded) && loaded >= 0 && loaded <= 1) {
    return Math.min(100, Math.round(loaded * 100));
  }
  if (Number.isFinite(loaded) && loaded > 1) {
    return Math.min(100, Math.round(loaded));
  }
  return 0;
}

function attachDownloadMonitor(monitor, notify) {
  let last = -1;
  let lastAt = Date.now();
  try {
    monitor.addEventListener('downloadprogress', (e) => {
      const pct = pctFromProgress(e);
      if (pct !== last) {
        last = pct;
        lastAt = Date.now();
        notify(`本机模型下载 ${pct}%`);
      }
    });
  } catch {
    /* ignore */
  }
  // ponytail: Chrome 偶发进度卡住；30s 无进展则提示，不硬杀（下载仍由浏览器管）
  const stall = setInterval(() => {
    if (Date.now() - lastAt > 30000) {
      notify('本机模型仍在下载（进度可能未刷新，请保持侧栏打开）…');
      lastAt = Date.now();
    }
  }, 10000);
  return () => clearInterval(stall);
}

export async function chromeAiAvailability() {
  const LM = getLanguageModel();
  const Sum = getSummarizer();
  let prompt = 'unavailable';
  let summarizer = 'unavailable';
  try {
    if (LM && typeof LM.availability === 'function') {
      prompt = await LM.availability(lmOptions());
    }
  } catch {
    prompt = 'unavailable';
  }
  try {
    if (Sum && typeof Sum.availability === 'function') {
      summarizer = await Sum.availability(
        sumOptions({ type: 'tldr', length: 'short', format: 'plain-text' })
      );
    }
  } catch {
    summarizer = 'unavailable';
  }
  return {
    prompt,
    summarizer,
    supported: !!(LM || Sum),
    ready: usable(prompt) || usable(summarizer),
    needsDownload: needsDownload(prompt) || needsDownload(summarizer),
    canStartDownload: hasUserGesture(),
  };
}

/** 在用户点击手势下预热/触发模型下载（开通本机 AI 时调用）。 */
export async function chromeAiWarmup(onProgress) {
  const notify = typeof onProgress === 'function' ? onProgress : () => {};
  const avail = await chromeAiAvailability();
  if (!avail.ready) {
    throw Object.assign(new Error('chrome_ai_unavailable'), { code: 'chrome_ai_unavailable' });
  }
  if (!avail.needsDownload) return { ok: true, skipped: true, ...avail };
  if (!hasUserGesture()) {
    throw Object.assign(new Error('chrome_ai_need_gesture'), {
      code: 'chrome_ai_need_gesture',
    });
  }
  notify('正在下载本机模型…');
  const Sum = getSummarizer();
  const LM = getLanguageModel();
  let stopStall = () => {};
  if (Sum && usable(avail.summarizer)) {
    const opts = sumOptions({ type: 'tldr', length: 'short', format: 'plain-text' });
    const s = await Sum.create({
      ...opts,
      monitor(m) {
        stopStall = attachDownloadMonitor(m, notify);
      },
    });
    stopStall();
    if (s && typeof s.destroy === 'function') s.destroy();
    notify('本机摘要模型已就绪');
    return { ok: true, skipped: false, via: 'summarizer' };
  }
  if (LM && usable(avail.prompt)) {
    const session = await LM.create(
      lmOptions({
        monitor(m) {
          stopStall = attachDownloadMonitor(m, notify);
        },
      })
    );
    stopStall();
    if (session && typeof session.destroy === 'function') session.destroy();
    notify('本机对话模型已就绪');
    return { ok: true, skipped: false, via: 'prompt' };
  }
  throw Object.assign(new Error('chrome_ai_unavailable'), { code: 'chrome_ai_unavailable' });
}

export async function chromeAiChatOnce({ title, text, question, lang, freeAsk = false, onProgress }) {
  const q = String(question || '').trim();
  const en = lang === 'en';
  const isSummarize =
    !freeAsk &&
    (!q ||
      q === '__summarize__' ||
      q === '__keypoints__' ||
      q === '__page_interpret__');
  const Sum = getSummarizer();
  const LM = getLanguageModel();
  const notify = typeof onProgress === 'function' ? onProgress : () => {};

  if (isSummarize && Sum && typeof Sum.availability === 'function') {
    const opts = sumOptions({
      type: q === '__keypoints__' ? 'key-points' : 'tldr',
      length: 'medium',
      format: 'plain-text',
      sharedContext: en
        ? 'Web reading assistant: write a concise English summary.'
        : '网页阅读助手：请用简洁中文输出摘要。',
    });
    let avail = 'unavailable';
    try {
      avail = await Sum.availability(opts);
    } catch {
      avail = 'unavailable';
    }
    if (usable(avail)) {
      if (needsDownload(avail) && !hasUserGesture()) {
        throw Object.assign(new Error('chrome_ai_need_gesture'), {
          code: 'chrome_ai_need_gesture',
        });
      }
      notify(
        avail === 'available'
          ? en
            ? 'Summarizing on-device…'
            : '本机摘要中…'
          : en
            ? 'Downloading on-device model…'
            : '正在下载本机模型…'
      );
      let stopStall = () => {};
      const s = await Sum.create({
        ...opts,
        monitor(m) {
          stopStall = attachDownloadMonitor(m, notify);
        },
      });
      stopStall();
      try {
        const body = String(text || '').slice(0, 12000);
        const answer = await s.summarize(body, {
          context: String(title || '').trim() || undefined,
        });
        if (answer) return { answer: String(answer) };
      } finally {
        if (s && typeof s.destroy === 'function') s.destroy();
      }
    }
  }

  if (!LM || typeof LM.availability !== 'function') {
    throw Object.assign(new Error('chrome_ai_unavailable'), { code: 'chrome_ai_unavailable' });
  }
  const avail = await LM.availability(lmOptions());
  if (avail === 'unavailable') {
    throw Object.assign(new Error('chrome_ai_unavailable'), { code: 'chrome_ai_unavailable' });
  }
  if (needsDownload(avail) && !hasUserGesture()) {
    throw Object.assign(new Error('chrome_ai_need_gesture'), {
      code: 'chrome_ai_need_gesture',
    });
  }
  notify(
    avail === 'available'
      ? en
        ? 'Generating on-device…'
        : '本机生成中…'
      : en
        ? 'Downloading on-device model…'
        : '正在下载本机模型…'
  );
  let stopStall = () => {};
  const session = await LM.create(
    lmOptions({
      initialPrompts: [
        {
          role: 'system',
          content: freeAsk
            ? en
              ? 'You are a helpful assistant. Reply in concise English. Be clear and direct.'
              : 'You are a helpful assistant. Reply in concise Chinese (简体中文). Be clear and direct.'
            : en
              ? 'You are a web reading assistant. Reply in concise English, structured and grounded in the article. Do not invent facts.'
              : 'You are a web reading assistant. Reply in concise Chinese (简体中文), structured and grounded in the article. Do not invent facts.',
        },
      ],
      monitor(m) {
        stopStall = attachDownloadMonitor(m, notify);
      },
    })
  );
  stopStall();
  try {
    const prompt = buildPrompt({ title, text, question, lang, freeAsk });
    const answer = await session.prompt(prompt);
    if (!answer) throw new Error('chrome_ai_empty');
    return { answer: String(answer) };
  } finally {
    if (session && typeof session.destroy === 'function') session.destroy();
  }
}
