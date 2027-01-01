/**
 * Forum virtual directory — expand panel + tag filter UI.
 * Expects LookonForumVdirCore + LookonForumVdirRail helpers.
 */
(function (root) {
  'use strict';

  const Core = () => root.LookonForumVdirCore;
  const Rail = () => root.LookonForumVdirRail;

  const PANEL_STYLE = `
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
.panel-root {
  position: fixed;
  inset: 0;
  z-index: 2147483010;
  display: none;
  pointer-events: none;
}
.panel-root.is-open { display: block; pointer-events: auto; }
.scrim {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.32);
  cursor: pointer;
}
.panel {
  position: absolute;
  top: var(--vdir-top-pad, 56px);
  right: 0;
  bottom: 0;
  width: min(380px, 92vw);
  background: #fff;
  box-shadow: -8px 0 28px rgba(0,0,0,0.16);
  display: flex;
  flex-direction: column;
  color: #111;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  pointer-events: auto;
}
.panel-hd {
  flex: 0 0 auto;
  padding: 10px 14px 8px;
  border-bottom: 1px solid #eee;
}
.hd-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.hd-title {
  font-size: 14px;
  font-weight: 700;
  color: rgb(var(--vdir-accent, 125 111 168));
}
.btn-close {
  appearance: none;
  border: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #f3f4f6;
  color: #374151;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  flex: 0 0 auto;
}
.btn-close:hover { background: #e5e7eb; color: #111; }
.panel-hd .legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.legend-btn {
  appearance: none;
  border: 1px solid transparent;
  background: #f3f4f6;
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
  color: #374151;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.legend-btn .tag-ico { display: inline-flex; }
.legend-btn .tag-ico svg { width: 12px; height: 12px; display: block; }
.legend-btn.is-digest { background: #fef9c3; color: #a16207; }
.legend-btn.is-popular { background: #fee2e2; color: #b91c1c; }
.legend-btn.is-neu { background: #ecfdf5; color: #15803d; }
.legend-btn.is-grave { background: #f3f4f6; color: #6b7280; }
.legend-btn.is-on {
  outline: 2px solid rgb(var(--vdir-accent, 125 111 168));
  outline-offset: 1px;
}
.legend-btn.is-mute { opacity: 0.4; }
.depth-line {
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(90deg,
    rgba(var(--vdir-accent, 125 111 168), 0.14),
    rgba(var(--vdir-accent, 125 111 168), 0.35),
    rgba(var(--vdir-accent, 125 111 168), 0.55),
    rgba(var(--vdir-accent, 125 111 168), 0.78),
    rgba(var(--vdir-accent, 125 111 168), 1));
  margin: 4px 0 8px;
}
.filter-bar {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: #4b5563;
  padding: 4px 0 0;
}
.filter-bar.is-on { display: flex; }
.filter-bar button {
  border: none;
  background: transparent;
  color: rgb(var(--vdir-accent, 125 111 168));
  cursor: pointer;
  font-size: 12px;
}
.grave-note {
  display: none;
  font-size: 11px;
  color: #9ca3af;
  margin-top: 4px;
}
.grave-note.is-on { display: block; }
.panel-list {
  flex: 1;
  overflow: auto;
  padding: 4px 0 8px;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px 9px 14px;
  cursor: pointer;
  border-left: 3px solid transparent;
}
.row:hover { background: #E9E2F4; }
.row.is-current {
  border-left-color: rgb(var(--vdir-accent, 125 111 168));
  background: #E9E2F4;
}
.row.is-dim { opacity: 0.28; }
.row .av-wrap {
  position: relative;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
}
.row .av {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: cover;
  background: #eee;
  display: block;
}
.row .av-fallback {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #E9E2F4;
  color: #7D6FA8;
  font-size: 13px;
  font-weight: 700;
}
.row .av-fallback[hidden], .row .av[hidden] { display: none; }
.row .dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid #fff;
  background: rgb(var(--vdir-accent, 125 111 168));
  z-index: 1;
}
.row .main { min-width: 0; flex: 1; }
.row .title {
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.row .sub {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
  align-items: center;
}
.row .tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 999px;
  background: #f3f4f6;
  color: #4b5563;
  line-height: 1.2;
}
.row .tag .tag-ico { display: inline-flex; }
.row .tag .tag-ico svg { width: 11px; height: 11px; display: block; }
.row .tag.is-digest { background: #fef9c3; color: #a16207; }
.row .tag.is-popular { background: #fee2e2; color: #b91c1c; }
.row .tag.is-neu { background: #ecfdf5; color: #15803d; }
.row .tag.is-grave { background: #f3f4f6; color: #6b7280; }
.row .replies {
  font-size: 11px;
  color: #6b7280;
}
.row .btn-bg {
  appearance: none;
  flex: 0 0 auto;
  border: 1px solid #CFC4E3;
  background: #E9E2F4;
  color: #7D6FA8;
  border-radius: 8px;
  padding: 5px 8px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.row .btn-bg:hover { background: #CFC4E3; }
.list-foot {
  padding: 10px 14px 18px;
  text-align: center;
  font-size: 12px;
  color: #6b7280;
}
.list-foot button {
  appearance: none;
  border: 1px solid #CFC4E3;
  background: #E9E2F4;
  color: #7D6FA8;
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.list-foot button:disabled {
  opacity: 0.5;
  cursor: default;
}
.list-foot .muted { color: #9ca3af; }
`;

  /**
   * @param {{
   *   shadow: ShadowRoot,
   *   getThreads: () => any[],
   *   getOpts: () => object,
   *   onFilterChange: (tag: string | null) => void,
   *   onJump: (thread: any, index: number) => void,
   *   onBackground?: (thread: any) => void,
   *   onGatePageDrawer: (gate: boolean) => void,
   *   onLoadMore?: () => Promise<{ ok?: boolean, done?: boolean, error?: string } | void>,
   *   getPageMeta?: () => { page: number, lastPage: number, loadedThrough: number },
   * }} api
   */
  function createPanel(api) {
    const C = Core();
    const R = Rail();
    if (!C || !R) throw new Error('forum-vdir deps missing');

    const style = document.createElement('style');
    style.textContent = PANEL_STYLE;
    api.shadow.appendChild(style);

    const root = document.createElement('div');
    root.className = 'panel-root';
    root.innerHTML = `
      <div class="scrim" data-vdir-scrim title="点击关闭"></div>
      <aside class="panel" role="dialog" aria-label="版块虚拟目录">
        <div class="panel-hd">
          <div class="hd-row">
            <div class="hd-title">版块目录</div>
            <button type="button" class="btn-close" data-vdir-close aria-label="关闭">×</button>
          </div>
          <div class="legend" data-vdir-legend></div>
          <div class="depth-line" title="青色深浅：坟→普通→新→人气→精华"></div>
          <div class="filter-bar" data-vdir-filter-bar>
            <span data-vdir-filter-label></span>
            <button type="button" data-vdir-clear>看全部</button>
          </div>
          <div class="grave-note" data-vdir-grave-note>坟帖判定需发帖时间与最后回复时间；本页部分帖缺少末回时间，坟帖已降级关闭。</div>
        </div>
        <div class="panel-list" data-vdir-list></div>
      </aside>
    `;
    api.shadow.appendChild(root);

    const legend = root.querySelector('[data-vdir-legend]');
    const listEl = root.querySelector('[data-vdir-list]');
    const filterBar = root.querySelector('[data-vdir-filter-bar]');
    const filterLabel = root.querySelector('[data-vdir-filter-label]');
    const graveNote = root.querySelector('[data-vdir-grave-note]');
    const panel = root.querySelector('.panel');

    let filterTag = null;
    let currentTid = null;
    let open = false;
    let loadingMore = false;

    function topPad() {
      let pad = 56;
      try {
        const candidates = [
          '#header',
          '#toptb',
          '.header',
          '#nav',
          '#hd',
          '.hdc',
          '#topbar',
        ];
        for (const sel of candidates) {
          const el = document.querySelector(sel);
          if (!el) continue;
          const st = getComputedStyle(el);
          if (st.position === 'fixed' || st.position === 'sticky') {
            const r = el.getBoundingClientRect();
            if (r.bottom > pad && r.top < 80) pad = Math.ceil(r.bottom) + 8;
          }
        }
      } catch {
        /* ignore */
      }
      panel.style.setProperty('--vdir-top-pad', pad + 'px');
    }

    function paintLegend(counts) {
      const tags = [
        ['digest', counts.digest],
        ['popular', counts.popular],
        ['neu', counts.neu],
        ['grave', counts.grave],
      ];
      legend.replaceChildren();
      for (const [id, n] of tags) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'legend-btn is-' + id;
        btn.setAttribute('data-tag', id);
        btn.innerHTML = `${R.tagIconHtml(id)}<span>${R.tagLabel(id)} ${n}</span>`;
        if (filterTag === id) btn.classList.add('is-on');
        else if (filterTag) btn.classList.add('is-mute');
        btn.addEventListener('click', () => {
          if (filterTag === id) setFilter(null);
          else setFilter(id);
        });
        legend.appendChild(btn);
      }
    }

    function setFilter(tag) {
      filterTag = tag;
      api.onFilterChange(tag);
      paint();
    }

    function pageMeta() {
      return (
        (api.getPageMeta && api.getPageMeta()) || {
          page: 1,
          lastPage: 1,
          loadedThrough: 1,
        }
      );
    }

    async function tryLoadMore() {
      if (!api.onLoadMore || loadingMore) return;
      const meta = pageMeta();
      if (meta.loadedThrough >= meta.lastPage) return;
      loadingMore = true;
      paintFoot();
      try {
        await api.onLoadMore();
      } finally {
        loadingMore = false;
        paintFoot();
      }
    }

    function paintFoot() {
      let foot = listEl.querySelector('.list-foot');
      if (!foot) {
        foot = document.createElement('div');
        foot.className = 'list-foot';
        listEl.appendChild(foot);
      }
      const meta = pageMeta();
      const done = meta.loadedThrough >= meta.lastPage;
      if (done) {
        foot.innerHTML = `<div class="muted">已加载全部 · 第 ${meta.loadedThrough}/${meta.lastPage} 页</div>`;
        return;
      }
      if (loadingMore) {
        foot.innerHTML = `<div class="muted">正在加载第 ${meta.loadedThrough + 1} 页…</div>`;
        return;
      }
      foot.innerHTML = '';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `加载更多 · 下一页 ${meta.loadedThrough + 1}/${meta.lastPage}`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        tryLoadMore();
      });
      foot.appendChild(btn);
    }

    function paint() {
      const o = api.getOpts() || {};
      const threads = api.getThreads() || [];
      const counts = C.countTags(threads, {
        thresholds: o.thresholds,
        graveEnabled: o.graveEnabled,
      });
      paintLegend(counts);
      graveNote.classList.toggle('is-on', o.graveEnabled === false);

      const filtered = C.filterThreads(threads, filterTag, {
        thresholds: o.thresholds,
        graveEnabled: o.graveEnabled,
      });
      if (filterTag) {
        filterBar.classList.add('is-on');
        filterLabel.textContent = `只看${R.tagLabel(filterTag)} · ${filtered.matched}帖 / 共${filtered.total}`;
      } else {
        filterBar.classList.remove('is-on');
      }

      const scrollTop = listEl.scrollTop;
      listEl.replaceChildren();
      const show = filterTag
        ? filtered.items
        : threads.map((t, i) => ({
            thread: t,
            index: i,
            cls: C.classifyThread(t, {
              thresholds: o.thresholds,
              graveEnabled: o.graveEnabled,
            }),
          }));

      for (const item of show) {
        const t = item.thread;
        const cls = item.cls;
        const row = document.createElement('div');
        row.className = 'row';
        if (t.tid === currentTid) row.classList.add('is-current');
        if (t.__vdirDim) row.classList.add('is-dim');
        row.dataset.tid = t.tid;

        const mark = C.markStyle(cls, {
          thresholds: o.thresholds,
          read: o.readSet && o.readSet.has(t.tid),
        });

        row.innerHTML = `
          <div class="av-wrap">
            <img class="av" alt="" width="36" height="36" referrerpolicy="no-referrer" />
            <div class="av-fallback" hidden></div>
            <span class="dot"></span>
          </div>
          <div class="main">
            <div class="title"></div>
            <div class="sub"></div>
          </div>
          <button type="button" class="btn-bg" title="后台打开（中键亦可）">后台</button>
        `;
        const av = row.querySelector('.av');
        const fb = row.querySelector('.av-fallback');
        const letter = String(t.author || '?').trim().slice(0, 1) || '?';
        const showAvFallback = () => {
          av.hidden = true;
          av.removeAttribute('src');
          fb.hidden = false;
          fb.textContent = letter;
        };
        if (t.avatarUrl) {
          av.onload = () => {
            av.hidden = false;
            fb.hidden = true;
          };
          av.onerror = showAvFallback;
          av.src = t.avatarUrl;
        } else {
          showAvFallback();
        }
        row.querySelector('.dot').style.opacity = String(mark.alpha);
        row.querySelector('.title').textContent = t.title || '';
        const sub = row.querySelector('.sub');
        const tagName = (raw) => {
          if (raw == null) return '';
          if (typeof raw === 'string' || typeof raw === 'number') {
            const s = String(raw).trim();
            return !s || s === '[object Object]' ? '' : s;
          }
          if (typeof raw === 'object') {
            const s = String(raw.name || raw.text || raw.title || raw.tag_name || raw.slug || '').trim();
            return !s || s === '[object Object]' ? '' : s;
          }
          return '';
        };
        const catTitle = tagName(t.category || t.node?.title || '');
        if (catTitle) {
          const el = document.createElement('span');
          el.className = 'tag is-category';
          el.textContent = catTitle;
          const color = String(t.categoryColor || t.node?.color || '').trim();
          if (color) {
            el.style.setProperty(
              '--fv-cat-color',
              color.startsWith('#') || color.includes('(') ? color : `#${color.replace(/^#/, '')}`,
            );
          }
          sub.appendChild(el);
        }
        if (t.isSticky) {
          const el = document.createElement('span');
          el.className = 'tag is-sticky';
          el.textContent = '置顶';
          sub.appendChild(el);
        }
        const classifyIds = new Set(['digest', 'popular', 'neu', 'grave']);
        for (const raw of Array.isArray(t.tags) ? t.tags : []) {
          const name = tagName(raw);
          if (!name || classifyIds.has(name) || name === catTitle) continue;
          const el = document.createElement('span');
          el.className = 'tag is-dtag';
          el.textContent = name;
          sub.appendChild(el);
        }
        for (const id of cls.tags) {
          const el = document.createElement('span');
          el.className = 'tag is-' + id;
          el.innerHTML = `${R.tagIconHtml(id)}<span>${R.tagLabel(id)}</span>`;
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            if (filterTag === id) setFilter(null);
            else setFilter(id);
          });
          sub.appendChild(el);
        }
        const rep = document.createElement('span');
        rep.className = 'replies';
        rep.textContent = cls.replies != null ? `回 ${cls.replies}` : '';
        sub.appendChild(rep);

        const bgBtn = row.querySelector('.btn-bg');
        bgBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          api.onBackground && api.onBackground(t);
        });

        row.addEventListener('click', () => {
          api.onJump(t, item.index);
          close();
        });
        row.addEventListener('mousedown', (e) => {
          if (e.button === 1) e.preventDefault();
        });
        row.addEventListener('auxclick', (e) => {
          if (e.button !== 1) return;
          e.preventDefault();
          e.stopPropagation();
          api.onBackground && api.onBackground(t);
        });
        listEl.appendChild(row);
      }

      paintFoot();
      listEl.scrollTop = scrollTop;

      if (currentTid) {
        const cur = listEl.querySelector(`[data-tid="${CSS.escape(currentTid)}"]`);
        if (cur) cur.scrollIntoView({ block: 'nearest' });
      }
    }

    function openPanel() {
      open = true;
      topPad();
      root.classList.add('is-open');
      api.onGatePageDrawer(true);
      paint();
    }

    function close() {
      if (!open) return;
      open = false;
      root.classList.remove('is-open');
      api.onGatePageDrawer(false);
    }

    root.querySelector('[data-vdir-scrim]').addEventListener('click', close);
    root.querySelector('[data-vdir-close]').addEventListener('click', close);
    root.querySelector('[data-vdir-clear]').addEventListener('click', () => setFilter(null));

    listEl.addEventListener('scroll', () => {
      if (!open || loadingMore) return;
      const nearBottom = listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 80;
      if (nearBottom) tryLoadMore();
    });

    let sx = 0;
    let tracking = false;
    panel.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      sx = e.clientX;
      tracking = true;
    });
    panel.addEventListener('pointerup', (e) => {
      if (!tracking) return;
      tracking = false;
      if (e.clientX - sx > 72) close();
    });

    function onKey(e) {
      if (!open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }
    window.addEventListener('keydown', onKey, true);

    return {
      open: openPanel,
      close,
      paint,
      isOpen: () => open,
      getFilter: () => filterTag,
      setCurrentTid(tid) {
        currentTid = tid || null;
        if (open) paint();
      },
      destroy() {
        window.removeEventListener('keydown', onKey, true);
        root.remove();
        style.remove();
      },
    };
  }

  root.LookonForumVdirPanel = { createPanel, PANEL_STYLE };
})(typeof globalThis !== 'undefined' ? globalThis : this);
