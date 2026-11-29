---
id: T0050
title: M33 Zeus worker 作为工作区普通会话
status: review
kind: feature
scope:
  - plugins/dsh/lib/resident/dispatch.js
  - plugins/dsh/lib/resident/store.js
  - plugins/dsh/lib/resident/routes.js
  - plugins/dsh/index.js
  - plugins/dsh/test/resident.test.js
  - plugins/dsh/README.md
verify: cd plugins/dsh; node test/run.mjs
done_means: dispatch 按 task.cwd 匹配/创建 workspace，用 agents.create 建普通会话并 attach；brief 经 followup 发出、按 session/event 的 turn/end 结算；审批暂停超时；超时与取消释放并发位；worker 出现在工作区树。
user_surface: true
change_kind: feature
adr: [ADR-0033, ADR-0034]
depends_on: [T0047, T0048]
updated: 2026-11-29
---

## 做什么

按 `docs/designs/resident-worker-sessions.md`（ADR-0034）把 worker 从 subagent 改成工作区普通会话：解析/创建工作区，`agents.create` 以工作区根为 cwd 建会话，`workspace.attachSession` 挂到工作区；`agent.followup` 发 brief；订阅 `session/event`，按 brief 那一轮的 `turn/end` 结算；超时、取消、并发与唤醒保持原语义。

## 做完是什么样

- dispatch 不再调用 `subagents.startActivation`，也不再依赖 `sessions.prompt/wait/cancel`。
- worker 创建后 attach 到 `task.cwd` 对应工作区；无匹配工作区时按该目录注册，失败保持 queued 并报 `workspace-*`。
- 订阅先于 `followup`；账本记录 `briefSeq`，只结算 brief 那一轮。
- `assistant/message` 收集该轮文本；`turn/end` 正常结束写 done，异常写 failed，取消写 cancelled/blocked。
- `approval/asked` 暂停超时并标记 `pendingApproval`；`approval/decided` 清空后恢复。
- 超时调 `agent.cancel({kind:'parent'})` 并写 blocked；用户取消调 `agent.cancel({kind:'user'})`；`finish` 不进 `serial`，只结算一次。
- 重启时 live 且有 `briefSeq` 的 worker 回放事件；否则标 blocked + interrupted。
- 消息工厂用插件本地 `capability/lib/messages.js` 的 `createUserMessage`；打包版 DSH 不向插件暴露 `@deepseek-ai/dsh-llm`，派发不得动态导入它。

## 验收

- `cd plugins/dsh; node test/run.mjs` 全绿（309 tests / 308 pass / 1 skip）。
- 覆盖创建即 attach、无工作区自动注册、brief 结算、审批暂停超时、超时、取消、并发、attach 失败清理、重启已结束 turn、缺 Agent registry、brief 失败。
- 真机：Zeus 派发后左侧对应工作区出现 worker；打开能看到对话；审批与超时唤醒不回归。

## 评审卡

- 结论：按 ADR-0034 重写完成；复核 P1（重启时审批未决被误算超时）已修，补重启审批测试。真机发现打包版 DSH 不暴露 `@deepseek-ai/dsh-llm`，已改为本地消息工厂并补回归测试。
- 看三处：`dispatch.js` 的 `createWorker`/`finish`/`handleEvent`；`index.js` 的 `loadUserMessage` 与 `session/event` 订阅；`resident.test.js` 的 fake Agent 事件总线。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：设计文档、任务状态机、审批链、能力组规则、Zeus 入口。
- 偏差：`agents.create` 与 `workspace.attachSession` 为宿主接口，真机 attach 与侧栏显示待验；`turn/end` 的 `interrupted/forked` 归 failed。
