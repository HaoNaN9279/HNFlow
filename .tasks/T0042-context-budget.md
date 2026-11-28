---
id: T0042
title: 上下文预算与启动瘦身
status: review
kind: feature
adr: [ADR-0025, ADR-0027]
also:
  - tests/test_review_policy.py
user_surface: true
updated: 2026-11-28
verify: "hnflow-stack brief; hnflow-stack brief --json; .\.venv\Scripts\python.exe pytest-sandbox.py tests/test_brief.py tests/test_core_content.py -q; hnflow-stack validate"
done_means: "brief 可跑且只读；AGENTS 去重；task-loop 主文件 ≤45 行；读序改为 brief；基线重测"
scope:
  - AGENTS.md
  - ARCHITECTURE.md
  - capability-groups/core/rules/project-protocol.md
  - capability-groups/core/references/project-truth.md
  - capability-groups/core/agents/hephaestus.md
  - capability-groups/core/skills/task-loop/SKILL.md
  - capability-groups/core/references/task-loop-advanced.md
  - src/hnflow_stack/brief.py
  - src/hnflow_stack/cli.py
  - tests/test_brief.py
  - tests/test_core_content.py
  - README.md
  - docs/designs/context-budget.md
  - docs/plans/plan.md
---

## 做什么

按 `docs/designs/context-budget.md` §4 实现 M26a：

- 新增 `hnflow-stack brief [--json]`：从 `plan.md`「现在」、`.tasks/`、`docs/designs/`、
  `history.md`、git 生成只读简报，固定顺序、≤20 行；仓库外调用失败。
- `AGENTS.md` 删「先读什么」「变更边界与提交门」「任务」三节，只留项目事实与一行指针；
  `project-protocol.md` 第 1 条改为先跑 `brief`。
- `task-loop` 主文件压到 ≤45 行；L 档、模板、审核路由、`auto_done` 细节移到
  `capability-groups/core/references/task-loop-advanced.md`。
- 重测常驻规则与技能基线，更新 `plan.md` §3。

## 做完是什么样

- `hnflow-stack brief` 与 `--json` 输出稳定，只读、不写文件；无任务/无设计也能跑。
- 新会话按 `brief` → 当前契约/设计 → 将改文件的顺序读，不再默认读 `ARCHITECTURE.md` 与 plan 历史。
- `task-loop` 主文件 45 行；低频细节在 advanced references，§1/§4/§5/§7 有指针。
- `AGENTS.md` 不再重复任务分档、提交门、YAML 模板；指向 `project-protocol.md` 与 `task-loop`。
- 基线重测为 7239B（global 2280 + project-protocol 4959），技能索引 660 字不变。

## 验收

`hnflow-stack brief`、`hnflow-stack brief --json`；`pytest-sandbox.py tests/test_brief.py tests/test_core_content.py -q`；
`hnflow-stack validate`；`wc -l task-loop/SKILL.md` ≤45；grep 确认 AGENTS 不再含三节标题。

（进 review 前写评审卡）

## 评审卡

- 结论：可 review；brief 只读、AGENTS 去重、task-loop 45 行、低频细节在 advanced references。
- 看这三处：`src/hnflow_stack/brief.py` 的 `build`/`render`；`capability-groups/core/skills/task-loop/SKILL.md`（45 行，§4/§5/§7 指针）；`AGENTS.md` 开发协议节只留策略字段与 brief 指针。
- 复现：`hnflow-stack brief`（11 行）；`hnflow-stack brief --json`；`.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → 178 passed / 3 skipped；`hnflow-stack validate` / `guard --all` ok。
- 没碰：M25 的 `athena.md`；review-policy 的批量逻辑（M26b）；插件代码。
- 偏差：`project-protocol.md` 因加入 brief 段从 4696B 增至 4959B，常驻规则基线升到 7239B；固定前缀仍因 AGENTS 去重与 task-loop 瘦身下降。
- 建议：验收后 M26b 按 `docs/designs/review-batching.md` 建契约；由 Metis 把 `docs/designs/athena-intent.md` 标 implemented。
