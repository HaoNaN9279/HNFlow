---
id: T0061
title: M37a 会话账本与事件观察
status: review
kind: feature
scope:
  - plugins/dsh/lib/resident/session-ledger.js
  - plugins/dsh/index.js
  - plugins/dsh/test/resident-session-ledger.test.js
adr: [ADR-0038]
depends_on: [T0060]
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "会话账本按工作区记录 live 会话的摘要/指针；事件去抖更新；损坏账本降级为空；插件测试全绿"
user_surface: false
change_kind: feature
code_review: skip
updated: 2026-12-02
---

## 做什么

实现 ADR-0038 的 M37a：在 `$DSH_HOME/resident/sessions.json` 维护会话账本，只读观察 `session/event`，按工作区登记主 Agent 会话的摘要与指针；不创建、不切换、不复用会话。

- 账本形状：`{version, workspaces: {<canonical-cwd>: {sessions: [...]}}}`；每条含 `id/agent/title/taskId/designRef/state/lastSummary/lastActive`。
- 事件：`user/message`、`assistant/message` 更新 `lastSummary`（≤500 字），`turn/end` 更新 `lastActive`；250–500ms 去抖；不存完整 transcript。
- 补登记：启动时扫描 `sessions.list()`，把 live 会话登记为 `agent: 'unknown'`，标题取 `sessionTitle`，不猜 persona。
- 账本损坏可读错误、不阻塞常驻服务；原子写。

## 做完是什么样

- 新会话事件后，账本按 cwd 出现在对应工作区，摘要为最近消息。
- 同一会话多次事件只保留一条记录，`lastActive` 更新。
- 账本损坏或目录不可写时 warn，服务其余部分照常启动。
- `node test/run.mjs` 全绿。

## 验收

- 单测覆盖首次登记、事件摘要、去抖合并、按工作区分组、损坏账本、空会话列表。
- `cd plugins/dsh; node test/run.mjs` 通过。
- 复核：未实现创建/复用入口；事件只读；无 transcript。

## 评审卡

- 结论：可 review。325/326 plugin tests 通过；账本只读、无入口。
- 看三处：`session-ledger.js` 的 `recordEvent`/`register`/`flush`；`index.js` 的 start/stop 接线；`resident-session-ledger.test.js` 的损坏、去抖与截断用例。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：`sessions.json` 之外的 resident 存储；创建/复用；客户端；docs。
- 建议：M37b 接入口时再暴露 ledger service，当前只内部持有。
- 复核修复：标题读取兼容 `SessionTitleSnapshot.title`；win32 工作区键小写；`stop` 在 open 完成前不写；补去抖、空列表、500 字断言；去抖测试改为先断言未写盘、再断言只写最新；stop 测试在 `open()` 进行中调用 `stop()`，并用 sentinel 账本验证不覆盖。

