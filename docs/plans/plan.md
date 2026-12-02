# HNFlow 开发计划

- revision：142
- 更新：2026-12-02
- 决策：`docs/decisions/log.md`（ADR 索引 + 台账）

## 现在（读到这里就够）

- 工作流 v2、Agent 控制点、code-intel 收敛、项目登记表、设计草案落点、审核策略与常驻 P0–P3、提交门、提交包装、设计文档提交通道、mermaid 围栏渲染、Zeus 入口与独立会话、DSHWorkspace 会话、Work Thread 插件面、Zeus 全会话进度同步、Zeus 人格、Zeus 任务策略、项目级 Git 工作流、Agent/会话模型（ADR-0011 至 ADR-0040）；T0019–T0065 已验收；M30a 完成，M30b 关闭，M31–M36 完成；M37a–d 完成，M37e P0a 完成。
- 进行中：无；M37e P0b 插件自有 `check` 节点待建任务（ADR-0040）。
- 进行中的设计：`docs/designs/agent-session-model.md`（M37，decided）；`docs/designs/git-workflow.md` 已 `implemented`。
- 下一步：M37e P0b 插件 `check` 节点（`.hnflow/checks.json`、注册 kind、校验/receipt，不改宿主）；M36 P2 可选 delivery flow 节点与 P3 GitLab/预览不排期（D0047）。
- 待拍板：无。
- 基线：常驻规则 7239B、技能索引 794 字（12 技能，§3）。

## 1. 目标

1. 设计 → 落盘 → 开发 → 复核在一个模式内闭环，跨会话可恢复。
2. core 只留任何项目都要用的内容：一个通用执行（Athena）、一个设计顾问（Metis）、一个开发执行（Hephaestus）、一个常驻调度（Zeus）、一个复核 SubAgent（Argus），以及按需加载的制作技能。
3. 删掉跑不起来、无人使用、重复的内容；按项目需要的内容移进领域组。

## 2. 里程碑

已完成（细节见 `docs/plans/history.md` 与 git）：

- M1 工作流落地（T0001、T0002）
- M2 core 收编多 Agent（T0003）
- M3 core 瘦身（T0004，技能 18→7）
- M4 版本管理移除（T0005、T0010）
- M5 MCP 与重型资产归位（T0006、T0007）
- M7 Unity 框架（T0009，七层 P0–P2 复核完成；无后续层）
- M8 工作区临时目录（T0012）
- M9 评审卡（T0013）
- M10 工作流 v2（T0014，ADR-0011）
- M11 人设边界与澄清流程（T0015，ADR-0012）
- M12 核心技能与 MCP 收敛（T0016，ADR-0013）
- M13 项目登记表（T0017，ADR-0014）
- M14 设计草案落点（T0018，ADR-0016）
- M15 审核策略实现（T0023，ADR-0018）
- M16 提交门与任务变更边界（T0029，ADR-0019）
- M17 提交包装（T0030）
- M19 设计文档提交通道（T0032，ADR-0021）
- M6 常驻 super agent（T0019–T0028，ADR-0015、ADR-0017）
- M18 会话内 mermaid 图（T0033–T0034；T0035 收尾，ADR-0020）
- M20 Zeus 常驻 Agent 侧栏入口（T0036；ADR-0022）
- M21 三 Agent 协作与制作技能化（T0037–T0038；ADR-0023）
- M22 Metis 意图判断与现状调查（T0039）
- M23 Zeus 会话自举与工作区归属（T0040；ADR-0024）
- M25 Athena 四类意图（T0041）
- M26a 上下文预算与启动瘦身（T0042）
- M26b 批量复核（T0043）
- M27 设计变更回流与双会话指针（T0044；ADR-0028）
- M28 Zeus 独立会话与标题（T0045；ADR-0029；工作区归属由 M29 取代）
- M30a Zeus Work Thread 插件面（T0047；账本、路由、handoff、右侧线程页）
- M31 Zeus 侧栏任务同步（T0048；任意会话可见、worker/resident 分流、原子结算）
- M32 Zeus 人设与声音（T0049；SOUL 管身份与说话，`resident.md` 只管运行）
- M33 Zeus worker 普通会话（T0050；`agents.create` + attach + followup；ADR-0034）
- M34 Zeus 入口每次新建（T0051；`forceNew` 独立创建，卡片仍打开最近一条）
- M35 任务范围、初始 Agent 与完成通知（T0052；system/project、preset 校验、标题、done 通知）
- M36 项目级 Git 工作流（T0053–T0060；P0–P2 验收，flow 节点不做，P3 不排期；ADR-0037）

