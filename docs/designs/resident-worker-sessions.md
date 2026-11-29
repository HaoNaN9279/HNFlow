---
topic: resident-worker-sessions
title: Zeus worker 作为工作区普通会话
status: decided
updated: 2026-11-29
related: [ADR-0015, ADR-0017, ADR-0030, ADR-0032]
---

# Zeus worker 作为工作区普通会话

## 1. 目标与非目标

目标：

- Zeus 派发的 worker 不再是 `origin: 'subagent'` 的隐藏子会话，而是普通会话。
- 普通会话创建时就属于其 `cwd` 对应的工作区，直接出现在左侧该工作区下。
- 用户能从侧栏打开 worker、查看进度、回答问题；任务账本、审批、超时、失败唤醒语义保持不变。
- 不改 DSH 的 subagent 语义，不伪装 `origin`，不复制会话 UI。

非目标：

- 不改 Zeus resident 会话本身的归属与标题。
- 不改任务状态机、审批门禁、能力组激活权限。
- 不改 subagent 的隐藏规则；普通 worker 与 subagent 是两条不同路径。
- 不把 worker 变成 resident 的子 Agent 树成员；不再有 `parent`/`maxDepth` 自动回传。
- 不为每个 worker 新建工作区 UI；工作区解析沿用 DSH `workspaceRegistry`。

## 2. 约束与已定决策

- 当前 `plugins/dsh/lib/resident/dispatch.js:205-215` 调 `startActivation({ provider: 'spawn', parent, cwd, ... })`；DSH 在 `dsh-subagent/src/child-agent.ts:152` 固定 `origin: 'subagent'`，左侧 `ui-workspace` 的 `sessionVisible` 过滤掉它。
- 普通会话要出现在工作区树，必须同时满足：
  1. `origin` 不是 `subagent`；
  2. 会话在 `workspace.sessionIds` 中（否则进“未分组”）。
- 宿主 `SessionCreateRequest` 支持 `workspaceId` 与 `cwd` 二选一；`dsh-api-session-controller/src/commands.ts:122-160` 在传 `workspaceId` 时用 workspace 路径作 `cwd`，创建后 `workspace.attachSession(sessionId)`。
- `attachSession` 要求会话 `cwd` 严格等于工作区 `path`，不是“在其子目录下”。
- `plugins/dsh/index.js:291` 已注入 `sessions`，`dispatch` 可通过宿主 `sessions.create` 创建普通会话。
- 普通会话没有 `activation.result`；dispatch 必须自己等 idle/turn，取最终助手文本，处理超时与取消。

## 3. 方案与取舍

**候选 A：保留 subagent，改 DSH 让它显示**

改 `child-agent.ts` 的 `origin`，或给侧栏加例外。会破坏 subagent 的隐藏、归档、目录与树语义；一个插件需求改上游，代价大。否。

**候选 B：subagent 创建后再复制/镜像成普通会话**

两份会话、两份日志、两份审批，状态无法对齐。否。

**候选 C：直接用普通会话做 worker**

- 宿主 `sessions.create({ workspaceId, agentPreset })` 创建普通会话；cwd 自动等于工作区根，创建即 attach。
- 用宿主 session 控制面发 brief、等 `turn/end`、取最终文本；超时/取消走同一控制面。
- 账本继续记 `worker.sessionId`；侧栏、审批、唤醒逻辑不变。
- 代价：dispatch 的启动/结算/取消要重写；worker 不再有 subagent 自动回传。

选 C。

**工作区解析**

- 按 `task.cwd` 的 canonical path 精确匹配 `workspaceRegistry` 中的 workspace。
- 有匹配：用该 workspace 的 `workspaceId` 创建。
- 无匹配：在 `task.cwd` 注册一个新 workspace，再创建；目录不存在或不可写则 dispatch 失败，任务保持 `queued`，不静默改成未分组。
- `task.cwd` 是已有工作区子目录时，会得到一个新的独立工作区；不挂到父工作区，因为 attach 只认精确路径。这是已知代价。

## 4. 当前设计

### 4.1 创建

