# ADR-0004 `docs/specs/` 只写现状契约，规划只在 plan.md

- 状态：已采纳
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：`docs/specs/`、`docs/plans/plan.md`、`AGENTS.md` 的文档规则

## 背景

迁移后 `docs/specs/` 里有 5 份文件，性质并不一致：

- `resolve-api.md`：解析输出的字段契约——可被 `resolve --json` 的实际输出验证。
- `model-layers.md`：模型层与路由配置的规范——可被解析结果与配置验证。
- `session-preview.md`：上下文预览的注入顺序与 CLI——可被插件与 CLI 行为验证。
- `game-dev-unity-framework-plan.md`：前半是「每层装什么知识」的规范，末尾是 P0/P1/P2 实施顺序与完成标准——**规范与规划混写**，文件名还带 `-plan`。
- `super-agent.md`：空骨架，既不是现状也不是规划。

这带出一个必须先定死的边界：`specs` 与 `plans` 各自放什么。否则同一件事会在两处各写一半，读序里的第 2 步和第 5 步互相打架。

## 决策

1. **`docs/specs/` 只写现状**：现在已成立的接口、格式、机制、约定和硬约束。判定标准是「能不能被代码或某个可执行动作证伪」——解析输出、CLI 行为、字段校验都能证伪；「将要做什么」不能。
2. **规划只有一个落点**：`docs/plans/plan.md`。里程碑、阶段顺序、完成标准、待决策全部在这里；任务状态在 `.tasks/`。
3. **`specs` 不写进度与阶段**：不出现「P0/P1」「尚未创建」「已完成 N 个」这类会随时间腐烂的句子；要写完成状态，就写进计划或任务。
4. **文件名不带 `-plan`**：`docs/specs/<组名>-<主题>.md`。
5. **没有现状可写的主题不建文件**：常驻 super agent 在设计定稿前只有 `plan.md` M6 与任务 T0008 两处落点，等设计出结果再把「已成契约的部分」写进 `docs/specs/super-agent.md`。

## 后果

- `game-dev-unity-framework-plan.md` 拆成两份：规范部分改名为 `docs/specs/game-dev-unity-framework.md`（删掉 §7 实施顺序、§8 交付物规模粗估），阶段与完成标准进 `plan.md` M7，复核进任务 T0009。
- 删除 `docs/specs/super-agent.md`；`plan.md` M6 改为「设计定稿前不建 spec 文件」。
- `specs` 的性质从此单一：读它就是读「现在必须长什么样」，不需要判断哪段是愿望。
- 被否掉的替代：
  - 允许 `specs` 内含阶段（原状）：读者无法区分现状与愿望，且 `specs` 会随进度反复修改，失去「契约」的稳定性。
  - 把规范也塞进 `plan.md`：计划会膨胀成百科，且里程碑与规范混在一起，改里程碑等于改契约。
  - 给 super agent 留空 spec：空文件会被误当成「已有契约」，设计时反而要推翻它。
- 代价：需要两份文档、一个链接（`plan.md` M7 指向 `specs/game-dev-unity-framework.md`）。
