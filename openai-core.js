import { buildPrompt } from './kimi-core.js';

function shouldSendAuth(apiKey) {
  const key = String(apiKey || '').trim();
  if (!key) return '';
  const low = key.toLowerCase();
  if (low === 'anonymous' || low === 'none' || low === 'noauth') return '';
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

/** Live-parse SSE body; onDelta gets cumulative text. */
export async function readOpenaiSseStream(body, onDelta) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  let content = '';
  let reasoning = '';
  const pushPiece = (piece) => {
    if (!piece) return;
    content += piece;
    if (typeof onDelta === 'function') onDelta((content.trim() || reasoning).trim());
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split(/\n/);
    buf = parts.pop() || '';
    for (const line of parts) {
      const s = line.trim();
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
              onDelta(reasoning.trim());
            }
          }
        }
        if (msg) {
          pushPiece(partsToText(msg.content));
          if (typeof msg.reasoning_content === 'string') reasoning += msg.reasoning_content;
        }
        if (!delta && !msg) {
          const got = extractChatAnswer(root);
          if (got) pushPiece(got);
        }
      }
    }
  }
  return (content.trim() || reasoning).trim();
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
  const timer =
    ctrl && timeoutMs > 0 ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchImpl(endpoint, {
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
  } catch (e) {
    if (timer) clearTimeout(timer);
    if (e && e.name === 'AbortError') {
      const err = new Error('openai_chat_timeout');
      err.code = 'openai_chat_timeout';
      throw err;
    }
    throw e;
  }

  if (wantLive && res.body && typeof res.body.getReader === 'function') {
    try {
      if (!res.ok) {
        const raw = await res.text();
        const err = new Error(`openai_chat_${res.status}`);
        err.status = res.status;
        err.body = raw.slice(0, 400);
        throw err;
      }
      const answer = await readOpenaiSseStream(res.body, onDelta);
      if (!answer) throw new Error('openai_chat_empty');
      return { answer };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (timer) clearTimeout(timer);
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
}
