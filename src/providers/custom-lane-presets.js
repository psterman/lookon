/**
 * Built-in OpenAI Chat Completions–compatible API presets.
 * Only gateways that work with openaiChatOnce (baseUrl + /chat/completions + Bearer).
 * Native Anthropic Messages / Bedrock / Vertex omitted.
 * Azure OpenAI needs a per-resource URL (advanced); Bedrock needs SigV4 — not key-only.
 * Anthropic via its OpenAI-compat layer (api.anthropic.com/v1) is included.
 *
 * UI groups depend on UI language (CN: cn→intl→fast; others: intl→fast→cn).
 * `icon` is a filename under icons/providers/; omit / empty → letter placeholder in UI.
 */

/**
 * @typedef {{ id: string, label: string, labelIntl?: string }} CustomLanePresetModel
 * @typedef {'intl' | 'cn' | 'fast'} CustomLaneGroupId
 * @typedef {{
 *   id: string,
 *   label: string,
 *   labelIntl?: string,
 *   baseUrl: string,
 *   models: CustomLanePresetModel[],
 *   defaultModel?: string,
 *   region?: 'cn' | 'global' | 'both',
 *   group: CustomLaneGroupId,
 *   icon?: string,
 *   openAdvanced?: boolean,
 * }} CustomLanePreset
 * @typedef {{ id: CustomLaneGroupId, label: string }} CustomLaneGroup
 */

/** Fallback group list (Simplified Chinese catalog order). */
export const CUSTOM_LANE_GROUPS = [
  { id: 'cn', label: '国内主流' },
  { id: 'intl', label: '国际主流' },
  { id: 'fast', label: '高速推理 / 开源托管' },
];

/**
 * Group order + default labels by UI language.
 * zh / zh-TW: China-first. en / ja / ko / es / ru: international-first.
 * @param {unknown} lang
 * @returns {CustomLaneGroup[]}
 */
export function customLaneGroupsForLang(lang) {
  const id = String(lang || '').trim();
  const cnFirst = id === 'zh' || id === 'zh-TW';
  if (cnFirst) {
    return [
      { id: 'cn', label: '国内主流' },
      { id: 'intl', label: '国际主流' },
      { id: 'fast', label: '高速推理 / 开源托管' },
    ];
  }
  // International locales: global + speed first; Chinese APIs as a secondary block.
  return [
    { id: 'intl', label: 'Global' },
    { id: 'fast', label: 'Fast / open models' },
    { id: 'cn', label: 'China / Asia APIs' },
  ];
}

/**
 * Default preset when opening the add form.
 * @param {unknown} lang
 */
export function customLaneDefaultPresetId(lang) {
  const id = String(lang || '').trim();
  if (id === 'zh' || id === 'zh-TW') return 'deepseek';
  return 'openai';
}

/** @param {unknown} lang */
function isZhUiLang(lang) {
  const id = String(lang || '').trim();
  return id === 'zh' || id === 'zh-TW';
}

/**
 * Preset display name for the current UI language.
 * `label` stays Chinese for zh / zh-TW; other locales use `labelIntl` when set.
 * @param {{ label?: string, labelIntl?: string } | null | undefined} preset
 * @param {unknown} lang
 */
export function customLanePresetLabel(preset, lang) {
  if (!preset) return '';
  const zh = isZhUiLang(lang);
  const intl = String(preset.labelIntl || '').trim();
  if (!zh && intl) return intl;
  return String(preset.label || '').trim();
}

/**
 * Model row label for the current UI language.
 * @param {{ label?: string, labelIntl?: string } | null | undefined} model
 * @param {unknown} lang
 */
export function customLaneModelLabel(model, lang) {
  if (!model) return '';
  const zh = isZhUiLang(lang);
  const intl = String(model.labelIntl || '').trim();
  if (!zh && intl) return intl;
  return String(model.label || '').trim();
}

