---
topic: git-workflow
title: 项目级 Git 工作流
status: implemented
updated: 2026-11-30
related: [ADR-0019, ADR-0021, ADR-0027, ADR-0036]
---

# 项目级 Git 工作流

> 本文定义 HNFlow 的 Git 交付层：`main/dev/feature` 分支、模块感知、项目级策略、AI review → 人工 review、多 feature 串行合并。Unity 插件只是这套流程的消费者，不设专用模式。

## 1. 目标与非目标

目标：

- 所有项目使用同一套分支模型：`main/master` 发布、`dev/develop` 集成、feature 分支开发。
- 项目可按模块配置路径、测试、review 提示词和依赖；模块改动不默认跑全仓库。
- 项目可增、删、替换 Git 步骤与提示词，不改 core 代码。
- AI review 先跑，人工 review 后跑；AI 不合并、不替代人。
- 多 feature 可同时存在；合并串行；单实例项目可限制同时活跃分支数。
- 提供项目级 Git 策略的 AI 发现、校验、试点和迭代流程。

非目标：

- 不设 Unity 专用 profile、专用分支模型或专用 host 锁；Unity 工程用通用 workspace、CI 命令和并发配置接入。
- 不由 HNFlow 管理 Unity 的符号链接、`Packages` 目录或 Editor 导入；这些属于项目脚本/CI。
- 不追求所有 Git 平台首日一致；P0 支持 GitHub 与纯 git，GitLab 等后续适配。
- 不用 flow 执行 branch/commit/push/PR/CI/合并队列。
- 不把 task-loop 改写成 flow。
- 不做“策略文件 → flow 定义”的编译器，不重新引入旧 `WorkflowDefinition` 编译器。
- 不默认自动合并、不绕过受保护分支、不把 token/密钥写进策略。

## 2. 约束与已定决策

- 当前只有 `git-master` 技能与 `hnflow-stack commit`（guard + commit）；没有分支策略、PR、CI、review 门。
- `task-loop` 的 S/M/L 仍是任务档位；Git 流程是任务闭环之后的交付阶段。
- flow schemaVersion 2 有 `agent/judge/gate/request/verify/merge` 六种节点；没有循环、动态节点、直接 shell；运行是异步快照。
- 仓库当前没有生产 flow，只有测试 fixture；flow 机制可用，但还不是主工作流。
- 任何项目都可能有单实例约束（一个服务、一个数据库、一个 Unity 工程）；核心只提供“限制活跃分支/合并串行”的通用能力，不判断项目类型。

## 3. 方案与取舍

**候选 A：全部流程用 flow 表达**

branch/PR/CI 是确定性命令，flow 没有对应节点；用 `agent` 跑 shell 会把确定性动作变成 AI 动作，且每次运行增加 token 与等待。否。

**候选 B：core 写死一套 GitHub 流程**

无法适配 GitLab、纯 git、模块差异和单实例项目；项目改一步就要改 core。否。

**候选 C：项目策略 + 确定性 runner + 可选 flow（选 C）**

- 策略描述“做什么、按什么顺序、哪些模块、什么提示词”。
- runner 执行 branch/commit/push/PR/CI/队列，结果可复现。
- flow 只编排 AI review、人工 gate、设计 gate 等需要判断或暂停的节点。
- 项目自定义靠策略覆盖与项目 flow，不靠编译器。

**分支取舍**

- 长生命周期模块分支会持续偏离 `dev`，合并成本高；否。
- 一个 feature 分支可跨模块，模块只决定路径、测试和 reviewer；选此。

**多分支取舍**

- 每个 feature 一个 worktree，非单实例项目可并行；单实例项目设 `activeBranches: 1`，串行。
- 不复制完整仓库；worktree 共享 git object store。
- 不为“同时看多个版本”默认起多套本地部署；优先 PR 预览环境。

## 4. 当前设计

### 4.1 分支模型

```mermaid
flowchart TB
  MAIN[main / master] --> REL[release/*]
  DEV[dev / develop] --> F1[feat/module/task-a]
  DEV --> F2[feat/module/task-b]
  F1 --> PR1[PR → dev]
  F2 --> PR2[PR → dev]
  PR1 --> DEV
  PR2 --> DEV
  DEV --> REL
  REL --> MAIN
  HOT[hotfix/*] --> MAIN
  HOT --> DEV
```

