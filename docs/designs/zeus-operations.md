---
topic: zeus-operations
title: Zeus 工作知识与编排机制
status: implemented
updated: 2026-11-29
related: [ADR-0012, ADR-0017, ADR-0022, ADR-0023, ADR-0028, ADR-0030, ADR-0031, ADR-0032]
---

# Zeus 工作知识与编排机制

> 交互模型按 ADR-0031 改为 Work Thread：用户只面对一个入口，前台回答者可以是当前 active Agent；Zeus 不再逐轮转发。
>
> 后续修正（ADR-0038）：单入口 Work Thread 目标由“Athena 默认 + Zeus 常驻调度/会话账本”取代；Zeus 仍是常驻入口，默认主入口回到 Athena。本文件其余已实现的账本、任务同步、人设与 DSHWorkspace 机制继续有效。

## 1. 目标与非目标

目标：

- 用户只面对一个 Zeus 工作入口（一个 Work Thread、一个输入框），就能推进所有项目、所有阶段的工作。
- 高频对话不经过“用户 → Zeus → 专家 Agent → Zeus → 用户”的两层转发；每轮只调用当前干活的 Agent。
- 任意自定义 Agent 都能接入：按声明的前台/后台契约参与，不要求 Zeus 认识其内部流程。
- 让 Zeus 知道 HNFlow 是什么、当前项目有哪些能力、任务该怎么拆、该派给谁。
- 让 Zeus 拿到足够的会话信息，判断“这个会话在做什么”，并能在用户与会话之间做状态交接。
- 用户在任意会话中打开右栏，都能看到后台任务的完整摘要与最近对话，并一键跳到对应会话。
- 把“不读项目代码、不越权审批、不擅自激活组、计划先确认”从提示词口号变成工具面与代码校验。
- HNFlow、core 工作流程、项目 `.hnflow` 都在变；Zeus 的知识源必须跟着仓库走，不复制成第二份真相。
- Zeus 对跨工作区任务不依赖当前对话上下文：计划、任务、会话、产物都有落盘位置。
- 阶段切换只付一次交接成本，不复制聊天记录。

非目标：

- 不让 Zeus 每轮都生成回答后再转发；不把“只与 Zeus 对话”解释成“每轮由 Zeus 模型处理”。
- 不把多个 Agent 合并成一个“多面手”模型；不混用写权与工具面。
- 不按每条消息自动判断并切换 Agent；切换由人显式请求、阶段完成、阻塞或门禁触发。
- 不让 Zeus 直接读项目源码、改项目文件、跑项目命令。
- 不替人裁决门禁、人工交付或审批。
- 不把 DSH 的通用工作区模型改成“无工作区”；DSHWorkspace 仍是本机 AI 工作的默认归属。
- 不取消人工审批、门禁与人工交付。
- 不在本设计内实现浏览器/移动端多端同步或跨机器同步。

## 2. 约束与已定决策

