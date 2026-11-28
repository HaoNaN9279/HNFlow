# ADR-0023 三 Agent 协作、交接与制作技能化

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`capability-groups/core/agents/`、`capability-groups/core/skills/`、`capability-groups/core/rules/global.md`、`tests/test_core_content.py`、用户文档

## 问题

core 现有四个 Agent：Athena、Metis、Hephaestus、Daedalus。Daedalus 是能力组与流程的唯一制作者，但制作知识已经在 `group-authoring` 与 `flow-authoring` 两个 core skill 里；Daedalus 额外提供的是“先问清、先方案、同意后写、校验后交付”的流程。保留它会让 core 多一个可切换人设，且 Athena 遇到制作任务只能提醒，不能独立完成小任务。

同时，Athena 目前只提醒归属、不切换；用户要求与 Metis/Hephaestus 之间可以随时无缝切换，并让 Athena 独立完成小型任务的设计与开发。DSH 的切换命令是 human-command，模型没有切换工具；ADR-0012 已定切换由人。

## 决策

1. core 只保留 `Athena`、`Metis`、`Hephaestus` 三个可选人设，删除 `Daedalus`。默认人设仍是 Athena。
2. 切换继续由人通过现有一键菜单执行；Agent 只写交接卡，不调用切换、不声称已切换。同一会话历史保留。
3. Athena 独立完成 S 档任务：≤3 个文件、不碰 `docs/specs`/`ARCHITECTURE.md`/规则/公共接口、不改用户可见面、不需人拍板；内联设计、实现、验证、`small:` 提交。能力组/流程的规则、命令、流程行为变更不算 S；超出即交 Metis，已有契约交 Hephaestus。
4. 新增 `capability-authoring` 薄流程 skill：采集 → 边界 → 方案确认 → 写 → 校验 → 交付。组、流程的字段与节点细节仍由 `group-authoring`/`flow-authoring` 提供。
5. 中大型能力组/流程：Metis 定边界与文件清单，Hephaestus 在契约 scope 内写 `capability-groups/**` 与 flows；Hephaestus 写权从代码/测试扩到任务范围内的能力组内容。
6. 三人设共用五行交接卡（交接/进度/已定/未决/下一步）；状态落 `plan.md`、`docs/designs/`、`.tasks/`、git diff，接手方按读序恢复。
7. ADR-0003 的四人设 roster 由本 ADR 取代；ADR-0012 的“切换由人、先方案后制作”继续有效。

## 代价与被否

- 少一个专属制作者，制作流程要靠 skill 与三人设的交接约束维持；skill 写得太薄会退回“直接开写”，写得太厚会与两个细节 skill 重复。
- 人切换仍是一次点击，不是自动路由；换来的是控制权、可预期行为与不推翻 ADR-0012。
- 被否：保留 Daedalus（职责可由 skill 承担，多一个人设）；Agent 自助切换（需新模型工具、allowlist 与防循环，推翻 ADR-0012）；合并两个制作 skill（按需加载变重，命令与测试大改）；Athena 接管所有制作（绕过设计与契约边界）。
