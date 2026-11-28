---
id: T0041
title: Athena 四类意图判断
status: review
kind: feature
code_review: skip
user_surface: true
change_kind: feature
adr: [ADR-0023]
updated: 2026-11-28
verify: "hnflow-stack validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q"
done_means: "Athena 有 §0 四类与写入门；第 1–3 类不改文件；第 4 类按 S/M-L/契约分流；工作方式与 S 档节不再冲突；Metis 不变"
scope:
  - capability-groups/core/agents/athena.md
  - tests/test_core_content.py
also:
  - docs/designs/athena-intent.md
  - docs/plans/plan.md
---

## 做什么

按 `docs/designs/athena-intent.md` §4 在 `capability-groups/core/agents/athena.md` 增加
`## 0. 每轮先判断意图`：四类意图、写入门、归属分流、歧义处理；工作方式第 3 条限定为
“第 4 类下直接动手”；S 档节补“第 1–3 类不进入本节”。
`tests/test_core_content.py` 增加机械检查：Athena 与 Metis 都含“每轮先判断意图”，
Athena 含“第 1–3 类不改”。

## 做完是什么样

- Athena 每轮先判四类：了解现状、只回答、分析方案、落盘/执行；第 1–3 类不改任何文件。
- 第 4 类按归属分流：S 档自己做并 `small:` 提交；M/L、改架构/规则/公共接口/用户可见面交 Metis；
  已有契约交 Hephaestus。
- 用户说“写进设计/落盘”时，Athena 理解为交 Metis，不自己写 `docs/`。
- `athena.md` 的“直接动手”和 S 档节与 §0 不冲突；`metis.md`、`global.md`、`design-review` 不改。
- 成本：相对首次实现 1914→1834（−80，CRLF 口径）；相对任务前基线 1344→1834（+490，约 +36%）。换来四类门与 S 档收紧。
- 设计 `docs/designs/athena-intent.md` 恢复为 `decided` 的 T0041 前版本，实现与设计的成本/收尾差异交 Metis 验收后回填。

## 验收

`hnflow-stack validate`；`.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q` → 4 passed；
grep 确认 Athena/Metis 都含“每轮先判断意图”、Athena 含“第 1–3 类不改”。

## 评审卡

- 结论：复审 3 个必须修已处理；S 档停手动作统一，成本按 CRLF 同口径，设计恢复 `decided` 交 Metis 收尾。
- 看这三处：`athena.md:11` §0 四类摘要；`:18` 第 1–3 类不改；`:36` 超门槛只提醒并问切换。
- 复现：`.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q` → 4 passed；`hnflow-stack validate` ok。
- 没碰：`metis.md`、`global.md`、`design-review`、Hephaestus；设计已恢复到 T0041 前版本。
- 策略：`code_review: skip`、`user_surface: true`、`change_kind: feature`；未跑真机对话。
- 建议：验收后由 Metis 按实现回填 `athena-intent.md` 的成本与 `implemented` 状态。
