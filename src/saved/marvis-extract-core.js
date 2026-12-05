/**
 * Pure Marvis Q/A extraction helpers (no WASM).
 */

/**
 * Build Q/A pairs for one conversation from message rows.
 * @param {object} conv
 * @param {object[]} rows
 * @param {{ pickAnswer: Function, questionText: Function }} helpers
 */
export function pairsFromConversationRows(conv, rows, helpers) {
  const pickAnswer = helpers.pickAnswer;
  const questionText = helpers.questionText;
  /** @type {Map<string, { user: object|null, assistant: object[] }>} */
  const groups = new Map();
  for (const row of rows || []) {
    const key = String(row.response_id ?? '');
    let g = groups.get(key);
    if (!g) {
      g = { user: null, assistant: [] };
      groups.set(key, g);
    }
    if (row.role === 'user' && !g.user) g.user = row;
    else if (row.role === 'assistant') g.assistant.push(row);
  }
  const pairs = [];
  const convId = String(conv?.conversation_id || rows?.[0]?.conversation_id || '');
  for (const [respId, g] of groups) {
    if (!g.user) continue;
    const { answer, source, row: assistant } = pickAnswer(g.assistant);
    pairs.push({
      conversation_id: convId,
      conversation_title: conv?.title || '(无标题)',
      conversation_created_at: conv?.created_at,
      response_id: respId,
      question: questionText(g.user),
      answer,
      answer_source: source,
      question_time: g.user.created_at,
      answer_time: assistant?.created_at || null,
      assistant_message_id: assistant?.message_id || null,
    });
  }
  pairs.sort((a, b) => {
    const qa = String(a.question_time || '');
    const qb = String(b.question_time || '');
    if (qa !== qb) return qa < qb ? -1 : 1;
    return String(a.response_id).localeCompare(String(b.response_id));
  });
  return pairs;
}

/** Escape a string for use as a single-quoted SQL literal. */
export function sqlQuote(v) {
  return `'${String(v ?? '').replace(/'/g, "''")}'`;
}
