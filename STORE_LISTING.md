# Chrome 应用商店上架清单 · 过目 Lookon

- **扩展 ID**：待分配（首次上传）
- **扩展版本**：0.10.0（与 `manifest.json` 一致）
- **包文件**：`artifacts/lookon-store/lookon-0.10.0.zip`
- **隐私政策**：https://my.onetone.app/privacy （已部署并验证：HTTP 200、零跳转 · 备用：https://www.onetone.app/lookon-privacy.html）
- **支持页 / 主页**：https://www.onetone.app/support.html · https://my.onetone.app/
- **商店截图**：`artifacts/lookon-store/lookon-sidepanel-1280x800.png`、`lookon-popup-1280x800.png`
- **分类**：Productivity（工作流程）/ 关键词 Productivity
- **语言**：中文（简体）

> 下面每一段都是**逐字粘贴**用的。表格里的字段名 = Chrome 开发者后台
> 「Privacy practices」标签页里的表单字段名。

---

## 1. 商店信息（Store listing）

### Name（≤45 字符）

```
过目 Lookon
```

### Short description（≤132 字符，浏览器扩展商店「简短说明」）

```
过目侧栏总结当前网页：打开侧栏即可页面解读、要点提炼、通俗讲解、译成中文。免填 API Key，Token 只存本机。
```

### Detailed description（≤16000 字符）

```
过目（Lookon）把 AI 阅读放进 Chrome 右侧栏。打开任意网页，点一下工具栏图标，右侧栏就在当前页面上做总结、提炼要点、通俗讲解、译成中文，或者直接追问。

【核心特点】

• 免填 API Key：Kilo / Pollinations 两个公共通道点一下就能用（第三方免费公共服务，不是 Kimi 会员）；也可以用微信扫码（商汤小浣熊）、CodeBuddy 网页登录（WorkBuddy）、设备登录（OpenCode Zen）或 Kimi 网页会员登录开通。

• 打开侧栏即可自动页面解读：侧栏停在某一页上时，会自动生成一次页面解读（正文够长、通道已开通、同一个页面同一份内容只跑一次）。不会在打开任意网页时自动弹出侧栏。

• 可切换通道与模型：每个通道有各自的模型列表，切换后立即生效。

• Token 与登录态只存在本机扩展存储里，不上传、也不同步到 Chrome 账号。

• 支持 Chrome 本机 AI：较新版本 Chrome 上可用 Gemini Nano，完全离线运行，不发起任何网络请求。

• 与过目阅读器联动：在过目站阅读器里选中文章，站内「AI 阅读」会自动做原文解读。右键菜单还可以把当前页「加入过目」，先存在本机，等你在已登录的过目站打开时再同步过去。

【使用步骤】

1. 安装后点工具栏图标，打开右侧「过目」侧栏
2. 先选公共通道点「一键启用」；或按提示扫码 / 登录
3. 打开要读的网页 —— 侧栏停在这页时会自动解读；也可以点「总结 / 要点 / 通俗讲 / 译成中文」
4. 需要时在下拉框切换模型

【隐私说明（请务必阅读）】

• 扩展没有自己的服务器，不向开发者发送任何数据，没有统计、没有埋点、没有遥测。

• 页面正文只会发往你启用的那一个模型通道。**在你启用任何通道之前，扩展只在本机读取正文用于判断，不会把任何内容发送到网络。**

• 侧栏打开期间，扩展每 4 秒刷新一次当前活动标签页的标题与正文，用来感知你切换了页面或内容有更新。这些内容只留在本机。

• 关闭侧栏即停止读取页面；在侧栏里断开某个通道后，正文不会再发往该通道；卸载扩展会删除全部本机数据。

• 完整隐私政策：https://my.onetone.app/privacy

【权限说明】

• 「读取和更改您在所有网站上的数据」：这是"总结你当前正在看的网页"这一核心功能所必需的 —— 扩展必须读到当前页面的正文才能做总结。请注意，**在侧栏没有打开的情况下，扩展不会读取任何页面**。

• 其余权限（tabs、scripting、storage、sidePanel、activeTab、contextMenus、declarativeNetRequestWithHostAccess）都只服务于上述单一用途，逐项理由见开发者后台的权限说明。

【关于公共通道】

Kilo 与 Pollinations 是第三方提供的免费公共通道，**不是过目提供的服务，也不是 Kimi 会员**。它们用于免 Key 的快速试用，长期稳定使用建议登录自己的 Kimi / CodeBuddy / OpenCode 账号。
```

