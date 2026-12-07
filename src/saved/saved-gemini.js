/** Gemini web DOM adapter — pointer bookmarks only. */
(() => {
  const readable =
    (globalThis.LookonSavedAdapters && LookonSavedAdapters.readable) ||
    ((node) =>
      String(node?.innerText || node?.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim());

  const TURNS = ['.conversation-container', 'chat-turn', 'conversation-turn'];
  const ANSWERS = ['model-response', '[data-test-id="model-response"]', '.model-response'];
  const CONTENT =
    '.markdown.markdown-main-panel, .markdown, message-content.model-response-text, .model-response-text, .response-content';

  function queryAll(doc, selectors) {
    const out = [];
    const seen = new Set();
    for (const sel of selectors) {
      try {
        doc.querySelectorAll(sel).forEach((node) => {
          if (seen.has(node)) return;
          seen.add(node);
          out.push(node);
        });
      } catch {
        /* ignore */
      }
    }
    return out;
  }

  /** Host chrome like「你说」/「Gemini 说」is UI, not message body. */
  function stripSpeaker(text) {
    return String(text || '')
      .replace(/^\s*(你说|您说|你說|您說|You(?:\s+said|\s+say)?)\s*[:：]?\s*/i, '')
      // Require a delimiter after「说」so「为车企说话」is not clipped.
      .replace(
        /^\s*([A-Za-z][\w.+-]{0,24}|[\u4e00-\u9fff]{1,12})\s*(说|說|says?|said)\s*[:：]\s*/i,
        '',
      )
      .replace(
        /^\s*([A-Za-z][\w.+-]{0,24}|[\u4e00-\u9fff]{1,12})\s*(说|說|says?|said)\s+(?=["“‘'A-Za-z\u4e00-\u9fff])/i,
        '',
      )
      .trim();
  }

  /** Collapse parent+child query-text scrapes that tile the same prompt twice. */
  function collapseTiledPrompt(text) {
    const raw = String(text || '')
      .replace(/\r\n/g, '\n')
      .trim();
    if (!raw) return '';
    const paras = raw
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const out = [];
    for (const p of paras) {
      if (!out.length) {
        out.push(p);
        continue;
      }
      const joined = out.join('\n');
      // Parent .query-text re-reads every leaf → exact / prefix tile.
      if (p === out[out.length - 1] || p === joined || joined === p) continue;
      if (p.startsWith(joined) && p.length <= joined.length * 2 + 4) continue;
      if (joined.startsWith(p) && joined.length <= p.length * 2 + 4) continue;
      out.push(p);
    }
    let joined = out.join('\n');
    if (out.length === 2 && out[0] === out[1]) return out[0];
    if (joined.length >= 8 && joined.length % 2 === 0) {
      const half = joined.length / 2;
      if (joined.slice(0, half) === joined.slice(half)) return joined.slice(0, half).trim();
    }
    return joined;
  }

  function userText(turn) {
    if (!turn) return '';
    const root =
      turn.querySelector('user-query, [data-test-id="user-query"], .user-query') || turn;
    // Prefer leaf lines only — parent .query-text duplicates the same innerText.
    const lineNodes = root.querySelectorAll('p.query-text-line, .query-text-line');
    if (lineNodes.length) {
      return stripSpeaker(
        collapseTiledPrompt(
          [...lineNodes]
            .map((n) => readable(n))
            .filter(Boolean)
            .join('\n'),
        ),
      );
    }
    const blocks = [...root.querySelectorAll('.query-text, user-query-content')].filter(
      (n, _i, all) => !all.some((other) => other !== n && other.contains(n)),
    );
    if (blocks.length) {
      return stripSpeaker(
        collapseTiledPrompt(blocks.map((n) => readable(n)).filter(Boolean).join('\n')),
      );
    }
    return stripSpeaker(collapseTiledPrompt(readable(root)));
  }

  const adapter = {
    id: 'gemini',
    scrollContainer: (doc = document) =>
      doc.querySelector('#chat-history') ||
      doc.querySelector('infinite-scroller.chat-history') ||
      doc.querySelector('.chat-history-scroll-container') ||
      doc.querySelector('[data-chat-scrollport]') ||
      null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (u.hostname !== 'gemini.google.com') return false;
        // Home shell (/app) + concrete chats (/app/<id>).
        return /^\/app(\/|$)/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => {
      try {
        return new URL(url).pathname.match(/^\/app\/([^/]+)/)?.[1] || null;
      } catch {
        return null;
      }
    },
    candidates(doc = document) {
      const turns = queryAll(doc, TURNS);
      const fromTurns = turns
        .map((turn, order) => {
          try {
            const node =
              turn.querySelector('model-response, [data-test-id="model-response"], .model-response') || null;
            if (!node) return null;
            const content = node.querySelector(CONTENT) || node;
            const text = stripSpeaker(readable(content));
            if (!text || text.length < 2) return null;
            const question = userText(turn) || null;
            const messageId = String(turn.id || '').trim() || null;
            return {
              node,
              text,
              question,
              order,
              messageId: messageId && messageId.length >= 6 ? messageId : null,
              before: question ? question.slice(-240) : null,
              after: null,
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
      if (fromTurns.length) return fromTurns;

      // Fallback when turn wrappers are missing.
      return queryAll(doc, ANSWERS)
        .map((node, order) => {
          try {
            const content = node.querySelector(CONTENT) || node;
            const text = stripSpeaker(readable(content));
            if (!text || text.length < 2) return null;
            return {
              node,
              text,
              question: null,
              order,
              messageId: null,
              before: null,
              after: null,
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
        platform: 'gemini',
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
      if (doc.querySelector('input[type="password"], [data-test-id="sign-in"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return queryAll(doc, ANSWERS).length || queryAll(doc, TURNS).length ? 'missing' : 'structure';
    },
  };

  globalThis.LookonSavedAdapters = Object.assign(globalThis.LookonSavedAdapters || {}, { gemini: adapter });
})();
