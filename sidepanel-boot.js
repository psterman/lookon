/** Early boot: if extension context died (reload), show reopen hint before modules load. */
(function () {
  try {
    if (!chrome || !chrome.runtime || !chrome.runtime.id) {
      document.body.innerHTML =
        '<div style="padding:20px 16px;font:14px/1.5 system-ui,sans-serif;color:#111">' +
        '<p style="margin:0 0 8px;font-weight:650">扩展已更新</p>' +
        '<p style="margin:0;color:#666">请关闭本侧栏，再点工具栏 Lookon 图标重新打开。</p></div>';
    }
  } catch (e) {
    document.body.innerHTML =
      '<div style="padding:20px 16px;font:14px/1.5 system-ui,sans-serif">扩展已更新，请关闭侧栏后重开。</div>';
  }
})();
