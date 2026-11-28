---
topic: m6-resident-agent
title: M6 常驻 Agent
status: implemented
updated: 2026-11-27
related: [ADR-0015, ADR-0016, ADR-0017]
---

# M6 常驻 Agent 设计

## 1. 目标与非目标

目标：用户只跟一个常驻会话说话；它拆任务、派给工作会话、盯状态、写记忆、报告；自己不执行、不等后台。

不在 v1：多用户、权限、向量检索、自动激活能力组、替人裁决门禁/交付。

## 2. 约束与已定决策

- HNFlow 不依赖 resident；它不替人裁决门禁、不写项目文档、不改任务状态。
- 同宿主进程，独立存储与代码依赖（ADR-0015）。
- D1 派发单位 = 工作会话，不直接派 flow run（D0008）。
- D2 归档接受底层换段；界面按段懒加载（D0009）。
- D3 v1 不接 HNFlow `run-ended`，工作会话完成用 DSH 通知（D0010）。
- D4–D9 已全部拍板（D0014–D0019，ADR-0017）：能力地图运行时只读、回复写账本并唤醒、记忆 index-first、worker 可见可打开、完成分级唤醒、审批由人答。

## 3. 方案与取舍

- 形态选并入 `plugins/dsh` 的可选模块，不做独立 bundle：避免双份安装、版本漂移与两套发布；代价是同进程故障可能互相影响，用独立行与禁用开关兜底。
- 记忆全部 md、index-first：可读可改、零依赖、按需加载；向量检索留到 P3。
- 派发单位选工作会话：工作会话自带流程/门禁/模型层，省一层通知桥；v1 不直接派 flow run。
- 上下文按段归档：DSH 没有改写历史的接口，主聊天只留当前段，历史按需取。

## 4. 当前设计

### 形态

- 并入 `plugins/dsh`：根行 `resident-core` 提供 `ctx.resident` 与 `/api/resident/*`；`preset-resident` 只装人设、规则、resident 工具与少量基础工具。不是独立 bundle。
- 人设、规则、技能在 `plugins/dsh/resident/` 自带，不来自 `capability-groups/`；`preset-resident` 不注入 core 组规则，也不加载 hnflow 技能。
- 人设：短句、口语、先结论；默认 1–3 句，报告 ≤5 行；不列长清单，不重复用户原话。
- `hnflow-core`/`hnflow-pass`/`hnflow-ui`/`preset-hnflow` 不 import 它；禁用 resident 行后 HNFlow 全功能可用（ADR-0015）。
- 同宿主进程，存储独立 `$DSH_HOME/resident/`；不共享 `$DSH_HOME/hnflow/state`。

### 派发与能力地图

- 任务账本 `RT-xxxx`；并发 3；brief ≤2000 字；报告 ≤5 行；同一事件 60 秒合并。
- 派发单位：工作会话（preset `hnflow`/`standard`，cwd 项目根）；v1 不直接派 flow run。
- 完成信号：分级唤醒（D0018/ADR-0017）——失败、需人回复、超时立即唤醒 resident；成功只进账本，等下次人说话或空闲窗口汇总；v1 不订阅 HNFlow run 事件。
- worker 可见性（D0017/ADR-0017）：任务卡片是索引不是唯一窗口，卡片必须能进入 worker 会话；宿主没有打开接口时退只读 transcript，不做黑盒。
- 审批（D0019/ADR-0017）：worker 触发 DSH 审批时由人在 worker 会话回答；resident 不转发、不代答、不缓存授权；卡片标“待批”并给入口。
- 能力清单（D0014）：运行时只读 `ctx.capability`（组/流程/Agent/模型层）与 `ctx.hnflow` 服务面，不落 md 快照；跨项目按目标 `.hnflow/stack.json` 解析；服务不可用时降级为问人。清单回答“派给谁、该项目该用哪个组、何时做新组/新流程”，不加载组规则、不替人激活、不裁决门禁。
- 派发决策表（`procedures/dispatch.md`）：设计→Metis，开发→Hephaestus，小制作→Athena，中大型组/流程制作→Metis 设计后交 Hephaestus；组/流程细节加载 `capability-authoring` 与对应制作技能。跨项目复用→core/domain 组，单项目→项目 `.hnflow/groups`，重复步骤→flow。
- 项目激活/关闭由人执行；resident 只按项目类型与当前 stack 给建议，不代跑 `hnflow-stack activate`。
- 不等待：不 sleep、不轮询、不等 job；回合结束即停；后台变化以 notice 注入，按上面的分级规则决定是否唤醒。

