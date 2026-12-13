# 自定义会话方案（方案 C）— 开工蓝本

评估日期：2026-12-13  
状态：**P0 完成；P1 wire_core + 格式确认 UI 已接线**（方案区、detect→确认→plan 导入、未知格式存草稿、i18n、迁移）。旧目录 ×3 与重新授权仍需实测。  
范围：独立「自定义会话方案」体系（与内置导入分区）；先选数据再微调；预览 ≡ 导入；旧方案可增量同步。  
独立里程碑：图标增强；停用网页 DOM 自动写入（P-DOM）。

相关代码锚点：

| 主题 | 位置 |
|---|---|
| 现有自定义导入（单文件探测 + Codex 兜底） | `src/saved/saved-panel.js` → `importCustomFiles` |
| JSONL 写入器（会话新增/更新/指纹跳过） | `src/saved/saved-panel.js` → `importAgentJsonlFiles` |
| 增量跳过 / stamp 平台映射 | `src/saved/saved-panel.js` → `platformsForStampKey` / fp 逻辑 |
| 压缩读取与目录枚举（2000 上限、`sessions/` 早退） | `src/saved/saved-panel.js` → `readSessionFileText` / `collectJsonlFromDir` |
| Codex 可 `derived:` 会话 ID | `src/saved/saved-import-codex.js` → `parseCodexJsonl` |
| 旧 source 字段 | `src/saved/saved-memory-sources.js` → `normalizeSource` |
| 会话去重键 | `src/saved/saved-memory-store.js` → `conversationDedupeKey` |
| 自定义来源 → 侧栏 family | `src/saved/saved-panel.js` → `familyForCustomSource` |
| 页面 force / leave flush | `src/saved/saved-page.js` → `forceMemorySnapshot` / `flushMemoryOnLeave` |
| 后台自动开关与写入门禁 | `src/saved/saved-background.js` → `isAutoWebMemoryEnabled` / `saved:memoryUpsert` |

---

## 1. 产品结论

- **方向**：方案 C — 自定义方案与内置产品物理分区；主流程「先选数据 → 探测预览 → 微调 → 导入/草稿」。
- **首版复用**：自定义 JSONL 导入、目录句柄、`lookon_jsonl_fp_v1` 指纹桶、现有解析器；**不**新开 SQLite 自定义入口。
- **上线门禁**：下文四项首版门禁 + P-DOM 协议门禁全部满足后，才算自定义入口可开放。
- **独立验收**：图标增强；P-DOM（停用网页自动归档）。

---

## 2. 里程碑（重排）

| 里程碑 | 交付 | 备注 |
|---|---|---|
| **P0** | 探测契约模块 + 身份模型（解析器 / 会话身份 / 侧栏归属分离） | 可先无大 UI；单测锁死 |
| **P1** | 独立区块 UI + Scheme 存储 + **旧方案迁移同批**；首次开放自定义入口时一并交付：格式组选择、跳过计数、未知格式存草稿、SQLite 导流内置入口 | 与 P0 契约对接 |
| **P2** | 体验打磨（文案、错误态、耗时实测后再承诺） | 不阻塞 P1 门禁项 |
| **P3** | 图标：上传 + 已授权目录内识别 | 独立发版 |
| **P-DOM** | `trigger` 协议 + 关自动归档；与自定义方案火车分离验收 | 见 §6 |

P2 可以继续打磨，但**格式组选择、跳过计数、未知格式存草稿、SQLite 导流**属于「首次开放自定义入口」的必达项，挂在 **P1**，不 defer 到 P2。

---

## 3. 四项首版门禁

### 门禁 1 — 「预览 ≡ 导入」校验的是**文件清单**

**契约**

1. 预览产出并经用户确认后的计划为：

   ```ts
   ImportFilePlan = {
     selectedGroupId: string,
     import: Array<{ fileKey: string, parserId: string, /* handle or path ref */ }>,
     skip: Array<{ fileKey: string, reason: 'other_group' | 'unknown' | 'truncated' | ... }>,
   }
   ```

