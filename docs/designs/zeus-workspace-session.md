---
topic: zeus-workspace-session
title: Zeus 普通会话：归属 DSHWorkspace，取消会话分段
status: implemented
updated: 2026-11-28
related: [ADR-0030, ADR-0022, ADR-0024, ADR-0029]
---

# Zeus 普通会话：归属 DSHWorkspace，取消会话分段

> 本文取代 `zeus-standalone-session.md` 的“不归属工作区”方案与 ADR-0029 的工作区归属部分。自举与 `openSession` 规则仍沿用 `zeus-session-bootstrap.md`；会话不再是无工作区的独立会话。
>
> 后续修正（ADR-0035）：入口改为每次点击新建会话，见 `zeus-session-per-click.md`。本文 §1 目标第 2 条（只维护一个活跃会话）、§3 对“每次点击新建”的否决、§4.2 的复用逻辑、§4.6 的“再次 ensure 复用”测试不再适用；其余继续有效。

## 1. 目标与非目标

目标：

- 点击 Zeus 后，DSHWorkspace 自动存在并注册为工作区；Zeus 会话作为普通 resident 会话挂在该工作区下，不再落入“未分组”。
- 入口只维护一个活跃主会话，标题固定为 `Zeus`，并在工作区内置顶。
- 取消会话分段：不再归档旧段、不再创建新段；会话按 DSH 普通会话工作。
- Zeus 会话内容由 `billion-context` 按普通会话管理；`hnflow-dsh` 不依赖、不探测、不调用它，没有该插件也能工作。
- Zeus 自有文件与记忆默认放在 `<workspaceDir>/zeus/`；`DSHWorkspace` 本身仍是 DSH 在本机的系统级通用工作目录，可同时承载其他系统会话/项目。
- Zeus 的侧栏入口、任务派发、对其他工作区与会话的管理编排不变。

非目标：

- 不迁移旧会话、旧记忆或旧分段内容；不复制、不删除旧日志。
- 不把 DSH 改成通用 workspace-less 模型；普通 New Session 仍要求工作区。
- 不强制其他工作区中由 Zeus 编排的任务把产物写进 DSHWorkspace；那些产物留在目标项目。
- 不改 DSH 上游的 `attachSession` 语义，不引入硬沙箱。
- 不修改 preset id；仍是 `resident`，`Zeus` 是显示名与固定标题。

## 2. 约束与已定决策

- `Workspace.attachSession(sessionId)` 要求会话 header 的 `cwd` 等于工作区的 canonical path；不匹配直接拒绝。因此 **Zeus 会话的 `cwd` 必须是 `DSHWorkspace` 根目录**，不能是 `DSHWorkspace/zeus`。
- `workspaceRegistry.create(path)` 只接受已存在的绝对目录；创建前必须 `mkdir -p`。同一 canonical path 重复调用返回原工作区。
- `CreateAgentOptions.meta` 只有 `cwd`、`agentPreset` 等字段，没有 `workspaceId`；正确顺序是“以 DSHWorkspace 为 `cwd` 建会话 → `attachSession` → `pinSession`”。
- `pinSession` 是 registry-global 的 pin；每次经 Zeus 打开都重新 pin，保证尽量靠前。其他被 pin 的会话仍可能排在前面，这是 DSH 的排序语义。
- 会话 `cwd` 创建后不可改；修改 `workspaceDir` 只能新建会话，不迁移旧内容。
- 当前分段实现：`plugins/dsh/lib/resident/segments.js` 的 `create`/`archive`/`segmentSeed`、`epochs.js` 的 epoch 归档、`routes.js` 的 `/api/resident/epochs|archive|segment`、`client.js` 的 `resident.history` 视图与按钮。本设计全部移除；memory 中只读的 `summary()` 可保留。
- `SessionSummary` 没有 `workspaceId`；工作区只是 `WorkspaceView.sessionIds` 分组。挂载后会话出现在 DSHWorkspace 下；不挂载就进 Ungrouped。
- `billion-context` 是可选会话插件；`hnflow-dsh` 的 `package.json` 不加依赖，代码不 import，也不按“是否安装”分支。没有它时按 DSH 普通会话运行。
- 用户 m02235 已定：不分段、不迁移旧内容、DSHWorkspace 是通用工作区、Zeus 其他功能不变；用户 m02239 要求按此落盘。

## 3. 方案与取舍

**选用：普通 resident 会话 + 固定 DSHWorkspace + attach + pin + 固定标题；取消分段。**

