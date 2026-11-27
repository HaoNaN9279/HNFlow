# ADR-0019 提交门与任务变更边界

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`src/hnflow_stack/guard.py`、`src/hnflow_stack/hooks.py`、`src/hnflow_stack/archive.py`、任务契约、提交门

## 问题

提示词只能提醒，不能阻止 AI 在任务验收后继续改文件、手改 `plan.md`/`history.md`、或把 frontmatter 写成缺字段/多字段；工作流还必须能装进任意使用 HNFlow 的项目，不能只约束本仓库。

## 决策

1. 任务契约用 `kind`、`scope`、`also` 声明变更范围；`done` 契约不可改，后续改动开新任务。
2. HNFlow 提供 `hnflow-stack guard` 引擎；项目只放 `.githooks/pre-commit` 与 `commit-msg` 薄壳，通过 `core.hooksPath` 安装，代码不复制进项目。
3. `guard` 用代码校验 frontmatter、阶段矩阵、暂存路径、`plan.md` revision 与 `history.md` 追加，AI 不再手写这些簿记。
4. `hnflow-stack archive` 用代码追加 history、删契约、升 plan；`task new` 生成契约骨架。
5. 保持现有 Agent、状态机与交付阶段不变；hook 是防误改，不宣称是安全边界。

## 代价与被否

每个项目要运行一次 `hooks install`；本地 hook 可被 `--no-verify` 绕过，绝对强制需要 CI/服务端。被否：只靠提示词、把勾子只装在本仓库、让 AI 继续手写 history/plan。
