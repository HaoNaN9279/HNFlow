# HNFlow 架构

## 速览（前 60 行够开工）

一个仓库管四件事、三层组、两个入口、一条边界。

- **四件事**：能力组（内容边界）、工作流（组内容，插件编排、subagent 执行）、解析器（`hnflow-stack`，唯一的加载/排序/校验/注入计划来源）、插件（`dsh-hnflow`，唯一会话模式）。
- **三层组**：`core`（常驻，删不掉）→ `domain/<name>`（显式激活）→ 项目 `.hnflow/groups/`（同名覆盖）。组目录不带版本（ADR-0005）；祖先内容对子组可见，祖先只写通用内容。
- **两个入口**：CLI `hnflow-stack resolve --json`（注入计划）与插件 `hnflow` 工具（流程、运行、门禁、收件箱、临时目录）。
- **一条边界**：组拥有知识，项目拥有 `.hnflow/`，人拥有激活与验收；Agent 只建草稿、跑流程、看结果（§8）。

开发协议（`core/rules/project-protocol.md`）与真相层落点见 §2；细节按节读。

## 1. 定位

HNFlow 用一个仓库同时管理：

- **能力组**：规则、技能、Agent、命令、MCP、工具与工作流的内容边界；
- **工作流**：能力组的一种内容，由 HNFlow 插件编排、DSH subagent 执行；
- **解析器**：Python `hnflow-stack`，唯一的加载、依赖、排序、校验与注入计划来源；
- **DSH 插件**：`dsh-hnflow`，唯一会话模式，负责注入、模型层、页面与运行。

项目只写 `.hnflow/stack.json`。能力组内容不复制进项目，也不复制进 Agent 配置目录。

## 2. 真相层

仓库里每种事实只有一个落点，改动只有一个写者。

| 落点 | 承载什么 | 谁写 |
| --- | --- | --- |
| `AGENTS.md` | 交付物、修改约定、文档规则 | 人（Agent 按需起草） |
| `ARCHITECTURE.md` | 系统**现在**是什么样：分层、依赖、解析、装配、边界 | 人确认后由设计与开发 Agent 改 |
| `docs/plans/plan.md` | 当前版本**要做什么**：目标、里程碑、顺序、完成定义、待决策（含 `revision`）；不写设计细节 | 设计与开发 Agent |
| `docs/designs/<topic>.md` | 未定稿设计：六节正文与五态 `status`；不是现状契约（ADR-0016） | 设计与开发 Agent |
| `docs/decisions/log.md` | 决策台账一行一条；ADR 索引 | 设计与开发 Agent |
| `docs/decisions/ADR-NNNN-*.md` | 只装需长期遵守的决策，只增不改，被推翻时写 `Superseded by ADR-NNNN` | 设计与开发 Agent |
| `docs/specs/*.md` | 契约与规范：解析输出、模型层、上下文预览、领域能力组规范；只写现状（ADR-0004） | 设计与开发 Agent |
| `.tasks/T####-*.md` | 进行中的任务契约（状态就在 frontmatter） | 开发 Agent |
| `docs/plans/history.md` | 已完成任务一行一条 | 开发 Agent |
| `git` | 历史：改了哪几行、为什么改 | 人 |

跨会话恢复读序（顺序即优先级）：

1. `AGENTS.md`（宿主自动注入）
2. 本文件前 60 行（速览），改到哪节再读哪节
3. `docs/plans/plan.md` 前 40 行（目标、当前里程碑、进行中的设计入口、待决策）
4. 有活动设计就读 `docs/designs/<topic>.md` 的「未决问题」与「下一步」
5. `grep -l '^status: doing' .tasks/*.md` 打开当前契约；没有就读 `docs/decisions/log.md`

读到的东西互相矛盾时，先问人，不擅自改文档去对齐代码。ADR 只增不改：新决策推翻旧决策时新开一份，并在旧文件头部加一行 `Superseded by ADR-NNNN`；其余决策只进 `log.md` 台账（ADR-0011）。

## 3. 分层

```text
Group tree (组目录, group.json)
  ├── 内容目录 rules/ agents/ commands/ skills/ flows/ references/
  └── <子组>/group.json
        ├── 内容目录 ...
        └── <孙组>/group.json
```

- **Core**：常驻规则与基础 Agent，以及能力组与流程的制作内容（`skills/capability-authoring`
  薄流程，字段与节点细节在 `skills/group-authoring`、`skills/flow-authoring`；`/group-new` /
  `/flow-new` 命令）；仓库内 `capability-groups/core/`。HNFlow 模式固定加载，不需要写进 `stack.json`。
  Core 另含通用项目开发工作流：`rules/project-protocol.md`（常驻，删文件即关闭）、
  `references/project-truth.md`（含评审卡，ADR-0009）、`skills/design-review`、
  `skills/task-loop`，以及 `athena` / `metis` / `hephaestus` 三个人设。
