# ADR-0016 设计草案独立落盘，plan 只留入口

- 状态：已采纳 ｜ 日期：2026-11-27 ｜ 决策者：HaoNaN ｜ 影响：`docs/designs/`、`plan.md`、core 提示词、`AGENTS.md`

## 背景

未定稿设计此前塞进 `plan.md`，plan 膨胀；设计只留在会话里，新会话无法继续。

## 决策

- 新增 `docs/designs/<topic>.md` 作为未定稿设计的唯一落点；`status` 取 `draft`/`proposed`/`decided`/`implemented`/`superseded`；plan 只链接不展开，不设行数上限。
- 草案不是现状契约：`decided` 后任务契约是实现依据，`implemented` 后 spec/`ARCHITECTURE.md` 接管；未决问题与下一步必须写回草案。

## 代价与被否

- 代价：多一类文档与状态维护，用 frontmatter、测试与 promotion 步骤兜底；被否：只留对话、塞进 spec、plan 内限长草案。
