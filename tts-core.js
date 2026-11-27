/** Pure helpers for picking a local SpeechSynthesis voice. */

export const TTS_VOICE_PREF_KEY = 'lookon_tts_voice';
export const TTS_AUTO_KEY = 'lookon_tts_auto';
export const TTS_RATE_KEY = 'lookon_tts_rate';

/** Auto-read replies default: off. */
export function ttsAutoEnabled(raw) {
  return raw === true;
}

/** Clamp speech rate to 0.5–2 (SpeechSynthesisUtterance.rate). */
export function ttsRateValue(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  const stepped = Math.round(n * 10) / 10;
  return Math.min(2, Math.max(0.5, stepped));
}

/** @param {string} uiLang lookon UI lang code */
export function ttsLangTag(uiLang) {
  const l = String(uiLang || 'zh').toLowerCase();
  if (l === 'en') return 'en-US';
  if (l === 'ja') return 'ja-JP';
  if (l === 'ko') return 'ko-KR';
  if (l === 'es') return 'es-ES';
  if (l === 'ru') return 'ru-RU';
  if (l === 'zh-tw' || l === 'zh_hant') return 'zh-TW';
  return 'zh-CN';
}

/**
 * Higher = better match for langPrefix (e.g. "zh", "en").
 * @param {{ name?: string, lang?: string, localService?: boolean }} v
 * @param {string} langPrefix 2-letter
 */
export function scoreVoice(v, langPrefix) {
  const lang = String((v && v.lang) || '').toLowerCase();
  const name = String((v && v.name) || '').toLowerCase();
  const pref = String(langPrefix || '').toLowerCase().slice(0, 2);
  if (!pref || !lang.startsWith(pref)) return -1;
  let s = 10;
  if (lang.toLowerCase().startsWith(pref + '-')) s += 3;
  if (/neural|natural|online|premium|enhanced|neural hd/.test(name)) s += 50;
  if (
    /xiaoxiao|yunxi|yunyang|yunjian|xiaoyi|nanami|keita|sunhi|injoon|elvira|alonso|google|microsoft|samantha|daniel|kyoko|yuna/.test(
      name
    )
  ) {
    s += 12;
  }
  // Edge/Chrome often expose cloud neural as !localService
  if (v && v.localService === false) s += 8;
  return s;
}

/**
 * @param {Array<{ name?: string, lang?: string, localService?: boolean }>} voices
 * @param {string} langTag e.g. zh-CN
 * @param {string} [preferredName] exact voice.name from settings; empty = auto
 */
export function pickBestVoice(voices, langTag, preferredName) {
  const list = Array.isArray(voices) ? voices : [];
  const want = String(preferredName || '').trim();
  if (want) {
    const hit = list.find((v) => v && v.name === want);
    if (hit) return hit;
  }
  const tag = String(langTag || 'zh-CN');
  const prefix = tag.slice(0, 2).toLowerCase();
  let best = null;
  let bestS = -1;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    let s = scoreVoice(v, prefix);
    if (s < 0) continue;
    const vl = String((v && v.lang) || '').toLowerCase();
    if (vl === tag.toLowerCase()) s += 8;
    else if (vl.startsWith(tag.toLowerCase().slice(0, 5))) s += 4;
    if (s > bestS) {
      bestS = s;
      best = v;
    }
  }
  return best;
}
