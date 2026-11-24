/** Gemini 本机开通进度：侧栏写入，门户/status 读取。 */
export const CHROME_AI_PROGRESS_KEY = 'lookon_chrome_ai_progress';

export async function setChromeAiProgress( partial ) {
  const prev = (await chrome.storage.local.get(CHROME_AI_PROGRESS_KEY))[CHROME_AI_PROGRESS_KEY];
  const next = {
    phase: 'checking',
    pct: 0,
    message: '',
    ...(prev && typeof prev === 'object' ? prev : {}),
    ...(partial && typeof partial === 'object' ? partial : {}),
    at: Date.now(),
  };
  if (typeof next.pct === 'number' && Number.isFinite(next.pct)) {
    next.pct = Math.max(0, Math.min(100, Math.round(next.pct)));
  }
  await chrome.storage.local.set({ [CHROME_AI_PROGRESS_KEY]: next });
  return next;
}

export async function clearChromeAiProgress() {
  await chrome.storage.local.remove(CHROME_AI_PROGRESS_KEY);
}

export function pctFromProgressMessage(msg) {
  const m = String(msg || '').match(/(\d{1,3})\s*%/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}
