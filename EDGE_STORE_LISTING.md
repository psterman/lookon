# Microsoft Edge Add-ons 上架文案 · 过目

与 Chrome 同源包（`node scripts/package-lookon-store.mjs --edge`）。Partner Center **只认**包内 `_locales` + `default_locale` + manifest 的 `__MSG_*__`；硬编码中文不会被识别成中文软件。

- 版本：`0.11.69`（与 `manifest.json` / Chrome 文案一致）
- 打包：`node scripts/package-lookon-store.mjs --edge` → `artifacts/lookon-edge-store/lookon-edge-0.11.69.zip`
- 上传：https://partner.microsoft.com/dashboard/microsoftedge
- 隐私政策：`https://www.onetone.app/lookon-privacy.html`
- Chrome 文案对照：[`STORE_LISTING.md`](STORE_LISTING.md)
- 隐私权填写：[`CHROME_PRIVACY_DASHBOARD.md`](CHROME_PRIVACY_DASHBOARD.md)（权限理由可复用）

## 语言检测核对（上传后）

1. Packages 上传新 zip（旧包改下拉通常无效）
2. Store Listings 应出现 **Chinese (Simplified) / 中文（简体）**（因 `default_locale: zh_CN`）
3. 若同时有 English：可 Remove，或补全英文详情；主推中文时以简体中文行为 Complete
4. Name / short description 只读，来自 manifest / `_locales`；改名需改包再传

## 名称（来自包，勿在后台硬改）

- 扩展名：`过目`（`extName`）
- short_name：`过目`
- 英文名：Lookon（`_locales/en`）
- 简介：`AI阅读助手：读懂网页，记住并找回你和AI一起读过、问过的内容。`

## 功能更新清单（简要 · 与 Chrome 同口径）

