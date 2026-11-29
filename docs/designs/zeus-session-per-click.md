---
topic: zeus-session-per-click
title: Zeus 入口每次点击新建会话
status: decided
updated: 2026-11-29
related: [ADR-0035, ADR-0030, ADR-0031]
---

# Zeus 入口每次点击新建会话

> 本文只取代 `zeus-workspace-session.md` 的 §1 目标第 2 条、§3 的“每次点击新建”否决、§4.2 的复用逻辑、§4.6 的“再次 ensure 复用”测试。工作区归属、attach/pin、目录、记忆、billion-context 可选等仍按该设计。

## 1. 目标与非目标

目标：

- 点击左侧 `Zeus` 按钮时，在 `DSHWorkspace` 工作区下创建一个新的 `resident` 会话并立即打开。
- 新会话标题固定为 `Zeus`，attach 到 DSHWorkspace 并 pin；`cwd` 仍是工作区根。
- preset 显示名保持 `Zeus`，内部 id 仍是 `resident`；不改 preset id。
- 旧 Zeus 会话保留在工作区列表中，用户可自行打开；卡片的“打开 Zeus”仍打开最近一条，不新建。
- 其他 Zeus 功能（任务账本、worker、侧栏、编排）不变。

非目标：

- 不删除旧会话，不迁移旧内容，不把旧会话归档。
- 不改变 attach 的 cwd 约束，不新增 workspace-less 模式。
- 不新增“会话上限”或自动清理；用户连续点击会留下多条 Zeus 会话。
- 不改 `billion-context` 依赖关系。

## 2. 约束与已定决策

- `plugins/dsh/lib/resident/session.js` 的 `ensure()` 当前先 `findSession(root)`，命中就复用；这是“每次新建”的直接阻碍。
- `POST /api/resident/session` 当前只接受 `sessionId`；`sessionId` 存在时复用，否则查最近持久化会话。
- `Workspace.attachSession` 要求 header `cwd` 等于工作区根；`agents.create` 必须用 `DSHWorkspace` 根作 cwd。
- `workspaceRegistry.pinSession` 是全局 pin；每次新建都 pin 新会话，旧 pin 是否保留由 DSH 排序决定。
- `sessionTitle.rename(session, 'Zeus')` 固定在标题；多个会话同名是允许的，用户可用 id/时间区分。
- 入口按钮和卡片按钮的语义不同：入口 = 新建；卡片“打开 Zeus” = 打开最近会话。
- 客户端 `ZeusEntry` 已有 `busy` 防连点；服务端仍按请求逐一建会话，不把 `forceNew` 请求合并。

## 3. 方案与取舍

**选用：`POST /api/resident/session` 增加 `forceNew: true`，Host 跳过查找直接建会话；客户端入口固定传 `forceNew`，卡片不传。**

- `session.ensure({ forceNew: true })`：不读 `sessionId`、不调 `findSession`，直接 `createSession(root)`，随后 attach/pin/title。
- `ensure({ sessionId })` 与 `ensure({})` 保留原语义：按 id 打开、或打开最近一条；供卡片和历史入口使用。
- `forceNew` 不参与 `pending` 合并：并发的普通 ensure 仍共享；forceNew 每次独立创建。客户端 `busy` 防连点，避免一次点击建两条。
- `routes.js` 读取可选布尔 `forceNew`；`service.bootstrapSession` 原样传给 `ensure`。
- `client.js`：`openZeus(ctx, { forceNew })`；`ZeusEntry` 调 `openZeus(ctx, { forceNew: true })`；`ResidentPage` 的“打开 Zeus”调 `openZeus(ctx, { forceNew: false })`。入口不再依赖 `latestId`，只检查 `uiWorkspace.openSession` 是否可用。
- `zeusEntryState` 的 `latestId` 保留给卡片；入口标题改为“新建 Zeus 会话”，不再显示“打开 Zeus 常驻会话”。

被否：

- 客户端直接 `agents.create`：客户端没有 host agent 注册表，绕开 attach/pin/title。
- 每次点击先删旧会话：破坏历史，且 DSH 不提供安全的删除语义。
- 改 preset id 为 `zeus`：会改 session meta 与兼容性；当前 UI 已显示 Zeus，收益为零。
- 新增 `/api/resident/session/new`：多一个路由没有额外价值，`forceNew` 已足够。

代价：

- 连续点击会产生多条 `Zeus` 会话，侧栏需要用户自行区分；这是本次需求的直接代价。
- 旧会话不再被入口自动打开，但仍在工作区列表中。
- 新会话是全新上下文，之前的对话不会延续；记忆仍由 `zeus/memory` 承载。

## 4. 当前设计

### 4.1 Host

`session.js`：

```js
const run = async (input = {}) => {
  const { root, zeus } = directories()
  prepareDirectories(root, zeus)
  const workspace = await ensureWorkspace(root)

  if (input.forceNew !== true) {
    // 现有 requested / findSession 分支保持不变
  }

  const agent = await createSession(root)
  await adopt(workspace, agent.id, agent.session)
  return { sessionId: agent.id, created: true, cwd: root }
}
```

`ensure`：

- `forceNew === true` 时跳过 `pending` 共享，直接 `run`。
- 其他情况保持单飞。

`routes.js`：

```js
const forceNew = body?.forceNew === true
const result = await service.bootstrapSession({ sessionId, forceNew })
```

### 4.2 Client

`openZeus(ctx, options = {})`：

- `forceNew === true` 时 `POST { forceNew: true }`，不读取 `latestId`。
- 否则保持现有逻辑：有 `latestId` 传 `sessionId`，没有则 `POST {}`。
- 成功后 `refreshResidentSessions` + `openResidentSession`。

`ZeusEntry`：

- `enter()` 调 `openZeus(ctx, { forceNew: true })`。
- 标题：`新建 Zeus 会话`；不再出现“打开 Zeus 常驻会话”。
- `disabled` 只由 `uiWorkspace.openSession` / 会话列表可用性决定。

`ResidentPage` 的“打开 Zeus”：

- 调 `openZeus(ctx, { forceNew: false })`，保持“打开最近一条”的语义。

### 4.3 测试与文档

- `resident-session.test.js`：
  - `ensure({ forceNew: true })` 即使存在持久化会话也新建；
  - 连续两次 forceNew 建两条；
  - 普通 `ensure()` 仍复用；
  - 新建后 attach/pin/title 都调用；
  - `forceNew` 不与普通 pending 合并。
- `client.test.js`：
  - 入口 POST body 含 `forceNew: true`；
  - 卡片“打开 Zeus”不带 `forceNew`；
  - 入口无 `latestId` 时仍可新建；
  - 连点只发一次（`busy`）。
- `README.md`：入口改为“每次点击新建 Zeus 会话”；旧会话保留；preset 显示 Zeus，id 仍 resident。

## 5. 未决问题

无。

## 6. 下一步与恢复入口

M34，M 任务：

- `kind: feature`、`user_surface: true`、`change_kind: feature`
- scope：`plugins/dsh/client.js`、`plugins/dsh/lib/resident/session.js`、`plugins/dsh/lib/resident/routes.js`、`plugins/dsh/lib/resident/service.js`、`plugins/dsh/test/client.test.js`、`plugins/dsh/test/resident-session.test.js`、`plugins/dsh/README.md`、`docs/plans/plan.md`。
- 验证：`cd plugins/dsh; node test/run.mjs`；手动连点两次得到两条 Zeus，卡片“打开 Zeus”不新建，旧会话仍可打开。
