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

export function isMagicQuestion(q) {
  return /^__[a-z0-9_]+__$/i.test(String(q || '').trim());
}

/**
 * Page-grounded ask when: auto interpret, explicit groundPage, selection/quote,
 * or builtin magic tokens / empty (defaults to summarize).
 * Plain composer text without selection → free ask.
 */
export function shouldGroundOnPage(question, opts = {}) {
  if (opts && opts.auto) return true;
  if (opts && opts.groundPage === true) return true;
  if (opts && opts.groundPage === false) return false;
  if (String((opts && opts.selectionText) || '').trim()) return true;
  if (String((opts && opts.quoteTitle) || '').trim()) return true;
  if (Array.isArray(opts && opts.quoteTabs) && opts.quoteTabs.length) return true;
  if (Array.isArray(opts && opts.quoteTabIds) && opts.quoteTabIds.length) return true;
  if (Array.isArray(opts && opts.quoteFiles) && opts.quoteFiles.length) return true;
  const q = String(question || '').trim();
  if (!q || isMagicQuestion(q)) return true;
  return false;
}

/** Model instruction language: keep native packs; fallback en. */
export function promptLang(lang) {
  if (
    lang === 'zh' ||
    lang === 'zh-TW' ||
    lang === 'ja' ||
    lang === 'ko' ||
    lang === 'es' ||
    lang === 'ru'
  ) {
    return lang;
  }
  return 'en';
}

