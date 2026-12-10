# 参与贡献

感谢你愿意改进 **过目（Lookon）**。本仓库是 Chrome / Edge Manifest V3 扩展，侧载即可试用。

## 开发环境

- 最新稳定版 Chrome 或 Edge
- Node.js 18+（仅跑测试与商店打包脚本；扩展本身不依赖 npm 运行）

## 侧载调试

1. 打开 `chrome://extensions`（Edge：`edge://extensions`）
2. 开启「开发者模式」
3. 「加载已解压的扩展程序」→ 选择本仓库**根目录**（含 `manifest.json`）
4. 改代码后点扩展卡片上的「重新加载」，再刷新目标网页

侧栏：点工具栏图标，或快捷键 `Alt+K`。

## 目录结构

根目录只留扩展入口；业务模块在 `src/`（方便浏览与 AI 定位）：

| 路径 | 内容 |
|------|------|
| `manifest.json` / `background.js` / `*.html` | MV3 入口（勿随意挪路径） |
| `src/page/` | 注入页内脚本（FAB、划词、content-bridge…） |
| `src/saved/` | 对话收藏 / Agent 导入 |
| `src/video/` | B站 / YouTube / OpenVid / 字幕轨 |
| `src/providers/` | 通道与模型（Kimi、OpenAI 兼容、Raccoon…） |
| `src/i18n/` | UI 文案 |
| `src/ui/` | 侧栏 / popup / 快捷键页逻辑 |
| `src/shared/` | 跨域小模块（md-lite、prefs、tts…） |
| `tests/` | Node 单测 |
| `scripts/` | 打包与维护脚本 |

## 跑测试

`tests/test-*.mjs` 多为无构建、直接可跑的 Node 单测（改模块时的可执行契约，也方便 AI 改完自检）：

```bash
node tests/test-chat-prefs.mjs
node tests/test-saved-core.mjs
node scripts/run-tests.mjs              # 全部
node scripts/run-tests.mjs saved i18n   # 按文件名子串筛选
```

改动相关模块时，请至少跑通触及的那几个测试文件。

## 商店包 / 升版本（维护者）

日常只打 zip（不改版本号）：

```bash
node scripts/package-lookon-store.mjs          # Chrome → artifacts/lookon-chrome-store/lookon-<ver>.zip
node scripts/package-lookon-store.mjs --edge   # Edge  → artifacts/lookon-edge-store/lookon-edge-<ver>.zip
```

脚本会剥离 `localhost` 主机权限，并排除测试、`docs`、`fixtures`、`node_modules` 等。日常贡献**不必**打商店包。

**一键升版 + 同步文档 + 打双端 zip**（推荐发版）：

```bash
# 预览（不写盘）
node scripts/release.mjs patch --dry-run --notes "• 要点 A`n• 要点 B"

# 正式：patch  bump（也可写 minor / major / 0.12.0）
# --no-gh：只出包与笔记，不立刻 gh release create
node scripts/release.mjs patch --no-gh --notes "• 要点 A`n• 要点 B"
```

脚本会依次：改 `manifest.json` 版本 → 写 `CHANGELOG.md` / `docs/lookon-announce.json` / 商店文案 / 各 README 版本字面量 → 打 Chrome+Edge zip → 写出 `artifacts/lookon-release-notes-<ver>.md`。不加 `--no-gh` 时会尝试 `gh release create`。

发版后手工收尾：

1. `git add` 版本相关文件并 commit / push（产物 zip 仍在 `artifacts/`，默认不入库）
2. 上传 Chrome / Edge zip 到各自商店后台
3. 把 `docs/lookon-announce.json` 发到 `https://www.onetone.app/lookon-announce.json`
4. 需要时再跑：`gh release create v<ver> <chrome.zip> <edge.zip> --title "Lookon v<ver>" --notes-file artifacts/lookon-release-notes-<ver>.md`

## 提交建议

- 一次 PR 尽量只做一件事（修 bug / 加能力 / 文档）
- 说明「为什么」比罗列文件名更重要
- 不要提交：`node_modules/`、`artifacts/`、`video/`（宣传片工作室otion/HyperFrames）、`.tools/`（本地补丁脚本）、`.codegraph/`、`.tmp*` 探针输出、社区／RPC 草稿、个人密钥或会话数据
- 新增用户可见文案时，同步改 `i18n.js`（及已有其它语言条目）
- 涉及权限、`host_permissions`、隐私文案时，请同步核对 `STORE_LISTING.md` / `CHROME_PRIVACY_DASHBOARD.md`

## 行为边界

- 用户正文只发往**用户选定**的通道；不要加入隐蔽遥测或未说明的外传
- 公共免 Key 通道是第三方服务，文档里不要写成「官方自建模型」
- 对外文案可写 Apache-2.0 开源；不要写成 MIT，也不要暗示所有第三方图标 / fixtures 同属本项目原创（见 [NOTICE](./NOTICE)）

## 许可与贡献默认条款

本仓库以 [Apache License 2.0](./LICENSE) 发布。除非你在提交时**明确另行声明**，向本仓库提交的贡献（Issue 补丁、PR、补丁邮件等）默认按 Apache-2.0 授权，与 Apache-2.0 §5（Submission of Contributions）一致。

早期**不要求**签署 CLA。若将来需要集中版权、处理企业贡献或保留重新授权能力，再单独引入 CLA，并提前公告。

请勿提交：用户会话数据、密钥、商店/发布凭据、`artifacts/` 构建产物、根目录 `video/` 宣传片工程、`.tools/` 本地脚本、`.tmp*`／探针结果、内部草稿，以及不应公开的隐私内容。第三方资产与商标边界见 [NOTICE](./NOTICE)。

## 提问与 PR

- Bug / 需求：GitHub Issues → https://github.com/psterman/lookon/issues
- 安全问题：见 [SECURITY.md](./SECURITY.md)
