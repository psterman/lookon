import { buildPrompt } from './kimi-core.js';

/**
 * fetch() headers must be ByteString (ISO-8859-1). Pasted keys often include
 * Chinese labels / fullwidth colons / smart quotes — strip those before Authorization.
 * @param {unknown} apiKey
 * @returns {string}
 */
export function sanitizeApiKeyForHeader(apiKey) {
  let key = String(apiKey || '')
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!key) return '';
  // Drop wrapping quotes (ASCII + CJK / smart quotes).
  key = key.replace(/^["'“”‘’「」『』]+|["'“”‘’「」『』]+$/g, '').trim();
  // "API Key：sk-..." / "密钥: xxx" → keep the token-looking segment.
  if (/[^\x00-\xFF]/.test(key) || /[：]/.test(key) || /\s/.test(key)) {
    const m = key.match(
      /(?:sk-|pk-|rk-|api-|key-)[A-Za-z0-9._\-/+=]+|(?:Bearer\s+)([A-Za-z0-9._\-/+=]+)/i,
    );
    if (m) key = String(m[1] || m[0]).replace(/^Bearer\s+/i, '').trim();
  }
  return key;
}

function shouldSendAuth(apiKey) {
  const key = sanitizeApiKeyForHeader(apiKey);
  if (!key) return '';
  const low = key.toLowerCase();
  // Pollinations 等用 none/noauth 表示不带 Authorization
  if (low === 'none' || low === 'noauth') return '';
  // Kilo 公共通道约定 Bearer anonymous；省略时部分节点会回 401
  if (low === 'anonymous') return 'anonymous';
  // Header values must be Latin-1; refuse rather than crash fetch with opaque TypeError.
  if (/[^\x00-\xFF]/.test(key)) {
    const err = new Error('api_key_non_ascii');
    err.code = 'api_key_non_ascii';
    throw err;
  }
  return key;
}

const MAX_IMAGE_DATA_URL_CHARS = 4_000_000;

/** @param {unknown} url */
function sanitizeImageUrl(url) {
  const u = String(url || '').trim();
  if (!u) return '';
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(u)) {
    return u.length <= MAX_IMAGE_DATA_URL_CHARS ? u : '';
  }
  if (/^https?:\/\//i.test(u) && u.length < 4000) return u;
  return '';
}

/**
 * Build OpenAI-compatible user content (string or multimodal parts).
 * @param {string} text
 * @param {string[]} [imageUrls] data: or https image urls
 */
export function buildVisionUserContent(text, imageUrls) {
  const parts = [];
  const t = String(text || '').trim();
  if (t) parts.push({ type: 'text', text: t });
  const urls = Array.isArray(imageUrls) ? imageUrls : [];
  for (const raw of urls) {
    const url = sanitizeImageUrl(raw);
    if (!url) continue;
    parts.push({ type: 'image_url', image_url: { url } });
  }
  if (!parts.length) return '';
  if (parts.length === 1 && parts[0].type === 'text') return parts[0].text;
  return parts;
}

/** Keep role/content; drop empty; cap length for trust boundary. Supports multimodal parts. */
export function normalizeChatMessages(raw, maxChars = 48000) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  let total = 0;
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const role = String(m.role || '').trim();
    if (role !== 'system' && role !== 'user' && role !== 'assistant') continue;

    if (Array.isArray(m.content)) {
      const parts = [];
      let hasImage = false;
      for (const p of m.content) {
        if (typeof p === 'string') {
          const t = p.trim();
          if (!t) continue;
          total += t.length;
          parts.push({ type: 'text', text: t });
          continue;
        }
        if (!p || typeof p !== 'object') continue;
        const typ = String(p.type || '').trim();
        if (typ === 'text' || (typeof p.text === 'string' && !p.image_url)) {
          const t = String(p.text || '').trim();
          if (!t) continue;
          total += t.length;
          parts.push({ type: 'text', text: t });
          continue;
        }
        if (typ === 'image_url' || p.image_url) {
          const url = sanitizeImageUrl(
            (p.image_url && (p.image_url.url || p.image_url)) || p.url || ''
          );
          if (!url) continue;
          // Count lightly so large base64 does not exhaust the text budget alone.
          total += Math.min(String(url).length, 2048);
          hasImage = true;
          parts.push({ type: 'image_url', image_url: { url } });
        }
      }
      if (!parts.length) continue;
      if (total > maxChars && !hasImage) break;
      const content =
        parts.length === 1 && parts[0].type === 'text' ? parts[0].text : parts;
      out.push({ role, content });
      continue;
    }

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

/** Heuristic: answer looks cut mid-thought (for 「继续写完」chip). */
export function looksTruncatedAnswer(text) {
  const s = String(text || '').trim();
  if (s.length < 80) return false;
  if ((s.match(/```/g) || []).length % 2 === 1) return true;
  if (/[.!?。！？…」』）)\]>"'”’]$/.test(s)) return false;
  if (/[,:：、；;—–\-]$/.test(s)) return true;
  // Ends on CJK / latin / digit → likely mid-sentence (screenshot case)
  if (/[\u4e00-\u9fffA-Za-z0-9]$/.test(s)) return true;
  return false;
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
 * opts.idleTimeoutMs: 已有正文后多久无新字节 → cancel 并返回已写出部分（半截卡住）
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
  const idleMs = Number(opts.idleTimeoutMs) > 0 ? Number(opts.idleTimeoutMs) : 0;
  let firstTimer = 0;
  let idleTimer = 0;
  const clearIdle = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
    }
  };
  // ponytail: idle cancel returns partial; ceiling ~12–15s silent gaps on slow free lanes
  const armIdle = () => {
    if (!(idleMs > 0) || !gotContent) return;
    clearIdle();
    idleTimer = setTimeout(() => {
      idleTimer = 0;
      try {
        reader.cancel();
      } catch {
        /* ignore */
      }
    }, idleMs);
  };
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
    armIdle();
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
        if (gotContent) armIdle();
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
      clearIdle();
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
  lang,
  freeAsk = false,
  extraHeaders,
  stream = false,
  onDelta,
  maxTokens = 4096,
  timeoutMs = 55000,
  firstContentTimeoutMs = 0,
  idleTimeoutMs = 0,
  fetchImpl = fetch,
  signal,
}) {
  const endpoint = `${String(baseUrl || '').replace(/\/+$/, '')}/chat/completions`;
  const direct = normalizeChatMessages(messages);
  const chatMessages =
    direct.length > 0
      ? direct
      : [{ role: 'user', content: buildPrompt({ title, text, question, lang, freeAsk }) }];
  const wantLive = stream && typeof onDelta === 'function';
  const headers = Object.assign(
    {
      'Content-Type': 'application/json',
      Accept: stream ? 'text/event-stream' : 'application/json',
    },
    extraHeaders && typeof extraHeaders === 'object' ? extraHeaders : {}
  );
  // Drop any non–Latin-1 values from extraHeaders (same ByteString rule as Authorization).
  for (const [hk, hv] of Object.entries(headers)) {
    if (typeof hv === 'string' && /[^\x00-\xFF]/.test(hv)) delete headers[hk];
  }
  const key = shouldSendAuth(apiKey);
  if (key) headers.Authorization = `Bearer ${key}`;

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let userAbort = false;
  if (ctrl && signal) {
    const onExtAbort = () => {
      userAbort = true;
      try {
        ctrl.abort();
      } catch {
        /* ignore */
      }
    };
    if (signal.aborted) onExtAbort();
    else signal.addEventListener('abort', onExtAbort, { once: true });
  }
  // abort 有时拖死不 reject；外层 Promise.race 保证 timeoutMs 必回
  let abortTimer = 0;
  let raceTimer = 0;
  let lastStreamed = '';
  const trackDelta =
    typeof onDelta === 'function'
      ? (t) => {
          lastStreamed = String(t || '');
          onDelta(t);
        }
      : undefined;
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
      const answer = await readOpenaiSseStream(res.body, trackDelta, {
        firstContentTimeoutMs,
        idleTimeoutMs,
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
      if (answer && typeof trackDelta === 'function') trackDelta(answer);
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
        if (typeof trackDelta === 'function') trackDelta(answer);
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
    if (typeof trackDelta === 'function') trackDelta(String(answer));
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
    if (isAbortLike(e)) {
      const partial = String(lastStreamed || '').trim();
      const extAbort = userAbort || !!(signal && signal.aborted);
      if (extAbort) {
        if (partial.length >= 20) return { answer: partial, truncated: true, aborted: true };
        const err = new Error('chat_aborted');
        err.code = 'chat_aborted';
        throw err;
      }
      // Keep mid-answer if outer timeout / abort killed a live stream
      if (partial.length >= 80) return { answer: partial, truncated: true };
      throw openaiTimeoutError();
    }
    throw e;
  } finally {
    if (abortTimer) clearTimeout(abortTimer);
    if (raceTimer) clearTimeout(raceTimer);
  }
}
