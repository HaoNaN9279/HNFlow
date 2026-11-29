# ADR-0034 Zeus worker 控制面改为 agents.create + 会话事件

- 状态：已接受 ｜ 日期：2026-11-29 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/lib/resident/dispatch.js`、`index.js`、`session.js`、`store.js`、`plugins/dsh/test/resident.test.js`、`plugins/dsh/README.md`、M33
- 落点：`docs/designs/resident-worker-sessions.md`
- 关联：ADR-0033（被本文取代控制面部分）、ADR-0017（worker 可见可打开）、ADR-0030（Zeus 普通会话）、ADR-0032（侧栏同步）

## 问题

ADR-0033 假设插件可通过 `sessions.create({ workspaceId, agentPreset })`、`sessions.prompt`、`sessions.wait`、`sessions.cancel` 控制 worker。T0050 证明该控制面不存在：`ctx.get('sessions')` 是 `SessionStore`，`create()` 只返回 `Session`；没有 `prompt/wait/cancel`，也没有 `input-required`/`session/wait`/`output.records`。按该假设写的 dispatch 在 prompt 抛错时 1 秒内不返回，任务永久 `running`；且 `settle()` 在 `serial()` 内再次进入 `serial()`，自锁。304 个测试只证明伪造 seam 自洽。

## 决策

1. worker 仍改为工作区普通会话，但创建走 `agents.create({ sessionId, meta: { cwd: workspace.path, agentPreset: task.preset }, setup: mount(preset) })`，再 `workspace.attachSession(agent.id)`；不使用 `sessions.create`。
2. brief 用 `agent.followup(createUserMessage(...))` 发送；发送前先订阅 `session/event`，记录 `worker.briefSeq`。
3. 结算以 brief 那一轮 `turn/end` 为准；报告从同 turn 的 `assistant/message` 提取。`whenIdle()` 不标识单条消息，不作为结算信号。
4. 审批用 session 事件 `approval/asked` / `approval/decided` 控制 `pendingApproval`；审批期间暂停总超时，审批清空后按剩余时间恢复。
5. 取消/超时用 `agent.cancel({ kind: 'user' | 'parent' })`；会话保留，供用户查看。
6. `finish()` 移出 `serial()`；用 `active` slot 的 `settled` 标记与 `store.finalizeTask` 的 CAS 保证只结算一次。`dispatch` 内不 `await finish` 再进 `serial`。
7. worker 不再有 subagent 父子树与自动回传；账本继续用 `worker.sessionId`，新增 `briefSeq`/`turn` 供恢复。

## 代价与被否

- 代价：dispatch 启动/结算/取消重写；`index.js` 需注入 `agentPresets`、`agentDefaultModel`、`loadUserMessage` 与 `session/event` 订阅；重启恢复要回放已结束 turn；`session.snapshotEvents()` 是 deprecated 但仍用于恢复读取。
- 被否：继续用 `sessions.prompt/wait/cancel`（API 不存在）；用 `whenIdle()` 结算（不标识消息，用户插话会串轮）；保留 subagent（worker 不进工作区树）；只改 `origin`（header 不可变，污染 subagent 语义）。
