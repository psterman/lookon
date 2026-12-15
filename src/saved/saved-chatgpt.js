/** ChatGPT / openai.com chat DOM adapter — pointer bookmarks only.
 * Covers legacy role attrs, 2026 search-unit keys, and app-shell
 * markdown-text-style / user-message-bubble markers.
 */
(() => {
  const readable =
    (globalThis.LookonSavedAdapters && LookonSavedAdapters.readable) ||
    ((node) =>
      String(node?.innerText || node?.textContent || '')
        .replace(/\n{3,}/g, '\n\n')
        .trim());

  // Voyager assistantTurn first — larger jump target than inner markdown leaves.
  const ASSISTANT_SHELL = '[data-chatgpt-selection-message-id]';
  const ASSISTANT_SELS = [
    ASSISTANT_SHELL,
    '[data-markdown-text-style="assistant-message"]',
    '[data-chatgpt-search-unit-key$=":assistant"]',
    '[data-content-search-unit-key$=":assistant"]',
    '[data-message-author-role="assistant"]',
    '[data-message-author="assistant"]',
    'li[data-message-role="assistant"]',
    'article[data-turn="assistant"]',
    'section[data-turn="assistant"]',
    '[data-testid="conversation-turn-assistant"]',
    '[data-test-id="conversation-turn-assistant"]',
    '[data-role="assistant"]',
  ];
  // Align with Voyager userTurn. Extra turns cover Dots / alternate shells.
  const USER_SELS = [
    '[data-user-message-bubble]',
    '[data-message-author-role="user"]',
    '[data-thread-user-message-navigation-content]',
    '[data-chatgpt-search-unit-key$=":user"]',
    '[data-content-search-unit-key$=":user"]',
    '[data-message-author="user"]',
    'li[data-message-role="user"]',
    'article[data-turn="user"]',
    'section[data-turn="user"]',
    '[data-testid="conversation-turn-user"]',
    '[data-test-id="conversation-turn-user"]',
    '[data-turn-role="user"]',
    '[data-role="user"]',
  ];

  /** 32-char hex → dashed UUID (Dots tokens often stash the convo id this way). */
  function hex32ToUuid(hex) {
    const h = String(hex || '')
      .replace(/-/g, '')
      .toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(h)) return null;
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  }

  function dotsTokenParts(token) {
    const raw = decodeURIComponent(String(token || '').trim());
    if (!raw) return [];
    const out = [];
    const push = (v) => {
      const s = String(v || '').trim();
      if (s && !out.includes(s)) out.push(s);
    };
    push(raw);
    const tilde = raw.indexOf('~');
    if (tilde > 0) {
      const left = raw.slice(0, tilde);
      const right = raw.slice(tilde + 1);
      push(left);
      push(right);
      push(hex32ToUuid(right));
      push(hex32ToUuid(left));
    } else {
      push(hex32ToUuid(raw));
    }
    return out;
  }

  function discoverConversationId(doc = typeof document !== 'undefined' ? document : null) {
    if (!doc?.querySelector) return null;
    try {
      const hrefHit = doc
        .querySelector('a[href*="/c/"], link[rel="canonical"][href*="/c/"]')
        ?.getAttribute?.('href')
        ?.match(/\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[^\s/?#]+)/i)?.[1];
      if (hrefHit && hrefHit.length >= 8) return hrefHit;
      for (const attr of [
        'data-conversation-id',
        'data-conversationid',
        'data-thread-id',
        'data-threadid',
      ]) {
        const el = doc.querySelector(`[${attr}]`);
        const v = String(el?.getAttribute?.(attr) || '').trim();
        if (v.length >= 8) return v;
      }
      const seeds = [
        doc.querySelector('main'),
        doc.querySelector('[role="main"]'),
        doc.querySelector('#thread'),
        doc.body,
      ].filter(Boolean);
      for (const el of seeds) {
        const fk = Object.keys(el).find(
          (k) => k.startsWith('__reactFiber') || k.startsWith('__reactInternalInstance'),
        );
        let f = fk ? el[fk] : null;
        for (let d = 0; f && d < 120; d++, f = f.return) {
          const bag = [f.memoizedProps, f.memoizedState, f.pendingProps];
          for (const props of bag) {
            if (!props || typeof props !== 'object') continue;
            const direct =
              props.conversationId ||
              props.conversation_id ||
              props.threadId ||
              props.thread_id ||
              (typeof props.id === 'string' &&
              /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(props.id)
                ? props.id
                : '') ||
              props.conversation?.id ||
              props.conversation?.conversation_id ||
              props.conversation?.conversationId ||
              '';
            const s = String(direct || '').trim();
            if (s.length >= 8 && /[0-9a-f-]{8,}/i.test(s)) return s;
          }
        }
      }
    } catch {
      /* ignore */
    }
    return null;
  }

  function conversationIdFromUrl(url, doc = typeof document !== 'undefined' ? document : null) {
    try {
      const u = new URL(url);
      const fromC =
        u.pathname.match(/\/c\/([^/]+)/)?.[1] ||
        u.pathname.match(/\/g\/[^/]+\/c\/([^/]+)/)?.[1] ||
        null;
      if (fromC) return fromC;
      const dots = u.pathname.match(/^\/dots\/([^/]+)/)?.[1] || null;
      if (!dots) return null;
      const discovered = discoverConversationId(doc);
      if (discovered) return discovered;
      const parts = dotsTokenParts(dots);
      const uuid = parts.find((p) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p),
      );
      if (uuid) return uuid;
      // Prefer the 32-hex segment (usually after ~) over the full opaque token.
      const hex32 = parts.find((p) => /^[0-9a-f]{32}$/i.test(p));
      if (hex32) return hex32ToUuid(hex32) || hex32;
      return dots;
    } catch {
      return null;
    }
  }

  function listConversationIdCandidates(
    url,
    doc = typeof document !== 'undefined' ? document : null,
  ) {
    const out = [];
    const push = (v) => {
      const s = String(v || '').trim();
      if (s && !out.includes(s)) out.push(s);
    };
    try {
      const u = new URL(url);
      push(u.pathname.match(/\/c\/([^/]+)/)?.[1]);
      push(u.pathname.match(/\/g\/[^/]+\/c\/([^/]+)/)?.[1]);
      const dots = u.pathname.match(/^\/dots\/([^/]+)/)?.[1];
      if (dots) dotsTokenParts(dots).forEach(push);
    } catch {
      /* ignore */
    }
    push(discoverConversationId(doc));
    push(conversationIdFromUrl(url, doc));
    return out;
  }
  const CONTENT_SELS = [
    '[data-markdown-text-style="assistant-message"]',
    '[data-markdown-copy="contents"]',
    '.markdown',
    '.prose',
    '[class*="markdown"]',
    '[class*="prose"]',
    '.whitespace-pre-wrap',
    '[data-message-content]',
    '[data-message-text]',
    '[data-testid*="message-content"]',
    '[data-testid*="markdown"]',
    '[dir="auto"]',
  ];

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
        /* ignore bad selector */
      }
    }
    return out;
  }

  function leaves(nodes) {
    return nodes.filter((n) => !nodes.some((o) => o !== n && n.contains(o)));
  }

  // Prefer outer shells for jump (opposite of leaves).
  function roots(nodes) {
    return nodes.filter((n) => !nodes.some((o) => o !== n && o.contains(n)));
  }

  function isThinking(node) {
    return !!node?.closest?.(
      '[data-testid*="reasoning"],[data-testid*="thinking"],[data-testid="thought-box"]',
    );
  }

  function isAssistantNode(node) {
    if (!node || isThinking(node)) return false;
    if (roleOf(node) === 'user') return false;
    if (node.matches?.(ASSISTANT_SHELL)) {
      if (node.querySelector?.('[data-user-message-bubble]') && !node.querySelector?.(
        CONTENT_SELS.join(','),
      )) {
        return false;
      }
      return true;
    }
    if (roleOf(node) === 'assistant') return true;
    return !!node.querySelector?.(
      [...CONTENT_SELS, '[data-chatgpt-search-unit-key$=":assistant"]', '[data-message-author-role="assistant"]'].join(','),
    );
  }

  function collectAssistantNodes(doc) {
    // Prefer Voyager shells as jump targets; still merge legacy/modern markup
    // so mixed fixtures / live DOM don't silently drop turns.
    const shells = roots(queryAll(doc, [ASSISTANT_SHELL]).filter(isAssistantNode));
    const legacySels = ASSISTANT_SELS.filter((s) => s !== ASSISTANT_SHELL);
    let legacy = leaves(queryAll(doc, legacySels)).filter(isAssistantNode);
    if (!shells.length && !legacy.length) {
      const turns = queryAll(doc, [
        '[data-testid^="conversation-turn-"]',
        '[data-test-id^="conversation-turn-"]',
        '[data-turn-key]',
        'section[data-testid*="conversation-turn"]',
        '.group\\/conversation-turn',
      ]);
      legacy = roots(turns.filter(isAssistantNode));
    }
    const out = [...shells];
    for (const n of legacy) {
      if (shells.some((s) => s === n || s.contains(n) || n.contains(s))) continue;
      out.push(n);
    }
    return out;
  }

  function docOrder(a, b) {
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  }

  function roleOf(node) {
    if (node?.hasAttribute?.('data-user-message-bubble')) return 'user';
    if (node?.getAttribute?.('data-markdown-text-style') === 'assistant-message') return 'assistant';
    const key = String(
      node.getAttribute?.('data-chatgpt-search-unit-key') ||
        node.getAttribute?.('data-content-search-unit-key') ||
        '',
    );
    const keyed = key.match(/:(user|assistant)$/)?.[1];
    if (keyed) return keyed;
    const role =
      node.getAttribute?.('data-message-author-role') ||
      node.getAttribute?.('data-message-author') ||
      node.getAttribute?.('data-message-role') ||
      node.getAttribute?.('data-turn') ||
      node.getAttribute?.('data-conversation-role') ||
      node.getAttribute?.('data-role') ||
      '';
    if (/assistant|system/i.test(role)) return 'assistant';
    if (/user/i.test(role)) return 'user';
    return '';
  }

  function contentOf(node) {
    let best = node;
    let bestText = readable(node);
    for (const sel of CONTENT_SELS) {
      try {
        node.querySelectorAll?.(sel)?.forEach((el) => {
          const t = readable(el);
          if (t.length > bestText.length) {
            best = el;
            bestText = t;
          }
        });
      } catch {
        /* ignore */
      }
    }
    return { el: best, text: bestText };
  }

  function followingAssistant(user, assistants, users) {
    const direct = assistants.find(
      (node) =>
        (user.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) &&
        !users.some(
          (u2) =>
            u2 !== user &&
            (user.compareDocumentPosition(u2) & Node.DOCUMENT_POSITION_FOLLOWING) &&
            (u2.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING),
        ),
    );
    if (direct) return direct;

    // New ChatGPT layouts sometimes expose only a conversation-turn shell.
    // Walk nearby siblings and accept an assistant-marked descendant.
    let cur = user;
    for (let i = 0; i < 24 && cur; i++) {
      cur = cur.nextElementSibling;
      if (!cur) break;
      const hit = [cur, ...queryAll(cur, ASSISTANT_SELS)].find((node) => {
        if (!isAssistantNode(node)) return false;
        const text = contentOf(node).text;
        return text.length >= 2;
      });
      if (hit) return hit;
      if (users.some((u) => u !== user && (cur === u || cur.contains(u)))) break;
    }
    return null;
  }

  function messageIdOf(node) {
    const nested = node?.querySelector?.(
      '[data-message-id],[data-chatgpt-search-message-ids],[data-chatgpt-selection-message-id]',
    );
    const start = nested || node;
    let cur = start;
    for (let depth = 0; cur && depth < 12; depth++, cur = cur.parentElement) {
      const selId = String(cur.getAttribute?.('data-chatgpt-selection-message-id') || '').trim();
      if (selId && selId.length >= 8 && selId.length <= 128) return selId;
      const ids = String(cur.getAttribute?.('data-chatgpt-search-message-ids') || '')
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids[0] && ids[0].length >= 8 && ids[0].length <= 128) return ids[0];
      const v = String(cur.getAttribute?.('data-message-id') || '').trim();
      if (v && v.length >= 8 && v.length <= 128) return v;
      const key = String(
        cur.getAttribute?.('data-chatgpt-search-unit-key') ||
          cur.getAttribute?.('data-turn-key') ||
          cur.getAttribute?.('data-content-search-turn-key') ||
          '',
      );
      if (key && key.length >= 6 && key.length <= 160) return key.slice(0, 128);
      const turn = String(cur.getAttribute?.('data-testid') || cur.getAttribute?.('data-test-id') || '').match(
        /conversation-turn-(\d+)/,
      );
      if (turn) return `turn-${turn[1]}`;
    }
    return null;
  }

  function previousUser(node, doc = document) {
    const users = leaves(queryAll(doc, USER_SELS));
    let best = null;
    for (const u of users) {
      // u before node ⇒ node follows u
      if (u.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) best = u;
    }
    if (best) return best;
    let cur = node;
    for (let i = 0; i < 50 && cur; i++) {
      const prev = cur.previousElementSibling;
      if (prev) {
        cur = prev;
        if (
          roleOf(cur) === 'user' ||
          USER_SELS.some((sel) => {
            try {
              return cur.matches?.(sel) || !!cur.querySelector?.(sel);
            } catch {
              return false;
            }
          })
        ) {
          return cur.querySelector?.(USER_SELS.join(',')) || cur;
        }
        continue;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  // Stable conversation order when ChatGPT exposes turn ids (not scroll position).
  function turnIndexOf(node) {
    let cur = node;
    for (let depth = 0; cur && depth < 12; depth++, cur = cur.parentElement) {
      const testid = String(cur.getAttribute?.('data-testid') || cur.getAttribute?.('data-test-id') || '');
      const tm = testid.match(/conversation-turn-(\d+)/);
      if (tm) return Number(tm[1]);
      const key = String(
        cur.getAttribute?.('data-chatgpt-search-unit-key') ||
          cur.getAttribute?.('data-content-search-unit-key') ||
          cur.getAttribute?.('data-turn-key') ||
          cur.getAttribute?.('data-content-search-turn-key') ||
          '',
      );
      const km = key.match(/(?:^|[^\d])(?:turn-)?(\d{1,4})(?::|$)/);
      if (km && Number(km[1]) < 10000) return Number(km[1]);
    }
    return null;
  }

  const adapter = {
    id: 'chatgpt',
    // ChatGPT conversation scroller (column-reverse + pin). Prefer semantic attrs.
    scrollContainer: (doc = document) => {
      const picks = [
        '[data-app-action-timeline-scroll]',
        '[class*="thread-scroll-container"]',
        'div[class*="group/scroll-root"]',
        'main [class*="react-scroll"]',
      ];
      for (const sel of picks) {
        try {
          const el = doc.querySelector(sel);
          if (el && el.scrollHeight > el.clientHeight + 4) return el;
          if (el) return el;
        } catch {
          /* ignore */
        }
      }
      return null;
    },
    supports: (url) => {
      try {
        const u = new URL(url);
        if (!/^(www\.)?(chatgpt\.com|chat\.openai\.com)$/.test(u.hostname)) return false;
        // Normal chats, GPT store chats, and Dots threads (same turn DOM).
        return (
          /\/c\/[^/]+/.test(u.pathname) ||
          /^\/g\/[^/]+\/c\/[^/]+/.test(u.pathname) ||
          /^\/dots\/[^/]+/.test(u.pathname)
        );
      } catch {
        return false;
      }
    },
    conversationId: (url, doc = typeof document !== 'undefined' ? document : null) =>
      conversationIdFromUrl(url, doc),
    conversationIdCandidates: (url, doc = typeof document !== 'undefined' ? document : null) =>
      listConversationIdCandidates(url, doc),
    candidates(doc = document) {
      // Voyager rail = user turns. Index the same axis so counts match;
      // jump target prefers the following assistant shell when present.
      const users = leaves(queryAll(doc, USER_SELS)).sort(docOrder);
      const assistants = collectAssistantNodes(doc).sort(docOrder);
      const usedAssistants = new Set();
      const out = [];

      const betweenUsers = (u, a) =>
        users.some(
          (u2) =>
            u2 !== u &&
            (u.compareDocumentPosition(u2) & Node.DOCUMENT_POSITION_FOLLOWING) &&
            (u2.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING),
        );

      const emit = (jumpNode, answerNode, questionNode, pending) => {
        try {
          if (isThinking(jumpNode)) return;
          let question = questionNode ? contentOf(questionNode).text || null : null;
          if (!question || question.length < 2) {
            const media = Boolean(
              questionNode?.querySelector?.('img,video,audio,canvas,[download],[data-testid*="image"]') ||
                jumpNode?.querySelector?.('img,video,audio,canvas,[download],[data-testid*="image"]'),
            );
            if (!media) return;
            question = '[attachment]';
          }
          const { el: content, text: answerText } = answerNode
            ? contentOf(answerNode)
            : { el: null, text: '' };
          const pendingRow = pending || !answerText || answerText.length < 2;
          // Preview: answer when present; else question (pending). UI avoids duplicating.
          const body = pendingRow ? question : answerText;
          const turnIndex = turnIndexOf(questionNode) ?? turnIndexOf(jumpNode) ?? turnIndexOf(answerNode);
          const domTime = (() => {
            try {
              const el =
                questionNode?.querySelector?.('time[datetime]') ||
                jumpNode?.querySelector?.('time[datetime]') ||
                answerNode?.querySelector?.('time[datetime]') ||
                null;
              const raw = el?.getAttribute?.('datetime') || el?.dateTime || '';
              if (!raw) return 0;
              const t = Date.parse(raw);
              return Number.isFinite(t) && t > 0 ? t : 0;
            } catch {
              return 0;
            }
          })();
          out.push({
            // Always jump to the user prompt — Voyager rail target.
            node: jumpNode,
            text: body,
            question,
            order: out.length,
            turnIndex,
            // Prefer user message id so outline merge matches API user nodes.
            messageId:
              messageIdOf(questionNode) || messageIdOf(jumpNode) || messageIdOf(answerNode) || null,
            before: question.slice(-240),
            after: null,
            pending: pendingRow || undefined,
            ...(domTime ? { createdAt: domTime, userCreatedAt: domTime } : {}),
            attachments: {
              detected: Boolean(
                answerNode?.querySelector?.('img,video,audio,[download]') ||
                  jumpNode.querySelector?.('img,video,audio,[download]'),
              ),
            },
            dims: {
              chars: body.length,
              turn: out.length + 1,
              hasCode: Boolean(
                content?.querySelector?.('pre,code') || answerNode?.querySelector?.('pre,code'),
              ),
              hasTable: Boolean(
                content?.querySelector?.('table') || answerNode?.querySelector?.('table'),
              ),
            },
          });
        } catch {
          /* ignore */
        }
      };

      users.forEach((u) => {
        const q = contentOf(u).text;
        const hasMedia = Boolean(
          u.querySelector?.('img,video,audio,canvas,[download],[data-testid*="image"]'),
        );
        // Image-only prompts still count as a turn (outline uses [attachment]).
        if ((!q || q.length < 2) && !hasMedia) return;
        const a =
          assistants.find(
            (node) =>
              !usedAssistants.has(node) &&
              (u.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) &&
              !betweenUsers(u, node),
          ) || followingAssistant(u, assistants.filter((node) => !usedAssistants.has(node)), users);
        if (a) {
          usedAssistants.add(a);
          emit(u, a, u, false);
        } else {
          emit(u, null, u, true);
        }
      });

      // Orphan assistants (no preceding user still in the live DOM).
      assistants.forEach((a) => {
        if (usedAssistants.has(a)) return;
        const u = previousUser(a, doc);
        emit(u || a, a, u, false);
      });

      // Dots / unknown shells: pair generic conversation-turn nodes when role attrs miss.
      if (!out.length) {
        const turns = roots(
          queryAll(doc, [
            '[data-testid^="conversation-turn-"]',
            '[data-test-id^="conversation-turn-"]',
            'article[data-turn]',
            'section[data-turn]',
            '[data-turn-key]',
            '[data-message-author-role]',
          ]),
        ).sort(docOrder);
        let pendingUser = null;
        for (const node of turns) {
          const role = roleOf(node) || String(node.getAttribute?.('data-turn') || '').toLowerCase();
          if (role === 'user' || USER_SELS.some((sel) => {
            try {
              return node.matches?.(sel);
            } catch {
              return false;
            }
          })) {
            pendingUser = node;
            continue;
          }
          if (
            role === 'assistant' ||
            isAssistantNode(node) ||
            ASSISTANT_SELS.some((sel) => {
              try {
                return node.matches?.(sel);
              } catch {
                return false;
              }
            })
          ) {
            emit(pendingUser || node, node, pendingUser, !pendingUser);
            pendingUser = null;
          }
        }
        if (pendingUser) emit(pendingUser, null, pendingUser, true);
      }

      return out
        .map((c, i) => ({
          ...c,
          order: i,
          dims: { ...c.dims, turn: i + 1 },
        }))
        .filter((c) => c?.text);
    },
    record(c, url = location.href, title = document.title) {
      return {
        platform: 'chatgpt',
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
    /** Full visible transcript for memory upsert (user + assistant turns). */
    transcriptMessages(doc = document) {
      const rows = this.candidates(doc) || [];
      const out = [];
      rows.forEach((c, i) => {
        // Absolute conversation turn when DOM exposes it — not window-relative index.
        const base = Number.isInteger(c.turnIndex) ? c.turnIndex * 2 : out.length;
        const q = String(c.question || '').trim();
        if (q && q !== '[attachment]') {
          out.push({
            role: 'user',
            content: q,
            externalId: c.messageId ? `${c.messageId}:user` : null,
            turnIndex: base,
          });
        }
        if (!c.pending) {
          const a = String(c.text || '').trim();
          if (a && a !== q) {
            out.push({
              role: 'assistant',
              content: a,
              externalId: c.messageId ? `${c.messageId}:assistant` : null,
              turnIndex: base + 1,
            });
          }
        }
        void i;
      });
      return out;
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"], [data-testid="login-button"]')) {
        return 'unavailable';
      }
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      const hits =
        queryAll(doc, ASSISTANT_SELS).length ||
        queryAll(doc, [
          '[data-markdown-text-style="assistant-message"]',
          '[data-testid^="conversation-turn-"]',
          '[data-turn-key]',
          '[data-markdown-copy="contents"]',
          '[data-chatgpt-selection-message-id]',
        ]).length;
      return hits ? 'missing' : 'structure';
    },
  };

  globalThis.LookonSavedAdapters = Object.assign(globalThis.LookonSavedAdapters || {}, { chatgpt: adapter });
})();
