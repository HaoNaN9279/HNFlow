---
topic: resident-worker-sessions
title: Zeus worker 作为工作区普通会话
status: decided
updated: 2026-11-29
related: [ADR-0015, ADR-0017, ADR-0030, ADR-0032, ADR-0034]
---

# Zeus worker 作为工作区普通会话

## 1. 目标与非目标

目标：

- Zeus 派发的 worker 不再是 `origin: 'subagent'` 的隐藏子会话，而是普通会话。
- 普通会话创建时以工作区根为 `cwd`，并 attach 到该工作区，直接出现在左侧工作区下。
- 用户能从侧栏打开 worker、查看进度、回答问题；任务账本、审批、超时、失败唤醒语义保持不变。
- 不改 DSH 的 subagent 语义，不伪装 `origin`，不复制会话 UI。

非目标：

- 不改 Zeus resident 会话本身的归属与标题。
- 不改任务状态机、审批门禁、能力组激活权限。
- 不改 subagent 的隐藏规则；普通 worker 与 subagent 是两条不同路径。
- 不把 worker 变成 resident 的子 Agent 树成员；不再有 `parent`/`maxDepth` 自动回传。
- 不为每个 worker 新建工作区 UI；工作区解析沿用 DSH `workspaceRegistry`。
- 不要求 DSH 提供 session RPC；不使用不存在的 `sessions.prompt/wait/cancel`。

## 2. 约束与已定决策

- T0050 已证明：`ctx.get('sessions')` 是 `SessionStore`；`sessions.create()` 只返回 `Session`，没有 `prompt`/`wait`/`cancel`，也没有 `input-required`、`session/wait`、`output.records`。原设计 §4.1–§4.3 的会话控制面不成立。
- 普通会话要出现在工作区树，必须同时满足：
  1. `origin` 不是 `subagent`；
  2. 会话在 `workspace.sessionIds` 中（否则进“未分组”）。
- `agents.create` 返回 agent 句柄，句柄有 `agent.session`、`agent.followup()`、`agent.cancel()`、`agent.whenIdle()`；`meta` 支持 `cwd` 与 `agentPreset`，**没有** `workspaceId`。
- `workspace.attachSession(sessionId)` 要求会话 header 的 `cwd` 严格等于工作区 `path`；不是“在其子目录下”。因此必须先用工作区根作 `cwd` 创建，再 attach。
- `agent.followup(message)` 是给空闲 Agent 开新 turn 的 seam；`agent.whenIdle()` 等的是整个 Agent 静默，**不标识某条消息的结算**，不能作为 brief 的结算信号。
- 会话事件可区分本轮：`turn/start`、`turn/end`、`assistant/message` 都带 `turn`；审批是 `approval/asked` / `approval/decided` 两个 session 事件。
- `plugins/dsh/index.js` 已有 `loadUserMessage`，可注入 `createUserMessage`；`session.js` 已有 `agents.create` + `workspace.attachSession` + `pinSession` 的写法，可抽公共 helper。

## 3. 方案与取舍

**候选 A：保留 subagent，改 DSH 让它显示**

改 `child-agent.ts` 的 `origin`，或给侧栏加例外。会破坏 subagent 的隐藏、归档、目录与树语义；一个插件需求改上游，代价大。否。

**候选 B：subagent 创建后再复制/镜像成普通会话**

两份会话、两份日志、两份审批，状态无法对齐。否。

**候选 C：用 `agents.create` 创建普通会话，attach 到工作区**

- `agents.create` 以工作区根为 `cwd` 创建普通 Agent 会话，`setup` 挂载 `task.preset`。
- 创建后 `workspace.attachSession(agent.id)`，会话进入工作区树，不再走 subagent。
- 用 `agent.followup()` 发 brief，用 `session/event` 的 `turn/end` 结算，用 `agent.cancel()` 取消。
- 账本继续记 `worker.sessionId`；侧栏、审批、唤醒逻辑不变。
- 代价：dispatch 的启动/结算/取消要重写；worker 不再有 subagent 自动回传。

选 C。

**工作区解析**