2. 确认后，导入**只消费**选中的 `{ file, parserId }[]`，**逐项**使用该行指定的解析器；禁止导入阶段再次整批探测或 Codex 兜底。

3. 预览文案：`计划导入 N 个文件，跳过 M 个文件`（N/M 来自同一份 plan）。

4. 导入结果**分别**报告：

   | 指标 | 含义 |
   |---|---|
   | `filesSucceeded` | 成功处理的文件数（含：解析并 upsert 完成） |
   | `filesUnchanged` | 指纹未变、跳过读取/写入的文件数 |
   | `filesFailed` | 失败（不可读、解析抛错、预览后变更等） |
   | `sessionsCreated` | 新增会话数（`out.created`） |
   | `sessionsUpdated` | 更新会话数（已存在 dedupeKey） |

5. 预览后文件内容变化或不可读 → 该文件记 `filesFailed`，提示**重新预览**；不得静默改用其他解析器。

**对账规则（禁止误判）**

- 现有 `importAgentJsonlFiles` 已区分：新增会话、更新会话、指纹跳过（`skippedUnchanged`）。
- **禁止**用「`sessionsCreated === N`」与「计划导入 N 个文件」对账——重复导入时文件仍成功处理/跳过，但新增会话为 0，属正常。
- 正确对账：

  ```
  plan.import.length === filesSucceeded + filesUnchanged + filesFailed
  （在同一次导入、且 plan 未过期的前提下）
  ```

  会话侧只作展示：`sessionsCreated` / `sessionsUpdated`，不参与文件清单等式。

---

### 门禁 2 — 初次探测与后续同步走不同路径

#### 2.1 初次探测（选目录/文件后、确认前）

| 规则 | 要求 |
|---|---|
| 粒度 | **逐文件**限量探测，不是只看 `files[0]` |
| 命中条件 | 候选须**同时**满足：① 结构特征命中（`looksLike*` 或等价）；② 有效会话验证（解析出 ≥1 条可用消息 **且** 会话 ID 规则见下） |
| Codex | 解析器可对通用消息推导 `derived:` sessionId（见 `parseCodexJsonl`），故**禁止**「只要能解析出会话就收进 Codex」。Codex 须有**显式结构命中**（如 `looksLikeCodexJsonl` / rollout 名 / 特征字段）；未命中结构 → 不得标为 Codex |
| 多样命中 | 同一文件被多个解析器命中 → 记入冲突，按优先级或交给格式组 UI；结果结构必须显式（不得静默吞掉） |
| 采样超限 | 文件数、深度、解压后采样字节均有上限；超限文件进入 `skip`/`truncated`，预览必须展示截断说明 |
| 目录枚举 | 自定义入口**不得**盲目复用「找到 `sessions/` 就整树早退」的 Codex 专用假设；若复用枚举，须声明行为。2000 文件上限、截断须在 UI 可见 |
| 压缩 | 探测阶段限制解压后采样量；禁止为探测整文件无上限解压 |

探测产出格式组（按 `parserId` 分桶）。多种格式时用户**选一个格式组**；预览显示该组将导入数与将跳过数。

#### 2.2 后续同步（目录方案已确认）

| 规则 | 要求 |
|---|---|
| 固定解析器 | 确认时写入并固化 `scheme.parserId`；同步**不再**整目录重探测 |
| 增量 | 先比指纹（复用 `lookon_jsonl_fp_v1` 桶，键与 scheme/stamp 对齐）；只读取变化或新增文件 |
| 解析 | 对 todo 文件使用固定 `parserId` 对应的 `build*ImportPayloads` |
| 多选文件 | 首版定义为**一次性导入**；下次更新重新选文件（不伪造成可同步目录源） |

---

### 门禁 3 — 旧方案：「保留身份、真正增量、可重新授权」

迁移与 `type === 'custom'` 的独立区块、新存储 **同批上线**（P1）。

#### 3.1 必须保留的身份与同步资产

