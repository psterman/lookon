/**
 * Extension lanes for 小白：扫码 / 登录 / 一键，不填 API Key。
 * shortLabel 优先中文，供侧栏列表与选择器展示。
 */

export const PROVIDERS = [
  {
    id: 'kilo',
    label: 'Kilo 公共通道',
    shortLabel: 'Kilo 公共',
    group: 'instant',
    connectKind: 'one_tap',
    connectLabel: '一键启用',
    hint: '第三方公共通道，免填 Key（非 Kimi 会员）',
    baseUrl: 'https://ai-gateway.kilo.ai/api/v1',
    apiKey: 'anonymous',
    models: [{ id: 'kilo-auto/free', label: 'Kilo 自动（免费）' }],
    defaultModel: 'kilo-auto/free',
  },
  {
    id: 'pollinations',
    label: 'Pollinations 公共通道',
    shortLabel: '波利公共',
    group: 'instant',
    connectKind: 'one_tap',
    connectLabel: '一键启用',
    hint: '第三方公共通道，免填 Key（非 Kimi 会员）',
    baseUrl: 'https://text.pollinations.ai/openai',
    apiKey: 'none',
    // openai 路由常回 402（需额度），不再挂出；保留 gpt-oss 免费可用
    models: [{ id: 'gpt-oss-20b', label: 'GPT-OSS 20B' }],
    defaultModel: 'gpt-oss-20b',
  },
  {
    id: 'chrome_ai',
    label: 'Gemini 本机（谷歌）',
    shortLabel: '谷歌本机',
    group: 'instant',
    connectKind: 'chrome_ai',
    connectLabel: '检测并启用',
    hint: 'Chrome 内置 Gemini Nano，本机推理不上传；需较新桌面版 Chrome',
    models: [
      { id: 'nano-auto', label: 'Gemini 本机自动' },
      { id: 'nano-summarize', label: 'Gemini 本机摘要' },
    ],
    defaultModel: 'nano-auto',
  },
  {
    id: 'raccoon',
    label: '商汤（微信扫码）',
    shortLabel: '商汤',
    group: 'login',
    connectKind: 'wechat_qr',
    connectLabel: '微信扫码开通',
    hint: '点选后在过目内出示二维码，微信扫一扫即可绑定',
    baseUrl: 'https://xiaohuanxiong.com/api/web/llm/v2',
    models: [
      { id: 'sn-sensenova-6-8-flash-lite', label: '日日新 Flash Lite' },
      { id: 'sn-sensenova-6-8-flash', label: '日日新 Flash' },
    ],
    defaultModel: 'sn-sensenova-6-8-flash-lite',
  },
  {
    id: 'workbuddy',
    label: 'WorkBuddy（腾讯 CodeBuddy 登录）',
    shortLabel: 'WorkBuddy',
    group: 'login',
    connectKind: 'browser_oauth',
    connectLabel: '打开登录页',
    hint: '浏览器完成 CodeBuddy 登录后，侧栏会自动开通并同步模型',
    baseUrl: 'https://copilot.tencent.com/v2',
    // 开通前不展示假模型；登录后以 /v3/config 为准
    models: [],
    defaultModel: 'deepseek-v4-flash',
  },
  {
    id: 'opencode_zen',
    label: 'OpenCode Zen（设备登录）',
    shortLabel: 'OpenCode',
    group: 'login',
    connectKind: 'device_oauth',
    connectLabel: '设备登录',
    hint: '打开授权页 / 扫码 → Authorize → 自动开通',
    baseUrl: 'https://opencode.ai/zen/v1',
    models: [
      { id: 'big-pickle', label: 'Big Pickle' },
      { id: 'grok-code', label: 'Grok Code' },
    ],
    defaultModel: 'big-pickle',
  },
  {
    id: 'kimi_web',
    label: 'Kimi 网页会员',
    shortLabel: 'Kimi 会员',
    group: 'login',
    connectKind: 'kimi_login',
    connectLabel: '打开 Kimi 并同步',
    hint: '打开 kimi.com 登录后点同步',
    models: [{ id: 'kimi-web', label: 'Kimi 网页对话' }],
    defaultModel: 'kimi-web',
  },
];

export function shortProviderLabel(p) {
  if (!p) return '通道';
  if (p.shortLabel) return p.shortLabel;
  return String(p.label || '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim() || '通道';
}

export function providerById(id) {
  return PROVIDERS.find((p) => p.id === id) || null;
}

export function listProviders() {
  return PROVIDERS.map((p) => ({
    id: p.id,
    label: p.label,
    shortLabel: p.shortLabel || shortProviderLabel(p),
    group: p.group || 'login',
    connectKind: p.connectKind,
    connectLabel: p.connectLabel,
    hint: p.hint,
    models: p.models.slice(),
    defaultModel: p.defaultModel,
    baseUrl: p.baseUrl || '',
  }));
}
