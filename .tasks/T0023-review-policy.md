---
id: T0023
title: 审核策略与批量验收提示词
status: review
adr: [ADR-0018]
verify: ".\.venv\Scripts\hnflow-stack.exe --repo . --project . validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs"
done_means: 项目策略写入 AGENTS；协议、两个 Agent 与两个技能按 ADR-0018 更新；任务字段、diff/skip、批量与提交时机的关键口径由 tests/test_review_policy.py 做 smoke 断言，重构 auto_done 六条件与旧绝对句清除有断言；三套验证全绿
updated: 2026-11-27
---

## 做什么

把 `docs/designs/review-policy.md`（decided）落进提示词，不改插件代码：

1. `AGENTS.md`：`## 开发协议` 写 `code_review: skip`、`auto_done_refactor: false`；任务段补策略字段、S 档可见面升 M、批量验收与提交时机。
2. `capability-groups/core/rules/project-protocol.md`：第 2/3/8/9 条改分档、状态、卡与提交；新增审核策略条（含下游依赖查法）。
3. `capability-groups/core/references/project-truth.md`：§2 任务字段、§3 `review` 可多条与下游依赖定义、§4 卡与完整 diff。
4. `capability-groups/core/agents/metis.md`：设计开始问一次项目策略；交付说明 `user_surface`/`change_kind`。
5. `capability-groups/core/agents/hephaestus.md`、`capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/skills/design-review/SKILL.md`：路由、复核、六条件与卡。
6. `docs/plans/plan.md`：revision 29、M15 进行中、T0022 转 `review`、T0023 进行中。
7. `plugins/dsh/README.md` 只同步审核策略段（不碰 T0022 dispatch 段）；`docs/decisions/log.md`、`capability-groups/core/rules/global.md` 做口径同步；`docs/designs/review-policy.md` 只做状态/依赖 bookkeeping。
8. `tests/test_review_policy.py`：断言策略字段、路由、六条件与旧绝对句已清除。

## 做完是什么样

- 项目无 `code_review` 只问一次，默认 `skip`；task 只显式覆盖。
- `diff` 人看完整 diff；`skip` 不看；`user_surface: true` 人验；`false` 且无下游依赖可继续，里程碑批量人验。
- 实现完成提交 `T####: 实现（待验收）`，验收只归档。
- 纯重构 `auto_done` 默认关闭；六条件写进 hephaestus/task-loop 提示词并由测试断言，卡记 `accepted_by: policy:refactor`。
- 不改 `plugins/dsh` 插件代码与 T0022 的 resident dispatch 段；README 只改审核策略段；`docs/designs/review-policy.md` 只做 bookkeeping。
- 验证：`hnflow-stack validate` → ok/groups:1/rules:2；`pytest-sandbox.py tests -q` → 129 passed/3 skipped；`cd plugins/dsh && node test/run.mjs` → 230 tests/229 pass/0 fail/1 skip；`tests/test_review_policy.py` 4 passed。

## 验收

**结论**：审核策略已落进 AGENTS/协议/两 Agent/两技能/README；六条件含 UI/迁移，下游依赖命令可执行，批量与提交时机一致。
**看这三处**：`capability-groups/core/agents/hephaestus.md:19`、`capability-groups/core/skills/task-loop/SKILL.md:51`、`tests/test_review_policy.py:1`
**复现**：`hnflow-stack validate` → ok/groups:1/rules:2；`pytest-sandbox.py tests -q` → 130 passed/3 skipped；`cd plugins/dsh && node test/run.mjs` → 230 tests/229 pass/0 fail/1 skip
**没碰**：`plugins/dsh` 插件运行时代码与 T0022 dispatch 段；只改文档、README 策略段和新增测试
**路由**：`code_review: skip`；`user_surface: true`（文档/提示词）；`change_kind: docs`
**建议**：接受后把 T0023 归档；T0022 仍待验收，二者不合并状态