---

## 2. Privacy practices（隐私实践标签页）

### Single purpose description（单一用途说明，≤1000 字符）

```
过目是一个侧栏 AI 阅读扩展：在 Chrome 右侧栏对用户当前正在浏览的那一个网页做总结、要点提炼、通俗讲解和翻译，并把结果显示在侧栏里，供用户继续追问；用户还可以把当前页面加入过目自己的阅读器收藏。除阅读辅助之外不提供其他功能，不修改用户浏览器设置，不做任何广告或内容注入。
```

### Permissions justification（每个权限一条，≤1000 字符）

**tabs**
```
读取当前活动标签页的 URL 与标题。侧栏需要知道「用户正在读哪一页」才能定位要总结的内容。扩展不会遍历或保存浏览历史，只读取当前活动标签这一个标签的 URL。
```

**scripting**
```
把读取当前页可见正文的脚本注入到用户当前正在浏览的标签页，用于取得待总结的页面文本，以及在过目站阅读器页面中注入内容桥以完成站内联动。这是"总结当前页面"这一核心功能唯一的数据获取方式。
```

**storage**
```
在本机扩展存储（chrome.storage.local）里保存：用户选择的通道与模型、提示词模板、剪藏内容、以及各通道登录后得到的 access token / refresh token。仅少量非敏感的界面偏好会同步到 chrome.storage.sync。数据不出本机，卸载扩展即全部删除。
```

**sidePanel**
```
在 Chrome 右侧栏显示扩展界面。这是扩展唯一的主要交互界面，也是"单一用途"（侧栏阅读助手）的实现方式。
```

**activeTab**
```
用户点击工具栏图标打开侧栏时，授予对当前标签页的临时访问权限，用于读取当前页正文。不需要常驻的站点访问权。
```

**contextMenus**
```
提供「用过目总结此页」右键菜单项，让用户可以在任意网页上直接发起总结。这是读取当前页正文的用户主动触发入口之一。
```

**declarativeNetRequestWithHostAccess**
```
仅在使用 WorkBuddy 通道时使用：扩展只针对 copilot.tencent.com 这一个域名，把请求的 User-Agent 头改写为标识 CodeBuddy CLI 的字符串，以便复用该服务面向其官方客户端开放的接口。该规则不影响其他任何域名，也不涉及其他请求头。
```

**host_permissions: https://*/**
```
读取用户当前正在浏览的网页正文用于总结 —— 这是扩展的核心功能，也是"在 Chrome 侧栏总结当前网页"这一单一用途的必要条件。扩展不会在侧栏未打开时读取任何页面；正文只会发送至用户自己启用的那一个模型通道，或在启用 Chrome 本机 AI 时完全不出本机。扩展没有统计、埋点或遥测，也不会将内容发送到开发者服务器。
```

**host_permissions: https://www.kimi.com/*、https://*.kimi.com/*、https://kimi.moonshot.cn/**
```
用于 Kimi 网页会员通道：读取用户已在 kimi.com 登录后保存在该站本地的登录态以完成会员对话同步，并向 kimi.com 发起对话请求。仅在用户主动选择该通道时使用。
```

**host_permissions: https://my.onetone.app/*、https://onetone.pages.dev/**
```
过目阅读器（本站）的域名。扩展在阅读器页面内注入内容桥，使站内「AI 阅读」能把原文交给侧栏通道处理并把结果显示回页面。扩展只与这两个域名通信，不上传任何内容到这两个站点。
```

**host_permissions: https://ai-gateway.kilo.ai/**
```
Kilo 公共通道的 AI 接口地址。仅在用户点击「一键启用」该通道后，向其发起模型请求。
```

**host_permissions: https://text.pollinations.ai/**
```
Pollinations 公共通道的 AI 接口地址。仅在用户点击「一键启用」该通道后，向其发起模型请求。
```

**host_permissions: https://xiaohuanxiong.com/**
```
小浣熊（商汤）通道的接口地址。仅在用户用微信扫码完成该通道登录后，向其发起模型请求。
```

