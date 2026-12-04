# 过目 · Lookon

Chrome / Edge 扩展。侧栏读当前页；对话站可搜本机会话；可选划词与悬浮球；B 站 / YouTube 字幕学习轨。

**界面语言（与扩展设置一致）：** [简体中文](#zh) · [繁體中文](#zh-tw) · [English](#en) · [日本語](#ja) · [한국어](#ko) · [Español](#es) · [Русский](#ru)

<p align="center">
  <img src="docs/readme/manage-ai.gif" alt="过目 · 管理 AI" width="720" />
</p>

<p align="center">
  <img src="docs/readme/sessions.png" alt="会话列表" width="360" />
  &nbsp;
  <img src="docs/readme/session-detail.jpg" alt="会话详情" width="360" />
</p>

<p align="center">
  <img src="docs/readme/youtube-rail.jpg" alt="YouTube 字幕轨" width="360" />
  &nbsp;
  <img src="docs/readme/ask-overlay.jpg" alt="页面追问浮层" width="360" />
</p>

| | |
|---|---|
| 版本 | `0.11.37`（`manifest.json`） |
| 仓库 | [github.com/psterman/lookon](https://github.com/psterman/lookon) |
| 更新 | [CHANGELOG.md](./CHANGELOG.md) |
| 隐私 | https://www.onetone.app/lookon-privacy.html |
| 许可 | [Apache-2.0](./LICENSE) · 第三方与商标见 [NOTICE](./NOTICE) |

商店文案：[STORE_LISTING.md](./STORE_LISTING.md) · [EDGE_STORE_LISTING.md](./EDGE_STORE_LISTING.md) · [CHROME_PRIVACY_DASHBOARD.md](./CHROME_PRIVACY_DASHBOARD.md)

---

<a id="zh"></a>
## 简体中文

**过目**帮你在浏览器里读网页、找以前问过 AI 的话。总结 / 要点 / 通俗讲 / 翻译 / 追问；对话页有 AI 目录；会话与收藏默认在本机；视频页可搜字幕、记时间戳。

### 三步上手

1. **装上并打开侧栏**  
   [Download ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) 或 `git clone https://github.com/psterman/lookon.git` → `chrome://extensions`（Edge：`edge://extensions`）→ 开发者模式 →「加载已解压的扩展程序」→ 选含 `manifest.json` 的仓库根目录 → 点工具栏图标（或 `Alt+K`）开侧栏。

2. **开通通道或接上本机 Agent**  
   侧栏选 **Kilo** / **波利公共** → 一键启用（免 API Key）；或登录 Kimi / WorkBuddy / 小浣熊 / OpenCode Zen；Google Chrome 可选本机 Gemini Nano。需要汇总 Codex / Claude Code / MiniMax 等本地会话时，到「管理 AI」连接文件夹。

3. **开始用**  
   任意网页点 **总结**（`Alt+S`）或 **翻译**（`Alt+T`）；在 ChatGPT / Claude / Gemini 等对话站搜本机会话、收藏单条；B 站 / YouTube 用字幕轨检索、跳转、记笔记。

不必装 Node。已从 Chrome / Edge 商店安装的也可以继续用商店版；本仓库方便看源码、提 Issue、试未上架改动。

### 隐私要点

- **无自建解读服务器、无统计埋点**：扩展不把 AI 解读用的页面正文发给开发者做广告或画像。
- **会话 / 收藏默认本机**：IndexedDB 与你授权的本机 Agent 目录；卸载或清站点数据可能丢失，请先导出。
- **你主动才出站**：总结、追问、跟随解读（默认关）时，正文与提示只发往**你选定的**第三方通道；本机 Gemini 在设备上推理。
- **增强项默认关**：划词工具栏、悬浮球、跟随解读、Jina、公共备用、过目站联动等需你手动开启并确认。
- **完整政策**：[lookon-privacy.html](https://www.onetone.app/lookon-privacy.html) · [docs/lookon-privacy.md](./docs/lookon-privacy.md)

### 做什么

| | 默认 |
|---|---|
| 侧栏解读当前页 | 开（先开通通道） |
| 划词工具栏 / 页面悬浮球 | 关 |
| 对话页 AI 目录、本机会话记忆与收藏 | 随「已保存」；网页自动同步可关 |
| 本机 Agent 文件夹（Codex / Claude Code / WorkBuddy / DSH / MiniMax / Qwen 等） | 你主动连接 |
| B 站 / YouTube 字幕学习轨 | 在支持的视频页可用 |
| 跟随解读、过目站联动、Jina 抽文、公共通道备用 | 关 |

**解读通道：** 公共一键 — Kilo、Pollinations（第三方免 Key，不是 Kimi 会员）；本机 — Gemini Nano（仅 Google Chrome，Built-in AI）；登录 — 小浣熊扫码、WorkBuddy、OpenCode Zen、Kimi 网页（可退出／换账号）。侧栏「通道与模型」全屏选择；划词输入支持 `@` 引用标签页／模板／附件。

**对话站：** Kimi、ChatGPT、Gemini、DeepSeek、豆包、元宝、WorkBuddy、MiniMax、Claude、Qwen、Perplexity 等。开发侧载可含 `localhost:3080`（DeepSeek Harness）；**商店包会去掉该权限**。Claude / Gemini 可按需同步网页历史到本机。

界面可在设置里切：**简体中文 / 繁體中文 / English / 日本語 / 한국어 / Español / Русский**（也可跟浏览器语言）。

快捷键：`Alt+K` 侧栏 · `Alt+S` 总结 · `Alt+T` 翻译。

贡献见 [CONTRIBUTING.md](./CONTRIBUTING.md)；漏洞见 [SECURITY.md](./SECURITY.md)。

```bash
node test-chat-prefs.mjs
node scripts/package-lookon-store.mjs          # Chrome zip
node scripts/package-lookon-store.mjs --edge   # Edge zip
```

Fork 可以，但请换名称和图标，不要冒充官方「过目 / Lookon」。

---

<a id="zh-tw"></a>
## 繁體中文

**過目（Lookon）** 是 Chrome / Edge 擴充功能：側欄解讀目前網頁；在支援的 AI 對話站整理與搜尋本機對話；可選劃詞工具列與頁面懸浮球。

### 三步上手

1. [Download ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) 或 `git clone` → 開發人員模式載入未封裝項目  
2. 側欄選 **Kilo** / **波利公共** 一鍵啟用，或登入自有通道／連接本機 Agent  
3. 網頁按 **總結**（`Alt+S`）；對話站搜尋本機會話；B 站 / YouTube 可用字幕軌

### 隱私要點

無自建解讀伺服器、無統計埋點；會話／收藏預設本機；雲端通道僅在你主動解讀時收到正文。完整政策見 [lookon-privacy.html](https://www.onetone.app/lookon-privacy.html)。

更多說明見上方[簡體中文](#zh)。授權：[Apache-2.0](./LICENSE)。

---

<a id="en"></a>
## English

**Lookon** is a Chrome / Edge extension: a side panel for the current page, local search across supported AI chat sites, optional selection toolbar / page FAB, and subtitle study rails on Bilibili / YouTube.

### Three steps

1. [Download ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) or `git clone` → Load unpacked from `chrome://extensions`  
2. Enable **Kilo** / **Pollinations** (or sign in / connect local Agent folders)  
3. **Summarize** any page (`Alt+S`); search local chats on supported sites; use the subtitle rail on video pages

### Privacy highlights

No Lookon-operated inference server; no analytics. Sessions and bookmarks stay on-device by default. Cloud channels receive page text only when you act (or enable follow-along). Full policy: [lookon-privacy.html](https://www.onetone.app/lookon-privacy.html).

Shortcuts: `Alt+K` panel · `Alt+S` summarize · `Alt+T` translate. License: [Apache-2.0](./LICENSE). More detail in [简体中文](#zh).

---

<a id="ja"></a>
## 日本語

**Lookon（过目）** は Chrome / Edge 拡張機能です。サイドパネルで今のページを要約・翻訳・質問。対応する AI チャットサイトではローカルに会話を残して検索できます。

### 三つの手順

1. ZIP / `git clone` → パッケージ化されていない拡張機能を読み込む  
2. **Kilo** / **Pollinations** を有効化（またはログイン／ローカル Agent 接続）  
3. ページで **要約**（`Alt+S`）。詳細は [简体中文](#zh) / [English](#en)

プライバシー要約：独自推論サーバなし・計測なし・会話は原則端末内。方針：https://www.onetone.app/lookon-privacy.html

---

<a id="ko"></a>
## 한국어

**Lookon（过目）** 은 Chrome / Edge 확장 프로그램입니다. 사이드 패널로 현재 페이지를 요약·번역·질문하고, 지원되는 AI 채팅 사이트에서는 대화를 기기에 남겨 검색할 수 있습니다.

### 세 단계

1. ZIP / `git clone` → 압축 해제된 확장 프로그램 로드  
2. **Kilo** / **Pollinations** 활성화（또는 로그인 / 로컬 Agent 연결）  
3. 페이지에서 **요약**(`Alt+S`). 자세한 내용: [简体中文](#zh) / [English](#en)

개인정보: 자체 추론 서버·통계 없음, 대화는 기본적으로 기기에 저장. https://www.onetone.app/lookon-privacy.html

---

<a id="es"></a>
## Español

**Lookon** es una extensión para Chrome / Edge: panel lateral, búsqueda local en chats de IA compatibles, y barra de subtítulos en Bilibili / YouTube.

### Tres pasos

1. ZIP / `git clone` → Cargar descomprimida  
2. Activa **Kilo** / **Pollinations** (o inicia sesión / conecta Agent local)  
3. **Resumir** (`Alt+S`). Más detalle: [English](#en) / [简体中文](#zh)

Privacidad: sin servidor de inferencia propio ni analítica; chats en el dispositivo por defecto. https://www.onetone.app/lookon-privacy.html

---

<a id="ru"></a>
## Русский

**Lookon** — расширение Chrome / Edge: боковая панель, локальный поиск по AI-чатам, дорожка субтитров на Bilibili / YouTube.

### Три шага

1. ZIP / `git clone` → загрузить распакованное  
2. Включить **Kilo** / **Pollinations** (или войти / подключить локальный Agent)  
3. **Суммировать** (`Alt+S`). Подробнее: [English](#en) / [简体中文](#zh)

Конфиденциальность: нет своего сервера вывода и аналитики; чаты по умолчанию на устройстве. https://www.onetone.app/lookon-privacy.html

---

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=psterman/lookon&type=Date)](https://star-history.com/#psterman/lookon&Date)

---

## 支持一下

如果过目对你有用，欢迎扫码请作者喝杯咖啡（支付宝 / 微信）：

<p align="center">
  <img src="docs/readme/alipay-qr.jpg" alt="支付宝赞赏码" width="280" />
  &nbsp;&nbsp;
  <img src="docs/readme/wechat-qr.png" alt="微信赞赏码" width="280" />
</p>
