/** Chrome Built-in AI (Prompt / Summarizer) — no key, on-device. */

import { buildPrompt } from './kimi-core.js';

/** Chrome 当前官方支持的输出语言（无 zh；中文靠 system prompt 引导）。 */
const OUT_LANG = 'en';
const IN_LANGS = ['en', 'ja', 'es', 'de', 'fr'];
/** Prompt API for extensions: Chrome 138+ (web is later). */
export const CHROME_AI_MIN_MAJOR = 138;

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

export function chromeMajorVersion(ua = globalThis.navigator?.userAgent) {
  const m = String(ua || '').match(/Chrome\/(\d+)/i);
  return m ? Number(m[1]) : 0;
}

/** Map Chrome Prompt/Summarizer + legacy capabilities() statuses → canonical. */
export function normalizeAvailStatus(raw) {
  if (raw == null) return 'unavailable';
  if (typeof raw === 'object') {
    if (raw.available != null) return normalizeAvailStatus(raw.available);
    if (raw.status != null) return normalizeAvailStatus(raw.status);
    return 'unavailable';
  }
  const s = String(raw).trim().toLowerCase();
  if (s === 'available' || s === 'readily') return 'available';
  if (s === 'downloadable' || s === 'after-download' || s === 'after_download') {
    return 'downloadable';
  }
  if (s === 'downloading') return 'downloading';
  if (s === 'unavailable' || s === 'no') return 'unavailable';
  return 'unavailable';
}

function usable(s) {
  const n = normalizeAvailStatus(s);
  return n === 'available' || n === 'downloadable' || n === 'downloading';
}

function needsDownload(s) {
  const n = normalizeAvailStatus(s);
  return n === 'downloadable' || n === 'downloading';
}

function hasUserGesture() {
  try {
    return !!(navigator.userActivation && navigator.userActivation.isActive);
  } catch {
    return true;
  }
}

/** Prefer widest language pack; callers may fall back to en-only. */
export function lmOptions(extra = {}, languages = IN_LANGS) {
  const langs = Array.isArray(languages) && languages.length ? languages.slice() : [OUT_LANG];
  const out = langs.includes(OUT_LANG) ? OUT_LANG : langs[0];
  const base = {
    expectedInputs: [{ type: 'text', languages: langs }],
    expectedOutputs: [{ type: 'text', languages: [out] }],
  };
  const merged = { ...base, ...extra };
  if (!merged.expectedOutputs) merged.expectedOutputs = base.expectedOutputs;
  if (!merged.expectedInputs) merged.expectedInputs = base.expectedInputs;
  return merged;
}

