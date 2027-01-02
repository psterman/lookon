# Lookon 论坛扩展方案 · Linux.do 首站

基线为 main 6f40e91a（manifest 0.11.62）。目标是让用户在 Linux.do 列表原位扫帖，选中值得读的讨论后直达目标回复，返回时保留列表位置。第二个验证站点为 V2EX。

**进度（2027-01-01）**：A+B 批（注册表默认关、列表 DOM、`/t/{id}.json` 预览、设置页启用）已落地；C 批长帖楼层轨未做。实现走现有 `getForumAdapter` / `engine: 'discourse'`，未拆独立 `adapters/` 目录。

## 1. 交互与范围

| 场景 | 首批交付 | 异常与边界 |
|---|---|---|
| 首页、最新、热门、分类 | 从已渲染的主题行生成目录。原站追加行时按主题 ID 去重，保留当前焦点。展示分类、作者、回复数及可用的未读信息 | 没有可靠作者时隐藏作者，不能用最后回复者代替。标签、搜索、私信和个人页先不接管 |
| 快速扫帖 | 沿用侧栏、光点轨道和 J/K、Space、Enter、Esc。悬停 250 ms 后取首帖摘要和最多 3 条有赞回复。Space 固定，Enter 打开主题，Esc 退出预览 | 显示「已加载回复中获赞较多」。无点赞数据时只显示正文。原站标题点击、修饰键、中键保持原样 |
| 打开长帖 | 轨道列出已加载楼层，显示楼层号、楼主、获赞、直接回复对象。点击已有楼层滚动，未挂载楼层使用原站永久链接 | 不生成虚假页码。无权访问、已删除、楼层缺失时提示并保留原帖入口 |
| 精读与返回 | 在目录中切换「只看楼主」，显示父回复和「返回刚才楼层」。原站正文保留。返回列表时按主题 ID 恢复焦点和相对偏移 | 目标行尚未加载时等待原站渲染，不循环拉取整站。回退时以原站已恢复位置为先 |
| 阅读记录 | S 收藏、I 忽略，均仅写本地。显式楼层链接优先，其次用户主动选择的续读位置，再其次站点提供的未读入口 | 悬停、预取、程序定位不写已读。不向原站主动上报阅读时长，不同步站点收藏 |

**首个可试用版本**只交付列表、预览、打开原帖、本地标记与返回。第二批增加长帖定位、父回复、续读和只看楼主。完整回复树、整帖热评、多帖分屏、收藏中心、原站写操作和视频解析另立需求。首版图片保留原帖入口。

## 2. 改动边界

沿用现有浏览器扩展、经典内容脚本和消息通道。后台只管理授权、脚本和来源路由，站点请求留在对应内容脚本。首批禁止大规模移动旧文件。

| 文件 | 修改 |
|---|---|
| 新增 src/forum-vdir/forum-sites.js | 无 DOM 依赖的站点表，提供 siteId、精确主机、授权范围、脚本 ID、能力标志。后台、侧栏和经典脚本使用同一份数据。只注册现有两组站点，禁止按网页特征自动授权任意域名 |
| src/forum-vdir/forum-vdir-background.js、background.js | 替换 MATCHES、已开标签补注入、来源回退及 background.js 约 7206 行的域名判断。每站独立注册，启动时核对已注册脚本。停用时卸载轨道、监听器和在途任务。保留旧注册 ID 或显式清退，避免重复挂载 |
| src/ui/sidepanel.js、sidepanel.html、_locales、manifest.json | 统一约 12485、12573 行两组站点列表。论坛总开关下按站独立启用。老用户保留 HiPDA 状态，Linux.do 默认关。复用现有可选 HTTPS 范围，仅按用户操作请求 https://linux.do/*，已有广泛授权也必须检查站点开关。拒绝或撤权不影响其他站 |
| 新增 adapters/discuz.js、adapters/discourse.js | 前者包装原 Parse、分页和跳转，保留 GBK、搜索和评分。后者解析路由、列表 DOM、主题 JSON、楼层链接及直接回复关系。加载顺序为站点表、原解析器、适配器、页面入口，检查所有补注入路径 |
| forum-vdir-page.js | isVdirUrl、模式检测、mount、loadMoreThreads、预览、jumpToThread 与 buildSnapshotPayload 通过适配器取数据。Discuz 专用的缩进、引用角标、评分、回帖和个人操作仅在该站运行 |
| forum-vdir-preview.js、forum-vdir-core.js | 保留调度、缓存和本地状态。核查所有仅按 tid 的缓存、已读及回复映射。旧站保留原键，新站按站点、账号和主题隔离。未知账号只保留会话状态 |
| forum-vdir-panel.js、forum-vdir-rail.js | 延用现有渲染和键盘入口。由能力标志控制页码、坟帖、评分、加友和短消息等。缺字段隐藏，不将点赞伪装成引用数 |

### 最小适配接口

~~~js
match(url)                             // null 或 { mode, routeKey, topicId?, targetFloor? }
readList(document)                     // 当前可见列表及原站已加载行
loadPreview(topic, { signal })         // 兼容现有 preview pack
readThread(document, route)            // 当前挂载的楼层
loadMore({ cursor, direction, signal }) // { items, cursor, hasMore }，可选
locate({ topicId, pid, floor })        // 滚动或站内永久链接
~~~