- 按 `task.cwd` 的 canonical path 精确匹配 `workspaceRegistry` 中的 workspace。
- 有匹配：用该 workspace 的根目录创建会话。
- 无匹配：在 `task.cwd` 注册一个新 workspace，再创建；目录不存在或不可写则 dispatch 失败，任务保持 `queued`，不静默改成未分组。
- `task.cwd` 是已有工作区子目录时，会得到一个新的独立工作区；不挂到父工作区，因为 attach 只认精确路径。这是已知代价。

## 4. 当前设计

### 4.1 创建

```text
dispatch(task):
  cwd = canonical(task.cwd)
  workspace = registry.list().find(w => canonical(w.path) === cwd)
  if workspace == null:
    assert directory exists and writable
    workspace = registry.create({ path: task.cwd })
  handle = agents.create({
    sessionId: `session-${randomUUID()}`,
    agentOptions: defaultModelSelection,
    meta: { cwd: workspace.path, agentPreset: task.preset },
    setup: (agentCtx) => agentPresets.mount(agentCtx, task.preset),
  })
  await workspace.attachSession(handle.agent.id)
  store.updateTask(id, {
    status: 'running',
    worker: { sessionId: handle.agent.id, workspaceId: workspace.id, dispatchedAt },
    pendingApproval: false,
  })
```

- 不再调用 `subagents.startActivation`，不再传 `parent`/`maxDepth`。
- `cwd` 必须是 `workspace.path`，不是 `task.cwd` 的子目录形态；两者在 canonical 后相等。
- `attachSession` 失败：`await handle.dispose()`，任务保持 `queued`，报 `workspace-attach-failed`；不留孤儿会话。
- 创建或 attach 失败不写 `worker.sessionId`，不占用并发位。
- 可选：把 `session.js` 的 `agents.create` 逻辑抽成 `createAgentSession({ cwd, preset })`，Zeus 与 worker 共用；不改变 Zeus 行为。

### 4.2 发送 brief

```text
subscribe(sessionId, handler)  // 必须在 followup 之前
startSeq = agent.session.seq
agent.followup(createUserMessage({
  content: [{ type: 'text', text: briefPrompt(task) }],
  source: { kind: 'user' },
}))
store.updateTask(id, { worker: { ..., briefSeq: startSeq } })
```

- `followup` 是唯一能可靠唤醒空闲 Agent 的入口；`inject` 可能等不到 step。
- 订阅在 `followup` 之前建立，避免错过第一轮 `turn/start`。
- `startSeq` 写入 `worker.briefSeq`，用于重启恢复与事件过滤。
- 发送失败：`finish(id, failure)`，任务 `failed`，释放并发位；不回头进 `serial`。

### 4.3 结算

订阅 `session/event`，只看 `session.id === worker.sessionId`：

- `turn/start`：记录 `worker.turn = event.data.turn`。
- `assistant/message`：按 `turn` 收集文本；用现有 `messageText()` 提取，取该 turn 最后一条非空文本。
- `turn/end`：只处理 brief 那一轮（`event.data.turn === worker.turn`，且 `event.seq > briefSeq`）：
  - `reason.kind` 为正常结束：`done`，report 取该 turn 最后一条助手文本；无文本则 `worker finished`。
  - `reason.kind` 为错误/异常：`failed`，report 写错误摘要。
  - `reason.kind` 为取消：按 `cancelled`/`blocked` 处理。
- `approval/asked`：`pendingApproval: true`，phase `waiting-approval`；把 `approval.id` 加入 `approvals`。
- `approval/decided`：从 `approvals` 删除；为空时 `pendingApproval: false`，phase `running`。

**不用 `whenIdle()` 结算。** 它等整个 Agent 静默，用户插话会延长，且不能标识 brief 那一轮。`whenIdle()` 只用于取消/关闭后的收敛等待。

### 4.4 用户交互

- worker 是普通会话，用户可从侧栏打开、发消息、回答问题。
- 用户在 brief 未完成时插话：由宿主队列处理；dispatch 仍以 brief 那一轮 `turn/end` 结算，不把后续轮次算进报告。
- 用户取消/接管：`agent.cancel({ kind: 'user' })`；任务按现有规则转 `cancelled`/`blocked`，不重复唤醒。
- 审批仍在 worker 会话里由人回答；resident 不代答；`approval/asked` 只更新任务卡，不改变审批链。
- 任务卡片仍用 `worker.sessionId` 打开；入口不变。

