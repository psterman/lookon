/**
 * Forum site registry — the single source of truth for supported forums.
 *
 * Classic script (content scripts + sidepanel) and ES-module side-effect
 * import (service worker) both land here. No DOM, no chrome.* APIs: every
 * consumer (background registration, page adapter, sidepanel routing,
 * settings) derives hosts / origins / matches from this table instead of
 * restating them.
 *
 * Adding a forum = one entry here + one adapter in forum-vdir-parse.js +
 * manifest host_permissions. Nothing else should hard-code a forum host.
 */
(function (root) {
  'use strict';

  const ENABLED_KEY = 'lookon_forum_vdir_enabled';
  /** Per-site overrides: { [siteId]: boolean }. Absent = follow global. */
  const SITE_ENABLED_KEY = 'lookon_forum_site_enabled_v1';

  const SITES = Object.freeze([
    Object.freeze({
      id: 'hipda',
      label: 'HiPDA / 4d4y',
      engine: 'discuz',
      // A site may own several host suffixes; they share one identity and
      // one reading-state namespace (hipda.com and 4d4y.com are one forum).
      hostSuffixes: Object.freeze(['hipda.com', '4d4y.com']),
      origins: Object.freeze([
        'https://www.hipda.com/*',
        'https://hipda.com/*',
        'https://*.hipda.com/*',
        'https://www.4d4y.com/*',
        'https://4d4y.com/*',
        'https://*.4d4y.com/*',
      ]),
      capabilities: Object.freeze({
        boards: true, search: true, socialActions: true, ratings: true,
        nodes: false, memberPages: true, apiPreview: false, hotSource: 'personal',
      }),
    }),
    Object.freeze({
      id: 'v2ex',
      label: 'V2EX',
      engine: 'v2ex',
      hostSuffixes: Object.freeze(['v2ex.com']),
      origins: Object.freeze([
        'https://*.v2ex.com/*',
        'https://v2ex.com/*',
      ]),
      capabilities: Object.freeze({
        boards: false, search: false, socialActions: false, ratings: false,
        nodes: true, memberPages: true, apiPreview: true, hotSource: 'public-api',
      }),
    }),
    Object.freeze({
      id: 'xiaohongshu',
      label: '小红书',
      engine: 'xiaohongshu',
      hostSuffixes: Object.freeze(['xiaohongshu.com']),
      origins: Object.freeze([
        'https://*.xiaohongshu.com/*',
        'https://xiaohongshu.com/*',
      ]),
      capabilities: Object.freeze({
        boards: false, search: true, socialActions: false, ratings: false,
        nodes: false, memberPages: true, apiPreview: false, hotSource: 'personal', cards: true,
      }),
    }),
    Object.freeze({
      id: 'linuxdo',
      label: 'LinuxDo',
      engine: 'discourse',
      // Host is in required host_permissions for this build; default on
      // (explicit per-site false still disables). Was opt-in defaultEnabled:false
      // which left linux.do with no injection and an empty sidepanel.
      hostSuffixes: Object.freeze(['linux.do']),
      origins: Object.freeze([
        'https://linux.do/*',
        'https://www.linux.do/*',
        'https://*.linux.do/*',
      ]),
      capabilities: Object.freeze({
        boards: true, search: false, socialActions: false, ratings: false,
        nodes: false, memberPages: false, apiPreview: true, hotSource: 'likes',
      }),
    }),
  ]);

  const BY_ID = Object.freeze(Object.fromEntries(SITES.map((s) => [s.id, s])));

  /** Legacy snapshot/profile ids that must keep resolving. */
  const ID_ALIASES = Object.freeze({ discuz: 'hipda' });

  function normalizeSiteId(id) {
    const raw = String(id || '').trim().toLowerCase();
    const canonical = ID_ALIASES[raw] || raw;
    return BY_ID[canonical] ? canonical : '';
  }

  function siteById(id) {
    const canonical = normalizeSiteId(id);
    return canonical ? BY_ID[canonical] : null;
  }

  function hostMatchesSuffix(hostname, suffix) {
    const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
    return host === suffix || host.endsWith(`.${suffix}`);
  }

  function siteForHost(hostname) {
    for (const site of SITES) {
      if (site.hostSuffixes.some((suffix) => hostMatchesSuffix(hostname, suffix))) return site;
    }
    return null;
  }

  function siteForUrl(url) {
    try {
      return siteForHost(new URL(String(url || '')).hostname);
    } catch {
      return null;
    }
  }

  function isForumHost(hostname) {
    return !!siteForHost(hostname);
  }

  function allOrigins() {
    return SITES.flatMap((s) => [...s.origins]);
  }

  /** chrome.scripting registerContentScripts matches (https only). */
  function allMatches() {
    return allOrigins();
  }

  /** chrome.tabs.query url patterns (scheme-agnostic, as before). */
  function allTabUrlPatterns() {
    return allOrigins().map((o) => o.replace(/^https:/, '*:'));
  }

  function originsForSite(id) {
    const site = siteById(id);
    return site ? [...site.origins] : [];
  }

  /**
   * Reading-state key. Always site-qualified so identical topic ids on
   * different forums never share read/resume/star state.
   */
  function topicKey(siteId, topicId) {
    const site = normalizeSiteId(siteId) || String(siteId || '').trim().toLowerCase();
    return `${site}:${String(topicId || '')}`;
  }

  function parseTopicKey(key) {
    const raw = String(key || '');
    const at = raw.indexOf(':');
    if (at <= 0) return null;
    const siteId = normalizeSiteId(raw.slice(0, at));
    if (!siteId) return null;
    return { siteId, topicId: raw.slice(at + 1) };
  }

  /**
   * Map a legacy state key to its canonical topicKey.
   * Legacy shapes: bare tid (pre-multi-forum, always HiPDA) and
   * `host:tid` (hipda.com / 4d4y.com / www.v2ex.com …).
   * Returns '' when the key cannot be attributed to a known site.
   */
  function canonicalTopicKey(key) {
    const raw = String(key || '').trim();
    if (!raw) return '';
    const parsed = parseTopicKey(raw);
    if (parsed) return topicKey(parsed.siteId, parsed.topicId);
    const at = raw.indexOf(':');
    if (at > 0) {
      const site = siteForHost(raw.slice(0, at));
      if (site) return topicKey(site.id, raw.slice(at + 1));
      return '';
    }
    // Bare legacy tid: written before V2EX existed, so it is HiPDA's.
    return topicKey('hipda', raw);
  }

  /**
   * Global switch is the master; a per-site entry can only turn a site
   * off (or back on) while the master is on. `prefs` is the raw storage
   * slice: { [ENABLED_KEY]: boolean|undefined, [SITE_ENABLED_KEY]: object }.
   * Sites with `defaultEnabled: false` stay off until the per-site map
   * explicitly sets them true (LinuxDo and future opt-in forums).
   */
  function isSiteEnabled(prefs, siteId) {
    const id = normalizeSiteId(siteId);
    if (!id) return false;
    if (prefs && prefs[ENABLED_KEY] === false) return false;
    const site = BY_ID[id];
    const perSite = prefs && prefs[SITE_ENABLED_KEY];
    const explicit =
      perSite && typeof perSite === 'object' && Object.prototype.hasOwnProperty.call(perSite, id)
        ? perSite[id]
        : undefined;
    if (explicit === false) return false;
    if (explicit === true) return true;
    if (site && site.defaultEnabled === false) return false;
    return true;
  }

  root.LookonForumSites = Object.freeze({
    ENABLED_KEY,
    SITE_ENABLED_KEY,
    SITES,
    BY_ID,
    normalizeSiteId,
    siteById,
    siteForHost,
    siteForUrl,
    isForumHost,
    allOrigins,
    allMatches,
    allTabUrlPatterns,
    originsForSite,
    topicKey,
    parseTopicKey,
    canonicalTopicKey,
    isSiteEnabled,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
