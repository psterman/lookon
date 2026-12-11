/**
 * Early boot (head): theme before paint + dead-extension hint.
 * Must stay external — MV3 CSP blocks inline <script>.
 */
(function () {
  var lastErr = '';

  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function paintBanner(title, detail) {
    try {
      var old = document.getElementById('lookonBootBanner');
      if (old) old.remove();
      var el = document.createElement('div');
      el.id = 'lookonBootBanner';
      el.setAttribute(
        'style',
        'position:fixed;left:12px;right:12px;top:12px;z-index:2147483000;' +
          'padding:12px 14px;border-radius:12px;background:#173b27;color:#f9fafb;' +
          'font:13px/1.45 system-ui,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.18)'
      );
      el.innerHTML =
        '<p style="margin:0 0 6px;font-weight:650">' +
        esc(title) +
        '</p>' +
        '<p style="margin:0;opacity:.88">' +
        esc(detail) +
        '</p>' +
        '<p style="margin:8px 0 0;opacity:.7;font-size:12px">右键侧栏空白处 → 检查 → Console，把红字发我</p>';
      (document.body || document.documentElement).appendChild(el);
    } catch (_) {
      /* ignore */
    }
  }

  try {
    chrome.storage.local.get('lookon_appearance', function (d) {
      try {
        if (d && d.lookon_appearance === 'dark') {
          document.documentElement.setAttribute('data-theme', 'dark');
        }
      } catch (_) {
        /* ignore */
      }
    });
  } catch (_) {
    /* ignore */
  }

  function paintDead() {
    try {
      if (!chrome || !chrome.runtime || !chrome.runtime.id) {
        document.body.innerHTML =
          '<div style="padding:20px 16px;font:14px/1.5 system-ui,sans-serif;color:#111">' +
          '<p style="margin:0 0 8px;font-weight:650">扩展已更新</p>' +
          '<p style="margin:0;color:#666">请关闭本侧栏，再点工具栏过目图标重新打开。</p></div>';
        // Auto-dismiss the ghost shell so the next toolbar click can open() a
        // fresh document (otherwise open is a no-op on the dead shell).
        setTimeout(function () {
          try {
            window.close();
          } catch (_) {
            /* ignore */
          }
        }, 80);
      }
    } catch (e) {
      try {
        document.body.innerHTML =
          '<div style="padding:20px 16px;font:14px/1.5 system-ui,sans-serif">扩展已更新，请关闭侧栏后重开。</div>';
      } catch (_) {
        /* ignore */
      }
      try {
        setTimeout(function () {
          try {
            window.close();
          } catch (_) {
            /* ignore */
          }
        }, 80);
      } catch (_) {
        /* ignore */
      }
    }
  }

  if (document.body) paintDead();
  else document.addEventListener('DOMContentLoaded', paintDead);

  window.addEventListener('error', function (ev) {
    try {
      var msg = (ev && (ev.message || (ev.error && ev.error.message))) || 'script_error';
      var file = (ev && ev.filename) || '';
      var line = ev && ev.lineno != null ? ':' + ev.lineno : '';
      lastErr = msg + (file ? ' @ ' + String(file).split('/').pop() + line : '');
      console.error('[lookon-boot]', lastErr, ev && ev.error);
      window.__lookonLastErr = lastErr;
    } catch (_) {
      /* ignore */
    }
  });
  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev && ev.reason;
      lastErr = 'promise: ' + String((r && r.message) || r || 'rejected');
      console.error('[lookon-boot]', lastErr, r);
      window.__lookonLastErr = lastErr;
    } catch (_) {
      /* ignore */
    }
  });

  setTimeout(function () {
    try {
      var phase = window.__lookonSidepanelBoot || '';
      if (phase === 'ready') {
        var b = document.getElementById('lookonBootBanner');
        if (b) b.remove();
        return;
      }
      if (!chrome || !chrome.runtime || !chrome.runtime.id) return;
      var err = lastErr || window.__lookonLastErr || '';
      if (phase === 'bound' || phase === 'imports_ok') {
        paintBanner(
          '过目启动中断',
          (err ? '错误：' + err + '。' : '模块已加载，但初始化未跑完（' + (phase || '?') + '）。') +
            '请关闭侧栏，到 chrome://extensions 重新加载「过目」后再开。'
        );
        return;
      }
      paintBanner(
        '过目未能完成启动',
        (err ? '错误：' + err + '。' : '侧栏脚本未加载。') +
          '请关闭侧栏，到 chrome://extensions 重新加载「过目」后再开。'
      );
    } catch (_) {
      /* ignore */
    }
  }, 4500);
})();