### 4.5 超时、取消与并发

- 超时计时从 dispatch 开始；`approval/asked` 出现时暂停，`approvals` 清空后按剩余时间恢复。
- 超时：`agent.cancel({ kind: 'parent' })`，任务 `blocked`，report `worker timed out`；会话保留供查看。
- 用户取消：`agent.cancel({ kind: 'user' })`，任务 `cancelled`，释放并发位；不删除会话。
- 取消/超时都走 `finish()`；`finish()` 不进 `serial()`，避免 `dispatch` 内 `await finish` 造成死锁。
- 并发上限沿用现有 `maxParallel`；`running` 计数只在创建成功后增加，失败不占位。

### 4.6 防死锁与只结算一次

```text
finish(id, outcome):
  slot = active.get(id)
  if slot == null or slot.settled: return
  slot.settled = true
  active.delete(id)
  clearTimeout(slot.timer)
  store.finalizeTask(id, outcome)  // CAS；已取消/已结算则放弃
```

- `serial()` 只串行 dispatch/cancel/recover 的“创建与状态转换”，不包 `finish()`。
- `dispatch` 内 brief 失败时 `return finish(...)`，不 `await` 再进 `serial`。
- 所有结算入口（事件、超时、取消、重启）共享 `active` slot 与 `finalizeTask` 的 CAS，保证只写一次。
- `settle` 里不再调用任何会重新进入 `serial()` 的函数。

### 4.7 重启恢复

- 账本 `running` 且有 `worker.sessionId`：
  - `agents.get(sessionId)` 仍 live：重新订阅事件；从 `briefSeq` 回放。若 brief turn 已结束，直接取该 turn 的 assistant 文本结算；否则继续等。
  - 不 live：标 `blocked`，写 `worker lost on restart`，不重新派发。
- 有 `pendingApproval: true`：重启后先不启动超时；等 `approval/decided` 后按剩余时间恢复；剩余时间无法精确恢复时按完整超时重新计。
- 没有 `briefSeq` 的旧任务：标 `blocked`，不猜结算。

## 5. 未决问题

无。

已知代价：

- `task.cwd` 没有对应 workspace 时会自动注册一个新工作区，侧栏可能多一个条目。
- `task.cwd` 是工作区子目录时，会话属于子目录工作区，不挂父工作区。
- 普通 worker 不再有 subagent 的父子树与自动回传；dispatch 自己承担结算。
- 用户与 brief 并发输入时，以宿主队列为准；不额外合并两轮。
- `session.snapshotEvents()` 在 DSH 标记为 deprecated；重启恢复读取已结束 turn 时仍会用到，正常路径只用事件流。

## 6. 下一步与恢复入口

M33（L 任务，`kind: feature`、`user_surface: true`、`change_kind: feature`）：

- 改 `plugins/dsh/lib/resident/dispatch.js`：删除 `sessions` 控制面与 `waitForWorker`；改 `agents.create` + `workspace.attachSession` + `followup` + `session/event` + `agent.cancel`；`finish()` 移出 `serial`。
- 改 `plugins/dsh/index.js`：给 dispatch 注入 `agentPresets`、`agentDefaultModel`、`loadUserMessage`、`session/event` 订阅适配器。
- 改 `plugins/dsh/lib/resident/session.js`：抽 `createAgentSession` 共用工厂（可选，若不抽则 dispatch 复制同等逻辑）。
- 改 `plugins/dsh/lib/resident/store.js`：`worker` 增加 `briefSeq`/`turn`，`finalizeTask` 继续用 CAS。
- 改 `plugins/dsh/lib/resident/routes.js`：错误码映射；不新增 session RPC。
- 测试：`plugins/dsh/test/resident.test.js` 覆盖创建即 attach、无 workspace 自动注册、brief 结算、审批暂停超时、超时、取消、并发、重启已结束 turn、brief 失败 1 秒内返回、serial 内不 await finish。
- 验收：Zeus 派发后左侧对应工作区立即出现 worker；点击可进入并看到对话；任务账本状态、审批、超时、失败唤醒不回归。
- 恢复入口：本文 §4.1 创建、§4.2 brief、§4.3 结算、§4.4 用户交互、§4.6 防死锁。
