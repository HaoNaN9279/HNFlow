---
id: T0030
title: 提交包装命令
status: review
kind: feature
adr: [ADR-0019]
depends_on: [T0029]
user_surface: true
updated: 2026-11-28
verify: '.\.venv\Scripts\hnflow-stack.exe --project . guard --all; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs'
done_means: "hnflow-stack commit 先跑 guard 再以 --no-verify 提交；支持 --amend/--no-edit；提示词与 spec 同步；现有 hook 仍可拦截裸 git commit。"
scope:
  - src/hnflow_stack/cli.py
  - src/hnflow_stack/commit.py
  - tests/test_commit.py
  - AGENTS.md
  - capability-groups/core/agents/hephaestus.md
  - capability-groups/core/skills/task-loop/SKILL.md
  - capability-groups/core/references/project-truth.md
  - capability-groups/core/rules/project-protocol.md
  - docs/specs/commit-guard.md
  - ARCHITECTURE.md
  - docs/plans/plan.md
  - plugins/dsh/README.md
---

## 做什么

新增 `hnflow-stack commit [-m <message>] [--amend] [--no-edit]`：在 Python 里跑
`check_staged`，通过后执行 `git commit --no-verify`（amend 加 `--amend`）。只绕过会因
DSH 沙箱创建信号管道失败的 sh hook，不绕过 guard；同步 Agent/技能/spec/README。

## 做完是什么样

裸 `git commit` 仍走 hook；Agent 提交与 amend 走 `hnflow-stack commit`，guard 失败不提交，
hook 失败也不影响 wrapper；`--amend` 默认复用 HEAD 信息，`-m` 才改写信息。

## 验收

**结论**：新增 `hnflow-stack commit`，先跑 guard 再以 `--no-verify` 提交；amend 复用 HEAD、`--no-edit` 边界与裸 hook 拦截均有测试。
**看这三处**：`src/hnflow_stack/commit.py:36`、`src/hnflow_stack/cli.py:463`、`tests/test_commit.py:127`
**复现**：`hnflow-stack guard --all` → ok；`pytest-sandbox.py tests -q` → 161 passed/3 skipped；`cd plugins/dsh && node test/run.mjs` → 264 pass/1 skip
**没碰**：`src/hnflow_stack/guard.py`、`.githooks`、`plugins/dsh/lib/resident/`
**建议**：接受；非阻断：guard 对未知 `T####` 消息的空索引 amend 仍有缺口，建议另开任务修
