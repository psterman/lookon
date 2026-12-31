/**
 * Legacy isolated-world injector — kept only as a fallback for builds that
 * cannot register MAIN-world content scripts. Prefer registering
 * xhs-signer.js with world:'MAIN' + runAt:'document_start' (see
 * forum-vdir-background.js). A <script src> tag races the first edith call
 * and can be blocked by page CSP, which surfaces as headers_not_captured.
 */
(function () {
  'use strict';
  if (!/^https:\/\/(?:www\.)?(?:xiaohongshu\.com|rednote\.com)$/i.test(location.origin)) return;
  if (document.documentElement?.dataset?.lookonXhsSignerLoaded) return;
  // MAIN-world content script already installed the signer.
  if (document.documentElement?.dataset?.lookonXhsSignerMain) return;
  const inject = () => {
    if (!document.documentElement || document.documentElement.dataset.lookonXhsSignerLoaded) return false;
    document.documentElement.dataset.lookonXhsSignerLoaded = '1';
    const script = document.createElement('script');
    script.src = chrome.runtime.getURL('src/forum-vdir/xhs-signer.js');
    script.async = false;
    (document.head || document.documentElement).appendChild(script);
    setTimeout(() => script.remove(), 1000);
    return true;
  };
  if (inject()) return;
  const obs = new MutationObserver(() => { if (inject()) obs.disconnect(); });
  obs.observe(document, { childList: true, subtree: false });
})();
