/** OpenCode Zen device OAuth — aligned with desktop opencode_zen_oauth.rs */

export const ZEN_CHAT_BASE = 'https://opencode.ai/zen/v1';
export const ZEN_DEFAULT_MODEL = 'big-pickle';
const AUTH_BASE = 'https://console.opencode.ai';
const SITE_ORIGIN = 'https://opencode.ai';
const CLIENT_ID = 'opencode-cli';
const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';
const UA = 'OneTone/opencode-zen-oauth';
const TTL_MS = 10 * 60 * 1000;

export function resolveDeviceAuthUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  let absolute;
  if (/^https?:\/\//i.test(s)) absolute = s;
  else if (s.startsWith('/console/') || s === '/console') absolute = `${SITE_ORIGIN}${s}`;
  else if (s.startsWith('/')) absolute = `${AUTH_BASE.replace(/\/+$/, '')}${s}`;
  else absolute = `${AUTH_BASE.replace(/\/+$/, '')}/${s}`;
  return absolute.replace('/console/console/', '/console/');
}

export function parseDeviceCodeResponse(raw) {
  const body = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const deviceCode = String(body.device_code || '').trim();
  const userCode = String(body.user_code || '').trim();
  let authUrl = String(
    body.verification_uri_complete || body.verificationUriComplete || ''
  ).trim();
  if (!authUrl) {
    const base = String(body.verification_uri || body.verificationUri || '').trim();
    if (base && userCode) {
      authUrl = base.includes('?') ? `${base}&user_code=${userCode}` : `${base}?user_code=${userCode}`;
    }
  }
  authUrl = resolveDeviceAuthUrl(authUrl);
  if (!deviceCode || !authUrl) throw new Error('oauth_device_incomplete');
  const interval = Math.max(1, Number(body.interval) || 5);
  const expiresIn = Number(body.expires_in || body.expiresIn) || 600;
  return { deviceCode, userCode, authUrl, interval, expiresIn };
}

export function parseDeviceTokenResponse(raw) {
  let body;
  try {
    body = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (e) {
    return { status: 'fail', error: String(e.message || e).slice(0, 240) };
  }
  const err = body && body.error;
  if (typeof err === 'string') {
    const low = err.toLowerCase();
    if (low === 'authorization_pending') return { status: 'pending' };
    if (low === 'slow_down') return { status: 'slow_down' };
    if (low === 'expired_token' || low === 'access_denied') {
      return { status: 'fail', error: err };
    }
    return {
      status: 'fail',
      error: String(body.error_description || err).slice(0, 240),
    };
  }
  const access = String(body.access_token || body.accessToken || '').trim();
  if (!access) return { status: 'fail', error: 'oauth_token_missing' };
  return {
    status: 'ok',
    creds: {
      accessToken: access,
      refreshToken: String(body.refresh_token || body.refreshToken || '').trim(),
      accessExpiresAt:
        Number(body.expires_in || body.expiresIn) > 0
          ? Date.now() + Number(body.expires_in || body.expiresIn) * 1000
          : 0,
      accountId: String(body.account_id || body.accountId || body.sub || '').trim(),
      email: String(body.email || '').trim(),
    },
  };
}

export async function zenOauthStart(fetchImpl = fetch) {
  const res = await fetchImpl(`${AUTH_BASE}/auth/device/code`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': UA,
    },
    body: JSON.stringify({ client_id: CLIENT_ID }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  const parsed = parseDeviceCodeResponse(text);
  const now = Date.now();
  const ttl = Math.min(Math.max(parsed.expiresIn * 1000, 60_000), TTL_MS);
  return {
    pendingId: `zen_${now}`,
    deviceCode: parsed.deviceCode,
    userCode: parsed.userCode,
    authUrl: parsed.authUrl,
    intervalSecs: parsed.interval,
    expiresAt: now + ttl,
    lastPollAt: 0,
  };
}

export async function zenOauthPoll(pending, fetchImpl = fetch) {
  if (!pending || !pending.deviceCode) {
    return { status: 'expired', error: 'no_pending' };
  }
  if (pending.expiresAt && pending.expiresAt <= Date.now()) {
    return { status: 'expired', error: 'login_timeout' };
  }
  const minGap = Math.max(1000, (pending.intervalSecs || 5) * 1000);
  const now = Date.now();
  if (pending.lastPollAt > 0 && now - pending.lastPollAt < minGap) {
    return { status: 'pending' };
  }
  const res = await fetchImpl(`${AUTH_BASE}/auth/device/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': UA,
    },
    body: JSON.stringify({
      grant_type: GRANT_TYPE,
      device_code: pending.deviceCode,
      client_id: CLIENT_ID,
    }),
  });
  const text = await res.text();
  if (res.status >= 500) {
    return { status: 'fail', error: `HTTP ${res.status}` };
  }
  const parsed = parseDeviceTokenResponse(text);
  if (parsed.status === 'slow_down') {
    return {
      status: 'pending',
      intervalSecs: (pending.intervalSecs || 5) + 2,
      lastPollAt: now,
    };
  }
  if (parsed.status === 'pending') {
    return { status: 'pending', lastPollAt: now };
  }
  if (parsed.status === 'ok') {
    return { status: 'ok', creds: parsed.creds, lastPollAt: now };
  }
  return { status: 'fail', error: parsed.error || 'oauth_fail', lastPollAt: now };
}

/** Refresh access token when device grant includes refresh_token. */
export async function zenOauthRefresh(creds, fetchImpl = fetch) {
  const refresh = String((creds && creds.refreshToken) || '').trim();
  if (!refresh) return { status: 'fail', error: 'no_refresh' };
  const res = await fetchImpl(`${AUTH_BASE}/auth/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': UA,
    },
    body: JSON.stringify({
      grant_type: 'refresh_token',
      refresh_token: refresh,
      client_id: CLIENT_ID,
    }),
  });
  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    return { status: 'fail', error: 'auth_expired' };
  }
  if (!res.ok) return { status: 'fail', error: `HTTP ${res.status}` };
  const parsed = parseDeviceTokenResponse(text);
  if (parsed.status !== 'ok' || !parsed.creds) return parsed;
  return {
    status: 'ok',
    creds: {
      ...parsed.creds,
      refreshToken: parsed.creds.refreshToken || refresh,
      accountId: parsed.creds.accountId || (creds && creds.accountId) || '',
      email: parsed.creds.email || (creds && creds.email) || '',
    },
  };
}
