---
topic: agent-workflow
title: 三 Agent 协作、交接与制作技能化
status: implemented
updated: 2026-11-28
related: [ADR-0003, ADR-0012, ADR-0023]
---

# 三 Agent 协作、交接与制作技能化

## 1. 目标与非目标

目标：

- core 只保留 `Athena` / `Metis` / `Hephaestus` 三个可选人设，删除 `Daedalus`。
- 同一 HNFlow 会话内由人继续用现有一键菜单切换；三人设使用同一交接卡，状态落在真相层，切换后按读序恢复。
- Athena 独立完成 S 档任务的设计与开发：内联设计、实现、验证、`small:` 提交。
- 新增 `capability-authoring` 薄流程 skill，保留 Daedalus 的“采集 → 边界 → 方案确认 → 写 → 校验 → 交付”；细节仍由 `group-authoring` / `flow-authoring` 承担。
- 中大型能力组/流程：Metis 设计，Hephaestus 在契约 scope 内实现。

非目标：

- 不做 Agent 自动切换，不新增模型可用的切换工具，不改 `/capability-agent` 与 DSH 命令面。
- 不合并 `group-authoring` / `flow-authoring`，不复制它们的细节。
- 不改 DSH 客户端、插件 runtime、HNFlow preset id、resident/Zeus。
- 不新增任务状态、交付阶段或审核策略。
- 不重写历史 ADR/history；只给 ADR-0003 加 superseded 头。

## 2. 约束与已定决策

- 切换机制已存在：`plugins/dsh/client.js:2641` 在 `conversation.input.left` 注册 `capability-agent` 的 AgentPicker；选择时调用 `ctx.remote.commands.execute(sessionId, "/capability-agent " + name, [])`（`:2646-2651`）。命令在 `plugins/dsh/capability/index.js:1044` 注册，`command/run` 被投影折叠后，下一轮 `systemPrompt` section `capability:agent`（`:1007`）读取新人设；同一会话历史保留。
- 命令面是 human-command registry，模型没有内建切换工具；ADR-0012 已定“切换由人”。本轮不推翻。
- `plugins/dsh/capability/lib/agents.js` 的 `personaAgents` 过滤 `mode !== 'subagent'`，`pickDefaultAgent` 默认 `Athena`；人设正文来自解析计划中的 agent 文件。
- Athena 当前 `mode: all`，L19 把制作分派给 Daedalus，L21-23 只提醒、不切换。Metis `mode: primary` 只写 docs；Hephaestus `mode: all`、`model: strong`，当前只写代码/测试/`.tasks/`；Daedalus `mode: all`、`model: strong`，是能力组/流程的唯一制作者。
- 能力组与流程制作知识已经在 core：`capability-groups/core/skills/group-authoring/SKILL.md`、`skills/flow-authoring/SKILL.md`；`group-new.md` / `flow-new.md` 命令加载对应 skill。Daedalus 额外提供的是流程与确认门，不是知识本身。
- 用户已定：
  1. 切换控制 = 人切换；Agent 只给交接卡，不假装已切换。
  2. Athena 边界 = S 档全流程；不建契约、不写正式设计文档；完成后 `small:` 提交。
  3. 制作技能 = 新增薄流程 skill `capability-authoring`，细节分派现有两个 skill。
  4. 制作执行者 = Metis 设计 + Hephaestus 实现；Hephaestus 写权扩到任务 scope 内的能力组内容与 flows。
- 项目 `code_review: skip`；两项实现任务都 `user_surface: true`，由人验收。

## 3. 方案与取舍

- 保留 Daedalus：否决。它只加载两个已有 skill，却占一个可切换人设；删掉后人设更少，制作知识仍在 skill 里。代价是必须把它的流程与确认门补进 skill。
- 让 Agent 自助切换：否决。需要新增模型工具去调用 human-command registry，推翻 ADR-0012，还要处理目标 allowlist、循环切换与越权；收益只是少一次点击。
- 合并 `group-authoring` 与 `flow-authoring`：否决。两者按需加载，合并后单次加载更重，命令与测试都要改；薄流程 skill 只做入口与门禁，不复制细节。
- 选定：三 Agent + 人切换 + 统一交接卡 + 新薄流程 skill + Metis 设计 / Hephaestus 实现。

