---
name: task-loop
description: 开发任务的闭环：判断档位、认领契约、计划、实现、自检、独立复核、写卡与状态流转。用于任何按 .tasks/ 契约执行的工作。
license: MIT
---

# 任务闭环

用在：有一份 `.tasks/T####-*.md` 契约要做完并交人验收。没有契约时先判断是否属于 S 档（规则第 2 条）；S 档若改用户可见面（UI/CLI/公开 API/用户文档/配置迁移），升 M，提交前用 `git diff --name-only` 自查。

## 1. 认领

`grep -l '^status: doing' .tasks/*.md` 有就接手；没有就取 `todo` 里依赖已满足的第一条，改 `doing`、`updated` 改今天。一次只认领一条，除非两条改的文件互不相交。认领时读 `AGENTS.md` 的 `code_review` 与契约的 `kind`/`scope`/`also`/`code_review`/`user_surface`/`change_kind`；项目没有策略字段先问一次（推荐 `skip`），未写 `user_surface` 按 `true`。

## 2. 计划

动文件前在「做完是什么样」写清：改哪些文件、每步怎么验证、退路在哪、本次 `code_review`/`user_surface`/`change_kind` 路由。文件必须落在 `scope`/`also` 内；越界先开新任务或请设计侧补范围，不自行扩 scope。先读 `plan.md` 的活动设计入口与草案 §5/§6；契约是实现依据，草案不是契约。发现方案缺口就停下，把问题写进 `## 阻塞` 交回设计顾问——不要自己补设计。

## 3. 实现

一次一个可验证的改动，改完立刻验证。优先小而集中、修根因。不重构计划外的代码；顺手发现的问题记一行，另开任务。提交/amend 用 `hnflow-stack commit`，它先跑 guard；路径越界、`done` 契约被改或 plan/history 不合规都会被拒绝。

## 4. 自检

`verify` 命令全部实跑并留输出；覆盖负路径（错误输入、缺文件、空目录）；改了行为就确认 spec 说的是同一件事，spec 该改就交回设计顾问；任务对应草案若该转 `implemented`，在卡里写明。按契约字段过策略门：`diff` 是否安排了完整 diff 审核；`user_surface: true` 是否要人验；`user_surface: false` 时先查下游（`task=T0023; grep -rl "depends_on:.*$task" .tasks/`，把 T0023 换成当前任务号），有依赖先人验；`auto_done` 六条件是否全部满足。再跑 `hnflow-stack guard --all` 确认全树一致。

## 5. 独立复核

`verify` 通过不等于完成。用 `subagent` 开**新上下文**，只给它契约、改动文件列表、相关文档路径，按六条挑问题：

1. 是否满足完成定义，而不是只让测试变绿。
2. 有无隐藏行为变更（默认值、错误信息、公开输出）。
3. 新分支有无对应测试，是否只测了 happy path。
4. 有无死代码、重复实现、临时跳过（`skip`/`xfail`/`TODO`）。
5. 文档、契约、代码是否说同一件事；是否把草案当成了契约，草案状态是否该推进。
6. 策略门：`diff` 是否安排人看完整 diff；`skip` 是否被误写成“已审核”；`user_surface: true` 是否人验；`false` 是否查过下游依赖；`auto_done: refactor` 六条件是否全满足。

复核者不改代码；意见要么修掉，要么在契约里写清为什么不修。

## 6. 收尾

1. 写卡（≤8 行，见 `references/project-truth.md` §4）；写明 `code_review`/`user_surface`/`change_kind`、草案状态与是否该 promotion。
2. 逐条核对四条前置。
3. 清掉本次 `.hnflow/tmp/<任务号>/`。
4. 实现完成用 `hnflow-stack commit -m "T####: 实现（待验收）"`，只含本次范围；它先跑 guard 再以 `--no-verify` 提交，不裸 `git commit`、不手写 `--no-verify`；验收只归档，不补实现提交；不 push。
5. 契约 `status: review`，不要自己改 `done`（唯一例外见 §7 的 auto_done）；`review` 可以有多条，按里程碑批量验收。
6. 交付只发卡与建议，不重述 diff。

## 7. 验收后

人说出接受：改 `done`、记一行验收，然后跑 `hnflow-stack archive T####` 写 history、删契约、升 plan；不再补实现提交。批量验收逐条 `archive`，不合并状态。验收退回：回 `doing`，修完提交 `T####: 修复验收问题`，不 amend 旧提交。纯重构若同时满足六条件——不改行为、公开 API、CLI/UI、配置、依赖或迁移、`user_surface: false` 且 `skip`、测试覆盖且未削弱、独立复核确认、项目开关或用户授权、卡记 `accepted_by: policy:refactor`——才自动 `done`；任一条不满足就转批量人验（细则 `docs/designs/review-policy.md` §4.5）。

## 8. 恢复

读契约最后一条记录与 `kind`/`scope` → 读 `plan.md` 的活动设计入口与草案 §5/§6 → 读 `AGENTS.md` 的 `code_review` 与契约策略字段 → `git status` 看未完成的改动 → 跑 `hnflow-stack guard --all` → 不一致先弄清再继续，不盲目重跑。
