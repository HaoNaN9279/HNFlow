# 已知缺口（animation 层）

复核：2026-11-25，T0009。`validate` / `resolve` 无告警；本层正文引用的 `Type.Member` 已逐条对源码核对。

## 本层复核结论

无新增文档偏差。两条常驻规则（`animation-logic`、`animation-view`）与按需规则 `playable-limits` 引用的 `PlayableGraph`、`AnimationScriptPlayable`、`ControlRig` 均在源码中；`ControlRig` 引用 `Logic/Graph`，与 `gameplay → animation` 边一致。

## 继承祖先记录，不重复

混合空间无专门类型、`InertializationBlender` 无人引用、Facial 无运行时、Skeleton2D 只取 X 轴——见 `framework/references/known-gaps.md`。

## 使用方式

- Playable 生命周期按 `playable-limits` 的约束写：图只在创建时构建一次，运行时改连接要显式重编译。
- 新发现缺口写回本文件，写明源码路径与判断依据。
