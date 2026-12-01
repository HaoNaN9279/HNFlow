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
3. `delivery branch --task T####` 建/切分支；并行 feature 用 `delivery worktree create --task T####` 建独立工作区，完成后 `worktree remove`。实现提交走 `hnflow-stack commit`，不裸 `git commit`。提交前跑 `delivery test --task T####`，执行受影响模块、其依赖及依赖方的测试。
4. `delivery push`、`delivery pr`、`delivery ci` 按顺序执行；CI 只认 required checks。
5. 独立复核产出 JSON 后用 `delivery review record --task T#### --file <json>` 落盘；`delivery review check --task T#### --require-human` 校验 AI 与人工结论。
6. 合并前用 `delivery queue acquire --task T####` 取租约，`delivery queue check --task T#### --require-human` 通过后合并；完成后 `queue release`。`dev` 前进后其余 PR 必须 rebase 最新 `dev` 并重跑 CI。

## Review

- AI review 先，人工 review 后；`fail` 阻断，`concern` 需人确认，`pass` 不替代人工。
- AI review 复用 task 的独立复核结果，只补 CI、冲突、发布说明。
- 人工 approval 是合并前提；S 档也不能关闭 review。
- review 记录只在本机 `.hnflow/reviews/`，不提交；换 head 后旧记录自动失效。

## 模块与测试

- 只跑受影响模块；公共接口、共享类型、迁移、根配置触发依赖模块与集成测试。
- 跨模块 feature 取主模块命名，CI 跑并集。

## 边界

- 不在 flow 里跑 branch/commit/push/PR/CI。
- 不自动合并，不绕过保护，不把令牌写进策略。
- 当前执行器覆盖 `validate/plan/branch/commit/push/pr/ci/review/queue/worktree`；`doctor`、`discover` 未实现，不宣称已完成。
- `queue` 只串行化合并窗口，不自动合并；租约过期可回收，OS 锁崩溃自动释放，都不代表合并已批准。