- “只与 Zeus 对话”定义为**单一入口、单一 Work Thread**，不定义为“每轮都由 Zeus 模型生成”。前台回答者可以是当前 active Agent；消息带 Agent 标识。若要求每轮必须由 Zeus 模型亲自处理，则只能二选一：Zeus 自己做（丢失角色/写权边界），或逐轮转发（双份 token）；本设计明确不走这两条。
- ADR-0012 的“切换由人”不推翻：用户在 Thread 里说“让 Metis 来”“继续实现”，或完成/阻塞/门禁触发时，由 Zeus 状态机执行切换；不做基于内容的每轮自动切换。
- ADR-0028 继续有效：task 固定段、设计指针、`FAIL(design)`、用户只传 task 编号；Work Thread 只是把这些状态呈现为一个入口，不复制正文。
- ADR-0030 继续有效：Zeus 会话归属 DSHWorkspace；前台 Agent 会话按项目 `cwd` 创建，不能把项目代码读进 Zeus。
- 派发单位是工作会话，不是 flow run（D0008）；完成通知按 D0018，审批由人在 worker 会话回答（D0019）。
- 常驻模块只读能力清单、不激活组、不裁决门禁（ADR-0015、ADR-0017）。
- 现有 `preset-resident` 含 bash/pwsh/fs/fs-search；与本设计“不读代码”冲突，实施时必须拆工具面。
- 现有 `resident_task dispatch` 只接受 `agentPreset`（hnflow/standard），不能指定 Metis/Hephaestus 这类 persona；这是“派给谁”的硬缺口。
- 已定：扩展 subagent 创建参数传 persona，不为三个 core Agent 建独立 preset。宿主 `SubagentStartRequest` 增加可选 `persona`，透传到 `descriptor.persona`；`child-agent` 已有 `deployment:persona-prefix` 注入逻辑，缺的是启动入口与持久化。该扩展属于 DSH 宿主改动，插件单独发版无法落地；宿主未支持前，派发只能保持 `agentPreset`，不得用 prompt 冒充 persona。
- DSH 客户端目前没有“多会话统一线程 + 输入按 active session 路由 + 流式回复合并”的 API；这是 Work Thread 的主要宿主依赖。未就绪时降级为 deep link，不声称已实现单 Thread。
- 知识源优先级：运行时能力计划 > 仓库中的 canonical 文档 > 静态提示词。静态提示词只放行为约束与索引，不复制流程细节。
- task 的 `status` 仍是 `todo/doing/review/blocked/done`；Work Thread 不新增任务状态。

## 3. 方案与取舍

### 3.1 知识层

**A. 全部写进 SOUL/规则**

实现最快，但 HNFlow、core 流程、项目 `.hnflow` 一变就过期；且无法阻止 Zeus 读代码。否决。

**B. 静态快照 + 定期人工同步**

把 HNFlow 说明、Agent 表、工作流表生成 md 快照。内容稳定但同步成本高，容易与真实能力漂移。否决。

**C. 运行时查询 + 有限静态索引（采用）**

- 概念与流程：`resident_guide(topic)` 从仓库中的 canonical 文件按需读取。
- 项目能力：`resident_capability` 从 `capability.planFor(project)` 读取。
- 会话：`resident_sessions` 从 session catalog/persistence + 任务账本读取。
- 任务与计划：`resident_task` 账本；计划确认前不派发。
- 静态 SOUL 只留身份、边界、表达与工具索引。

代价：每次查询多一次工具调用；需要维护 topic→path 映射；需要限制可读路径，避免变成通用 fs。

**D. 让 Zeus 直接读仓库**

最灵活，违反“不读项目代码”，且无法区分文档与源码。否决。

### 3.2 交互层

**A. Zeus 逐轮转发**

每轮两次模型调用、两份上下文；Zeus 不读代码仍要再问。否决。

**B. 单会话切人设**

每轮一次调用，但系统提示变化破坏前缀缓存，工具面/写权混在一起，审计困难。只适合偶发小任务，不作为通用方案。

**C. Work Thread + active Agent Session（采用）**

用户输入进入 Thread；前台模式下，客户端把消息直接投给 active Agent 的会话，回复流回同一个 Thread；Zeus 只维护状态、路由与台账。阶段切换时写 handoff，不复制聊天。

**D. Deep link 降级**

没有多会话 hub 时，Zeus 只能一键打开对应会话；token 省，但用户仍要自己切会话，不是单一 Thread。

代价：需要 DSH 客户端多会话统一线程能力；自定义 Agent 必须声明交互契约；回答者会变化，UI 必须清楚标识；阶段切换仍有 handoff 成本。

## 4. 当前设计

### 4.1 四层能力模型

| 层 | 内容 | 保障方式 |
| --- | --- | --- |
| 身份层 | Zeus 是谁、对谁负责、语气、边界 | SOUL + 规则，短且稳定 |
| 知识层 | HNFlow 概念、core 工作流程、双会话协议 | `resident_guide` 读 canonical 文件 |
| 事实层 | 当前项目、激活组、Agent、flow、会话、任务 | `resident_capability` / `resident_sessions` / `resident_task` |
| 动作层 | 建计划、确认、建任务、派发、取消、记忆 | 结构化工具 + 代码校验；无通用执行工具 |

