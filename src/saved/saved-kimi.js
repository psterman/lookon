/** Experimental DOM adapter. No tokens, private APIs, or account inference. */
(() => {
  const ROOTS = ['.chat-content-item', '.segment'];
  const ANSWERS = ['.chat-content-item-assistant', '.segment-assistant'];
  const USERS = ['.chat-content-item-user', '.segment-user'];
  const CONTENT = '.markdown, .markdown-body, .markdown-container, .segment-content, .segment-content-box';

  /** Escape pipes so GFM table cells stay intact for md-lite. */
  function gfmCell(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .replace(/\|/g, '\\|')
      .trim();
  }

  /** HTML <table> → GFM pipe table (header + separator + rows). */
  function tableToGfm(table) {
    const rows = [];
    try {
      table.querySelectorAll('tr').forEach((tr) => {
        const cells = [...tr.querySelectorAll('th,td')].map((cell) =>
          gfmCell(cell.innerText || cell.textContent || ''),
        );
        if (cells.length) rows.push(cells);
      });
    } catch {
      return '';
    }
    if (!rows.length) return '';
    const width = Math.max(...rows.map((r) => r.length));
    const norm = rows.map((r) => {
      const out = r.slice();
      while (out.length < width) out.push('');
      return out;
    });
    const line = (cells) => `| ${cells.join(' | ')} |`;
    const header = norm[0];
    const sep = header.map(() => '---');
    const body = norm.slice(1);
    return `\n${[line(header), line(sep), ...body.map(line)].join('\n')}\n`;
  }

  function readable(node) {
    if (!node) return '';
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll('script,style,button,svg,canvas,video,audio,[data-lookon-saved],.lookon-saved-host')
        .forEach((n) => n.remove());
      // Replace tables with GFM before flattening — tab/newline alone loses the grid.
      copy.querySelectorAll('table').forEach((table) => {
        const md = tableToGfm(table);
        const holder = copy.ownerDocument.createElement('div');
        holder.textContent = md || String(table.innerText || table.textContent || '');
        table.replaceWith(holder);
      });
      copy.querySelectorAll('pre').forEach((n) => {
        n.textContent = '\n```\n' + n.textContent + '\n```\n';
      });
      copy.querySelectorAll('p,div,li,h1,h2,h3,blockquote,br').forEach((n) => {
        n.append('\n');
      });
      return (copy.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    } catch {
      return String(node.innerText || node.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
  }

  function matchesAny(node, selectors) {
    return selectors.some((sel) => {
      try {
        return node.matches?.(sel);
      } catch {
        return false;
      }
    });
  }

  function queryAll(doc, selectors) {
    const out = [];
    const seen = new Set();
    for (const sel of selectors) {
      doc.querySelectorAll(sel).forEach((node) => {
        if (seen.has(node)) return;
        seen.add(node);
        out.push(node);
      });
    }
    return out;
  }

  /** Prefer one markup family — Kimi nests .segment-* inside .chat-content-item-*. */
  function pickFamily(doc, preferred, fallback) {
    const primary = queryAll(doc, preferred);
    return primary.length ? primary : queryAll(doc, fallback);
  }

  /** Drop nested duplicates (parent + child both matched). */
  function outermost(nodes) {
    return nodes.filter(
      (node, _i, all) => !all.some((other) => other !== node && other.contains(node)),
    );
  }

  /** Prefer message attrs; climb a few parents. Never touch React fiber. */
  function messageIdOf(node) {
    const ATTRS = ['data-message-id', 'data-msgid', 'data-msg-id', 'data-id', 'id'];
    const nested = node?.querySelector?.('[data-message-id],[data-msgid],[data-msg-id]');
    const start = nested || node;
    let cur = start;
    for (let depth = 0; cur && depth < 5; depth++, cur = cur.parentElement) {
      for (const attr of ATTRS) {
        const v = String(cur.getAttribute?.(attr) || '').trim();
        if (!v || v.length < 8 || v.length > 128) continue;
        if (/^(null|undefined|root|app|main|content|chat)$/i.test(v)) continue;
        if (!/^[\w.:-]+$/.test(v)) continue;
        if ((attr === 'id' || attr === 'data-id') && !/[0-9a-f-]{8,}/i.test(v) && !/msg|message|turn|chat/i.test(v)) {
          continue;
        }
        return v;
      }
    }
    return null;
  }

  const adapter = {
    id: 'kimi',
    scrollContainer: (doc = document) =>
      doc.querySelector('div.chat-detail-main') || doc.querySelector('.chat-detail-main') || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        return (
          /^(www\.)?kimi\.com$|^kimi\.moonshot\.cn$/.test(u.hostname) &&
          /^\/chat(\/|$)/.test(u.pathname)
        );
      } catch {
        return false;
      }
    },
    conversationId: (url) => new URL(url).pathname.match(/^\/chat\/([^/]+)/)?.[1] || null,
    candidates(doc = document) {
      // One family only — matching both item + segment doubled the right-side rail.
      const turns = outermost(pickFamily(doc, [ROOTS[0]], [ROOTS[1]]));
      return outermost(pickFamily(doc, [ANSWERS[0]], [ANSWERS[1]]))
        .map((node, order) => {
          try {
            const content = node.querySelector(CONTENT) || node;
            const text = readable(content);
            if (!text || text.length < 2) return null;
            const index = turns.indexOf(node);
            const previous = index > 0 ? turns[index - 1] : null;
            const next = index >= 0 ? turns[index + 1] : null;
            const questionNode =
              previous && matchesAny(previous, USERS) ? previous : null;
            const question = questionNode ? readable(questionNode) : null;
            const createdAt = (() => {
              for (const n of [questionNode, node]) {
                if (!n) continue;
                try {
                  const el =
                    n.querySelector?.('time[datetime]') ||
                    n.closest?.('time[datetime]') ||
                    n.querySelector?.('[datetime]');
                  if (el) {
                    const t = Date.parse(el.getAttribute?.('datetime') || el.dateTime || '');
                    if (Number.isFinite(t) && t > 1e11) return t;
                  }
                  for (const attr of [
                    'data-create-time',
                    'data-created-at',
                    'data-timestamp',
                    'data-time',
                  ]) {
                    const v =
                      n.getAttribute?.(attr) ||
                      n.querySelector?.(`[${attr}]`)?.getAttribute?.(attr);
                    if (!v) continue;
                    const num = Number(v);
                    if (Number.isFinite(num) && num >= 1e12) return Math.round(num);
                    if (Number.isFinite(num) && num >= 1e9) return Math.round(num * 1000);
                    const t = Date.parse(String(v));
                    if (Number.isFinite(t) && t > 1e11) return t;
                  }
                } catch {
                  /* ignore */
                }
              }
              return 0;
            })();
            return {
              node,
              // Jump must land on the user prompt, not the assistant reply.
              questionNode,
              text,
              question,
              order,
              messageId: messageIdOf(node),
              before: previous ? readable(previous).slice(-240) : null,
              after: next ? readable(next).slice(0, 240) : null,
              ...(createdAt ? { createdAt, userCreatedAt: createdAt } : {}),
              attachments: {
                detected: Boolean(node.querySelector('img,video,audio,[download]')),
              },
              dims: {
                chars: text.length,
                turn: order + 1,
                hasCode: Boolean(content.querySelector('pre,code')),
                hasTable: Boolean(content.querySelector('table')),
              },
            };
          } catch {
            return null;
          }
        })
        .filter((c) => c?.text);
    },
    record(c, url = location.href, title = document.title) {
      return {
        platform: 'kimi',
        url,
        title,
        conversationId: this.conversationId(url),
        messageId: c.messageId,
        answer: c.text,
        question: c.question,
        locator: { before: c.before, after: c.after, order: c.order },
        completeness: 'possibly-incomplete',
        attachments: c.attachments,
        dims: c.dims || null,
      };
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"], .login-modal, .login-dialog')) {
        return 'unavailable';
      }
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return queryAll(doc, ROOTS).length ? 'missing' : 'structure';
    },
  };
  globalThis.LookonSavedAdapters = Object.assign(globalThis.LookonSavedAdapters || {}, {
    kimi: adapter,
    readable,
  });
})();
