---
id: T0062
title: M37b Zeus 创建与复用主 Agent 会话
status: review
kind: feature
scope:
  - plugins/dsh/lib/resident/main-sessions.js
  - plugins/dsh/lib/resident/session-tool.js
  - plugins/dsh/lib/resident/session-ledger.js
  - plugins/dsh/index.js
  - plugins/dsh/README.md
  - plugins/dsh/test/resident-main-sessions.test.js
adr: [ADR-0038]
depends_on: [T0061]
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "resident_session 工具可按规则找候选、创建/打开主 Agent 会话并登记；会话用 hnflow preset 与初始 persona；账本按工作区记录；测试全绿"
user_surface: false
change_kind: feature
code_review: skip
updated: 2026-12-02
---

## 做什么

实现 ADR-0038 M37b：Zeus 通过 `resident_session` 工具查找、创建、打开 Athena/Metis/Hephaestus 主会话。

- `find`：同工作区、同 Agent、同 task/design、14 天内活跃，返回 ≤3 个候选；不自动复用。
- `create`：新目录先登记 workspace，再以 hnflow preset 建会话、attach、写初始 persona、标题 `<Agent> · <topic>`，最后写账本。
- `open`：只打开账本中活跃且 live 的主会话，重新 attach/pin，刷新账本。
- 不发送消息、不切换 UI、不替代人验收。

## 做完是什么样

- 创建后账本有该工作区、Agent、标题、task/design 指针；会话在 workspace 中。
- 同条件第二次 find 能看到候选；open 可重新挂回。
- 非法 Agent、目录不存在、缺 host 服务给可读错误。
- `node test/run.mjs` 全绿。

## 验收

- 单测覆盖 create/find/open、workspace 注册、persona、标题、账本、错误路径。
- `cd plugins/dsh; node test/run.mjs` 通过。
- 复核：未改客户端与 M37c/d/e；没有自动发消息。

## 评审卡

- 结论：可复核。339 tests / 338 pass / 1 skip。
- 看三处：`main-sessions.js` 的 create 顺序（workspace → persona → 标题 → 账本）；`session-tool.js` 的 find/create；`session-ledger.js` 的 upsert/query。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：客户端、resident 会话入口、M37c/d/e；未自动发消息。
- 偏差：`list` 按工作区只列活跃主会话；`find` 以 14 天为界；create 失败会 dispose 已建会话；persona 依赖 hnflow 投影。
- 修复：dispose 改为 await；账本写失败也 dispose/detach；补 persona 事件、workspace 创建、跨工作区、open 拒绝、缺失服务、dispose 测试。
- 建议：验收前确认目标目录已激活 HNFlow，否则 persona 投影不生效。

