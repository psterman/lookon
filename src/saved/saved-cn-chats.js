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
    const ATTRS = [
      'data-chat-node-key',
      'data-chat-anchor-key',
      'data-message-id',
      'data-msgid',
      'data-msg-id',
      'data-id',
      'id',
    ];
    const nested = node?.querySelector?.(
      '[data-chat-node-key],[data-message-id],[data-msgid],[data-msg-id]',
    );
    const start = nested || node;
    let cur = start;
    for (let depth = 0; cur && depth < 5; depth++, cur = cur.parentElement) {
      for (const attr of ATTRS) {
        const v = String(cur.getAttribute?.(attr) || '').trim();
        if (!v || v.length < 6 || v.length > 128) continue;
        if (/^(null|undefined|root|app|main|content|chat)$/i.test(v)) continue;
        if (!/^[\w.:\-\[\]",]+$/.test(v)) continue;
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

  /** Best-effort wall-clock near a chat bubble (time[datetime] / data-*). */
  function domTimeNear(...nodes) {
    for (const node of nodes) {
      if (!node || typeof node.querySelector !== 'function') continue;
      try {
        const el =
          node.querySelector?.('time[datetime]') ||
          node.closest?.('time[datetime]') ||
          node.querySelector?.('[datetime]') ||
          null;
        if (el) {
          const raw = el.getAttribute?.('datetime') || el.dateTime || '';
          const t = Date.parse(raw);
          if (Number.isFinite(t) && t > 1e11) return t;
        }
        for (const attr of [
          'data-create-time',
          'data-created-at',
          'data-timestamp',
          'data-time',
          'data-msg-time',
        ]) {
          const host =
            node.getAttribute?.(attr) != null
              ? node
              : node.querySelector?.(`[${attr}]`) || node.closest?.(`[${attr}]`);
          const v = host?.getAttribute?.(attr);
          if (v == null || v === '') continue;
          const n = Number(v);
          if (Number.isFinite(n) && n > 0) {
            if (n >= 1e12) return Math.round(n);
            if (n >= 1e9) return Math.round(n * 1000);
          }
          const t = Date.parse(String(v));
          if (Number.isFinite(t) && t > 1e11) return t;
        }
      } catch {
        /* ignore */
      }
    }
    return 0;
  }

  function withDomTime(row, ...nodes) {
    const createdAt = domTimeNear(...nodes);
    if (!createdAt) return row;
    return { ...row, createdAt, userCreatedAt: createdAt };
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
          return withDomTime(
            {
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
            },
            questionNode,
            node,
          );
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

  function isLocalHarnessHost(u) {
    const host = String(u?.hostname || '').toLowerCase();
    const port = String(u?.port || '');
    return (host === '127.0.0.1' || host === 'localhost') && port === '3080';
  }

  function localConversationId(url) {
    try {
      const u = new URL(url);
      const qid = String(
        u.searchParams.get('session') ||
          u.searchParams.get('sessionId') ||
          u.searchParams.get('conversationId') ||
          u.searchParams.get('chatId') ||
          u.searchParams.get('id') ||
          '',
      ).trim();
      if (qid && qid.length >= 4) return qid;
      const seg = u.pathname.match(/\/(?:chat|conversation|session|c)\/([^/?#]+)/)?.[1] || '';
      return seg && seg.length >= 4 ? seg : null;
    } catch {
      return null;
    }
  }

  function simpleIdHash(s) {
    let h = 2166136261;
    const t = String(s || '');
    for (let i = 0; i < t.length; i++) {
      h ^= t.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /**
   * DSH local UI often stays on http://127.0.0.1:3080/ with no session in the URL.
   * Fall back to DOM markers, then a stable hash of the first user turn so
   * memoryUpsert is not skipped for missing externalId.
   */
  function dshConversationId(url, doc = typeof document !== 'undefined' ? document : null) {
    const fromUrl = localConversationId(url);
    if (fromUrl) return fromUrl;
    try {
      const root = doc;
      if (root?.querySelector) {
        const marked = root.querySelector(
          '[data-session-id],[data-conversation-id],[data-chat-id],[data-thread-id],[data-dsh-session-id]',
        );
        if (marked) {
          for (const attr of [
            'data-session-id',
            'data-conversation-id',
            'data-chat-id',
            'data-thread-id',
            'data-dsh-session-id',
          ]) {
            const v = String(marked.getAttribute(attr) || '').trim();
            if (v && v.length >= 4) return v;
          }
        }
        const firstUser =
          root.querySelector(
            '[data-chat-flow-kind="user"] [data-message-bubble], [data-chat-flow-kind="user"], [data-chat-flow-kind="steering"] [data-message-bubble]',
          ) || null;
        const q = String(firstUser?.innerText || firstUser?.textContent || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 240);
        if (q.length >= 2) return `dsh-dom:${simpleIdHash(q)}`;
      }
    } catch {
      /* ignore */
    }
    return null;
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
            let questionNode = null;
            for (let j = i - 1; j >= 0; j--) {
              if (turns[j].role === 'user') {
                questionNode = turns[j].node;
                break;
              }
            }
            return withDomTime(
              {
                node,
                questionNode,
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
              },
              questionNode,
              node,
            );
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

  /** Live Doubao (2026-12+): roles on data-message-role; bubbles use sendMessage/receiveMessage. */
  function doubaoMessageRole(root) {
    try {
      const marked =
        root.getAttribute?.('data-message-role') ||
        root.querySelector?.('[data-message-role]')?.getAttribute('data-message-role');
      const role = String(marked || '').toLowerCase();
      if (role === 'user' || role === 'assistant') return role;
    } catch {
      /* ignore */
    }
    return '';
  }

  function doubaoIsUser(root) {
    try {
      const role = doubaoMessageRole(root);
      if (role === 'user') return true;
      if (role === 'assistant') return false;
      return Boolean(
        root.matches?.(
          '[data-testid="send_message"], [class*="send-message"], [class*="sendMessage"], [class*="bg-g-send-msg-bubble"], [class*="send-msg-bubble"], .lookon-db-user, .message-container[data-role="user"], [data-role="user"]',
        ) ||
          root.querySelector?.(
            '[data-testid="send_message"], [class*="send-message"], [class*="sendMessage"], [class*="bg-g-send-msg-bubble"], [class*="send-msg-bubble"], [data-foundation-type="send-message-action-bar"]',
          ),
      );
    } catch {
      return false;
    }
  }

  function doubaoIsAssistant(root) {
    try {
      if (doubaoIsUser(root)) return false;
      const role = doubaoMessageRole(root);
      if (role === 'assistant') return true;
      if (
        root.matches?.(
          '[data-testid="receive_message"], [data-testid*="receive_message"], [class*="receive-message"], [class*="receiveMessage"], [class*="bg-g-receive-msg-bubble"], [class*="receive-msg-bubble"], .lookon-db-assistant, .message-container[data-role="assistant"], [data-role="assistant"]',
        ) ||
        root.querySelector?.(
          '[data-testid="receive_message"], [data-testid*="receive_message"], [class*="receive-message"], [class*="receiveMessage"], [class*="bg-g-receive-msg-bubble"], [class*="receive-msg-bubble"], [data-foundation-type="receive-message-action-bar"]',
        )
      ) {
        return true;
      }
      // 2026-05+: assistant turns only expose markdown body, no receive-bubble class.
      const inItem =
        root.matches?.('[class*="inner-item-"], [class*="top-item-"], [data-testid="union_message"]') ||
        root.closest?.('[class*="inner-item-"], [class*="top-item-"], [data-testid="union_message"]');
      const hasMd = Boolean(
        root.matches?.(
          '.flow-markdown-body, .md-box-root, [class*="md-box-root"], [data-testid="message_text_content"]',
        ) ||
          root.querySelector?.(
            '.flow-markdown-body, .md-box-root, [class*="md-box-root"], [data-testid="message_text_content"]',
          ),
      );
      return Boolean(inItem && hasMd);
    } catch {
      return false;
    }
  }

  function doubaoAnswerBody(node) {
    // Prefer the assistant bubble body — avoid grabbing the whole union chrome
    // ("已搜尋 N 個關鍵字") when message_text_content / md-box exists.
    const recv =
      node.matches?.('[data-testid="receive_message"]')
        ? node
        : node.querySelector?.('[data-testid="receive_message"]');
    const scope = recv || node;
    return (
      scope.querySelector?.(
        '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, [class*="md-box-root"], .markdown, .markdown-body, [class*="markdown"], .message-content',
      ) || scope
    );
  }

  function doubaoQuestionText(node) {
    const send =
      node.matches?.('[data-testid="send_message"]')
        ? node
        : node.querySelector?.('[data-testid="send_message"]');
    const scope = send || node;
    const body =
      scope.querySelector?.(
        '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, [class*="md-box-root"], .markdown, .message-content',
      ) || scope;
    return readable(body);
  }

  const doubao = {
    id: 'doubao',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '[data-testid="message-list"], [class*="message-list-"], [class*="scroll-view"], main',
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
          '[data-testid="message-list"], [class*="message-list-"], [class*="scroll-view"], main',
        ) || doc;
      // Prefer turn wrappers. Avoid bare [data-message-id] (lives on inner message_content).
      const roots = outermost(
        queryAll(scope, [
          '[data-testid="union_message"]',
          '[class*="inner-item-"]',
          '[class*="top-item-"]',
          '[data-testid="message-block-container"]',
          '[data-testid="receive_message"]',
          '[data-testid="send_message"]',
          '[class*="bg-g-receive-msg-bubble"]',
          '[class*="bg-g-send-msg-bubble"]',
          '[class*="receiveMessage"]',
          '[class*="sendMessage"]',
          '.message-container[data-role="assistant"]',
          '.message-container[data-role="user"]',
          '.lookon-db-assistant',
          '.lookon-db-user',
          '[data-testid="message_text_content"][data-role="assistant"]',
          '[data-testid="message_text_content"][data-role="user"]',
          '[data-message-role="assistant"]',
          '[data-message-role="user"]',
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
            '[data-testid="receive_message"]',
            '[data-message-role="assistant"]',
            '[data-testid="message_text_content"][data-role="assistant"]',
            '.message-container[data-role="assistant"]',
            '[data-role="assistant"]',
            '.lookon-db-assistant',
          ],
          users: [
            '[data-testid="send_message"]',
            '[data-message-role="user"]',
            '[data-testid="message_text_content"][data-role="user"]',
            '.message-container[data-role="user"]',
            '[data-role="user"]',
            '.lookon-db-user',
          ],
          content:
            '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, .markdown, .markdown-body, [class*="markdown"], .message-content',
        });
      }
      let order = 0;
      return turns
        .map((turn, i) => {
          if (turn.role !== 'assistant') return null;
          try {
            const node = turn.node;
            const body = doubaoAnswerBody(node);
            const text = readable(body);
            if (!text || text.length < 2) return null;
            let question = null;
            let questionNode = null;
            for (let j = i - 1; j >= 0; j--) {
              if (turns[j].role === 'user') {
                questionNode = turns[j].node;
                question = doubaoQuestionText(questionNode);
                break;
              }
            }
            const idx = order++;
            return withDomTime(
              {
                node,
                questionNode,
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
                  hasCode: Boolean(body.querySelector?.('pre,code')),
                  hasTable: Boolean(body.querySelector?.('table')),
                },
              },
              questionNode,
              node,
            );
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

  /**
   * DeepSeek Harness local web UI (http://127.0.0.1:3080).
   * Primary path uses official ui-chat anchors from @deepseek-ai/dsh-client-ui-chat:
   * data-chat-flow-kind / data-chat-node-key / data-chat-turn / data-message-bubble.
   */
  function dshChatScope(doc = document) {
    const flows = Array.from(doc.querySelectorAll('[data-chat-flow=""]'));
    // Prefer the column that actually hosts turn seats (not a nested empty flow shell).
    const withSeats = flows.find((n) => n.querySelector?.('[data-chat-flow-kind]'));
    return withSeats || flows[0] || doc.querySelector('main, [role="main"]') || doc;
  }

  function dshSeatExcluded(node) {
    if (!node) return true;
    try {
      if (
        node.closest?.(
          'aside,[role="complementary"],[data-context-injection-body],[data-step-process],[data-chat-group-key],[data-turn-process]',
        )
      ) {
        return true;
      }
      const kind = String(node.getAttribute?.('data-chat-flow-kind') || '');
      if (kind === 'turn-process' || kind === 'system-prompt' || kind === 'compaction') return true;
      if (node.hasAttribute?.('data-turn-process-hidden')) return true;
      // Skip reasoning-only half of a grouped assistant seat.
      if (kind === 'assistant-step' && node.getAttribute('data-chat-group-part') === 'reasoning') {
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  function dshSeatText(node, kind) {
    if (!node) return '';
    try {
      if (kind === 'user' || kind === 'steering') {
        const bubble =
          node.querySelector?.('[data-message-bubble]') ||
          node.querySelector?.('[data-text-interaction-source]');
        return readable(bubble || node);
      }
      const body =
        node.querySelector?.(
          '[data-text-interaction-source], .markdown, .markdown-body, [class*="markdown"], .prose',
        ) || node;
      return readable(body);
    } catch {
      return '';
    }
  }

  function dshNativeCandidates(doc = document) {
    const scope = dshChatScope(doc);
    const seats = outermost(
      Array.from(scope.querySelectorAll?.('[data-chat-flow-kind]') || []).filter(
        (n) => !dshSeatExcluded(n),
      ),
    );
    if (!seats.length) return [];

    const byTurn = new Map();
    const orphanUsers = [];
    seats.forEach((node, i) => {
      const kind = String(node.getAttribute('data-chat-flow-kind') || '');
      const turnRaw = node.getAttribute('data-chat-turn');
      const turn = turnRaw != null && turnRaw !== '' ? Number(turnRaw) : NaN;
      const key = String(
        node.getAttribute('data-chat-node-key') ||
          node.getAttribute('data-chat-anchor-key') ||
          node.getAttribute('data-chat-flow-key') ||
          '',
      ).trim();
      if (Number.isFinite(turn)) {
        const bag = byTurn.get(turn) || { turn, users: [], assistants: [] };
        if (kind === 'user' || kind === 'steering') bag.users.push({ node, kind, key, i });
        else if (kind === 'assistant-step') bag.assistants.push({ node, kind, key, i });
        byTurn.set(turn, bag);
        return;
      }
      if (kind === 'user' || kind === 'steering') orphanUsers.push({ node, kind, key, i });
    });

    const turns = [...byTurn.keys()].sort((a, b) => a - b);
    const rows = [];
    const pushRow = (userSeat, asstSeat, turnNum, order) => {
      const qNode = userSeat?.node || null;
      const aNode = asstSeat?.node || null;
      const question = dshSeatText(qNode, userSeat?.kind || 'user');
      const text = dshSeatText(aNode, 'assistant-step');
      if (String(question || '').trim().length < 2 && String(text || '').trim().length < 2) return;
      // Allow pending user turns (stream not finished) — do not require both sides.
      if (String(question || '').trim().length < 2 && !text) return;
      const jumpNode = qNode || aNode;
      rows.push({
        node: aNode || qNode,
        questionNode: qNode,
        text: text || '',
        question: question || null,
        order,
        messageId: userSeat?.key || asstSeat?.key || messageIdOf(jumpNode) || null,
        before: question ? question.slice(-240) : null,
        after: null,
        pending: Boolean(question && !text) || undefined,
        turnIndex: Number.isFinite(turnNum) ? turnNum : undefined,
        outlineIndex: Number.isFinite(turnNum) ? turnNum : order,
        attachments: {
          detected: Boolean(
            (aNode || qNode)?.querySelector?.('img,video,audio,[download],[data-message-attachments]'),
          ),
        },
        dims: {
          chars: (text || question || '').length,
          turn: Number.isFinite(turnNum) ? turnNum + 1 : order + 1,
          hasCode: Boolean((aNode || qNode)?.querySelector?.('pre,code')),
          hasTable: Boolean((aNode || qNode)?.querySelector?.('table')),
        },
      });
    };

    if (turns.length) {
      turns.forEach((turn, order) => {
        const bag = byTurn.get(turn);
        const userSeat =
          bag.users.find((u) => u.kind === 'user') || bag.users[bag.users.length - 1] || null;
        const asstSeat = bag.assistants.length ? bag.assistants[bag.assistants.length - 1] : null;
        pushRow(userSeat, asstSeat, turn, order);
      });
      return rows;
    }

    // No turn ids: pair each user/steering seat with the next assistant-step sibling chain.
    orphanUsers.forEach((userSeat, order) => {
      let asstSeat = null;
      let cur = userSeat.node?.nextElementSibling;
      for (let hop = 0; cur && hop < 24; hop++, cur = cur.nextElementSibling) {
        if (dshSeatExcluded(cur)) continue;
        const kind = String(cur.getAttribute?.('data-chat-flow-kind') || '');
        if (kind === 'user' || kind === 'steering') break;
        if (kind === 'assistant-step') {
          asstSeat = {
            node: cur,
            kind,
            key: String(cur.getAttribute('data-chat-node-key') || '').trim(),
            i: order,
          };
          // keep scanning for a later response in the same exchange
        }
      }
      pushRow(userSeat, asstSeat, NaN, order);
    });
    return rows;
  }

  const dsh = {
    id: 'dsh',
    scrollContainer: (doc = document) => {
      const flow = dshChatScope(doc);
      let cur = flow?.parentElement || null;
      for (let i = 0; cur && cur !== doc.body && i < 28; i++, cur = cur.parentElement) {
        try {
          if (cur.scrollHeight > cur.clientHeight + 4) return cur;
        } catch {
          /* ignore */
        }
      }
      return (
        doc.querySelector(
          '[data-radix-scroll-area-viewport], [class*="scroll"], [class*="message-list"], [class*="chat-list"], main',
        ) || flow
      );
    },
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!isLocalHarnessHost(u)) return false;
        // DSH local builds vary route shape; treat the whole 3080 app as chat-capable.
        return true;
      } catch {
        return false;
      }
    },
    conversationId: (url, doc) => dshConversationId(url, doc),
    candidates(doc = document) {
      const native = dshNativeCandidates(doc);
      if (native.length) return native;

      // Legacy / non-ui-chat skins: ChatGPT-shaped markup scoped to main lane.
      try {
        const gpt = globalThis.LookonSavedAdapters && globalThis.LookonSavedAdapters.chatgpt;
        const scope = dshChatScope(doc);
        const rows0 = (gpt && typeof gpt.candidates === 'function' && gpt.candidates(scope)) || [];
        const rows = Array.isArray(rows0)
          ? rows0
              .filter((c) => {
                const q = String(c?.question || '').trim();
                const a = String(c?.text || '').trim();
                return q.length >= 2 || a.length >= 2;
              })
              .map((c, i) => ({
                ...c,
                pending: c.pending || (c.question && !c.text) || undefined,
                order: i,
                dims: { ...(c.dims || {}), turn: i + 1 },
              }))
          : [];
        if (rows.length) return rows;
      } catch {
        /* ignore */
      }

      return makeCandidates(doc, {
        answers: [
          '[data-chat-flow-kind="assistant-step"]',
          '[data-role="assistant"]',
          '[data-message-author-role="assistant"]',
          '.lookon-dsh-assistant',
        ],
        users: [
          '[data-chat-flow-kind="user"]',
          '[data-chat-flow-kind="steering"]',
          '[data-message-bubble]',
          '[data-role="user"]',
          '.lookon-dsh-user',
        ],
        content:
          '[data-message-bubble], [data-text-interaction-source], .markdown, .markdown-body, [class*="markdown"], .prose',
      });
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('dsh', this, c, url, title);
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
    dsh,
  });
})();
