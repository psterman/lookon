/**
 * Phase 2 — privacy copy helpers. Prefer i18n `t(key)`; fall back to zh/en packs.
 * Keep confirm UI short: one line, not a disclosure wall.
 */

import { CONTENT_SCOPE, PROCESSING } from './request-privacy.js';

export const ZH = Object.freeze({
  privacyCancelled: '已取消发送',
  privacyChipLocal: '{provider} · 本机 · {storage}',
  privacyChipCloud: '{provider} · {scopeVerb} · {storage}',
  privacyChipPublic: '{provider} · {scopeVerb} · {storage}',
  privacyScopePage: '网页',
  privacyScopeSelection: '选区',
  privacyScopePrompt: '提问',
  privacyScopeTranscript: '字幕',
  privacyScopeSubtitle: '字幕',
  privacyScopeLocalFile: '本机文件',
  privacyScopeHistory: '历史引用',
  privacyScopeMixed: '组合内容',
  privacyStorageLocal: '本机保存',
  privacyStorageSynced: '已同步',
  privacyStorageUnknown: '存储未确认',
  privacyDetailChannel: '通道',
  privacyDetailMode: '处理',
  privacyDetailModeLocal: '本机',
  privacyDetailModeCloud: '云端 AI',
  privacyDetailModePublic: '公共通道',
  privacyDetailScope: '内容',
  privacyDetailLookon: '过目服务器',
  privacyDetailLookonYes: '已回传过目站',
  privacyDetailLookonNo: '未发往过目服务器',
  privacyDetailStorage: '存储',
  privacyDetailStorageBody: '对话保存在本机。云端通道只会收到完成本次回答所需的内容。',
  privacyDetailPolicy: '隐私政策',
  privacyConfirmTitle: '确认发送',
  privacyConfirmSub: '只问一次，可记住',
  privacyConfirmLine: '发往 {provider} · {scopeVerb} · {storage}',
  privacyConfirmRemember: '下次不再问',
  privacyConfirmContinue: '继续',
  privacyConfirmCancel: '取消',
  privacyFallbackTitle: '改用公共通道？',
  privacyFallbackSub: '当前通道暂不可用',
  privacyFallbackBody: '「{from}」暂不可用，是否改用「{to}」？',
  privacyOutcomeCancelled: '已取消',
  privacyOutcomeFailed: '未完成',
  // Kept for older keys / tests that still reference labels
  privacyConfirmTarget: '发送目标',
  privacyConfirmScope: '内容',
  privacyConfirmStorage: '存储',
  privacyConfirmDetails: '详情',
  privacyDetailPageSource: '页面',
  privacyDetailTransport: '传输',
  privacyDetailTransportLocal: '本机',
  privacyDetailTransportPublic: '公共 API',
  privacyDetailTransportCloud: '云端 API',
  privacyPageSourceTab: '当前标签页',
});

export const EN = Object.freeze({
  privacyCancelled: 'Send cancelled',
  privacyChipLocal: '{provider} · on device · {storage}',
  privacyChipCloud: '{provider} · {scopeVerb} · {storage}',
  privacyChipPublic: '{provider} · {scopeVerb} · {storage}',
  privacyScopePage: 'page',
  privacyScopeSelection: 'selection',
  privacyScopePrompt: 'prompt',
  privacyScopeTranscript: 'transcript',
  privacyScopeSubtitle: 'subtitles',
  privacyScopeLocalFile: 'local file',
  privacyScopeHistory: 'history',
  privacyScopeMixed: 'mixed',
  privacyStorageLocal: 'on device',
  privacyStorageSynced: 'synced',
  privacyStorageUnknown: 'unconfirmed',
  privacyDetailChannel: 'Channel',
  privacyDetailMode: 'Runs',
  privacyDetailModeLocal: 'On device',
  privacyDetailModeCloud: 'Cloud AI',
  privacyDetailModePublic: 'Public channel',
  privacyDetailScope: 'Content',
  privacyDetailLookon: 'Lookon servers',
  privacyDetailLookonYes: 'Bridged to Lookon site',
  privacyDetailLookonNo: 'Not sent to Lookon',
  privacyDetailStorage: 'Storage',
  privacyDetailStorageBody: 'Chats stay on this device. Cloud channels only get what this answer needs.',
  privacyDetailPolicy: 'Privacy policy',
  privacyConfirmTitle: 'Confirm send',
  privacyConfirmSub: 'Asked once — you can remember',
  privacyConfirmLine: 'To {provider} · {scopeVerb} · {storage}',
  privacyConfirmRemember: 'Don’t ask again',
  privacyConfirmContinue: 'Continue',
  privacyConfirmCancel: 'Cancel',
  privacyFallbackTitle: 'Use a public channel?',
  privacyFallbackSub: 'Current channel unavailable',
  privacyFallbackBody: '“{from}” is unavailable. Continue with “{to}”?',
  privacyOutcomeCancelled: 'Cancelled',
  privacyOutcomeFailed: 'Failed',
  privacyConfirmTarget: 'Destination',
  privacyConfirmScope: 'Content',
  privacyConfirmStorage: 'Storage',
  privacyConfirmDetails: 'Details',
  privacyDetailPageSource: 'Page',
  privacyDetailTransport: 'Transport',
  privacyDetailTransportLocal: 'On device',
  privacyDetailTransportPublic: 'Public API',
  privacyDetailTransportCloud: 'Cloud API',
  privacyPageSourceTab: 'Current tab',
});

