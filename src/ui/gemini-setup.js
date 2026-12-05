import {
  chromeAiAvailability,
  chromeAiWarmup,
  formatChromeAiDiagnose,
  CHROME_AI_MIN_MAJOR,
} from '../providers/chrome-ai-core.js';
import {
  setChromeAiProgress,
  clearChromeAiProgress,
  pctFromProgressMessage,
} from '../providers/chrome-ai-progress.js';
import { loadUiLang, t, getUiLang } from '../i18n/i18n.js';

const statusEl = document.getElementById('status');
const btnEnable = document.getElementById('btnEnable');
const btnClose = document.getElementById('btnClose');
const barEl = document.getElementById('bar');
const barFill = document.getElementById('barFill');
const subEl = document.getElementById('sub');
const titleEl = document.querySelector('.card h1');
const hintEl = document.querySelector('.card .hint');
const isEmbed = /(?:\?|&)embed=1(?:&|$)/.test(location.search || '');

if (isEmbed) {
  document.body.classList.add('is-embed');
}

function setStatus(text, isErr) {
  statusEl.textContent = text;
  statusEl.classList.toggle('is-err', !!isErr);
}

function setBar(pct) {
  if (!barEl || !barFill) return;
  const n = typeof pct === 'number' && Number.isFinite(pct) ? pct : 0;
  barEl.classList.add('is-on');
  barFill.style.width = Math.max(2, Math.min(100, n)) + '%';
}

function send(type, payload) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage({ type, payload }, (res) => {
        const err = chrome.runtime.lastError;
        if (err) reject(new Error(err.message || 'send_failed'));
        else resolve(res || {});
      });
    } catch (e) {
      reject(e);
    }
  });
}

function paintStatic() {
  document.documentElement.lang = getUiLang() || 'en';
  document.title = t('chromeAiSetupDocTitle');
  if (titleEl) titleEl.textContent = t('chromeAiSetupTitle');
  if (subEl) subEl.textContent = t(isEmbed ? 'chromeAiSetupSubEmbed' : 'chromeAiSetupSub');
  if (btnEnable) btnEnable.textContent = t('chromeAiDetectEnable');
  if (btnClose) btnClose.textContent = t('chromeAiSetupClose');
  if (hintEl) hintEl.textContent = t('chromeAiSetupHint');
  if (statusEl && !statusEl.classList.contains('is-err') && !statusEl.dataset.live) {
    statusEl.textContent = t('chromeAiSetupIdle');
  }
}

function unsupportedMessage(avail) {
  const diagnose = formatChromeAiDiagnose(avail);
  let main;
  if (avail?.reason === 'disk_full') {
    main = t('chromeAiDiskFull');
  } else if (avail?.reason === 'chrome_old') {
    main = t('chromeAiNeedVersion', {
      major: String(avail.chromeMajor || '?'),
      min: String(CHROME_AI_MIN_MAJOR),
    });
  } else if (avail?.reason === 'api_missing') {
    main = t('chromeAiApiMissingDetail', {
      major: String(avail.chromeMajor || '?'),
      min: String(CHROME_AI_MIN_MAJOR),
    });
  } else {
    main = t('chromeAiUnsupportedDetail', {
      prompt: avail?.prompt || 'unavailable',
      summarizer: avail?.summarizer || 'unavailable',
    });
  }
  return diagnose ? `${main}\n${diagnose}` : main;
}

btnClose.onclick = () => window.close();

