# 过目 · Lookon

Chrome / Edge 扩展。侧栏读当前页；对话站可搜本机会话；可选划词与悬浮球。

**界面语言（与扩展设置一致）：** [简体中文](#zh) · [繁體中文](#zh-tw) · [English](#en) · [日本語](#ja) · [한국어](#ko) · [Español](#es) · [Русский](#ru)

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

**过目**帮你在浏览器里读网页、找以前问过 AI 的话。总结 / 要点 / 通俗讲 / 翻译 / 追问；对话页有 AI 目录；会话与收藏默认在本机。

### 30 秒装上

1. [Download ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) 或 `git clone https://github.com/psterman/lookon.git`
2. `chrome://extensions`（Edge：`edge://extensions`）→ 开发者模式 →「加载已解压的扩展程序」→ 选含 `manifest.json` 的仓库根目录
3. 点工具栏图标开侧栏 → 选 **Kilo** 或 **波利公共** → 一键启用
4. 打开任意网页，点 **总结**（`Alt+S`）

不必装 Node，公共通道不用填 API Key。已从 Chrome 商店安装的也可以继续用商店版；本仓库方便看源码、提 Issue、试未上架改动。

### 做什么

| | 默认 |
|---|---|
| 侧栏解读当前页 | 开（先开通通道） |
| 划词工具栏 / 页面悬浮球 | 关 |
| 对话页 AI 目录、本机会话记忆与收藏 | 随「已保存」；网页自动同步可关 |
| 本机 Agent 文件夹（Codex / Claude Code / WorkBuddy / DSH / MiniMax / Qwen 等） | 你主动连接 |
| 跟随解读、过目站联动、Jina 抽文、公共通道备用 | 关 |

**解读通道：** 公共一键 — Kilo、Pollinations（第三方免 Key，不是 Kimi 会员）；本机 — Gemini Nano（仅 Google Chrome，Built-in AI）；登录 — 小浣熊扫码、WorkBuddy、OpenCode Zen、Kimi 网页（可退出／换账号）。侧栏「通道与模型」全屏选择；划词输入支持 `@` 引用标签页／模板／附件。

**对话站：** Kimi、ChatGPT、Gemini、DeepSeek、豆包、元宝、WorkBuddy、MiniMax、Claude、Qwen、Perplexity 等。开发侧载可含 `localhost:3080`（DeepSeek Harness）；**商店包会去掉该权限**。Claude / Gemini 可按需同步网页历史到本机。

数据在本机 IndexedDB；卸载或清站点数据可能丢，请先导出。云端通道解读时正文会发往**你选的**第三方服务；本机 Gemini 在设备上推理。扩展无自建解读服务器、无统计埋点。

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

### 30 秒安裝

1. [Download ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) 或 `git clone https://github.com/psterman/lookon.git`
2. 開啟 `chrome://extensions` → 開發人員模式 →「載入未封裝項目」→ 選含 `manifest.json` 的資料夾
3. 點工具列圖示 → 選 **Kilo** 或 **波利公共** → 一鍵啟用
4. 開啟網頁，點 **總結**（`Alt+S`）

免 Node、公共通道免 API Key；Google Chrome 可選本機 Gemini Nano。對話與收藏預設存在本機；雲端通道解讀時內文會送到**你選擇的**第三方 AI；本機 Gemini 在裝置上推理。擴充本身無自建解讀伺服器、無統計埋點。

介面語言（設定可改）：簡體中文 / 繁體中文 / English / 日本語 / 한국어 / Español / Русский。

授權：[Apache-2.0](./LICENSE)。請勿以「過目 / Lookon」名稱或圖示冒充官方。更多說明見上方[簡體中文](#zh)。

---

<a id="en"></a>
## English

**Lookon** is a Chrome / Edge extension: a side panel for the current page, local search across supported AI chat sites, plus optional selection toolbar and page FAB.

### Install in ~30 seconds

1. [Download ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) or `git clone https://github.com/psterman/lookon.git`
2. Open `chrome://extensions` (Edge: `edge://extensions`) → Developer mode → Load unpacked → pick the repo root (the folder with `manifest.json`)
3. Open the side panel from the toolbar → choose **Kilo** or **Pollinations** → one-tap enable
4. Open any page → **Summarize** (`Alt+S`)

No Node. Public channels need no API key. On Google Chrome you can also use on-device **Gemini Nano** (Chrome Built-in AI). Chat snapshots and bookmarks stay in the browser by default. Cloud channels receive page text only when you pick them; on-device Gemini runs locally. No Lookon-operated inference server; no analytics.

**UI languages** (Settings, or follow the browser): 简体中文 · 繁體中文 · English · 日本語 · 한국어 · Español · Русский.

Shortcuts: `Alt+K` panel · `Alt+S` summarize · `Alt+T` translate.

License: [Apache-2.0](./LICENSE). See [NOTICE](./NOTICE) for third-party and trademark notes. Forks must not use the Lookon / 过目 name or icons as if they were the official build. Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md). Security: [SECURITY.md](./SECURITY.md).

Version `0.11.37`. Store packaging strips `localhost` host permissions and all dotfiles (except `_locales`); details in the [简体中文](#zh) section and [STORE_LISTING.md](./STORE_LISTING.md).

---

<a id="ja"></a>
## 日本語

**Lookon（过目）** は Chrome / Edge 拡張機能です。サイドパネルで今のページを要約・翻訳・質問。対応する AI チャットサイトではローカルに会話を残して検索できます。選択ツールバーとページ上のフローティングボタンは任意です。

### 約 30 秒で入れる

1. [ZIP をダウンロード](https://github.com/psterman/lookon/archive/refs/heads/main.zip) または `git clone https://github.com/psterman/lookon.git`
2. `chrome://extensions` → デベロッパーモード →「パッケージ化されていない拡張機能を読み込む」→ `manifest.json` があるフォルダ
3. ツールバーアイコンでサイドパネル → **Kilo** または **Pollinations** をワンタップ有効化
4. 任意のページで **要約**（`Alt+S`）

Node 不要。公開チャンネルは API キー不要。Google Chrome では端末内の Gemini Nano も選べます。会話・お気に入りは既定で端末内。クラウド解釈の本文は**選んだ**第三者チャネルへ；本機 Gemini は端末内で推論。Lookon 独自の推論サーバや計測はありません。

UI 言語：简体中文 / 繁體中文 / English / 日本語 / 한국어 / Español / Русский（設定で変更可）。

ライセンス：[Apache-2.0](./LICENSE)。「过目 / Lookon」名称・アイコンを公式のように使わないでください。詳細は [English](#en) / [简体中文](#zh)。

---

<a id="ko"></a>
## 한국어

**Lookon（过目）** 은 Chrome / Edge 확장 프로그램입니다. 사이드 패널로 현재 페이지를 요약·번역·질문하고, 지원되는 AI 채팅 사이트에서는 대화를 기기에 남겨 검색할 수 있습니다. 선택 툴바·페이지 플로팅 버튼은 선택 사항입니다.

### 약 30초 설치

1. [ZIP 다운로드](https://github.com/psterman/lookon/archive/refs/heads/main.zip) 또는 `git clone https://github.com/psterman/lookon.git`
2. `chrome://extensions` → 개발자 모드 →「압축해제된 확장 프로그램을 로드합니다」→ `manifest.json` 이 있는 폴더
3. 툴바 아이콘으로 사이드 패널 → **Kilo** 또는 **Pollinations** 원탭 사용
4. 아무 페이지에서 **요약**(`Alt+S`)

Node 불필요. 공개 채널은 API 키 없음. Google Chrome에서는 기기 내 Gemini Nano도 선택 가능. 대화·북마크는 기본 로컬 저장. 클라우드 해석 시 본문은 **선택한** 제3자 채널로; 본기 Gemini는 기기에서 추론. Lookon 자체 추론 서버·통계 없음.

UI 언어: 简体中文 / 繁體中文 / English / 日本語 / 한국어 / Español / Русский (설정에서 변경).

라이선스: [Apache-2.0](./LICENSE). Lookon / 过目 이름·아이콘을 공식처럼 쓰지 마세요. 자세한 내용: [English](#en) / [简体中文](#zh).

---

<a id="es"></a>
## Español

**Lookon** es una extensión para Chrome / Edge: panel lateral para la página actual, búsqueda local en chats de IA compatibles, y barra de selección / botón flotante opcionales.

### Instalar en ~30 segundos

1. [Descargar ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) o `git clone https://github.com/psterman/lookon.git`
2. `chrome://extensions` → Modo de desarrollador → Cargar descomprimida → carpeta con `manifest.json`
3. Icono de la barra → panel → **Kilo** o **Pollinations** → activar en un toque
4. Abre una página → **Resumir** (`Alt+S`)

Sin Node. Canales públicos sin API key. En Google Chrome también puedes usar Gemini Nano en el dispositivo. Chats y favoritos quedan en el equipo por defecto. Los canales en la nube reciben el texto solo si los eliges; Gemini local razona en el dispositivo. Sin servidor de inferencia propio ni analítica.

Idiomas de la UI: 简体中文 / 繁體中文 / English / 日本語 / 한국어 / Español / Русский.

Licencia: [Apache-2.0](./LICENSE). No uses el nombre o iconos de Lookon / 过目 como si fueran la versión oficial. Más detalle: [English](#en) / [简体中文](#zh).

---

<a id="ru"></a>
## Русский

**Lookon** — расширение Chrome / Edge: боковая панель для текущей страницы, локальный поиск по поддерживаемым AI-чатам, по желанию — панель выделения и плавающая кнопка.

### Установка за ~30 секунд

1. [Скачать ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) или `git clone https://github.com/psterman/lookon.git`
2. `chrome://extensions` → Режим разработчика → «Загрузить распакованное расширение» → папка с `manifest.json`
3. Иконка на панели → боковая панель → **Kilo** или **Pollinations** → включить в один шаг
4. Откройте страницу → **Суммировать** (`Alt+S`)

Node не нужен. Публичные каналы без API-ключа. В Google Chrome также доступен локальный Gemini Nano. Чаты и закладки по умолчанию на устройстве. Облачные каналы получают текст только если вы их выбрали; локальный Gemini работает на устройстве. Нет своего сервера вывода и аналитики.

Языки интерфейса: 简体中文 / 繁體中文 / English / 日本語 / 한국어 / Español / Русский.

Лицензия: [Apache-2.0](./LICENSE). Не выдавайте сборку за официальную под именем Lookon / 过目. Подробнее: [English](#en) / [简体中文](#zh).
