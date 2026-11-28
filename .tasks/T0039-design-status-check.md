---
id: T0039
title: Metis 意图判断与现状调查
status: review
kind: feature
adr: [ADR-0012, ADR-0016, ADR-0023]
user_surface: true
updated: 2026-11-28
verify: "hnflow-stack validate; rg -n \"每轮先判断意图\" capability-groups/core/agents/metis.md; rg -n \"意图分类\" capability-groups/core/skills/design-review/SKILL.md; rg -n \"只读\" capability-groups/core/skills/design-review/SKILL.md; .\\.venv\\Scripts\\python.exe pytest-sandbox.py tests/test_core_content.py -q"
done_means: Metis 与 design-review 都有四类意图与写入门；design-review 的现状问答只读、冲突先报告；project-truth 改架构首步含代码；三处规则一致，validate 与 core 测试通过
scope:
  - capability-groups/core/agents/metis.md
  - capability-groups/core/skills/design-review/SKILL.md
  - capability-groups/core/references/project-truth.md
also:
  - docs/designs/design-status-check.md
change_kind: feature
---

## 做什么

按 `docs/designs/design-status-check.md` §4 写：
- `metis.md`：新增 `## 0. 每轮先判断意图`（四类、写入门、歧义默认不写）；职责第 4/10 条与写权节同步。
- `design-review/SKILL.md`：在 §1 前加 `### 1.0 意图分类（每轮先做）`；§1.1 改为“推翻前提只报告并问是否更新”，与只读一致。
- `project-truth.md:89`：保留改架构首步“代码 + ARCHITECTURE.md + 相关 spec”。
- 设计文件 §4.5 补 project-truth 落点并同步四类意图。

## 做完是什么样

- 前三类意图不写文件；只有明确落盘/同意落盘才写 `docs/`。
- 现状调查只读，冲突先报告，不擅自改草案或文档。
- 不新增 skill、命令、测试、常驻规则或意图识别工具。

## 验收

- `hnflow-stack validate`。
- `rg -n "每轮先判断意图" capability-groups/core/agents/metis.md`。
- `rg -n "意图分类" capability-groups/core/skills/design-review/SKILL.md`。
- `rg -n "只读" capability-groups/core/skills/design-review/SKILL.md`。
- `.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q`。

## 评审卡

- 结论：可 review；独立复核两轮，写入门与提问协议冲突已修，无阻塞。
- 看这三处：`capability-groups/core/agents/metis.md:11`（§0）、`capability-groups/core/skills/design-review/SKILL.md:11`（1.0）、`capability-groups/core/skills/design-review/SKILL.md:31`（1.1 只读）。
- 复现：`hnflow-stack validate`；`pytest-sandbox.py tests/test_core_content.py -q`。
- 没碰：其他能力组、`plan.md`、代码；不新增 skill/命令/测试。
- 建议：人读 §0 与 1.0 的四类边界，确认“默认不写”足够清楚。
- code_review: skip；user_surface: true；change_kind: feature。
