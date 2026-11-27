import './saved-core.js';
import './saved-i18n.js';
import { loadUiLang, getUiLang } from './i18n.js';

const panel = document.getElementById('sheetSaved');
const entry = document.getElementById('btnSaved');
let records = [];
let folders = [];
let query = '';
let platform = '';
let since = '';
let focusId = null;
let openFolderId = null;
let exportRecord = null;
let renderVersion = 0;

const tr = (key) => {
  const raw = String(getUiLang() || 'en');
  const base = raw.split(/[-_]/)[0];
  const pack = LookonSavedStrings[raw] || LookonSavedStrings[base] || LookonSavedStrings.en;
  return (pack && pack[key]) || key;
};

const SVG = {
  all: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  kimi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/></svg>',
  chatgpt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 3 5 7v5c0 4 3 7 7 9 4-2 7-5 7-9V7l-7-4Z"/></svg>',
  gemini: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 3v6M12 15v6M3 12h6M15 12h6M6.5 6.5l4 4M13.5 13.5l4 4M17.5 6.5l-4 4M10.5 13.5l-4 4"/></svg>',
  deepseek: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 16c4-8 12-8 16 0"/><path d="M7 12c3-5 7-5 10 0"/><circle cx="12" cy="18" r="1.5"/></svg>',
  doubao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><ellipse cx="12" cy="13" rx="7" ry="8"/><path d="M9 7c1-2 5-2 6 0"/></svg>',
  yuanbao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M8 12h8M10 9h4M10 15h4"/></svg>',
  selection: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5h6v6H5zM13 13h6v6h-6z"/><path d="M9 15H7a2 2 0 0 1-2-2V7"/></svg>',
  folder:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M15 6 9 12l6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
};

const PLATFORM_META = {
  kimi: { label: 'Kimi', icon: SVG.kimi },
  chatgpt: { label: 'ChatGPT', icon: SVG.chatgpt },
  gemini: { label: 'Gemini', icon: SVG.gemini },
  deepseek: { label: 'DeepSeek', icon: SVG.deepseek },
  doubao: { label: '豆包', icon: SVG.doubao },
  yuanbao: { label: '元宝', icon: SVG.yuanbao },
  selection: { labelKey: 'selection', icon: SVG.selection },
};

async function request(type, payload = {}) {
  const out = await chrome.runtime.sendMessage({ type: `saved:${type}`, ...payload });
  if (!out?.ok) throw Error(out?.error || 'failed');
  return out;
}

function status(text) {
  const s = document.getElementById('savedStatus');
  if (s) s.textContent = text || '';
}

function close() {
  if (!panel) return;
  closeExportPop();
  panel.hidden = true;
  entry?.focus();
}

function platformLabel(id) {
  const meta = PLATFORM_META[id];
  if (!meta) return id;
  return meta.labelKey ? tr(meta.labelKey) : meta.label;
}

