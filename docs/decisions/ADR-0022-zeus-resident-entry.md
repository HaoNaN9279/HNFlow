# ADR-0022 Zeus 常驻 Agent 侧栏入口与身份

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/client.js`、`plugins/dsh/lib/resident/prompt.js`、`plugins/dsh/resident/SOUL.md`、`plugins/dsh/cordis.patch.yml`、`plugins/dsh/README.md`、`plugins/dsh/test/`
- 后续修正：ADR-0024 取代本 ADR 第 2 条的 `startSession` 自举与工作区禁用；入口位置、SOUL.md、显示名与 preset id 继续有效。

## 问题

常驻 Agent 已有后端、preset、任务页与设置页，但没有左侧栏入口。用户只能从会话列表或 preset 选择器进入，不能像普通功能入口一样持续打开。

原始设想是在 `sidebar.panellist` 增加入口并直接进入会话；但 DSH 的 panel 行点击固定走 `selectPanel(id)`，只切 `main` 面板，而 `main` 只有 key `conversation` 带 Session binding。面板入口无法承载现有聊天会话。

## 决策

1. 在 `sidebar.session.action` 的 hoc 层注入 Zeus 按钮，位置在 New Session 行、面板列表与工作区列表之上。
2. 点击时从 `sessions.list` 快照中选 `projectionValues.agentPreset === 'resident'` 且 `updatedAt` 最大的会话，用 `uiWorkspace.openSession(id)` 打开；没有则用 `uiWorkspace.startSession(undefined, { agentPreset: 'resident' })` 新建。
3. 新增 `plugins/dsh/resident/SOUL.md` 作为身份与语气定义；`plugins/dsh/lib/resident/prompt.js` 在模块加载期把它放在 `RESIDENT_PROMPT` 首位。SOUL 变化需重启或重载插件。
4. 用户可见名称改为 Zeus：入口、preset `name`、persona 前缀与 README；内部 preset id 继续用 `resident`，不迁移历史会话。
5. 不 fork DSH，不新增构建步骤，不引入运行时依赖。

## 代价与被否

入口依赖 `sidebar.session.action`，位置受 DSH 的 New Session 行约束；若未来上游调整侧栏结构，需要跟着改 slot。SOUL 在模块加载期读取，修改后不热更，换取稳定缓存前缀；若未来需要用户热编辑，另做动态 section。

被否：`sidebar.panellist` 入口 + 仪表盘（不能直接进会话、多一次点击）、`main` 面板挂载时自动打开会话（选中态与历史状态不一致）、改 DSH 上游（交付依赖上游）、每次点击新建会话（常驻上下文碎片化）、preset id 改 `zeus`（历史 meta 迁移）、SOUL 放 capability agents（resident 不走该投影）、每次请求读取 SOUL（缓存前缀不稳定）。
