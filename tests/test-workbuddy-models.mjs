/** Self-check: WorkBuddy /v3/config model parse (desktop-aligned). */
import { parseWorkbuddyConfigModels, WB_UA } from '../src/providers/workbuddy-core.js';

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const ok = parseWorkbuddyConfigModels(`{
  "code": 0,
  "msg": "OK",
  "data": {
    "agents": [{ "name": "cli", "models": ["deepseek-v4-flash", "missing", "glm-5.3"] }],
    "models": [
      { "id": "glm-5.3", "name": "智谱 GLM" },
      { "id": "deepseek-v4-flash", "name": "DeepSeek 快闪" },
      { "id": "other", "name": "X" }
    ]
  }
}`);
assert(ok.ok, 'parse ok');
assert(ok.models.length === 2, `want 2 got ${ok.models.length}`);
assert(ok.models[0].id === 'deepseek-v4-flash', 'order 0');
assert(ok.models[1].id === 'glm-5.3', 'order 1');
assert(ok.models[0].label === 'DeepSeek 快闪', 'label');

const bad = parseWorkbuddyConfigModels('{"code":1,"msg":"nope"}');
assert(!bad.ok && bad.error.includes('nope'), 'nonzero code');

const empty = parseWorkbuddyConfigModels('{"code":0,"data":{"agents":[],"models":[]}}');
assert(!empty.ok && empty.error === 'no_cli_models', 'no cli');

const multiAgent = parseWorkbuddyConfigModels(`{
  "code": 0,
  "data": {
    "agents": [
      { "name": "cli", "models": ["deepseek-v4-flash"] },
      { "name": "web", "models": ["glm-5.3", "hunyuan-t1"] }
    ],
    "models": [
      { "id": "deepseek-v4-flash", "name": "DS" },
      { "id": "glm-5.3", "name": "GLM" },
      { "id": "hunyuan-t1", "name": "混元 T1" }
    ]
  }
}`);
assert(multiAgent.ok && multiAgent.models.length === 3, `multi want 3 got ${multiAgent.models.length}`);

const catalogOnly = parseWorkbuddyConfigModels(`{
  "code": 0,
  "data": {
    "agents": [],
    "models": [
      { "id": "a", "name": "A" },
      { "id": "b", "name": "B", "allowed": false }
    ]
  }
}`);
assert(catalogOnly.ok && catalogOnly.models.length === 1 && catalogOnly.models[0].id === 'a', 'catalog fallback');

// Document: without CodeBuddy UA, API returns 12403 (extension must DNR-inject UA)
assert(
  String(WB_UA || '').includes('CodeBuddy/'),
  'WB_UA must identify CodeBuddy for /v3/config'
);

console.log('ok: workbuddy config models');
