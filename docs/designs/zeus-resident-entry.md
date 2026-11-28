---
topic: zeus-resident-entry
title: Zeus 常驻 Agent 侧栏入口与身份
status: implemented
updated: 2026-11-28
related: [ADR-0022, ADR-0015]
---

> 后续：首次打开的工作区选择与 `startSession` 自举已由 `docs/designs/zeus-session-bootstrap.md` 与 ADR-0024 修正（待实现）；入口位置、SOUL.md 与显示名不变。

# Zeus 常驻 Agent 侧栏入口与身份

## 1. 目标与非目标

目标：

- 左侧栏新增一个用户可见的“Zeus”入口，位置在面板列表与工作区列表之上。
- 点击入口直接打开最近一个常驻会话；没有常驻会话时，用 `resident` preset 新建并打开。
- 常驻 Agent 的用户可见名称为 Zeus；身份与语气写入 `plugins/dsh/resident/SOUL.md`。
- 内部 preset id 继续用 `resident`，不迁移历史会话，不 fork DSH，不新增构建步骤。
- SOUL.md 在模块加载期读取，保持 system prompt 前缀稳定；重启或重载插件后生效。

非目标：

- 不改常驻 Agent 的派发、任务账本、记忆与审批逻辑。
- 不做多个常驻 Agent、不做 Agent 切换器、不做侧栏仪表盘。
- 不把 `sidebar.panellist` 改成可打开会话的入口，也不改 DSH 的 `main` 面板语义。
- 不重命名 preset id，不批量改历史会话标题，不做会话 meta 迁移。
- 不做 SOUL.md 的界面编辑器；本轮只提供文件与加载路径。

## 2. 约束与已定决策

- DSH 安装版 0.2.2-rc.5，侧栏结构是 `SidebarRoot.tsx:382-408` 的 New Session 行，随后是 `:416-458` 的面板列表与 `sidebar.workspaces`；`sidebar.session.action` 是 hoc slot，正好位于工作区列表上方。
- `sidebar.panellist` 的行点击固定走 `selectPanel(id)`（`SidebarRoot.tsx:80-89`），只能切 `main` 面板；`layout-index.ts:71-75` 规定 `main` 只有 key `conversation` 带 Session binding，其他 key 不能承载现有聊天会话。因此面板列表入口无法“点开即会话”。
- `sidebar.session.action` 在 `sidebar-slots.ts:86` 声明为 `hoc`、root scope，owner 传 `wide` 与原 New Session children；适合注入一个并列按钮。
- 打开会话的宿主 API：`uiWorkspace.openSession(sessionId)`（`workspace-navigation.ts:293`）；新建并打开：`uiWorkspace.startSession(workspaceId?, { agentPreset })`（`:337`，`StartSessionOptions.agentPreset` 在 `:34-36`）。
- 查找常驻会话：`sessions.list.getSnapshot().byId` 的 `SessionSummary` 带 `projectionValues.agentPreset` 与 `updatedAt`（`workspace-navigation.ts:281`、`:587`）；HNFlow 已有同款读取（`plugins/dsh/client.js:4281`）。
- HNFlow 现有打开会话的用法在 `plugins/dsh/client.js:3958`、`4109`；`residentWorkspace(ctx)` 在 `:4191` 防御式读取 `uiWorkspace`。
- 常驻 prompt 由 `plugins/dsh/lib/resident/prompt.js:12-22` 在模块加载期读取 `resident/rules/resident.md` 与 `rules/memory.md`；`plugins/dsh/index.js:378` 把它注册为 `resident:core` section。
- preset 定义在 `plugins/dsh/cordis.patch.yml:190-196`，`id: resident`、`name: 常驻`、`persona.prefix`。
- 用户已定：入口用 `sidebar.session.action`；Zeus 只改显示名与人格，preset id 保持 `resident`；SOUL.md 放 `plugins/dsh/resident/SOUL.md`；点击复用最近常驻会话，没有则新建。
- 项目 `code_review: skip`；本任务 `user_surface: true`、`change_kind: feature`，由人验收。

