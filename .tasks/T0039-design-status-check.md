---
id: T0039
title: 设计前现状调查规则
status: review
kind: feature
adr: [ADR-0016, ADR-0023]
user_surface: true
updated: 2026-11-28
verify: "hnflow-stack validate; rg -n \"现状问答\" capability-groups/core/skills/design-review/SKILL.md; rg -n \"代码\" capability-groups/core/references/project-truth.md; .\\.venv\\Scripts\\python.exe pytest-sandbox.py tests/test_core_content.py -q"
done_means: design-review 有按需的 1.1 现状问答；Metis 职责要求先读代码与真相层、用路径行号回答；project-truth 改架构首步含代码；三处规则一致，validate 与 core 测试通过
scope:
  - capability-groups/core/skills/design-review/SKILL.md
  - capability-groups/core/agents/metis.md
  - capability-groups/core/references/project-truth.md
change_kind: feature
---

## 做什么

按 `docs/designs/design-status-check.md` §4 写三处：
- `design-review/SKILL.md`：在 §1 后加 `### 1.1 现状问答（按需）`，写触发、读序、代码优先、只读、回答与落盘。
- `metis.md`：职责加第 10 条，用户问现状时先读代码与真相层，用路径/行号回答。
- `project-truth.md:89`：改架构首步改为“代码 + ARCHITECTURE.md + 相关 spec”。

## 做完是什么样

- 三处只约束设计阶段；不新增 skill、命令、测试或常驻规则。
- 文档与代码冲突时以代码为准，并指出文档滞后。
- 不把现状回答写成设计文档；用户没让设计就不落盘。

## 验收

- `hnflow-stack validate`。
- `rg -n "现状问答" capability-groups/core/skills/design-review/SKILL.md`。
- `rg -n "代码" capability-groups/core/references/project-truth.md`。
- `.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q`。
- 人工读三处，确认没有把调查写成全量审查。

## 评审卡

- 结论：可 review；独立复核无阻塞，一处措辞已按意见收窄。
- 看这三处：`capability-groups/core/skills/design-review/SKILL.md:15`（1.1 现状问答）、`capability-groups/core/agents/metis.md:22`（职责第 10 条）、`capability-groups/core/references/project-truth.md:89`（改架构首步）。
- 复现：`hnflow-stack validate`；`pytest-sandbox.py tests/test_core_content.py -q`；`rg -n "现状问答" capability-groups/core/skills/design-review/SKILL.md`。
- 没碰：`docs/`、`plan.md`、其他能力组；不新增 skill/命令/测试。
- 建议：人读 1.1 的“只读、以代码为准、无草案先问”三处措辞。
- code_review: skip；user_surface: true；change_kind: feature。
