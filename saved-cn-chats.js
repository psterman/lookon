/** DeepSeek / 豆包 / 元宝 DOM adapters — pointer bookmarks only. */
(() => {
  const readable =
    (globalThis.LookonSavedAdapters && LookonSavedAdapters.readable) ||
    ((node) =>
      String(node?.innerText || node?.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim());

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

  function outermost(nodes) {
    return nodes.filter(
      (node, _i, all) => !all.some((other) => other !== node && other.contains(node)),
    );
  }

  function messageIdOf(node) {
    const ATTRS = ['data-message-id', 'data-msgid', 'data-msg-id', 'data-id', 'id'];
    const nested = node?.querySelector?.('[data-message-id],[data-msgid],[data-msg-id]');
    const start = nested || node;
    let cur = start;
    for (let depth = 0; cur && depth < 5; depth++, cur = cur.parentElement) {
      for (const attr of ATTRS) {
        const v = String(cur.getAttribute?.(attr) || '').trim();
        if (!v || v.length < 6 || v.length > 128) continue;
        if (/^(null|undefined|root|app|main|content|chat)$/i.test(v)) continue;
        if (!/^[\w.:-]+$/.test(v)) continue;
        return v;
      }
    }
    return null;
  }

  function previousUser(node, userSels) {
    let cur = node?.previousElementSibling;
    for (let i = 0; cur && i < 8; i++, cur = cur.previousElementSibling) {
      if (userSels.some((sel) => {
        try {
          return cur.matches?.(sel);
        } catch {
          return false;
        }
      })) {
        return cur;
      }
    }
    return null;
  }

  function makeCandidates(doc, { answers, users, content }) {
    return outermost(queryAll(doc, answers))
      .map((node, order) => {
        try {
          const body = node.querySelector(content) || node;
          const text = readable(body);
          if (!text || text.length < 2) return null;
          const questionNode = previousUser(node, users);
          const question = questionNode ? readable(questionNode) : null;
          return {
            node,
            questionNode,
            text,
            question,
            order,
            messageId: messageIdOf(node),
            before: question ? question.slice(-240) : null,
            after: null,
            attachments: {
              detected: Boolean(node.querySelector('img,video,audio,[download]')),
            },
            dims: {
              chars: text.length,
              turn: order + 1,
              hasCode: Boolean(body.querySelector('pre,code')),
              hasTable: Boolean(body.querySelector('table')),
            },
          };
        } catch {
          return null;
        }
      })
      .filter((c) => c?.text);
  }

  function makeRecord(platform, adapter, c, url, title) {
    return {
      platform,
      url,
      title,
      conversationId: adapter.conversationId(url),
      messageId: c.messageId,
      answer: c.text,
      question: c.question,
      locator: { before: c.before, after: c.after, order: c.order },
      completeness: 'possibly-incomplete',
      attachments: c.attachments,
      dims: c.dims || null,
    };
  }

  function deepseekIsAssistant(node) {
    try {
      if (
        node.matches?.(
          '.ds-message[data-role="assistant"], .ds-message.ds-message--assistant, [data-role="assistant"], .lookon-ds-assistant',
        )
      ) {
        return true;
      }
      // Live 2025–2026 DOM: no data-role; assistant has markdown / main content.
      return Boolean(
        node.querySelector?.(
          '.ds-assistant-message-main-content, .ds-markdown, .ds-think-content',
        ),
      );
    } catch {
      return false;
    }
  }

  function deepseekIsUser(node) {
    try {
      if (
        node.matches?.(
          '.ds-message[data-role="user"], .ds-message.ds-message--user, [data-role="user"], .lookon-ds-user',
        )
      ) {
        return true;
      }
      if (deepseekIsAssistant(node)) return false;
      // User bubbles are .ds-message without assistant markdown body.
      return Boolean(node.matches?.('.ds-message') && readable(node).length >= 1);
    } catch {
      return false;
    }
  }

  const deepseek = {
    id: 'deepseek',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '[class*="scroll"], #chat-list, .chat-list, [class*="chat-list"], main',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (u.hostname !== 'chat.deepseek.com') return false;
        return /^\/a\/chat\/s\/[^/]+/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => {
      try {
        return new URL(url).pathname.match(/^\/a\/chat\/s\/([^/]+)/)?.[1] || null;
      } catch {
        return null;
      }
    },
    candidates(doc = document) {
      const scope =
        doc.querySelector('#chat-list, .chat-list, [class*="chat-list"], main') || doc;
      // Prefer virtual-list rows, then plain .ds-message.
      let roots = outermost(
        queryAll(scope, ['[data-virtual-list-item-key]']).filter(
          (n) => n.getAttribute('data-virtual-list-item-key') !== '-999',
        ),
      ).map((row) => row.querySelector('.ds-message') || row);
      if (!roots.length) {
        roots = outermost(
          queryAll(scope, [
            '.ds-message',
            '.ds-message[data-role="assistant"]',
            '.ds-message[data-role="user"]',
            '.lookon-ds-assistant',
            '.lookon-ds-user',
          ]),
        );
      }
      const turns = roots
        .map((node) => {
          if (deepseekIsAssistant(node)) return { node, role: 'assistant' };
          if (deepseekIsUser(node)) return { node, role: 'user' };
          return null;
        })
        .filter(Boolean);
      if (!turns.length) {
        return makeCandidates(doc, {
          answers: [
            '.ds-message[data-role="assistant"]',
            '.ds-message.ds-message--assistant',
            '[data-role="assistant"]',
            '.lookon-ds-assistant',
          ],
          users: [
            '.ds-message[data-role="user"]',
            '.ds-message.ds-message--user',
            '[data-role="user"]',
            '.lookon-ds-user',
          ],
          content: '.ds-markdown, .ds-assistant-message-main-content, .markdown, .md-content, .markdown-body',
        });
      }
      let order = 0;
      return turns
        .map((turn, i) => {
          if (turn.role !== 'assistant') return null;
          try {
            const node = turn.node;
            const body =
              node.querySelector(
                '.ds-assistant-message-main-content, .ds-markdown, .markdown, .md-content, .markdown-body',
              ) || node;
            const text = readable(body);
            if (!text || text.length < 2) return null;
            let question = null;
            for (let j = i - 1; j >= 0; j--) {
              if (turns[j].role === 'user') {
                question = readable(turns[j].node);
                break;
              }
            }
            const idx = order++;
            const vKey = node
              .closest?.('[data-virtual-list-item-key]')
              ?.getAttribute?.('data-virtual-list-item-key');
            return {
              node,
              questionNode: null,
              text,
              question,
              order: idx,
              messageId: messageIdOf(node) || (vKey && vKey.length >= 1 ? `ds-vl-${vKey}` : null),
              before: question ? question.slice(-240) : null,
              after: null,
              attachments: {
                detected: Boolean(node.querySelector('img,video,audio,[download]')),
              },
              dims: {
                chars: text.length,
                turn: idx + 1,
                hasCode: Boolean(body.querySelector('pre,code')),
                hasTable: Boolean(body.querySelector('table')),
              },
            };
          } catch {
            return null;
          }
        })
        .filter((c) => c?.text);
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('deepseek', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"], [href*="sign_in"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  function doubaoIsUser(root) {
    try {
      return Boolean(
        root.matches?.(
          '[data-testid="send_message"], [class*="send-message"], [class*="bg-g-send-msg-bubble"], .lookon-db-user, .message-container[data-role="user"], [data-role="user"]',
        ) ||
          root.querySelector?.(
            '[data-testid="send_message"], [class*="send-message"], [class*="bg-g-send-msg-bubble"], [data-foundation-type="send-message-action-bar"]',
          ),
      );
    } catch {
      return false;
    }
  }

  function doubaoIsAssistant(root) {
    try {
      if (doubaoIsUser(root)) return false;
      if (
        root.matches?.(
          '[data-testid="receive_message"], [data-testid*="receive_message"], [class*="receive-message"], [class*="bg-g-receive-msg-bubble"], .lookon-db-assistant, .message-container[data-role="assistant"], [data-role="assistant"]',
        ) ||
        root.querySelector?.(
          '[data-testid="receive_message"], [data-testid*="receive_message"], [class*="receive-message"], [class*="bg-g-receive-msg-bubble"], [data-foundation-type="receive-message-action-bar"]',
        )
      ) {
        return true;
      }
      // 2026-05+: assistant turns only expose markdown body, no receive-bubble class.
      const inItem =
        root.matches?.('[class*="inner-item-"], [class*="top-item-"]') ||
        root.closest?.('[class*="inner-item-"], [class*="top-item-"]');
      const hasMd = Boolean(
        root.matches?.('.flow-markdown-body, .md-box-root, [class*="md-box-root"]') ||
          root.querySelector?.('.flow-markdown-body, .md-box-root, [class*="md-box-root"]'),
      );
      return Boolean(inItem && hasMd);
    } catch {
      return false;
    }
  }

  const doubao = {
    id: 'doubao',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '[class*="message-list-"], [data-testid="message-list"], [class*="scroll-view"], main',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!/^(www\.)?doubao\.com$/.test(u.hostname)) return false;
        return /^\/chat\/[^/]+/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => {
      try {
        return new URL(url).pathname.match(/^\/chat\/([^/]+)/)?.[1] || null;
      } catch {
        return null;
      }
    },
    candidates(doc = document) {
      const scope =
        doc.querySelector(
          '[class*="message-list-"], [data-testid="message-list"], [class*="scroll-view"], main',
        ) || doc;
      const roots = outermost(
        queryAll(scope, [
          '[class*="inner-item-"]',
          '[class*="top-item-"]',
          '[data-testid="union_message"]',
          '[data-testid="message-block-container"]',
          '[data-message-id]',
          '[class*="bg-g-receive-msg-bubble"]',
          '[class*="bg-g-send-msg-bubble"]',
          '.message-container[data-role="assistant"]',
          '.message-container[data-role="user"]',
          '.lookon-db-assistant',
          '.lookon-db-user',
          '[data-testid="message_text_content"][data-role="assistant"]',
          '[data-testid="message_text_content"][data-role="user"]',
        ]),
      );
      const turns = roots
        .map((node) => {
          if (doubaoIsUser(node)) return { node, role: 'user' };
          if (doubaoIsAssistant(node)) return { node, role: 'assistant' };
          return null;
        })
        .filter(Boolean);
      // Legacy fixture path: answer nodes without sibling item wrappers.
      if (!turns.length) {
        return makeCandidates(doc, {
          answers: [
            '[data-testid="message_text_content"][data-role="assistant"]',
            '.message-container[data-role="assistant"]',
            '[data-role="assistant"]',
            '.lookon-db-assistant',
          ],
          users: [
            '[data-testid="message_text_content"][data-role="user"]',
            '.message-container[data-role="user"]',
            '[data-role="user"]',
            '.lookon-db-user',
          ],
          content: '.flow-markdown-body, .md-box-root, .markdown, .markdown-body, [class*="markdown"], .message-content',
        });
      }
      let order = 0;
      return turns
        .map((turn, i) => {
          if (turn.role !== 'assistant') return null;
          try {
            const node = turn.node;
            const body =
              node.querySelector(
                '.flow-markdown-body, .md-box-root, [class*="md-box-root"], [data-testid="message_text_content"], .markdown, .markdown-body, [class*="markdown"], .message-content',
              ) || node;
            const text = readable(body);
            if (!text || text.length < 2) return null;
            let question = null;
            for (let j = i - 1; j >= 0; j--) {
              if (turns[j].role === 'user') {
                question = readable(turns[j].node);
                break;
              }
            }
            const idx = order++;
            return {
              node,
              questionNode: null,
              text,
              question,
              order: idx,
              messageId: messageIdOf(node),
              before: question ? question.slice(-240) : null,
              after: null,
              attachments: {
                detected: Boolean(node.querySelector('img,video,audio,[download]')),
              },
              dims: {
                chars: text.length,
                turn: idx + 1,
                hasCode: Boolean(body.querySelector('pre,code')),
                hasTable: Boolean(body.querySelector('table')),
              },
            };
          } catch {
            return null;
          }
        })
        .filter((c) => c?.text);
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('doubao', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  const yuanbao = {
    id: 'yuanbao',
    scrollContainer: (doc = document) =>
      doc.querySelector('.agent-chat__list, [class*="chat-list"], main') || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (u.hostname !== 'yuanbao.tencent.com') return false;
        return /^\/chat\/[^/]+/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => {
      try {
        return new URL(url).pathname.match(/^\/chat\/([^/]+)/)?.[1] || null;
      } catch {
        return null;
      }
    },
    candidates(doc = document) {
      return makeCandidates(doc, {
        answers: [
          '.agent-chat__list__item--ai',
          '[data-role="assistant"]',
          '.lookon-yb-assistant',
        ],
        users: [
          '.agent-chat__list__item--human',
          '[data-role="user"]',
          '.lookon-yb-user',
        ],
        content: '.hyc-content-text, .markdown, .markdown-body, .message-content',
      });
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('yuanbao', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  globalThis.LookonSavedAdapters = Object.assign(globalThis.LookonSavedAdapters || {}, {
    deepseek,
    doubao,
    yuanbao,
  });
})();
