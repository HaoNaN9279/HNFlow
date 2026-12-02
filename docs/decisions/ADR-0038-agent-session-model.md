# ADR-0038 主 Agent 会话与 Zeus 调度模型

- 状态：已接受 ｜ 日期：2026-12-02 ｜ 决策者：HaoNaN ｜ 影响：`capability-groups/core/agents/**`、`plugins/dsh/lib/resident/**`、`plugins/dsh/client.js`、`plugins/dsh/test/**`、`.tasks/*.review.json`、M37
- 落点：`docs/designs/agent-session-model.md`
- 关联：ADR-0012（切换由人）、ADR-0022（Zeus 入口）、ADR-0035（Zeus 每次新建）、ADR-0036（task 策略）、ADR-0037（Git delivery）

## 决策

1. Athena 仍是工作区默认 Agent；Zeus 只是特殊常驻 Agent，有记忆、可跨工作区创建会话，不取代默认入口。
2. Athena、Metis、Hephaestus 是主 Agent，各有独立 DSH 会话；人可创建，Zeus 也可创建。Argus 是复核 SubAgent，没有独立会话，由上游创建并释放。
3. Zeus 新建主 Agent 会话时按工作区登记；人建会话通过事件/列表补登记。账本放 `$DSH_HOME/resident/sessions.json`，只存 Agent、标题、task/design 指针、状态、最近摘要和时间，不存 transcript。
4. 复用/新建由代码先筛候选（同工作区、同 Agent、同任务/设计线、未归档/未 blocked、14 天内活跃、未被占用），Zeus 只从 ≤3 个候选中选择并记录理由；用户明确要求新会话时直接新建。
5. 设计讨论：Zeus 负责前期讨论、项目现状、方案比较和 draft；方向明确后交 Metis 主会话，用户直接与 Metis 讨论，Zeus 不逐轮转述；Metis 对最终设计负责。
6. 设计回馈：开发在 task 写 `## 设计变更请求`，task 转 `blocked`、`blocked_on: design`；Zeus 只传 task 编号和链接；Metis 更新设计/ADR/plan；范围/验收变化时开新 task。
7. Argus 复核：SubAgent，无会话；输入契约/commit range/文件清单/设计 §5/§6；逐 task 给 `PASS/FAIL(code)/FAIL(design)/CONCERN`；证据落 `.tasks/T####.review.json`；M 按里程碑批量，L 单审，S 不默认复核。
8. 预算：S 0 个 SubAgent；M 每任务 1 个 Builder + 每里程碑 1 个 Argus；L 1 Metis + 1 Hephaestus + 1 Argus；Zeus 不设路由 SubAgent；flow 只在 L，最多 1 个 Argus 评审节点。
9. 路径：主 Agent 人设进 `capability-groups/core/agents/`；设计、任务、决策、plan、flow 路径不变；不新增顶级 docs 目录；flow 只做评审/门禁，不跑 git/CI、不放 Builder。

## 代价与被否

- 代价：主 Agent 会话数量增加；账本摘要可能滞后；14 天阈值是经验值；Argus 无会话，证据必须落盘；设计交接要求用户点一次入口。
- 被否：单会话切人设（混写权/缓存，且违背 ADR-0012）；Zeus 做默认 Agent（短任务固定成本高）；Zeus 逐轮转述设计（双份 token、细节丢失）；完整 transcript 账本（贵且易过期）；每轮模型扫描全部会话（不稳定）；新增输入路由/统一 Thread（DSH 无现成 API）；Argus 做长期主会话（无必要）。

## 取代

- 取代 ADR-0031 的“用户只面对一个 Zeus Work Thread、单入口”目标；Zeus 仍是常驻入口，但默认主入口是 Athena。
- 保留 ADR-0035：Zeus 入口每次点击新建会话；本 ADR 只规定会话登记与复用。
- 保留 ADR-0012：会话内切换仍由人。
