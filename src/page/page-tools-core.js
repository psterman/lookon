/** Pure helpers for page tip / FAB / screenshot-ask (no chrome.*). */

export const PAGE_TIP_PREF_KEY = 'lookon_page_tip';
export const PAGE_FAB_PREF_KEY = 'lookon_page_fab';
/** Pages where the FAB was permanently hidden from the hover menu. */
export const PAGE_FAB_DENY_KEY = 'lookon_page_fab_deny';
/** Ordered FAB hover-menu commands (visible + hidden pools). */
export const FAB_SHORTCUTS_KEY = 'lookon_fab_shortcuts';
/** tip = new-page quick card; auto = follow-interpret (mutually exclusive on tab change). */
export const NEW_PAGE_ACTION_KEY = 'lookon_newpage_action';
export const PAGE_TIP_COOLDOWN_MS = 8 * 60_000;

/** Built-in FAB shortcut ids (agent-only: timeline). */
export const FAB_BUILTIN_IDS = [
  'ask',
  'summarize',
  'translate',
  'shot',
  'open',
  'timeline',
  'prompts',
  'import_tpl',
];

/** Default: page actions on; open / prompts / import off until configured. */
export const FAB_DEFAULT_LAYOUT = [
  { id: 'ask', visible: true },
  { id: 'summarize', visible: true },
  { id: 'translate', visible: true },
  { id: 'shot', visible: true },
  { id: 'open', visible: false },
  { id: 'timeline', visible: true },
  { id: 'prompts', visible: false },
  { id: 'import_tpl', visible: false },
];

/** Imported prompt-template shortcuts use `tpl:<templateId>`. */
export function isFabTplId(id) {
  return /^tpl:[^\s:]+$/.test(String(id || ''));
}

/** @param {string} id */
export function fabTplTemplateId(id) {
  const s = String(id || '');
  return isFabTplId(s) ? s.slice(4) : '';
}

/**
 * @param {unknown} raw
 * @returns {{ id: string, visible: boolean, label?: string }[]}
 */
export function normalizeFabShortcuts(raw) {
  const builtins = new Set(FAB_BUILTIN_IDS);
  const list = Array.isArray(raw) ? raw : null;
  if (!list) {
    return FAB_DEFAULT_LAYOUT.map((d) => ({ id: d.id, visible: d.visible }));
  }
  const out = [];
  const seen = new Set();
  let tplCount = 0;
  for (const item of list) {
    const id = String((item && item.id) || '').trim();
    if (!id || seen.has(id)) continue;
    const tpl = isFabTplId(id);
    if (!builtins.has(id) && !tpl) continue;
    // ponytail: cap imported templates so the hover menu stays usable.
    if (tpl) {
      if (tplCount >= 16) continue;
      tplCount += 1;
    }
    seen.add(id);
    const row = { id, visible: !(item && item.visible === false) };
    if (tpl) {
      const label = String((item && item.label) || '').trim().slice(0, 24);
      if (label) row.label = label;
    }
    out.push(row);
  }
  // Settings pools need every builtin; missing ones stay hidden.
  for (const id of FAB_BUILTIN_IDS) {
    if (seen.has(id)) continue;
    out.push({ id, visible: false });
  }
  return out;
}

/**
 * Visible command ids for the hover menu.
 * @param {unknown} raw
 * @param {{ agent?: boolean }} [opts] agent pages keep timeline; normal pages skip it
 * @returns {string[]}
 */
export function visibleFabShortcutIds(raw, opts) {
  const agent = !!(opts && opts.agent);
  return normalizeFabShortcuts(raw)
    .filter((x) => x.visible)
    .map((x) => x.id)
    .filter((id) => (id === 'timeline' ? agent : true));
}

/** Page tip default: on when unset. */
export function pageTipEnabled(raw) {
  return raw !== false;
}

/**
 * Sidepanel open + tab change: tip card vs auto interpret.
 * @param {unknown} raw
 * @param {{ pageTip?: unknown, followOn?: boolean }} [legacy]
 * @returns {'tip'|'auto'}
 */
export function newPageAction(raw, legacy) {
  const s = String(raw || '');
  if (s === 'tip' || s === 'auto') return s;
  // Migrate pre-option installs: tip off + follow on → auto.
  if (legacy && legacy.pageTip === false && legacy.followOn) return 'auto';
  return 'tip';
}

/** FAB default: off until explicitly enabled. */
export function pageFabEnabled(raw) {
  return raw === true;
}

/**
 * Stable page key for FAB "hide on this page" (origin + path, no hash/query).
 * @param {string} url
 */