- `main/master`：稳定分支，只接受 `release/*` 与 `hotfix/*`。
- `dev/develop`：集成分支，所有 feature/fix 的 PR 目标。
- `feat/<module>/<task>-<slug>`、`fix/...`、`chore/...`、`docs/...`：从最新 `dev` 开出。
- `release/<version>`：从 `dev` 拉出，验收后 PR 到 `main`。
- `hotfix/<task>`：从 `main` 拉出，合并 `main` 后 backport 到 `dev`。
- 功能分支禁止直接 PR 到 `main`；受保护分支禁止 force push。
- 项目必须声明 `main` 与 `dev` 名称；没有 `dev` 的项目由 `delivery discover` 要求创建或显式配置，不允许静默 feature→main。

### 4.2 模块感知

项目策略声明模块：

```json
{
  "modules": {
    "api": {
      "paths": ["services/api/**"],
      "tests": ["pnpm --filter api test"],
      "reviewers": ["api-owner"],
      "reviewPrompt": ".hnflow/prompts/api-review.md"
    },
    "web": {
      "paths": ["apps/web/**"],
      "tests": ["pnpm --filter web test"],
      "dependsOn": ["api"]
    }
  }
}
```

- task 增加 `module`；不填时按改动路径推断，推断不出按 `repo`。
- 分支名带主模块；跨模块 feature 取主模块，CI 跑并集。
- CI 只跑受影响模块；公共接口、共享类型、数据库迁移、根配置变更自动加跑依赖模块和集成测试。
- review 按模块选提示词和 reviewer；没有 owner 时回退项目级。
- 模块独立不等于合并独立；最终仍合并到同一个 `dev`，冲突和集成测试由合并队列处理。

### 4.3 项目级策略

仓库内提交 `.hnflow/git.json`，机器相关放 `.hnflow/local.json`（gitignored）或环境变量。

```json
{
  "version": 1,
  "provider": "github",
  "branches": {
    "main": "main",
    "develop": "dev",
    "feature": "feat/{module}/{task}-{slug}",
    "release": "release/{version}",
    "hotfix": "hotfix/{task}"
  },
  "concurrency": {
    "activeBranches": 2,
    "merge": 1
  },
  "steps": [
    "preflight",
    "branch",
    "commit",
    "push",
    "pr",
    "ci",
    "ai-review",
    "human-review",
    "merge"
  ],
  "stepsConfig": {
    "ci": { "checks": ["build", "test"], "timeout": "30m" },
    "ai-review": { "promptFile": ".hnflow/prompts/review.md" },
    "merge": { "method": "squash", "auto": false }
  }
}
```

自定义规则：

- `steps` 是有序步骤 id；`add`/`remove`/`replace` 按 id 操作。
- `stepsConfig.<id>` 替换参数；`prompt` 或 `promptFile` 替换提示词。
- 模块级覆盖优先于项目级，项目级优先于 core 默认。
- 未知 step id、未知字段、非法顺序在 `delivery validate` 直接失败，不静默跳过。
- 涉及“跳过 guard、跳过人工 review、直接推 main、force push”的覆盖必须 `allowUnsafe: true` 并写审计；默认禁止。
- `concurrency.activeBranches` 是通用上限：单实例项目设 1，其他项目按机器/服务能力设；`concurrency.merge` 固定串行。

### 4.4 确定性 runner

新增 `hnflow-stack delivery`（或等价插件工具），只执行确定性动作：

| 命令 | 作用 |
| --- | --- |
| `plan` | 读策略、任务、git 状态，输出步骤与阻塞，不写仓库 |
| `branch` | 按模板从 `dev` 建/恢复分支 |
| `commit` | 复用 `hnflow-stack guard` 与提交规范 |
| `push` | 默认不 force；受保护分支拒绝 |
| `pr` | 创建/更新 PR，正文带 task、设计、verify、模块 |
| `ci` | 轮询 required checks，超时/失败即停 |
| `status` | 分支、PR、CI、review、队列状态 |
| `queue` | 串行合并队列与合并前 rebase 检查 |
| `doctor` | 检测策略漂移与配置错误 |

