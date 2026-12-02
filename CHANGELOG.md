# 更新记录

格式大致遵循 [Keep a Changelog](https://keepachangelog.com/)。版本号与 `manifest.json` 对齐。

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
