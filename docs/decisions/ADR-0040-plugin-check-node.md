# ADR-0040 插件自有 check 节点

- 状态：已接受 ｜ 日期：2026-12-02 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/lib/**`、`capability-groups/core/skills/flow-authoring/**`、`.hnflow/checks.json`、`docs/specs/**`
- 落点：`docs/designs/agent-session-model.md` §4.10、§4.13
- 关联：ADR-0038（Agent/会话模型）、D0049（M37e P0 拆分）

## 决策

不改 DSH 宿主，`check` 由 HNFlow 插件通过现有 `service.registerNodeKind` 注册为额外 kind：

- 命令登记在项目根 `.hnflow/checks.json`；flow 节点只引用 check id，不内联 shell 或 argv；
- `check` kind 在插件进程内执行登记表命令，`spawn` 直接收 `argv`，不经过 shell；`cwd` 必须 realpath 落在项目根内；每个命令有超时；环境变量白名单；
- 输出 `accepted`、逐项 `results` 与 receipt 摘要，作为 flow artifact 传给下游和 Argus；
- `verify` 保持 schema/judge，不增加 command 检查；需要命令检查时在 Builder 与 `request` 之间插 `check`；
- 只有插件内置的 `check` kind 可以执行登记表命令；其他额外 kind 继续禁止 spawn/网络/脚本。

## 背景

M37e P0b 原方案要求宿主注册 `check`/命令检查节点，需要 DSH 版本与新宿主能力核。HNFlow 插件已有 `service.registerNodeKind` 扩展缝，但 `kinds.js` 明确额外 kind 只能是进程内确定性函数，不能 spawn。直接等宿主会让 flow 的确定性检查继续缺位；把命令交给 agent 或 judge 又不是确定性证据。

## 代价与被否

- 代价：HNFlow 插件承担命令执行与超时管理；`.hnflow/checks.json` 成为新的项目配置面；命令执行仍不是沙箱，只做到不经 shell、不逃逸 cwd、有超时。
- 被否：
  - 改 DSH 宿主注册节点：不符合“不改宿主”；
  - 让 `agent` 或 `judge` 执行命令：不确定、耗 token、可伪造通过；
  - 在 flow 节点内联 argv/shell：模型可注入任意命令；
  - 公开允许所有额外 kind spawn：执行边界过大；
  - 用 receipt 校验代替执行：只能证明有人写过 receipt，不能证明命令刚跑过。
