# ADR-0014 项目登记表

- 状态：已接受 ｜ 日期：2026-11-26 ｜ 决策者：HaoNaN ｜ 影响：T0017

## 问题

HNFlow 仓库需要反向追踪所有使用它的项目：能力组或架构调整时，要能逐个检查这些项目的
`.hnflow` 配置。机器绝对路径不能提交，也不能要求每个项目自己上报。

## 决策

1. 在 HNFlow 仓库根写 `projects.local.json`，加入 `.gitignore`；它是机器本地的反查索引，
   不是项目激活状态的真相。
2. `schema_version: 1`；每条记 `path`、`name`、`hnflow_repo`、`first_seen`、`last_seen`。
   路径为绝对路径、统一 `/` 分隔；时间为 UTC ISO；按 `path` 去重，保留 `first_seen`，
   更新 `last_seen`。
3. 所有激活路径都 upsert：DSH 的 HNFlow 会话（预设选中、会话事件、Agent 创建）与
   `hnflow-stack init` / `activate`。写入失败只告警，不阻断激活。
4. `hnflow-stack projects [--json]` 只读展示，按 `last_seen` 倒序；路径不存在的条目标记
   `missing`，不自动删除。
5. Agent 在改能力组、架构或可能影响项目 `.hnflow` 的配置前，先查登记表定位项目；登记表只作
   索引，逐个读目标项目的 `.hnflow/stack.json` 后再决定改什么。

## 代价与被否

- 代价：路径是机器本地的、会过期；跨进程写入最后写入者胜；每个会话最多一次小文件写。
- 被否：提交登记表（泄露机器路径）、写进全局配置（无法按仓库反查）、每个项目在 `.hnflow`
  里各记一份（仍要遍历磁盘）。
