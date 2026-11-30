# ADR-0037 项目级 Git 工作流

- 状态：已接受 ｜ 日期：2026-11-30 ｜ 决策者：HaoNaN ｜ 影响：`src/hnflow_stack/delivery.py`、`src/hnflow_stack/cli.py`、`capability-groups/core/skills/{git-policy,git-workflow,git-master}/SKILL.md`、`tests/test_delivery.py`、`tests/test_core_content.py`、`plugins/dsh/README.md`、M36
- 落点：`docs/designs/git-workflow.md`
- 关联：ADR-0019（提交门）、ADR-0021（设计提交通道）、ADR-0027（复核批量）、ADR-0036（Zeus task 策略）

## 决策

1. **分支模型**：`main/master` 只接 `release/*` 与 `hotfix/*`；`dev/develop` 是集成分支；feature/fix 从 `dev` 开出并 PR 回 `dev`；hotfix 从 `main` 出、合并后 backport `dev`。没有 `dev` 的项目先创建，不允许静默 feature→main。
2. **模块感知**：项目策略声明模块路径、测试、reviewer、依赖与 review 提示词；task 记 `module`；CI 只跑受影响模块，跨模块/公共接口触发依赖模块与集成测试。不采用长生命周期模块分支。
3. **策略与执行分离**：项目级 `.hnflow/git.json` 描述步骤、模块、分层与提示词；机器路径放 `.hnflow/local.json`；确定性 `delivery` runner 执行 branch/commit/push/PR/CI/队列；AI 只做 review 与解释。
4. **Review**：AI review 先跑，使用项目/模块提示词，输出 `pass|concern|fail`；`fail` 阻断。人工 review 必须后跑并批准；AI 不合并、不替代 approval。task 复核与 PR AI review 共用一次结果。
5. **多 feature**：feature 用 worktree 隔离；`concurrency.activeBranches` 限制同时活跃数；合并到 `dev` 串行；每次 `dev` 前进后其余 PR 必须更新并重跑 CI。平台 merge queue 优先，否则 `delivery queue`。
6. **单实例项目**：不设专用模式；需要串行时项目把 `activeBranches` 设为 1，CI 并发由项目 CI 配置。Unity 插件的链接、导入、batchmode 测试属于项目脚本/`ci.checks`，HNFlow 不单独建模。
7. **AI 策略流程**：`git-policy` 技能 + `delivery discover/validate/doctor`；AI 生成策略草案，人批准，策略本身走 PR/review。不做策略→flow 编译器。
8. **flow 边界**：flow 只做 review/gate/设计 gate；branch/commit/push/PR/CI/合并队列由 runner 做；P2 才提供可选 `delivery` flow 节点。

## 代价与被否

- 代价：单实例项目吞吐受串行限制；模块配置缺失会漏跑测试；AI review 不能替代人工；多 worktree 增加本地端口/数据库管理成本；Unity 的链接与导入仍要项目自己写。
- 被否：全流程 flow（无确定性 git 节点、token 高）；core 写死 GitHub；长生命周期模块分支；为每个分支复制完整仓库；自动合并；策略→flow 编译器；用 `agent` 节点执行 shell；Unity 专用 profile/host 锁。
