# ADR-0021 设计文档提交通道

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`src/hnflow_stack/guard.py`、`src/hnflow_stack/commit.py`、`capability-groups/core/agents/metis.md`、提交门

## 问题

Metis 的「设计定稿提交」用 `docs: <topic> 设计定稿`，但 `guard` 只认 `T####:`/`small:`；设计阶段没有活动 task，设计文档也不在任务 scope。让 Hephaestus 建 docs task 代提交，会把设计簿记混进任务台账。

## 决策

1. 新增 `docs: <topic>` 提交通道，不需要活动任务；只用于设计真相层。
2. 仅允许 `docs/designs/**`、`docs/decisions/**`、`docs/specs/**`、`docs/plans/plan.md`、`ARCHITECTURE.md`；禁止代码、`tests/`、`.tasks/`、`AGENTS.md`、`history.md`、`capability-groups/`、`plugins/`、`tools/`。
3. 暂存必须至少含一份 `docs/designs/*.md`，topic 与其 frontmatter 对应；`plan.md` 改动时 revision 必须递增；设计 schema 仍由 guard 校验。
4. `pre-commit` 对纯设计形状先放行，`commit-msg` 校验 `docs:` 与 topic；代码夹带一律拒绝；Metis 用 `hnflow-stack commit`，不裸 git、不手写 `--no-verify`。
5. 设计提交是本地检查点，不是验收：不改 `done`、不写 history、不替代人验收。

## 代价与被否

新增一种提交形状与白名单要维护；被否：Metis 裸 git/`--no-verify`、Metis 自建 docs task、放宽 `small:` 或允许 `docs:` 夹带代码。