## 4. 当前设计

### 4.1 角色与路由

| 场景 | 主责 | 交接 |
| --- | --- | --- |
| S 档代码/测试小改 | Athena | 直接做，内联设计，`small:` 提交 |
| M/L 代码、架构、公共接口 | Metis 设计 | 设计 `decided` 后交 Hephaestus |
| 用户可见面、规则、`docs/specs`、`ARCHITECTURE.md` | Metis 设计 | 交 Hephaestus；文档更新可单独任务 |
| 能力组/流程小修（不改规则/命令/流程行为） | Athena + `capability-authoring` | 直接做，`small:` 提交 |
| 能力组/流程新增或行为变更 | Metis 定边界与文件清单 | 交 Hephaestus 在契约 scope 内实现 |
| 已契约化实现 | Hephaestus | 完成后按需交 Metis 补文档 |

`Athena` 的 `mode` 保持 `all`；`Metis` 保持 `primary`；`Hephaestus` 保持 `all`、`model: strong`。删除 `Daedalus` 后，默认人设仍是 Athena。

### 4.2 切换与交接

- 切换动作仍由人点 AgentPicker；Agent 不调用切换，不说“已转交”。
- 交接卡固定五行，写在回复末尾：
  ```text
  交接：<Athena|Metis|Hephaestus>
  进度：<done/doing + 一句话>
  已定：<决策/文件，≤2 条>
  未决：<无 / 待谁定>
  下一步：<一个动作 + verify>
  ```
- 状态必须落到文件：`plan.md`、`docs/designs/`、`.tasks/`、git diff。交接卡只是索引，不是唯一状态。
- 接手方先读 `AGENTS.md`、`docs/plans/plan.md`、当前设计/契约，再复述当前进度与下一步；文件与卡不一致时先问人，不按聊天记忆继续。
- 中途切换：交出方先写回进度与下一步，再给卡；接手方不重做已完成部分。
- 该约定写入 `capability-groups/core/rules/global.md` 的“协作”节，三人设都常驻可见；不新增每轮重复的长文。

### 4.3 Athena 的 S 档全流程

S 档门槛沿用 `project-protocol.md`：≤3 个文件、不碰 `docs/specs` / `ARCHITECTURE.md` / 规则 / 公共接口、不改用户可见面、不需人拍板。能力组/流程里新增或修改规则、技能、命令、流程节点/边、对外行为，都不算 S；只有示例、笔误、校验脚本等不改运行时行为的小修可走 S。

1. 在回复里写内联设计，最多 6 行：目标、改动文件、取舍（1–2 个方案，为什么选它）、验证命令、回退方式。
2. 实现，跑验证；用 `git diff --name-only` 自查文件数。
3. 超过门槛或出现未决决策，立即停，写交接卡给 Metis；不自行扩范围。
4. 通过后 `small:` 提交；不建契约、不写 `docs/designs/`。

已有契约的实现仍交 Hephaestus；Athena 不接管 `.tasks/`。

### 4.4 Metis 的设计边界

- 继续只写 `docs/`；负责目标、约束、取舍、文件清单、验收与回退。
- 能力组/流程设计时加载 `capability-authoring` 的边界步骤，产出：组归属、文件清单、流程节点/边、校验命令、明确不做项。
- 不写 `capability-groups/**` 或 flows；设计 `decided` 后给交接卡，交 Hephaestus 建契约并实现。
- 小任务设计不要求 Athena 走 Metis；Athena 用内联设计覆盖。

### 4.5 Hephaestus 的实现边界

- 写权从“代码、测试、`.tasks/`”扩到“任务 `scope`/`also` 内的 `capability-groups/**`、项目 `.hnflow/groups/**` 与 `<group>/flows/*.flow.json`”。
- 能力组/流程任务先加载 `capability-authoring`，再按对象加载 `group-authoring` / `flow-authoring`；只写设计文件清单与契约 scope 的交集。
- 校验：`hnflow-stack validate`；流程另跑 `hnflow-stack tool run hnflow-forge -- lint` 与 `hnflow_author validate`。
- 完成后 `T####: 实现（待验收）` 提交；若 `docs/specs`、`ARCHITECTURE.md` 或用户文档需要同步，写交接卡给 Metis，不自行改。

