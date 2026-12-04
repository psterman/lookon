const statusEl = document.getElementById('status');
const hintEl = document.getElementById('hint');

function paint(s) {
  if (s.loggedIn) {
    statusEl.textContent = '已连接 · Kimi 登录可用';
    statusEl.className = 'st ok';
    hintEl.textContent = '回到 OneTone 阅读页即可「总结本文」。';
  } else {
    statusEl.textContent = '未登录';
    statusEl.className = 'st bad';
    hintEl.textContent = s.hasKimiTab
      ? '已检测到 Kimi 标签页，点「同步登录态」。'
      : '请先打开 kimi.com 并登录会员账号。';
  }
}

function send(type) {
  try {
    if (!chrome || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
      return Promise.resolve({ ok: false, error: 'extension_reloaded' });
    }
    return chrome.runtime.sendMessage({ type }).catch((e) => ({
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

send('status').then(paint).catch(() => {
  statusEl.textContent = '扩展未就绪';
  statusEl.className = 'st bad';
});

document.getElementById('btnLogin').onclick = () => send('login');
document.getElementById('btnSync').onclick = async () => {
  await send('sync');
  paint(await send('status'));
};
document.getElementById('btnLogout').onclick = async () => {
  await send('logout');
  paint(await send('status'));
};
