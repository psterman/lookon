# 热点双路线：V2EX 公开 / 4D4Y 个人

热点纳入，但两站路线分开，合规边界做进结构（注册表能力 + 简报模块），不靠文案自觉。

| | V2EX | 4D4Y / HiPDA |
|---|---|---|
| 能力标记 | `hotSource: 'public-api'` | `hotSource: 'personal'` |
| 数据来源 | 官方公开 API（`/api/topics/hot.json`） | 用户自己登录态下当前页已可见的版块热帖快照 |
| 简报范围 | 公开简报，可分享（复制分享文本） | 个人简报，仅本地，`shareText()` 直接拒绝 |
| 增量追踪 | 本地基线（tid→回复数），新进/上升计数 | 同左，仅本地 |
| 红线 | 遵守 API 频率与条款 | 不绕权限、不高频抓取、不做公开聚合分发、无后台抓取 |

实现：`src/forum-vdir/forum-hot.js` 纯函数 `briefing(rows,{hotSource,prev})`；
侧栏 `paintHotBrief` 只消费已渲染快照行，基线存 `lookon_hot_brief_v1`（按 siteId 隔离，10 分钟节流写）。
与 BYOK 口径一致：用户数据留在用户本地，公开数据才可公开使用。
