/**
 * User-defined OpenAI-compatible chat lanes (Base URL + API key + models).
 * Secrets stay in chrome.storage.local; public lane shapes never include apiKey.
 */

export const CUSTOM_PROVIDERS_KEY = 'lookon_custom_providers';
export const CUSTOM_ID_PREFIX = 'custom_';

/** @param {unknown} id */
export function isCustomProviderId(id) {
  return String(id || '').startsWith(CUSTOM_ID_PREFIX);
}

/** @param {unknown} raw */
export function slugifyCustomId(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || `lane_${Date.now().toString(36)}`;
}

/** @param {unknown} raw @param {Set<string>} [taken] */
export function ensureCustomProviderId(raw, taken) {
  let base = String(raw || '').trim().toLowerCase();
  if (base && !base.startsWith(CUSTOM_ID_PREFIX)) base = CUSTOM_ID_PREFIX + slugifyCustomId(base);
  if (!base) base = CUSTOM_ID_PREFIX + slugifyCustomId('');
  base = base.replace(/[^a-z0-9_:-]+/g, '-').slice(0, 64);
  if (!isCustomProviderId(base)) base = CUSTOM_ID_PREFIX + slugifyCustomId(base);
  if (!taken || !taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/** @param {unknown} raw */
export function normalizeCustomModel(raw) {
  const id = String(raw?.id || raw?.model || '')
    .trim()
    .slice(0, 160);
  if (!id) return null;
  const label = String(raw?.label || raw?.name || id)
    .trim()
    .slice(0, 80) || id;
  return { id, label };
}

/** @param {unknown} raw */
export function normalizeCustomBaseUrl(raw) {
  const s = String(raw || '')
    .trim()
    .replace(/\/+$/, '');
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    // Drop trailing /chat/completions if pasted by habit
    let path = u.pathname.replace(/\/+$/, '');
    if (/\/chat\/completions$/i.test(path)) {
      path = path.replace(/\/chat\/completions$/i, '');
      u.pathname = path || '/';
    }
    return `${u.origin}${u.pathname === '/' ? '' : u.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

/** @param {string} baseUrl */
export function originPatternFromBaseUrl(baseUrl) {
  try {
    const u = new URL(String(baseUrl || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return `${u.protocol}//${u.hostname}/*`;
  } catch {
    return '';
  }
}

/**
 * @param {unknown} raw
 * @param {{ existingId?: string, takenIds?: Iterable<string>, keepApiKey?: string }} [opts]
 */
export function normalizeCustomProvider(raw, opts = {}) {
  const taken = new Set(opts.takenIds || []);
  if (opts.existingId) taken.delete(opts.existingId);
  const id = opts.existingId
    ? String(opts.existingId)
    : ensureCustomProviderId(raw?.id || raw?.label, taken);

  const label =
    String(raw?.label || raw?.name || '')
      .trim()
      .slice(0, 48) || id.replace(CUSTOM_ID_PREFIX, '') || 'Custom';
  const shortLabel =
    String(raw?.shortLabel || '')
      .trim()
      .slice(0, 24) || label;

  const baseUrl = normalizeCustomBaseUrl(raw?.baseUrl || raw?.baseURL);
  let apiKey = String(raw?.apiKey ?? raw?.api_key ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!apiKey && opts.keepApiKey) {
    apiKey = String(opts.keepApiKey)
      .replace(/^\uFEFF/, '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim();
  }
  // Keep only Latin-1 for Authorization header safety (fetch ByteString).
  if (/[^\x00-\xFF]/.test(apiKey)) {
    const m = apiKey.match(/(?:sk-|pk-|rk-|api-|key-)[A-Za-z0-9._\-/+=]+/i);
    apiKey = m ? m[0] : apiKey.replace(/[^\x00-\xFF]+/g, '').trim();
  }
  apiKey = apiKey.slice(0, 512);

  const models = [];
  const seen = new Set();
  const list = Array.isArray(raw?.models) ? raw.models : [];
  for (const row of list) {
    const m = normalizeCustomModel(row);
    if (!m || seen.has(m.id)) continue;
    seen.add(m.id);
    models.push(m);
    if (models.length >= 40) break;
  }
  // Allow a lone defaultModel string when models[] empty
  if (!models.length) {
    const solo = normalizeCustomModel({
      id: raw?.defaultModel || raw?.model,
      label: raw?.defaultModelLabel,
    });
    if (solo) models.push(solo);
  }

  const defaultModel = (() => {
    const d = String(raw?.defaultModel || '').trim();
    if (d && models.some((m) => m.id === d)) return d;
    return models[0]?.id || '';
  })();

  const vision = raw?.vision === true;
  const now = Date.now();
  const createdAt = Number(raw?.createdAt) > 0 ? Number(raw.createdAt) : now;

  return {
    id,
    label,
    shortLabel,
    baseUrl,
    apiKey,
    models,
    defaultModel,
    vision,
    createdAt,
    updatedAt: now,
  };
}

/** @param {unknown} row */
export function isCustomProviderReady(row) {
  return !!(row && row.baseUrl && Array.isArray(row.models) && row.models.length && row.defaultModel);
}

/** Public shape for status / sidepanel (no apiKey). */
export function toLaneShape(row) {
  const ready = isCustomProviderReady(row);
  return {
    id: row.id,
    label: row.label,
    shortLabel: row.shortLabel || row.label,
    group: 'custom',
    connectKind: 'custom_api',
    connectLabel: 'customLaneEdit',
    hint: row.baseUrl || '',
    models: (row.models || []).map((m) => ({ id: m.id, label: m.label })),
    defaultModel: row.defaultModel || '',
    baseUrl: row.baseUrl || '',
    custom: true,
    hasApiKey: !!String(row.apiKey || '').trim(),
    vision: row.vision === true,
    ready,
  };
}

/** Runtime shape for chatOpenai (includes apiKey). */
export function toRuntimeProvider(row) {
  return {
    id: row.id,
    label: row.label,
    shortLabel: row.shortLabel || row.label,
    group: 'custom',
    connectKind: 'custom_api',
    baseUrl: row.baseUrl || '',
    apiKey: row.apiKey || '',
    models: (row.models || []).map((m) => ({ id: m.id, label: m.label })),
    defaultModel: row.defaultModel || '',
    vision: row.vision === true,
  };
}

/** @param {unknown} list */
export function normalizeCustomProviderList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const taken = new Set();
  for (const raw of list) {
    const row = normalizeCustomProvider(raw, { takenIds: taken, existingId: raw?.id });
    if (!row.id || taken.has(row.id)) continue;
    // Skip empty shells
    if (!row.baseUrl && !row.models.length) continue;
    taken.add(row.id);
    out.push(row);
  }
  return out;
}

export async function loadCustomProviders(storage = chrome.storage.local) {
  try {
    const data = await storage.get(CUSTOM_PROVIDERS_KEY);
    return normalizeCustomProviderList(data[CUSTOM_PROVIDERS_KEY]);
  } catch {
    return [];
  }
}

export async function saveCustomProviders(list, storage = chrome.storage.local) {
  const next = normalizeCustomProviderList(list);
  await storage.set({ [CUSTOM_PROVIDERS_KEY]: next });
  return next;
}

/**
 * @param {unknown} input
 * @param {{ existingId?: string }} [opts]
 * apiKey: omit field → keep previous; non-empty → replace; clearApiKey:true → wipe.
 */
export async function upsertCustomProvider(input, opts = {}, storage = chrome.storage.local) {
  const list = await loadCustomProviders(storage);
  const patch = input && typeof input === 'object' ? input : {};
  const existingId = opts.existingId || (isCustomProviderId(patch.id) ? String(patch.id) : '');
  const idx = existingId ? list.findIndex((p) => p.id === existingId) : -1;
  const prev = idx >= 0 ? list[idx] : null;
  const taken = new Set(list.map((p) => p.id));

  let apiKey = prev?.apiKey || '';
  if (patch.clearApiKey === true) apiKey = '';
  else if ('apiKey' in patch) {
    const next = String(patch.apiKey || '').trim();
    if (next) apiKey = next;
    // blank apiKey without clearApiKey → keep previous (edit form "leave blank to keep")
  }

  const row = normalizeCustomProvider(
    {
      label: patch.label ?? prev?.label,
      shortLabel: patch.shortLabel ?? prev?.shortLabel,
      baseUrl: patch.baseUrl ?? prev?.baseUrl,
      apiKey,
      models: patch.models ?? prev?.models,
      defaultModel: patch.defaultModel ?? prev?.defaultModel,
      vision: patch.vision ?? prev?.vision,
      createdAt: prev?.createdAt,
      id: existingId || patch.id,
    },
    {
      existingId: existingId || undefined,
      takenIds: taken,
    },
  );

  if (!row.baseUrl) {
    throw Object.assign(new Error('custom_base_url_required'), { code: 'custom_base_url_required' });
  }
  if (!row.models.length || !row.defaultModel) {
    throw Object.assign(new Error('custom_model_required'), { code: 'custom_model_required' });
  }

  if (idx >= 0) list[idx] = row;
  else list.push(row);
  await saveCustomProviders(list, storage);
  return row;
}

export async function removeCustomProvider(id, storage = chrome.storage.local) {
  const pid = String(id || '');
  if (!isCustomProviderId(pid)) return loadCustomProviders(storage);
  const list = await loadCustomProviders(storage);
  return saveCustomProviders(
    list.filter((p) => p.id !== pid),
    storage,
  );
}

export async function getCustomProvider(id, storage = chrome.storage.local) {
  const pid = String(id || '');
  const list = await loadCustomProviders(storage);
  return list.find((p) => p.id === pid) || null;
}
