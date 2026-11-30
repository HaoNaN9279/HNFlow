# 项目级 Git 工作流规范

现状契约，对应 M36 P0a。设计取舍见 `docs/designs/git-workflow.md`，决策见 ADR-0037。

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
- `dirtyPaths`：`git status --porcelain=v1 -z --untracked-files=all` 的路径（含重命名新路径；无 HEAD 的已暂存文件也包含）
- `modules`：匹配 `modules.*.paths` 的模块，包含 `dependsOn` 闭包；无命中为 `[repo]`
- `steps`、`provider`、`concurrency`
- `blockers`：非 git 仓库、detached HEAD、develop 名称不含 `dev/develop`、配置了 push/pr/ci 但无 remote

`ok` 为 `blockers` 为空。`plan` 不写仓库、不建分支、不调用 provider。

## 本阶段范围

本规范只覆盖策略加载、校验和 `plan`。`branch`、`commit`、`status` 由 T0054 的本地执行器提供；`push`、`pr`、`ci` 在 T0055 实现，`queue` 在 P1，`doctor`/`discover` 在 P2。在此之前不能用本 CLI 执行远端动作。

### branch

`hnflow-stack delivery branch --task T####` 按 plan 的目标分支从 `dev` 创建或恢复；已在目标分支返回 `created:false`、`switched:false`。缺 dev、detached、非 git 报错；无 remote 不阻塞。

### commit

`hnflow-stack delivery commit -m "<message>"` 要求先暂存，复用 `hnflow-stack guard --staged` 与 `hnflow-stack commit`；guard 失败不提交。

### status

`hnflow-stack delivery status --task T####` 只读，输出分支、ahead/behind、dirty、模块；有 `gh` 时附 GitHub PR 状态，没有则为 `null`。

## 与 flow 的边界

`branch/commit/push/PR/CI` 是确定性动作，由 `delivery` runner 执行；flow 只编排 AI review、人工 gate、合并批准。P2 才注册可选 `delivery` 节点。
