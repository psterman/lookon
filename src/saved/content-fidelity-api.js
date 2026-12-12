/**
 * ESM named exports over LookonContentFidelity (classic IIFE in content-fidelity.js).
 */
import './content-fidelity.js';

const F = () => globalThis.LookonContentFidelity;

export const MAX_CONTENT_CHARS = 2_000_000;
export const QUALITY_STATS_KEY = 'lookon_content_fidelity_stats';

export function pickBetterContent(...args) {
  return F().pickBetterContent(...args);
}
export function pickBetterContentText(...args) {
  return F().pickBetterContentText(...args);
}
export function resolveUserExternalId(...args) {
  return F().resolveUserExternalId(...args);
}
export function looksLikeNativeMessageId(...args) {
  return F().looksLikeNativeMessageId(...args);
}
export function isPrefixCompletion(...args) {
  return F().isPrefixCompletion(...args);
}
export function legacyAliasConfirmsSameAnswer(...args) {
  return F().legacyAliasConfirmsSameAnswer(...args);
}
export function shouldReplaceMessageContent(...args) {
  return F().shouldReplaceMessageContent(...args);
}
export function enrichMessageMeta(...args) {
  return F().enrichMessageMeta(...args);
}
export function resolveAssistantExternalId(...args) {
  return F().resolveAssistantExternalId(...args);
}
export function assistantIdAliases(...args) {
  return F().assistantIdAliases(...args);
}
export function capContent(...args) {
  return F().capContent(...args);
}
export function mergeMessageMeta(...args) {
  return F().mergeMessageMeta(...args);
}
export function allowClearAllMessages(...args) {
  return F().allowClearAllMessages(...args);
}
export function bumpQualityStat(...args) {
  return F().bumpQualityStat(...args);
}
export function getQualityStats(...args) {
  return F().getQualityStats(...args);
}
export function resetQualityStats(...args) {
  return F().resetQualityStats(...args);
}
export function inferContentFeatures(...args) {
  return F().inferContentFeatures(...args);
}
export function inferContentCompleteness(...args) {
  return F().inferContentCompleteness(...args);
}
export function inferContentFormat(...args) {
  return F().inferContentFormat(...args);
}
export function inferContentSource(...args) {
  return F().inferContentSource(...args);
}
export function textsBasicallySame(...args) {
  return F().textsBasicallySame(...args);
}
