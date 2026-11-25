# 任务板

- 更新：2026-11-25
- 计划：`docs/plans/plan.md` revision 13
- 状态机：`todo → doing → review → done`；受阻记 `blocked`，解除后回 `todo`
- 规则：一次只有一个任务处于 `doing`；任务契约里必须有 `verify` 与 `done_means`；`blocked` 必须在契约的「阻塞」段写明卡在哪一项决策

| id | 标题 | 状态 | 依赖 | ADR |
| --- | --- | --- | --- | --- |
| T0001 | 仓库文档迁移到真相层 | done | — | ADR-0002 |
| T0002 | 工作流规范落地 core | done | — | ADR-0001 |
| T0003 | core Agent 收敛与希腊命名 | done | T0002 | ADR-0003 |
| T0004 | core 内容瘦身（规则/技能/命令/引用） | done | — | ADR-0003 |
| T0005 | 能力组版本管理移除 | done | — | ADR-0005 |
| T0006 | MCP 归位领域组 | done | — | ADR-0006 |
| T0007 | to-html 静态资产搬出 core | done | — | ADR-0007 |
| T0008 | 常驻 super agent 占位 | done | — | ADR-0001 |
| T0009 | Unity 框架能力组逐层复核 | done | — | ADR-0004 |
| T0010 | 流程库死代码清理 | done | — | ADR-0005 |
| T0011 | 规则文件命名去掉两位序号 | done | — | ADR-0005 |
| T0012 | 工作区临时目录与清理动作 | done | — | ADR-0008 |
| T0013 | 评审卡与验收字段 | done | — | ADR-0009 |

## 阻塞索引

- 无。

## 完成定义

- `done` 需要契约里的 `verify` 命令实际跑过，输出贴在「验收记录」。
- 文档类任务额外要求：仓库内没有指向旧路径的引用（`grep` 可查）。
