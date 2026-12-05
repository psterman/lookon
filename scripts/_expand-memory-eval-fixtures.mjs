#!/usr/bin/env node
/** One-shot expander for memory-eval fixtures (synthetic, provisional). */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures');
const platforms = [
  'chatgpt',
  'claude',
  'cursor',
  'codex',
  'opencode',
  'gemini',
  'kimi',
  'marvis',
];

function loadJsonl(name) {
  return readFileSync(join(outDir, name), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

const existing = loadJsonl('memory-eval.jsonl');
const extra = [
  {
    convId: 'c_kv_store',
    title: '键值存储选型',
    messages: [
      { role: 'user', text: 'Redis 和 Memcached 怎么选' },
      { role: 'assistant', text: 'Redis 数据结构更丰富，Memcached 更简单' },
      { role: 'user', text: '持久化呢' },
      { role: 'assistant', text: 'Memcached 不持久化，Redis 可 RDB/AOF' },
    ],
  },
  {
    convId: 'c_docker',
    title: '容器化部署',
    messages: [
      { role: 'user', text: 'Dockerfile 怎么写多阶段构建' },
      { role: 'assistant', text: 'builder 阶段编译，runtime 只拷贝产物' },
    ],
  },
  {
    convId: 'c_k8s',
    title: 'Kubernetes 排错',
    messages: [
      { role: 'user', text: 'Pod CrashLoopBackOff 怎么查' },
      { role: 'assistant', text: '看 events、logs、liveness 探针' },
    ],
  },
  {
    convId: 'c_sql',
    title: 'SQL 优化',
    messages: [
      { role: 'user', text: '慢查询怎么优化' },
      { role: 'assistant', text: '加索引、避免全表扫描、看 explain' },
    ],
  },
  {
    convId: 'c_auth',
    title: '认证授权',
    messages: [
      { role: 'user', text: 'OAuth2 和 JWT 区别' },
      { role: 'assistant', text: 'OAuth 是授权协议，JWT 是令牌格式' },
    ],
  },
  {
    convId: 'c_css',
    title: '布局与响应式',
    messages: [
      { role: 'user', text: 'flex 和 grid 何时用' },
      { role: 'assistant', text: '一维用 flex，二维用 grid' },
    ],
  },
  {
    convId: 'c_ts',
    title: 'TypeScript 类型',
    messages: [
      { role: 'user', text: 'unknown 和 any 区别' },
      { role: 'assistant', text: 'unknown 需收窄，any 关闭检查' },
    ],
  },
  {
    convId: 'c_git',
    title: 'Git 工作流',
    messages: [
      { role: 'user', text: 'rebase 还是 merge' },
      { role: 'assistant', text: '本地整理用 rebase，共享分支谨慎' },
    ],
  },
  {
    convId: 'c_obs',
    title: '可观测性',
    messages: [
      { role: 'user', text: 'metrics logs traces 怎么配合' },
      { role: 'assistant', text: '黄金信号加链路追踪定位延迟' },
    ],
  },
  {
    convId: 'c_queue',
    title: '消息队列',
    messages: [
      { role: 'user', text: 'Kafka 和 RabbitMQ 选型' },
      { role: 'assistant', text: '吞吐选 Kafka，复杂路由选 RabbitMQ' },
    ],
  },
  {
    convId: 'c_mlops',
    title: '模型部署',
    messages: [
      { role: 'user', text: 'ONNX 推理有什么好处' },
      { role: 'assistant', text: '跨框架导出，推理引擎可优化' },
    ],
  },
  {
    convId: 'c_eval',
    title: '评测集设计',
    messages: [
      { role: 'user', text: '怎么做离线评测' },
      { role: 'assistant', text: '固定查询与期望，算 recall mrr ndcg' },
    ],
  },
  {
    convId: 'c_i18n',
    title: '国际化文案',
    messages: [
      { role: 'user', text: '中英文切换怎么做' },
      { role: 'assistant', text: '键值表分语言包，避免硬编码' },
    ],
  },
  {
    convId: 'c_a11y',
    title: '无障碍',
    messages: [
      { role: 'user', text: 'aria-label 什么时候用' },
      { role: 'assistant', text: '无可见文本的控件需要可读名称' },
    ],
  },
  {
    convId: 'c_sec',
    title: '安全基础',
    messages: [
      { role: 'user', text: 'XSS 怎么防' },
      { role: 'assistant', text: '转义输出、CSP、避免 innerHTML' },
    ],
  },
  {
    convId: 'c_http2',
    title: 'HTTP 协议',
    messages: [
      { role: 'user', text: 'HTTP/2 multiplexing 是什么' },
      { role: 'assistant', text: '单连接并行多流，减少队头阻塞' },
    ],
  },
  {
    convId: 'c_wasm',
    title: 'WebAssembly',
    messages: [
      { role: 'user', text: 'wasm 适合什么场景' },
      { role: 'assistant', text: '计算密集、跨语言库进浏览器' },
    ],
  },
  {
    convId: 'c_debounce',
    title: '前端性能',
    messages: [
      { role: 'user', text: 'debounce 和 throttle 区别' },
      { role: 'assistant', text: 'debounce 等停，throttle 限频' },
    ],
  },
  {
    convId: 'c_lru',
    title: '缓存淘汰',
    messages: [
      { role: 'user', text: 'LRU 怎么实现' },
      { role: 'assistant', text: '哈希表加双向链表 O(1)' },
    ],
  },
  {
    convId: 'c_bloom',
    title: '布隆过滤器',
    messages: [
      { role: 'user', text: 'bloom filter 误判率' },
      { role: 'assistant', text: '可能假阳性，无假阴性' },
    ],
  },
  {
    convId: 'c_zh_rag',
    title: '中文检索',
    messages: [
      { role: 'user', text: '中文分词对 BM25 影响' },
      { role: 'assistant', text: '字与词双轨可提升召回' },
    ],
  },
  {
    convId: 'c_syn_hallu',
    title: '事实核对',
    messages: [
      { role: 'user', text: '怎样核对模型编造的引用' },
      { role: 'assistant', text: '要求原文出处并人工抽检' },
    ],
  },
  {
    convId: 'c_agent_tool',
    title: 'Agent 工具',
    messages: [
      { role: 'user', text: 'tool use protocol 怎么设计' },
      { role: 'assistant', text: 'JSON schema、超时与权限边界' },
    ],
  },
  {
    convId: 'c_follow_db',
    title: '数据库迁移',
    messages: [
      { role: 'user', text: '怎么做零停机 migration' },
      { role: 'assistant', text: '先扩列再双写最后删旧列' },
      { role: 'user', text: '回滚呢' },
      { role: 'assistant', text: '保留向前兼容窗口再切回' },
    ],
  },
  {
    convId: 'c_follow_net',
    title: '网络延迟',
    messages: [
      { role: 'user', text: 'p99 延迟突然升高' },
      { role: 'assistant', text: '查 GC、锁竞争、下游超时' },
      { role: 'user', text: '怎么验证' },
      { role: 'assistant', text: '对比 flamegraph 与依赖 SLA' },
    ],
  },
  {
    convId: 'c_and_miss2',
    title: '量子计算入门',
    messages: [
      { role: 'user', text: 'qubit superposition 基础' },
      { role: 'assistant', text: '叠加与测量，未提 transformer' },
    ],
  },
  {
    convId: 'c_and_miss3',
    title: '图神经网络',
    messages: [
      { role: 'user', text: 'GNN message passing' },
      { role: 'assistant', text: '邻居聚合，未提 quantum 或 kafka' },
    ],
  },
  {
    convId: 'c_cross_jp',
    title: '日英术语',
    messages: [
      { role: 'user', text: '過学習 means overfitting' },
      { role: 'assistant', text: '过拟合：训练集好测集差' },
    ],
  },
  {
    convId: 'c_cross_ko',
    title: '韩英术语',
    messages: [
      { role: 'user', text: '임베딩 is embedding' },
      { role: 'assistant', text: '向量嵌入表示文本语义' },
    ],
  },
  {
    convId: 'c_session_agg',
    title: '会话摘要',
    messages: [
      { role: 'user', text: '如何做多轮对话摘要' },
      { role: 'assistant', text: '保留用户目标与决策点' },
      { role: 'user', text: '那引用呢' },
      { role: 'assistant', text: '摘要里挂消息 id' },
    ],
  },
];

const all = [...existing];
for (let i = 0; i < extra.length; i++) {
  const e = extra[i];
  if (all.some((c) => c.convId === e.convId)) continue;
  all.push({
    convId: e.convId,
    platform: platforms[i % platforms.length],
    title: e.title,
    messages: e.messages,
  });
}
while (all.length < 50) {
  const n = all.length + 1;
  all.push({
    convId: `c_pad_${n}`,
    platform: platforms[n % platforms.length],
    title: `填充会话 ${n}`,
    messages: [
      { role: 'user', text: `topic_${n} 讨论要点` },
      { role: 'assistant', text: `回答 topic_${n} 细节` },
    ],
  });
}

const qExisting = loadJsonl('memory-eval-queries.jsonl');
const more = [
  { q: 'overfitting', expect: ['c_cross_jp'], type: 'crosslang', lang: 'en' },
  { q: '過学習', expect: ['c_cross_jp'], type: 'crosslang', lang: 'ja' },
  { q: '임베딩', expect: ['c_cross_ko'], type: 'crosslang', lang: 'ko' },
  { q: 'ONNX inference', expect: ['c_mlops'], type: 'crosslang', lang: 'en' },
  { q: 'CrashLoopBackOff', expect: ['c_k8s'], type: 'crosslang', lang: 'en' },
  { q: 'multiplexing', expect: ['c_http2'], type: 'crosslang', lang: 'en' },
  { q: 'function calling', expect: ['c_zh_en', 'c_agent_tool'], type: 'crosslang', lang: 'en' },
  {
    q: '持久化呢',
    expect: ['c_kv_store'],
    type: 'followup',
    needConv: 'c_kv_store',
    lang: 'zh',
  },
  {
    q: '回滚呢',
    expect: ['c_follow_db'],
    type: 'followup',
    needConv: 'c_follow_db',
    lang: 'zh',
  },
  {
    q: '怎么验证',
    expect: ['c_follow_net'],
    type: 'followup',
    needConv: 'c_follow_net',
    lang: 'zh',
  },
  {
    q: '那引用呢',
    expect: ['c_session_agg'],
    type: 'followup',
    needConv: 'c_session_agg',
    lang: 'zh',
  },
  { q: '零停机 migration', expect: ['c_follow_db'], type: 'followup', lang: 'zh' },
  { q: 'p99 延迟', expect: ['c_follow_net'], type: 'followup', lang: 'zh' },
  { q: '多轮对话摘要', expect: ['c_session_agg'], type: 'followup', lang: 'zh' },
  { q: 'kafka quantum', expect: [], type: 'and_miss', lang: 'en' },
  { q: 'transformer kafka', expect: [], type: 'and_miss', lang: 'en' },
  { q: 'bloom quantum', expect: [], type: 'and_miss', lang: 'en' },
  { q: 'wasm qubit', expect: [], type: 'and_miss', lang: 'en' },
  { q: '编造 引用', expect: ['c_syn_hallu', 'c_hallu'], type: 'synonym', lang: 'zh' },
  { q: '键值 存储', expect: ['c_kv_store'], type: 'literal', lang: 'zh' },
  { q: '多阶段构建', expect: ['c_docker'], type: 'literal', lang: 'zh' },
  { q: '慢查询 索引', expect: ['c_sql'], type: 'literal', lang: 'zh' },
  { q: 'OAuth2 JWT', expect: ['c_auth'], type: 'literal', lang: 'en' },
  { q: 'flex grid', expect: ['c_css'], type: 'literal', lang: 'en' },
  { q: 'unknown any', expect: ['c_ts'], type: 'literal', lang: 'en' },
  { q: 'rebase merge', expect: ['c_git'], type: 'literal', lang: 'en' },
  { q: 'metrics traces', expect: ['c_obs'], type: 'literal', lang: 'en' },
  { q: 'Kafka RabbitMQ', expect: ['c_queue'], type: 'literal', lang: 'en' },
  { q: '离线评测 recall', expect: ['c_eval'], type: 'literal', lang: 'zh' },
  { q: '语言包 硬编码', expect: ['c_i18n'], type: 'literal', lang: 'zh' },
  { q: 'aria-label', expect: ['c_a11y'], type: 'literal', lang: 'en' },
  { q: 'XSS CSP', expect: ['c_sec'], type: 'literal', lang: 'en' },
  { q: 'debounce throttle', expect: ['c_debounce'], type: 'literal', lang: 'en' },
  { q: 'LRU 链表', expect: ['c_lru'], type: 'literal', lang: 'zh' },
  { q: 'bloom filter', expect: ['c_bloom'], type: 'literal', lang: 'en' },
  { q: '中文分词 BM25', expect: ['c_zh_rag', 'c_bm25'], type: 'literal', lang: 'zh' },
  { q: 'tool use protocol', expect: ['c_agent_tool'], type: 'synonym', lang: 'en' },
  { q: 'wasm 计算密集', expect: ['c_wasm'], type: 'literal', lang: 'zh' },
];

const qAll = [...qExisting];
const seen = new Set(qAll.map((q) => q.q));
for (const q of more) {
  if (!seen.has(q.q)) {
    qAll.push(q);
    seen.add(q.q);
  }
}

writeFileSync(join(outDir, 'memory-eval.jsonl'), `${all.map((c) => JSON.stringify(c)).join('\n')}\n`);
writeFileSync(
  join(outDir, 'memory-eval-queries.jsonl'),
  `${qAll.map((c) => JSON.stringify(c)).join('\n')}\n`,
);

const by = {};
for (const q of qAll) by[q.type] = (by[q.type] || 0) + 1;
console.log(JSON.stringify({ convs: all.length, queries: qAll.length, by }, null, 2));