```
0.11.69
• V2EX 帖内侧栏可直接播放嵌入的 YouTube，优先走本机 Referer 改写内嵌，避免点播放闪一下又停
• 不再请求 V2EX /api/topics/show.json，减轻 Cloudflare IP 封禁与预览/播放连环失败
• 继续沿用侧栏直连嵌入优先、中间页仅作失败回退的播放链路

0.11.68
• 修复侧栏 YouTube 视频点「播放」无反应，播放中不再被目录刷新或中间页超时打断
• 帖内楼层与悬浮卡片只在第一楼展示热门评论，后面楼层只保留该用户回复
• 悬浮目录按作者搜帖可直接搜索该用户发过的帖子

0.11.67
• 小红书接入论坛虚拟目录：信息流／笔记侧栏浏览，赞评藏数据墙与无水印下载
• 打开笔记时搜索／到顶不挡画面，数据墙竖排靠右；去掉绿色下载进度条
• 图文笔记工具栏增加上一张／下一张与张数指示，便于多图切换

0.11.66
- V2EX 帖子列表卡片默认展开正文与已抓取的热门回复
- 悬浮目录无需先点击预览即可查看热门回复

0.11.65
- V2EX 悬浮卡片默认显示正文预览，并保留可见的预览按钮
- 预览按钮可固定卡片并查看热门回复

0.11.64
- 修复 V2EX 帖子列表作者探针，补齐用户名、会员资料和浏览数传递
- 优化 4d4y 发帖数级别与论坛预览卡片布局
- 预览卡片增加预览、忽略与原生 V2EX 隐藏按钮联动
- 论坛节点、最后回复者和会员资料支持链接化展示

0.11.63
- V2EX 节点和主题流接入侧边栏，支持收藏节点、热门节点、帖子摘要与回复浏览。
- 4d4y 与 V2EX 使用独立数据墙，切换页面时同步当前论坛，修复旧页面数据混入。
- 4d4y 帖子顶部显示原帖标题，阅读时下滑收起工具栏和数据卡片，上滑恢复。
- V2EX 登录状态下读取收藏节点，4d4y 展示当前用户的核心资料。

0.11.62
• 论坛帖内／侧栏：抖音／YouTube／B站／小红书可内嵌播放；抖音走直链解析，避免 open.douyin unknown_type，同帖去重
• 论坛目录搜索后可「返回帖子」；加友／发短消息移到用户名旁（Discuz 样式图标）
• 浮动搜索／回顶按钮；窄栏操作按钮可换行

0.11.61
• 论坛虚拟目录：帖子正文／热评异步预览（侧栏与页内光点轨），串行拉取＋缓存，避免卡顿
• 论坛源标签页定位：侧栏请求转发到正确的论坛页，不再只靠最后聚焦标签
• 会话收藏目录：悬停轻开可移开关闭，点击／拖扫才固定，避免右缘误触粘住

0.11.60
• HiPDA／4d4y 论坛虚拟目录：侧栏浏览版块与楼层，过滤／跳转／续读轨迹可控
• 侧栏空间优化：过滤图标化、滚动藏工具栏、j/k 切换；临时点评论不再改写续读书签
• 页面轨迹条：回版块／回楼主／返回引用／续读／清除进度

0.11.59
• 修复 YouTube 字幕拉取失败（empty_or_html）：优先走原生 get_panel 文字记录接口
• 页内字幕目录光点轨在字幕恢复后可正常显示

0.11.58
• 修复 Windows Codex「立即同步」因 voidCopyPathHint 未定义而失败
• 更换 sessions 目录不再误报未匹配；识别 rollout-*.jsonl.zst

0.11.57
• 修复商店 ZIP：改用规范正斜杠路径条目，避免 Edge 安装后报「This extension may have been corrupted」
• 打包脚本不再使用 PowerShell Compress-Archive（Windows 会写出反斜杠）

0.11.56
• 管理 AI：点「立即同步」不再误滚到「添加 AI」；Windows 本机源同步时复制路径，并在按钮旁提示去选择器地址栏粘贴
• 自定义 JSONL 图标与 Codex 区分；连接引导「选择文件夹」改为实心主按钮，路径提示改为非按钮样式
• Agent ⋯ 菜单精简：隐藏复制路径／手动导入／重命名；保留更换目录、ChatGPT 导出、断开连接等
• Hero「更新」不弹文件夹选择器；Windows 本地目录优先兼容选择器，避开「含有系统文件」
• 视频字幕目录软上限提高，长课时不再被过早截断

0.11.55
• ChatGPT `/dots/` 会话页：可显示悬浮球与绿色 AI 目录
• 从 Dots token（`hash~hash`）解析会话 UUID，并多 ID 尝试拉取 outline
• 加强 DOM 轮次兜底配对；目录仍空时控制台输出诊断信息

0.11.54
• WorkBuddy / 本地 JSONL：Windows 优先兼容选目录，避开「含有系统文件」无法打开
• 双通道 agent 在「本地同步」列表也可导入；CodeBuddy 明确仅 CLI ~/.codebuddy/projects
• 本地导入演示补编号步骤；我的 Agent 卡片居中，大图标+名称可点打开网页
• 划词工具栏支持「加入模板」

0.11.53
• 自定义会话方案：选 JSONL → 自动识别格式 → 确认后再导入；未知格式可存草稿
• 本地同步添加页：默认预设产品，尾部提供自定义文件/目录识别
• 管理页去掉「网页 DOM → 会话」说明块，减少干扰

0.11.52
• 会话正文保真：同身份择优升级，纯文本可被 Markdown/API 正文补全，不重复不降级
• 重开对话自然补全：打开过的页可升级旧纯文本；full 会话不再误拦 web merge
• 支持导入 ChatGPT 官方导出（conversations.json / ZIP），可中断续接
• 页面采集 DOM→Markdown，公式 KaTeX 按需渲染；搜索文本更完整

0.11.51
• 修复扩展重载/更新后点工具栏侧栏打不开：清掉僵尸壳后再 open
• 自定义 OpenAI 兼容通道：主流预设、品牌图标、按界面语言切换分组顺序
• 多模型通道打开时自动展开并显示当前模型，便于切换

0.11.50
• 字幕 tip：左侧改为处理台，勾选/收藏材料不被播放跟读覆盖
• 复制／提问／收藏／删除／模板改右键菜单；去掉「提问已选」
• 查看／选择／工具菜单配图标；跟随／暂停外置；悬停目录自动暂停跟读
• 「可见」改为附近快速多选；多选在字幕推送后按时间轴保留
• 「时间戳」改为收藏片段弹窗：高亮对应句、入处理台并写入收藏夹（带 t= 跳转）

0.11.49
• 字幕 tip：左侧改为处理台，勾选/收藏材料不被播放跟读覆盖
• 复制／提问／收藏／删除／模板改右键菜单；去掉「提问已选」
• 查看／选择／工具菜单配图标；跟随／暂停外置；悬停目录自动暂停跟读
• 「可见」改为附近快速多选；多选在字幕推送后按时间轴保留
• 「时间戳」改为收藏片段弹窗：高亮对应句、入处理台并写入收藏夹（带 t= 跳转）

0.11.48
• 修复右键菜单 duplicate id（lookon_page_interpret / sel_*）：串行 rebuild，并等待 create 回调
• 消除 Unchecked runtime.lastError: Cannot create item with duplicate id

0.11.47
• 修复 sidepanel.html 中文被写成 U+FFFD（自 0.11.41）：Edge 侧栏乱码与「脚本未加载」
• ES module 去掉 ?v= 缓存戳，避免 Edge 模块图解析失败
• 回归：test-sidepanel-html-encoding / test-sidepanel-toggle

0.11.46
• 修复工具栏图标无法再次打开侧栏：关闭后僵尸 port 误判已打开，toggle 只走 close
• Alt+K 改为在用户手势回合内打开，避免 await 丢手势

0.11.45
• 字幕 tip：改为查看 / 选择 / 工具分类菜单（类 Mac 顶栏），外围只留提问已选
• 视频页右侧目录绿点 / 长条与侧栏 AI 目录一致，跟随设置 railMark
• 侧栏字幕摘要：目录开关有标签；自动整理改为清晰按钮
• 悬浮球菜单上翻时自动翻到下方并夹紧视口
• Google / Gemini 整理 JSON 在聊天中渲染为章节，不再落成代码块

0.11.43
• 悬浮球：拖动时关边缘吸附 + window 捕获 pointer，贴边/压球仍可拖
• 侧栏目录 tip：补 AI 正文预览；去掉原生 title，避免叠系统白条
• 输入框：已关闭 sheet / 记忆面板不再抢 #q 焦点
• 流式光标：CSS \258C，不再双 ??；发布脚本 scripts/release.mjs

0.11.42
• 会话记忆：「选 AI」多选筛选；紧凑日期范围；本机连接引导重排（含 Marvis 按体积找库）
• 设置「对话」页可提示新版本（onetone 公告 JSON）
• 说明：本机 Gemini（Chrome Built-in AI）仅 Google Chrome 展示；Edge 通道列表不下发
• 权限：新增 www.onetone.app（公告纯数据，无远程代码）
```

