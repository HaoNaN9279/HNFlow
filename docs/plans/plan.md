# HNFlow 开发计划

- revision：14
- 更新：2026-11-25
- 依据：ADR-0001（工作流）、ADR-0002（文档布局）、ADR-0003（Agent 收敛）、ADR-0004（specs 只写现状契约）、ADR-0005（移除组版本）、ADR-0006（MCP 移出 core）、ADR-0007（to-html 资产进工具包）、ADR-0008（工作区临时目录）、ADR-0009（评审卡与验收字段）、ADR-0010（验收后提交）

本文件是当前版本**唯一**的计划真相。任务状态在 `.tasks/_board.md`，决策历史在 `docs/decisions/`，实现细节在任务契约里。

## 1. 现状

- 解析器与插件可用：`hnflow-stack`（Python）负责加载/依赖/排序/校验，`plugins/dsh`（单包 ESM）负责注入、模型层、页面与运行；工作流 `schemaVersion: 2`，六种节点，跑得通。
- core 现有 4 个 Agent（`athena`/`metis`/`hephaestus`/`daedalus`）、2 条常驻规则、7 个技能、2 条命令、1 份 reference；旧 MAC 组与 `hermes`/`argus` 已删除（ADR-0003）；制作类 12 个技能已合并为 `group-authoring` 与 `flow-authoring`（T0004）。
- 工作流协议已进入 core：`rules/project-protocol.md`（常驻，删文件即关闭）、`references/project-truth.md`（契约/状态机/ADR 模板/恢复读序）、`skills/design-review`、`skills/task-loop`。
- 能力组版本已移除（ADR-0005）：目录不带版本，`stack.json` 不再有 `core` 段，工具版本保留。
- 插件里的流程库层已删除（T0010）：`AssetStore`、`Resolver`、`WorkspaceStore`、`promote`/`publish`/`rollback`/`listLibrary`、revision 快照与 refs 全部下线；run 只靠启动时的 `definition` 快照复现。`lib/assets.js` 收缩为 `lib/files.js`，`lib/flow/publish.js` 收缩为 `lib/flow/lockfile.js`。
- core 只挂 `markitdown`、`hnflow-forge` 与 `to-html` 资产包，**不声明任何 MCP server**（T0006）：MCP 由领域组携带（`code-intel`：`codegraph-mcp`、`grep-app-mcp`），模型通过 `mcp_tools` / `mcp_call` 按需连接（ADR-0006）。
- 文档：`ARCHITECTURE.md` + `docs/specs/`（4 份）+ `docs/decisions/`（3 份）+ `.tasks/` 已按 ADR-0002 就位。
- 临时内容有唯一落点 `.hnflow/tmp/`（ADR-0008）：`project-protocol` 规则第 7 条约束，`.gitignore` 一条忽略，`hnflow-stack tmp status|clean` 与插件 `tmp_status`/`tmp_clean` 两个动作负责查与清；提交前 `git status` 必须干净。
- 交付带评审卡（ADR-0009）：任务、ADR、plan revision 三类交付都附同一形状的卡（结论 / 一个决定 / 锚点 / 复现 / 证据 / 没碰什么），任务契约新增 `reviewed_by`/`reviewed_at`，四条机械前置不满足不许进 `review`。
- 任务验收后默认提交一次（ADR-0010）：信息 `T####: …`、只含本次任务范围。T0002–T0013 已于 2026-11-25 由人验收为 `done`，验收记录落在各自契约末尾。

## 2. 目标

1. 让「设计讨论 → 文档落盘 → 任务执行 → 独立复核」在一个模式里闭环，跨会话可恢复。
2. 让 core 只留「任何项目都要用」的内容：一个通用执行、一个设计顾问、一个开发执行、一个制作 Agent，加上少量规则与合并后的技能。
3. 删掉所有跑不起来、无人使用、重复的内容：旧 MAC 组、`hermes`、`argus`、重复技能、重复 reference。
4. 把「按项目需要」的内容（MCP、领域技能）从 core 移到领域组，按工作区激活。

## 3. 里程碑

### M1 工作流落地（revision 1）

