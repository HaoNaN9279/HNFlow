# ADR 目录

`docs/decisions/` 存架构决策记录（ADR）。规则：

- 一份决策一个文件，命名 `ADR-NNNN-<kebab-title>.md`，编号四位、全局唯一、递增。
- **只增不改**。决策被推翻时，新写一份新 ADR，并在旧文件头部加一行 `Superseded by ADR-NNNN`；不改旧的正文。
- 每份 ADR 必须写清：状态、日期、决策者、背景、决策、后果（含被否掉的替代方案与理由）。
- 只记录**人已经拍板**的决策。还在讨论的方案写进 `docs/plans/plan.md` 的「待决策」，不写 ADR。
- 实现进度不写进 ADR，写进 `.tasks/`。

ADR 索引与台账见 [`log.md`](log.md)；本文件只记目录规则，不再存第二份索引。
