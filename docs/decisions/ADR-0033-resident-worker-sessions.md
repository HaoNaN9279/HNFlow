# ADR-0033 Zeus worker 改为工作区普通会话

- 状态：Superseded by ADR-0034（控制面部分；worker 普通会话目标保留） ｜ 日期：2026-11-29 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/lib/resident/dispatch.js`、`session.js`、`routes.js`、`store.js`、`plugins/dsh/test/**`、`plugins/dsh/README.md`、M33
- 落点：`docs/designs/resident-worker-sessions.md`
- 关联：ADR-0015（resident 并入插件）、ADR-0017（worker 可见可打开）、ADR-0030（Zeus 普通会话）、ADR-0032（侧栏同步）
- 后续修正：ADR-0034 取代本文第 1、3 条；worker 仍改为普通会话，但控制面改为 `agents.create` + `workspace.attachSession` + `followup` + session 事件，不再使用 `sessions.create/prompt/wait/cancel`。

## 问题

Zeus 派发的 worker 走 `subagents.startActivation({ provider: 'spawn', ... })`。DSH 在 `child-agent.ts` 固定写 `origin: 'subagent'`，左侧 `ui-workspace` 的 `sessionVisible` 过滤该 origin；即使用户能从侧栏卡片跳转，worker 也不会出现在工作区会话列表里。用户要求 worker 创建后直接属于其所在工作区。

## 决策

1. worker 不再用 subagent 路径，改由宿主 `sessions.create({ workspaceId, agentPreset })` 创建普通会话；创建时 DSH 用 workspace 路径作 `cwd` 并自动 `attachSession`。
2. 按 `task.cwd` 的 canonical path 精确匹配已注册 workspace；没有匹配时在 `task.cwd` 注册新工作区；目录不存在或不可写则 dispatch 失败，任务保持 `queued`。
3. dispatch 自己发 brief、等 `turn/end`/idle、取最终助手文本、处理审批/超时/取消；不再依赖 `activation.result` 与 `activation.dispose`。
4. 账本继续用 `worker.sessionId` 关联；新增 `workspaceId` 仅作展示/恢复，不新增任务状态。
5. 不改 DSH 的 subagent `origin`、侧栏过滤或 `attachSession` 精确路径规则。

## 代价与被否

- 代价：dispatch 启动/结算/取消重写；worker 不再有 subagent 父子树与自动回传；`task.cwd` 无工作区时会自动多一个侧栏工作区；子目录任务会得到独立工作区，不挂父工作区；用户与 brief 并发输入由宿主队列决定。
- 被否：改 DSH 让 subagent 显示（破坏隐藏/归档/树语义）；subagent 后复制成普通会话（双份状态）；只改 `origin` 字段（会话 header 不可变，且会污染 subagent 目录）；接受“未分组”（用户明确要求属于工作区）。
