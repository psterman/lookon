# 论坛 Snapshot 契约

盘点两套 paint 实际消费字段后冻结的统一契约。生产者是各站 adapter（经 `forum-vdir-page.js`），
消费者是侧栏。实现：`src/forum-vdir/forum-snapshot.js` 的 `normalize(snap)`，无 DOM、无 chrome API。

## 盘点结果（2026-12-30）

| 消费者 | 原消费字段 |
|---|---|
| `paintHipdaDataWall` | `hipdaIdentity.{username,loggedIn,avatarUrl}`、`hipdaDataWall.{level,points,onlineMonth,lastVisit}`、无身份时 `threads[].replies` 兜底 |
| `paintV2exHeaderMetrics` | `v2exReference.{avatarUrl,favoriteNodes.length,status[],signInUrl,signStatus,signOutUrl}` |
| `paintV2exReference` / `paintV2exNodeDirectory` | `v2exReference.{tab,nodeIntro,nodeTopics,navigation,parentNodes,relatedNodes,hotNodes,recentNodes,status,favoriteNodes,stats,rss,hotTopics,hotPeriod}`、`context`、`member`、`nodes`、`threads` |
| `paintForumVdirFilters` | `v2exReference.{favoriteNodes,hotNodes}`、`context.{nodeName,nodeTitle}` |
| `ForumContextManager` | `siteId,pageUrl,mode,threads,hipdaIdentity,member,v2exReference.identity` |

结论：数据墙与身份可完全契约化；V2EX 参考面板（节点目录/社区数据）是站点专属视图，
保留 `v2exReference` 原字段，由 capabilities 决定是否渲染，不强行塞进通用契约。

## 契约字段

`normalize(snap)` 在原 snapshot 上补齐（旧字段保留，迁移期双写）：

```js
{
  siteId,            // 注册表 id，legacy 'discuz' -> 'hipda'
  pageKind,          // = mode: list | thread | ...
  identity: { uid, username, avatarUrl, loggedIn } | null,
  wall: {
    metrics: [{ label, value, href? }],   // 数据墙指标，顺序即渲染顺序
    action: { label, href } | null,       // 如 V2EX 签到；HiPDA 为 null
  },
  nav: { groups: [{ label, items: [{ title, url }] }] },
  capabilities,      // 注册表 capabilities，未知站 {}
}
```

规则：

- 未知 `siteId` => `identity:null`、空 metrics/nav，绝不默认成某个论坛。
- 旧 snapshot（storage / 旧 content script）由侧栏 normalize 后再 paint。
- 新站接入 = 注册表条目 + adapter 产出旧字段或直接产出契约字段 + 在
  `forum-snapshot.js` 加一个 contract 分支；侧栏 paint 不再新增站点分支。
- 数据墙渲染已合一：`paintWallMetrics(snap, variant)`，variant 只决定 CSS 类与头像形态。

## 后续

- adapter 封口：page 内站点分支收进 adapter，snapshot 只经契约出站。
- 参考面板在 capabilities 驱动下逐步改读 `nav.groups`，`v2exReference` 最终退役。
