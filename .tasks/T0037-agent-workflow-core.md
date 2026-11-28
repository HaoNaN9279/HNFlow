---
id: T0037
title: 三 Agent 人设与制作技能化
status: review
kind: feature
adr: [ADR-0023]
scope:
  - capability-groups/core/**
  - tests/test_core_content.py
updated: 2026-11-28
verify: '.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q; hnflow-stack validate; hnflow-stack resolve --json --mode capabilities'
done_means: core 只保留 Athena/Metis/Hephaestus；Daedalus 删除；capability-authoring 薄 skill 存在；Athena 可独立做 S 档并给交接卡；Hephaestus 能建契约并写 scope 内的组与流程；tests、validate、resolve 通过
user_surface: true
change_kind: feature
---
## 做什么
按 `docs/designs/agent-workflow.md` §4 实现 M21 第一刀：
- 删除 `capability-groups/core/agents/daedalus.md`。
- 改 `athena.md`：路由去掉 Daedalus，加 S 档全流程与五行交接卡。
- 改 `metis.md`：加能力组/流程设计边界与交接卡。
- 改 `hephaestus.md`：写权扩到任务 scope 内的组与 flows，设计 decided 无契约时先建契约，制作任务先加载 `capability-authoring`，完成后交接。
- 改 `capability-groups/core/rules/global.md`：新增“协作”节（交接卡、接手读序）。
- 新增 `capability-groups/core/skills/capability-authoring/SKILL.md`：只写采集、边界、确认、落盘、校验流程，细节派给两个已有 skill。
- 改 `tests/test_core_content.py`：技能集合加 `capability-authoring`；`mermaid-diagrams` 是 T0034 遗留的集合缺项，一并修正；断言 Daedalus 不存在，roster 只含三人。

## 做完是什么样
- `hnflow-stack validate` 通过；resolver 的 agents 不再有 Daedalus，skills 含 `capability-authoring`。
- `tests/test_core_content.py` 通过。
- 三人设正文与 `capability-authoring` 不复制 `group-authoring`/`flow-authoring` 的字段细节。
- `global.md` 的协作节只写交接卡与接手读序，约 150 字。

## 验收
- `.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q`。
- `hnflow-stack validate`。
- `hnflow-stack resolve --json --mode capabilities`：agents 恰为三人，skills 含 `capability-authoring`。
- 人工读三人设与 skill，确认 S 档、交接卡、制作写权一致。

## 评审卡
- 结论：可 review；两轮独立复核，阻塞已关。
- 看这三处：`capability-groups/core/agents/athena.md:17` S 档；`capability-groups/core/agents/hephaestus.md:14` 建契约链；`capability-groups/core/skills/capability-authoring/SKILL.md:20` 薄流程。
- 复现：`.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q`；`hnflow-stack validate`；`hnflow-stack resolve --json --mode capabilities`。
- 没碰：用户文档、`plan.md`、`docs/designs/`、`docs/specs/`；T0038 未开始。
- 建议：接受；设计成本账与两条测试建议留 T0038/后续，不在本任务扩。
- `code_review: skip` / `user_surface: true` / `change_kind: feature`
