# HNFlow 开发计划

- revision：18
- 更新：2026-11-26
- 决策：`docs/decisions/log.md`（ADR 索引 + 台账）

## 现在（读到这里就够）

- 工作流 v2、Agent 控制点与 code-intel 收敛已落地（ADR-0011、ADR-0012、ADR-0013）。
- 进行中：M13 项目登记表（T0017）。
- 下一步候选：M6 常驻 super agent 设计（未启动）；M7 Unity 后续层复核。
- 待拍板：无。
- 基线：常驻规则 3630B、技能索引 493 字（§3）。

## 1. 目标

1. 设计 → 落盘 → 开发 → 复核在一个模式内闭环，跨会话可恢复。
2. core 只留任何项目都要用的内容：一个通用执行、一个设计顾问、一个开发执行、一个制作 Agent。
3. 删掉跑不起来、无人使用、重复的内容；按项目需要的内容移进领域组。

## 2. 里程碑

已完成（细节见 `docs/plans/history.md` 与 git）：

- M1 工作流落地（T0001、T0002）
- M2 core 收编多 Agent（T0003）
- M3 core 瘦身（T0004，技能 18→7）
- M4 版本管理移除（T0005、T0010）
- M5 MCP 与重型资产归位（T0006、T0007）
- M7 Unity 框架（T0009，七层复核完成）
- M8 工作区临时目录（T0012）
- M9 评审卡（T0013）
- M10 工作流 v2（T0014，ADR-0011）
- M11 人设边界与澄清流程（T0015，ADR-0012）
- M12 核心技能与 MCP 收敛（T0016，ADR-0013）

进行中：

- M13 项目登记表（T0017）：仓库根 `projects.local.json`（gitignored）记录激活过的项目；DSH 与
  `hnflow-stack init` / `activate` 自动 upsert；新增 `hnflow-stack projects` 反查（ADR-0014）。

未启动：

- M6 常驻 super agent：只定边界——HNFlow 不依赖它；它不替人裁决门禁、不写项目文档、不改任务状态；两者不共享进程或数据库。设计定稿前不建 spec。
- M7 后续：P1/P2 层内容补全与逐层复核按需排。

## 3. 测量基线

改动前后用同一方法量：

- 常驻规则：`capability-groups/core/rules/` 中 `on_demand` 为假的文件字节和（`global.md` 1524 + `project-protocol.md` 2106 = 3630B）。
- 技能索引：8 个 `SKILL.md` 的 `description` 字符和（493 字）。
- 启动读序：`AGENTS.md` + `ARCHITECTURE.md` 前 60 行 + `plan.md` 前 40 行 + 当前契约，折 token（估算 `CJK/1.5 + ASCII/4`）。
- 每轮固定开销：`▤` 预览的「规则」「技能」「MCP」三段字节数。

## 4. 待决策

无。新决策先进 `log.md` 台账；升级为 ADR 的条件见 `capability-groups/core/references/project-truth.md` §5。

## 5. 变更记录

`revision` 只在里程碑变化与待决策增删时变；日常改动看 git。

| revision | 日期 | 变更 |
| --- | --- | --- |
| 15 | 2026-11-26 | 工作流 v2（ADR-0011）：三档任务、决策台账、删任务板、读序缩短；已完成里程碑压成一行，变更记录交 git |
| 16 | 2026-11-26 | 人设与制作边界（ADR-0012）：Athena 只提醒不切换、Metis/Daedalus 不设提问上限、Daedalus 方案确认后制作、落盘判据细化；T0014 并入 history |
| 17 | 2026-11-26 | code-intel 收敛（ADR-0013）：删 codegraph 与 code-intel，grep.app 与技能进 core；删 git-master/agents；T0015 并入 history |
| 18 | 2026-11-26 | 项目登记表（ADR-0014）：仓库根 gitignored `projects.local.json`，激活时 upsert；新增 `hnflow-stack projects`；AGENTS 加查询规则 |
