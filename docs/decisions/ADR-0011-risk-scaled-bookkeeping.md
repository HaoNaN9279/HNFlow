# ADR-0011 簿记按风险分级，不按频率增长

- 状态：已接受 ｜ 日期：2026-11-26 ｜ 决策者：HaoNaN ｜ 影响：`capability-groups/core/`、`.tasks/`、`docs/`；部分取代 ADR-0001（任务总览与契约字段）、ADR-0009（卡上限）

## 问题

契约与 ADR 的固定形状让每个小改动付约 50 行簿记（契约、任务板、plan 升版、评审卡）。小任务与小决策数量多、频率高时，簿记成本压过改动本身。任务板与契约 frontmatter 重复，已两次漂移；协议还绑死本仓库（`_board.md`、`hnflow-stack` 命令），无法用于其他项目。

## 决策

任务三档由 Agent 判断、人无需感知：S 零文件只提交（`small:` 前缀；碰 `docs/specs`／`ARCHITECTURE.md`／规则／公共接口一律不得判 S）、M 六字段三段落 ≤30 行、L 加 `adr`／`depends_on`／可选 `## 阻塞` ≤50 行。决策两级：台账一行，只有推翻既有、跨模块、须长期遵守的才建 ADR（≤15 行），台账被引用 ≥2 次或被推翻时升级。`plan.md` 的 `revision` 只在里程碑与待决策变化时升，变更记录交给 git。删除 `.tasks/_board.md`，状态查 `grep -l '^status: doing' .tasks/*.md`；已完成任务并入 `docs/plans/history.md` 后删原契约，ADR 不删。读序缩为 `ARCHITECTURE.md` 前 60 行、`plan.md` 前 40 行、当前契约。项目可在 `AGENTS.md` 的「开发协议」节重映射落点，规则不变。

## 代价与被否

- 代价：S 档静默，人可能几个会话看不到契约；删掉的契约要 `git show <commit>:<path>` 取原文。
- 被否：只靠自觉少写（无判据会回弹）、单一 worklog（丢 `doing`／`review` 状态）、自建 `hnflow-stack tasks`（协议不能依赖某仓库 CLI）、ADR 只写一行（推翻式决策需要背景段）。