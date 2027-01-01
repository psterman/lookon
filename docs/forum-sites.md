# Lookon 多论坛对接

站点注册表是唯一真源：[`src/forum-vdir/forum-sites.js`](../src/forum-vdir/forum-sites.js)。
background 注册、内容脚本、侧栏路由和设置页都从它派生 hosts / origins /
matches，不再各自写一份域名清单。

## 当前站点

| siteId | engine | hosts | 说明 |
|---|---|---|---|
| `hipda` | `discuz` | hipda.com、4d4y.com | 同一论坛两个域名，共享阅读状态 |
| `v2ex` | `v2ex` | v2ex.com | 节点 / 主题流 / 会员页 |
| `xiaohongshu` | `xiaohongshu` | xiaohongshu.com | 笔记卡片流 |
| `linuxdo` | `discourse` | linux.do | 列表 + JSON 预览；**默认关闭**（`defaultEnabled: false`） |

`discuz` 是旧 snapshot 的 siteId 别名，读取时归一为 `hipda`；新代码只写
`hipda`。engine 表示解析器家族，siteId 表示站点身份，两者不要混用——
将来另一个 Discuz / Discourse 站点会有自己的 siteId、共用对应 engine。

## 状态与开关

- 阅读状态键一律 `siteId:topicId`（`Sites.topicKey`）。裸 tid 和
  `host:tid` 是历史格式，加载时由 `Sites.canonicalTopicKey` 归一；
  裸 tid 归 HiPDA（它写于 V2EX 接入之前）。
- 总开关 `lookon_forum_vdir_enabled` 控制全部论坛；
  `lookon_forum_site_enabled_v1` 是按站覆盖。缺省开启的站点可只写 `false` 停用；
  `defaultEnabled: false` 的站点（如 LinuxDo）必须显式写 `true` 才会启用。
- 内容脚本按启用站点动态注册，manifest 不写静态 `content_scripts`，
  这样关掉开关就是真的不注入。manifest 只保留 `host_permissions`，
  必须覆盖注册表里的全部 origins（有测试守着）。
- 论坛阅读数据是数据域 `forum_reading`（local_only），见
  [lookon-data-domains.md](lookon-data-domains.md)。

## 新增一个论坛

1. 在 `forum-sites.js` 加一条：id、label、engine、hostSuffixes、origins、
   capabilities。
2. 在 `forum-vdir-parse.js` 加适配器：路由识别（list/thread/…）、
   `parsePage` 分支、`getForumAdapter` 返回统一接口
   （`siteId / engine / kind / isThread / isList / capabilities /
   topicIdFromUrl / buildPageUrl / context / parse`）。
3. manifest `host_permissions` 加该站 origins。
4. 设置页加一个 `data-forum-site-enabled="<siteId>"` 开关和站点 tab。
5. 补脱敏样本测试：路由、列表、主题、同 tid 跨站不串、开关关闭零注入。

页面层（`forum-vdir-page.js`）和侧栏只问 adapter / 注册表，
不要再写 `isXxxHost` 分支；站点专属 UI 用 capabilities 判断，
缺字段就隐藏，不要把点赞伪装成引用数之类。
