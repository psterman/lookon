/** WorkBuddy CN OAuth + chat — aligned with desktop workbuddy_local_llm.rs */

export const WB_BASE = 'https://copilot.tencent.com';
export const WB_CHAT_BASE = `${WB_BASE}/v2`;
export const WB_DEFAULT_MODEL = 'deepseek-v4-flash';
const OAUTH_STATE_PATH = '/v2/plugin/auth/state?platform=CLI';
const OAUTH_TOKEN_PATH = '/v2/plugin/auth/token';
const OAUTH_PENDING_CODE = 11217;
/** Required by /v3/config (code 12403 without it). Browser fetch strips UA — DNR injects. */
export const WB_UA = 'CLI/unknown CodeBuddy/2.136.0 OneTone';
const UA = WB_UA;
const TTL_MS = 15 * 60 * 1000;

function headers() {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Product': 'SaaS',
    'User-Agent': UA,
  };
}

export function parseOauthStateResponse(raw) {
  const body = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (Number(body.code) !== 0) {
    throw new Error(String(body.msg || 'oauth_state_error').slice(0, 240));
  }
  const data = body.data || {};
  const state = String(data.state || '').trim();
  const authUrl = String(data.authUrl || data.auth_url || '').trim();
  if (!state || !authUrl) throw new Error('oauth_state_incomplete');
  return { state, authUrl };
}

export function parseOauthTokenPollResponse(raw, now = Date.now()) {
  let body;
  try {
    body = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) {
    return { status: 'fail', error: String(e.message || e).slice(0, 240) };
  }
  const code = Number(body.code);
  if (code === OAUTH_PENDING_CODE) return { status: 'pending' };
  if (code !== 0) {
    return { status: 'fail', error: String(body.msg || 'oauth_token_error').slice(0, 240) };
  }
  const data = body.data || {};
  const user = data.user || {};
  const access = String(
    data.accessToken || data.access_token || data.token || ''
  ).trim();
  if (!access) return { status: 'fail', error: 'oauth_token_missing' };
  let expiresAt = 0;
  const expAbs = Number(data.expiresAt || data.expireAt || 0);
  if (expAbs > 10_000_000_000) expiresAt = expAbs;
  else if (expAbs > 0) expiresAt = expAbs * 1000;
  else {
    const secs = Number(data.expiresIn || data.expireIn || 0);
    if (secs > 0) expiresAt = now + secs * 1000;
  }
  return {
    status: 'ok',
    creds: {
      accessToken: access,
      refreshToken: String(data.refreshToken || data.refresh_token || '').trim(),
      accessExpiresAt: expiresAt,
      uid: String(data.uid || data.userId || user.uid || user.id || '').trim(),
      nickname: String(data.nickname || data.nickName || user.nickname || '').trim(),
      enterpriseId: String(data.enterpriseId || data.enterprise_id || '').trim(),
      domain: String(data.domain || '').trim(),
    },
  };
}

export async function workbuddyOauthStart(fetchImpl = fetch) {
  const res = await fetchImpl(`${WB_BASE}${OAUTH_STATE_PATH}`, {
    method: 'POST',
    headers: headers(),
    body: '{}',
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  const parsed = parseOauthStateResponse(text);
  const now = Date.now();
  return {
    pendingId: `wb_${now}`,
    state: parsed.state,
    authUrl: parsed.authUrl,
    expiresAt: now + TTL_MS,
  };
}

export async function workbuddyOauthPoll(pending, fetchImpl = fetch) {
  if (!pending || !pending.state) return { status: 'expired', error: 'no_pending' };
  if (pending.expiresAt && pending.expiresAt <= Date.now()) {
    return { status: 'expired', error: 'login_timeout' };
  }
  const url = `${WB_BASE}${OAUTH_TOKEN_PATH}?state=${encodeURIComponent(pending.state)}`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'X-Product': 'SaaS',
      'User-Agent': UA,
    },
  });
  const text = await res.text();
  if (res.status >= 500) return { status: 'fail', error: `HTTP ${res.status}` };
  return parseOauthTokenPollResponse(text);
}

export function workbuddyChatHeaders() {
  return { 'X-Product': 'SaaS', 'User-Agent': UA };
}

/** OAuth headers for /v3/config — aligned with desktop apply_auth_headers. */
export function workbuddyConfigHeaders(creds) {
  const c = creds || {};
  const token = String(c.accessToken || c.access_token || '').trim();
  const h = {
    Accept: 'application/json',
    'X-Product': 'SaaS',
    'User-Agent': UA,
  };
  if (token) h.Authorization = `Bearer ${token}`;
  const uid = String(c.uid || '').trim();
  if (uid) h['X-User-Id'] = uid;
  else h['X-No-User-Id'] = '1';
  const ent = String(c.enterpriseId || c.enterprise_id || '').trim();
  if (ent) h['X-Enterprise-Id'] = ent;
  else h['X-No-Enterprise-Id'] = '1';
  const refresh = String(c.refreshToken || c.refresh_token || '').trim();
  if (refresh) h['X-Refresh-Token'] = refresh;
  const domain = String(c.domain || '').trim();
  if (domain) h['X-Domain'] = domain;
  else h['X-No-Department-Info'] = '1';
  return h;
}

