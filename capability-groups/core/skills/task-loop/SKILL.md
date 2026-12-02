---
name: task-loop
description: 开发任务的闭环：判断档位、认领契约、计划、实现、自检、独立复核、写卡与状态流转。用于任何按 .tasks/ 契约执行的工作。
license: MIT
---
# 任务闭环

用在：有一份 `.tasks/T####-*.md` 契约要做完并交人验收。没有契约时先按 `references/task-loop-advanced.md` 的 S 档自查；S 档改用户可见面就升 M。契约模板也在该文件。
## 1. 认领

`grep -l '^status: doing' .tasks/*.md` 有就接手；没有就取 `todo` 里依赖已满足的第一条，改 `doing`、`updated` 改今天。一次只认领一条，除非两条改的文件互不相交。认领时读 `AGENTS.md` 的 `code_review` 与契约的 `kind`/`scope`/`also`/`user_surface`/`change_kind`；项目没有策略字段先问一次（推荐 `skip`），未写 `user_surface` 按 `true`。
## 2. 计划

动文件前在「做完是什么样」写清：改哪些文件、每步怎么验证、退路在哪、本次 `code_review`/`user_surface`/`change_kind` 路由。文件必须落在 `scope`/`also` 内；越界先开新任务或请设计侧补范围，不自行扩 scope。先读 `hnflow-stack brief` 给出的活动设计入口与草案 §5/§6；契约是实现依据，草案不是契约。证据表明设计前提不成立时，停下，在契约写 `## 设计变更请求`（模板见 advanced）、frontmatter 改 `blocked` + `blocked_on: design`，用 `hnflow-stack commit -m "T####: 设计变更请求"` 只提交该契约，交回设计顾问；不改设计、不继续按错误前提写。
## 3. 实现

一次一个可验证的改动，改完立刻验证。优先小而集中、修根因。不重构计划外的代码；顺手发现的问题记一行，另开任务。提交/amend 用 `hnflow-stack commit`，它先跑 guard；路径越界、`done` 契约被改或 plan/history 不合规都会被拒绝。
## 4. 自检

`verify` 命令全部实跑并留输出；覆盖负路径（错误输入、缺文件、空目录）；改了行为就确认 spec 说的是同一件事，spec 该改就交回设计顾问；任务对应草案若该转 `implemented`，在卡里写明。按契约字段过策略门（`diff` 不只看三处锚点，`skip` 不得写成已审核），细则见 `references/task-loop-advanced.md` 的「审核路由」。再跑 `hnflow-stack guard --all` 确认全树一致。
## 5. 独立复核

`verify` 通过不等于完成。默认写卡、提交、转 `review`，不立刻开 subagent；用户要求或里程碑收尾时，用 `subagent` 按 `capability-groups/core/agents/argus.md` 开**新上下文**做批量复核，批次之间不共享上下文。

- 2 条以上成批，单条按原流程；不设条数上限，输入合计 ≤40k token、diff ≤600 行，超出拆批。L 任务单审；按依赖排序，同文件任务相邻并查交叉影响，冲突拆开。
- 同一设计 §5/§6 只在批首给一次；每 task 只给契约 `done_means`/`scope`/`kind`/`user_surface`/`change_kind`、提交范围、`verify` 摘要（≤20 行，完整日志给路径）；reviewer 用 `git diff <range> -- <files>` 自读 diff，>300 行只给分文件 `--stat` 与可疑文件。
- reviewer 不改代码/契约/设计；逐 task 给 `PASS`/`FAIL(code)`/`FAIL(design)`/`CONCERN(design)` 与 ≤3 条证据（合计 ≤120 字），写入 `.tasks/T####.review.json`，禁止“整批通过”；Hephaestus 只按该文件的 verdict 改状态：`FAIL(code)` 退 `doing`，`FAIL(design)` 退 `blocked` 由 Hephaestus 写请求，`CONCERN(design)` 留 `review`；跨 task 问题单独 ≤3 条。任一 `FAIL` 只退回该 task，其余留 `review`。
- 清单：完成定义；隐藏行为变更；新分支测试；死代码/跳过；文档与代码一致；策略门（`diff` 人看、`skip` 不写成已审核、`user_surface` 人验、下游依赖、`auto_done` 六条件）。
- 复核意见要么修掉，要么在该 task 契约写清为什么不修；契约/卡记 `复核批次: YYYY-MM-DD-N`。L 档、`auto_done` 与模板见 `references/task-loop-advanced.md`。
## 6. 收尾

1. 写卡（≤8 行，见 `references/project-truth.md` §4）；写明 `code_review`/`user_surface`/`change_kind`、草案状态与是否该 promotion。
2. 逐条核对四条前置；清掉本次 `.hnflow/tmp/<任务号>/`。
3. 实现完成用 `hnflow-stack commit -m "T####: 实现（待验收）"`，只含本次范围；它先跑 guard 再以 `--no-verify` 提交，不裸 `git commit`、不手写 `--no-verify`；验收只归档，不补实现提交；不 push。
4. 契约 `status: review`，不要自己改 `done`（唯一例外见 §7 的 auto_done）；`review` 可以有多条，按里程碑批量验收。
5. 交付只发卡与建议，不重述 diff。
## 7. 验收后

人说出接受：改 `done`、记一行验收，然后跑 `hnflow-stack archive T####` 写 history、删契约、升 plan；不再补实现提交。批量验收逐条 `archive`，不合并状态。验收退回：回 `doing`，修完提交 `T####: 修复验收问题`，不 amend 旧提交。纯重构的 `auto_done` 六条件见 `references/task-loop-advanced.md`；任一条不满足就转批量人验。
## 8. 恢复

先跑 `hnflow-stack brief`；读契约最后一条记录与 `kind`/`scope` → 读 brief 指向的活动设计与草案 §5/§6 → 读 `AGENTS.md` 的 `code_review` 与契约策略字段 → `git status` 看未完成的改动 → 跑 `hnflow-stack guard --all` → 不一致先弄清再继续，不盲目重跑。
