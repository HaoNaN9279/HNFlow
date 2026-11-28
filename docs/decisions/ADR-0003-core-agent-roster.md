# ADR-0003 core Agent 收敛与希腊命名

> Superseded by [ADR-0023](ADR-0023-agent-workflow.md)（2026-11-28）。

- 状态：已采纳（实现待任务 T0003）
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：`capability-groups/core/` 的 `agents/`、`commands/`、`rules/`、`skills/`；`ARCHITECTURE.md` 旧文与 `plugins/dsh/README.md` 的 Agent 说明

## 背景

core 原有 5 个 Agent：`argus`（subagent，只读审查）、`athena`（all，通用执行）、`daedalus`（primary，流程架构师）、`hephaestus`（all，能力组开发）、`hermes`（primary/fast）。

问题：

- `hermes` 的正文自称「Vibe Stack 常驻智能体」，并指向被删除的 multi-agent-collaboration 组里的 `Sisyphus`，是悬空引用。
- `argus` 是 `mode: subagent`，而 DSH 的 Agent 只是会话人设，**没有人能选中 subagent 人设**，所以「独立审查」实际退化为自评。
- `daedalus`（流程架构师）与 `hephaestus`（能力组开发）职责重叠：都要求「先定边界、再写定义」，都产出能力组与流程。
- 用户要求：删掉 `hermes`；能力组管理与开发、流程管理与开发收敛到一个 Agent；core 内容量要小；Agent 命名保持希腊神话风格。

## 决策

core 收敛为 4 个 Agent，全部沿用希腊神话名：

| Agent | mode | 职责 | 备注 |
| --- | --- | --- | --- |
| `athena` | `all` | 通用执行；默认 persona | 不变 |
| `metis` | `primary` | 设计顾问：与用户探讨架构、指出方案中的错误与不足、把结论落成设计文档与规划 | 新增 |
| `hephaestus` | `primary` | 项目开发执行：严格按文档开发、维护任务状态、独立复核 | 吸收原 `argus` 的审查动作（以 spawn 新上下文 subagent 实现，不靠人设） |
| `daedalus` | `all` | 能力组与流程的制作：需求采集 → 边界判定 → 写定义 → 校验 → 交付 | **唯一**制作 Agent，吸收原 `hephaestus` 的制作职责 |

同时删除：

- `hermes`（悬空引用，通用小任务由 `athena` 承担）；
- `argus`（subagent 人设不可选，审查改为子任务 + 清单）；
- 整个 `capability-groups/domain/multi-agent-collaboration/` 组（8 个 agent 依赖 DSH 不存在的 `task(subagent_type=...)`、`task_create`、`lsp_diagnostics`、`call_omo_agent`、`boulder.json`）。

模型层不在此决定：实施 T0003 时按 `docs/specs/model-layers.md` 选层，草案先给人确认。

## 后果

- 删 Agent **不省 token**：`plugins/dsh/capability/index.js:955-978` 只把被选中 persona 的正文注入系统提示词，未选中者为零成本。省的是选择器里的条目与理解成本；真正的 token 成本在规则正文、技能索引、命令描述与 MCP 工具 schema。
- 「审查」从人设变成动作：`hephaestus` 完成任务前 spawn 一个新上下文的 subagent，按清单复核并回报结论；审查者不再需要一个独立 agent 文件。
- 依赖：删组前必须确认没有测试断言旧组名（`plugins/dsh/test/` 无此断言），且 `plugins/dsh/README.md` 不枚举 Agent 名（已确认）。
- 被否掉的替代：
  - 保留 5 个 Agent、只删 `hermes`：`argus` 仍不可选、`daedalus`/`hephaestus` 仍重叠。
  - 只留 3 个（`athena`/`metis`/`hephaestus`）：设计与制作混在一个人设里，两种工作的写权边界相反。
  - 用 `prometheus` 承接开发执行：该名字在原组里是「规划师」，语义冲突。