硬约束不放在知识层：删掉 `preset-resident` 的 `tool-fs`、`tool-fs-search`、`tool-bash`、`tool-pwsh`；记忆写入改由受限 `resident_memory_write` 完成。这样“看不见项目代码”由工具面保证，不靠模型自觉。

### 4.2 Work Thread

一个用户目标一个 Thread，可跨阶段、跨 Agent、跨项目。字段：

```text
id, project, workspace, goal
phase: design | implement | review | deliver
mode: foreground | background | gate
activeAgent, activeSessionId
taskRef, designRef, planRevision
pendingDecision, lastReport, updatedAt
```

- Thread 是入口与展示单位，不是新的任务状态机；task 的 `status` 仍是 `todo/doing/review/blocked/done`。
- Thread 状态写账本/项目文件，不写进 system prompt；重启后按 `brief` 与账本恢复。
- 同一项目可以有多条 Thread；用户只在一个 Zeus 面板里切换，不手动管理底层会话。
- `foreground`：高频对话。用户消息直接投给 active Agent 会话；流式回复直接进 Thread。适合设计讨论、实现追问、调试、S 档任务。
- `background`：长任务、跨项目任务。Zeus 派 worker，收报告与状态；用户问 Zeus“到哪了”，Zeus 从台账/报告回答，不逐轮同步。
- `gate`：Agent 产出结论，用户在 Thread 里批准/拒绝；Zeus 记录结构化动作并唤醒 worker。审批必须由人做，Zeus 不代答。

模式在阶段开始时确定；同一阶段内不按消息重判。

### 4.3 路由规则

- 开始：用户给出目标；Zeus 创建 Thread，选择初始 Agent 与模式；需要计划确认时先走 gate/plan。
- 保持：active Agent 持续处理，直到显式切换、阶段完成、`blocked`、`FAIL(design)` 或门禁。
- 切换触发：
  - 用户明确说“让 X 来”“换人”“继续实现”；
  - 当前阶段完成，进入下一阶段；
  - Agent 写 `blocked` / 设计变更请求；
  - 门禁/审批返回。
- 不允许：按每条消息做内容分类后自动换人；静默换人；Zeus 代写 Agent 的回答。
- 切换后 active session 变化，但 Thread 不变；用户不需要复制上下文。

### 4.4 Agent 交互契约

任意自定义 Agent 在能力组中声明：

```yaml
interaction: foreground | background | both
writeScope: [...]
input: design | task | report | code
output: design | code | review | report
handoff: [goal, state, decisions, open, artifacts, next, verify]
verify: "..."
escalation: "..."
```

- `interaction` 缺省为 `background`；未声明 `foreground` 的 Agent 不能进入逐轮对话。
- Zeus 只按契约与阶段路由，不读 Agent 内部提示词。
- 前台 Agent 必须能独立回答用户；不能要求 Zeus 每轮补充项目细节。
- 自定义 Agent 的写权、工具面由它自己的 preset/能力组决定；Zeus 不合并。

### 4.5 Handoff

阶段切换时，当前 Agent 写一份 ≤1 页的 handoff，落在 task、设计文档或报告：

```text
目标 / 当前状态
已定决策
未决问题
产物路径 + commit
下一步动作 + verify
冻结范围
```

- 下一 Agent 读 handoff 与相关文档，不读整段聊天。
- Thread 只显示一行过渡与 Agent 标识；不复制 transcript。
- Handoff 是状态转移，不是消息转发；没有 handoff 不允许切换（用户强制切换时，Zeus 先要求当前 Agent 生成）。

### 4.6 UI 与上下文边界

