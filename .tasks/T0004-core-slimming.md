---
id: T0004
title: core 内容瘦身（规则 / 技能 / 命令 / 引用）
status: done
plan_rev: 8
depends_on: []
adr: [ADR-0003]
verify: "cd plugins/dsh && node test/run.mjs；.\\pytest-sandbox.py tests -q；脚本量 rules 字节与 skills description 字数"
done_means: 常驻规则 ≤3.5KB；技能索引 ≤450 字；18 个技能收敛为 7 个；12 份制作技能的内容逐节落在两个技能的 references/ 里
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

把 core 的常驻成本压到「任何项目都要付」的最小集合，同时不丢知识：删掉重复正文，合并同类技能，把长内容下沉到技能目录的 `references/`，让每个会话注入的技能索引从 18 条降到 7 条。

## 步骤

1. 规则：`global.md` 吸收 `caveman-full.md`（合并后 1470B），删除 `caveman-full.md`；删除 `group-authoring.md`、`hnflow-forge.md` 两条 `on_demand` 规则，内容进技能的 `references/`。结果只剩 `global.md` 与 `project-protocol.md`。
2. 技能：新建 `group-authoring/SKILL.md`（选层/选类型两张表 + frontmatter 速查 + 校验），吸收 `custom-agent`、`custom-command`、`custom-group`、`custom-mcp`、`custom-rule`、`custom-skill`、`custom-tool`；新建 `flow-authoring/SKILL.md`（阶段分流表 + 六种节点 + 边与图 + 校验），吸收 `flow-author`、`flow-boundary`、`flow-capability`、`flow-intake`、`flow-review` 与 `references/hnflow-v2.md`、`boundary-cases.md`；保留 `git-master`、`markitdown`、`to-html`；加上 `design-review`、`task-loop`，共 7 个。
3. 长内容下沉：12 份旧技能正文逐份落到 `group-authoring/references/{group,agent,command,rule,skill,tool,mcp,authoring-rules}.md` 与 `flow-authoring/references/{intake,boundary,author,capability,review,schema,forge-rules,cases}.md`，`SKILL.md` 只留路由与最短可用路径。
4. 命令：删除 `/flow-check`、`/flow-split`、`/group-validate`，保留 `/group-new`、`/flow-new`；模板里对被删技能的引用改成 `group-authoring` / `flow-authoring`（含 `references/` 指针）。
5. 删除 `capability-groups/core/references/` 下的 `boundary-cases.md` 与 `hnflow-v2.md`（下沉进 `flow-authoring/references/`）；`project-truth.md` 留在 `core/references/`。
6. 同步 `ARCHITECTURE.md` §3 的 Core 内容清单、`docs/specs/*`、`plugins/dsh/capability/skills/capability/SKILL.md` 与 `agents/daedalus.md` 里的旧技能名，以及 `tests/test_core_content.py`。

## 进展日志

- 2026-11-25 Q5 拍板做满（B：合并到 7 个）。用脚本把 12 份技能正文抽 frontmatter 后写入新技能 `references/`，并把正文里的旧技能名改成「新技能 + references 文件」指针。
- 2026-11-25 删除 12 个技能目录与 `core/references/`；顺手恢复被一并删掉的 `project-truth.md`（它不属于制作内容，协议规则指向它），重写在 `core/references/project-truth.md`。
- 2026-11-25 精简两条过长 description：`git-master` 133→40 字、`to-html` 折叠块 137→36 字，索引从 628 字压到 436 字。
- 2026-11-25 `global.md` 合并后 1470B；常驻规则合计 2760B（原 3319B）。

## 阻塞

无。

## 验收记录

```
$ cd plugins/dsh && node test/run.mjs
# tests 189
# pass 188
# fail 0
# skipped 1

$ .\.venv\Scripts\python.exe pytest-sandbox.py tests -q
104 passed in 2.90s

$ hnflow-stack validate
ok
groups: 1
rules: 2

$ resolve --json --mode capabilities
skills: 7（design-review 60、flow-authoring 79、git-master 40、group-authoring 63、markitdown 98、task-loop 60、to-html 36），合计 436 字
rules: global、project-protocol（均 on_demand=false），合计 2760B
commands: flow-new、group-new
warnings: []
```
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 8）
