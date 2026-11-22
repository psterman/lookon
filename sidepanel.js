import {
  chromeAiAvailability,
  chromeAiChatOnce,
  chromeAiWarmup,
} from './chrome-ai-core.js';
import { renderMarkdownLite } from './md-lite.js';
import { contentHash, autoCacheKey } from './auto-cache.js';

const pageCtxEl = document.getElementById('pageCtx');
const guideEl = document.getElementById('guide');
const logEl = document.getElementById('log');
const qEl = document.getElementById('q');
const providerEl = document.getElementById('provider');
const modelEl = document.getElementById('model');
const btnConnect = document.getElementById('btnConnect');
const btnClip = document.getElementById('btnClip');
const clipColumnEl = document.getElementById('clipColumn');
const btnSend = document.getElementById('btnSend');
const btnClear = document.getElementById('btnClear');
const btnSettings = document.getElementById('btnSettings');
const askBox = document.querySelector('.ask-box');
const authOverlay = document.getElementById('authOverlay');
const authTitle = document.getElementById('authTitle');
const qrHost = document.getElementById('qrHost');
const qrFrame = document.getElementById('qrFrame');
const qrHint = document.getElementById('qrHint');
const zenHost = document.getElementById('zenHost');
const zenCode = document.getElementById('zenCode');
const zenHint = document.getElementById('zenHint');
const zenQr = document.getElementById('zenQr');
const wbHost = document.getElementById('wbHost');
const apiHost = document.getElementById('apiHost');
const chips = document.getElementById('quickChips');
const providerListEl = document.getElementById('providerList');
const modelListEl = document.getElementById('modelList');
const btnModelPick = document.getElementById('btnModelPick');
const mpName = document.getElementById('mpName');
const modelPop = document.getElementById('modelPop');
const toastEl = document.getElementById('toast');
const sheetClip = document.getElementById('sheetClip');
const sheetManage = document.getElementById('sheetManage');
const sheetPrefs = document.getElementById('sheetPrefs');
const sheetShare = document.getElementById('sheetShare');
const sheetExport = document.getElementById('sheetExport');
const sheetClear = document.getElementById('sheetClear');
const clipColumnList = document.getElementById('clipColumnList');

let busy = false;
let lastStatus = null;
let raccoonPollTimer = 0;
let raccoonPendingId = '';
let zenPollTimer = 0;
let zenPendingId = '';
let wbPollTimer = 0;
let wbPendingId = '';
let pageSnap = { title: '', url: '' };
let autoTimer = 0;
let autoGen = 0;
let autoDoneKeys = Object.create(null);
let autoHintKeys = Object.create(null);
let lastTabKey = '';
let lastUserQuestion = '';
let clipPrefsCache = null;
let clipPick = { columnKey: '', mode: 'summary' };
let exportTargetText = '';
let toastTimer = 0;
let sendShortcut = 'enter'; // enter | ctrlEnter | shiftEnter
let autoTemplateId = '__page_interpret__';
let templates = [];
let hiddenTplIds = [];
let pendingAuthUrl = '';
let activeStreamToken = '';
let streamBubble = null;
let thinkTimer = 0;

const BUILTIN_TEMPLATES = [
  { id: '__page_interpret__', label: '页面解读', prompt: '__page_interpret__', builtin: true },
  { id: '__summarize__', label: '总结', prompt: '__summarize__', builtin: true },
  { id: '__keypoints__', label: '要点', prompt: '__keypoints__', builtin: true },
  { id: '__eli5__', label: '通俗讲', prompt: '__eli5__', builtin: true },
  { id: '__translate_zh__', label: '译成中文', prompt: '__translate_zh__', builtin: true },
];

const Q_LABEL = {
  __summarize__: '总结本文',
  __keypoints__: '提炼要点',
  __eli5__: '通俗讲解',
  __translate_zh__: '译成中文',
  __page_interpret__: '页面解读',
};

const ACT_ICONS = {
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  delete: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  retry: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  quote: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21c3 0 7-1 7-8V5H3v8h5"/><path d="M14 21c3 0 7-1 7-8V5h-7v8h5"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.59 13.51l6.83 3.98M15.41 6.51l-6.82 3.98"/></svg>',
  export: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
};

const MIN_AUTO_CHARS = 280;
const AUTO_DELAY_MS = 800;
const PORTAL_URL = 'https://my.onetone.app/';
const TPL_KEY = 'lookon_templates';
const SEND_KEY = 'lookon_send_shortcut';
const AUTO_TPL_KEY = 'lookon_auto_template';
const HIDDEN_TPL_KEY = 'lookon_hidden_templates';

function normalizeSendShortcut(v) {
  if (v === 'ctrlEnter' || v === 'shiftEnter') return v;
  return 'enter';
}

function shortLabel(p) {
  if (!p) return '通道';
  if (p.shortLabel) return p.shortLabel;
  return String(p.label || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim() || '通道';
}

function isGuomuReaderUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const h = u.hostname.toLowerCase();
    if (h === 'my.onetone.app' || h === 'onetone.pages.dev') return true;
    if (h === 'localhost' || h === '127.0.0.1') {
      return /portal|digest|reader|guomu|过目/i.test(u.pathname + u.hash);
    }
  } catch {
    /* ignore */
  }
  return false;
}

function isSkipAutoUrl(url) {
  const s = String(url || '').toLowerCase();
  if (!/^https?:\/\//.test(s)) return true;
  if (isGuomuReaderUrl(s)) return true;
  if (/chrome\.google\.com\/webstore|chromewebstore\.google\.com/.test(s)) return true;
  if (/\/(login|signin|signup|register|pay|checkout|billing|admin)(\/|$|\?)/.test(s)) return true;
  return false;
}

function cancelAutoInterpret() {
  autoGen += 1;
  if (autoTimer) {
    clearTimeout(autoTimer);
    autoTimer = 0;
  }
}

function send(type, payload) {
  try {
    if (!chrome || !chrome.runtime || !chrome.runtime.id) {
      return Promise.resolve({ ok: false, error: 'extension_reloaded' });
    }
    const fn = chrome.runtime.sendMessage;
    if (typeof fn !== 'function') {
      return Promise.resolve({ ok: false, error: 'extension_reloaded' });
    }
    return Promise.resolve(fn.call(chrome.runtime, { type, payload })).catch((e) => ({
      ok: false,
      error: String((e && e.message) || e || 'send_failed'),
    }));
  } catch (e) {
    return Promise.resolve({
      ok: false,
      error: String((e && e.message) || e || 'send_failed'),
    });
  }
}

/** Official brand marks (PNG under icons/providers/). */
function providerIconSvg(id) {
  const file =
    id === 'kilo'
      ? 'kilo.png'
      : id === 'chrome_ai'
        ? 'chrome_ai.png'
        : id === 'raccoon'
          ? 'raccoon.png'
          : id === 'workbuddy'
            ? 'workbuddy.png'
            : id === 'opencode_zen'
              ? 'opencode.png'
              : id === 'kimi_web'
                ? 'kimi.png'
                : '';
  if (file) {
    return `<span class="p-ico p-ico-img" title=""><img src="icons/providers/${file}" alt="" /></span>`;
  }
  if (id === 'pollinations') {
    const common = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"';
    return `<span class="p-ico" style="background:#7c3aed" title="波利公共"><svg ${common}><circle cx="12" cy="12" r="8" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="#fff"/></svg></span>`;
  }
  return `<span class="p-ico" style="background:#e5e5e5"></span>`;
}

function toast(text) {
  if (!toastEl) return;
  toastEl.hidden = false;
  toastEl.textContent = String(text || '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
    toastTimer = 0;
  }, 2600);
}