**host_permissions: https://copilot.tencent.com/**
```
WorkBuddy（腾讯 CodeBuddy）通道的接口地址。仅在用户完成 CodeBuddy 网页登录后，向其发起模型请求；配套的 declarativeNetRequest 规则也只作用于这一个域名。
```

**host_permissions: https://opencode.ai/*、https://console.opencode.ai/**
```
OpenCode Zen 通道的设备登录授权与模型接口地址。仅在用户主动发起该通道的设备登录后使用。
```

**host_permissions: http://localhost/*、http://127.0.0.1/**
```
仅用于本地开发调试过目站时使用。这两个地址只指向用户自己的机器，不指向任何外部站点，正式发布的商店包中也仅保留此项以便本地联调。

（若审核认为多余，可从 manifest 中删除这两条后重新打包 —— 代码在无本地调试需求时不会访问它们。）
```

### Host permissions（合并栏：所有匹配模式一次说明 · 逐字粘贴）

商店后台「Privacy practices → Host permissions」是**一栏合并填写**（表单说明：该栏包含清单
`permissions` 与 `content_scripts` 字段里的全部匹配模式）。下面这段 851 字符（上限 1000）：

```
过目是侧栏 AI 阅读扩展，唯一用途是对用户当前正在浏览的那一个网页做总结、要点提炼、通俗讲解和翻译，因此需要读取网页的可见正文。

为什么是全站 https：侧栏是常驻面板，不是弹出窗口。用户打开侧栏后会继续切标签、切网站，页面本身也会刷新；扩展每 4 秒读取一次当前活动标签页的标题与正文，并在标签切换、页面加载完成时重读，才能让侧栏始终对应用户正在看的那一页。activeTab 只覆盖"用户点击扩展图标那一刻"的标签页、且页面跳转后即失效，撑不住跨标签的持续读取；optional_host_permissions 需要用户逐站点授权，也不符合"随手打开任意网页就解读"的用法。

读取范围严格受限：只读当前活动标签页，不遍历标签页、不记录浏览历史；侧栏未打开时不读任何页面；自动解读会跳过登录、注册、支付、结算、后台与 Chrome 应用商店页面。读到的正文只用于生成用户请求的结果，且只发往用户自己开启的那一个模型通道；使用 Chrome 本机 AI 时完全不出本机。扩展没有统计、埋点、遥测，不向开发者服务器发送任何内容。

其余匹配模式各自对应具体通道或站点：kimi.com 与 kimi.moonshot.cn 是 Kimi 网页会员通道的登录态；my.onetone.app 与 onetone.pages.dev 是过目阅读器站内联动（content script 只注入这两个域名和本机调试地址）；ai-gateway.kilo.ai 与 text.pollinations.ai 是两个公共通道的模型接口；xiaohuanxiong.com 是小浣熊通道；copilot.tencent.com 是 CodeBuddy 通道，配套的 DNR 规则也仅作用于此域名且只改写 User-Agent；opencode.ai 与 console.opencode.ai 是 OpenCode Zen 的设备登录与模型接口；localhost 与 127.0.0.1 仅用于本机调试。
```

**若审核追问「https://*/* 是否过宽」**（回复邮件 / 补充说明，729 字符）：

```
关于 https://*/* 是否过宽：

扩展的核心能力是"侧栏始终对应你正在看的那一页"。侧栏是常驻面板：用户点开侧栏后继续在浏览器里切标签、切网站，页面也会自己刷新。扩展每 4 秒读取当前活动标签页的标题与正文，并在标签切换（tabs.onActivated）和页面加载完成（tabs.onUpdated）时重读。Chrome 的 activeTab 权限只授予"用户点击扩展图标那一刻"的标签页，且该授权在页面跳转后即失效，无法覆盖跨标签、跨跳转的持续读取；若改用 optional_host_permissions，则用户每换一个网站都要手动授权一次，与"打开任意网页随手就解读"的产品形态不符。

除此之外，全站权限只被用于一处后台标签读取：用户在过目阅读器里点"AI 阅读"、而服务端全文抽取失败时，扩展会在后台标签打开该文章的原文链接并抽取正文（由用户点击触发，非自动）。

我们已做的收敛：content script 只注入 my.onetone.app 与 onetone.pages.dev 两个域名（加本机调试地址），不做全站注入；除 https://*/* 外，所有通道与站点都单独列出精确域名，没有使用任何通配子域；已移除 http://*/* 与 *.pages.dev 通配；DNR 规则只有一条、只针对 copilot.tencent.com、只改写 User-Agent 头。

数据流向：读到的正文只发往用户自己开启的那一个模型通道，或在使用 Chrome 本机 AI 时完全不出本机。扩展没有统计、埋点、遥测，也不向开发者服务器发送任何内容。完整隐私政策：https://my.onetone.app/privacy
```

