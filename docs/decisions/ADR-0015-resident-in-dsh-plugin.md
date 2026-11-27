# ADR-0015 常驻 Agent 并入 dsh 插件，可选装配，反向零依赖

- 状态：已采纳
- 日期：2026-11-26
- 决策者：HaoNaN
- 影响范围：`plugins/dsh`、`cordis.patch.yml`、`preset-resident`、`plan.md` M6

## 背景

M6 原边界写“两者不共享进程或数据库”，但独立 bundle 会带来双份安装、版本漂移与两套发布。用户要求常驻 Agent 仍属于 `plugins/dsh`，同时现有 HNFlow 功能不依赖它。

## 决策

- 常驻 Agent 是 `plugins/dsh` 内的可选模块：根行 `resident-core` 提供 `ctx.resident` 与 `/api/resident/*`；`preset-resident` 只装人设、规则、resident 工具与少量基础工具。
- `hnflow-core`、`hnflow-pass`、`hnflow-ui`、`preset-hnflow` 不 import resident；禁用 resident 行后 HNFlow 全功能可用。
- 同宿主进程，存储独立（`$DSH_HOME/resident/`），不共享 `$DSH_HOME/hnflow/state`。
- 取代 `plan.md` M6 原边界里“不共享进程或数据库”的表述；保留“不共享存储与代码依赖”。
- resident 只读 `ctx.capability` 与 `ctx.hnflow` 的服务面（能力清单、run 状态），不反向提供任何东西。

## 代价与被否

- 代价：同进程故障可能互相影响；用独立行、try/catch 与禁用开关兜底，存储不共享。
- 被否：独立 bundle（安装与版本双份）；独立进程（IPC、生命周期与调试成本）。
