---
topic: commit-guard
title: 提交门与任务变更边界
status: implemented
updated: 2026-11-28
related: [ADR-0018, ADR-0019]
---

# 提交门与任务变更边界

## 1. 目标与非目标

目标：让“什么时候能改哪些文件”由代码判定，而不是靠 Agent 自觉。任务契约声明 `kind`/`scope`/`also`；提交前由 `hnflow-stack guard` 检查暂存路径、阶段、frontmatter、`plan.md` 与 `history.md` 的形状。同一套代码服务所有使用 HNFlow 的项目，项目内只放可版本化的 hook 薄壳。

非目标：

- 不新增任务状态或交付阶段；Agent 人设变化由 ADR-0023 管理，不影响 guard 的契约与 scope 校验；`todo/doing/review/blocked/done` 不变。
- 不替代 `hnflow-stack validate` 的能力组校验；guard 只校验工作流文档与变更边界。
- 不承诺防恶意绕过；`--no-verify` 仍可跳过本地 hook。
- 不重写已完成任务的正文，不补造不存在的 `scope`/`kind`。
- 不改 HNFlow 门禁裁决、人工交付、resident 审批由人答的边界。

## 2. 约束与已定决策

- ADR-0004：`docs/specs/` 只写现状契约；ADR-0016：未定稿设计进 `docs/designs/`。
- ADR-0018：`done` 由人定，纯重构 `auto_done: refactor` 是唯一例外；实现完成提交 `T####: 实现（待验收）`。
- ADR-0011：S 档不建契约；M 档 ≤30 行；L 档 ≤50 行并带 `adr`/`depends_on`。
- 工作流必须能装进任意项目：hook 只调用 CLI，不依赖 DSH 插件；CLI 定位失败时明确报错。
- 只迁移已有信息：已有 `change_kind` 的成任务可映射为 `kind`，缺失的 `scope` 不补造；`done` 任务保持宽松校验。

## 3. 方案与取舍

- 方案 A：只加提示词与人工检查——无法阻止验收后改动；被否。
- 方案 B：hook 只装 HNFlow 仓库——其他项目用不上；被否。
- 方案 C：把整套校验代码复制进每个项目——多份代码漂移；被否。
- 方案 D：HNFlow 内一套引擎 + 项目内薄壳 + `core.hooksPath`——采用。
- 方案 E：每次提交由 Agent 运行 `guard`——仍靠自觉；作为 D 的补充，不作为唯一闸门。

## 4. 当前设计

### 4.1 契约字段

M/L 契约新增：

```yaml
kind: feature | fix | docs | refactor | bookkeeping | archive
scope: [plugins/dsh/lib/**, tests/**]
also: [plugins/dsh/README.md]
```

`kind` 必填；`scope` 只对 `doing`/`review` 的 M/L 必填；`also` 是显式例外。`change_kind` 保留给 ADR-0018 的审核策略，值相同；新任务可只写 `kind`，`auto_done: refactor` 时两者任一为 `refactor` 即可。`done` 任务允许缺 `kind`/`scope`，未知键仍拒绝。

### 4.2 阶段矩阵

| 状态 | 允许改 |
| --- | --- |
| `todo` | 不可改 |
| `doing` | `scope`/`also` 内 |
| `review` | `scope`/`also` 内，且只修验收问题 |
| `done` | 不可改；归档由 `archive` 做 |
| 设计阶段 | `docs/designs/`、`docs/decisions/`、`docs/plans/` 入口 |
| 归档 | `history.md` 追加 + 删契约 + plan 升版 |

### 4.3 引擎与薄壳

- `src/hnflow_stack/guard.py`：schema、scope 匹配、phase、plan/history diff、commit message；纯标准库。
- `src/hnflow_stack/hooks.py`：生成/升级 `.githooks/pre-commit`、`commit-msg`；设置 `core.hooksPath`；`status`/`doctor`。
- `src/hnflow_stack/archive.py`：追加 history 行、删契约、升 plan revision。
- `src/hnflow_stack/task_new.py`：生成契约骨架，减少缺标签/多标签。
- 项目内薄壳只做“定位 CLI → 调用 `guard`”；CLI 顺序：`$HNFLOW_STACK` → PATH `hnflow-stack` → `python -m hnflow_stack`。

### 4.4 校验入口

- `hnflow-stack guard --staged`：pre-commit 用；无活动任务拒绝代码提交；路径必须在 `scope/also`；`plan.md` 只在活动任务或归档提交下改且 revision 递增；`history.md` 只允许追加；frontmatter 精确 schema。
- `hnflow-stack guard --all`：`validate` 与 `doctor` 用；校验全部任务/草案，`done` 宽松。
- `hnflow-stack guard --message <file>`：commit-msg 用；`T####:` 必须对应活动任务或归档任务；`small:` 只允许 ≤3 文件且不碰 truth 文档。
- `hnflow-stack archive T####`：读契约，追加 history、删契约、升 plan；不自动 commit。
- `hnflow-stack hooks install|status`：安装/检查薄壳与 `core.hooksPath`；已有自定义 hook 默认拒绝，`--force` 才覆盖。
- `hnflow-stack task new`：按模板生成契约；AI 只填正文与 `scope` 决策。

### 4.5 代码与 AI 分工

| 事项 | 代码 | AI |
| --- | --- | --- |
| frontmatter | `task new` 生成、`guard` 校验 | 选 `kind`、`scope` |
| 路径越界 | `guard` 比对暂存区 | 决定开新任务 |
| plan/history | `archive` 写 | 写目标/待决策文字 |
| 提交信息 | `commit-msg` 校验 | 写摘要 |
| 验收 | 无 | 人做，AI 只提议卡内容 |

### 4.6 迁移

- 已有任务只在有 `change_kind` 时补 `kind`；缺 `scope` 不补造。
- 现有 ADR/spec/design 不改形状；ADR 继续 bullet，spec 继续结构校验。
- 首次安装 hook 后，用 `guard --all` 检查存量；`done` 任务不因缺新字段失败。

## 5. 未决问题

无。实现时若发现某项目没有 `hnflow-stack`，`hooks status` 报错并给出安装命令，不静默跳过。

## 6. 下一步与恢复入口

1. T0029 实现 `guard`/`hooks`/`archive`/`task new`、CLI 接线、测试与 `.githooks`。
2. 同步 `AGENTS.md`、`project-protocol.md`、`project-truth.md`、`metis.md`、`hephaestus.md`、`task-loop`、`design-review`、`plugins/dsh/README.md`。
3. 迁移任务字段与 `docs/specs/commit-guard.md`；跑三套验证并安装仓库 hook。
4. 恢复入口：本文件 §4 与 ADR-0019；实现完成后转 `implemented`。
