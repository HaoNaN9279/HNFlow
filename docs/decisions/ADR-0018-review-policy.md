# ADR-0018 审核策略与批量验收

- 状态：已采纳 ｜ 日期：2026-11-27 ｜ 决策者：HaoNaN
- 影响：任务契约、开发协议、Hephaestus/task-loop/design-review 提示词

## 问题

所有 task 都默认人看 diff、逐条验收；非 UI 与纯重构被同一道门拖住，项目无法选择不看 diff，也不能按里程碑批量验收。

## 决策

项目在 `AGENTS.md` 记 `code_review: skip | diff`，默认 `skip`；无该字段问一次。task 默认继承，只有用户明确要求当前 task 不同才覆盖。功能验收始终人验；`user_surface: true`（UI/CLI/公开 API/用户文档/配置迁移）必须手动验，非 UI 且无下游依赖可继续、里程碑批量人验。纯重构可显式 `auto_done: refactor`，仅在 `skip`、无可见面、测试覆盖且独立复核通过时自动 `done`，默认关闭。实现完成提交 `T####: 实现（待验收）`，验收只归档。

## 代价与被否

代价：批量验收积压返工；auto-done 放弃人工检查点；默认 `skip` 降低 diff 可见性。被否：维持全部人看 diff；按 UI 类型做策略；所有非 UI 自动 `done`。