export function normalizeFabDenyPageKey(url) {
  try {
    const u = new URL(String(url || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.hash = '';
    u.search = '';
    let path = u.pathname || '/';
    if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
    u.pathname = path;
    return u.toString();
  } catch {
    return '';
  }
}

/**
 * @param {unknown} raw
 * @returns {string[]}
 */
export function pageFabDenyPages(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const key = normalizeFabDenyPageKey(item) || String(item || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    // ponytail: cap list so storage stays small; oldest drops via append+slice in writers.
    if (out.length >= 100) break;
  }
  return out;
}

/**
 * @param {string} url
 * @param {unknown} denyRaw
 */
export function isPageFabPageDenied(url, denyRaw) {
  const key = normalizeFabDenyPageKey(url);
  if (!key) return false;
  const deny = pageFabDenyPages(denyRaw);
  return deny.includes(key);
}

/**
 * @param {{ key?: string, dismissedAt?: number, now?: number, cooldownMs?: number }} opts
 */
export function pageTipShouldShow(opts) {
  opts = opts || {};
  const key = String(opts.key || '');
  if (!key || key === 'undefined|' || key.endsWith('|')) return false;
  const at = Number(opts.dismissedAt || 0);
  if (!at) return true;
  const now = opts.now != null ? Number(opts.now) : Date.now();
  const cool = opts.cooldownMs != null ? Number(opts.cooldownMs) : PAGE_TIP_COOLDOWN_MS;
  return now - at >= cool;
}

/**
 * Heuristic: model id looks like a multimodal / vision model.
 * Conservative — only positive hits; unknown ids stay text.
 * @param {string} modelId
 */
export function modelLikelyVision(modelId) {
  const id = String(modelId || '').toLowerCase();
  if (!id) return false;
  // Known text / code-only families first.
  if (
    /gpt-oss|big-pickle|grok-code|codex|deepseek|flash-lite|nano-|o1-mini|o3-mini/.test(id)
  ) {
    return false;
  }
  return /gemini|gpt-4o|gpt-4\.1|gpt-5|claude|sonnet|opus|vision|\bvl\b|qwen[-_.]?vl|glm-4v|kimi|seed-1\.|doubao/.test(
    id
  );
}

/**
 * Vision capability for Lookon chat lanes.
 * Distinguishes model-native vision from Lookon outbound wiring:
 * - text_only: model does not see images (or Nano / free text lanes)
 * - vision_model: model can see images, but Lookon still sends text only
 * - vision: model can see images AND Lookon will send image payloads (wired)
 * @param {string} providerId
 * @param {string} [modelId]
 * @returns {'text_only'|'vision_model'|'vision'}
 */
export function providerVisionMode(providerId, modelId) {
  const id = String(providerId || '');
  const mid = String(modelId || '');
  // Reserved: fully wired multimodal lane.
  if (id === 'kimi_vision') return 'vision';
  // Live probes: free public routes reject image input.
  if (id === 'kilo' || id === 'pollinations') return 'text_only';
  // Chrome Built-in Gemini Nano ≠ cloud Gemini vision.
  if (id === 'chrome_ai') return 'text_only';
  // Kimi web login lane: model can see images, but Lookon still sends text only.
  if (id === 'kimi_web') return 'vision_model';
  // OpenAI-compatible vision lanes: when the selected model looks multimodal,
  // Lookon sends image_url parts (upload + screenshot).
  if (id === 'workbuddy') {
    if (!mid) return 'vision_model'; // catalog mixes vision + text; inactive = summary
    return modelLikelyVision(mid) ? 'vision' : 'text_only';
  }
  if (id === 'opencode_zen') {
    if (!mid) return 'text_only';
    return modelLikelyVision(mid) ? 'vision' : 'text_only';
  }
  if (id === 'raccoon') {
    if (!mid) return 'text_only';
    return modelLikelyVision(mid) ? 'vision' : 'text_only';
  }
  // User OpenAI-compatible gateways: infer from model id (same heuristics as WorkBuddy).
  if (String(id).startsWith('custom_')) {
    if (!mid) return 'text_only';
    return modelLikelyVision(mid) ? 'vision' : 'text_only';
  }
  return 'text_only';
}

/**
 * File / attachment acceptance for Lookon chat lanes.
 * Upload path inlines text files into the prompt; binary (image/PDF) is not sent
 * unless the lane is fully wired (`vision`).
 * @param {string} providerId
 * @param {string} [modelId]
 * @returns {{ text: boolean, image: boolean, pdf: boolean, mode: 'text'|'vision_model'|'vision' }}
 */
export function providerFileAccept(providerId, modelId) {
  const mode = providerVisionMode(providerId, modelId);
  return {
    text: true,
    image: mode === 'vision',
    pdf: false,
    mode,
  };
}

/**
 * Short capability line for the channel picker (附件范围).
 * @param {string} providerId
 * @param {{ textOnly?: string, visionModel?: string, vision?: string, chromeAi?: string }} [labels]
 * @param {string} [modelId]
 */
export function providerFileAcceptHint(providerId, labels, modelId) {
  labels = labels || {};
  const id = String(providerId || '');
  const mode = providerVisionMode(id, modelId);
  if (id === 'chrome_ai') {
    return (
      labels.chromeAi ||
      '附件：文本 · 本机 Nano 不识图（≠云端 Gemini）/ 不支持 PDF'
    );
  }
  if (mode === 'vision') {
    return labels.vision || '附件：文本 + 图片 · PDF 暂不支持';
  }
  if (mode === 'vision_model') {
    return (
      labels.visionModel ||
      '附件：文本 · 模型可识图（过目暂只发文字）/ 不支持 PDF'
    );
  }
  return labels.textOnly || '附件：文本（txt/md/json…）· 不识图 / 不支持 PDF';
}

/**
 * @param {string} providerId
 * @param {{ visionLabel?: string, visionModelLabel?: string, textLabel?: string, chromeAiLabel?: string }} [labels]
 * @param {string} [modelId]
 */
export function providerVisionNote(providerId, labels, modelId) {
  labels = labels || {};
  const id = String(providerId || '');
  const mode = providerVisionMode(id, modelId);
  if (id === 'chrome_ai') {
    return (
      labels.chromeAiLabel ||
      '本机 Gemini Nano 不识图：截图作参考，已附页面可见文字'
    );
  }
  if (mode === 'vision') {
    return labels.visionLabel || '当前模型可看图：截图/图片会发给模型';
  }
  if (mode === 'vision_model') {
    return (
      labels.visionModelLabel ||
      '当前模型可识图，但过目暂只发文字：已附页面可见文字（截图仅预览）'
    );
  }
  return labels.textLabel || '当前通道只理解文字：截图作参考，已附页面可见文字';
}

/**
 * Build the text payload for a screenshot ask (OCR / extract fallback).
 * @param {{ title?: string, url?: string, text?: string, question?: string }} opts
 */
export function buildScreenshotAskText(opts) {
  opts = opts || {};
  const title = String(opts.title || '').trim();
  const url = String(opts.url || '').trim();
  const text = String(opts.text || '')
    .replace(/\s+/g, ' ')
    .trim();
  const q = String(opts.question || '').trim();
  const head = [
    '【截图提问·文字理解】',
    title ? `标题：${title}` : '',
    url ? `链接：${url}` : '',
    '说明：当前通道不识图，以下为截屏时页面可见文字抽取。',
    '',
    text || '（可见区域几乎没有可抽取文字）',
  ]
    .filter((line, i, arr) => line !== '' || (i > 0 && arr[i - 1] !== ''))
    .join('\n');
  if (!q) return head;
  return `${head}\n\n用户问题：${q}`;
}

/** Default question when user taps screenshot ask with empty input. */
export const SCREENSHOT_DEFAULT_QUESTION =
  '请根据截屏对应区域的文字，总结屏上在讲什么，并列出要点。';

/**
 * Clamp CSS-viewport crop rect.
 * @param {{ x?: number, y?: number, w?: number, h?: number }} rect
 * @param {number} viewW
 * @param {number} viewH
 */
export function normalizeCropRect(rect, viewW, viewH) {
  const vw = Math.max(1, Number(viewW) || 1);
  const vh = Math.max(1, Number(viewH) || 1);
  let x = Number(rect && rect.x) || 0;
  let y = Number(rect && rect.y) || 0;
  let w = Number(rect && rect.w) || 0;
  let h = Number(rect && rect.h) || 0;
  if (w < 0) {
    x += w;
    w = -w;
  }
  if (h < 0) {
    y += h;
    h = -h;
  }
  x = Math.max(0, Math.min(vw, x));
  y = Math.max(0, Math.min(vh, y));
  w = Math.max(0, Math.min(vw - x, w));
  h = Math.max(0, Math.min(vh - y, h));
  return { x, y, w, h };
}

/**
 * Map CSS rect → bitmap pixels for captureVisibleTab image.
 * @param {{ x: number, y: number, w: number, h: number }} rect
 * @param {number} dpr
 * @param {number} imgW
 * @param {number} imgH
 */
export function cropSourceRect(rect, dpr, imgW, imgH) {
  const scale = Number(dpr) > 0 ? Number(dpr) : 1;
  let x = Math.round(rect.x * scale);
  let y = Math.round(rect.y * scale);
  let w = Math.round(rect.w * scale);
  let h = Math.round(rect.h * scale);
  const iw = Math.max(1, Number(imgW) || 1);
  const ih = Math.max(1, Number(imgH) || 1);
  x = Math.max(0, Math.min(iw - 1, x));
  y = Math.max(0, Math.min(ih - 1, y));
  w = Math.max(1, Math.min(iw - x, w));
  h = Math.max(1, Math.min(ih - y, h));
  return { x, y, w, h };
}
