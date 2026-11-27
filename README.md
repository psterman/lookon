# Lookon（过目 · Chrome 伴侣扩展）

## 已保存回答 MVP（v0.10.90）

侧栏顶栏的书签按钮打开本地“已保存”。启用后，Kimi 对话回答会出现保存按钮；其他页面可在侧栏用“保存当前页选中文字”。记录存于 IndexedDB `lookon-saved-answers`，支持中文连续词、代码和数字的本地关键词搜索、平台/日期筛选、完整内容查看、导出 JSON、删除，以及回到来源页。

Kimi 是首个实验性适配器：优先使用消息 ID，其次使用回答正文、相邻问题和前后文定位；多个候选只展示候选，不自动误报成功。图片、附件和临时链接不作为备份保存；回答保存时会标注“可能未完成”。记录不会进入现有过目阅读历史或云端同步队列。

启用 Kimi 保存入口是用户操作，动态注册的页面脚本仅匹配 `www.kimi.com`、`kimi.com` 和 `kimi.moonshot.cn`。卸载扩展或清除浏览器数据可能丢失本地记录，请先导出。真实登录页面未在当前环境验证，发布前需人工在已登录 Kimi 会话中检查选择器和生成中状态。

侧边栏 AI 阅读：**免填 API Key**。选公共通道 → 一键/扫码/登录开通 → 切换模型 → 总结或自动页面解读。  
图标与字标沿用过目品牌定稿（原版 3-01）。Token 只存在扩展本机存储。

## 当前通道（v0.8）

### 公共通道（点一下）

| 通道 | 开通 | 模型 |
|---|---|---|
| Kilo（公共通道） | 一键启用 | `kilo-auto/free` |
| Pollinations（公共通道） | 一键启用 | `gpt-oss-20b` 等 |
| Gemini（本机） | 检测并启用 | Chrome 内置 Gemini Nano（老版本/设备可能不可用） |

> 公共通道为第三方免 Key 服务，**不是** Kimi 会员。

### 扫码 / 登录（不填 API）

| 通道 | 开通 | 模型 |
|---|---|---|
| Raccoon（商汤） | 侧栏微信扫码 | SenseNova Flash Lite / Flash |
| WorkBuddy | 打开网页登录 | DeepSeek Flash / GLM |
| OpenCode Zen | 设备登录（授权页 / 扫码） | `big-pickle` / `grok-code` |
| Kimi 网页会员 | 打开 kimi.com 登录后同步 | Kimi 网页对话 |

## 自动解读（v0.9）

- **过目阅读器**（`my.onetone.app` / `*.pages.dev` / 本地 portal）：选中文章 → 等待原文正文 → 站内「AI 阅读」栏自动「原文解读」；换篇用 `requestGen + selectedUrl` 防串答。桥接协议 `guomu-kimi-v1`（`messages[]` 透传）。未装扩展时站内提示侧载；已装可一键启用 **免 Key 公共通道**（Kilo / Pollinations，**不是** Kimi 会员）。
- **普通网页**：「跟随解读」**默认关闭**。须在设置里显式开启并确认披露后，才会在切页时自动解读（正文够长、通道已开通、同 tab+URL+内容指纹只跑一次）。**不会**在打开任意网页时自动弹出侧栏。
- 过目域名上侧栏**不抢跑**；受限页 / 登录页 / 支付页跳过；用户手动提问会取消挂起的自动任务。

## v0.9.10

- 提示模板：设置里弹窗编辑（内置可改可删），大框预览提示词
- 通道列表：品牌图标 + 关闭按钮；登录成功留提示页再关
- WorkBuddy / OpenCode：到期自动 refresh，避免重启后掉登录
- 内容桥 `sendMessage` 空指针防护；本机 AI 支持 downloadable + 进度提示

## v0.9.11

- AI 回复 Markdown 排版（标题 / 列表 / 加粗 / 代码）
- 过目站「AI 阅读」流式输出：扩展 `chat_delta` → 内容桥 → 页面气泡
- 侧栏与站内侧栏气泡样式对齐（芯片 / 输入框 / 流式光标）

## v0.9.13

- 扩展更新后自动刷新过目页，清掉失效 content-script 的 `sendMessage` / `context invalidated`
- 内容桥可重装；`sendMessage` 全路径吞错
- 本机 AI 补齐官方 output 语言；侧栏失效时提示关闭重开

## 1 分钟装上（开发者侧载）

1. Chrome 打开 `chrome://extensions`
2. 打开「开发者模式」
3. 「加载已解压的扩展程序」→ 选本目录 `extensions/lookon`
4. **点工具栏扩展图标** → 打开右侧 **Lookon**
5. 优先选 **Kilo / Pollinations** 一键启用 → 打开任意网页 → 手动总结；若需切页自动解读，在设置中开启「跟随解读」

> 改完代码后请在 `chrome://extensions` 点本扩展的「重新加载」。若以前加载过 `onetone-kimi-bridge`，请移除旧目录后按新路径重载。

## 小白流程

1. 选公共通道 → 点一键启用  
2. 或选扫码 / 登录通道 → 按提示完成  
3. 在「模型」下拉切换  
4. 用 **页面解读 / 总结 / 要点 / 通俗讲 / 译成中文**，或底部提问

## 页面怎么调

扩展会在 `my.onetone.app` / `*.pages.dev` / `localhost` 注入 bridge（`guomu-kimi-v1`）。过目站通过 `kimiBridge` 发 `messages[]`；也可引入 `page-client.js`：

```js
const st = await LookonBridge.status();
if (!st.loggedIn) await LookonBridge.login();
const { answer } = await LookonBridge.summarize(title, articleText);
```

## 自检

```bash
node scripts/test-lookon.mjs
```
