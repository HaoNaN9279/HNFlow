---
id: T0051
title: M34 Zeus 入口每次新建会话
status: review
kind: feature
scope:
  - plugins/dsh/client.js
  - plugins/dsh/lib/resident/session.js
  - plugins/dsh/lib/resident/routes.js
  - plugins/dsh/lib/resident/service.js
  - plugins/dsh/test/client.test.js
  - plugins/dsh/test/resident-session.test.js
  - plugins/dsh/README.md
  - docs/plans/plan.md
verify: cd plugins/dsh; node test/run.mjs
done_means: 左侧 Zeus 入口每次点击 POST forceNew 并新建/打开一条 resident 会话；卡片“打开 Zeus”仍打开最近一条且不新建；新会话 attach/pin/标题 Zeus；普通 ensure 复用不变；测试覆盖 forceNew 与 pending 隔离。
user_surface: true
change_kind: feature
adr: [ADR-0035]
depends_on: [T0050]
updated: 2026-11-29
---

## 做什么

按 `docs/designs/zeus-session-per-click.md`（ADR-0035）给 `POST /api/resident/session` 增加 `forceNew`：入口每次点击跳过复用直接建新 resident 会话，卡片保持打开最近一条。

## 做完是什么样

- `session.ensure({forceNew:true})` 不读 `sessionId`、不查持久化、不参与普通 `pending` 合并，直接建会话并 attach/pin/title。
- `ensure({sessionId})` 与 `ensure({})` 语义不变。
- `routes.js` 透传布尔 `forceNew`；`service.bootstrapSession` 原样传给 `ensure`。
- 客户端入口固定 `forceNew:true`，标题“新建 Zeus 会话”；卡片“打开 Zeus”传 `false`。
- 连续点击由 `busy` 防连点；服务端不合并 `forceNew` 请求。

## 验收

- `cd plugins/dsh; node test/run.mjs` 全绿。
- 覆盖 forceNew 新建、连续两次两条、普通 ensure 复用、attach/pin/title、forceNew 不与 pending 合并、入口/卡片请求体区别。
- 真机连点两次得到两条 Zeus；卡片不新建；旧会话仍可打开。

## 评审卡

- 结论：`forceNew` 新建与卡片复用分流完成；入口标题改为“新建 Zeus 会话”，不再依赖 `latestId`；入口级双击用例断言 `{forceNew:true}`。
- 看三处：`lib/resident/session.js` 的 `run`/`ensure` 分支；`lib/resident/routes.js`/`service.js` 透传；`client.js` 的 `openZeus`/`ZeusEntry`。
- 复现：`cd plugins/dsh; node test/run.mjs`（313 tests / 312 pass / 1 skip）。
- 没碰：设计文档、账本/线程、worker、审批链、preset id。
- 偏差：无；真机连点需人验。