### 上下文与归档

- 主聊天只显示当前段；换段 = 新 resident 会话；DSH 无改写历史接口，插件也不合并旧段消息。连续感由新段种子里的“上一段摘要 + 未结任务摘要 + 最近消息”提供；手动归档/换段已做，回合末自动切未做（D0020）。
- 自动阈值归档未做（D0020）：当前只有手动归档/换段；60k 硬归档、25k 且空闲 4h 软标记、20k 以下不归档保留为后续目标。
- 归档动作：写 `epochs/<seq>.md`（对话 + 已有摘要）；不自动写记忆、不自动生成段摘要。新段只注入静态前缀 + 段种子（摘要 + 未结任务 + 最近消息，≤1200 字），历史消息不进新段上下文。
- 缓存：静态前缀（人设/规则/工具定义/记忆地图）冻结；记忆与任务摘要只在段首注入；回合中只追加；度量 `cache_hit_tokens`，P0 对比两会话前缀。

### 记忆

- 全部 md，短文件，front-matter（id/scope/tags/summary/updated）。
- 位置：默认 `$DSH_HOME/resident/memory/`（用户目录）；`$DSH_HOME/resident/config.json` 的 `memoryDir` 或 `DSH_RESIDENT_MEMORY_DIR` 可覆盖；不写进 HNFlow 项目、不进版本管理。自定义到 git 仓库内需 `allowInRepo: true`，路径写 `.git/info/exclude`，不改项目 `.gitignore`。
- 结构固定：`user.md`、`machine.md`、`projects/<slug>.md`、`projects/<slug>-log.md`、`episodes/YYYY-MM.md`、`procedures/<name>.md`；slug 用小写 kebab（项目目录名），不改名；不建按任务/日期的散文件。
- `memory/index.md` 是工具侧目录（path/scope/keywords，不含时间/计数），只由 `memory_search` 读，不进提示词；写日志、改正文不动它。
- 段首只注入固定记忆地图（≤0.5KB，写在规则里）：有哪几类文件、命名规则、查法；地图不变，缓存前缀不变。
- 索引只在新增/删除文件时变；重建按固定排序，内容相同不写盘；新项目 +2 行，新 procedure +1 行。
- 文件职责：`user.md` 用户偏好；`machine.md` 本机偏好（路径/工具/模型）；`projects/<slug>.md` 项目偏好；`<slug>-log.md` 开发日志（只追加）；`episodes/` 任务结果；`procedures/` 可复用做法。
- 检索：index-first（每文件一行 path/scope/keywords）→ `memory_search` 返回指针 ≤8 条 → `memory_read` 只读命中段（≤2KB）；索引条目数=文件数，缺项重建；索引无命中时强制 grep 全库；`memory_read` 不返回整文件。
- 规则落点：常驻规则 `plugins/dsh/resident/rules/memory.md`（≤25 行）写“何时查、查哪个、查不到怎么办”；细节在 `plugins/dsh/resident/skills/memory-recall/SKILL.md`；`memory_search`/`memory_read` 的工具描述写检索协议。
- 触发表：偏好/纠正→`user.md`/`machine.md`；项目名→`projects/<slug>.md`；上次/为什么→`episodes/`+`<slug>-log.md`；怎么做→`procedures/`；派发前→项目偏好+`procedures/dispatch.md`。不确定先搜，索引无命中 grep，仍无则问人。
- 写入判据：偏好/纠正、决策及理由、任务结果与教训、重复两次以上的事实；不写过程日志、临时进度、密钥。
- 漏查治理：`memory_search` 记 hit/miss；用户说“你忘了/不对”时强制补写并修 index；P2 月度看漏查率。
- 会话开始只注入 `user.md` 摘要（≤1.5KB）；其余按需查，不整库进上下文；实时以 `memory_search` 为准。

