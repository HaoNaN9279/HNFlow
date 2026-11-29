# ADR-0036 Zeus 任务创建与会话策略

- 状态：已接受 ｜ 日期：2026-11-29 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/lib/resident/{tool,store,dispatch}.js`、`plugins/dsh/index.js`、`plugins/dsh/test/**`、`plugins/dsh/README.md`、M35
- 落点：`docs/designs/zeus-task-policy.md`
- 关联：ADR-0012（会话内切换由人）、ADR-0017（worker 边界，成功静默部分被本文取代）、ADR-0030（DSHWorkspace）、ADR-0034（worker 控制面）、ADR-0035（入口每次新建）

## 背景

`RT-0011` 在 `D:\workspace` 用 `standard` 建了普通 worker，完成后只写账本，没有通知 Zeus；`RT-0006` 又出现 `grantWrite(D:\workspace\DSHworkspace)` 失败。三个问题分别来自任务字段没有范围语义、preset 可被模型随意选、完成通知仍按“成功静默”的旧口径。

## 决策

1. **系统任务默认、项目任务显式**：task 增 `scope`，默认 `system`。system 的 cwd 必须是 DSHWorkspace（省略自动填，传其他路径拒绝）；project 必须显式 `scope:'project'` 并提供 cwd。系统任务 ACL 失败返回 `workspace-acl`，任务 `blocked`，不回退其他目录。
2. **默认 hnflow**：`preset` 默认 `hnflow`；“普通会话”只在用户明确要求时允许，task 记 `presetSource:'user'`，否则拒绝。dispatch 再校验一次。
3. **创建时选初始 Agent**：task 记 `agent`，设计→Metis、实现→Hephaestus、小任务/未分类→Athena；用户点名优先。Host 在 worker 创建后、brief 前只写一次初始选择；不改 ADR-0012 的会话内人工切换。
4. **固定标题**：worker 标题为 `RT-xxxx · 任务标题`，最长 60 字，用 `sessionTitle.rename` 固定；失败只告警。
5. **终态通知**：`done|failed|blocked` 都写 `unread:true` 并唤醒 resident；`cancelled` 不唤醒；CAS 保证只通知一次。
6. **不扩大权限**：项目任务保留项目 cwd；不把 DSHWorkspace 加到所有会话；`zeus/` 仍是规则约定，不是硬沙箱。

## 代价与被否

- 代价：项目任务漏写 `scope:'project'` 会被当 system 拒绝；每次成功完成多一轮 resident 调用；初始 Agent 选择增加 Host-only 投影 seam；旧任务字段不迁移。
- 被否：所有 worker 强制 DSHWorkspace（项目任务无法运行）；按 cwd 猜 system/project（`D:\workspace` 无法判断）；模型自行选 `standard`；会话内自动换 Agent（推翻 ADR-0012）；为系统任务放宽整个 DSHWorkspace 写权限。

## 与旧决策关系

- D0018/ADR-0017 的“成功静默”由本文取代；失败/待回复/超时唤醒、审批边界仍按 ADR-0017。
- ADR-0034 的 worker 控制流不变；本文只补任务字段、初始 Agent、标题与通知。