// Token stays __translate_zh__ for storage/compat; instruction targets the UI language.
const BUILTIN_INSTR = {
  zh: {
    __summarize__: '请总结以下文章，给出要点与结构清晰的摘要。',
    __keypoints__: '请用不超过 5 条要点列出以下文章的核心信息，每条一行。',
    __eli5__: '请用通俗易懂的话解释以下文章在讲什么，适合完全不懂的人。',
    __translate_zh__: '请把以下文章翻译成通顺中文；若原文已是中文，则润色为更清晰的表述。',
    __page_interpret__:
      '请对以下网页做「页面解读」，用简洁中文给出：1) 页面在讲什么（总括）；2) 三到五点要点；3) 对读者的价值或可行动建议；4) 不确定处单独标出。不要编造页面没有的事实。',
    __mindmap__:
      '请把以下文章整理成脑图大纲。只用 Markdown 缩进列表（- ）表示层级：先写中心主题，再写一级分支，再写二级要点。每条尽量短（十来字内），不要写成长段落或开场白。',
    __bili_digest__:
      '以下正文是 B站视频字幕（行首 [mm:ss] 为时间）。请只输出一个 JSON 对象（不要 markdown 围栏），字段：summary（≤150字概要）、chapters（[{title,time}]，time 为秒数或 mm:ss，需覆盖全片且分段够细）、key_points（3–6条复习要点）、key_quotes（[{text,time}]，text 须为字幕原句）、mindmap（[{level,text,time?}]，level0中心仅1个，共8–16节点）、flashcards（[{q,a,time?}]，4–8张可背诵）。不要编造字幕没有的内容。',
    __yt_digest__:
      '以下正文是 YouTube 视频字幕（行首 [mm:ss] 为时间）。请只输出一个 JSON 对象（不要 markdown 围栏），字段：summary（≤150字概要）、chapters（[{title,time}]，time 为秒数或 mm:ss，需覆盖全片且分段够细）、key_points（3–6条复习要点）、key_quotes（[{text,time}]，text 须为字幕原句）、mindmap（[{level,text,time?}]，level0中心仅1个，共8–16节点）、flashcards（[{q,a,time?}]，4–8张可背诵）。不要编造字幕没有的内容。',
    __openvid_digest__:
      '以下正文是公开课/演讲视频字幕（行首 [mm:ss] 为时间）。请只输出一个 JSON 对象（不要 markdown 围栏），字段：summary、chapters（[{title,time}]）、key_points、key_quotes（[{text,time}]）、mindmap（[{level,text,time?}]）、flashcards（[{q,a,time?}]）。不要编造字幕没有的内容。',
  },
  'zh-TW': {
    __summarize__: '請總結以下文章，給出要點與結構清晰的摘要。',
    __keypoints__: '請用不超過 5 條要點列出以下文章的核心資訊，每條一行。',
    __eli5__: '請用通俗易懂的話解釋以下文章在講什麼，適合完全不懂的人。',
    __translate_zh__: '請把以下文章翻譯成通順繁體中文；若原文已是中文，則潤色為更清晰的表述。',
    __page_interpret__:
      '請對以下網頁做「頁面解讀」，用簡潔繁體中文給出：1) 頁面在講什麼（總括）；2) 三到五點要點；3) 對讀者的價值或可行動建議；4) 不確定處單獨標出。不要編造頁面沒有的事實。',
    __mindmap__:
      '請把以下文章整理成腦圖大綱。只用 Markdown 縮排列表（- ）表示層級：先寫中心主題，再寫一級分支，再寫二級要點。每條盡量短（十來字內），不要寫成長段落或開場白。',
    __bili_digest__:
      '以下正文是 B站影片字幕（行首 [mm:ss] 為時間）。請只輸出一個 JSON 物件（不要 markdown 圍欄），欄位：summary、chapters、key_points、key_quotes、mindmap（[{level,text,time?}]）、flashcards（[{q,a,time?}]）。time 用秒數或 mm:ss。不要編造字幕沒有的內容。',
    __yt_digest__:
      '以下正文是 YouTube 影片字幕（行首 [mm:ss] 為時間）。請只輸出一個 JSON 物件（不要 markdown 圍欄），欄位：summary、chapters、key_points、key_quotes、mindmap、flashcards。time 用秒數或 mm:ss。不要編造字幕沒有的內容。',
    __openvid_digest__:
      '以下正文是公開課／演講字幕（行首 [mm:ss]）。請只輸出 JSON：summary、chapters、key_points、key_quotes、mindmap、flashcards。不要編造。',
  },
  en: {
    __summarize__: 'Summarize the article below with clear structure and key points.',
    __keypoints__: 'List at most 5 key points from the article, one per line.',
    __eli5__: 'Explain the article in plain English for someone new to the topic.',
    __translate_zh__:
      'Translate the article into clear English. If it is already English, polish it for clarity.',
    __page_interpret__:
      'Interpret this page in concise English: 1) what it is about; 2) 3–5 key points; 3) value or next actions for the reader; 4) uncertainties separately. Do not invent facts.',
    __mindmap__:
      'Turn the article into a mind-map outline. Use Markdown indented lists (- ) only: center topic, then branches, then sub-points. Keep each line short; no long paragraphs or preamble.',
    __bili_digest__:
      'The article below is a Bilibili transcript ([mm:ss] prefixes). Output ONLY one JSON object (no markdown fences) with: summary, chapters ([{title,time}]), key_points (3–6), key_quotes ([{text,time}]), mindmap ([{level,text,time?}]), flashcards ([{q,a,time?}]). time as seconds or mm:ss. Do not invent content.',
    __yt_digest__:
      'The article below is a YouTube transcript ([mm:ss] prefixes). Output ONLY one JSON object (no markdown fences) with: summary, chapters ([{title,time}]), key_points (3–6), key_quotes ([{text,time}]), mindmap ([{level,text,time?}]), flashcards ([{q,a,time?}]). time as seconds or mm:ss. Do not invent content.',
    __openvid_digest__:
      'The article below is an open-course / talk transcript ([mm:ss]). Output ONLY one JSON object with: summary, chapters, key_points, key_quotes, mindmap, flashcards. Do not invent content.',
  },
  ja: {
    __summarize__: '次の記事を要約し、要点が分かる構成でまとめてください。',
    __keypoints__: '次の記事の核心を最大5つの箇条書きで、1行ずつ書いてください。',
    __eli5__: '初心者にも分かる平易な日本語で、この記事が何について書いているか説明してください。',
    __translate_zh__:
      '次の記事を分かりやすい日本語に翻訳してください。すでに日本語なら、より明確に整えてください。',
    __page_interpret__:
      'このページを簡潔な日本語で解説してください：1) 何についてのページか 2) 3〜5の要点 3) 読者への価値や次の行動 4) 不確かな点は分けて。事実がないことは書かないでください。',
    __mindmap__:
      '次の記事をマインドマップのアウトラインにしてください。Markdownのインデントリスト（- ）のみ：中心→枝→要点。各行は短く、前置きや長文は不要です。',
    __bili_digest__:
      '以下は Bilibili 字幕です（行頭 [mm:ss]）。markdown フェンスなしの JSON のみ：summary、chapters、key_points、key_quotes、mindmap、flashcards。字幕にない内容は書かないでください。',
    __yt_digest__:
      '以下は YouTube 字幕です（行頭 [mm:ss]）。markdown フェンスなしの JSON のみ：summary、chapters、key_points、key_quotes、mindmap、flashcards。字幕にない内容は書かないでください。',
    __openvid_digest__:
      '以下は公開講座／講演の字幕です（行頭 [mm:ss]）。JSON のみ：summary、chapters、key_points、key_quotes、mindmap、flashcards。',
  },
  ko: {
    __summarize__: '다음 글을 요약하고, 핵심이 드러나는 구조로 정리해 주세요.',
    __keypoints__: '다음 글의 핵심을 최대 5개의 요점으로, 한 줄에 하나씩 적어 주세요.',
    __eli5__: '초보자도 이해할 수 있는 쉬운 한국어로, 이 글이 무엇을 말하는지 설명해 주세요.',
    __translate_zh__:
      '다음 글을 자연스러운 한국어로 번역해 주세요. 이미 한국어라면 더 명확하게 다듬어 주세요.',
    __page_interpret__:
      '이 페이지를 간결한 한국어로 해설해 주세요: 1) 무엇에 관한 페이지인지 2) 3~5개 요점 3) 독자에게 주는 가치나 다음 행동 4) 불확실한 점은 따로. 없는 사실은 만들지 마세요.',
    __mindmap__:
      '다음 글을 마인드맵 개요로 정리해 주세요. Markdown 들여쓰기 목록(- )만 사용: 중심→가지→요점. 각 줄은 짧게, 서론이나 긴 문단은 쓰지 마세요.',
    __bili_digest__:
      '아래는 Bilibili 자막입니다([mm:ss]). 마크다운 펜스 없이 JSON만: summary, chapters, key_points, key_quotes, mindmap, flashcards. 자막에 없는 내용은 만들지 마세요.',
    __yt_digest__:
      '아래는 YouTube 자막입니다([mm:ss]). 마크다운 펜스 없이 JSON만: summary, chapters, key_points, key_quotes, mindmap, flashcards. 자막에 없는 내용은 만들지 마세요.',
    __openvid_digest__:
      '아래는 공개 강의/강연 자막입니다([mm:ss]). JSON만: summary, chapters, key_points, key_quotes, mindmap, flashcards.',
  },
  es: {
    __summarize__: 'Resume el artículo con estructura clara y puntos clave.',
    __keypoints__: 'Lista como máximo 5 puntos clave del artículo, uno por línea.',
    __eli5__: 'Explica el artículo en español sencillo para alguien nuevo en el tema.',
    __translate_zh__:
      'Traduce el artículo a español claro. Si ya está en español, mejóralo.',
    __page_interpret__:
      'Interpreta esta página en español conciso: 1) de qué trata; 2) 3–5 puntos clave; 3) valor o siguientes pasos para el lector; 4) incertidumbres aparte. No inventes hechos.',
    __mindmap__:
      'Convierte el artículo en un mapa mental. Solo listas Markdown con sangría (- ): tema central, ramas y subpuntos. Frases cortas; sin preámbulos ni párrafos largos.',
    __bili_digest__:
      'El texto es una transcripción de Bilibili ([mm:ss]). Devuelve SOLO un JSON (sin fences) con: summary, chapters, key_points, key_quotes, mindmap, flashcards. No inventes contenido.',
    __yt_digest__:
      'El texto es una transcripción de YouTube ([mm:ss]). Devuelve SOLO un JSON (sin fences) con: summary, chapters, key_points, key_quotes, mindmap, flashcards. No inventes contenido.',
    __openvid_digest__:
      'El texto es una transcripción de curso abierto / charla ([mm:ss]). Devuelve SOLO un JSON con: summary, chapters, key_points, key_quotes, mindmap, flashcards.',
  },
  ru: {
    __summarize__: 'Кратко изложите статью с ясной структурой и ключевыми пунктами.',
    __keypoints__: 'Перечислите не более 5 ключевых пунктов статьи, по одному в строке.',
    __eli5__: 'Объясните статью простым русским языком для новичка в теме.',
    __translate_zh__:
      'Переведите статью на понятный русский. Если она уже на русском — сделайте яснее.',
    __page_interpret__:
      'Разберите страницу кратко по-русски: 1) о чём она; 2) 3–5 пунктов; 3) ценность или следующие шаги; 4) неясности отдельно. Не выдумывайте факты.',
    __mindmap__:
      'Сделайте ментальную карту статьи. Только Markdown-списки с отступами (- ): центр → ветви → пункты. Короткие строки, без длинных абзацев и предисловий.',
    __bili_digest__:
      'Ниже субтитры Bilibili ([mm:ss]). Верните ТОЛЬКО JSON: summary, chapters, key_points, key_quotes, mindmap, flashcards. Не выдумывайте.',
    __yt_digest__:
      'Ниже субтитры YouTube ([mm:ss]). Верните ТОЛЬКО JSON: summary, chapters, key_points, key_quotes, mindmap, flashcards. Не выдумывайте.',
    __openvid_digest__:
      'Ниже субтитры открытого курса / лекции ([mm:ss]). Верните ТОЛЬКО JSON: summary, chapters, key_points, key_quotes, mindmap, flashcards.',
  },
};

