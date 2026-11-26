---
id: T0015
title: 人设边界与澄清流程收紧
status: done
adr: [ADR-0012]
depends_on: [T0014]
verify: 'hnflow-stack --repo . --project . validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs'
done_means: 四个 Agent、协议与 design-review/flow-authoring 按 ADR-0012 更新；grep 无“最多 3 轮/≤3 轮/3 个问题”旧上限；两套测试全绿
updated: 2026-11-26
---

## 做什么

把需求澄清与制作的控制点写死（ADR-0012）：人设切换由人决定；Metis 与 Daedalus 问到所有影响设计或制作的内容都有答复才继续；Metis 经用户授权才落盘 v0.1；Daedalus 的整体方案经用户同意后才写文件。同时把台账、ADR、plan、spec、tasks 的落盘判据写进 `design-review`。

## 做完是什么样

- 改 `capability-groups/core/agents/athena.md`：只提醒归属并问是否继续，不自行切换；`metis.md`：去掉每轮 3 问与 3 轮上限，用户明确授权才落盘；`daedalus.md`：加「问清需求 → 整体方案 → 同意后制作 → 校验」。
- 改 `capability-groups/core/skills/design-review/SKILL.md`：§3 同步无上限与授权落盘；§4 增决策落点判定表、台账/ADR 写法与判断顺序。
- 同步去上限：`capability-groups/core/rules/project-protocol.md`、`capability-groups/core/skills/flow-authoring/references/intake.md`、`forge-rules.md`、`capability-groups/core/skills/flow-authoring/SKILL.md`、`capability-groups/core/commands/flow-new.md`；`plugins/dsh/README.md` 人设表。
- 新 `docs/decisions/ADR-0012-agent-control-points.md`；`log.md` 加索引；`plan.md` revision 16 与 M11；`docs/decisions/README.md` 去掉第二份 ADR 索引；T0014 并入 `docs/plans/history.md` 后删契约。
- `hnflow-stack --repo . --project . validate` → `ok / groups: 1 / rules: 2`；pytest → `109 passed, 3 skipped`；`node test/run.mjs` → `# pass 203 / # fail 0`。
- 顺手发现：`docs/decisions/README.md` 的索引停在 ADR-0003，与 `log.md` 漂移；改为只留目录规则并指向 `log.md`。

## 验收

**结论**：ADR-0012 的人设控制点已落地——Athena 只提醒不切换，Metis/Daedalus 问到清楚且不设上限，Daedalus 先方案后制作，design-review 补全落盘判据；旧「3 轮/3 问」在 core 已清零。
**看这三处**：`capability-groups/core/agents/athena.md:17`、`capability-groups/core/agents/daedalus.md:14`、`capability-groups/core/skills/design-review/SKILL.md:34`
**复现**：`hnflow-stack --repo . --project . validate` → ok/groups:1/rules:2；`.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → 109 passed, 3 skipped；`cd plugins/dsh && node test/run.mjs` → 203 pass, 0 fail
**没碰**：`plugins/dsh/lib/` 运行时代码、`docs/specs/`、`capability-groups/domain/`；仅按 ADR-0011 归档删除了 T0014 契约
**建议**：接受；接受后我按 ADR-0011 提交一次（`T0015:`），并把本任务并入 `docs/plans/history.md`、删契约。

**验收**：2026-11-26 人验收：接受。
