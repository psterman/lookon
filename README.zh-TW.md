# 過目 · Lookon

<p align="center">
  <img src="docs/readme/cover.png" alt="過目 · 讓靈感，值得被記住" width="880" />
</p>

<p align="center">
  <strong>Chrome / Edge 擴充功能</strong> · 記住你和 AI 一起讀過的內容 · 側欄解讀目前網頁 · 會話記憶可搜 · 可選劃詞與懸浮球 · B 站 / YouTube / TED / Khan 字幕學習軌
</p>

<p align="center">
  <strong>Languages</strong><br />
  <a href="./README.md">简体中文</a> ·
  <a href="./README.zh-TW.md">繁體中文</a> ·
  <a href="./README.en.md">English</a> ·
  <a href="./README.ja.md">日本語</a> ·
  <a href="./README.ko.md">한국어</a> ·
  <a href="./README.es.md">Español</a> ·
  <a href="./README.ru.md">Русский</a>
</p>

| | |
|---|---|
| 版本 | `0.11.55` · [Releases](https://github.com/psterman/lookon/releases) |
| 安裝 | [Chrome 應用商店](https://chromewebstore.google.com/detail/%E8%BF%87%E7%9B%AE/pinbbhdoegcoacbkhghjnfdfjipkhbfh) · [Release ZIP](https://github.com/psterman/lookon/releases/latest) |
| 隱私 | https://www.onetone.app/lookon-privacy.html |
| 授權 | [Apache-2.0](./LICENSE) |

---

**過目（Lookon）** 幫你記住在網頁、AI 對話和本機 Agent 中讀過、問過的內容，並繼續用起來。總結 / 要點 / 通俗講 / 翻譯 / 追問；對話頁有 AI 目錄；**會話記憶**可跨 AI 搜尋、回看、繼續追問；會話與收藏預設保存在本機（不同步到過目伺服器）。

<p align="center">
  <img src="docs/readme/manage-ai.gif" alt="過目 · 管理 AI" width="720" />
</p>

<p align="center">
  <img src="docs/readme/ai-support-banner.png" alt="過目已支援 17 個 AI / Agent" width="880" />
</p>

<p align="center">
  <img src="docs/readme/local-import-banner.png" alt="本機用戶端匯入 · 11 個來源" width="880" />
</p>

### 近期更新（0.11.54 → 0.11.55）

- **0.11.55**：ChatGPT `/dots/` 會話頁：可顯示懸浮球與綠色 AI 目錄；解析 Dots token 為會話 UUID 並多 ID 拉取 outline  
- **0.11.54**：WorkBuddy Windows 選目錄避開「含有系統檔案」；雙通道可走本機同步；Agent 卡片置中可點  

完整列表：[網站更新列表](https://www.onetone.app/lookon-updates.html)  

### 三步上手

1. [Download ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) 或 `git clone` → 開發人員模式載入未封裝項目（選含 `manifest.json` 的根目錄）→ `Alt+K` 開側欄  
2. 側欄選 **Kilo** / **波利公共** 一鍵啟用，或登入自有通道／在「管理 AI」連接本機 Agent／資料庫（含 Cursor、OpenCode、Marvis、Orca 等共 11 源）  
3. 網頁按 **總結**（`Alt+S`）；側欄打開 **會話記憶** 跨來源搜尋與跳到命中訊息；B 站 / YouTube / TED / Khan 可用字幕軌

### 隱私要點

無自建解讀伺服器、無統計埋點；會話記憶／收藏預設「本機保存」（指過目側儲存位置，不等於內容從未離開裝置）；雲端通道僅在你主動解讀時收到正文。完整政策見 [lookon-privacy.html](https://www.onetone.app/lookon-privacy.html)。

更完整說明見 [简体中文](./README.md) / [English](./README.en.md)。
