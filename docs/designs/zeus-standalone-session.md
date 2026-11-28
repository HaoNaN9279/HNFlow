---
topic: zeus-standalone-session
title: Zeus 独立会话：不归属工作区、标题固定为 Zeus
status: superseded
updated: 2026-11-28
related: [ADR-0022, ADR-0024, ADR-0029, ADR-0030]
---

# Zeus 独立会话：不归属工作区、标题固定为 Zeus

> 已被 [`zeus-workspace-session.md`](zeus-workspace-session.md) 与 ADR-0030 取代（2026-11-28）：Zeus 改为 DSHWorkspace 下的普通会话，取消“不归属工作区”的方案。

## 1. 目标与非目标

目标：

- 点击 Zeus 后创建或打开一个 resident 会话，该会话不加入任何 workspace 的 `sessionIds`，侧栏工作区树里看不到它。
- 打开后直接进入会话主视图，不再出现工作区选择，也不要求“先选一个工作区才能开始”。
- 会话仍有 `cwd`，供工具、项目指令和终端使用；`cwd` 的确定规则沿用 `zeus-session-bootstrap.md`。
- 会话标题固定显示为 `Zeus`，不被首条消息或自动标题覆盖。

非目标：

- 不改 DSH 的会话存储或通用侧栏，让普通 New Session 也能不选工作区；普通会话仍要求工作区。
- 不改变 resident 的记忆、任务账本、派发、审批与 worker 边界。
- 不增加“默认目录”设置项，也不让人选 `cwd`。
- 不修改 preset id；仍是 `resident`，`Zeus` 只是显示名与标题。

## 2. 约束与已定决策

- `SessionTarget = SessionId | SubagentAddress`；`ISessions.create` 可只传 `cwd`、`sessionId`、`agentPreset`，`workspaceId` 可选。`retain`/`openSession` 不要求目标属于某个 workspace。
- `SessionSummary` 只有 `cwd?`，没有 `workspaceId`。`WorkspaceView.sessionIds` 是工作区自己的有序分组，不是会话的存在前提。
- `Workspace` 有 `detachSession(sessionId)`：把会话从该工作区的 `sessionIds` 移除，幂等，不删除会话日志。`workspaceRegistry.list()` 可取全部工作区。
- `SessionTitleService.rename(session, title)` 写入 `session/title`，`source: { kind: 'user' }`；用户标题会 pin，后续自动标题不再覆盖。`get(session)` 读取当前折叠标题。
- 实现前与目标冲突（T0045 已解决）：
  - `plugins/dsh/lib/resident/segments.js:259-298` 的 `ensureWorkspace` 会 `resolveByPath`、必要时 `create`，再 `attachSession`，工作区不可用时直接抛 `workspace-unavailable`。
  - `segments.js:182-188` 的 `create` 也会尝试 attach；`:394` 的 bootstrap 对新会话调用 `ensureWorkspace`。
  - `plugins/dsh/client.js:4376-4397` 的 `openZeus` 打开前调 `refreshResidentWorkspace`；`:4322-4329` 会创建工作区；`:4304-4311` 判成员。
- `docs/designs/zeus-session-bootstrap.md` 曾把“自动归属 cwd 对应 workspace”列为非目标/代价；本文取代该部分，其余自举规则继续有效。
- 用户 m01981 要求：会话标题改为 `Zeus`，按独立会话方案落盘。

## 3. 方案与取舍

**选用：Host 只建会话 + 主动解绑 + 固定标题。**

- 创建和复用会话都不再解析、创建或 attach 工作区。
- 打开 Zeus 时，对目标会话执行一次 `detachSession`（若它已在某个工作区），只移除分组，不动日志。
- 创建后立即用 `sessionTitle.rename(session, 'Zeus')` 固定标题；可 live 复用的会话也校正为 `Zeus`。
- 客户端始终经 `POST /api/resident/session` 取到会话 id，再 `uiWorkspace.openSession(sessionId)`；不再用 `startSession`，也不在工作区缺失时禁用入口。

被否：

- 保留自动归属，只隐藏侧栏标签：会话仍属于某个工作区，不满足“独立”。
- 每次点击新建：常驻上下文碎片化，旧会话被丢在历史里。
- 改 DSH 上游做全局 workspace-less：跨上游、范围过大；当前只需要 resident 会话不进入分组。
- 用伪工作区承载：仍然出现在工作区树，且要维护额外注册记录。

代价：

- 会话不出现在侧栏工作区树，只能从 Zeus 入口、历史或搜索进入；这是“独立”的直接代价。
- 已有会话被解绑后，若用户曾在工作区里按位置找它，位置会消失；日志与标题仍在。
- 标题固定为 `Zeus`，用户手动改名会在下一次经 Zeus 打开时被改回；接受，换取稳定识别。
- 空白会话在启动恢复时仍可能落到工作区选择；Zeus 入口本身不依赖恢复。

