---
id: T0008
title: 常驻 super agent 占位
status: done
plan_rev: 9
depends_on: []
adr: [ADR-0001]
verify: "docs/specs/ 下没有 super-agent.md；plan.md §3 M6 与 .tasks/_board.md 存在本条目"
done_means: 计划与任务板里有位置，开发内容为空，等设计启动
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

给「常驻 super agent」留一个可扩展的落点，但本版本不设计、不实现。

## 步骤

1. `docs/plans/plan.md` M6 登记范围与三条已定边界（本次已完成）。
2. 任务板登记本任务，状态 `todo`；设计启动前不得改成 `doing`。
3. 设计定稿前**不建** `docs/specs/` 文件；定稿后把已成契约的部分写进 `docs/specs/super-agent.md`。

## 进展日志

- 2026-11-25：计划条目与任务板条目建立；按 ADR-0004 删除临时 spec 骨架，设计定稿前不建文件。
- 2026-11-25：Q8 拍板为「run 当执行器」——super agent 通过 HNFlow 的全局 run 存储观察与派发，HNFlow 不为它改落盘格式；占位内容保持不变。

## 阻塞

无。接入方式已定；设计启动需人另开任务。

## 验收记录

- `docs/specs/` 下无 `super-agent.md`；`plan.md` §3 M6 与 `.tasks/_board.md` 均有本条目。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 9）
