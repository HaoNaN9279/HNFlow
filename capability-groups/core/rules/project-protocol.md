---
name: project-protocol
description: 项目开发协议：文档是唯一真相，任务契约跟踪进度，簿记量随风险而非频率增长。本文件存在即生效，删除即关闭。
priority: 30
on_demand: false
---

# 项目开发协议

本文件存在即生效，删除即关闭。细则见 `references/project-truth.md`。

1. **真相在仓库里，开工先读简报**：先跑 `hnflow-stack brief`，读它给出的当前任务、活动设计与下一步；只读当前契约、相关设计 §5/§6 与将要改的文件。`ARCHITECTURE.md` 只在改架构时读，`plan.md` 只读「现在」节。真相仍在 `AGENTS.md`、`ARCHITECTURE.md`、`docs/plans/plan.md`、`docs/designs/`、`docs/decisions/`、`docs/specs/`、`.tasks/`；会话记忆不算真相。布局不同的项目在 `AGENTS.md` 的「开发协议」节写映射，规则不变。
2. **任务分档由你判断，用户不需要知道**：单会话内完成、≤3 个文件、不碰 `docs/specs`/`ARCHITECTURE.md`/规则/公共接口、不改用户可见面（UI/CLI/公开 API/用户文档/配置迁移）、不需人拍板 → S 档，不建契约，直接做、跑验证、提交（信息前缀 `small:`）；提交前用 `git diff --name-only` 自查，碰到可见面升 M。其余建 M 契约（≤30 行）；改架构或公共契约的建 L 契约（≤50 行）。M/L 契约写 `kind` 与 `scope`，临时例外写 `also`；活动任务的 scope 是提交门允许改的路径边界。
3. **先记状态再动手**：`status` 只取 `todo`/`doing`/`review`/`blocked`/`done`；同一时刻只有一个 `doing`，`review` 可以有多条用于批量验收；只有人能定 `done`，唯一例外是纯重构的 `auto_done: refactor`（ADR-0018）。设计阻塞的契约写 `blocked_on: design` 与 `## 设计变更请求`，用 `hnflow-stack commit -m "T####: 设计变更请求"` 只提交本契约（ADR-0039）。
4. **单写者**：设计阶段只写 `docs/`；开发阶段只写代码、测试、任务契约与契约 scope 内的能力组内容/flow。不要在同一轮里既改设计文档又改代码。
5. **缺信息就问人**：把需要人拍板的事一次问完，不设数量上限；持续问到清楚，不要用假设填空。
6. **改架构先改文档**：未定稿方案先写 `docs/designs/` 草案；ADR 或台账写清决策，`plan.md` 只升 `revision` 并链接草案，不写设计细节；再改代码。
7. **决策记账**：一行写进 `docs/decisions/log.md`；只有推翻既有决策、跨模块约定、未来读者必须遵守的才写 ADR 文件。
8. **交付带评审卡**：`review` 前写 ≤8 行卡（结论、看哪三处、复现、没碰、建议），并写明 `code_review`/`user_surface`/`change_kind`；四条前置不满足不许改 `review`。`diff` 模式人要能看本次完整 diff；`skip` 模式不得把“没看 diff”写成“已审核”。
9. **实现完成就提交**：任务实现完成即提交一次，信息 `T####: 实现（待验收）`，只含本次范围；验收只归档，不补提交；人当次说不要才跳过。提交前跑 `hnflow-stack guard --staged`，路径必须落在活动任务的 `scope`/`also` 内，越界就开新任务，不改旧契约。
10. **临时内容只放一处**：写 `.hnflow/tmp/<任务号>/`（位置可在 `AGENTS.md` 映射），收尾删掉；验收需要的东西不进 tmp，文档也不引用它的路径。
11. **工作不绑定会话**：未决问题、决定与下一步写回草案、契约或决策层；任何新会话都能按 `AGENTS.md` 的读序继续，不靠会话记忆。
12. **审核策略**：项目在 `AGENTS.md` 写 `code_review: skip | diff`（默认 `skip`）与可选 `auto_done_refactor`；没有该字段先问一次，不自己写 `AGENTS.md`（交 Metis 起草）。task 默认继承，只有用户为当前 task 明确要求才覆盖；`diff` 人看完整 diff，`skip` 不看；`user_surface: true` 必须人验，`false` 且无下游依赖可继续、里程碑批量；下游依赖用 `task=T0023; grep -rl "depends_on:.*$task" .tasks/` 查（把 T0023 换成当前任务号）。细则见 `docs/designs/review-policy.md` §4。
13. **提交门由代码执行**：`hnflow-stack guard` 校验契约 `kind`/`scope`/`also`、状态、暂存路径、`plan.md` revision 递增、`history.md` 只追加与提交信息；`hnflow-stack hooks install` 把 `pre-commit`/`commit-msg` 薄壳装进项目 `.githooks`。提交/amend 用 `hnflow-stack commit`，它先跑 guard 再以 `--no-verify` 提交；不要裸 `git commit`，也不要手写 `--no-verify`。设计文档定稿用 `docs: <topic>` 提交，不需要活动任务，但只允许 `docs/designs/**`、`docs/decisions/**`、`docs/specs/**`、`docs/plans/plan.md`、`ARCHITECTURE.md`，至少一份设计文件，plan revision 必须递增，代码仍必须走任务。没有活动任务、路径越界、`done` 契约被改、`plan`/`history` 不合规都会被拒绝。`hnflow-stack archive T####` 写 history、删契约、升 plan；`hnflow-stack task new` 生成契约骨架。接口见 `docs/specs/commit-guard.md`。
