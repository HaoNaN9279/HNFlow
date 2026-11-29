# ADR-0030 Zeus 普通会话归属 DSHWorkspace

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/lib/resident/**`、`plugins/dsh/index.js`、`plugins/dsh/client.js`、`plugins/dsh/README.md`、`tests/**`、M29
- 取代：ADR-0029 的工作区归属部分
- 后续修正：ADR-0035 改“入口只维护一个活跃会话”为每次点击新建；工作区归属、attach/pin、取消分段仍按本文

## 问题

ADR-0029 让 Zeus 会话不归属任何工作区，解决了“强制选工作区”的问题，但会话落入侧栏“未分组”。DSH 的工作区树按 `WorkspaceView.sessionIds` 分组；不归属工作区的正常会话必然进入 Ungrouped，HNFlow 无法只靠自己隐藏。常驻 Agent 需要一个稳定的系统级工作目录，同时不希望把会话内容分段归档。

## 决策

1. Zeus 是挂在 DSHWorkspace 下的普通 resident 会话：`workspaceDir` 默认 `d:/workspace/DSHworkspace/`，可在设置中改；目录不存在则创建并 `workspaceRegistry.create`。
2. 入口只维护一个活跃主会话：查找 `cwd` 等于工作区根目录的 resident 会话，复用或 `agents.create`；随后 `attachSession`、`pinSession`、`sessionTitle.rename(session, 'Zeus')`。
3. 会话 `cwd` 必须是工作区根目录，满足 `attachSession` 的 cwd 相等约束；`DSHWorkspace/zeus/` 只靠 resident 规则约定，不做硬沙箱。
4. 取消内容分段：删除 `segments.js` 的 create/archive、`epochs.js`、history/segment 路由与客户端历史按钮；会话按 DSH 普通会话工作。旧日志不迁移、不删除、不读取。
5. Zeus 自有产物默认写 `<workspaceDir>/zeus/work`，临时文件写 `zeus/tmp`，记忆默认 `<workspaceDir>/zeus/memory`；显式 `memoryDir` 优先。改 `workspaceDir` 新开会话，不迁移旧内容。
6. `billion-context` 保持可选：不新增依赖、不 import、不探测；没有它时按普通 DSH 会话运行。
7. DSHWorkspace 同时是系统级通用工作目录，其他系统会话/项目可共用；由 Zeus 派发到其他工作区的任务产物留在目标项目，不强制回迁。

## 代价与被否

- 代价：`zeus/` 只是约定，工具仍可写工作区根目录；改工作区目录会失去 transcript 连续性（记忆仍可延续）；旧分段日志保留但入口不可见；pin 不保证绝对第一。
- 被否：保持不归属工作区（Ungrouped 无法消除）；保留分段（多个 resident 会话，违背单会话与 billion-context 普通会话管理）；把 cwd 设为 `DSHWorkspace/zeus`（attach 要求 cwd 等于工作区根）；为 Zeus 单开第二个工作区（破坏 DSHWorkspace 的通用定位）；硬依赖 billion-context。
