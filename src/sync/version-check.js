// Update loop: compare local version with the Cloudflare version.json.
// Feedback loop: build a prefilled GitHub issue URL (no content, no account).
(function (root) {
  const VERSION_URL = 'https://lookon-site.psterman.workers.dev/version.json';
  const REPORT_URL = 'https://lookon-site.psterman.workers.dev/report';
  const REPORT_ENABLED_KEY = 'lookon_error_report_enabled';
  function cmpVersion(a, b) {
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) { if ((pa[i]||0) !== (pb[i]||0)) return (pa[i]||0) > (pb[i]||0) ? 1 : -1; }
    return 0;
  }
  async function checkUpdate(current, fetchFn = fetch) {
    try {
      const r = await fetchFn(VERSION_URL);
      const data = await r.json();
      return { latest: data.version || '', hasUpdate: cmpVersion(data.version, current) > 0 };
    } catch { return { latest: '', hasUpdate: false }; }
  }
  function feedbackUrl({ version = '', siteId = '', pageKind = '' } = {}) {
    const body = encodeURIComponent(`版本: ${version}\n站点: ${siteId}\n页面: ${pageKind}\n\n问题描述:\n`);
    return `https://github.com/psterman/lookon/issues/new?title=${encodeURIComponent('[反馈] ')}&body=${body}`;
  }
  // Anonymous error report: opt-in only, sends version/type/siteId and
  // nothing else (no content, no account, no URL, no stack).
  async function reportError({ version = '', type = 'error', siteId = '' } = {}, enabled = false, fetchFn = fetch) {
    if (!enabled) return { sent: false };
    try {
      await fetchFn(REPORT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: String(version), type: String(type).slice(0, 40), siteId: String(siteId) }) });
      return { sent: true };
    } catch { return { sent: false }; }
  }
  async function mountUpdateBar() {
    if (typeof document === 'undefined' || typeof chrome === 'undefined' || !chrome?.runtime?.getManifest) return;
    const bar = document.getElementById('lookonUpdateBar');
    if (!bar) return;
    const cur = chrome.runtime.getManifest().version;
    const r = await checkUpdate(cur);
    if (r.hasUpdate) {
      const text = document.getElementById('lookonUpdateText');
      if (text) text.textContent = '过目有新版本 ' + r.latest + '（当前 ' + cur + '）';
      bar.hidden = false;
    }
    const openFeedback = () => {
      window.open(feedbackUrl({ version: cur }), '_blank');
    };
    document.getElementById('lookonFeedbackBtn')?.addEventListener('click', openFeedback);
    document.getElementById('btnFeedbackAlways')?.addEventListener('click', openFeedback);
    const reportBox = document.getElementById('chkErrorReport');
    const stored = await chrome.storage.local.get(REPORT_ENABLED_KEY).catch(() => ({}));
    let reportOn = !!stored[REPORT_ENABLED_KEY];
    if (reportBox) {
      reportBox.checked = reportOn;
      reportBox.addEventListener('change', () => {
        reportOn = !!reportBox.checked;
        chrome.storage.local.set({ [REPORT_ENABLED_KEY]: reportOn }).catch(() => {});
      });
    }
    window.addEventListener('error', (e) => {
      reportError({ version: cur, type: e?.error?.name || 'error' }, reportOn);
    });
  }

  root.LookonVersionCheck = {
    VERSION_URL,
    REPORT_URL,
    REPORT_ENABLED_KEY,
    cmpVersion,
    checkUpdate,
    feedbackUrl,
    reportError,
    mountUpdateBar,
  };

  // Auto-boot when loaded as a classic script in sidepanel.html (no inline JS — CSP).
  if (typeof document !== 'undefined' && document.getElementById('lookonUpdateBar')) {
    mountUpdateBar().catch(() => {});
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
