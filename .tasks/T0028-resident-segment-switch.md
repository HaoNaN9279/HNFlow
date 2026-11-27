---
id: T0028
title: 常驻归档并开新段
status: done
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 历史页可归档当前段并新建带默认模型路由的 resident 会话；新段收到上一段摘要与未结任务；缺 agents 或创建失败有可读错误且归档保留；自动阈值不在本任务。
depends_on: [T0027, T0022]
user_surface: true
change_kind: feature
kind: feature
updated: 2026-11-27
---

## 做什么

- 新增 `lib/resident/segments.js`：归档当前段 → `ctx.agents.create({sessionId, agentOptions, meta:{cwd, agentPreset:'resident'}, setup: mount preset})` → 用 `agent.inject` 写入上一段摘要与未结任务；`agentOptions` 从 `ctx.agentDefaultModel.currentSelection()` 取 provider/model。
- `POST /api/resident/segment`，body `{"sessionId":"..."}`；返回 `{epoch, sessionId, seeded}`。
- 历史页加“归档并开新段”：成功后用 `uiWorkspace.openSession` 切到新会话；没有该服务时显示新会话 id。
- 新段种子最多 1200 字：上一段摘要、最多 5 个未结任务、最后 6 条消息（每条 60 字）。

## 做完是什么样

- 点“归档并开新段”后旧段进 `epochs/<seq>.md`，新 resident 会话带默认模型路由并切过去。
- 新会话下一条消息能看到上一段摘要与未结任务；注入失败只标 `seeded:false`，不回滚归档。
- 缺 `agents`、`agentPresets`、默认模型或 cwd 时报 `agents-unavailable`/`preset-unavailable`/`model-unavailable`/`cwd-missing`，归档仍保留。

## 验收

`cd plugins/dsh; node test/run.mjs` → 265 tests / 264 pass / 0 fail / 1 skip。手工归档并开新段后主视图切到新会话。
验收：2026-11-27 人回复“通过 继续P3”。

## 偏差与未做

- 种子以注入的 user 消息进入新段，不是静态前缀；`inject` 只入队，打开新段首屏为空，要等用户发第一条消息才消费种子；`seeded:true` 只表示已入队。
- 设计 `m6-resident-agent.md` 写“只注入静态前缀 + 段摘要 + 未结任务”，本任务按契约多注入最后 6 条消息；需设计侧回填。
- 不按阈值自动触发；`cwd` 缺省从当前 agent 的 `session.header.cwd` 取，客户端不传。
- 新会话创建成功但注入失败时保留归档与新会话，只返回 `seeded:false`。
- 归档在创建新会话前完成；创建失败后重试会对同一段再生成一个 epoch。
- 新会话创建后尝试 `workspaceRegistry` 按 cwd 找 workspace 并 `attachSession`，失败只 warn；Windows 路径比较已做大小写归一。
- `uiWorkspace.openSession` 是同步 `void`，切段后历史页卸载，成功/种子未注入提示通常不可见。
- 未调用宿主的 `installModelSelection`（只注册模型切换 notice，不影响首轮路由）。

## 评审卡

- 结论：可 review；历史页可归档并开带默认模型路由的新 resident 会话，归档保留与错误映射有测试。
- 看这三处：`plugins/dsh/lib/resident/segments.js` 的 archive→model→create→inject 顺序；`lib/resident/routes.js` 的 8 条路由与错误映射；`client.js` 历史页 segment 流程。
- 复现：`cd plugins/dsh; node test/run.mjs` → 265 tests / 264 pass / 0 fail / 1 skip。
- 没碰：docs 未改；未跑真机换段；T0026/T0027 验收元数据不在本任务提交。
- 建议：验收后由设计侧把“最后 6 条消息”补回 P3 文案。
