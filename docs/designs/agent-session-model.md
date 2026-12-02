---
topic: agent-session-model
title: 主 Agent 会话、Zeus 调度与会话账本
status: decided
updated: 2026-12-02
related: [ADR-0038, ADR-0022, ADR-0031, ADR-0036, ADR-0039, ADR-0040]
---

# 主 Agent 会话、Zeus 调度与会话账本

## 1. 目标与非目标

### 目标

- Athena 仍是工作区的默认 Agent；Zeus 只是常驻入口，不取代默认会话。
- Athena、Metis、Hephaestus 是**主 Agent**，各有独立 DSH 会话；人可以创建，Zeus 也可以创建。
- Argus 是**复核 SubAgent**，没有独立会话，由上游按需创建，结束即释放。
- Zeus 能按工作区知道每个主 Agent 会话的 Agent、任务/设计指针和最近进展，并据此决定复用还是新建。
- 设计讨论不靠 Zeus 与 Metis 逐轮转述；设计回馈有固定入口。
- 路径尽量复用当前项目结构，不新增顶级目录。

### 非目标

- 不做“用户只与 Zeus 对话”的单入口 Work Thread；ADR-0031 的单入口目标由本设计取代。
- 不做会话内自动切换 Agent；切换仍由人点 AgentPicker（ADR-0012）。
- 不新增统一输入路由、流式合并或跨会话 Thread API。
- 不保存完整 transcript；账本只存摘要与指针。
- 不让 Zeus 写代码、改任务范围、替人审批或裁决门禁。
- 本设计不改代码、不建任务契约；实现排 M37。

## 2. 约束与已定决策

- DSH 的会话是独立上下文；会话列表 `SessionSummary` 只有标题、`cwd`、状态和投影，不携带消息正文。
- 消息在 `SessionBinding.eventSource` / Host `session/event` 中；宿主可以观察事件，不必在客户端 retain 每个会话。
- 主 Agent 会话使用 `hnflow` preset；初始 persona 在创建时写入，之后由人切换。
- SubAgent 没有独立会话、没有 AgentPicker；复核结果必须落盘，不能只留在上下文里。
- `agents.create` 可以建普通会话并挂工作区；`workspace.attachSession` 要求会话 `cwd` 等于工作区路径。
- Zeus 的 worker 与任务策略继续遵守 ADR-0034、ADR-0036；Git 交付继续遵守 ADR-0037。
- 任务状态、设计、plan、git 仍是真相；会话账本是索引，不是第二套状态。

## 3. 方案与取舍

### 3.1 为什么不是单会话切人设

单会话内切 Agent 会混用写权、工具面和缓存前缀；设计、实现、复核的上下文互相污染。ADR-0012 已定“切换由人”，本设计沿用。主 Agent 各自独立会话，代价是会话数增加，用账本和复用规则控制。

### 3.2 为什么 Zeus 不是默认 Agent

Zeus 需要跨项目、常驻记忆和会话创建能力，但它不读每一行代码，也不承担日常实现。把 Zeus 做成默认入口会让所有短任务都经过常驻层，增加 token 和误派发。默认仍是 Athena；Zeus 只从常驻入口进入。

### 3.3 为什么账本只存摘要

Zeus 要判断“继续用旧会话还是新建”，只需要 Agent、任务/设计指针、最近一条进展、状态和时间；完整 transcript 既贵又容易过期。需要细节时，Zeus 打开对应会话或读 task/设计，不复制聊天。

### 3.4 为什么复用要规则优先

让模型每轮扫描全部会话，既慢又不稳定。先由代码按硬条件筛出 ≤3 个候选，再让 Zeus 做最后选择并记录理由；规则可测试，模型只处理歧义。

### 3.5 为什么复核用 SubAgent

Argus 需要独立上下文，但不需要长期会话、记忆或 UI。SubAgent 天然满足“一次性、无历史、无切换”；证据写入 `.tasks/T####.review.json`，不依赖 Argus 会话存活。

### 3.6 设计讨论的取舍

Zeus 主持前期讨论能利用跨项目上下文；但深度设计若继续由 Zeus 转述，会重复付费并丢失细节。因此方向明确后，Zeus 创建/打开 Metis 会话，用户直接在 Metis 会话继续；Metis 对最终设计负责。Zeus 不做逐轮传话。

## 4. 当前设计

### 4.1 角色与会话

