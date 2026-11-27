---
id: T0019
title: 常驻核心账本与回复路由
status: done
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "resident 行提供任务账本、原子写入与 /api/resident/* 路由；回复写账本并保留未读，唤醒接缝可注入（宿主接线待 P0 探针）；新增测试覆盖创建/排序/回复/损坏账本/路由负路径；原有 211 项测试不回归"
updated: 2026-11-27
adr: [ADR-0015, ADR-0017]
---

## 做什么

落地 M6 P0 的账本与只读/回复接口：`RT-xxxx` 任务、事件、未读与待批标记，独立存于
`$DSH_HOME/resident/`，供后续侧边栏与派发复用。不实现派发、归档、记忆与界面。

## 做完是什么样

- 新增 `plugins/dsh/lib/resident/{config,store,service,routes}.js`：
  - `store` 单文件 `tasks.json`，写临时文件后 rename，读改写串行；
  - 任务字段 `id/title/brief/status/preset/cwd/worker/lastEvent/unread/pendingApproval/report/events`；
  - `RT-0001` 递增，列表按 `updatedAt` 倒序，事件上限 50。
- `index.js` 增加 `role: 'resident'` 分支，`ctx.provide('resident')`，经 `connection.fetch` 注册
  `GET /api/resident/tasks`、`GET /api/resident/task?id=`、`POST /api/resident/reply`。
- 路由用精确路径加 query/body；草案写的 `:id` 路径段宿主 fetch registry 不支持，需设计侧回填。
- `lib/config.js` 的 `ROLES` 增加 `resident`，`DEFAULT_CONFIG` 增加 `residentDir`（空则 `$DSH_HOME/resident`）。
- `cordis.patch.yml` 新增可禁用的 `resident-core` 行；禁用后 HNFlow 不受影响。
- `README.md` 增加常驻 Agent 的存储位置与三条 P0 接口。
- 测试 `test/resident.test.js`：创建编号、排序、回复置未读、wake 失败仍保留消息、未知任务 404、
  非 JSON/缺字段 400、损坏账本拒绝、路由形状。

## 验收

**结论**：账本、原子写、三条路由、resident 行与 README 已实现；219 tests / 218 pass / 1 skipped。
**看这三处**：`plugins/dsh/lib/resident/store.js:42`、`plugins/dsh/lib/resident/routes.js:43`、`plugins/dsh/index.js:213`
**复现**：`cd plugins/dsh; node test/run.mjs` → 219 tests / 218 pass / 1 skipped / 0 fail
**没碰**：派发、归档、记忆、侧边栏 UI、宿主唤醒接线、`client.js`、HNFlow 运行器与能力组解析
**建议**：接受；路由用精确路径加 query，与草案的 `:id` 写法不同，需设计侧回填
**验收**：2026-11-27 人回复“通过”。
