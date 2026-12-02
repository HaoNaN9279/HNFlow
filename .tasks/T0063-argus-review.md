---
id: T0063
title: M37c Argus 人设与复核分流
status: review
kind: feature
adr: [ADR-0038]
depends_on: [T0062]
user_surface: true
updated: 2026-12-02
verify: ".\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh; node test/run.mjs"
done_means: "argus.md 就位且 preview 不再列出 subagent 人设；Python 与 dsh 测试全绿；提交后转 review"
scope:
  - capability-groups/core/agents/argus.md
  - capability-groups/core/agents/hephaestus.md
  - capability-groups/core/skills/task-loop/SKILL.md
  - capability-groups/core/references/task-loop-advanced.md
  - src/hnflow_stack/preview.py
  - tests/test_preview.py
  - tests/test_core_content.py
---

## 做什么

按 `docs/designs/agent-session-model.md` §4.6/§4.8 补 M37c：

- 新建 `capability-groups/core/agents/argus.md`：`mode: subagent`，只读复核、四值结论、证据 ≤3 条、写 `.tasks/T####.review.json`。
- `hephaestus.md` 第 4 条与 `task-loop/SKILL.md` §5 指向 Argus 与 review.json；`task-loop-advanced.md` 审核路由补 review.json schema 与分流表。
- `preview.py` 的 `_agent_items` 过滤 `mode == "subagent"`，Argus 不进人设候选；同步两侧测试。

## 做完是什么样

- 批量复核按 argus.md 提示词开 subagent，每 task 产出一条 review.json，Hephaestus 只按 verdict 改状态。
- `hnflow-stack preview` 的 agents 段不再列 subagent 人设，显式 `--agent Argus` 仍可预览。
- `tests/test_core_content.py` 断言的 core 清单含 argus.md，并校验 `mode: subagent` 与 review.json 口径。

## 步骤

1. argus.md 定稿；2. 改 hephaestus.md、task-loop SKILL、advanced；3. preview 过滤与测试；4. 全量验证、提交。

## 验收

- 结论：M37c 完成，待验收；`code_review: skip`、`user_surface: true`（preview 人设候选输出变化）、`change_kind: feature`。
- 看这三处：`capability-groups/core/agents/argus.md`（四值口径与 review.json schema）、`src/hnflow_stack/preview.py` 的 `_agent_items` 过滤、`tests/test_core_content.py::test_argus_is_a_review_subagent`。
- 复现：`.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → 259 passed / 4 skipped；`cd plugins/dsh; node test/run.mjs` → 338 pass / 1 skip；`hnflow-stack validate` → ok。
- 没碰：`plugins/dsh/capability/lib/inventory.js`（GUI roster 仍列全量，含 subagent）、`delivery` 的 `.hnflow/reviews`、T0061/T0062。
- 建议：接受；接受后与 T0062 一并归档。
