---
id: T0049
title: M32 Zeus 人格与声音
status: review
updated: 2026-11-29
kind: feature
scope:
  - plugins/dsh/resident/SOUL.md
  - plugins/dsh/resident/rules/resident.md
  - plugins/dsh/test/resident-prompt.test.js
verify: "cd plugins/dsh; node test/run.mjs"
done_means: SOUL 负责身份、关系与说话方式；resident.md 只留运行规则且不再写 1–3 句；测试锁定 SOUL 关键词、去掉 1–3 句、拼接顺序不变；全量测试通过
user_surface: true
change_kind: feature
code_review: skip
---

## 做什么

按 `docs/designs/zeus-persona.md` §4.1 完整替换 `plugins/dsh/resident/SOUL.md`；`plugins/dsh/resident/rules/resident.md` 只改开头角色句、表达节与边界重复；补 `resident-prompt.test.js` 稳定断言。

## 做完是什么样

- SOUL 写清 Zeus 的身份、关系、语气刻度、2–5 句、自然词、幽默、emoji 与身份底线。
- `resident.md` 不再出现“1–3 句”，不再重复“不代答审批/不替 worker 执行”，派发、能力地图、账本、操作边界保持不变。
- 拼接顺序仍是 SOUL → resident rules → memory rules。
- 不改 `prompt.js`、工作流、权限、工具面。

## 验收

- `cd plugins/dsh; node test/run.mjs` 全绿。
- `grep -R "1–3 句" plugins/dsh/resident` 无结果。
- 测试断言 SOUL 含“你是 Zeus”“不代答审批”“2–5 句”“不是客服”。

## 评审卡

- 结论：可 review；review-t0049 两轮 PASS，301 tests / 300 pass / 0 fail / 1 skip。
- 看三处：SOUL 与设计 §4.1 是否逐字一致；`resident.md` 是否只留运行规则；测试是否锁住四个关键词与 1–3 句负断言。
- 复现：`cd plugins/dsh; node test/run.mjs`；`rg "1–3 句" plugins/dsh/resident` 无结果。
- 没碰：`prompt.js`、preset、工具、权限、其他 Agent 人设、工作流。
- 偏差：无；表达效果需人验（`user_surface: true`）。