| 角色 | 形态 | 默认入口 | 创建者 | 主要写权 |
| --- | --- | --- | --- | --- |
| Athena | 主 Agent 会话 | 是 | 人 / Zeus | S 任务代码、测试 |
| Metis | 主 Agent 会话 | 否 | 人 / Zeus | 设计、ADR、plan |
| Hephaestus | 主 Agent 会话 | 否 | 人 / Zeus | M/L 代码、测试、契约 |
| Zeus | 常驻会话 | 常驻入口 | 系统 | 会话账本、设计讨论稿 |
| Argus | SubAgent | 无 | 上游流程 | 复核结果 |

- 主 Agent 会话使用 `hnflow` preset；创建时通过宿主初始 persona 选择写入 Athena/Metis/Hephaestus。
- 人可以直接在 DSH 新建会话，默认 Athena；Zeus 创建时指定 Agent。
- Zeus 创建会话只负责建会话、挂工作区、设角色、命名和登记；不替主 Agent 执行。
- Argus 不进入 AgentPicker；由 task-loop、flow review 节点或 PR 流程以 SubAgent 方式创建。

### 4.2 会话创建

- 新工作区：目标路径必须存在；Zeus 先登记工作区，再以该路径为 `cwd` 创建会话并 attach。
- 已有工作区：按 `workspaceId` / canonical cwd 创建，attach 后登记。
- 标题默认 `<Agent> · <任务或主题>`；人可改名，账本跟随。
- 创建前先查账本：同工作区、同 Agent、同任务/设计线已有活跃会话时，默认打开而不是新建；用户明确“新会话”才跳过。
- 创建后写账本，再给用户入口；是否切换由人点击，不自动抢焦点。

### 4.3 会话账本

位置：`$DSH_HOME/resident/sessions.json`，机器本地，不进仓库。

```json
{
  "workspaces": {
    "D:/workspace/HNFlow": {
      "sessions": [
        {
          "id": "session-...",
          "agent": "hephaestus",
          "title": "T0042 · 修复派发",
          "taskId": "T0042",
          "designRef": "docs/designs/zeus-task-policy.md",
          "state": "active",
          "lastSummary": "实现 worker 派发，check 已通过，待复核",
          "lastActive": "2026-12-02T21:30:00+08:00"
        }
      ]
    }
  }
}
```

- 更新：监听 `session/event` 的 `user/message`、`assistant/message`、`turn/end`、审批和错误；250–500ms 去抖，只写最近一条摘要（≤500 字）。
- 人类新建的会话：定期用 `sessions.list` 补登记；能从投影/事件读到 persona 就记，读不到标 `unknown`，不猜。
- Agent 切换：更新 `agent`，保留旧 `lastSummary` 作为历史线索。
- 归档：标 `archived`，不删记录；归档会话不参与复用。
- 不存完整聊天、不存代码、不存 diff。

### 4.4 复用与新建

规则先筛：

- 同一工作区；
- 同一 Agent；
- 同一 task 或同一设计线；
- 未归档、未 `blocked`、没有待处理设计变更；
- 最近活跃在 14 天内；
- 没有被其他进行中任务占用。

满足则作为候选；否则新建。Zeus 最多看 3 个候选，选择复用/新建，并把理由写进账本。以下直接新建：

- 新任务与新目标，和旧会话无设计/任务关联；
- 需要不同 Agent；
- 旧会话 `blocked_on: design`；
- 用户明确要求新会话；
- 旧会话已明显过长或长期空闲。

不依赖精确 token 计数判断“过长”；以最后活动、任务线、用户判断和手动归档为准。

### 4.5 设计讨论

- Zeus 负责：理解目标、查项目现状、比较方案、记录取舍、写 `docs/designs/<topic>.md` 的 `draft`。
- Metis 负责：读同一份 draft、补全约束/方案/影响面/未决，标 `decided`，必要时写 ADR/plan。
- 方向明确后，Zeus 创建或打开 Metis 主会话；用户直接与 Metis 讨论，Zeus 不再逐轮转述。
- 简单问题 Zeus 可直接回答；不进入 Metis，也不写设计。
- Zeus 加载 core 规则与项目文档，但不写代码、不改 task scope。

### 4.6 Argus 复核

