# Chrome 应用商店上架文案 · 过目

> Edge Add-ons（Partner Center）上架文案与语言检测说明见 [`EDGE_STORE_LISTING.md`](EDGE_STORE_LISTING.md)。两店共用 `_locales`（`default_locale: zh_CN`）。
>
> 隐私权五个区块填写稿见 [`CHROME_PRIVACY_DASHBOARD.md`](CHROME_PRIVACY_DASHBOARD.md)。

## 名称

**过目**

- short_name：`过目`
- 英文曾用名：Lookon
- 版本：`0.11.69`（须与 `manifest.json` 一致）

## 简介（≤132 字）

```
AI阅读助手：读懂网页，记住并找回你和AI一起读过、问过的内容。
```

> 该文案来自 `_locales/zh_CN/messages.json` → `extDescription`；改简介请改 locale 后重新打包。

## 功能更新清单（商店「更新内容」粘贴 · 简要）

> 本次上传 **0.11.69** 时，更新说明可只贴最新两版；下列供对照 / 审核备注。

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
• 会话记忆筛选：「选 AI」多选（与 Hero 轨同步）；紧凑日期范围面板（预设 + 日历）
• 本机数据连接引导重排（步骤／路径／主按钮）；Marvis 按体积对比找真实 database
• 设置「对话」页可提示新版本（拉取 onetone 公告 JSON；商店热更／ZIP）
• 固定主机新增 www.onetone.app（公告纯数据，无远程代码）
```

英文（可选 · 仅最新版）：

```
0.11.69
• V2EX thread sidepanel plays embedded YouTube via DNR Referer rewrite so Play no longer flickers off
• Stop calling V2EX /api/topics/show.json to avoid Cloudflare IP bans stacking with preview/play failures
• Keep sidepanel direct embed first; Lookon middle page remains failure fallback only

0.11.67
• Xiaohongshu joins the forum directory: feed/note sidepanel, metrics wall, watermark-free download
• Search/top fabs stay clear of the note video; metrics stack on the right; green download bar removed
• Image-note toolbar adds previous/next and a 1/n indicator for multi-image posts

0.11.66
- V2EX list cards now show the body and fetched hot replies by default
- Hot replies are visible from the hover directory without an extra Preview click

0.11.65
- V2EX hover cards now show the body preview by default and keep the Preview button visible
- The Preview button pins the card and opens hot replies

0.11.64
- Fixed V2EX list author detection and carried username, member data, and view counts into cards
- Improved 4d4y post-level parsing and forum preview card layout
- Added Preview, Ignore, and native V2EX hide action support in preview cards
- Linked forum nodes, last responders, and member details in cards

0.11.62
• Forum post/sidepanel: embed Douyin/YouTube/Bilibili/XHS; Douyin uses direct URL resolve (no open.douyin unknown_type) with per-post dedupe
• After forum search, return-to-thread keeps the prior page; add-friend/PM sit beside the username (Discuz-style icons)
• Floating search/top FABs; action buttons wrap in a narrow sidebar

0.11.61
• Forum virtual directory: async body/hot-comment previews (sidebar + on-page rail) with serial fetch + cache
• Forum source tab routing: side panel requests go to the correct forum tab
• Saved catalog: soft hover dismisses on leave; click/scrub pins — no sticky open from edge hover

0.11.60
• HiPDA/4d4y forum virtual directory: browse boards and floors in the side panel with filters, jump, and controllable resume
• Sidebar space: icon filters, auto-hide chrome on scroll, j/k navigation; peeking a floor no longer overwrites the resume bookmark
• On-page trail: back to board/OP, return from quote, resume, clear progress

0.11.59
• Fix YouTube caption fetch failing with empty_or_html via native get_panel transcript API
• On-page subtitle rail dots show again once captions load

0.11.58
鈥?Fix Windows Codex Sync Now failing with voidCopyPathHint is not defined
鈥?Stop false "no match" when changing sessions folder; keep .jsonl.zst rollouts

0.11.56
鈥?Manage AI: Sync Now no longer scrolls to Add AI; on Windows, local sync copies the path and tips pasting into the picker address bar
鈥?Custom JSONL icon is distinct from Codex; connect-guide 鈥淪elect folder鈥?is a solid primary button; path tip is not button-like
鈥?Compact agent 鈰?menu drops Copy path / Manual import / Rename; keeps Change folder, ChatGPT export, Disconnect
鈥?Hero Update never opens a folder picker; Windows prefers the compat directory picker to avoid 鈥渟ystem files鈥?blocks
鈥?Video subtitle catalog soft caps raised so long lectures are not truncated early

