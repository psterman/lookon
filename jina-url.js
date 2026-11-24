/** 发给 Jina 前去掉常见敏感/追踪参数。 */
export function sanitizeUrlForJina(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    const dropExact =
      /^(fbclid|gclid|msclkid|yclid|zanpid|_ga|token|access_token|refresh_token|auth|session|sid|password|passwd|secret|api_key|apikey|key)$/i;
    [...u.searchParams.keys()].forEach((k) => {
      if (
        dropExact.test(k) ||
        /^(utm_|mc_)/i.test(k) ||
        /token|secret|password|auth|session|key/i.test(k)
      ) {
        u.searchParams.delete(k);
      }
    });
    u.hash = '';
    return u.toString();
  } catch {
    return String(rawUrl || '');
  }
}
