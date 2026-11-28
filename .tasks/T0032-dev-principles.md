---
id: T0032
title: 记录 D0023 开发原则
status: doing
kind: docs
scope:
  - AGENTS.md
  - docs/decisions/log.md
updated: 2026-11-28
verify: "hnflow-stack guard --staged && git diff --cached --check"
done_means: D0023 进入决策台账，AGENTS.md 含 token/缓存与代码优先两条开发原则，提交以 T0032: 开头
---

## 做什么

把已起草的 D0023 与 `AGENTS.md` 的「开发原则」两节作为一次文档变更提交，形成可追溯的任务记录。

## 做完是什么样

`docs/decisions/log.md` 有 D0023 一行；`AGENTS.md` 有「开发原则」两条；提交只含这两份文档与本契约。

## 验收

`hnflow-stack guard --staged && git diff --cached --check` 通过；提交信息以 `T0032:` 开头。
