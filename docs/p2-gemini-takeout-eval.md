# P2.3 — Gemini Takeout vs RPC：是否新增 Takeout 解析器

评估日期：2026-12-12  
范围：对比现有 Gemini **batchexecute RPC 历史导入**（`saved-gemini-api.js` + SW alarms + 面板 `importGeminiHistory`）与 Google **Takeout / Gemini 导出包**的增量价值。本阶段**默认不写解析器**；结论用于是否单开后续任务。

## 现有 RPC 路径（已交付）

| 维度 | 现状 |
|---|---|
| 覆盖 | 登录账号下可分页列出会话（`MaZiqc`），再按需拉正文（`hNvQHb`）；可续接、可 pause、有 rate cool-down |
| 身份 | `externalId` = 去 `c_` 的会话 id，与 `/app/{id}` 一致 |
| 去重 | `importedRemoteUpdatedAt` vs list 的 `discoveredRemoteUpdatedAt`；pending shell → body 队列 |
| 正文 | RPC 解析为 turn 文本；入库时通常标 `contentSource: api`、`contentFormat: markdown`、`completeness: full`（经 integrity gate） |
| 分支 | 以当前可解析 turns 为准；无独立「导出全分支树」模型 |
| 成本 | 依赖打开的 Gemini 页 / 有效 WIZ tokens；易遇 1096 / captcha；长队列靠 alarm 慢爬 |
| 空洞 | 未登录、换号、长期限流、账号侧不可列的归档，RPC 取不到 |

## Takeout 侧（公开形态与预期）

Google Takeout 对 Gemini / Bard 相关导出常见为离线归档（会话元数据 + 正文片段，格式随产品线变动：JSON / HTML 不等）。相对 RPC：

| 维度 | Takeout 相对 RPC |
|---|---|
| 覆盖 | **可能**补上「当前登录 RPC 列不出」或限流期间无法爬完的历史；也可能与当前账号视图不一致（导出时刻快照、产品线更名） |
| 正文格式 | 多为纯文本或轻量 HTML；**不保证**与页内 Markdown / 公式 / 富媒体一致；图片多为外链或未内嵌 |
| 时间戳 | 通常有会话级时间；消息级精度与字段名不稳定 |
| 分支 | 导出多为线性或简化 transcript，**弱于**页内多候选回复 |
| 去重 | 需映射到同一 `normalizeGeminiExternalId`；与 `importedRemoteUpdatedAt` / pending shell 需新规则（导出无 RPC stamp） |
| 成本 | 一次性大文件解析，无 1096；但 UX 要选文件、分块、续接；维护成本高（Google 改导出 schema） |

## 决策门槛（对照计划）

> 仅当 Takeout 能**稳定**补上 RPC 取不到或成本过高的空洞（长期限流、离线归档）时，再单开「Gemini Takeout 解析」。

当前结论：

1. **RPC 已覆盖「在线可列会话」的主路径**，且已有 resume / pause / shell 队列；产品优先应完善 RPC UX（限流说明、主动 Pause、进度可信），而不是并行再造一套文件解析。
2. Takeout **不能稳定证明**在格式与身份上优于 RPC 正文（Markdown / 公式 / 分支）；更多是灾难恢复或离线补洞工具。
3. ChatGPT 官方 `conversations.json` 与 Gemini Takeout **不是同一里程碑**（P2.2 已单独交付 ChatGPT 导出）。

## 结论

**本阶段不新增 Gemini Takeout 解析器。**

建议后续（可选、非阻塞）：

- 继续打磨 RPC 导入：面板 Pause、rate_exhausted 文案、零进度 cool-down 可观测性。
- 若用户报告「RPC 永久列不出的大批归档」且能提供稳定 Takeout 样例，再单独立项：schema 固定 → 分块导入 → 与 `importedRemoteUpdatedAt` 去重协议。

实验笔记：未在本仓库内检入真实 Takeout 用户数据；对比基于现有 RPC 实现与公开导出形态。有样例后再复核「覆盖空洞」是否成立。