function openSheet(el) {
  if (el) el.hidden = false;
}
function closeSheet(el) {
  if (el) el.hidden = true;
}

function setBusy(on) {
  busy = on;
  btnConnect.disabled = on;
  qEl.disabled = on;
  if (btnClip) btnClip.disabled = on;
  if (btnClear) btnClear.disabled = on;
  if (btnSettings) btnSettings.disabled = on;
  if (btnModelPick) btnModelPick.disabled = on;
  if (askBox) askBox.classList.toggle('is-busy', on);
  btnSend.classList.toggle('is-busy', on);
  btnSend.title = on ? '解读中，请稍候…' : '发送';
  syncSendBtn();
  chips.querySelectorAll('.chip').forEach((b) => {
    b.disabled = on;
  });
}

function syncSendBtn() {
  const has = !!String(qEl.value || '').trim();
  btnSend.disabled = busy || !has;
  btnSend.classList.toggle('is-empty', !busy && !has);
}

const authOkHost = document.getElementById('authOkHost');

function showAuth(kind, title) {
  authOverlay.hidden = false;
  authTitle.textContent = title || '登录开通';
  if (qrHost) qrHost.classList.toggle('is-on', kind === 'qr');
  if (zenHost) zenHost.classList.toggle('is-on', kind === 'zen');
  if (wbHost) wbHost.classList.toggle('is-on', kind === 'wb');
  if (apiHost) apiHost.classList.toggle('is-on', kind === 'api');
  if (authOkHost) authOkHost.classList.toggle('is-on', kind === 'ok');
}

function hideAuth() {
  authOverlay.hidden = true;
  [qrHost, zenHost, wbHost, apiHost, authOkHost].forEach((el) => {
    if (el) el.classList.remove('is-on');
  });
}

function showAuthSuccess(title, hint) {
  hideAllAuthUi();
  const t = document.getElementById('authOkTitle');
  const h = document.getElementById('authOkHint');
  if (t) t.textContent = title || '登录成功';
  if (h) h.textContent = hint || '可以关闭此页，继续使用侧栏对话。';
  showAuth('ok', '开通完成');
  modelPop.hidden = true;
}

function anyAuthPanelOn(except) {
  return [qrHost, zenHost, wbHost, apiHost, authOkHost].some(
    (el) => el && el !== except && el.classList.contains('is-on')
  );
}
function hideQr() {
  raccoonPendingId = '';
  if (raccoonPollTimer) {
    clearTimeout(raccoonPollTimer);
    raccoonPollTimer = 0;
  }
  qrFrame.innerHTML = '';
  qrHost.classList.remove('is-on');
  if (!anyAuthPanelOn()) hideAuth();
}
function hideZen() {
  zenPendingId = '';
  if (zenPollTimer) {
    clearTimeout(zenPollTimer);
    zenPollTimer = 0;
  }
  zenQr.innerHTML = '';
  zenCode.textContent = '';
  zenHost.classList.remove('is-on');
  if (!anyAuthPanelOn()) hideAuth();
}
function hideWb() {
  // 只关 UI；不要清 pending / 停轮询（浏览器登录成功后还靠 poll 拿 token）
  wbHost.classList.remove('is-on');
  if (!anyAuthPanelOn()) hideAuth();
}
function hideAllAuthUi() {
  raccoonPendingId = '';
  zenPendingId = '';
  if (raccoonPollTimer) clearTimeout(raccoonPollTimer);
  if (zenPollTimer) clearTimeout(zenPollTimer);
  raccoonPollTimer = zenPollTimer = 0;
  // WorkBuddy：关面板不停 poll，后台 status/chat 也会继续捞 token
  qrFrame.innerHTML = '';
  zenQr.innerHTML = '';
  zenCode.textContent = '';
  hideAuth();
}

function showQr(authUrl) {
  hideAllAuthUi();
  const Qr = globalThis.OneToneRaccoonQr;
  const svg =
    Qr && typeof Qr.renderSvg === 'function' ? Qr.renderSvg(String(authUrl), { size: 180 }) : '';
  showAuth('qr', '微信扫码开通');
  if (!svg) {
    qrHint.textContent = '二维码渲染失败，请重新开通';
    return;
  }
  qrHint.textContent = '请用微信扫一扫（不要用浏览器打开）';
  qrFrame.innerHTML = svg;
}
function showZen(authUrl, userCode, opened) {
  hideAllAuthUi();
  pendingAuthUrl = String(authUrl || '');
  showAuth('zen', '设备授权');
  zenHint.textContent = opened
    ? '已打开授权页。请登录并点 Authorize。'
    : '未能自动打开授权页，请点下方按钮。';
  zenCode.textContent = userCode ? `验证码 ${userCode}` : '';
  const Qr = globalThis.OneToneRaccoonQr;
  const svg =
    Qr && typeof Qr.renderSvg === 'function' && authUrl
      ? Qr.renderSvg(String(authUrl), { size: 160 })
      : '';
  zenQr.innerHTML = svg || '';
}
function showWb(authUrl, opened) {
  hideAllAuthUi();
  pendingAuthUrl = String(authUrl || '');
  showAuth('wb', 'WorkBuddy 登录');
  const hint = document.getElementById('wbHint');
  if (hint) {
    hint.textContent = opened
      ? '已打开 CodeBuddy 登录页。网页显示「登录成功」后请回到侧栏稍等，开通会自动完成。'
      : pendingAuthUrl
        ? '未能自动打开登录页，请点下方按钮。'
        : '登录地址无效，请重试开通。';
  }
}

async function openPendingAuth() {
  if (!pendingAuthUrl) {
    toast('没有可打开的地址');
    return;
  }
  const res = await send('open_auth_url', { url: pendingAuthUrl });
  if (res && res.opened) toast('已打开');
  else toast('打开失败，请检查浏览器弹窗拦截');
}

