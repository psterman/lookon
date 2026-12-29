# Lookon UI 审计（0.11.63）

基线：`main` @ `32f4da2`（2026-12-30）。范围：`sidepanel.html`、
`src/ui/sidepanel.js`、`src/forum-vdir/{rail,panel,page}.js`、`popup.html`。
方法：静态统计 + 人工核对。配套规范见 [design-system.md](design-system.md)。

## 结论

有局部统一，没有统一设计系统。侧栏主体有 CSS 变量底子（浅/深两套），
论坛部分是后长出来的，自带三份内嵌样式，配色、圆角、动效开始分叉。
仓库此前没有设计规范文档，最接近的是
`docs/forum-vdir-style-previews.html`（样式预览页，自带一份复制的变量）。

## 配色

| 文件 | 写死颜色种类 | 写死处数 | var() 引用 |
|---|---|---|---|
| sidepanel.html | 151 | 342 | 1212 |
| forum-vdir-rail.js | 46 | 84 | 40 |
| forum-vdir-panel.js | 18 | 45 | 11 |
| forum-vdir-page.js | 24 | 49 | 0 |
| sidepanel.js | 38 | 58 | 2 |

- 主色绿 `#16a34a` 一致，但论坛 page 出现紫色系
  `#51456e / #d8d2e5 / #f8f6fb`，与主色不在一个色系；rail 是另一套灰绿。
- 变量重复：`--primary` = `--accent` = `--fill`，`--card` = `--surface`，
  `--soft` = `--hover` = `--accent-soft` = `--speak-bg`。同一语义多个名字，
  改一处漏一处。
- 浅色 48 个变量、深色 44 个；缺的是 radius/space（与主题无关，可接受），
  但写死颜色在深色模式下不会跟随，是实际风险。

## 布局与间距

- `--space: 8px` 定义了但几乎没被用；间距实际值以 0、2、4、6、8、10、12、14px
  混排，没有间距阶梯在约束。
- 圆角变量定义 8/12/16px，实际最多的是计划外的 10px（69 处），
  其次 999px（58）、8px（55）、12px（26）、7px（18）、6px（15）、14px（10）。
- z-index 出现 1–90 至少 15 个值，无层级表；论坛 page 里还有
  `2147483004` 量级的写死值（内容脚本对抗宿主页面，可理解，但未登记）。
- 阴影 74 种写法，只有 `--shadow` / `--shadow-soft` 两个令牌。

## 字体

- 字号 29 种，无字阶；字重以 650（58）、600（52）、700（44）为主，
  还有 500、560、720、800。
- 行高 1.2–1.7 共 10 种，1.35/1.4/1.45 三种并存且用途无区分。

## 动效

- 过渡时长至少八档：0.12 / 0.14 / 0.15 / 0.16 / 0.18 / 0.2 / 0.25 / 0.28 /
  0.32 / 0.45 / 0.55s，无时长令牌。
- 缓动混用：`ease`（77）、`linear`（22）、`ease-in-out`（11）、
  `cubic-bezier(.22,1,.36,1)`（11）、`cubic-bezier(.32,.72,0,1)` 等至少四种曲线，
  同类进出场动画手感不一致。
- 47 个 keyframes 多为各功能演示动画，各自为政。
- `prefers-reduced-motion`：sidepanel 有 10 处，论坛 rail/panel/page 的
  Shadow DOM 内为 0。

## 组件

- 无组件清单。按钮以 `.ghost` 为主，另有 `.chip` 及 chip-agent/chip-fav/
  chip-icon 等变体；标签、卡片在侧栏、rail、panel 三处各有一份实现，
  圆角和内边距不完全一致。
- 内联样式：sidepanel.html 44 处 `style=`，sidepanel.js 67 处
  `element.style` 赋值，论坛三文件另有内嵌 `<style>` 字符串。
- popup.html 完全独立配色（7 种写死颜色，0 变量）。

## 风险排序

1. 深色模式下写死颜色不跟随（论坛三文件最严重，page 零变量）。
2. 新论坛接入时再复制一份样式，分叉继续扩大。
3. 动效手感不一致，且论坛部分不响应 reduced-motion。
4. 变量重名导致改色漏改。

## 建议顺序

1. 先立 [design-system.md](design-system.md) 为真源（令牌、字阶、动效、组件）。
2. 论坛三文件的内嵌样式改引用同一套令牌（Shadow DOM 用 `:host` 变量注入）。
3. 侧栏存量写死颜色分批替换，优先深色模式可见问题。
4. 加一个轻量检查脚本：新增写死 hex / 计划外圆角时在测试里报警。

## 补工状态（2026-12-30）

- 令牌抽到 `src/ui/design-tokens.css`，sidepanel/popup 引用；收藏面板
  iOS 蓝、论坛紫色系已换过目绿；论坛三文件补 reduced-motion。
- sidepanel 写死颜色：与令牌同值的 45 处已替换为 var()；剩余约 92 种
  多为演示动画与第三方品牌色，按设计系统文档豁免登记，不再新增。
- 组件预览 `docs/design-gallery.html` 与检查 `tests/test-design-tokens.mjs` 已建。