### 逐条模式对照（自己核对用，后台不必填）

| 匹配模式 | 用途 | 何时发生 |
|---|---|---|
| `https://*/*` | ① 读当前活动标签页正文（侧栏总结）；② 过目阅读器「AI 阅读」在服务端全文抽取失败时，后台标签打开原文链接抽正文 | ① 侧栏打开时每 4 秒 + 标签切换 + 页面加载完成；② 用户在阅读器里点「AI 阅读」后 |
| `https://www.kimi.com/*`、`https://*.kimi.com/*`、`https://kimi.moonshot.cn/*` | Kimi 网页会员通道：读该站本地的登录态完成会员会话 | 用户选择该通道时 |
| `https://my.onetone.app/*`、`https://onetone.pages.dev/*` | 过目阅读器站内联动：注入内容桥，把原文交给侧栏通道并把结果回填页面 | 打开这两个域名时（`document_start`） |
| `https://ai-gateway.kilo.ai/*` | Kilo 公共通道的模型接口 | 用户点「一键启用」后 |
| `https://text.pollinations.ai/*` | Pollinations 公共通道的模型接口 | 同上 |
| `https://xiaohuanxiong.com/*` | 小浣熊（商汤）通道的接口 | 微信扫码登录后 |
| `https://copilot.tencent.com/*` | WorkBuddy（腾讯 CodeBuddy）通道接口；DNR 规则也仅作用此域名，且只改写 User-Agent | CodeBuddy 网页登录后 |
| `https://opencode.ai/*`、`https://console.opencode.ai/*` | OpenCode Zen 的设备登录授权与模型接口 | 用户发起设备登录后 |
| `http://localhost/*`、`http://127.0.0.1/*` | 本机调试过目站，不指向任何外部站点 | 仅开发时 |

content_scripts 只有一条规则，注入 `content-bridge.js` 到
`https://my.onetone.app/*`、`https://onetone.pages.dev/*`、`http://localhost/*`、`http://127.0.0.1/*`
—— **不做全站注入**，作用仅是把过目阅读器页面与侧栏通道连起来（页面内 `postMessage` 转发，不外传内容）。

### Remote code（远程代码）

```
No, I am not using remote code.
```
补充说明（如果审核追问）：
```
扩展不执行任何远程代码：包内没有 eval / new Function / 远程 importScripts，也没有动态注入远程脚本。所有 JavaScript 都随包发布，运行时不从网络拉取任何脚本或代码。
```

### Data usage（数据使用）

**第一组：勾选你收集/使用的数据类型**

| 勾选 | 用途说明（填在对应的 justification 框里） |
|---|---|
| ☑ Website content / 网页内容 | 读取用户当前活动标签页的可见正文，仅用于生成用户请求的总结、要点、通俗讲解或翻译，并发送至用户自己启用的模型通道。未启用通道时不发送到任何地方。 |
| ☑ User activity / 用户活动 | 读取当前活动标签页的 URL 与标题，用于定位待总结的页面。不收集浏览历史。 |
| ☑ User inputs / 用户输入 | 用户在侧栏输入框里提出的问题（追问内容），随同页面正文一起发送至用户选定的模型通道。 |
| ☑ Authentication information / 认证信息 | 各通道登录后得到的 access token / refresh token，保存于本机扩展存储用于保持登录态，不发送到开发者服务器。 |
| ☐ Personally identifiable information | 不收集 |
| ☐ Financial information / Health and medical / Personal communications / Location / Web history / Web page activity / User identifiers / Advertising / Other | 不收集 |

**第二组：限制使用认证（certifications）—— 全部勾选**

```
☑ I do not sell or transfer user data to third parties except as described in the limited use disclosure
☑ I do not use or transfer user data for purposes unrelated to my item's single purpose
☑ I do not use or transfer user data for determining creditworthiness or lending
```

