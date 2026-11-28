---
topic: zeus-session-bootstrap
title: Zeus 会话自举：不依赖工作区选择
status: implemented
updated: 2026-11-28
related: [ADR-0022, ADR-0024, ADR-0029, ADR-0015]
---

# Zeus 会话自举：不依赖工作区选择

> 后续修正（2026-11-28）：Zeus 会话的归属先后由 [`zeus-standalone-session.md`](zeus-standalone-session.md)（不归属工作区，ADR-0029）与 [`zeus-workspace-session.md`](zeus-workspace-session.md)（归属 DSHWorkspace，ADR-0030）改写。本文 §1「不把 Zeus 会话做成 workspace-less」不再生效；自举、`cwd` 与 `openSession` 规则仍有效。

## 1. 目标与非目标

目标：

- 没有任何工作区、也没有历史 resident 会话时，点击 Zeus 仍能直接打开一个可对话的常驻会话。
- 不出现工作区选择器，不因“没有可用工作区”禁用入口。
- 有最近 resident 会话时继续直接打开，不重复创建。
- 会话仍有 `cwd`，供工具使用；`cwd` 自动确定，不让人选。

非目标：

- 不做 workspace-less 的 DSH 会话模型；普通 New Session 仍要求工作区。
- 不改变 resident 的记忆、任务账本、派发与审批边界。
- 不把 Zeus 会话做成 workspace-less：会话自动归属 `cwd` 对应的 workspace（不存在则创建），普通 New Session 仍要求工作区。
- 不增加“选择默认目录”的设置项或配置项。

## 2. 约束与已定决策

- ADR-0015/0017/0022 已定 resident 独立存储、worker 边界、Zeus 入口与 SOUL；preset id 保持 `resident`。
- resident 跨项目；记忆在 `$DSH_HOME/resident/`（D0012），任务执行用各自 worker 的 `cwd`（D0008）。
- DSH `workspace-navigation.ts:337-358` 的 `startSession` 必须解析出 workspace；解析不到时 `clearMain()` 或报 `draft.workspaceRequired`。
- 当前客户端 `plugins/dsh/client.js:4256-4297` 的 `workspaceExists` 在没有工作区时禁用 Zeus；`openZeus`（`client.js:4306-4312`）用 `startSession(undefined, { agentPreset: 'resident' })`。
- `plugins/dsh/lib/resident/segments.js:132-137` 已经用 `agents.create({ sessionId, meta: { cwd, agentPreset: 'resident' }, setup: mount('resident') })` 创建常驻会话；`segments.js:149-153` 的 `attachSession` 是可选的。
- `workspace-navigation.ts:293` 的 `openSession(target)` 只替换主视图，不要求目标会话属于某个工作区。
- 插件已有 host fetch route（`plugins/dsh/lib/resident/routes.js`），不需要构建步骤，也不需要改 DSH 上游。
- 用户 m01350 同意本方案。

## 3. 方案与取舍

**选用：宿主自举会话 + 客户端直接打开。**

- 新增一个只创建/复用 resident 会话的 host route。
- 客户端没有最近会话时调用该 route，拿到 `sessionId` 后 `uiWorkspace.openSession(sessionId)`。
- 不再调用 `startSession`，因此不进入空白会话的 hero，也不触发工作区选择。

被否：

- `startSession` 配合自动选一个最近工作区：仍要把常驻 Agent 塞进项目工作区，且没有工作区时仍失败。
- 只隐藏工作区选择器：入口仍被 `workspaceExists` 禁用，治标不治本。
- 改 DSH 会话模型做完全 workspace-less：跨上游、范围过大；当前只需要去掉“选择”，不需要去掉 `cwd`。
- 每次点击都新建：常驻上下文会碎片化；已有最近会话时应复用。

代价：Zeus 会话会进入 `cwd` 对应的工作区列表；若目录没有 workspace，会自动创建一个。这样会话能直接使用 composer，但会在侧栏留下一个工作区。接受；不把会话绑定到无关项目。

## 4. 当前设计

### 4.1 宿主：bootstrap 接口

`plugins/dsh/lib/resident/segments.js` 增加 `bootstrap({ sessionId?, cwd? })`：

1. 若 `sessionId` 存在且 `agents.get(sessionId)` 返回的会话 `agentPreset === 'resident'` 且该会话的 `cwd` 仍存在，则复用它，并确保其归属 `cwd` 对应 workspace；返回 `{ sessionId, created: false, cwd }`。
2. 否则创建新会话：
   - `cwd` 优先取请求里存在的绝对路径；其次取传入 `sessionId` 对应会话的 `cwd`；再次取 `residentDir`（确保目录存在）；最后取 `os.homedir()`。
   - 不创建请求里不存在的任意目录；`residentDir` 不存在时才 `mkdir -p`。
   - 模型选择沿用 `segments.js` 的 `agentDefaultModel.currentSelection()` 与 `agentOptions` getter。
   - `sessionId = session-${randomUUID()}`，`meta: { cwd, agentPreset: 'resident' }`，`setup: mount('resident')`。
   - `workspaceRegistry.resolveByPath(cwd)`；缺失则 `create(cwd)`，再 `attachSession(sessionId)`。不写段种子，不归档旧段。
3. 同一个进程内只允许一个 bootstrap 在飞；并发点击共享同一个 Promise，避免两个入口点击创建两个会话。

`plugins/dsh/lib/resident/service.js` 增加 `bootstrapSession(input)` 透传；`plugins/dsh/index.js` 注入 `residentDir`、`defaultCwd` 与 `workspaceRegistry`。