- **领域组**：`capability-groups/domain/<name>/`，显式激活。
- **项目组**：`<project>/.hnflow/groups/<name>/`，同名覆盖仓库组，天然承载项目内工作流。
  项目同名根组覆盖整棵仓库子树（含该根的所有子组）。
- **没有版本目录**：组目录名即组名，内容就地修改；历史由 git 与运行快照承担（ADR-0005）。
- **层级**：任意组（Core、领域组、项目组）都可以在组根下创建普通目录，并在其中放
  `group.json` 定义子组；目录名即路径段，子组内同样递归，最多 8 层。子组的 `group.json`
  至少写 `guid`、`name`、`description`，`name` 必须等于目录名。
- **内容目录**固定为 `rules/`、`agents/`、`commands/`、`skills/`、`references/`、`flows/`。
  只有与内容目录同级、且含 `group.json` 的普通目录才是子组；隐藏目录、内容目录、没有
  `group.json` 的目录都不参与层级。`levels` 只是普通目录名，不再有特殊含义。
- 组的唯一标识是路径：根组是 `unity`，子组是 `unity/framework`、`unity/framework/editor`。
  路径段只允许小写字母、数字与连字符。
- 激活一个子组只把它自己的路径写进 `stack.json`；解析时祖先组自动按「根 → 父 → 子」加载，
  子组拥有全部祖先内容。停用一个仍被活跃子组需要的祖先会被拒绝；停用一个兄弟组不会影响
  另一个兄弟组。
- 祖先组内容对子组天然可见，因此祖先组只写组通用内容：不引用子组名称、路径、工具或接口；
  引擎与工具专用知识留在子组，需要复用时上移。删掉子组整棵目录，祖先内容仍应自洽。
- 同一组内需要「只对某些目录生效」的内容用规则的 `scope: paths`，需要「正文长、按需查阅」
  的内容用规则的 `on_demand: true`。

## 4. 依赖

`group.json` 的 `extends` 是能力组依赖：

```json
{ "name": "unity-framework", "extends": ["shared-tools"] }
```

- 依赖先于依赖者加载，按组名去重；`extends` 只写组名。
- 激活只把**被选中的组**写进 `.hnflow/stack.json`，不展开 `extends` 依赖，也不展开祖先层；
  祖先层在解析时隐式加载。
- 解析时先展开路径父链，再递归 `extends` 闭包；`extends` 环与路径自依赖都是硬错误。
- 停用一个仍被其他活跃组依赖的组会被拒绝。
- 依赖组的内容对依赖者完全可见：规则、技能、Agent、命令、MCP、工具与工作流。
- 组内工作流可以使用本组及依赖闭包内的全部内容；解析器不校验节点 instruction 里引用的
  技能是否存在，未命中的内容不会被注入。

## 5. 工作流作为能力组内容

```text
capability-groups/domain/<name>/flows/my-flow.flow.json
<project>/.hnflow/groups/local/flows/my-flow.flow.json
```

- 流程键：`<group>/<flow.id>`。
- `flow.id` 必填，匹配 `^[a-z0-9][a-z0-9._-]*$`；同一键重复时保留首个并产生 warning。
- 流程定义 `schemaVersion: 2`，顶层 `flow`、`input`、`nodes`、`edges`。
- `flow.requires` 是给人看的依赖说明，不参与解析。
- 解析结果 `flows[]` 含 `id/flow_id/name/group/path/description/tags/version/requires`；
  `version` 是保留字段，恒为空（ADR-0005）。

工作流没有独立资产库、revision、publish 或 rollback。能力组同步会在 `.hnflow/lock.json`
记录解析闭包，但运行不依赖它；一次运行在开始时把定义快照写进 run，之后文件修改不影响
已启动的运行。

## 6. 解析与注入

```sh
hnflow-stack --repo <repo> --project <project> resolve --json --mode capabilities
```

`--repo` / `--project` 是全局参数，必须放在子命令前。插件每次都显式钉住仓库
（从工作区向上找 `capability-groups`，找不到再用插件自身包路径；成功找到后 `--repo` 一定会带），
因为 CLI 在缺省时回退到自己的进程 cwd，而宿主进程的 cwd 不是 HNFlow 仓库，
会直接报 `HNFlow repository not found`。

固定顺序：

