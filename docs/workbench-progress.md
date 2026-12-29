# 过目工作台进度（工作指针）

主目标：多论坛统一侧栏，核心侧边栏+虚拟目录。分支 refactor/multi-forum-sites，远端最新 24c76cd。

## 已完成
- 多论坛骨架：站点注册表、环境中枢、数据墙隔离、阅读状态 siteId:topicId、总开关+按站开关、动态注入
- 设计统一：过目绿令牌 design-tokens.css、设计文档、UI审计、组件预览
- 鲁棒性五步：输入校验、上限自愈、竞态令牌、权限降级、回归测试（13个）
- 竞品借鉴：稍后阅读、热度分、长回复折叠、签到点击
- 闭环：双商店上架、Cloudflare落地页 lookon-site.psterman.workers.dev、版本检查、反馈入口、匿名上报端点、更新日志页

## 工作指针（当前）
- 下一步：snapshot契约统一 → adapter封口 → sidepanel两套paint合一
- 待用户：E盘 pull 实机验证切站/开关；合并main发版决策

## 待办
- 稍后阅读侧栏筛选器UI入口
- 错误上报扩展内开关
- LinuxDo接入（骨架验收后）