function note(text, kind) {
  const el = document.createElement('div');
  el.className = 'msg is-' + (kind === 'err' ? 'err' : 'sys');
  el.textContent = text;
  logEl.appendChild(el);
  logEl.scrollTop = logEl.scrollHeight;
  if (kind !== 'err') {
    setTimeout(() => {
      try {
        el.remove();
      } catch {
        /* ignore */
      }
    }, 3200);
  }
  return el;
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindMsgActions(wrap, role, text) {
  const bar = document.createElement('div');
  bar.className = 'msg-acts';
  const acts = [
    { id: 'copy', label: '复制' },
    { id: 'delete', label: '删除' },
  ];
  if (role === 'assistant') acts.push({ id: 'retry', label: '再回答' });
  acts.push({ id: 'quote', label: '引用' }, { id: 'share', label: '分享' }, { id: 'export', label: '导出' });
  acts.forEach((a) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = a.label;
    b.setAttribute('aria-label', a.label);
    b.dataset.act = a.id;
    b.innerHTML = ACT_ICONS[a.id] || a.label;
    bar.appendChild(b);
  });
  bar.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const rawEl = wrap.querySelector('.msg');
    const body = String(
      (rawEl && rawEl.getAttribute('data-raw')) || text || ''
    );
    if (act === 'copy') {
      try {
        await navigator.clipboard.writeText(body);
        toast('已复制');
      } catch {
        toast('复制失败');
      }
    } else if (act === 'delete') wrap.remove();
    else if (act === 'retry') {
      if (lastUserQuestion) ask(lastUserQuestion, { silentUser: true });
      else toast('没有可重试的问题');
    } else if (act === 'quote') {
      qEl.value = (qEl.value ? qEl.value + '\n' : '') + body;
      syncSendBtn();
      qEl.focus();
    } else if (act === 'share') openShareSheet(body);
    else if (act === 'export') {
      exportTargetText = body;
      openSheet(sheetExport);
    }
  });
  wrap.appendChild(bar);
}

function collectChatText() {
  const parts = [];
  logEl.querySelectorAll('.msg-wrap .msg').forEach((el) => {
    const raw = el.getAttribute('data-raw');
    const t = String(raw != null ? raw : el.textContent || '').trim();
    if (t) parts.push(t);
  });
  return parts.join('\n\n');
}

function fillMsgBubble(bubble, text, role, streaming) {
  const body = String(text || '');
  bubble.setAttribute('data-raw', body);
  if (role === 'assistant' && body && !bubble.classList.contains('is-thinking')) {
    bubble.innerHTML = renderMarkdownLite(body);
  } else {
    bubble.textContent = body;
  }
  bubble.classList.toggle('is-md', role === 'assistant' && !!body);
  if (streaming) bubble.classList.add('is-streaming');
}

function addChat(text, role) {
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap is-' + role;
  const bubble = document.createElement('div');
  bubble.className = 'msg';
  fillMsgBubble(bubble, text, role, false);
  wrap.appendChild(bubble);
  bindMsgActions(wrap, role, text);
  logEl.appendChild(wrap);
  logEl.scrollTop = logEl.scrollHeight;
  return wrap;
}

function openShareSheet(text) {
  const url = pageSnap.url || '';
  const shareQr = document.getElementById('shareQr');
  const shareHint = document.getElementById('shareHint');
  shareQr.innerHTML = '';
  if (url && globalThis.OneToneRaccoonQr?.renderSvg) {
    shareQr.innerHTML = globalThis.OneToneRaccoonQr.renderSvg(url, { size: 160 });
    shareHint.textContent = '扫码打开当前页；也可复制链接或正文';
  } else {
    shareHint.textContent = url ? '可复制链接或正文' : '当前页无链接，可复制正文';
  }
  document.getElementById('btnShareLink').onclick = async () => {
    try {
      await navigator.clipboard.writeText(url || text || '');
      toast(url ? '链接已复制' : '已复制');
    } catch {
      toast('复制失败');
    }
  };
  document.getElementById('btnShareText').onclick = async () => {
    try {
      await navigator.clipboard.writeText(text || '');
      toast('正文已复制');
    } catch {
      toast('复制失败');
    }
  };
  openSheet(sheetShare);
}

const TPL_OVERRIDES_KEY = 'lookon_template_overrides';
let tplOverrides = {};
let tplEditId = '';

function rebuildTemplates(custom) {
  const hidden = new Set(hiddenTplIds);
  const builtins = BUILTIN_TEMPLATES.filter((t) => !hidden.has(t.id)).map((t) => {
    const ov = tplOverrides[t.id];
    if (!ov) return { ...t };
    return {
      ...t,
      label: String(ov.label || t.label).slice(0, 24),
      prompt: String(ov.prompt || t.prompt).slice(0, 2000),
      builtin: true,
    };
  });
  const extras = (Array.isArray(custom) ? custom : [])
    .filter((t) => t && t.label && t.prompt && !hidden.has(String(t.id)))
    .map((t) => ({
      id: String(t.id || `c_${Date.now()}`),
      label: String(t.label).slice(0, 24),
      prompt: String(t.prompt).slice(0, 2000),
      builtin: false,
    }));
  templates = builtins.concat(extras);
}

async function loadPrefs() {
  try {
    const data = await chrome.storage.local.get([
      TPL_KEY,
      SEND_KEY,
      AUTO_TPL_KEY,
      HIDDEN_TPL_KEY,
      TPL_OVERRIDES_KEY,
    ]);
    sendShortcut = normalizeSendShortcut(data[SEND_KEY]);
    hiddenTplIds = Array.isArray(data[HIDDEN_TPL_KEY])
      ? data[HIDDEN_TPL_KEY].map(String)
      : [];
    tplOverrides =
      data[TPL_OVERRIDES_KEY] && typeof data[TPL_OVERRIDES_KEY] === 'object'
        ? data[TPL_OVERRIDES_KEY]
        : {};
    rebuildTemplates(data[TPL_KEY]);
    const want = String(data[AUTO_TPL_KEY] || '__page_interpret__');
    autoTemplateId = templates.some((t) => t.id === want)
      ? want
      : (templates[0] && templates[0].id) || '__page_interpret__';
  } catch {
    sendShortcut = 'enter';
    hiddenTplIds = [];
    tplOverrides = {};
    autoTemplateId = '__page_interpret__';
    templates = BUILTIN_TEMPLATES.slice();
  }
  paintChips();
}

async function saveCustomTemplates() {
  const custom = templates.filter((t) => !t.builtin).map(({ id, label, prompt }) => ({ id, label, prompt }));
  await chrome.storage.local.set({
    [TPL_KEY]: custom,
    [HIDDEN_TPL_KEY]: hiddenTplIds,
    [TPL_OVERRIDES_KEY]: tplOverrides,
  });
}