function paintLabels() {
  setText('savedTitle', openFolderId ? folderById(openFolderId)?.title || tr('saved') : tr('saved'));
  const closeBtn = document.getElementById('btnSavedClose');
  if (closeBtn) closeBtn.setAttribute('aria-label', tr('close'));
  const back = document.getElementById('btnSavedBack');
  if (back) {
    back.hidden = !openFolderId;
    back.setAttribute('aria-label', tr('folderBack'));
  }
  const search = document.getElementById('savedSearch');
  if (search) search.placeholder = tr('search');
  const cal = document.getElementById('btnSavedSince');
  if (cal) {
    cal.title = cal.getAttribute('aria-label') || tr('since');
    cal.setAttribute('aria-label', tr('since'));
  }
  const tabs = document.getElementById('savedTabs');
  if (tabs) tabs.setAttribute('aria-label', tr('saved'));
  if (entry) entry.title = entry.ariaLabel = tr('saved');
  setText('savedExportTitle', tr('exportOne'));
  setText('savedExportFmtLabel', tr('exportFormat'));
  setText('savedExportNameLabel', tr('exportName'));
  setText('btnSavedExportCancel', tr('close'));
  setText('btnSavedExportSave', tr('exportSave'));
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function formatStorageBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

async function paintStorageUsage() {
  const card = document.querySelector('#sheetSaved .saved-storage');
  const meta = document.getElementById('savedStorageMeta');
  const fill = document.getElementById('savedStorageFill');
  const track = document.querySelector('#sheetSaved .saved-storage-track');
  if (!card || !meta || !fill || !track) return;
  try {
    const bytes = await chrome.storage.local.getBytesInUse(null);
    const estimate = await navigator.storage?.estimate?.();
    const quota = Number(estimate?.quota) > bytes ? Number(estimate.quota) : 0;
    const percent = quota ? Math.min(100, Math.round((bytes / quota) * 100)) : 0;
    fill.style.width = quota ? `${Math.max(percent, bytes ? 1 : 0)}%` : '0%';
    track.setAttribute('aria-valuenow', String(percent));
    track.setAttribute('aria-valuetext', quota ? `${formatStorageBytes(bytes)} / ${formatStorageBytes(quota)}` : `${formatStorageBytes(bytes)}，无固定上限`);
    meta.textContent = quota
      ? `${formatStorageBytes(bytes)} / ${formatStorageBytes(quota)} · ${records.length} 条收藏`
      : `${formatStorageBytes(bytes)} · 无固定上限 · ${records.length} 条收藏`;
    card.classList.toggle('is-warn', quota > 0 && percent >= 70 && percent < 90);
    card.classList.toggle('is-full', quota > 0 && percent >= 90);
  } catch {
    meta.textContent = `空间统计暂不可用 · ${records.length} 条收藏`;
  }
}

function fillTpl(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])));
}

function clipText(raw, max) {
  const text = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

/** Prefer AI turn time when adapters stored one; else savedAt. */
function recordWhen(record) {
  const t = Number(record?.answeredAt || record?.dims?.answeredAt || record?.dims?.at || record?.savedAt);
  if (!Number.isFinite(t) || t <= 0) return '';
  return new Date(t).toLocaleString();
}

function leaveFolder() {
  openFolderId = null;
  focusId = null;
  paintLabels();
  paintResults();
}

/** Doubao-like: thumb only while user scrolls (matches theme .scroll-auto). */
function bindAutoScrollbar(el) {
  if (!el || el.dataset.scrollAutoBound) return;
  el.dataset.scrollAutoBound = '1';
  let hideTimer = 0;
  const bump = () => {
    el.classList.add('is-scrolling');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => el.classList.remove('is-scrolling'), 900);
  };
  el.addEventListener('wheel', bump, { passive: true });
  el.addEventListener('touchmove', bump, { passive: true });
  el.addEventListener('pointerdown', (e) => {
    const rect = el.getBoundingClientRect();
    if (rect.right - e.clientX < 14) bump();
  });
}

function cardHeadline(record) {
  const title = String(record.title || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (title) return clipText(title, 64);
  return clipText(record.question || tr('unknownQuestion'), 64);
}

function folderById(id) {
  return folders.find((f) => f.id === id) || null;
}

function presentPlatforms() {
  const order = [...LookonSavedCore.AGENT_PLATFORMS, 'selection'];
  const seen = new Set(records.map((r) => LookonSavedCore.resolvePlatform(r)));
  return order.filter((id) => seen.has(id));
}

function paintTabs() {
  const host = document.getElementById('savedTabs');
  if (!host) return;
  const ids = presentPlatforms();
  if (platform && !ids.includes(platform)) platform = '';
  host.replaceChildren();
  const addTab = (id, label, html) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'saved-tab' + (platform === id ? ' is-on' : '');
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(platform === id));
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.dataset.platform = id;
    btn.innerHTML = html;
    btn.onclick = () => {
      platform = id;
      focusId = null;
      paintTabs();
      paintResults();
    };
    host.append(btn);
  };
  addTab('', tr('all'), SVG.all);
  for (const id of ids) {
    const meta = PLATFORM_META[id] || { icon: SVG.selection };
    addTab(id, platformLabel(id), meta.icon);
  }
}

