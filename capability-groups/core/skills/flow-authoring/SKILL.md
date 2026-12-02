---
name: flow-authoring
description: 制作或审查 HNFlow 工作流（schemaVersion 2）时使用：需求采集、边界拆分、定义写法与骨架、契约与模板变量、配套能力组、静态校验与自查清单。
license: MIT
---

# 工作流制作

一条流程 = 一个 `flows/<id>.flow.json` 文件，是能力组内容，键为 `<group>/<flow.id>`。它**不存库、无 publish/rollback**：运行开始即快照定义。

## 1. 按阶段取细节

| 阶段 | 产出 | 参考 |
| --- | --- | --- |
| 采集需求 | 需求摘要 + 用户授权选择 + 待确认 | `references/intake.md` |
| 拆分边界 | 边界表 + 流程清单 + 能力组清单 | `references/boundary.md` |
| 写定义 | 可校验的 `*.flow.json` | `references/author.md` |
| 配能力组 | 领域组目录与内容分工 | `references/capability.md` |
| 自查 | 阻塞项清零的检查报告 | `references/review.md` |
| schema 细节 | 字段全集与错误码 | `references/schema.md` |
| 制作规则（铁律、人类专属、绝不） | 判断口径 | `references/forge-rules.md` |

schema 的权威来源是宿主：先跑 `hnflow_author schema`，与 `references/schema.md` 不一致时以宿主为准。

## 2. 内置六种节点与插件 check

| 节点 | 用途 | 必须写 |
| --- | --- | --- |
| `agent` | 一次可验收的生成/处理 | `preset`、`instruction`；建议 `input`/`output` |
| `judge` | 独立判定产物是否合格 | `preset`（必须与生产者不同）、`criteria` |
| `merge` | 确定性汇合/常量 | `from`、`output`、`map` 或 `set` |
| `gate` | 人批准/拒绝/修改 | `title`、`detail`、`options` |
| `request` | 要 AI 生成不了的东西 | `deliverable`、`whyHuman`、`deadline` |
| `verify` | 对抗性检查 | `against`、`checks`、`onReject` |
| `check` | 跑登记表里的确定性命令 | `checks`（`.hnflow/checks.json` 的 id 数组） |

`check` 命令、cwd、超时、env、并发与分组只写在项目根 `.hnflow/checks.json`，节点内联会被 `hnflow_author validate` 拒绝；同名组串行、异组并行，`failFast: true` 时首个失败中止同批剩余命令。失败即阻断。格式与错误码见 `docs/specs/flow-check-node.md`。

节点信封三态：`{status:"done",output,evidence}`、`{status:"needs_human",needsHuman:{...}}`（只在该节点 `allowHuman: true` 时接受）、`{status:"failed",error}`。

## 3. 边与图

```json
{ "id": "e1", "from": "draft", "to": "approve",
  "when": { "kind": "status", "is": "done" },
  "onFail": { "kind": "block" } }
```

- `accepts` 写得出上游 `output` schema 就写，写不出会被判 `contract-unsatisfiable`。
- `when.kind`：`status` / `verdict` / `gate` / `artifact.accepted` / `always`。
- `gate` 节点的三条出边必须覆盖 `approved`、`rejected`、`modified`。
- 图必须单起点、单终点、无环；驳回走 `onReject`，不回连。
- 节点内不内联工具或人设（只能引用 `preset`）；不用流程表达权限。

## 4. 写完必跑

```bash
hnflow-stack tool run hnflow-forge -- lint <file> --json   # 离线预检，退出码 0/1/2
hnflow_author validate { "definition": ... }                # 宿主权威
```

两条不一致时以宿主为准（离线不知道 preset allowlist 与本机模型层）。按错误码逐条修，不凭感觉交付。

## 5. 落地动作序列

先按 `references/boundary.md` 出整体方案（边界表 + 能力组清单 + 流程清单），用户明确同意后再执行下表；方案有变动先回到方案确认。

| 目标 | 动作 |
| --- | --- |
| 项目本地流程 | `hnflow_author create` 或 `draft`，写进 `.hnflow/groups/<group>/flows/` |
| 仓库共享流程 | 任务契约 scope 明确包含仓库组 `flows/` 时，实现者按 scope 直接写；无契约的临时流程由人移入，随组提交 |
| 配套能力组 | 按 `references/capability.md` 生成，组名进项目 `stack.json` 后 `hnflow-stack sync`，或由人 `hnflow-stack activate` |
| 触发器 | 人写项目 `.hnflow/triggers.json`；`hnflow triggers` 只读 |

运行用 `hnflow run`，拿 `runId` 后 `status`；门禁裁决与人工交付永远是人。
