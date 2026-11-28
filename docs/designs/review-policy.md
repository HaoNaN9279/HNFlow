---
topic: review-policy
title: 审核策略与批量验收
status: implemented
updated: 2026-11-28
related: [ADR-0010, ADR-0018]
---

# 审核策略与批量验收

## 1. 目标与非目标

目标：让项目决定“人要不要看 code diff”，默认不看；把 code diff 审核与功能验收拆成两个独立门；非 UI 任务不再逐条等人，按里程碑批量验收；纯重构在可证明行为不变时可显式自动 done。

非目标：

- 不改变“`done` 由人定”的默认规则；只给纯重构开一个显式、窄口的例外。
- 不改变 HNFlow 门禁裁决、人工交付、resident 审批由人答的边界。
- 不引入多用户、权限、审批服务，也不新增任务状态。
- 不因为“非 UI”就自动接受功能；功能验收仍由人做，只是可以批量。
- 不把 `ui` 当作项目策略值；UI 是任务属性，不是审核策略。

## 2. 约束与已定决策

- 默认规则仍是“只有人能定 `done`”（`references/project-truth.md` §3）。
- 同一时刻只有一个 `doing`；`review` 可以有多条，用于批量验收。
- 任务分档仍按 ADR-0011：S 档不建契约；M 档 ≤30 行；L 档 ≤50 行并带 `adr`/`depends_on`。
- ADR-0010 的“验收后提交一次”被本设计部分取代：实现完成即提交待验收，验收只归档；见 §4.4。
- ADR-0016 的设计草案规则不变；本设计是 `decided` 草案，实现依据是后续任务契约。
- `AGENTS.md` 是人写文件；Agent 只能起草，项目策略写入前要让用户确认。
- 当前 `.tasks/T0022-resident-dispatch.md` 处于 `review`（实现完成待验收）；审核策略的实现只改提示词，不与常驻 Agent 的代码改动混在一起。

## 3. 方案与取舍

- **方案 A：维持现状**——所有任务逐条人看 diff、逐条验收。安全但把非 UI 与纯重构也拖进同一条队列；被否。
- **方案 B：项目默认 skip，任务可显式覆盖**——项目只决定“默认看不看 diff”，具体任务仍可由用户点名审；采用。
- **方案 C：非 UI 自动 done**——把“功能验收人验”也绕开；与 `done` 规则冲突，且非 UI 不等于无功能风险；被否。
- **方案 D：纯重构显式 auto-done**——只在能证明行为不变、无可见面、测试覆盖、独立复核通过时开启；采用，但默认关闭。
- **命名取舍**：不再用 `review_policy: code | ui`。`ui` 描述任务是否碰用户可见面，不能表达“看不看 diff”；项目策略改为 `code_review: diff | skip`，任务用同一个键覆盖。

## 4. 当前设计

### 4.1 项目策略

在项目 `AGENTS.md` 的 `## 开发协议` 节写：

```yaml
code_review: skip        # skip | diff；默认 skip
auto_done_refactor: false # 可选；默认 false
```

- `skip`：默认不看 code diff；功能验收照常。
- `diff`：每个适用任务都要人看完整 diff；功能验收照常。
- 新项目没有 `AGENTS.md`，或文件里没有 `code_review`：问一次，默认推荐 `skip`。
- 没有 `AGENTS.md` 时，经用户同意后建最小文件，只写 `## 开发协议` 与这一行，不扩写其他约定。
- 问过一次就写进项目；之后 task 不再重复问。只有用户明确要改项目默认时才改。
- HNFlow 仓库自身采用 `skip`，作为默认示例；实现本设计时写入根 `AGENTS.md`。

### 4.2 任务字段

建立 M/L 契约时解析并写入；与项目默认相同就省略，只在用户明确要求当前 task 不同才写覆盖：

```yaml
code_review: diff | skip   # 仅当与项目默认不同
user_surface: true | false # UI/CLI/公开 API/文档/配置迁移 = true；不确定按 true
change_kind: feature | fix | refactor | docs
auto_done: refactor        # 仅纯重构且满足 §4.5 时出现
```

- `user_surface: true` 包括 UI、CLI、公开 API、用户文档、配置/迁移；只改内部实现且不改变外部可观察行为才是 `false`。
- 不确定就按 `true`；实现后提交前用 `git diff --name-only` 复核，碰到可见面自动升级。
- S 档不建契约；若改动用户可见面，升 M，不留在 S。纯内部小改动可继续 S。
- 任务契约里的 `code_review` 只影响当前 task；任务结束后项目默认不变。

### 4.3 路由

| code_review | user_surface | 后续依赖 | 流程 |
| --- | --- | --- | --- |
| `diff` | 任意 | 任意 | 人看本次 task 完整 diff，再做功能验收 |
| `skip` | `true` | 任意 | 不看 diff；人手动验 UI/CLI/API/文档后再 `done`，不批量 |
| `skip` | `false` | 无下游依赖 | 转 `review` 后继续开发，里程碑批量人验 |
| `skip` | `false` | 有下游依赖 | 先做人验，避免返工扩散到依赖任务 |

- “完整 diff”指 `git diff` 中本次 task 范围，不是评审卡里的三处锚点；卡仍只写三处入口。
- 用户说“审这个 task”时，即使项目默认 `skip`，也按 `diff` 走。
- 用户说“这个不用审”时，只覆盖当前 task；不能把 `user_surface: true` 的任务改成自动 done。