| 资产 | 要求 |
|---|---|
| `platform` | **导入身份**，迁移后不变（避免 `source+platform+externalId` 副本） |
| source `id` | 保留，作 scheme id 或稳定映射 |
| `handleKey` | 保留，目录句柄续用 |
| stamp | 保留 `customStampKey(sourceId)` 一类键 |
| 指纹桶 | 保留既有 JSONL fp 记录，键语义不断 |
| 同步记录 | `lastSyncAt` / `lastResult` 等可迁移则保留 |

- 迁移可重跑、幂等：重跑不产生重复 scheme。
- 旧记录无 `parserId`：升级时**显式识别并固定**；无法唯一识别 → **保留原方案为需确认态**，提示用户确认格式组，不得猜错后静默写入。

#### 3.2 真正增量

- 当前自定义 stamp **没有**对应的 `platformsForStampKey` 映射时，`libraryHasLocalSessionsForStamp` 可能恒假，导致指纹命中仍无法跳过。
- 迁移后须保证：自定义 scheme 的 stamp/fp 桶与「库中是否仍有该身份下的本地会话」判断接通，使未变化文件真正 skip。

#### 3.3 连续验收（同一旧目录 × 三次）

1. **升级后首次同步**：无新增会话副本（会话 ID / 数量与升级前一致或仅补洞，无双份）。
2. **原样再同步**：未变化文件全部走指纹跳过（`filesUnchanged` ≈ 计划文件数，`sessionsCreated === 0`）。
3. **追加一轮消息**：只更新原会话（`sessionsUpdated ≥ 1`，`sessionsCreated === 0` 对已有 externalId）。

另测：

- 授权失效 → 重新授权成功后可再同步。
- 迁移重跑 → scheme 不重复。

---

### 门禁 4 — 方案与会话的归属关系

`platform` 固定后，**仅改 Scheme 上的 `family` 不足以让已导入会话跟着移动**（会话行上的筛选今日多依赖 platform / family 推导）。

#### 4.1 持久化关联

- 需要持久化的 **scheme ↔ conversation** 关联（建议多对多，或会话上存 `schemeIds[]`），供侧栏与筛选读取。
- 改 scheme 的侧栏归属时：更新关联与展示索引，**不**改会话的 `platform` / `dedupeKey`。

#### 4.2 同一会话被多入口命中

| 规则 | 建议 |
|---|---|
| 存储 | **保留一条会话**（同一 `source+platform+externalId`） |
| 关联 | 允许关联**多个** scheme（以及与内置源语义并存时仍一条正文） |
| 列表 | 聚合列表按会话去重；侧栏按关联 / family 筛选时可命中同一会话 |

#### 4.3 验收

- 旧会话在改归属后能被**新侧栏筛选**列出。
- 会话 **ID 与数量**不变（无因改归属产生的副本）。

---

## 4. 数据模型（摘要）

```ts
CustomSessionScheme = {
  id: string,                 // 优先 = 旧 source.id
  name: string,
  icon: { kind: 'preset', presetId: string },  // P3 再扩展 upload/detected
  parserId: string | null,    // 确认后固定；升级未识别则为 null + needsParserConfirm
  platform: string,           // 导入身份，冻结
  family: string,             // 侧栏展示归属，可改
  pickMode: 'directory' | 'files',
  handleKey?: string,
  rootPath?: string,
  displayName?: string,
  status: 'draft' | 'connected' | 'need_auth' | 'needs_parser_confirm' | 'error',
  autoSync: boolean,
  stampKey: string,
  fpBucket: string,           // 与 lookon_jsonl_fp_v1 子键对齐
  lastSyncAt?: number,
  lastResult?: object,
  createdAt: number,
  updatedAt: number,
}

// 关联（独立存储或 IDB）
SchemeConversationLink = {
  schemeId: string,
  conversationId: string,     // 内部会话 id
  // 可选：dedupeKey 冗余便于修复
}
```

- 存储 key 建议：`lookon_custom_session_schemes`（与 `lookon_memory_sources` 分离）。
- `SOURCE_ADAPTERS` / `listAddableAdapters`：**不再**包含 `custom`。

