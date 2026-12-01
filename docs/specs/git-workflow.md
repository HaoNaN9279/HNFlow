# 项目级 Git 工作流规范

现状契约，对应 M36 P0–P2（策略、plan、本地/远端交付、review gate、discover/doctor）。设计取舍见 `docs/designs/git-workflow.md`，决策见 ADR-0037。

## 策略文件

项目根下 `.hnflow/git.json`。缺失时 `hnflow-stack delivery validate` / `plan` 报 `missing git strategy`，不静默使用默认值。

```json
{
  "version": 1,
  "provider": "git",
  "branches": {
    "main": "main",
    "develop": "dev",
    "feature": "feat/{module}/{task}-{slug}",
    "release": "release/{version}",
    "hotfix": "hotfix/{task}"
  },
  "concurrency": { "activeBranches": 1, "merge": 1 },
  "modules": {
    "api": {
      "paths": ["services/api/**"],
      "tests": ["pytest tests/api"],
      "reviewers": ["api-owner"],
      "dependsOn": []
    }
  },
  "steps": ["preflight", "branch", "commit", "push", "pr", "ci", "ai-review", "human-review", "merge"],
  "stepsConfig": {}
}
```

约束：

- `version` 只支持 `1`；`provider` 取 `github`、`gitlab`、`git`。
- `branches.main` 与 `branches.develop` 必填且不同；`branches.feature` 必须包含 `{module}`、`{task}`、`{slug}`。
- `concurrency.activeBranches` 为正整数，`merge` 只能为 `1`。
- `modules.<name>` 字段只允许 `paths`、`tests`、`reviewers`、`reviewPrompt`、`dependsOn`；`paths` 必填且非空。
- `steps` 只能使用内置步骤：`preflight`、`branch`、`commit`、`push`、`pr`、`ci`、`ai-review`、`human-review`、`merge`；不可重复。
- 未知顶层字段、未知步骤、非法值直接报错，不静默忽略。

## 命令

### `hnflow-stack delivery validate [--root PATH] [--json]`

读取并校验策略；成功输出 `ok` 或 `{ok:true,strategy:...}`。

### `hnflow-stack delivery plan --task T#### [--root PATH] [--json]`

只读。输出：

- `strategyPath`：实际加载的 `.hnflow/git.json` 绝对路径
- `task`：`id/title/status/module/path`
- `branch`：按 `branches.feature` 格式化
- `currentBranch`
- `base`：`branches.develop`
- `dirtyPaths`：`git status --porcelain=v1 -z --untracked-files=all` 的路径（含重命名新路径；无 HEAD 的已暂存文件也包含），排除 `.hnflow/reviews/` 与 `.hnflow/delivery-queue.*` 运行态
- `modules`：匹配 `modules.*.paths` 的模块，包含 `dependsOn` 闭包；无命中为 `[repo]`
- `steps`、`provider`、`concurrency`
- `blockers`：非 git 仓库、detached HEAD、develop 名称不含 `dev/develop`、配置了 push/pr/ci 但无 remote

`ok` 为 `blockers` 为空。`plan` 不写仓库、不建分支、不调用 provider。

## 本阶段范围

本规范覆盖策略加载、`discover`、`validate`、`plan`、`doctor`、`branch/status/commit`、`push/pr/ci`、`review`、`queue`、`test` 与 `worktree`。远端动作只经项目 remote 与 `gh` 适配器。

### discover / doctor

`hnflow-stack delivery discover [--json]` 只读扫描本地分支、CI 入口、`CODEOWNERS`、顶层目录与现有测试入口，输出 `.hnflow/git.json` 草案、证据与 `notes`；不写策略、不建分支、不改受保护设置。缺 `dev/develop` 或 `main` 时只在 `notes` 提示，不静默补分支。

`hnflow-stack delivery doctor [--json]` 校验现有策略与仓库事实：`main`/`develop` 分支缺失、启用 `ci` 但找不到 CI 配置、`stepsConfig` 引用的 prompt 文件缺失均报 `error`；顶层目录未被任一模块 `paths` 覆盖报 `warning`。`stepsConfig.<step>.prompt` 与 `promptFile` 都按仓库相对路径解析。`ok` 为无 `error`；有 `error` 退出 1。只读。

`delivery plan --task T#### --check` 与 `plan` 同样的静态计算，但不输出计划详情，只报 `ok` 或 blocker 并以 1 退出。

### branch

`hnflow-stack delivery branch --task T####` 按 plan 的目标分支从 `dev` 创建或恢复；已有同任务 `feat/` 分支则恢复；已在目标分支返回 `created:false`、`switched:false`。新建分支前统计匹配 `branches.feature` 模板的本地分支，达到 `concurrency.activeBranches` 时拒绝；恢复已有分支不受限。缺 dev、detached、非 git 报错；无 remote 不阻塞。

### commit

`hnflow-stack delivery commit -m "<message>"` 要求先暂存，复用 `hnflow-stack guard --staged` 与 `hnflow-stack commit`；guard 失败不提交。`--json` 时 stdout 只有一行 JSON。

### status