async function removeTemplate(id) {
  const t = templates.find((x) => x.id === id);
  if (!t) return;
  if (t.builtin) {
    if (!hiddenTplIds.includes(id)) hiddenTplIds.push(id);
    delete tplOverrides[id];
  }
  templates = templates.filter((x) => x.id !== id);
  if (autoTemplateId === id) {
    autoTemplateId = (templates[0] && templates[0].id) || '__page_interpret__';
    await chrome.storage.local.set({ [AUTO_TPL_KEY]: autoTemplateId });
  }
  await saveCustomTemplates();
  paintChips();
  paintTplList();
  paintAutoTplPrefs();
}

const sheetTplEdit = document.getElementById('sheetTplEdit');

function openTplEditor(id) {
  tplEditId = id || '';
  const title = document.getElementById('tplEditTitle');
  const labelEl = document.getElementById('tplLabel');
  const promptEl = document.getElementById('tplPrompt');
  if (id) {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    if (title) title.textContent = t.builtin ? '编辑内置模板' : '编辑模板';
    labelEl.value = t.label;
    promptEl.value = t.prompt;
  } else {
    if (title) title.textContent = '新增模板';
    labelEl.value = '';
    promptEl.value = '';
  }
  openSheet(sheetTplEdit);
}

async function saveTplEditor() {
  const label = String(document.getElementById('tplLabel').value || '').trim().slice(0, 24);
  const prompt = String(document.getElementById('tplPrompt').value || '').trim().slice(0, 2000);
  if (!label || !prompt) {
    toast('请填写名称和提示词');
    return;
  }
  if (tplEditId) {
    const t = templates.find((x) => x.id === tplEditId);
    if (!t) return;
    t.label = label;
    t.prompt = prompt;
    if (t.builtin) {
      tplOverrides[t.id] = { label, prompt };
    }
  } else {
    templates.push({ id: `c_${Date.now()}`, label, prompt, builtin: false });
  }
  await saveCustomTemplates();
  closeSheet(sheetTplEdit);
  paintChips();
  paintTplList();
  paintAutoTplPrefs();
  toast(tplEditId ? '模板已保存' : '模板已添加');
  tplEditId = '';
}

function paintChips() {
  chips.innerHTML = '';
  templates.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    const isAuto = t.id === autoTemplateId;
    b.className = 'chip' + (isAuto ? ' is-on is-auto' : '');
    b.textContent = t.label;
    b.title = isAuto ? `${t.label}（自动解读默认）` : t.label;
    b.dataset.prompt = t.prompt;
    b.addEventListener('click', () => {
      cancelAutoInterpret();
      ask(t.prompt);
    });
    chips.appendChild(b);
  });
}

function openPrefsSheet() {
  const row = document.getElementById('sendKeyPrefs');
  row.querySelectorAll('label').forEach((lab) => {
    const v = lab.getAttribute('data-key');
    const on = v === sendShortcut;
    lab.classList.toggle('is-on', on);
    const input = lab.querySelector('input');
    if (input) input.checked = on;
  });
  paintAutoTplPrefs();
  paintTplList();
  openSheet(sheetPrefs);
}

function paintAutoTplPrefs() {
  const row = document.getElementById('autoTplPrefs');
  if (!row) return;
  row.innerHTML = '';
  templates.forEach((t) => {
    const lab = document.createElement('label');
    lab.dataset.id = t.id;
    lab.classList.toggle('is-on', t.id === autoTemplateId);
    lab.innerHTML = `<input type="radio" name="autoTpl" value="${t.id}" ${
      t.id === autoTemplateId ? 'checked' : ''
    } /> ${t.label}`;
    row.appendChild(lab);
  });
}

function paintTplList() {
  const list = document.getElementById('tplList');
  list.innerHTML = '';
  templates.forEach((t) => {
    const row = document.createElement('div');
    row.className = 'check-item tpl-row';
    const preview = String(t.prompt || '').replace(/\s+/g, ' ').slice(0, 72);
    row.innerHTML = `<span class="meta"><span class="name">${t.label}${
      t.builtin ? ' · 内置' : ''
    }</span><span class="hint">${preview}${
      String(t.prompt || '').length > 72 ? '…' : ''
    }</span></span>`;
    const acts = document.createElement('div');
    acts.className = 'acts';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'ghost';
    edit.textContent = '编辑';
    edit.title = '编辑模板';
    edit.addEventListener('click', (e) => {
      e.stopPropagation();
      openTplEditor(t.id);
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'ghost';
    del.textContent = '删除';
    del.title = '删除模板';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      removeTemplate(t.id);
    });
    acts.appendChild(edit);
    acts.appendChild(del);
    row.appendChild(acts);
    list.appendChild(row);
  });
}

function fillHiddenSelects(s) {
  const list = s.providers || [];
  providerEl.innerHTML = list
    .map(
      (p) =>
        `<option value="${p.id}"${p.id === s.providerId ? ' selected' : ''}>${p.label}</option>`
    )
    .join('');
  const active = list.find((p) => p.id === s.providerId) || list[0];
  const models = (active && active.models) || [];
  const cur = s.model || (active && active.defaultModel);
  modelEl.innerHTML = models
    .map(
      (m) =>
        `<option value="${m.id}"${m.id === cur || (!cur && m.id === active.defaultModel) ? ' selected' : ''}>${m.label}</option>`
    )
    .join('');
}

function paintModelPick(s) {
  const list = s.providers || [];
  const active = list.find((p) => p.id === s.providerId) || list[0];
  const models = (active && active.models) || [];
  const cur = s.model || (active && active.defaultModel);
  const m = models.find((x) => x.id === cur) || models[0];
  const lane = shortLabel(active);
  // 卡片只显示短名：有模型优先模型，否则通道
  const short = (m && (m.label || m.id)) || lane;
  const full = m && m.label ? `${lane} · ${m.label}` : lane;
  if (mpName) mpName.textContent = short;
  if (btnModelPick) {
    btnModelPick.title = active
      ? active.ready
        ? full
        : `${lane} · 未开通`
      : '选择通道';
  }
}

