---
id: T0029
title: 提交门与任务变更边界
status: review
kind: feature
adr: [ADR-0019]
depends_on: [T0023]
user_surface: true
updated: 2026-11-28
verify: ".\.venv\Scripts\hnflow-stack.exe --repo . --project . validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh; node test/run.mjs"
done_means: 任务契约支持 kind/scope/also 精确校验；guard/hooks/archive/task new 可用；项目薄壳 hook 可安装；plan/history 由代码维护；存量任务只补已有信息；三套验证绿。
scope:
  - src/hnflow_stack/**
  - tests/**
  - .githooks/**
  - docs/designs/commit-guard.md
  - docs/specs/commit-guard.md
  - docs/decisions/ADR-0019-commit-guard.md
  - docs/decisions/log.md
  - docs/plans/plan.md
  - .tasks/T001?-*.md
  - .tasks/T002?-*.md
  - AGENTS.md
  - ARCHITECTURE.md
  - .gitignore
  - capability-groups/core/rules/project-protocol.md
  - capability-groups/core/references/project-truth.md
  - capability-groups/core/agents/metis.md
  - capability-groups/core/agents/hephaestus.md
  - capability-groups/core/skills/task-loop/SKILL.md
  - capability-groups/core/skills/design-review/SKILL.md
  - plugins/dsh/README.md
---

## 做什么

按 `docs/designs/commit-guard.md` 与 ADR-0019，把变更范围从提示词移到代码：新增 `guard`、`hooks`、`archive`、`task new`，在项目内生成 `.githooks` 薄壳并安装 `core.hooksPath`；同步协议、Agent、技能与 README；迁移存量任务中已有、可映射的字段，不补造缺失信息。

## 做完是什么样

`hnflow-stack guard --staged/--all` 能校验 frontmatter、阶段、暂存路径、plan revision、history 追加与提交信息；`hooks install/status` 能安装并检查薄壳；`archive T####` 能追加 history、删契约、升 plan；`task new` 生成合法骨架。`hooks install` 在本仓库执行后，仓库内提交受 pre-commit/commit-msg 拦截。

## 验收

**结论**：任务用 kind/scope 声明边界，guard 校验暂存路径/契约/plan/history/提交信息，项目只放 `.githooks` 薄壳；archive/task new 已接 CLI。
**看这三处**：`src/hnflow_stack/guard.py:396`、`src/hnflow_stack/hooks.py:68`、`docs/specs/commit-guard.md:45`
**复现**：`hnflow-stack guard --all` → ok；pytest 152 passed/3 skipped；`cd plugins/dsh && node test/run.mjs` → 264 pass/1 skip；`validate` → groups 1/rules 2
**没碰**：`plugins/dsh` 运行时代码、`capability-groups/` 内容、`docs/specs/resolve-api.md`；仅迁移 T0025–T0028 加 `kind`。
**建议**：接受后按 `T0029: 实现（待验收）` 提交，再 `archive T0029` 归档。
