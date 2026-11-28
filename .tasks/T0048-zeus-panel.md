---
id: T0048
title: M31 任意会话的 Zeus 进度侧栏
status: review
updated: 2026-11-28
kind: feature
scope:
  - plugins/dsh/lib/resident/observer.js
  - plugins/dsh/lib/resident/dispatch.js
  - plugins/dsh/lib/resident/store.js
  - plugins/dsh/test/resident.test.js
  - plugins/dsh/index.js
  - plugins/dsh/client.js
  - plugins/dsh/README.md
  - plugins/dsh/test/resident-observer.test.js
  - plugins/dsh/test/client.test.js
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 任意会话的右侧 Zeus 页显示账本任务、进度与最近消息；只同步任务关联的 worker/常驻会话；resident 会话可回复，其他会话只读；测试全绿
user_surface: true
change_kind: feature
code_review: skip
adr: [ADR-0032]
depends_on: [T0047]
---
## 做什么

订阅宿主 `session/event`，把任务关联会话的最后一条用户/助手文本与 turn 状态写入账本；把右侧“任务”页改为所有会话可见的“Zeus”页。

## 做完是什么样

- 账本任务有 `chat.lastUser`、`chat.lastAssistant`、`chat.lastEventType`、`chat.updatedAt` 与 `progress.phase`、`progress.running`、`progress.turn`、`progress.lastEventAt`；文本截断 500 字。
- 只处理账本中 `worker.sessionId` 或 `residentSessionId` 对应的 live 会话；其他会话事件忽略。
- 右栏 tab 在任意会话显示；非 resident 会话可看不可回复，resident 会话显示回复框。
- 启动时对 live 任务会话做一次回填；每会话 250–500ms 去抖，失败只告警。
- 不复制 transcript，不新增 SSE 或任务状态机。

## 验收

- `cd plugins/dsh; node test/run.mjs` 全绿。
- 测试覆盖消息截断、turn 状态、residentSessionId 匹配、ownEvents 回填。

## 评审卡

- 结论：可 review（review-t0048 两轮，最终 PASS）；301 tests / 300 pass / 0 fail / 1 skip。
- 看三处：`lib/resident/observer.js` 的 worker/resident 分流与稀疏 patch；`dispatch.js` 的 `finalizeTask` 原子结算；`client.js` 的 Zeus 页只读/回复门控。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 偏差：去抖是单一全局 350ms，不是设计写的每会话 250–500ms；未知会话仍在 handle 缓冲、`openZeus` 禁用时无反馈、多模态只记 text；均未阻塞。
- 没碰：M30b 多会话 hub、任务状态机、SSE/新端点。
