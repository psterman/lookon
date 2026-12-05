/**
 * Phase 2 — pure request privacy state (no DOM, no chrome APIs).
 * Input is assembled by ask(); this module only classifies.
 */

export const PROCESSING = Object.freeze({
  LOCAL: 'local',
  CLOUD: 'cloud',
  PUBLIC: 'public',
});

export const CONTENT_SCOPE = Object.freeze({
  MIXED: 'mixed',
  TRANSCRIPT: 'transcript',
  SELECTION: 'selection',
  LOCAL_FILE: 'local_file',
  HISTORY: 'history',
  PROMPT: 'prompt',
  PAGE: 'page',
  SUBTITLE: 'subtitle',
});

/** Built-in short labels; UI may override via providerLabel. */
export const DEFAULT_PROVIDER_LABELS = Object.freeze({
  kilo: 'Kilo 公共',
  pollinations: '波利公共',
  chrome_ai: 'Gemini 本机',
  raccoon: '商汤',
  workbuddy: 'WorkBuddy',
  opencode_zen: 'OpenCode',
  kimi_web: 'Kimi 会员',
});

/**
 * @param {string} providerId
 * @returns {'local'|'cloud'|'public'}
 */
export function processingModeFor(providerId) {
  const id = String(providerId || '').trim();
  if (id === 'chrome_ai') return PROCESSING.LOCAL;
  if (id === 'kilo' || id === 'pollinations') return PROCESSING.PUBLIC;
  return PROCESSING.CLOUD;
}

/**
 * @param {string} providerId
 * @returns {string}
 */
export function defaultProviderLabel(providerId) {
  const id = String(providerId || '').trim();
  return DEFAULT_PROVIDER_LABELS[id] || id || 'AI';
}

/**
 * contentScope priority:
 * mixed > transcript/subtitle > selection > local_file > history > prompt > page
 *
 * @param {{
 *   selectionText?: string,
 *   groundPage?: boolean,
 *   freeAsk?: boolean,
 *   transcript?: boolean,
 *   biliTranscript?: boolean,
 *   ytTranscript?: boolean,
 *   openvidTranscript?: boolean,
 *   quoteFiles?: unknown[],
 *   quoteTabs?: unknown[],
 *   fromMemory?: boolean,
 *   historyQuote?: boolean,
 *   images?: unknown[],
 * }} input
 * @returns {string}
 */
export function resolveContentScope(input = {}) {
  const selection = !!String(input.selectionText || '').trim();
  const transcript = !!(
    input.transcript ||
    input.biliTranscript ||
    input.ytTranscript ||
    input.openvidTranscript
  );
  const subtitle = !!input.subtitle;
  const localFile = Array.isArray(input.quoteFiles) && input.quoteFiles.length > 0;
  const history = !!(input.fromMemory || input.historyQuote);
  const tabQuote = Array.isArray(input.quoteTabs) && input.quoteTabs.length > 0;
  const images = Array.isArray(input.images) && input.images.length > 0;
  const freeAsk = !!input.freeAsk;
  const groundPage = input.groundPage != null ? !!input.groundPage : !freeAsk;

  /** @type {string[]} */
  const hits = [];
  if (transcript || subtitle) hits.push(transcript ? CONTENT_SCOPE.TRANSCRIPT : CONTENT_SCOPE.SUBTITLE);
  if (selection) hits.push(CONTENT_SCOPE.SELECTION);
  if (localFile) hits.push(CONTENT_SCOPE.LOCAL_FILE);
  if (history) hits.push(CONTENT_SCOPE.HISTORY);
  if (tabQuote || (groundPage && !selection && !transcript && !localFile && !history && !freeAsk)) {
    hits.push(CONTENT_SCOPE.PAGE);
  }
  if (images && !hits.length) hits.push(CONTENT_SCOPE.PROMPT);
  if (freeAsk && !hits.length) hits.push(CONTENT_SCOPE.PROMPT);
  if (!hits.length && groundPage) hits.push(CONTENT_SCOPE.PAGE);
  if (!hits.length) hits.push(CONTENT_SCOPE.PROMPT);

  const unique = [...new Set(hits)];
  if (unique.length > 1) return CONTENT_SCOPE.MIXED;
  return unique[0];
}

