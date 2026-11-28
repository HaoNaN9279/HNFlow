---
topic: context-budget
title: M26 上下文预算与启动瘦身
status: implemented
updated: 2026-11-28
related: [ADR-0023, ADR-0025, ADR-0027]
---

# M26 上下文预算与启动瘦身

## 1. 目标与非目标

目标：

- 降低每会话固定前缀：`AGENTS.md` 只留项目事实，通用协议只留 `project-protocol.md`。
- 用代码生成紧凑启动简报，替代“每次新会话读三份文档”的固定动作。
- 缩短每个开发会话都会加载的 `task-loop` 正文，把低频细节移到 references。
- 让规则、技能、schema 的顺序稳定，减少无谓的缓存失效。

非目标：

- 不新增真相文件；`brief` 只读真相层，不写状态。
- 不减少独立复核、人工验收、`diff` 审核或任务状态。
- 不把动态任务状态塞进 system prompt；简报是工具输出，不是常驻规则。
- 不改工作流节点、任务分档或提交门语义。

## 2. 约束与已定决策

- `AGENTS.md` 设计时 126 行，与 `project-protocol.md`（24 行、13 条）在任务分档、提交门、文档落点、读序上重复；两份都会被会话加载；实现后 AGENTS 58 行。
- 常驻规则基线设计时 6976B（`global.md` 2280 + `project-protocol.md` 4696），实现后 7239B（protocol 加 brief 段后 4959）；技能索引 660 字/10 技能（`plan.md` §3，revision 62）。
- `task-loop` 设计时 55 行，每个开发任务加载；L 档、`auto_done`、`diff` 细节只影响少数任务；实现后主文件 45 行。
- D0023：能由代码确定的功能不交给 AI；`brief` 属于确定性状态汇总，应写成 CLI。
- ADR-0023 已定三 Agent 与人切换；本设计不改人设，只改启动读序与上下文预算。

## 3. 方案与取舍

- **A. 只手工删文档**：不新增代码，但状态摘录靠人维护，容易与 plan/契约漂移。否决。
- **B. `brief` + 协议去重 + `task-loop` 精简**：一次投入 CLI，之后每个新会话少读固定文档；状态由代码从真相层生成。采用。
- **C. 把任务状态注入 system prompt**：省一次读取，但每次状态变化都让缓存前缀失效，且状态与真相层可能不一致。否决。
- **D. 删除 `task-loop` 的 L/auto_done 细节**：主文件更短，但少数任务失去可执行标准。否决；改为移到 references。
- **E. 只保留 `AGENTS.md`，删 `project-protocol.md`**：少一份文件，但项目协议会随仓库各异，无法作为能力组共享。否决。

## 4. 当前设计

### 4.1 协议分层

- `AGENTS.md` 只保留项目特有内容：交付物与禁止项、`code_review`/`auto_done_refactor`、项目登记表、修改/测试命令、文档地图。
- 删除 `AGENTS.md` 的「先读什么」「变更边界与提交门」「任务」三节；读序、任务分档、提交门统一由 `project-protocol.md` 与 `task-loop` 提供，`AGENTS.md` 只留指针。
- 同步 `capability-groups/core/references/project-truth.md` §6、`ARCHITECTURE.md` 的恢复读序与 `capability-groups/core/agents/hephaestus.md` 工作方式第 1 条：一律先跑 `hnflow-stack brief`，不再从 AGENTS/ARCHITECTURE/plan 顺序读。
- `project-protocol.md` 第 1 条改为：开工先跑 `hnflow-stack brief`；只读当前任务、当前设计 §5/§6 与将要改的文件；`ARCHITECTURE.md` 只在改架构时读，`plan.md` 只读「现在」节（前 16 行）。
- `global.md` 不改；token/缓存原则已在 `AGENTS.md`「开发原则」，不重复。

### 4.2 `hnflow-stack brief`

