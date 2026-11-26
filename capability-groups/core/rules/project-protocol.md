---
name: project-protocol
description: 项目开发协议：文档是唯一真相，任务契约跟踪进度，簿记量随风险而非频率增长。本文件存在即生效，删除即关闭。
priority: 30
on_demand: false
---

# 项目开发协议

本文件存在即生效，删除即关闭。细则见 `references/project-truth.md`。

1. **真相在仓库里**：`AGENTS.md`、`ARCHITECTURE.md`、`docs/plans/plan.md`、`docs/decisions/`、`docs/specs/`、`.tasks/`。会话记忆不算真相。布局不同的项目在 `AGENTS.md` 的「开发协议」节写映射，规则不变。
2. **任务分档由你判断，用户不需要知道**：单会话内完成、≤3 个文件、不碰 `docs/specs`/`ARCHITECTURE.md`/规则/公共接口、不需人拍板 → S 档，不建契约，直接做、跑验证、提交（信息前缀 `small:`）。其余建 M 契约（≤30 行）；改架构或公共契约的建 L 契约（≤50 行）。
3. **先记状态再动手**：`status` 只取 `todo`/`doing`/`review`/`blocked`/`done`；同一时刻只有一个 `doing`；只有人能定 `done`。
4. **单写者**：设计阶段只写 `docs/`；开发阶段只写代码与 `.tasks/`。不要在同一轮里既改设计文档又改代码。
5. **缺信息就问人**：把需要人拍板的事一次问完，不设数量上限；持续问到清楚，不要用假设填空。
6. **改架构先改文档**：ADR 或台账写清决策，`plan.md` 升 `revision`，再改代码。
7. **决策记账**：一行写进 `docs/decisions/log.md`；只有推翻既有决策、跨模块约定、未来读者必须遵守的才写 ADR 文件。
8. **交付带评审卡**：`review` 前写 ≤8 行卡（结论、看哪三处、复现、没碰、建议）；四条前置不满足不许改 `review`。
9. **验收后提交一次**：转 `done` 时默认提交，信息 `T####: …`，只含本次范围；人当次说不要才跳过。
10. **临时内容只放一处**：写 `.hnflow/tmp/<任务号>/`（位置可在 `AGENTS.md` 映射），收尾删掉；验收需要的东西不进 tmp，文档也不引用它的路径。
