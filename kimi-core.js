/** Pure Kimi web-chat helpers (no chrome.*). */

export const KIMI_ORIGIN = 'https://www.kimi.com';
export const MAX_BODY_CHARS = 48_000;
/** SSE 若不闭合会一直挂；须小于门户 bridge chat 预算（210s），留出 sync/建会话时间 */
export const KIMI_STREAM_TIMEOUT_MS = 150_000;

export function truncateBody(text, max = MAX_BODY_CHARS) {
  const s = String(text || '');
  if (s.length <= max) return s;
  return s.slice(0, max) + '\n\n…(正文已截断)';
}

export function buildPrompt({ title, text, question }) {
  const body = truncateBody(text);
  const head = `标题：${String(title || '').trim() || '（无标题）'}\n\n正文：\n${body}`;
  const q = String(question || '').trim();
  if (!q || q === '__summarize__') {
    return `请总结以下文章，给出要点与结构清晰的摘要。\n\n${head}`;
  }
  if (q === '__keypoints__') {
    return `请用不超过 5 条要点列出以下文章的核心信息，每条一行。\n\n${head}`;
  }
  if (q === '__eli5__') {
    return `请用通俗易懂的话解释以下文章在讲什么，适合完全不懂的人。\n\n${head}`;
  }
  if (q === '__translate_zh__') {
    return `请把以下文章翻译成通顺中文；若原文已是中文，则润色为更清晰的表述。\n\n${head}`;
  }
  if (q === '__page_interpret__') {
    return `请对以下网页做「页面解读」，用简洁中文给出：1) 页面在讲什么（总括）；2) 三到五点要点；3) 对读者的价值或可行动建议；4) 不确定处单独标出。不要编造页面没有的事实。\n\n${head}`;
  }
  return `请基于以下文章回答问题。若文中无依据请说明。\n\n${head}\n\n问题：${q}`;
}

/** 过目站 messages[] → 单条 Kimi user content（不再套一层「请总结」） */
export function promptFromMessages(messages) {
  const list = Array.isArray(messages) ? messages : [];
  const system = list
    .filter((m) => m && m.role === 'system' && m.content)
    .map((m) => String(m.content))
    .join('\n');
  const turns = list
    .filter((m) => m && m.role !== 'system' && m.content)
    .map((m) => {
      const c = truncateBody(String(m.content), 24_000);
      if (m.role === 'assistant') return `（助手已答）\n${c}`;
      return c;
    });
  const body = turns.join('\n\n');
  if (system && body) return truncateBody(`${system}\n\n${body}`);
  if (system) return truncateBody(system);
  return truncateBody(body);
}

/** Parse Kimi SSE JSON lines; event===cmpl carries incremental text. */
export function accumulateSseText(raw) {
  let out = '';
  const chunks = String(raw || '').split(/\n+/);
  for (const line of chunks) {
    const s = line.trim();
    if (!s.startsWith('data:')) continue;
    const payload = s.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const j = JSON.parse(payload);
      if (j && j.event === 'cmpl' && typeof j.text === 'string') out += j.text;
    } catch {
      /* ignore non-JSON keep-alives */
    }
  }
  return out;
}

/** @returns {{ text: string, done: boolean }} */
export function consumeSseBuffer(buf) {
  let rest = String(buf || '');
  let text = '';
  let done = false;
  for (;;) {
    const nl = rest.indexOf('\n');
    if (nl < 0) break;
    const line = rest.slice(0, nl);
    rest = rest.slice(nl + 1);
    const s = line.trim();
    if (!s.startsWith('data:')) continue;
    const payload = s.slice(5).trim();
    if (!payload) continue;
    if (payload === '[DONE]') {
      done = true;
      continue;
    }
    try {
      const j = JSON.parse(payload);
      if (j && j.event === 'cmpl' && typeof j.text === 'string') text += j.text;
    } catch {
      /* keep-alive */
    }
  }
  return { text, rest, done };
}