- 依据：ADR-0001。
- 任务：T0001（仓库真相层，done）、T0002（工作流写进 core：协议规则 + reference + 两个 Agent + 两个技能）。
- 验收：新会话能在 5 分钟内说出「在做什么、下一步、依据哪份文档」；core 有一份常驻协议规则，删除该文件即关闭整套协议。

### M2 core 收编多 Agent 协作

- 依据：ADR-0001、ADR-0003。
- 任务：T0002（done）、T0003（done）。
- 内容：`metis`（设计顾问）与 `hephaestus`（开发执行）进入 core；`daedalus` 合并制作职责；删除 `argus`、`hermes` 与整个 `multi-agent-collaboration` 组。
- 验收：`node test/run.mjs` 全绿；`hnflow-stack resolve --json` 无告警；`/capability-agent` 列表只剩 4 个；agent 名与 ADR-0003 一致。

### M3 core 瘦身

- 依据：ADR-0003 的「内容量要小」目标；测量基线见 §5。Q5 已拍板做满：技能合并到 7 个。
- 任务：T0004（done）。
- 内容：规则 4→2（`global` 吸收 `caveman-full`；删两条 `on_demand` 规则，内容进技能的 `references/`）；技能 18→7（`group-authoring` 吸收 7 个 `custom-*`，`flow-authoring` 吸收 5 个 `flow-*` 与 `hnflow-v2`/`boundary-cases`，保留 `git-master`/`markitdown`/`to-html` 与 `design-review`/`task-loop`）；命令 5→2（留 `/group-new`、`/flow-new`）；`references/` 下沉进技能目录（`project-truth.md` 留在 core）。
- 验收：技能索引 894→436 字；常驻规则 3319→2760 字节；12 份制作技能的内容逐节落在两个技能的 `references/` 里，不丢主题；`node test/run.mjs` 与 `python -m pytest tests -q` 全绿。

### M4 能力组版本管理移除

- 依据：ADR-0005。
- 任务：T0005（done，已完成去版本主体）、T0010（done，流程库层已删除）。
- 内容：目录不带版本；`group.json` 去掉 `version`；`stack.json` 去掉 `core`；工具版本保留；loader 双形态过渡；插件侧只改默认栈与项目 `group.json` 两处，`version` 在解析输出里保留为恒空字段。
- 验收：Python 与 Node 测试全绿；旧形态仓库仍能解析；`resolve --json` 不再产生版本相关告警。
- 备注：Q3 的流程库清理牵动 `AssetStore`/`Resolver`/`WorkspaceStore` 与插件左栏，拆到 T0010，不阻塞 M4 验收。

### M5 MCP 与重型资产归位

- 依据：已交付的 MCP 分析（会话级按需挂载已存在，问题在 core 常驻；懒加载净收益为负）、ADR-0006、ADR-0007。
- 任务：T0006（done：MCP 移出 core + L2 薄网关 + 砍两个重叠 server）、T0007（done：静态资产进工具包）。
- 内容：MCP 移进 `code-intel` 领域组（`codegraph-mcp`、`grep-app-mcp`），按工作区激活；`context7-mcp` 与 `parallel-search-mcp` 不再被引用（与宿主 `web_search`/`web_fetch` 重叠）；模型面只保留 `mcp_tools` / `mcp_call` 两个按需连接的入口；`to-html` 的 2.3MB 静态资产移出 core。
- 验收：新建工作区默认不挂任何 MCP（`resolve` 的 `mcp` 为空）；工具表里只有 `mcp_tools`/`mcp_call`，没有 `mcp__*` 工具；`hnflow-stack validate` 无错误；`node test/run.mjs` 全绿。

### M6 常驻 super agent（占位）

- 任务：T0008（占位，不执行）。
- 内容：只登记范围与边界，设计内容留空。设计定稿前**不建** `docs/specs/` 文件，落点只有本节与 T0008。
- 边界（已定）：HNFlow 现有功能不依赖它；它不替人裁决门禁、不写项目文档、不改任务状态；两者不共享进程或数据库。

### M7 Unity 框架能力组

