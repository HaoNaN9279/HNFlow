---
id: T0002
title: 工作流规范落地 core
status: done
plan_rev: 5
depends_on: []
adr: [ADR-0001]
verify: ".\.venv\Scripts\python.exe pytest-sandbox.py tests -q；cd plugins/dsh && node test/run.mjs；hnflow-stack resolve --json --mode capabilities 里能看到 project-protocol 与 design-review/task-loop"
done_means: 新会话能在 5 分钟内回答在做什么/下一步/依据哪份文档；删除协议规则文件即关闭整套协议
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

把 ADR-0001 的工作流写进 core，使其成为任何项目的默认行为：一条短协议规则 + 两个 Agent 契约（`metis`、`hephaestus`）+ 两个技能（`design-review`、`task-loop`）+ 一份真相层说明。

## 步骤

1. 新建 `rules/project-protocol.md`（≤20 行，首行写「本文件存在即生效，删除即关闭」）：六个落点的职责、跨会话读序、单写者、ADR 只增不改、任务契约要求。
2. 新建 `references/project-truth.md`：任务契约 frontmatter 字段表、五段正文模板、状态机、ADR 模板、改架构的路径（影响面 → 迁移与回退 → 新 ADR + supersede → plan 升 revision → 列受影响任务 → 人确认）。
3. 新建 `agents/metis.md`（`primary`）：设计顾问契约——每轮 `ask_user_question` ≤3 问且必须能改变设计；≤3 轮强制落盘 v0.1；只写 `docs/`；产出设计文档、规划、ADR。
4. 新建 `agents/hephaestus.md`（`primary`）：开发执行契约——只读文档与代码、写代码与 `.tasks/`；缺信息才问；禁止改 `docs/` 与做架构决策；`done` 前必须 spawn 新上下文 subagent 按清单复核。
5. 新建 `skills/design-review/SKILL.md`：7 项审查清单（目标/边界/数据/失败路径/成本/迁移/验收）、落盘顺序、改架构分支。
6. 新建 `skills/task-loop/SKILL.md`：认领 → 计划 → 实现 → 自检 → 复核 → 状态机流转 → 恢复读序。
7. 同步 `ARCHITECTURE.md`（Agent 与技能清单所在段落）、`plugins/dsh/README.md`（用户可见的 Agent 选择说明）、`plugins/dsh/skills/hnflow-controls/SKILL.md`（若模型面动作有变化）。

## 进展日志

- 2026-11-25：新建 `rules/project-protocol.md`（7 条，首位写"本文件存在即生效，删除即关闭"）、`references/project-truth.md`（落点表/契约模板/状态机/ADR 模板/六步读序/改架构路径）。
- 2026-11-25：新建 `agents/metis.md`（`primary`，提问协议 + 写权 + 自检）、`agents/hephaestus.md`（改写为开发执行：读序认领、计划先于编辑、新上下文复核、状态如实）。
- 2026-11-25：新建 `skills/design-review/SKILL.md`（目标对齐 + 七项清单 + 提问协议 + 落盘顺序 + 改架构分支）、`skills/task-loop/SKILL.md`（认领/计划/实现/自检/独立复核/收尾/恢复）。
- 2026-11-25：`hephaestus` 的 `mode` 定为 `all` 而非步骤里写的 `primary`——它既要是可选人设，也要能作为默认人设承接任务；`metis` 保持 `primary`（设计阶段由人主动选）。
- 2026-11-25：规则文件去掉两位序号（`30-project-protocol.md` → `project-protocol.md`），顺序由 `priority` 决定（T0011）。

## 阻塞

无。

## 验收记录

```
$ .\.venv\Scripts\python.exe pytest-sandbox.py tests -q
104 passed in 3.47s

$ cd plugins/dsh && node test/run.mjs
# tests 188 / # pass 187 / # fail 0 / # skipped 1

$ hnflow-stack resolve --json --mode capabilities | 选取字段
rules: global, caveman-full, group-authoring, hnflow-forge, project-protocol
skills: custom-*, flow-*, design-review, task-loop, git-master, markitdown, to-html
```

样例项目的"设计→落盘→任务→复核"全流程走查未在本任务内完成：它需要一次真实的设计对话与人拍板，留给 M1 验收时用真实项目做。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 5）
