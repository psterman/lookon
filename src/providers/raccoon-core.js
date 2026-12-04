/** Raccoon (商汤) WeChat QR OAuth — same IAM protocol as desktop raccoon_oauth.rs */

export const RACCOON_API_BASE = 'https://xiaohuanxiong.com';
export const RACCOON_LLM_BASE = 'https://xiaohuanxiong.com/api/web/llm/v2';
export const RACCOON_DEFAULT_MODEL = 'sn-sensenova-6-8-flash-lite';
export const RACCOON_APP_NAME = '小浣熊官网';
const IAM = '/api/iam/v1';
const AUTH = '/api/web/auth/v1';
const TTL_MS = 5 * 60 * 1000;

function enc(s) {
  return encodeURIComponent(s);
}

function iamOk(body) {
  const c = body && body.code;
  if (typeof c === 'string') return c.trim().toUpperCase() === 'OK' || c.trim() === '0';
  if (typeof c === 'number') return c === 0;
  return false;
}

function iamErrorCode(body) {
  return String((body && (body.code || body.error)) || '');
}

export function buildQrUrl(scanPath, code) {
  let path = String(scanPath || '').trim();
  if (!path.startsWith('/') || path.startsWith('//') || /[\\ #\s]/.test(path)) {
    path = '/login/mp';
  }
  return `${RACCOON_API_BASE}${path}?code=${enc(code)}&appname=${enc(RACCOON_APP_NAME)}&source=platform`;
}

async function httpJson(method, path, body, fetchImpl = fetch) {
  const res = await fetchImpl(`${RACCOON_API_BASE}${path}`, {
    method: method || 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Accept-Language': 'zh-Hans',
    },
    body: JSON.stringify(body == null ? {} : body),
  });
  const text = await res.text();
  let val = null;
  try {
    val = JSON.parse(text);
  } catch {
    val = null;
  }
  return { status: res.status, body: val || {} };
}

export async function raccoonOauthStart(fetchImpl = fetch) {
  const { status, body } = await httpJson('POST', `${IAM}/auth/mp/qrcode`, {}, fetchImpl);
  if (status >= 500) throw new Error(`raccoon_qr_create_http_${status}`);
  if (!iamOk(body)) {
    throw new Error(String((body && body.message) || 'raccoon_qr_create_failed').slice(0, 240));
  }
  const data = (body && body.data) || {};
  const code = String(data.qrcode_code || '').trim();
  if (!code) throw new Error('raccoon_qr_code_missing');
  const authUrl = buildQrUrl(data.scan_path || '/login/mp', code);
  const expiresIn = Math.min(3600, Math.max(30, Number(data.expires_in) || 300));
  const now = Date.now();
  return {
    pendingId: `raccoon_${now}`,
    authUrl,
    qrcodeCode: code,
    expiresAt: Math.min(now + expiresIn * 1000, now + TTL_MS),
  };
}

export async function raccoonOauthCancel(qrcodeCode, fetchImpl = fetch) {
  if (!qrcodeCode) return;
  try {
    await httpJson(
      'PUT',
      `${IAM}/auth/mp/qrcode`,
      { qrcode_code: qrcodeCode, status: 'canceled' },
      fetchImpl
    );
  } catch {
    /* best-effort */
  }
}

/**
 * @returns {{ status: 'pending'|'ok'|'fail'|'expired', error?: string, creds?: object }}
 */
export async function raccoonOauthPoll(pending, fetchImpl = fetch) {
  if (!pending || !pending.qrcodeCode) {
    return { status: 'expired', error: 'no_pending' };
  }
  if (pending.expiresAt && pending.expiresAt <= Date.now()) {
    return { status: 'expired', error: 'login_timeout' };
  }
  const { status, body } = await httpJson(
    'POST',
    `${IAM}/auth/mp/qrcode/login`,
    { qrcode_code: pending.qrcodeCode },
    fetchImpl
  );
  if (status >= 500) return { status: 'pending' };
  if (iamErrorCode(body) === 'AUTH_QRCODE_EXPIRED') {
    return { status: 'expired', error: 'AUTH_QRCODE_EXPIRED' };
  }
  if (!iamOk(body)) return { status: 'pending' };
  const data = (body && body.data) || {};
  const st = String(data.status || '');
  if (st === 'canceled') return { status: 'fail', error: 'canceled' };
  if (st === 'logging' || st === 'pending' || !st) return { status: 'pending' };
  if (st !== 'success') return { status: 'pending' };
  const access = String(data.access_token || '');
  if (!access) return { status: 'pending' };
  const creds = {
    accessToken: access,
    refreshToken: String(data.refresh_token || ''),
    accessExpiresAt: 0,
    officeIdentity: String(data.office_identity || ''),
  };
  try {
    const parts = access.split('.');
    if (parts[1]) {
      let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const json = JSON.parse(atob(b64));
      if (json.exp) creds.accessExpiresAt = json.exp * 1000;
    }
  } catch {
    /* ignore */
  }
  return { status: 'ok', creds };
}

export async function raccoonConfirmIam(accessToken, fetchImpl = fetch) {
  const res = await fetchImpl(`${RACCOON_API_BASE}${AUTH}/iam/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: '{}',
  });
  const text = await res.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = {};
  }
  const code = body.code;
  if (res.status === 200 && (code === 0 || code === '0')) return;
  throw new Error(String(body.message || 'iam_confirm_failed').slice(0, 240));
}

export function raccoonChatHeaders(officeIdentity) {
  return {
    'X-Client-Platform': 'desktop-windows',
    'X-Client-Version': 'v1.0.35',
    'X-Org-Code': String(officeIdentity || ''),
    'X-Raccoon-Language': 'zh',
  };
}

export function isIamConfirmRequired(status, body) {
  if (status !== 400) return false;
  if (body && body.code === 200901) return true;
  return String((body && body.message) || '').toLowerCase() === 'iam_confirm_required';
}