## 详细描述（中文 · 粘贴到 Store Listings → Chinese Simplified）

要求：250–10,000 字符。下列稿可直接粘贴。

```
过目（Lookon）是 Microsoft Edge 里的 AI 阅读助手：侧栏常驻解读网页，可选开启划词工具栏与页面悬浮球；在支持的 AI 对话站还能用 AI 目录整理回答，并把会话记忆与单条收藏保存在本机。

读长文、文档、新闻、技术帖时，不必再复制全文去聊天框。点开右侧「过目」侧栏，即可总结当前页、提炼要点、通俗讲解、译成中文，或针对页面内容追问。需要更快入口时，再到设置打开划词工具栏或悬浮球——默认都关闭，不打扰浏览。

【为什么值得安装】
• 更快抓重点：复杂长文先变要点，再决定要不要精读
• 入口随手：侧栏解读；可选划词译 / 通俗讲 / 追问；可选页面悬浮球一键总结、翻译、框选截图提问
• 对话页也好用：在 Kimi / ChatGPT / Gemini / Claude / DeepSeek / 豆包 / 元宝 / WorkBuddy / MiniMax / Qwen / Perplexity 等页面，可用 AI 目录浏览回答并收藏、复制、再问；可选将会话快照保存在本机
• 本机客户端导入（11 源）：可授权目录／数据库导入 Codex、Claude Code、WorkBuddy、CodeBuddy、DeepSeek Harness、MiniMax、Qwen Code、Cursor、Marvis、OpenCode、Orca 等（增量同步，只读不改原文件）
• 视频学习：B 站 / YouTube / TED / Khan Academy 字幕搜索跳播、时间戳笔记与导出
• 更少配置：Kilo / Pollinations 公共通道一键启用，免填 API Key；也可登录 Kimi、WorkBuddy（CodeBuddy）、小浣熊、OpenCode Zen 等自选通道并切换模型
• 更可控：悬浮球、划词工具栏、跟随解读、Jina 抽取、公共通道备用、过目站联动等增强项默认关闭，需你主动开启并确认；发送前可确认通道／内容范围／存储位置
• 更安心：扩展无自建服务器、无统计埋点；通道凭据与会话记忆保存在本机扩展存储；页面正文与提示仅在你解读／提问（或开启跟随解读）时发往你选定的第三方 AI 通道

【怎么开始】
1. 点工具栏图标（或 Alt+K），打开右侧「过目」侧栏
2. 选 Kilo / 波利公共并「一键启用」，或按提示扫码 / 登录其他通道
3. 打开要读的网页，在侧栏点「总结 / 要点 / 通俗讲 / 译成中文」或底部追问；也可用右键「用过目解读此页」，或快捷键 Alt+S 总结、Alt+T 翻译
4. 打开已适配对话站的具体会话页，可自动出现 AI 目录；跨会话搜索请到侧栏「会话记忆」
5. 可选：在「管理 AI」连接本机 Agent 文件夹或数据库；需要更快入口时再开划词工具栏或悬浮球；需要切页自动解读时再开「跟随解读」

【你会用到的能力】
• 当前页解读：总结、要点、通俗讲、中译，以及自由追问；回复可本机朗读
• 划词工具栏（默认关）：选中文字后出现工具条，可翻译、通俗讲、追问或填入自定义模板
• 页面悬浮球（默认关）：网页角标可拖动；悬停出总结／翻译／框选截图／提问等；单击打开侧栏；对话页可进「AI 目录」
• AI 目录与会话记忆：在支持的对话页整理回答时间轴；单条收藏与会话快照保存在本机，可相关度搜索、筛选与导出（可推 Obsidian）；可选同步 Claude / Gemini 网页历史；可选连接本机 Agent／客户端会话源
• 字幕学习轨：B 站 / YouTube / TED / Khan 页内检索、笔记与导出
• 多通道切换；公共通道可选手动开启「自动备用」（启用后：Kilo 失败/超时时串行回落到 Pollinations，正文/提示可能发往 Pollinations）
• 可选：过目阅读器联动与「加入过目」剪藏（默认关闭）；可选 Jina 提取公开页正文（默认关闭）

【隐私与数据（审核与用户请读）】
单一用途：帮助用户用自选 AI 服务阅读与理解网页内容（侧栏解读、可选划词／悬浮球快捷、对话页 AI 目录与本机会话记忆／收藏）；剪藏与过目站联动用于保存和继续阅读相关文章。

• 扩展没有自建服务器，不向开发者发送 AI 解读用的页面正文；无统计、无埋点、无遥测
• 启用任何通道之前，不会把页面内容发到网络做 AI 解读
• 手动解读、右键／快捷键解读、划词或悬浮球提问，或你开启「跟随解读」并确认后，相关正文／选区与提示会发送给你选择的第三方 AI 服务；启用公共备用后，相关内容还可能发往 Pollinations
• 会话记忆与单条收藏默认留在本机；你主动同步 Claude / Gemini 网页历史时，扩展使用已登录会话从对应站点拉取对话到本机
• 关闭侧栏会停止侧栏跟随读取，但不等同于关闭过目站联动；关闭悬浮球／划词工具栏即停止对应页面注入
• 通道凭据与收藏保存在本机；登录／鉴权／刷新时会将必要凭据发往对应通道服务
• 隐私政策：https://www.onetone.app/lookon-privacy.html
• 源码 Apache-2.0 开源；官方发行渠道为 Chrome / Edge 商店与 GitHub 仓库 psterman/lookon

【权限说明】
• 网站数据权限：用于读取当前页正文或选区以完成总结／解读／划词提问，以及在支持的对话站注入 AI 目录／会话快照脚本。可选全站 HTTPS 权限默认不授予
• tabs / scripting / storage / unlimitedStorage / sidePanel / activeTab / contextMenus / alarms / declarativeNetRequestWithHostAccess：均服务于上述单一用途

【关于公共通道】
Kilo 与 Pollinations 是第三方免费公共通道，不是过目提供的服务，也不是 Kimi 会员；适合快速试用。长期使用建议登录自己的 Kimi / CodeBuddy / OpenCode 账号。
当前版本不在通道列表下发本机 Gemini（Chrome Built-in AI）。
```

