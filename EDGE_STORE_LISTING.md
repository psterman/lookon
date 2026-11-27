# Microsoft Edge Add-ons 上架文案 · 过目

与 Chrome 同源包（`node scripts/package-lookon-store.mjs --edge`）。Partner Center **只认**包内 `_locales` + `default_locale` + manifest 的 `__MSG_*__`；硬编码中文不会被识别成中文软件。

- 打包：`node scripts/package-lookon-store.mjs --edge` → `artifacts/lookon-edge-store/lookon-edge-<version>.zip`
- 上传：https://partner.microsoft.com/dashboard/microsoftedge
- 隐私政策：`https://www.onetone.app/lookon-privacy.html`
- Chrome 文案对照：[`STORE_LISTING.md`](STORE_LISTING.md)

## 语言检测核对（上传后）

1. Packages 上传新 zip（旧包改下拉通常无效）
2. Store Listings 应出现 **Chinese (Simplified) / 中文（简体）**（因 `default_locale: zh_CN`）
3. 若同时有 English：可 Remove，或补全英文详情；主推中文时以简体中文行为 Complete
4. Name / short description 只读，来自 manifest / `_locales`；改名需改包再传

## 名称（来自包，勿在后台硬改）

- 扩展名：`过目`（`extName`）
- short_name：`过目`
- 英文名：Lookon（`_locales/en`）
- 简介：`AI助手，帮用户快速读懂互联网。`

## 详细描述（中文 · 粘贴到 Store Listings → Chinese Simplified）

要求：250–10,000 字符。下列稿可直接粘贴。