export async function refreshAccessToken(refreshToken, fetchImpl = fetch) {
  const res = await fetchImpl(`${KIMI_ORIGIN}/api/auth/token/refresh`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${refreshToken}`,
      Referer: `${KIMI_ORIGIN}/`,
    },
  });
  if (!res.ok) {
    const err = new Error(`token_refresh_${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  if (!data.access_token || !data.refresh_token) {
    throw new Error('token_refresh_invalid');
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
  };
}

export async function createChat(accessToken, name, fetchImpl = fetch) {
  const res = await fetchImpl(`${KIMI_ORIGIN}/api/chat`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Referer: `${KIMI_ORIGIN}/`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      is_example: false,
      name: String(name || 'OneTone 阅读').slice(0, 40),
    }),
  });
  if (!res.ok) {
    const err = new Error(`chat_create_${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  if (!data.id) throw new Error('chat_create_no_id');
  return data.id;
}

function abortError() {
  const err = new Error('chat_stream_timeout');
  err.code = 'chat_stream_timeout';
  err.status = 408;
  return err;
}

/**
 * @param {string} accessToken
 * @param {string} chatId
 * @param {string} content
 * @param {typeof fetch} [fetchImpl]
 * @param {{ timeoutMs?: number, onDelta?: (text: string) => void }} [opts]
 */
export async function streamCompletion(
  accessToken,
  chatId,
  content,
  fetchImpl = fetch,
  opts = {}
) {
  const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : KIMI_STREAM_TIMEOUT_MS;
  const onDelta = typeof opts.onDelta === 'function' ? opts.onDelta : null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => {
    try {
      if (ctrl) ctrl.abort();
    } catch {
      /* ignore */
    }
  }, timeoutMs);

  try {
    const res = await fetchImpl(`${KIMI_ORIGIN}/api/chat/${chatId}/completion/stream`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Referer: `${KIMI_ORIGIN}/`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content }],
        refs: [],
        use_search: false,
      }),
      signal: ctrl ? ctrl.signal : undefined,
    });
    if (!res.ok) {
      const err = new Error(`chat_stream_${res.status}`);
      err.status = res.status;
      throw err;
    }

    // 无 body / 无 onDelta：整包读完（仍受 abort 保护）
    if (!onDelta || !res.body || typeof res.body.getReader !== 'function') {
      const raw = await res.text();
      const text = accumulateSseText(raw);
      if (!text) throw new Error('chat_stream_empty');
      return text;
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let out = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const step = consumeSseBuffer(buf);
      buf = step.rest;
      if (step.text) {
        out += step.text;
        onDelta(out);
      }
      if (step.done) break;
    }
    if (buf.trim()) {
      const step = consumeSseBuffer(buf + '\n');
      if (step.text) {
        out += step.text;
        onDelta(out);
      }
    }
    if (!out) throw new Error('chat_stream_empty');
    return out;
  } catch (e) {
    if (
      e &&
      (e.name === 'AbortError' ||
        e.code === 'chat_stream_timeout' ||
        /aborted|AbortError/i.test(String(e.message || e)))
    ) {
      throw abortError();
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function chatOnce({
  refreshToken,
  accessToken,
  chatId,
  title,
  text,
  question,
  messages,
  content,
  onDelta,
  timeoutMs,
  fetchImpl = fetch,
}) {
  // accessToken/chatId 可由 warm 预热传入，省掉解读时串行的 refresh+create
  const tokens = accessToken
    ? { accessToken, refreshToken: refreshToken || '' }
    : await refreshAccessToken(refreshToken, fetchImpl);
  const id =
    chatId || (await createChat(tokens.accessToken, title || '过目阅读', fetchImpl));
  let prompt = '';
  if (content) {
    prompt = truncateBody(String(content));
  } else if (Array.isArray(messages) && messages.length) {
    prompt = promptFromMessages(messages);
  } else {
    prompt = buildPrompt({ title, text, question });
  }
  const answer = await streamCompletion(tokens.accessToken, id, prompt, fetchImpl, {
    onDelta,
    timeoutMs,
  });
  return {
    answer,
    refreshToken: tokens.refreshToken || refreshToken || '',
    accessToken: tokens.accessToken,
    chatId: id,
  };
}
