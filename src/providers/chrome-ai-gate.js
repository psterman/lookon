/** Gemini 本机通道显隐：非 Google Chrome 隐藏；Chrome 明确不支持则标提示。 */

export const CHROME_DOWNLOAD_URL = 'https://www.google.com/chrome/';

/**
 * Detect Google Chrome (not Edge / Opera / Brave / plain Chromium).
 * Accepts an optional env for unit tests.
 */
export function isGoogleChromeBrowser(env = globalThis) {
  const nav = (env && env.navigator) || {};
  try {
    const brands = nav.userAgentData && nav.userAgentData.brands;
    if (Array.isArray(brands) && brands.length) {
      const names = brands.map((b) => String((b && b.brand) || ''));
      if (names.some((n) => /Microsoft Edge/i.test(n))) return false;
      if (names.some((n) => /Opera|Brave|Vivaldi|Samsung Internet/i.test(n))) return false;
      if (names.some((n) => /Google Chrome/i.test(n))) return true;
      return false;
    }
  } catch {
    /* ignore */
  }
  const ua = String(nav.userAgent || '');
  if (/Edg\/|OPR\/|Opera\/|Brave\/|Vivaldi\//i.test(ua)) return false;
  return /Chrome\//i.test(ua) && !/Chromium\//i.test(ua);
}

/**
 * @param {{ isChrome?: boolean, device?: object|null, busy?: boolean }} opts
 * @returns {'hide'|'show'|'unsupported'}
 */
export function chromeAiLaneVisibility({ isChrome = false, device = null, busy = false } = {}) {
  if (!isChrome) return 'hide';
  const prompt = device ? String(device.prompt || '') : '';
  const summarizer = device ? String(device.summarizer || '') : '';
  // API 未暴露 / 磁盘不足：可恢复，不锁死「此机不支持」
  if (device && (device.apiMissing || device.reason === 'disk_full')) return 'show';
  if (
    device &&
    device.ok === false &&
    !busy &&
    prompt === 'unavailable' &&
    summarizer === 'unavailable'
  ) {
    return 'unsupported';
  }
  return 'show';
}

/** Apply hide / unsupported flags to a providers list (immutable). */
export function applyChromeAiLane(providers, visibility) {
  const list = Array.isArray(providers) ? providers : [];
  if (visibility === 'hide') {
    return list.filter((p) => p && p.id !== 'chrome_ai');
  }
  if (visibility === 'unsupported') {
    return list.map((p) => {
      if (!p || p.id !== 'chrome_ai') return p;
      return {
        ...p,
        unsupported: true,
        deviceUnsupported: true,
        ready: false,
        installHint: true,
        downloadUrl: CHROME_DOWNLOAD_URL,
      };
    });
  }
  return list.slice();
}
