# ADR-0002 文档布局改为 ARCHITECTURE.md + docs/{decisions,plans,specs}

- 状态：已采纳
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：仓库根目录、`docs/`、`README.md`、`AGENTS.md` 的目录规则

## 背景

旧的 `AGENTS.md` 规定：每个能力组一份 `docs/<组名>/`，组根文档留在 `docs/` 顶层（`architecture.md`、`resolve-api.md`、`model-layers.md`、`session-preview.md`）。实际状态：

- `docs/` 下只有 `architecture.md`、`resolve-api.md`、`model-layers.md`、`session-preview.md` 与 `game-dev/game-dev-unity-framework-plan.md`；`docs/image-gen/` 在 `AGENTS.md` 里被提到，但目录不存在。
- ADR-0001 的真相层需要一个「唯一架构文件」、一个「当前计划」、一个「决策历史」和一个「任务板」，旧布局没有位置。

## 决策

- 架构移出 `docs/`，放到仓库根 `ARCHITECTURE.md`。
- `docs/specs/`：契约与规范。现有 `resolve-api.md`、`model-layers.md`、`session-preview.md` 移入；`game-dev-unity-framework-plan.md` 降级为规范保留；新增 `super-agent.md`（占位）。
- `docs/plans/plan.md`：当前版本计划，含 `revision` 与「变更记录」。
- `docs/decisions/`：`ADR-NNNN-*.md` 与一份 `README.md` 说明编号与只增不改的规则。
- `.tasks/`：任务契约 `T####-*.md`（`_board.md` 已由 ADR-0011 删除）。
- `README.md` 只保留入口表与目录概览，不再承载架构正文。
- 沿用「只保留当前版本」：不建 `v1/`、`archive/`、`old/`，历史交给 git。

## 后果

- 旧目录规则作废：不再有 `docs/<组名>/`，能力组的规范文档一律进 `docs/specs/<组名>-<主题>.md`。
- 需要同步的引用点：`README.md` 入口表、`plugins/dsh/README.md`（架构与解析契约两条链接）、`plugins/dsh/client.js` 与 `plugins/dsh/lib/{assets,resolve,workspace}.js` 里的注释。
- 被否掉的替代：
  - 保留顶层四文档、只新增 `docs/adr/` 等目录：与「唯一架构文件」冲突，读序里会出现「架构的一部分在根、一部分在 docs/」。
  - `docs/` 全量重排（四份文档全部改名进 `docs/specs/`）：内链与外部引用改动最多，收益为零。
- 迁移完成后 `.tasks/T0001` 记录验收结果；本 ADR 不记录实现进度。