```
过目（Lookon）是 Microsoft Edge 里的 AI 阅读助手：侧栏常驻解读网页，可选开启划词工具栏与页面悬浮球，在对话站还能用 AI 目录整理回答。

读长文、文档、新闻、技术帖时，不必再复制全文去聊天框。点开右侧「过目」侧栏，即可总结当前页、提炼要点、通俗讲解、译成中文，或针对页面内容追问。需要更快入口时，再到设置打开划词工具栏或悬浮球——默认都关闭，不打扰浏览。

【为什么值得安装】
• 更快抓重点：复杂长文先变要点，再决定要不要精读
• 入口随手：侧栏解读；可选划词译 / 通俗讲 / 追问；可选页面悬浮球一键总结、翻译、框选截图提问
• 对话页也好用：在 Kimi / ChatGPT / Gemini / DeepSeek / 豆包 / 元宝 等页面，可用 AI 目录浏览回答并收藏、复制、再问
• 更少配置：Kilo / Pollinations 公共通道一键启用，免填 API Key；也可登录 Kimi、WorkBuddy（CodeBuddy）、小浣熊、OpenCode Zen 等自选通道并切换模型
• 更可控：悬浮球、划词工具栏、跟随解读、Jina 抽取、公共通道备用、过目站联动等增强项默认关闭，需你主动开启并确认
• 更安心：扩展无自建服务器、无统计埋点；通道凭据保存在本机扩展存储；页面正文与提示仅在你解读／提问（或开启跟随解读）时发往你选定的第三方 AI 通道

【怎么开始】
1. 点工具栏图标（或 Alt+K），打开右侧「过目」侧栏
2. 选公共通道并「一键启用」，或按提示扫码 / 登录
3. 打开要读的网页，点「总结 / 要点 / 通俗讲 / 译成中文」或底部追问；也可用右键「用过目解读此页」，或快捷键 Alt+S 总结、Alt+T 翻译
4. 需要更快入口时：设置里开启「划词工具栏」（选中文字后译／讲／追问）或「页面悬浮球」（悬停出常用命令）；对话站可开「AI 目录」收藏与回看回答
5. 需要切页自动解读时，再到设置开启「跟随解读」；需要时在下拉框切换模型

【你会用到的能力】
• 当前页解读：总结、要点、通俗讲、中译，以及自由追问；回复可本机朗读
• 划词工具栏（默认关）：选中文字后出现工具条，可翻译、通俗讲、追问或填入自定义模板；可设「选中即出」或「按住 Alt 才出」，并按站点禁用
• 页面悬浮球（默认关）：网页角标可拖动；悬停出总结／翻译／框选截图／提问等；单击打开侧栏；对话页可进「AI 目录」
• AI 目录：在支持的对话页整理回答时间轴，行内可收藏、复制、总结、翻译、截图、追问；收藏保存在本机，可搜索与导出
• 多通道切换；公共通道可选手动开启「自动备用」（启用后：Kilo 约 6 秒并行 Pollinations，401/403 时串行回落）
• 可选：过目阅读器联动与「加入过目」剪藏（默认关闭）；可选 Jina 提取公开页正文（默认关闭）

【隐私与数据（审核与用户请读）】
单一用途：帮助用户用自选 AI 服务阅读与理解网页内容（侧栏解读、可选划词／悬浮球快捷、对话页 AI 目录与本机收藏）；剪藏与过目站联动用于保存和继续阅读相关文章。

• 扩展没有自建服务器，不向开发者发送 AI 解读用的页面正文；无统计、无埋点、无遥测
• 启用任何通道之前，不会把页面内容发到网络做 AI 解读
• 手动解读、右键／快捷键解读、划词或悬浮球提问，或你开启「跟随解读」并确认后，相关正文／选区与提示会发送给你选择的第三方 AI 服务；启用公共备用后，相关内容还可能发往 Pollinations
• 关闭侧栏会停止侧栏跟随读取，但不等同于关闭过目站联动；关闭悬浮球／划词工具栏即停止对应页面注入
• 通道凭据与 AI 目录收藏保存在本机；登录／鉴权／刷新时会将必要凭据发往对应通道服务
• 隐私政策：https://www.onetone.app/lookon-privacy.html

【权限说明】
• 网站数据权限：用于读取当前页正文或选区以完成总结／解读／划词提问。侧栏未打开且无右键／悬浮球／划词／过目站等主动操作时，不读取页面正文。可选全站 HTTPS 权限默认不授予，仅在你确认授权后用于静默抽取与页面快捷入口注入
• tabs / scripting / storage / sidePanel / activeTab / contextMenus / declarativeNetRequestWithHostAccess：均服务于上述单一用途

【关于公共通道】
Kilo 与 Pollinations 是第三方免费公共通道，不是过目提供的服务，也不是 Kimi 会员；适合快速试用。长期使用建议登录自己的 Kimi / CodeBuddy / OpenCode 账号。
```

## 英文描述（可选 · English listing）

若保留 English 行，可粘贴：

```
Lookon is an AI reading assistant for Microsoft Edge: a side panel for page interpretation, plus optional selection toolbar and floating button; on supported chat sites, an AI catalog helps you browse and save answers.

When reading long articles, docs, news, or technical posts, you no longer need to copy the whole page into a chat box. Open the Lookon side panel to summarize, extract key points, explain in plain language, translate, or ask follow-ups. Want faster entry points? Turn on the selection toolbar or page floating button in Settings — both are off by default.

Why install
• Faster skimming: turn dense pages into points before deep reading
• Handy entry points: side panel; optional selection translate / explain / ask; optional floating button for summarize, translate, and region screenshot ask
• Better on chat sites: on Kimi / ChatGPT / Gemini / DeepSeek / Doubao / Yuanbao, use AI catalog to browse answers and bookmark, copy, or ask again
• Less setup: enable Kilo / Pollinations public channels in one click (no API key); or sign in to Kimi, WorkBuddy (CodeBuddy), Raccoon, OpenCode Zen, and switch models
• More control: floating button, selection toolbar, follow-along, Jina extract, public fallback, and Lookon site sync stay off until you enable and confirm
• Privacy-minded: no first-party server or analytics; credentials stay in local extension storage; page text and prompts are sent only when you interpret / ask (or enable follow-along) to the AI channel you chose

Getting started
1. Click the toolbar icon (or Alt+K) to open the Lookon side panel
2. Enable a public channel, or sign in as prompted
3. Open a page, then Summarize / Key points / Explain / Translate, or ask below; or use the context menu / Alt+S / Alt+T
4. Optionally enable Selection toolbar or Page floating button; on chat sites, use AI catalog to save answers
5. Turn on follow-along in Settings only if you want auto interpret on navigation

Privacy
Single purpose: help users read and understand web pages with their chosen AI service (side-panel interpret, optional selection / floating shortcuts, AI catalog and local bookmarks on supported chat sites); optional clipping / Lookon site sync for saving and continued reading.
• No developer-operated AI backend; no telemetry
• Page content is not sent for AI until a channel is used
• Privacy policy: https://www.onetone.app/lookon-privacy.html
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
过目是一款帮助用户阅读与理解网页的 Edge 扩展。用户可在侧栏对网页执行总结、要点提炼、通俗讲解、翻译或追问；也可选开启划词工具栏与页面悬浮球作为快捷入口，并在支持的 AI 对话页使用 AI 目录收藏与回看回答。扩展围绕网页阅读与解读这一单一用途处理用户主动请求的内容；剪藏与过目站联动用于保存和继续阅读相关文章。
```

