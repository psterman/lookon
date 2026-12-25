# 更新记录

格式大致遵循 [Keep a Changelog](https://keepachangelog.com/)。版本号与 `manifest.json` 对齐。

## [0.11.59] — 2026-12-25

### 修复 / 增强

- 修复 YouTube 字幕拉取失败（empty_or_html）：优先走原生 get_panel 文字记录接口
- 页内字幕目录光点轨在字幕恢复后可正常显示

### 维护

- 版本 `0.11.59`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.58] — 2026-12-21

### 修复 / 增强

- 修复 Windows Codex「立即同步」因 voidCopyPathHint 未定义而失败
- 更换 sessions 目录不再误报未匹配；识别 rollout-*.jsonl.zst

### 维护

- 版本 `0.11.58`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.57] — 2026-12-17

### 修复 / 增强

- 修复商店 ZIP：改用规范正斜杠路径条目，避免 Edge 安装后报「This extension may have been corrupted」
- 打包脚本不再使用 PowerShell Compress-Archive（Windows 会写出反斜杠）

### 维护

- 版本 `0.11.57`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.56] — 2026-12-17

### 修复 / 增强

- 管理 AI：点「立即同步」不再误滚到「添加 AI」；Windows 本机源同步时复制路径，并在按钮旁提示去选择器地址栏粘贴
- 自定义 JSONL 图标与 Codex 区分；连接引导「选择文件夹」改为实心主按钮，路径提示改为非按钮样式
- Agent ⋯ 菜单精简：隐藏复制路径／手动导入／重命名；保留更换目录、ChatGPT 导出、断开连接等
- Hero「更新」不弹文件夹选择器；Windows 本地目录优先兼容选择器，避开「含有系统文件」
- 视频字幕目录软上限提高，长课时不再被过早截断

### 维护

- 版本 `0.11.56`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.55] — 2026-12-15

### 修复 / 增强

- ChatGPT `/dots/` 会话页：可显示悬浮球与绿色 AI 目录
- 从 Dots token（`hash~hash`）解析会话 UUID，并多 ID 尝试拉取 outline
- 加强 DOM 轮次兜底配对；目录仍空时控制台输出诊断信息

### 维护

- 版本 `0.11.55`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.54] — 2026-12-14

### 修复 / 增强

- WorkBuddy / 本地 JSONL：Windows 优先兼容选目录，避开「含有系统文件」无法打开
- 双通道 agent 在「本地同步」列表也可导入；CodeBuddy 明确仅 CLI ~/.codebuddy/projects
- 本地导入演示补编号步骤；我的 Agent 卡片居中，大图标+名称可点打开网页
- 划词工具栏支持「加入模板」

### 维护

- 版本 `0.11.54`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.53] — 2026-12-13

### 修复 / 增强

- 自定义会话方案：选 JSONL → 自动识别格式 → 确认后再导入；未知格式可存草稿
- 本地同步添加页：默认预设产品，尾部提供自定义文件/目录识别
- 管理页去掉「网页 DOM → 会话」说明块，减少干扰

### 维护

- 版本 `0.11.53`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.52] — 2026-12-12

### 修复 / 增强

- 会话正文保真：同身份择优升级，纯文本可被 Markdown/API 正文补全，不重复不降级
- 重开对话自然补全：打开过的页可升级旧纯文本；full 会话不再误拦 web merge
- 支持导入 ChatGPT 官方导出（conversations.json / ZIP），可中断续接
- 页面采集 DOM→Markdown，公式 KaTeX 按需渲染；搜索文本更完整

### 维护

- 版本 `0.11.52`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.51] — 2026-12-11

### 修复 / 增强

- 修复扩展重载/更新后点工具栏侧栏打不开：清掉僵尸壳后再 open
- 自定义 OpenAI 兼容通道：主流预设、品牌图标、按界面语言切换分组顺序
- 多模型通道打开时自动展开并显示当前模型，便于切换

### 维护

- 版本 `0.11.51`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.50] — 2026-12-11

### 修复 / 增强

