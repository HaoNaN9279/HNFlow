---
id: T0038
title: M21 用户文档同步
status: review
kind: docs
scope:
  - README.md
  - ARCHITECTURE.md
  - plugins/dsh/README.md
  - docs/designs/agent-workflow.md
  - docs/plans/plan.md
updated: 2026-11-28
verify: "git diff --check; rg -n \"Daedalus|daedalus\" README.md ARCHITECTURE.md plugins/dsh/README.md"
done_means: 三份用户文档不再把 Daedalus 写成现役；Athena/Metis/Hephaestus 与 capability-authoring 的描述一致；agent-workflow 设计转 implemented；plan 标 M21 待验收并升 revision
user_surface: true
change_kind: docs
---
## 做什么
同步 M21 用户文档：
- `README.md:39` 的制作责任人改为 Athena 小修 / Metis 设计 + Hephaestus 实现，并提 `capability-authoring`。
- `ARCHITECTURE.md:67` 的 core 人设改为三人，制作内容加 `capability-authoring`。
- `plugins/dsh/README.md:104-109` 的人设表删 Daedalus，改三人与制作分工。
- `docs/designs/agent-workflow.md`：status 改 `implemented`，§5 写已落地内容与未做项，保留决策链接；§4.7 改已落地过去式，§4.8 成本账改成实际（global 五行卡 + description + persona 正文约 +3.1KB）。
- `docs/plans/plan.md`：M21 列入进行中并标待验收，M22 排在验收后；revision 递增。

## 做完是什么样
- 三份文档不再把 Daedalus 写成现役；保留历史说明时明确标“已删除/历史”。
- Athena 的 S 档、Metis 的设计边界、Hephaestus 的实现边界与新 skill 名称一致。
- `docs/designs/agent-workflow.md` 为 `implemented`，`plan.md` 不再把 M21 列为下一步或 design 为 decided。
- 不新增长段；改动集中在现有段落。

## 验收
- `git diff --check`。
- `rg -n "Daedalus|daedalus" README.md ARCHITECTURE.md plugins/dsh/README.md` 只剩历史说明。
- 人工读三处，确认没有把 `capability-authoring` 写成独立人设。

## 评审卡

- 结论：可 review。三份用户文档与三人设/skill 实际职责一致；plan M21 待验收、M22 排后，基线 6976B/660 字/10 技能可复现。
- 看这三处：`docs/plans/plan.md:62`（分量 2280+4696）、`docs/designs/agent-workflow.md:119`（§4.7 已落地）、`plugins/dsh/README.md:104`（人设表）。
- 复现：`git diff --check; rg -n "Daedalus|daedalus" README.md ARCHITECTURE.md plugins/dsh/README.md; hnflow-stack guard --all`。
- 没碰：代码、能力组内容、ADR 正文（仅既有 superseded 标记）。
- 建议：人验三份文档与 `agent-workflow` §6 的 M21 待人验表述。
- code_review: skip；user_surface: true；change_kind: docs。
