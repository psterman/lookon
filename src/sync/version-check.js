// Update loop: compare local version with the Cloudflare version.json.
// Feedback loop: build a prefilled GitHub issue URL (no content, no account).
(function (root) {
  const VERSION_URL = 'https://lookon-site.psterman.workers.dev/version.json';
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
  root.LookonVersionCheck = { VERSION_URL, cmpVersion, checkUpdate, feedbackUrl };
})(typeof globalThis !== 'undefined' ? globalThis : this);