## 3. 方案与取舍

选“`sidebar.session.action` 注入入口 + 静态 SOUL.md + 显示名 Zeus”。

否决：

- **`sidebar.panellist` 入口 + `main` 仪表盘**：面板入口只切主面板，仪表盘还要再点一次；无法复用现有 Conversation，不是“点开即会话”。否决。
- **`main` 面板挂载时自动 `openSession`**：面板选中态与实际会话不一致，历史/返回会留下错误状态；属于绕过 slot 语义的 hack。否决。
- **改 DSH 上游，让面板入口可绑定会话**：语义最干净，但交付依赖上游，超出本轮范围。否决。
- **每次点击都新建常驻会话**：常驻记忆、历史与任务上下文碎片化；与“常驻”语义冲突。否决。
- **preset id 改成 `zeus`**：历史会话 meta 已写 `agentPreset: 'resident'`，需要迁移或别名；收益只是内部命名一致。否决。
- **SOUL.md 放 `capability-groups/core/agents/`**：常驻 preset 当前不挂 capability agents，需要额外的投影桥；本轮不引入。否决。
- **每次请求动态读取 SOUL.md**：文件内容进入 system prompt 前缀，动态读取会让缓存前缀不稳定；改为模块加载期读取。否决。

选当前方案的理由：入口位置由 DSH 提供的 hoc slot 保证，不改侧栏布局；打开会话走已有 `uiWorkspace` API；SOUL 是静态文件，token 成本固定且可控；preset id 不变，历史会话零迁移。

## 4. 当前设计

### 4.1 侧栏入口

在 `plugins/dsh/client.js` 注册 `sidebar.session.action` 的 hoc 层，id 用 `dsh-hnflow/sidebar/zeus`。层内渲染一个横向容器：

- 左侧是 Zeus 按钮；`wide=true` 时显示文字“Zeus”，`wide=false` 时只显示图标，`title`/`aria-label` 仍为 Zeus。
- 右侧保留原 `children`（New Session），用 `flex: 1; min-width: 0` 包住，避免挤掉原按钮。
- 不引入外部 CSS，使用内联样式；按钮高度、圆角与侧栏现有 New Session 行一致。
- 不实现“当前已打开”选中态；避免和 `main` 面板的选中语义混淆。

点击逻辑：

```js
const sessions = ctx.sessions
const workspace = residentWorkspace(ctx)
const snapshot = sessions?.list?.getSnapshot?.()
if (snapshot === undefined || workspace === undefined) return

const latest = Object.values(snapshot.byId ?? {})
  .filter((session) => session?.projectionValues?.agentPreset === 'resident')
  .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]

if (latest !== undefined && typeof workspace.openSession === 'function') {
  workspace.openSession(latest.id)
  return
}
if (typeof workspace.startSession === 'function') {
  workspace.startSession(undefined, { agentPreset: 'resident' })
}
```

- `sessions` 已在插件 `inject` 列表中；`workspace` 用现有 `residentWorkspace(ctx)` 读取，缺失时按钮 `disabled` 并给 `title` 说明。
- `startSession` 是 `void`，内部负责导航与创建；不额外等待返回值，不重复弹错，避免与宿主 New Session 的行为分叉。
- 多个常驻会话按 `updatedAt` 倒序取第一个；时间相同取列表顺序，保证确定性。
- 打开失败或 preset 不可用时，宿主自己的 New Session 错误路径生效；入口不吞异常。

### 4.2 SOUL.md

新增 `plugins/dsh/resident/SOUL.md`，只写：

- 名称 Zeus 与一句话使命。
- 语气：直接、简洁、先给结论。
- 身份边界：常驻 Agent 负责对话、任务账本与派发决策，不替代 worker 执行，不代答审批。
- 不写行为细则、工具清单、时间相关或会话相关的内容；这些继续由 `resident/rules/resident.md` 管。

