/**
 * Retention reminders derived from the user's own data — no push, no server.
 * Inputs are what the sidebar already has: identity, wall metrics, thread
 * rows with read/later/newReplies/mentions. Output is a short list the
 * sidebar shows on open; every item is an unfinished thing the user owns.
 */
(function (root) {
  'use strict';
  function derive({ identity = null, wall = null, threads = [], prevWall = null } = {}) {
    const me = String(identity?.username || '').toLowerCase();
    const rows = Array.isArray(threads) ? threads : [];
    const out = [];
    const unread = (wall?.metrics || []).find((m) => /未读|Unread/i.test(m.label));
    if (unread && Number(String(unread.value).replace(/,/g, '')) > 0) {
      out.push({ kind: 'notify', label: `未读提醒 ${unread.value}`, href: unread.href || '', count: Number(String(unread.value).replace(/,/g, '')) });
    }
    const laterUpdated = rows.filter((t) => t.later && Number(t.newReplies) > 0);
    if (laterUpdated.length) {
      out.push({ kind: 'later-update', label: `稍后阅读有新回复 ${laterUpdated.length} 帖`, count: laterUpdated.length, filterId: 'later' });
    }
    if (me) {
      const mentions = rows.filter((t) => (t.mentions || []).some((m) => String(m).toLowerCase() === me)
        && String(t.author || t.authorName || '').toLowerCase() !== me);
      if (mentions.length) {
        out.push({ kind: 'mention', label: `有人 @ 你 ${mentions.length} 处`, count: mentions.length, tid: String(mentions[0].tid || ''), floor: mentions[0].floor || null });
      }
      const quotedMe = rows.filter((t) => t.quotesMe);
      if (quotedMe.length) {
        out.push({ kind: 'quote-me', label: `你的楼层被引用 ${quotedMe.length} 次`, count: quotedMe.length, tid: String(quotedMe[0].tid || ''), floor: quotedMe[0].floor || null });
      }
    }
    if (me) {
      const thanked = rows.filter((t) => String(t.author || t.authorName || '').toLowerCase() === me && Number(t.likes || t.thanks) > 0);
      const total = thanked.reduce((sum, t) => sum + Number(t.likes || t.thanks), 0);
      if (total > 0) out.push({ kind: 'thanks-me', label: `你的楼层收到感谢 ${total}`, count: total });
    }
    // Following / favorite-node deltas vs last visit baseline.
    const metricVal = (w, re) => Number(String((w?.metrics || []).find((m) => re.test(m.label))?.value || '0').replace(/,/g, ''));
    if (prevWall) {
      const followDelta = metricVal(wall, /关注|Following/i) - metricVal(prevWall, /关注|Following/i);
      if (followDelta > 0) out.push({ kind: 'following', label: `特别关注有新动态 +${followDelta}`, count: followDelta });
      const nodeDelta = metricVal(wall, /节点|Nodes/i) - metricVal(prevWall, /节点|Nodes/i);
      if (nodeDelta !== 0) out.push({ kind: 'fav-nodes', label: `收藏节点变化 ${nodeDelta > 0 ? '+' : ''}${nodeDelta}`, count: Math.abs(nodeDelta) });
    }
    const partial = rows.filter((t) => t.read === 'partial' && Number(t.newReplies) > 0 && !t.later);
    if (partial.length) {
      out.push({ kind: 'resume', label: `读到一半的帖子更新了 ${partial.length} 帖`, count: partial.length });
    }
    return out;
  }
  root.LookonForumReminders = { derive };
})(typeof globalThis !== 'undefined' ? globalThis : this);
