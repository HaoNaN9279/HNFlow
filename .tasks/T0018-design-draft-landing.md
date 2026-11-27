---
id: T0018
title: 设计草案落点与工作流去会话化
status: done
adr: [ADR-0016]
depends_on: [T0017]
verify: '.\.venv\Scripts\hnflow-stack.exe --repo . --project . validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs'
done_means: docs/designs 规则与 M6 草案落盘；四个 Agent、协议、design-review、task-loop、AGENTS 同步；plan 只链接不展开；tests/test_design_drafts.py 通过；三套测试全绿
updated: 2026-11-27
---

## 做什么

新增 `docs/designs/` 设计草案落点与五态生命周期；plan 只链接活动草案；迁移 M6 §5；把“工作不绑定会话”写进协议、Metis、design-review、AGENTS、Hephaestus/task-loop；加草案形状测试。

## 做完是什么样

- `docs/designs/m6-resident-agent.md` 存在且 `status: draft`；plan 无 §5 设计细节，只有入口行。
- `project-truth.md` §1/§8、`AGENTS.md` 文档规则与读序、`project-protocol.md` 第 11 条、Metis/design-review/Hephaestus/task-loop 同步。
- `tests/test_design_drafts.py` 覆盖 frontmatter、状态枚举、活动草案被 plan 链接。
- validate、pytest、node 三套验证通过。

## 验收

**结论**：设计细节有独立落点（`docs/designs/` 五态），plan 只链接不展开，M6 §5 已迁出；AGENTS、协议、Metis、design-review、Hephaestus、task-loop 同步“工作不绑定会话”。
**看这三处**：`docs/designs/m6-resident-agent.md:4`（draft）、`docs/plans/plan.md:11`（进行中的设计入口）、`capability-groups/core/skills/design-review/SKILL.md:56`（§4.3 草案规则）。
**复现**：`hnflow-stack --repo . --project . validate` → ok/groups:1/rules:2；`pytest-sandbox.py tests -q` → 125 passed/3 skipped；`cd plugins/dsh && node test/run.mjs` → 210 pass/0 fail/1 skip。
**没碰**：`plugins/dsh/lib/`、`capability-groups/domain/`、`docs/specs/`；ADR-0015 文件本身未改，仅并入草案与索引。
**建议**：接受后提交 `T0018:` 并归档；提交会包含工作区既有的 ADR-0015/M6 内容（T0018 迁移所需）。
**验收**：2026-11-27 人验收：接受。