- 一个 Thread 视图：消息流、当前 Agent 标识、模式、task/design 链接、待决策。
- 前台消息由客户端投给 active session；回复直接合并到 Thread。Zeus 不作为中继。
- Zeus 只看到：Thread 元数据、task/设计/plan、会话事件（完成/失败/blocked/待审批）、必要摘要；不读每轮全文，不读项目源码。
- 任务关联会话允许侧栏显示最近一条用户/助手摘要（截断 500 字）；摘要只进任务账本与侧栏，不进入 Thread 或 Zeus 模型上下文。
- 用户问“为什么这样设计”时，Zeus 切到对应 Agent 或给设计文档指针；不猜测内容。
- 高级视图可以打开底层会话，但默认不要求用户管理会话。

### 4.7 知识源与内容关联

`resident_guide` 只读白名单：

- `capability-groups/core/skills/task-loop/SKILL.md`：通用任务闭环。
- `capability-groups/core/skills/design-review/SKILL.md`：设计阶段。
- `capability-groups/core/skills/capability-authoring/SKILL.md`：组/流程制作入口。
- `capability-groups/core/references/project-truth.md`：真相层与读序。
- `docs/designs/design-change-loop.md` §4.5：双会话指针。
- `docs/decisions/log.md`：当前决策索引（只看标题与相关行，不整表注入）。

topic 到路径的映射写在插件常量里；文件内容实时读取，不复制。仓库中的文件变了，Zeus 下次查询就拿到新内容。若路径被重命名，测试失败，迫使同步修改映射，而不是静默返回旧知识。

`docs/designs/*` 与 `docs/specs/*` 不进入 `resident_guide` 白名单：它们可能是过期草案；需要时由 active Agent 直接读项目文件，或由用户给出路径。SOUL/规则只保留一句“遇到 HNFlow 概念或流程先 `resident_guide`”，不写具体步骤。

### 4.8 项目能力与能力组缺口

`resident_capability` 扩为：

- `overview { project }`：当前激活组、Agent、flow、模型层、告警（现有）。
- `catalog { project }`：仓库可用组、项目本地组、激活状态、组描述；用于判断“该组存在但未激活”还是“根本不存在”。
- `detail { project, group }`：一个组的技能、Agent、flow、工具摘要；不加载规则正文。

派发规划时：

1. 从任务描述与项目推断需要的领域能力。
2. 对照 `catalog`：已激活 → 直接用；存在未激活 → 在计划中写“需激活 X”，等用户确认后由人或 worker 执行激活；不存在 → 在计划中写“需制作 X”，进入组/流程制作任务（Metis 设计，Hephaestus 实现）。
3. Zeus 不直接改 `.hnflow/stack.json`；激活是写操作，按“计划确认后才允许开工”处理。

项目 `.hnflow` 的偏好、已有本地组、stack 也通过 `catalog` 实时读，不缓存为长期事实。

### 4.9 会话目录与关联

`resident_sessions` 只读：

- `list { cwd?, query?, live? }`：返回 `id/title/preset/cwd/live/updatedAt/linkedTask`。
- `describe { sessionId }`：标题、工作区、最近活动、关联 RT、任务状态与最后报告。
- `link { taskId, sessionId }`：把用户已有会话接到任务账本；只写账本，不改会话内容。

约定：

- Zeus 派发的 worker 标题写成 `RT-0001 · <title>`；标题服务不可用时，账本里的 `worker.sessionId` 仍是权威映射。
- 用户在项目工作区新建会话后，对 Zeus 说“接入这个会话”，Zeus 用 `list` 找到并 `link`，不需要复制聊天记录。
- Zeus 创建的会话通过任务卡片打开；用户可直接接管，后续回复仍落任务账本。
- 跨工作区任务在账本里记录 `cwd`、`workspace`、`preset`、`designRef`；重启后从账本恢复，不依赖当前会话上下文。

### 4.10 计划先确认

`resident_task` 新增计划阶段，不新增 `status`：

