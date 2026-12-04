/** Auto-interpret cache keys: tabId + URL + content fingerprint. */

export function contentHash(text) {
  const s = String(text || '').trim().slice(0, 4000);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function autoCacheKey(tabId, url, text) {
  return `${tabId}|${url}|${contentHash(text)}`;
}