function paintLanePop(s) {
  const list = s.providers || [];
  const active = list.find((p) => p.id === s.providerId) || list[0];
  const cur = s.model || (active && active.defaultModel);
  providerListEl.innerHTML = '';
  if (modelListEl) {
    modelListEl.innerHTML = '';
    modelListEl.hidden = true;
  }
  list.forEach((p) => {
    const on = p.id === (active && active.id);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'check-item' + (on ? ' is-on' : '');
    const status = p.ready ? ' · 已开通' : ' · 未开通';
    b.innerHTML = `<span class="dot"></span><span class="meta"><span class="name">${providerIconSvg(
      p.id
    )}<span>${shortLabel(p)}${status}</span></span></span>`;
    b.addEventListener('click', async () => {
      const nextModel =
        on && cur
          ? cur
          : (p.models && p.models[0] && p.models[0].id) || p.defaultModel;
      await send('set_provider', { providerId: p.id, model: nextModel });
      await paintStatus();
      if (!p.ready) btnConnect.click();
    });
    providerListEl.appendChild(b);

    // nest models under the selected channel for quick pick
    if (on) {
      const models = p.models || [];
      if (!models.length) {
        const tip = document.createElement('p');
        tip.className = 'sheet-note';
        tip.style.marginLeft = '18px';
        tip.textContent = p.ready
          ? s.wbModelsError
            ? `模型同步失败：${s.wbModelsError}（再点「同步模型」）`
            : '暂无模型，请点「同步模型」'
          : s.wbPending
            ? '正在等待网页登录完成…'
            : '请先开通，登录成功后会自动同步模型';
        providerListEl.appendChild(tip);
      } else if (!p.ready) {
        const tip = document.createElement('p');
        tip.className = 'sheet-note';
        tip.style.marginLeft = '18px';
        tip.textContent = '通道未开通，开通后再选模型';
        providerListEl.appendChild(tip);
      } else {
        models.forEach((m) => {
          const mb = document.createElement('button');
          mb.type = 'button';
          mb.className = 'check-item is-model' + (m.id === cur ? ' is-on' : '');
          mb.innerHTML = `<span class="dot"></span><span class="meta"><span class="name">${m.label || m.id}</span></span>`;
          mb.addEventListener('click', async (ev) => {
            ev.stopPropagation();
            await send('set_provider', { providerId: p.id, model: m.id });
            modelPop.hidden = true;
            await paintStatus();
            toast('已切换模型');
          });
          providerListEl.appendChild(mb);
        });
      }
    }
  });

  if (active) {
    btnConnect.textContent =
      active.ready && active.id === 'workbuddy'
        ? '同步模型'
        : active.ready
          ? '重新开通'
          : s.wbPending && active.id === 'workbuddy'
            ? '等待登录…'
            : active.connectLabel || '开通';
    btnConnect.classList.toggle('primary', !active.ready);
    btnConnect.classList.toggle('ghost', !!active.ready);
  }
  paintModelPick(s);
}

function paintCheckLists(s) {
  paintLanePop(s);
}

async function refreshPageCtx() {
  try {
    const page = await send('active_page');
    if (page && page.ok) {
      pageSnap = { title: page.title || '', url: page.url || '' };
      pageCtxEl.textContent = pageSnap.title || pageSnap.url || '（无标题）';
      pageCtxEl.title = pageSnap.url || pageSnap.title || '';
      return page;
    }
    pageCtxEl.textContent = '无法读取当前页';
  } catch {
    pageCtxEl.textContent = '当前页检测失败';
  }
  return null;
}

async function paintStatus() {
  const s = await send('status');
  lastStatus = s;
  fillHiddenSelects(s);
  paintCheckLists(s);
  if (guideEl) guideEl.hidden = true;

  // 恢复 / 续跑 WorkBuddy 轮询（关面板后仍继续）
  if (s.wbPending && s.wbPending.pendingId) {
    if (wbPendingId !== s.wbPending.pendingId || !wbPollTimer) {
      wbPendingId = s.wbPending.pendingId;
      if (s.wbPending.authUrl) pendingAuthUrl = s.wbPending.authUrl;
      pollWorkbuddy(wbPendingId);
    }
  }

  // 登录成功页由 showAuthSuccess 自行展示，勿在此强制关掉
  if (authOkHost && authOkHost.classList.contains('is-on')) return s;
  const active = (s.providers || []).find((p) => p.id === s.providerId);
  if (active && active.ready) {
    if (active.id === 'raccoon') hideQr();
    if (active.id === 'opencode_zen') hideZen();
    if (active.id === 'workbuddy') {
      hideWb();
      if (wbPollTimer) {
        clearTimeout(wbPollTimer);
        wbPollTimer = 0;
      }
      wbPendingId = '';
    }
  }
  return s;
}

function pollRaccoon(pendingId) {
  if (!pendingId || pendingId !== raccoonPendingId) return;
  send('raccoon_poll', { pendingId }).then(async (res) => {
    if (pendingId !== raccoonPendingId) return;
    const st = res && res.status;
    if (st === 'ok') {
      await paintStatus();
      showAuthSuccess('扫码成功', 'Raccoon 已开通，可关闭此页继续对话。');
      toast('扫码成功');
      return;
    }
    if (st === 'fail' || st === 'expired') {
      hideAllAuthUi();
      note(st === 'expired' ? '二维码已过期，请重新开通' : '扫码失败，请重试', 'err');
      await paintStatus();
      return;
    }
    raccoonPollTimer = setTimeout(() => pollRaccoon(pendingId), 1600);
  });
}

function pollZen(pendingId) {
  if (!pendingId || pendingId !== zenPendingId) return;
  send('zen_poll', { pendingId }).then(async (res) => {
    if (pendingId !== zenPendingId) return;
    const st = res && res.status;
    if (st === 'ok') {
      await paintStatus();
      showAuthSuccess('授权成功', 'OpenCode 已开通，可关闭此页继续对话。');
      toast('授权成功');
      return;
    }
    if (st === 'fail' || st === 'expired') {
      hideAllAuthUi();
      note('授权失败或已过期，请重试', 'err');
      await paintStatus();
      return;
    }
    zenPollTimer = setTimeout(() => pollZen(pendingId), 1800);
  });
}

function pollWorkbuddy(pendingId) {
  if (!pendingId || pendingId !== wbPendingId) return;
  send('workbuddy_poll', { pendingId }).then(async (res) => {
    if (pendingId !== wbPendingId) return;
    const st = res && res.status;
    if (st === 'ok') {
      await paintStatus();
      showAuthSuccess('登录成功', 'WorkBuddy 已开通，模型已同步，可继续对话。');
      toast('WorkBuddy 已开通');
      return;
    }
    if (st === 'fail' || st === 'expired') {
      hideAllAuthUi();
      note('登录失败或已过期，请重试', 'err');
      await paintStatus();
      return;
    }
    wbPollTimer = setTimeout(() => pollWorkbuddy(pendingId), 1800);
  });
}

function startThinkBubble(auto) {
  const wrap = document.createElement('div');
  wrap.className = 'msg-wrap is-assistant';
  const bubble = document.createElement('div');
  bubble.className = 'msg is-thinking';
  let secs = 0;
  bubble.textContent = auto ? '自动解读中…' : '思考中…';
  wrap.appendChild(bubble);
  logEl.appendChild(wrap);
  logEl.scrollTop = logEl.scrollHeight;
  streamBubble = { wrap, bubble, gotText: false };
  if (thinkTimer) clearInterval(thinkTimer);
  thinkTimer = setInterval(() => {
    if (!streamBubble || streamBubble.gotText) return;
    secs += 1;
    streamBubble.bubble.textContent = (auto ? '自动解读中' : '思考中') + `… ${secs}s`;
  }, 1000);
  return streamBubble;
}

