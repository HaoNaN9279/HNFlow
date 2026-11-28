# ADR-0025 批量独立复核

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 修正：ADR-0026、ADR-0027（批次输入与触发） ｜ 影响：`capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/agents/hephaestus.md`、`docs/designs/review-policy.md`、`tests/test_review_policy.py`

> 批次条数上限已由 ADR-0026 修正：M 批次不设条数上限，3 条只作开批触发线；触发线与批次输入已由 ADR-0027 进一步修正。以下第 3 条中的“最多 3 条/5 条”不再生效。

## 问题

`task-loop` 当前要求每个 task 完成后用 `subagent` 开一个新上下文复核。每次新会话都要重付系统提示、工具 schema、技能与仓库上下文等固定开销；task 越多，固定成本越高。需要在不取消独立复核的前提下降低 subagent 使用频率。

## 决策

1. M 任务默认不逐条开 subagent；`review` 队列达到 3 条、里程碑收尾或用户要求时，开一个批次。
2. 一个批次只用一个新 subagent 上下文，一次审多条；批内逐 task 输出 `PASS`/`FAIL`/`CONCERN` 与证据，禁止只给整批结论。
3. L 任务仍单条复核；批次默认最多 3 条，diff 合计不超过 600 行或 40k token 时最多 5 条，超过拆批。
4. 任一 task 失败只退回该 task；不新增任务状态，继续用现有 `review` 队列。
5. 人工验收、`code_review: diff` 的完整 diff、`auto_done` 的逐 task 复核条件都不变；`skip` 仍不得写成“已审核”。

## 代价与被否

- 反馈从“完成即审”延到批次结束，返工可能晚一个批次；批内上下文变长，可能稀释对单 task 的注意力。用批次上限、依赖排序与逐 task 结论控制。
- 被否：长期存活的 reviewer 会话（跨 task 污染，独立性难证明）；低风险 task 跳过复核（`skip` 下复核是唯一独立代码门）；全部交人看 diff（与 ADR-0018 默认冲突且成本更高）。
