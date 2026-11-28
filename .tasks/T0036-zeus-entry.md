---
id: T0036
title: Zeus 常驻 Agent 侧栏入口与身份
status: review
kind: feature
scope:
  - plugins/dsh/**
updated: 2026-11-28
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 侧栏 New Session 行出现 Zeus；点击打开最近 resident 会话，无则新建；SOUL.md 在 prompt 首位；preset 显示 Zeus 而 id 仍为 resident；测试与 README 更新
user_surface: true
change_kind: feature
---
## 做什么
按 `docs/designs/zeus-resident-entry.md` 实现 M20：`sidebar.session.action` 入口、`resident/SOUL.md`、Zeus 显示名。
## 做完是什么样
- `plugins/dsh/client.js` 注册 `sidebar.session.action`，宽栏显示“Zeus”，窄栏只显示图标；缺 workspace/`uiWorkspace` 时禁用。
- 点击优先 `openSession` 最近 `agentPreset === 'resident'` 会话；没有则 `startSession(undefined,{agentPreset:'resident'})`。
- 新增 `plugins/dsh/resident/SOUL.md`，`prompt.js` 按 SOUL → rules → memory 拼接，模块加载期读取。
- `cordis.patch.yml` 的 preset `name` 改 Zeus、persona 前缀提 Zeus，id 保持 `resident`。
- README 补入口、显示名与 id 不变；历史会话不迁移。
## 验收
- `cd plugins/dsh; node test/run.mjs`。
- 单测覆盖最近会话选择、无会话回退、优先 openSession、SOUL 在 prompt 首位、slot 注册。
- 人工：侧栏见 Zeus，点击进入最近常驻会话；无会话时新建；preset 选择器显示 Zeus。
## 评审卡
- 结论：可 review；280 tests / 279 pass / 1 skip；两轮复核通过，无阻塞。真机点击报 `agent-preset/invalid: tool-fs-search ... sampleOverCapGlobResults missing`，已给 `preset-resident` 补该配置并加回归测试。
- 看：`cordis.patch.yml` 的 `preset-resident` fs-search 配置、`client.js` 的 `display:contents` 层与 `workspaceExists`、`client.test.js` 的 openSession/startSession 断言。
- 复现：`cd plugins/dsh; node test/run.mjs`；真机点 Zeus 新建会话。
- 没碰：派发/账本/记忆/审批逻辑。
- 偏差：`display:contents` 让宿主 `.railIn` 动画不命中，纯视觉；工作区 `phase` 未判，列表加载中且无当前会话的瞬间点入口可能清空主视图，留人工验。
- 建议：人工验窄栏（图标不溢出）与无工作区时按钮禁用；无 DSH 安装时 preset 解析测试 skip。
- `code_review: skip`；`user_surface: true`；`change_kind: feature`。
