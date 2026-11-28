# ADR-0028 设计变更回流与双会话指针

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/references/task-loop-advanced.md`、`capability-groups/core/agents/hephaestus.md`、`capability-groups/core/agents/metis.md`、`src/hnflow_stack/brief.py`、`docs/designs/review-policy.md`、`tests/**`、M27

## 问题

开发或复核发现“设计前提不成立”时，当前 `task-loop` 只有一句“写 `## 阻塞` 交回设计顾问”；复核任何 `FAIL` 都退回 `doing`，没有设计错误分类；`brief` 不显示 `blocked` 与设计提交。Metis 与 Hephaestus 各开一个会话、用户是唯一路由，结果设计问题或者被当代码返工，或者靠聊天复制正文，状态与证据都容易丢。

## 决策

1. 设计问题用 task 正文的 `## 设计变更请求` 固定段承载，frontmatter 只改 `status: blocked`；段内写 `blocked_on: design`、失败假设、证据、影响、可选方案与代价、需要决定、冻结点。不新增任务状态。
2. 复核结论分 `PASS` / `FAIL(code)` / `FAIL(design)` / `CONCERN(design)`；`FAIL(design)` 退回 `blocked`，`FAIL(code)` 退回 `doing`。reviewer 只给证据，不写 task、不改设计。
3. 用户只把 task 编号或路径发给 Metis，不复制正文；Metis 读 task、设计、`brief` 与代码，更新设计/ADR/plan 后提交 docs，返回 design commit、plan revision 与受影响 task。
4. 设计已 `implemented` 且结论被推翻时新开 `<topic>-change` 设计，不重写旧文件；scope/验收不变则 Hephaestus 更新 task 依据继续，变了则停旧 task、开新 task，不静默扩 scope。
5. `brief` 增加 `blocked`（含 `reason: design` 与设计 topic）和活动设计的 `commit` 短 hash；仍只读，不把动态状态写进 system prompt。
6. 保留 ADR-0012 的人切换与 ADR-0023 的单写者；不新增自动切换、跨会话消息、看板或流程对象。

## 代价与被否

- task 正文多一段；跨会话多一次人的路由；`brief` 多一次 `git log` 查询。
- 设计变更会延后当前 task；依赖 task 暂停，独立 task 仍可继续。
- 被否：继续用聊天复制（状态会漂移）；新增 `design_review` 状态（改状态机与门禁）；Hephaestus 改设计（违背单写者）；reviewer 修设计（无授权、无完整上下文）；Agent 自动切换（推翻 ADR-0012）。