## 权限理由（Partner Center 逐项）

| 权限 | 理由 |
|---|---|
| `activeTab` | 用户点击工具栏或右键菜单时，临时读取当前标签页正文以生成总结／解读。 |
| `tabs` | 获取当前活动标签的 URL 与标题，用于切页感知、右键菜单目标与剪藏元数据；不读取浏览历史。 |
| `scripting` | 在用户已授权或通过 activeTab 临时授权的页面注入脚本，提取可见正文供解读。 |
| `storage` | 在本机保存通道登录凭据、用户偏好与剪藏队列；少量非敏感偏好经 sync。 |
| `sidePanel` | 在 Edge 右侧栏展示过目主界面。 |
| `contextMenus` | 提供「用过目解读此页」；开启「过目站联动」后另有「加入过目」等右键快捷入口。 |
| `declarativeNetRequestWithHostAccess` | 仅在使用 WorkBuddy 时，对 `copilot.tencent.com` 写入会话级 User-Agent 规则以调用官方接口。 |
| 固定主机权限（各 AI 域名） | 仅用于调用用户选定的模型通道与可选 Jina，不用于扫描全网；不含过目站。 |
| 可选主机权限：过目站 | 默认不授予。用户开启「过目站联动」后才申请 `my.onetone.app` / `onetone.pages.dev`。 |
| 可选主机权限 `https://*/*` | 默认不授予。用户确认后按文章源授权，或授权全部 HTTPS，供阅读器静默抽取。 |

## Availability / Markets

语言识别 ≠ 市场可见性。要对国内／华语用户可发现，在 Availability → Markets 勾选目标市场（含中国大陆等）。locale 本身不限制安装市场。

## Properties / 认证备注

- 分类与中文产品一致（生产力／新闻与阅读类按后台选项选）
- 支持网址可用 `https://www.onetone.app/`
- 认证测试备注用中文简述：默认侧栏解读；跟随解读与过目站联动默认关闭；公共通道可选

## 素材

1. 截图 ≥1 张（建议 1280×800），**中文 UI**，与当前版本界面一致
2. Extension logo：`icons/icon128.png`（绿底眼形）
3. 详情页显著说明：正文会发送给用户选择的第三方 AI；启用公共备用后还可能发往 Pollinations

## 提交检查清单

- [ ] 新 zip 含 `_locales/zh_CN/messages.json` 与 `default_locale: zh_CN`
- [ ] Store Listings 出现简体中文并 Complete
- [ ] 中文 Description / 搜索词 / 截图已填
- [ ] Markets 含目标市场
- [ ] 隐私与权限表单与 `lookon-privacy.html` 一致
- [ ] 详情显著说明第三方 AI 会接收页面内容
