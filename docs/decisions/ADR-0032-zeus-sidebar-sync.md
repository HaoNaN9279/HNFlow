# ADR-0032 Zeus 侧栏任务同步走 Host 事件账本

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/lib/resident/**`、`plugins/dsh/client.js`、`plugins/dsh/test/**`、`plugins/dsh/README.md`、M31
- 落点：`docs/designs/zeus-operations.md` §4.16
- 关联：ADR-0017（worker 可见可打开）、ADR-0030（Zeus 普通会话）、ADR-0031（Work Thread）

## 问题

M30b 的统一 Thread 依赖 DSH 客户端多会话 API，当前没有就绪。但用户仍需在任意会话看到后台任务的状态、最近对话，并能直接跳到 worker 会话。`SessionSnapshot` 不含消息数组；客户端逐会话 `retain` 会额外打开连接，并可能和主视图争用。需要一条只用现有插件 API 的降级路径。

## 决策

1. 由 Host 订阅 `ctx.on('session/event', ...)`，只观察任务账本中 `worker.sessionId` / `residentSessionId` 的会话；不监听全仓库，不 retain 所有会话。
2. 用 `session.ownEvents()` 在任务派发/恢复时回填最近事件；运行时只把最近一条用户文本、最近一条助手文本、turn 与运行态写入任务账本。
3. 任务记录新增 `chat` 与 `progress` 两个只读展示字段；`/api/resident/tasks` 原样返回，不加 SSE、不加新端点；侧栏继续 4 秒轮询。
4. 右栏「任务」tab 改为「Zeus」，在所有会话显示；项目会话只读，回复框只在 resident 会话出现，避免把回复唤醒到 worker。
5. 只存摘要，截断 500 字；不复制完整 transcript；多模态只记类型。
6. 本方案不依赖 M30b；M30b 仍等 DSH 多会话 API，当前保持 deep link，不伪造统一输入。

## 代价与被否

- 代价：摘要最多 4 秒延迟；只覆盖任务关联会话；不能替代完整对话查看；需要维护事件到账本的映射与去抖。
- 被否：客户端逐会话 `retain`（额外连接、争用）；SSE/长连接（当前无接口）；全量 transcript 副本（成本与隐私）；监听所有项目会话（噪声与开销）；等 M30b 再做（当前可见性缺口不解决）。