---

## 3. 上传步骤

### 3.1 先决条件

1. **Chrome 开发者账号**：注册 Chrome 应用商店开发者账号（一次性 5 美元）。入口 https://chrome.google.com/webstore/devconsole
2. **隐私政策先上线**：商店表单里必须填一个能公开打开的 URL。部署方式见下方「隐私政策部署」。
3. **截图**：已生成，见 `artifacts/lookon-store/`。

### 3.2 隐私政策部署（✅ 主用已上线并验证）

```bash
# ✅ 方案 B（主用）：过目站 = Cloudflare Pages 项目 efqljinkeatzpobvuouj
#    已部署完成：https://my.onetone.app/privacy → HTTP 200、零跳转
#    部署快照：https://b77212d3.efqljinkeatzpobvuouj.pages.dev/privacy
#    部署命令（以后要重推时用这条，别用 npx --yes wrangler@latest）：
#      cd E:\voice-pilot\daily-image-site-open
#      node tools\refresh-token.mjs          # OAuth token 只活 1 小时，必须先续
#      node node_modules\wrangler\bin\wrangler.js pages deploy published \
#           --project-name efqljinkeatzpobvuouj --branch main --commit-dirty=true
#    验证：curl -sI https://my.onetone.app/privacy   → 200，且 num_redirects=0
#
# 方案 A（备用）：一声官网（website/ 目录，GitHub Actions 自动发布）
#   1. 新增 website/lookon-privacy.html 已就位
#   2. 提交并推送到 master，等 GitHub Actions 的 Deploy website 跑完
#   3. 验证：curl -I https://www.onetone.app/lookon-privacy.html
```

> 两个 URL 指向同一份政策文本（`docs/lookon-privacy.md` 是权威版本）。
>
> ⚠️ `published/` 不在 git 里（被 `.gitignore` 忽略）→ `published/site/privacy.html` 和
> `published/_redirects` **只存在于本机磁盘**。清空/重建 `published/` 会把隐私页弄丢，
> 重推前先确认这两个文件还在。
>
> ⚠️ Pages 的 HTML handling 会把 `.html` 去掉并 308 —— `_redirects` 的目标要写**不带扩展名**
> 的形式（`/privacy /site/privacy 200`），写成 `/site/privacy.html` 会多一跳 308。
> **提交前必须自己 curl 一次确认 200**，审核时打不开会被直接打回。

### 3.3 打包

```bash
node scripts/package-lookon-store.mjs
# 产物：artifacts/lookon-store/lookon-0.10.0.zip
```

打包脚本会自动排除 `test-*.mjs`、`README.md`、`STORE_LISTING.md` 等非运行时文件，
并在打包前做一次自检（manifest 校验 + 密钥扫描）。

### 3.4 后台填表

1. 打开 https://chrome.google.com/webstore/devconsole → 「添加新商品」
2. 上传 zip
3. **Store listing** 标签：粘贴第 1 节的 Name / Short description / Detailed description
4. **Privacy practices** 标签：粘贴第 2 节的内容 + 填隐私政策 URL
5. **Screenshots**：上传 `lookon-sidepanel-1280x800.png`（1280×800）
6. **Distribution**：勾选销售地区
7. 提交审核

### 3.5 审核周期预期

- 首次提交被拒率行业基线约 20%
- 常规 1–3 个工作日；涉及敏感权限（本次的全站 host 权限）可能拖到 10 天以上
- 被拒后按驳回邮件里指的具体条款改，重新打包上传

---

## 4. 上架前自检清单

- [x] `node scripts/test-lookon.mjs` 全绿
- [x] `node scripts/shoot-lookon-store.mjs` 扩展能加载、侧栏无 console 报错、截图已生成
- [x] manifest 无 `http://*/*`、无 `https://*.pages.dev/*` 通配
- [x] 扩展包内无硬编码密钥（讯飞通道已移除）
- [x] 隐私政策文本与实际代码行为一致（4 秒轮询、自动解读触发条件都在文案里写明）
- [x] 隐私政策页面已部署并验证：https://my.onetone.app/privacy → HTTP 200、零跳转、内容含全部关键段
- [x] zip 已打包（131 KB / 29 条目）并自检通过
- [ ] 后台表单逐项填完