保留现有快照中的 sourceId、rev、mode、threads、tid、pid、floor 等字段。新增 siteId、routeEpoch、capabilities 和可选 continuation。旧快照缺字段时走原有 Discuz 分支。第一批只抽出实际用到的接口，不提前实现 V2EX。

## 3. Linux.do 数据流与失效保护

1. 列表优先读取 DOM，使用主题链接和行数据确定 ID。兼容 /t/slug/123/45 与 /t/123/45。采用 URL 解析和同源白名单，排除私信路由与非主题链接。首页按实际渲染内容判断。
2. 用户聚焦后按需请求同源 /t/{id}.json，使用现有串行调度、取消和相同主题请求合并。首批只取首个数据包。首帖缺失时显示「打开原帖」，不把第一条可见回复作为首帖。默认纯文本摘要，任何站点返回的 HTML 不直接插入扩展页面。
3. 第二批使用 post_stream.stream 对照 post_stream.posts，按缺少的 ID 小批量补取。id 转字符串 pid，post_number 映射 floor，reply_to_post_number 单独记录父楼层。不能用数组下标推算楼层，也不能用 PID 拼楼层链接。父楼层缺失先展示引用入口，禁止递归拉全树。
4. 主题切换或列表筛选变化递增 routeEpoch，取消旧请求、断开旧观察器并清空旧预览。仅同一主题内滚动造成的楼层 URL 变化不重建。监听前进后退和主容器更新，复用页面已有 URL 检查。原站快捷键优先，只有目录有焦点或预览固定时接管，输入区和编辑器始终放行。
5. 后台按发送方 tabId 绑定 sourceId。快照和 preview-patch 同时校验来源、站点和路由代次，拒绝过期更新。指定来源失效时提示重新选择，不回退到其他论坛标签。账号切换清理缓存，正文只存在当前会话内存。
6. 401/403、非 JSON 或验证页面停止自动请求，保留原站链接。429 按 Retry-After 暂停，无有效值时先暂停 60 秒。失败仅手动重试。无主动批量预读。预览是否影响原站未读数必须用实站对照验证，若有副作用则改成显式点击加载。

## 4. 分批交付与验收

| 变更 | 可验收结果 | 回滚方式 |
|---|---|---|
| A 基线与站点表 | 独立处理 main 上视频权限与测试期望不符的问题，先确认权限意图。原有五组测试全绿，旧站搜索、续读、GBK、预览与跨页热评无回退。站点关闭时零注入、零请求 | 保留旧站注册路径，按提交回退 |
| B Linux.do 列表试用 | 新增脱敏列表、主题 JSON 及权限失败样本。连续快速切换 20 个主题，无错帖、无过期回填，同一时刻最多 1 个预览请求。两站同 tid、两个 Linux.do 标签不串帖。拒绝授权和撤权均能恢复 | 关闭 Linux.do 开关并注销该站脚本 |
| C 长帖与恢复 | 覆盖非连续楼层、缺父楼层、返回列表、直接链接、楼主筛选、账号切换和 SPA 连续切换。长帖首次打开不拉完整正文。实站对照验证未读状态和快捷键 | 单独关闭楼层增强，保留列表预览 |
| D V2EX 验证 | 用节点列表、主题附言、回复分页样本验证接口。无需修改通用 UI 即可显示列表与预览，无法确定的 @ 关系不生成父子树 | 维持站点未注册 |

自动化入口为 PowerShell 的 node --test (Get-ChildItem tests/test-forum*.mjs).FullName。新增 tests/test-forum-sites.mjs、test-forum-discourse.mjs、test-forum-routing.mjs。实站验收分别记录未登录、已登录、受限内容和限流模拟结果，样本不保留账号、令牌及私密正文。

## 5. 参考实现与引入条件

- [LinuxDo 增强阅读](https://github.com/fashionzzZ/linuxdo-read-script) 优先核对 resolveTargetPostNumber、fetchPosts、standardTopicToNestedTree。先以脱敏样本验证输入输出，再决定是否移植 MIT 纯函数。排除读时上报、全局事件拦截和账号写操作。
- [Ultimate](https://github.com/jzcangshu/linuxdo-ultimate) 参考楼主过滤和会话恢复。[LinuxDo Scripts](https://github.com/anghunk/linuxdo-scripts) 参考多站点配置，项目已停止主动维护。
- [Discourse 分段读取说明](https://meta.discourse.org/t/fetch-all-posts-from-a-topic-using-the-api/260886) 用于核对数据语义。Linux.do 实际字段、权限和副作用以实站样本为准。
- 如引入代码，在变更中记录仓库、提交、文件、修改内容及许可，保留适用的版权和许可声明，核对依赖与 NOTICE。无需引入整套油猴运行环境。未确认许可的项目仅参考交互。

> 2027-01-01 实机验：linux.do host 临时改回必选 host_permissions；发商店前必须改回 optional 并补授权入口，否则更新禁用。标签卡片侧边栏已落地（手风琴、每卡最热5帖、展开低频拉 /tag/<slug>.json）。
