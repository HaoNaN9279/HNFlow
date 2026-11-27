---
id: T0021
title: 常驻 P0 preset 与任务侧边栏
status: done
adr: [ADR-0015, ADR-0017]
depends_on: [T0019, T0020]
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 新增可选的 preset-resident 行；常驻 Agent 可用 resident_task 工具建/改账本；右侧“任务”页能列任务、回复并打开 worker；缺宿主接口时按钮降级；测试覆盖工具与预设角色
updated: 2026-11-27
---

## 做什么

1. `plugins/dsh/lib/resident/tool.js`：`createResidentTool({ service, cwdOf })`，动作 `list/get/create/update/event/mark_read`；create 默认 preset `hnflow`、cwd 取会话工作目录；brief 超限由 store 拒绝。
2. `plugins/dsh/resident/rules/resident.md` + `lib/resident/prompt.js`：常驻人设与规则，`systemPrompt.section` 注入。
3. `index.js`：新增 `resident-preset` 角色，注册 `resident_task` 工具与提示词段；不加载 core 组规则、不加载 hnflow 技能。
4. `cordis.patch.yml`：新增 `preset-resident` 行（id `resident`，order 11），子行只含人设、resident 插件、时间、基础文件/终端/搜索/网页/提问/待办与压缩；不装 delegation。
5. `client.js`：新增“任务”右侧页，4 秒轮询 `/api/resident/tasks`，卡片显示状态/brief/worker/最近事件/未读，可回复（带当前 sessionId），可 `uiWorkspace.openSession(worker)`；无 `uiWorkspace` 时按钮禁用并说明。
6. 页面在当前会话 preset 非 `resident` 时显示说明而不列任务；tab 类型仍全局注册（宿主 tab 类型不能按会话注册）。
7. 契约偏差：回复路由实际为 `POST /api/resident/reply` + body `taskId`（设计写 `POST /api/resident/tasks/:id/reply`，宿主 fetch 只注册精确路径）；无 `uiWorkspace` 时按钮禁用，未实现设计里的只读 transcript 退路。

## 做完是什么样

- 选中 Resident preset 的会话里，右侧任务页能看到 resident 建的 RT 任务；回复后账本 `unread=true`，有 sessionId 时尝试唤醒。
- 任务卡片能跳到 worker 会话；没有 `uiWorkspace` 时给出可读降级，不静默失败。
- 禁用 `resident-core` 行后 HNFlow 其余测试仍全绿；resident preset 单独使用时启动告警可读，不注册 `resident_task`。

## 验收

- `cd plugins/dsh; node test/run.mjs` 全绿。
- 新增测试：resident_task 的 create/list/get/update/mark_read；`applyResidentPreset` 注册工具与提示词；客户端 tab 注册与 `residentCardLines` 的未读/待批标记。
- 独立复核后填评审卡；`docs/` 不动。
- 验收：2026-11-27 人回复“通过”。

## 评审卡

- 结论：P0 preset/任务页可进 review；独立复核无阻塞，非阻塞项已处理。
- 看三处：`plugins/dsh/index.js:305` 的 resident 工具/prompt 注册；`plugins/dsh/client.js` 的 `ResidentPage` 会话取用与 tab 注册；`plugins/dsh/lib/resident/tool.js` 的动作白名单。
- 复现：`cd plugins/dsh; node test/run.mjs`（224 tests / 223 pass / 1 skip）。
- 没碰：未改 `docs/`；未提交；未跑真机 GUI。
- 建议：T0020 与 T0021 共改 `index.js`/`client.js`，验收时按 T0020→T0021 顺序各提交一次。
