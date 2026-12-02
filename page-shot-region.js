/** Region picker for Lookon screenshot. Injected on demand. */
(function () {
  try {
    if (
      /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$|^(www\.)?(chatgpt\.com|chat\.openai\.com)$|^gemini\.google\.com$/.test(
        location.hostname,
      )
    )
      return;
  } catch (_) {
    /* ignore */
  }
  var HOST_ID = 'lookon-shot-region-host';
  if (document.getElementById(HOST_ID)) return;

  var root = document.createElement('div');
  root.id = HOST_ID;
  root.style.cssText =
    'all:initial;position:fixed;inset:0;z-index:2147483646;cursor:crosshair;';
  var shadow = root.attachShadow({ mode: 'open' });
  shadow.innerHTML =
    '<style>' +
    '.mask{position:absolute;inset:0;background:rgba(15,23,42,.45)}' +
    '.hint{position:absolute;top:16px;left:50%;transform:translateX(-50%);' +
    'padding:8px 12px;border-radius:999px;background:#111827;color:#fff;' +
    'font:12px/1.3 system-ui,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3);white-space:nowrap}' +
    '.box{position:absolute;border:2px solid #4ade80;background:rgba(74,222,128,.12);' +
    'box-shadow:0 0 0 9999px rgba(15,23,42,.45);pointer-events:none}' +
    '.acts{position:absolute;display:none;gap:6px;z-index:2;flex-wrap:wrap}' +
    '.acts.is-on{display:flex}' +
    '.acts button{appearance:none;border:0;border-radius:8px;padding:7px 12px;cursor:pointer;' +
    'font:12px/1 system-ui,sans-serif;font-weight:650;white-space:nowrap}' +
    '.ok{background:#16a34a;color:#fff}' +
    '.stash{background:#2563eb;color:#fff}' +
    '.cancel{background:#fff;color:#111}' +
    '</style>' +
    '<div class="mask"></div>' +
    '<div class="hint">拖拽框选区域 · Esc 取消</div>' +
    '<div class="box" hidden></div>' +
    '<div class="acts">' +
    '<button type="button" class="ok">截图发送</button>' +
    '<button type="button" class="stash">截图暂存</button>' +
    '<button type="button" class="cancel">取消</button></div>';

  document.documentElement.appendChild(root);

  var box = shadow.querySelector('.box');
  var acts = shadow.querySelector('.acts');
  var btnOk = shadow.querySelector('.ok');
  var btnStash = shadow.querySelector('.stash');
  var btnCancel = shadow.querySelector('.cancel');
  var start = null;
  var rect = null;

  function cleanup() {
    try {
      root.remove();
    } catch (_) {
      /* ignore */
    }
  }

  function paintRect(r) {
    rect = r;
    if (!r || r.w < 2 || r.h < 2) {
      box.hidden = true;
      acts.classList.remove('is-on');
      return;
    }
    box.hidden = false;
    box.style.left = r.x + 'px';
    box.style.top = r.y + 'px';
    box.style.width = r.w + 'px';
    box.style.height = r.h + 'px';
    acts.classList.add('is-on');
    var ax = Math.min(window.innerWidth - 280, Math.max(8, r.x));
    var ay = r.y + r.h + 8;
    if (ay + 36 > window.innerHeight) ay = Math.max(8, r.y - 40);
    acts.style.left = ax + 'px';
    acts.style.top = ay + 'px';
  }

  function norm(a, b) {
    var x1 = Math.min(a.x, b.x);
    var y1 = Math.min(a.y, b.y);
    var x2 = Math.max(a.x, b.x);
    var y2 = Math.max(a.y, b.y);
    x1 = Math.max(0, x1);
    y1 = Math.max(0, y1);
    x2 = Math.min(window.innerWidth, x2);
    y2 = Math.min(window.innerHeight, y2);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  /** @param {'send'|'stash'|false} mode */
  function finish(mode) {
    document.removeEventListener('keydown', onKey, true);
    if (!mode || !rect || rect.w < 8 || rect.h < 8) {
      cleanup();
      try {
        chrome.runtime.sendMessage({ type: 'region_capture_result', payload: { cancel: true } });
      } catch (_) {
        /* ignore */
      }
      return;
    }
    var payload = {
      cancel: false,
      mode: mode === 'stash' ? 'stash' : 'send',
      x: rect.x,
      y: rect.y,
      w: rect.w,
      h: rect.h,
      dpr: window.devicePixelRatio || 1,
      viewW: window.innerWidth,
      viewH: window.innerHeight,
    };
    cleanup();
    try {
      chrome.runtime.sendMessage({ type: 'region_capture_result', payload: payload });
    } catch (_) {
      /* ignore */
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  }

  shadow.querySelector('.mask').addEventListener('pointerdown', function (e) {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    start = { x: e.clientX, y: e.clientY };
    paintRect(null);
    try {
      root.setPointerCapture(e.pointerId);
    } catch (_) {
      /* ignore */
    }
  });

  root.addEventListener('pointermove', function (e) {
    if (!start) return;
    paintRect(norm(start, { x: e.clientX, y: e.clientY }));
  });

  root.addEventListener('pointerup', function () {
    if (!start) return;
    start = null;
  });

  btnOk.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    finish('send');
  });
  btnStash.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    finish('stash');
  });
  btnCancel.addEventListener('click', function (e) {
    e.preventDefault();
    e.stopPropagation();
    finish(false);
  });
  document.addEventListener('keydown', onKey, true);
})();