进行中：

- 无。

下一步：

- M37 Agent/会话模型：M37a 会话账本与事件观察（T0061）、M37b Zeus 主 Agent 会话（T0062）、M37c Argus 复核（T0063）、M37d 设计交接（T0064）、M37e 本仓作者侧约束（T0065）完成；P0b 插件自有 `check` 节点待建（ADR-0040）。

未启动/阻塞：

- M30b 多会话 hub 已关闭（D0040），不再排期。
- M37e P0b 插件自有 `check` 节点：未启动；读 `.hnflow/checks.json` 执行登记命令，不改宿主；待建任务（ADR-0040）。

## 3. 测量基线

改动前后用同一方法量：

- 常驻规则：`capability-groups/core/rules/` 中 `on_demand` 为假的文件字节和（`global.md` 2280 + `project-protocol.md` 4959 = 7239B）。
- 技能索引：12 个 `SKILL.md` 的 `description` 字符和（794 字）。
- 启动读序：`hnflow-stack brief` 输出 + brief 指向的当前契约 + 相关设计 §5/§6，折 token（估算 `CJK/1.5 + ASCII/4`）。
- 每轮固定开销：`▤` 预览的「规则」「技能」「MCP」三段字节数。

## 4. 待决策

无。

常驻 Agent 设计（`docs/designs/m6-resident-agent.md`）已全部拍板：D1 派发单位 = 工作会话（D0008）；D2 接受底层换段（D0009）；D3 不接 `run-ended`（D0010）；D4 能力地图运行时只读（D0014）；D5 回复写账本并唤醒 resident（D0015）；D6 记忆 index-first + grep（D0016）；D7 worker 可见可打开（D0017）；D8 完成分级唤醒（D0018）；D9 审批由人答（D0019）；P3 以手动归档/换段收尾，自动阈值与向量检索不做（D0020）。边界见 ADR-0015 与 ADR-0017。

其余决策先进 `log.md` 台账；升级为 ADR 的条件见 `capability-groups/core/references/project-truth.md` §5。

## 5. 变更记录

`revision` 只在里程碑变化与待决策增删时变；日常改动看 git。