- 字幕 tip：左侧改为处理台，勾选/收藏材料不被播放跟读覆盖
- 复制／提问／收藏／删除／模板改右键菜单；去掉「提问已选」
- 查看／选择／工具菜单配图标；跟随／暂停外置；悬停目录自动暂停跟读
- 「可见」改为附近快速多选；多选在字幕推送后按时间轴保留
- 「时间戳」改为收藏片段弹窗：高亮对应句、入处理台并写入收藏夹（带 t= 跳转）

### 维护

- 版本 `0.11.50`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.49] — 2026-12-11

### 修复 / 增强

- 字幕 tip：左侧改为处理台，勾选/收藏材料不被播放跟读覆盖
- 复制／提问／收藏／删除／模板改右键菜单；去掉「提问已选」
- 查看／选择／工具菜单配图标；跟随／暂停外置；悬停目录自动暂停跟读
- 「可见」改为附近快速多选；多选在字幕推送后按时间轴保留
- 「时间戳」改为收藏片段弹窗：高亮对应句、入处理台并写入收藏夹（带 t= 跳转）

### 维护

- 版本 `0.11.49`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`
## [0.11.48] — 2026-12-10

### 修复 / 增强

- 修复右键菜单 duplicate id（lookon_page_interpret / sel_*）：串行 rebuild，并等待 create 回调
- 消除 Unchecked runtime.lastError: Cannot create item with duplicate id
- 字幕 tip：左侧改为处理台，勾选/收藏材料不被播放跟读覆盖
- 复制／提问／收藏／删除／模板改右键菜单；去掉「提问已选」
- 查看／选择／工具菜单配图标；跟随／暂停外置；悬停目录自动暂停跟读
- 「可见」改为附近快速多选；多选在字幕推送后按时间轴保留
- 「时间戳」改为收藏片段弹窗：高亮对应句、入处理台并写入收藏夹（带 t= 跳转）

### 维护

- 版本 `0.11.48`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`

## [0.11.47] — 2026-12-10

### 修复 / 增强

- 修复 sidepanel.html 中文被写成 U+FFFD（自 0.11.41）：Edge 侧栏乱码与「脚本未加载」
- ES module 去掉 ?v= 缓存戳，避免 Edge 模块图解析失败
- 回归：test-sidepanel-html-encoding / test-sidepanel-toggle

### 维护

- 版本 `0.11.47`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`

## [0.11.46] — 2026-12-10

### 修复 / 增强

- 修复工具栏图标无法再次打开侧栏：关闭后僵尸 port 误判已打开，toggle 只走 close
- Alt+K 改为在用户手势回合内打开，避免 await 丢手势

### 维护

- 版本 `0.11.46`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`

## [0.11.45] — 2026-12-09

### 修复 / 增强

- 字幕 tip：改为查看 / 选择 / 工具分类菜单（类 Mac 顶栏），外围只留提问已选
- 视频页右侧目录绿点 / 长条与侧栏 AI 目录一致，跟随设置 railMark
- 侧栏字幕摘要：目录开关有标签；自动整理改为清晰按钮
- 悬浮球菜单上翻时自动翻到下方并夹紧视口
- Google / Gemini 整理 JSON 在聊天中渲染为章节，不再落成代码块

### 维护

- 版本 `0.11.45`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`

## [0.11.43] — 2026-12-08

### 修复 / 增强

- 悬浮球：拖动时关闭边缘吸附，并用 window 捕获 pointer，光标压在球上/贴边仍可拖
- 侧栏目录：悬停 tip 补上 AI 回复正文预览；去掉原生 title，避免叠一条系统白条
- 输入框：关闭已隐藏 sheet / 记忆面板时不再抢 #q 焦点，点击即可输入
- 流式光标：CSS 改用 \258C，不再显示双 ??
- 发布：新增 scripts/release.mjs（bump + 同步文案 + 双端 zip + gh release）

### 维护

- 版本 `0.11.43`（Chrome / Edge 商店包）
- 发布脚本：`node scripts/release.mjs`

## [0.11.42] — 2026-12-08

### 新增 / 增强

- 会话记忆筛选：筛选弹层支持「选 AI」多选（OR），与 Hero Agent 轨实时同步；日期改为紧凑「日期范围」面板（预设 + 日历选段）
- 本机数据连接引导重排：编号步骤、路径块、主 CTA 与状态动效；Marvis 文案明确「对比 User 下文件夹体积，进最大的那个 → database」再多选 `data.db` + WAL
- 设置「对话」页：可提示新版本（拉取 `www.onetone.app/lookon-announce.json` 纯数据公告；商店热更／Release ZIP 入口）

### 维护

- 固定主机新增 `https://www.onetone.app/*`（版本公告 JSON 与文档页；不含远程可执行代码）
- 版本 `0.11.42`（Chrome 商店包）

