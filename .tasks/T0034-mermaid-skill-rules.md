---
id: T0034
title: mermaid 技能与常驻规则
status: review
kind: feature
scope:
  - capability-groups/core/skills/mermaid-diagrams/SKILL.md
  - capability-groups/core/rules/global.md
updated: 2026-11-28
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 新增 mermaid-diagrams 技能与 global 触发规则；技能被 resolver 收录；测试与 guard 通过
user_surface: true
change_kind: feature
---
## 做什么
按设计 §4.4–4.5 新增技能并在 global“表达”节加一行规则。
## 做完是什么样
- SKILL.md frontmatter 仅 name/description；正文 2–3KB，含值不值、图型、≤12 节点、禁用、自查与两例。
- global 规则覆盖流程/时序/状态/架构/对比/≥3 步，短答/纯列表不画，引用 `capability-core-mermaid-diagrams`。
- 插件测试不回归；resolver 收录；`hnflow-stack guard --all` 通过。
## 验收
- `cd plugins/dsh; node test/run.mjs`；`hnflow-stack guard --all`。
- `Select-String` 命中技能名与规则引用；新会话用 `skill mermaid-diagrams` 能加载。
## 评审卡
- 结论：可 review；复核确认示例可解析、字数合规。
- 看：SKILL.md 图型/限制、global.md:24、scope。
- 复现：270/269 pass；resolver names 含技能。
- 没碰：渲染层/DSH；未跑新会话加载。
- 建议：新会话确认索引与节点数。
- `code_review: skip`；`user_surface: true`；`change_kind: feature`。
