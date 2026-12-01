---
id: T0058
title: M36 P1 worktree 隔离
module: stack
status: review
kind: feature
adr: [ADR-0037]
depends_on: [T0057]
done_means: "delivery worktree create/list/remove 可用；按任务分支创建兄弟 worktree，不复制仓库；脏 worktree 拒绝删除；测试覆盖创建、复用、列表、拒绝与清理"
updated: 2026-12-01
scope:
  - src/hnflow_stack/delivery.py
  - src/hnflow_stack/cli.py
  - tests/test_delivery.py
  - docs/specs/git-workflow.md
  - capability-groups/core/skills/git-workflow/SKILL.md
  - plugins/dsh/README.md
  - docs/plans/plan.md
verify: ".\\.venv\\Scripts\\python.exe pytest-sandbox.py tests -q; hnflow-stack validate"
user_surface: true
change_kind: feature
---

## 做什么

给多 feature 并行补最小 worktree 管理：每个任务分支一个兄弟 worktree，共享对象库；不复制仓库，不管理端口/数据库。

## 做完是什么样

- `delivery worktree create --task T####` 在 `<repo>-wt/<task>` 创建或复用分支 worktree。
- `delivery worktree list` 返回 path/branch/head。
- `delivery worktree remove --task T####` 只删该任务分支的 worktree；脏工作区拒绝。
- 命令只读写 git worktree，不改任务状态、不合并。

## 验收

- `pytest-sandbox.py tests -q`
- `hnflow-stack validate`
- 手工：create → list → remove；脏 worktree remove 失败。

## 评审卡

- 结论：实现完成，240 passed / 4 skipped；复用失效目录会 prune 重建，新建分支受 activeBranches 限制，已有任务分支复用，主工作区拒绝删除，待复核。
- 看三处：`delivery.py` 的 `worktree_*`、`cli.py` 的 worktree 子命令、`tests/test_delivery.py` 的创建/复用/脏树用例。
- 复现：`pytest-sandbox.py tests/test_delivery.py -q`。
- 没碰：端口/数据库隔离、自动合并、平台 merge queue。
- 偏差：worktree 固定 `<repo>-wt/<task>`；remove 不做强制删除；分支未创建时从 base 新建，已存在则直接挂载。
- code_review: skip；user_surface: true；change_kind: feature。

