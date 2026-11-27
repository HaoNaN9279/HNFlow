---
id: T0022
title: 常驻 P1 派发与回收
status: review
adr: [ADR-0015, ADR-0017]
depends_on: [T0020, T0021]
verify: "cd plugins/dsh; node test/run.mjs"
done_means: resident_task 可 dispatch/cancel；并发上限 3；worker 用 spawn+caller 启动并落 worker sessionId；完成成功静默入账本，失败/超时标未读并唤醒 resident；测试覆盖成功、失败、并发和取消
updated: 2026-11-27
---

## 做什么

1. `plugins/dsh/lib/resident/dispatch.js`：`createResidentDispatch({ subagents, store, wake, logger, maxParallel, timeoutMs })`；`dispatch(id,{parent,sessionId,cwd})`、`cancel(id)`；派发单位是 preset `hnflow`/`standard` 的工作会话，`delivery:'caller'`、`maxDepth:1`。
2. 账本加 `residentSessionId`，派发时写 `worker.sessionId` 与 `status:'running'`；完成成功写 `done` + report，失败写 `failed`，超时写 `blocked`。
3. D0018：成功只进账本（unread=false，不唤醒）；失败/超时 `unread=true` 并 `wake` resident；取消不唤醒。
4. `service.js` 增加 `dispatch`/`cancel` 透传；`tool.js` 增加 `dispatch`、`cancel` 动作；`index.js` 用 `ctx.get('subagents')` 接线。
5. 并发上限取 `RESIDENT_DEFAULTS.maxParallel`；超时取 `dispatchTimeoutMs`（默认 30 分钟）。

## 做完是什么样

- 建 `RT` 任务后 `resident_task {action:"dispatch",task_id}` 返回 running，账本有 worker sessionId，卡片可打开。
- worker 完成：任务 done，report ≤5 行，不唤醒 resident；失败或超时：任务 failed/blocked，卡片未读并唤醒 resident。
- 第 4 个并发 dispatch 返回 `too-many-running`；`cancel` 把任务置 cancelled 并释放槽位。
- 宿主缺 `subagents` 时返回可读错误，任务保持 queued。

## 验收

- `cd plugins/dsh; node test/run.mjs`：230 tests / 229 pass / 0 fail / 1 skip（skip 为无 DSH 安装）。
- 新增测试：成功/失败/超时、并发上限、取消、缺 subagents、缺 dispatch seam、重启后 running 标 interrupted；`docs/` 不动。
- 独立复核后填评审卡；done 由人定。

## 评审卡

- 结论：可 review，无阻塞；复核后复跑 230 tests / 229 pass / 1 skip。
- 看这三处：`dispatch.js` 激活参数与 settle 串行化；`tool.js` dispatch/cancel 与会话 id；`test/resident.test.js` 的并发/超时/取消用例。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：docs、真机宿主、runner.js 的旧 `request` 包装（任务外偏差）。
- 建议：T0022 单独提交；真机验证 worker 完成/失败/审批行为后再进 P2。

## 偏差与未做

- 宿主 subagent 激活按 `SubagentActivationSpec` 平铺（`parent`/`cwd`/`agentPreset`/`prompt`/`maxDepth`），不用 `request` 包装；`plugins/dsh/lib/runner.js` 仍用旧 `request` 包装，属于既有偏差，未在本任务改。未在真机跑派发。
- 重启回收只把 `running` 改成 `blocked`，不自动重派；需要人/常驻会话再 dispatch。
- 超过 30 分钟的 worker 只 dispose，不读取其最后输出；report 是超时说明。