- 新增子命令：`hnflow-stack brief [--json]`。
- 输出固定顺序、≤20 行：
  1. 仓库、分支、HEAD；
  2. `plan.md` revision 与「现在」节；
  3. 当前 `doing` 契约（id/title/kind/scope 数）；
  4. 活动设计（topic/status/对应 M）；
  5. 下一步与待决策；
  6. 基线（常驻规则字节、技能索引字数）；
  7. `review` 队列（id/title）；
  8. `history.md` 最近 3 条。
- 只读 `plan.md`、`.tasks/*.md`、`docs/designs/*.md`、`docs/plans/history.md`、git；不写文件、不调用网络。- `--json` 输出同字段的紧凑对象，供 Agent 或脚本消费；默认文本给人和 Agent 读。
- 落点：新 `src/hnflow_stack/brief.py`；`src/hnflow_stack/cli.py` 注册 `brief`；`tests/test_brief.py` 覆盖无任务、单 doing、多 design、`--json`、仓库外调用失败。
- `AGENTS.md` 的读序改为：先跑 `brief`；再读 brief 指向的当前契约/设计，不默认读 `ARCHITECTURE.md` 与 plan 历史。

### 4.3 `task-loop` 精简

- 保留 §1–§6 的默认路径；把 L 档细节、`auto_done` 六条件、`diff`/下游依赖的展开说明移到 `capability-groups/core/references/task-loop-advanced.md`。
- `.tasks` 的 YAML 模板与三段正文从 `AGENTS.md`「任务」迁到 `task-loop-advanced.md`；主文件 §1 留一行指针，避免删节丢模板。
- 主文件在 §4/§5/§7 各留一行指针，不重复条件全文。
- `hephaestus.md:14` 的恢复读序改为先跑 `hnflow-stack brief`；复核清单指向 `task-loop` §5，细节在 advanced references。
- 目标：主文件从 55 行降到约 45 行；低频细节仍可按需读取。

### 4.4 `plan.md` 读序

- `plan.md` 的「现在」节保持 ≤16 行；`AGENTS.md`/`project-protocol.md` 只要求读这一节。
- 里程碑清单、changelog、待决策只在规划、归档或排期时读。

### 4.5 缓存

- 规则、技能、`AGENTS.md` 的顺序保持稳定；新增内容只追加到对应节尾。
- 规则变更集中到里程碑，不按任务逐条改 `global.md`/`AGENTS.md`。
- 不在 `global.md`/`project-protocol.md` 放时间戳、随机值、当前任务状态；`brief` 的输出留在会话消息里，不注入 system prompt。
- 变更后重测 `plan.md` §3 基线；报告字节/字数变化，不把“缓存命中”当成上下文变短。

### 4.6 落点与任务

一个 L 任务（M26a）：

- `scope: AGENTS.md`、`ARCHITECTURE.md`、`capability-groups/core/rules/project-protocol.md`、`capability-groups/core/references/project-truth.md`、`capability-groups/core/agents/hephaestus.md`、`capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/references/task-loop-advanced.md`、`src/hnflow_stack/brief.py`、`src/hnflow_stack/cli.py`、`tests/test_brief.py`、`tests/test_core_content.py`、`README.md`、`docs/designs/context-budget.md`、`docs/plans/plan.md`。
- 完成定义：`brief` 可跑且只读；`AGENTS.md` 去重；`task-loop` 主文件 ≤45 行；读序改为 brief；基线重测。
- 验证：`hnflow-stack brief`、`hnflow-stack brief --json`、`python -m pytest tests/test_brief.py tests/test_core_content.py -q`、`node test/run.mjs`（若插件文档改动）、`hnflow-stack validate`。

## 5. 未决问题

无。`brief` 的具体文本格式是推荐默认；实现时若字段不足，按需追加，但不增加动态状态到 system prompt。

## 6. 下一步与恢复入口

M26a 已实现：`hnflow-stack brief`、AGENTS 去重、`task-loop` 主文件 45 行与 advanced references 已落地。
下一步做 M26b（`review-batching.md`），把 §5 改成按批复核。恢复时读本文件 §4、
`project-protocol.md` 第 1 条与 `task-loop` 主文件。
