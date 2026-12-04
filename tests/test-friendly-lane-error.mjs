/** ponytail: 429 等通道错误必须带 code + 人话括号，避免裸 openai_chat_xxx */
function friendlyLaneError(msg, lane = '当前通道') {
  const m = String(msg || '').trim();
  const codeMatch = m.match(/openai_chat_\d{3}|openai_chat_[a-z_]+|chat_stream_timeout/i);
  const code = codeMatch ? codeMatch[0] : '';
  let tip = '';
  if (/openai_chat_429|\b429\b/i.test(m)) {
    tip = '排队忙，建议稍后再试或切换其他大模型';
  } else if (/openai_chat_402|\b402\b/i.test(m)) {
    tip = `${lane}暂时额度不足，请切换其他大模型再试`;
  } else if (/openai_chat_401|openai_chat_403|\b401\b|\b403\b/i.test(m)) {
    tip = `${lane}暂时不可用，过目会自动改用备用通道；也可手动切换再试`;
  } else if (/openai_chat_empty/i.test(m)) {
    tip = `${lane}没有返回内容，请稍后再试或换一个模型`;
  } else if (/openai_chat_timeout|chat_stream_timeout/i.test(m)) {
    tip = `${lane}响应超时，请稍后再试或换一个模型`;
  } else if (/openai_chat_5\d\d/i.test(m)) {
    tip = `${lane}服务繁忙，请稍后再试或切换其他大模型`;
  } else if (/^openai_chat_/i.test(m)) {
    tip = `${lane}出错了，请稍后再试或切换其他大模型`;
  } else {
    return '';
  }
  return code ? `失败：${code}（${tip}）` : `失败：${tip}`;
}

const samples = [
  ['openai_chat_429', '失败：openai_chat_429（排队忙，建议稍后再试或切换其他大模型）'],
  ['openai_chat_402', '失败：openai_chat_402（当前通道暂时额度不足，请切换其他大模型再试）'],
  ['not_logged_in', ''],
];

for (const [msg, want] of samples) {
  const got = friendlyLaneError(msg);
  if (got !== want) {
    console.error('fail', { msg, want, got });
    process.exit(1);
  }
}
console.log('ok friendly-lane-error');
