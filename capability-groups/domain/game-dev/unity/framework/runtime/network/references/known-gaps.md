# 已知缺口（network 层）

复核：2026-11-25，T0009。`validate` / `resolve` 无告警；本层正文引用的 `Type.Member` 已逐条对源码核对。

## 本层复核结论

无新增文档偏差。`FrameSyncManager`、`LockstepManager`、`HybridCLR` 相关引用均可解析；`rules/network.md` 与 `rules/hotfix.md` 的分工（常驻/按需）与 `gameplay` 无交叉引用。

## 继承祖先记录，不重复

FishNet 为 Vendor 三方源码、网络预测无 Unity 传输适配、`HybridCLRAdapter` 与 `LuaModManager` 需项目自建——见 `framework/references/known-gaps.md`。

## 使用方式

- 与 `assets` 层互为兄弟：联网不需要配置表，加载资源不需要联网；跨两者的事务在项目侧编排。
- 新发现缺口写回本文件，写明源码路径与判断依据。
