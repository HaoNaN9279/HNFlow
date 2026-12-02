---
id: T0064
title: M37d 设计讨论交接与回馈
status: review
kind: feature
adr: [ADR-0038]
depends_on: [T0063]
user_surface: true
updated: 2026-12-02
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "Zeus 规则写清设计讨论交接与设计回馈的分工、入口与账本动作；prompt 测试断言两节存在；提交后转 review"
scope:
  - plugins/dsh/resident/rules/resident.md
  - plugins/dsh/test/resident-prompt.test.js
---

## 做什么

按 `docs/designs/agent-session-model.md` §4.5/§4.7 补 M37d，改的是 Zeus 的常驻规则与它的测试：

- `plugins/dsh/resident/rules/resident.md` 加「设计讨论」：方向未明时 Zeus 主持，简单问题直接答；方向明确后用 `resident_session` 创建或打开 Metis 会话，只给设计线与约束摘要，之后不逐轮转述。
- 同文件加「设计回馈」：worker 报 `blocked_on: design` 或复核 `FAIL(design)` 时账本标 blocked、开 Metis 会话只传 task 编号与契约链接；Metis 更新设计后把入口交回原 worker；范围变化停旧 task 开新 task。
- `plugins/dsh/test/resident-prompt.test.js` 断言两节存在且包含 `resident_session`、`不逐轮转述`。

## 做完是什么样

- 新会话的 Zeus 提示词读得到两节规则，顺序仍是 SOUL → resident rules → memory。
- `node test/run.mjs` 全绿，新增断言覆盖交接与回馈关键词。

## 步骤

1. 改 `resident.md` 两节；2. 补测试断言；3. 跑 `cd plugins/dsh; node test/run.mjs`；4. 提交转 review。

## 验收

- 结论：M37d 完成，待验收；`code_review: skip`、`user_surface: true`（Zeus 行为与提示词变化）、`change_kind: feature`。
- 看这三处：`plugins/dsh/resident/rules/resident.md` 的「设计讨论」「设计回馈」两节、`plugins/dsh/test/resident-prompt.test.js::the resident rules hand design discussion and feedback to Metis`、`plugins/dsh/lib/resident/prompt.js` 的拼装顺序未改。
- 复现：`cd plugins/dsh; node test/run.mjs` → 339 pass / 1 skip。
- 没碰：`SOUL.md` 语气与关系段、`metis.md` 既有设计变更处理、`hephaestus.md` 的 `## 设计变更请求` 流程、`resident_session` 工具实现。
- 建议：接受；接受后与 T0062/T0063 一并归档。

（进 review 前写评审卡）