## 英文描述（可选 · English listing）

```
Lookon is an AI reading assistant for Microsoft Edge: a side panel for page interpretation, plus optional selection toolbar and floating button; on supported chat sites, an AI catalog and local session memory help you browse and save answers.

When reading long articles, docs, news, or technical posts, you no longer need to copy the whole page into a chat box. Open the Lookon side panel to summarize, extract key points, explain in plain language, translate, or ask follow-ups. Want faster entry points? Turn on the selection toolbar or page floating button in Settings — both are off by default.

Why install
• Faster skimming: turn dense pages into points before deep reading
• Handy entry points: side panel; optional selection translate / explain / ask; optional floating button for summarize, translate, and region screenshot ask
• Better on chat sites: on Kimi / ChatGPT / Gemini / Claude / DeepSeek / Doubao / Yuanbao / WorkBuddy / MiniMax / Qwen / Perplexity, use AI catalog and optional local session snapshots; bookmark a reply, copy, or ask again
• Local client import (11 sources): optionally import Codex / Claude Code / WorkBuddy / CodeBuddy / Cursor / Marvis / OpenCode / Orca / and similar folders or DBs (incremental, read-only; content stays on device)
• Video study rails on Bilibili / YouTube / TED / Khan Academy
• Less setup: enable Kilo / Pollinations public channels in one click (no API key); or sign in to Kimi, WorkBuddy (CodeBuddy), Raccoon, OpenCode Zen, and switch models
• More control: floating button, selection toolbar, follow-along, Jina extract, public fallback, and Lookon site sync stay off until you enable and confirm; optional pre-send privacy confirm
• Privacy-minded: no first-party server or analytics; credentials and session memory stay in local extension storage; page text and prompts are sent only when you interpret / ask (or enable follow-along) to the AI channel you chose

Getting started
1. Click the toolbar icon (or Alt+K) to open the Lookon side panel
2. Enable a public channel, or sign in as prompted
3. Open a page, then Summarize / Key points / Explain / Translate, or ask below; or use the context menu / Alt+S / Alt+T
4. Optionally enable Selection toolbar or Page floating button; on chat sites, use AI catalog / session memory
5. Turn on follow-along in Settings only if you want auto interpret on navigation

Privacy
Single purpose: help users read and understand web pages with their chosen AI service (side-panel interpret, optional selection / floating shortcuts, AI catalog and local session memory on supported chat sites); optional clipping / Lookon site sync for saving and continued reading.
• No developer-operated AI backend; no telemetry
• Page content is not sent for AI until a channel is used
• Privacy policy: https://www.onetone.app/lookon-privacy.html
Built-in on-device Gemini is not listed in the channel picker in this release.
```

