---
topic: zeus-task-policy
title: Zeus 任务创建与会话策略
status: decided
updated: 2026-11-29
related: [ADR-0012, ADR-0017, ADR-0030, ADR-0034, ADR-0035]
---

# Zeus 任务创建与会话策略

> 本文约束 Zeus 创建 worker 时会话放哪、用什么 preset、初始 Agent 是谁、标题怎么起、完成后怎么通知；M33 的 worker 控制面（`agents.create` + attach + `followup` + 事件结算）不变。

## 1. 目标与非目标

目标：

- 系统级任务只在 DSHWorkspace 下创建 worker 会话；项目任务仍可在项目目录下创建，不能一刀切。
- 用户没有明确要求普通会话时，worker 默认使用 `hnflow`；`standard` 只能由用户明确要求。
- 创建时选初始 Agent：设计 → Metis，实现 → Hephaestus，小任务 → Athena，未分类默认 Athena。
- worker 会话标题由任务标题生成，不再依赖自动标题。
- 任务进入终态后通知 Zeus；成功也通知，不再静默。
- 不改 ADR-0012 的“会话内切换由人”；本文只做创建时的初始选择。

非目标：

- 不把项目任务强行放进 DSHWorkspace。
- 不扩大 DSHWorkspace 到所有会话的写权限；沙箱仍按会话 cwd。
- 不新增自动换 Agent、自动拆任务、自动重派。
- 不改审批、门禁、超时、取消的语义。
- 不迁移历史任务与历史 worker 会话。

## 2. 约束与已定决策

- `resident_task` 当前字段为 `title/brief/preset/cwd`；`tool.js` 默认 `preset:'hnflow'`、`cwd: cwdOf(当前 Zeus 会话)`；`store.createTask` 默认 `preset:'hnflow'`。
- `dispatch` 当前取 `task.cwd || input.cwd`，按该路径精确匹配或注册 workspace；worker 用 `agents.create({ meta:{ cwd: workspace.path, agentPreset: task.preset } })`，预设只允许 `hnflow|standard`。
- 当前 `finish` 只在 `failed|blocked` 时 `unread: true` 并唤醒 resident；`done` 只写账本。这是 D0018/ADR-0017“成功静默”的旧口径，本文修正。
- `hnflow` preset 的 `capability` 默认人设是 Athena；`/capability-agent` 是人类命令，模型不能调用。创建时选初始 Agent 需要 Host-only 的初始投影，不是会话内切换。
- `sessionTitle.rename` 可在会话 live 后写用户标题并固定，自动标题不会覆盖。
- DSHWorkspace 的 Windows ACL 已出现 `grantWrite(D:\workspace\DSHWorkspace)` 失败；系统任务必须先能通过该 ACL，失败时保持 `blocked`，不能回退到 `D:\workspace`。
- 现有 `resident-worker-sessions.md` §4.1 只管“按 task.cwd 建会话并 attach”；本文补“task.cwd 从哪来、preset/agent/title/notify 怎么定”。

## 3. 方案与取舍

**候选 A：所有 worker 强制 DSHWorkspace**

项目任务无法读项目代码、无法构建；否。

**候选 B：按 cwd 自动判断 system/project**

`D:\workspace` 这类路径无法可靠判断；RT-0011 正是显式 `cwd: D:\workspace` 被当成普通任务。否。

**候选 C：task 增加 `scope`，system 默认、project 显式**

- `scope` 默认 `system`。system 的 `cwd` 必须是 DSHWorkspace；省略时自动填；传其他路径直接拒绝。
- 项目任务必须显式 `scope:'project'` 并提供 `cwd`；仍按项目目录建 workspace。
- 选 C。默认 system 是为了让“忘记传 scope”也不会跑出 DSHWorkspace；代价是项目任务必须显式声明。

**preset**

- `preset` 默认 `hnflow`。
- `standard` 只在用户明确说“普通会话/不要 HNFlow”时允许；task 记录 `presetSource:'user'`。Zeus 推断出的 `standard` 不接受。
- 创建时校验；dispatch 再校验一次，避免旧账本或手工写入绕过。

**初始 Agent**

- task 记录 `agent`：`athena|metis|hephaestus`，默认 `athena`。
- 映射：设计/方案/架构 → `metis`；实现/改代码/测试/复核 → `hephaestus`；小任务/一次性/运行/查询 → `athena`；无法判断 → `athena`。
- 用户点名 Agent 时优先用户。
- 只做**创建时初始选择**：Host 在 worker 的 `capability` 投影里写入初始 selected，再发 brief；不经过人类命令，不改变 ADR-0012 的会话内切换规则。
- Agent 不在当前 roster 或选择失败：回退 `athena`，任务继续，账本记 `agent-fallback`。

**标题**

- 用 `RT-xxxx · <任务标题>`，去掉换行，最多 60 字；标题为空则 `RT-xxxx · Zeus worker`。
- 创建后 `sessionTitle.rename`；失败只告警，不影响 dispatch。

**完成通知**

- 终态 `done|failed|blocked` 都写 `unread: true` 并唤醒 resident；`cancelled` 只写账本。
- 唤醒文本带 task id、终态和最多 5 行 report；唤醒失败保留 unread，用户下次打开仍能看到。
- `finalizeTask` 的 CAS 保证只通知一次；重启恢复不重复通知已结算任务。