export function sumOptions(base = {}, languages = IN_LANGS) {
  const langs = Array.isArray(languages) && languages.length ? languages.slice() : [OUT_LANG];
  const out = langs.includes(OUT_LANG) ? OUT_LANG : langs[0];
  return {
    type: 'tldr',
    length: 'short',
    format: 'plain-text',
    ...base,
    expectedInputLanguages: langs.slice(),
    expectedContextLanguages: langs.slice(),
    outputLanguage: out,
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
  const stall = setInterval(() => {
    if (Date.now() - lastAt > 30000) {
      notify('本机模型仍在下载（进度可能未刷新，请保持侧栏打开）…');
      lastAt = Date.now();
    }
  }, 10000);
  return () => clearInterval(stall);
}

async function callAvailability(api, opts) {
  if (opts == null) return api.availability();
  return api.availability(opts);
}

/**
 * Probe availability with progressively looser options.
 * Multi-language packs can return unavailable even when the installed en model is ready.
 */
export async function probeApiAvailability(api, buildOptsList) {
  if (!api) return { status: 'unavailable', opts: null, attempts: [] };
  const list = typeof buildOptsList === 'function' ? buildOptsList() : [];
  const attempts = [];

  if (typeof api.availability === 'function') {
    for (const opts of list) {
      try {
        const raw = await callAvailability(api, opts);
        const status = normalizeAvailStatus(raw);
        attempts.push({ ok: true, status, raw: String(raw) });
        if (usable(status)) return { status, opts: opts == null ? {} : opts, attempts };
      } catch (e) {
        attempts.push({
          ok: false,
          error: String((e && e.message) || e || 'availability_throw'),
        });
      }
    }
  }

  if (typeof api.capabilities === 'function') {
    try {
      const caps = await api.capabilities();
      const status = normalizeAvailStatus(caps);
      attempts.push({ ok: true, via: 'capabilities', status });
      if (usable(status)) {
        const fallback = list.find((o) => o && typeof o === 'object') || lmOptions({}, [OUT_LANG]);
        return { status, opts: fallback, attempts };
      }
    } catch (e) {
      attempts.push({
        ok: false,
        via: 'capabilities',
        error: String((e && e.message) || e || 'capabilities_throw'),
      });
    }
  }

  return { status: 'unavailable', opts: null, attempts };
}

/**
 * Some Chrome builds mis-report availability() as unavailable while create() works
 * (or starts a download). Only call from a user gesture.
 * @param {{ hasGesture?: boolean }} [testEnv] — tests may force gesture
 */
export async function probeCreateFallback(api, opts, onProgress, testEnv = {}) {
  if (!api || typeof api.create !== 'function') return null;
  const gestured = testEnv.hasGesture != null ? !!testEnv.hasGesture : hasUserGesture();
  if (!gestured) return null;
  const notify = typeof onProgress === 'function' ? onProgress : () => {};
  let sawProgress = false;
  let stopStall = () => {};
  try {
    notify('正在验证本机模型…');
    const session = await api.create({
      ...opts,
      monitor(m) {
        stopStall = attachDownloadMonitor(m, (msg) => {
          sawProgress = true;
          notify(msg);
        });
      },
    });
    stopStall();
    if (session && typeof session.destroy === 'function') session.destroy();
    return { status: sawProgress ? 'downloadable' : 'available', opts };
  } catch (e) {
    stopStall();
    const name = String((e && e.name) || '');
    const msg = String((e && e.message) || e || '');
    if (name === 'NotAllowedError' || /user.?activation|gesture|notallowed/i.test(msg)) {
      return { status: 'need_gesture', opts, error: msg };
    }
    // Download kicked off / transient network while fetching model weights
    if (sawProgress || /download|network|fetch|offline/i.test(msg)) {
      return { status: 'downloadable', opts, error: msg };
    }
    return { status: 'unavailable', opts, error: msg || name || 'create_failed' };
  }
}

function lmProbeOptsList() {
  return [
    lmOptions({}, IN_LANGS),
    lmOptions({}, [OUT_LANG]),
    { expectedInputs: [{ type: 'text' }], expectedOutputs: [{ type: 'text' }] },
    {},
    null,
  ];
}

function sumProbeOptsList(base = {}) {
  return [
    sumOptions(base, IN_LANGS),
    sumOptions(base, [OUT_LANG]),
    {
      type: base.type || 'tldr',
      length: base.length || 'short',
      format: base.format || 'plain-text',
      ...(base.sharedContext ? { sharedContext: base.sharedContext } : {}),
    },
    null,
  ];
}

function defaultLmOpts() {
  return lmOptions({}, [OUT_LANG]);
}

function defaultSumOpts() {
  return sumOptions({ type: 'tldr', length: 'short', format: 'plain-text' }, [OUT_LANG]);
}

/**
 * @param {{ allowCreateProbe?: boolean, onProgress?: (msg: string) => void }} [opts]
 */
export async function chromeAiAvailability(opts = {}) {
  const allowCreateProbe = opts.allowCreateProbe !== false;
  const onProgress = opts.onProgress;
  const LM = getLanguageModel();
  const Sum = getSummarizer();
  const chromeMajor = chromeMajorVersion();
  const promptProbe = await probeApiAvailability(LM, lmProbeOptsList);
  const summarizerProbe = await probeApiAvailability(Sum, () =>
    sumProbeOptsList({ type: 'tldr', length: 'short', format: 'plain-text' })
  );

  let prompt = promptProbe.status;
  let summarizer = summarizerProbe.status;
  let promptOpts = promptProbe.opts;
  let summarizerOpts = summarizerProbe.opts;
  let createError = '';

  // availability 误报时，在用户点击手势下用 create() 兜底（也会触发已安装模型的加载）
  if (allowCreateProbe && hasUserGesture()) {
    if (!usable(prompt) && LM) {
      const created = await probeCreateFallback(LM, promptOpts || defaultLmOpts(), onProgress);
      if (created && usable(created.status)) {
        prompt = created.status;
        promptOpts = created.opts;
      } else if (created && created.status === 'need_gesture') {
        createError = created.error || 'need_gesture';
      } else if (created && created.error) {
        createError = created.error;
      }
    }
    if (!usable(summarizer) && !usable(prompt) && Sum) {
      const created = await probeCreateFallback(Sum, summarizerOpts || defaultSumOpts(), onProgress);
      if (created && usable(created.status)) {
        summarizer = created.status;
        summarizerOpts = created.opts;
      } else if (created && created.error && !createError) {
        createError = created.error;
      }
    }
  }

  const apiMissing = !LM && !Sum;
  const ready = usable(prompt) || usable(summarizer);
  let reason = 'ok';
  if (!ready) {
    if (apiMissing) {
      reason = chromeMajor > 0 && chromeMajor < CHROME_AI_MIN_MAJOR ? 'chrome_old' : 'api_missing';
    } else if (isChromeAiDiskFullError(createError)) {
      reason = 'disk_full';
    } else {
      reason = 'device_unavailable';
    }
  }

  return {
    prompt,
    summarizer,
    promptOpts,
    summarizerOpts,
    supported: !!(LM || Sum),
    apiMissing,
    hasLanguageModel: !!LM,
    hasSummarizer: !!Sum,
    chromeMajor,
    reason,
    createError: createError || '',
    promptAttempts: promptProbe.attempts || [],
    summarizerAttempts: summarizerProbe.attempts || [],
    ready,
    needsDownload: needsDownload(prompt) || needsDownload(summarizer),
    canStartDownload: hasUserGesture(),
  };
}

/** Chrome create()/availability failure: not enough free disk for Gemini Nano. */
export function isChromeAiDiskFullError(err) {
  const s = String(err || '');
  return /not enough disk space|disk space|insufficient.*(disk|storage)|存储空间不足|磁盘空间/i.test(s);
}

/** Human-readable diagnose line for setup / sidepanel errors. */
export function formatChromeAiDiagnose(avail) {
  if (!avail || typeof avail !== 'object') return '';
  const parts = [
    `Chrome ${avail.chromeMajor || '?'}`,
    `LM:${avail.hasLanguageModel ? 'yes' : 'no'}`,
    `Sum:${avail.hasSummarizer ? 'yes' : 'no'}`,
    `Prompt:${avail.prompt || 'unavailable'}`,
    `Summarizer:${avail.summarizer || 'unavailable'}`,
  ];
  if (avail.reason && avail.reason !== 'ok') parts.push(`reason:${avail.reason}`);
  if (avail.createError) parts.push(`create:${String(avail.createError).slice(0, 120)}`);
  return parts.join(' · ');
}

/** 在用户点击手势下预热/触发模型下载（开通本机 AI 时调用）。 */
export async function chromeAiWarmup(onProgress) {
  const notify = typeof onProgress === 'function' ? onProgress : () => {};
  const avail = await chromeAiAvailability({ allowCreateProbe: true, onProgress: notify });
  if (!avail.ready) {
    throw Object.assign(new Error('chrome_ai_unavailable'), {
      code: 'chrome_ai_unavailable',
      diagnose: formatChromeAiDiagnose(avail),
      avail,
    });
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
    const opts = {
      ...(avail.summarizerOpts || defaultSumOpts()),
      monitor(m) {
        stopStall = attachDownloadMonitor(m, notify);
      },
    };
    const s = await Sum.create(opts);
    stopStall();
    if (s && typeof s.destroy === 'function') s.destroy();
    notify('本机摘要模型已就绪');
    return { ok: true, skipped: false, via: 'summarizer' };
  }
  if (LM && usable(avail.prompt)) {
    const session = await LM.create({
      ...(avail.promptOpts || defaultLmOpts()),
      monitor(m) {
        stopStall = attachDownloadMonitor(m, notify);
      },
    });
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

  if (isSummarize && Sum) {
    const sumBase = {
      type: q === '__keypoints__' ? 'key-points' : 'tldr',
      length: 'medium',
      format: 'plain-text',
      sharedContext: en
        ? 'Web reading assistant: write a concise English summary.'
        : '网页阅读助手：请用简洁中文输出摘要。',
    };
    let probe = await probeApiAvailability(Sum, () => sumProbeOptsList(sumBase));
    if (!usable(probe.status) && hasUserGesture()) {
      const created = await probeCreateFallback(Sum, probe.opts || sumOptions(sumBase, [OUT_LANG]), notify);
      if (created && usable(created.status)) probe = created;
    }
    if (usable(probe.status)) {
      if (needsDownload(probe.status) && !hasUserGesture()) {
        throw Object.assign(new Error('chrome_ai_need_gesture'), {
          code: 'chrome_ai_need_gesture',
        });
      }
      notify(
        normalizeAvailStatus(probe.status) === 'available'
          ? en
            ? 'Summarizing on-device…'
            : '本机摘要中…'
          : en
            ? 'Downloading on-device model…'
            : '正在下载本机模型…'
      );
      let stopStall = () => {};
      const s = await Sum.create({
        ...(probe.opts || sumOptions(sumBase, [OUT_LANG])),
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

  if (!LM) {
    throw Object.assign(new Error('chrome_ai_unavailable'), { code: 'chrome_ai_unavailable' });
  }
  let probe = await probeApiAvailability(LM, lmProbeOptsList);
  if (!usable(probe.status) && hasUserGesture()) {
    const created = await probeCreateFallback(LM, probe.opts || defaultLmOpts(), notify);
    if (created && usable(created.status)) probe = created;
  }
  if (!usable(probe.status)) {
    throw Object.assign(new Error('chrome_ai_unavailable'), { code: 'chrome_ai_unavailable' });
  }
  if (needsDownload(probe.status) && !hasUserGesture()) {
    throw Object.assign(new Error('chrome_ai_need_gesture'), {
      code: 'chrome_ai_need_gesture',
    });
  }
  notify(
    normalizeAvailStatus(probe.status) === 'available'
      ? en
        ? 'Generating on-device…'
        : '本机生成中…'
      : en
        ? 'Downloading on-device model…'
        : '正在下载本机模型…'
  );
  let stopStall = () => {};
  const session = await LM.create({
    ...(probe.opts || defaultLmOpts()),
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
  });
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