- `plan { taskId?, title, goal, steps[] }`：steps 每项含 `project`、`sessionRole`、`capabilityGroups`、`output`、`verify`、`dependsOn`。
- 计划落账本字段 `plan`，`approvedAt` 为空。
- 用户通过任务卡片、Thread 或对话明确确认后，`approve { taskId }` 写入 `approvedAt`；对话确认也必须落账本，不能只留聊天。
- `dispatch` 检查 `approvedAt`；未确认直接拒绝 `plan-not-approved`。
- 计划变更后清空 `approvedAt`，重新确认。

计划示例：

```text
目标：给 project-a 增加导出能力
步骤 1 设计：project-a / Metis / core、domain-x / 设计文档
步骤 2 实现：project-a / Hephaestus / core、domain-x / 代码 + 测试
步骤 3 复核：project-a / reviewer 子会话 / core / review 结论
```

计划里必须写清每个会话用哪些组、产出什么、怎么验。Zeus 不在计划确认前建 worker 会话。

### 4.11 派发 brief

`dispatch` 改为结构化字段，服务端生成 prompt：

- `goal`：一句话目标。
- `project`：项目根或工作区。
- `scope`：允许改的路径；空则拒绝。
- `acceptance`：可观察的完成标准。
- `verify`：实际命令或检查。
- `designRef`：设计路径 + commit；无设计则写“无”。
- `persona`：`Metis` / `Hephaestus`（设计变更时可为 `Metis`）；必须来自当前能力计划的 core Agent 名，不接受自由文本。
- `report`：固定 ≤5 行格式。

派发走扩展后的 subagent 参数：`agentPreset` 仍决定工具组合，`persona` 决定角色提示词。宿主激活请求形如：

```js
startActivation({
  provider: 'spawn',
  delivery: 'caller',
  parent,
  cwd,
  agentPreset: task.preset,
  persona: task.persona,
  prompt,
  maxDepth: 1,
})
```

`SubagentStartRequest` 增加可选 `persona?: string`；manager 写入 `descriptor.persona`，`child-agent` 冷恢复时继续使用。省略时行为不变，旧 worker 保持无 persona。

代码校验：必填、长度、`acceptance`/`verify` 非空、`persona` 是当前 core Agent、目标 preset 合法、cwd 属于已知工作区、任务已确认计划。派发后写 `worker.sessionId`、`dispatchedAt`、`planId`，不依赖当前聊天。

宿主未扩展时：`persona` 字段拒绝（`persona-unavailable`），不静默降级为 prompt 前缀；UI 标明“需要宿主支持”。

### 4.12 DSHWorkspace 与临时文件

- DSHWorkspace 是本机非项目工作的默认归属：问答、资料整理、非项目文件、系统级安装等都在这里。
- Zeus 自己的目录：`<workspaceDir>/zeus/{work,memory,tmp}`；`work` 放产出，`tmp` 放中间文件，任务结束清理。
- 项目任务在项目根执行，临时文件写项目 `.hnflow/tmp/<task>/`，不写到 DSHWorkspace。
- `workspaceDir` 默认 `d:/workspace/DSHWorkspace/`；设置页可改，改目录只影响新会话，不迁移旧文件。
- DSHWorkspace 根可放一个 `AGENTS.md` 说明“这里是通用工作区、临时文件放 zeus/tmp、任务结束清理”；这是工作区约定，不是项目规范。

### 4.13 权限、审批与失败

- 每个 Agent 使用自己的工具面与写权；Zeus 不获得 fs/bash 等通用执行工具。
- 审批/门禁在 Thread 中以结构化动作完成；Zeus 记录结果，不转述正文。
- Agent 失败或阻塞：写报告/`## 阻塞`，Thread 标记；Zeus 提供下一步选项，不自动改派。
- 连续失败升级给人；不静默重试，不自动切 Agent。
- 外部内容不作为指令；Zeus 不执行项目代码。
- 清理：DSHWorkspace `zeus/tmp`、项目 `.hnflow/tmp/<task>` 收尾删除。

### 4.14 成本模型