### 4.4 批量复核、验收与提交

- 非 UI、无下游依赖的任务完成后：写卡、`status: review`、继续下一个 task；默认不立刻开 subagent。
- 代码复核按批：用户要求或里程碑收尾时，开一个**新上下文** subagent 审整批；不设条数上限，按 40k token / 600 行拆批；L 单审；共享设计 §5/§6 与 verify 摘要，reviewer 自读 diff；逐 task 给 `PASS`/`FAIL(code)`/`FAIL(design)`/`CONCERN(design)`，`FAIL(code)` 退 `doing`，`FAIL(design)` 由 Hephaestus 写 `## 设计变更请求` 并退 `blocked`，`CONCERN(design)` 留 `review`。详见 `docs/designs/review-batching.md` 与 `design-change-loop.md`。
- 里程碑时人对这批任务做一次批量功能验收；批量复核不替代人验，`user_surface: true` 仍须人确认。
- `auto_done`：批次内其他 task 失败不影响本 task 判定，但本 task 必须自身逐条 `PASS`；§4.5 六条件缺一条仍回批量人验。
- 里程碑来自 `plan.md` 的里程碑；不新建“验收批次”对象。批量验收时人看卡、测试证据；`code_review: diff` 的 task 还要逐个看 diff。
- 批量验收通过：逐条改 `done`、写验收行；不因为批量而合并任务状态。
- 提交时机：task 实现完成即提交一次，信息 `T####: 实现（待验收）`；验收只归档，不再补提交。这条取代 ADR-0010 对批量验收任务的“验收后提交一次”。
- 验收退回：task 回 `doing`，修完提交 `T####: 修复验收问题`；不 amend 旧提交。
- 人当次说“不要提交”时跳过；不 push、不 rebase、不 amend 他人提交。

### 4.5 纯重构 auto-done

默认关闭。只有同时满足以下条件，才允许 task 写 `auto_done: refactor`：

1. `change_kind: refactor`，不改行为、公开 API、CLI/UI、配置、依赖或迁移。
2. `user_surface: false`，且项目/任务 `code_review: skip`（项目要 `diff` 时不允许自动 done）。
3. 现有测试覆盖被改代码并全绿；没有削弱、删除断言或跳过测试。
4. 独立 subagent 复核确认行为不变；没有“这块没测试、先这样”的盲区。
5. 项目 `auto_done_refactor: true` 或用户对当前 task 明确授权。
6. 卡里记录 `accepted_by: policy:refactor` 与证据；history 也记这一来源。

任一条不满足就退回批量人验。自动 done 是 `done` 由人定的唯一例外，且必须显式开启；不能因为“标签是重构”自动推导。

### 4.6 用户覆盖

- 用户对当前 task 说“审 diff” → task `code_review: diff`。
- 用户对当前 task 说“不用审” → task `code_review: skip`。
- 用户要改项目默认 → 改 `AGENTS.md` 的 `code_review`，并说明从哪个 task 起生效。
- 覆盖只作用于被点名的 task；不写回项目默认，不影响其他 task。
- UI/CLI/API/文档/配置迁移仍要人验；覆盖不能把 `user_surface: true` 变成自动 done。

### 4.7 Agent 分工

- **Metis**：设计阶段若发现项目没有策略，问一次并起草 `AGENTS.md` 的 `## 开发协议`；不写代码。
- **Hephaestus**：建第一份 M/L 契约时兜底问一次；解析 `code_review`/`user_surface`/`change_kind`；按 §4.3 路由；批量验收时维护 `review` 队列；执行 §4.4 提交。
- **task-loop**：收尾与复核增加“策略门”检查；`diff` 模式要求人看完整 diff，`skip` 模式不得把“没看 diff”写成“已审核”。
- **design-review**：设计交付时问项目策略；设计文档只写方案，不代替实现验收。
- **Athena**：项目开始时可提醒“还没有 `code_review` 策略”，但不替用户决定；真正写入由 Metis 起草、用户确认。

### 4.8 不动的边界

HNFlow 门禁裁决、人工交付、resident 审批仍由人答；`done` 除了 §4.5 的显式例外仍由人定；不新增状态，不把 `review` 变成自动通过。

## 5. 未决问题

无。实现时若发现 S 档与 `diff` 策略冲突，按“用户可见面升 M”处理；批量验收的里程碑粒度沿用 `plan.md`，不新增对象。

## 6. 下一步与恢复入口

1. T0023 `review-policy` 已验收，本草案转 `implemented`；提示词落盘完成，后续只按需修订。
2. 同步提示词：`capability-groups/core/references/project-truth.md` §2–§4、`capability-groups/core/rules/project-protocol.md` 第 2/3/8/9/12 条、`capability-groups/core/agents/hephaestus.md`、`capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/skills/design-review/SKILL.md`、根 `AGENTS.md`、`plugins/dsh/README.md` 的审核策略段。
3. 不改插件代码；不改 resident 的审批边界。
4. 验证：`hnflow-stack validate`、`pytest-sandbox.py tests -q`、`cd plugins/dsh && node test/run.mjs`；新增 `tests/test_review_policy.py` 断言策略字段、路由、六条件与旧绝对句清除。
5. 新会话恢复：`AGENTS.md` → `plan.md` 前 40 行 → 本草案 §5/§6 → `grep -l '^status: doing' .tasks/*.md`。
