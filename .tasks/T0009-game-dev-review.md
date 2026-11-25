---
id: T0009
title: Unity 框架能力组逐层复核
status: done
plan_rev: 10
depends_on: []
adr: [ADR-0004]
verify: "hnflow-stack validate；逐层 hnflow-stack --project <激活项目> resolve --json --mode capabilities；Type.Member 引用对框架仓库逐条核对"
done_means: 七层按 P0→P2 复核完，缺口写进各层 references/known-gaps.md，四条完成标准逐层有记录
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

按 `docs/plans/plan.md` M7 的四条完成标准，逐层复核 `game-dev/unity/framework` 七层内容：`framework`、`runtime`、`assets`、`gameplay`、`presentation`、`animation`、`network`。

## 步骤

1. 顺序：P0（`framework`、`runtime`）→ P1（`assets`、`gameplay`）→ P2（`presentation`、`animation`、`network`）。
2. 每层逐条过四条标准：`validate` 无错且 `resolve` 无告警；删掉该子层后祖先与兄弟层仍自洽；仅凭该层与祖先能完成声明的使用者任务；引用的类型/方法在框架仓库存在且签名一致。
3. 缺口就地写进该层 `references/known-gaps.md`（未实现 / 半实现 / 文档与代码不一致），不新建占位组。
4. 复核结果追加到本任务「验收记录」，按层一行。
5. 如需改规范（层级、边、常驻/按需划分），先改 `docs/specs/game-dev-unity-framework.md`，再改内容。

## 进展日志

- 2026-11-25：框架仓库定位为 `D:\workspace\HNUnityFramework`（`com.hn.framework` 1.0.0）；建 7 个临时激活项目，逐层跑 `resolve --json --mode capabilities`，全部 `warnings: 0`。
- 2026-11-25：写核对脚本扫各层 `rules/`、`references/`、`skills/` 里的 `` `Type.Member` `` 引用，对 1290 个框架类型索引逐条比对成员名，发现 6 处文档与源码不符，已改。
- 2026-11-25：按「子组目录里出现 `group.json` 即视为子层」切分本层文件后，逐层 grep 兄弟层与小写层名，零交叉引用。
- 2026-11-25：补 `runtime`、`assets`、`gameplay`、`presentation`、`animation`、`network` 六份 `references/known-gaps.md`；`framework` 已有同名文件，未改。

## 阻塞

无。

## 验收记录

| 层 | validate/resolve | 兄弟层交叉引用 | 类型/方法核对 | 结论 |
|---|---|---|---|---|
| `framework` | ok / 0 告警 | 0 | 全部命中 | 通过；缺口见其 `known-gaps.md` |
| `runtime` | ok / 0 告警 | 0 | 2 处修正（`ControllerManager.AddUnit`→`Model.AddUnit`、`Model.Value`→`SyncedModel<T>`） | 通过 |
| `assets` | ok / 0 告警 | 0 | 全部命中 | 通过 |
| `gameplay` | ok / 0 告警 | 0 | 3 处修正（`GameplayTagManager.Load`、`GraphData.Serialize`、`AttributeSet.Freeze`） | 通过 |
| `presentation` | ok / 0 告警 | 0 | 全部命中；`Blocker` 是 `InputManager.Blocker` 属性 | 通过 |
| `animation` | ok / 0 告警 | 0 | 全部命中 | 通过 |
| `network` | ok / 0 告警 | 0 | 全部命中 | 通过 |

- `hnflow-stack validate` → `ok / groups: 1 / rules: 2`。
- 注入规模复核：`animation` 激活后 9 条常驻正文、7 条按需摘要行；每层自身规则 2–4 条、常驻 ≤2 条，符合规范 §2.4/§2.5。
- 规范同步：`docs/specs/game-dev-unity-framework.md` §2.4 由「其余 5 条」改为「其余 7 条」并列出规则名。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 10）
