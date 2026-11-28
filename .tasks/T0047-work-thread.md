---
id: T0047
title: Work Thread 账本、路由与 handoff
status: review
kind: feature
adr: [ADR-0031]
depends_on: [T0046]
scope:
  - plugins/dsh/lib/work-thread/**
  - plugins/dsh/lib/resident/routes.js
  - plugins/dsh/lib/resident/service.js
  - plugins/dsh/index.js
  - plugins/dsh/client.js
  - plugins/dsh/test/**
  - capability-groups/core/agents/**
  - plugins/dsh/README.md
also:
  - tests/test_core_content.py
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "Thread 账本可创建/读取/更新；显式路由触发才切换，未 handoff 拒绝；resident_thread 工具可操作；右侧线程页列出 Thread 与 active session；测试全绿。"
updated: 2026-11-28
user_surface: true
change_kind: feature
code_review: skip
---

## 做什么

按 `docs/designs/zeus-operations.md` §4.2–§4.5 做 M30a 插件面：

- 新增 `plugins/dsh/lib/work-thread/`：线程账本、Agent 契约、路由状态机、handoff。
- `resident_thread` 工具：create/list/get/update/route/handoff。
- 读接口与右侧“线程”页：显示 phase/mode/active Agent/task/design，打开 active session。
- core Agent 声明 `interaction: foreground`；未声明者默认 background，不进前台。

## 做完是什么样

- Thread 字段与设计 §4.2 一致，状态落 `threads.json`，重启可恢复。
- 路由只接受显式触发；切 Agent 前必须有当前阶段 handoff，否则 `handoff-required`。
- 未声明 foreground 的 Agent 只能 background；线程页不给“切前台”入口。
- 不实现多会话统一输入/流式合并；M30b 未就绪时只做展示与 deep link。

## 验收

1. `cd plugins/dsh; node test/run.mjs` 全绿（290 tests / 289 pass / 1 skip）。
2. 建 Thread → 写 handoff → route 到 Hephaestus → 切回 Metis，账本与页面一致。
3. 无 handoff 直接 route 被拒；background Agent 不能被设 active。
4. 重启后线程仍在，active session 可从页面打开。

## 评审卡

- 结论：可 review；Thread 账本、显式路由与 handoff 门已落地，9 条 resident 路由和线程页接通。
- 看这三处：`plugins/dsh/lib/work-thread/service.js` 的 `route` 检查顺序与同 Agent 分支；`plugins/dsh/lib/work-thread/tool.js` 的动作到字段映射；`plugins/dsh/client.js` 的 `WorkThreadPage` 是否只读且能打开 active session。
- 复现：`cd plugins/dsh; node test/run.mjs`；或 `node --test test/work-thread.test.js`。
- 没碰：M30b 多会话统一输入、流式合并、自动路由；未跑真机 UI；未改 DSH 宿主。
- 建议：先人工看一次右侧“线程”页与 handoff/route 拒绝文案，再决定是否进入 M30b。
- 复核修复：phase 枚举在 service/store/HTTP 三处校验；handoff 必须匹配当前阶段；`plan_revision` 改 integer；补 `pending_decision` 写入面与 4 条回归断言。复审中。

## 偏差与未做

- Thread 是账本视图，不是第二套任务状态机；任务状态仍在 `tasks.json`。
- 页面只做只读展示与 `openSession` deep link，不能在线 handoff/route；这些动作由 Zeus 用 `resident_thread` 调。
- `FOREGROUND_AGENTS` 当前固定三人，读取 core persona 的 `interaction` 声明作为测试约束；动态从 capability 解析留待 M30b。