/**
 * Map resolveStorageBadge → syncState used in privacy chip.
 * @param {'local'|'synced'|'unconfirmed'|string} badge
 * @returns {'local'|'synced'|'unknown'}
 */
export function syncStateFromBadge(badge) {
  const b = String(badge || '').trim();
  if (b === 'synced') return 'synced';
  if (b === 'unconfirmed') return 'unknown';
  return 'local';
}

/**
 * Ack key by processing mode — one consent covers the whole tier.
 * Local models share `mode:local` (and normally never prompt).
 * Cloud: Kimi / 商汤 / WorkBuddy / … once. Public: Kilo / 波利 once.
 * @param {string} providerIdOrMode — provider id or already a mode string
 * @param {string} [_contentScope] — ignored; kept for call-site compatibility
 */
export function privacyAckKey(providerIdOrMode, _contentScope) {
  const raw = String(providerIdOrMode || '').trim();
  if (raw.startsWith('mode:')) return raw;
  if (raw === PROCESSING.LOCAL || raw === PROCESSING.CLOUD || raw === PROCESSING.PUBLIC) {
    return `mode:${raw}`;
  }
  return `mode:${processingModeFor(raw)}`;
}

/**
 * Potential first-time confirm triggers (storage checked separately).
 * Local tier never prompts. Cloud / public each prompt at most once per mode.
 * @param {object} privacy
 * @param {{ prevProviderId?: string, isAuto?: boolean, autoFollowConsented?: boolean, isPublicFallback?: boolean }} [ctx]
 * @returns {string[]}
 */
export function collectConfirmTriggers(privacy, ctx = {}) {
  /** @type {string[]} */
  const reasons = [];
  const mode = privacy?.processingMode;

  if (ctx.isAuto && !ctx.autoFollowConsented) {
    reasons.push('auto_follow');
  }
  if (ctx.isPublicFallback) {
    reasons.push('public_fallback');
  }
  // On-device models: no interrupt — one tier, already local.
  if (mode === PROCESSING.LOCAL) {
    return [...new Set(reasons)];
  }
  if (mode === PROCESSING.CLOUD) {
    reasons.push('cloud_provider');
  }
  if (mode === PROCESSING.PUBLIC) {
    reasons.push('public_channel');
  }
  return [...new Set(reasons)];
}

/**
 * @param {{
 *   providerId?: string,
 *   providerLabel?: string,
 *   requestedProviderId?: string,
 *   actualProviderId?: string,
 *   prevProviderId?: string,
 *   selectionText?: string,
 *   groundPage?: boolean,
 *   freeAsk?: boolean,
 *   transcript?: boolean,
 *   biliTranscript?: boolean,
 *   ytTranscript?: boolean,
 *   openvidTranscript?: boolean,
 *   subtitle?: boolean,
 *   quoteFiles?: unknown[],
 *   quoteTabs?: unknown[],
 *   fromMemory?: boolean,
 *   historyQuote?: boolean,
 *   images?: unknown[],
 *   portalBridge?: boolean,
 *   sentToLookonServer?: boolean,
 *   vaultSyncStatus?: string,
 *   vaultSyncProbeFailed?: boolean,
 *   storageBadge?: string,
 *   isAuto?: boolean,
 *   autoFollowConsented?: boolean,
 *   isPublicFallback?: boolean,
 *   pageSourceLabel?: string,
 * }} input
 */