- 依据：[`docs/specs/game-dev-unity-framework.md`](../specs/game-dev-unity-framework.md)（内容规范：每层装什么、边界、禁止项）。
- 任务：T0009（逐层复核，done）。
- 阶段：P0 = `framework`、`runtime`；P1 = `assets`、`gameplay`；P2 = `presentation`、`animation`、`network`。七层内容均已建立，复核按 P0 → P2 顺序进行。
- 每层完成标准：
  1. `hnflow-stack validate` 无错误、`resolve --json` 无告警；
  2. 删除该子层后祖先与兄弟层仍自洽；
  3. 仅凭该层与祖先能完成声明的使用者任务，且不出现源码级实现描述；
  4. 引用的每个类型/方法都能在框架仓库找到、签名一致。
- 验收：P0 两层复核完成为第一里程碑；发现缺口就地写进该层 `references/known-gaps.md`。

### M8 工作区临时目录

- 依据：ADR-0008。
- 任务：T0012。
- 内容：临时内容统一写 `<repo>/.hnflow/tmp/<任务>/`；`project-protocol` 加第 7 条，`task-loop` 收尾加一步；`.gitignore` 收敛为一条 `.hnflow/tmp/`；`pytest-sandbox.py` 的 basetemp 改到 `.hnflow/tmp/pytest`；新增 `hnflow-stack tmp status|clean` 与插件 `hnflow` 的 `tmp_status`/`tmp_clean` 两个动作；删除已提交的 5 个 `tmp_*.py`。
- 验收：`hnflow-stack tmp status --json` 报得出条目与字节；`tmp clean` 默认只列、带 `--yes` 清空；插件动作同语义；两套测试全绿。

### M9 评审卡

- 依据：ADR-0009。
- 任务：T0013。
- 内容：任务、ADR、plan revision 三类交付统一附评审卡；卡落在任务契约「验收记录」顶部或文档末尾 `## 评审` 节；给「建议接受 / 建议退回」但必须附 `verify` 证据；四条机械前置不满足不许进 `review`；任务契约新增 `reviewed_by`/`reviewed_at`。
- 验收：抽两个已交付任务，只看卡不打开 diff 能在 2 分钟内说出「改了什么、凭什么信、接不接受」；锚点全部命中；「没有碰」与 `git diff --name-only` 一致。

## 4. 决策与待澄清

Q1–Q9 已于 2026-11-25 拍板，除 Q5 外全部落 ADR：

| 编号 | 问题 | 结论 | 落点 |
| --- | --- | --- | --- |
| Q1 | `group.json` 的 `version` 保留还是删除 | 删除 | ADR-0005 |
| Q2 | `stack.json` 是否去掉 `core` 段 | 去掉 | ADR-0005 |
| Q3 | 流程库死代码是否清（`lockfile` 保留） | 清 | ADR-0005 |
| Q4 | 一步到位还是 loader 双形态过渡 | 双形态 | ADR-0005 |
| Q5 | 制作技能合并做到哪一步 | 合并到 7 个（技能 18→7） | T0004 |
| Q6 | `argus`/`hermes` 与 MAC 组是否一次删完 | 一次删完 | T0003 |
| Q7 | MCP 是否做 L2 薄网关；两个重叠 server 是否砍 | 做网关；砍 `context7-mcp`、`parallel-search-mcp` | ADR-0006 |
| Q8 | 常驻 super agent 的接入方式 | run 当执行器（仅占位，不实施） | T0008 |
| Q9 | `to-html` 静态资产搬去哪 | 独立 `tools/` 工具包 | ADR-0007 |
| Q10 | `metis` 是否固定 `model: strong` | 不固定，跟随会话路由 | T0003 契约（实现细节，不单开 ADR） |
| Q11 | 评审卡落在哪、是否给默认判断、覆盖范围 | 契约验收记录顶部；给建议；任务 + ADR + plan 且设机械前置 | ADR-0009 |

Q5 已拍板做满：12 份制作技能（7 个 `custom-*`、5 个 `flow-*`）合并为 `group-authoring` 与 `flow-authoring`，细节下沉到各自的 `references/`。

## 5. 测量基线

改动前后都用同一方法量，避免口径漂移：