1. 定位仓库与 Core；
2. 读 `.hnflow/stack.json`；
3. Core → `stack.groups` → 每条路径先补祖先层，再递归 `extends`；
4. 按组路径去重；
5. 按组顺序收集 rules / skills / agents / commands / mcp / flows；
6. 计算限定 id 与宿主名；
7. 输出注入计划与 `fingerprint`。

限定 id：`<group-path>/<name>`（如 `arena/framework/editor/editor-rule`）。
DSH 宿主名：`capability-<slug(group-path)>-<name>`。

合并规则：

- rules 追加，祖先先于子层，`global` 规则先于 `paths` 规则，同作用域按 `priority` 升序、同值按路径；子层的
  `overrides` 会压掉祖先与同层同名规则，`on_demand: true` 的规则只注入
  `- <路径>: <description>` 摘要行，正文由 Agent 按需读取；
- skills 追加，同名宿主名保留后者并告警；
- agents / commands / mcp 同名后加载覆盖；
- 同限定 id 重复才是真冲突：`resolve` 告警，`sync` / `validate` 报错。

失败策略：插件只接受 `schema_version == 2`；解析失败不阻断启动，只加载默认能力并告警。

### 6.1 提交门

`hnflow-stack guard` 在仓库根校验 `.tasks/`、`docs/designs/`、`docs/plans/`、`docs/plans/history.md`
与暂存路径：活动任务必须有 `kind` 与非空 `scope`，暂存文件必须落在 `scope`/`also` 内，`done`
契约不可改，`plan.md` 只允许活动任务、归档提交或 `docs:` 设计提交改且 `revision` 递增，
`history.md` 只允许追加，`T####:` 提交信息必须对应活动/归档任务。设计文档定稿可用
`docs: <topic>` 直接提交，不需要活动任务：只允许 `docs/designs/**`、`docs/decisions/**`、
`docs/specs/**`、`docs/plans/plan.md`、`ARCHITECTURE.md`，至少一份设计文件，代码不能夹带
（ADR-0021）。`hnflow-stack hooks install` 把
`.githooks/pre-commit`、`commit-msg` 薄壳写进项目、设置 `core.hooksPath`；薄壳只定位
`hnflow-stack` 并调用 `guard`，规则不复制进项目。`hnflow-stack commit` 先在 Python 跑
`guard`，再执行 `git commit --no-verify`（`--amend` 走 `--amend --no-verify`），只绕过会因
DSH 沙箱失败的本机 sh hook，不绕过 guard。`archive` 写 history、删契约、升 plan；
`task new` 生成契约骨架。hook 可被 `--no-verify` 绕过，不是安全边界（ADR-0019）。

## 7. 插件装配

`plugins/dsh` 是单包 ESM，`cordis.patch.yml` 插入六行：

| 行 | 作用 |
| --- | --- |
| `hnflow-core` | `ctx.hnflow`、`ctx.capability`、Fetch 路由、`/hnflow` 命令 |
| `resident-core` | 常驻模块：任务账本、派发/回收、记忆与历史接口（可选行） |
| `hnflow-pass` | 2 秒时钟：过期推进、副作用重放、触发器、停滞续推 |
| `hnflow-ui` | 页面：流程/运行/收件箱，输入框内上下文预览 |
| `preset-hnflow` | 唯一 HNFlow preset：工具、技能、流程索引、规则注入、模型层、Agent 投影、MCP |
| `preset-resident` | 常驻 preset：常驻人设、`resident_task`/记忆/能力地图工具、任务与历史页 |

`preset-hnflow` 同时承担能力组注入职责：解析 → 规则消息 → skills
provider → commands → agents 投影 → MCP → 模型层应用。客户端同一 bundle 注册页面、
上下文预览、Agent 选择器与模型层选择。激活成功（计划可用）后，插件把
`plan.project` 与 `plan.repository` 写入仓库根 `projects.local.json`（gitignored）；写失败只告警。

`resident-core` 与 `preset-resident` 是可选模块（ADR-0015）：前者提供 `ctx.resident` 与
`/api/resident/*`，后者只挂常驻人设、resident 工具与基础工具。两者不 import 编排器，
禁用任一行后 HNFlow 仍可用；常驻模块只读 `ctx.capability`/`ctx.hnflow`，存储独立在
`$DSH_HOME/resident/`。

preset 的子条目照抄 DSH 随包的标准预设（头部注释钉住版本），因为预设没有继承。任一子条目
解析失败时 registry 把该 preset 标成 `broken`，而新建会话的模式列表只列出健康 preset：HNFlow
会从模式列表里静默消失，Loader 行却仍是 `active`。诊断只在「设置 → Agent 预设」可见。
`test/preset-patch.test.js` 在能读到已安装 DSH 时校验每条子条目仍可解析（否则跳过）。