- Zeus 会话就是普通会话，DSH 历史、重命名、恢复、上下文压缩都走通用路径。
- 入口确保 DSHWorkspace 存在，找到或创建一个 `cwd` 等于该目录的 resident 会话，attach 到该工作区并 pin。
- 标题用 `sessionTitle.rename(session, 'Zeus')` 固定。
- 工作产物用规则约束到 `<workspaceDir>/zeus/`；会话 `cwd` 保持工作区根目录以满足 attach。
- 记忆默认根改为 `<workspaceDir>/zeus/memory`；用户显式设置的 `memoryDir` 继续优先。

被否：

- 保持不归属工作区：会话进 Ungrouped，且无法满足“放在 DSHWorkspace 下”。
- 保留分段：会产生多个 resident 会话，与“只有一个活跃会话”和 billion-context 管理冲突。
- 把会话 `cwd` 设为 `DSHWorkspace/zeus` 再 attach：`attachSession` 会因 cwd 不等于工作区根拒绝；独立建 `zeus` 工作区又会让 DSHWorkspace 变成两个工作区。
- 每次点击新建：上下文碎片化，违背常驻会话。
- 在 HNFlow 内直接调用 billion-context：形成硬依赖，插件缺失即失败。
- 硬沙箱禁止写 DSHWorkspace 根：需要改 DSH 工具层或 shell，超出本次范围。

代价：

- `zeus/` 是默认目录约定，不是硬隔离；工具仍可写工作区根目录。
- 修改 `workspaceDir` 会新建会话，旧会话不迁移；连续性由记忆承担，不保证 transcript 连续。
- 旧分段日志不迁移、不删除，也不由入口引用；用户需要时自行归档/清理。
- 其他工作区中的编排产物不搬进 DSHWorkspace；这是“其他功能不变”的例外。
- pin 不保证绝对第一；每次打开重新 pin 只是提高优先级。

## 4. 当前设计

### 4.1 目录与设置

新增 `workspaceDir` 设置：

- 默认 `d:/workspace/DSHworkspace/`，必须是绝对路径；不存在则 `mkdir -p`。
- 固定子目录：

```text
<workspaceDir>/
  zeus/
    work/       # Zeus 自有产物默认目录
    memory/     # 常驻记忆默认根
    tmp/        # 临时文件
```

- 记忆默认 `memoryDir = <workspaceDir>/zeus/memory`；已有显式 `memoryDir` 仍优先，不自动改写。
- `allowInRepo` 校验保留；DSHWorkspace 若在仓库内，仍按现有规则要求 opt-in。
- 修改 `workspaceDir`：保存新路径并创建目录/工作区；下一次打开新建 Zeus 会话，不复制 `zeus/`，不迁移旧记忆；旧会话保留但不参与入口查找。设置页应提示“会新开会话，不迁移内容”。
- 设置页新增 `workspaceDir` 输入；`memoryDir` 仍可单独覆盖。

### 4.2 Host：确保工作区与会话

`plugins/dsh/lib/resident/segments.js` 改为单纯会话确保逻辑（可改名 `session.js`，删除分段 API）：

1. `ensureWorkspace(dir)`：
   - `mkdir(dir, { recursive: true })`；
   - `workspaceRegistry.create(dir)`（路径已存在时复用）；
   - 返回 Workspace 实体；失败上报 `workspace-unavailable`，不创建无工作区会话。
2. `findSession(workspace)`：
   - 从 `sessions.list()`/session persistence 中找 `agentPreset === 'resident'` 且 header `cwd` 的 canonical path 等于 `workspace.path` 的会话；
   - 多个时取最近活跃/最近更新的一条；不读取旧分段日志。
3. `ensureSession(input)`：
   - 命中则复用；若它属于其他工作区，先 `detachSession`，再 `attachSession`；
   - 未命中则 `agents.create({ cwd: workspaceDir, meta: { cwd: workspaceDir, agentPreset: 'resident' }, setup: mount('resident') })`；
   - 创建/复用后 `attachSession(sessionId)`、`workspaceRegistry.pinSession(sessionId)`；
   - live 会话调用 `sessionTitle.rename(session, 'Zeus')`；非 live 会话等首次 live 打开时再校正标题；
   - 同一进程内只允许一个 ensure 在飞，并发点击共享 Promise。
4. 删除 `create`/`archive`/`segmentSeed`/`detachFromWorkspaces`；不再写 epoch，不再携带旧段种子，不再创建第二个 resident 会话。
5. `index.js` 去掉 `epochs` 注入，保留 `workspaceRegistry`、新增 `sessionTitle`；`service.js` 删除 epochs/archive/segment 方法；`routes.js` 删除三个旧路由，只保留 `POST /api/resident/session`。
6. 错误边界：工作区不可用、attach 失败、pin 失败分别返回可读错误；注意 attach 需要 cwd 匹配，旧 cwd 不匹配的会话不得强行挂载，应新建。