0.11.55
• ChatGPT /dots/ pages: show FAB and green AI catalog rail
• Resolve Dots token (hash~hash) to conversation UUID; try multiple IDs for outline API
• Broader DOM turn pairing; console probe when the rail stays empty

0.11.45
• Subtitle tip: View / Select / Tools menus (Mac-style); Ask selected stays primary
• Video rail marks match sidebar catalog (dot/bar via railMark)
• Drawer subtitle summary: labeled catalog switch; clearer auto-digest control
• FAB menu flips down and clamps when opening upward would clip
• Google / Gemini digest JSON renders as sections (not a code fence)

0.11.43
• FAB: disable edge-attract while dragging; window pointer capture near ball/edge
• Outline tip: AI body preview; drop native title (no OS white-bar duplicate)
• Input focus: closed sheets/panels no longer steal #q
• Streaming caret \258C (no ??); scripts/release.mjs for pack + notes + gh

0.11.42
• Memory filters: multi-select AI (synced with hero rail); compact date-range calendar
• Local connect guide redesigned; Marvis: compare profile sizes → real database
• Settings chat page can surface updates (onetone announce JSON; Store / ZIP)
• Host permission: www.onetone.app (announce data only; no remote code)
```

## 0.11.69 相对现网 · 权限说明

> **相对 0.11.41：新增固定主机** `https://www.onetone.app/*`（版本公告 JSON 与文档页；不含远程可执行代码）。其余权限相对 0.11.41 无增减。若后台仍停在更早版本，上传时仍须按下表补齐。

上传 0.11.69 后，Chrome 开发者后台「隐私权 / 权限理由」至少补齐下列项（相对现网 0.10.97 清单）：
| 项 | 相对 0.10.97 | 后台动作 |
|---|---|---|
| `alarms` | **新增** | 新增权限理由：用户主动历史导入时，侧栏关闭后分批继续拉取 |
| `downloads` | **新增（0.11.67）** | 用户主动下载论坛／小红书无水印媒体到本机「下载」文件夹 |
| `offscreen` | **新增（0.11.67）** | 离屏文档拉取媒体并创建 blob，供侧栏播放与本机下载 |
| `unlimitedStorage` | **新增** | 新增权限理由：本机会话记忆／收藏体积可能超过默认 storage 配额 |
| `storage` 理由 | 文案需改 | 补充「轻量会话镜像／导入状态」；仍不含把正文写入 sync |
| `scripting` / `tabs` 理由 | 文案需改 | 从「AI 目录」扩写为「AI 目录／会话快照／历史同步目标标签」 |
| 固定主机：WorkBuddy 站 | **新增** | `workbuddy.ai` / `workbuddy.cn`（及子域）— 对话站目录／快照 |
| 固定主机：MiniMax | **新增** | `agent.minimax.*` / `chat.minimax*` — 同上 |
| 固定主机：Claude | **新增** | `claude.ai` — 目录／快照／可选历史同步 |
| 固定主机：Qwen | **新增** | `chat.qwen.ai` — 目录／快照 |
| 固定主机：Perplexity | **新增** | `perplexity.ai` — 目录／快照 |
| 既有对话站主机理由 | 文案需改 | ChatGPT／Gemini／DeepSeek／豆包／元宝：用途写「目录＋会话快照」（不只是收藏） |
| 主机权限合并大框 | 须整段替换 | 用本文「固定主机权限域名」+ `CHROME_PRIVACY_DASHBOARD.md` 主机权限段 |
| 单一用途说明 | 文案需改 | 写入「本机会话记忆／单条收藏」，避免像第二用途 |
| 数据用途／接收方 | 文案需改 | 披露 Claude／Gemini 主动历史同步；会话记忆本机 IndexedDB |
| 公开隐私政策 | 文案需改 | https://www.onetone.app/lookon-privacy.html 须改为 **0.11.69**，并写明可选本机 Gemini（Chrome）、Lingva 字幕翻译兜底、版本公告 JSON 及只读本机 Agent／库导入 |
| 固定主机 `https://www.onetone.app/*` | **相对 0.11.41 新增** | 拉取更新公告 JSON（`/lookon-announce.json`，纯数据）与打开隐私/文档页；**不含远程可执行代码** |
| 本机 Gemini 口径 | **相对 0.11.26 文案** | 商店详情／隐私：已下发「Gemini 本机」；仅 Google Chrome 显示；本机推理，无新增主机权限 |
| `localhost` / `127.0.0.1` | **不得出现在商店 ZIP** | 打包脚本已剥离；后台也不要按源码清单勾选 |
| 可选 `http://*/*`、`<all_urls>` | 源码有 | **商店包已剥离**（打包脚本）；后台只填 `https://*/*` + 过目站 |

