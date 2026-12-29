# 过目 Lookon · 本机保管域

代码真源：[`src/sync/lookon-data-domains.js`](../src/sync/lookon-data-domains.js)。

门户「同步」按下列域对齐插件侧栏，**不以传输状态（待入库/已入库）做一级导航**。

## 四组

| 组 | 域 id | syncPolicy | 说明 |
|----|-------|------------|------|
| **content** | `clips` | `reading_library` | 加入过目队列 |
| | `bookmarks` | `reading_library` | AI 目录收藏 |
| | `memory` | `encrypted_vault` | 完整会话；禁止灌阅读库明文 |
| | `forum_reading` | `local_only` | 论坛已读/续读/收藏，按 `siteId:topicId` 分区 |
| **channels** | `providers` | `metadata_only` | 已开通通道；**凭据 never** |
| | `web_agents` | `metadata_only` | 网页 Agent 源元数据 |
| | `local_agents` | `local_only` | 本机文件夹句柄 |
| **org** | `folders` | `reading_library` | 收藏文件夹（随 bookmarks） |
| | `platform_filters` | `local_only` | 侧栏平台筛选 ≠ 站端 tag_packs |
| **rules** | `portal_link` / `clip_routing` / `reading_behavior` / `templates` | 多为 `local_only` | 行为开关与模板 |

## 与过目站的边界

- 过目站 **`tag_packs`** = 站端内容供给分类，**不是**插件 `folders`。
- 剪藏栏目映射走 **`clip_routing`**（站→扩展推送），归规则域。
- 桥：`domains_inventory`（只读盘点）、`domain_export`（按域导出）。

## 密钥黑名单

见模块内 `SECRET_STORAGE_KEYS` / `SECRET_FIELD_NAMES`；任何导出须经 `stripSecrets`。