### 4.2 宿主：路由

`plugins/dsh/lib/resident/routes.js` 增加：

- `POST /api/resident/session`
- body 可选：`{ sessionId?: string, cwd?: string }`
- 成功：`{ ok: true, sessionId, created, cwd }`
- 错误：`invalid-json`、`cwd-invalid`、`model-unavailable`、`session-failed`；不返回工作区相关错误。

### 4.3 客户端：入口

- `zeusEntryState` 去掉 `workspaceExists` 判断；只要求 `uiWorkspace.openSession` 存在。缺失时按钮禁用，原因改为“宿主不支持打开会话”。
- `openZeus` 改为 async：
  1. 从 `sessions.list` 取 `agentPreset === 'resident'` 且 `updatedAt` 最大的会话；若该会话已归属 workspace，直接 `openSession(id)`，结束。
  2. 若有最近会话但未归属，带 `{ sessionId, cwd }` POST `/api/resident/session`，由宿主补齐归属。
  3. 若无最近会话，POST `{}`，由宿主创建并归属。
  4. 成功后刷新 workspace/session 快照，再 `openSession(result.sessionId)`；不调用 `startSession`/`clearMain`，不选工作区。
- `ZeusEntry` 增加本地 `creating` 状态：请求期间按钮 disabled，`title` 显示“正在创建常驻会话”；失败后恢复可点，`title` 显示“创建失败，点击重试”。不弹全局 toast。
- 双击只发一个请求；成功后以打开的会话为准。

### 4.4 界面与 `cwd`

- 工作区选择器属于空白会话 hero；自举会话直接进入 Conversation，不经过 hero，因此不出现选择器。
- 会话归属 `cwd` 对应 workspace 后，`openSession` 的 composer 可直接使用；不再依赖空白 hero。
- `cwd` 只影响工具默认目录与文件操作，不等于 workspace；不显示成“当前工作区”。
- 普通 New Session、worker 会话、已有 resident 会话的标题与 `agentPreset` 都不改。

### 4.5 失败与边界

- route 不可用或创建失败：按钮恢复，保留当前主视图，不降级到 `startSession`（否则又把选择器带回来）。
- 没有默认模型：route 返回 `model-unavailable`，不创建半成品会话。
- 没有 `uiWorkspace.openSession`：入口禁用，不创建会话，避免创建后打不开。
- 多个 resident 会话：仍只打开最近一个；不合并、不迁移。
- 零工作区：可以创建；宿主会为 `cwd` 创建 workspace 并归属，会话随后出现在该工作区列表。
- 完全 workspace-less 的 DSH 会话：不在本任务范围。

### 4.6 验证

- 客户端单测：
  - 无工作区时 `zeusEntryState` 仍可用。
  - 有最近 resident 会话：只调 `openSession`，不发 POST。
  - 无最近会话：POST `/api/resident/session` 后 `openSession`。
  - 请求失败后按钮恢复。
  - 连续点击只发一次请求。
- 宿主单测：
  - `bootstrap` 创建 `agentPreset: 'resident'`、`meta.cwd` 正确的会话。
  - 传入已存在的 resident `sessionId` 时返回 `created: false`，不新建。
  - `cwd` 非法时不创建；无默认模型时报错。
  - 新建/复用都会确保 workspace 存在并 `attachSession`；没有 registry 时报 `workspace-unavailable`。
- 手动：删掉所有工作区后点 Zeus，直接进入会话；有最近会话时直接打开；检查会话头部不出现工作区选择器。
- 命令：`cd plugins/dsh; node test/run.mjs`。

### 4.7 影响面与任务

- `plugins/dsh/client.js`：入口状态、`openZeus`、`creating` 状态。
- `plugins/dsh/lib/resident/segments.js`：`bootstrap` 与共享的建会话辅助。
- `plugins/dsh/lib/resident/routes.js`、`service.js`、`index.js`：route 与依赖注入。
- `plugins/dsh/test/client.test.js`、resident 相关测试；`plugins/dsh/README.md`。
- 一个 M 契约：`kind: feature`、`scope: plugins/dsh/**`、`user_surface: true`、`change_kind: feature`；预计 6–8 个文件。
- 无提示词变更，不增加常驻 token；只增加一次 HTTP 与建会话逻辑。

## 5. 未决问题

无。以下已定：

- 会话自动归属 `cwd` 对应 workspace；侧栏会出现该工作区，接受。
- `cwd` 默认 `$DSH_HOME/resident`，取不到则用户主目录；不让用户选。
- 不自动新建第二个 resident 会话；已有最近会话优先复用；旧会话 cwd 失效时新建。

## 6. 下一步与恢复入口

M23/T0040 已实现并归档（实现 `3e64a14`、`a603b13`，归档 `d5c3b2b`）：

- 宿主 `bootstrap` 创建或复用 resident 会话，并在 `cwd` 对应 workspace 上 `attachSession`；客户端 `openZeus` 先刷新、必要时 POST 补齐归属，再 `openSession`。
- 测试覆盖创建/复用 attach、非 live 补齐、已归属跳过、attach 失败、legacy 无 cwd 新建、并发只建一次；`cd plugins/dsh; node test/run.mjs` 为 295/294/1。
- 设计原文“默认不 attach”已被实测推翻，本节与 §4 已回填。后续改会话自举，先读 §4.1–§4.5 与 `plugins/dsh/lib/resident/segments.js` 的 `bootstrap`/`ensureWorkspace`。