> 现网 0.10.97 已有、本版**不用改口径**的：`activeTab`、`sidePanel`、`contextMenus`、`declarativeNetRequestWithHostAccess`、可选过目站、可选 `https://*/*`（静默抽文）——可保留旧理由，仅建议在 scripting／tabs 上按上表微调。

## 详细描述

```
过目（Lookon）是 Chrome 里的 AI 阅读助手：帮你读懂网页，并把你和 AI 一起读过、问过的内容变成可搜索、可回看、可继续追问的本机「会话记忆」。侧栏常驻解读当前页；可选划词工具栏与页面悬浮球；在支持的 AI 对话站可用 AI 目录整理回答，并把会话记忆与单条收藏保存在本机。

读长文、文档、新闻、技术帖时，不必再复制全文去聊天框。点开右侧「过目」侧栏，即可总结当前页、提炼要点、通俗讲解、译成中文，或针对页面内容追问。需要找回以前问过 AI 的话时，打开侧栏「会话记忆」统一搜索。需要更快入口时，再到设置打开划词工具栏或悬浮球——默认都关闭，不打扰浏览。

【为什么值得安装】
• 会话记忆：跨 ChatGPT / Claude / Gemini / Kimi 等网页 AI 与本机 Agent，统一搜索、筛选、回看本机全文；相关度排序、命中片段可跳到具体消息；网页来源可打开原对话；可对历史回答继续追问
• 更快抓重点：复杂长文先变要点，再决定要不要精读
• 入口随手：侧栏解读；可选划词译 / 通俗讲 / 追问；可选页面悬浮球一键总结、翻译、框选截图提问
• 对话页也好用：在 Kimi / ChatGPT / Gemini / Claude / DeepSeek / 豆包 / 元宝 / WorkBuddy / MiniMax / Qwen / Perplexity 等页面，可用 AI 目录浏览回答并收藏、复制、再问；会话快照默认本机保存
• 本机客户端导入（11 源）：可授权目录／数据库导入 Codex、Claude Code、WorkBuddy、CodeBuddy、DeepSeek Harness、MiniMax、Qwen Code、Cursor（state.vscdb）、Marvis、OpenCode、Orca 等本地会话（增量同步，只读不改原文件）
• 视频学习：B 站 / YouTube / TED / Khan Academy 字幕搜索跳播、原文／中文／双语、时间戳笔记、SRT／TXT／Markdown 导出；无 CC 时可粘贴字幕文本记笔记
• 更少配置：Kilo / Pollinations 公共通道一键启用，免填 API Key；Google Chrome 可选用本机 Gemini Nano；也可登录 Kimi、WorkBuddy（CodeBuddy）、小浣熊、OpenCode Zen 等自选通道并切换模型
• 更可控：悬浮球、划词工具栏、跟随解读、Jina 抽取、公共通道备用、过目站联动等增强项默认关闭，需你主动开启并确认；发送前可确认通道／内容范围／存储位置
• 更安心：扩展无自建服务器、无统计埋点；会话记忆默认「本机保存」、不同步到过目服务器；云端通道仅在你解读／提问（或开启跟随解读）时收到正文／提示；本机 Gemini 不经过过目服务器

【怎么开始】
1. 点工具栏图标（或 Alt+K），打开右侧「过目」侧栏
2. 打开「通道与模型」（全屏）：选 Kilo / 波利公共并启用，或选 Gemini 本机／扫码登录其他通道
3. 打开要读的网页，在侧栏点「总结 / 要点 / 通俗讲 / 译成中文」或底部追问；也可用右键「用过目解读此页」，或快捷键 Alt+S 总结、Alt+T 翻译
4. 打开侧栏「会话记忆」，跨来源搜索我问过 AI 的内容；打开已适配对话站的具体会话页可自动出现 AI 目录并入库
5. 可选：在「管理 AI」连接本机 Agent 文件夹或数据库；需要更快入口时再开划词工具栏或悬浮球；需要切页自动解读时再开「跟随解读」

【你会用到的能力】
• 当前页解读：总结、要点、通俗讲、中译，以及自由追问；回复可本机朗读
• 会话记忆：跨网页 AI 与本机 Agent 的关键词／相关度搜索；按 AI / 时间 / 网页或本机来源筛选；结果展示来源与「本机保存」状态；网页会话可打开原对话，本机会话查看本机全文；命中可定位到消息；可引用历史回答到侧栏继续追问；剪藏／笔记可导出 Markdown／JSON（可推 Obsidian）
• 划词工具栏（默认关）：选中文字后出现工具条，可翻译、通俗讲、追问或填入自定义模板；输入框支持 @ 引用；可设「选中即出」或「按住 Alt 才出」，并按站点禁用
• 页面悬浮球（默认关）：网页角标可拖动；悬停出总结／翻译／框选截图／提问等；单击打开侧栏；对话页可进「AI 目录」
• AI 目录：在支持的对话页整理回答时间轴；单条收藏与会话快照保存在本机，可搜索、筛选与导出；可选同步 Claude / Gemini 网页历史；可选连接本机 Agent／客户端会话源
• 字幕学习轨：B 站 / YouTube / TED / Khan 页内检索、双语、时间戳笔记与导出
• 多通道切换（全屏列表）；登录通道可退出／换账号；公共通道可选手动开启「自动备用」（启用后：Kilo 失败/超时时串行回落到 Pollinations，正文/提示可能发往 Pollinations）
• 可选：过目阅读器联动与「加入过目」剪藏（默认关闭）；可选 Jina 提取公开页正文（默认关闭）

【隐私与数据（审核与用户请读）】
单一用途：帮助用户用自选 AI 服务阅读与理解网页内容（侧栏解读、可选划词／悬浮球快捷、对话页 AI 目录与本机会话记忆／收藏）；剪藏与过目站联动用于保存和继续阅读相关文章。

• 扩展没有自建服务器，不向开发者发送 AI 解读用的页面正文；无统计、无埋点、无遥测
• 启用任何云端通道之前，不会把页面内容发到网络做 AI 解读
• 手动解读、右键／快捷键解读、划词或悬浮球提问，或你开启「跟随解读」并确认后，相关正文／选区与提示会发送给你选择的第三方 AI 服务；启用公共备用后，相关内容还可能发往 Pollinations
• 选用「Gemini 本机」时，推理在本机 Chrome Built-in AI 完成，不经过过目服务器（仍可能受 Chrome／设备能力限制）
• 会话记忆与单条收藏默认「本机保存」于 IndexedDB，不同步到过目服务器；「本机保存」指过目侧存储位置，不等于内容从未离开设备。你主动同步 Claude / Gemini 网页历史时，扩展使用你已登录的浏览器会话从对应站点拉取对话到本机（不发往过目服务器）
• 关闭侧栏会停止侧栏跟随读取，但不等同于关闭过目站联动；关闭悬浮球／划词工具栏即停止对应页面注入
• 通道凭据与收藏保存在本机；登录／鉴权／刷新时会将必要凭据发往对应通道服务
• 隐私政策：https://www.onetone.app/lookon-privacy.html
• 源码 Apache-2.0 开源；官方发行渠道为 Chrome / Edge 商店与 GitHub 仓库 psterman/lookon

【权限说明】
• 网站数据权限：用于读取当前页正文或选区以完成总结／解读／划词提问，以及在支持的对话站注入 AI 目录／会话快照脚本。侧栏未打开且无右键／悬浮球／划词／过目站等主动操作时，不读取普通网页正文。可选全站 HTTPS 权限默认不授予，仅在你确认授权后用于静默抽取与页面快捷入口注入
• tabs / scripting / storage / unlimitedStorage / sidePanel / activeTab / contextMenus / alarms / declarativeNetRequestWithHostAccess：均服务于上述单一用途

【关于公共通道与本机 Gemini】
Kilo 与 Pollinations 是第三方免费公共通道，不是过目提供的服务，也不是 Kimi 会员；适合快速试用。长期使用建议登录自己的 Kimi / CodeBuddy / OpenCode 账号。
在支持的 Google Chrome 上，通道列表提供「Gemini 本机」（Chrome Built-in AI）；Edge 等非 Chrome 浏览器不展示该通道。
```

