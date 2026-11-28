---
id: T0044
title: 设计变更回流与双会话指针
status: review
kind: feature
adr: [ADR-0028]
depends_on: []
user_surface: true
change_kind: feature
updated: 2026-11-28
verify: "python -m pytest tests/test_brief.py tests/test_core_content.py tests/test_review_policy.py -q; hnflow-stack validate; hnflow-stack guard --all"
done_means: task-loop/Hephaestus/Metis 有固定设计变更段与 FAIL(design) 分流；brief 显示 blocked 与活动设计提交；测试覆盖 blocked/design 解析与提示词关键词；设计标 implemented、plan 升版
scope:
  - capability-groups/core/skills/task-loop/SKILL.md
  - capability-groups/core/references/task-loop-advanced.md
  - capability-groups/core/agents/hephaestus.md
  - capability-groups/core/agents/metis.md
  - docs/designs/review-policy.md
  - docs/designs/design-change-loop.md
  - docs/plans/plan.md
  - src/hnflow_stack/brief.py
  - tests/test_brief.py
  - tests/test_core_content.py
  - tests/test_review_policy.py
  - README.md
---

## 做什么

按 `docs/designs/design-change-loop.md` §4.7 落 M27：task 固定 `## 设计变更请求` 段、reviewer `FAIL(design)` 分流、Metis 处理入口、`brief` 的 blocked/design commit 字段，并同步测试与 README。

## 做完是什么样

- `task-loop` 与 advanced 含固定段模板、触发条件、冻结与恢复规则；reviewer 结论区分 `FAIL(code)`/`FAIL(design)`/`CONCERN(design)`。
- Hephaestus 遇设计前提不成立时写段、改 `blocked`，不改设计；Metis 按 task 编号读请求并更新设计或新开变更草案。
- `brief` 文本显示 `blocked`（含 design topic 与 hash）与 `designs` 的短提交；`--json` 有 `blocked[].reason/design`、`designs[].commit`。
- 测试覆盖临时仓库 blocked 解析、设计提交 hash、输出截断与提示词关键词。
- `design-change-loop.md` 标 `implemented`；`plan.md` 升 revision 并记录 M27。

## 验收

1. 跑 verify 四条命令，全绿。
2. 造一个 `blocked_on: design` 的 task，`brief` 显示 `(design, topic @hash)`；`--json` 字段完整。
3. 人工走一遍 Metis 更新设计 → Hephaestus 按新依据恢复的说明；本任务不自动切换 Agent。

## 评审卡

- 结论：可 review；`blocked_on: design`、`FAIL(design)` 与 `brief` 的 blocked/hash 已落。
- 看三处：`src/hnflow_stack/brief.py` 的 `_blocked`/`_designs`；`capability-groups/core/references/task-loop-advanced.md` 的固定段；`tests/test_brief.py` 的 blocked/hash 用例。
- 复现：`pytest-sandbox.py tests/test_brief.py tests/test_core_content.py tests/test_review_policy.py -q`（18 passed）、全量 182 passed / 3 skipped、`validate`/`guard --all` ok。
- 没碰：未改 T0043；未做真实双会话切换；未改 AGENTS.md。
- 建议：接受；请人验一次 blocked task → 设计提交 → 恢复说明。
- `code_review: skip`；`user_surface: true`；`change_kind: feature`；设计 `design-change-loop` 已转 `implemented`。