- 形态：`capability-groups/core/agents/argus.md`，`mode: subagent`；无独立会话。
- 输入：task 契约、commit range、文件清单、设计 §5/§6、receipt/verify 摘要。
- 动作：自己读 diff、跑必要的只读检查；不改代码、不改设计、不合并。
- 输出：逐 task 的 `PASS / FAIL(code) / FAIL(design) / CONCERN`，证据 ≤3 条。
- 频率：M 按里程碑批量，一次 3–5 条；L 单审；S 默认不找 Argus。
- 落盘：`.tasks/T####.review.json`；失败只退回本 task。

### 4.7 设计回馈

开发或复核发现设计前提不成立：

1. 在 `.tasks/T####.md` 写 `## 设计变更请求`：失败假设、证据、影响、可选方案与代价、需要谁决定、冻结点。
2. task 转 `blocked`，`blocked_on: design`；停止按旧设计实现。契约用 `T####: 设计变更请求` 单独提交，不能带代码或文档；提交门只放行这个窄通道（ADR-0039）。
3. Zeus 在账本标记该 task，创建/打开 Metis 会话，只传 task 编号和链接，不复制正文。
4. Metis 更新设计/ADR/plan revision，列出受影响 task。
5. Zeus 更新账本，给原 Builder 入口；是否继续由人点。
6. 范围/验收变化：停旧 task，开新 task；不静默改 scope。

### 4.8 路径

- 主 Agent 人设：`capability-groups/core/agents/{athena,metis,hephaestus,argus}.md`。
- 设计：`docs/designs/<topic>.md`（Zeus `draft`，Metis `decided`）。
- 任务：`.tasks/T####.md`；复核 `.tasks/T####.review.json`；回执 `.tasks/T####.receipts.json`。
- 决策：`docs/decisions/ADR-*.md`、`docs/decisions/log.md`。
- 计划：`docs/plans/plan.md`。
- flow：路径不变，仍为 `capability-groups/core/flows/*.flow.json`。
- 不新增 `docs/artifacts/`、`docs/evals/` 等顶级目录。

### 4.9 预算与 SubAgent

- S：0 个 SubAgent；Athena 内联设计、实现、验证。
- M：每任务 1 个 Builder；Argus 按里程碑 1 个，批量 3–5 个 task。
- L：1 个 Metis + 1 个 Hephaestus + 1 个 Argus；设计回馈不另开 SubAgent。
- Zeus 不设路由 SubAgent；会话选择由规则 + 一次选择完成。
- flow 只在 L 使用，最多 1 个 Argus 评审节点。

### 4.10 flow

- P0a（本仓，M37e）：作者 schema/技能明确“未注册的确定性节点不能写进 flow”；复核/验收证据只引用 `.tasks/T####.review.json` 路径；不把 `agent`/`judge` 伪装成确定性检查。
- P0b（HNFlow 插件自有，M37e 后续）：注册 `check` 额外 kind，读项目根 `.hnflow/checks.json` 执行登记命令；不改 DSH 宿主。`verify` 保持 schema/judge，不增加 command 检查；`check` 输出 receipt 作为 flow artifact。细节见 §4.13 与 ADR-0040。
- P1：Argus review 节点、证据门、token/模型预算、task/PR/CI 触发。
- P2：子 flow、有界重试、fanout、eval/incident。
- flow 不跑 git/CI，不放 Builder，不替代 delivery。

### 4.11 与既有设计的关系

- 取代 `zeus-operations.md` 的“用户只面对一个 Work Thread”目标；Zeus 仍是常驻入口，但默认主入口是 Athena。
- 保留 ADR-0035 的“Zeus 入口每次点击新建会话”；本设计只规定新建后的登记与复用，不改变入口行为。
- 保留 ADR-0036 的 task scope/preset/初始 Agent 策略；本设计扩展“主 Agent 会话”与 Argus。
- 不改变 ADR-0012 的人工切换；不改变 ADR-0037 的 Git delivery。

### 4.12 设计阻塞契约的提交

`blocked` 任务的设计变更请求必须在仓库里可追溯，但它的契约不能被当成活动任务提交。提交门只放行这一种情况：

- task `status: blocked`，frontmatter `blocked_on: design`；
- 正文有 `## 设计变更请求`；
- 暂存路径只有该 task 的 `.tasks/T####*.md`；
- 提交信息为 `T####: 设计变更请求`。

其余 `blocked` 提交继续拒绝；带代码、docs、plan、history 或其他任务文件也拒绝。该通道只落契约，不解除代码冻结；设计裁决后 task 改回 `doing`/`review`，按普通流程提交。

