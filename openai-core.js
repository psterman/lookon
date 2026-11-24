import { buildPrompt } from './kimi-core.js';

function shouldSendAuth(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) return '';
  const low = key.toLowerCase();
  // Pollinations 等用 none/noauth 表示不带 Authorization
  if (low === 'none' || low === 'noauth') return '';
  // Kilo 公共通道约定 Bearer anonymous；省略时部分节点会回 401
  if (low === 'anonymous') return 'anonymous';
  return key;
}

/** Keep role/content; drop empty; cap length for trust boundary. */
export function normalizeChatMessages(raw, maxChars = 48000) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  let total = 0;
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const role = String(m.role || '').trim();
    if (role !== 'system' && role !== 'user' && role !== 'assistant') continue;
    const content = String(m.content || '');
    if (!content) continue;
    total += content.length;
    if (total > maxChars) break;
    out.push({ role, content });
  }
  return out;
}

function partsToText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p) => {
        if (typeof p === 'string') return p;
        if (!p || typeof p !== 'object') return '';
        if (typeof p.text === 'string') return p.text;
        if (typeof p.content === 'string') return p.content;
        return '';
      })
      .join('');
  }
  return '';
}

/** Pull assistant text from OpenAI / gateway JSON shapes. */
export function extractChatAnswer(data) {
  if (!data) return '';
  if (typeof data === 'string') return data.trim();
  if (typeof data.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  if (typeof data.text === 'string' && data.text.trim()) return data.text.trim();
  if (typeof data.answer === 'string' && data.answer.trim()) return data.answer.trim();
  const choice = data.choices && data.choices[0];
  if (!choice) return '';
  if (typeof choice.text === 'string' && choice.text.trim()) return choice.text.trim();
  const msg = choice.message || choice.delta || {};
  const fromContent = partsToText(msg.content).trim();
  if (fromContent) return fromContent;
  if (typeof msg.reasoning_content === 'string' && msg.reasoning_content.trim()) {
    return msg.reasoning_content.trim();
  }
  if (typeof choice.content === 'string' && choice.content.trim()) return choice.content.trim();
  return '';
}

/** Aggregate OpenAI-style SSE (and Tencent {data:{choices}} envelopes). */
export function accumulateOpenaiSse(raw) {
  let content = '';
  let reasoning = '';
  const lines = String(raw || '').split(/\n/);
  for (const line of lines) {
    const s = line.trim();
    if (!s.startsWith('data:')) continue;
    const payload = s.slice(5).trim();
    // 空 data 行常见于心跳；不能 break，否则后半段 SSE 会被丢掉
    if (!payload) continue;
    if (payload === '[DONE]') break;
    let j;
    try {
      j = JSON.parse(payload);
    } catch {
      continue;
    }
    const roots = [j, j && j.data].filter(Boolean);
    for (const root of roots) {
      const delta = root.choices && root.choices[0] && root.choices[0].delta;
      const msg = root.choices && root.choices[0] && root.choices[0].message;
      if (delta) {
        content += partsToText(delta.content);
        content += partsToText(delta.text);
        if (typeof delta.reasoning_content === 'string') reasoning += delta.reasoning_content;
      }
      if (msg) {
        const piece = partsToText(msg.content);
        if (piece) content += piece;
        if (typeof msg.reasoning_content === 'string') reasoning += msg.reasoning_content;
      }
      if (!delta && !msg) {
        const got = extractChatAnswer(root);
        if (got) content += got;
      }
    }
  }
  return (content.trim() || reasoning).trim();
}

function openaiTimeoutError() {
  const err = new Error('openai_chat_timeout');
  err.code = 'openai_chat_timeout';
  return err;
}

function isAbortLike(e) {
  return !!(
    e &&
    (e.name === 'AbortError' ||
      e.code === 'openai_chat_timeout' ||
      /aborted|AbortError/i.test(String(e.message || e)))
  );
}

/**
 * Live-parse SSE body; onDelta gets cumulative text.
 * opts.firstContentTimeoutMs: 只有 keep-alive / 空 delta 时也要打断（Kilo `: KILO PROCESSING`）
 */
export async function readOpenaiSseStream(body, onDelta, opts = {}) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let content = '';
  let reasoning = '';
  let gotContent = false;
  let announcedQueue = false;
  const firstMs = Number(opts.firstContentTimeoutMs) > 0 ? Number(opts.firstContentTimeoutMs) : 0;
  let firstTimer = 0;
  const firstDeadline =
    firstMs > 0
      ? new Promise((_, reject) => {
          firstTimer = setTimeout(() => {
            if (gotContent) return;
            try {
              reader.cancel();
            } catch {
              /* ignore */
            }
            reject(openaiTimeoutError());
          }, firstMs);
        })
      : null;
  const markContent = () => {
    gotContent = true;
    if (firstTimer) {
      clearTimeout(firstTimer);
      firstTimer = 0;
    }
  };
  const pushPiece = (piece) => {
    if (!piece) return;
    content += piece;
    markContent();
    if (typeof onDelta === 'function') onDelta((content.trim() || reasoning).trim());
  };
  const readLoop = async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split(/\n/);
        buf = parts.pop() || '';
        for (const line of parts) {
          const s = line.trim();
          // Kilo 等网关用 SSE comment 报排队；不是正文，但要让站内离开「等待首包」
          if (s.startsWith(':')) {
            if (
              !announcedQueue &&
              !gotContent &&
              typeof onDelta === 'function' &&
              /process|queue|wait|pend/i.test(s)
            ) {
              announcedQueue = true;
              onDelta('（模型排队中…）');
            }
            continue;
          }
          if (!s.startsWith('data:')) continue;
          const payload = s.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          let j;
          try {
            j = JSON.parse(payload);
          } catch {
            continue;
          }
          const roots = [j, j && j.data].filter(Boolean);
          for (const root of roots) {
            const delta = root.choices && root.choices[0] && root.choices[0].delta;
            const msg = root.choices && root.choices[0] && root.choices[0].message;
            if (delta) {
              pushPiece(partsToText(delta.content));
              pushPiece(partsToText(delta.text));
              if (typeof delta.reasoning_content === 'string') {
                reasoning += delta.reasoning_content;
                if (typeof onDelta === 'function' && !content.trim()) {
                  markContent();
                  onDelta(reasoning.trim());
                }
              }
            }
            if (msg) {
              pushPiece(partsToText(msg.content));
              if (typeof msg.reasoning_content === 'string') {
                reasoning += msg.reasoning_content;
                if (!content.trim()) markContent();
              }
            }
            if (!delta && !msg) {
              const got = extractChatAnswer(root);
              if (got) pushPiece(got);
            }
          }
        }
      }
      const out = (content.trim() || reasoning).trim();
      // cancel()/流结束仍无正文：算首包超时（别当成 empty 让上层误判）
      if (!out && firstMs > 0 && !gotContent) throw openaiTimeoutError();
      return out;
    } finally {
      if (firstTimer) clearTimeout(firstTimer);
      try {
        reader.releaseLock();
      } catch {
        /* ignore */
      }
    }
  };
  if (!firstDeadline) return readLoop();
  return Promise.race([readLoop(), firstDeadline]);
}

