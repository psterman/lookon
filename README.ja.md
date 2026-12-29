# Lookon（过目）

<p align="center">
  <img src="docs/readme/cover.png" alt="Lookon" width="880" />
</p>

<p align="center">
  <strong>Chrome / Edge 拡張機能</strong> · AIと一緒に読んだ内容を覚えておく · セッション記憶を検索 · サイドパネル · 任意の選択バー／FAB · Bilibili / YouTube / TED / Khan の字幕レール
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
| バージョン | `0.11.62` · [Releases](https://github.com/psterman/lookon/releases) |
| インストール | [Chrome Web Store](https://chromewebstore.google.com/detail/%E8%BF%87%E7%9B%AE/pinbbhdoegcoacbkhghjnfdfjipkhbfh) · [Release ZIP](https://github.com/psterman/lookon/releases/latest) |
| プライバシー | https://www.onetone.app/lookon-privacy.html |
| ライセンス | [Apache-2.0](./LICENSE) |

---

**Lookon（过目）** は、ウェブ・AI会話・ローカル Agent で読んだ／聞いた内容を端末に残し、検索・回覧・続けて質問できる拡張機能です。ページの要約・翻訳もそのまま使えます。

<p align="center">
  <img src="docs/readme/manage-ai.gif" alt="Lookon · manage AI" width="720" />
</p>

<p align="center">
  <img src="docs/readme/ai-support-banner.png" alt="Lookon は 17 の AI / Agent に対応" width="880" />
</p>

<p align="center">
  <img src="docs/readme/local-import-banner.png" alt="ローカル取り込み · 11 ソース" width="880" />
</p>

### 最近の更新（0.11.61 → 0.11.62）

- **0.11.62**：Forum post/sidepanel: embed Douyin/YouTube/Bilibili/XHS; Douyin uses direct URL resolve (no open.douyin unknown_type) with per-post dedupe; After forum search, return-to-thread keeps the prior page; add-friend/PM sit beside the username (Discuz-style icons)
- **0.11.61**：（CHANGELOG を参照）


一覧：[更新リスト](https://www.onetone.app/lookon-updates.html)  

### 三つの手順

1. ZIP / `git clone` → パッケージ化されていない拡張機能を読み込む（`manifest.json` があるルート）→ `Alt+K`  
2. **Kilo** / **Pollinations** を有効化（またはログイン／「AI を管理」でローカル Agent・DB を接続：Cursor / OpenCode / Marvis / Orca など 11 ソース）  
3. ページで **要約**（`Alt+S`）。セッション記憶で横断検索；字幕レールは Bilibili / YouTube / TED / Khan で利用可能

### プライバシー

独自の推論サーバなし・計測なし。会話とブックマークは原則端末内。クラウド通道は操作したときだけ本文を受け取ります。方針：https://www.onetone.app/lookon-privacy.html

詳細は [English](./README.en.md) / [简体中文](./README.md) を参照してください。