function filteredRecords() {
  let rows = LookonSavedCore.search(records, {
    query,
    platform,
    since: since ? new Date(`${since}T00:00:00`).getTime() : 0,
  });
  if (openFolderId) rows = rows.filter((r) => r.folderId === openFolderId);
  else rows = rows.filter((r) => !r.folderId);
  return rows;
}

function filteredFolders() {
  if (openFolderId) return [];
  const q = LookonSavedCore.normalize(query);
  return folders
    .filter((f) => {
      if (platform) {
        const has = records.some(
          (r) => r.folderId === f.id && LookonSavedCore.resolvePlatform(r) === platform,
        );
        if (!has) return false;
      }
      if (since) {
        const t = new Date(`${since}T00:00:00`).getTime();
        if (f.createdAt < t) return false;
      }
      if (q && !LookonSavedCore.normalize(f.title).includes(q)) return false;
      return true;
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

function folderCount(id) {
  return records.filter((r) => r.folderId === id).length;
}

async function jumpBack(record, btn) {
  if (btn) {
    btn.disabled = true;
    btn.textContent = tr('jumping');
  }
  status(tr('jumping'));
  try {
    const result = await request('return', { id: record.id });
    status(tr(result.status || 'failed'));
  } catch (err) {
    status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = tr('back');
    }
  }
}

function slugName(record) {
  const base = String(record.title || record.question || LookonSavedCore.resolvePlatform(record) || 'saved')
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48);
  const day = new Date(record.savedAt || Date.now()).toISOString().slice(0, 10);
  return `lookon-${base || 'saved'}-${day}`;
}

function closeExportPop() {
  exportRecord = null;
  const pop = document.getElementById('savedExportPop');
  if (pop) pop.hidden = true;
}

function openExportPop(record) {
  exportRecord = record;
  const pop = document.getElementById('savedExportPop');
  const name = document.getElementById('savedExportName');
  const json = pop?.querySelector('input[value="json"]');
  if (json) json.checked = true;
  if (name) name.value = slugName(record);
  paintLabels();
  if (pop) pop.hidden = false;
  name?.focus();
}

async function writeExportBlob(filename, blob) {
  if (typeof window.showSaveFilePicker === 'function') {
    const handle = await window.showSaveFilePicker({
      suggestedName: filename,
      types: [
        blob.type.includes('markdown')
          ? { description: 'Markdown', accept: { 'text/markdown': ['.md'] } }
          : { description: 'JSON', accept: { 'application/json': ['.json'] } },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function runExportSave() {
  if (!exportRecord) return;
  const fmt = panel.querySelector('input[name="savedExportFmt"]:checked')?.value || 'json';
  let name = String(document.getElementById('savedExportName')?.value || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '');
  if (!name) name = slugName(exportRecord);
  try {
    if (fmt === 'md') {
      if (!name.endsWith('.md')) name += '.md';
      await writeExportBlob(
        name,
        new Blob([LookonSavedCore.formatExportMarkdown([exportRecord])], {
          type: 'text/markdown;charset=utf-8',
        }),
      );
    } else {
      if (!name.endsWith('.json')) name += '.json';
      const data = LookonSavedCore.buildExportBundle([exportRecord], []);
      await writeExportBlob(name, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    }
    status(tr('success'));
    closeExportPop();
  } catch (e) {
    if (e?.name === 'AbortError') return;
    status(tr(e.message in LookonSavedStrings.en ? e.message : 'failed'));
  }
}

function paintMoveMenu(host, record) {
  const existing = host.querySelector('.saved-move-menu');
  if (existing) {
    existing.remove();
    return;
  }
  const menu = document.createElement('div');
  menu.className = 'saved-move-menu';
  const add = (label, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await fn();
        menu.remove();
        await refresh();
      } catch (err) {
        status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
      }
    };
    menu.append(b);
  };
  add(tr('moveToRoot'), () => request('moveRecords', { ids: [record.id], folderId: null, copy: false }));
  for (const folder of folders) {
    if (folder.id === record.folderId) continue;
    add(fillTpl(tr('moveToFolder'), { title: folder.title }), () =>
      request('moveRecords', { ids: [record.id], folderId: folder.id, copy: false }),
    );
    add(fillTpl(tr('copyToFolder'), { title: folder.title }), () =>
      request('moveRecords', { ids: [record.id], folderId: folder.id, copy: true }),
    );
  }
  if (!folders.length) {
    const note = document.createElement('p');
    note.className = 'sheet-note';
    note.textContent = tr('noFolders');
    menu.append(note);
  }
  host.append(menu);
}

function paintFolderChrome(list, folder) {
  const row = document.createElement('div');
  row.className = 'saved-folder is-open';
  row.dataset.folderId = folder.id;
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'icon-btn saved-folder-back';
  back.setAttribute('aria-label', tr('folderBack'));
  back.innerHTML = SVG.back;
  back.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    leaveFolder();
  };
  const icon = document.createElement('div');
  icon.className = 'saved-folder-icon';
  icon.innerHTML = SVG.folder;
  const meta = document.createElement('div');
  meta.className = 'saved-folder-meta';
  const title = document.createElement('div');
  title.className = 'saved-folder-title';
  title.textContent = folder.title;
  const count = document.createElement('div');
  count.className = 'saved-folder-count';
  count.textContent = fillTpl(tr('folderCount'), { n: folderCount(folder.id) });
  meta.append(title, count);
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'icon-btn saved-folder-close';
  closeBtn.setAttribute('aria-label', tr('close'));
  closeBtn.innerHTML = SVG.close;
  closeBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  row.append(back, icon, meta, closeBtn);
  list.append(row);
}

function paintFolderRow(list, folder) {
  const row = document.createElement('div');
  row.className = 'saved-folder';
  row.dataset.folderId = folder.id;
  row.setAttribute('role', 'button');
  row.tabIndex = 0;
  const icon = document.createElement('div');
  icon.className = 'saved-folder-icon';
  icon.innerHTML = SVG.folder;
  const meta = document.createElement('div');
  meta.className = 'saved-folder-meta';
  const title = document.createElement('div');
  title.className = 'saved-folder-title';
  title.textContent = folder.title;
  const count = document.createElement('div');
  count.className = 'saved-folder-count';
  count.textContent = fillTpl(tr('folderCount'), { n: folderCount(folder.id) });
  meta.append(title, count);
  row.append(icon, meta);
  const open = () => {
    openFolderId = folder.id;
    focusId = null;
    paintLabels();
    paintResults();
  };
  row.onclick = open;
  row.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      open();
    }
  };
  row.addEventListener('dragover', (e) => {
    e.preventDefault();
    row.classList.add('is-drop');
  });
  row.addEventListener('dragleave', () => row.classList.remove('is-drop'));
  row.addEventListener('drop', async (e) => {
    e.preventDefault();
    row.classList.remove('is-drop');
    const id = e.dataTransfer.getData('text/lookon-saved-id') || e.dataTransfer.getData('text/plain');
    if (!id) return;
    try {
      await request('moveRecords', { ids: [id], folderId: folder.id, copy: false });
      await refresh();
      status(tr('moved'));
    } catch (err) {
      status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
    }
  });
  list.append(row);
}

function paintRecordCard(list, record) {
  const card = document.createElement('article');
  card.className = 'saved-item';
  card.dataset.recordId = record.id;
  card.draggable = true;
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/lookon-saved-id', record.id);
    e.dataTransfer.setData('text/plain', record.id);
    e.dataTransfer.effectAllowed = 'move';
  });

  const strength = LookonSavedCore.locateStrength(record);
  const plat = LookonSavedCore.resolvePlatform(record);
  const quote = String(record.answer || record.locator?.quote || '')
    .replace(/\s+/g, ' ')
    .trim();
  const question = String(record.question || '')
    .replace(/\s+/g, ' ')
    .trim();

  const face = document.createElement('div');
  face.className = 'saved-card-face';
  const title = document.createElement('div');
  title.className = 'saved-card-title';
  title.textContent = cardHeadline(record);
  const when = document.createElement('div');
  when.className = 'saved-card-when';
  when.textContent = recordWhen(record);
  const chips = document.createElement('div');
  chips.className = 'saved-chips';
  const chip = (text, cls) => {
    const el = document.createElement('span');
    el.className = 'saved-chip' + (cls ? ` ${cls}` : '');
    el.textContent = text;
    chips.append(el);
  };
  if (!platform) chip(platformLabel(plat));
  if (record.dims?.turn != null) chip(fillTpl(tr('turn'), { n: record.dims.turn }));
  if (strength === 'weak' || !record.messageId) chip(tr('locateWeak'), 'is-weak');
  if (record.dims?.hasCode) chip(tr('hasCode'));
  if (record.dims?.hasTable) chip(tr('hasTable'));

  const preview = document.createElement('p');
  preview.className = 'saved-sum-quote';
  preview.textContent = clipText(quote || question, 120);

  const bar = document.createElement('div');
  bar.className = 'saved-card-bar';
  const mkBtn = (cls, text, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ghost ' + cls;
    b.textContent = text;
    b.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(b);
    };
    return b;
  };
  bar.append(
    mkBtn('saved-jump', tr('back'), (btn) => jumpBack(record, btn)),
    mkBtn('saved-copy', tr('copy'), async () => {
      const body = [question, quote].filter(Boolean).join('\n\n');
      try {
        if (!body) throw Error('empty');
        await navigator.clipboard.writeText(body);
        status(tr('copied'));
      } catch {
        status(tr('copyFailed'));
      }
    }),
    mkBtn('saved-export', tr('exportOne'), () => openExportPop(record)),
    mkBtn('saved-move', tr('moveFolder'), () => paintMoveMenu(card, record)),
    mkBtn('saved-remove', tr('remove'), async (btn) => {
      if (!confirm(tr('confirm'))) return;
      btn.disabled = true;
      try {
        await request('delete', { id: record.id });
        records = records.filter((r) => r.id !== record.id);
        paintTabs();
        paintResults();
      } catch (err) {
        status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
      } finally {
        btn.disabled = false;
      }
    }),
  );
  const toggle = mkBtn('saved-toggle', tr('expandDetail'), () => {
    body.hidden = !body.hidden;
    toggle.setAttribute('aria-expanded', String(!body.hidden));
    if (!body.hidden) focusId = record.id;
  });
  bar.append(toggle);
  face.append(title, when, chips, preview, bar);

  const body = document.createElement('div');
  body.className = 'saved-card-body';
  body.hidden = focusId !== record.id;
  toggle.setAttribute('aria-expanded', String(!body.hidden));
  if (question) {
    const q = document.createElement('p');
    q.className = 'saved-card-question';
    q.textContent = `${tr('question')} · ${question}`;
    body.append(q);
  }
  if (record.url) {
    const source = document.createElement('a');
    source.className = 'saved-source';
    source.href = record.url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    source.textContent = clipText(record.url.replace(/^https?:\/\//, ''), 72);
    body.append(source);
  }
  if (quote) {
    const answer = document.createElement('pre');
    answer.className = 'saved-answer';
    answer.textContent = quote;
    body.append(answer);
  }
  card.append(face, body);
  list.append(card);
}

function paintResults() {
  const list = document.getElementById('savedResults');
  if (!list) return;
  list.replaceChildren();
  const openFolder = openFolderId ? folderById(openFolderId) : null;
  if (openFolder) paintFolderChrome(list, openFolder);
  const folderRows = filteredFolders();
  const matches = filteredRecords();
  if (!folderRows.length && !matches.length) {
    const note = document.createElement('p');
    note.className = 'sheet-note';
    note.textContent = openFolderId ? tr('emptyFolder') : tr('empty');
    list.append(note);
    return;
  }
  for (const folder of folderRows) paintFolderRow(list, folder);
  for (const record of matches) paintRecordCard(list, record);
}

async function refresh() {
  const version = ++renderVersion;
  const out = await request('list');
  if (version !== renderVersion) return;
  records = out.records || [];
  folders = out.folders || [];
  if (openFolderId && !folderById(openFolderId)) openFolderId = null;
  paintLabels();
  paintTabs();
  paintResults();
  await paintStorageUsage();
}

async function open(id) {
  if (!panel) return;
  focusId = id || null;
  // Fresh open shows root so newly bookmarked agent items aren't hidden in a stale folder.
  if (!id) openFolderId = null;
  panel.hidden = false;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  paintLabels();
  try {
    await refresh();
    if (id) {
      const row = records.find((r) => r.id === id);
      if (row?.folderId && row.folderId !== openFolderId) {
        openFolderId = row.folderId;
        paintLabels();
        paintResults();
      }
    }
  } catch (e) {
    status(tr(e.message in LookonSavedStrings.en ? e.message : 'failed'));
  }
  document.getElementById('savedSearch')?.focus();
}

async function importDroppedFile(file) {
  if (!file) return;
  status(tr('loading'));
  try {
    const text = await file.text();
    const parsed = LookonSavedCore.parseImportBundle(text);
    const rows = parsed.records || parsed;
    const folderList = parsed.folders || [];
    const bundle = LookonSavedCore.buildExportBundle(rows, folderList);
    const out = await request('import', { bundle });
    await refresh();
    status(fillTpl(tr('imported'), { added: out.added ?? 0, skipped: out.skipped ?? 0 }));
  } catch (err) {
    status(tr(err.message in LookonSavedStrings.en ? err.message : 'failed'));
  }
}

function bind() {
  if (!panel) return;
  document.getElementById('btnSavedClose')?.addEventListener('click', close);
  document.getElementById('btnSavedBack')?.addEventListener('click', leaveFolder);
  bindAutoScrollbar(document.getElementById('savedResults'));
  document.getElementById('btnSavedSince')?.addEventListener('click', () => {
    const date = document.getElementById('savedSince');
    if (!date) return;
    try {
      date.showPicker?.();
    } catch {
      date.click();
    }
  });
  document.getElementById('savedSince')?.addEventListener('change', (e) => {
    since = e.target.value;
    const cal = document.getElementById('btnSavedSince');
    cal?.classList.toggle('is-on', !!since);
    paintResults();
  });
  document.getElementById('savedSearch')?.addEventListener('input', (e) => {
    query = e.target.value;
    focusId = null;
    paintResults();
  });
  document.getElementById('btnSavedStorageManage')?.addEventListener('click', () => {
    const list = document.getElementById('savedResults');
    list?.scrollTo({ top: 0, behavior: 'smooth' });
    status('可先导出收藏，再逐条删除不需要的记录；清理本地记录不会删除过目网页版数据。');
    document.getElementById('savedSearch')?.focus();
  });
  document.getElementById('btnSavedExportCancel')?.addEventListener('click', closeExportPop);
  document.getElementById('btnSavedExportSave')?.addEventListener('click', () => runExportSave());
  document.getElementById('savedExportPop')?.addEventListener('click', (e) => {
    if (e.target.id === 'savedExportPop') closeExportPop();
  });

  // Import recovery: drop JSON onto the panel body.
  const body = panel.querySelector('.saved-body');
  body?.addEventListener('dragover', (e) => {
    if ([...e.dataTransfer.items].some((i) => i.kind === 'file')) e.preventDefault();
  });
  body?.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (!file || !/\.json$/i.test(file.name)) return;
    e.preventDefault();
    importDroppedFile(file);
  });
}

bind();
if (entry) entry.onclick = () => open();
panel?.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.stopPropagation();
  if (!document.getElementById('savedExportPop')?.hidden) {
    closeExportPop();
    return;
  }
  close();
});
globalThis.LookonSavedPanel = { open, close, refresh };

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local') return;
  if (changes.lookon_ui_lang) {
    await loadUiLang();
    paintLabels();
    if (panel && !panel.hidden) {
      paintTabs();
      paintResults();
    }
  }
  if (changes.lookon_saved_view?.newValue) {
    query = '';
    platform = '';
    since = '';
    openFolderId = null;
    await open(changes.lookon_saved_view.newValue.id);
  } else if (changes.lookon_saved_changed && panel && !panel.hidden) {
    try {
      await refresh();
    } catch {
      status(tr('failed'));
    }
  }
});

await loadUiLang();
paintLabels();
const pending = await chrome.storage.local.get('lookon_saved_view');
if (pending.lookon_saved_view && Date.now() - pending.lookon_saved_view.at < 15000) {
  open(pending.lookon_saved_view.id);
}
