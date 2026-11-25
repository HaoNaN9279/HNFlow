# ADR 目录

`docs/decisions/` 存架构决策记录（ADR）。规则：

- 一份决策一个文件，命名 `ADR-NNNN-<kebab-title>.md`，编号四位、全局唯一、递增。
- **只增不改**。决策被推翻时，新写一份新 ADR，并在旧文件头部加一行 `Superseded by ADR-NNNN`；不改旧的正文。
- 每份 ADR 必须写清：状态、日期、决策者、背景、决策、后果（含被否掉的替代方案与理由）。
- 只记录**人已经拍板**的决策。还在讨论的方案写进 `docs/plans/plan.md` 的「待决策」，不写 ADR。
- 实现进度不写进 ADR，写进 `.tasks/`。

| 编号 | 标题 | 状态 |
| --- | --- | --- |
| ADR-0001 | 采用真相层与任务契约工作流 | 已采纳 |
| ADR-0002 | 文档布局改为 ARCHITECTURE.md + docs/{decisions,plans,specs} | 已采纳 |
| ADR-0003 | core Agent 收敛与希腊命名 | 已采纳（实现待 T0003） |
