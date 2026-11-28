# ADR-0024 Zeus 会话自举不依赖工作区选择

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/client.js`、`plugins/dsh/lib/resident/segments.js`、`plugins/dsh/lib/resident/routes.js`、`plugins/dsh/lib/resident/service.js`、`plugins/dsh/index.js`、`plugins/dsh/test/`

## 问题

ADR-0022 的 Zeus 入口在无最近 resident 会话时调用 `uiWorkspace.startSession(undefined, { agentPreset: 'resident' })`。DSH 的 `startSession` 必须解析出一个 workspace；解析不到就清空主视图或报 `draft.workspaceRequired`，入口还因此被 `workspaceExists` 禁用。

常驻 Agent 在设计上跨项目：记忆在 `$DSH_HOME/resident/`，任务执行时才使用具体项目的 `cwd`。强制先选工作区既不符合常驻语义，也让首次使用多一步无意义的选择。

## 决策

1. 新增宿主自举接口 `POST /api/resident/session`，用 `agents.create` 直接创建 `agentPreset: 'resident'` 的会话，`meta.cwd` 自动取请求里的绝对路径、已有会话的 `cwd`、`$DSH_HOME/resident` 或用户主目录；不绑定工作区，不归档旧段。
2. Zeus 入口在无最近 resident 会话时调用该接口，拿到 `sessionId` 后 `uiWorkspace.openSession(sessionId)`；不再调用 `startSession`，不再按 `workspaceExists` 禁用。
3. 入口保留“有最近 resident 会话直接打开”的行为；并发点击共享一个创建 Promise，避免重复会话。
4. 不默认 `attachSession`。Zeus 会话可以不出现在侧栏工作区列表；需要侧栏可见时再显式 attach。
5. 普通 New Session、worker 与会话模型不改；完全 workspace-less 的 DSH 会话不在本决策范围。
6. 本 ADR 取代 ADR-0022 第 2 条中的 `startSession` 自举与第 4 条中的工作区禁用；ADR-0022 的入口位置、SOUL.md、显示名与 preset id 继续有效。

## 代价与被否

- Zeus 会话不绑定工作区时，侧栏工作区列表看不到，只能从 Zeus 入口或历史进入；接受。
- 新增一个 host route 与建会话路径，客户端与宿主各多一段错误处理；比改 DSH 会话模型小得多。
- 被否：自动选最近工作区（仍把全局 Agent 塞进项目）、只隐藏选择器（入口仍被禁用）、每次点击新建（上下文碎片化）、改 DSH 上游做 workspace-less（范围过大）、默认 attach 到某个项目（隐藏的项目耦合）。