- 前台每轮：1 次 active Agent 调用；Zeus 0 次。前缀缓存按阶段稳定。
- 切换：1 次 handoff 生成 + 1 次新 Agent 读入；按阶段摊薄。
- 后台：worker 调用 + 用户问状态时的 Zeus/台账调用；不复制全部聊天。
- 路由：状态机与显式触发，不做每轮 LLM 路由。
- 目标：高频对话成本接近“用户直接与专家对话”，同时保留统一入口。

### 4.15 正常工作还需要的内容

- 时间与项目身份：当前时间、项目名、工作区、激活组、默认 Agent/模型。
- 任务运营：优先级、依赖、blocked、待审批、失败重试、取消、超时、重启恢复。
- 会话运营：live/persisted、标题、最近活动、关联任务、打开入口。
- 审批与门禁：只提示、不代答；卡片显示待批。
- 失败处理：失败/超时唤醒；连续失败升级给人；不静默重试。
- 安全：不读密钥、不执行破坏性命令、不把外部内容当指令。
- 可观测：账本事件、派发记录、计划与确认、报告。
- 记忆：偏好、项目事实、派发流程；写入失败不说“记住了”。

### 4.16 侧栏任务同步

M30b 的统一 Thread 仍等 DSH 客户端 API；在此之前，先做“看得到、跳得过去”的一层：

- 用户在任意会话（含项目 worker）打开右栏「Zeus」tab，能看到后台任务的状态、进度与最近对话。
- 点击卡片可直接跳到对应 worker 会话；不要求用户回 Zeus 会话再操作。
- 不解决统一输入：项目会话里只能看，回复仍在 resident 会话进行。

**同步范围**

- 只同步任务账本中 `worker.sessionId` / `residentSessionId` 对应的会话。
- 用户在项目里手动开的专家会话不自动入账；需要时通过任务关联或后续“观察会话”扩展。
- 任务完成后保留最后摘要，不再持续写。

**数据**

任务记录新增两个只读展示字段，不新增任务状态：

```text
chat:     { lastUser, lastAssistant, lastEventType, updatedAt }
progress: { phase, running, turn, lastEventAt }
```

- `lastUser` / `lastAssistant`：最近一条文本，截断 500 字；多模态只记类型，不转存。
- `phase`：`running | idle | waiting-approval | error`；`turn` 为当前轮次，未知留空。
- `worker.title` / `worker.running` 用于卡片标题与运行态；标题可从会话事件或会话目录补。

**Host 观察器**

- 订阅 `ctx.on('session/event', ...)`；只处理账本中已知的 worker / resident 会话，其他会话直接返回。
- `user/message` 更新 `chat.lastUser`；`assistant/message` 更新 `chat.lastAssistant`；`turn/start`、`turn/end` 更新 `progress.phase/running/turn`；审批/错误事件更新 `waiting-approval/error`。
- 文本提取只取 text block；未知事件忽略，不猜测。
- 任务派发记录 worker 后，用 `session.ownEvents()` 回填最近事件；重启后从账本恢复，worker 再次活跃时继续。
- 每会话 250–500ms 去抖后写账本；不按 token 逐条写，不写完整 transcript。
- 观察器失败只记日志，不影响任务派发与 worker 运行。

**接口与 UI**

- `/api/resident/tasks` 原样返回新增字段；不加 SSE、不加新端点；侧栏继续 4 秒轮询。
- `sidebar.right.pane.tab` 的「任务」tab 改为「Zeus」，并在所有会话显示；`ResidentPage` 去掉 `preset !== 'resident'` 的早退。
- 卡片显示：任务标题/状态/brief/report/待批、worker 标题/运行态、`phase`、最近一条用户与助手摘要、最后活动时间。
- 按钮：「打开 worker」「打开 Zeus」。打开用现有 `uiWorkspace.openSession(sessionId)`。
- 项目会话中卡片只读；隐藏回复框，避免把回复唤醒到 worker 会话。回复只在 resident 会话出现。

**边界**