- 所有命令幂等；重复执行返回当前状态。
- PR/CI 的 provider 调用走适配器；凭证只从 CLI/环境读取。
- AI 不执行这些命令；AI 读取 `plan/status` 结果做解释。
- `ci.checks` 是任意项目命令；Unity 的 batchmode 测试也走这里，不单独建模。

### 4.5 分层

| 档位 | 分支 | CI | AI review | 人工 review | 合并 |
| --- | --- | --- | --- | --- | --- |
| S | feat → dev | 受影响模块快速检查 | 必须 | 必须，单审 | 人合并 |
| M | feat → dev | 受影响模块完整 CI | 必须 | 必须 | 人合并 |
| L | feat → dev | 完整 CI + 集成测试 | 必须 | 设计 gate + 代码 gate，双审 | 人合并，不自动 |

- 默认所有档位都保留人工 review；S 只能缩短 CI 范围，不能关闭 review。
- 项目可在策略中把 S 的 CI 缩到最小，但需要 `delivery validate` 明确展示差异。
- 档位由 task 的 `size` 或项目映射决定；不在运行时按 diff 猜。

### 4.6 Review

顺序固定：

1. AI review：读 diff、task、模块契约、CI 结果、项目/模块提示词。
2. 人工 review：在 PR 上完成；模块 owner 优先。
3. 两者通过后才允许合并。

AI review 输出：

```json
{
  "verdict": "pass | concern | fail",
  "findings": [
    { "severity": "high|medium|low", "path": "src/a.ts", "line": 42, "message": "..." }
  ],
  "evidence": ["..."]
}
```

- `fail` 阻断合并；`concern` 必须人工确认；`pass` 不替代人工 review。
- AI 不写 approval、不合并、不修改 PR 保护规则。
- task 的独立复核与 PR AI review 共用一次结果；PR 级 review 只补 CI、冲突、发布说明，不重复全量审代码。
- 提示词分层：项目 `.hnflow/prompts/review.md` → 模块 `.hnflow/prompts/modules/<module>.md` → task `reviewFocus`（只加关注点）。

### 4.7 多 feature 并行

- 每个 feature 一个 `git worktree`，独立 DSH 工作区、HNFlow task、worker 会话。
- 独立 `.env.local`、端口、数据库 schema/库名；不复制完整仓库。
- `concurrency.activeBranches` 限制同时活跃的 feature 分支；单实例项目设 1，排队。
- 合并到 `dev` 串行；平台有 merge queue 用平台，否则 `delivery queue` 本地锁。
- 每次 `dev` 前进，其余 PR rebase/merge 最新 `dev` 并重跑 CI；不合并过期绿色 PR。
- 同模块多 feature 冲突概率高，按优先级排队；未完成功能用 feature flag。

本地部署：

- 默认一个 `dev` 环境；需要同时看多个分支时，每个 worktree 起独立服务，端口/数据库隔离。
- 有 PR 预览环境时优先用预览，不在本地堆多套。
- 不为每个分支复制完整仓库或完整数据库。

Unity 插件是消费者：

- 插件源码仍在自己的仓库走 feature/dev/PR。
- Unity 工程的 `Packages` 链接、Editor 导入、batchmode 测试由项目脚本/CI 命令承担。
- 同一工程不能并行时，把 `activeBranches` 设 1，CI 并发组由项目 CI 负责；HNFlow 不写 Unity 专用锁。

### 4.8 项目级 Git 策略的 AI 流程

新增 core skill `git-policy`，配 `delivery discover/validate/doctor`：

1. `discover`：扫描分支、保护规则、CI、CODEOWNERS、模块目录、测试脚本，输出策略草案与取舍。
2. AI 生成 `.hnflow/git.json` 草案；不直接改受保护设置。
3. `validate` + `plan --check` 静态校验和干跑。
4. 选一个任务 canary，记录 CI 时长、PR 大小、冲突率、review 轮次。
5. 人批准后，策略本身走分支 → PR → AI review → 人工 review → 合并 `dev`。
6. `doctor` 检测模块新增、CI 改名、分支保护变化；AI 提补丁，人决定采纳。

策略变更与代码变更走同一 review 流程，AI 不能静默改合并规则。

### 4.9 git-master 的改动边界

`git-master` 保留底层 Git 能力，不再教“直接在当前分支提交”。

