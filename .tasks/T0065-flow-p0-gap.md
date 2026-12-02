---
id: T0065
title: M37e flow P0 缺口与本仓作者侧说明
status: review
kind: feature
adr: [ADR-0038]
depends_on: [T0064]
user_surface: true
updated: 2026-12-02
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "作者 schema 与技能写明确定性检查未注册、证据只引用路径；测试断言；缺口按设计变更请求交 Metis"
scope:
  - plugins/dsh/lib/author.js
  - plugins/dsh/skills/hnflow-flows/SKILL.md
  - plugins/dsh/test/author.test.js
---

## 做什么

M37e 的 P0 要求 `check` 节点与 `verify` 的命令检查；宿主只注册六种节点类型，本仓无法新增执行器节点。只做本仓可做的作者侧说明：

- `plugins/dsh/lib/author.js` 的 `FLOW_SCHEMA_REFERENCE.notes` 加 `deterministic`：未注册的确定性节点不能写进 flow；复核/验收证据只引用 `.tasks/T####.review.json` 路径。
- `plugins/dsh/skills/hnflow-flows/SKILL.md` 补同一条约束。
- `plugins/dsh/test/author.test.js` 断言该 note 存在。
- 宿主侧缺口按「设计变更请求」交 Metis。

## 做完是什么样

- `hnflow_author schema` 的 notes 含 `deterministic`，nodeTypes 仍是六种。
- `node test/run.mjs` 全绿。
- 契约正文有可定位的设计变更请求。

## 步骤

1. 改 `author.js`；2. 改技能；3. 补测试；4. 跑测试；5. 写请求、转 `blocked`、提交记录。

## 验收

- 结论：blocked 待设计裁决，见下方设计变更请求。
- 代码侧证据：`small: hnflow-flows 明确未注册节点不可用`（commit 9e104e1）已提交 author.js 的 note、技能段与测试断言；`node test/run.mjs` 339 pass/1 skip。
- 契约记录 `code_review: skip`、`user_surface: true`、`change_kind: feature`。
- 建议：接受。宿主侧 `check`/命令检查按 D0049 另立任务，不在本卡范围。

## 设计裁决

依据: design@D0049（2026-12-02）; plan rev 131
决定: 按方案 B 收尾——本仓只声明“未注册节点不可写进 flow”，证据引用 `.tasks/T####.review.json`；不用 `agent`/`judge` 伪装修 check；宿主 `check`/命令检查需新 ADR 与能力核，另立任务。
证据: `hnflow_author schema` nodeTypes 只有 agent/judge/merge/gate/request/verify；`plugins/dsh/lib/flow/definition.js` 的 `NODE_TYPES` 同六种；`plugins/dsh/lib/author.js:98` 从宿主 `service.nodeKinds()` 取类型。
