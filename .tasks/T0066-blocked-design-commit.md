---
id: T0066
title: 提交门支持 blocked 设计请求的契约提交
status: review
kind: feature
adr: [ADR-0039]
user_surface: true
change_kind: feature
updated: 2026-12-02
verify: ".venv/Scripts/python.exe pytest-sandbox.py tests/test_guard.py -q"
done_means: "blocked + blocked_on: design 仅允许提交本契约；代码/其他路径仍拒绝；测试覆盖窄通道与反例；ADR 与协议同步"
scope:
  - src/hnflow_stack/guard.py
  - tests/test_guard.py
  - docs/decisions/ADR-0039-blocked-design-commit.md
  - docs/decisions/log.md
  - docs/specs/commit-guard.md
  - capability-groups/core/rules/project-protocol.md
  - capability-groups/core/skills/task-loop/SKILL.md
  - capability-groups/core/references/task-loop-advanced.md
---

## 做什么

按 ADR-0039 给 `hnflow-stack guard` 加一条窄通道：`status: blocked` 且 frontmatter `blocked_on: design`、正文含 `## 设计变更请求` 的 task，只允许提交它自己的 `.tasks/T####*.md`，提交信息为 `T####: 设计变更请求`；其他路径与普通 blocked 提交继续拒绝。

- `src/hnflow_stack/guard.py`：`blocked_on` 可选字段校验；窄通道放行与三条错误语义；pre-commit 无 message 时按形状放行。
- `tests/test_guard.py`：窄通道通过、blocked 非设计请求、带其他路径、缺正文段、提交信息不符、`blocked_on` 非法值。
- 文档同步：`docs/specs/commit-guard.md`、`docs/decisions/log.md`、`project-protocol.md` 第 3/9 条、`task-loop` SKILL、`task-loop-advanced.md` 模板说明（ADR-0039 已存在，不改）。

## 做完是什么样

- 上面 verify 全绿，新增用例覆盖窄通道与四个反例。
- `.tasks/T0066` 契约的“验收”段有卡。
- 手工验证：blocked 契约 + `hnflow-stack commit -m "T0066: 设计变更请求"` 可提交；同分支带代码时报 `blocked design request may only commit its contract`。

## 步骤

1. 改 `guard.py`（`blocked_on` 字段、`_blocked_request_shape`、三条错误语义、消息校验）；2. 补 `tests/test_guard.py` 6 个用例；3. 改 spec/协议/技能/模板；4. 跑 verify 与全量 pytest；5. 写卡、转 review、提交。

## 验收

- 结论：窄通道已实现，6 个新用例覆盖通过路径与 5 个反例；可接受（`user_surface: true`，提交门语义人验）。
- 看三处：`src/hnflow_stack/guard.py` 的 `_blocked_request_shape` 与 `check_staged` 的 blocked 分支；`tests/test_guard.py` 末尾 6 个用例；`docs/specs/commit-guard.md` 第 7 条。
- 复现：`.venv/Scripts/python.exe pytest-sandbox.py tests/test_guard.py -q`（25 passed）；全量 `265 passed, 4 skipped`；`hnflow-stack validate` ok。
- 没碰：`docs/decisions/ADR-0039-blocked-design-commit.md` 与 `log.md` 由设计侧在 `5399209` 提交，未改；未改 `docs/designs/`。
- 建议：接受。`code_review: skip`、`user_surface: true`、`change_kind: feature`。