- 提交前先读项目策略；提交仍走 `hnflow-stack commit` 与 guard，不裸 `git commit`。
- 基础信息采集把 `dev/develop` 纳入主干比较：`git merge-base HEAD origin/dev`；不再只对 `origin/main` 判断。
- 明确受保护分支：`main/master`、`dev/develop`、`release/*`；禁止直接提交、变基、force push。
- 分支创建、PR、CI、review 交给 `git-workflow` / `delivery`；`git-master` 只在分支已由策略创建后处理提交与历史。
- 保留 rebase/fixup/bisect/reflog/追溯；这些操作必须确认分支未被保护、工作区干净、可回退。
- PR 附件规范保留；截图、终端输出只作为证据，不提交临时文件。

该 skill 的修改属于 M36 实现，不在设计阶段直接改文件。

### 4.10 flow 的边界

适合：

- AI review → 人工 review → 合并批准；
- 多评审角色并行；
- 设计 gate、发布 gate；
- 项目级 Git 策略评审；
- 需要暂停等人的 L 档。

不适合：

- branch/commit/push/PR/CI 轮询；
- 多分支合并队列与并发控制；
- 每个 S 任务都开 flow；
- 用 `agent` 节点代替 shell；
- 把 task-loop 整体改写成 flow。

P2 原计划注册确定性的 `delivery` flow 节点包装 §4.4 runner；实现前发现插件扩展节点只允许进程内确定性函数，禁止 spawn/网络/脚本，无法调用 git/gh，故不做（D0047）。flow 仍只编排 review/gate/merge 判断，确定性动作走 CLI runner。

## 5. 未决问题

无。以下为已定默认：

- `dev/develop` 必须存在；没有时 `discover` 要求创建，不允许 feature 直达 `main`。
- S/M/L 都保留人工 review；S 只缩短 CI。
- 多分支合并默认串行；平台 merge queue 优先，否则 `delivery queue`。
- 非单实例项目默认 worktree；单实例项目用 `activeBranches: 1`，不新增专用模式。
- flow 默认不参与 Git 命令；P2 才提供可选 `delivery` 节点。

已知代价：

- 单实例项目吞吐受串行限制；`activeBranches` 只能排队，不能并行。
- 模块路径和依赖配置不完整时会漏跑测试；`doctor` 只能提示，不能替代 owner。
- AI review 仍可能漏检；人工 review 不能省。
- 多 worktree 增加本地端口/数据库管理成本。
- Unity 工程仍需要项目自己的链接/导入脚本；HNFlow 只保证通用流程不挡路。

## 6. 下一步与恢复入口

分阶段：

- **P0**：`.hnflow/git.json` 策略、`delivery plan/branch/commit/push/pr/ci`、模块表、S/M/L、AI review + 人工 review 单分支闭环。
- **P1**：worktree 管理、多 feature 串行合并、`delivery queue`、`activeBranches` 上限、模块依赖集成测试。
- **P2**：`git-policy` 技能与 `discover/validate/doctor` 已实现（T0060）；可选 `delivery` flow 节点不做（D0047）。
- **P3**：GitLab 等 provider 适配、PR 预览环境集成；不排期（D0047）。

当前进度：P0–P2 已实现并验收（T0053–T0060）；M36 关闭。P3 不排期。

首个 L 契约建议 scope：

```text
docs/specs/git-workflow.md
capability-groups/core/skills/git-policy/SKILL.md
capability-groups/core/skills/git-workflow/SKILL.md
capability-groups/core/skills/git-master/SKILL.md
src/hnflow_stack/delivery.py
src/hnflow_stack/cli.py
tests/test_delivery.py
tests/test_core_content.py
plugins/dsh/README.md
```

验收：

- 分支从 `dev` 开、PR 回 `dev`；`main` 只接 release/hotfix。
- 模块改动只跑受影响测试；跨模块/公共接口触发集成测试。
- AI review 在人工 review 前；`fail` 阻断；人工 approval 是合并前提。
- 两个 feature 同时存在时，合并串行且第二个必须基于最新 `dev` 重跑。
- `activeBranches: 1` 时单实例项目只能有一个活跃 feature 分支。
- 策略可增删替换步骤和 prompt；非法覆盖被 `validate` 拒绝。
- `git-master` 提交前读策略、用 `hnflow-stack commit`，不再教直接提交受保护分支。

恢复入口：本文 §4.1–§4.10；flow 的取舍看 §4.10。
