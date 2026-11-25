# ADR-0009 评审卡与验收字段

- 状态：已接受
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：`capability-groups/core/`、`AGENTS.md`、`plugins/dsh/README.md`
- 部分取代：卡的上限（40 行→8 行）与落点位置由 ADR-0011 收紧；其余条款仍有效。

## 背景

任务进 `review` 后只有四行报告（改了什么 / verify 输出 / 复核结论 / 下一步）。人仍需自己开 diff、找文件、判断范围；ADR 与 plan revision 也有同样的问题——读者要自己找出「我到底要拍哪一个板」。

验收是人必须做的动作，其余思考与寻找都应被去掉。

## 决策

1. 任务、ADR、plan revision 三类交付统一附「评审卡」，形状写在 `capability-groups/core/references/project-truth.md` §4。
2. 任务卡落在契约「验收记录」段顶部；ADR 与 plan 卡落在文档末尾 `## 评审` 节。
3. 卡给「建议接受 / 建议退回」，但必须附 `verify` 证据；建议不构成验收。
4. 四条机械前置不满足不许进 `review`：`verify` 实跑、`git status` 无与本次交付无关的文件且 tmp 已清、契约 `verify`/`done_means`/`plan_rev`/`adr` 非空、锚点与「没有碰」可核对。
5. 任务契约 frontmatter 增 `reviewed_by` / `reviewed_at`；人说出「接受」后由 Agent 填写，`done` 仍只能由人决定。
6. 卡上限 40 行、锚点 2–4 个；只给可勾选选项，不出现开放问题。

## 后果

- 每次交付多写一张 20–40 行的卡，换取人 2 分钟内可决策。
- 卡可能与实现偏离；靠机械前置第 4 条（锚点与 `git diff --name-only` 核对）约束。
- 被否掉的替代：
  - 只在会话里给结论——跨会话即丢，违反「真相在仓库里」。
  - 独立 `review.md` 文件——多一份需要同步的生命周期。
  - 用工具自动生成卡——卡的价值是「人读得懂」，自动生成会退化成 diff 摘要。
  - 不设机械前置——「建议接受」可能建立在没跑过的验证上。
