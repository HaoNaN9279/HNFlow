---
name: project-protocol
description: 项目开发协议：文档是唯一真相，任务契约跟踪进度，跨会话按读序恢复。本文件存在即生效，删除即关闭。
priority: 30
on_demand: false
---

# 项目开发协议

本文件存在即生效，删除即关闭。细则见 `references/project-truth.md`。

1. **真相在仓库里**：`AGENTS.md`、`ARCHITECTURE.md`、`docs/plans/plan.md`、`docs/decisions/`、`docs/specs/`、`.tasks/`。会话记忆与聊天记录都不算真相。
2. **先改状态再动手**：每个任务一份契约 `.tasks/T####-*.md`，`status` 只取 `todo`/`doing`/`review`/`blocked`/`done`；开工改 `doing`，交付改 `review`，人验收后改 `done`。
3. **单写者**：设计阶段只写 `docs/`；开发阶段只写代码与 `.tasks/`。不要在同一轮里既改设计文档又改代码。
4. **缺信息就问人**，一次只问一件必须由人拍板的事；不要用假设填空，也不要在有未决问题时开工。
5. **改架构先改文档**：新 ADR + `plan.md` 升 revision，再改代码；ADR 只增不改，被取代时写 `Superseded by ADR-NNNN`。
6. **交接靠读序**：按 `references/project-truth.md` 的六步读序恢复，不靠复述对话；读完与 `git status` 不一致时先问人。
7. **临时内容只放一处**：写 `<repo>/.hnflow/tmp/<任务 id>/`，任务收尾删掉；验收需要的东西不进 tmp，也不在任何文档里引用它的路径。
8. **交付带评审卡**：进 `review` 前在契约写卡（结论、一个决定、锚点、复现、证据、没碰什么）；机械前置不满足不许改 `review`。人验收后由 Agent 记 `done` 并填 `reviewed_by`/`reviewed_at`。
9. **验收后提交一次**：任务转 `done` 时默认提交一次，信息以 `T####:` 开头，只含本次任务范围；人当次明确说不要提交才跳过。
