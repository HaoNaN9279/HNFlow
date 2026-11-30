---
id: T0054
title: M36 P0b 本地交付 branch/status/commit
module: stack
status: review
kind: feature
adr: [ADR-0037]
depends_on: [T0053]
done_means: "delivery branch/status/commit 可用；branch 幂等并从 dev 创建；status 只读且 ahead/behind 正确；commit 复用 guard；测试与 validate 全绿"
updated: 2026-11-30
scope:
  - src/hnflow_stack/delivery.py
  - src/hnflow_stack/cli.py
  - src/hnflow_stack/commit.py
  - src/hnflow_stack/guard.py
  - tests/test_delivery.py
  - docs/specs/git-workflow.md
  - docs/plans/plan.md
  - plugins/dsh/README.md
verify: "cd plugins/dsh; node test/run.mjs; .\\.venv\\Scripts\\python.exe pytest-sandbox.py tests -q; hnflow-stack validate"
user_surface: true
change_kind: feature
---

## 做什么

实现 M36 P0b 的本地一半：`delivery branch/status/commit`。远端 push/PR/CI 留 T0055。

- `branch`：按 plan 的目标分支从 `dev` 创建或恢复；已在目标分支幂等返回。
- `status`：输出分支、ahead/behind、dirty、模块、GitHub PR（有 `gh` 时）。
- `commit`：复用现有 guard + `hnflow_stack.commit`，不复制提交逻辑。

## 做完是什么样

- 三个子命令有 `--json`，文本模式可读。
- `branch` 不因无 remote 阻塞；缺 dev、detached、非 git 报可读错误。
- `status` 只读，不写 index。
- `commit` 必须先暂存；guard 失败不提交。
- 测试覆盖 branch 创建/幂等、status ahead/behind、commit 无暂存失败。

## 验收

- `pytest-sandbox.py tests/test_delivery.py -q`
- `hnflow-stack delivery branch --task T0054 --json` 在临时仓库可用
- `hnflow-stack validate`

## 评审卡

- 结论：实现完成，207 passed / 3 skipped；两轮复核的 JSON 回归已修，待复审。
- 看三处：`delivery.py` 的 `branch/status/commit`、`cli.py` 的三个子命令、temp repo 测试。
- 复现：`pytest-sandbox.py tests/test_delivery.py -q`；`delivery plan --task T0054 --json`。
- 没碰：push/pr/ci、worktree、队列、provider。
- 偏差：`status` 的 PR 字段只在有 `gh` 且已登录时有值；`branch` 不自动 stash 或拒绝 dirty 工作区。
- 已知边界：`branch` 从本地 `dev` 建，不 fetch 远端；`status` 的 ahead/behind 以本地 dev 为基准。
- 复核修复：plan/branch/status 的 `--json` 分发顺序修正；commit quiet 捕获 git 输出并在失败时回显 stderr；status 的 rev-parse 捕获输出；branch 只恢复 `feat/` 已有任务分支；guard 接受 `module`；删除死代码。
