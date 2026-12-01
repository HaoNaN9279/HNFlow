---
name: git-policy
description: 为项目发现并维护 .hnflow/git.json；分支模型、模块、CI 与 review 配置的采集、校验和迭代。
---

# Git 策略

用于项目接入 HNFlow Git 交付层。目标是让分支、模块、CI、review 由项目策略决定，不写进 core 代码。

## 何时用

- 项目首次接入 `delivery`、漂移检查。
- 增删模块、修改测试/CI、调整 review 提示词。

## 采集

1. 读 `.hnflow/stack.json`、`AGENTS.md`、CI 配置、`CODEOWNERS`、目录结构。
2. 记录主干分支名、集成分支名、保护规则、现有 PR/CI 平台。
3. 列出模块：路径 glob、测试命令、owner、依赖模块。
4. 单实例项目（Unity、单服务、单数据库）设 `concurrency.activeBranches: 1`。

## 边界

- 只提交 `.hnflow/git.json`；不直接改受保护分支设置。
- 策略变更与代码变更走同一 review。
- 机器相关路径、令牌放环境或 `.hnflow/local.json`，不写进策略。

## 落盘与校验

```sh
hnflow-stack delivery discover --json
hnflow-stack delivery validate
hnflow-stack delivery doctor --json
hnflow-stack delivery plan --task T#### --check
```

`validate` 失败先修策略，不用 `--force`。`plan` 的 blockers 逐条处理；没有 `.hnflow/git.json` 时先建最小策略。

## 硬规则

- 不静默补默认 `dev`；没有 dev/develop 先要求创建。
- 未知字段、未知步骤、非法模板不放过。
- 不把 Unity 专用逻辑写进 core；Unity 只是项目模块与 CI 命令。
