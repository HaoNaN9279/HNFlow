---
id: T0013
title: 评审卡与验收字段
status: done
plan_rev: 13
depends_on: []
adr: [ADR-0009]
verify: ".\.venv\Scripts\python.exe pytest-sandbox.py tests -q；cd plugins/dsh && node test/run.mjs；hnflow-stack --repo . --project . validate"
done_means: 任务、ADR、plan 三类交付都有同一份卡模板可依；契约 frontmatter 有 reviewed_by/reviewed_at 并被 AGENTS.md 与 reference 同时规定；规则第 8 条、task-loop 收尾、design-review、hephaestus 交付格式、两个 README 都指向同一处；两套测试与 validate 全绿
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

# T0013 评审卡与验收字段

## 目标

让验收只需读一张卡：结论、一个决定、2–4 个锚点、一条复现命令、证据、「没有碰什么」。同时给任务契约加 `reviewed_by`/`reviewed_at`，让「谁在何时接受」有落点。

## 步骤

1. `capability-groups/core/references/project-truth.md`：§2 补两个验收字段；§3 补验收后的记录动作；新增 §4 评审卡（任务模板、ADR/plan 形状、四条机械前置、反模式），ADR/读序/改架构顺延为 §5–§7。
2. `capability-groups/core/rules/project-protocol.md`：加第 8 条（交付带评审卡 + 机械前置 + 验收后记 done）。
3. `capability-groups/core/skills/task-loop/SKILL.md`：§6 收尾改为写卡 + 四条前置自检 + 不重述 diff。
4. `capability-groups/core/skills/design-review/SKILL.md`：新增 §6（ADR 表 / plan 卡的形状），交付自检顺延为 §7。
5. `capability-groups/core/agents/hephaestus.md`：交付格式由「四行报告」改为写卡。
6. `AGENTS.md`：任务契约样例加两个字段，正文段补一句「进 review 前必须写卡」。
7. `ARCHITECTURE.md` §3、`plugins/dsh/README.md`：各一句指向评审卡。
8. `docs/decisions/ADR-0009-review-cards.md`；`docs/plans/plan.md` revision 13（M9、Q11、§1 一条、§5 基线 3179B）；`_board.md` 加 T0013。

## 进展日志

- 2026-11-25 按 m02973 方案与 m02975 的三项拍板（A/A/A）落盘；范围含 ADR、plan 与两个技能，未改任何代码。
- 2026-11-25 常驻规则字节 2760 → 3179（第 8 条），§5 基线同步。
- 2026-11-25 自检改正一处不可执行的措辞：机械前置第 2 条原写「`git status` 只剩 `.hnflow/tmp/`」，但 review 时交付本身尚未提交，改为「无与本次交付无关的文件且 tmp 已清」（三处同步：reference §4、`task-loop`、ADR-0009）。
- 2026-11-25 验收后校正锚点行号：§4 因 §3 增一行而下移，锚点由 57 改为 58。

## 阻塞

无。

## 验收记录

## 评审：T0013 评审卡与验收字段

**结论**：任务 / ADR / plan 三类交付从此都附同一张卡（结论、一个决定、锚点、复现、证据、没碰什么），任务契约新增 `reviewed_by`/`reviewed_at`，四条机械前置不满足不许进 `review`。

**你要决定的**：接受 ｜ 退回（指出哪一条不符）—— 建议：接受

**锚点**
1. `capability-groups/core/references/project-truth.md:58` —— §4 评审卡：两种形状、四条前置、五条反模式
2. `capability-groups/core/rules/project-protocol.md:19` —— 第 8 条把「交付带卡」写成常驻约束
3. `capability-groups/core/skills/task-loop/SKILL.md:60` —— 收尾必须写卡、自检四条前置
4. `AGENTS.md:55` —— 契约样例里的 `reviewed_by`/`reviewed_at`

**复现**
- `.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → `109 passed, 3 skipped in 2.33s`
- `cd plugins/dsh && node test/run.mjs` → `# tests 204 / # pass 203 / # fail 0 / # skipped 1`

**证据**
- `hnflow-stack --repo . --project . validate` → `ok / groups: 1 / rules: 2`
- `resolve --json --mode capabilities` → `rules: global.md, project-protocol.md`；`agents: Athena, Daedalus, Hephaestus, Metis`；`skills: 7`；`warnings: 0`
- 常驻规则实测 `1470 + 1709 = 3179` 字节，与 plan §5 基线一致

**没有碰**：`plugins/dsh/lib/**`、`tests/**`、`capability-groups/domain/**`（本次零代码、零新测试）

**风险 / 代价**：常驻规则增 419 字节；卡是写作约定、不是机器校验，漏写只能靠机械前置第 4 条（锚点与 diff 核对）发现。

**若退回（选一个）**
A. 卡模板字段太多 —— 只留「结论 / 一个决定 / 锚点 / 复现」四项
B. 机械前置太严 —— 去掉「`git status` 只剩 tmp」一条
C. 不要 `reviewed_by`/`reviewed_at`，验收记录一行文字即可
- 2026-11-25 人验收：接受，依据：评审卡（plan revision 13）
