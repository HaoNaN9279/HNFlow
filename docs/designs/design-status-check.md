---
topic: design-status-check
title: 设计前现状调查
status: decided
updated: 2026-11-28
related: [ADR-0016, ADR-0023]
---

# 设计前现状调查

## 1. 目标与非目标

目标：

- 用户在设计前询问“项目现在怎么做的 / 有哪些模块 / 这个功能在哪 / 现状如何”时，Metis 先读项目代码与真相层，再回答。
- 回答区分代码事实、文档描述与推断；给出文件路径、行号、函数/类型或调用链，不用会话记忆代替代码。
- 只读调查，不改文件；范围按问题收敛，不趁机重构或扩展设计。
- 现状改变设计前提时，把结论与证据写进设计草案“约束与已定决策”，不另开文档。

非目标：

- 不要求每次设计前都做全量代码审查；只有用户问现状，或设计前提依赖未确认现状时才查。
- 不替代 `docs/specs/`、`ARCHITECTURE.md` 或测试；它们仍是文档层，代码是最终事实。
- 不新增调查工具、脚本、命令或索引；用现有 `glob`/`grep`/`read` 与只读 shell。
- 不改 Athena 的日常问答行为；本轮只约束设计阶段的 Metis。
- 不把现状回答写成设计文档；用户没让设计就不落盘。

## 2. 约束与已定决策

- 设计流程在 `capability-groups/core/skills/design-review/SKILL.md`，现有 §1 先对齐目标、§2 七项清单、§3 提问、§4 落盘顺序；现状调查放在 §1 之后，作为按需步骤，不改变原有编号与顺序。
- Metis 的常驻职责在 `capability-groups/core/agents/metis.md:11-21`；新增一条现状调查职责，保证 skill 未被加载时也有行为约束。
- `capability-groups/core/references/project-truth.md:89` 的“改架构”首步目前只写 `ARCHITECTURE.md` + 相关 spec，缺代码；改为“代码 + `ARCHITECTURE.md` + 相关 spec”。
- 项目 `code_review: skip`；本任务 `user_surface: true`、`change_kind: feature`，由人验收。
- 这条规则不进入 `global.md`，避免所有 Agent 每轮都承担调查成本；它只在设计阶段按需触发。

## 3. 方案与取舍

- 只读文档回答：否决。`ARCHITECTURE.md` 与 spec 会滞后，用户问“现在”时需要代码证据。
- 每次设计前全量读仓库：否决。成本高、范围不可控；用户没问现状时不需要。
- 新调查工具或索引：否决。现有 `glob`/`grep`/`read` 足够；新增工具会扩大维护面，也违背“能不用 AI 的确定性工作用代码”。
- 选定：按需、问题驱动、代码优先的只读调查；文档用于定位，代码用于确认。

## 4. 当前设计

### 4.1 触发与范围

- 用户明确问现状时触发：现有模块、功能位置、调用链、数据结构、当前任务、测试覆盖、某方案是否已存在。
- 用户没问，但设计前提依赖未确认的现状时，先查关键实现，不把假设写进方案；查完只报告与设计相关的部分。
- 不做全仓审查；先按问题定位目录/符号，再沿调用链读必要文件。问题宽泛时先给一页以内的现状摘要，再问是否需要深入某处。

### 4.2 读序与证据

1. 先读真相层定位：`AGENTS.md`、`ARCHITECTURE.md`、`docs/plans/plan.md`、相关 `docs/specs/`、当前 `.tasks/` 契约。
2. 再用 `glob`/`grep`/`read` 追代码：入口、实现文件、调用方、类型/接口、测试、配置。
3. 回答只写确认过的事实；路径带行号，函数/类型用原名。区分“代码事实”“文档描述”“推断”；文档与代码冲突时以代码为准，并指出文档滞后。
4. 需要运行只读命令时说明目的；不运行写操作、迁移、安装或会改工作区的命令。

### 4.3 回答与落盘

- 回答用 3–6 条：现状结论、关键证据、与文档的差异、对设计的影响；不直接展开完整方案。
- 用户只要了解现状时，不写设计草案、不改文档；结论留在回复。
- 现状推翻设计前提时，把“约束与证据”写进当前草案 §2；没有草案则先问是否要开设计。
- 代码不足以下结论时，直接说缺什么、建议查哪里，不编造行为。

### 4.4 落点

- `capability-groups/core/skills/design-review/SKILL.md`：在 §1 后新增 `### 1.1 现状问答（按需）`，写入上面的触发、读序、证据、只读、落盘规则。
- `capability-groups/core/agents/metis.md`：职责新增第 10 条“用户问项目现状时，先读代码与真相层，用路径/行号回答；不以文档或会话记忆代替代码”。
- `capability-groups/core/references/project-truth.md:89`：把“读现状（`ARCHITECTURE.md` + 相关 spec）”改为“读现状（代码 + `ARCHITECTURE.md` + 相关 spec）”。
- 不新增 skill、命令、测试或文档模板；`design-review` 的 description 不变，技能索引不增。

### 4.5 成本

- 只在用户问现状或设计前提未确认时触发；一次调查通常 2–5 次读文件，不常驻提示词。
- 规则正文进 `design-review` 技能正文，按需加载；Metis 常驻只多一条职责，约 40 字。
- 不新增文件、不新增索引、不改用户可见界面。

## 5. 未决问题

无。

## 6. 下一步与恢复入口

实现一个 M 任务（待开发侧建契约）：

- `kind: feature`，`user_surface: true`，`change_kind: feature`。
- `scope: capability-groups/core/skills/design-review/SKILL.md`、`capability-groups/core/agents/metis.md`、`capability-groups/core/references/project-truth.md`。
- 完成定义：三处规则一致；`design-review` 有“1.1 现状问答”；Metis 职责有代码优先；`project-truth` 的改架构首步含代码；不新增其他文件。
- 验证：`hnflow-stack validate`；`grep -n "现状问答" capability-groups/core/skills/design-review/SKILL.md`；`grep -n "代码" capability-groups/core/references/project-truth.md`；`python -m pytest tests/test_core_content.py -q`（Windows 用 `pytest-sandbox.py`）。

恢复入口：读本文件 §4 与 §6、`plan.md` M22；实现完成后把本文件标 `implemented`。
