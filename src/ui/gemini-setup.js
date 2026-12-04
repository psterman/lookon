import { chromeAiAvailability, chromeAiWarmup } from '../providers/chrome-ai-core.js';
import {
  setChromeAiProgress,
  clearChromeAiProgress,
  pctFromProgressMessage,
} from '../providers/chrome-ai-progress.js';

const statusEl = document.getElementById('status');
const btnEnable = document.getElementById('btnEnable');
const btnClose = document.getElementById('btnClose');
const barEl = document.getElementById('bar');
const barFill = document.getElementById('barFill');
const subEl = document.getElementById('sub');
const isEmbed = /(?:\?|&)embed=1(?:&|$)/.test(location.search || '');

if (isEmbed) {
  document.body.classList.add('is-embed');
  if (subEl) {
    subEl.textContent = '在此页点一次即可开始本机下载；进度同步到过目卡片。';
  }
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

btnClose.onclick = () => window.close();

async function runEnable() {
  btnEnable.disabled = true;
  setStatus('正在检测 Gemini…');
  setBar(2);
  try {
    const data = await chrome.storage.local.get('lookon_pending_chrome_ai');
    const model =
      (data.lookon_pending_chrome_ai && data.lookon_pending_chrome_ai.model) || 'nano-auto';
    await send('set_provider', { providerId: 'chrome_ai', model });
    await setChromeAiProgress({ phase: 'checking', pct: 0, message: '正在检测 Gemini…' });

    const avail = await chromeAiAvailability();
    if (!avail.ready) {
      await chrome.storage.local.set({
        lookon_chrome_ai_device: {
          ok: false,
          at: Date.now(),
          prompt: avail.prompt,
          summarizer: avail.summarizer,
        },
      });
      await send('set_ready', { providerId: 'chrome_ai', ready: false });
      await setChromeAiProgress({
        phase: 'error',
        pct: 0,
        message: `不支持 Gemini（Prompt:${avail.prompt}）`,
      });
      setStatus(
        `当前 Chrome/设备不支持 Gemini 本机（Prompt:${avail.prompt} / Summarizer:${avail.summarizer}）。\n请升级较新桌面版 Chrome，或回到过目改选 Kilo / 波利公共。`,
        true
      );
      return;
    }
    if (avail.needsDownload) {
      setStatus('正在下载本机模型（体积较大，视网络而定）…');
      setBar(5);
      await setChromeAiProgress({
        phase: 'downloading',
        pct: 1,
        message: '正在下载 Gemini 本机模型…',
      });
      await chromeAiWarmup((m) => {
        const msg = String(m || '下载中…');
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
      },
    });
    await chrome.storage.local.remove('lookon_pending_chrome_ai');
    await send('set_ready', { providerId: 'chrome_ai', ready: true });
    await setChromeAiProgress({
      phase: 'ready',
      pct: 100,
      message: 'Gemini 已就绪，可直接使用',
    });
    setBar(100);
    setStatus(
      isEmbed
        ? 'Gemini 已启用。可继续在过目提问。'
        : 'Gemini 已启用。可关闭本页，回到过目「AI 阅读」选用 Gemini。'
    );
    setTimeout(() => clearChromeAiProgress().catch(() => {}), 4000);
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (msg === 'chrome_ai_need_gesture') {
      await setChromeAiProgress({
        phase: 'need_gesture',
        pct: 0,
        message: '请再点一次「检测并启用」',
      });
      setStatus('请再点一次「检测并启用」以开始下载模型。', true);
    } else {
      await setChromeAiProgress({ phase: 'error', pct: 0, message: msg });
      setStatus('开通失败：' + msg + '\n可改用 Kilo / 波利公共。', true);
    }
  } finally {
    btnEnable.disabled = false;
  }
}

btnEnable.onclick = () => {
  runEnable().catch(() => {});
};

(async () => {
  try {
    const data = await chrome.storage.local.get('lookon_pending_chrome_ai');
    if (data && data.lookon_pending_chrome_ai) {
      setStatus(isEmbed ? '点下方按钮开始本机检测/下载' : '已从过目转入，正在自动检测…');
      if (!isEmbed) await runEnable();
    }
  } catch {
    /* ignore */
  }
})();