`hnflow-stack delivery status --task T####` 只读，输出分支、ahead/behind、dirty、模块；有 `gh` 时附 GitHub PR 状态，没有则为 `null`；附带当前 head 的 AI review 记录（无则 `null`）；记录损坏时 `review` 为 `null` 且 `reviewError` 给出原因。

### push

`hnflow-stack delivery push --task T####` 只推当前任务分支到 `origin`（无 origin 用第一个 remote），不 force，受保护分支拒绝。缺 remote、非任务分支、受保护分支报错。

### pr

`hnflow-stack delivery pr --task T#### [--title] [--body]` 用 `gh` 对 `base` 创建/更新 PR；正文带 task、模块、verify、ADR。已存在 PR 时更新标题与正文。

### ci

`hnflow-stack delivery ci --task T#### [--timeout 30m]` 只读轮询 PR 的 required checks；失败立即返回 `reason:"failed"`，超时 `reason:"timeout"`，全部通过 `reason:"passed"`，无 required checks 到 deadline 返回 `reason:"no-required-checks"`。超时默认取 `stepsConfig.ci.timeout`，否则 30m。

### review

`hnflow-stack delivery review record --task T#### --file <json>` 把 AI 复核结果写到 `.hnflow/reviews/<task>-<head>.json`，记录 `task/branch/head/recordedAt/verdict/findings/evidence`。`verdict` 只接受 `pass|concern|fail`；`findings[].severity` 只接受 `high|medium|low`，`line` 为正整数；`concern`/`fail` 至少一条 finding。非任务分支、plan 有 blocker、工作区不干净、同 head 已有记录、文件非法均拒绝。

`hnflow-stack delivery review check --task T#### [--require-human]` 只读校验当前 head 的记录：当前 head 无记录但存在该 task 的旧记录时为 `stale-review`，完全没有为 `missing-review`；记录损坏为 `invalid-review`；`fail` 为 `review-failed`；`concern` 未获人工批准为 `concern-needs-human`；当前不在任务分支为 `not-on-task-branch`。人工批准按实际当前分支查 PR。加 `--require-human` 时还要求 PR `reviewDecision === APPROVED`，缺 PR/权限为 `human-review-unavailable`，未批准为 `human-review-required`。存在 blocker 退出 1。

AI review 记录是本机状态，不提交；`fail` 阻断，`concern` 可由人工批准放行，`pass` 不替代人工 review。

### queue

`hnflow-stack delivery queue acquire --task T#### [--minutes 30]` 要求 plan 无 blocker、当前在任务分支；用 `.hnflow/delivery-queue.lock` 的 OS 级 advisory lock 串行化租约读写，崩溃自动释放，原子替换 `.hnflow/delivery-queue.json`，忙碌时报 `queue-busy: <task>`，过期或非法租约可回收。`queue status` 只读返回 `held/expired/lease`，非法租约同时带 `invalid`；`queue release --task` 只允许租约持有者释放，无租约报 `queue-empty`，坏租约报 `queue-invalid`，他人持有报 `queue-not-owner`。

`hnflow-stack delivery queue check --task T#### [--require-human]` 要求当前任务持有未过期租约（`queue-empty`/`queue-expired`/`queue-not-owner`），并汇总 plan/review 的 blocker；分支落后 `base` 时追加 `branch-behind-<base>:<n>`。只读，不合并。租约文件、锁文件与 `.hnflow/reviews/` 属于运行态，不进入 `plan` 的 `dirtyPaths`，也不得提交。

### test

`hnflow-stack delivery test --task T#### [--timeout 600] [--json]` 按当前改动路径匹配模块，连同这些模块的 `dependsOn` 依赖与依赖它们的模块，依次执行各模块的 `tests` 命令。命令在仓库根执行；任一命令非零或超时即停止，退出 1；stdout/stderr 写入临时文件，超时会终止进程组（Windows CTRL_BREAK、POSIX SIGKILL），最多等 2s，必要时再 kill 并等 1s；命令有界返回，脱离进程组的子进程可能残留。`--json` 输出 `modules`、`results[{module,command,code,durationMs,output}]`；无改动路径时附 `reason: "no-changes"`。命令里的 `{python}` 会替换为项目 `.venv` 的解释器；没有 `.venv` 时用运行 CLI 的解释器。不推远端、不改分支、不写账本。

### worktree

`hnflow-stack delivery worktree create --task T####` 在仓库同级 `<repo>-wt/<task>` 创建任务分支的 worktree；分支不存在时从 `base` 新建，已存在则直接挂载。已存在同分支 worktree 时复用并返回 `created:false`，不复制仓库。`delivery worktree list` 解析 `git worktree list --porcelain`，返回 path/branch/head。`delivery worktree remove --task T####` 只删除该任务分支的 worktree，脏工作区由 git 拒绝，随后 `worktree prune`。命令不合并、不改任务状态，也不管理端口/数据库隔离。

## 与 flow 的边界

`branch/commit/push/PR/CI` 是确定性动作，由 `delivery` runner 执行；flow 只编排 AI review、人工 gate、合并批准。P2 才注册可选 `delivery` 节点。
