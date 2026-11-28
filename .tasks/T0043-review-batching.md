---
id: T0043
title: 批量独立复核
status: review
kind: feature
code_review: skip
user_surface: true
change_kind: feature
adr: [ADR-0026, ADR-0027]
updated: 2026-11-28
verify: "hnflow-stack validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests/test_review_policy.py -q"
done_means: "task-loop 与 Hephaestus 都写默认按批复核、用户/里程碑触发、批次不设条数上限、共享设计上下文、verify 摘要、reviewer 自读 diff、逐 task 结论、L 单审、失败只退回本 task；review-policy §4.4 同步；测试覆盖关键词"
scope:
  - capability-groups/core/skills/task-loop/SKILL.md
  - capability-groups/core/agents/hephaestus.md
  - docs/designs/review-policy.md
  - tests/test_review_policy.py
also:
  - docs/plans/plan.md
---

## 做什么

按 `docs/designs/review-batching.md` §4 把逐 task 新开 subagent 改为按批复核：
默认进 `review` 队列，用户要求或里程碑收尾时开一个批次；批次用新上下文、不设条数上限，按 40k token / 600 行拆批；L 单审；共享设计 §5/§6、verify 摘要，reviewer 自读 diff；逐 task 给 `PASS`/`FAIL`/`CONCERN`，失败只退回该 task。

改 `task-loop` §5、`hephaestus.md` 工作方式第 4 条、`review-policy.md` §4.4；测试补机械检查。

## 做完是什么样

- `task-loop` §5 与 `hephaestus.md` 不再要求每个 task 新开 subagent，改写按批规则。
- `review-policy.md` §4.4 说明批量复核与人验、`diff`、`auto_done` 的边界。
- 测试覆盖“批量复核、逐 task、L 任务、里程碑、40k token、600 行、复核批次”，仍保留“独立复核”。

## 验收

`hnflow-stack validate`；`.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_review_policy.py -q`；
grep 确认 `task-loop`、`hephaestus.md` 都含“批量复核”，`task-loop` 含“逐 task”。

## 评审卡

- 结论：可 review；首轮复核指出的“丢 subagent 新上下文、丢意见处置、hephaestus 缺‘批量复核’字面、§4.4 缺 auto_done 边界”已修。
- 看这三处：`task-loop` §5（subagent 新上下文、40k/600 行、逐 task、意见处置）；`hephaestus.md` 工作方式第 4 条；`review-policy.md` §4.4（不替代人验、auto_done 边界）。
- 复现：`.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → 178 passed / 3 skipped；`hnflow-stack validate` / `guard --all` ok。
- 没碰：`project-truth.md`、`global.md`、`AGENTS.md`、任务状态机；`review-batching.md` 仍 `decided`，交 Metis 验收后标 `implemented`。
- 偏差：批次未引入新状态或数据库，只记 `复核批次`；L 单审保留；预算按设计 40k/600 行。
- 策略：`code_review: skip`、`user_surface: true`、`change_kind: feature`；人工复核流程需真实验证一次。
- 建议：验收时跑一个小批次（2 个 M 任务共享设计上下文）确认 reviewer 逐 task 给结论；随后 Metis 收尾设计。