`plugins/dsh/lib/resident/prompt.js` 增加：

```js
export const RESIDENT_SOUL_FILE = new URL('../../resident/SOUL.md', import.meta.url)

export const RESIDENT_PROMPT = [
  readFileSync(RESIDENT_SOUL_FILE, 'utf8').trim(),
  readFileSync(RESIDENT_RULES_FILE, 'utf8').trim(),
  readFileSync(RESIDENT_MEMORY_RULES_FILE, 'utf8').trim(),
].join('\n\n')
```

- 保持模块加载期读取；SOUL 变化需重启或重载插件，换取稳定缓存前缀。
- 文件缺失时插件启动失败，避免无身份运行；测试覆盖文件存在与首位顺序。
- 冲突处理：SOUL 只定义身份与语气，行为冲突以 `resident.md` 为准。

### 4.3 Zeus 命名

- `plugins/dsh/cordis.patch.yml`：`id: resident` 不变，`name: Zeus`；描述可写“常驻 Agent（任务账本与卡片回复）”；`persona.prefix` 从 “You are a resident HNFlow agent” 改为 “You are Zeus, a resident HNFlow agent”。
- `plugins/dsh/client.js`：入口按钮显示 Zeus；设置页标题、preset 选择器沿用宿主展示的 `name`。
- `plugins/dsh/README.md`：说明入口、Zeus 显示名与 preset id 仍为 `resident`。
- 历史会话的标题与 `agentPreset` 不改；旧会话仍可直接打开。

### 4.4 失败与边界

- 没有工作区或 `uiWorkspace` 不可用：按钮禁用，不调用 `startSession`，避免清空主视图。
- 有常驻会话但 `openSession` 缺失：按钮禁用并提示宿主不支持打开会话。
- SOUL 文件缺失或读取失败：插件加载失败，不用空身份继续运行。
- 多个常驻会话：只打开最近一个，不合并、不迁移。
- 历史常驻会话标题仍是旧名；本轮不做重命名。

### 4.5 验证

- 客户端单测：抽出“从 session 快照挑最近 resident”的纯函数，覆盖“多个取最新”“无则回退新建”“优先 openSession”三种情况。
- prompt 单测：`RESIDENT_PROMPT` 以 SOUL 内容开头，且仍包含 resident 与 memory 规则。
- 手动：侧栏 New Session 行出现 Zeus；宽栏显示文字、窄栏显示图标；点击打开最近常驻会话；删掉常驻会话后点击新建一个 `agentPreset: 'resident'` 的会话；preset 选择器显示 Zeus。
- 命令：`cd plugins/dsh; node test/run.mjs`。

### 4.6 token 与缓存

- SOUL.md 只进 `resident:core` 静态 section，随常驻 prompt 一起缓存；不进入每轮动态内容。
- 新增文本控制在数百字，避免把身份写成第二份规则；后续若扩写，先量基线再改。
- `prompt.js` 仍在模块加载期拼字符串，顺序固定为 SOUL → rules → memory，保证前缀稳定。

## 5. 未决问题

无。入口布局按实际侧栏宽度微调，不改变 slot 位置与会话行为。

## 6. 下一步与恢复入口

- 开发侧新建一个 M 契约：`scope: plugins/dsh/**`、`user_surface: true`、`change_kind: feature`。
- 实现顺序：`resident/SOUL.md` 与 `prompt.js` → `cordis.patch.yml` 显示名 → `client.js` 入口与查找/创建逻辑 → 测试与 README。
- 完成定义：侧栏入口可见且点击进入最近常驻会话；无会话时新建 `resident` 会话；SOUL 在 prompt 首位；preset 显示 Zeus 而 id 仍为 `resident`；`node test/run.mjs` 通过；人工验收通过。
- 恢复入口：本文件 §4 是任务契约的实现依据；里程碑见 `docs/plans/plan.md` M20；决策见 `docs/decisions/ADR-0022-zeus-resident-entry.md`。
