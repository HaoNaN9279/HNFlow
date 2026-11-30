---
id: T0055
title: M36 P0b 远端交付 push/pr/ci
module: stack
status: review
kind: feature
adr: [ADR-0037]
depends_on: [T0054]
done_means: "delivery push/pr/ci 可用；push 不 force 且拒绝受保护分支；PR 正文带任务与模块；CI 按 required checks 轮询并可超时"
updated: 2026-11-30
scope:
  - src/hnflow_stack/delivery.py
  - src/hnflow_stack/cli.py
  - tests/test_delivery.py
  - docs/specs/git-workflow.md
  - docs/plans/plan.md
  - plugins/dsh/README.md
verify: ".\\.venv\\Scripts\\python.exe pytest-sandbox.py tests -q; hnflow-stack validate"
user_surface: true
change_kind: feature
---

## 做什么

补齐 M36 P0b 远端步骤：`delivery push/pr/ci`。

- `push`：只推当前任务分支到 `origin`，默认不 force；受保护分支拒绝。
- `pr`：用 `gh` 对 `base` 创建或更新 PR，正文带 task、设计、模块与 verify。
- `ci`：只读轮询 PR checks，失败/超时停止。

## 做完是什么样

- 三个子命令支持 `--json`；缺 remote、未登录 `gh`、非任务分支报可读错误。
- `push` 不自动创建/切换分支；只推已存在的任务分支。
- `pr` 已存在时更新标题/正文，不重复创建。
- `ci` 超时可配置（默认 30m），失败返回非零。

## 验收

- `pytest-sandbox.py tests/test_delivery.py -q`
- 本地 bare remote 的 push 测试
- fake `gh` 的 PR/CI 测试
- `hnflow-stack validate`

## 评审卡

- 结论：实现完成，213 passed / 4 skipped（1 skip 为沙箱内 real push）；复核阻塞已修，待复审。
- 看三处：`delivery.py` 的 `push/pr/ci`、`cli.py` 的三个子命令、fake `gh` 测试。
- 复现：`pytest-sandbox.py tests/test_delivery.py -q`；`delivery plan --task T0055 --json`。
- 没碰：worktree、合并队列、GitLab、provider 凭据。
- 偏差：`push` 只推当前分支，不自动建分支；`pr` 用 `gh` 的当前登录，不读 token；`ci` 每 5 秒轮询。
- 已知边界：`ci` 只把 pending/fail/cancel 分类，其余 bucket 视为通过；`push` 不 fetch，ahead/behind 以本地 base 为准。
- 未真机跑 push/PR：测试用 fake `_gh`，push 有真实 bare remote 测试但当前沙箱跳过；需在非沙箱 shell 验一次。
- 复核修复：ci 改 `--required`，零 checks 按 `no-required-checks` 到 deadline；push/pr/ci 分支校验限 `feat/`；git 调用加 120s 超时与 `GIT_TERMINAL_PROMPT=0`；stepsConfig value 必须对象；补 CI 失败/空 checks 与本地 bare push 测试。
