# ADR-0026 批量复核不设条数上限

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 修正：ADR-0025 ｜ 后续修正：ADR-0027（触发线改为用户要求/里程碑） ｜ 影响：`capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/agents/hephaestus.md`、`docs/designs/review-policy.md`、`tests/test_review_policy.py`

> 触发线已由 ADR-0027 改为用户要求或里程碑；以下“3 条仍是开批触发线”不再生效，条数上限仍不生效。

## 问题

ADR-0025 给 M 任务批次设了“默认最多 3 条、diff 小时最多 5 条”的条数上限。条数与实际风险无关：多个小改动会被拆成几批，仍反复开 subagent，固定开销回升。用户要求 M 任务不设 3 条上限。

## 决策

1. M 任务批次不设条数上限；3 条仍是开批触发线，不是上限。
2. 批次大小改由输入预算控制：输入包合计不超过 40k token、diff 合计不超过 600 行；超过预算拆批。2 条以上才成批，单条按原流程复核。
3. ADR-0025 的其余规则不变：逐 task 结论、L 单审、失败只退回本 task、不新增状态、不替代人验与 `diff`。

## 代价与被否

- 批次可能包含很多小 task，单次上下文变长；用 token/diff 预算控制，不靠条数。
- 被否：保留 3 条上限（小改动多时拆批，固定开销回升）；只看条数不看 diff（大小任务混批，预算失控）。
