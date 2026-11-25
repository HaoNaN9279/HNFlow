---
name: code-intel
description: 代码检索的取用顺序：先本地 codegraph，再公开仓库 grep.app；何时不该用外部搜索。
priority: 20
on_demand: false
---
# 代码检索

本组带两个 MCP server：`codegraph`（本地代码图谱）与 `grep_app_official`（grep.app 公开仓库搜索）。

## 取用顺序

1. **本仓库内的问题先用 `codegraph`**：找定义、找引用、看调用链。它读的是当前工作区的索引，答案是项目事实。
2. **需要外部用法或第三方库的真实写法时用 `grep_app_official`**：按精确符号搜公开仓库，看别人怎么调。
3. **本仓库的文本检索、精确串匹配用宿主自带的搜索工具**（`grep` 类），不要为了一次查找去挂 MCP。

## 什么时候不该用

- 只是读一个已知文件 → 直接读文件。
- 官方文档里的结论 → 用宿主的 `web_fetch`，比在代码里翻实现更准。
- 需要的是本项目的历史与决策 → 看 `git` 与 `docs/`，不是代码搜索。

两个 server 都按需启用；本组未激活时它们不出现，也不需要为它们写任何降级逻辑。
