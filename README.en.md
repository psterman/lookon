# Lookon · 过目

<p align="center">
  <img src="docs/readme/cover.png" alt="Lookon — keep inspiration worth remembering" width="880" />
</p>

<p align="center">
  <strong>Chrome / Edge extension</strong> · remember what you read and asked with AI · searchable session memory · side panel · optional selection bar & FAB · Bilibili / YouTube / TED / Khan subtitle study rails
</p>

<p align="center">
  <a href="https://x.com/stolenothers"><img src="https://img.shields.io/badge/X-%40stolenothers-000000?style=for-the-badge&logo=x&logoColor=white" alt="Follow @stolenothers on X" /></a>
  &nbsp;
  <a href="https://chromewebstore.google.com/detail/%E8%BF%87%E7%9B%AE/pinbbhdoegcoacbkhghjnfdfjipkhbfh"><img src="https://img.shields.io/badge/Install-Chrome%20Web%20Store-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Install from Chrome Web Store" /></a>
  &nbsp;
  <a href="https://github.com/psterman/lookon/releases/latest"><img src="https://img.shields.io/badge/Download-Release%20ZIP-181717?style=for-the-badge&logo=github&logoColor=white" alt="Download release ZIP" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Chrome-88%2B-4285F4?logo=googlechrome&logoColor=white" alt="Chrome 88+" />
  <img src="https://img.shields.io/badge/Edge-Chromium-0078D7?logo=microsoftedge&logoColor=white" alt="Edge Chromium" />
  <img src="https://img.shields.io/badge/Manifest-V3-34A853" alt="Manifest V3" />
  <img src="https://img.shields.io/static/v1?label=UI&message=zh%20%7C%20zh-TW%20%7C%20en%20%7C%20ja%20%7C%20ko%20%7C%20es%20%7C%20ru&color=0ea5e9" alt="UI languages" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache%202.0-1f6feb" alt="Apache-2.0" /></a>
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

### About / Topics

Lookon: remember what you read and asked with AI — side panel, searchable session memory, optional selection tools, Bilibili / YouTube / TED / Khan subtitle study.

`chrome-extension` · `edge-addon` · `browser-extension` · `manifest-v3` · `side-panel` · `chatgpt` · `gemini` · `kimi` · `bilibili` · `youtube` · `ted` · `productivity` · `local-first` · `ai`

| | |
|---|---|
| Version | `0.11.62` (`manifest.json`) · [Releases](https://github.com/psterman/lookon/releases) |
| Repo | [github.com/psterman/lookon](https://github.com/psterman/lookon) |
| Install | [Chrome Web Store](https://chromewebstore.google.com/detail/%E8%BF%87%E7%9B%AE/pinbbhdoegcoacbkhghjnfdfjipkhbfh) · [Release ZIP](https://github.com/psterman/lookon/releases/latest) · load unpacked on Edge |
| Updates | [Website update list](https://www.onetone.app/lookon-updates.html) · [CHANGELOG.md](./CHANGELOG.md) |
| Privacy | https://www.onetone.app/lookon-privacy.html |
| License | [Apache-2.0](./LICENSE) · see [NOTICE](./NOTICE) |

---

**Lookon** helps you remember what you read and asked across web pages, AI chats, and local Agents — then find it again and keep going. Summarize / key points / simplify / translate / follow-up; AI catalogs on chat sites; **session memory** for cross-AI search, review, and follow-up. Sessions and bookmarks are saved locally by default (not synced to Lookon servers; cloud AIs still receive content under their own policies).

<p align="center">
  <img src="docs/readme/manage-ai.gif" alt="Lookon · manage AI" width="720" />
</p>

<p align="center">
  <img src="docs/readme/ai-support-banner.png" alt="Lookon supports 17 AIs / Agents" width="880" />
</p>

<p align="center">
  <img src="docs/readme/local-import-banner.png" alt="Local client import · 11 sources" width="880" />
</p>

### Recent updates (0.11.61 → 0.11.62)

| Version | Highlights |
|---|---|
| **0.11.62** | Forum post/sidepanel: embed Douyin/YouTube/Bilibili/XHS; Douyin uses direct URL resolve (no open.douyin unknown_type) with per-post dedupe; After forum search, return-to-thread keeps the prior page; add-friend/PM sit beside the username (Discuz-style icons) |
| **0.11.61** | (see CHANGELOG) |

Full notes: [Website update list](https://www.onetone.app/lookon-updates.html) · [CHANGELOG.md](./CHANGELOG.md).

### Three steps

1. **Install and open the side panel**  
   [Source ZIP](https://github.com/psterman/lookon/archive/refs/heads/main.zip) or `git clone` → `chrome://extensions` (Edge: `edge://extensions`) → Developer mode → Load unpacked → select the repo root with `manifest.json` → toolbar icon (or `Alt+K`).

2. **Enable a channel**  
   Pick **Kilo** or **Pollinations** (no API key), or sign in to Kimi / WorkBuddy / Raccoon / OpenCode Zen; on Google Chrome you can use on-device Gemini Nano. Under Manage AI, connect local Agent folders or DBs (Codex / Claude Code / Cursor / OpenCode / Marvis / Orca, and more — 11 local sources).

3. **Use it**  
   On any page: **Summarize** (`Alt+S`) or **Translate** (`Alt+T`). Open **Session memory** to search across sources, jump to a hit, review the local transcript or open the original chat, and ask a follow-up. On Bilibili / YouTube / TED / Khan: use the subtitle study rail.

No Node required for daily use. Store installs keep working; this repo is for source, issues, and pre-store builds.

### Defaults

| | Default |
|---|---|
| Side-panel page reading | On (after a channel is enabled) |
| Selection toolbar / page FAB | Off |
| Chat-site AI catalog, local memory & bookmarks | With Saved; auto web sync can be off |
| Local Agent / client sources (11) | You connect them; incremental sync, read-only |
| Bilibili / YouTube / TED / Khan subtitle rails | On supported video pages |
| Follow-along, Lookon site sync, Jina, public failover | Off |

Shortcuts: `Alt+K` panel · `Alt+S` summarize · `Alt+T` translate. UI languages match the extension settings (zh / zh-TW / en / ja / ko / es / ru).
### Privacy highlights

- No Lookon-operated inference server; no analytics.
- Sessions / bookmarks stay on-device by default (IndexedDB and folders you authorize).
- Page text leaves the device only when you act (or enable follow-along), and only to **your** chosen channel; on-device Gemini stays local.
- Full policy: [lookon-privacy.html](https://www.onetone.app/lookon-privacy.html)

Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md). Security: [SECURITY.md](./SECURITY.md).

```bash
node scripts/run-tests.mjs
node scripts/package-lookon-store.mjs          # Chrome zip
node scripts/package-lookon-store.mjs --edge   # Edge zip
```

Forks are fine — please change the name and icons; do not impersonate official Lookon / 过目.

---

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=psterman/lookon&type=Date)](https://star-history.com/#psterman/lookon&Date)