function modelLabel(m, id) {
  return String((m && (m.name || m.displayName || m.label)) || id).trim();
}

function pushModel(out, seen, id, m) {
  if (!id || seen.has(id)) return;
  seen.add(id);
  out.push({ id, label: modelLabel(m, id) });
}

/** Parse /v3/config JSON — same shape as desktop parse_config_models (+ catalog fallback). */
export function parseWorkbuddyConfigModels(raw) {
  let body;
  try {
    body = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) {
    return { ok: false, error: String(e.message || e).slice(0, 120), models: [] };
  }
  if (Number(body.code) !== 0) {
    return { ok: false, error: String(body.msg || 'config_error').slice(0, 120), models: [] };
  }
  const data = body.data || {};
  const agents = Array.isArray(data.agents)
    ? data.agents
    : Array.isArray(data.agent && data.agent.agents)
      ? data.agent.agents
      : [];
  const cli = agents.find((a) => {
    if (!a) return false;
    const n = String(a.name || a.id || a.platform || '').toLowerCase();
    return n === 'cli';
  });
  const allowed = [];
  if (cli && Array.isArray(cli.models)) {
    for (const v of cli.models) {
      const id = typeof v === 'string' ? v.trim() : String((v && (v.id || v.modelId)) || '').trim();
      if (id) allowed.push(id);
    }
  }
  const byId = new Map();
  if (Array.isArray(data.models)) {
    for (const m of data.models) {
      if (!m) continue;
      const id = String(m.id || '').trim();
      if (id) byId.set(id, m);
    }
  }
  const models = [];
  const seen = new Set();
  for (const id of allowed) {
    const m = byId.get(id);
    if (!m) continue;
    pushModel(models, seen, id, m);
  }
  // Union models listed on other agents (web/ide), then full catalog if still empty
  for (const a of agents) {
    if (!a || a === cli || !Array.isArray(a.models)) continue;
    for (const v of a.models) {
      const id =
        typeof v === 'string' ? v.trim() : String((v && (v.id || v.modelId)) || '').trim();
      if (!id) continue;
      const m = byId.get(id) || (typeof v === 'object' ? v : null);
      if (!m || m.cliAllowed === false || m.allowed === false || m.enabled === false) continue;
      pushModel(models, seen, id, m);
    }
  }
  if (!models.length && byId.size) {
    for (const [id, m] of byId) {
      if (m.cliAllowed === false || m.allowed === false || m.enabled === false) continue;
      pushModel(models, seen, id, m);
    }
  }
  if (!models.length) {
    return {
      ok: false,
      error: allowed.length ? 'no_usable_models' : 'no_cli_models',
      models: [],
    };
  }
  return { ok: true, models };
}

/** GET /v3/config → 可用模型列表（与桌面端一致）. Pass full creds for OAuth headers. */
export async function workbuddyFetchModels(credsOrToken, fetchImpl = fetch) {
  const creds =
    typeof credsOrToken === 'string'
      ? { accessToken: credsOrToken }
      : credsOrToken || {};
  const token = String(creds.accessToken || '').trim();
  if (!token) return { ok: false, error: 'no_token', models: [] };
  const res = await fetchImpl(`${WB_BASE}/v3/config`, {
    method: 'GET',
    headers: workbuddyConfigHeaders(creds),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: 'auth_expired', models: [] };
  }
  if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, models: [] };
  return parseWorkbuddyConfigModels(text);
}

/** Refresh access token via X-Refresh-Token (aligned with desktop). */
export async function workbuddyOauthRefresh(creds, fetchImpl = fetch) {
  const refresh = String((creds && creds.refreshToken) || '').trim();
  if (!refresh) return { status: 'fail', error: 'no_refresh' };
  const res = await fetchImpl(`${WB_BASE}/v2/plugin/auth/token/refresh`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'X-Product': 'SaaS',
      'X-Refresh-Token': refresh,
      'User-Agent': UA,
    },
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    return { status: 'fail', error: 'auth_expired' };
  }
  if (!res.ok) return { status: 'fail', error: `HTTP ${res.status}` };
  const parsed = parseOauthTokenPollResponse(text);
  if (parsed.status !== 'ok' || !parsed.creds) return parsed;
  return {
    status: 'ok',
    creds: {
      ...parsed.creds,
      refreshToken: parsed.creds.refreshToken || refresh,
    },
  };
}