/** Human-readable builtin instruction (no article body). Empty if not a magic token. */
export function builtinInstruction(question, lang) {
  const q = String(question || '').trim() || '__summarize__';
  if (!isMagicQuestion(q) && q !== '__summarize__') {
    // allow bare summarize alias
    if (q) return '';
  }
  const key = !q || q === '__summarize__' ? '__summarize__' : q;
  if (!isMagicQuestion(key)) return '';
  const L = promptLang(lang);
  const pack = BUILTIN_INSTR[L] || BUILTIN_INSTR.en;
  return pack[key] || BUILTIN_INSTR.en[key] || '';
}

export function allBuiltinInstructionTexts(question) {
  const key = String(question || '').trim();
  if (!isMagicQuestion(key)) return [];
  return ['zh', 'zh-TW', 'en', 'ja', 'ko', 'es', 'ru']
    .map((L) => (BUILTIN_INSTR[L] && BUILTIN_INSTR[L][key]) || '')
    .filter(Boolean);
}

export function buildPrompt({ title, text, question, lang, freeAsk }) {
  const L = promptLang(lang);
  const q0 = String(question || '').trim();
  if (freeAsk) {
    return q0;
  }
  const body = truncateBody(text);
  const untitled =
    L === 'en' || L === 'es' || L === 'ru'
      ? L === 'ru'
        ? '(без названия)'
        : '(untitled)'
      : L === 'ja'
        ? '（無題）'
        : L === 'ko'
          ? '(제목 없음)'
          : L === 'zh-TW'
            ? '（無標題）'
            : '（无标题）';
  let head;
  if (L === 'en') {
    head = `Title: ${String(title || '').trim() || untitled}\n\nArticle:\n${body}`;
  } else if (L === 'es') {
    head = `Título: ${String(title || '').trim() || untitled}\n\nArtículo:\n${body}`;
  } else if (L === 'ru') {
    head = `Заголовок: ${String(title || '').trim() || untitled}\n\nСтатья:\n${body}`;
  } else if (L === 'ja') {
    head = `タイトル：${String(title || '').trim() || untitled}\n\n本文：\n${body}`;
  } else if (L === 'ko') {
    head = `제목: ${String(title || '').trim() || untitled}\n\n본문:\n${body}`;
  } else if (L === 'zh-TW') {
    head = `標題：${String(title || '').trim() || untitled}\n\n正文：\n${body}`;
  } else {
    head = `标题：${String(title || '').trim() || untitled}\n\n正文：\n${body}`;
  }
  const q = String(question || '').trim();
  const instr = builtinInstruction(q || '__summarize__', lang);
  if (instr && (!q || isMagicQuestion(q) || q === '__summarize__')) {
    return `${instr}\n\n${head}`;
  }
  if (L === 'en') {
    return `Answer based on the article. If the article lacks evidence, say so.\n\n${head}\n\nQuestion: ${q}`;
  }
  if (L === 'es') {
    return `Responde basándote en el artículo. Si no hay evidencia, dilo.\n\n${head}\n\nPregunta: ${q}`;
  }
  if (L === 'ru') {
    return `Ответьте по статье. Если в тексте нет оснований — так и скажите.\n\n${head}\n\nВопрос: ${q}`;
  }
  if (L === 'ja') {
    return `次の記事に基づいて質問に答えてください。根拠がなければその旨を書いてください。\n\n${head}\n\n質問：${q}`;
  }
  if (L === 'ko') {
    return `다음 글을 근거로 질문에 답하세요. 근거가 없으면 그렇다고 적으세요.\n\n${head}\n\n질문: ${q}`;
  }
  if (L === 'zh-TW') {
    return `請基於以下文章回答問題。若文中無依據請說明。\n\n${head}\n\n問題：${q}`;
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

/**
 * Whether a Kimi stream/API error string looks like auth / session expiry.
 * @param {unknown} msg
 */
export function isKimiAuthFailureMessage(msg) {
  const s = String(msg || '');
  return /401|403|unauth|unauthorized|not[_\s-]?login|not[_\s-]?logged|login[_\s-]?required|token|session|expired|凭证|登录|未登录|鉴权|过期/i.test(
    s,
  );
}

/**
 * Best-effort human message from a Kimi SSE error object.
 * @param {object} j
 */
export function kimiSseErrorMessage(j) {
  if (!j || typeof j !== 'object') return 'kimi_stream_error';
  const errObj = j.error && typeof j.error === 'object' ? j.error : null;
  const candidates = [
    typeof j.error === 'string' ? j.error : '',
    errObj && errObj.message,
    errObj && errObj.msg,
    errObj && errObj.detail,
    errObj && errObj.code,
    j.message,
    j.msg,
    j.detail,
    j.code,
    j.reason,
  ]
    .map((x) => String(x || '').trim())
    .filter(Boolean);
  if (candidates.length) return candidates[0];
  try {
    const raw = JSON.stringify(j);
    if (raw && raw !== '{}' && raw !== '{"event":"error"}') {
      return raw.length > 160 ? `${raw.slice(0, 160)}…` : raw;
    }
  } catch {
    /* ignore */
  }
  return 'kimi_stream_error';
}

/**
 * Pull text / error / done from one Kimi SSE JSON object.
 * Primary path: event===cmpl + text. Also surface event===error.
 * @param {object} j
 * @returns {{ text: string, error: string, done: boolean, authLikely: boolean }}
 */
export function parseKimiSseJson(j) {
  if (!j || typeof j !== 'object') {
    return { text: '', error: '', done: false, authLikely: false };
  }
  const ev = String(j.event || '');
  if (ev === 'all_done' || ev === 'done') {
    return { text: '', error: '', done: true, authLikely: false };
  }
  if (ev === 'error' || j.error != null) {
    const error = kimiSseErrorMessage(j);
    return {
      text: '',
      error,
      done: true,
      authLikely: isKimiAuthFailureMessage(error) || isKimiAuthFailureMessage(JSON.stringify(j)),
    };
  }
  if (ev === 'cmpl' && typeof j.text === 'string') {
    return { text: j.text, error: '', done: false, authLikely: false };
  }
  // Rare variants: plain text field without cmpl
  if (!ev && typeof j.text === 'string' && j.text) {
    return { text: j.text, error: '', done: false, authLikely: false };
  }
  return { text: '', error: '', done: false, authLikely: false };
}

/** Parse Kimi SSE JSON lines; event===cmpl carries incremental text. */
export function accumulateSseText(raw) {
  let out = '';
  let lastError = '';
  const chunks = String(raw || '').split(/\n+/);
  for (const line of chunks) {
    const s = line.trim();
    if (!s.startsWith('data:')) continue;
    const payload = s.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const piece = parseKimiSseJson(JSON.parse(payload));
      if (piece.text) out += piece.text;
      if (piece.error) lastError = piece.error;
    } catch {
      /* ignore non-JSON keep-alives */
    }
  }
  if (!out && lastError) {
    const err = new Error(lastError);
    err.code = isKimiAuthFailureMessage(lastError) ? 'not_logged_in' : 'kimi_stream_error';
    if (err.code === 'not_logged_in') err.status = 401;
    throw err;
  }
  return out;
}

/** @returns {{ text: string, done: boolean, error: string, rest: string }} */
export function consumeSseBuffer(buf) {
  let rest = String(buf || '');
  let text = '';
  let done = false;
  let error = '';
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
      const piece = parseKimiSseJson(JSON.parse(payload));
      if (piece.text) text += piece.text;
      if (piece.error) {
        error = piece.error;
        done = true;
      }
      if (piece.done) done = true;
    } catch {
      /* keep-alive */
    }
  }
  return { text, rest, done, error };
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

