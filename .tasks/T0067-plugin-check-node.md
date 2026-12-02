---
id: T0067
title: 插件自有 check 节点（P0b-1）
status: review
kind: feature
change_kind: feature
adr: [ADR-0040]
depends_on: [T0066]
user_surface: true
updated: 2026-12-02
verify: "cd plugins/dsh && node test/run.mjs"
done_means: "check kind 可注册、可校验、可执行；登记表坏数据与节点内联覆盖被拒绝；新增测试覆盖成功/失败/超时/校验反例；dsh 测试全绿。"
scope:
  - plugins/dsh/lib/flow/checks.js
  - plugins/dsh/lib/flow/definition.js
  - plugins/dsh/lib/flow/validate.js
  - plugins/dsh/lib/service.js
  - plugins/dsh/lib/artifacts.js
  - plugins/dsh/lib/author.js
  - plugins/dsh/test/flow-checks.test.js
---

## 做什么

按 ADR-0040 与设计 §4.13 实现 P0b-1：`check` 成为插件注册的额外 kind；命令登记在项目根 `.hnflow/checks.json`，flow 只引用 id；插件进程内 spawn（不经 shell）执行，cwd realpath 限项目根，单命令超时与 env 白名单；静态校验拒绝内联 argv/cwd/timeout、未知 id 与坏登记表；输出 `accepted`/`results`/`receipt`。不改 DSH 宿主。

## 步骤

1. 新增 `lib/flow/checks.js`：`loadChecks(root)` 读 `.hnflow/checks.json`（`{version:1, checks:{<id>:{argv[], cwd?, timeoutMs?, env?}}}`），校验 id、argv、cwd 逃逸、超时范围、env 白名单；`runCheck(entry, {root, timeoutMs})` 用 `spawn(argv[0], argv.slice(1), {shell:false, cwd, env})`，超时 kill，产出 receipt。
2. `definition.js`：`declaredOutput` 的 `check` 返回 `CHECK_OUTPUT_SCHEMA`。
3. `validate.js`：`check` 节点要求 `check` 为非空 id，禁止 `argv|command|cmd|shell|cwd|timeout|timeoutMs|env|workingDir|output`；`options.checks` 有值时校验登记表缺失/为空/损坏/未知 id；`isExtra` 分支对 `check` 不要求自定义 `output`。
4. `service.js`：注册 `check` kind（读 `context.run.workspace`；失败返回 `check-failed`/`check-timeout`）；`validate(definition, cwd)` 载入 checks 事实；run/draft/create 的 `validateFlow` 调用点传 cwd。
5. `author.js`：`validate` 传 cwd。
6. 新增 `test/flow-checks.test.js`：登记表反例、成功/非零退出/超时执行、receipt 形状、静态校验反例、kind 输出通过 schema。

## 做完是什么样

- `.hnflow/checks.json` + flow `check` 节点可执行，输出 `{accepted, results, receipt}`；失败 code 稳定：`check-registry-missing`、`check-registry-invalid`、`check-unknown`、`check-failed`、`check-timeout`。
- `cd plugins/dsh && node test/run.mjs` 全绿，新增用例覆盖正反路径。

## 验收

- 结论：P0b-1 完成，待验收。`check` 是插件注册的额外 kind，命令只来自 `.hnflow/checks.json`；节点内联 argv/cwd/timeout 一律拒绝；执行不经 shell、cwd 限根、有超时、env 白名单，输出 `accepted/results/receipt` 并落 artifact。
- 看这三处：`plugins/dsh/lib/flow/checks.js`（登记表校验与 `runCheck`）、`plugins/dsh/lib/flow/validate.js:186` 起的 check 分支（`checkCheckNode`）、`plugins/dsh/lib/service.js:114` 起的 kind 注册与 `validate(definition, cwd)`。
- 复现：`cd plugins/dsh && node test/run.mjs` → 351 tests / 350 pass / 1 skip；新增 `test/flow-checks.test.js` 11 例覆盖登记表反例、成功/非零退出/超时、内联字段与端到端 run。
- 没碰：未改 DSH 宿主、未加 `.hnflow/checks.json` 到本仓、未改 flow-authoring 技能与 spec（留给 P0b-2）、未改 delivery/Git。
- 建议：接受；`code_review: skip`、`user_surface: true`、`change_kind: feature`，需人验 check 节点实际执行与失败阻断。实现使 P0b 文档待补：`plugins/dsh/skills/hnflow-flows/SKILL.md` 仍写「`check` 由宿主执行器注册」，P0b-2 修正并补 `docs/specs`。
