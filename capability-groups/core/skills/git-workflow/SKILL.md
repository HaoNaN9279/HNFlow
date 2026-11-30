---
name: git-workflow
description: 任务交付阶段的 Git 工作流：feature → dev → release/main，模块测试、AI review、人工 review 与串行合并。
---

# Git 工作流

任务实现完成、进入交付时使用。任务闭环仍由 `task-loop` 负责；本技能只管代码离开工作区到 `dev`。

## 分支

- `feat/<module>/<task>-<slug>` 从最新 `dev` 开出；`fix`、`chore`、`docs` 同形。
- 功能分支只 PR 到 `dev`；`main` 只接 `release/*`、`hotfix/*`。
- 受保护分支禁止直接提交、rebase、force push。

## 顺序

1. 读 `.hnflow/git.json`，跑 `hnflow-stack delivery plan --task T####`。
2. 处理 plan 报的 blockers（无 remote、无 dev、detached）；dirty 范围与模块归属要自己核对。
3. 实现提交仍走 `hnflow-stack commit`；不裸 `git commit`。
4. 推送、PR、CI、AI review、人工 review 等 P0b/P1 命令上线后按阶段执行；当前只有 validate/plan，AI 不合并、不写 approval。
5. 合并串行；`dev` 前进后其余 PR 必须 rebase 最新 `dev` 并重跑 CI。

## Review

- AI review 先，人工 review 后；`fail` 阻断，`concern` 需人确认。
- AI review 复用 task 的独立复核结果，只补 CI、冲突、发布说明。
- 人工 approval 是合并前提；S 档也不能关闭 review。

## 模块与测试

- 只跑受影响模块；公共接口、共享类型、迁移、根配置触发依赖模块与集成测试。
- 跨模块 feature 取主模块命名，CI 跑并集。

## 边界

- 不在 flow 里跑 branch/commit/push/PR/CI。
- 不自动合并，不绕过保护，不把令牌写进策略。
- P0a 只有 `delivery validate` / `plan`；执行器上线前不宣称已完成推送或 PR。