export async function listChats(accessToken, { offset = 0, size = 50 } = {}, fetchImpl = fetch) {
  const res = await fetchImpl(`${KIMI_ORIGIN}/api/chat/list`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Referer: `${KIMI_ORIGIN}/`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ offset, size }),
  });
  if (!res.ok) {
    const err = new Error(`chat_list_${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  return Array.isArray(data?.items) ? data.items : Array.isArray(data?.chats) ? data.chats : [];
}

export async function deleteChat(accessToken, chatId, fetchImpl = fetch) {
  const id = String(chatId || '').trim();
  if (!id) return false;
  const res = await fetchImpl(`${KIMI_ORIGIN}/api/chat/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Referer: `${KIMI_ORIGIN}/`,
    },
  });
  if (!res.ok && res.status !== 404) {
    const err = new Error(`chat_delete_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return true;
}

/** Remove Lookon-minted sidebar clutter (exact title match). Restarts list after each page of deletes. */
export async function purgeChatsNamed(accessToken, names, fetchImpl = fetch) {
  const want = new Set((names || []).map((n) => String(n || '').trim()).filter(Boolean));
  if (!want.size) return { deleted: 0 };
  let deleted = 0;
  for (let guard = 0; guard < 40; guard++) {
    const items = await listChats(accessToken, { offset: 0, size: 50 }, fetchImpl);
    const targets = items.filter((c) => want.has(String(c?.name || c?.title || '').trim()));
    if (!targets.length) break;
    for (const c of targets) {
      const id = String(c?.id || '').trim();
      if (!id) continue;
      try {
        await deleteChat(accessToken, id, fetchImpl);
        deleted += 1;
      } catch {
        /* keep going — one 404 shouldn't stop the scrub */
      }
    }
  }
  return { deleted };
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
      if (!text) {
        throw Object.assign(new Error('chat_stream_empty'), { code: 'chat_stream_empty' });
      }
      return text;
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let out = '';
    let streamError = '';
    let authLikely = false;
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
      if (step.error) {
        streamError = step.error;
        if (isKimiAuthFailureMessage(step.error)) authLikely = true;
      }
      if (step.done) break;
    }
    if (buf.trim()) {
      const step = consumeSseBuffer(buf + '\n');
      if (step.text) {
        out += step.text;
        onDelta(out);
      }
      if (step.error) {
        streamError = step.error;
        if (isKimiAuthFailureMessage(step.error)) authLikely = true;
      }
    }
    if (!out) {
      if (streamError) {
        const err = new Error(streamError);
        err.code = authLikely || isKimiAuthFailureMessage(streamError)
          ? 'not_logged_in'
          : 'kimi_stream_error';
        if (err.code === 'not_logged_in') err.status = 401;
        throw err;
      }
      throw Object.assign(new Error('chat_stream_empty'), { code: 'chat_stream_empty' });
    }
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
  lang,
  freeAsk = false,
  onDelta,
  timeoutMs,
  fetchImpl = fetch,
}) {
  // accessToken/chatId 可由 warm 预热传入，省掉解读时串行的 refresh+create
  const tokens = accessToken
    ? { accessToken, refreshToken: refreshToken || '' }
    : await refreshAccessToken(refreshToken, fetchImpl);
  const id =
    chatId ||
    (await createChat(
      tokens.accessToken,
      title || (lang === 'en' ? 'Lookon' : '过目阅读'),
      fetchImpl
    ));
  let prompt = '';
  if (content) {
    prompt = truncateBody(String(content));
  } else if (Array.isArray(messages) && messages.length) {
    prompt = promptFromMessages(messages);
  } else {
    prompt = buildPrompt({ title, text, question, lang, freeAsk });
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
