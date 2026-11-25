# 已知缺口（assets 层）

复核：2026-11-25，T0009。`validate` / `resolve` 无告警；本层正文引用的 `Type.Member` 已逐条对源码核对。

## 本层复核结论

无新增文档偏差。本层两条规则（`assets` 常驻、`data` 按需）与三个技能（`load-release-asset`、`localize-text`、`sheet-authoring`）引用的类型与方法全部存在于 `Runtime/HN.Framework.Core/Capability/Asset/`、`Runtime/HN.Framework.Unity/Capability/Asset/`、`Capability/Localization/`。

## 继承祖先记录，不重复

资源加载无取回 API（返回 void）、`AddressablesOperator.LoadAsset` 打包后报错、`AssetManager.LoadSceneGroup` 恒空、存储无默认实现——见 `framework/references/known-gaps.md`。

## 使用方式

- 配置表/本地化相关任务先确认走的是运行时加载路径还是编辑器导出路径，两者缺口不同。
- 新发现缺口写回本文件，写明源码路径与判断依据。
