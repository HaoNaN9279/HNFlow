---
id: T0068
title: check 节点文档与 Argus 证据（P0b-2）
status: review
kind: docs
change_kind: docs
adr: [ADR-0040]
depends_on: [T0067]
user_surface: true
updated: 2026-12-02
verify: "cd plugins/dsh && node test/run.mjs"
done_means: "check 节点与 .hnflow/checks.json 有现状规范与作者说明；Flow 技能不再说 check 由宿主注册；Argus 可引用 check receipt；dsh 测试全绿。"
scope:
  - plugins/dsh/skills/hnflow-flows/SKILL.md
  - plugins/dsh/lib/author.js
  - plugins/dsh/test/author.test.js
  - capability-groups/core/skills/flow-authoring/SKILL.md
  - capability-groups/core/skills/flow-authoring/references/schema.md
  - capability-groups/core/agents/argus.md
  - docs/specs/flow-check-node.md
---

## 做什么

把 T0067 落地的 `check` 节点写成现状契约与作者可读说明：`.hnflow/checks.json` 格式、节点只引用 id、执行边界、输出与错误码、Argus 可引用 receipt。按 ADR-0040 / 设计 §4.13。

## 步骤

1. 新增 `docs/specs/flow-check-node.md`：登记表 schema、`check` 节点字段与固定输出 `{accepted, results, receipt}`、receipt 字段、错误码 `check-registry-missing|check-registry-invalid|check-unknown|check-id-missing|check-command-inline|check-failed|check-timeout`、执行边界（不经 shell、cwd 限根、超时、env 白名单）与“不是沙箱”的信任说明。
2. `plugins/dsh/skills/hnflow-flows/SKILL.md`：「六种节点」改为内置六种 + 插件 `check`，删「由宿主执行器注册」的旧说法，补登记表位置与失败即阻断。
3. `plugins/dsh/lib/author.js`：`FLOW_SCHEMA_REFERENCE.notes` 增 `check` 说明（id-only、`.hnflow/checks.json`、无内联 argv/cwd/timeout）；`plugins/dsh/test/author.test.js` 断言该说明。
4. `capability-groups/core/skills/flow-authoring/SKILL.md` 与 `references/schema.md`：额外 kind 段落具体写 `check` 与登记表，补错误码。
5. `capability-groups/core/agents/argus.md`：证据允许引用 `check` artifact 的 receipt（check/argv/cwd/exitCode/stdoutHash）。

## 做完是什么样

- 改后 `cd plugins/dsh && node test/run.mjs` 全绿；`hnflow-stack validate` 仍 ok；文档内路径与字段和代码一致。

## 验收

- 结论：P0b-2 完成，待验收。`check` 节点从“宿主注册的命令节点”改为插件现状：登记表 `checks.json`、id-only、失败阻断、receipt 可作证据；新增现状规范。
- 看这三处：`docs/specs/flow-check-node.md`（新规范：登记表、节点、错误码、执行边界）、`plugins/dsh/skills/hnflow-flows/SKILL.md:12-25`（节点表与旧说法替换）、`capability-groups/core/skills/flow-authoring/references/schema.md:13-25`（额外 kind 具体化）。
- 复现：`cd plugins/dsh && node test/run.mjs` → 350 pass / 1 skip；`hnflow-stack validate` ok；`hnflow_author schema` 的 `notes.check` 含 `check-failed`。
- 没碰：未改 `checks.js`/`service.js` 执行逻辑、未在本仓加 `.hnflow/checks.json`、未改 Argus 四值判定与分流表、未改宿主。
- 建议：接受；`code_review: skip`、`user_surface: true`、`change_kind: docs`。P0b-3（并行/缓存）仍待设计排期，M37e 余项仅此。