## [0.11.41] — 2026-12-07

### 新增 / 增强

- 对话页 AI 目录：左栏 AI 回复预览、右栏问题目录；目录可钉住阅读；DeepSeek／WorkBuddy／MiniMax／Claude／Qwen／豆包等 DOM 采集与思考折叠更稳
- 管理 AI：「添加 AI」与「我的」状态统一（目录一键添加）；视频站不进添加列表；快捷重开区分「记忆会话」与「会话库管理」；CodeBuddy 独立品牌图标
- 视频字幕：免费翻译增加 Lingva 兜底；中文为主轨可译英；YouTube／TED 优先双语 EN+ZH；翻译超时不再卡死「翻译字幕 n/m…」
- Markdown：CJK 断行、代码围栏、视频概览 JSON → 可读文、时间戳 cue 行渲染改进

### 修复

- 元宝／Gemini 等对话站目录与导入边界（含 DOM 单测）；本机 sqlite 源解析与多源同步文案

### 维护

- 固定主机新增 `lingva.ml`／`lingva.lunar.icu`（字幕免费翻译兜底）
- 版本 `0.11.41`（Chrome 商店包）

## [0.11.40] — 2026-12-06

### 新增 / 增强

- 启动引导：欢迎页合并「选通道 + 全网 HTTPS」，全屏短文案；首屏锁定推荐通道 **Kilo**（不可改选其他大模型）
- 悬浮球三步演示结束后留在侧栏对话框：复用左下角记忆提示卡，引导点过目图标进入会话记忆
- 空对话正中提示「试试网页悬浮栏」：国内跳转豆包、外网跳转 Gemini，点击图标打开对应网页
- 记忆 Agent／收藏轨：默认不堆满全部图标，按打开过的网页 AI 与已连接本机源展示

### 修复

- 欢迎页点「允许读网页并开通」时 `connectProvider is not defined`（函数误包在后期 bind `try` 块内，已提到模块顶层）

### 维护

- 版本 `0.11.40`（Chrome 商店包）

## [0.11.39] — 2026-12-05

### 新增 / 增强

- 会话记忆 · 新本机源：Marvis / Cursor（`state.vscdb`）/ OpenCode（`opencode.db`）/ Orca（`agent-session-journal.db`）可连本机库导入；「管理 AI」增加对应连接与同步入口
- 记忆搜索：跨来源相关度排序、命中片段、跳到具体消息；同义词扩展；严格无结果时可「放宽匹配」；结果标明「本机保存」等状态
- 导出：剪藏／解读／字幕笔记统一导出 Markdown／JSON；支持推到 Obsidian；字幕轨增加 MD／笔记 MD，时间戳笔记可推过目站剪藏
- 隐私透明：发送前隐私确认（通道／内容范围／存储位置，可「下次不再问」）；侧栏隐私状态条（本机／云端／公共）
- 视频学习：无 CC 时仍可记时间戳笔记，并支持导入／粘贴 SRT／VTT／`[分:秒]` 文本
- 记忆 Agent 轨：默认不堆满图标；按打开过的网页 AI 与已连接本机源展示
- Gemini 限流等待时先整理其他 Agent；进度文案标明 Gemini

### 修复

- 侧栏记忆：Hero「更新」在异步后不再弹文件选择器（避免 Chrome「File chooser dialog can only be shown with a user activation」）；Cursor / OpenCode / Orca / Marvis 仅在连接／重新授权手势下打开选择器
- Gemini 历史导入：收起进度条后不再被轮询强制弹出；连续零进度限流后停止自动重试，避免约 15 分钟循环

