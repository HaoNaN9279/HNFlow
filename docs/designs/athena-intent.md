---
topic: athena-intent
title: Athena 的四类意图判断
status: decided
updated: 2026-11-28
related: [ADR-0023]
---

# Athena 的四类意图判断

## 1. 目标与非目标

目标：

- Athena 每轮收到用户消息后，先结合上下文判断本轮意图，再决定读代码、回答、分析还是动手。
- 四类与 Metis 相同：了解项目现状、只回答问题、分析想法/方案、落盘方案或执行改动。
- 第 1–3 类不改任何文件；第 4 类才进入 Athena 的 S 档全流程，或按归属交 Metis/Hephaestus。
- 保留 Athena 的默认执行能力：S 档仍在同一会话内完成内联设计、实现、验证与 `small:` 提交。

非目标：

- 不改 Hephaestus；已有契约的实现仍由 Hephaestus 承接。
- 不把四类规则写进 `global.md`；Hephaestus 执行契约时不需要这套入口分类。
- 不改变 S 档门槛、自动切换边界或交接卡格式。
- 不新增意图识别工具、命令、常驻索引；不输出“意图：”标签。

## 2. 约束与已定决策

- `docs/designs/design-status-check.md` 已实现 Metis 的四类意图与写入门；`capability-groups/core/agents/metis.md` §0 是当前正文。该设计的非目标写着“不改 Athena”，本设计只扩展 Athena，不修改 Metis 已实现的行为。
- `capability-groups/core/agents/athena.md` 当前 46 行：默认通用执行，S 档全流程，工作方式第 3 条是“直接动手”；没有意图入口。
- ADR-0023 已定：Athena 只独立完成 S 档；M/L、设计文档与已契约化实现分别交 Metis/Hephaestus；切换由人。
- 项目 `code_review: skip`；本设计 `user_surface: true`、`change_kind: feature`，由人验收。
- 用户 m01512 要求：四类意图判断不仅限于 Metis，使用该工作流的 Athena 也需要。

## 3. 方案与取舍

- **A. 放进 `global.md`，所有 Agent 共用**：规则只有一份，但 Hephaestus 按契约执行时不需要“先判是否落盘”，且增加所有会话的常驻 token；否决。
- **B. 把 Metis §0 全文复制进 Athena**：行为一致，但两份长文容易漂移；Athena 的第 4 类还要区分 S 实现与设计交接，不能原样复制；否决。
- **C. 只放进 `design-review` skill**：Athena 做 S 档时通常不加载该 skill，规则不会生效；否决。
- **D. 在 Athena 人设内加紧凑 §0，第 4 类按角色改写**：只在需要的地方增加约 300 字，S 档路径不变；采用。

## 4. 当前设计

### 4.1 四类意图

1. **了解项目现状**：问“现在怎么做 / 在哪 / 调用链 / 有没有 / 测试覆盖”。读代码与真相层，只读回答；不改文件。
2. **只回答问题**：问概念、原因、做法、比较。直接回答；必要时只读查证；不改文件。
3. **分析想法或方案**：用户抛出方案、取舍，问“合理吗 / 有什么问题 / 怎么做更好”。指出问题、隐藏假设，给替代与代价；会话内回答，不落盘。
4. **落盘方案或执行改动**：用户明确说“写进设计 / 落盘 / 改代码 / 修一下 / 提交”，或已同意把分析变成改动。

显式动词优先于语气；上下文与最近决定可以覆盖字面。用户中途改意图时，以最新一条为准，不沿用上一轮写权限。

### 4.2 Athena 的写入门

- 第 1–3 类不改 `docs/`、`.tasks/`、代码或配置，不提交；不因为“顺手”进入 S 档。
- 第 4 类才动作，且按归属分流：
  - S 档：回复内联设计（≤6 行），实现、跑验证、`small:` 提交；不建契约、不写 `docs/designs/`。
  - 需要设计文档、改架构、M/L、改规则/公共接口/用户可见面：停，写交接卡给 Metis；不自己写设计。
  - 已有契约：交 Hephaestus；Athena 不接管 `.tasks/`。
- 用户对 Athena 说“写进设计 / 落盘”时，理解为“把方案交给 Metis 落盘”，不是 Athena 自己写 `docs/`。
- 不确定是第 3 还是第 4 类时只问一句：“先给判断，还是直接改？”默认先判断。
- 用户说“先分析 / 先别改”时，即使结论成熟也不动文件。

### 4.3 落点

- `capability-groups/core/agents/athena.md`：在“工作方式”前新增 `## 0. 每轮先判断意图`，写四类、写入门、归属分流、歧义处理。
- 工作方式第 3 条“直接动手”改为“在第 4 类下直接动手”；S 档节补一句“第 1–3 类不进入本节”。
- 不改 `metis.md`、`design-review`、`global.md`；四类细节与 Metis 保持同一套定义，Athena 只写角色差异。
- `tests/test_core_content.py` 增加一条机械检查：Athena 与 Metis 都含“每轮先判断意图”，Athena 含“第 1–3 类不改”，防止后续只改一边。

### 4.4 成本

- Athena 常驻增加约 300 字；Metis 不变；Hephaestus 不增加。
- 不新增模型调用、工具或索引；分类是每轮一次判断，不产生额外文件。
- 第 1–3 类不写文件，减少“问一句就改代码”的无请求变更。

## 5. 未决问题

无。

## 6. 下一步与恢复入口

实现一个 M 任务：

- `kind: feature`，`user_surface: true`，`change_kind: feature`。
- `scope: capability-groups/core/agents/athena.md`、`tests/test_core_content.py`。
- 完成定义：Athena 有 §0 四类与写入门；1–3 类不改；第 4 类按 S/M-L/契约分流；工作方式与 S 档节不再与 §0 冲突；Metis 不变。
- 验证：`hnflow-stack validate`；`grep -n "每轮先判断意图" capability-groups/core/agents/athena.md capability-groups/core/agents/metis.md`；`grep -n "第 1–3 类不改" capability-groups/core/agents/athena.md`；`python -m pytest tests/test_core_content.py -q`（Windows 用 `pytest-sandbox.py`）。

恢复入口：读本文件 §4、`docs/designs/design-status-check.md` §4.1–§4.2、`plan.md` M25；实现完成后把本文件标 `implemented`。
