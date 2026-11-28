# 项目真相层

「文档是唯一真相」的落点与写法。协议见 `../rules/project-protocol.md`。

## 1. 落点

| 事实 | 默认落点 |
| --- | --- |
| 系统现在是什么样 | `ARCHITECTURE.md` |
| 要做什么、到哪一步 | `docs/plans/plan.md`（`revision`）；只写计划，不写设计细节 |
| 未定稿的设计 | `docs/designs/<topic>.md`（草案，见 §8；不是现状契约） |
| 为什么这样定 | `docs/decisions/log.md` 一行；需长期遵守的写 `ADR-NNNN-*.md` |
| 契约与规范（可被代码证伪） | `docs/specs/*.md` |
| 进行中的任务 | `.tasks/T####-*.md` |
| 已完成的任务 | `docs/plans/history.md` 一行 |
| 用户/团队长期约定 | `AGENTS.md`（人写） |

项目布局不同时，在 `AGENTS.md` 的 `## 开发协议` 节写一张「本项目的落点」表替换上表；只映射位置，规则不变。没有落点的事实先问人，不新建目录。

## 2. 任务契约

默认 M 档；改架构或公共契约的用 L 档。可选字段只在有值时出现。

```yaml
---
id: T0014
title: 一句话标题
status: doing          # todo | doing | blocked | review | done
kind: feature          # feature | fix | docs | refactor | bookkeeping | archive
scope:                 # 活动任务必填：允许改的路径/glob
  - src/hnflow_stack/**
  - tests/**
also: []               # 可选：一次性例外路径
verify: "能跑出结果的命令"
done_means: 可判定的完成标准
updated: 2026-11-26
---
```

L 档另加 `adr: [ADR-0011]`、`depends_on: [T0012]`。正文三段，上限 M 30 行、L 50 行：`## 做什么`（一句话目标与动机）／`## 做完是什么样`（改了哪些文件、verify 输出、顺手发现）／`## 验收`（卡见 §4）。阻塞时加 `## 阻塞`：卡在哪、需要谁定什么；解除后回 `todo`。

按 ADR-0018，M/L 契约可加 `code_review`（仅当与项目默认不同）、`user_surface`、`change_kind`、`auto_done: refactor`；未写 `user_surface` 按 `true` 处理。字段含义与路由见 `docs/designs/review-policy.md` §4。`kind` 与 `scope` 是活动任务的必填项，`done` 任务不补写；`also` 是显式例外，不能替代 scope 扩张。

## 3. 状态机

```
todo → doing → review → done
         ↘ blocked ↗
```

同一时刻只有一个 `doing`；`review` 是「实现完成，等人验收」，可以有多条，用于里程碑批量验收；批量通过时逐条改 `done`，不合并任务状态。只有人能定 `done`；唯一例外是纯重构 `auto_done: refactor`（ADR-0018）。下游依赖指其他 `.tasks/` 契约的 `depends_on` 含本任务 id；用 `task=T0023; grep -rl "depends_on:.*$task" .tasks/` 查（把 T0023 换成当前任务号），有依赖先人验，无依赖才批量。依赖已满足：`depends_on` 中每个任务都已是 `review` 或 `done`（实现完成），不是 `todo`/`doing`/`blocked`。查状态不靠总览文件：`grep -l '^status: doing' .tasks/*.md`；没有就取 `todo` 里依赖已满足的第一条。改状态只改契约一处。

## 4. 评审卡

进 `review` 前写在「验收」段，≤8 行：

```markdown
**结论**：现在是什么样。
**看这三处**：`a.js:12`、`b.md:40`、`c.py:7`
**复现**：`命令` → 结果
**没碰**：两个相邻模块
**建议**：接受（证据：verify 输出）／退回请指出哪一行
```

卡里写明 `code_review`/`user_surface`/`change_kind`；`diff` 模式人看本次完整 diff，不是只看三处锚点；`skip` 模式不得把“没看 diff”写成“已审核”；批量验收时卡与测试证据一起看。

四条前置，任一不满足不许进 `review`：`verify` 实跑且输出已进卡；工作树无与本次无关的文件；锚点都能打开命中；「没碰」与 `git diff --name-only` 一致。

`done` 默认由人定，唯一例外是 `docs/designs/review-policy.md` §4.5 的 auto_done；没有证据的建议视为无效；`skip` 模式不要求人看 diff，`diff` 模式给完整 diff、不替人看；范围不隐藏。

## 5. 决策

台账一行，不建文件：`| D0012 | 2026-11-26 | 决策一句话 | 为什么 | 影响 T0014 |`。

