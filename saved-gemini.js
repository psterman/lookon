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
      .replace(
        /^\s*([A-Za-z][\w.+-]{0,24}|[\u4e00-\u9fff]{1,16})\s*(说|說|says?|said)\s*[:：]?\s*/i,
        '',
      )
      .trim();
  }

  function userText(turn) {
    if (!turn) return '';
    const lines = turn.querySelectorAll(
      'user-query .query-text p.query-text-line, user-query .query-text, [data-test-id="user-query"] .query-text, user-query-content',
    );
    if (lines.length) {
      return stripSpeaker(
        [...lines]
          .map((n) => readable(n))
          .filter(Boolean)
          .join('\n'),
      );
    }
    const user = turn.querySelector('user-query, [data-test-id="user-query"], .user-query');
    return user ? stripSpeaker(readable(user)) : '';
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
