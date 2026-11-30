---
id: T0057
title: M36 P1 合并队列锁与并发上限
module: stack
status: review
kind: feature
adr: [ADR-0037]
depends_on: [T0056]
done_means: "feature 分支创建受 activeBranches 限制；delivery queue acquire/status/release/check 串行化合并锁，过期锁可回收；check 汇总分支、review、落后 dev；测试覆盖锁竞争、过期、越权释放与上限"
updated: 2026-12-01
scope:
  - src/hnflow_stack/delivery.py
  - src/hnflow_stack/cli.py
  - tests/test_delivery.py
  - docs/specs/git-workflow.md
  - capability-groups/core/skills/git-workflow/SKILL.md
  - plugins/dsh/README.md
  - docs/plans/plan.md
  - .gitignore
verify: ".\\.venv\\Scripts\\python.exe pytest-sandbox.py tests -q; hnflow-stack validate"
user_surface: true
change_kind: feature
---

## 做什么

补 M36 P1 的串行合并控制：`activeBranches` 限制新增 feature 分支；`delivery queue acquire/status/release/check` 用本地锁串行化合并窗口。锁只是准入，不自动合并，也不替代人工 review。

## 做完是什么样

- `branch` 新建 feature 分支前统计匹配模板的本地分支；达到 `activeBranches` 时拒绝，已存在分支仍可切回。
- `queue acquire` 要求 plan 无 blocker、当前在任务分支；锁文件原子创建，忙碌时报持有者；过期锁可被回收。
- `queue check` 要求当前任务持有锁，并汇总 AI review、人工批准（`--require-human`）与落后 `dev` 的提交数；不改仓库。
- `queue release` 只允许持有者释放。
- 状态文件 `.hnflow/delivery-queue.json` 与锁不进 git。

## 验收

- `pytest-sandbox.py tests/test_delivery.py -q`
- `pytest-sandbox.py tests -q`
- `hnflow-stack validate`
- 手工：两个任务同时 acquire，第二个报持有者；release 后可获取；check 报 review/落后状态。

## 评审卡

- 结论：实现完成，235 passed / 4 skipped；复审后改用 OS advisory lock（`msvcrt`/`fcntl`），崩溃自动释放，删除超时回收，待最终复核。
- 看三处：`delivery.py` 的 `branch` 上限与 `queue_*`、`cli.py` 的 queue 子命令、`tests/test_delivery.py` 的竞争/过期/越权用例。
- 复现：`pytest-sandbox.py tests/test_delivery.py -q`。
- 没碰：平台 merge queue、自动合并、worktree。
- 偏差：租约过期可回收，不代表合并已批准；`activeBranches` 统计本地已有 feature 分支，陈旧分支需人工清理；`owner` 仅记录，release 按任务校验。
- code_review: skip；user_surface: true；change_kind: feature。