只在三种情况下建 ADR：推翻既有决策、跨模块约定、未来读者必须遵守的约束；被引用 ≥2 次或被推翻的台账条目升级为 ADR，台账里标 `promoted to ADR-NNNN`。ADR 上限 15 行：标题、`状态/日期/影响`、问题、决策、代价与被否。推翻旧决策时新开一份，旧文件头加 `Superseded by ADR-NNNN`。实现细节与可回滚的取舍不进 ADR。

## 6. 恢复读序

1. `AGENTS.md`（宿主自动注入）。
2. `ARCHITECTURE.md` 前 60 行：速览够开工，改到哪节读哪节。
3. `docs/plans/plan.md` 前 40 行：目标、当前里程碑、待决策、进行中的设计入口。
4. 有活动设计就读 `docs/designs/<topic>.md` 的 §5/§6：未决问题与下一步。
5. `grep -l '^status: doing' .tasks/*.md`，有就打开那份契约；没有就读 `docs/decisions/log.md` 与 `todo`。

事实互相矛盾时先问人，不擅自改文档去对齐代码。

## 7. 改架构

读现状（代码 + `ARCHITECTURE.md` + 相关 spec）→ 未定稿方案先写 `docs/designs/` 草案 → 说影响面（作废／重写／只改文档）→ 给迁移与回退（分几步、每步怎么验证）→ 开 ADR 并给旧 ADR 标 `Superseded by` → `plan.md` 升 `revision` 并列受影响任务 → 等人确认后才动代码。

## 8. 设计草案

未定稿的设计细节写 `docs/designs/<topic>.md`：小写 kebab，不加日期/版本。只在子设计有独立生命周期时用 `docs/designs/<topic>/`（`README.md` 索引 + `<subtopic>.md`），最多两层，不按日期/版本分目录。

frontmatter 五字段：`topic`、`title`、`status`、`updated`、`related`。`status`：`draft`（访谈/起草）→ `proposed`（方案待批）→ `decided`（已拍板，可拆任务）→ `implemented`（现状已接管）；不再适用用 `superseded`，文首写指向。前三种为活动草案，必须被 `plan.md` 的「进行中的设计」链接。

正文固定六节：目标与非目标／约束与已定决策／方案与取舍／当前设计／未决问题（谁定、何时定）／下一步与恢复入口。每节写能让新会话续做的信息；未决项不留空。

生命周期：方案经用户同意后草案改 `decided`，任务契约是实现依据；实现完成、spec 或 `ARCHITECTURE.md` 更新后草案改 `implemented`，只留结论与链接。草案不是现状契约，不能作为代码验收依据；状态变化不升 `plan.md` 的 `revision`。

工作流不绑定会话：决定、未决问题、下一步都写回草案、契约或决策层；不在会话里留只有当场能看懂的待办。

## 9. 提交门

- 活动任务的 `kind`/`scope`/`also` 与暂存文件由 `hnflow-stack guard --staged` 校验；无 CLI 时提交会被 `.githooks` 拒绝。
- 规则：没有活动任务拒绝代码提交；暂存路径必须在 `scope`/`also`；`done` 契约不可改（`kind` 一次性迁移除外）；`plan.md` 只允许活动任务、归档提交或 `docs:` 设计提交改，且 `revision` 递增；`history.md` 只允许追加；提交信息 `T####:` 对应活动/归档任务，`small:` 只允许 ≤3 文件。
- 设计文档定稿可用 `docs: <topic>` 提交，不需要活动任务：只允许 `docs/designs/**`、`docs/decisions/**`、`docs/specs/**`、`docs/plans/plan.md`、`ARCHITECTURE.md`，至少一份设计文件，`<topic>` 与设计 frontmatter 一致；代码、`tests/`、`.tasks/`、`AGENTS.md`、`history.md`、能力组与插件不能夹带。它只是本地检查点，不改 `done`、不写 history、不替代人验收。
- `hnflow-stack guard --all` 做全树检查，`hnflow-stack doctor` 同时查 hook 与全树；提交/amend 用 `hnflow-stack commit`（`--amend` 复用 HEAD 信息），它先跑 guard 再以 `--no-verify` 提交；`hnflow-stack archive T####` 写 history、删契约、升 plan；`hnflow-stack task new` 生成契约骨架。
- hook 是防误改，不是安全边界：手写 `--no-verify` 能绕过，绕过视为流程违规；工作流提交/amend 一律用 `hnflow-stack commit`。接口见 `docs/specs/commit-guard.md`。
