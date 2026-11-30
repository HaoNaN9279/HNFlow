---
id: T0056
title: M36 P0 review 记录与 gate
module: stack
status: review
kind: feature
adr: [ADR-0037]
depends_on: [T0055]
done_means: "AI 复核可落盘并按 head 失效；review check 汇总 AI 记录与 PR 人工批准；fail 阻断、concern 需人工；测试覆盖记录、失效、阻断与人工门"
updated: 2026-11-30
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

补 M36 P0 的 review 闭环：AI 复核结果落盘，`delivery review check` 按当前 head 校验 AI 记录与 PR 人工批准。确定性记录与读取，不新增 AI 调用、不写 approval、不自动合并。

- `delivery review record --task T#### --file <json>`：校验 verdict/findings 形状，写 `.hnflow/reviews/<task>-<head>.json`。
- `delivery review check --task T#### [--require-human]`：缺记录、记录过期、fail、concern 未人工确认、人工未批准分别报 blocker。
- `delivery status` 附带当前 head 的 review 记录。
- `.hnflow/reviews/` 不进 git。

## 做完是什么样

- 记录只对当前 head 有效，HEAD 变化后旧记录不再被 check 接受。
- `fail` 阻断；`concern` 必须 `reviewDecision: APPROVED` 才放行；`pass` 仍要求人工批准（`--require-human`）。
- 记录非法、非任务分支、plan 有 blocker 时拒绝写入。
- CLI 文本与 `--json` 输出一致，blocker 存在时退出 1。

## 验收

- `pytest-sandbox.py tests/test_delivery.py -q`
- `pytest-sandbox.py tests -q`
- `hnflow-stack validate`
- 手工：记录 pass / concern / fail，改 head 后 check 报 stale

## 评审卡

- 结论：实现完成，222 passed / 4 skipped；已按 `review-t0056` 修复 stale/invalid/实际分支/脏工作区/重复记录，待复审。
- 看三处：`delivery.py` 的 `record_review/check_review`、`cli.py` 的 review 子命令、`tests/test_delivery.py` 的 gate 用例。
- 复现：`pytest-sandbox.py tests/test_delivery.py -q`；`delivery review check --task T0056 --json`。
- 没碰：AI 调用、PR approval、合并队列、provider 凭据。
- 偏差：`concern` 只在人工 APPROVED 后放行；`--require-human` 才强制人工门，默认只报告；`record` 要求干净工作区与任务分支。
- code_review: skip；user_surface: true；change_kind: feature。