## 单一用途（商店后台）

```text
过目是一款帮助用户阅读与理解网页的 Chrome 扩展。用户可在侧栏对网页执行总结、要点提炼、通俗讲解、翻译或追问；也可选开启划词工具栏与页面悬浮球作为快捷入口，并在支持的 AI 对话页使用 AI 目录、本机会话记忆与单条收藏。扩展围绕网页阅读与解读这一单一用途处理用户主动请求的内容；剪藏与过目站联动用于保存和继续阅读相关文章。
```

## 权限理由（商店后台逐项填写）

| 权限 | 理由 |
|---|---|
| `activeTab` | 用户点击工具栏或右键菜单时，临时读取当前标签页正文以生成总结／解读。 |
| `tabs` | 获取当前活动标签的 URL 与标题，用于切页感知、右键菜单目标、对话站脚本目标与剪藏元数据；不读取浏览历史。 |
| `scripting` | 在用户已授权或通过 activeTab 临时授权的页面注入脚本，提取可见正文供解读，或在支持的对话站注入 AI 目录／会话快照脚本。 |
| `storage` | 在本机保存通道登录凭据、用户偏好、剪藏队列与轻量镜像；少量非敏感偏好经 sync。 |
| `unlimitedStorage` | 本机会话记忆与收藏可能超过普通 storage 配额；正文与对话保存在本机，不上传过目服务器。 |
| `sidePanel` | 在 Chrome 右侧栏展示过目主界面。 |
| `contextMenus` | 提供「用过目解读此页」；开启「过目站联动」后另有「加入过目」等右键快捷入口。 |
| `alarms` | 用户主动开始的 Gemini 等历史导入在侧栏关闭后，用闹钟继续分批拉取，避免 Service Worker 休眠中断。 |
| `downloads` | 仅在用户主动点击论坛／小红书笔记的「下载／无水印下载／打包下载」时，把已解析的媒体文件保存到本机「下载」文件夹；不自动下载，不上传到过目服务器。 |
| `offscreen` | 在扩展后台用离屏文档拉取媒体并创建 blob／object URL（`BLOBS`），供侧栏内嵌播放与上述本机下载；避开 Service Worker 消息体积限制与页面 CORS，不渲染可见界面。 |
| `declarativeNetRequestWithHostAccess` | 仅在使用 WorkBuddy 时，对 `copilot.tencent.com` 写入会话级 User-Agent 规则以调用官方接口。 |
| 固定主机权限（各 AI / 对话站域名） | 调用用户选定的模型通道、可选 Jina，以及在对应对话站注入目录／快照／历史同步；不用于扫描全网；不含过目站。 |
| 可选主机权限：过目站 | 默认不授予。用户开启「过目站联动」后才申请 `my.onetone.app` / `onetone.pages.dev`。 |
| 可选主机权限 `https://*/*` | 默认不授予。用户确认后按当前文章源授权，或（高级）授权全部 HTTPS 站，供过目阅读器静默抽取正文。 |

