# AGENTS.md

本仓库的交付物是 **`plugins/dsh`**（DSH 插件 `dsh-hnflow`）、`capability-groups/`、`tools/`
和 `src/hnflow_stack/`（Python 解析器与 CLI）。旧 HNFlow 的 `backend/`、`frontend/`、`docker/`、
`scripts/`、`contracts/` 和旧执行引擎已移除，不要再引入。

## 先读什么（顺序即优先级）

1. [`ARCHITECTURE.md`](ARCHITECTURE.md) —— 系统**现在**是什么样：分层、依赖、解析、装配、边界。
2. [`docs/plans/plan.md`](docs/plans/plan.md) —— 当前版本要做什么：里程碑、待决策、`revision`。
3. [`docs/decisions/`](docs/decisions/) —— 最近 3 份 ADR：为什么这样定。
4. [`.tasks/_board.md`](.tasks/_board.md) 与当前任务契约 —— 做到哪、下一步、怎么验收。
5. [`docs/specs/`](docs/specs/) —— 契约与规范。
6. [`plugins/dsh/README.md`](plugins/dsh/README.md) —— 插件使用手册。

读到的事实互相矛盾时，先问人，不擅自改文档去对齐代码。

## 修改约定

- 插件是单包 ESM，测试在 `plugins/dsh/test/`，入口 `node test/run.mjs`；Python 测试 `python -m pytest tests -q`（Windows 沙箱下用仓根的 `pytest-sandbox.py`，它把临时目录权限修正为可写）。
- 用户可见变更同步 `plugins/dsh/README.md`；架构变更同步 `ARCHITECTURE.md`；解析契约变更同步 `docs/specs/resolve-api.md`。
- 门禁裁决、人工交付是人的动作；工作流没有 publish/rollback，Agent 只能创建/起草/删除/改名项目本地流程。
- 模型面动作变化时同步 `plugins/dsh/skills/hnflow-controls/SKILL.md`；`test/controls-skill.test.js` 会从动作表反查技能全文。
- 不重新引入 Python 后端、Next.js 前端、Nginx、Docker Compose 或旧 `WorkflowDefinition` 编译器。
- 同一时刻只有一个任务处于 `doing`；进度写进 `.tasks/` 的任务契约，不只在会话里口头交代。
- 通用开发工作流的开关是 `capability-groups/core/rules/project-protocol.md`；删掉它即关闭整套协议，细则在 `capability-groups/core/references/project-truth.md`。
- 临时内容只写 `.hnflow/tmp/<任务 id>/`，任务收尾删掉（`hnflow-stack tmp clean --yes`）；验收需要的东西不放 tmp，文档里也不引用它的路径（ADR-0008）。
- 任务被人验收、`status` 转 `done` 时默认提交一次：信息 `T####: …`，只含本次任务范围；人当次说不要提交才跳过（ADR-0010）。
- 提交前：

```sh
cd plugins/dsh
node test/run.mjs

# Python 解析器测试（Linux/macOS 或可写临时目录）
python -m pytest tests -q

# Windows + DSH 沙箱：pytest 的 0o700 临时目录会被拒，用仓根包装脚本
.\.venv\Scripts\python.exe pytest-sandbox.py tests -q
```

## 任务契约

每个任务一份 `.tasks/T####-<kebab-title>.md`，frontmatter 固定字段：

```yaml
---
id: T0004
title: 一句话标题
status: todo        # todo | doing | blocked | review | done
plan_rev: 1         # 依赖的 plan.md revision
depends_on: [T0003]
adr: [ADR-0003]
verify: "实际执行的命令"
done_means: 可判定的完成标准
reviewed_by: ""     # 验收人；人说出「接受」后填
reviewed_at: ""     # 验收日期 YYYY-MM-DD
updated: 2026-11-25
---
```

正文五段：目标 / 步骤 / 进展日志 / 阻塞 / 验收记录。`blocked` 必须在「阻塞」段写明卡在哪一项决策，并把决策登记进 `docs/plans/plan.md` §4。进 `review` 前必须写评审卡（见 `capability-groups/core/references/project-truth.md` §4）；人验收后由 Agent 记 `done` 并填 `reviewed_by`/`reviewed_at`。

## 文档规则

- 只保留当前版本：不建 `v1/`、`archive/`、`old/` 这类历史目录，历史由 git 保存。
- 每种事实一个落点：现状 → `ARCHITECTURE.md`；计划 → `docs/plans/plan.md`；决策 → `docs/decisions/ADR-NNNN-*.md`；契约与规范 → `docs/specs/`；任务 → `.tasks/`。
- `docs/specs/` 只写现状契约：能被代码或某个可执行动作证伪的接口、格式、机制与硬约束（见 ADR-0004）。阶段、进度、完成标准一律写进 `plan.md`，不写进 spec；没有现状可写的主题不建 spec 文件。
- ADR 只增不改：推翻旧决策时新开一份，并在旧文件头部加 `Superseded by ADR-NNNN`；未拍板的方案写进 `plan.md` 的「待决策」，不写 ADR；ADR 不记实现进度。
- 能力组规范文档命名 `docs/specs/<组名>-<主题>.md`；同目录互链用相对路径，跨目录用仓库相对路径，指向的必须是现存文件。
- 组内容（规则/技能/流程/工具）住在 `capability-groups/` 与 `tools/`，`docs/` 只放计划、决策与规范，不复制组内容。

## 文档地图

| 文档 | 用途 |
| --- | --- |
| `ARCHITECTURE.md` | 当前架构与边界 |
| `docs/plans/plan.md` | 当前版本计划、待决策、变更记录 |
| `docs/decisions/` | ADR 与编号规则 |
| `docs/specs/resolve-api.md` | 解析输出契约与 CLI 参数 |
| `docs/specs/model-layers.md` | 模型层与路由配置 |
| `docs/specs/session-preview.md` | 上下文预览与注入顺序 |
| `docs/specs/game-dev-unity-framework.md` | `game-dev/unity/framework` 层级、边界与每层知识规范 |
| `.tasks/` | 任务板与任务契约 |
| `plugins/dsh/README.md` | 使用手册 |