export function buildRequestPrivacy(input = {}) {
  const requestedProviderId = String(
    input.requestedProviderId || input.providerId || '',
  ).trim();
  const actualProviderId = String(
    input.actualProviderId || input.providerId || requestedProviderId,
  ).trim();
  const providerId = actualProviderId || requestedProviderId;
  const processingMode = processingModeFor(providerId);
  const contentScope = resolveContentScope(input);
  const providerLabel =
    String(input.providerLabel || '').trim() || defaultProviderLabel(providerId);

  const storageBadge =
    input.storageBadge ||
    (input.vaultSyncProbeFailed
      ? 'unconfirmed'
      : String(input.vaultSyncStatus || '').toLowerCase() === 'synced'
        ? 'synced'
        : String(input.vaultSyncStatus || '').toLowerCase() === 'error' ||
            String(input.vaultSyncStatus || '').toLowerCase() === 'unknown'
          ? 'unconfirmed'
          : 'local');
  const syncState = syncStateFromBadge(storageBadge);
  const sentToLookonServer = !!input.sentToLookonServer || !!input.portalBridge;

  const transport =
    processingMode === PROCESSING.LOCAL
      ? 'on_device'
      : processingMode === PROCESSING.PUBLIC
        ? 'public_api'
        : 'provider_cloud';

  const pageSource = String(input.pageSourceLabel || '').trim() || 'current_tab';

  const triggers = collectConfirmTriggers(
    { processingMode, contentScope },
    {
      prevProviderId: input.prevProviderId,
      isAuto: !!input.isAuto,
      autoFollowConsented: !!input.autoFollowConsented,
      isPublicFallback: !!input.isPublicFallback,
    },
  );

  return {
    providerId,
    providerLabel,
    requestedProviderId: requestedProviderId || providerId,
    actualProviderId: providerId,
    processingMode,
    destinationLabel: providerLabel,
    contentScope,
    contentScopeLabel: contentScope, // copy layer localizes
    localStorage: true,
    syncState,
    storageState: syncState,
    sentToLookonServer,
    transport,
    pageSource,
    transmission: transport,
    confirmationTriggers: triggers,
    requiresConfirmation: triggers.length > 0, // refined by shouldConfirm + ack map
    ackKey: privacyAckKey(processingMode),
  };
}

/**
 * Whether UI should show the confirm sheet given remembered acks.
 * Local tier never confirms. Cloud / public: once per mode.
 * Auto-follow with consent already granted skips all confirms.
 * @param {ReturnType<typeof buildRequestPrivacy>} privacy
 * @param {Record<string, true>|Map<string, boolean>|null|undefined} ackMap
 * @param {{ isAuto?: boolean, autoFollowConsented?: boolean }} [ctx]
 */
export function shouldConfirm(privacy, ackMap, ctx = {}) {
  if (ctx.isAuto && ctx.autoFollowConsented) return false;
  if (ctx.isAuto && !ctx.autoFollowConsented) return true;
  if (!privacy) return false;
  if (privacy.processingMode === PROCESSING.LOCAL) return false;
  const triggers = Array.isArray(privacy.confirmationTriggers)
    ? privacy.confirmationTriggers
    : [];
  if (!triggers.length) return false;
  // Public failover still needs an explicit panel OK (separate sheet).
  if (triggers.includes('public_fallback')) return true;
  const key = privacy.ackKey || privacyAckKey(privacy.processingMode || privacy.providerId);
  if (ackMapHas(ackMap, key)) return false;
  return triggers.some((r) =>
    ['cloud_provider', 'public_channel', 'auto_follow'].includes(r),
  );
}

function ackMapHas(ackMap, key) {
  if (!ackMap || !key) return false;
  if (ackMap instanceof Map) return !!ackMap.get(key);
  return !!ackMap[key];
}

export default {
  PROCESSING,
  CONTENT_SCOPE,
  processingModeFor,
  defaultProviderLabel,
  resolveContentScope,
  syncStateFromBadge,
  privacyAckKey,
  collectConfirmTriggers,
  buildRequestPrivacy,
  shouldConfirm,
};
