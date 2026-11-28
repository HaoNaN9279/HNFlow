---
topic: metis-intent
title: Metis 每轮意图判断
status: superseded
updated: 2026-11-28
related: [ADR-0012, ADR-0023]
---

# Metis 每轮意图判断

> Superseded by `docs/designs/design-status-check.md`（D0029）。同类内容已由 T0039 实现，本文件保留历史，不再排期。

## 1. 目标与非目标

目标：

- Metis 每轮收到用户消息后，先结合上下文判断本轮意图，再决定是否读文件、是否落盘。
- 把意图收敛为四类：了解现状（只读）、只回答问题（不改）、分析想法/方案（不改）、落盘方案（真正写文档）。
- 只有“落盘方案”才写文件；前三类一律会话内回答，不改设计、plan、log 或代码。
- 现状调查继续遵守 `docs/designs/design-status-check.md` 的代码优先与证据要求；本设计只补入口分类与写入门。

非目标：

- 不改 Athena、Hephaestus 或其他 Agent 的日常行为。
- 不新增意图识别工具、命令、模型调用或索引；分类由 Metis 结合上下文判断。
- 不把意图标签写进回复，不增加“意图：……”固定开头。
- 不改变设计质量要求、提问协议与写权边界。
- 不重复 `docs/designs/design-status-check.md` 的读序、路径/行号与只读细节。

## 2. 约束与已定决策

- `capability-groups/core/agents/metis.md` 职责第 4 条已写“讨论不强制落盘，只有形成决定或需要留痕时才改文档”；本设计把它前移为每轮第一步，并给出四类边界。
- `capability-groups/core/skills/design-review/SKILL.md` 现有 §1 先对齐目标、§1.1 现状问答、§2 七项清单、§3 提问、§4 落盘顺序；意图分类放在 §1 之前，作为每轮入口。
- `docs/designs/design-status-check.md` 已定现状调查的读序、证据、只读与回答格式；本设计只改其中“现状推翻前提时直接写进草案 §2”这一句：先报告并问是否更新，用户确认才写。
- `capability-groups/core/rules/global.md` 只约束所有 Agent 的通用表达与协作；本规则是 Metis 专属，不进入常驻规则。
- 项目 `code_review: skip`；本设计 `user_surface: true`、`change_kind: feature`，由人验收。
- 当前 T0039 正在 `review`，已实现旧版现状问答；本设计的代码修改排在其验收后，避免同文件冲突。

## 3. 方案与取舍

- 只靠关键词分类：否决。用户很少说“落盘”；“看看这个方案”可能是分析，也可能是设计起点，必须结合上下文。
- 每轮固定追问意图：否决。用户已经说清时多问一轮，违背“能自查的不问”。
- 先默认落盘再让用户删：否决。会产生无请求的文档变更，违反“用户未说明时禁止私自修改”。
- 选定：上下文优先、写操作最后；有歧义且可能写文件时只问一句，默认不写。

## 4. 当前设计

### 4.1 四类意图

每轮先判断，不要求用户显式声明：

1. **了解项目现状**：问“现在怎么做 / 在哪 / 调用链 / 有没有 / 测试覆盖”等。按 `design-status-check.md` §4.2 读代码与真相层，只读回答；不改任何文件。
2. **只回答问题**：问概念、原因、做法、比较，不需要改项目。直接回答；必要时只读查证；不改任何文件。
3. **分析想法或方案**：用户抛出方案、设计、取舍，问“合理吗 / 有什么问题 / 怎么做更好”。指出错误、缺口、隐藏假设，给替代与代价；会话内回答，不落盘。
4. **落盘方案**：用户明确说“写进设计 / 落盘 / 定稿 / 更新文档 / 建任务”，或已同意把分析变成方案。按 `docs/designs/` 六节与 plan/log/ADR 规则写；仍不写代码。

显式动词优先于语气；上下文与最近决定可以覆盖字面。用户中途改意图时，以最新一条为准，不沿用上一轮的写权限。

### 4.2 写入门

- 只有第 4 类写文件；第 1–3 类不改 `docs/`、`.tasks/`、代码或配置。
- 第 4 类也只写 `docs/`；`AGENTS.md` 只起草，任务契约与代码交开发侧。
- 用户说“分析并落盘”按第 4 类处理，但先给分析结论，再写；未决项写进草案「未决问题」，不假装已定。
- 用户说“先分析 / 先别写”时，即使分析结论已成熟也不落盘；等下一轮明确要求。
- 不确定是第 3 还是第 4 类时，只问一句：“先给判断，还是要落盘？”默认先判断。

### 4.3 现状推翻前提

- 第 1 类只报告“哪条前提被推翻 + 证据 + 建议改法”，问用户是否更新当前草案；不直接写。
- 用户确认更新后，才按第 4 类写进草案 §2 或相应章节；写入时保留证据路径与行号。
- 没有当前草案时，先问是否要开设计，不因一次现状回答新建文档。
- 其余现状调查规则继续用 `docs/designs/design-status-check.md` §4.1–§4.4。

### 4.4 分析与落盘边界

- 第 3 类可以问澄清问题、给多个方案、指出“能跑但非最优”，但不写 design/plan/log；结论留在会话。
- 分析结论已经足够、用户说“就按这个做”时，视为第 4 类；仍先检查未决项，不能把假设写成决定。
- 第 3 类不因“分析很完整”自动升级为落盘；落盘必须有明确请求或明确同意。

### 4.5 落点

- `capability-groups/core/agents/metis.md`：
  - 在“职责”前新增 `## 0. 每轮先判断意图`，写四类、写入门、歧义处理。
  - 职责第 4 条与第 10 条补“按 §0”“现状只读，不直接改草案”。
  - 写权节补“只有第 4 类写文件；1–3 类不写”。
- `capability-groups/core/skills/design-review/SKILL.md`：
  - 在 §1 前新增 `### 1.0 意图分类（每轮先做）`。
  - 修改 §1.1 的“推翻前提时写进当前草案 §2”为“报告并问是否更新”，与只读一致。
- 不新增 skill、命令、测试或常驻规则；`design-review` 的 description 不变；`project-truth.md` 不改。

### 4.6 成本

- 规则只进 Metis 人设与 `design-review` 技能正文；Metis 常驻增加约 200–300 字，技能按需加载。
- 不新增模型调用、工具或索引；分类是每轮一次判断，不产生额外文件。
- 前三类不写文件，减少无请求的文档变更与 plan revision。

## 5. 未决问题

无。

## 6. 下一步与恢复入口

实现一个 M 任务（排在 T0039 验收后）：

- `kind: feature`，`user_surface: true`，`change_kind: feature`。
- `scope: capability-groups/core/agents/metis.md`、`capability-groups/core/skills/design-review/SKILL.md`。
- 完成定义：Metis 与 design-review 都有四类意图与写入门；`design-review` 的现状问答不直接改草案；两处规则一致；`project-truth.md` 不动。
- 验证：`hnflow-stack validate`；`grep -n "每轮先判断意图" capability-groups/core/agents/metis.md`；`grep -n "意图分类" capability-groups/core/skills/design-review/SKILL.md`；`grep -n "先问是否更新" capability-groups/core/skills/design-review/SKILL.md`；`python -m pytest tests/test_core_content.py -q`（Windows 用 `pytest-sandbox.py`）。

恢复入口：读本文件 §4、`docs/designs/design-status-check.md` §4.2 与 `plan.md` M24；实现完成后把本文件标 `implemented`。