实现见 T0066；`docs/specs/commit-guard.md` 在代码落地后更新现状契约。

### 4.13 插件自有 check 节点（M37e P0b）

`check` 不改 DSH 宿主，由 HNFlow 插件通过现有 `service.registerNodeKind` 注册为额外 kind：

- 命令登记在项目根 `.hnflow/checks.json`；flow 只引用 check id，不内联 shell/argv。
- `spawn` 直接收 argv、不经 shell；`cwd` 必须 realpath 在项目根内；每命令超时；环境变量白名单。
- 输出 `accepted`、逐项 `results` 与 receipt（check/argv/cwd/exitCode/时间/stdoutHash/stderrHash），作为 flow artifact 传给下游和 Argus。
- 失败返回 `check-failed`/`check-timeout` 并阻断；没有自动重试。
- `validate.js` 校验 id 存在、`checks` 非空、禁止节点内覆盖 argv/cwd/timeout；未知 id、cwd 逃逸、空 argv 报稳定错误。
- `verify` 继续只做 schema/judge；需要命令检查时在 Builder 与 `request` 之间插 `check`。
- 只有插件内置的 `check` kind 可按登记表执行命令；其他额外 kind 继续禁止 spawn/网络/脚本。
- 执行边界不是沙箱：命令来自仓库配置，信任级别同 CI；能改 `.hnflow/checks.json` 的人本来就能改构建脚本。

实现拆 P0b-1（登记表、`check` kind、执行器、校验/测试）、P0b-2（receipt/artifact、Argus 引用、flow-authoring 文档）、P0b-3（并行/缓存，可后置）；均不改 DSH 宿主。

#### P0b-3 并行与缓存

默认保持 P0b-1 语义：`concurrency: 1`、缓存关闭、`failFast: false`；项目和 check 必须显式开启。

```json
{
  "concurrency": 4,
  "failFast": false,
  "cache": {
    "enabled": true,
    "dir": ".hnflow/cache/checks",
    "maxEntries": 500,
    "maxBytes": 209715200
  },
  "checks": {
    "lint": { "argv": ["pnpm", "lint"], "group": "lint" },
    "unit": {
      "argv": ["node", "--test"],
      "group": "test",
      "cacheable": true,
      "inputs": ["src/**", "tests/**", "package.json", "package-lock.json"],
      "cacheVersion": 1
    }
  }
}
```

并行规则：

- `concurrency` 取 1–8；同一 `group` 串行，不同 `group` 并行；缺省 group 为 `default`。
- 并行上限由进程内全局执行器控制，多个 `check` 节点共享同一信号量；**不按 check id 复用结果**，每次调用按当前 `preKey` 查缓存；只有同一 `preKey` 的并发调用才 single-flight。
- 输出按 `checks` 数组顺序，不按完成顺序；结果带 `startedAt/finishedAt`。
- `failFast: true` 时中止同批未完成命令，标记 `skipped`，不写缓存；默认 false，先跑完再汇总。
- 超时/中止杀整个进程组；check 失败仍返回 `check-failed`/`check-timeout`。

缓存规则：

