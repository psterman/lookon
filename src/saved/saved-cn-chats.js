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
    // Climb out of nested answer bodies so list-row siblings are visible.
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

  const DOC_PRECEDING = (typeof Node !== 'undefined' && Node.DOCUMENT_POSITION_PRECEDING) || 2;
  const DOC_FOLLOWING = (typeof Node !== 'undefined' && Node.DOCUMENT_POSITION_FOLLOWING) || 4;

  function nodeAppearsBefore(a, b) {
    if (!a || !b || a === b) return false;
    try {
      const pos = a.compareDocumentPosition(b);
      if (pos & DOC_FOLLOWING) return true;
      if (pos & DOC_PRECEDING) return false;
    } catch {
      /* fall through */
    }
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

  function nearestPrecedingUser(node, users) {
    if (!node || !users?.length) return null;
    let best = null;
    for (const u of users) {
      if (!u || u === node || node.contains(u) || u.contains(node)) continue;
      if (!nodeAppearsBefore(u, node)) continue;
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
      // Prefer main answer body — think-only rows without .ds-markdown still count.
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
      return Boolean(node.matches?.('.ds-message') && deepseekUserText(node).length >= 1);
    } catch {
      return false;
    }
  }

  /** Strip DeepSeek bubble chrome that pollutes catalog questions. */
  function deepseekCleanPrompt(text) {
    return String(text || '')
      .replace(/^\s*(你说|您说|You(?:\s+said|\s+say)?)\s*[:：]?\s*/i, '')
      .replace(/\n*(重新编辑|编辑|复制|分享|点赞|踩|Regenerate|Copy|Share|Edit)\s*$/gi, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /** Prefer the prompt body; avoid whole-row chrome / action labels. */
  function deepseekUserText(node) {
    if (!node) return '';
    try {
      const full = deepseekCleanPrompt(readable(node));
      const body =
        node.querySelector?.(
          '.ds-markdown, .f-markdown, [class*="user-message"], [class*="bubble"]',
        ) || null;
      if (!body || body === node) return full;
      const focused = deepseekCleanPrompt(readable(body));
      // Nested preview nodes can be shorter / clipped — keep the fuller prompt.
      if (focused.length >= 2 && focused.length + 8 >= full.length) return focused;
      if (full.includes(focused) && full.length > focused.length) return full;
      return focused.length >= 2 ? focused : full;
    } catch {
      return deepseekCleanPrompt(readable(node));
    }
  }

  /** API / export message → plain text (skip thinking fragments). */
  function deepseekMessageText(msg) {
    if (!msg || typeof msg !== 'object') return '';
    const direct = String(msg.content || msg.text || msg.prompt || '').trim();
    if (direct) return deepseekCleanPrompt(direct).slice(0, 8000);
    const frags = Array.isArray(msg.fragments)
      ? msg.fragments
      : Array.isArray(msg.response?.fragments)
        ? msg.response.fragments
        : [];
    if (!frags.length) return '';
    const parts = [];
    for (const f of frags) {
      const typ = String(f?.type || f?.fragment_type || 'RESPONSE').toUpperCase();
      if (/THINK|REASON|SEARCH|REF/i.test(typ) && !/RESPONSE|CONTENT|TEXT/i.test(typ)) continue;
      const t = String(f?.content || f?.text || '').trim();
      if (t) parts.push(t);
    }
    return deepseekCleanPrompt(parts.join('\n')).slice(0, 8000);
  }

  /** THINK / REASONING fragments only — for catalog tip fold. */
  function deepseekThinkingFromMsg(msg) {
    if (!msg || typeof msg !== 'object') return '';
    const frags = Array.isArray(msg.fragments)
      ? msg.fragments
      : Array.isArray(msg.response?.fragments)
        ? msg.response.fragments
        : [];
    if (!frags.length) return '';
    const parts = [];
    for (const f of frags) {
      const typ = String(f?.type || f?.fragment_type || '').toUpperCase();
      if (!/THINK|REASON/i.test(typ)) continue;
      if (/RESPONSE|CONTENT|TEXT/i.test(typ) && !/THINK|REASON/i.test(typ)) continue;
      const t = String(f?.content || f?.text || '').trim();
      if (t) parts.push(t);
    }
    return deepseekCleanPrompt(parts.join('\n\n')).slice(0, 12000);
  }

  /** Live DOM think block next to an assistant bubble. */
  function deepseekThinkingFromNode(node) {
    if (!node) return '';
    try {
      const think =
        node.querySelector?.(
          '.ds-think-content, .ds-think, [class*="think-content"], [class*="Thinking"], details[class*="think"]',
        ) || null;
      if (!think) return '';
      return deepseekCleanPrompt(readable(think)).slice(0, 12000);
    } catch {
      return '';
    }
  }

  /**
   * history_messages → catalog prompts (one row per user turn).
   * Accepts biz_data.chat_messages or biz_data.messages.
   */
  function deepseekMessagesToPrompts(messages) {
    const list = Array.isArray(messages) ? messages : [];
    const prompts = [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const role = String(m?.role || m?.author || '').toLowerCase();
      if (role !== 'user' && role !== 'human') continue;
      const question = deepseekMessageText(m);
      if (question.length < 2) continue;
      let answer = '';
      let thinking = '';
      let answerCreatedAt = 0;
      let answerMessageId = '';
      for (let j = i + 1; j < list.length; j++) {
        const n = list[j];
        const r = String(n?.role || n?.author || '').toLowerCase();
        if (r === 'user' || r === 'human') break;
        if (r === 'assistant' || r === 'model' || r === 'ai') {
          const t = deepseekMessageText(n);
          if (t.length >= answer.length) {
            answer = t;
            answerMessageId = String(n.message_id || n.id || n.msg_id || '');
          }
          const think = deepseekThinkingFromMsg(n);
          if (think.length > thinking.length) thinking = think;
          const at = Number(n.inserted_at || n.created_at || n.timestamp || 0);
          const ms = at >= 1e12 ? Math.round(at) : at >= 1e9 ? Math.round(at * 1000) : 0;
          if (ms > answerCreatedAt) answerCreatedAt = ms;
        }
      }
      const userAt = Number(m.inserted_at || m.created_at || m.timestamp || 0);
      const userCreatedAt =
        userAt >= 1e12 ? Math.round(userAt) : userAt >= 1e9 ? Math.round(userAt * 1000) : 0;
      prompts.push({
        question,
        answer,
        thinking: thinking || undefined,
        messageId: String(m.message_id || m.id || m.msg_id || ''),
        answerMessageId: answerMessageId || undefined,
        outlineIndex: prompts.length,
        ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
        ...(answerCreatedAt ? { answerCreatedAt } : {}),
        ...(answer ? {} : { pending: true }),
      });
    }
    return prompts;
  }

  const deepseek = {
    id: 'deepseek',
    scrollContainer: (doc = document) => {
      const scope =
        doc.querySelector('#chat-list, .chat-list, [class*="chat-list"]') || doc.body || doc;
      // Prefer the element that actually scrolls the virtual list (not a nested overflow chip).
      const cands = [];
      try {
        scope.querySelectorAll?.('[class*="scroll"], [style*="overflow"]').forEach((el) => {
          if (el.scrollHeight > el.clientHeight + 40) cands.push(el);
        });
      } catch {
        /* ignore */
      }
      if (cands.length) {
        cands.sort((a, b) => b.scrollHeight - a.scrollHeight);
        return cands[0];
      }
      if (scope !== doc && scope.scrollHeight > scope.clientHeight + 40) return scope;
      return (
        doc.querySelector('#chat-list, .chat-list, [class*="chat-list"], main') || null
      );
    },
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
      const out = turns
        .map((turn, i) => {
          if (turn.role !== 'assistant') return null;
          try {
            const node = turn.node;
            const body =
              node.querySelector(
                '.ds-assistant-message-main-content, .ds-markdown, .markdown, .md-content, .markdown-body',
              ) || node;
            // Prefer answer markdown; fall back to full node (may include think chrome).
            let text = readable(body);
            if ((!text || text.length < 2) && body !== node) text = readable(node);
            const thinking = deepseekThinkingFromNode(node);
            // If we fell back to full node, strip think block from answer body when possible.
            if (thinking && text && text.includes(thinking.slice(0, 40))) {
              const cleaned = text.replace(thinking, '').replace(/\n{3,}/g, '\n\n').trim();
              if (cleaned.length >= 2) text = cleaned;
            }
            let questionNode = null;
            let question = null;
            for (let j = i - 1; j >= 0; j--) {
              if (turns[j].role === 'user') {
                questionNode = turns[j].node;
                question = deepseekUserText(questionNode);
                break;
              }
            }
            const idx = order++;
            const vKey = node
              .closest?.('[data-virtual-list-item-key]')
              ?.getAttribute?.('data-virtual-list-item-key');
            const pending = !text || text.length < 2;
            // Orphan assistant (user bubble virtualized away) → catalog shows「未获取到对应问题」.
            // Outline / remount fills those turns; do not emit a blank-prompt row.
            if (!question || question.length < 2) return null;
            return withDomTime(
              {
                node,
                questionNode,
                text: pending ? '' : text,
                thinking: thinking || undefined,
                question,
                pending: pending || undefined,
                order: idx,
                messageId: messageIdOf(node) || (vKey && vKey.length >= 1 ? `ds-vl-${vKey}` : null),
                before: question ? question.slice(-240) : null,
                after: null,
                attachments: {
                  detected: Boolean(node.querySelector('img,video,audio,[download]')),
                },
                dims: {
                  chars: pending ? 0 : text.length,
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
        .filter(Boolean);

      // Trailing user prompt with no assistant yet — still show in catalog.
      const last = turns[turns.length - 1];
      if (last?.role === 'user') {
        const question = deepseekUserText(last.node);
        const already = out.some((c) => {
          const a = String(c?.question || '').replace(/\s+/g, ' ').trim();
          const b = String(question || '').replace(/\s+/g, ' ').trim();
          if (!a || !b) return false;
          if (a === b) return true;
          return (a.length >= 12 && b.includes(a.slice(0, 24))) || (b.length >= 12 && a.includes(b.slice(0, 24)));
        });
        if (question.length >= 2 && !already) {
          const vKey = last.node
            .closest?.('[data-virtual-list-item-key]')
            ?.getAttribute?.('data-virtual-list-item-key');
          out.push(
            withDomTime(
              {
                node: null,
                questionNode: last.node,
                text: '',
                question,
                pending: true,
                order: order++,
                messageId:
                  messageIdOf(last.node) || (vKey && vKey.length >= 1 ? `ds-vl-u-${vKey}` : null),
                before: question.slice(-240),
                after: null,
                attachments: { detected: false },
                dims: { chars: 0, turn: order },
              },
              last.node,
            ),
          );
        }
      }
      return out;
    },
    messageText: deepseekMessageText,
    thinkingFromNode: deepseekThinkingFromNode,
    thinkingFromMsg: deepseekThinkingFromMsg,
    messagesToPrompts: deepseekMessagesToPrompts,
    record(c, url = location.href, title = document.title) {
      return makeRecord('deepseek', this, c, url, title);
    },
    state(doc = document) {
      if (doc.querySelector('input[type="password"], [href*="sign_in"]')) return 'unavailable';
      if ((doc.body?.innerText || '').trim().length < 40) return 'unavailable';
      return this.candidates(doc).length ? 'missing' : 'structure';
    },
  };

  /** Unwrap Doubao's `{"text":"…"}` envelope (common for plain prompts). */
  function doubaoUnwrapTextEnvelope(raw) {
    const s = String(raw || '').trim();
    if (!s || s[0] !== '{') return s;
    if (!/^\{\s*"text"\s*:/.test(s)) return s;
    try {
      const parsed = JSON.parse(s);
      if (parsed && typeof parsed.text === 'string' && parsed.text.trim()) {
        return doubaoUnwrapTextEnvelope(parsed.text.trim());
      }
    } catch {
      const m = s.match(/^\{\s*"text"\s*:\s*"((?:\\.|[^"\\])*)"/);
      if (m) {
        try {
          return doubaoUnwrapTextEnvelope(JSON.parse(`"${m[1]}"`));
        } catch {
          return m[1];
        }
      }
    }
    return s;
  }

  /** True when a string is Doubao's attachment/entities payload (not a user question). */
  function doubaoLooksLikeEntitiesBlob(raw) {
    const s = String(raw || '').trim();
    if (s.length < 8) return false;
    return (
      /^\s*\{\s*"entities"\s*:/.test(s) ||
      (/^\s*\{/.test(s) && /"entity_type"\s*:/.test(s) && /"entity_content"\s*:/.test(s))
    );
  }

  /**
   * Search / citation payloads stuffed into text_block — never show in catalog MD preview.
   * Typical keys: multi_reference, search_references, search_queries, original_doc_rank.
   */
  function doubaoLooksLikeMetaJson(raw) {
    const s = String(raw || '').trim();
    if (s.length < 8 || s[0] !== '{') return false;
    // Do not treat attachment `entities` blobs as meta — those still carry prompt/file names.
    if (doubaoLooksLikeEntitiesBlob(s)) return false;
    return (
      /"multi_reference"\s*:/.test(s) ||
      /"search_references"\s*:/.test(s) ||
      /"search_queries"\s*:/.test(s) ||
      /"original_doc_rank"\s*:/.test(s) ||
      (/\"doc_id\"\s*:/.test(s) && /\"sitename\"\s*:/.test(s) && /\"logo_url\"\s*:/.test(s))
    );
  }

  /**
   * Doubao transient page/shell errors (not a real assistant reply).
   * Virtual-list jumps often scrape「出了点问题，请稍后重试」into the catalog.
   */
  function doubaoIsTransientErrorText(raw) {
    const s = String(raw || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s || s.length > 120) return false;
    if (/出了点问题/.test(s) && /稍后重试|稍后再试/.test(s)) return true;
    if (/^出了点问题/.test(s)) return true;
    if (/something went wrong/i.test(s) && /try again/i.test(s)) return true;
    if (/请稍后重试|请稍后再试/.test(s) && s.length < 40) return true;
    return false;
  }

  /** Keep human prose / markdown; drop Doubao search-meta JSON blobs. */
  function doubaoSanitizeAnswerText(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (doubaoIsTransientErrorText(s)) return '';
    if (doubaoLooksLikeMetaJson(s)) return '';
    // Mixed: prose then a trailing meta JSON object — keep the prose.
    const metaAt = s.search(/\n\s*\{\s*"(?:multi_reference|search_references|search_queries)"\s*:/);
    if (metaAt > 20) return s.slice(0, metaAt).trim();
    return s;
  }

  /** Pull human text + file names out of Doubao entities JSON (or truncated blob). */
  function doubaoParseEntitiesBlob(raw) {
    const texts = [];
    const files = [];
    const pushText = (v) => {
      const t = String(v || '').trim();
      if (!t || doubaoLooksLikeEntitiesBlob(t)) return;
      if (!texts.includes(t)) texts.push(t);
    };
    const pushFile = (v) => {
      const t = String(v || '').trim();
      if (!t) return;
      if (!files.includes(t)) files.push(t);
    };
    const walk = (node, depth = 0) => {
      if (!node || depth > 8) return;
      if (typeof node === 'string') {
        if (doubaoLooksLikeEntitiesBlob(node)) {
          try {
            walk(JSON.parse(node), depth + 1);
          } catch {
            /* regex fallback below */
          }
        } else {
          pushText(node);
        }
        return;
      }
      if (Array.isArray(node)) {
        for (const item of node) walk(item, depth + 1);
        return;
      }
      if (typeof node !== 'object') return;
      if (Array.isArray(node.entities)) walk(node.entities, depth + 1);
      const ec = node.entity_content && typeof node.entity_content === 'object' ? node.entity_content : null;
      if (ec) {
        if (ec.file && typeof ec.file === 'object') {
          pushFile(ec.file.file_name || ec.file.name || ec.file.title);
        }
        pushFile(ec.file_name || ec.name);
        pushText(ec.text_block?.text || ec.text || ec.plain_text || ec.content);
        if (ec.rich_text && typeof ec.rich_text === 'object') {
          pushText(ec.rich_text.text || ec.rich_text.plain_text);
        }
      }
      pushText(node.text_block?.text || node.text || node.plain_text);
      pushFile(node.file_name || node.file?.file_name || node.file?.name);
      for (const v of Object.values(node)) {
        if (v && typeof v === 'object') walk(v, depth + 1);
      }
    };

    const s = String(raw || '').trim();
    if (!s) return { texts, files };
    try {
      walk(JSON.parse(s));
    } catch {
      /* truncated catalog payload — scrape what we can */
    }
    if (!texts.length && !files.length) {
      for (const m of s.matchAll(/"file_name"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
        try {
          pushFile(JSON.parse(`"${m[1]}"`));
        } catch {
          pushFile(m[1]);
        }
      }
      for (const m of s.matchAll(/"(?:text|plain_text|content)"\s*:\s*"((?:\\.|[^"\\])*)"/g)) {
        try {
          pushText(JSON.parse(`"${m[1]}"`));
        } catch {
          pushText(m[1]);
        }
      }
    }
    return { texts, files };
  }

  /**
   * Catalog/jump label for one IM content part.
   * Attachment turns often store `{"entities":[...file...]}` as text_block — never show that raw.
   */
  function doubaoHumanizeImPart(raw) {
    const s0 = doubaoUnwrapTextEnvelope(raw);
    const s = String(s0 || '').trim();
    if (!s) return '';
    if (!doubaoLooksLikeEntitiesBlob(s)) return s;
    const { texts, files } = doubaoParseEntitiesBlob(s);
    const humanTexts = texts
      .map((t) => doubaoUnwrapTextEnvelope(t))
      .map((t) => String(t || '').trim())
      .filter(Boolean);
    if (humanTexts.length) return humanTexts.join('\n').trim();
    if (files.length) return `[附件] ${files[0]}`.trim();
    return '';
  }

  /** IM text from Doubao /im/chain/single message (virtual-list bypass). */
  function doubaoImMessageText(msg) {
    if (!msg || typeof msg !== 'object') return '';
    const plain = [];
    const files = [];
    const take = (raw, { allowMeta = false } = {}) => {
      const s = doubaoUnwrapTextEnvelope(String(raw || '').trim());
      if (!s) return;
      // Attachment entities first (may look JSON-y); then drop search-meta payloads.
      if (doubaoLooksLikeEntitiesBlob(s)) {
        const parsed = doubaoParseEntitiesBlob(s);
        for (const t of parsed.texts) {
          const human = doubaoUnwrapTextEnvelope(t);
          if (human && !doubaoLooksLikeMetaJson(human) && !plain.includes(human)) plain.push(human);
        }
        for (const f of parsed.files) {
          if (!files.includes(f)) files.push(f);
        }
        return;
      }
      if (!allowMeta && doubaoLooksLikeMetaJson(s)) return;
      const human = doubaoSanitizeAnswerText(doubaoHumanizeImPart(s));
      if (human && !plain.includes(human)) plain.push(human);
    };

    const blocks = Array.isArray(msg.content_block) ? msg.content_block : [];
    // Prefer markdown_block prose over text_block (often holds multi_reference JSON).
    const mdParts = [];
    const textParts = [];
    for (const block of blocks) {
      if (!block || typeof block !== 'object') continue;
      const content = block.content && typeof block.content === 'object' ? block.content : {};
      const md =
        content.markdown_block?.markdown ||
        content.markdown_block?.text ||
        content.code_block?.code ||
        '';
      const tx = content.text_block?.text || '';
      if (String(md).trim()) mdParts.push(String(md).trim());
      if (String(tx).trim()) textParts.push(String(tx).trim());
      // Dedicated file / entity blocks (when not stuffed into text_block).
      const fileName =
        content.file_block?.file_name ||
        content.file_block?.name ||
        content.attachment_block?.file_name ||
        content.entity_block?.entity_content?.file?.file_name ||
        '';
      if (String(fileName).trim()) {
        const f = String(fileName).trim();
        if (!files.includes(f)) files.push(f);
      }
      if (content.entity_block) take(JSON.stringify(content.entity_block));
    }
    for (const p of mdParts) take(p);
    for (const p of textParts) take(p);
    // Prefer the typed prompt / answer prose; keep file name only when there is no text.
    if (plain.length) return plain.join('\n\n').trim();
    if (files.length) return `[附件] ${files[0]}`.trim();

    const raw = msg.content;
    if (typeof raw === 'string' && raw.trim()) {
      take(raw);
      if (plain.length) return plain.join('\n\n').trim();
      if (files.length) return `[附件] ${files[0]}`.trim();
      try {
        const parsed = JSON.parse(raw);
        if (doubaoLooksLikeMetaJson(raw)) return '';
        const t = parsed?.text || parsed?.text_block?.text || '';
        if (String(t).trim()) {
          return (
            doubaoSanitizeAnswerText(doubaoHumanizeImPart(String(t).trim())) ||
            doubaoSanitizeAnswerText(String(t).trim())
          );
        }
      } catch {
        return doubaoSanitizeAnswerText(doubaoHumanizeImPart(raw.trim())) || '';
      }
      return doubaoSanitizeAnswerText(doubaoHumanizeImPart(raw.trim())) || '';
    }
    if (raw && typeof raw === 'object') {
      if (doubaoLooksLikeMetaJson(JSON.stringify(raw))) {
        take(raw.markdown || raw.markdown_block?.markdown || raw.text || raw.text_block?.text || '');
      } else {
        take(raw.text || raw.text_block?.text || '');
      }
      if (plain.length) return plain.join('\n\n').trim();
      if (files.length) return `[附件] ${files[0]}`.trim();
    }
    const tts = doubaoSanitizeAnswerText(doubaoUnwrapTextEnvelope(msg.tts_content || ''));
    return String(tts || '').trim();
  }

  /** Pair IM messages → catalog prompts (oldest → newest). */
  function doubaoImMessagesToPrompts(rawMessages) {
    const rows = (Array.isArray(rawMessages) ? rawMessages : [])
      .map((msg) => {
        if (!msg || typeof msg !== 'object') return null;
        const userType = Number(msg.user_type);
        const tagged = String(msg.role || '').toLowerCase();
        const role =
          userType === 1 || tagged === 'user'
            ? 'user'
            : userType === 2 || userType === 3 || tagged === 'assistant'
              ? 'assistant'
              : 'assistant';
        // Skip chrome / system shells with no readable text.
        const text = doubaoImMessageText(msg);
        const index = Number(msg.index_in_conv);
        return {
          role: role === 'user' ? 'user' : 'assistant',
          text,
          messageId: String(msg.message_id || msg.messageId || '').trim(),
          indexInConv: Number.isFinite(index) ? index : null,
          createTime: Number(msg.create_time || msg.createTime || 0) || 0,
        };
      })
      .filter((m) => m && (m.text.length >= 2 || m.role === 'user'));
    rows.sort((a, b) => {
      if (a.indexInConv != null && b.indexInConv != null && a.indexInConv !== b.indexInConv) {
        return a.indexInConv - b.indexInConv;
      }
      return (a.createTime || 0) - (b.createTime || 0);
    });
    const prompts = [];
    for (let i = 0; i < rows.length; i++) {
      const m = rows[i];
      if (m.role !== 'user') continue;
      const question = String(m.text || '').trim();
      if (question.length < 2) continue;
      let answer = '';
      let answerCreatedAt = 0;
      let answerId = '';
      for (let j = i + 1; j < rows.length; j++) {
        const n = rows[j];
        if (n.role === 'user') break;
        if (n.role === 'assistant' && n.text.length >= 2) {
          // Prefer real prose over longer search-meta JSON that slipped through.
          const cand = doubaoSanitizeAnswerText(n.text);
          if (cand.length >= 2 && cand.length > answer.length) {
            answer = cand;
            answerId = n.messageId;
          }
          if (n.createTime > answerCreatedAt) answerCreatedAt = n.createTime;
        }
      }
      const userCreatedAt = m.createTime >= 1e9 && m.createTime < 1e12 ? m.createTime * 1000 : m.createTime;
      const ansAt =
        answerCreatedAt >= 1e9 && answerCreatedAt < 1e12
          ? answerCreatedAt * 1000
          : answerCreatedAt;
      prompts.push({
        question: question.slice(0, 2000),
        answer: answer.slice(0, 8000),
        // Keep user id for catalog keys; also stash assistant id for DOM remount.
        messageId: m.messageId || answerId || `db-im-${prompts.length}`,
        answerMessageId: answerId || '',
        outlineIndex: prompts.length,
        ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
        ...(ansAt ? { answerCreatedAt: ansAt } : {}),
      });
    }
    return prompts;
  }

  function doubaoImPullPayload(conversationId, opts = {}) {
    const anchor =
      opts.anchorIndex == null ? 9007199254740991 : Number(opts.anchorIndex);
    const direction = opts.direction == null ? 1 : Number(opts.direction);
    const limit = Math.max(1, Math.min(100, Number(opts.limit) || 50));
    return {
      cmd: 3100,
      uplink_body: {
        pull_singe_chain_uplink_body: {
          conversation_id: String(conversationId || ''),
          anchor_index: Number.isFinite(anchor) ? anchor : 9007199254740991,
          conversation_type: 3,
          direction: Number.isFinite(direction) ? direction : 1,
          limit,
          ext: {},
          filter: { index_list: [] },
          evaluate_ab_params: '',
          evaluate_common_params: '',
        },
      },
      sequence_id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `lookon-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      channel: 2,
      version: '1',
    };
  }

  function doubaoImMessagesFromPayload(payload) {
    const sc =
      payload?.downlink_body?.pull_singe_chain_downlink_body ||
      payload?.data?.downlink_body?.pull_singe_chain_downlink_body ||
      payload?.pull_singe_chain_downlink_body ||
      null;
    const messages = Array.isArray(sc?.messages)
      ? sc.messages
      : Array.isArray(payload?.messages)
        ? payload.messages
        : [];
    return {
      messages,
      hasMore: !!(sc?.has_more ?? payload?.has_more),
    };
  }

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
    // 2026-05+: many turns only expose markdown / receiveMessage class, not receive_message.
    const recv =
      node.matches?.(
        '[data-testid="receive_message"], [data-testid*="receive_message"], [class*="receiveMessage"], [class*="bg-g-receive-msg-bubble"], [data-message-role="assistant"]',
      )
        ? node
        : node.querySelector?.(
            '[data-testid="receive_message"], [data-testid*="receive_message"], [class*="receiveMessage"], [class*="bg-g-receive-msg-bubble"], [data-message-role="assistant"]',
          );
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
    // Prefer the typed prompt; file chips often sit outside message_text_content.
    const body =
      scope.querySelector?.(
        '[data-testid="message_text_content"], .flow-markdown-body, .md-box-root, [class*="md-box-root"], .markdown, .message-content',
      ) || scope;
    const raw = readable(body);
    const human = doubaoHumanizeImPart(raw);
    if (human) return human;
    // Attachment-only bubble: fall back to visible file chip name.
    if (!raw || doubaoLooksLikeEntitiesBlob(raw)) {
      const chip =
        scope.querySelector?.(
          '[class*="file-name"], [class*="filename"], [class*="FileName"], [title$=".md"], [title$=".pdf"]',
        ) || null;
      const name = String(
        chip?.getAttribute?.('title') || chip?.textContent || '',
      )
        .replace(/\s+/g, ' ')
        .trim();
      if (name.length >= 2) return `[附件] ${name}`.slice(0, 200);
    }
    return raw;
  }

  const doubao = {
    id: 'doubao',
    imMessageText: doubaoImMessageText,
    isUser: doubaoIsUser,
    isAssistant: doubaoIsAssistant,
    normalizeQuestion: (q) =>
      doubaoHumanizeImPart(doubaoUnwrapTextEnvelope(q)) ||
      doubaoUnwrapTextEnvelope(q) ||
      String(q || '').trim(),
    sanitizeAnswer: doubaoSanitizeAnswerText,
    isTransientErrorText: doubaoIsTransientErrorText,
    imMessagesToPrompts: doubaoImMessagesToPrompts,
    imPullPayload: doubaoImPullPayload,
    imMessagesFromPayload: doubaoImMessagesFromPayload,
    scrollContainer: (doc = document) => {
      // Live Doubao: scrollport is INSIDE v_list (.scroller / v_list_scroller-*),
      // not the message-list wrapper (often scrollHeight === clientHeight).
      const inner = doc.querySelector(
        [
          '[data-testid="message-list"] .scroller',
          '.v_list .scroller',
          '[class*="v_list_scroller"]',
          '[class*="scroller_"][style*="overflow"]',
        ].join(', '),
      );
      const isYScroll = (el) => {
        if (!el) return false;
        try {
          const st = getComputedStyle(el);
          const oy = st.overflowY;
          return (
            (oy === 'auto' || oy === 'scroll' || oy === 'overlay') &&
            el.scrollHeight > el.clientHeight + 4
          );
        } catch {
          return false;
        }
      };
      if (isYScroll(inner)) return inner;
      if (inner) return inner;
      const list =
        doc.querySelector(
          '[data-testid="message-list"], .v_list, [class*="message-list-"], [class*="scroll-view"]',
        ) || doc.querySelector('main');
      if (!list) return null;
      // Walk descendants first (virtual list), then ancestors.
      const kids = list.querySelectorAll?.('div,section,main') || [];
      for (const el of kids) {
        if (isYScroll(el)) return el;
      }
      let cur = list;
      for (let i = 0; cur && i < 14; i++, cur = cur.parentElement) {
        if (isYScroll(cur)) return cur;
      }
      return list;
    },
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

  const YB_USER_SELS = [
    '.agent-chat__list__item--human',
    '.agent-chat__list__item--user',
    '[data-role="user"]',
    '.lookon-yb-user',
  ];

  const YB_ANSWER_SELS = [
    '.agent-chat__list__item--ai',
    '[data-role="assistant"]',
    '.lookon-yb-assistant',
  ];

  function yuanbaoAnswerText(node) {
    if (!node) return '';
    const body =
      node.querySelector?.(
        [
          '.hyc-content-md-done',
          '.hyc-content-md',
          '.agent-chat__speech-text',
          '.agent-chat__bubble__content',
          '.hyc-content-text',
          '.markdown',
          '.markdown-body',
          '.message-content',
        ].join(','),
      ) || node;
    let text = readable(body);
    // Drop streaming / think-only chrome that is not a real answer yet.
    if (/^(正在搜索资料|搜索资料中|正在思考|思考中|工具调用中)[.。…]*$/u.test(text)) return '';
    return text;
  }

  function yuanbaoUserText(node) {
    if (!node) return '';
    const body =
      node.querySelector?.(
        '.hyc-content-text, .agent-chat__bubble__content, .agent-chat__speech-text',
      ) || node;
    let question = readable(body);
    if (question.length > 2000) question = question.slice(0, 2000);
    return question;
  }

  /**
   * Yuanbao (yuanbao.tencent.com/chat/{agent}/{conv}):
   * Prefer md-done answer bodies; pair by document order; keep pending user turns
   * so virtualized windows still grow a complete catalog.
   */
  function yuanbaoCandidates(doc = document) {
    const root =
      doc.querySelector(
        '.agent-chat__list, .agent-dialogue__content--common, .agent-dialogue__content, .agent-dialogue, [class*="chat-list"], main',
      ) || doc;
    const answers = outermost(queryAll(root, YB_ANSWER_SELS));
    const users = outermost(queryAll(root, YB_USER_SELS));
    const rows = [];
    const claimedUsers = new Set();

    answers.forEach((node, order) => {
      try {
        const text = yuanbaoAnswerText(node);
        if (!text || text.length < 2) return;
        const questionNode =
          previousUser(node, YB_USER_SELS) || nearestPrecedingUser(node, users);
        const question = yuanbaoUserText(questionNode);
        if (questionNode) claimedUsers.add(questionNode);
        rows.push(
          withDomTime(
            {
              node,
              questionNode,
              text,
              question: question || null,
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
                hasCode: Boolean(node.querySelector?.('pre,code')),
                hasTable: Boolean(node.querySelector?.('table')),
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

    // Collapse think/tool fragments that share one human prompt — keep richest answer.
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

    users.forEach((u, i) => {
      if (claimedUsers.has(u)) return;
      const question = yuanbaoUserText(u);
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

  function yuanbaoConversationId(url) {
    try {
      const parts = new URL(url).pathname.split('/').filter(Boolean);
      // /chat/{agentId}/{conversationId} — prefer the conversation UUID.
      if (parts[0] === 'chat' && parts.length >= 3) {
        const cid = String(parts[2] || '').trim();
        if (cid && cid.length >= 8 && !/^(new|home|index)$/i.test(cid)) return cid;
      }
      if (parts[0] === 'chat' && parts[1]) {
        const aid = String(parts[1] || '').trim();
        if (aid && !/^(new|home|index)$/i.test(aid)) return aid;
      }
      return null;
    } catch {
      return null;
    }
  }

  /** Pull prose / attachment labels from speechesV2 content blocks. */
  function yuanbaoBlocksText(conv, { includeThink = false } = {}) {
    const texts = [];
    const files = [];
    const speeches = Array.isArray(conv?.speechesV2) ? conv.speechesV2 : [];
    for (const sp of speeches) {
      const blocks = Array.isArray(sp?.content) ? sp.content : [];
      for (const b of blocks) {
        if (!b || typeof b !== 'object') continue;
        const type = String(b.type || '').toLowerCase();
        if (type === 'think' || type === 'reasoning') {
          if (includeThink) {
            const thought = String(b.thought || b.content || b.msg || '').trim();
            if (thought) texts.push(thought);
          }
          continue;
        }
        if (type === 'text' || type === 'markdown') {
          const msg = String(b.msg || b.text || b.content || '').trim();
          if (msg) texts.push(msg);
          continue;
        }
        const fileName = String(b.fileName || b.filename || '').trim();
        if (fileName) files.push(fileName);
      }
    }
    return { texts, files };
  }

  function yuanbaoHumanText(conv) {
    const prompt = String(conv?.displayPrompt || conv?.speech || '').trim();
    if (prompt.length >= 2) return prompt.slice(0, 2000);
    const { texts, files } = yuanbaoBlocksText(conv);
    if (texts.length) return texts.join('\n').trim().slice(0, 2000);
    if (files.length) return `[附件] ${files[0]}`.slice(0, 2000);
    return '';
  }

  function yuanbaoAssistantText(conv) {
    const { texts } = yuanbaoBlocksText(conv, { includeThink: false });
    return texts.join('\n\n').trim().slice(0, 8000);
  }

  /**
   * POST /api/user/agent/conversation/v1/detail → catalog prompts.
   * API returns convs newest-first; sort by index ascending then pair human→ai.
   */
  function yuanbaoDetailToPrompts(payload) {
    const root = payload?.convs
      ? payload
      : payload?.data?.convs
        ? payload.data
        : payload;
    const raw = Array.isArray(root?.convs) ? root.convs : [];
    const rows = raw
      .map((c) => {
        if (!c || typeof c !== 'object') return null;
        const speaker = String(c.speaker || '').toLowerCase();
        const role = speaker === 'human' || speaker === 'user' ? 'user' : 'assistant';
        const text = role === 'user' ? yuanbaoHumanText(c) : yuanbaoAssistantText(c);
        const index = Number(c.index);
        const createTime = Number(c.createTime || c.create_time || 0) || 0;
        return {
          role,
          text,
          messageId: String(c.id || '').trim(),
          index: Number.isFinite(index) ? index : null,
          createTime,
        };
      })
      .filter((m) => m && (m.text.length >= 2 || m.role === 'user'));
    rows.sort((a, b) => {
      if (a.index != null && b.index != null && a.index !== b.index) return a.index - b.index;
      return (a.createTime || 0) - (b.createTime || 0);
    });
    const prompts = [];
    for (let i = 0; i < rows.length; i++) {
      const m = rows[i];
      if (m.role !== 'user') continue;
      const question = String(m.text || '').trim();
      if (question.length < 2) continue;
      let answer = '';
      let answerId = '';
      let answerCreatedAt = 0;
      for (let j = i + 1; j < rows.length; j++) {
        const n = rows[j];
        if (n.role === 'user') break;
        if (n.role === 'assistant' && n.text.length >= 2 && n.text.length > answer.length) {
          answer = n.text;
          answerId = n.messageId;
        }
        if (n.createTime > answerCreatedAt) answerCreatedAt = n.createTime;
      }
      const userCreatedAt =
        m.createTime >= 1e9 && m.createTime < 1e12 ? m.createTime * 1000 : m.createTime;
      const ansAt =
        answerCreatedAt >= 1e9 && answerCreatedAt < 1e12
          ? answerCreatedAt * 1000
          : answerCreatedAt;
      prompts.push({
        question: question.slice(0, 2000),
        answer: answer.slice(0, 8000),
        messageId: m.messageId || answerId || `yb-ol-${prompts.length}`,
        answerMessageId: answerId || '',
        outlineIndex: prompts.length,
        ...(userCreatedAt ? { userCreatedAt, createdAt: userCreatedAt } : {}),
        ...(ansAt ? { answerCreatedAt: ansAt } : {}),
      });
    }
    return prompts;
  }

  const yuanbao = {
    id: 'yuanbao',
    scrollContainer: (doc = document) =>
      doc.querySelector(
        '.agent-chat__list, .agent-dialogue__content--common, .agent-dialogue__content, .agent-chat__bubble-wrap, [class*="chat-list"], main',
      ) || null,
    supports: (url) => {
      try {
        const u = new URL(url);
        if (u.hostname !== 'yuanbao.tencent.com') return false;
        return /^\/chat(\/|$)/.test(u.pathname);
      } catch {
        return false;
      }
    },
    conversationId: (url) => yuanbaoConversationId(url),
    candidates(doc = document) {
      return yuanbaoCandidates(doc);
    },
    detailToPrompts: yuanbaoDetailToPrompts,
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
    // ui-chat flow anchor may be data-chat-flow="" or a named slot (display:contents).
    const flows = Array.from(
      doc.querySelectorAll('[data-chat-flow], [data-slot="conversation.chat.flow"]'),
    );
    // Prefer the column that actually hosts turn seats (not a nested empty flow shell).
    const withSeats = flows.find((n) => n.querySelector?.('[data-chat-flow-kind]'));
    return withSeats || flows[0] || doc.querySelector('main, [role="main"]') || doc;
  }

  function dshSeatExcluded(node) {
    if (!node) return true;
    try {
      // Side / context chrome only. Do NOT closest()-exclude [data-chat-group-key]:
      // modern DSH nests user + tool + reasoning seats inside process groups; blanking
      // those members emptied the catalog on long agent sessions.
      if (node.closest?.('aside,[role="complementary"],[data-context-injection-body]')) {
        return true;
      }
      // Group / process wrappers themselves are not message seats.
      if (
        node.matches?.(
          '[data-chat-group-key],[data-step-process],[data-turn-process],[data-process-activity]',
        ) &&
        !node.getAttribute?.('data-chat-flow-kind')
      ) {
        return true;
      }
      const kind = String(node.getAttribute?.('data-chat-flow-kind') || '');
      if (
        kind === 'turn-process' ||
        kind === 'system-prompt' ||
        kind === 'compaction' ||
        kind === 'tool-call' ||
        kind === 'turn-trigger'
      ) {
        return true;
      }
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

  /** Readable text from a possibly-hidden process body (folded「已完成，用时」). */
  function dshNodePlain(node) {
    if (!node) return '';
    try {
      return String(node.innerText || node.textContent || '')
        .replace(/\u00a0/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    } catch {
      return '';
    }
  }

  /**
   * Full agent journey for one turn: process header + step body + reasoning seats.
   * DSH folds this under「已完成，用时 Ns」— catalog tip needs the whole trail, not only
   * assistant-step[data-chat-group-part=reasoning].
   */
  function dshThinkingNear(scope, turnNum, asstNode) {
    const parts = [];
    const seen = new Set();
    const push = (raw) => {
      const t = String(raw || '').trim();
      if (t.length < 2) return;
      const key = t.slice(0, 160);
      if (seen.has(key)) return;
      seen.add(key);
      parts.push(t);
    };
    const turnMatch = (node) => {
      if (!Number.isFinite(turnNum)) return true;
      const t = Number(node?.getAttribute?.('data-chat-turn'));
      if (Number.isFinite(t)) return t === turnNum;
      // Group roots sometimes only carry data-turn-process="N".
      const tp = Number(node?.getAttribute?.('data-turn-process'));
      if (Number.isFinite(tp)) return tp === turnNum;
      return true;
    };
    const harvestGroup = (group) => {
      if (!group) return;
      const header =
        group.querySelector?.('[data-process-activity]') ||
        group.querySelector?.('[data-chat-flow-kind="turn-process"]');
      push(dshNodePlain(header));
      const body =
        group.querySelector?.('[data-step-process-body]') ||
        group.querySelector?.('[data-step-process-content]') ||
        group.querySelector?.('[data-step-process]');
      // Prefer structured step lines inside the body when present.
      if (body) {
        const steps = Array.from(
          body.querySelectorAll?.(
            '[data-chat-flow-kind="assistant-step"], [data-text-interaction-source], li, p, [data-step-line]',
          ) || [],
        );
        if (steps.length) {
          steps.forEach((n) => {
            // Skip nested chrome headers duplicated from the group header.
            if (n.closest?.('[data-process-activity]') === n) return;
            push(dshNodePlain(n));
          });
        } else {
          push(dshNodePlain(body));
        }
      }
      group
        .querySelectorAll?.(
          '[data-chat-flow-kind="assistant-step"][data-chat-group-part="reasoning"]',
        )
        ?.forEach((n) => push(dshSeatText(n, 'assistant-step')));
    };
    try {
      // 1) Process groups keyed to this turn.
      const groups = Array.from(scope.querySelectorAll?.('[data-chat-group-key]') || []).filter(
        (g) => turnMatch(g),
      );
      groups.forEach(harvestGroup);

      // 2) Standalone turn-process seats (title row outside a group).
      Array.from(
        scope.querySelectorAll?.('[data-chat-flow-kind="turn-process"], [data-turn-process]') || [],
      )
        .filter((n) => turnMatch(n) && !n.closest?.('[data-chat-group-key]'))
        .forEach((n) => push(dshNodePlain(n)));

      // 3) Reasoning seats for this turn (even when not inside a harvested group).
      Array.from(
        scope.querySelectorAll?.(
          '[data-chat-flow-kind="assistant-step"][data-chat-group-part="reasoning"]',
        ) || [],
      )
        .filter((n) => turnMatch(n))
        .forEach((n) => push(dshSeatText(n, 'assistant-step')));

      // 4) Fallback: walk siblings before the answer for the nearest process group.
      if (!parts.length && asstNode) {
        let cur = asstNode.previousElementSibling;
        for (let hop = 0; cur && hop < 10; hop++, cur = cur.previousElementSibling) {
          if (cur.hasAttribute?.('data-chat-group-key')) {
            harvestGroup(cur);
            if (parts.length) break;
          }
          const kind = String(cur.getAttribute?.('data-chat-flow-kind') || '');
          if (kind === 'turn-process') push(dshNodePlain(cur));
          if (kind === 'user' || kind === 'steering') break;
        }
      }
    } catch {
      /* ignore */
    }
    return parts.join('\n\n').slice(0, 24000);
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
      const thinking = dshThinkingNear(scope, turnNum, aNode);
      const jumpNode = qNode || aNode;
      rows.push({
        node: aNode || qNode,
        questionNode: qNode,
        text: text || '',
        thinking: thinking || undefined,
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
        // Process group wrappers sit between user and response — dig for assistant-step.
        if (
          cur.hasAttribute?.('data-chat-group-key') &&
          !cur.getAttribute?.('data-chat-flow-kind')
        ) {
          const inner = Array.from(
            cur.querySelectorAll?.('[data-chat-flow-kind="assistant-step"]') || [],
          ).filter((n) => !dshSeatExcluded(n));
          if (inner.length) {
            const node = inner[inner.length - 1];
            asstSeat = {
              node,
              kind: 'assistant-step',
              key: String(
                node.getAttribute('data-chat-node-key') ||
                  node.getAttribute('data-chat-anchor-key') ||
                  '',
              ).trim(),
              i: order,
            };
          }
          continue;
        }
        if (dshSeatExcluded(cur)) continue;
        const kind = String(cur.getAttribute?.('data-chat-flow-kind') || '');
        if (kind === 'user' || kind === 'steering') break;
        if (kind === 'assistant-step') {
          asstSeat = {
            node: cur,
            kind,
            key: String(
              cur.getAttribute('data-chat-node-key') ||
                cur.getAttribute('data-chat-anchor-key') ||
                '',
            ).trim(),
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
    thinkingNear: dshThinkingNear,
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