---

## 5. 首次开放自定义入口的 UX 必达（随 P1）

| 项 | 要求 |
|---|---|
| 分区 | 「我的自定义方案」与「已支持的产品」分块 |
| 格式组 | 多种命中时选择一组；显示将导入 / 跳过 |
| 未知格式 | 可「仅保存草稿」或「重新选择」；示例为真实可导入样本 |
| SQLite | 提示走对应**内置**产品入口，复用主库+WAL 配对；自定义入口文案**只**列已接通 JSONL（及已支持压缩变体） |
| 取消 | 取消选择不留空方案 |
| 耗时 | 「1–2 秒」**暂不写进文案**；真实目录测后再定 |

---

## 6. P-DOM 协议门禁（独立验收）

### 6.1 问题

- `flushMemoryOnLeave` 与「立即同步」均使用 `runMemorySnapshot({ force: true })`。
- 后台 `isAutoWebMemoryEnabled()` 恒 `true`，且 `ensureAutoWebMemoryOn` 会把设置写回 `true`。
- 现门禁：`if (!isAutoWebMemoryEnabled() && !msg.force) skip` —— 关自动后，带 `force: true` 的 leave flush 仍会写入。

### 6.2 协议

页面 / 面板 → `saved:memoryUpsert` 须带：

```ts
trigger: 'auto' | 'leave_flush' | 'manual_sync'
```

- 保留现有 `captureIntent: 'reopen_backfill'` 的合并语义（勿与 trigger 混用）。
- 关闭自动归档后：
  - 接受：`trigger === 'manual_sync'`
  - 拒绝：`auto`、`leave_flush`、**以及缺少合法 trigger 的旧页面请求**（含 `force: true` 但无合法 trigger）
- `isAutoWebMemoryEnabled` 改为读真实偏好；删除/停用「强制写回 true」。
- 手动同步结果须反映后台**实际接受或跳过**（勿前端假成功）。
- 继续沿用 **local_truth**：本机目录已连接时跳过网页写入（含手动，与现逻辑一致处保持一致并在测试中写明）。

### 6.3 验收

| 场景 | 期望 |
|---|---|
| 浏览 / DOM 变化 | 不自动新增会话 |
| 切标签隐藏 / 关闭页面 | 不自动新增会话 |
| 面板「立即同步」 | 可写入（非 local_truth 时） |
| 收藏 | 不受影响 |
| 既有会话 | 仍可读 |

---

## 7. 测试与已知缺口

| 项 | 状态 |
|---|---|
| 数据源 / 会话身份 / SQLite 解析 / 会话·收藏分离 | 评估时相关测试通过 |
| 增量测试 | 仍匹配旧的 `open(id)` 签名，在进入行为断言前失败 — **P0/P1 前需修测试或适配新签名** |
| 旧目录升级 ×3、浏览器重新授权、真实目录探测耗时 | **仍需实测** |
| 本蓝本 | 只做评估与文档；未改产品代码 |

---

## 8. 明确不做（首版）

- 自定义入口宣称支持任意 `.json` / 导出包 / SQLite
- 无条件 Codex fallback
- 用「新增会话数」对账「计划导入文件数」
- 改 `platform` 充当换归属
- 迁移晚于独立区块上线
- 扫出授权树、任意站 favicon（P3+）
- 将「1–2 秒」写入用户文案（测前）
- P-DOM 与自定义入口强制同一发版火车（可同迭代，验收分离）

---

## 9. 建议开工顺序

1. **P0**：`detectCustomSessionFiles` / `ImportFilePlan`、Codex 显式命中、身份三分离；单测（混合目录、清单对账、冲突/截断）。
2. **P1**：Scheme 存储 + 幂等迁移 + 独立 UI；格式组 / 草稿 / SQLite 导流；旧目录 ×3 与重新授权实测。
3. 修增量相关测试签名，避免假绿/进不了断言。
4. **P-DOM**、**P3** 按独立 PR / 发版推进。