### 界面

- 常驻会话右侧边栏新增“任务”页：所有任务卡片（状态、brief、worker、最近事件、待回复、待批），卡片可直接回复。
- 卡片提供“打开 worker 会话”入口（D0017）；宿主无打开接口时展示只读 transcript，卡片仍标最近事件与待批状态。
- 插件设置页加“常驻 Agent”段（`settings.section`，order 45）：`memoryDir`（默认值占位、目录选择/打开）、`allowInRepo`（仅落仓库内时出现）、只读显示 `$DSH_HOME/resident/`；保存走 `PUT /api/resident/config`，校验可写与仓库内 opt-in；不自动迁移旧记忆。
- 客户端：任务页用 `sidebarRightTabs` + `sidebar.right.pane.tab`；历史页用 `conversation.view`；两者只在当前会话 preset=`resident` 时出现。
- 主聊天只渲染当前段；历史走 `conversation.view` 的“历史”tab：先列段摘要，点开才取该段消息（每页 20 条或一段），不一次性加载全部。
- `epochs/<seq>.md`：front-matter（sessionId/时间段/消息数/摘要）+ 精简对话；工具调用只留一行。
- 读 `GET /api/resident/tasks`、`GET /api/resident/tasks/:id/transcript`（退路）、`GET /api/resident/epochs?before=<seq>&limit=...`、`GET /api/resident/epochs/:id?offset=...`、`GET /api/resident/config`；回复 `POST /api/resident/tasks/:id/reply`，设置 `PUT /api/resident/config`。
- 回复写账本并唤醒 resident（D0015）；不支持向空闲会话注入时，消息留在账本，下次人说话时处理，卡片标未读。历史 tab 与任务页 3–5 秒轮询，不占模型回合。

### 阶段与完成标准

- P0 会话/通知/账本/侧边栏只读，并先做 §5 的宿主探针；P1 派发与回收；P2 记忆；P3 巩固与能力地图。P0–P3 已完成（T0019–T0028）；自动阈值归档延后（D0020）。
- P0 完成后侧边栏能显示并回复一条任务；探针失败的项按 §5 的降级走，不阻塞 P1。
- 禁用 resident 行后 `node test/run.mjs` 全绿；resident 单测覆盖 noWait、归档、检索。

## 5. 未决问题（已清空）与待验证

已拍板（台账 D0014–D0019，ADR-0017）：

1. D4 能力地图：运行时只读 `ctx.capability`，不落 md 快照（D0014）。
2. D5 回复落点：写账本并唤醒 resident（D0015）；不支持空闲会话注入时退化为下次人说话时处理，卡片标未读。
3. D6 记忆检索：index-first + grep 兜底（D0016）；向量未做，保留 index-first + grep（D0020）。
4. worker 可见性：卡片可打开 worker 会话（D0017）；无宿主接口退只读 transcript。
5. 完成通知：分级唤醒（D0018）；失败/待回复/超时唤醒，成功静默入账本。
6. 审批：人在 worker 会话回答（D0019）；resident 不代答、不成为权限中介。

P0 必须先验证的宿主行为（失败按上面降级，不改结论）：

- 向空闲 resident 会话注入一条用户消息并开新一轮；
- 子会话完成 notice 是否自动开新一轮，还是只落账本；
- 从客户端打开一个 worker 子会话；
- worker 触发审批时的路由与失败方式（排队等待还是立即拒绝）。

## 6. 下一步与恢复入口

- M6 已实现（T0019–T0028），本草案 `implemented`；后续改动按新任务与新 ADR 走，不回改本文件。
- 已实现：账本/回复唤醒、派发与回收、记忆、能力地图、设置页、历史/手动归档、归档并开新段。
- 未做：自动阈值归档与向量检索（D0020）；需要时另开任务，不重新访谈 D1–D9。