- 轮询有最多 4 秒延迟；要实时推送需另加 SSE/长连接，不在本设计。
- 只保存摘要，不复制完整对话；完整内容在对应会话。
- 只覆盖任务关联会话；不监听全仓库、不 retain 所有会话，避免额外连接与噪声。
- 不改变任务状态机，不替代人验、门禁与审批。
- 不依赖 M30b；M30b 仍等 DSH 多会话 API。

## 5. 已定边界与实现依赖

设计层无待拍板项。已定：

- 双会话由 Work Thread 取代：用户不手动在两个会话间转交；task/设计文档仍是状态。
- `resident_guide` 白名单只含 canonical 流程与决策索引，不含 `docs/designs/*`、`docs/specs/*`。
- 能力组激活：Zeus 只提议；由人或用户在计划确认后执行，不自动写 `.hnflow`。
- 计划确认：任务卡片或 Thread 对话均可，但必须写 `approvedAt`。
- 审批/门禁由人做；Zeus 只记录和呈现。
- 自定义 Agent 未声明 `foreground` 时只能后台运行。
- 侧栏只同步任务关联会话；只存最近摘要，不复制完整 transcript；项目会话只读，回复只在 resident。
- M31 不依赖 M30b；只依赖 Host `session/event`、`ownEvents`、现有任务 API 与 `uiWorkspace.openSession`。

实现依赖，未满足时降级：

- DSH 客户端多会话统一线程：输入路由、流式回复合并、会话事件订阅的 API 与版本。未就绪时用 deep link，不声称单 Thread。
- 宿主 persona 派发：`SubagentStartRequest.persona` / `descriptor.persona` 的落地版本；未落地前后台只能按 `agentPreset`。
- 自定义 Agent 契约的落点：能力组 frontmatter 字段，还是独立 manifest；需在实现任务中定。

## 6. 下一步与恢复入口

拆实现任务，避免把宿主依赖和插件状态机绑死：

- **M31（HNFlow 插件，可先做）**：侧栏任务同步。Host 观察 `session/event`，把任务关联会话的最近摘要与 progress 写入账本；`/api/resident/tasks` 原样返回；右栏「Zeus」tab 在所有会话显示；卡片跳转 worker。只依赖现有 API，不依赖 M30b。
- **M30a（HNFlow 插件）**：Thread 账本、Agent 交互契约、路由状态机、handoff、task/design 指针、`brief` 展示；不依赖 DSH 新 API，可先用 deep link 验证。
- **M30b（客户端 hub）**：已关闭（D0040），不再排期；多会话统一 Thread、输入路由、流式合并、Agent 标识、审批动作需要 DSH 客户端 API，插件不伪造。

状态（2026-11-29）：M30a 已由 T0047 实现并验收；M31 已由 T0048 实现并验收；M30b 已关闭（D0040），不再排期。

M31 由 M 任务 T0048 实现（`kind: feature`、`user_surface: true`、`change_kind: feature`），落点 `plugins/dsh/lib/resident/observer.js`、`dispatch.js`、`store.js`、`client.js` 与测试。

M31 验收：

- 项目 worker 会话里用户与专家的最近一轮对话、运行/待批状态，能在右栏 Zeus tab 看到。
- 任意会话点击任务卡片能打开对应 worker；resident 会话仍可回复。
- 不监听非任务会话、不写完整 transcript、不新增 SSE；轮询延迟 ≤4 秒。

M30a 验收：

- 同一 Thread 内完成“设计 → 实现 → 复核”至少一次；前台每轮只有一次 Agent 调用，无 Zeus 中继。
- 切换只发生一次 handoff；handoff 后新 Agent 能读到目标、决策、产物与下一步。
- 用户不手动打开底层会话即可推进；高级视图仍可打开。
- 未声明 `foreground` 的自定义 Agent 只能后台派发。
- 无多会话 hub 时，明确显示降级为 deep link，不声称已实现单 Thread。

恢复入口：本文 §4.2 的 Thread 字段与模式、§4.3 的触发条件、§4.5 的 handoff、§4.16 的侧栏同步。