### 4.6 新 skill：`capability-authoring`

- 位置：`capability-groups/core/skills/capability-authoring/SKILL.md`。
- frontmatter 只写 `name`、`description`；description 覆盖“制作/修改能力组与工作流、需求采集、边界、方案确认、校验”。
- 正文只写流程与门禁：
  1. 判定对象：能力组 / 工作流 / 两者，决定加载哪个细节 skill。
  2. 采集：目标、使用者、触发方式、失败面、现有组/流程可否复用。
  3. 边界：组归属、文件清单、明确不做项、验收命令。
  4. 方案确认：≤10 行；用户同意前不写文件；不确定项标“待定 + 谁定 + 何时定”。
  5. 落盘与校验：只写清单内文件；跑 `hnflow-stack validate` 与流程 lint/validate；交付变更清单与未决。
- 不复制六种节点、frontmatter 字段、组层级等细节；这些仍由 `group-authoring` / `flow-authoring` 提供。
- 硬规则：不替用户决定未定项；不手改项目登记表；不建版本目录；不越出组目录；方案变更回方案步。

### 4.7 删除 Daedalus 的落点（已落地）

- `capability-groups/core/agents/daedalus.md` 已删除。
- `athena.md` 已改为 Metis / Hephaestus / `capability-authoring` 路由，加 S 档全流程与交接卡，保留“不自行切换”。
- `metis.md` 已加能力组/流程设计边界与交接卡。
- `hephaestus.md` 已加制作写权、建契约条件、`capability-authoring` 加载与校验、完成交接。
- `capability-groups/core/rules/global.md` 已加“协作”节（交接卡、接手读序）。
- 已新增 `capability-authoring/SKILL.md`。
- `tests/test_core_content.py` 已加 `capability-authoring`，断言 `daedalus.md` 不存在，roster 为 `{"Athena","Metis","Hephaestus"}`。
- 用户文档与引用已同步：`README.md:39`、`ARCHITECTURE.md:67`、`plugins/dsh/README.md:104-110`、`docs/designs/m6-resident-agent.md:51`、`docs/designs/commit-guard.md:17`。
- `docs/decisions/ADR-0003-core-agent-roster.md` 头部已加 `Superseded by ADR-0023`；`history.md`、旧 ADR、plan 历史行未改。

### 4.8 成本与缓存

- 常驻新增是 `global.md` 的协作节（约 150 字）、`capability-authoring` 的 description，以及三份 persona 各一行指向协作节的指针；persona 正文另增约 3.1KB（S 档全流程、制作节、交接卡），skill 正文按需加载。
- 交接卡最多五行，不每轮重述完整状态；真相仍在文件，避免长对话复述。
- 不新增构建步骤、依赖、客户端代码；切换命令与投影不变，缓存前缀只受 agent 正文与 global 规则变化影响。
- 已按 `plan.md` §3 重测常驻规则字节与技能索引字符：6976B / 660 字 / 10 技能。

## 5. 未决问题

无。实现中的两条非阻塞留档：`hephaestus.md` 的契约创建条件已收紧为“没有本设计的契约”；`tests/test_core_content.py` 只做结构断言，内容级检查由 `user_surface: true` 的人验兜底。

## 6. 下一步与恢复入口

下一步：M21 待人验；T0037、T0038 验收归档后转 M22。

已实现（T0037、T0038）：

- core 只保留 `Athena`、`Metis`、`Hephaestus`，`Daedalus` 已删除；`capability-authoring` 承担制作薄流程。
- 三人设共用 `global.md` 协作节的五行交接卡；Athena 独立做 S 档；Hephaestus 可建契约并写 scope 内的组与 flows。
- 用户文档已同步；`plan.md` 标 M21 待验收并重测基线。

现状以 `ARCHITECTURE.md` 的 core 段、`plugins/dsh/README.md` 的人设说明和 `capability-groups/core/` 为准；本文件只保留决策与实现轨迹。恢复入口：读本文件 §4、ADR-0023、`plan.md` M21 与 `git log`。
