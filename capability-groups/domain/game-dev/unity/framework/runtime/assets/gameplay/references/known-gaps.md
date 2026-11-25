# 已知缺口（gameplay 层）

复核：2026-11-25，T0009。`validate` / `resolve` 无告警；本层正文引用的 `Type.Member` 已逐条对源码核对。

## 本层文档修正

| 原写法 | 实际 | 位置 |
|---|---|---|
| `GameplayTagManager.Load` | `GameplayTagManager.LoadFromDefinitions(IList<GameplayTagDefinition>)` | `references/gameplay-api.md` |
| `GraphData.Serialize` | `GraphDataSerializer.Serialize(GraphData)`（静态）；反序列化 `Deserialize(byte[], string typeName = null)` | `references/gameplay-api.md` |
| `AttributeSet.Freeze` → `Initialize` → `Apply` | `Freeze()` 在 `AttributeTypeManager` 上；`AttributeSet.InitializeFromDefinitions(...)` 初始化集合；逐帧走 `BuffSystem.Tick(dt, set)` | `references/gameplay-api.md`、`rules/combat.md` |

## 继承祖先记录，不重复

`EntityManager` 不建视图、`CreateView` 的 `entityId` 恒 0、`ClaimQuest` 先发奖后校验、背包不读 `MaxStack`、`AbilitySystem` 缺标签门禁——见 `framework/references/known-gaps.md`。

## 使用方式

- 图相关代码：`AddEdge` 不校验端点，进运行时前必须自己跑 `Validate`。
- 战斗数值：先冻结 `AttributeTypeManager` 再初始化 `AttributeSet`，顺序反了匹配机制不生效。
- 新发现缺口写回本文件，写明源码路径与判断依据。