### 固定主机权限域名（须与最终商店 ZIP 的 manifest 一致）

```
https://kimi.com/* · https://*.kimi.com/* · https://kimi.moonshot.cn/*
https://chatgpt.com/* · https://*.chatgpt.com/* · https://chat.openai.com/* · https://*.chat.openai.com/*
https://gemini.google.com/*
https://chat.deepseek.com/*
https://doubao.com/* · https://*.doubao.com/*
https://yuanbao.tencent.com/*
https://workbuddy.ai/* · https://*.workbuddy.ai/* · https://workbuddy.cn/* · https://*.workbuddy.cn/*
https://agent.minimax.io/* · https://*.agent.minimax.io/* · https://agent.minimax.cn/* · https://*.agent.minimax.cn/*
https://agent.minimaxi.com/* · https://*.agent.minimaxi.com/* · https://chat.minimax.io/* · https://chat.minimaxi.com/*
https://claude.ai/* · https://*.claude.ai/*
https://chat.qwen.ai/* · https://*.chat.qwen.ai/*
https://perplexity.ai/* · https://*.perplexity.ai/*
https://ai-gateway.kilo.ai/*
https://text.pollinations.ai/* · https://*.pollinations.ai/*
https://xiaohuanxiong.com/* · https://*.xiaohuanxiong.com/*
https://copilot.tencent.com/*
https://opencode.ai/* · https://console.opencode.ai/*
https://r.jina.ai/*
https://translate.googleapis.com/*
https://api.mymemory.translated.net/*
```

> **商店 ZIP 不含** `http://127.0.0.1:3080/*` / `http://localhost:3080/*`（开发机 DeepSeek Harness）。源码 manifest 可保留；`node scripts/package-lookon-store.mjs` 打包时自动剥离。

## Privacy Practices 申报建议

至少如实勾选／说明：

