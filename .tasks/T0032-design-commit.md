---
id: T0032
title: 设计文档提交通道
status: review
kind: feature
user_surface: true
adr: [ADR-0021]
depends_on: [T0030]
scope:
  - src/hnflow_stack/guard.py
  - tests/test_guard.py
  - tests/test_commit.py
  - docs/designs/design-commit.md
  - docs/decisions/ADR-0021-design-commit.md
  - docs/decisions/log.md
  - docs/plans/plan.md
  - docs/specs/commit-guard.md
  - AGENTS.md
  - ARCHITECTURE.md
  - capability-groups/core/agents/metis.md
  - capability-groups/core/rules/project-protocol.md
  - capability-groups/core/references/project-truth.md
  - plugins/dsh/README.md
  - .tasks/T0032-design-commit.md
also:
  - .tasks/T0031-design-commit.md
verify: 'hnflow-stack --repo . --project . guard --all; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs'
done_means: '`docs:` 提交只接受设计真相层且不需要活动任务，代码夹带被拒；plan revision、topic、设计 schema 校验生效；Metis 用 `hnflow-stack commit`；三套验证绿。'
updated: 2026-11-28
---

## 做什么

给 Metis 一条设计文档专用提交通道：`docs: <topic>` 只允许设计真相层路径，不需要活动任务，仍先过 guard；代码提交继续走任务 scope。

## 做完是什么样

- `guard` 识别 `docs:` 提交：至少一份 `docs/designs/*.md`，topic 与 frontmatter 一致，暂存全在白名单。
- `pre-commit` 对纯设计形状放行给 `commit-msg`；`commit-msg` 用完整 message 校验；代码夹带一律拒绝。
- `plan.md` 改动仍要求 revision 递增；设计 schema 与活动草案链接仍校验。
- `tests/test_guard.py`、`tests/test_commit.py` 覆盖放行与拒绝；`docs/specs/commit-guard.md`、协议、AGENTS、Metis 提示词同步。
- 用新通道提交本设计草案与 ADR 作为首次实跑。

## 验收

- 结论：`docs: <topic>` 设计文档提交可无任务直接走 guard；白名单、topic、plan revision、代码夹带均有校验；Metis 改用 `hnflow-stack commit`。
- 看这三处：`src/hnflow_stack/guard.py:416`（`_validate_design_commit`）、`docs/specs/commit-guard.md:83`（`docs:` 通道）、`tests/test_guard.py:238`（放行用例）。
- 复现：`hnflow-stack --project . guard --all` → ok；`pytest-sandbox.py tests -q` → 171 passed, 3 skipped；`cd plugins/dsh && node test/run.mjs` → 264 pass, 0 fail, 1 skip。
- 没碰：`plugins/dsh/lib/`、`capability-groups/domain/`、resident 代码；另以 `small:` 提交 `bba19ac` 稳定了一个 flaky 测试。
- 建议：接受后提交 `T0032:` 并归档；设计文档已在 `135619e` 用新通道提交。