### 维护

- 版本 `0.11.39`（Chrome 商店包）

## [0.11.38] — 2026-12-04

### 新增 / 增强

- TED / Khan Academy：与 B站 / YouTube 同级接入（品牌图标、平台识别、字幕学习轨、归档 platform）
- README 恢复多语言锚点切换（简 / 繁 / en / ja / ko / es / ru）；西班牙国旗改用圆形 SVG（含徽标，circle-flags）

### 维护

- 源码按域整理到 `src/`（`page` / `saved` / `video` / `providers` / `i18n` / `ui` / `shared`）
- Node 单测迁入 `tests/`，提供可筛选的 `scripts/run-tests.mjs`；商店打包跳过 `tests/`
- 版本 `0.11.38`（Chrome 商店包）

## [0.11.37] — 2026-12-03

### 新增 / 增强

- 输入框「对话」入口：默认过目图标；在对话站／B站／YouTube 页自动切换对应品牌图标
- B站 / YouTube 视频学习：字幕搜索跳播、原文／中文／双语、时间戳笔记、SRT／TXT 导出
- 页内字幕 rail 同步搜索、语言模式与笔记；翻译结果本地缓存并在侧栏／rail 共用
- 字幕功能面板／工具栏／导出对话框多语言；导出按钮样式与工具栏胶囊对齐

### 维护

- 开源清理：打包跳过全部点文件；去掉测试本机路径；移出社区／探针草稿；文档版本对齐
- 版本 `0.11.37`（Chrome 商店包）

## [0.11.36] — 2026-12-03

### 维护

- 开源清理与文档对齐（已被 0.11.37 覆盖）
- 版本 `0.11.36`

## [0.11.35] — 2026-12-03

### 新增 / 增强

- B站 / YouTube 视频学习：字幕搜索跳播、原文／中文／双语、时间戳笔记、SRT／TXT 导出
- 页内字幕 rail 同步搜索、语言模式与笔记；翻译结果走本地缓存并在侧栏／rail 共用

### 维护

- 版本 `0.11.35`

## [0.11.27] — 2026-12-02

### 新增 / 增强

- 通道与模型：侧栏全屏选择；列表标注附件能力与回复长度档位
- 登录类通道：提供「退出登录 / 换账号」（不再用重新开通／退出通道底栏）；公共通道说明不支持多账号
- Google Chrome 上可选用「Gemini 本机」通道（Built-in AI；非 Chrome 浏览器不展示）
- 划词悬浮输入支持 `@` 引用标签页／模板／文本附件

### 维护

- 上架文案与隐私稿对齐本机 Gemini 已下发；版本 `0.11.27`
- 权限清单相对 0.11.26 **无增减**（商店包仍剥离 localhost）

## [0.11.26] — 2026-03

### 新增 / 增强

- 会话记忆：多 Agent 源（Codex / Claude Code / WorkBuddy / MiniMax / Qwen / DSH 等）、来源时间排序与筛选、导出 JSON／MD／TXT
- Gemini / Claude 网页历史同步；对话站 AI 目录覆盖更多站点（含元宝 / Perplexity 等）
- 历史对话：按日 / 通道 / 网站筛选；时间范围与内容类型筛选
- 区域截图：发送或暂存到输入区
- 回复长度上限可调（默认提高，减少中途截断）

### 维护

- 商店打包脚本：自动剥离 localhost 主机权限
- 版本与 Chrome / Edge 上架文案对齐为 0.11.26

## [0.10.x] → 0.11

- AI 目录与本机收藏扩展到更多对话站
- 悬浮球 / 划词 / 目录体验与多语言提示
- 扩展可更新提示（红点 / 一键应用）

## 更早

- 自动解读：过目阅读器站内「原文解读」；普通网页「跟随解读」默认关
- v0.9.x：提示模板、Markdown 排版、过目站流式、`context invalidated` 防护等

完整能力表与通道说明见 [README.md](./README.md)。
