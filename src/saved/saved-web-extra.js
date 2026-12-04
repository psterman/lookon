/** WorkBuddy / MiniMax (Mavis) / Perplexity DOM adapters — pointer bookmarks + web memory. */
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
    for (let i = 0; cur && i < 12; i++, cur = cur.previousElementSibling) {
      if (
        userSels.some((sel) => {
          try {
            return cur.matches?.(sel);
          } catch {
            return false;
          }
        })
      ) {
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

  function paramId(url, keys) {
    try {
      const u = new URL(url);
      for (const k of keys) {
        const v = String(u.searchParams.get(k) || '').trim();
        if (v && v.length >= 4) return v;
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  function domConvId(doc) {
    try {
      const root =
        doc || (typeof document !== 'undefined' ? document : null);
      if (!root?.querySelector) return null;
      const el = root.querySelector(
        '[data-conversation-id],[data-chat-id],[data-thread-id],[data-session-id]',
      );
      if (!el) return null;
      for (const attr of [
        'data-conversation-id',
        'data-chat-id',
        'data-thread-id',
        'data-session-id',
      ]) {
        const v = String(el.getAttribute(attr) || '').trim();
        if (v && v.length >= 4) return v;
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  const MD =
    '.cb-markdown, .cb-markdown[data-md-theme="answer"], .markdown, .markdown-body, .prose, [class*="markdown"], [class*="Markdown"], .message-content, [data-testid="answer"], [data-renderer="lm"]';

  /**
   * WorkBuddy web (workbuddy.cn/app/conversation/…): .cr-markdown + .cr-self-message
   * Desktop/legacy still uses .cb-assistant-message / .cb-user-message.
   */
  function workbuddyCandidates(doc = document) {
    const root =
      doc.querySelector(
        '.cr-message-list-viewport, .cr-message-list__content, .cr-message-list, .conversation-shell, .chat-container, .wb-cb-chat, main, [role="main"]',
      ) || doc;
    const answers = outermost(
      queryAll(root, [
        // Live web conversation stream (2025–2026)
        '.cr-markdown',
        '.cr-text-block .cr-markdown',
        // Desktop / legacy cb-chat-ui
        '.cb-assistant-message',
        '.cb-markdown[data-md-theme="answer"]',
        '.cb-markdown',
        '[class*="_assistantMessage_"]',
        '[class*="assistantMessage"]',
        '[data-message-role="assistant"]',
        '[data-role="assistant"]',
        '[data-message-author-role="assistant"]',
        '.assistant-message',
        '[class*="assistant-message"]:not([class*="assistant-message-tool"])',
        '[class*="AssistantMessage"]',
        '.lookon-wb-assistant',
      ]),
    ).filter((node) => {
      try {
        if (
          node.closest?.(
            '.cr-self-message, .cb-user-message, [class*="_userMessage_"], [data-role="user"]',
          )
        ) {
          return false;
        }
        if (node.matches?.('.assistant-message-tool, [class*="assistant-message-tool"]')) {
          return Boolean(node.querySelector(MD));
        }
        if (
          node.matches?.('[class*="tool"], [class*="Tool"]') &&
          !node.querySelector('.cr-markdown, .cb-markdown, .markdown, .markdown-body, .prose')
        ) {
          return false;
        }
        return true;
      } catch {
        return true;
      }
    });
    const users = outermost(
      queryAll(root, [
        '.cr-self-message',
        '.cr-self-bubble',
        '.cr-user-content',
        '.cb-user-message',
        '[id^="user-message-"]',
        '[class*="_userMessage_"]',
        '[class*="userMessage"]',
        '[data-message-role="user"]',
        '[data-role="user"]',
        '[data-message-author-role="user"]',
        '.user-message',
        '[class*="user-message"]',
        '[class*="UserMessage"]',
        '.lookon-wb-user',
      ]),
    );
    return answers
      .map((node, order) => {
        try {
          const body =
            node.matches?.('.cr-markdown, .cb-markdown')
              ? node
              : node.querySelector(MD) || node;
          const text = readable(body);
          if (!text || text.length < 2) return null;
          let questionNode = users[order] || null;
          if (!questionNode) {
            for (let i = users.length - 1; i >= 0; i--) {
              const u = users[i];
              if (u === node || node.contains(u) || u.contains(node)) continue;
              const pos = node.compareDocumentPosition(u);
              if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
                questionNode = u;
                break;
              }
            }
          }
          let question = null;
          if (questionNode) {
            const qBody =
              questionNode.querySelector(
                '.cr-user-content, .cr-self-bubble, .cb-user-message, [class*="user"]',
              ) || questionNode;
            question = readable(qBody);
          }
          if (question && question.length > 2000) question = question.slice(0, 2000);
          const reqId = String(
            node.getAttribute?.('data-message-request-id') ||
              node.querySelector?.('[data-message-request-id]')?.getAttribute(
                'data-message-request-id',
              ) ||
              '',
          ).trim();
          return withDomTime(
            {
              node,
              questionNode,
              text,
              question,
              order,
              messageId: reqId || messageIdOf(node),
              before: question ? question.slice(-240) : null,
              after: null,
              attachments: {
                detected: Boolean(node.querySelector('img,video,audio,[download]')),
              },
              dims: {
                chars: text.length,
                turn: order + 1,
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
  }

  function workbuddyConversationId(url) {
    try {
      const u = new URL(url);
      // /app/conversation/{id} and /app/chat/{id} (do NOT capture the segment name itself).
      const explicit =
        u.pathname.match(/^\/app\/(?:chat|conversation)\/([^/?#]+)/)?.[1] ||
        u.pathname.match(/^\/chat\/([^/?#]+)/)?.[1] ||
        null;
      if (explicit && !/^(new|home|index)$/i.test(explicit)) return explicit;
      const loose = u.pathname.match(/^\/app\/([^/?#]+)/)?.[1] || null;
      if (
        loose &&
        !/^(app|chat|conversation|login|settings|docs|home|projects|share|workspace)$/i.test(
          loose,
        )
      ) {
        return loose;
      }
      return (
        paramId(url, ['conversationId', 'conversation_id', 'cid', 'id', 'threadId']) ||
        domConvId()
      );
    } catch {
      return null;
    }
  }

  const workbuddy = {
    id: 'workbuddy',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '.cr-message-list-viewport, .cr-message-list, .conversation-shell__main, .conversation-shell, .chat-container, .wb-cb-chat, [class*="chat-container"], [class*="message-list"], [class*="scroll"], main, [role="main"]',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!/^(www\.)?workbuddy\.(ai|cn)$/.test(u.hostname)) return false;
        // Logged-in app shell + /app/conversation/{id} share/deep links.
        return /^\/app(\/|$)/.test(u.pathname) || /^\/chat(\/|$)/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => workbuddyConversationId(url),
    candidates(doc = document) {
      return workbuddyCandidates(doc);
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('workbuddy', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  /**
   * MiniMax Mavis web (cdn.hailuoai.com/mavis-chat, agent.minimax.cn/mavis?id=…):
   * assistant: .message-container-chat-content + .matrix-markdown / .mavis-chat-markdown-flow
   * user: .message-container-user-text / .mavis-user-message-bubble
   * Legacy Agent share pages still use .message.sent|.received + .matrix-markdown.
   */
  function minimaxHostOk(host) {
    return (
      /^(www\.)?agent\.minimax\.(io|cn)$/.test(host) ||
      /^(www\.)?agent\.minimaxi\.com$/.test(host) ||
      /^(www\.)?chat\.minimax(i)?\.(io|com|cn)$/.test(host)
    );
  }

  function minimaxStripNoise(node) {
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll(
          'script,style,button,svg,canvas,video,audio,[data-lookon-saved],.lookon-saved-host,.think-container,.tool-name,[class*="tool-name"],.matrix-markdown--thinking,.mavis-process-blocks,.mavis-process-sections,.mavis-assistant-reading-row,.mavis-compact-activity-group,.mavis-single-activity',
        )
        .forEach((n) => n.remove());
      return readable(copy);
    } catch {
      return readable(node);
    }
  }

  function minimaxAnswerBody(node) {
    const md = node.querySelector?.(
      '.matrix-markdown:not(.matrix-markdown--thinking), .mavis-chat-markdown-flow, .message-content .matrix-markdown, .message-content',
    );
    if (md) return md;
    if (node.matches?.('.matrix-markdown') && !node.classList.contains('matrix-markdown--thinking')) {
      return node;
    }
    return null;
  }

  function minimaxCandidates(doc = document) {
    const root =
      doc.querySelector(
        '.message-container-viewport, .messages-container, [data-testid="mavis-home-content"], main',
      ) || doc;
    const answers = outermost(
      queryAll(root, [
        // Current Mavis Code web
        '.message-container-chat-content',
        // Legacy Agent / share pages
        '.message.received',
        '.messages-container .message.received',
        '[class*="message"][class*="received"]',
        '.lookon-mm-assistant',
      ]),
    ).filter((node) => {
      try {
        if (node.querySelector?.('.matrix-markdown--thinking') && !minimaxAnswerBody(node)) {
          return false;
        }
        if (
          node.querySelector('.tool-name, [class*="tool-name"], .mavis-process-blocks') &&
          !minimaxAnswerBody(node)
        ) {
          return false;
        }
        return Boolean(minimaxAnswerBody(node) || readable(node).length >= 8);
      } catch {
        return true;
      }
    });
    const users = outermost(
      queryAll(root, [
        '.message-container-user-text',
        '.mavis-user-message-bubble',
        '.message.sent',
        '.messages-container .message.sent',
        '[class*="message"][class*="sent"]',
        '.lookon-mm-user',
      ]),
    );
    return answers
      .map((node, order) => {
        try {
          const body = minimaxAnswerBody(node) || node;
          const text = minimaxStripNoise(body);
          if (!text || text.length < 2) return null;
          let questionNode = users[order] || null;
          if (!questionNode) {
            for (let i = users.length - 1; i >= 0; i--) {
              const u = users[i];
              if (u === node || node.contains(u) || u.contains(node)) continue;
              const pos = node.compareDocumentPosition(u);
              if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
                questionNode = u;
                break;
              }
            }
          }
          let question = null;
          if (questionNode) {
            const qBody =
              questionNode.querySelector(
                '.message-container-user-text, .user-message-reference-text, .text-pretty, .message-content',
              ) || questionNode;
            question = readable(qBody);
          }
          if (question && question.length > 2000) question = question.slice(0, 2000);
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

  function minimaxConversationId(url) {
    try {
      const u = new URL(url);
      // Mavis: /mavis?id=<session>
      const id = String(u.searchParams.get('id') || '').trim();
      if (id && id.length >= 4) return id;
      const path =
        u.pathname.match(/\/(?:chat|session|task|c|share)\/([^/?#]+)/)?.[1] || null;
      if (path && !/^(legacy-chat|download|auth|login|oauth|mavis)$/i.test(path)) {
        return path;
      }
      return (
        paramId(url, ['chatID', 'chatId', 'chat_id', 'sessionId', 'session_id']) ||
        domConvId()
      );
    } catch {
      return null;
    }
  }

  const minimax = {
    id: 'minimax',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '.message-container-viewport, .messages-container, [class*="messages-container"], [class*="chat"], [class*="scroll"], main, [role="main"]',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!minimaxHostOk(u.hostname)) return false;
        // Primary: https://agent.minimax.cn/mavis?id=…
        if (/^\/mavis(\/|$)/.test(u.pathname)) return true;
        if (/^\/share(\/|$)/.test(u.pathname)) return true;
        if (u.searchParams.get('id') || u.searchParams.get('chatID') || u.searchParams.get('chatId')) {
          return true;
        }
        if (/legacy-chat|\/chat|\/task|\/session/i.test(u.pathname + u.search)) return true;
        return u.pathname === '/' || u.pathname === '';
      } catch {
        return false;
      }
    },
    conversationId: (url) => minimaxConversationId(url),
    candidates(doc = document) {
      return minimaxCandidates(doc);
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('minimax', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  /**
   * Perplexity layouts (legacy → 2026-09):
   * - User: group/query + span.select-text | group/user-bubble | .bg-subtle.rounded-2xl
   * - Answer: #markdown-content-N (may be empty shell) | .prose[data-renderer="lm"]
   * User bubbles also render with data-renderer="lm" — must exclude those from answers.
   */
  function perplexityInsideUserBubble(node) {
    try {
      return Boolean(
        node?.closest?.(
          '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"], .lookon-pplx-user',
        ),
      );
    } catch {
      return false;
    }
  }

  function perplexityStripNoise(node) {
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll(
          'script,style,button,svg,canvas,video,audio,[data-lookon-saved],.lookon-saved-host,span.citation,[data-pplx-citation],[class*="citation"]',
        )
        .forEach((n) => n.remove());
      return readable(copy);
    } catch {
      return readable(node);
    }
  }

  function perplexityQueryRoots(doc = document) {
    const hits = queryAll(doc, [
      '[class*="group/user-bubble"]',
      '[class*="group/query"]',
      'h1[class*="group/query"]',
      '[class*="group/query"] span.select-text',
      'div.bg-offset span.select-text',
      'div.bg-subtle.rounded-2xl',
      'button[data-testid="copy-query-button"]',
      '[data-testid="user-message"]',
      '.lookon-pplx-user',
    ]);
    return outermost(
      hits.map((n) => {
        let cur = n;
        for (let d = 0; cur && d < 8; d++, cur = cur.parentElement) {
          if (
            cur.matches?.(
              '[class*="group/user-bubble"], [class*="group/query"], [data-testid="user-message"], h1, div.bg-offset, div.bg-subtle, article, section, .lookon-pplx-user',
            )
          ) {
            return cur;
          }
        }
        return n;
      }),
    );
  }

  function perplexityDocOrder(a, b) {
    if (a === b) return 0;
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  }

  /** First answer prose inside a node — never a user-bubble lm. */
  function perplexityAnswerBody(node) {
    if (!node) return null;
    if (
      node.matches?.('[data-renderer="lm"], .prose, [class*="prose"], [data-testid="answer-content"]') &&
      !perplexityInsideUserBubble(node) &&
      perplexityStripNoise(node).length >= 2
    ) {
      return node;
    }
    const hits = node.querySelectorAll?.(
      '[data-renderer="lm"], .prose, [class*="prose"], [data-testid="answer-content"], .markdown, .markdown-body',
    );
    if (hits?.length) {
      for (const el of hits) {
        if (perplexityInsideUserBubble(el)) continue;
        if (perplexityStripNoise(el).length >= 2) return el;
      }
    }
    return !perplexityInsideUserBubble(node) ? node : null;
  }

  /**
   * Prefer per-turn slots. Do NOT put a slot parent and its inner lm in the same
   * outermost() pool — that collapses nested answers into one root.
   * If one slot wrongly wraps many turns, expand to its non-user lm children.
   */
  function perplexityAnswerRoots(doc = document) {
    const slotNodes = outermost(
      queryAll(doc, ['div[data-workflow-final-text]', '[class*="group/final-text"]']),
    );
    const fromSlots = [];
    for (const slot of slotNodes) {
      if (perplexityInsideUserBubble(slot)) continue;
      const lms = outermost(
        Array.from(
          slot.querySelectorAll?.(
            '[data-renderer="lm"], .prose[data-renderer="lm"], [data-testid="answer-content"]',
          ) || [],
        ).filter((n) => !perplexityInsideUserBubble(n) && perplexityStripNoise(n).length >= 2),
      );
      if (lms.length > 1) {
        // Mega-wrapper: keep each answer leaf so multi-turn sessions stay distinct.
        fromSlots.push(...lms);
      } else if (lms.length === 1) {
        fromSlots.push(slot);
      } else if (perplexityStripNoise(slot).length >= 2) {
        fromSlots.push(slot);
      }
    }

    const coveredBySlot = (n) =>
      fromSlots.some((s) => s === n || s.contains(n)) ||
      slotNodes.some((s) => s === n || s.contains(n));

    // Standalone lm / testid answers not already inside a final-text slot.
    const liveExtras = outermost(
      queryAll(doc, [
        '.prose[data-renderer="lm"]',
        '[data-renderer="lm"].prose',
        '[data-renderer="lm"]',
        '[data-testid="answer"]',
        '[data-testid="answer-content"]',
        '[data-testid*="answer"]',
        '.lookon-pplx-assistant',
        'div[class*="threadContentWidth"] .prose',
        'main article .prose',
        'main .prose',
      ]),
    ).filter(
      (n) =>
        !perplexityInsideUserBubble(n) &&
        !coveredBySlot(n) &&
        // Require real reply length so short chrome / chips are not treated as answers.
        perplexityStripNoise(n).length >= 40,
    );

    const merged = [...fromSlots, ...liveExtras].sort(perplexityDocOrder);
    if (merged.length) return merged;

    // Legacy: filled markdown-content-* (skip empty placeholders that block fallbacks).
    const byId = outermost(queryAll(doc, ['div[id^="markdown-content-"]'])).filter(
      (n) => perplexityStripNoise(n).length >= 2,
    );
    if (byId.length) return byId;

    return outermost(
      queryAll(doc, [
        'div[class*="threadContentWidth"] .prose.inline',
        'div[class*="threadContentWidth"] [class*="prose"]',
        '[class*="prose"][class*="prose-invert"].inline',
        '.prose.text-pretty',
      ]),
    ).filter((n) => !perplexityInsideUserBubble(n) && perplexityStripNoise(n).length >= 2);
  }

  function perplexityFollowingAnswer(questionNode, answers) {
    if (!questionNode || !answers?.length) return null;
    let best = null;
    for (const a of answers) {
      if (a === questionNode || questionNode.contains(a) || a.contains(questionNode)) continue;
      const pos = questionNode.compareDocumentPosition(a);
      if (!(pos & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (!best) {
        best = a;
        continue;
      }
      const vsBest = best.compareDocumentPosition(a);
      // Prefer the nearest following answer (not a later turn).
      if (vsBest & Node.DOCUMENT_POSITION_PRECEDING) best = a;
    }
    return best;
  }

  /** Pair by on-screen position — session sidebars break document-order FOLLOWING. */
  function perplexityNearestAnswer(questionNode, answers, used) {
    if (!questionNode || !answers?.length) return null;
    let qTop = 0;
    let qLeft = 0;
    try {
      const r = questionNode.getBoundingClientRect();
      qTop = r.top;
      qLeft = r.left;
    } catch {
      return perplexityFollowingAnswer(
        questionNode,
        answers.filter((a) => !used?.has(a)),
      );
    }
    let best = null;
    let bestScore = Infinity;
    for (const a of answers) {
      if (used?.has(a)) continue;
      if (a === questionNode || questionNode.contains(a) || a.contains(questionNode)) continue;
      let aTop = 0;
      let aLeft = 0;
      try {
        const r = a.getBoundingClientRect();
        aTop = r.top;
        aLeft = r.left;
      } catch {
        continue;
      }
      const dy = aTop - qTop;
      // Answer clearly above this question belongs to an earlier turn.
      if (dy < -48) continue;
      const score = dy + Math.abs(aLeft - qLeft) * 0.3;
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return (
      best ||
      perplexityFollowingAnswer(
        questionNode,
        answers.filter((a) => !used?.has(a)),
      )
    );
  }

  function perplexityCandidates(doc = document) {
    const answers = perplexityAnswerRoots(doc);
    const queries = perplexityQueryRoots(doc);

    // Prefer one row per user turn. Session pages often keep several queries mounted
    // while only the latest answer body is fully present — answer-rooted harvest
    // then collapses the catalog to a single green dot.
    if (queries.length) {
      const usedAnswers = new Set();
      const fromQueries = queries
        .map((questionNode, order) => {
          try {
            let question = perplexityStripNoise(questionNode);
            if (question && question.length > 2000) question = question.slice(0, 2000);
            if (!question || question.length < 2) return null;
            const answerNode = perplexityNearestAnswer(questionNode, answers, usedAnswers);
            if (answerNode) usedAnswers.add(answerNode);
            const body = answerNode ? perplexityAnswerBody(answerNode) || answerNode : null;
            const text = body ? perplexityStripNoise(body) : '';
            const pending = !text || text.length < 2;
            // Skip pure question duplicates of the answer prose.
            if (!pending && text === question) return null;
            const idAttr = String(answerNode?.id || questionNode.id || '').trim();
            return withDomTime(
              {
                node: answerNode || questionNode,
                questionNode,
                text: pending ? '' : text,
                question,
                order,
                pending: pending || undefined,
                messageId: idAttr || messageIdOf(answerNode || questionNode),
                before: question.slice(-240),
                after: null,
                attachments: {
                  detected: Boolean(
                    (answerNode || questionNode).querySelector?.('img,video,audio,[download]'),
                  ),
                },
                dims: {
                  chars: (pending ? question : text).length,
                  turn: order + 1,
                  hasCode: Boolean(body?.querySelector?.('pre,code')),
                  hasTable: Boolean(body?.querySelector?.('table')),
                },
              },
              questionNode,
              answerNode,
            );
          } catch {
            return null;
          }
        })
        .filter(Boolean);

      // Re-pair by Y position: each answer → closest query above it. Fixes sidebar
      // chips that steal (or miss) the only mounted reply via document order.
      if (fromQueries.length && answers.length) {
        const claimed = new Set();
        const sortedAnswers = answers.slice().sort((a, b) => {
          try {
            return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
          } catch {
            return 0;
          }
        });
        for (const a of sortedAnswers) {
          let aTop = 0;
          try {
            aTop = a.getBoundingClientRect().top;
          } catch {
            continue;
          }
          let best = null;
          let bestDy = Infinity;
          for (const c of fromQueries) {
            if (claimed.has(c)) continue;
            const qn = c.questionNode;
            if (!qn) continue;
            let qTop = 0;
            try {
              qTop = qn.getBoundingClientRect().top;
            } catch {
              continue;
            }
            const dy = aTop - qTop;
            if (dy < -24) continue;
            if (dy < bestDy) {
              bestDy = dy;
              best = c;
            }
          }
          if (!best) continue;
          const body = perplexityAnswerBody(a) || a;
          const text = perplexityStripNoise(body);
          if (!text || text.length < 2 || text === best.question) continue;
          claimed.add(best);
          usedAnswers.add(a);
          best.node = a;
          best.text = text;
          best.pending = undefined;
          best.dims = {
            ...(best.dims || {}),
            chars: text.length,
            hasCode: Boolean(body?.querySelector?.('pre,code')),
            hasTable: Boolean(body?.querySelector?.('table')),
          };
        }
      }

      if (fromQueries.length) {
        // Keep orphan answers (no paired query) so we do not drop the only visible reply.
        const orphans = answers
          .filter((n) => !usedAnswers.has(n))
          .map((node, i) => {
            try {
              const body = perplexityAnswerBody(node) || node;
              const text = perplexityStripNoise(body);
              if (!text || text.length < 2) return null;
              // Prefer nearest preceding user bubble even if already paired — better than
              // "未获取到对应问题" for session pages that remount only the latest ask.
              let questionNode = null;
              for (let q = queries.length - 1; q >= 0; q--) {
                const u = queries[q];
                if (u === node || node.contains(u) || u.contains(node)) continue;
                if (node.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_PRECEDING) {
                  questionNode = u;
                  break;
                }
              }
              let question = questionNode ? perplexityStripNoise(questionNode) : null;
              if (question && question.length > 2000) question = question.slice(0, 2000);
              if (!question || question === text) {
                question = `（续）${text.replace(/\s+/g, ' ').trim().slice(0, 72)}`;
              }
              return {
                node,
                questionNode,
                text,
                question,
                order: fromQueries.length + i,
                messageId: String(node.id || '').trim() || messageIdOf(node),
                before: question.slice(-240),
                after: null,
                attachments: {
                  detected: Boolean(node.querySelector('img,video,audio,[download]')),
                },
                dims: {
                  chars: text.length,
                  turn: fromQueries.length + i + 1,
                  hasCode: Boolean(body.querySelector('pre,code')),
                  hasTable: Boolean(body.querySelector('table')),
                },
              };
            } catch {
              return null;
            }
          })
          .filter(Boolean);
        return orphans.length ? fromQueries.concat(orphans) : fromQueries;
      }
    }

    return answers
      .map((node, order) => {
        try {
          const body = perplexityAnswerBody(node) || node;
          const text = perplexityStripNoise(body);
          if (!text || text.length < 2) return null;
          let questionNode = queries[order] || null;
          if (!questionNode) {
            for (let i = queries.length - 1; i >= 0; i--) {
              const u = queries[i];
              if (u === node || node.contains(u) || u.contains(node)) continue;
              const pos = node.compareDocumentPosition(u);
              if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
                questionNode = u;
                break;
              }
            }
          }
          let question = questionNode ? perplexityStripNoise(questionNode) : null;
          if (question && question.length > 2000) question = question.slice(0, 2000);
          const idAttr = String(node.id || '').trim();
          return {
            node,
            questionNode,
            text,
            question,
            order,
            messageId: idAttr || messageIdOf(node),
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

  const perplexity = {
    id: 'perplexity',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        'div[class*="threadContentWidth"], main, [class*="thread"], [class*="scroll"], #root',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!/^(www\.)?perplexity\.ai$/.test(u.hostname)) return false;
        // /search, /session, /thread, library, page, chat — plus home shell for SPA.
        if (
          /^\/(?:search|chat|library|page|thread|session)(\/|$)/.test(u.pathname) ||
          u.pathname === '/' ||
          u.pathname === ''
        ) {
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    conversationId: (url) => {
      try {
        const u = new URL(url);
        const slug =
          u.pathname.match(
            /^\/(?:search|chat|library|page|thread|session)\/([^/?#]+)/,
          )?.[1] || null;
        if (slug && !/^(new|home|index)$/i.test(slug)) {
          try {
            return decodeURIComponent(slug);
          } catch {
            return slug;
          }
        }
        return paramId(url, ['threadId', 'thread_id', 'id']) || domConvId();
      } catch {
        return null;
      }
    },
    candidates(doc = document) {
      return perplexityCandidates(doc);
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('perplexity', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  /**
   * Pair assistant nodes with the nearest preceding user node (document order).
   * Used when user/assistant sits are not direct siblings (Claude / CodeBuddy shells).
   */
  function pairByDocOrder(answers, users, contentSel) {
    return outermost(answers)
      .map((node, order) => {
        try {
          const body = (contentSel && node.querySelector?.(contentSel)) || node;
          const text = readable(body);
          if (!text || text.length < 2) return null;
          let questionNode = null;
          for (let i = users.length - 1; i >= 0; i--) {
            const u = users[i];
            if (!u || u === node) continue;
            try {
              if (node.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_PRECEDING) {
                questionNode = u;
                break;
              }
            } catch {
              /* ignore */
            }
          }
          if (!questionNode && users[order]) questionNode = users[order];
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
              hasCode: Boolean(body.querySelector?.('pre,code')),
              hasTable: Boolean(body.querySelector?.('table')),
            },
          };
        } catch {
          return null;
        }
      })
      .filter((c) => c?.text);
  }

  function claudeStripNoise(node) {
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll(
          'script,style,button,svg,[data-testid="message-actions"],[data-cds="TurnStatus"],[data-find-omitted],.sr-only,[data-lookon-saved],.lookon-saved-host',
        )
        .forEach((n) => n.remove());
      return readable(copy);
    } catch {
      return readable(node);
    }
  }

  function claudeAnswerBody(node) {
    const blocks = node.querySelectorAll?.(
      '[data-perf-reply-text], .standard-markdown, .font-claude-response, .font-claude-message',
    );
    if (blocks?.length) {
      const parts = [];
      for (const b of blocks) {
        if (b.parentElement?.closest?.('[data-perf-reply-text], .standard-markdown')) continue;
        const t = claudeStripNoise(b);
        if (t) parts.push(t);
      }
      if (parts.length) return { el: blocks[0], text: parts.join('\n\n') };
    }
    return { el: node, text: claudeStripNoise(node) };
  }

  function claudeCandidates(doc = document) {
    const root = doc.querySelector('main, [role="main"]') || doc;
    const answers = outermost(
      queryAll(root, [
        '[data-testid="assistant-message"]',
        '.font-claude-message',
        '.font-claude-response',
        '.lookon-claude-assistant',
      ]),
    );
    const users = outermost(
      queryAll(root, ['[data-testid="user-message"]', '.lookon-claude-user']),
    );
    return outermost(answers)
      .map((node, order) => {
        try {
          const { el: body, text } = claudeAnswerBody(node);
          if (!text || text.length < 2) return null;
          let questionNode = null;
          for (let i = users.length - 1; i >= 0; i--) {
            const u = users[i];
            if (!u || u === node) continue;
            try {
              if (node.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_PRECEDING) {
                questionNode = u;
                break;
              }
            } catch {
              /* ignore */
            }
          }
          if (!questionNode && users[order]) questionNode = users[order];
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
              hasCode: Boolean(body.querySelector?.('pre,code') || node.querySelector?.('pre,code')),
              hasTable: Boolean(body.querySelector?.('table') || node.querySelector?.('table')),
            },
          };
        } catch {
          return null;
        }
      })
      .filter((c) => c?.text);
  }

  const claude = {
    id: 'claude',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '[data-testid="conversation-turn-list"], main, [role="main"], [class*="overflow-y"]',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!/^(www\.)?claude\.ai$/.test(u.hostname)) return false;
        return /^\/chat\/[^/]+/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => {
      try {
        const id = new URL(url).pathname.match(/^\/chat\/([^/?#]+)/)?.[1] || null;
        if (id && !/^(new|home|index)$/i.test(id)) return id;
        return null;
      } catch {
        return null;
      }
    },
    candidates(doc = document) {
      return claudeCandidates(doc);
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('claude', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  function qwenStripNoise(node) {
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll(
          'script,style,button,svg,.copy-response-button,.qwen-chat-thinking-status-card-title-text,[class*="thinking"],[data-lookon-saved],.lookon-saved-host',
        )
        .forEach((n) => n.remove());
      return readable(copy);
    } catch {
      return readable(node);
    }
  }

  function qwenAnswerBody(node) {
    const body =
      node.querySelector?.(
        '.response-message-content.phase-answer, .response-message-content, .custom-qwen-markdown, .qwen-markdown',
      ) || node;
    return { el: body, text: qwenStripNoise(body) };
  }

  function qwenCandidates(doc = document) {
    const root = doc.querySelector('main, [role="main"], #chat-message-container, .chat-content') || doc;
    const answers = outermost(
      queryAll(root, [
        '.qwen-chat-message-assistant',
        '.chat-response-message',
        '.lookon-qwen-assistant',
      ]),
    );
    const users = outermost(
      queryAll(root, [
        '.chat-user-message',
        '.user-message-content',
        '.qwen-chat-message-user',
        '.lookon-qwen-user',
      ]),
    );
    return outermost(answers)
      .map((node, order) => {
        try {
          const { el: body, text } = qwenAnswerBody(node);
          if (!text || text.length < 2) return null;
          let questionNode = null;
          for (let i = users.length - 1; i >= 0; i--) {
            const u = users[i];
            if (!u || u === node) continue;
            try {
              if (node.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_PRECEDING) {
                questionNode = u;
                break;
              }
            } catch {
              /* ignore */
            }
          }
          if (!questionNode && users[order]) questionNode = users[order];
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
                hasCode: Boolean(body.querySelector?.('pre,code') || node.querySelector?.('pre,code')),
                hasTable: Boolean(body.querySelector?.('table') || node.querySelector?.('table')),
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

  const qwen = {
    id: 'qwen',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '#chat-message-container, .chat-content, main, [role="main"], [class*="overflow-y"]',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!/^(www\.)?chat\.qwen\.ai$/.test(u.hostname)) return false;
        return /^\/c\/[^/]+/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => {
      try {
        const id = new URL(url).pathname.match(/^\/c\/([^/?#]+)/)?.[1] || null;
        if (id && !/^(new|home|index)$/i.test(id)) return id;
        return null;
      } catch {
        return null;
      }
    },
    candidates(doc = document) {
      return qwenCandidates(doc);
    },
    record(c, url = location.href, title = document.title) {
      return makeRecord('qwen', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  globalThis.LookonSavedAdapters = Object.assign(globalThis.LookonSavedAdapters || {}, {
    workbuddy,
    minimax,
    perplexity,
    claude,
    qwen,
  });
})();
