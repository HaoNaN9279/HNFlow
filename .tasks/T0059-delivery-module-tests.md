---
id: T0059
title: M36 P1 模块依赖集成测试
module: stack
status: review
kind: feature
adr: [ADR-0037]
depends_on: [T0058]
done_means: "delivery test --task 运行受影响模块及其依赖方的测试命令；失败/超时返回非零且可读；测试覆盖依赖闭包、通过、失败、超时"
updated: 2026-12-01
scope:
  - src/hnflow_stack/delivery.py
  - src/hnflow_stack/cli.py
  - tests/test_delivery.py
  - docs/specs/git-workflow.md
  - .hnflow/git.json
  - capability-groups/core/skills/git-workflow/SKILL.md
  - plugins/dsh/README.md
  - docs/plans/plan.md
verify: ".\\.venv\\Scripts\\python.exe pytest-sandbox.py tests -q; hnflow-stack validate"
user_surface: true
change_kind: feature
---

## 做什么

给交付流程补确定性的模块测试入口：按改动路径算出受影响模块，连同依赖这些模块的模块，依次执行策略里的 `tests` 命令。

## 做完是什么样

- `delivery test --task T####` 输出 modules、每条命令与退出码。
- 受影响模块的依赖方也加入测试闭包。
- 任一命令失败或超时，命令退出非零；`--json` 给出结构化结果。
- 不推远端、不改分支、不写账本。

## 验收

- `pytest-sandbox.py tests -q`
- `hnflow-stack validate`
- 手工：`delivery test --task T#### --json` 对当前任务运行。

## 评审卡

- 结论：实现完成，250 passed / 4 skipped；超时用进程组终止（Windows CTRL_BREAK、POSIX SIGKILL），实测 1s 超时约 1.2s 返回且子进程未写 marker；依赖闭包、传递依赖方、失败、超时与 CLI 退出码已覆盖，待复核。
- 看三处：`delivery.py` 的 `impacted_modules`/`run_module_tests`、`cli.py` 的 `delivery test`、`tests/test_delivery.py` 的模块测试用例。
- 复现：`pytest-sandbox.py tests/test_delivery.py -q`。
- 没碰：远端合并队列、端口/数据库隔离。
- 偏差：测试命令按模块顺序串行，失败即停；超时默认 600s，杀进程组后最多再等 2s，脱离组的子进程可能残留但命令有界返回。
- code_review: skip；user_surface: true；change_kind: feature。
