/**
 * Hot-topic briefing, split by route — compliance is structural, not a label.
 *
 * - public-api (V2EX): hot data comes from the official public API, so a
 *   briefing may be shared publicly.
 * - personal (4D4Y/HiPDA): no official API. Hot items only ever come from
 *   threads already visible in the user's own logged-in page snapshot.
 *   Briefing is personal, local-first, incremental; shareText() refuses.
 *   No background scraping, no permission bypass, no public aggregation.
 */
(function (root) {
  'use strict';
  function heat(t) {
    return Number(t?.thanks || t?.likes || t?.votes || 0) * 10
      + Number(t?.replies ?? t?.replyCount ?? 0);
  }
  function briefing(rows, { hotSource = 'personal', prev = null, limit = 10 } = {}) {
    const shareable = hotSource === 'public-api';
    const hasBaseline = !!(prev && typeof prev === 'object' && Object.keys(prev).length);
    const prevMap = hasBaseline ? prev : {};
    const seen = new Set();
    const items = (Array.isArray(rows) ? rows : [])
      .filter((t) => {
        if (!t || t.tid == null || !t.title || t.isGrave || (t.tags || []).includes?.('grave')) return false;
        const title = String(t.title).trim();
        // Skip pager / rank crumbs that leak in as titles (e.g. search「新 1」).
        if (!title || /^\d{1,3}$/.test(title)) return false;
        const id = String(t.tid);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((t) => {
        const replies = Number(t.replies ?? t.replyCount ?? 0);
        const before = prevMap[String(t.tid)];
        return {
          tid: String(t.tid), title: String(t.title), url: String(t.url || ''),
          replies, heat: heat(t),
          isNew: before == null,
          replyDelta: before == null ? replies : Math.max(0, replies - Number(before || 0)),
        };
      })
      .filter((i) => hasBaseline && i.replyDelta > 0)
      .sort((a, b) => (b.replyDelta - a.replyDelta) || (b.heat - a.heat))
      .slice(0, limit);
    return {
      scope: shareable ? 'public' : 'personal',
      shareable,
      items,
      firstRun: !hasBaseline,
      newCount: items.filter((i) => i.isNew).length,
      risingCount: items.filter((i) => i.replyDelta > 0).length,
      // Next incremental baseline: tid -> replies, stored locally only.
      baseline: Object.fromEntries((Array.isArray(rows) ? rows : []).filter((t) => t?.tid != null).map((t) => [String(t.tid), Number(t.replies ?? t.replyCount ?? 0)])),
    };
  }
  function shareText(brief, siteLabel = '') {
    if (!brief?.shareable) return '';
    const lines = brief.items.map((i, n) => `${n + 1}. ${i.title}（回 ${i.replies}）${i.url ? `\n${i.url}` : ''}`);
    return `${siteLabel} 热点简报\n${lines.join('\n')}`;
  }
  root.LookonForumHot = { briefing, shareText };
})(typeof globalThis !== 'undefined' ? globalThis : this);
