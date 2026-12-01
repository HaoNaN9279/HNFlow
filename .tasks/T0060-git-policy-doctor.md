---
id: T0060
title: M36 P2 策略发现与漂移检查
status: review
kind: feature
scope:
  - src/hnflow_stack/delivery.py
  - src/hnflow_stack/cli.py
  - tests/test_delivery.py
  - docs/specs/git-workflow.md
  - capability-groups/core/skills/git-policy/SKILL.md
  - plugins/dsh/README.md
  - docs/plans/plan.md
verify: "pytest-sandbox.py tests/test_delivery.py -q; hnflow-stack validate"
done_means: "delivery discover 只读输出策略草案；doctor 检测分支/CI/模块/配置漂移；plan --check 干跑；测试与技能同步"
adr: [ADR-0037]
depends_on: [T0059]
user_surface: true
change_kind: feature
code_review: skip
updated: 2026-12-01
---

## 做什么

- `delivery discover`：扫描分支、CI 配置、CODEOWNERS、顶层模块与测试文件，输出 `.hnflow/git.json` 草案，不写文件。
- `delivery doctor`：对照策略检查主/集成分支、CI 入口、模块覆盖与配置错误，输出 findings。
- `delivery plan --check`：只做静态校验与 dry-run，不建分支。
- 同步 spec、git-policy 技能与 README。

## 做完是什么样

- discover/doctor 在任意 git 仓库可跑；缺策略时 doctor 给出可读错误。
- doctor 对缺失 dev、缺失 CI 文件、未覆盖模块给出 finding，错误级退出 1。
- 所有输出支持 `--json`；不修改工作区与远端。

## 验收

- 新增测试覆盖 discover 草案、doctor 分支/CI/模块、plan --check。
- `pytest-sandbox.py tests/test_delivery.py -q` 74 passed / 1 skipped；全量 257 passed / 4 skipped；`hnflow-stack validate` ok。
- 手工：本仓 `delivery discover --json`、`delivery doctor`、`delivery plan --task T0060 --check`。
- 结论：实现完成；`discover` 只读草案、`doctor` 报 dev/CI 漂移、`plan --check` 只报 blocker；待独立复核。
- 复现：`.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_delivery.py -q`。
- 未碰：`branch/push/pr/ci` 行为、guard 规则；本仓 `doctor` 因本地无 `dev` 分支与 CI 配置返回 error，属真实漂移。
- 建议：先修本仓分支/CI 或接受 doctor 报错；flow 节点另开任务。
