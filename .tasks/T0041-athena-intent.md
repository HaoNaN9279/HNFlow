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
- 常驻不增：Athena 全文由 1914 字符降到 1762，净减约 150 字符。

## 验收

`hnflow-stack validate`；`python -m pytest tests/test_core_content.py -q`；
grep 确认 Athena/Metis 都含“每轮先判断意图”、Athena 含“第 1–3 类不改”。

## 评审卡

- 结论：复核可 review；四类只留摘要 + `metis.md` 指针，交接与写权边界已对齐。
- 看这三处：`athena.md:11` §0 四类摘要；`:18` 第 1–3 类不改；`:20` 第 4 类分流与提醒。
- 复现：`.\.venv\Scripts\python.exe pytest-sandbox.py tests/test_core_content.py -q` → 4 passed；`hnflow-stack validate` ok。
- 没碰：`metis.md`、`global.md`、`design-review`、Hephaestus；设计在 `also` 内标 `implemented`。
- 策略：`code_review: skip`、`user_surface: true`、`change_kind: feature`；未跑真机对话。
- 建议：验收后由人确认 Athena/S 档行为；`athena-intent.md` 已标 `implemented`。