### 4.3 Client 与侧栏

- `plugins/dsh/client.js` 的 `openZeus`：`POST /api/resident/session` 后直接 `uiWorkspace.openSession(sessionId)`；不再调用 `refreshResidentWorkspace`、`workspaceExists`、`startSession`。
- 移除 `resident.history` 的 `conversation.view` 注册、`ResidentHistory` 组件、归档/开新段按钮；不再请求 `/epochs|archive|segment`。
- `sidebar.session.action` 的 Zeus 入口不变；会话挂载后自然显示在 DSHWorkspace 下并置顶。
- 设置页 `ResidentSettings` 增加 `workspaceDir`；保存时展示“新会话、不迁移”的代价。
- 会话标题由 DSH 会话列表读取 `session/title`；客户端不维护额外标题状态。

### 4.4 工作产物与记忆边界

- 会话 `cwd` 是 `DSHWorkspace` 根，工具默认写根目录；为满足“Zeus 自有内容集中”，resident 规则明确：
  - 自有文件写 `zeus/work/`；
  - 临时文件写 `zeus/tmp/`；
  - 记忆写 `zeus/memory/`；
  - 只有用户明确要求时才写 DSHWorkspace 根或其他位置。
- 这是规则约定，不是沙箱强制；原因见 §2 的 attach 约束。
- 由 Zeus 派发到其他工作区的任务，产物留在目标项目；不复制回 DSHWorkspace。
- 旧 `$DSH_HOME/resident/epochs`、旧 segmented sessions 不读出、不迁移、不删除。

### 4.5 billion-context

- 不加依赖、不做 feature detection、不 import、不调用 API。
- Zeus 会话是普通 session：安装 billion-context 时由其压缩；未安装时按 DSH 普通上下文运行。
- 删除分段后，HNFlow 不再主动切会话，避免绕过或打断 billion-context 的上下文管理。

### 4.6 测试与文档

- `plugins/dsh/test/resident-segments.test.js`（或改名后的 session 测试）：
  - 首次 ensure 创建目录与工作区、建会话、attach、pin、标题 `Zeus`；
  - 再次 ensure 复用同一会话，不新建；
  - 旧 cwd 不匹配的 resident 会话不被强行 attach；
  - 无 `workspaceRegistry`/`sessionTitle` 时降级但不崩溃；
  - 并发 ensure 只建一次。
- `plugins/dsh/test/resident.test.js`：删除 epoch/segment 路由与 archive 断言；保留账本、memory、派发测试。
- `plugins/dsh/test/client.test.js`：删除 history/segment 请求断言；覆盖入口 POST 后 `openSession`、设置页 `workspaceDir`、无工作区不再禁用。
- 断言 `package.json` 不新增 `billion-context` 依赖，源码不出现其导入。
- `plugins/dsh/README.md` 更新 Zeus 一节：普通会话、DSHWorkspace、`zeus/` 目录、无分段、billion-context 可选。

## 5. 未决问题

无待拍板项。已接受的边界：

- “唯一”指入口只维护一个活跃主会话；旧日志不迁移、不删除，也不由入口引用。
- `zeus/` 是默认产物目录，不提供硬隔离；要硬隔离需另立设计改 DSH 工具/沙箱。
- 修改 `workspaceDir` 会新开会话，旧会话不迁移；这是用户已接受的代价。
- 其他工作区中的编排产物不回迁 DSHWorkspace。

## 6. 下一步与恢复入口

实现为一个 L 任务（M29），建议 `kind: feature`、`user_surface: true`、`change_kind: feature`，scope 覆盖：

- `plugins/dsh/lib/resident/**`
- `plugins/dsh/index.js`
- `plugins/dsh/client.js`
- `plugins/dsh/test/**`
- `plugins/dsh/README.md`
- 必要时 `docs/plans/plan.md`（仅收尾归档）

实现顺序：

1. settings/config 增 `workspaceDir` 与默认目录，memory 默认路径。
2. `segments.js` 去分段，改为 ensure workspace/session；删 `epochs.js` 与旧 routes/service。
3. `client.js` 去 history/segment，改入口与设置页。
4. 测试与 README。
5. 手动验收：点击 Zeus 进入 DSHWorkspace 下 `Zeus` 会话；重复点击不新建；重启后恢复同一会话；`zeus/work`、`zeus/memory` 生效；不装 billion-context 仍可对话。

验证：`cd plugins/dsh; node test/run.mjs`；本地 DSH 手动打开/重开；`git diff --check`。

恢复入口：本文 §4.2 的 ensure 流程、§4.4 目录规则、§4.5 可选插件边界。

状态（2026-11-28）：已由 T0046 实现并归档。
