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

## 补充：P0b-3 缓存键与失效（2026-12-02）

本补充不改变上面的决策，只补 P0b-3 的缓存语义；实现细节见 `docs/designs/agent-session-model.md` §4.13。

- 默认 `cache.enabled: false`、`cacheable: false`；只有显式 `cacheable: true` 且声明非空 `inputs` 的检查才可缓存。
- `repoFingerprint`：`git rev-parse HEAD` + `git diff --binary --no-ext-diff HEAD --` + 按路径排序的未跟踪非忽略文件内容哈希 + `.hnflow/checks.json` 内容哈希。暂存/未暂存/删除/模式/子模块变化都在 diff 内；不跟随逃逸 symlink。
- `inputsDigest`：只对声明的 `inputs` 逐文件内容哈希，用于覆盖 git 忽略但检查会读的生成物/本地依赖；路径必须在项目根内。
- 缓存 key：`sha256("check-cache-v1" | check id | argv | cwd | env 白名单 | timeoutMs | cacheVersion | inputsDigest | repoFingerprint)`；不含时间、run id、branch 名。
- 不按 check id 复用同 run 结果。每次调用先算 `preKey`，只对同一 `preKey` 的并发调用 single-flight；执行后再算 `postKey`。
- `postKey != preKey` 时不写缓存；`cacheable` 检查返回 `check-inputs-changed` 失败，非缓存检查记 `inputsChanged` 警告。等待者必须重算 key，不能复用第一份结果；重算后仍不同则重跑，最多一次，再变化报错。
- 只缓存成功结果；失败、超时、skipped、`check-inputs-changed` 不缓存。命中生成新 receipt，标 `cached: true`、`sourceRunId`、`sourceFinishedAt`、`inputsDigest`、`repoFingerprint`。
- 失效条件：HEAD、`git diff HEAD`、未跟踪非忽略文件、`inputs`、argv/cwd/env/timeout、`cacheVersion`/schema/`.hnflow/checks.json`、配置的 `toolchainDigest`、pre/post 不一致。
- 非 git 仓库或 `repoFingerprint` 计算失败时缓存不可用；不退化为只看 `inputs` 的弱 key。
- 缓存目录只放本地并 `.gitignore` 忽略；损坏条目丢弃，超条数/字节按 LRU 清理，不可写时降级为 miss。
