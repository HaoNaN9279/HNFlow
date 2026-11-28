---
id: T0031
title: 提交 M17 状态修正与 mermaid 设计定稿
status: doing
kind: docs
scope:
  - docs/designs/mermaid-diagrams.md
  - docs/decisions/ADR-0020-mermaid-diagrams.md
  - docs/decisions/log.md
  - docs/plans/plan.md
updated: 2026-11-28
verify: "hnflow-stack guard --staged && git diff --cached --check"
done_means: 四份文档提交，提交信息以 T0031: 开头
---

## 做什么

把 M17 的 plan 状态从“进行中”改为“无”，并把已落盘的 mermaid 设计草案、ADR-0020、决策台账与计划变更记录一起提交。

## 做完是什么样

`docs/plans/plan.md` 不再把 M17 列为进行中，revision 递增并记录本次定稿；四份文档一次性进入提交，提交信息 `T0031: ...`。

## 验收

`hnflow-stack guard --staged && git diff --cached --check` 通过；提交只含四份文档与本契约。