客户端 bundle 只调用一次 `window.__ModuleLoader__.load`，且 `id` 必须等于包名
（`dsh-hnflow`）：Cordis Loader 按包名导入模块，其它 id 只被登记、永远不会被实例化。
`dsh.client` 需要 `immediately: true`，否则页面启动时没人导入这个模块。两条 Loader 行
（`hnflow-ui` 与 preset 内的 `hnflow`）共用这一个工厂，各自带挂载守卫。

客户端还注册 `conversation.chat.markdown.fence` 的 `mermaid` 层：流式显示源码，settle 后
`require.async('./client.mermaid.js')` 懒加载同包 chunk 渲染 SVG；失败、加载失败或超限时回源码。
chunk 内联 `mermaid@11.12.2` UMD，`id` 仍是 `dsh-hnflow`，不进入主 bundle；接口见
[`docs/specs/chat-mermaid.md`](docs/specs/chat-mermaid.md)。

输入框的两个位置各有归属，不按服务端 selector 分支：左下角三个会话级控件——Agent
选择器、`▤` 预览与 `⚙` 能力组开关（窗口按会话所属工作区读写 `.hnflow/stack.json`），
其中 Agent 选择器与 `⚙` 只在 HNFlow 模式下出现，其它模式的输入框保持原样；
模型层永远接管右下角的模型位（`conversation.input.model`，`priority -1`）。
切换模式时客户端立刻请求 `GET /api/capability/prepare?sessionId=&cwd=`：宿主按会话
工作区补写 `.hnflow/stack.json` 并解析一次计划，预览与模型层读同一份热计划，不必等首轮对话。

## 8. 边界

- **HNFlow 拥有**：工作流定义与运行、门禁/交付、页面、能力组解析入口、提交门引擎（`guard`/`hooks`/`commit`/`archive`/`task new`，ADR-0019）、仓库根的机器本地项目登记表（`projects.local.json`，不提交，ADR-0014）。
- **常驻模块拥有**：常驻会话的任务账本、派发/回收、记忆、历史与设置；它不是能力组，存储独立在 `$DSH_HOME/resident/`。它不裁决门禁/交付、不代替人审批、不激活能力组。
- **能力组拥有**：可复用知识、规则、人设、命令、技能、工具引用与工作流。
- **项目拥有**：`.hnflow/stack.json`、`.hnflow/groups/`、`.hnflow/triggers.json`、`.hnflow/tmp/`、
  由 `hooks install` 生成的 `.githooks/` 薄壳与 `.hnflow/hooks.json`。
  `tmp` 是开发过程的草稿区，可随时整目录删除，删除不影响任何验收结论（ADR-0008）——凡是
  verify 需要的东西都不放这里；文档里也不引用它的路径。
- **人拥有**：激活/停用组、门禁裁决、人工交付。没有 publish/rollback 动作。
- Agent 只能创建/修改草稿、运行流程、查看运行与收件箱。
- **MCP 有两种落法**：组声明服务器后，`hnflow-core` 仍可在会话开始时挂载它们（工具进入工具表）；
  不希望的用法是每会话常驻——`core` 不声明任何 MCP，服务器由领域组携带，模型通过
  `mcp_tools` / `mcp_call` 按需连接（ADR-0006），因此工具表里始终只有这两个入口。

## 9. 文档地图

| 文档 | 用途 |
| --- | --- |
| `AGENTS.md` | 交付物、修改约定、文档规则、任务三档 |
| `ARCHITECTURE.md` | 当前架构与边界（前 60 行是速览） |
| `docs/plans/plan.md` | 当前版本计划与待决策；不写设计细节 |
| `docs/designs/` | 未定稿设计草案与未决问题 |
| `docs/plans/history.md` | 已完成任务一行一条 |
| `docs/decisions/log.md` | ADR 索引与决策台账 |
| `docs/decisions/ADR-NNNN-*.md` | 需长期遵守的决策 |
| `docs/specs/resolve-api.md` | 解析输出契约与 CLI 参数 |
| `docs/specs/model-layers.md` | 模型层与路由配置 |
| `docs/specs/session-preview.md` | 上下文预览与注入顺序 |
| `docs/specs/projects-registry.md` | 项目登记表格式、写入时机与 `projects` 命令 |
| `docs/specs/commit-guard.md` | 任务契约字段、提交门校验、hook 与归档命令 |
| `docs/specs/game-dev-unity-framework.md` | `game-dev/unity/framework` 层级、边界与每层知识规范 |
| `plugins/dsh/README.md` | 插件使用手册 |