## 搜索词（中文 · ≤7 条，合计约 ≤21 词）

建议：

1. 过目
2. AI阅读
3. 网页总结
4. 划词翻译
5. 悬浮球
6. Lookon
7. AI目录

## 单一用途（Privacy / 用途说明）

```text
过目是一款帮助用户阅读与理解网页的 Edge 扩展。用户可在侧栏对网页执行总结、要点提炼、通俗讲解、翻译或追问；也可选开启划词工具栏与页面悬浮球作为快捷入口，并在支持的 AI 对话页使用 AI 目录、本机会话记忆与单条收藏。扩展围绕网页阅读与解读这一单一用途处理用户主动请求的内容；剪藏与过目站联动用于保存和继续阅读相关文章。
```

## 权限理由（Partner Center 逐项）

| 权限                                    | 理由                                                                   |
| ------------------------------------- | -------------------------------------------------------------------- |
| `activeTab`                           | 用户点击工具栏或右键菜单时，临时读取当前标签页正文以生成总结／解读。                                   |
| `tabs`                                | 获取当前活动标签的 URL 与标题，用于切页感知、右键菜单目标、对话站脚本与剪藏元数据；不读取浏览历史。                 |
| `scripting`                           | 在用户已授权或通过 activeTab 临时授权的页面注入脚本，提取可见正文供解读，或在支持的对话站注入 AI 目录／会话快照脚本。   |
| `storage`                             | 在本机保存通道登录凭据、用户偏好、剪藏队列与轻量镜像；少量非敏感偏好经 sync。                            |
| `unlimitedStorage`                    | 本机会话记忆与收藏可能超过普通 storage 配额；正文留在本机。                                   |
| `sidePanel`                           | 在 Edge 右侧栏展示过目主界面。                                                   |
| `contextMenus`                        | 提供「用过目解读此页」；开启「过目站联动」后另有「加入过目」等右键快捷入口。                               |
| `alarms`                              | 用户主动开始的历史导入在侧栏关闭后继续分批执行。                                             |
| `declarativeNetRequestWithHostAccess` | 仅在使用 WorkBuddy 时，对 `copilot.tencent.com` 写入会话级 User-Agent 规则以调用官方接口。 |
| 固定主机权限（各 AI / 对话站域名）                  | 调用用户选定的模型通道、可选 Jina，以及在对应对话站注入目录／快照／历史同步；不含过目站；商店包不含 localhost。      |
| 可选主机权限：过目站                            | 默认不授予。用户开启「过目站联动」后才申请 `my.onetone.app` / `onetone.pages.dev`。        |
| 可选主机权限 `https://*/*`                  | 默认不授予。用户确认后按文章源授权，或授权全部 HTTPS，供阅读器静默抽取。                              |

