# Gemini RPC Phase 0 探针实记

> 状态：**2026-11-30 已在登录账号实测**（GAIA `S06Grb` / 邮箱 `oPEP7c`）。  
> Phase 0 门禁：**通过（带限流备注）**。Phase 1–3 已落地：`saved-gemini-api.js`、durable `importGeminiRpcHistoryBatch`、面板「导入历史」。  
> 跨账号 id 唯一性仍 **unverified** → 记录带 `accountKey`。

## 怎么跑

1. 打开并登录 https://gemini.google.com/app  
2. Console 粘贴 [`scripts/gemini-rpc-probe.js`](../scripts/gemini-rpc-probe.js)  
3. `await LookonGeminiProbe.run({ maxListPages: 50, bodySamples: 3 })`

## 门禁结果

| 项 | 通过条件 | 实测 |
|---|---|---|
| 列表翻到底 | 游标分页可用；`cursor_empty` 或可识别限流后可续 | **分页 OK**；pageSize=20 连续约 27 页后 `BardErrorInfo 1096`「无法加载对话。请重试」→ **须暂停退避，不得当完成** |
| 长对话正文 | RPC 分页；排除 parse_fail / repeat_cursor / page_cap | **PASS**：pageSize=5 可多页；pageSize=100 常一页收齐；同会话 turn 数一致 |
| 稳定 ID | turn `r_*`；重复请求 overlap | **PASS** |
| 账号键 | 稳定 `accountKey` | **PASS**：`S06Grb`（GAIA 数字）优先，`oPEP7c`（邮箱）次之 |
| 跨账号 id | A/B 碰撞 | **unverified** → 记录必须带 `accountKey` |

## 确认的协议形状

- Endpoint: `POST /_/BardChatUi/data/batchexecute?rpcids=…&bl=&f.sid=&rt=c` + `f.req` / `at=SNlM0e`
- **List `MaZiqc`**: payload `[pageSize, cursor|null, [0,null,1]]`（置顶 `[1,null,1]` 本账号为空）
  - inner: `[?, cursor|null, rows[]]`；row`[0]=c_{hex}`, `[1]=title`, `[5]=[sec,ns]`
- **Body `hNvQHb`**: payload `["c_{id}", pageSize, cursor, 1, [0], [4], null, 1]`
  - inner: `[turns[], cursor|null, …]`；turn 最新在前；`turn[0]=[cid,rid]`，用户 `turn[2][0][0]`，助手 `turn[3][0][0][1][0]`，时间 `turn[4]=[sec,ns]`
- **externalId**：去 `c_` 前缀，对齐 `/app/{id}`；RPC 仍用 `c_{id}`
- **1096**：`wrb.fr` 的 payload 槽为 `null`，错误在 entry 后续 BardErrorInfo → `retryable`，任务应 pause 而非标 done

## 实测摘要（脱敏）

```json
{
  "at": "2026-11-30",
  "passPhase0Gate": true,
  "gate": {
    "listPaginate": true,
    "listToEndNeedsBackoff": true,
    "bodyPagingOk": true,
    "accountKeyFound": true,
    "crossAccountIdUniqueness": "unverified"
  },
  "accountKeyPreferred": "S06Grb",
  "accountKeyAlt": "oPEP7c",
  "list": {
    "pageSize20_before_1096": { "pages": 27, "count": 520, "stop": "bard_1096" },
    "note": "枚举条数≠账号全量承诺；产品文案用发现/导入/待重试"
  },
  "bodies": {
    "short": { "turns": 1, "complete": true },
    "multi_pageSize5": { "id": "d9394b…", "pages": 3, "turns": 12, "stop": "cursor_empty" },
    "same_pageSize100": { "turns": 12, "pages": 1 }
  },
  "rpcIdsConfirmed": { "list": "MaZiqc", "body": "hNvQHb" }
}
```

## 解析模块

- [`saved-gemini-api.js`](../saved-gemini-api.js) — 含 `extractBardError` / `assertBodyIntegrity` / 仅认 `importedRemoteUpdatedAt` 的 filter
- [`test-saved-gemini-api.mjs`](../test-saved-gemini-api.mjs)

## 产品文案

> 已发现 N 个会话，已导入 M 个，K 个待重试。
