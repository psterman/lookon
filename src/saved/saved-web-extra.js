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
    // Dedupe first — queryAll + ancestor remap often repeats the same root,
    // and identical refs would otherwise all survive the contains() filter.
    const unique = [...new Set((nodes || []).filter(Boolean))];
    return unique.filter(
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

  // Prefer numeric fallback — some DOM shims omit Node.DOCUMENT_POSITION_*.
  const DOC_PRECEDING = (typeof Node !== 'undefined' && Node.DOCUMENT_POSITION_PRECEDING) || 2;
  const DOC_FOLLOWING = (typeof Node !== 'undefined' && Node.DOCUMENT_POSITION_FOLLOWING) || 4;

  function previousUser(node, userSels) {
    // Climb out of nested answer bodies (.cr-text-block > .cr-markdown) to walk list rows.
    let host = node;
    for (let depth = 0; host && depth < 24; depth++) {
      let cur = host.previousElementSibling;
      for (let i = 0; cur && i < 16; i++, cur = cur.previousElementSibling) {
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
        // Nested: message row wraps the user bubble.
        try {
          const nested = cur.querySelector?.(userSels.join(','));
          if (nested) return nested;
        } catch {
          /* ignore */
        }
      }
      host = host.parentElement;
    }
    return null;
  }

  /** True when `a` appears before `b` in tree order (shim-safe). */
  function nodeAppearsBefore(a, b) {
    if (!a || !b || a === b) return false;
    try {
      const pos = a.compareDocumentPosition(b);
      // Healthy DOM: FOLLOWING means b is after a.
      if (pos & DOC_FOLLOWING) return true;
      if (pos & DOC_PRECEDING) return false;
    } catch {
      /* fall through */
    }
    // Nested shims (e.g. linkedom) may always report PRECEDING — use child index paths.
    const path = (n) => {
      const idxs = [];
      let cur = n;
      for (let d = 0; cur && cur.parentNode && d < 64; d++) {
        const kids = cur.parentNode.childNodes;
        let at = -1;
        for (let i = 0; i < kids.length; i++) {
          if (kids[i] === cur) {
            at = i;
            break;
          }
        }
        idxs.push(at);
        cur = cur.parentNode;
      }
      return idxs.reverse();
    };
    const pa = path(a);
    const pb = path(b);
    const n = Math.min(pa.length, pb.length);
    for (let i = 0; i < n; i++) {
      if (pa[i] !== pb[i]) return pa[i] < pb[i];
    }
    return pa.length < pb.length;
  }

  /** Nearest user bubble that precedes `node` in document order (never index-pair). */
  function nearestPrecedingUser(node, users) {
    if (!node || !users?.length) return null;
    let best = null;
    for (const u of users) {
      if (!u || u === node || node.contains(u) || u.contains(node)) continue;
      if (!nodeAppearsBefore(u, node)) continue;
      // Keep the latest preceding user regardless of `users` array order.
      if (!best || nodeAppearsBefore(best, u)) best = u;
    }
    return best;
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

  const WB_USER_SELS = [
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
  ];

  function workbuddyUserText(node) {
    if (!node) return '';
    const qBody =
      node.querySelector?.(
        '.cr-user-content, .cr-self-bubble, .cb-user-message, [class*="user"]',
      ) || node;
    let question = readable(qBody);
    if (question.length > 2000) question = question.slice(0, 2000);
    return question;
  }

  /**
   * WorkBuddy web (workbuddy.cn/app/conversation/…): .cr-markdown + .cr-self-message
   * Desktop/legacy still uses .cb-assistant-message / .cb-user-message.
   * Pair by document order (never users[i]↔answers[i]) and keep pending user turns
   * so virtualized windows still grow a complete catalog.
   */
  function workbuddyCandidates(doc = document) {
    const root =
      doc.querySelector(
        '.cr-message-list-viewport, .cr-message-list__content, .cr-message-list, .conversation-shell, .chat-container, .wb-cb-chat, main, [role="main"]',
      ) || doc;
    const answers = outermost(
      queryAll(root, [
        // Prefer assistant shells when present (one row per turn).
        '.cr-assistant-message',
        '[class*="_assistantMessage_"]',
        '[class*="assistantMessage"]',
        '[data-message-role="assistant"]',
        '[data-role="assistant"]',
        '[data-message-author-role="assistant"]',
        '.assistant-message',
        '[class*="assistant-message"]:not([class*="assistant-message-tool"])',
        '[class*="AssistantMessage"]',
        '.lookon-wb-assistant',
        '.cb-assistant-message',
        // Live web conversation stream (2025–2026) — markdown bodies
        '.cr-text-block .cr-markdown',
        '.cr-markdown',
        // Desktop / legacy cb-chat-ui
        '.cb-markdown[data-md-theme="answer"]',
        '.cb-markdown',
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
    const users = outermost(queryAll(root, WB_USER_SELS));
    const rows = [];
    const claimedUsers = new Set();
    answers.forEach((node, order) => {
      try {
        const body =
          node.matches?.('.cr-markdown, .cb-markdown')
            ? node
            : node.querySelector('.cr-markdown, .cb-markdown') ||
              node.querySelector(MD) ||
              node;
        const text = readable(body);
        if (!text || text.length < 2) return;
        // Climb first (nested .cr-markdown), then document-order scan — never users[i].
        const questionNode =
          previousUser(node, WB_USER_SELS) || nearestPrecedingUser(node, users);
        const question = workbuddyUserText(questionNode);
        if (questionNode) claimedUsers.add(questionNode);
        const reqId = String(
          node.getAttribute?.('data-message-request-id') ||
            node.querySelector?.('[data-message-request-id]')?.getAttribute(
              'data-message-request-id',
            ) ||
            '',
        ).trim();
        rows.push(
          withDomTime(
            {
              node,
              questionNode,
              text,
              question: question || null,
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
          ),
        );
      } catch {
        /* skip */
      }
    });

    // Collapse tool/stream fragments that share one human prompt — keep the richest answer.
    const byQuestion = new Map();
    const unique = [];
    for (const c of rows) {
      const qKey = String(c.question || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 160);
      if (qKey.length >= 2) {
        const prev = byQuestion.get(qKey);
        if (prev != null) {
          const old = unique[prev];
          if ((c.text || '').length >= (old.text || '').length) {
            unique[prev] = {
              ...old,
              ...c,
              question: c.question || old.question,
              questionNode: c.questionNode || old.questionNode,
              text: c.text || old.text,
              order: Math.min(old.order ?? c.order, c.order ?? old.order),
            };
          }
          continue;
        }
        byQuestion.set(qKey, unique.length);
      }
      unique.push(c);
    }

    // User prompts still mounted without a scraped answer (virtualized / streaming).
    users.forEach((u, i) => {
      if (claimedUsers.has(u)) return;
      const question = workbuddyUserText(u);
      if (!question || question.length < 2) return;
      const qKey = question.replace(/\s+/g, ' ').trim().slice(0, 160);
      if (qKey.length >= 2 && byQuestion.has(qKey)) return;
      unique.push(
        withDomTime(
          {
            node: u,
            questionNode: u,
            text: '',
            question,
            order: unique.length + i,
            messageId: messageIdOf(u),
            before: question.slice(-240),
            after: null,
            pending: true,
            attachments: { detected: false },
            dims: { chars: 0, turn: unique.length + 1, hasCode: false, hasTable: false },
          },
          u,
        ),
      );
    });

    return unique
      .map((c, order) => ({ ...c, order, dims: { ...(c.dims || {}), turn: order + 1 } }))
      .filter((c) => c?.question || c?.text);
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
   * MiniMax Mavis web (agent.minimax.cn/mavis?id=…):
   * Prefer per-turn shells — one chat page has a SINGLE .message-container-chat-content
   * wrapper around ALL turns; catalog must use [data-testid=message-item][data-role=…].
   * Legacy Agent share pages still use .message.sent|.received + .matrix-markdown.
   */
  function minimaxHostOk(host) {
    return (
      /^(www\.)?agent\.minimax\.(io|cn)$/.test(host) ||
      /^(www\.)?agent\.minimaxi\.com$/.test(host) ||
      /^(www\.)?chat\.minimax(i)?\.(io|com|cn)$/.test(host)
    );
  }

  const MM_USER_SELS = [
    '[data-testid="message-item"][data-role="user"]',
    '[data-testid="message-item"][data-role="human"]',
    '.mavis-user-message-bubble',
    '.message-container-user-text',
    '.message.sent',
    '.messages-container .message.sent',
    '[class*="message"][class*="sent"]',
    '.lookon-mm-user',
  ];

  /** HTML → markdown-ish text so tip md-lite can re-render bold/lists. */
  function minimaxHtmlToMd(node) {
    if (!node) return '';
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll(
          'script,style,button,svg,canvas,video,audio,[data-lookon-saved],.lookon-saved-host,.think-container,.tool-name,[class*="tool-name"],.matrix-markdown--thinking,.mavis-process-blocks,.mavis-process-sections,.mavis-turn-process-disclosure,.mavis-assistant-reading-row,.mavis-compact-activity-group,.mavis-single-activity,.mavis-user-message-actions',
        )
        .forEach((n) => n.remove());
      copy.querySelectorAll('pre').forEach((n) => {
        n.textContent = '\n```\n' + (n.textContent || '') + '\n```\n';
      });
      copy.querySelectorAll('strong,b').forEach((n) => {
        const t = String(n.textContent || '').trim();
        n.replaceWith(copy.ownerDocument.createTextNode(t ? `**${t}**` : ''));
      });
      copy.querySelectorAll('em,i').forEach((n) => {
        const t = String(n.textContent || '').trim();
        n.replaceWith(copy.ownerDocument.createTextNode(t ? `*${t}*` : ''));
      });
      copy.querySelectorAll('h1,h2,h3').forEach((n) => {
        const level = Number(n.tagName.slice(1)) || 2;
        const t = String(n.textContent || '').trim();
        n.replaceWith(
          copy.ownerDocument.createTextNode(t ? `\n${'#'.repeat(level)} ${t}\n` : '\n'),
        );
      });
      copy.querySelectorAll('li').forEach((n) => {
        const t = String(n.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        const parent = n.parentElement;
        const ordered = parent && /^ol$/i.test(parent.tagName);
        n.textContent = t ? `${ordered ? '1. ' : '- '}${t}` : '';
      });
      copy.querySelectorAll('blockquote').forEach((n) => {
        const lines = String(n.textContent || '')
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => `> ${l}`);
        n.replaceWith(copy.ownerDocument.createTextNode(lines.length ? `\n${lines.join('\n')}\n` : ''));
      });
      copy.querySelectorAll('br').forEach((n) => {
        n.replaceWith(copy.ownerDocument.createTextNode('\n'));
      });
      copy.querySelectorAll('p,div,li,h1,h2,h3,blockquote,tr').forEach((n) => {
        n.append('\n');
      });
      return String(copy.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      return readable(node);
    }
  }

  function minimaxStripNoise(node) {
    return minimaxHtmlToMd(node);
  }

  function minimaxAnswerBody(node) {
    // Prefer the outer message-content markdown; nested --shifted / flow copies duplicate text.
    const md =
      node.querySelector?.(
        '.matrix-markdown.message-content, .message-content .matrix-markdown:not(.matrix-markdown--thinking)',
      ) ||
      node.querySelector?.(
        '.matrix-markdown:not(.matrix-markdown--thinking), .mavis-chat-markdown-flow, .message-content',
      );
    if (md) return md;
    if (node.matches?.('.matrix-markdown') && !node.classList.contains('matrix-markdown--thinking')) {
      return node;
    }
    return null;
  }

  function minimaxUserText(node) {
    if (!node) return '';
    const qBody =
      node.querySelector?.(
        '.message-container-user-text, [data-testid="user-message-bubble"], .user-message-reference-text, .text-pretty, .message-content',
      ) || node;
    let question = minimaxStripNoise(qBody);
    // Drop trailing timestamp chrome like「8/24 16:14」when the bubble wrapper is used.
    question = String(question || '')
      .replace(/\n?\s*\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2}\s*$/u, '')
      .trim();
    if (question.length > 2000) question = question.slice(0, 2000);
    return question;
  }

  function minimaxMessageId(node) {
    const raw = String(
      node?.getAttribute?.('data-message-id') ||
        node?.getAttribute?.('data-message-render-key') ||
        '',
    ).trim();
    if (raw.length >= 6) return raw;
    return messageIdOf(node);
  }

  function minimaxCandidates(doc = document) {
    const root =
      doc.querySelector(
        '.message-container-viewport, .messages-container, [data-testid="mavis-home-content"], main',
      ) || doc;
    // Prefer per-turn items. Outer .message-container-chat-content is one shell for the whole chat.
    const turnAnswers = outermost(
      queryAll(root, [
        '[data-testid="message-item"][data-role="assistant"]',
        '[data-testid="message-item"][data-role="ai"]',
        '[data-testid="message-item"][data-role="bot"]',
      ]),
    );
    const legacyAnswers = outermost(
      queryAll(root, [
        '.message.received',
        '.messages-container .message.received',
        '[class*="message"][class*="received"]',
        '.lookon-mm-assistant',
      ]),
    );
    const answers = (turnAnswers.length ? turnAnswers : legacyAnswers).filter((node) => {
      try {
        // Skip pure process / thinking shells with no prose answer.
        if (node.querySelector?.('.matrix-markdown--thinking') && !minimaxAnswerBody(node)) {
          return false;
        }
        if (
          node.querySelector(
            '.tool-name, [class*="tool-name"], .mavis-process-blocks, .mavis-turn-process-disclosure',
          ) &&
          !minimaxAnswerBody(node)
        ) {
          return false;
        }
        return Boolean(minimaxAnswerBody(node) || readable(node).length >= 8);
      } catch {
        return true;
      }
    });
    const users = outermost(queryAll(root, MM_USER_SELS));
    return answers
      .map((node, order) => {
        try {
          const body = minimaxAnswerBody(node) || node;
          const text = minimaxStripNoise(body);
          if (!text || text.length < 2) return null;
          // Climb / document-order — never users[order] (tool rows shift indices).
          const questionNode =
            previousUser(node, MM_USER_SELS) || nearestPrecedingUser(node, users);
          const question = minimaxUserText(questionNode) || null;
          return withDomTime(
            {
              node,
              questionNode,
              text,
              question,
              order,
              messageId: minimaxMessageId(node),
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

  /**
   * Prefer document-order FOLLOWING (normal thread). Only fall back to Y-nearest
   * when the next unused answer is not below this query (sidebar / virtualized).
   */
  function perplexityNearestAnswer(questionNode, answers, used) {
    if (!questionNode || !answers?.length) return null;
    const unused = answers.filter((a) => !used?.has(a));
    const byDoc = perplexityFollowingAnswer(questionNode, unused);
    if (byDoc) {
      try {
        const qTop = questionNode.getBoundingClientRect().top;
        const aTop = byDoc.getBoundingClientRect().top;
        // Following in DOM and not clearly above → keep thread order.
        if (aTop - qTop >= -48) return byDoc;
      } catch {
        return byDoc;
      }
    }
    let qTop = 0;
    let qLeft = 0;
    try {
      const r = questionNode.getBoundingClientRect();
      qTop = r.top;
      qLeft = r.left;
    } catch {
      return byDoc;
    }
    let best = null;
    let bestScore = Infinity;
    for (const a of unused) {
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
    return best || byDoc;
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

      // Only hydrate still-pending queries by Y. Never cross-rewire turns that
      // already have a document-order answer (that scrambled flat fixtures).
      if (fromQueries.length && answers.length) {
        const claimed = new Set(fromQueries.filter((c) => c && !c.pending && c.text));
        const sortedAnswers = answers.slice().sort((a, b) => {
          try {
            return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
          } catch {
            return 0;
          }
        });
        for (const a of sortedAnswers) {
          if (usedAnswers.has(a)) continue;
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
            if (c.text && !c.pending) continue;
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
          const idAttr = String(a?.id || best.questionNode?.id || '').trim();
          best.messageId = idAttr || messageIdOf(a || best.questionNode);
          best.dims = {
            ...(best.dims || {}),
            chars: text.length,
            hasCode: Boolean(body?.querySelector?.('pre,code')),
            hasTable: Boolean(body?.querySelector?.('table')),
          };
        }
      }

      if (fromQueries.length) {
        // Extra answer roots (related/prose clones) must enrich the nearest query —
        // never invent a「（续）」catalog row (that became a flickering 4th ghost turn).
        for (const node of answers.filter((n) => !usedAnswers.has(n))) {
          try {
            const body = perplexityAnswerBody(node) || node;
            const text = perplexityStripNoise(body);
            if (!text || text.length < 2) continue;
            let best = null;
            let bestDy = Infinity;
            let aTop = 0;
            try {
              aTop = node.getBoundingClientRect().top;
            } catch {
              aTop = 0;
            }
            for (const c of fromQueries) {
              const qn = c.questionNode;
              if (!qn) continue;
              let qTop = 0;
              try {
                qTop = qn.getBoundingClientRect().top;
              } catch {
                continue;
              }
              const dy = aTop - qTop;
              if (dy < -48) continue;
              if (dy < bestDy) {
                bestDy = dy;
                best = c;
              }
            }
            if (!best) continue;
            if (text === best.question) continue;
            if (!best.text || text.length > best.text.length) {
              best.node = node;
              best.text = text;
              best.pending = undefined;
              best.dims = {
                ...(best.dims || {}),
                chars: text.length,
                hasCode: Boolean(body?.querySelector?.('pre,code')),
                hasTable: Boolean(body?.querySelector?.('table')),
              };
            }
            usedAnswers.add(node);
          } catch {
            /* ignore */
          }
        }
        return fromQueries;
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

  /** HTML → markdown-ish text so tip md-lite can re-render headings/lists/bold. */
  function claudeHtmlToMd(node) {
    if (!node) return '';
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll(
          'script,style,button,svg,[data-testid="message-actions"],[data-testid^="action-bar-"],[data-cds="TurnStatus"],[data-find-omitted],.sr-only,[data-lookon-saved],.lookon-saved-host',
        )
        .forEach((n) => n.remove());
      copy.querySelectorAll('pre').forEach((n) => {
        n.textContent = '\n```\n' + (n.textContent || '') + '\n```\n';
      });
      copy.querySelectorAll('strong,b').forEach((n) => {
        const t = String(n.textContent || '').trim();
        n.replaceWith(copy.ownerDocument.createTextNode(t ? `**${t}**` : ''));
      });
      copy.querySelectorAll('em,i').forEach((n) => {
        const t = String(n.textContent || '').trim();
        n.replaceWith(copy.ownerDocument.createTextNode(t ? `*${t}*` : ''));
      });
      copy.querySelectorAll('h1,h2,h3,h4').forEach((n) => {
        const level = Math.min(3, Number(n.tagName.slice(1)) || 2);
        const t = String(n.textContent || '').trim();
        n.replaceWith(
          copy.ownerDocument.createTextNode(t ? `\n${'#'.repeat(level)} ${t}\n` : '\n'),
        );
      });
      copy.querySelectorAll('li').forEach((n) => {
        const t = String(n.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        const parent = n.parentElement;
        const ordered = parent && /^ol$/i.test(parent.tagName);
        n.textContent = t ? `${ordered ? '1. ' : '- '}${t}` : '';
      });
      copy.querySelectorAll('blockquote').forEach((n) => {
        const lines = String(n.textContent || '')
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => `> ${l}`);
        n.replaceWith(
          copy.ownerDocument.createTextNode(lines.length ? `\n${lines.join('\n')}\n` : ''),
        );
      });
      copy.querySelectorAll('br').forEach((n) => {
        n.replaceWith(copy.ownerDocument.createTextNode('\n'));
      });
      copy.querySelectorAll('p,div,li,h1,h2,h3,h4,blockquote,tr').forEach((n) => {
        n.append('\n');
      });
      return String(copy.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      return readable(node);
    }
  }

  function claudeStripNoise(node) {
    return claudeHtmlToMd(node);
  }

  function claudeUserText(node) {
    if (!node) return '';
    const bubble =
      node.matches?.('[data-testid="user-message"]')
        ? node
        : node.querySelector?.('[data-testid="user-message"]') || node;
    return claudeStripNoise(bubble);
  }

  function claudeAnswerBody(node) {
    if (!node) return { el: null, text: '' };
    const blocks = node.querySelectorAll?.(
      '[data-perf-reply-text], .standard-markdown, .font-claude-response-body, .font-claude-response, .font-claude-message',
    );
    if (blocks?.length) {
      const parts = [];
      let first = null;
      for (const b of blocks) {
        // Skip nested duplicates (markdown inside markdown).
        if (b.parentElement?.closest?.('[data-perf-reply-text], .standard-markdown') === b.parentElement) {
          /* keep */
        }
        if (
          b.parentElement?.closest?.(
            '[data-perf-reply-text], .standard-markdown, .font-claude-response-body',
          ) &&
          b.parentElement?.closest?.(
            '[data-perf-reply-text], .standard-markdown, .font-claude-response-body',
          ) !== b
        ) {
          const nestHost = b.parentElement.closest(
            '[data-perf-reply-text], .standard-markdown, .font-claude-response-body',
          );
          if (nestHost && nestHost !== b && Array.from(blocks).includes(nestHost)) continue;
        }
        const t = claudeStripNoise(b);
        if (!t) continue;
        if (!first) first = b;
        parts.push(t);
      }
      if (parts.length) return { el: first || blocks[0], text: parts.join('\n\n') };
    }
    return { el: node, text: claudeStripNoise(node) };
  }

  function claudeIsUserNode(node) {
    if (!node) return false;
    try {
      if (node.matches?.('[data-testid="user-message"], .lookon-claude-user')) return true;
      if (node.querySelector?.(':scope > [data-testid="user-message"], [data-testid="user-message"]')) {
        // Wrapper that hosts the user bubble (transcript-row / render-count).
        if (!claudeIsAssistantNode(node)) return true;
      }
      const cls = String(node.className || '');
      if (/(?:^|\s|!)font-user-message(?:\s|$)/.test(cls)) return true;
    } catch {
      /* ignore */
    }
    return false;
  }

  function claudeIsAssistantNode(node) {
    if (!node) return false;
    try {
      if (
        node.matches?.(
          '[data-testid="assistant-message"], [data-is-streaming], .font-claude-response, .font-claude-message, .lookon-claude-assistant',
        )
      ) {
        return true;
      }
      // 2026 layouts often drop assistant-message testid; streaming flag + markdown body.
      if (node.hasAttribute?.('data-is-streaming')) return true;
      if (
        node.querySelector?.(
          ':scope > [data-is-streaming], [data-testid="assistant-message"], .standard-markdown, [data-perf-reply-text], .font-claude-response',
        ) &&
        !node.querySelector?.('[data-testid="user-message"]')
      ) {
        return true;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  function claudeRoleOf(node) {
    if (claudeIsUserNode(node) && !claudeIsAssistantNode(node)) return 'user';
    if (claudeIsAssistantNode(node) && !node.querySelector?.('[data-testid="user-message"]')) {
      return 'assistant';
    }
    if (node.querySelector?.('[data-testid="user-message"]')) return 'user';
    if (
      node.querySelector?.(
        '[data-testid="assistant-message"], [data-is-streaming], .standard-markdown, [data-perf-reply-text]',
      )
    ) {
      return 'assistant';
    }
    return '';
  }

  function claudePickTurnNodes(doc) {
    const root = doc.querySelector('main, [role="main"]') || doc;
    // Preferred: transcript rows keep user/assistant in display order (late 2025+).
    const rows = outermost(
      Array.from(root.querySelectorAll?.('[data-testid="transcript-row"]') || []),
    );
    if (rows.length) return rows;

    // Next: React render wrappers used by Claude for each bubble.
    const renders = outermost(
      Array.from(root.querySelectorAll?.('[data-test-render-count]') || []),
    );
    if (renders.length) return renders;

    // Fallback: collect message nodes and sort by document order.
    const mixed = outermost(
      queryAll(root, [
        '[data-testid="user-message"]',
        '[data-testid="assistant-message"]',
        '[data-is-streaming]',
        '.font-claude-response',
        '.font-claude-message',
        '.lookon-claude-assistant',
        '.lookon-claude-user',
      ]),
    );
    return mixed.slice().sort((a, b) => {
      try {
        const pos = a.compareDocumentPosition(b);
        if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
        if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      } catch {
        /* ignore */
      }
      return 0;
    });
  }

  function claudeCandidates(doc = document) {
    const turns = claudePickTurnNodes(doc)
      .map((node) => {
        const role = claudeRoleOf(node);
        if (!role) return null;
        return { node, role };
      })
      .filter(Boolean);
    if (!turns.length) return [];

    const rows = [];
    let order = 0;
    const push = (questionNode, answerNode, pending) => {
      const question = questionNode ? claudeUserText(questionNode) : null;
      const { el: body, text } = answerNode
        ? claudeAnswerBody(answerNode)
        : { el: null, text: '' };
      const qOk = String(question || '').trim().length >= 2;
      const aOk = String(text || '').trim().length >= 2;
      if (!qOk && !aOk) return;
      // Catalog drops prompt-less ghosts — require a human question.
      if (!qOk) return;
      const node = answerNode || questionNode;
      rows.push({
        node: answerNode || null,
        questionNode,
        text: aOk ? text : '',
        question,
        order,
        messageId: messageIdOf(node),
        before: question ? question.slice(-240) : null,
        after: null,
        pending: pending || (!aOk ? true : undefined),
        attachments: {
          detected: Boolean((answerNode || questionNode)?.querySelector?.('img,video,audio,[download]')),
        },
        dims: {
          chars: aOk ? text.length : question.length,
          turn: order + 1,
          hasCode: Boolean(body?.querySelector?.('pre,code') || answerNode?.querySelector?.('pre,code')),
          hasTable: Boolean(body?.querySelector?.('table') || answerNode?.querySelector?.('table')),
        },
      });
      order += 1;
    };

    for (let i = 0; i < turns.length; i++) {
      const turn = turns[i];
      if (turn.role === 'assistant') {
        let questionNode = null;
        for (let j = i - 1; j >= 0; j--) {
          if (turns[j].role === 'user') {
            questionNode = turns[j].node;
            break;
          }
        }
        // Orphan assistant (user virtualized away) — skip; outline/remount fills later.
        if (!questionNode) continue;
        push(questionNode, turn.node, false);
        continue;
      }
      if (turn.role === 'user') {
        // Pending trailing user turn (no assistant yet).
        const next = turns[i + 1];
        if (!next || next.role !== 'assistant') {
          // If a later assistant exists further down, the assistant branch will claim this user.
          let hasLaterAsst = false;
          for (let k = i + 1; k < turns.length; k++) {
            if (turns[k].role === 'user') break;
            if (turns[k].role === 'assistant') {
              hasLaterAsst = true;
              break;
            }
          }
          if (!hasLaterAsst) push(turn.node, null, true);
        }
      }
    }
    return rows;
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

  const QWEN_LANG_RE =
    /^(python|py|bash|shell|sh|zsh|javascript|typescript|json|html|css|sql|go|rust|java|ruby|php|yaml|yml|xml|swift|kotlin|dart|scala|lua|cpp|c\+\+|csharp|cs|ts|js|tsx|jsx|text|plaintext|markdown|md|ini|toml|dockerfile|powershell|ps1|http)$/i;

  const QWEN_EXT_LANG = {
    py: 'python',
    js: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    jsx: 'javascript',
    sh: 'bash',
    bash: 'bash',
    yml: 'yaml',
    md: 'markdown',
    cs: 'csharp',
    ps1: 'powershell',
  };

  /** Qwen code fences put lang / filename badges beside <pre>; plain innerText glues them. */
  function qwenPickCodeLang(pre, host) {
    if (!pre && !host) return '';
    const code = pre?.querySelector?.('code') || pre;
    const cls = String(code?.className || pre?.className || host?.className || '');
    const fromCls = cls.match(/(?:language|lang)-([a-z0-9_+-]+)/i);
    if (fromCls) return fromCls[1].toLowerCase();
    for (const el of [pre, code, host]) {
      if (!el?.getAttribute) continue;
      for (const attr of ['data-language', 'data-lang', 'data-code-language']) {
        const v = String(el.getAttribute(attr) || '').trim();
        if (v) return v.toLowerCase();
      }
    }
    const root = host || pre?.parentElement;
    if (!root) return '';
    const badge =
      root.querySelector?.(
        '[class*="language"], [class*="lang-"], [class*="code-lang"], [class*="code-type"], [class*="filetype"]',
      ) || null;
    if (badge && !(pre && pre.contains(badge))) {
      const t = String(badge.textContent || '').trim();
      if (QWEN_LANG_RE.test(t)) return t.toLowerCase();
    }
    for (const el of Array.from(root.querySelectorAll?.('span,div,code,p') || [])) {
      if (pre && (el === pre || pre.contains(el))) continue;
      const t = String(el.textContent || '').trim();
      if (QWEN_LANG_RE.test(t)) return t.toLowerCase();
    }
    return '';
  }

  function qwenPickCodeFile(host, pre) {
    if (!host) return '';
    for (const el of Array.from(host.querySelectorAll?.('span,div,a,p,code') || [])) {
      if (pre && (el === pre || pre.contains(el))) continue;
      const t = String(el.textContent || '').trim();
      if (/^[\w.-]+\.[a-z0-9]{1,8}$/i.test(t) && t.length <= 64) return t;
    }
    return '';
  }

  function qwenLangFromFile(file) {
    const ext = String(file || '')
      .replace(/^.*\./, '')
      .toLowerCase();
    if (!ext) return '';
    return QWEN_EXT_LANG[ext] || (/^[a-z0-9_+-]+$/i.test(ext) ? ext : '');
  }

  /** Drop glued badge: pythonDASHSCOPE_… / bashpython … — never strip `c` off `curl`. */
  function qwenUnglueLangPrefix(body, lang) {
    let t = String(body || '');
    const stripOnce = (token) => {
      const tok = String(token || '').trim();
      if (!tok || tok.toLowerCase() === 'c') return;
      const re = new RegExp(
        '^' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[A-Za-z_(])',
        'i',
      );
      const m = t.match(re);
      if (!m) return;
      const rest = t.slice(m[0].length);
      // Reject short aliases that are only a prefix of a longer lang still present
      // (`py` + `thon app.py` ← body was `python app.py`).
      const longer = [
        'python',
        'javascript',
        'typescript',
        'powershell',
        'plaintext',
        'csharp',
        'shell',
      ];
      const lowerTok = tok.toLowerCase();
      if (
        longer.some(
          (L) =>
            L.length > lowerTok.length &&
            L.startsWith(lowerTok) &&
            (lowerTok + rest).toLowerCase().startsWith(L),
        )
      ) {
        return;
      }
      t = rest;
    };
    stripOnce(lang);
    // Full names first; omit short aliases that are prefixes of longer ones
    // (those only strip when they are the explicit badge via `lang`).
    for (const a of [
      'javascript',
      'typescript',
      'plaintext',
      'powershell',
      'python',
      'csharp',
      'bash',
      'shell',
      'ruby',
      'rust',
      'java',
      'json',
      'html',
      'css',
      'sql',
      'yaml',
      'yml',
      'xml',
      'swift',
      'kotlin',
      'dart',
      'scala',
      'lua',
      'cpp',
      'c++',
      'tsx',
      'jsx',
      'php',
      'go',
      'http',
      'text',
    ]) {
      stripOnce(a);
    }
    t = t.replace(/^c(?=[A-Z_])/, '');
    return t;
  }

  function qwenFenceText(lang, file, body) {
    const info = lang || qwenLangFromFile(file) || file || '';
    const code = String(body || '').replace(/^\n+/, '').replace(/\n+$/, '');
    return `\n\`\`\`${info}\n${code}\n\`\`\`\n`;
  }

  /** HTML → markdown-ish text so tip md-lite keeps fences / headings / lists. */
  function qwenHtmlToMd(node) {
    if (!node) return '';
    try {
      const copy = node.cloneNode(true);
      copy
        .querySelectorAll(
          'script,style,button,svg,.copy-response-button,.qwen-chat-thinking-status-card-title-text,[class*="thinking"],[class*="copy"],[data-lookon-saved],.lookon-saved-host',
        )
        .forEach((n) => n.remove());

      // Prefer whole code-block hosts so filename + lang badges never leak as prose.
      const fenced = new Set();
      const hosts = Array.from(
        copy.querySelectorAll(
          '[class*="code-block"], [class*="codeblock"], [class*="CodeBlock"], [class*="hljs"], [class*="prism"]',
        ),
      );
      for (const host of hosts) {
        if (fenced.has(host) || hosts.some((h) => h !== host && h.contains(host))) continue;
        const pre = host.querySelector?.('pre') || null;
        const bodyEl =
          pre ||
          host.querySelector?.(
            'code, [class*="cm-content"], [class*="code-body"], [class*="highlight"]',
          ) ||
          null;
        if (!bodyEl) continue;
        const lang = qwenPickCodeLang(pre || bodyEl, host);
        const file = qwenPickCodeFile(host, pre || bodyEl);
        let body = String((pre || bodyEl).textContent || '').replace(/\n+$/, '');
        body = qwenUnglueLangPrefix(body, lang);
        if (body.length < 1) continue;
        fenced.add(host);
        host.replaceWith(copy.ownerDocument.createTextNode(qwenFenceText(lang, file, body)));
      }

      // Remaining bare <pre> (no code-block wrapper).
      Array.from(copy.querySelectorAll('pre')).forEach((pre) => {
        if (fenced.has(pre)) return;
        const host = pre.parentElement;
        const lang = qwenPickCodeLang(pre, host);
        const file = qwenPickCodeFile(host, pre);
        let body = qwenUnglueLangPrefix(String(pre.textContent || '').replace(/\n+$/, ''), lang);
        if (host && host !== copy) {
          // Drop filename / lang badge siblings so they don't glue onto the fence.
          Array.from(host.children || []).forEach((el) => {
            if (el === pre || pre.contains(el)) return;
            const t = String(el.textContent || '').trim();
            if (
              (lang && t.toLowerCase() === lang) ||
              (file && t === file) ||
              QWEN_LANG_RE.test(t) ||
              /^[\w.-]+\.[a-z0-9]{1,8}$/i.test(t)
            ) {
              el.remove();
            }
          });
        }
        pre.replaceWith(copy.ownerDocument.createTextNode(qwenFenceText(lang, file, body)));
      });

      // Inline <code> → markdown ticks (`` when content has a tick).
      copy.querySelectorAll('code').forEach((n) => {
        if (n.closest?.('pre')) return;
        const t = String(n.textContent || '');
        if (!t) {
          n.remove();
          return;
        }
        const tick = t.includes('`') ? '``' : '`';
        n.replaceWith(
          copy.ownerDocument.createTextNode(
            t.includes('`') ? `${tick} ${t} ${tick}` : `${tick}${t}${tick}`,
          ),
        );
      });
      copy.querySelectorAll('strong,b').forEach((n) => {
        const t = String(n.textContent || '').trim();
        n.replaceWith(copy.ownerDocument.createTextNode(t ? `**${t}**` : ''));
      });
      copy.querySelectorAll('em,i').forEach((n) => {
        const t = String(n.textContent || '').trim();
        n.replaceWith(copy.ownerDocument.createTextNode(t ? `*${t}*` : ''));
      });
      copy.querySelectorAll('h1,h2,h3,h4').forEach((n) => {
        const level = Math.min(3, Number(n.tagName.slice(1)) || 2);
        const t = String(n.textContent || '').trim();
        n.replaceWith(
          copy.ownerDocument.createTextNode(t ? `\n${'#'.repeat(level)} ${t}\n` : '\n'),
        );
      });
      copy.querySelectorAll('li').forEach((n) => {
        const t = String(n.textContent || '')
          .replace(/\s+/g, ' ')
          .trim();
        const parent = n.parentElement;
        const ordered = parent && /^ol$/i.test(parent.tagName);
        n.textContent = t ? `${ordered ? '1. ' : '- '}${t}` : '';
      });
      copy.querySelectorAll('blockquote').forEach((n) => {
        const lines = String(n.textContent || '')
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => `> ${l}`);
        n.replaceWith(
          copy.ownerDocument.createTextNode(lines.length ? `\n${lines.join('\n')}\n` : ''),
        );
      });
      copy.querySelectorAll('br').forEach((n) => {
        n.replaceWith(copy.ownerDocument.createTextNode('\n'));
      });
      copy.querySelectorAll('p,div,li,h1,h2,h3,h4,blockquote,tr').forEach((n) => {
        n.append('\n');
      });
      return String(copy.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      return readable(node);
    }
  }

  function qwenStripNoise(node) {
    return qwenHtmlToMd(node);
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