| revision | 日期 | 变更 |
| --- | --- | --- |
| 15 | 2026-11-26 | 工作流 v2（ADR-0011）：三档任务、决策台账、删任务板、读序缩短；已完成里程碑压成一行，变更记录交 git |
| 16 | 2026-11-26 | 人设与制作边界（ADR-0012）：Athena 只提醒不切换、Metis/Daedalus 不设提问上限、Daedalus 方案确认后制作、落盘判据细化；T0014 并入 history |
| 17 | 2026-11-26 | code-intel 收敛（ADR-0013）：删 codegraph 与 code-intel，grep.app 与技能进 core；删 git-master/agents；T0015 并入 history |
| 18 | 2026-11-26 | 项目登记表（ADR-0014）：仓库根 gitignored `projects.local.json`，激活时 upsert；新增 `hnflow-stack projects`；AGENTS 加查询规则 |
| 19 | 2026-11-26 | T0017 验收归档：项目登记表与 `hnflow-stack projects` 落地，M13 完成；T0017 并入 history |
| 20 | 2026-11-26 | M6 常驻 Agent 设计草案落盘，§4 列出四个待拍板选择 |
| 21 | 2026-11-26 | 设计并入 dsh 插件（ADR-0015）；记忆改 md index-first；右侧边栏任务卡片；草案按 ADR-0004 折进 §5，删独立设计文件 |
| 22 | 2026-11-26 | D1 拍板：v1 派发单位用工作会话（D0008），不直接派 flow run |
| 23 | 2026-11-26 | D2 拍板：接受底层换段（D0009）；补上下文阈值、epoch 存档与历史 tab 分段加载 |
| 24 | 2026-11-26 | D3 收口：v1 不接 `run-ended`，工作会话完成用 DSH 通知（D0010） |
| 25 | 2026-11-27 | 设计草案落点（ADR-0016）：新增 `docs/designs/`；M6 草案移出 plan §5；M14 进行中 |
| 26 | 2026-11-27 | T0018 验收归档：设计草案落点与 M6 草案迁出 plan，工作流去会话化；T0018 并入 history |
| 27 | 2026-11-27 | M6 设计定稿：D4–D9 拍板（D0014–D0019），草案 `decided`，新增 ADR-0017 worker 边界；待决策清空 |
| 28 | 2026-11-27 | 审核策略（ADR-0018）：项目 `code_review` 默认 skip、task 继承/显式覆盖、功能验收人验、非 UI 批量验收、重构 auto-done 窄口；设计 `decided`，实现待 T0023 |
| 29 | 2026-11-27 | 审核策略实现（T0023）：M15 进行中；T0022 转 review；提示词同步项目策略、任务字段、批量验收与实现完成提交 |
| 30 | 2026-11-27 | T0022/T0023 验收归档：常驻 P1 派发与审核策略提示词落地；M6 实施与 M15 完成；常驻规则基线 4998B |
| 31 | 2026-11-27 | M6 P3 收尾（T0024–T0028）：记忆、能力地图、设置页、历史/手动归档、归档并开新段验收；草案 `implemented`；自动阈值与向量检索不做（D0020） |
| 32 | 2026-11-28 | 提交门与任务变更边界（ADR-0019）：`kind/scope` 声明范围；`guard` + 项目薄壳 hook；`archive` 写 history/plan；M16 进行中（T0029） |
| 33 | 2026-11-28 | T0029 验收归档：提交门与任务变更边界 |
| 34 | 2026-11-28 | 提交包装（T0030）：`hnflow-stack commit` 先 guard 再 `--no-verify`，避开 DSH 沙箱下会失败的 sh hook；M17 进行中 |
| 35 | 2026-11-28 | T0030 验收归档：提交包装命令 |
| 36 | 2026-11-28 | M18 会话内 mermaid 图设计定稿（ADR-0020）：渲染层进 `plugins/dsh`，vendor UMD 懒加载；core 加常驻规则与 `mermaid-diagrams` 技能；待建两个 M 与一个 docs 任务 |
| 37 | 2026-11-28 | M17 状态修正：T0030 已归档、M17 完成；当前无进行中任务；M18 待建契约 |
| 38 | 2026-11-28 | T0031 验收归档：提交 M17 状态修正与 mermaid 设计定稿 |
| 39 | 2026-11-28 | 设计文档提交通道设计定稿（ADR-0021）：`docs:` 提交只走设计真相层、不需要活动任务；代码仍走任务；M19 待建 T0031 |
| 40 | 2026-11-28 | 设计文档提交通道任务号修正：T0031 已被 mermaid 设计定稿归档占用，改用 T0032，并修正设计/计划引用 |
| 41 | 2026-11-28 | T0032 验收归档：设计文档提交通道 |
| 42 | 2026-11-28 | M20 Zeus 常驻 Agent 入口设计定稿（ADR-0022）：`sidebar.session.action` 入口、SOUL.md、显示名 Zeus；preset id 保持 `resident`；待建一个 M 契约 |
| 43 | 2026-11-28 | T0032 验收归档：记录 D0023 开发原则 |
| 44 | 2026-11-28 | T0033 验收归档：会话 mermaid 围栏渲染层 |
| 45 | 2026-11-28 | M21 三 Agent 协作与制作技能化设计定稿（ADR-0023）：删 Daedalus；人切换 + 五行交接卡；Athena 独立 S 档；新增 `capability-authoring` skill；待建两个契约 |
| 46 | 2026-11-28 | T0034 验收归档：mermaid 技能与常驻规则 |
| 47 | 2026-11-28 | M18 收尾：chat-mermaid spec、客户端 fence 入口、基线 6456B/556 字/9 技能；mermaid 设计转 implemented |
| 48 | 2026-11-28 | T0035 验收归档：mermaid 收尾文档与基线 |
| 49 | 2026-11-28 | T0036 验收归档：Zeus 常驻 Agent 侧栏入口与身份 |
| 50 | 2026-11-28 | M20 完成（T0036 已归档），M21 待建；计划 revision 升至 50 |
| 51 | 2026-11-28 | M22 设计前现状调查设计定稿：设计阶段按需读代码回答现状；待建一个 M 契约 |
| 52 | 2026-11-28 | M21 代码与文档完成，待人验：三 Agent、删除 Daedalus、`capability-authoring` 与交接卡；基线 6976B/660 字/10 技能；设计转 implemented |
| 53 | 2026-11-28 | M23 Zeus 无工作区自举设计定稿（ADR-0024）：首次打开用 `POST /api/resident/session` 直接建会话，不选/不绑工作区；待建一个 M 契约 |
| 54 | 2026-11-28 | T0037 验收归档：三 Agent 人设与制作技能化 |
| 55 | 2026-11-28 | T0038 验收归档：M21 用户文档同步 |
| 56 | 2026-11-28 | M21 完成（T0037/T0038 已归档）；下一步 M22，M23 排后 |
| 57 | 2026-11-28 | M24 Metis 每轮意图判断设计定稿：现状/只答/分析不落盘，只有“落盘方案”写 docs；待建一个 M 契约 |
| 58 | 2026-11-28 | T0039 验收归档：Metis 意图判断与现状调查 |
| 59 | 2026-11-28 | M22 完成；取消 M24，`metis-intent` 由 `design-status-check` 取代；下一步 M23 |
| 60 | 2026-11-28 | T0039 归档提交 |
| 61 | 2026-11-28 | M25 Athena 四类意图、M26 批量独立复核设计定稿：Athena 加意图门，M 任务按批、L 任务单审；待建契约 |
| 62 | 2026-11-28 | M26 批次改为不设条数上限：3 条只作触发线，按 40k token/600 行预算拆批（ADR-0026）；待建契约 |
| 63 | 2026-11-28 | M26 扩为上下文预算 + 批量复核：启动 `brief`、AGENTS 去重、task-loop 精简；复核改为用户/里程碑触发，批次共享设计/verify 摘要/reviewer 自读 diff（ADR-0027）；拆 M26a/M26b |
| 64 | 2026-11-28 | T0040 验收归档：Zeus 会话自动归属工作区 |
| 65 | 2026-11-28 | M23 完成（T0040 已归档）；下一步 M25、M26a/M26b |
| 66 | 2026-11-28 | M26a 实现：brief、AGENTS 去重、task-loop 45 行与 advanced references；规则基线 7239B |
| 67 | 2026-11-28 | 恢复 `athena-intent.md` 为 `decided` 并重新链入活动设计；T0041 待 Metis 回填成本与收尾 |
| 68 | 2026-11-28 | T0041 验收归档：Athena 四类意图判断 |
| 69 | 2026-11-28 | T0042 验收归档：上下文预算与启动瘦身 |
| 70 | 2026-11-28 | M26b 批量复核开工（T0043）；T0019–T0042 已验收 |
| 71 | 2026-11-28 | T0043 转 review；M26b 待复核 |
| 72 | 2026-11-28 | T0043 验收归档：批量独立复核 |
| 73 | 2026-11-28 | M25/M26 收尾：三份设计转 implemented，回填 T0040 工作区归属；下一步 M7 |
| 74 | 2026-11-28 | M27 设计变更回流与双会话指针设计定稿：task 固定段、review FAIL(design)、brief 显示 blocked 与设计 hash（ADR-0028）；待建 L 契约 |
| 75 | 2026-11-28 | M27 实现完成（T0044 `review`）：设计变更请求、FAIL(design)、brief blocked/hash、测试；下一步复核与验收 |
| 76 | 2026-11-28 | T0044 验收归档：设计变更回流与双会话指针 |
| 77 | 2026-11-28 | M28 Zeus 独立会话与标题设计定稿（ADR-0029）：resident 会话不归属工作区、打开时解绑、标题固定 Zeus；待建 M 契约 |
| 78 | 2026-11-28 | T0045 验收归档：Zeus 独立会话与标题 |
| 79 | 2026-11-28 | 回填 M28 设计为 implemented：非 live 只解绑、POST 带 catalog cwd、测试边界 |
| 80 | 2026-11-28 | M29 Zeus 普通会话归 DSHWorkspace 设计定稿（ADR-0030）：会话 attach/pin、标题 Zeus、取消分段、billion-context 可选、自有产物与记忆进 `DSHWorkspace/zeus`；待建 L 契约 |
| 81 | 2026-11-28 | Zeus 工作与编排设计定稿（ADR-0031）：单入口 Work Thread、active Agent 前台路由；知识/能力/计划/派发并入 `zeus-operations.md`；不保留独立 work-thread 草案；M30a/M30b 待建 |
| 82 | 2026-11-28 | T0046 验收归档：Zeus 普通会话归属 DSHWorkspace |
| 83 | 2026-11-28 | T0047 验收归档：Work Thread 账本、路由与 handoff |
| 84 | 2026-11-28 | M30a 完成：T0047 已验收；M30b 客户端 hub 依赖 DSH 多会话 API，列为待拍板 |
| 85 | 2026-11-28 | 决定 M30b 暂缓，先转 M7；M30b 等 DSH 多会话 API 就绪后另开任务（D0038） |
| 86 | 2026-11-28 | M7 关闭：T0009 已覆盖七层 P0–P2，框架仓库无新提交；`zeus-workspace-session.md` 转 implemented |
| 87 | 2026-11-28 | M31 Zeus 侧栏任务同步设计定稿（ADR-0032）：Host 观察任务关联会话的 `session/event`，摘要与 progress 入账本；右栏全局显示、卡片跳 worker；不依赖 M30b |
| 88 | 2026-11-28 | 关闭 M30b（D0040），不再排期；M31 转当前里程碑 |
| 89 | 2026-11-29 | T0048 验收归档：M31 任意会话的 Zeus 进度侧栏 |
| 90 | 2026-11-29 | M31 完成：T0048 已验收；当前无进行中里程碑 |
| 91 | 2026-11-29 | `zeus-operations.md` 转 implemented：M30a/M31 已由 T0047/T0048 实现，M30b 关闭 |
| 92 | 2026-11-29 | Zeus 人设设计定稿（D0041）：SOUL 管身份与说话，`resident.md` 只管运行；句长 2–5 句、去重、补测试；M32 待建 |
| 93 | 2026-11-29 | M33 worker 普通会话设计定稿（ADR-0033）：`sessions.create({workspaceId,agentPreset})` 创建即 attach；dispatch 自己结算；不再走 subagent |
| 94 | 2026-11-29 | T0049 验收归档：M32 Zeus 人设与声音 |
| 95 | 2026-11-29 | M32 完成：`zeus-persona.md` 转 implemented，T0049 已验收；下一步 M33 worker 普通会话 |
| 96 | 2026-11-29 | M33 设计修正（ADR-0034，D0043）：改用 `agents.create` + `workspace.attachSession` + `followup`；`turn/end` 结算；审批事件暂停超时；`finish` 移出 serial |
| 97 | 2026-11-29 | M34 设计定稿（ADR-0035，D0044）：Zeus 入口每次点击新建；`forceNew` 绕过复用；卡片“打开 Zeus”仍打开最近一条 |
| 98 | 2026-11-29 | T0050 验收归档：M33 Zeus worker 作为工作区普通会话 |
| 99 | 2026-11-29 | M33 完成、M34 实现进入 review（T0051）：入口 `forceNew` 新建；卡片仍打开最近一条 |
| 100 | 2026-11-29 | M35 Zeus 任务创建策略设计定稿（ADR-0036，D0045）：system/project scope、默认 hnflow、创建时选 Agent、标题、终态通知 |
| 101 | 2026-11-30 | M36 项目级 Git 工作流设计定稿（ADR-0037，D0046）：main/dev/feat、模块感知、策略 + delivery runner、AI/人工 review、多 feature 串行；Unity 用通用 workspace/CI 接入，不设专用模式 |
| 102 | 2026-11-30 | T0051 验收归档：M34 Zeus 入口每次新建会话 |
| 103 | 2026-11-30 | T0052 验收归档：任务范围、初始 Agent 与完成通知 |
| 104 | 2026-11-30 | M34/M35 设计转 implemented；下一步 M36 P0 |
| 105 | 2026-11-30 | M36 P0a 进入 review：`.hnflow/git.json`、`delivery validate/plan`、规范与技能 |
| 106 | 2026-11-30 | T0053 验收归档：M36 P0a Git 策略与 delivery plan |
| 107 | 2026-11-30 | M36 P0b 本地交付 T0054 启动：`delivery branch/status/commit` |
| 108 | 2026-11-30 | T0054 验收归档：M36 P0b 本地 branch/status/commit |
| 109 | 2026-11-30 | M36 P0b 远端交付 T0055 启动：`delivery push/pr/ci` |
| 110 | 2026-11-30 | T0055 验收归档：M36 P0b 远端 push/pr/ci 完成 |
| 111 | 2026-11-30 | M36 P0 review 闭环设计确认：确定性记录 + gate，AI 不写 approval |
| 112 | 2026-11-30 | M36 P0 review 闭环进入 review：`delivery review record/check`，AI 记录按 head 失效，人工批准可强制 |
| 113 | 2026-11-30 | T0056 验收归档：M36 P0 review 记录与 gate |
| 114 | 2026-12-01 | M36 P0 完成；下一步 P1 合并队列、`activeBranches` 上限与 worktree |
| 115 | 2026-12-01 | M36 P1 队列锁与并发上限进入 review（T0057）：`delivery queue acquire/release/status/check`、branch 上限 |
| 116 | 2026-12-01 | T0057 验收归档：M36 P1 合并队列锁与并发上限 |
| 117 | 2026-12-01 | M36 P1 worktree 隔离进入 review（T0058）：`delivery worktree create/list/remove`，兄弟目录、复用分支、拒绝脏树 |
| 118 | 2026-12-01 | T0058 验收归档：M36 P1 worktree 隔离 |
| 119 | 2026-12-01 | M36 P1 模块依赖集成测试进入 review（T0059）：`delivery test --task` 运行受影响模块及依赖方 |
| 120 | 2026-12-01 | T0059 修复超时进程树：进程组终止，避免挂起命令永久阻塞；补传递依赖、多命令、`.venv` 用例 |
| 121 | 2026-12-01 | T0059 超时收尾有界：杀进程组后再等 2s，脱离组子进程不再让命令无界挂起 |
| 122 | 2026-12-01 | T0059 超时输出改临时文件，去掉阻塞读线程；脱离组的孙进程场景补回归 |
| 123 | 2026-12-01 | T0059 复审 PASS；无改动路径 JSON 加 `no-changes`，超时口径与实现对齐 |
| 124 | 2026-12-01 | T0059 验收归档：M36 P1 模块依赖集成测试 |
| 125 | 2026-12-01 | M36 P2 策略发现与漂移检查进入 review（T0060）：`delivery discover`、`doctor`、`plan --check` |
| 126 | 2026-12-01 | T0060 复核 PASS；provider 读 remote、空 CI 目录不算配置、`--check --json` 仅报结果 |
| 127 | 2026-12-01 | T0060 验收归档：M36 P2 策略发现与漂移检查 |
| 128 | 2026-12-01 | 关闭 M36：delivery flow 节点不做（D0047），P3 不排期；`git-workflow.md` 转 implemented |
| 129 | 2026-12-02 | Agent/会话模型设计定稿（ADR-0038）：Athena 默认、Zeus 常驻调度、Metis/Hephaestus 独立主会话、Argus SubAgent；会话账本与设计回馈；M37 待开发 |
| 130 | 2026-12-02 | T0061 验收归档：M37a 会话账本与事件观察 |
| 131 | 2026-12-02 | T0065 blocked_on design：M37e P0 拆为本仓作者侧约束与宿主确定性节点；本仓按 B 收尾，宿主节点另立（D0049） |
| 132 | 2026-12-02 | T0062 验收归档：M37b Zeus 创建与复用主 Agent 会话 |
| 133 | 2026-12-02 | T0063 验收归档：M37c Argus 人设与复核分流 |
| 134 | 2026-12-02 | T0064 验收归档：M37d 设计讨论交接与回馈 |
| 135 | 2026-12-02 | T0065 验收归档：M37e flow P0 缺口与本仓作者侧说明 |
| 136 | 2026-12-02 | M37e P0b 改插件自有 `check` 节点（ADR-0040，D0051）：`.hnflow/checks.json` + `registerNodeKind`，不改 DSH 宿主；`verify` 不加 command |
| 137 | 2026-12-02 | T0066 验收归档：提交门支持 blocked 设计请求的契约提交 |
| 138 | 2026-12-02 | T0067 验收归档：插件自有 check 节点（P0b-1） |
| 139 | 2026-12-02 | T0068 验收归档：check 节点文档与 Argus 证据（P0b-2） |
| 140 | 2026-12-02 | T0069 验收归档：check 节点批量执行与并发（P0b-3a） |
| 141 | 2026-12-02 | T0070 验收归档：check 节点缓存（P0b-3b） |
| 142 | 2026-12-02 | T0071 验收归档：tmpdir 链接处理修复（CI 红） |
