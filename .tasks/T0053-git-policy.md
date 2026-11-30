---
id: T0053
title: M36 P0a Git 策略与 delivery plan
status: review
kind: feature
adr: [ADR-0037]
depends_on: [T0052]
scope:
  - src/hnflow_stack/delivery.py
  - src/hnflow_stack/cli.py
  - tests/test_delivery.py
  - tests/test_core_content.py
  - docs/specs/git-workflow.md
  - .hnflow/git.json
  - capability-groups/core/skills/git-policy/SKILL.md
  - capability-groups/core/skills/git-workflow/SKILL.md
  - capability-groups/core/skills/git-master/SKILL.md
  - plugins/dsh/README.md
  - docs/plans/plan.md
verify: "python -m pytest tests/test_delivery.py -q; hnflow-stack validate"
done_means: "项目可声明 .hnflow/git.json；delivery validate 拒绝未知字段/步骤；delivery plan 输出分支、模块、步骤与阻塞；文档与技能同步；测试全绿"
user_surface: true
change_kind: feature
code_review: skip
updated: 2026-11-30
---

## 做什么

- 新增 `delivery` CLI 的 P0a：加载并校验项目 Git 策略，计算任务分支、受影响模块和交付步骤。
- 本轮只做 plan/validate；branch/push/PR/CI 等执行器留给 P0b，避免半成品执行远端。

## 做完是什么样

- `.hnflow/git.json` 缺省、未知字段、未知步骤、非法分支模板、`activeBranches < 1` 有可读错误。
- `delivery plan --task T0053` 输出 JSON：策略来源、目标分支、模块、步骤、阻塞。
- `git-workflow.md`、`git-policy`/`git-workflow`/`git-master` 技能和 README 指向同一套命令。

## 验收

- `python -m pytest tests/test_delivery.py -q`
- `hnflow-stack validate`
- `hnflow-stack delivery plan --task T0053` 可运行并输出阻塞（当前仓库无 `.hnflow/git.json` 时明确报缺策略）。

## 评审卡

- 结论：**PASS**（review-t0053 四轮，201 passed / 3 skipped）；提交待验收。
- 看三处：`src/hnflow_stack/delivery.py` 的 validate/plan、`cli.py` 的 delivery 分支与退出码、`.hnflow/git.json` 自身策略。
- 复现：`pytest-sandbox.py tests/test_delivery.py -q`；`hnflow-stack delivery validate`；`hnflow-stack delivery plan --task T0053 --json`。
- 没碰：P0b 执行器、provider 网络调用、flow 节点。
- 偏差：`.hnflow/git.json` 的 `concurrency.activeBranches` 先设 1；plan 只读，不判断远端分支是否已存在。
- 已知边界：`push/pr/ci` 步骤存在但无执行器；plan 只提示无 remote，不验证凭证或保护规则。
