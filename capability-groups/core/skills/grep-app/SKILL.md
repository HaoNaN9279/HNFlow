---
name: grep-app
description: 需要看公开 GitHub 仓库里某段代码的真实写法时使用：用 grep.app MCP 按字面代码模式搜索公开仓库。
---

# grep.app 代码搜索

## 什么时候用

- 不熟悉某个库或 API，想看真实项目怎么调用。
- 官方文档没写清参数、配置或边界，需要生产代码样例。
- 想确认某个符号在公开仓库里的常见用法与上下文。

## 怎么调

1. 调 `mcp_tools`（不传参），找到 server `vibe_core_grep_app_official` 与工具 `searchGitHub`。
2. 调 `mcp_call({server: "vibe_core_grep_app_official", tool: "searchGitHub", arguments: {...}})`。

`arguments` 的关键字段：

- `query`（必填）：**字面代码模式**，像 grep 一样搜，不是关键词。好例子 `useState(`、`import React from`、`(?s)try {.*await`；坏例子 `react tutorial`、`best practices`。
- `useRegexp`：把 `query` 按正则解释；跨行匹配用 `(?s)` 前缀。
- `language`：语言数组，如 `["TypeScript", "TSX"]`。
- `repo` / `path`：按仓库或文件路径收窄。
- `matchCase` / `matchWholeWords`：大小写与整词。

## 不该用

- 本仓库已知文件：直接读；本仓库文本检索：用宿主 `grep`。
- 官方文档已有结论：用 `web_fetch`，比翻实现更准。
- 只想要教程或关键词：用 `web_search`。

## 结果

搜到的是外部证据：引用 `repo` 与 `path`，不要把别的项目的写法当成当前仓库的事实；与当前代码冲突时以当前代码为准。