/** @type {CustomLanePreset[]} */
export const CUSTOM_LANE_PRESETS = [
  // —— 国际主流 ——
  {
    id: 'openai',
    label: 'OpenAI',
    group: 'intl',
    region: 'global',
    icon: 'ChatGPT.png',
    baseUrl: 'https://api.openai.com/v1',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
    ],
    defaultModel: 'gpt-4o-mini',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude (OpenAI 兼容)',
    labelIntl: 'Anthropic Claude (OpenAI-compatible)',
    group: 'intl',
    region: 'global',
    icon: 'Claude.png',
    baseUrl: 'https://api.anthropic.com/v1',
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-opus-4-5', label: 'Claude Opus 4.5' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
    ],
    defaultModel: 'claude-sonnet-4-5',
  },
  {
    id: 'google',
    label: 'Google Gemini (OpenAI 兼容)',
    labelIntl: 'Google Gemini (OpenAI-compatible)',
    group: 'intl',
    region: 'global',
    icon: 'Gemini.png',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    ],
    defaultModel: 'gemini-2.5-flash',
  },
  {
    id: 'xai',
    label: 'xAI Grok',
    group: 'intl',
    region: 'global',
    icon: 'Grok.png',
    baseUrl: 'https://api.x.ai/v1',
    models: [
      { id: 'grok-4', label: 'Grok 4' },
      { id: 'grok-3', label: 'Grok 3' },
      { id: 'grok-3-mini', label: 'Grok 3 Mini' },
      { id: 'grok-2-1212', label: 'Grok 2' },
    ],
    defaultModel: 'grok-3-mini',
  },
  {
    id: 'mistral',
    label: 'Mistral',
    group: 'intl',
    region: 'global',
    icon: 'Mistral.png',
    baseUrl: 'https://api.mistral.ai/v1',
    models: [
      { id: 'mistral-small-latest', label: 'Mistral Small' },
      { id: 'mistral-medium-latest', label: 'Mistral Medium' },
      { id: 'mistral-large-latest', label: 'Mistral Large' },
    ],
    defaultModel: 'mistral-small-latest',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    group: 'intl',
    region: 'global',
    icon: 'OpenRouter.png',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: [
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o mini' },
      { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4' },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
      { id: 'deepseek/deepseek-chat', label: 'DeepSeek Chat' },
      { id: 'moonshotai/kimi-k2', label: 'Kimi K2' },
      { id: 'x-ai/grok-3-mini', label: 'Grok 3 Mini' },
    ],
    defaultModel: 'openai/gpt-4o-mini',
  },
  {
    id: 'azure-openai',
    label: 'Azure OpenAI',
    group: 'intl',
    region: 'global',
    icon: 'Microsoft Copilot.png',
    // Replace YOUR_RESOURCE with your Azure resource name; open advanced on pick.
    baseUrl: 'https://YOUR_RESOURCE.openai.azure.com/openai/v1',
    openAdvanced: true,
    models: [
      {
        id: 'gpt-4o-mini',
        label: '部署名（示例 gpt-4o-mini）',
        labelIntl: 'Deployment name (e.g. gpt-4o-mini)',
      },
      {
        id: 'gpt-4o',
        label: '部署名（示例 gpt-4o）',
        labelIntl: 'Deployment name (e.g. gpt-4o)',
      },
      {
        id: 'gpt-4.1',
        label: '部署名（示例 gpt-4.1）',
        labelIntl: 'Deployment name (e.g. gpt-4.1)',
      },
    ],
    defaultModel: 'gpt-4o-mini',
  },

  // —— 国内主流 ——
  {
    id: 'deepseek',
    label: 'DeepSeek',
    group: 'cn',
    region: 'both',
    icon: 'DeepSeek.png',
    baseUrl: 'https://api.deepseek.com/v1',
    models: [
      { id: 'deepseek-flash', label: 'DeepSeek Flash (V4.1)' },
      { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
    ],
    defaultModel: 'deepseek-flash',
  },
  {
    id: 'dashscope',
    label: '通义千问 DashScope',
    labelIntl: 'Qwen / DashScope',
    group: 'cn',
    region: 'cn',
    icon: 'Qwen.png',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: [
      { id: 'qwen-plus', label: 'Qwen Plus' },
      { id: 'qwen-turbo', label: 'Qwen Turbo' },
      { id: 'qwen-max', label: 'Qwen Max' },
      { id: 'qwen3-max', label: 'Qwen3 Max' },
      { id: 'qwen-plus-latest', label: 'Qwen Plus Latest' },
    ],
    defaultModel: 'qwen-plus',
  },
  {
    id: 'zhipu',
    label: '智谱 GLM（中国区）',
    labelIntl: 'Zhipu GLM (China)',
    group: 'cn',
    region: 'cn',
    icon: 'Zhipu.png',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: [
      { id: 'glm-5.4', label: 'GLM-5.4' },
      { id: 'glm-5.2', label: 'GLM-5.2' },
      { id: 'glm-4.7', label: 'GLM-4.7' },
      { id: 'glm-4.6', label: 'GLM-4.6' },
      { id: 'glm-4.5-flash', label: 'GLM-4.5 Flash' },
      {
        id: 'glm-5.3-flash',
        label: 'GLM-5.3 Flash（Coding）',
        labelIntl: 'GLM-5.3 Flash (Coding)',
      },
    ],
    defaultModel: 'glm-4.6',
  },
  {
    id: 'zai',
    label: 'Z.AI GLM（国际区）',
    labelIntl: 'Z.AI GLM (International)',
    group: 'cn',
    region: 'global',
    icon: 'Zhipu.png',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    models: [
      { id: 'glm-5.4', label: 'GLM-5.4' },
      { id: 'glm-5.2', label: 'GLM-5.2' },
      { id: 'glm-4.7', label: 'GLM-4.7' },
      { id: 'glm-4.6', label: 'GLM-4.6' },
      {
        id: 'glm-5.3-flash',
        label: 'GLM-5.3 Flash（Coding）',
        labelIntl: 'GLM-5.3 Flash (Coding)',
      },
    ],
    defaultModel: 'glm-5.2',
  },
  {
    id: 'moonshotai',
    label: 'Kimi / Moonshot',
    group: 'cn',
    region: 'cn',
    icon: 'kimi.png',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: [
      { id: 'kimi-k2.5', label: 'Kimi K2.5' },
      { id: 'kimi-k2-turbo-preview', label: 'Kimi K2 Turbo' },
      { id: 'moonshot-v1-auto', label: 'Moonshot Auto' },
      { id: 'moonshot-v1-128k', label: 'Moonshot 128K' },
    ],
    defaultModel: 'kimi-k2-turbo-preview',
  },
  {
    id: 'minimax-cn',
    label: 'MiniMax（中国区）',
    labelIntl: 'MiniMax (China)',
    group: 'cn',
    region: 'cn',
    icon: 'MiniMax.png',
    baseUrl: 'https://api.minimaxi.com/v1',
    models: [
      { id: 'MiniMax-M4', label: 'MiniMax M4' },
      { id: 'MiniMax-M2.5', label: 'MiniMax M2.5' },
      { id: 'MiniMax-M3.1-Flash', label: 'MiniMax M3.1 Flash' },
      { id: 'MiniMax-M3', label: 'MiniMax M3' },
    ],
    defaultModel: 'MiniMax-M4',
  },
  {
    id: 'minimax-io',
    label: 'MiniMax（国际区 io）',
    labelIntl: 'MiniMax (International · io)',
    group: 'cn',
    region: 'global',
    icon: 'MiniMax.png',
    baseUrl: 'https://api.minimax.io/v1',
    models: [
      { id: 'MiniMax-M4', label: 'MiniMax M4' },
      { id: 'MiniMax-M2.5', label: 'MiniMax M2.5' },
      { id: 'MiniMax-M3.1-Flash', label: 'MiniMax M3.1 Flash' },
      { id: 'MiniMax-M3', label: 'MiniMax M3' },
    ],
    defaultModel: 'MiniMax-M4',
  },
  {
    id: 'volcengine-ark',
    label: '火山方舟 / 豆包',
    labelIntl: 'Volcengine Ark / Doubao',
    group: 'cn',
    region: 'cn',
    icon: '\u8c46\u5305.png',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    models: [
      {
        id: 'doubao-seed-1-6-251015',
        label: '豆包 Seed 1.6（示例名）',
        labelIntl: 'Doubao Seed 1.6 (example id)',
      },
      {
        id: 'doubao-seed-1-6-flash-250828',
        label: '豆包 Seed Flash（示例名）',
        labelIntl: 'Doubao Seed Flash (example id)',
      },
      {
        id: 'doubao-1-5-pro-32k-250115',
        label: '豆包 1.5 Pro（示例名）',
        labelIntl: 'Doubao 1.5 Pro (example id)',
      },
      {
        id: 'doubao-seed-code-preview-251028',
        label: '豆包 Seed Code（示例名）',
        labelIntl: 'Doubao Seed Code (example id)',
      },
    ],
    defaultModel: 'doubao-seed-1-6-251015',
  },
  {
    id: 'tencent-hunyuan',
    label: '腾讯混元',
    labelIntl: 'Tencent Hunyuan',
    group: 'cn',
    region: 'cn',
    icon: 'Hunyuan.png',
    baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
    models: [
      { id: 'hunyuan-turbos-latest', label: '混元 TurboS', labelIntl: 'Hunyuan TurboS' },
      { id: 'hunyuan-t1-latest', label: '混元 T1', labelIntl: 'Hunyuan T1' },
      { id: 'hunyuan-large', label: '混元 Large', labelIntl: 'Hunyuan Large' },
      { id: 'hunyuan-lite', label: '混元 Lite', labelIntl: 'Hunyuan Lite' },
    ],
    defaultModel: 'hunyuan-turbos-latest',
  },
  {
    id: 'baidu-qianfan',
    label: '百度千帆 / 文心',
    labelIntl: 'Baidu Qianfan / ERNIE',
    group: 'cn',
    region: 'cn',
    icon: '\u6587\u5fc3\u4e00\u8a00.png',
    baseUrl: 'https://qianfan.baidubce.com/v2',
    models: [
      { id: 'ernie-5.0-thinking-latest', label: 'ERNIE 5.0 Thinking' },
      { id: 'ernie-4.5-turbo-128k', label: 'ERNIE 4.5 Turbo 128K' },
      { id: 'ernie-x1-turbo-32k', label: 'ERNIE X1 Turbo' },
      {
        id: 'deepseek-v3',
        label: 'DeepSeek V3（千帆）',
        labelIntl: 'DeepSeek V3 (Qianfan)',
      },
    ],
    defaultModel: 'ernie-4.5-turbo-128k',
  },

  // —— 高速推理 / 开源托管 ——
  {
    id: 'groq',
    label: 'Groq',
    group: 'fast',
    region: 'global',
    icon: 'Groq.png',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' },
      { id: 'qwen/qwen3-32b', label: 'Qwen3 32B' },
    ],
    defaultModel: 'llama-3.3-70b-versatile',
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    group: 'fast',
    region: 'global',
    icon: 'Cerebras.png',
    baseUrl: 'https://api.cerebras.ai/v1',
    models: [
      { id: 'llama-3.3-70b', label: 'Llama 3.3 70B' },
      { id: 'qwen-3-32b', label: 'Qwen 3 32B' },
    ],
    defaultModel: 'llama-3.3-70b',
  },
  {
    id: 'together',
    label: 'Together AI',
    group: 'fast',
    region: 'global',
    icon: 'Together.png',
    baseUrl: 'https://api.together.xyz/v1',
    models: [
      { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', label: 'Llama 3.3 70B' },
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek V3' },
      { id: 'Qwen/Qwen3-235B-A22B-fp8-tput', label: 'Qwen3 235B' },
    ],
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
  },
  {
    id: 'fireworks',
    label: 'Fireworks',
    group: 'fast',
    region: 'global',
    icon: 'Fireworks.png',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    models: [
      { id: 'accounts/fireworks/models/llama-v3p3-70b-instruct', label: 'Llama 3.3 70B' },
      { id: 'accounts/fireworks/models/deepseek-v3', label: 'DeepSeek V3' },
    ],
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    labelIntl: 'SiliconFlow',
    group: 'fast',
    region: 'cn',
    icon: 'SiliconFlow.png',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3.2', label: 'DeepSeek V3.2' },
      { id: 'Pro/deepseek-ai/DeepSeek-V3.2', label: 'DeepSeek V3.2 Pro' },
      { id: 'Qwen/Qwen3-235B-A22B', label: 'Qwen3 235B' },
      { id: 'moonshotai/Kimi-K2-Instruct', label: 'Kimi K2 Instruct' },
    ],
    defaultModel: 'deepseek-ai/DeepSeek-V3.2',
  },
  {
    id: 'novita',
    label: 'Novita AI',
    group: 'fast',
    region: 'global',
    icon: 'Novita.png',
    baseUrl: 'https://api.novita.ai/v3/openai',
    models: [
      { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B' },
      { id: 'deepseek/deepseek-v3-0324', label: 'DeepSeek V3' },
      { id: 'qwen/qwen3-235b-a22b-fp8', label: 'Qwen3 235B' },
    ],
    defaultModel: 'deepseek/deepseek-v3-0324',
  },
  {
    id: 'deepinfra',
    label: 'DeepInfra',
    group: 'fast',
    region: 'global',
    icon: 'DeepInfra.png',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    models: [
      { id: 'meta-llama/Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B' },
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek V3' },
      { id: 'Qwen/Qwen3-235B-A22B', label: 'Qwen3 235B' },
    ],
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct',
  },
  {
    id: 'qiniu',
    label: '七牛云 AI',
    labelIntl: 'Qiniu AI',
    group: 'fast',
    region: 'cn',
    icon: 'Qiniu.png',
    baseUrl: 'https://api.qnaigc.com/v1',
    models: [
      { id: 'deepseek-v3', label: 'DeepSeek V3' },
      { id: 'qwen3-235b-a22b', label: 'Qwen3 235B' },
      { id: 'glm-4.6', label: 'GLM-4.6' },
    ],
    defaultModel: 'deepseek-v3',
  },
];

/** @deprecated Prefer customLaneDefaultPresetId(lang). Kept for older imports/tests. */
export const CUSTOM_LANE_DEFAULT_PRESET_ID = 'deepseek';

/** Agent mark for manual / unmatched custom lanes. */
export const CUSTOM_LANE_AGENT_ICON = 'agent.png';

/**
 * Coding-plan baseUrls map back to the parent GLM preset for icon / edit matching.
 * (Separate Coding Plan rows were merged into zhipu / zai.)
 */
const CUSTOM_LANE_BASEURL_ALIASES = {
  'https://open.bigmodel.cn/api/coding/paas/v4': 'zhipu',
  'https://api.z.ai/api/coding/paas/v4': 'zai',
};

/** @param {unknown} id */
export function customLanePresetById(id) {
  const key = String(id || '').trim();
  if (!key || key === 'manual') return null;
  return CUSTOM_LANE_PRESETS.find((p) => p.id === key) || null;
}

/**
 * Resolve a lane/provider id (including `custom_*`) back to a preset.
 * @param {unknown} id
 */
export function resolvePresetForLaneId(id) {
  const key = String(id || '').trim();
  if (!key || key === 'manual') return null;
  const direct = customLanePresetById(key);
  if (direct) return direct;
  if (key.startsWith('custom_')) {
    const bare = key.slice('custom_'.length);
    // Legacy coding-plan ids → parent GLM
    if (bare === 'zai-coding-cn' || bare === 'zai-coding') {
      return customLanePresetById(bare === 'zai-coding' ? 'zai' : 'zhipu');
    }
    return customLanePresetById(bare);
  }
  return null;
}

/** Match a saved lane back to a preset (by baseUrl). */
export function matchCustomLanePreset(baseUrl) {
  const want = String(baseUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .toLowerCase();
  if (!want) return null;
  const direct =
    CUSTOM_LANE_PRESETS.find((p) => String(p.baseUrl || '').replace(/\/+$/, '').toLowerCase() === want) ||
    null;
  if (direct) return direct;
  for (const [url, id] of Object.entries(CUSTOM_LANE_BASEURL_ALIASES)) {
    if (url.replace(/\/+$/, '').toLowerCase() === want) return customLanePresetById(id);
  }
  return null;
}
