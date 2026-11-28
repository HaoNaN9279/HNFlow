# ADR-0029 Zeus 会话不归属工作区且标题固定

> Superseded by ADR-0030（2026-11-28）：Zeus 会话改为归属 DSHWorkspace 的普通会话，取消“不归属工作区”的方案。

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/client.js`、`plugins/dsh/index.js`、`plugins/dsh/lib/resident/segments.js`、`plugins/dsh/README.md`、`tests/**`、M28

## 问题

T0040 的 Zeus 入口会把会话自动归到 `cwd` 对应的工作区，界面因此显示“某个工作区下的会话”。常驻 Agent 跨项目，工作区选择既不是它的语义，也不该成为打开前提；同时会话标题由首条消息自动生成，入口名字是 Zeus，会话列表却显示另一套标题。

## 决策

1. 创建与复用 resident 会话都不再 resolve/create/attach 工作区；目标会话若已在某个工作区的 `sessionIds` 中，打开时用 `Workspace.detachSession` 移除分组，只移除成员关系，不删除会话日志。
2. 会话仍有 `cwd`，沿用 `zeus-session-bootstrap` 的自动确定规则；不增加目录设置。
3. 创建或复用后调用 `sessionTitle.rename(session, 'Zeus')`，标题固定为 `Zeus`；用户标题会 pin，自动标题不再覆盖。用户手动改名会在下一次经 Zeus 打开时被改回。
4. 客户端只走宿主 `POST /api/resident/session` 再 `uiWorkspace.openSession`；不再调用 `refreshResidentWorkspace`、`workspaceExists` 或 `startSession`。
5. 不改 DSH 会话模型与通用侧栏；普通 New Session 仍要求工作区。

## 代价与被否

- 代价：会话不出现在侧栏工作区树，只能从 Zeus 入口/历史进入；旧会话位置消失；标题不可长期自定义；空白会话的启动恢复仍受 DSH 工作区流程影响。
- 被否：保留自动归属只隐藏标签（仍属于工作区）；每次点击新建（上下文碎片化）；改 DSH 上游做全局 workspace-less（范围过大）；伪工作区（仍出现在树里）。