function applyStreamText(text) {
  if (!streamBubble) return;
  const t = String(text || '');
  if (!t) return;
  streamBubble.gotText = true;
  streamBubble.bubble.classList.remove('is-thinking');
  fillMsgBubble(streamBubble.bubble, t, 'assistant', true);
  logEl.scrollTop = logEl.scrollHeight;
}

function finishStreamBubble(finalText) {
  if (thinkTimer) {
    clearInterval(thinkTimer);
    thinkTimer = 0;
  }
  const text = String(finalText || '').trim() || '(空回复)';
  if (streamBubble) {
    streamBubble.bubble.classList.remove('is-thinking', 'is-streaming');
    fillMsgBubble(streamBubble.bubble, text, 'assistant', false);
    bindMsgActions(streamBubble.wrap, 'assistant', text);
    streamBubble = null;
  } else {
    addChat(text, 'assistant');
  }
  activeStreamToken = '';
}

function dropStreamBubble() {
  if (thinkTimer) {
    clearInterval(thinkTimer);
    thinkTimer = 0;
  }
  if (streamBubble) {
    try {
      streamBubble.wrap.remove();
    } catch {
      /* ignore */
    }
    streamBubble = null;
  }
  activeStreamToken = '';
}

try {
  if (chrome.runtime && chrome.runtime.id && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      try {
        if (!chrome.runtime || !chrome.runtime.id) return;
        if (!msg || msg.type !== 'chat_delta') return;
        if (!activeStreamToken || msg.streamToken !== activeStreamToken) return;
        applyStreamText(msg.text);
      } catch {
        /* ignore */
      }
    });
  }
} catch {
  /* ignore */
}

