# 任务闭环细节

主文件 `SKILL.md` 只留每个任务都会走的路径；本文件放低频档位、审核路由与模板。

## S 档自查

S 档：单会话内完成、≤3 个文件、不碰 `docs/specs`/`ARCHITECTURE.md`/规则/公共接口、不改用户可见面
（UI/CLI/公开 API/用户文档/配置迁移）、不需人拍板。提交前用 `git diff --name-only` 自查；
碰到可见面升 M。

## 契约模板

```yaml
---
id: T0014
title: 一句话标题
status: doing        # todo | doing | blocked | review | done
kind: feature        # feature | fix | docs | refactor | bookkeeping | archive
scope:               # 本任务允许改的路径/glob
  - src/hnflow_stack/**
  - tests/**
updated: 2026-11-26
verify: "实际执行的命令"
done_means: 可判定的完成标准
---
```

正文三段：做什么 / 做完是什么样 / 验收。M/L 契约可加 `also`（临时例外）、`adr`、`depends_on`、
`code_review`（仅当与项目默认不同）、`user_surface`、`change_kind`、`auto_done`，含义见
`docs/designs/review-policy.md` §4；未写 `user_surface` 按 `true` 处理。`kind` 与 `scope` 是活动任务的
必填项，由 `guard` 检查。

L 档（改架构或公共契约）另加 `adr`、`depends_on` 与可选 `## 阻塞`，契约 ≤50 行。M 档 ≤30 行。

## 评审卡

`review` 前写 ≤8 行卡：结论、看这三处、复现、没碰、建议；并写明 `code_review`/`user_surface`/
`change_kind`。`review` 可以有多条，按里程碑批量人验。实现完成即提交 `T####: 实现（待验收）`，
验收只归档；`done` 由人定。

## 审核路由

项目在 `AGENTS.md` 写 `code_review: skip | diff`（默认 `skip`）。task 默认继承，只有用户为当前 task
明确要求才覆盖。`diff` 模式人要能看本次完整 diff；`skip` 模式不得把“没看 diff”写成“已审核”。
`user_surface: true` 必须人验；`false` 且无下游依赖可继续、里程碑批量。查下游：

```sh
task=T0023; grep -rl "depends_on:.*$task" .tasks/
```

## 纯重构 auto_done

只有同时满足六条才可自动 `done`：

1. 不改行为；
2. 不改公开 API；
3. 不改 CLI/UI；
4. 不改配置、依赖或迁移；
5. `user_surface: false` 且 `code_review: skip`；
6. 测试覆盖且未削弱，独立复核确认，项目开关或用户授权，卡记
   `accepted_by: policy:refactor`。

任一条不满足就转批量人验（细则 `docs/designs/review-policy.md` §4.5）。
