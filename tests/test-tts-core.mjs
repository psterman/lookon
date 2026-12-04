import assert from 'node:assert/strict';
import {
  ttsLangTag,
  scoreVoice,
  pickBestVoice,
  TTS_VOICE_PREF_KEY,
  TTS_AUTO_KEY,
  TTS_RATE_KEY,
  ttsAutoEnabled,
  ttsRateValue,
} from '../src/shared/tts-core.js';

assert.equal(TTS_VOICE_PREF_KEY, 'lookon_tts_voice');
assert.equal(TTS_AUTO_KEY, 'lookon_tts_auto');
assert.equal(TTS_RATE_KEY, 'lookon_tts_rate');
assert.equal(ttsRateValue(1.6), 1.6);
assert.equal(ttsRateValue(0.4), 0.5);
assert.equal(ttsAutoEnabled(undefined), false);
assert.equal(ttsAutoEnabled(true), true);
assert.equal(ttsAutoEnabled(false), false);
assert.equal(ttsLangTag('zh'), 'zh-CN');
assert.equal(ttsLangTag('en'), 'en-US');
assert.equal(ttsLangTag('ja'), 'ja-JP');
assert.equal(ttsLangTag('ko'), 'ko-KR');
assert.equal(ttsLangTag('es'), 'es-ES');

assert.ok(scoreVoice({ name: 'Microsoft Xiaoxiao Online (Natural)', lang: 'zh-CN' }, 'zh') >
  scoreVoice({ name: 'Microsoft Huihui', lang: 'zh-CN' }, 'zh'));
assert.equal(scoreVoice({ name: 'Samantha', lang: 'en-US' }, 'zh'), -1);

const voices = [
  { name: 'Microsoft Huihui', lang: 'zh-CN', localService: true },
  { name: 'Microsoft Xiaoxiao Online (Natural)', lang: 'zh-CN', localService: false },
  { name: 'Google US English', lang: 'en-US', localService: false },
  { name: 'Kyoko', lang: 'ja-JP', localService: true },
];
assert.equal(pickBestVoice(voices, 'zh-CN').name, 'Microsoft Xiaoxiao Online (Natural)');
assert.equal(pickBestVoice(voices, 'zh-CN', 'Microsoft Huihui').name, 'Microsoft Huihui');
assert.equal(pickBestVoice(voices, 'en-US').name, 'Google US English');
assert.equal(pickBestVoice(voices, 'ja-JP').name, 'Kyoko');
assert.equal(pickBestVoice([], 'zh-CN'), null);

console.log('lookon tts-core: ok');
