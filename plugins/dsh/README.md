# dsh-hnflow

HNFlow 的统一 DSH 插件。一个包、一个会话模式：能力组、模型层、规则注入、工作流运行
与页面都在这里，不再需要第二个 `dsh-capability` 插件。

## 安装

```sh
dsh plugin --profile desktop add "<repo>/plugins/dsh"
```

升级插件后重启桌面应用：宿主侧（解析、初始化、路由）只在启动时加载，客户端半部会随页面热更新。

- DSH `>=0.2.1-0 <0.3.0`（preset 子条目对齐 0.2.2-rc.3 的标准预设）
- Python CLI：仓库内 `hnflow-stack`（`src/hnflow_stack`），插件通过它解析能力组
- 插件对每次调用都钉住仓库（`--repo <repo> --project <dir> <cmd>`，从工作区或插件包路径向上找
  `capability-groups`），不依赖宿主进程的 cwd；因此 `HNFlow repository not found` 不会出现
- 安装后在会话模式中选择 **HNFlow**；不存在单独的“能力组模式”
- 新建会话的模式列表里没有 **HNFlow**：说明 preset 挂载失败（registry 标记 `broken`，只列健康
  preset；诊断在“设置 → Agent 预设”）。多半是 DSH 升级后 preset 子条目失效，按
  `cordis.patch.yml` 头部注释对齐随包标准预设后重启应用；`test/preset-patch.test.js` 会校验子条目

## 一个模式里有什么

| 面 | 行为 |
| --- | --- |
| 能力组 | 按项目 `.hnflow/stack.json` 解析，注入 rules、skills、commands、agents、MCP、模型层；子层激活时祖先层自动加载 |
| 能力组开关 | 会话输入框左下角的 `⚙` 按钮：窗口按层级树列出该会话所属工作区的全部能力组，勾选启停，展开看本层内容，悬停 `◉` 预览全文；开关直接写该工作区的 `.hnflow/stack.json`。按钮属于 HNFlow 模式，其它模式的输入框不显示它 |
| 工作流 | 能力组的 `flows/*.flow.json`，与规则/技能同一条解析链 |
| 模型层 | 平台层 `fast` / `standard` / `strong` / `vision`，项目与全局绑定由 Python Core 读取；HNFlow 模式下接管输入框右下角的模型位 |
| 上下文预览 | 输入框左下角 `▤` 按钮，与 Agent 选择器、`⚙` 能力组开关同排；查看本次会话实际注入的人设、规则、技能、命令、Agent、MCP 与工作流 |
| 工作区 | 切到 HNFlow 时立刻按当前工作区初始化 `.hnflow/stack.json` 并解析一次，预览与模型层不必等首轮对话 |
| 项目登记 | 激活成功后把项目路径写到仓库根 `projects.local.json`（不提交）；`hnflow-stack projects` 反查 |
| 运行 | 左栏流程/运行/收件箱，人工门禁与交付在收件箱 |
| 会话标签 | 会话标签行里的 `HNFlow` 标签，列出当前会话的 HNFlow 运行；只有当前显示的会话处于 HNFlow 模式时这个标签才出现 |

## Mermaid 图

