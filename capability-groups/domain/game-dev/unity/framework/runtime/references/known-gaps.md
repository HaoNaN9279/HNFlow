# 已知缺口（runtime 层）

复核：2026-11-25，T0009。`validate` / `resolve` 无告警；本层正文引用的 `Type.Member` 已逐条对源码核对。

## 本层文档修正

| 原写法 | 实际 | 位置 |
|---|---|---|
| `ControllerManager.AddUnit` / `RemoveUnit` | 单元挂载在 `Model.AddUnit` / `RemoveUnit`；`ControllerManager` 只有 `RegisterController` / `UnregisterController` | `references/runtime-api.md` |
| `Model.Value` / `SetValue(T)` / `OnValueChanged` | 成员在 `SyncedModel<T>` 上，`Model` 本身只有单元挂载 | `references/runtime-api.md` |

## 继承祖先记录，不重复

物理 `Step()` 空实现、存储无默认实现、MVC 单元五方法必实现、`PropertyBinder` 只有抽象、`HNFixedPoint` 无算术运算——见 `framework/references/known-gaps.md`。

## 使用方式

- 改本层内容前先读祖先 `known-gaps.md`，避免把祖先缺口当成本层能力。
- 新发现缺口写回本文件，写明源码路径与判断依据。
