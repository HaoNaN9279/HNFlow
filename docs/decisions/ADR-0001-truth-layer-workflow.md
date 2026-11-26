# ADR-0001 采用真相层与任务契约工作流

- 状态：已采纳
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：仓库文档结构、Agent 工作方式、core 能力组内容
- 部分取代：任务总览文件（`_board.md`）、契约字段与读序由 ADR-0011 取代；提问轮次由 ADR-0012 取代；其余条款仍有效。

## 背景

在此之前，开发内容分散在三处：会话里（每轮重新讨论）、README 与 `docs/` 的零散段落、以及被删除的 multi-agent-collaboration 组。跨会话恢复只能靠人复述「上次说到哪」；同一个结论在不同轮次被重新论证；实现进度与讨论结论混在一起。

同时有两条硬约束：

- DSH 的 Agent 只是**会话人设**：`mode: subagent` 的 agent 无法被人选中，因此「独立的审查者人设」在这套宿主上无法落地；子任务只能靠 spawn 新上下文的 subagent 承担。
- 工作流（flow）是能力组内容，能编排 agent 节点与门禁，但**不能承载交互式的设计对话**，也不能替人裁决。

## 决策

采用「真相层 + 任务契约」的工作流：

1. **每种事实只有一个落点**：`AGENTS.md`（约定）、`ARCHITECTURE.md`（现状）、`docs/plans/plan.md`（要做什么）、`docs/decisions/`（决策历史）、`docs/specs/`（契约）、`.tasks/`（任务状态）、`git`（历史）。
2. **跨会话读序固定**：`AGENTS.md` → `ARCHITECTURE.md` → 最近 3 份 ADR → `docs/plans/plan.md` 的 revision → `.tasks/_board.md` 与当前任务 → `git status`/`git log -5`。
3. **单写者**：设计与规划阶段只写 `docs/`；开发阶段只写代码与 `.tasks/`。同一时刻只有一条线在写。
4. **任务契约**：每个任务一份 `.tasks/T####-*.md`，frontmatter 固定 `id/title/status/plan_rev/depends_on/adr/verify/done_means/updated`，正文五段（目标/步骤/进展日志/阻塞/验收记录）。状态机 `todo → doing → review → done`，受阻记 `blocked`。
5. **ADR 只增不改**：新决策推翻旧决策时新开一份，旧文件加 `Superseded by ADR-NNNN`。
6. **文件即开关**：规则、技能、agent 以文件存在与否生效，删除即关闭；开关状态不写进配置。

## 后果

- 代价：一个任务一份契约、一个决策一份 ADR，短期文件数增加；收益是任何会话、任何人（含新 Agent）能在 5 分钟内回答「在做什么、下一步、依据哪份文档」。
- 交互式设计会议用 `ask_user_question`（每轮 ≤3 问）推进，结束时必须落盘，不留在会话里。
- 被否掉的替代：
  - 方案.md 的六阶段 + Lead/Planner/Explorer/Writer/Reviewer 五角色：DSH 不支持身份级写入约束，且五角色在这个插件里无法被选中，会退化成自评。
  - 只用 `AGENTS.md` 一个文件：架构、计划、决策与任务状态会互相挤占，且每轮都要读全量。
  - 靠 `git log` 做交接：能回答「改了什么」，回答不了「为什么这样定、下一步做什么」。
  - 用 flow 编排设计对话：无法交互、无法承载开放式讨论。
- core 侧的 agent、规则与技能落地由任务 T0002 承担；本 ADR 只定工作流本身。