- 网站内容（页面正文、提示词、回复、剪藏、本机会话记忆）
- 浏览活动／页面 URL（当前页 URL／标题；不调用 history）
- 身份验证信息（各通道 OAuth／会话 token；本机保存，鉴权时发往对应通道）
- 个人通信（用户在邮件／聊天页解读时可能涉及）
- 用户生成内容（追问与主动剪藏）

隐私政策 URL：`https://www.onetone.app/lookon-privacy.html`

## 图标

过目定稿 **原版 3-01** 眼形 + Lookon **绿色版**（`#16a34a` 底）：

- 扩展已写入：`icons/icon16.png` · `32` · `48` · `128.png`

## 冲突与文本冲突说明（上传前必读）

| 冲突点 | 现象 | 正确口径 / 处理 |
|---|---|---|
| 版本号分裂 | 旧文档写 `0.10.98` / `0.11.26` / `0.11.27` / `0.11.37` / `0.11.40` / `0.11.41` | **一律以 `manifest.json` = `0.11.69` 为准**；商店后台、隐私页、截图说明同步 |
| 本机 Gemini | 旧稿「未下发」vs 现已在通道列表 | **产品口径：Google Chrome 可选用本机 Gemini**；Edge 不展示；勿夸大设备兼容性 |
| localhost 主机权限 | 源码含 `127.0.0.1:3080` / `localhost:3080`；旧 STORE 要求商店包勿含 | **商店 ZIP 必须剥离**（打包脚本已做）。勿把含 localhost 的解压目录直接 zip 上传 |
| 权限表不全 | 旧隐私稿未列 `alarms`、`unlimitedStorage` 及 ChatGPT/Claude/… 等对话站 | 以后台 **最终 ZIP 的 manifest** 为准逐项填写；本文与 `CHROME_PRIVACY_DASHBOARD.md` 已对齐 |
| 单一用途 vs 会话记忆 | 会话导入像「第二用途」 | 表述为 **对话页阅读辅助**：目录、本机收藏与会话回看，服务同一「读懂网页／对话内容」用途；勿写成独立同步云盘产品 |
| Lookon / 过目 | 英文名 Lookon，中文名过目 | `default_locale: zh_CN`，中文 listing 用「过目」；英文 listing 用 Lookon |
| 打包脚本路径 | 提取独立仓后旧路径 `../../scripts/...` 失效 | 使用本仓 `scripts/package-lookon-store.mjs` |
| 截图过期 | 仍按 0.10／0.11.26 界面 | 截图须含当前侧栏、会话记忆／管理 AI（含 Cursor 等本机源）、TED／Khan 或字幕轨；默认关闭项勿拍成「已开」 |

## 品牌与发行边界（维护者）

- 口径：**Lookon（过目）采用 Apache-2.0；数据默认留本机；官方发行为 Chrome/Edge 商店与本仓库；第三方可 fork／再分发，但不得用 Lookon／过目名称、图标或文案制造官方仿品。**
- README 中的品牌说明是项目使用政策，**不等于**已完成商标注册；正式商标权取决于注册与实际使用。
- 第三方组件与 `icons/providers/*` 边界见根目录 [NOTICE](./NOTICE)；商店 zip 应含 `LICENSE` 与 `NOTICE`，不含 `fixtures/`、`docs/`、测试与会话数据。

## 商店还需准备

1. 截图 ≥1 张（1280×800 或 640×400），须与 **0.11.69** 实际界面一致（建议：全屏「通道与模型」、侧栏解读、会话记忆筛选／管理 AI 连接引导、对话页 AI 目录、字幕学习轨；跟随解读／悬浮球／划词／过目站联动／公共备用默认关闭）
2. Chrome 开发者账号，且已启用两步验证
3. 隐私政策 URL 可匿名 HTTPS 打开，版本表述与本包一致（**线上页需先改为 0.11.69**）
4. 打包：`node scripts/package-lookon-store.mjs` → 上传 `artifacts/lookon-chrome-store/lookon-0.11.69.zip`（勿含 `.git` / `node_modules` / localhost / `.tmp*`；应含 `LICENSE` / `NOTICE`）
5. 详情页显著说明：云端通道会收到用户选择发送的正文／提示；本机 Gemini 在设备上推理；启用公共备用后还可能发往 Pollinations
6. 提交审核备注可写：默认侧栏解读；增强功能默认关；会话记忆默认本机保存、不同步到过目服务器；本机 Agent／库导入只读；本机 Gemini 无新增主机权限；商店包无 localhost 权限