## 4. 当前设计

### 4.1 Host：创建与复用

`plugins/dsh/lib/resident/segments.js`：

1. 删除 `ensureWorkspace`，`create` 与 `runBootstrap` 不再调用 `workspaceRegistry.resolveByPath/create`，也不再 `attachSession`。
2. `create` 建完会话后：
   - `detachFromWorkspaces(agent.id)`：遍历 `workspaceRegistry.list()`，对 `sessionIds.includes(agent.id)` 的工作区调用 `detachSession(agent.id)`；单个失败只 `warn`，不影响会话创建。
   - `pinZeusTitle(agent.session)`。
3. `runBootstrap` 复用已有 resident 会话时：
   - live 且 `cwd` 存在：执行 `detachFromWorkspaces` 与 `pinZeusTitle`。
   - 不 live 但有合法 `cwd`：只解绑，返回原会话 id；标题在下次 live 打开时校正。
   - 新建分支在 `registry.create` 后执行 `detachFromWorkspaces` 与 `pinZeusTitle`。
4. `pinZeusTitle(session)`：
   - 取 `sessionTitle.get(session)`；标题已是 `Zeus` 则返回。
   - 调用 `sessionTitle.rename(session, 'Zeus')`；服务缺失或抛错只 `warn`，不阻断打开。
5. `workspaceRegistry` 仍然注入，只用于解绑；没有工作区时列表为空，视为成功。

`plugins/dsh/index.js:269-281` 给 `createResidentSegments` 增加：

```js
sessionTitle: () => ctx.get?.('sessionTitle'),
```

保留 `workspaces`/`workspaceRegistry` 注入，但不再用于创建或 attach。

`plugins/dsh/lib/resident/routes.js` 与 `service.js` 的 `POST /api/resident/session` 入参/出参不变；解绑与标题在 `segments.bootstrap` 内完成。

### 4.2 Client：入口

`plugins/dsh/client.js`：

- 删除 `refreshResidentWorkspace` 与 `residentWorkspaceMember` 的调用；`zeusEntryState` 只取最近 resident 会话，不再判断 workspace。
- `openZeus`：
  1. 取 `latestResidentSession(ctx)` 的 id（可能为空）。
  2. `POST /api/resident/session`，body `{ sessionId?: latestId, cwd? }`；`cwd` 取自 client catalog 的会话行，用于宿主重启后非 live 会话仍能定位目录；宿主复用/创建、解绑、设标题。
  3. 用返回的 `sessionId` 调 `uiWorkspace.openSession(sessionId)`。
  4. 失败时只报错，不再回退到 `startSession`。
- 入口按钮不再因“没有工作区”禁用；只受 resident API 可用性影响。
- 会话标题由 DSH 会话列表读取 `session/title`；客户端不另设标题状态。

### 4.3 恢复与历史

- 会话不在任何 `workspace.sessionIds` 时，`main` 仍能通过 `openSession` 显示。
- Zeus 入口每次先经 bootstrap，因此最近会话即使此前被 attach，也会在打开时解绑。
- 历史页仍按 `agentPreset === 'resident'` 找会话，不依赖工作区归属。

### 4.4 测试与文档

- `plugins/dsh/test/resident-segments.test.js`：覆盖 create/bootstrap 解绑与 rename、无 registry/title 降级、detach/rename 抛错、非 live 只解绑、并发只建一次。
- `plugins/dsh/test/client.test.js`：覆盖无工作区仍 POST 并 `openSession`、带 catalog `cwd` 复用、打开失败刷新重试、双击只 POST 一次。
- `plugins/dsh/test/resident.test.js`：仅保留既有账本/路由断言；bootstrap 不绑定 workspace 由 segments 测试覆盖。
- `plugins/dsh/README.md`：Zeus 一节改为“独立会话、不显示在工作区树、标题固定 Zeus”，并说明只能从入口/历史进入。

## 5. 未决问题

无待拍板项。已知限制：

- 未经过 Zeus 入口打开的旧 resident 会话不会被批量解绑；下次从 Zeus 打开时处理。
- 非 live 的旧会话首次打开只解绑，标题在下次 live 打开时才固定为 `Zeus`。
- 空白会话的启动恢复仍受 DSH 的 workspace 选择流程影响，Zeus 入口不受影响。
- 用户手动重命名会被下一次 Zeus 打开改回 `Zeus`；这是“固定标题”的代价。

## 6. 下一步与恢复入口

已由 T0045 实现并归档（实现 `813cda2`，归档 `9b39366`）。恢复入口：本文 §4.1/§4.2；旧自举规则见 `docs/designs/zeus-session-bootstrap.md`（除工作区归属外仍有效）。
