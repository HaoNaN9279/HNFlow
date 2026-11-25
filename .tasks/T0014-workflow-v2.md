---
id: T0014
title: 工作流 v2：簿记按风险分级
status: done
verify: "hnflow-stack --repo . --project . validate; .\\.venv\\Scripts\\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs"
done_means: 协议、契约、卡、台账、读序全部换新；两套测试全绿；除 ADR 历史陈述外无 `_board` 引用
updated: 2026-11-26
---

## 做什么

任务契约与 ADR 对小改动太重（每次约 50 行簿记），协议又绑死本仓库。按 ADR-0011 让簿记成本随风险增长：三档任务、一行台账、plan 只在里程碑升版、删任务板、读序缩短。

## 做完是什么样

- 改：`core/references/project-truth.md`（78 行，原含 board 版约 145）、`core/rules/project-protocol.md`（10 条规则，2070B）、`core/skills/task-loop`（53 行）、`core/skills/design-review`（44 行）、`core/agents/{metis,hephaestus}.md`、`docs/plans/plan.md`（62 行，原 144）、`ARCHITECTURE.md`（新增 15 行速览与新读序）、`AGENTS.md`（76 行）、`plugins/dsh/README.md`
- 新：`docs/decisions/log.md`（ADR 索引 + 台账）、`docs/decisions/ADR-0011-risk-scaled-bookkeeping.md`（17 行）、`docs/plans/history.md`（13 个已完成任务一行一条）
- 删：`.tasks/_board.md` 与 T0001–T0013 契约（原文在 git）
- `hnflow-stack --repo . --project . validate` → `ok / groups: 1 / rules: 2`
- `.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → `109 passed, 3 skipped in 2.33s`
- `cd plugins/dsh && node test/run.mjs` → `# pass 203 / # fail 0 / # skipped 1`

## 验收

**结论**：簿记从「每次约 50 行」变成「小改 0 文件、小决策 1 行、plan 只在里程碑动」；协议不再绑死本仓库。

**看这三处**：`capability-groups/core/rules/project-protocol.md:13`（三档判定与红线）、`capability-groups/core/references/project-truth.md:45`（5 行卡 + 四条前置）、`docs/decisions/log.md:5`（ADR 索引与台账）

**复现**：`hnflow-stack --repo . --project . validate` → ok；两套测试 → 全绿；`Get-ChildItem .tasks` → 只剩 `T0014-workflow-v2.md`

**没碰**：插件运行时代码（`plugins/dsh/lib/`）、规则 `global.md`、领域组内容、`docs/specs/`

**建议**：接受（证据：validate ok，109 + 203 通过）

**验收**：2026-11-26 人验收：接受。
