---
id: T0003
title: core Agent 收敛与希腊命名
status: done
plan_rev: 11
depends_on: [T0002]
adr: [ADR-0003]
verify: ".\.venv\Scripts\python.exe pytest-sandbox.py tests -q；cd plugins/dsh && node test/run.mjs；hnflow-stack resolve --json --mode capabilities 的 agents 键恰为 athena/metis/hephaestus/daedalus"
done_means: core 只剩 4 个 Agent；旧组目录删除；三个 README 与文档同步；测试全绿
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

按 ADR-0003 把 core 收敛为 `athena`/`metis`/`hephaestus`/`daedalus` 四个 Agent，删除 `argus`、`hermes` 与整个 `multi-agent-collaboration` 组。

## 步骤

1. 删除 `capability-groups/core/0.1.0/agents/argus.md`、`hermes.md`；删除 `capability-groups/domain/multi-agent-collaboration/` 整棵目录。
2. `daedalus.md` 改写为「能力组与流程的唯一制作 Agent」，吸收原 `hephaestus.md` 的制作链路（需求采集 → 边界 7 判定 → 写定义 → `hnflow_author validate` / `hnflow-forge` 校验 → 交付），并接管 `group-*`/`flow-*` 命令的适用范围。
3. `hephaestus.md` 改写为「项目开发执行」，审查动作以 spawn 新上下文 subagent + 清单实现（不建审查人设）。
4. `athena.md` 保持通用执行与默认 persona，正文去掉对已删 Agent 的引用。
5. 模型层：按 `docs/specs/model-layers.md` 给 `metis`/`hephaestus`/`daedalus` 选层，**起草后先给人确认再改文件**。
6. 同步 `plugins/dsh/README.md`（若提到 Agent 名单）、`ARCHITECTURE.md`、`.tasks/_board.md` 状态。

## 进展日志

- 2026-11-25：`git rm` 删除 `capability-groups/core/agents/argus.md`、`hermes.md` 与 `capability-groups/domain/multi-agent-collaboration/` 整棵（10 个文件）；core 剩 4 个 Agent。
- 2026-11-25：`daedalus.md` 改写为唯一制作 Agent（边界先行、按对象加载 `group-authoring`/`custom-*`/`flow-*`、就地修改、`validate` 收口、绝不手改 stack/triggers）。
- 2026-11-25：`hephaestus.md` 改写为项目开发执行（读序恢复→认领→计划先于编辑→小步 + `verify`→新上下文复核→状态如实）。
- 2026-11-25：`athena.md` 去掉虚假工具名（`todowrite`、`task()`），改为 `todo_write`，并写明何时换人设。
- 2026-11-25：模型层只保留原有取值（`hephaestus`/`daedalus` 的 `strong` 是既有内容）；`metis` **暂不写 `model`**，继承会话路由——是否固定为 `strong` 需用户拍板（步骤 5 未擅自执行）。
- 2026-11-25：`docs/specs/model-layers.md` 的示例从 `Hermes` 换成 `Metis`；`custom-agent` 技能的主示例从 `hermes.md` 换成 `athena.md`；`tests/test_core_content.py` 断言新名单与新文件。
- 2026-11-25：用户拍板 `metis` **不固定** `model`，跟随会话路由（设计讨论按需切到强模型由会话决定，不在人设里硬编码）。`hephaestus`/`daedalus` 的 `strong` 保持不变。

## 阻塞

无。模型层已拍板：`metis` 留空（继承会话路由）。

## 验收记录

```
$ .\.venv\Scripts\python.exe pytest-sandbox.py tests -q
104 passed in 3.21s   （改 test_core_content 后 3.47s 复跑）

$ cd plugins/dsh && node test/run.mjs
# tests 188 / # pass 187 / # fail 0 / # skipped 1

$ hnflow-stack resolve --json --mode capabilities | agents
{"athena": {...}, "daedalus": {...}, "hephaestus": {...}, "metis": {...}}
```

旧组与两个 Agent 的引用面已清：除 `docs/decisions/ADR-0003`（决策历史）与 `docs/plans/plan.md` 的现状段外，全仓无 `argus`/`hermes`/`multi-agent-collaboration` 命中。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 11）
