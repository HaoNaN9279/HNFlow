---
topic: review-batching
title: 批量独立复核
status: decided
updated: 2026-11-28
related: [ADR-0018, ADR-0023, ADR-0025, ADR-0026, ADR-0027]
---

# 批量独立复核

## 1. 目标与非目标

目标：

- 把“每个 task 完成后开一个新 subagent 复核”改为“多个 task 按批复核”：一个批次只开一个 subagent 会话，一次审多条。
- 降低新会话固定开销（系统提示、工具 schema、技能与仓库上下文），同时保留逐任务的独立结论。
- 不新增任务状态，继续用现有 `review` 队列与里程碑批量人验。

非目标：

- 不取消独立复核，不把复核降成自检，不把 `code_review: skip` 写成“已审核”。
- 不改变“`done` 由人定”、人工功能验收、`diff` 模式人看完整 diff。
- 不引入长期存活的 reviewer 会话；批次之间仍用新上下文，避免跨批污染。
- 不覆盖 S 档；S 档不建契约，也不进入本流程。
- 不新增 `review_batch` 任务状态、数据库或调度器；批次只是复核动作的分组。

## 2. 约束与已定决策

- `capability-groups/core/skills/task-loop/SKILL.md:27` §5 当前要求每个 task 用 `subagent` 开**新上下文**；`capability-groups/core/agents/hephaestus.md:17` 重复同一条。
- `docs/designs/review-policy.md` §4.4 已定：非 UI、无下游依赖的 task 完成后转 `review`，继续下一个，里程碑批量人验；`review` 可以有多条。
- ADR-0018 已定项目默认 `code_review: skip`、任务继承/覆盖、功能验收人验；本设计只改“子代理复核的频率”，不改审核路由。
- ADR-0011 已定任务状态只有 `todo`/`doing`/`review`/`blocked`/`done`；本设计不增加状态。
- 项目 `code_review: skip`；本设计 `user_surface: true`、`change_kind: feature`，由人验收。
- 用户 m01512 指出：每个 task 新开 subagent 复核消耗大量 token，要求设计“累计多个 task、用一个 subagent 会话一次审核”的省 token 方案。
- 用户已确认推荐默认：M 任务按批、L 任务单审；Athena 规则放人设内。本设计按此定稿。
- 用户 m01624 要求：M 任务批次不设 3 条上限；当时只保留 3 条作开批触发线，批次大小改由 diff/token 预算控制（ADR-0026，触发线后由 ADR-0027 改掉）。
- 用户 m01689 要求把“M26 全部省 token 措施”纳入：触发线改为用户要求或里程碑，不再按 3 条自动开批；批次共享设计上下文、verify 摘要、reviewer 自读 diff、输出上限（ADR-0027）。

## 3. 方案与取舍

- **A. 维持逐 task 新开 subagent**：反馈最快，但每个 task 都重付固定前缀与工具初始化；任务越多，固定成本越高。否决。
- **B. 一个长期存活的 reviewer 会话审所有 task**：缓存最好，但上下文持续增长，前一个 task 的结论会污染后一个，且难以证明独立性。否决。
- **C. 按批新开一个 subagent，一次审多条**：每批只付一次固定开销，批内逐 task 给结论；批次之间重新开上下文，避免跨批污染。采用。
- **D. 低风险 task 跳过复核**：省得更多，但 `code_review: skip` 下子代理复核是唯一独立代码门；否决。
- **E. 全部交人看 diff**：与 ADR-0018 的默认 `skip` 冲突，且人看 diff 的成本更高；否决。

代价：反馈从“完成即审”变成“批次结束才审”，返工可能晚一个批次；批内上下文变长，可能降低对单 task 的注意力。用输入预算、逐 task 结论和按依赖排序控制。

## 4. 当前设计

### 4.1 队列与触发

- task 的 `verify` 通过后：写卡、提交 `T####: 实现（待验收）`、`status: review`；默认**不立刻**开 subagent。
- 满足任一条件时开一个复核批次：
  1. 用户明确要求现在复核；
  2. 当前里程碑收尾。
- 不再按“3 个 M 任务”自动开批；`brief` 可以显示 `review` 队列长度，但 3 条只是提示，不是触发条件。
- L 任务不进批次，仍单条复核；因为改架构/公共契约，频率低、风险高。
- `user_surface: true` 可以进批次，但人工功能验收照旧；不能拖过里程碑。
- 只有 2 个任务且里程碑收尾时，也合成一批；单条时按原流程。

### 4.2 批次构造