/** OpenAI-compatible chat/completions (Kilo / Pollinations / Raccoon / WorkBuddy SSE). */
export async function openaiChatOnce({
  baseUrl,
  apiKey,
  model,
  title,
  text,
  question,
  messages,
  extraHeaders,
  stream = false,
  onDelta,
  maxTokens = 1024,
  timeoutMs = 55000,
  firstContentTimeoutMs = 0,
  fetchImpl = fetch,
}) {
  const endpoint = `${String(baseUrl || '').replace(/\/+$/, '')}/chat/completions`;
  const direct = normalizeChatMessages(messages);
  const chatMessages =
    direct.length > 0
      ? direct
      : [{ role: 'user', content: buildPrompt({ title, text, question }) }];
  const wantLive = stream && typeof onDelta === 'function';
  const headers = Object.assign(
    {
      'Content-Type': 'application/json',
      Accept: stream ? 'text/event-stream' : 'application/json',
    },
    extraHeaders && typeof extraHeaders === 'object' ? extraHeaders : {}
  );
  const key = shouldSendAuth(apiKey);
  if (key) headers.Authorization = `Bearer ${key}`;

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  // abort 有时拖死不 reject；外层 Promise.race 保证 timeoutMs 必回
  let abortTimer = 0;
  let raceTimer = 0;
  if (ctrl && timeoutMs > 0) {
    abortTimer = setTimeout(() => {
      try {
        ctrl.abort();
      } catch {
        /* ignore */
      }
    }, timeoutMs);
  }

  const run = async () => {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: model || 'default',
        messages: chatMessages,
        max_tokens: maxTokens,
        temperature: 0.2,
        stream: !!stream,
      }),
      signal: ctrl ? ctrl.signal : undefined,
    });

    if (wantLive && res.body && typeof res.body.getReader === 'function') {
      if (!res.ok) {
        const raw = await res.text();
        const err = new Error(`openai_chat_${res.status}`);
        err.status = res.status;
        err.body = raw.slice(0, 400);
        throw err;
      }
      const answer = await readOpenaiSseStream(res.body, onDelta, {
        firstContentTimeoutMs,
      });
      if (!answer) throw new Error('openai_chat_empty');
      return { answer };
    }

    const raw = await res.text();
    if (stream) {
      if (!res.ok) {
        const err = new Error(`openai_chat_${res.status}`);
        err.status = res.status;
        err.body = raw.slice(0, 400);
        throw err;
      }
      const answer = accumulateOpenaiSse(raw);
      if (answer && typeof onDelta === 'function') onDelta(answer);
      if (!answer) throw new Error('openai_chat_empty');
      return { answer };
    }

    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    // 有的网关忽略 stream:false，仍回 SSE
    if (!data && /data:\s*\{/.test(raw)) {
      const answer = accumulateOpenaiSse(raw);
      if (answer) {
        if (typeof onDelta === 'function') onDelta(answer);
        return { answer };
      }
    }
    if (!res.ok) {
      const err = new Error(`openai_chat_${res.status}`);
      err.status = res.status;
      err.body = data || raw.slice(0, 400);
      throw err;
    }
    const answer = extractChatAnswer(data);
    if (!answer) throw new Error('openai_chat_empty');
    if (typeof onDelta === 'function') onDelta(String(answer));
    return { answer: String(answer) };
  };

  try {
    if (!(timeoutMs > 0)) return await run();
    return await Promise.race([
      run(),
      new Promise((_, reject) => {
        raceTimer = setTimeout(() => reject(openaiTimeoutError()), timeoutMs);
      }),
    ]);
  } catch (e) {
    if (isAbortLike(e)) throw openaiTimeoutError();
    throw e;
  } finally {
    if (abortTimer) clearTimeout(abortTimer);
    if (raceTimer) clearTimeout(raceTimer);
  }
}
