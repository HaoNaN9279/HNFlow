---
id: T0069
title: check 节点批量执行与并发（P0b-3a）
status: review
kind: feature
change_kind: feature
adr: [ADR-0040]
depends_on: [T0068]
user_surface: true
updated: 2026-12-02
verify: "cd plugins/dsh && node test/run.mjs"
done_means: "check 节点用 checks 数组跑多项；concurrency/group/failFast 生效；输出按数组顺序；超时与 failFast 杀进程组；校验覆盖新字段；测试与文档同步。"
scope:
  - plugins/dsh/lib/flow/checks.js
  - plugins/dsh/lib/flow/definition.js
  - plugins/dsh/lib/flow/validate.js
  - plugins/dsh/lib/service.js
  - plugins/dsh/lib/author.js
  - plugins/dsh/skills/hnflow-flows/SKILL.md
  - capability-groups/core/skills/flow-authoring/SKILL.md
  - capability-groups/core/skills/flow-authoring/references/schema.md
  - docs/specs/flow-check-node.md
  - plugins/dsh/test/flow-checks.test.js
---

## 做什么

按设计 §4.13 P0b-3a 把 `check` 节点从单命令扩到 `checks` 数组，并实现项目内全局并发、group 串行、`failFast` 中止与进程组清理。节点仍只引用登记表 id，命令不内联。

## 步骤

1. `checks.js`：登记表接受 `concurrency`（1–8，默认 1）、`failFast`（默认 false）；条目接受 `group`（缺省 `default`）。新增按项目根共享的执行器：全局信号量 + 每个 group 的串行链。新增 `runCheckBatch(entries, {root, concurrency, failFast})`，按入参顺序返回结果；`failFast` 首个失败后杀同批运行中命令（win32 `taskkill /T /F`，POSIX `kill(-pid)`），未启动项标 `skipped`；超时同样杀进程组。
2. `service.js`：节点取 `checks` 数组（兼容旧的单 `check`），未知 id 报 `check-unknown`；成功输出 `{accepted, results, receipts, receipt}`，失败取首个错误 code 并阻断。
3. `definition.js` / `validate.js`：输出 schema 的 results 项加 `startedAt/finishedAt/skipped`，`exitCode` 允许 null；校验 `checks` 非空字符串数组、与 `check` 互斥、id 存在，登记表新字段范围。
4. `author.js` 与三处文档同步 `checks` 数组、并发/group/failFast 语义；`docs/specs/flow-check-node.md` 改节点字段与结果字段。
5. 测试覆盖：批量顺序、同组串行/异组并行、并发上限、failFast 跳过与中止、超时杀进程组、校验反例、旧 `check` 兼容。

## 做完是什么样

- `cd plugins/dsh && node test/run.mjs` 全绿；`hnflow-stack validate` ok。

## 验收

- 结论：`check` 节点改为 `checks` 数组（旧 `check` 兼容），项目内并发 1–8、同 group 串行、异 group 并行、`failFast` 中止并标 `skipped`；输出按数组顺序。verify 全绿。建议接受。
- 看这三处：`plugins/dsh/lib/flow/checks.js` 的 `runCheckBatch` 与 `EXECUTORS`；`plugins/dsh/lib/service.js` 的 check kind 批量入口；`plugins/dsh/lib/flow/validate.js` 的 `checkCheckNode` 新校验。
- 复现：`cd plugins/dsh && node test/run.mjs`（356 tests / 355 pass / 1 skip）；`hnflow-stack validate` ok；`pytest-sandbox.py tests -q`（265 passed）。
- 没碰：宿主 `nodeKinds`、flow 定义格式其余字段、调度器状态机、缓存（P0b-3b 另开）。
- 已知边界：受限宿主拒绝 `taskkill /T` 时退回杀直接子进程，孙进程可能残留（spec 已写）。
- code_review: skip；user_surface: true（`checks` 字段是 flow 作者可见面）；change_kind: feature。
