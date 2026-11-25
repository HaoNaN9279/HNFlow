# 已知缺口（presentation 层）

复核：2026-11-25，T0009。`validate` / `resolve` 无告警；本层正文引用的 `Type.Member` 已逐条对源码核对。

## 本层复核结论

无新增文档偏差。`Blocker` 不是类型，是 `InputManager.Blocker`（`IInputBlocker`）属性，文档用法正确：`Push` 优先级固定 0，任何一次 `Push` 都屏蔽全部输入，必须配对 `Pop`。

## 继承祖先记录，不重复

`ICutsceneManager` 由 Driver 不注入、`UIManager` 预加载回退 Resources、`ICameraManager` 需场景有 CinemachineBrain、ViewController 抽象只有接口——见 `framework/references/known-gaps.md`。

## 使用方式

- 输入失灵先查 `Blocker.Push` 是否有对应 `Pop`，弹窗、过场、加载三条退出路径都要覆盖。
- 新发现缺口写回本文件，写明源码路径与判断依据。