async function runEnable() {
  btnEnable.disabled = true;
  statusEl.dataset.live = '1';
  setStatus(t('chromeAiChecking'));
  setBar(2);
  try {
    const data = await chrome.storage.local.get('lookon_pending_chrome_ai');
    const model =
      (data.lookon_pending_chrome_ai && data.lookon_pending_chrome_ai.model) || 'nano-auto';
    await send('set_provider', { providerId: 'chrome_ai', model });
    await setChromeAiProgress({
      phase: 'checking',
      pct: 0,
      message: t('chromeAiChecking'),
    });

    // 必须在点击手势下探测（含 create 兜底）；勿在无手势时自动跑
    const avail = await chromeAiAvailability({
      allowCreateProbe: true,
      onProgress: (m) => {
        const msg = String(m || '');
        if (msg) setStatus(msg);
        const pct = pctFromProgressMessage(msg);
        if (pct != null) setBar(pct);
      },
    });
    if (!avail.ready) {
      await chrome.storage.local.set({
        lookon_chrome_ai_device: {
          ok: false,
          at: Date.now(),
          prompt: avail.prompt,
          summarizer: avail.summarizer,
          apiMissing: !!avail.apiMissing,
          reason: avail.reason || '',
          chromeMajor: avail.chromeMajor || 0,
          diagnose: formatChromeAiDiagnose(avail),
        },
      });
      await send('set_ready', { providerId: 'chrome_ai', ready: false });
      const detail = unsupportedMessage(avail);
      await setChromeAiProgress({
        phase: 'error',
        pct: 0,
        message: t('chromeAiUnsupportedShort', {
          prompt: avail.prompt,
          summarizer: avail.summarizer,
        }),
      });
      setStatus(detail, true);
      return;
    }
    if (avail.needsDownload) {
      setStatus(t('chromeAiDownloadingLarge'));
      setBar(5);
      await setChromeAiProgress({
        phase: 'downloading',
        pct: 1,
        message: t('chromeAiDownloading'),
      });
      await chromeAiWarmup((m) => {
        const msg = String(m || t('chromeAiDownloadingShort'));
        const pct = pctFromProgressMessage(msg);
        setStatus(msg);
        if (pct != null) setBar(pct);
        setChromeAiProgress({
          phase: 'downloading',
          pct: pct == null ? undefined : pct,
          message: msg,
        }).catch(() => {});
      });
    }
    await chrome.storage.local.set({
      lookon_chrome_ai_device: {
        ok: true,
        at: Date.now(),
        prompt: avail.prompt,
        summarizer: avail.summarizer,
        apiMissing: false,
        reason: 'ok',
        chromeMajor: avail.chromeMajor || 0,
      },
    });
    await chrome.storage.local.remove('lookon_pending_chrome_ai');
    await send('set_ready', { providerId: 'chrome_ai', ready: true });
    await setChromeAiProgress({
      phase: 'ready',
      pct: 100,
      message: t('chromeAiReadyMsg'),
    });
    setBar(100);
    setStatus(t(isEmbed ? 'chromeAiSetupEnabledEmbed' : 'chromeAiSetupEnabled'));
    setTimeout(() => clearChromeAiProgress().catch(() => {}), 4000);
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (msg === 'chrome_ai_need_gesture') {
      await setChromeAiProgress({
        phase: 'need_gesture',
        pct: 0,
        message: t('chromeAiNeedGestureNote'),
      });
      setStatus(t('chromeAiNeedGestureNote'), true);
    } else {
      const extra = e && e.diagnose ? `\n${e.diagnose}` : '';
      await setChromeAiProgress({ phase: 'error', pct: 0, message: msg });
      setStatus(t('chromeAiSetupFail', { err: msg }) + extra, true);
    }
  } finally {
    btnEnable.disabled = false;
  }
}

btnEnable.onclick = () => {
  runEnable().catch(() => {});
};

(async () => {
  await loadUiLang();
  paintStatic();
  try {
    const data = await chrome.storage.local.get('lookon_pending_chrome_ai');
    if (data && data.lookon_pending_chrome_ai) {
      statusEl.dataset.live = '1';
      // 不自动检测：create/下载需要用户点击手势；自动跑会误缓存「不支持」
      setStatus(t(isEmbed ? 'chromeAiSetupPendingEmbed' : 'chromeAiSetupClickToStart'));
    }
  } catch {
    /* ignore */
  }
})();
