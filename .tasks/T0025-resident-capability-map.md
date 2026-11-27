---
id: T0025
title: 常驻 Agent 的项目能力地图
status: done
verify: "cd plugins/dsh; node test/run.mjs"
done_means: 常驻 preset 有只读 resident_capability；overview 返回目标项目的能力组、Agent、流程、模型层与告警；capability 缺失或 planFor 失败返回可读错误；项目未初始化时返回 project-not-initialized 且不调 planFor；不激活组、只渲染摘要不注入规则正文、不写项目文件；测试覆盖成功、缺服务、planFor 抛错、跨项目参数与未初始化保护。
adr: [ADR-0015, ADR-0017]
depends_on: [T0022, T0024]
user_surface: true
change_kind: feature
kind: feature
updated: 2026-11-27
---

## 做什么

P3 能力地图第一刀。新增 `resident_capability` 工具，走 `ctx.capability.planFor(cwd)` 只读解析目标项目：
- `overview`：组名、Agent（名字/模型层/一句描述）、流程（组/名字/id）、模型层、告警。
- 可选 `project` 绝对路径；缺省用当前会话 cwd；目标项目必须已有 `.hnflow/stack.json`，否则返回 `project-not-initialized`，不触发 `hnflow-stack init`。
- 解析失败、服务缺失分别返回 `capability-unavailable`、`plan-unavailable`，不抛到模型外。
- 不激活能力组；解析由 `hnflow-stack` 读组内容，工具只渲染摘要、不注入规则正文、不写项目文件；派发仍由 `resident_task` 做。

同时把“先查能力地图再给不熟的项目派活”写进 resident 规则，并注册工具。

## 做完是什么样

- `plugins/dsh/lib/resident/capability-tool.js`：`createResidentCapabilityTool({capability, cwdOf, hasStack})`，单一 `overview` 动作；默认 `hasStack` 检查 `<project>/.hnflow/stack.json` 是文件。
- `plugins/dsh/index.js` 的 `applyResidentPreset` 注册该工具；缺 capability 服务时仍注册，执行时给错误。
- `plugins/dsh/resident/rules/resident.md` 增一段能力地图用法（只读、不替人激活、只渲染摘要）。
- `plugins/dsh/test/resident-capability.test.js`：渲染、跨项目、缺服务、planFor 抛错、未初始化不解析、默认 stack 守卫、`+N more`、`id (name)`。
- `plugins/dsh/test/plugin.test.js` 工具清单更新。
- `plugins/dsh/README.md` 常驻段补一句。

## 验收

- `cd plugins/dsh; node test/run.mjs`：249 tests / 248 pass / 0 fail / 1 skip。
- 独立复核通过；不碰 docs、`.tasks` 之外无写入。
- 验收：2026-11-27 人回复“全部通过”。

## 评审卡

- 结论：可 review；只读边界靠 `hasStack` 守卫，未初始化项目不触发激活。
- 看这三处：`capability-tool.js:37-72` 校验顺序与错误码；`:99-145` 渲染与去重；`test/resident-capability.test.js:112-164` 拒绝与默认守卫。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：`docs/`、`src/`；未提交。
- 偏差：`hasStack` 与 `planFor` 之间外部删文件仍可能触发重建（窗口极小，未处理）；快照按缓存可能滞后，文案已说明。
- 建议：人验时确认未初始化项目报错文案可操作。
