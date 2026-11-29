---
id: T0052
title: 任务范围、初始 Agent 与完成通知
status: review
kind: feature
adr: [ADR-0036]
depends_on: [T0051]
scope:
  - plugins/dsh/lib/resident/tool.js
  - plugins/dsh/lib/resident/store.js
  - plugins/dsh/lib/resident/dispatch.js
  - plugins/dsh/lib/resident/service.js
  - plugins/dsh/lib/resident/routes.js
  - plugins/dsh/index.js
  - plugins/dsh/test/resident.test.js
  - plugins/dsh/test/resident-session.test.js
  - plugins/dsh/test/plugin.test.js
  - plugins/dsh/test/client.test.js
  - plugins/dsh/README.md
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "system 任务落在配置工作区，project 任务要求 cwd；standard 仅显式指定可用；worker 标题与初始 Agent 生效；完成/失败/阻塞通知常驻，取消不通知；测试全绿"
user_surface: true
change_kind: feature
code_review: skip
updated: 2026-11-29
---

## 做什么

- 任务增加 `scope`（`system`/`project`）、`presetSource`（`default`/`user`）、`agent`（`athena`/`metis`/`hephaestus`），旧账本按 system/default/athena 兼容。
- system 任务省略 cwd 时取设置里的 workspaceDir；显式 cwd 必须与它 canonical 相等；project 任务 cwd 必填且存在。
- `standard` 仅在 `presetSource=user` 时允许。
- dispatch 创建 worker 后写固定标题、选择初始 Agent；完成、失败、阻塞都通知，取消不通知。

## 做完是什么样

- 现有任务不变；新任务可按范围校验 cwd 与 preset。
- worker 标题为 `RT-xxxx · 标题`，初始 Agent 由任务 `agent` 决定。
- 成功完成后任务未读且唤醒 resident；取消不唤醒。

## 验收

- `cd plugins/dsh; node test/run.mjs`
- 新增用例覆盖 scope 校验、standard 限制、旧账本兼容、标题、Agent 选择、完成通知。
- `hnflow-stack validate` 与 `guard --all` 通过。

## 评审卡

- 结论：复核 PASS，317 tests / 316 pass / 1 skip；可提交。
- 看三处：`dispatch.js` 的 `taskCwd` / `finish`、`index.js` 的 `selectInitialAgent`、`store.js` 的旧账本兼容。
- 复现：`cd plugins/dsh; node test/run.mjs`；重点看 `system tasks stay...`、`an ACL grant failure...` 与 `dispatch titles...`。
- 没碰：不改 tool 的 update 面、不改线程/观察器、不改 Python。
- 偏差：初始 Agent 通过在 worker 日志写 `/capability-agent` 的 `command/run` + `command/done` 投影实现；宿主若拒绝 append，会记 `agent-fallback` 并保留默认 Athena。
- 残余：`standard` 仍可由模型显式传入并记作 `presetSource:'user'`，代码无法区分人类与模型；需真机验收或后续设计补人类入口。