```text
dispatch(task):
  cwd = task.cwd
  workspace = registry.list().find(w => canonical(w.path) === canonical(cwd))
  if workspace == null:
    workspace = registry.create({ path: cwd })   // 目录必须存在且可写
  created = sessions.create({
    workspaceId: workspace.id,
    agentPreset: task.preset,
  })
  sessionId = created.sessionId
  store.updateTask(id, { status: 'running', worker: { sessionId, workspaceId: workspace.id, dispatchedAt } })
```

- 不再调用 `subagents.startActivation`，不再传 `parent`/`maxDepth`。
- `sessions.create` 已负责 `cwd = workspace.path` 与 `attachSession`；失败时 dispatch 报 `workspace-attach-failed`，任务保持 queued。
- worker 标题由会话自动标题生成；不强制改成任务名，避免和用户重命名冲突。
- 创建成功后写 `dispatch` 事件，`worker.sessionId` 仍是唯一关联键。

### 4.2 启动 brief

- 取 `ctx.agents.get(sessionId)` 的 live agent；用宿主 session 控制面的 prompt 发送 `briefPrompt(task)`。
- 记录该次 brief 的 message/turn 起点；用户之后在 worker 里插话，由宿主排队，不混入本次 brief 的结算。
- 发送失败：任务转 `failed`，写 report，释放并发位。

### 4.3 结算

- 订阅 `ctx.on('session/event')`，只看该 `sessionId`：
  - `turn/end` 且属于 brief 那一轮：取最后一条 assistant 文本；
  - `waiting-approval`：任务标记 `pendingApproval: true`，侧栏显示待批，不自动代答；
  - `error`/异常结束：任务 `failed`，写 report；
  - 正常结束：任务 `done`，写 report，`unread` 按现有规则。
- 兜底用 `sessions.wait` 等 idle，避免事件漏接；事件与 wait 只结算一次，用 task 的 `status` 与 turn 标记去重。
- 超时：调 worker 的 cancel，任务 `failed`（或按现有超时语义），释放并发位。
- 取消：用户/任务 cancel 直接 cancel worker 会话，不再 `activation.dispose`。

### 4.4 用户交互

- worker 是普通会话，用户可从侧栏打开、发消息、回答问题。
- 用户插话不改变 dispatch 的第一轮结算；若用户在 brief 未完成时取消/接管，任务按现有规则转 `blocked`/`failed`，不重复唤醒。
- 审批仍在 worker 会话里由人回答；resident 不代答。
- 任务卡片仍用 `worker.sessionId` 打开；入口不变。

### 4.5 并发与恢复

- 并发上限、30 分钟超时、重启扫描沿用现有 `dispatch` 逻辑。
- 重启后若账本 `running` 且 worker 会话仍 live，继续观察；若会话不存在，按现有 interrupted 处理，不重新派发。
- 不再持有 `activation` 句柄；改存 `worker.sessionId` 与 brief 起点。

## 5. 未决问题

无。

已知代价：

- `task.cwd` 没有对应 workspace 时会自动注册一个新工作区，侧栏可能多一个条目。
- `task.cwd` 是工作区子目录时，会话属于子目录工作区，不挂父工作区。
- 普通 worker 不再有 subagent 的父子树与自动回传；dispatch 自己承担结算。
- 用户与 brief 并发输入时，以宿主队列为准；不额外合并两轮。

## 6. 下一步与恢复入口

M33（L 任务，`kind: feature`、`user_surface: true`、`change_kind: feature`）：

- 改 `plugins/dsh/lib/resident/dispatch.js`：去掉 `startActivation`，改 `sessions.create({ workspaceId, agentPreset })`、prompt、turn 结算、cancel、超时、并发。
- 改 `plugins/dsh/lib/resident/session.js` / `index.js` 的依赖注入（`sessions` 已注入，补 workspace 解析）。
- 改 `plugins/dsh/lib/resident/routes.js`/`store.js` 的 worker 字段（如需 `workspaceId`）。
- 测试：`plugins/dsh/test/resident-dispatch.test.js` 覆盖创建即 attach、无 workspace 自动注册、brief 结算、超时、取消、并发、审批。
- 验收：Zeus 派发后左侧对应工作区立即出现 worker；点击可进入并看到对话；任务账本状态、审批、超时、失败唤醒不回归。
- 恢复入口：本文 §4.1 创建、§4.2 brief、§4.3 结算、§4.4 用户交互。
