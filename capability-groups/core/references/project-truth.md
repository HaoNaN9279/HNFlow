# 项目真相层

「文档是唯一真相」的落点与写法。协议本身见 `../rules/project-protocol.md`。

## 1. 事实落哪

| 事实 | 落点 |
| --- | --- |
| 系统现在是什么样 | `ARCHITECTURE.md` |
| 当前版本要做什么、到哪一步 | `docs/plans/plan.md`（带 `revision`） |
| 为什么这样定 | `docs/decisions/ADR-NNNN-*.md`（只增不改） |
| 契约与规范（能被代码或命令证伪） | `docs/specs/*.md` |
| 某个任务做到哪、怎么验收 | `.tasks/T####-*.md` |
| 任务总览 | `.tasks/_board.md` |
| 用户/团队长期约定 | `AGENTS.md`（人写） |

没有现成落点的事实，先问人放哪，不新建目录。

## 2. 任务契约

```yaml
---
id: T0004
title: 一句话标题
status: todo                # todo | doing | blocked | review | done
plan_rev: 3                 # 依赖的 plan.md revision
depends_on: [T0003]         # 先完成的 id
adr: [ADR-0003]             # 依据或产出的决策
verify: "实际执行的命令"
done_means: 可判定的完成标准
reviewed_by: ""             # 验收人；人说出「接受」后填
reviewed_at: ""             # 验收日期 YYYY-MM-DD
updated: 2026-11-25
---
```

正文五段，缺段视为契约不完整：

1. **目标** — 为什么做、做完什么变了。
2. **步骤** — 改哪些文件、怎么验证（动文件前写）。
3. **进展日志** — 带日期的事实记录，不写感受。
4. **阻塞** — 卡在哪、需要谁定什么；解除后回 `todo`。
5. **验收记录** — 评审卡在顶部，`verify` 输出原文在后，末行是人验收记录。

## 3. 状态机

```
todo → doing → review → done
         ↘ blocked ↗
```

- 只有人能把任务改成 `done`；`review` 是「实现完成，等人验收」。
- 人说出接受后，由 Agent 改 `status: done`、填 `reviewed_by`/`reviewed_at`，并在「验收记录」追加一行：`- 2026-11-25 人验收：接受，依据：评审卡（plan revision 13）`。
- 同一时刻只有一个任务处于 `doing`。
- 改状态必须同时更新 `.tasks/_board.md`。

## 4. 评审卡

任务进 `review` 前，在契约「验收记录」段顶部写一张卡；ADR 与 plan 的改动在文档末尾加 `## 评审` 节。卡上限 40 行，锚点 2–4 个。

四条机械前置，任一不满足就不许把状态改成 `review`：

1. `verify` 是本任务真实跑过的命令，输出贴进卡里。
2. `git status --short` 里没有与本次交付无关的文件（构建产物、临时文件、顺手改的无关文件）；`.hnflow/tmp/` 已清空。
3. 契约的 `verify`、`done_means`、`plan_rev`、`adr` 四个字段非空。
4. 每个锚点都能打开并命中；「没有碰」清单与 `git diff --name-only` 一致。

任务卡模板：

```markdown
## 评审：T0013 标题

**结论**：一句话说清现在是什么样。
**你要决定的**：接受 ｜ 退回（指出哪一条不符）—— 建议：接受
**锚点**
1. `path/to/file.md:12` —— 这里定义了什么
2. `path/to/other.js:40` —— 这里做了什么
**复现**：`命令` → 实际结果
**证据**：测试计数、`validate` 输出
**没有碰**：相邻模块 2–3 个
**风险 / 代价**：有意为之的副作用
**若退回（选一个）**：A … ／ B … ／ C 一句话说明
```

ADR 卡是一张表：问题 / 推荐选项 / 代价 / 被否选项与一句理由 / 影响任务。plan 卡只写：本次新增或改写条目 / 受影响任务 / `revision` / 需确认的决策编号。两种卡都不给开放问题，只给可勾选选项。

反模式：

- 「建议接受」不构成验收；`done` 仍是人的决定。
- 没有 `verify` 输出的建议视为无效卡。
- 不把 diff 甩给人（「详见 git diff」不算卡）。
- 不隐藏范围：顺手动过的文件必须列进「没有碰」的补集。
- 卡里出现「你觉得哪个好」这种开放问题，视为没写完。

## 5. ADR

文件名 `ADR-NNNN-<kebab-title>.md`，编号四位、递增。

```markdown
# ADR-0007 标题

- 状态：已接受
- 日期：2026-11-25
- 决策者：<人>
- 影响范围：<路径或组>

## 背景

现状与问题，可验证的事实。

## 决策

1. 逐条写清做什么。

## 后果

- 代价与限制。
- 被否掉的替代：每条一句话说明为什么不行。
```

推翻旧决策时新开一份，并在旧文件头部加 `Superseded by ADR-NNNN`。未拍板的方案写进 `plan.md` 的「决策与待澄清」，不写 ADR。

## 6. 恢复读序

新会话或换人接手，按顺序读，读完再动手：

1. `AGENTS.md`
2. `ARCHITECTURE.md`
3. `docs/decisions/` 最近 3 份 ADR
4. `docs/plans/plan.md` 的 `revision` 与变更记录
5. `.tasks/_board.md` 与当前任务契约
6. `git status` 与 `git log -5`

六步读到的内容互相矛盾时，先问人，不擅自改文档去对齐代码。

## 7. 改架构

1. 读现状（`ARCHITECTURE.md` + 相关 `docs/specs/`）。
2. 说影响面：哪些组、任务、契约会变。
3. 给迁移与回退路径。
4. 新开 ADR（必要时 supersede 旧的）。
5. `plan.md` 升 `revision`，写清受影响任务。
6. 列出要改的契约，等人确认后再动。
