/** Lookon shortcuts options page — chrome.commands only (no in-extension recording). */

import {
  COMMAND_FALLBACK,
  commandsByName,
  paintCommandList,
} from './shortcuts-core.js';

async function refresh() {
  const err = document.getElementById('err');
  if (err) {
    err.classList.remove('is-on');
    err.textContent = '';
  }
  try {
    if (!chrome.commands || !chrome.commands.getAll) {
      paintCommandList(document.getElementById('list'), null);
      return;
    }
    const all = await chrome.commands.getAll();
    paintCommandList(document.getElementById('list'), commandsByName(all));
  } catch (e) {
    paintCommandList(document.getElementById('list'), null);
    if (err) {
      err.textContent = String((e && e.message) || e || '无法读取快捷键');
      err.classList.add('is-on');
    }
  }
}

document.getElementById('btnRefresh').onclick = () => refresh();
document.getElementById('btnChrome').onclick = async () => {
  const err = document.getElementById('err');
  try {
    await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  } catch {
    if (err) {
      err.textContent =
        '打不开 chrome://extensions/shortcuts，请在地址栏手动打开，或到 chrome://extensions → 键盘快捷键。';
      err.classList.add('is-on');
    }
  }
};

// Keep FALLBACK referenced so tree-shaking never drops import side in older builds.
void COMMAND_FALLBACK;
refresh();
