---
id: T0046
title: Zeus 普通会话归属 DSHWorkspace
status: review
kind: feature
adr: [ADR-0030]
depends_on: []
scope:
  - plugins/dsh/lib/**
  - plugins/dsh/index.js
  - plugins/dsh/client.js
  - plugins/dsh/test/**
  - plugins/dsh/README.md
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "Zeus 会话属于 DSHWorkspace 并 attach/pin；标题 Zeus；分段/历史/epochs 移除；workspaceDir 与 zeus 记忆默认生效；测试全绿。"
updated: 2026-11-28
user_surface: true
change_kind: feature
code_review: skip
---

## 做什么

按 `docs/designs/zeus-workspace-session.md` 实现 M29：

- 配置 `zeusWorkspaceDir`、设置 `workspaceDir`，默认 `d:/workspace/DSHworkspace/`；记忆默认 `<workspaceDir>/zeus/memory`，显式 `memoryDir`/env 优先。
- `lib/resident/session.js` 取代 `segments.js`：建目录与 workspace、找/建 resident 会话、attach/pin、live 标题固定 `Zeus`；并发共享。
- 删除 `epochs.js`、分段 API、四条历史路由与 service 方法；客户端删历史视图。
- 设置页增 `workspaceDir`；Zeus 入口只 POST 后打开；测试与 README 同步。

## 做完是什么样

- 首次点 Zeus：创建/复用 `cwd=DSHWorkspace` 的 resident 会话，挂到该工作区并置顶，标题 `Zeus`。
- 再次点：复用同一会话，不新建、不产生分段。
- 旧 cwd 不匹配的 resident 会话不被 attach；源码不出现 billion-context 依赖或导入。

## 验收

1. `cd plugins/dsh; node test/run.mjs` 全绿。
2. 真机：点 Zeus 进入 DSHWorkspace 下 `Zeus`；重复点击不新建；重启后回同一会话；`zeus/work`、`zeus/memory` 生效。
3. 设置页改 `workspaceDir` 后提示会新开会话、不迁移。

## 评审卡

- 结论：可 review；测试 284/283 pass，1 skip。
- 看三处：`lib/resident/session.js` 的 `ensure`/`adopt`；`settings.js` 的 `workspaceDir` 保存；`client.js` 的 `openZeus`。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：docs、真机。
- 偏差：`POST /api/resident/session` 只收 `sessionId`，`cwd` 不再入参；置顶走 `workspaceRegistry.pinSession`，失败报 `workspace-pin-failed`。
- 建议：真机验首次、重复点击、重启、改目录四路径。
