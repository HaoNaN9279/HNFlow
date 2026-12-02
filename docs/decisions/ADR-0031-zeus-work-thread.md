# ADR-0031 Zeus Work Thread 单入口与 Active Agent 路由

> Superseded by ADR-0038：单入口 Work Thread 目标由“默认 Athena + Zeus 常驻调度/会话账本”取代；本文件保留为历史决策。

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/client.js`、`plugins/dsh/lib/work-thread/**`、`plugins/dsh/index.js`、`capability-groups/core/agents/**`、`plugins/dsh/README.md`、M30
- 落点：并入 `docs/designs/zeus-operations.md` §4.2–§4.6，不单独维护 work-thread 设计
- 取代：旧 `zeus-operations.md` 草案中“用户手动在两个会话间转交”的交互模型（知识/能力/计划部分保留）

## 问题

如果用户只与 Zeus 对话，而设计、实现等高频工作又由 Metis/Hephaestus 等专家 Agent 承担，逐轮“用户 → Zeus → 专家 → Zeus → 用户”会多一层模型调用、两份上下文和一次信息转述；设计对话越频繁，成本越高。若改为单会话切人设，又会破坏前缀缓存、混用写权与工具面。需要一种通用机制，让任意自定义 Agent 都能接入，同时保持单一入口。

## 决策

1. “只与 Zeus 对话”定义为**单一入口、单一 Work Thread**，不定义为每轮由 Zeus 模型生成。前台回答者可以是当前 active Agent，消息带 Agent 标识。
2. 一个目标一个 Work Thread；Thread 保存 `project/goal/phase/mode/activeAgent/activeSessionId/taskRef/designRef/planRevision/pendingDecision`，是入口与展示单位，不新增 task 状态。
3. 三种模式：`foreground`（高频对话，输入直接投给 active Agent，Zeus 不参与该轮调用）、`background`（Zeus 派 worker，收报告）、`gate`（用户批准/拒绝，结构化动作）。
4. 路由是状态机与显式触发：用户说“换人/继续实现”、阶段完成、`blocked`、`FAIL(design)`、门禁结果；不做每轮内容分类或静默换人，不推翻 ADR-0012 的“切换由人”。
5. 任意自定义 Agent 通过契约接入：`interaction`、`writeScope`、`input/output`、`handoff`、`verify`、`escalation`；未声明 `foreground` 的只能后台运行。Zeus 不合并工具面与写权。
6. 阶段切换写 ≤1 页 handoff（目标、状态、决策、未决、产物、下一步、verify），下一 Agent 读 handoff 与相关文档，不复制聊天记录。
7. task、设计文档、plan、git 仍是状态真相；Thread 不复制正文。审批/门禁仍由人做。
8. 前台多会话统一 Thread 依赖 DSH 客户端能力（输入路由、流式合并、会话事件）。未就绪时降级为“Zeus 一键打开对应会话”的 deep link，不声称已实现单 Thread。

## 代价与被否

- 代价：需要 DSH 客户端多会话 hub；前台回答者会变化，UI 必须清楚标识；自定义 Agent 要维护交互契约；阶段切换仍有 handoff 成本。
- 被否：Zeus 逐轮转发（双份 token）；单会话切人设（缓存、写权、审计问题）；Zeus 合并全部工具与写权（边界消失）；Agent 直接互发消息（绕过人、仍双份 token）；每轮 LLM 路由（多一次调用且不可预测）。
