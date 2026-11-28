# AGENTS.md

本仓库的交付物是 **`plugins/dsh`**（DSH 插件 `dsh-hnflow`）、`capability-groups/`、`tools/`
和 `src/hnflow_stack/`（Python 解析器与 CLI）。旧 HNFlow 的 `backend/`、`frontend/`、`docker/`、
`scripts/`、`contracts/` 和旧执行引擎已移除，不要再引入。

## 先读什么（顺序即优先级）

1. [`ARCHITECTURE.md`](ARCHITECTURE.md) 前 60 行 —— 速览，够开工；改到哪节再读哪节。
2. [`docs/plans/plan.md`](docs/plans/plan.md) 前 40 行 —— 目标、当前里程碑、进行中的设计入口、待决策。
3. 有进行中的设计就读 [`docs/designs/`](docs/designs/) 对应草案的「未决问题」与「下一步」。
4. [`docs/decisions/log.md`](docs/decisions/log.md) —— ADR 索引与决策台账。
5. `grep -l '^status: doing' .tasks/*.md` 打开当前契约；已完成任务见
   [`docs/plans/history.md`](docs/plans/history.md)。

读到的事实互相矛盾时，先问人，不擅自改文档去对齐代码。新会话只靠这些文件恢复，不靠会话记忆。

## 开发协议

```yaml
code_review: skip
auto_done_refactor: false
```

`skip` 表示默认不看 code diff；功能验收仍由人做。字段、任务覆盖与批量验收见
[`docs/designs/review-policy.md`](docs/designs/review-policy.md)。

## 开发原则

- 默认按最终使用场景控制 token 成本与缓存命中：任何功能、提示词、文档、工作流或插件，优先减少常驻 token 与重复上下文，保持提示词、工具 schema、规则文件的顺序稳定，使用确定性序列化；时间戳、随机值、会话易变内容只放在可缓存前缀之后；新增常驻内容先估算成本与收益。
- 默认用代码完成可确定的功能：解析、校验、转换、调度、重试、格式化、状态流转、文件操作优先写成代码；AI 只做内容生成与需要判断的决策，不把代码能可靠完成的工作写进提示词或工作流节点。

## 变更边界与提交门

- M/L 契约必须写 `kind` 与 `scope`；`scope` 是本任务允许改的路径/glob，临时例外写 `also`。超出就开新任务，不改旧契约。
- 提交前跑 `hnflow-stack guard --staged`；提交/amend 用 `hnflow-stack commit`（先 guard 再 `--no-verify`，不触发沙箱 sh hook）。新项目先跑一次 `hnflow-stack hooks install`，之后裸 `git commit` 自动检查。
- 没有活动任务、路径越界、`done` 契约被改、`plan.md` revision 未递增、`history.md` 非追加、提交信息对不上任务，都会被拒绝。不要手写 `--no-verify`；`hnflow-stack commit` 内部用它跳过已由 guard 替代的 sh hook。
- `hnflow-stack archive T####` 写 history、删契约、升 plan；`hnflow-stack task new` 生成契约骨架；`hnflow-stack doctor` 查 hook 与全树。
- 设计文档定稿可用 `docs: <topic>` 直接提交，不需要活动任务：只允许 `docs/designs/**`、`docs/decisions/**`、`docs/specs/**`、`docs/plans/plan.md`、`ARCHITECTURE.md`，至少一份设计文件；暂存 `plan.md` 时 revision 必须递增；代码、`tests/`、`.tasks/`、`AGENTS.md`、`history.md` 一律不能夹带。用 `hnflow-stack commit -m "docs: <topic> 设计定稿"`，不要给 Metis 通用 git 权限。

## 项目登记表

`projects.local.json`（仓库根，已 gitignore）记录激活过 HNFlow 的项目，格式与写入规则见
[`docs/specs/projects-registry.md`](docs/specs/projects-registry.md)。它是机器本地索引，不是
激活状态的真相。

- **什么时候查**：改 `capability-groups/`、`ARCHITECTURE.md` 或会影响项目 `.hnflow` 的配置与
  契约前，先跑 `hnflow-stack projects --json`；普通编码、文档和单项目任务不必读。
- **怎么用**：按 `last_seen` 从新到旧逐个检查；`exists=false` 只标为失联，不据此删条目；对仍
  存在的项目读其 `.hnflow/stack.json` 和本地覆盖，再决定改什么。
- **不要**：手改登记表、把登记表当激活状态、把 `last_seen` 当项目仍在使用的证明、因写入失败
  阻断激活。
- 写入由 DSH 会话激活与 `hnflow-stack init` / `activate` 自动完成；只读命令是
  `hnflow-stack projects`。

## 修改约定

- 插件是单包 ESM，测试在 `plugins/dsh/test/`，入口 `node test/run.mjs`；Python 测试 `python -m pytest tests -q`（Windows 沙箱下用仓根的 `pytest-sandbox.py`，它把临时目录权限修正为可写）。
- 用户可见变更同步 `plugins/dsh/README.md`；架构变更同步 `ARCHITECTURE.md`；解析契约变更同步 `docs/specs/resolve-api.md`。
- 门禁裁决、人工交付是人的动作；工作流没有 publish/rollback，Agent 只能创建/起草/删除/改名项目本地流程。
- 模型面动作变化时同步 `plugins/dsh/skills/hnflow-controls/SKILL.md`；`test/controls-skill.test.js` 会从动作表反查技能全文。
- 不重新引入 Python 后端、Next.js 前端、Nginx、Docker Compose 或旧 `WorkflowDefinition` 编译器。
- 同一时刻只有一个任务处于 `doing`；进度写进 `.tasks/` 的契约，不只在会话里口头交代。
- 开发协议由 `capability-groups/core/rules/project-protocol.md` 提供：删掉它即关闭整套协议，细则在 `capability-groups/core/references/project-truth.md`。
- 提交与 amend 走 `hnflow-stack commit`（amend 用 `--amend`，复用 HEAD 信息）；它先跑 guard，再执行 `git commit --no-verify`。不要裸 `git commit`，也不要手写 `--no-verify`。
- 提交前：