## Availability / Markets

语言识别 ≠ 市场可见性。要对国内／华语用户可发现，在 Availability → Markets 勾选目标市场（含中国大陆等）。locale 本身不限制安装市场。

## Properties / 认证备注

- 分类与中文产品一致（生产力／新闻与阅读类按后台选项选）
- 支持网址可用 `https://www.onetone.app/`
- 认证测试备注用中文简述：默认侧栏解读；跟随解读与过目站联动默认关闭；会话记忆本机存储；公共通道可选；商店包无 localhost

## 素材

1. 截图 ≥1 张（建议 1280×800），**中文 UI**，与 **0.11.69** 界面一致
2. Extension logo：`icons/icon128.png`（绿底眼形）
3. 详情页显著说明：正文会发送给用户选择的第三方 AI；启用公共备用后还可能发往 Pollinations

## 品牌与发行边界（维护者）

与 Chrome 同口径：Apache-2.0；数据默认留本机；官方发行为 Chrome/Edge 商店与本仓库；fork／再分发须更换 Lookon／过目名称与图标，勿冒充官方。详见 [STORE_LISTING.md](STORE_LISTING.md) 同名小节与根目录 [NOTICE](./NOTICE)。

## 与 Chrome 文案的冲突说明

- 产品名、简介、单一用途、权限理由应与 Chrome 保持同口径；仅把「Chrome」改为「Edge / Microsoft Edge」。
- 两边版本号必须同为 `0.11.69`；勿一边仍写 `0.11.40` / `0.11.37` / `0.11.27`。
- Edge 包同样经打包脚本剥离 localhost 与点文件；zip 应含 `LICENSE` / `NOTICE`。

## 提交检查清单

- [ ] 新 zip 含 `_locales/zh_CN/messages.json` 与 `default_locale: zh_CN`
- [ ] Store Listings 出现简体中文并 Complete
- [ ] 中文 Description / 搜索词 / 截图已填；版本更新说明已贴
- [ ] Markets 含目标市场
- [ ] 隐私与权限表单与 `lookon-privacy.html` 及最终 ZIP manifest 一致（含 alarms / unlimitedStorage）
- [ ] 详情显著说明第三方 AI 会接收页面内容
- [ ] zip 内 manifest **无** localhost / 127.0.0.1 主机权限
- [ ] zip 含 `LICENSE` 与 `NOTICE`；不含 `fixtures/` / 测试 / 会话数据