## 4. 当前设计

### 4.1 task 字段与校验

`resident_task create` 增加：

```text
scope: 'system' | 'project'   // 默认 system
preset: 'hnflow' | 'standard' // 默认 hnflow
presetSource: 'default' | 'user'
agent: 'athena' | 'metis' | 'hephaestus' // 默认 athena
cwd: string                   // system 可省略；project 必填
```

校验顺序：

1. `scope` 缺省为 `system`。
2. `system`：`cwd` 省略时取当前 `workspaceDirEffective`；有值时 canonical 必须等于该目录，否则 `cwd-not-system`，不创建任务。
3. `project`：`cwd` 必填，目录必须存在；不要求等于 DSHWorkspace。
4. `preset` 缺省 `hnflow`；`standard` 且 `presetSource !== 'user'` → `preset-not-allowed`。
5. `agent` 缺省 `athena`；不在枚举内 → `agent-invalid`。

### 4.2 dispatch 创建 worker

```text
cwd = task.scope === 'system'
  ? workspaceDirEffective
  : canonical(task.cwd)
workspace = registry.find(cwd) ?? registry.create(cwd)
agent = agents.create({
  meta: { cwd: workspace.path, agentPreset: task.preset },
  setup: mount(task.preset),
})
await workspace.attachSession(agent.id)
await selectInitialAgent(agent.session, task.agent) // Host-only，写入 capability 投影
await rename(agent.session, `RT-${task.id} · ${title}`)
agent.followup(briefMessage(task))
```

- `system` 不接受 `D:\workspace`；`project` 不能省略 cwd。
- `selectInitialAgent` 只在 brief 前调用一次；失败回退 Athena，不阻塞。
- 标题在 brief 前固定，避免自动标题先落盘。
- `task.worker` 继续记 `sessionId/workspaceId/dispatchedAt/briefSeq`，不新增状态。

### 4.3 DSHWorkspace 与沙箱

- 系统任务固定用 `workspaceDirEffective` 作为会话 cwd 和 workspace；worker 可在该根下读写。
- DSHWorkspace 的 ACL 由部署/安装步骤保证；dispatch 只做存在与可写检查。`grantWrite` 失败返回 `workspace-acl`，任务 `blocked`，**不回退**到其他目录。
- 项目任务保持项目 cwd；需要写 DSHWorkspace 的项目任务由用户显式建 system 任务或自行授权，不做隐式跨工作区写。
- `zeus/work`、`zeus/tmp` 仍是规则约定，不靠沙箱硬隔离。

### 4.4 通知

`finish`：

```text
if terminal in {done, failed, blocked}:
  unread = true
  wake({ task, text: reportText, sessionId: residentSessionId })
else if cancelled:
  unread = false
```

- `wake` 失败只记录，不改变终态。
- 成功通知与失败通知共用 5 行 report 上限。
- 历史任务不重放；只对本次结算通知。

### 4.5 测试

- task create：scope 默认 system、system 非 DSHWorkspace 拒绝、project 缺 cwd 拒绝、standard 非 user 拒绝、agent 枚举。
- dispatch：system 用 DSHWorkspace；project 用项目 cwd；标题 `RT-xxxx · ...`；初始 Agent 写入；fallback Athena。
- finish：done/failed/blocked 都 unread+wake；cancelled 不 wake；重复结算只通知一次。
- 回归：M33 的 attach、brief、审批、超时、取消、重启恢复不变。

## 5. 未决问题

无。

已知代价：

- 项目任务必须显式 `scope:'project'`；漏写会被当 system 拒绝，不会静默跑错目录。
- 每次 done 都唤醒 Zeus，增加一轮 resident 调用；这是“完成通知”的直接成本。
- 初始 Agent 选择增加 Host-only 投影 seam；若 Agent 不可用只能回退 Athena。
- 历史 `standard`/`D:\workspace` 任务不迁移，按旧记录继续可见；新任务才受约束。
- DSHWorkspace ACL 未修好前，system 任务会 `blocked`，这是有意的硬失败。

## 6. 下一步与恢复入口

M35（L 任务，`kind: feature`、`user_surface: true`、`change_kind: feature`）：

- `plugins/dsh/lib/resident/tool.js`：task create 增 `scope/presetSource/agent`，默认与校验。
- `plugins/dsh/lib/resident/store.js`：持久化新字段；旧任务缺字段按 `system`/`hnflow`/`athena` 兼容读取。
- `plugins/dsh/lib/resident/dispatch.js`：system cwd 固定、preset/agent 校验、初始 Agent、标题、done 通知。
- `plugins/dsh/index.js`：注入 `sessionTitle` 与 `selectInitialAgent` seam。
- `plugins/dsh/test/resident.test.js`、`resident-session.test.js`、`test/client.test.js`：覆盖 §4.5。
- `plugins/dsh/README.md`：任务字段、system/project 边界、完成通知。
- 验收：system 任务只落 DSHWorkspace；project 任务落项目；默认 hnflow；三类 Agent 初始选择；标题可读；done 后 Zeus 收到通知；ACL 失败硬阻断。
- 恢复入口：本文 §4.1–§4.5；worker 控制面仍看 `resident-worker-sessions.md` §4。
