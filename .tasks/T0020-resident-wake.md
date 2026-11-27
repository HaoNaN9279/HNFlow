---
id: T0020
title: 常驻 P0 宿主探针与回复唤醒接线
status: done
adr: [ADR-0015, ADR-0017]
depends_on: [T0019]
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 探针结论写进契约；回复路由带 sessionId 时经 agents.followup 唤醒空闲的 resident 会话（preset 不符不唤醒）；宿主缺接口、session 不可用或激活失败时返回 woke:false 且回复仍在账本；测试覆盖成功/不可用两条路径
updated: 2026-11-27
---

## 做什么

1. 把四项 P0 探针的源码结论记进本契约，供 P1 派发与 UI 直接引用。
2. 新增 `plugins/dsh/lib/resident/wake.js`：`createResidentWake({ agents, isWakeTarget, loadUserMessage })`，按 `sessionId` 取 agent，用 `followup(createUserMessage(...))` 注入一条用户消息；无 agents、无 agent、preset 不符、无 followup、消息工厂失败都返回 `{woke:false, reason}`，不抛。
3. `service.reply(id,text,{sessionId})` 把 sessionId 透传给 wake；`POST /api/resident/reply` 接受可选 `sessionId`；`applyResident` 用 `ctx.get('agents')`、`ctx.get('agentPresets').presetForSession(agent.session)==='resident'` 与 `loader` 动态导入 `@deepseek-ai/dsh-llm` 接线，测试可注入 fake。
4. 路由保持精确路径 + query（宿主 fetch registry 限制），不改成 `:id`。

## 探针结论

- 唤醒：`dsh-agent-loop/src/agent.ts:181` `followup` → `send(input,'next-turn',true)`；235 行 `wakeDriver` 在 idle 时 `kick()` 开新一轮。`inject` 是 `next-step,false`，不唤醒。
- 完成通知：`dsh-subagent/src/manager.ts:1121` `notifySettlement` 对 `delivery:'caller'` 直接 return；默认模式 1126-1136 行向 parent `sendWaking`，空闲会开新一轮。P1 派发用 `caller`，自行按 D0018 分级唤醒。
- 打开 worker：客户端 `dsh-client-ui-workspace/src/client/navigation.ts:46` `uiWorkspace.openSession(target)` 切换主视图；`replaceMain` 用 `sessions.retain(target,{source:'mainView'})`（531 行），支持 SessionId 与 subagent address。P0 卡片可调 `ctx.uiWorkspace?.openSession(workerSessionId)`。
- 审批：`dsh-user-approval/src/index.ts:243` 要求 turn open；307-311 行 `ctx.waterfall(...,'approval/request',...,()=> 'unavailable')`，无 answerer 立即 fail-closed，不排队等 resident；`dsh-client-ui-approval/src/client/index.ts:40` 按当前会话作用域应答。P0 卡片必须能打开 worker，否则需审批任务直接失败。

## 做完是什么样

- 回复卡片：账本先落 reply（unread），再尝试唤醒；唤醒失败只影响 `woke`，不影响回复。
- 无 `agents` 服务的既有测试与降级组合行为不变（`woke:false`）。

## 验收

- `cd plugins/dsh; node test/run.mjs` 全绿。
- 新增测试：fake agents 的 followup 收到 `next-turn` 消息；无 agent/session、preset 不符时 `woke:false`；路由带 sessionId 透传；回复落盘不受唤醒失败影响。
- 独立复核后填评审卡；`docs/` 不动。
- 验收：2026-11-27 人回复“通过”。

## 评审卡

- 结论：可进 review；221 tests / 220 pass / 1 skip。
- 看这三处：`wake.js:23` 只 followup 且拒绝非 resident preset；`service.js` 先落 reply 再唤醒、异常不外抛；`index.js` 用真实 `agents`+`agentPresets`+loader 接线。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：`docs/`、派发、审批、store 持久化格式。
- 建议：真机验证 `presetForSession` 对 resident 会话返回 `resident`；P1 派发另建契约。
