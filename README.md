# HNFlow

HNFlow 是运行在 DeepSeek Harness 上的统一插件与能力组仓库。工作流是能力组的一种内容，
和能力组的规则、技能、Agent、命令、工具一起被解析、注入和运行。

仓库只有一个 DSH 插件 `dsh-hnflow`；能力组内容住在 `capability-groups/`，解析器与 CLI 在
`src/hnflow_stack/`。

## 入口

| 内容 | 位置 |
| --- | --- |
| DSH 插件安装、页面、命令、工具、数据布局 | [`plugins/dsh/README.md`](plugins/dsh/README.md) |
| 当前架构与边界 | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| 开发计划与待决策 | [`docs/plans/plan.md`](docs/plans/plan.md) |
| 决策记录（ADR） | [`docs/decisions/`](docs/decisions/) |
| 任务板与任务契约 | [`.tasks/`](.tasks/) |
| 解析 API | [`docs/specs/resolve-api.md`](docs/specs/resolve-api.md) |
| 模型层 | [`docs/specs/model-layers.md`](docs/specs/model-layers.md) |
| 上下文预览 | [`docs/specs/session-preview.md`](docs/specs/session-preview.md) |
| Unity 框架能力组规范 | [`docs/specs/game-dev-unity-framework.md`](docs/specs/game-dev-unity-framework.md) |

## 快速开始

```sh
dsh plugin --profile desktop add "<仓库路径>/plugins/dsh"
```

安装后在会话模式中选择 **HNFlow**。

```sh
cd plugins/dsh
node test/run.mjs
```

## 开发工作流

core 自带一套通用开发闭环（设计 → 文档 → 任务 → 复核），默认会话人设是 `Athena`；
设计讨论用 `Metis`，按契约开发用 `Hephaestus`。制作能力组与流程前加载 `capability-authoring`：不改运行时行为的小修由 Athena 做，其余交 Metis 设计、Hephaestus 实现。
开关是 `capability-groups/core/rules/project-protocol.md`——删掉它就回到普通对话。

开工先跑 `hnflow-stack brief`：它只读 `plan.md`、`.tasks/`、`docs/designs/`、
`docs/plans/history.md` 与 git，输出 ≤20 行启动简报；列出 `blocked`（含 `design` 主题与提交）和活动设计的短提交；`--json` 给脚本消费。
用真人项目接入时，先跑 `hnflow-stack brief`，再按它指向的当前契约/设计建立真相层。

## 目录

```text
capability-groups/     Core 与领域能力组（规则/技能/Agent/命令/工作流）
tools/                 MCP 与工具包
src/hnflow_stack/      Python 解析器与 CLI（hnflow-stack）
plugins/dsh/           唯一的 DSH 插件 dsh-hnflow
docs/plans/            当前版本计划
docs/decisions/        ADR
docs/specs/            契约与规范
.tasks/                任务板与任务契约
tests/                 Python 测试
```

项目激活能力组只写 `.hnflow/stack.json`；工作流放在能力组的 `flows/` 下，由 `hnflow-stack`
解析、校验与同步。