/**
 * @param {(key: string, vars?: Record<string, string|number>) => string} [t]
 * @param {'zh'|'en'} [lang]
 */
export function makePrivacyT(t, lang = 'zh') {
  const pack = lang === 'en' ? EN : ZH;
  return (key, vars) => {
    let s;
    if (typeof t === 'function') {
      const v = t(key, vars);
      if (v != null && String(v) !== '' && String(v) !== key) return String(v);
    }
    s = pack[key] != null ? String(pack[key]) : key;
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach((k) => {
        s = s.split(`{${k}}`).join(String(vars[k]));
      });
    }
    return s;
  };
}

/** @param {string} scope */
export function scopeVerbKey(scope) {
  switch (scope) {
    case CONTENT_SCOPE.PAGE:
      return 'privacyScopePage';
    case CONTENT_SCOPE.SELECTION:
      return 'privacyScopeSelection';
    case CONTENT_SCOPE.PROMPT:
      return 'privacyScopePrompt';
    case CONTENT_SCOPE.TRANSCRIPT:
      return 'privacyScopeTranscript';
    case CONTENT_SCOPE.SUBTITLE:
      return 'privacyScopeSubtitle';
    case CONTENT_SCOPE.LOCAL_FILE:
      return 'privacyScopeLocalFile';
    case CONTENT_SCOPE.HISTORY:
      return 'privacyScopeHistory';
    case CONTENT_SCOPE.MIXED:
      return 'privacyScopeMixed';
    default:
      return 'privacyScopePrompt';
  }
}

/** @param {string} syncState */
export function storageShortKey(syncState) {
  if (syncState === 'synced') return 'privacyStorageSynced';
  if (syncState === 'unknown') return 'privacyStorageUnknown';
  return 'privacyStorageLocal';
}

/**
 * One-line chip text.
 * @param {object} privacy
 * @param {(key: string, vars?: object) => string} tr
 * @param {'ok'|'cancelled'|'failed'} [outcome]
 */
export function privacyChipText(privacy, tr, outcome = 'ok') {
  const provider = String(privacy?.providerLabel || privacy?.destinationLabel || 'AI');
  const scopeVerb = tr(scopeVerbKey(privacy?.contentScope));
  const storage = tr(storageShortKey(privacy?.syncState || privacy?.storageState));
  let line;
  if (privacy?.processingMode === PROCESSING.LOCAL) {
    line = tr('privacyChipLocal', { provider, scopeVerb, storage });
  } else if (privacy?.processingMode === PROCESSING.PUBLIC) {
    line = tr('privacyChipPublic', { provider, scopeVerb, storage });
  } else {
    line = tr('privacyChipCloud', { provider, scopeVerb, storage });
  }
  if (outcome === 'cancelled') line = `${line} · ${tr('privacyOutcomeCancelled')}`;
  if (outcome === 'failed') line = `${line} · ${tr('privacyOutcomeFailed')}`;
  return line;
}

/**
 * Compact detail rows for chip expand only (not confirm sheet).
 * @param {object} privacy
 * @param {(key: string, vars?: object) => string} tr
 * @returns {{ label: string, value: string }[]}
 */
export function privacyDetailRows(privacy, tr) {
  const modeKey =
    privacy?.processingMode === PROCESSING.LOCAL
      ? 'privacyDetailModeLocal'
      : privacy?.processingMode === PROCESSING.PUBLIC
        ? 'privacyDetailModePublic'
        : 'privacyDetailModeCloud';

  return [
    { label: tr('privacyDetailChannel'), value: String(privacy?.providerLabel || '') },
    { label: tr('privacyDetailMode'), value: tr(modeKey) },
    { label: tr('privacyDetailScope'), value: tr(scopeVerbKey(privacy?.contentScope)) },
    {
      label: tr('privacyDetailLookon'),
      value: privacy?.sentToLookonServer ? tr('privacyDetailLookonYes') : tr('privacyDetailLookonNo'),
    },
  ];
}

/**
 * Confirm sheet summary — one short line.
 * @param {object} privacy
 * @param {(key: string, vars?: object) => string} tr
 */
export function privacyConfirmSummary(privacy, tr) {
  const provider = String(privacy?.destinationLabel || privacy?.providerLabel || '');
  const scope = tr(scopeVerbKey(privacy?.contentScope));
  const storage = tr(storageShortKey(privacy?.syncState || privacy?.storageState));
  return {
    target: provider,
    scope,
    storage,
    line: tr('privacyConfirmLine', { provider, scopeVerb: scope, storage }),
  };
}

export const PRIVACY_COPY_KEYS = Object.keys(ZH);

export default {
  makePrivacyT,
  scopeVerbKey,
  storageShortKey,
  privacyChipText,
  privacyDetailRows,
  privacyConfirmSummary,
  PRIVACY_COPY_KEYS,
  ZH,
  EN,
};