- 常驻规则：`capability-groups/core/rules/` 下 `on_demand` 为假的文件字节数之和（当前 3403B）。
- 技能索引：7 个 `SKILL.md` 的 `description` 字符数之和（当前 436 字）。
- 每轮固定开销：HNFlow 会话里点 `▤` 预览，读「规则」「技能」「MCP」三段字节数（MCP 现在无法离线算）。
- 会话内成本：一次 `resolve --json` 的输出大小与 `fingerprint` 是否变化。

## 6. 变更记录

| revision | 日期 | 变更 |
| --- | --- | --- |
| 1 | 2026-11-25 | 按 ADR-0001/0002 建立计划；迁移既有文档；登记 M1–M6 与 Q1–Q8 |
| 2 | 2026-11-25 | 按 ADR-0004 拆分 Unity 框架规范与阶段（新增 M7、T0009、Q9）；删除 super-agent 占位文件，M6 只留本节 |
| 3 | 2026-11-25 | Q1–Q4/Q6–Q9 拍板并落 ADR-0005/0006/0007；T0005–T0007 解除 blocked；M3 的技能合并范围等 Q5 澄清 |
| 4 | 2026-11-25 | T0005 完成去版本主体转 review；Q3 流程库清理拆出 T0010；M4 备注与测量基线路径按扁平布局更新 |
| 5 | 2026-11-25 | T0002/T0003 落盘并转 review：协议规则、真相层 reference、Metis/Hephaestus、design-review/task-loop；删除 MAC 组与 `hermes`/`argus`；Daedalus 收编制作职责；§1 现状按当前内容重写 |
| 6 | 2026-11-25 | T0007 完成并转 review：2.3MB 资产进 `tools/to-html/0.1.0/`（`provider: assets`），core 以 `tool:` 引用；§1 现状与 M5 任务行同步 |
| 7 | 2026-11-25 | T0010 完成并转 review：流程库层整体删除（5 个模块下线，`assets.js`→`files.js`、`publish.js`→`lockfile.js`，`service.js` 2771→2464 行）；run 只靠定义快照复现；§1 现状与 M4 任务行同步 |
| 8 | 2026-11-25 | T0004 完成并转 review：技能 18→7（12 份制作技能合并为 `group-authoring`/`flow-authoring`，细节进 `references/`）、规则 4→2、命令 5→2；技能索引 894→436 字，常驻规则 3319→2760 字节；§1、§5 与 M3 同步 |
| 9 | 2026-11-25 | T0006 完成并转 review：MCP 移进 `code-intel` 领域组，core 不再声明任何 MCP；新增 `mcp_tools`/`mcp_call` 按需网关（`lib/mcp-gateway.js`、`lib/mcp-tools.js`），工具表固定 4 项；§1 现状与 M5 任务行同步 |
| 10 | 2026-11-25 | T0009 完成并转 review：七层 `validate`/`resolve` 全绿、无兄弟层交叉引用；修正 6 处 API 引用与规范 §2.4 的按需规则条数（5→7）；六层补 `references/known-gaps.md`。T0008 转 review（占位，接入方式已定） |
| 11 | 2026-11-25 | Q10 拍板：`metis` 不固定 `model`，跟随会话路由；T0003 契约记录该决定 |
| 12 | 2026-11-25 | ADR-0008 落盘：临时内容统一 `.hnflow/tmp/`，新增 M8/T0012；规则第 7 条、`task-loop` 收尾、`.gitignore` 收敛、`pytest-sandbox` basetemp、`hnflow-stack tmp` 与插件 `tmp_status`/`tmp_clean` |
| 13 | 2026-11-25 | ADR-0009 落盘：新增 M9/T0013；任务、ADR、plan 三类交付统一评审卡，规则第 8 条，契约增 `reviewed_by`/`reviewed_at`，`task-loop` 收尾与 `design-review` 补卡形状 |
| 14 | 2026-11-25 | ADR-0010 落盘：任务验收 `done` 后默认提交一次（`T####:` 开头、只含本次范围）；规则第 9 条、`task-loop` 新增「验收后」节、`global` 的「不提交」让步于协议；T0002–T0013 验收记录已落盘 |
