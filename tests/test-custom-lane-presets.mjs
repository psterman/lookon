/** Built-in OpenAI-compatible custom-lane presets. */
import assert from 'node:assert/strict';
import {
  CUSTOM_LANE_PRESETS,
  CUSTOM_LANE_GROUPS,
  CUSTOM_LANE_DEFAULT_PRESET_ID,
  CUSTOM_LANE_AGENT_ICON,
  customLanePresetById,
  customLanePresetLabel,
  customLaneModelLabel,
  customLaneGroupsForLang,
  customLaneDefaultPresetId,
  matchCustomLanePreset,
  resolvePresetForLaneId,
} from '../src/providers/custom-lane-presets.js';
import { normalizeCustomBaseUrl } from '../src/providers/custom-providers.js';

assert.ok(CUSTOM_LANE_PRESETS.length >= 12);
assert.equal(CUSTOM_LANE_DEFAULT_PRESET_ID, 'deepseek');
assert.equal(CUSTOM_LANE_AGENT_ICON, 'agent.png');
assert.deepEqual(
  CUSTOM_LANE_GROUPS.map((g) => g.id),
  ['cn', 'intl', 'fast'],
);

assert.deepEqual(
  customLaneGroupsForLang('zh').map((g) => g.id),
  ['cn', 'intl', 'fast'],
);
assert.deepEqual(
  customLaneGroupsForLang('zh-TW').map((g) => g.id),
  ['cn', 'intl', 'fast'],
);
assert.deepEqual(
  customLaneGroupsForLang('en').map((g) => g.id),
  ['intl', 'fast', 'cn'],
);
assert.deepEqual(
  customLaneGroupsForLang('ja').map((g) => g.id),
  ['intl', 'fast', 'cn'],
);
assert.equal(customLaneDefaultPresetId('zh'), 'deepseek');
assert.equal(customLaneDefaultPresetId('en'), 'openai');
assert.equal(customLaneDefaultPresetId('ru'), 'openai');

const ids = new Set();
for (const p of CUSTOM_LANE_PRESETS) {
  assert.ok(p.id && !ids.has(p.id), `unique id ${p.id}`);
  ids.add(p.id);
  assert.ok(p.label);
  assert.ok(['intl', 'cn', 'fast'].includes(p.group), `group ${p.id}`);
  assert.ok(normalizeCustomBaseUrl(p.baseUrl), `valid baseUrl ${p.id}`);
  assert.ok(Array.isArray(p.models) && p.models.length >= 1, `models ${p.id}`);
  assert.ok(
    p.models.every((m) => m.id),
    `model ids ${p.id}`,
  );
  if (p.defaultModel) {
    assert.ok(
      p.models.some((m) => m.id === p.defaultModel),
      `defaultModel in list ${p.id}`,
    );
  }
  if (p.icon != null && p.icon !== '') {
    assert.ok(String(p.icon).endsWith('.png'), `icon file ${p.id}`);
  }
}

// Removed / folded weak brands
assert.ok(!ids.has('baichuan'));
assert.ok(!ids.has('stepfun'));
assert.ok(!ids.has('lingyi'));
assert.ok(!ids.has('infinigence'));
assert.ok(!ids.has('modelscope'));
assert.ok(!ids.has('sambanova'));
assert.ok(!ids.has('zai-coding-cn'));
assert.ok(!ids.has('zai-coding'));

// Kept mainstream
assert.ok(ids.has('deepseek'));
assert.ok(ids.has('moonshotai'));
assert.ok(ids.has('openai'));
assert.ok(ids.has('anthropic'));
assert.ok(ids.has('xai'));
assert.ok(ids.has('openrouter'));
assert.ok(ids.has('zhipu'));
assert.ok(ids.has('zai'));
assert.ok(ids.has('minimax-cn'));
assert.ok(ids.has('minimax-io'));
assert.ok(ids.has('volcengine-ark'));
assert.ok(ids.has('tencent-hunyuan'));
assert.ok(ids.has('baidu-qianfan'));
assert.ok(ids.has('siliconflow'));
assert.ok(ids.has('novita'));
assert.ok(ids.has('deepinfra'));
assert.ok(ids.has('qiniu'));
assert.ok(ids.has('azure-openai'));
assert.equal(customLanePresetById('azure-openai')?.openAdvanced, true);

assert.equal(resolvePresetForLaneId('deepseek')?.id, 'deepseek');
assert.equal(resolvePresetForLaneId('custom_deepseek')?.id, 'deepseek');
assert.equal(resolvePresetForLaneId('custom_zai-coding-cn')?.id, 'zhipu');
assert.equal(resolvePresetForLaneId('custom_zai-coding')?.id, 'zai');
assert.equal(resolvePresetForLaneId('manual'), null);

assert.equal(
  matchCustomLanePreset('https://open.bigmodel.cn/api/coding/paas/v4')?.id,
  'zhipu',
);
assert.equal(matchCustomLanePreset('https://api.z.ai/api/coding/paas/v4')?.id, 'zai');
assert.equal(matchCustomLanePreset('https://api.qnaigc.com/v1')?.id, 'qiniu');
assert.equal(matchCustomLanePreset('https://api.deepinfra.com/v1/openai')?.id, 'deepinfra');

// Localized preset labels: zh keeps Chinese; other langs use labelIntl (no Han).
assert.equal(customLanePresetLabel(customLanePresetById('dashscope'), 'zh'), '通义千问 DashScope');
assert.equal(customLanePresetLabel(customLanePresetById('dashscope'), 'ru'), 'Qwen / DashScope');
assert.equal(
  customLanePresetLabel(customLanePresetById('anthropic'), 'en'),
  'Anthropic Claude (OpenAI-compatible)',
);
assert.ok(!/[\u4e00-\u9fff]/.test(customLanePresetLabel(customLanePresetById('zhipu'), 'ru')));
assert.ok(!/[\u4e00-\u9fff]/.test(customLanePresetLabel(customLanePresetById('siliconflow'), 'es')));
assert.equal(
  customLaneModelLabel(customLanePresetById('azure-openai').models[0], 'en'),
  'Deployment name (e.g. gpt-4o-mini)',
);
assert.match(
  customLaneModelLabel(customLanePresetById('azure-openai').models[0], 'zh'),
  /部署名/,
);

// Group order in catalog: intl block before cn before fast (by first occurrence)
const iOpenai = CUSTOM_LANE_PRESETS.findIndex((p) => p.id === 'openai');
const iDeepseek = CUSTOM_LANE_PRESETS.findIndex((p) => p.id === 'deepseek');
const iGroq = CUSTOM_LANE_PRESETS.findIndex((p) => p.id === 'groq');
assert.ok(iOpenai >= 0 && iDeepseek > iOpenai && iGroq > iDeepseek);

console.log('ok custom-lane-presets');