消息里的 ` ```mermaid ` 围栏在流式输出时先显示源码，消息落定后渲染成 SVG；可切回源码，图内支持滚轮缩放、拖拽平移和复位。解析失败、内容为空、超过 20k 字符或含 `image`/`click` 时保留源码并提示原因。

渲染器是随包发布的 `client.mermaid.js`（mermaid 11.12.2，MIT，许可见 `vendor/mermaid.LICENSE`），首次遇到 mermaid 围栏时才按需加载，不进入首屏 bundle。

## 常驻 Agent（可选）

`cordis.patch.yml` 的 `resident-core` 行提供常驻会话的任务账本，存储在
`$DSH_HOME/resident/tasks.json`，可用 `residentDir` 覆盖。常驻接口九条（任务三条、设置一条、会话一条、线程四条）：

左侧栏 New Session 行有 `Zeus` 入口：每次点击都新建一个 `resident` 会话并打开，不查找或复用旧会话；连续点击会留下多条 `Zeus` 会话，旧会话仍在左侧工作区列表中，可自行打开。常驻会话归属 `DSHWorkspace`，`cwd` 固定为该工作区根，默认 `d:/workspace/DSHworkspace/`（不存在时创建），因此会出现在左侧工作区树中；创建后附加到工作区并置顶，标题固定为 `Zeus`。右侧 Zeus 页卡片的“打开 Zeus”仍打开最近一条，不新建。宽栏显示名称，窄栏只显示图标。宿主缺 `uiWorkspace.openSession` 时入口禁用；右侧卡片路径在会话列表不可用时静默不动作。preset 选择器显示 `Zeus`，内部 id 仍是 `resident`，旧会话不迁移。

- `GET /api/resident/tasks`
- `GET /api/resident/task?id=RT-0001`
- `POST /api/resident/reply`，body `{"taskId":"RT-0001","text":"...","sessionId":"<常驻会话 id>"}`；`sessionId` 可省略
- `GET/PUT /api/resident/config`，设置 body `{"workspaceDir":"<绝对路径>","memoryDir":"<绝对路径>","allowInRepo":true}`
- `POST /api/resident/session`，JSON body 可选 `{"sessionId":"...","forceNew":true}`；`forceNew` 新建并打开，否则复用该 resident 会话或创建一个，返回 `sessionId`、`created`、`cwd`；客户端刷新会话目录后再打开
- `GET /api/resident/threads`、`GET /api/resident/thread?id=WT-0001`
- `POST /api/resident/thread/handoff`，body `{"threadId":"WT-0001","state":"...","next":"...","verify":"..."}`
- `POST /api/resident/thread/route`，body `{"threadId":"WT-0001","toAgent":"Metis","trigger":"user"}`

回复先写账本，再对 `sessionId` 对应、且 preset 为 `resident` 的 Agent 调 `followup`：空闲时开新一轮，忙时排队到下一轮。宿主缺 `agents`/`agentPresets` 服务、会话不在、preset 不符或消息工厂不可用时不唤醒（响应 `woke:false` + `wakeReason`），回复仍留在卡片并标未读。禁用该行不影响 HNFlow 其余功能。

`preset-resident` 行注册 `resident` preset：只装人设、`resident_task` 账本工具、`resident_thread` 线程工具、`resident_session` 主会话工具、`resident_capability` 能力地图、`memory_search`/`memory_read` 与基础工具，不装能力组规则、HNFlow 技能或 delegation。`resident_session` 只按规则找候选、创建/打开主 Agent 会话并登记，不自动发消息。右侧“Zeus”页 4 秒轮询账本，在所有会话显示：卡片列出状态、进度、brief、worker、最近用户/助手消息与未读/待批；回复带当前主视图会话 id，`打开 worker` 调 `uiWorkspace.openSession`（宿主没这个服务时按钮禁用）。非 resident 会话只读，resident 会话才显示回复框。

常驻层订阅 `session/event`，只把账本任务关联的 `worker.sessionId` 与 `residentSessionId` 会话的最后一条用户/助手文本、turn 状态写入任务；其他会话不记录，也不保存完整 transcript。

右侧“线程”页列出 Work Thread（`WT-0001`），显示阶段、前台 Agent、任务/设计指针与最近报告，可直接打开其 `activeSessionId`。`resident_thread` 的 `route` 才能换前台 Agent：跨 Agent 必须先由当前 Agent 写 handoff（state/next/verify），否则返回 `handoff-required`；未知 Agent 或后台 Agent 不能成为前台。该页是账本视图，统一的多会话输入在后续里程碑。

`resident_task dispatch` 把 queued/blocked 任务派给一个普通工作区会话（最多 3 个并发，30 分钟超时）。任务分 `system`/`project`：system 的 cwd 默认取设置里的 `workspaceDir`，显式 cwd 必须与该目录一致；project 的 cwd 必填且必须存在。`preset` 默认 `hnflow`；`standard` 只在创建时显式指定才允许。worker 按 cwd 精确匹配工作区，没有匹配项时注册一个新工作区，创建后调用 `workspace.attachSession` 挂到该工作区；目录 ACL 授权失败返回 `workspace-acl`，不回退其他目录。标题写 `RT-xxxx · 标题`，初始 Agent 按任务 `agent` 写日志投影后生效。常驻层自己发 brief、监听 `turn/end` 结算：完成、失败、阻塞都标记卡片未读并唤醒常驻会话，取消不唤醒。审批等待期间暂停超时；`cancel` 调 `agent.cancel` 取消 worker 并释放并发位；审批仍由人在 worker 会话里回答。

记忆默认在 `<workspaceDir>/zeus/memory/`，`DSH_RESIDENT_MEMORY_DIR` 或配置 `memoryDir` 可覆盖。首次打开建 `user.md`、`machine.md`、`projects/`、`episodes/`、`procedures/` 与生成的 `index.md`；`memory_search` 先查索引、未命中再 grep，最多返回 8 条指针；`memory_read` 只读命中段，正文单次 ≤2 KB。索引在文件新增/删除后自动重建，写入走 preset 自带的 fs 工具；根目录 `index.md` 不接受读取。段首只注入 `user.md` 摘要（≤1.5 KB），不整库进上下文。

`resident_capability` 只读查询目标项目的能力计划：`overview` 返回激活组、Agent、流程、模型层与告警，`project` 可指定绝对路径，缺省用当前会话 cwd。它只渲染摘要，不注入规则正文、不激活组、不改文件；项目缺 `.hnflow/stack.json` 直接报 `project-not-initialized`，不触发初始化。`ctx.capability` 缺失或解析失败返回可读错误。

设置页的“常驻 Agent”段修改 `workspaceDir`、`memoryDir` 与 `allowInRepo`，存在 `$DSH_HOME/resident/config.json`。`workspaceDir` 与 `memoryDir` 必须是绝对路径；目录先创建并检查可写；`memoryDir` 落在含 `.git` 的仓库内时必须勾选 `allowInRepo`。保存后记忆立即切到新目录，旧文件不迁移；`workspaceDir` 变更只影响之后新开的会话。`DSH_RESIDENT_MEMORY_DIR` 仍优先，此时设置页显示“环境变量覆盖”，保存只改文件不改变生效目录。

## 项目登记表

HNFlow 在会话激活或 `hnflow-stack init` / `activate` 成功后，把项目绝对路径、名称、仓库路径
与首末激活时间写入仓库根 `projects.local.json`；该文件在 `.gitignore` 中，不随仓库分发。写入
失败只告警，不阻断激活。

```sh
hnflow-stack projects           # 按最后激活时间倒序列出
hnflow-stack projects --json    # 给脚本/Agent；附 exists 与 has_stack
```

它是本机索引，不是激活状态的真相：路径可能已移动，条目不会自动删除。改能力组或架构前用它
定位项目，再逐个读目标项目的 `.hnflow/stack.json`。

## 工作流属于能力组

- 组根流程：`capability-groups/<layer>/<name>/flows/<id>.flow.json`
- 对外的键：`<group>/<id>`；子组为 `<group>/<child>/<id>`
- 组内层级：组根下与内容目录同级、含 `group.json` 的普通目录即子组，可继续嵌套；子组的规则/技能/Agent/命令/流程与祖先组一起加载
- 项目内新建：`hnflow_author create` 写 `<workspace>/.hnflow/groups/<group>/flows/<id>.flow.json`
- 组可用本组、祖先组及 `extends` 依赖组的全部规则、技能、Agent、命令、工具与工作流

没有独立资产库，没有 `list_library` / `add_ref` / `pin` / `publish` / `rollback` /
`promote` / `import`，也没有独立的 revision 文件。`.hnflow/lock.json` 只记录能力组解析闭包，
不参与运行；每次运行会在 run 记录里冻结定义、内容哈希与模型路由。修改流程就是修改能力组
文件；是否共享只由仓库与组目录决定。

## 通用项目开发工作流

core 自带一套与具体项目无关的开发闭环，任何工作区都能直接用：

| 人设 | 用途 |
| --- | --- |
| `Athena`（默认） | 小型与一次性任务，直接动手；S 档内联设计、实现、验证、提交；识别到中大型任务只提醒归属，不自行切换人设 |
| `Metis` | 设计顾问：持续提问直到需求清楚，落盘 `docs/` 与决策台账；能力组/流程给出边界与文件清单 |
| `Hephaestus` | 开发执行：按 `.tasks/` 契约实现、跑验证、spawn 新上下文复核；可建契约并写 scope 内的组与 flows |

制作能力组或流程前加载 `capability-authoring`：只有示例/笔误/校验脚本等不改运行时行为的小修由 Athena 做，其余交 Metis 设计、Hephaestus 实现。

工作流本身是 `capability-groups/core/rules/project-protocol.md`（**删掉该文件即关闭**），细则在
`capability-groups/core/references/project-truth.md`，操作手册是技能 `design-review` 与
`task-loop`。项目侧的真相层是 `AGENTS.md`、`ARCHITECTURE.md`、`docs/plans/plan.md`、
`docs/decisions/`、`docs/specs/` 与 `.tasks/`；布局不同的项目在 `AGENTS.md` 的「开发协议」节
重映射落点，规则不变。

簿记随风险增长（ADR-0011）：小改动不建契约、只提交（前缀 `small:`）；一般任务一份 ≤30 行的
契约；改架构或公共契约的才建 L 契约与 ADR。决策先进 `docs/decisions/log.md` 一行，只有推翻
既有决策或跨模块约定的才写成 ADR 文件；任务状态用 `grep -l '^status: doing' .tasks/*.md` 查，
没有总览文件。

审核策略（ADR-0018）默认 `code_review: skip`：项目在 `AGENTS.md` 的「开发协议」写一次，任务
默认继承、用户可点名覆盖；只有 `diff` 才要人看完整 diff。功能验收始终人做；非 UI 且无下游
依赖的任务可继续开发、按里程碑批量验收。纯重构 `auto_done` 默认关闭。

`skip` 验收看一张评审卡（ADR-0009）：任务契约「验收」段写着结论、看哪三处锚点、一条复现命令、
「没有碰什么」与建议，≤8 行。`diff` 验收还要看本次完整 diff，卡只做入口。人只需回「接受」
或「退回 + 一条不符」；`review` 可以有多条，按里程碑批量验收；`done` 默认由人定，唯一例外是
满足 `review-policy.md` §4.5 的纯重构 `auto_done`。

任务实现完成即提交一次，信息 `T####: 实现（待验收）`、只含该任务范围；验收只归档，不再补
提交（ADR-0018，部分取代 ADR-0010），一个任务对应一个回滚点。

提交门由 `hnflow-stack` 执行（ADR-0019）：M/L 契约写 `kind` 与 `scope`（允许改的路径/glob），
临时例外写 `also`。`hnflow-stack hooks install` 在项目里生成 `.githooks/pre-commit` 与
`commit-msg` 薄壳并设置 `core.hooksPath`；之后 `git commit` 会校验活动任务、暂存路径、`done`
契约、plan revision、history 追加与提交信息。设计文档定稿可用 `docs: <topic>` 直接提交，
不需要活动任务；只允许 `docs/designs/**`、`docs/decisions/**`、`docs/specs/**`、
`docs/plans/plan.md`、`ARCHITECTURE.md`，至少一份设计文件，plan revision 必须递增，代码仍必须
走任务。手动检查用 `hnflow-stack guard --staged`（全树 `--all`），`hnflow-stack doctor` 同时查
hook 与全树，`hnflow-stack archive T####` 负责归档。
hook 是防误改，不是安全边界，不要手写 `--no-verify` 绕过。提交/amend 用
`hnflow-stack commit`（`--amend` 复用 HEAD 信息），它先在 Python 里跑 guard，再执行
`git commit --no-verify`；这样不会触发 DSH 沙箱下会失败的 sh hook，但 guard 仍被执行。

Git 交付策略在项目根 `.hnflow/git.json`，规范见 `docs/specs/git-workflow.md`。`delivery validate`
校验策略，`delivery plan --task T####` 计算分支/模块/blocker，`plan --check` 只报结果；
`delivery discover` 扫描分支、CI、CODEOWNERS 与目录生成策略草案，`delivery doctor` 报分支/CI/
模块覆盖漂移。三者都只读，不建分支、不推送、不改受保护设置。

P0b 本地执行器再加 `delivery branch`、`delivery status` 与 `delivery commit`：branch 按 plan
创建/恢复 feature 分支，status 只读报告 ahead/behind/dirty/PR，commit 复用 guard。

远端步骤 `delivery push`、`delivery pr`、`delivery ci` 也已接入：push 只推当前任务分支且不 force，
pr 用 `gh` 创建/更新 PR，ci 只轮询 PR 的 required checks 到通过/失败/超时。

`delivery queue acquire/release/status/check` 用 `.hnflow/delivery-queue.json` 的本地租约串行化合并窗口；
`branch` 新建 feature 分支受 `concurrency.activeBranches` 限制。租约不自动合并，也不替代人工 review。

`delivery worktree create/list/remove` 管理任务分支的兄弟 worktree（`<repo>-wt/<task>`）：
create 复用已有分支或从 base 新建，list 只读，remove 只删该任务分支且拒绝脏工作区。
worktree 共享对象库，不复制仓库，也不管理端口/数据库隔离。

`delivery test --task T####` 按改动路径运行受影响模块、其 `dependsOn` 依赖及依赖它们的模块的测试命令；
失败或超时立即停止并退出 1，不推远端、不改分支。

Review 用 `delivery review record --task T#### --file <json>` 记录 AI 复核结论，再用
`delivery review check --task T#### --require-human` 校验当前 head 的结论与 PR 人工批准；
记录存放 `.hnflow/reviews/`，不进 git，head 变化后旧记录失效。

## 工具

`hnflow`：

`list_flows` · `describe_flow` · `run` · `status` · `list_runs` · `cancel` · `resume` ·
`inbox` · `artifact` · `triggers` · `tmp_status` · `tmp_clean`

`hnflow_author`：

`schema` · `validate` · `create` · `draft` · `delete` · `rename`

`mcp_tools` / `mcp_call`：按需使用能力组声明的 MCP server。服务器**不挂载**，每次调用
临时连接、用完关闭，所以工具表里只有这两个入口，而不是每个 server 的每个工具。
先 `mcp_tools` 看名字，再 `mcp_call({server, tool, arguments})`。

`tmp_status` / `tmp_clean`：工作区临时目录 `<workspace>/.hnflow/tmp/`（ADR-0008）。
临时内容只有一个落点，随时可删；`tmp_clean` 默认只列出将删什么，确实要删传 `yes: true`。
命令行等价入口是 `hnflow-stack tmp status|clean`（`clean` 默认 dry-run，`--yes` 才动手）。

Agent 不能裁决门禁或替人交付；也没有发布/回滚动作。

## 命令

`/hnflow list|runs|status <runId>|inbox|open`

`/capability-agent` 与 `/capability-layer` 只切换当前会话的 Agent 与模型层。
模型层的持久选择在设置页「模型层」，右下角模型位切换的也是当前会话的层。

## 数据布局

```text
<repo>/capability-groups/.../group.json
<repo>/capability-groups/.../<child>/group.json
<repo>/capability-groups/.../flows/<id>.flow.json
<workspace>/.hnflow/stack.json                 显式激活的能力组路径
<workspace>/.hnflow/groups/<name>/             项目本地能力组（可含子组目录）
<workspace>/.hnflow/groups/<name>/flows/       项目本地工作流
<workspace>/.hnflow/triggers.json              触发器（由人维护）
$DSH_HOME/hnflow/runs                          运行状态（storage 不可用时的降级文件）
```

激活子组时只写该子组路径，例如 `{"name": "game-dev/unity/framework"}`；
祖先 `game-dev` 与 `game-dev/unity` 在解析时自动加载，不写入 `stack.json`。

## 页面

左栏 `HNFlow` 三页签：流程、运行、收件箱。流程页只读展示所属能力组、依赖与
节点契约；收件箱处理门禁与人工交付；上下文清单从输入框左下角 `▤` 打开。
能力组窗口从输入框左下角 `⚙` 打开，列出该会话所属工作区的全部能力组，启停直接写
该工作区的 `.hnflow/stack.json`。

## 测试

```sh
cd plugins/dsh
node test/run.mjs
```

Python 解析器测试：

```sh
python -m pytest tests -q
```

详细架构见 [`ARCHITECTURE.md`](../../ARCHITECTURE.md)，解析契约见
[`docs/specs/resolve-api.md`](../../docs/specs/resolve-api.md)。
