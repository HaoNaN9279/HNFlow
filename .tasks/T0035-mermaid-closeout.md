---
id: T0035
title: mermaid 收尾文档与基线
status: review
kind: docs
scope:
  - docs/specs/chat-mermaid.md
  - ARCHITECTURE.md
  - docs/plans/plan.md
  - docs/designs/mermaid-diagrams.md
updated: 2026-11-28
verify: "hnflow-stack guard --all"
done_means: 新增 chat-mermaid spec；ARCHITECTURE 补客户端 fence 入口；plan 基线更新为 6456B/556 字/9 技能；设计草案转 implemented 并只留结论与链接
user_surface: false
change_kind: docs
---
## 做什么
按设计 §4.6–4.7 收尾：写 spec、补架构入口、更新基线、把 mermaid 草案转 `implemented`。
## 做完是什么样
- `docs/specs/chat-mermaid.md` 写清 slot key、chunk 名/注册 id、初始化参数、图/源码状态、缩放平移复位、清洗与失败行为。
- `ARCHITECTURE.md` 客户端扩展段补一行 mermaid fence 与懒加载 chunk。
- `plan.md` 基线改实测 6456B / 556 字 / 9 技能；M18 移入已完成，下一步移除 M18。
- `docs/designs/mermaid-diagrams.md` 状态 `implemented`，只留结论、决策与链接。
## 验收
- `hnflow-stack guard --all`；spec 中的 key/chunk/参数可用 `grep` 在代码中证伪。
- 设计状态、plan 里程碑与基线一致；没有引用 `.hnflow/tmp`。
## 评审卡
- 结论：可 review；文档与代码逐项对齐。
- 看：spec 参数与清洗规则、ARCHITECTURE 客户端段、plan 基线数字。
- 复现：`hnflow-stack guard --all`；`node test/run.mjs` 仍 270/269。
- 没碰：代码、任务契约、DSH。
- 建议：接受后 M18 归档。
- `code_review: skip`；`user_surface: false`；`change_kind: docs`。