async function ask(question, opts) {
  opts = opts || {};
  if (busy && !opts.auto) return;
  if (!opts.auto) cancelAutoInterpret();
  const myGen = opts.gen != null ? opts.gen : autoGen;
  setBusy(true);
  btnSend.classList.add('is-sending');
  const label = Q_LABEL[question] || question || '总结本文';
  lastUserQuestion = question;
  if (!opts.silentUser) addChat(label, 'user');
  startThinkBubble(!!opts.auto);
  const streamToken = `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  activeStreamToken = streamToken;
  try {
    const page = await send('active_page');
    if (!page || !page.ok) throw new Error((page && page.error) || 'read_page_failed');
    if (opts.auto && myGen !== autoGen) return;
    pageSnap = { title: page.title || '', url: page.url || '' };
    pageCtxEl.textContent = pageSnap.title || '（无标题）';
    pageCtxEl.title = pageSnap.url || '';

    let answer = '';
    if (providerEl.value === 'chrome_ai') {
      applyStreamText('本机生成中…');
      const local = await chromeAiChatOnce({
        title: page.title,
        text: page.text,
        question: question || '__summarize__',
        onProgress: (msg) => applyStreamText(String(msg || '本机生成中…')),
      });
      answer = local && local.answer;
    } else {
      const res = await send('chat', {
        title: page.title,
        text: page.text,
        question: question || '__summarize__',
        providerId: providerEl.value,
        model: modelEl.value,
        streamToken,
      });
      if (opts.auto && myGen !== autoGen) return;
      if (!res.ok) throw new Error(res.error || 'chat_failed');
      answer = res.answer;
    }
    if (opts.auto && myGen !== autoGen) return;
    finishStreamBubble(answer);
    if (opts.auto && opts.doneKey) autoDoneKeys[opts.doneKey] = 1;
  } catch (e) {
    if (opts.auto && myGen !== autoGen) return;
    dropStreamBubble();
    const msg = String(e && e.message ? e.message : e);
    if (msg === 'not_logged_in') {
      const s = await paintStatus();
      const active = (s.providers || []).find((p) => p.id === s.providerId);
      if (active && active.ready) {
        note('通道刚开通成功，请再点一次发送', 'sys');
      } else {
        note(
          opts.auto
            ? '通道未开通，已跳过自动解读'
            : active && active.id === 'workbuddy' && s.wbPending
              ? 'WorkBuddy 仍在等待网页登录完成：浏览器显示登录成功后，回到侧栏等「已开通」再发'
              : '当前通道未开通，请先开通',
          'err'
        );
      }
      if (lastStatus) paintLanePop(lastStatus);
      modelPop.hidden = false;
      if (!opts.auto && active && !active.ready && !s.wbPending) {
        try {
          btnConnect.click();
        } catch {
          /* ignore */
        }
      }
    } else if (msg === 'chrome_ai_unavailable' || msg === 'chrome_ai_use_panel') {
      note('本机 AI 不可用（需支持 Gemini Nano 的 Chrome）。可改用 Kilo / Pollinations', 'err');
      await send('set_ready', { providerId: 'chrome_ai', ready: false });
    } else if (msg === 'chrome_ai_need_gesture') {
      note(
        opts.auto
          ? '本机模型需先点侧栏「开通」完成下载，已跳过自动解读'
          : '本机模型需在点击操作下开始下载：请打开通道列表点「开通」',
        'err'
      );
      if (!opts.auto) {
        if (lastStatus) paintLanePop(lastStatus);
        modelPop.hidden = false;
      }
    } else if (msg === 'restricted_page' || msg === 'no_active_tab') {
      note('当前标签页无法读取正文', 'err');
    } else if (!opts.auto) {
      note('失败：' + msg, 'err');
    }
  } finally {
    btnSend.classList.remove('is-sending');
    if (!opts.auto || myGen === autoGen) {
      setBusy(false);
      paintStatus();
    }
  }
}

async function maybeAutoPageInterpret() {
  // 产品约束：仅侧栏已打开时自动解读当前页（不会强弹侧栏）
  const s = lastStatus || (await paintStatus());
  const active = (s.providers || []).find((p) => p.id === s.providerId);
  const page = await send('active_page').catch(() => null);
  if (!page || !page.ok) {
    if (page && page.error === 'restricted_page') pageCtxEl.textContent = '受限页面';
    return;
  }
  const url = page.url || '';
  pageSnap = { title: page.title || '', url };
  pageCtxEl.textContent = pageSnap.title || '（无标题）';
  pageCtxEl.title = url;
  if (isGuomuReaderUrl(url)) {
    pageCtxEl.textContent = (pageSnap.title || '过目阅读器') + ' · 请用站内 AI 阅读';
    return;
  }
  if (isSkipAutoUrl(url)) return;
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabId = tabs[0] && tabs[0].id != null ? tabs[0].id : 0;
  const text = String(page.text || '');
  const doneKey = autoCacheKey(tabId, url, text);
  if (autoDoneKeys[doneKey]) return;
  if (!(active && active.ready)) {
    if (!autoHintKeys[doneKey]) {
      autoHintKeys[doneKey] = 1;
      if (btnModelPick) btnModelPick.title = '可自动解读 · 请先开通免 Key 公共通道';
    }
    return;
  }
  if (text.trim().length < MIN_AUTO_CHARS) return;
  cancelAutoInterpret();
  const gen = autoGen;
  const tpl = templates.find((t) => t.id === autoTemplateId) || BUILTIN_TEMPLATES[0];
  const prompt = (tpl && tpl.prompt) || '__page_interpret__';
  autoTimer = setTimeout(() => {
    autoTimer = 0;
    if (gen !== autoGen) return;
    ask(prompt, { auto: true, gen, doneKey, silentUser: false });
  }, AUTO_DELAY_MS);
}

async function refreshPageCtxAndMaybeAuto() {
  await refreshPageCtx();
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    const key = (tab && tab.id) + '|' + ((tab && tab.url) || '');
    if (key !== lastTabKey) {
      lastTabKey = key;
      maybeAutoPageInterpret();
    }
  } catch {
    /* ignore */
  }
}

function paintClipColumnList(prefs) {
  const columns = (prefs && prefs.columns) || [];
  const cur = clipPick.columnKey || (prefs && prefs.columnKey) || '';
  clipColumnList.innerHTML = '';
  const items = [{ key: '', name: '默认（第一栏）' }].concat(
    columns.filter((c) => c && c.key).map((c) => ({ key: c.key, name: c.name || c.key }))
  );
  items.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'check-item' + (c.key === cur ? ' is-on' : '');
    b.innerHTML = `<span class="dot"></span><span class="meta"><span class="name">${c.name}</span></span>`;
    b.addEventListener('click', () => {
      clipPick.columnKey = c.key;
      paintClipColumnList(prefs);
    });
    clipColumnList.appendChild(b);
  });
}

async function openClipSheet() {
  clipPrefsCache = (await loadClipPrefs()) || clipPrefsCache || { columns: [], columnKey: '' };
  clipPick.columnKey = clipPrefsCache.columnKey || '';
  clipPick.mode = 'summary';
  paintClipColumnList(clipPrefsCache);
  sheetClip.querySelectorAll('[data-clip-mode]').forEach((el) => {
    el.classList.toggle('is-on', el.getAttribute('data-clip-mode') === clipPick.mode);
  });
  openSheet(sheetClip);
}

async function loadClipPrefs() {
  try {
    const res = await send('clip_prefs');
    if (res && res.ok && res.prefs) {
      clipPrefsCache = res.prefs;
      return res.prefs;
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function doClip(mode, columnKey) {
  if (busy) return;
  cancelAutoInterpret();
  setBusy(true);
  try {
    const res = await send('clip_page', {
      mode: mode === 'link' ? 'link' : 'summary',
      columnKey: columnKey != null ? columnKey : '',
      openPortal: false,
    });
    if (!res || !res.ok) throw new Error((res && res.error) || 'clip_failed');
    toast(`已收藏（待同步 ${res.pending || 1}）`);
    closeSheet(sheetClip);
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    if (msg === 'restricted_page' || msg === 'no_active_tab') note('当前标签页无法收藏', 'err');
    else if (msg === 'empty_article') note('正文过短，可改用「仅链接」', 'err');
    else note('收藏失败：' + msg, 'err');
  } finally {
    setBusy(false);
  }
}

btnModelPick.onclick = (e) => {
  e.stopPropagation();
  if (lastStatus) paintLanePop(lastStatus);
  modelPop.hidden = !modelPop.hidden;
};
const btnModelPopClose = document.getElementById('btnModelPopClose');
if (btnModelPopClose) {
  btnModelPopClose.onclick = (e) => {
    e.stopPropagation();
    modelPop.hidden = true;
  };
}

document.addEventListener('click', (e) => {
  if (
    !modelPop.hidden &&
    !modelPop.contains(e.target) &&
    e.target !== btnModelPick &&
    !btnModelPick.contains(e.target)
  ) {
    modelPop.hidden = true;
  }
});

btnConnect.onclick = async () => {
  setBusy(true);
  try {
    const res = await send('connect', { providerId: providerEl.value });
    if (!res.ok) throw new Error(res.error || 'connect_failed');
    if (res.action === 'models_synced') {
      hideAllAuthUi();
      toast(`已同步 ${(res.models && res.models.length) || 0} 个模型`);
      await paintStatus();
      return;
    }
    if (res.action === 'models_sync_failed') {
      note('模型同步失败：' + (res.error || 'unknown'), 'err');
      await paintStatus();
      return;
    }
    if (res.action === 'one_tap') {
      hideAllAuthUi();
      modelPop.hidden = true;
      toast('公共通道已启用');
    } else if (res.action === 'chrome_ai_probe' || res.action === 'chrome_ai') {
      const avail = await chromeAiAvailability();
      if (avail.ready) {
        if (avail.needsDownload) {
          toast('正在下载本机模型…');
          try {
            await chromeAiWarmup((m) => toast(m));
          } catch (e) {
            const em = String((e && e.message) || e);
            if (em === 'chrome_ai_need_gesture') {
              note('请再点一次「开通」以开始下载本机模型', 'err');
              return;
            }
            throw e;
          }
        }
        await send('set_ready', { providerId: 'chrome_ai', ready: true });
        hideAllAuthUi();
        modelPop.hidden = true;
        toast(avail.needsDownload ? '本机 AI 已启用（模型已就绪）' : '本机 AI 已启用');
      } else {
        await send('set_ready', { providerId: 'chrome_ai', ready: false });
        note(
          `本机 AI 不可用（Prompt:${avail.prompt} / Summarizer:${avail.summarizer}）。请用较新 Chrome 并确保已启用内置 AI，或改用公共通道。`,
          'err'
        );
      }
    } else if (res.action === 'synced') {
      hideAllAuthUi();
      toast('已同步 Kimi 登录态');
    } else if (res.action === 'opened_login') {
      showAuth('api', '打开 Kimi');
      toast('已打开 Kimi，登录后再点开通');
    } else if (res.action === 'wechat_qr') {
      raccoonPendingId = res.pendingId || '';
      showQr(res.authUrl);
      pollRaccoon(raccoonPendingId);
    } else if (res.action === 'device_oauth') {
      zenPendingId = res.pendingId || '';
      showZen(res.authUrl, res.userCode, !!res.opened);
      if (!res.opened) toast('请点「打开授权页」');
      pollZen(zenPendingId);
    } else if (res.action === 'browser_oauth') {
      wbPendingId = res.pendingId || '';
      showWb(res.authUrl, !!res.opened);
      if (!res.opened) toast('请点「打开登录页」');
      pollWorkbuddy(wbPendingId);
    }
    await paintStatus();
  } catch (e) {
    const msg = String(e.message || e);
    if (msg === 'chrome_ai_unavailable') note('本机 AI 不可用，请换公共通道', 'err');
    else note('开通失败：' + msg, 'err');
  } finally {
    setBusy(false);
  }
};

const btnZenOpen = document.getElementById('btnZenOpen');
const btnWbOpen = document.getElementById('btnWbOpen');
if (btnZenOpen) btnZenOpen.onclick = () => openPendingAuth();
if (btnWbOpen) btnWbOpen.onclick = () => openPendingAuth();
if (btnSettings) btnSettings.onclick = () => openPrefsSheet();

document.getElementById('btnAuthClose').onclick = () => hideAllAuthUi();
document.getElementById('btnApiDone').onclick = () => hideAllAuthUi();
const btnAuthOk = document.getElementById('btnAuthOk');
if (btnAuthOk) btnAuthOk.onclick = () => hideAllAuthUi();
document.getElementById('btnLaneManage').onclick = () => openSheet(sheetManage);
document.getElementById('btnManageClose').onclick = () => closeSheet(sheetManage);
document.getElementById('btnLogoutConfirm').onclick = async () => {
  hideAllAuthUi();
  await send('logout');
  await paintStatus();
  closeSheet(sheetManage);
  toast('已退出当前通道');
};

btnClip.onclick = () => openClipSheet();
document.getElementById('btnClipSheetClose').onclick = () => closeSheet(sheetClip);
document.getElementById('btnClipRegister').onclick = () => {
  chrome.tabs.create({ url: PORTAL_URL, active: true });
};
sheetClip.addEventListener('click', (e) => {
  const modeBtn = e.target.closest('[data-clip-mode]');
  if (!modeBtn) return;
  clipPick.mode = modeBtn.getAttribute('data-clip-mode') || 'summary';
  sheetClip.querySelectorAll('[data-clip-mode]').forEach((el) => {
    el.classList.toggle('is-on', el === modeBtn);
  });
});
document.getElementById('btnClipConfirm').onclick = async () => {
  await send('clip_prefs', { columnKey: clipPick.columnKey });
  await doClip(clipPick.mode, clipPick.columnKey);
};

document.getElementById('btnShareClose').onclick = () => closeSheet(sheetShare);
document.getElementById('btnExportClose').onclick = () => closeSheet(sheetExport);
document.getElementById('btnExportTxt').onclick = () => {
  downloadText('lookon.txt', exportTargetText || '');
  closeSheet(sheetExport);
  toast('已导出 TXT');
};
document.getElementById('btnExportMd').onclick = () => {
  downloadText('lookon.md', `# Lookon\n\n${exportTargetText || ''}\n`);
  closeSheet(sheetExport);
  toast('已导出 Markdown');
};

