# 已完成任务

一行一个任务，按时间倒序。完整契约在 git 里：`git show <commit>:<path>`。进行中的任务在 `.tasks/`。

| id | 主题 | 结果 | 提交 | 验收 |
| --- | --- | --- | --- | --- |
| T0071 | tmpdir 链接处理修复（CI 红） | Linux 上 clean 对越界 scratch 根报错、scan 对链接不跟随；CI 的 pytest 全绿 | 8a24bc3 | 人 |
| T0070 | check 节点缓存（P0b-3b） | 开启 cache 后重复调用命中且 receipt 标 cached；HEAD/工作区/未跟踪/inputs/cacheVersion/toolchainDigest 变化均 miss；执行中树变化报 check-inputs-chang… | 37edb94 | 人 |
| T0069 | check 节点批量执行与并发（P0b-3a） | check 节点用 checks 数组跑多项；concurrency/group/failFast 生效；输出按数组顺序；超时与 failFast 杀进程组；校验覆盖新字段；测试与文档同步。 | f870540 | 人 |
| T0068 | check 节点文档与 Argus 证据（P0b-2） | check 节点与 .hnflow/checks.json 有现状规范与作者说明；Flow 技能不再说 check 由宿主注册；Argus 可引用 check receipt；dsh 测试全绿。 | 7dfc5f0 | 人 |
| T0067 | 插件自有 check 节点（P0b-1） | check kind 可注册、可校验、可执行；登记表坏数据与节点内联覆盖被拒绝；新增测试覆盖成功/失败/超时/校验反例；dsh 测试全绿。 | e0ee8ca | 人 |
| T0066 | 提交门支持 blocked 设计请求的契约提交 | blocked + blocked_on: design 仅允许提交本契约；代码/其他路径仍拒绝；测试覆盖窄通道与反例；ADR 与协议同步 | ce0ce2d | 人 |
| T0065 | M37e flow P0 缺口与本仓作者侧说明 | 作者 schema 与技能写明确定性检查未注册、证据只引用路径；测试断言；缺口按设计变更请求交 Metis | 9e104e1 | 人 |
| T0064 | M37d 设计讨论交接与回馈 | Zeus 规则写清设计讨论交接与设计回馈的分工、入口与账本动作；prompt 测试断言两节存在；提交后转 review | 0900da8 | 人 |
| T0063 | M37c Argus 人设与复核分流 | argus.md 就位且 preview 不再列出 subagent 人设；Python 与 dsh 测试全绿；提交后转 review | d17a8cd | 人 |
| T0062 | M37b Zeus 创建与复用主 Agent 会话 | resident_session 工具可按规则找候选、创建/打开主 Agent 会话并登记；会话用 hnflow preset 与初始 persona；账本按工作区记录；测试全绿 | c7cefec | 人 |
| T0061 | M37a 会话账本与事件观察 | 会话账本按工作区记录 live 会话的摘要/指针；事件去抖更新；损坏账本降级为空；插件测试全绿 | 4c71d35 | HaoNaN 2026-12-02 |
| T0060 | M36 P2 策略发现与漂移检查 | delivery discover 只读输出策略草案；doctor 检测分支/CI/模块/配置漂移；plan --check 干跑；测试与技能同步 | 452f285 | HaoNaN 2026-12-01 |
| T0059 | M36 P1 模块依赖集成测试 | delivery test --task 运行受影响模块及其依赖方的测试命令；失败/超时返回非零且可读；测试覆盖依赖闭包、通过、失败、超时 | 3b10883 | HaoNaN 2026-12-01 |
| T0058 | M36 P1 worktree 隔离 | delivery worktree create/list/remove 可用；按任务分支创建兄弟 worktree，不复制仓库；脏 worktree 拒绝删除；测试覆盖创建、复用、列表、拒绝与清理 | 88d3934 | HaoNaN 2026-12-01 |
| T0057 | M36 P1 合并队列锁与并发上限 | feature 分支创建受 activeBranches 限制；delivery queue acquire/status/release/check 串行化合并锁，过期锁可回收；check 汇总分支、review、落后 dev；测试覆盖… | e37ff91 | HaoNaN 2026-12-01 |
| T0056 | M36 P0 review 记录与 gate | AI 复核可落盘并按 head 失效；review check 汇总 AI 记录与 PR 人工批准；fail 阻断、concern 需人工；测试覆盖记录、失效、阻断与人工门 | a0df991 | HaoNaN 2026-12-01 |
| T0055 | M36 P0b 远端交付 push/pr/ci | delivery push/pr/ci 可用；push 不 force 且拒绝受保护分支；PR 正文带任务与模块；CI 按 required checks 轮询并可超时 | 7c55999 | HaoNaN 2026-11-30 |
| T0054 | M36 P0b 本地交付 branch/status/commit | delivery branch/status/commit 可用；branch 幂等并从 dev 创建；status 只读且 ahead/behind 正确；commit 复用 guard；测试与 validate 全绿 | d36ab87 | HaoNaN 2026-11-30 |
| T0053 | M36 P0a Git 策略与 delivery plan | 项目可声明 .hnflow/git.json；delivery validate 拒绝未知字段/步骤；delivery plan 输出分支、模块、步骤与阻塞；文档与技能同步；测试全绿 | 5397305 | HaoNaN 2026-11-30 |
| T0052 | 任务范围、初始 Agent 与完成通知 | system 任务落在配置工作区，project 任务要求 cwd；standard 仅显式指定可用；worker 标题与初始 Agent 生效；完成/失败/阻塞通知常驻，取消不通知；测试全绿 | a0f6f07 | HaoNaN 2026-11-30 |
| T0051 | M34 Zeus 入口每次新建会话 | 左侧 Zeus 入口每次点击 POST forceNew 并新建/打开一条 resident 会话；卡片“打开 Zeus”仍打开最近一条且不新建；新会话 attach/pin/标题 Zeus；普通 ensure 复用不变；测试覆盖 for… | 707be8c | HaoNaN 2026-11-30 |
| T0050 | M33 Zeus worker 作为工作区普通会话 | dispatch 按 task.cwd 匹配/创建 workspace，用 agents.create 建普通会话并 attach；brief 经 followup 发出、按 session/event 的 turn/end 结算；审批暂… | ddbd715 | HaoNaN 2026-11-29 |
| T0049 | M32 Zeus 人设与声音 | SOUL 按设计 §4.1 管理身份、关系与语气；运行规则不再重复表达与边界；测试锁定关键词与句长。 | 77a1933 | HaoNaN 2026-11-29 |
| T0048 | M31 任意会话的 Zeus 进度侧栏 | 任意会话的右侧 Zeus 页显示账本任务、进度与最近消息；只同步任务关联的 worker/常驻会话；resident 会话可回复，其他会话只读；测试全绿 | 1445cf5 | HaoNaN 2026-11-29 |
| T0047 | Work Thread 账本、路由与 handoff | Thread 账本可创建/读取/更新；显式路由触发才切换，未 handoff 拒绝；resident_thread 工具可操作；右侧线程页列出 Thread 与 active session；测试全绿。 | 7c8f8fc | HaoNaN 2026-11-28 |
| T0046 | Zeus 普通会话归属 DSHWorkspace | Zeus 会话属于 DSHWorkspace 并 attach/pin；标题 Zeus；分段/历史/epochs 移除；workspaceDir 与 zeus 记忆默认生效；测试全绿。 | 38c10f5 | HaoNaN 2026-11-28 |
| T0045 | Zeus 独立会话与标题 | resident 会话不再归属任何 workspace，打开时解绑旧归属，标题固定为 Zeus；普通 New Session 不受影响；测试覆盖解绑、标题与无 workspace 路径。 | 813cda2 | HaoNaN 2026-11-28 |
| T0044 | 设计变更回流与双会话指针 | task-loop/Hephaestus/Metis 有固定设计变更段与 FAIL(design) 分流；brief 显示 blocked 与活动设计提交；测试覆盖 blocked/design 解析与提示词关键词；设计标 impleme… | 764d8f2 | HaoNaN 2026-11-28 |
| T0043 | 批量独立复核 | task-loop 与 Hephaestus 都写默认按批复核、用户/里程碑触发、批次不设条数上限、共享设计上下文、verify 摘要、reviewer 自读 diff、逐 task 结论、L 单审、失败只退回本 task；review-… | cae291b | HaoNaN 2026-11-28 |
| T0042 | 上下文预算与启动瘦身 | brief 可跑且只读；AGENTS 去重；task-loop 主文件 ≤45 行；读序改为 brief；基线重测 | 4391f42 | HaoNaN 2026-11-28 |
| T0041 | Athena 四类意图判断 | Athena 有 §0 四类与写入门；第 1–3 类不改文件；第 4 类按 S/M-L/契约分流；工作方式与 S 档节不再冲突；Metis 不变 | ef83f98 | HaoNaN 2026-11-28 |
| T0040 | Zeus 会话自动归属工作区 | 点 Zeus 创建或复用的 resident 会话自动归属 cwd 对应 workspace；零工作区可直接对话；有最近 resident 会话只打开并补齐归属，其 cwd 失效或未加载时新建；无默认模型/无 sessionId 的非法 … | a603b13 | HaoNaN 2026-11-28 |
| T0039 | Metis 意图判断与现状调查 | Metis 与 design-review 都有四类意图与写入门；design-review 的现状问答只读、冲突先报告；project-truth 改架构首步含代码；三处规则一致，validate 与 core 测试通过 | 14d94d8 | HaoNaN 2026-11-28 |
| T0038 | M21 用户文档同步 | 三份用户文档不再把 Daedalus 写成现役；Athena/Metis/Hephaestus 与 capability-authoring 的描述一致；agent-workflow 设计转 implemented；plan 标 M21 … | ede992d | HaoNaN 2026-11-28 |
| T0037 | 三 Agent 人设与制作技能化 | core 只保留 Athena/Metis/Hephaestus；Daedalus 删除；capability-authoring 薄 skill 存在；Athena 可独立做 S 档并给交接卡；Hephaestus 能建契约并写 sco… | 8864d4e | HaoNaN 2026-11-28 |
| T0036 | Zeus 常驻 Agent 侧栏入口与身份 | 侧栏 New Session 行出现 Zeus；点击打开最近 resident 会话，无则新建；SOUL.md 在 prompt 首位；preset 显示 Zeus 而 id 仍为 resident；测试与 README 更新 | 5a2455d | HaoNaN 2026-11-28 |
| T0035 | mermaid 收尾文档与基线 | 新增 chat-mermaid spec；ARCHITECTURE 补客户端 fence 入口；plan 基线更新为 6456B/556 字/9 技能；设计草案转 implemented 并只留结论与链接 | 6e026a2 | HaoNaN 2026-11-28 |
| T0034 | mermaid 技能与常驻规则 | 新增 mermaid-diagrams 技能与 global 触发规则；技能被 resolver 收录；测试与 guard 通过 | 08262f3 | HaoNaN 2026-11-28 |
| T0033 | 会话 mermaid 围栏渲染层 | 流式显示源码、settle 后渲染 SVG；失败降级源码；图/源码互斥；缩放/平移/复位；mermaid 懒加载且不进首屏；测试覆盖注册与降级 | 3bf9d56 | HaoNaN 2026-11-28 |
| T0032 | 记录 D0023 开发原则 | D0023 进入决策台账，AGENTS.md 含 token/缓存与代码优先两条开发原则，提交以 T0032: 开头 | 116c3b7 | HaoNaN 2026-11-28 |
| T0032 | 设计文档提交通道 | `docs:` 提交只接受设计真相层且不需要活动任务，代码夹带被拒；plan revision、topic、设计 schema 校验生效；Metis 用 `hnflow-stack commit`；三套验证绿。 | 1afc773 | HaoNaN |
| T0031 | 提交 M17 状态修正与 mermaid 设计定稿 | 四份文档提交，提交信息以 T0031: 开头 | c92f360 | HaoNaN |
| T0030 | 提交包装命令 | hnflow-stack commit 先跑 guard 再以 --no-verify 提交；支持 --amend/--no-edit；提示词与 spec 同步；现有 hook 仍可拦截裸 git commit。 | c141e42 | HaoNaN |
| T0029 | 提交门与任务变更边界 | 任务契约支持 kind/scope/also 精确校验；guard/hooks/archive/task new 可用；项目薄壳 hook 可安装；plan/history 由代码维护；存量任务只补已有信息；三套验证绿。 | c965a2d | HaoNaN 2026-11-28 |
| T0028 | 常驻归档并开新段 | 历史页归档当前段；新建带默认模型路由的 resident 会话；注入摘要/未结任务/最近消息；切主视图 | 5c784fe | HaoNaN 2026-11-27 |
| T0027 | 常驻历史与手动归档 | `epochs/<seq>.md`、分页读取、历史 tab；归档是快照，不切会话 | e7a8222 | HaoNaN 2026-11-27 |
| T0026 | 常驻设置页与记忆目录 | `$DSH_HOME/resident/config.json`；`memoryDir`/`allowInRepo`；保存校验与 live root 切换；环境变量优先 | d44ae80 | HaoNaN 2026-11-27 |
| T0025 | 常驻能力地图 | 只读 `resident_capability`；渲染组/Agent/流程/模型层/告警；未初始化项目不触发 init | d5f1e29 | HaoNaN 2026-11-27 |
| T0024 | 常驻记忆 | md 记忆库；index-first + grep 兜底；`memory_search`/`memory_read`；段首注入 user.md 摘要 | 657c4b4 | HaoNaN 2026-11-27 |
| T0023 | 审核策略与批量验收提示词 | 默认 skip、任务继承/点名覆盖、diff/skip 路由、非 UI 批量验收、实现完成提交待验收、纯重构 auto_done 窄口；六条件含 UI/迁移 | 89147af | HaoNaN 2026-11-27 |
| T0022 | 常驻 P1 派发与回收 | `resident_task` dispatch/cancel；并发 3、30 分钟超时；成功静默入账、失败/超时唤醒 resident；worker sessionId 可打开 | 37249ca | HaoNaN 2026-11-27 |
| T0018 | 设计草案落点 | 新增 `docs/designs` 五态、plan 只链接不展开；M6 §5 迁出；AGENTS/协议/四个 Agent 去会话化 | f24b51c | HaoNaN 2026-11-27 |
| T0017 | 项目登记表 | 仓库根 gitignored `projects.local.json`；DSH 与 init/activate 自动 upsert；`hnflow-stack projects [--json]` 反查；AGENTS 查询规则 | 4668218 | HaoNaN 2026-11-26 |
| T0016 | code-intel 收敛 | 删 code-intel 与 codegraph；grep.app MCP 与技能进 core；删 git-master/agents | 84509bf | HaoNaN 2026-11-26 |
| T0015 | 人设边界与澄清流程收紧 | Athena 只提醒不切换；Metis/Daedalus 不设提问上限；Metis 授权才落盘；Daedalus 方案确认后制作；design-review 补落盘判据 | ba53702 | HaoNaN 2026-11-26 |
| T0014 | 工作流 v2：簿记按风险分级 | 三档任务、台账、plan 只在里程碑升版、删任务板；协议不再绑死本仓库 | dd84754 | HaoNaN 2026-11-26 |
| T0013 | 评审卡与验收字段 | 三类交付统一附卡；契约增 `reviewed_by`/`reviewed_at`；四条机械前置 | 7de02d2 | HaoNaN 2026-11-25 |
| T0012 | 工作区临时目录 | `.hnflow/tmp/` 唯一落点；`hnflow-stack tmp` 与插件 `tmp_status`/`tmp_clean`；删 5 个 `tmp_*.py` | 8bcba08 | HaoNaN 2026-11-25 |
| T0011 | 规则文件去序号 | `global.md`、`project-protocol.md`、`game-dev.md` 去两位前缀，顺序交给 `priority` | 4e02f88 | HaoNaN 2026-11-25 |
| T0010 | 流程库层删除 | `AssetStore`/`Resolver`/`WorkspaceStore`/`promote`/`publish`/`rollback` 下线；`assets.js`→`files.js` | d81e2c8 | HaoNaN 2026-11-25 |
| T0009 | Unity 七层复核 | 七层 `validate`/`resolve` 全绿；改正 6 处 API 引用；六层补 `known-gaps.md` | d81e2c8 | HaoNaN 2026-11-25 |
| T0008 | 常驻 super agent 占位 | 只定边界与接入方式（run 当执行器），设计留空 | d81e2c8 | HaoNaN 2026-11-25 |
| T0007 | to-html 资产进工具包 | 2.3MB 静态资产进 `tools/to-html/0.1.0/`，`provider: assets` | d81e2c8 | HaoNaN 2026-11-25 |
| T0006 | MCP 移出 core | 4 个 MCP 归 `code-intel`；core 不声明 MCP；新增 `mcp_tools`/`mcp_call` | d81e2c8 | HaoNaN 2026-11-25 |
| T0005 | 去掉能力组版本 | 目录扁平化；`group.json` 去 `version`；`stack.json` 去 `core`；loader 双形态 | d81e2c8 | HaoNaN 2026-11-25 |
| T0004 | core 瘦身 | 技能 18→7、规则 4→2、命令 5→2；索引 894→436 字 | d81e2c8 | HaoNaN 2026-11-25 |
| T0003 | core Agent 收敛 | `athena`/`metis`/`hephaestus`/`daedalus`；删 MAC 组与 `hermes`/`argus` | d81e2c8 | HaoNaN 2026-11-25 |
| T0002 | 工作流进 core | 协议规则、真相层 reference、Metis/Hephaestus、`design-review`/`task-loop` | d81e2c8 | HaoNaN 2026-11-25 |
| T0001 | 文档迁到真相层 | `ARCHITECTURE.md` 进根，其余进 `docs/{decisions,plans,specs}` | d81e2c8 | HaoNaN 2026-11-25 |
