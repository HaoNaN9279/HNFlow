---
id: T0026
title: 常驻设置页与记忆目录
status: done
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 设置页出现“常驻 Agent”段；可读/改 memoryDir 与 allowInRepo；保存校验绝对路径、可写与仓库内 opt-in，切换后记忆立即用新目录；GET/PUT /api/resident/config 有测试；缺服务时页面显示可读错误。
depends_on: [T0024]
user_surface: true
change_kind: feature
kind: feature
updated: 2026-11-27
---

## 做什么

- 新增 `lib/resident/settings.js`：存 `$DSH_HOME/resident/config.json`，字段 `memoryDir`、`allowInRepo`；环境变量 `DSH_RESIDENT_MEMORY_DIR` 优先。
- 记忆根改为可变：`memory.setRoot()` 切换后重新 open，旧文件不迁移。
- 新增 `GET/PUT /api/resident/config`（query 不用路径段）。
- `applyResident` 启动时读保存值决定记忆根，把 settings 交给 service。
- 客户端 `settings.section` order 45 注册“常驻 Agent”：memoryDir 输入、allowInRepo、只读 effective 路径、保存/错误。
- README 补设置项与 env 优先级。

## 做完是什么样

- 改 memoryDir 保存成功后，`summary` 与工具读写落到新目录；旧目录保留。
- 相对路径 400 `memory-dir-invalid`；目录不可写 400 `memory-dir-not-writable`；仓库内未勾选 400 `repo-opt-in-required`。
- 环境变量存在时响应 `envOverride: true`，UI 明示“环境变量覆盖”，保存只改文件不改变生效目录。

## 验收

`cd plugins/dsh; node test/run.mjs`：254 tests / 253 pass / 0 fail / 1 skip。设置页手工改一次目录后重启仍生效；仓库内路径未勾选时被拒且不创建目录。2026-11-27 人回复“通过”。

## 评审卡

- 结论：可 review；模块、路由、slot 与 live 记忆切换均有测试，未跑真机设置页。
- 看这三处：`plugins/dsh/lib/resident/settings.js:89` 保存与校验、`plugins/dsh/lib/resident/routes.js:75` GET/PUT、`plugins/dsh/client.js:3757` 设置组件。
- 复现：`cd plugins/dsh; node test/run.mjs`；手工在设置页输入 abs 路径保存，重启看 `$DSH_HOME/resident/config.json`。
- 没碰：docs、memory 旧目录迁移、目录选择器、历史页。
- 建议：先人验设置页保存与 `envOverride` 提示，再决定是否补目录选择/打开按钮。
- 策略：`code_review: skip`、`user_surface: true`、`change_kind: feature`。