- `cache.enabled` 默认 false；`cacheable` 默认 false；`cacheable: true` 必须给非空 `inputs`，否则校验失败。
- `repoFingerprint` 在每次调用前计算：`git rev-parse HEAD` + `git diff --binary --no-ext-diff HEAD --` + 按路径排序的未跟踪非忽略文件内容哈希 + `.hnflow/checks.json` 内容哈希。暂存/未暂存/删除/模式变化/子模块 gitlink 都在 diff 里；未跟踪文件逐个哈希，不跟随逃逸 symlink。
- `inputsDigest` 只覆盖声明的 `inputs`，用于覆盖 git 忽略但检查会读的文件（如生成物、本地依赖）；路径必须在项目根内。
- key 公式：`sha256("check-cache-v1" | check id | argv | cwd | env 白名单 | timeoutMs | cacheVersion | inputsDigest | repoFingerprint)`；不含时间、run id、branch 名。
- 缓存条目记录 `repoFingerprint`、`inputsDigest`、`preKey`、`postKey`、结果与 receipt；读取时重新计算 key，任何一项不匹配就是 miss。
- 执行前后各算一次 fingerprint：`postKey !== preKey` 时不写缓存；`cacheable: true` 的检查直接返回 `check-inputs-changed` 失败（结果已不对应当前树），非缓存检查只记 `inputsChanged:true` 警告。
- 同一 `preKey` 的并发调用只跑一份；第一个完成后若 `postKey` 变了，等待者必须重算 key，不能复用第一份结果；重算后仍不同则各自重跑，最多重试一次，再变化报 `check-inputs-changed`。
- 只缓存成功结果；失败、超时、skipped、`check-inputs-changed` 不缓存。
- 命中生成新 receipt，标 `cached: true`、`sourceRunId`、`sourceFinishedAt`、`inputsDigest`、`repoFingerprint`；不伪装成本次执行。
- `check` 输出加 `cache: { hit, key, sourceRunId? }`；Argus 可区分“刚跑过”和“命中缓存”。
- 缓存目录只放本地，`.gitignore` 忽略 `.hnflow/cache/`；写入用临时文件 + rename，损坏 JSON 丢弃，超条数/字节按 LRU 清理；不可写时降级为 miss，不让 check 失败。
- 不是 git 仓库、或 `repoFingerprint` 计算失败时，缓存不可用；不退回“只看 inputs”的弱 key。
- 工具链升级不自动探测；配置 `toolchainDigest` 或手动改 `cacheVersion`/清缓存。外部网络依赖、时间、随机数不在 key 里，`cacheable` 只用于可重复的检查。

失效条件（任一变化即 miss）：

1. HEAD OID 变化；
2. `git diff HEAD` 变化（暂存/未暂存/删除/模式/子模块）；
3. 未跟踪非忽略文件增删或内容变化；
4. 声明的 `inputs` 内容变化；
5. `argv`、`cwd`、env 白名单、`timeoutMs` 变化；
6. `cacheVersion`、check schema 版本、`.hnflow/checks.json` 内容变化；
7. 配置了 `toolchainDigest` 时其值变化；
8. 执行前后 `repoFingerprint` 不一致（不写缓存）。

校验与完成定义：

- 校验 `concurrency` 范围、cache dir 在项目根内、`inputs` 非空、glob 不逃逸、`maxEntries/maxBytes` 非负。
- P0b-3a 覆盖并行组/上限/稳定输出/failFast/进程组中止；P0b-3b 覆盖缓存命中与失效、`repoFingerprint`/`inputsDigest`、HEAD/暂存/未跟踪变化、`cacheVersion`、损坏缓存、LRU、同 key single-flight、等待者重算、pre/post 不一致、失败不缓存、receipt `cached`。
- 不做：跨机器共享缓存、失败缓存、无 `inputs` 的检查缓存、同组并行、宿主侧缓存。
- 缓存命中能否作为 L 验收证据由 check 的 `cacheable` 决定；安全/合规类检查设 false。
- ADR-0040 的“P0b-3 缓存键与失效”补充记录同一组 key/失效条款；实现以本节的 `repoFingerprint`、`inputsDigest`、`preKey/postKey` 为准。

## 5. 未决问题

无阻塞项。实现时确认：

- 当前 capability agent 是否已支持 `mode: subagent`；若不支持，Argus 以该文件正文作为 SubAgent prompt，不新增 DSH 机制。
- `sessions.list` 的投影是否稳定暴露 persona；不稳定时账本标 `unknown`，不推断。
- 14 天活跃阈值是否合适；实现后可按实际使用调整，不影响结构。
- M37e 的 P0 已拆：P0a 本仓作者侧约束；P0b 改为 HNFlow 插件自有 `check` 节点（ADR-0040），不改宿主；P1 review 节点另开。

## 6. 下一步与恢复入口

- 决策：ADR-0038、ADR-0040；台账 D0048、D0051。
- 计划：`plan.md` revision 136，M37。
- M37a：会话账本 + 事件观察（只读）。
- M37b：Zeus 创建/复用主 Agent 会话（规则 + 入口）。
- M37c：Argus 人设 + 复核分流 + `review.json`。
- M37d：设计讨论交接 + 设计回馈。
- M37e：P0a 作者侧约束；P0b 插件自有 `check` 节点（`.hnflow/checks.json`、注册 kind、校验/receipt），不改宿主；P1 review 节点另开。

恢复顺序：读本文件 §4、ADR-0038、`docs/designs/agent-workflow.md`、`docs/designs/resident-worker-sessions.md`、`docs/designs/zeus-task-policy.md`，再读 `plan.md` 的 M37。