```sh
hnflow-stack guard --staged

cd plugins/dsh
node test/run.mjs

# Python 解析器测试（Linux/macOS 或可写临时目录）
python -m pytest tests -q

# Windows + DSH 沙箱：pytest 的 0o700 临时目录会被拒，用仓根包装脚本
.\.venv\Scripts\python.exe pytest-sandbox.py tests -q
```

## 任务

三档由 Agent 判断（ADR-0011）：**S 档**不建契约，做完直接提交（信息前缀 `small:`），但改用户可见面（UI/CLI/公开 API/用户文档/配置迁移）升 M，提交前用 `git diff --name-only` 自查；**M 档**一份 ≤30 行契约；**L 档**（改架构或公共契约）加 `adr`、`depends_on` 与可选 `## 阻塞`，≤50 行。

```yaml
---
id: T0014
title: 一句话标题
status: doing        # todo | doing | blocked | review | done
kind: feature        # feature | fix | docs | refactor | bookkeeping | archive
scope:               # 本任务允许改的路径/glob
  - src/hnflow_stack/**
  - tests/**
updated: 2026-11-26
verify: "实际执行的命令"
done_means: 可判定的完成标准
---
```

正文三段：做什么 / 做完是什么样 / 验收。M/L 契约可加 `also`（临时例外）、`adr`、`depends_on`、`code_review`（仅当与项目默认不同）、`user_surface`、`change_kind`、`auto_done`，含义见 [`docs/designs/review-policy.md`](docs/designs/review-policy.md) §4；未写 `user_surface` 按 `true` 处理。`kind` 与 `scope` 是活动任务的必填项，由 `guard` 检查。

`review` 前写 ≤8 行评审卡（结论、看这三处、复现、没碰、建议）；`review` 可以有多条，按里程碑批量人验。实现完成即提交 `T####: 实现（待验收）`，验收只归档；`done` 由人定，唯一例外是满足 [`docs/designs/review-policy.md`](docs/designs/review-policy.md) §4.5 的纯重构 `auto_done: refactor`。

## 文档规则

- 只保留当前版本：不建 `v1/`、`archive/`、`old/` 这类历史目录，历史由 git 保存。
- 每种事实一个落点：现状 → `ARCHITECTURE.md`；计划 → `docs/plans/plan.md`（只写目标、里程碑、顺序、完成定义与待决策，不写设计细节）；未定稿设计 → `docs/designs/<topic>.md`；决策 → `docs/decisions/log.md`（需长期遵守的才写 `ADR-NNNN-*.md`）；契约与规范 → `docs/specs/`；进行中任务 → `.tasks/`；已完成任务 → `docs/plans/history.md`。
- `docs/specs/` 只写现状契约：能被代码或某个可执行动作证伪的接口、格式、机制与硬约束（ADR-0004）。阶段、进度与完成标准写进 `plan.md`；没有现状可写的主题不建 spec 文件。
- `docs/designs/` 只放未定稿设计：`status` 用 `draft`/`proposed`/`decided`/`implemented`/`superseded`；活动草案必须被 `plan.md` 链接；`decided` 后任务契约是实现依据，`implemented` 后由 spec/`ARCHITECTURE.md` 接管（ADR-0016）。
- ADR 只增不改：推翻旧决策时新开一份，旧文件头部加 `Superseded by ADR-NNNN`；未拍板的方案写进 `docs/designs/` 草案，不写 ADR。
- 能力组规范文档命名 `docs/specs/<组名>-<主题>.md`；同目录互链用相对路径，跨目录用仓库相对路径，指向的必须是现存文件。
- 组内容（规则/技能/流程/工具）住在 `capability-groups/` 与 `tools/`，`docs/` 只放计划、决策与规范，不复制组内容。
- 本项目的落点：解析契约 `docs/specs/resolve-api.md`、模型层 `docs/specs/model-layers.md`、上下文预览 `docs/specs/session-preview.md`、Unity 框架 `docs/specs/game-dev-unity-framework.md`、项目登记表 `docs/specs/projects-registry.md`、提交门 `docs/specs/commit-guard.md`。

## 文档地图

| 文档 | 用途 |
| --- | --- |
| `ARCHITECTURE.md` | 当前架构与边界（前 60 行是速览） |
| `docs/plans/plan.md` | 当前版本计划与待决策；不写设计细节 |
| `docs/designs/` | 未定稿设计草案与未决问题 |
| `docs/plans/history.md` | 已完成任务一行一条 |
| `docs/decisions/log.md` | ADR 索引与决策台账 |
| `docs/specs/` | 解析契约、模型层、上下文预览、Unity 框架规范、项目登记表 |
| `.tasks/` | 进行中的任务契约 |
| `plugins/dsh/README.md` | 使用手册 |
