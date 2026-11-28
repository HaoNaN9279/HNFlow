---
name: capability-authoring
description: 制作或修改 HNFlow 能力组与工作流时使用的薄流程：判定对象、采集需求、划边界、方案确认、落盘校验；字段、节点与 schema 细节交给 group-authoring / flow-authoring。
---

# 能力组与流程制作

用在：新增或修改能力组、工作流，或判断一项制作需求该走哪条路。这里只写流程与门禁；组层级、frontmatter、六种节点、边与模板变量由 `group-authoring` / `flow-authoring` 提供。

## 1. 判定对象

先分清是能力组、工作流，还是两者：

- 只有规则、技能、Agent、命令、工具、MCP：能力组。
- 有节点、边、门禁、人工交付：工作流；它仍放在某个能力组的 `flows/` 下。
- 两者都有：先定组归属，再写流程。

按对象加载 `group-authoring` 或 `flow-authoring`；不要在这里复述它们的内容。

## 2. 采集

问清：解决什么问题、谁在什么场景用、怎么触发、失败时怎么办、现有组或流程能否复用。能自查的不问；未答复的项不填默认值。

## 3. 边界

产出：

- 组归属：core、领域组，还是项目 `.hnflow/groups`。
- 文件清单：每个文件的职责，落在本次允许改动的路径内（S 档=改动面，M/L=预计或已认领契约的 scope）。
- 流程节点/边与人工点（仅工作流）。
- 明确不做项。
- 验收命令：`hnflow-stack validate`，工作流另加 lint/validate。

## 4. 方案确认

用不超过 10 行给出边界与文件清单，等用户明确同意再写文件。已 `decided` 的设计加已认领契约视为方案已确认；S 档以内联设计为确认，不再等第二次同意。方案变化回到本步重确认；不确定项标“待定 + 谁定 + 何时定”，不替用户决定。

## 5. 落盘与校验

只写清单内文件；先跑 `hnflow-stack validate`，工作流再跑 `hnflow-stack tool run hnflow-forge -- lint` 与 `hnflow_author validate`。交付变更清单、校验输出与未决。任务契约明确包含仓库组 `flows/` 时，按 scope 直接写；无契约的临时流程仍由人移入。

## 绝不

- 需求未确认、方案未同意时写文件。
- 把未答复的问题当默认值。
- 手改项目登记表或 `.hnflow/stack.json`。
- 建版本目录、越出组目录。
- 复制 `group-authoring` / `flow-authoring` 的字段细节。
