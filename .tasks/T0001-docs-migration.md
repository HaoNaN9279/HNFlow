---
id: T0001
title: 仓库文档迁移到真相层
status: done
plan_rev: 2
depends_on: []
adr: [ADR-0001, ADR-0002]
verify: "git status --short; 全仓 grep 旧路径 docs/architecture.md、docs/game-dev/、docs/resolve-api.md 应无命中"
done_means: 真相层七个落点全部存在；现有文档内容无丢失；内链全部指向新路径
updated: 2026-11-25
---

## 目标

把仓库现有文档迁到 ADR-0002 的布局：`ARCHITECTURE.md`（根）+ `docs/specs/` + `docs/plans/plan.md` + `docs/decisions/` + `.tasks/`，并把 `AGENTS.md` 的目录规则与读序改成新布局。

## 步骤

1. `git mv` 迁移：`docs/architecture.md` → `ARCHITECTURE.md`；`resolve-api.md`、`model-layers.md`、`session-preview.md`、`game-dev/game-dev-unity-framework-plan.md` → `docs/specs/`；删除空目录 `docs/game-dev/`。
2. `ARCHITECTURE.md` 增加 §2 真相层（落点表 + 读序 + 写权 + ADR 只增不改），原 §1–§7 顺延，末尾加文档地图。
3. 新建 `docs/decisions/README.md` 与 ADR-0001/0002/0003；新建 `docs/plans/plan.md`（revision 1）；新建 `docs/specs/super-agent.md`（占位）。
4. 新建 `.tasks/_board.md` 与 T0001–T0008 任务契约。
5. 改写 `AGENTS.md`：先读什么、修改约定、文档地图、目录规则。
6. 更新引用：`README.md` 入口表与目录段、`plugins/dsh/README.md` 的两条链接、`plugins/dsh/client.js` 与 `lib/{assets,resolve,workspace}.js` 的注释。

## 进展日志

- 2026-11-25：`git mv` 完成 5 处迁移；`ARCHITECTURE.md`、3 份 ADR、`plan.md`、`super-agent.md`、任务板与 8 份任务契约写入；`AGENTS.md` 重写；引用点更新（`README.md`、`plugins/dsh/README.md`、4 处代码注释）。
- 2026-11-25：修正 Unity 框架文档的过期状态段；补齐 `plan.md` Q9 与任务板 / T0007 的对应阻塞。
- 2026-11-25：按 ADR-0004 把规范与阶段拆开（`docs/specs/game-dev-unity-framework.md` + `plan.md` M7 + T0009），删除 super-agent 占位文件，计划升 revision 2。

## 阻塞

无。

## 验收记录

- `git status --short`：5 个 `R`（重命名）记录，无删除丢失。
- 全仓搜索旧路径（`docs/architecture.md`、`docs/game-dev/`、`docs/resolve-api.md`、`docs/model-layers.md`、`docs/session-preview.md`）：正文 0 命中；仅 ADR-0002 的「背景」段与 T0001 本文件按设计保留了迁移前的旧路径描述。
- 相对链接检查：`README.md`、`AGENTS.md`、`ARCHITECTURE.md`、`docs/plans/plan.md`、`docs/decisions/*.md`、`docs/specs/super-agent.md`、`.tasks/*.md` 内全部相对链接均指向现存文件（脚本逐个 `Test-Path`）。
- 顺带修正：`docs/specs/game-dev-unity-framework-plan.md` 原文写「规划中，尚未创建任何组目录」，实际七层目录与内容文件均存在，状态段与标题已按事实改正。
- `cd plugins/dsh && node test/run.mjs`：`# tests 188 / # pass 187 / # fail 0 / # skipped 1`（本次只改注释，未动逻辑）。
- 说明：迁移只动文档与注释，未触碰 `src/hnflow_stack/` 与 `plugins/dsh/` 的逻辑，故未跑 Python 测试；下一次改 Python 的任务负责跑 `python -m pytest tests -q`。