document.getElementById('btnPrefsClose').onclick = () => closeSheet(sheetPrefs);
document.getElementById('sendKeyPrefs').addEventListener('click', async (e) => {
  const lab = e.target.closest('label[data-key]');
  if (!lab) return;
  sendShortcut = normalizeSendShortcut(lab.getAttribute('data-key'));
  await chrome.storage.local.set({ [SEND_KEY]: sendShortcut });
  openPrefsSheet();
  const tip =
    sendShortcut === 'ctrlEnter'
      ? '已设为 Ctrl+Enter 发送'
      : sendShortcut === 'shiftEnter'
        ? '已设为 Shift+Enter 发送'
        : '已设为 Enter 发送';
  toast(tip);
});
document.getElementById('autoTplPrefs').addEventListener('click', async (e) => {
  const lab = e.target.closest('label[data-id]');
  if (!lab) return;
  const id = lab.getAttribute('data-id');
  if (!templates.some((t) => t.id === id)) return;
  autoTemplateId = id;
  await chrome.storage.local.set({ [AUTO_TPL_KEY]: autoTemplateId });
  paintChips();
  paintAutoTplPrefs();
  toast('已设为自动解读默认模板');
});
document.getElementById('btnTplAdd').onclick = () => openTplEditor('');
document.getElementById('btnTplEditClose').onclick = () => closeSheet(sheetTplEdit);
document.getElementById('btnTplEditCancel').onclick = () => closeSheet(sheetTplEdit);
document.getElementById('btnTplSave').onclick = () => saveTplEditor();

btnSend.onclick = () => {
  const q = qEl.value.trim();
  if (!q || busy) return;
  qEl.value = '';
  syncSendBtn();
  cancelAutoInterpret();
  ask(q);
};
qEl.addEventListener('input', syncSendBtn);
qEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (sendShortcut === 'ctrlEnter') {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      btnSend.click();
    }
    return;
  }
  if (sendShortcut === 'shiftEnter') {
    if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      btnSend.click();
    }
    return;
  }
  if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    btnSend.click();
  }
});
btnClear.onclick = () => {
  if (!logEl.querySelector('.msg-wrap')) return;
  openSheet(sheetClear);
};
document.getElementById('btnClearCancel').onclick = () => closeSheet(sheetClear);
document.getElementById('btnClearConfirm').onclick = () => {
  logEl.innerHTML = '';
  closeSheet(sheetClear);
  toast('已清空');
};
document.getElementById('btnClearExport').onclick = () => {
  exportTargetText = collectChatText();
  closeSheet(sheetClear);
  openSheet(sheetExport);
};
document.getElementById('btnClearPortal').onclick = () => {
  chrome.tabs.create({ url: PORTAL_URL, active: true });
};

[sheetClip, sheetManage, sheetPrefs, sheetShare, sheetExport, sheetClear, sheetTplEdit].forEach(
  (sheet) => {
    if (!sheet) return;
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) closeSheet(sheet);
    });
  }
);

try {
  if (!chrome.runtime || !chrome.runtime.id) {
    note('扩展已更新，请关闭侧栏后重新打开', 'err');
  }
} catch {
  note('扩展已更新，请关闭侧栏后重新打开', 'err');
}
send('ensure_bridge').catch(() => {});
loadPrefs().then(() => paintStatus().then(() => maybeAutoPageInterpret()));
loadClipPrefs();
refreshPageCtx();
syncSendBtn();
setInterval(refreshPageCtx, 4000);
try {
  chrome.tabs.onActivated.addListener(() => refreshPageCtxAndMaybeAuto());
  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status !== 'complete' && !info.url) return;
    chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      if (tabs[0] && tabs[0].id === tabId) refreshPageCtxAndMaybeAuto();
    });
  });
} catch {
  /* ignore */
}