- 每次批次用**新的 subagent 上下文**，只给本批任务；不复用上一批的会话。
- 不设条数上限；以输入包合计不超过 40k token、diff 合计不超过 600 行为预算，超过预算拆批。2 条以上才成批，单条按原流程复核。
- 同一设计被多个 task 引用时，§5/§6 只在批次开头给一次；每 task 只给本任务契约、diff、verify 摘要。不同设计按设计分组，各组各给一次。
- 按依赖顺序排列；改同一文件的 task 相邻，要求 reviewer 额外检查交叉影响；有明显冲突时拆开单审。
- 每个 task 的输入包：
  - 契约：`done_means`、`scope`/`also`、`kind`、`user_surface`、`change_kind`；
  - 本次提交范围与改动文件列表；reviewer 用 `git diff <range> -- <files>` 自己读 diff，不把完整 diff 复制进 prompt；超过 300 行时只给分文件 `--stat` 与可疑文件；
  - `verify` 摘要：命令、退出码、失败行、测试统计，总计 ≤20 行；完整日志给路径；
  - 相关设计 §5/§6（本批共享一次）。
- reviewer 可以按需读文件，但不改代码、不改契约。
- reviewer 必须逐 task 输出 `PASS` / `FAIL` / `CONCERN`，附证据与未覆盖项；禁止只给一个“整批通过”。
- 每个 task 的证据 ≤3 条、合计 ≤120 字；不复述 diff，不贴完整日志；跨 task 问题单独 ≤3 条。
- 任一 task `FAIL`：只把该 task 退回 `doing`；其余保持 `review`，不因同批失败一起退回。
- 复核意见要么修掉，要么在该 task 契约写清为什么不修。

### 4.3 记录

- 不新增 frontmatter 字段；在契约 `## 记录` 或卡里写一行 `复核批次: <YYYY-MM-DD-N>`，便于追溯同批任务。
- 每个 task 的卡写本任务的结论与证据，不写“整批通过”。
- 批次本身不建文档、不建任务、不建数据库记录。

### 4.4 与现有策略的交互

- `code_review: diff`：人仍看每个 task 的完整 diff；批量复核不替代人审。
- `code_review: skip`：批量复核是独立代码门；仍不得写成“已审核”。
- `auto_done: refactor`：必须有该 task 的逐条 `PASS`；批次里任一同批 task 失败，不影响其他 task 的 auto-done 判定，但本 task 必须单独通过。
- `user_surface: true`：人工功能验收不变；批次复核可以先做，但不能代替人验。
- 下游依赖：有下游依赖的 task 仍先人验，不因批次复核而提前放行。

### 4.5 成本

- 设每个新 subagent 的固定开销为 `S`（系统提示、工具、技能、仓库上下文），单 task 复核负载为 `C_i`。
- 逐 task：`B × S + ΣC_i`；一批：`S + ΣC_i`。批次主要省 `(B−1) × S`，不保证线性；`C_i` 很大时收益下降。
- 输入预算防止上下文膨胀；超过预算拆批，不把“省 token”变成“审不完”。

### 4.6 落点

- `capability-groups/core/skills/task-loop/SKILL.md` §5：改为“默认进 `review` 队列，按批复核”，写用户/里程碑触发、输入预算、共享设计上下文、verify 摘要、reviewer 自读 diff、逐 task 结论、失败只退回本 task。
- `capability-groups/core/agents/hephaestus.md:17`：同步为按批复核，不再要求每个 task 新开 subagent。
- `docs/designs/review-policy.md` §4.4：补“批量独立复核”一段，说明与人验、`diff`、`auto_done` 的边界。
- `tests/test_review_policy.py`：增加 `批量复核`、`逐 task`、`L 任务`、`里程碑` 等机械检查；保留 `独立复核` 字样。
- 不改 `project-truth.md`、`global.md`、`AGENTS.md`；不改任务状态机。

## 5. 未决问题

无。批次不设条数上限，按 600 行/40k token 预算拆批；触发线为用户要求或里程碑；L 单审、失败只退回本 task 是推荐默认；实现时若发现预算不适配，按实测调整并回写本文件 §4.2。

## 6. 下一步与恢复入口

实现 M26b（一个 M 任务）：

- `kind: feature`，`user_surface: true`，`change_kind: feature`。
- `scope: capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/agents/hephaestus.md`、`docs/designs/review-policy.md`、`tests/test_review_policy.py`。
- 完成定义：task-loop 与 Hephaestus 都写“默认按批复核、用户/里程碑触发、批次不设条数上限、共享设计上下文、verify 摘要、reviewer 自读 diff、逐 task 结论、L 单审、失败只退回本 task”；review-policy §4.4 同步；测试覆盖关键词。
- 验证：`hnflow-stack validate`；`grep -n "批量复核" capability-groups/core/skills/task-loop/SKILL.md capability-groups/core/agents/hephaestus.md`；`grep -n "逐 task" capability-groups/core/skills/task-loop/SKILL.md`；`python -m pytest tests/test_review_policy.py -q`（Windows 用 `pytest-sandbox.py`）。

恢复入口：读本文件 §4、`docs/designs/review-policy.md` §4.4、`plan.md` M26；实现完成后把本文件标 `implemented`。
