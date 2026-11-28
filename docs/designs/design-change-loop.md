---
topic: design-change-loop
title: 设计变更回流与双会话指针
status: implemented
updated: 2026-11-28
related: [ADR-0012, ADR-0023, ADR-0025, ADR-0027]
---

# 设计变更回流与双会话指针

## 1. 目标与非目标

目标：

- 开发或复核发现“设计前提不成立”时，有一个固定、可追踪的出口，而不是把它当代码返工。
- Metis 与 Hephaestus 仍各开自己的会话；用户只传 task 编号或 design 指针，不复制变更正文。
- 设计变更后，受影响 task、未完成改动、计划版本和恢复入口都能从仓库恢复。
- `brief` 能显示 `blocked_on: design` 与设计提交，让 Metis 不必等用户口头描述才发现问题。

非目标：

- 不新增任务状态；沿用 `blocked`，不改状态机。
- 不做 Agent 自动切换、自动转交或跨会话消息；切换仍由人点 AgentPicker。
- 不让 Hephaestus 改设计文档，也不让 reviewer 修设计或改代码。
- 不新建“设计变更”流程对象、看板或数据库。
- 不替代人工验收、`code_review`、批量复核或 `done` 由人定。

## 2. 约束与已定决策

- `capability-groups/core/skills/task-loop/SKILL.md:14` 只有一句“发现方案缺口就停下，把问题写进 `## 阻塞` 交回设计顾问”；`:27` 复核任何 `FAIL` 都退回 `doing`，复核清单 `:28` 没有“设计前提是否成立”。
- `capability-groups/core/agents/hephaestus.md:15` 同样只写“方案缺口就停下来问，不猜”；`:17` 的复核清单没有设计分类。
- `capability-groups/core/agents/metis.md:31` 与 `capability-groups/core/references/project-truth.md:88` 有“改架构先改文档”的流程，但触发写在“用户改架构”，没有开发侧反向触发。
- `src/hnflow_stack/brief.py:135-139` 只收集 `review`，不收集 `blocked`，也不显示设计提交；Metis 开新会话时看不到卡住的设计问题。
- 任务状态只有 `todo`/`doing`/`review`/`blocked`/`done`；`blocked` 已存在，`done` 仍由人定。
- ADR-0012 已定“切换由人”；ADR-0023 已定交接卡与单写者；ADR-0025/0027 已定独立复核与批量触发。
- 项目 `code_review: skip`；功能验收由人做；reviewer 是独立复核，不是设计作者。
- Metis 只写 `docs/`；Hephaestus 只写代码、测试、`.tasks/` 与契约 scope 内的能力组内容；不交叉。
- `hnflow-stack brief` 只读真相层，最多 20 行；不把动态状态写进 system prompt。

## 3. 方案与取舍

- **A. 继续用聊天复制变更请求**：不新增文件，但正文会漂移，Metis 看不到 task 的冻结状态，Hephaestus 回来后还要重新解释。否决。
- **B. 新增 `design_review` 状态或自动切换 Agent**：状态机、门禁、`brief`、验收都要改；自动切换还推翻 ADR-0012。否决。
- **C. 固定 task 段 + task 编号指针 + 复核分类 + `brief` 发现**：变更落在 task，用户只传编号；Metis 读写仓库，Hephaestus 按设计提交恢复。采用。
- **D. Hephaestus 直接改设计**：违背单写者，设计决策与实现混在一起，后续无法审计。否决。
- **E. reviewer 顺手修设计**：reviewer 没有用户授权，也不掌握完整设计上下文；只允许给证据。否决。

代价：task 正文会多一段；跨会话多一次人的路由；`brief` 要解析正文并跑一次 `git log`。收益是设计错误不再被当成代码问题反复返工。

## 4. 当前设计

### 4.1 触发与请求格式

触发条件：证据表明设计假设不成立、契约 scope 与设计冲突、接口/迁移/回滚缺失，或依赖任务无法按当前设计继续。纯实现错误、测试写错、环境问题不算设计变更，按代码问题处理。

Hephaestus 在 `.tasks/T####-*.md` 正文写固定段，frontmatter 改 `status: blocked`：

```markdown
## 设计变更请求

blocked_on: design
设计: <topic 或 ->
失败假设: <哪条设计假设>
证据: <path:line / verify 输出 / 失败测试>
影响: <当前 diff、契约、依赖 task>
可选方案: <A ... 代价 ...；B ... 代价 ...>
需要决定: <一个可回答的问题>
冻结点: commit <hash>；未提交: <files>
```

规则：

- 先停手，不继续按错误前提写代码；已经写下的改动原样保留，不提交 `T####: 实现`。
- 证据必须可定位；没有证据的“感觉不对”先写成 `CONCERN`，不进 `blocked`。
- `设计:` 指向活动设计 topic；没有明确设计时写 `-`，Metis 从契约和代码定位。
- 不新增 frontmatter 字段；`blocked_on: design` 是正文固定行，便于 `brief` 与 grep 识别。
- 只有 Metis 能改设计；Hephaestus 不改 `docs/designs/`。

### 4.2 复核分流

reviewer 的逐 task 结论增加类型：

| 结论 | 含义 | 去向 |
| --- | --- | --- |
| `PASS` | 完成定义、测试、策略门都过 | 留 `review`，等人验 |
| `FAIL(code)` | 实现偏离设计或测试不足 | 退回 `doing`，修代码 |
| `FAIL(design)` | 设计前提不成立，代码无法按当前设计通过 | 退回 `blocked`，写 `## 设计变更请求` |
| `CONCERN(design)` | 疑似设计问题但证据不足 | 留 `review`，Hephaestus 复核证据后再定 |

- reviewer 只给结论与证据，不写 `## 设计变更请求`、不改代码、不改设计；由 Hephaestus 落 task。
- 批次中一个 task `FAIL(design)` 不把整批判失败；依赖该设计的 task 暂停，独立 task 可继续。设计更新后重跑受影响 task 的复核，不重跑整批。
- `CONCERN(design)` 升级为 `blocked` 需要证据；不因“看起来复杂”阻塞。

### 4.3 Metis 的处理

用户把 task 编号或路径发给 Metis；不复制请求正文。Metis 按已定的四类意图判断，把这次视为“落盘方案”：

1. 读 `.tasks/T####-*.md` 的 `## 设计变更请求`、失败证据、冻结点；读 `brief` 与相关设计 §5/§6；必要时用 `glob`/`grep`/`read` 看代码。
2. 判断是设计变更还是代码问题。若是代码问题，明确写“无设计变更”，给证据；用户把结论带回 Hephaestus，task 回 `doing`。
3. 若设计是 `decided` 未实现：更新原设计，补“变更理由/影响/迁移/回退”，升 `updated`。
4. 若设计已 `implemented`：不改旧文件的决策正文，新开 `docs/designs/<topic>-change.md` 或在 `related` 指向旧主题的新草案；只有整份设计被替代时旧文件才标 `superseded`。涉及跨模块约定时新增 ADR，不重写历史。
5. 列受影响 task、契约是否需改、旧 task 是继续还是新开；需要时更新 `plan.md` 的 `revision` 与活动设计入口。
6. 提交只含 docs；返回一个短指针：design commit、plan revision、受影响 task 编号。

Metis 不写代码、不写 `.tasks/`、不改契约；需要改契约时，把字段写进交接卡，由 Hephaestus 落盘。

### 4.4 契约与恢复

| 情况 | 处理 |
| --- | --- |
| scope/验收不变，只是设计细节修正 | Hephaestus 在 task 加 `依据: design@<hash>; plan rev N`，`blocked` 改回 `doing`，继续 |
| scope/验收/接口变了 | 停当前 task，开新 task；旧 task 留 `blocked`，由人决定归档或保留 |
| 已有部分提交 | 记录 commit hash 与未提交文件；不 amend、不自动 revert；新 task 从冻结点继续，回退由人决定 |
| 设计变更被否 | Metis 说明理由；task 回 `doing`，按原设计修代码 |

不静默改 scope，不把旧 task 当新设计继续做。恢复顺序：`hnflow-stack brief` → task 的请求与依据 → 设计 §5/§6 → `git status` → `guard --all`。

### 4.5 双会话与缓存

- 用户是唯一路由：Metis 会话与 Hephaestus 会话不直接互发消息；task 文件是收件箱。
- 两个会话必须能读同一工作区；不以聊天正文作为状态。跨工作区时先同步仓库/工作树，不靠复制。
- 用户回传只带三样：task 编号、design commit、plan revision；不复制设计正文。
- 不新增常驻规则；交接卡仍五行，task 段承担细节，避免把动态内容塞进 system prompt。
- 规则文件顺序与内容保持稳定；设计变更集中到一次 docs 提交，减少缓存前缀变化。

### 4.6 `brief` 的发现能力

`brief` 增加两个只读字段：

- `blocked`：所有 `status: blocked` 的 task；正文含 `blocked_on: design` 时标 `design`，并带 `设计:` 指向的 topic。
- `designs[].commit`：活动设计最后一次提交的短 hash，用 `git log -1 --format=%h -- docs/designs/<file>` 取得；只对活动设计查询，不遍历全部历史。

文本示例（不超过 20 行总量）：

```text
blocked: T0044 修正会话入口 (design, zeus-session-bootstrap @19fb839)
designs: design-change-loop (decided @abc1234)
```

`--json` 增加 `blocked[].reason`、`blocked[].design`、`designs[].commit`。`brief` 仍只读，不写 task、不写 plan；blocked 多于 2 条时只显示前 2 条与 `+N`，完整列表用 `--json`。

### 4.7 实现范围

M27，单个 L 任务，`kind: feature`、`user_surface: true`、`change_kind: feature`。

`scope`：

- `capability-groups/core/skills/task-loop/SKILL.md`
- `capability-groups/core/references/task-loop-advanced.md`
- `capability-groups/core/agents/hephaestus.md`
- `capability-groups/core/agents/metis.md`
- `docs/designs/review-policy.md`
- `docs/designs/design-change-loop.md`
- `docs/plans/plan.md`
- `src/hnflow_stack/brief.py`
- `tests/test_brief.py`
- `tests/test_core_content.py`
- `tests/test_review_policy.py`
- `README.md`

实现顺序：先落 task 段与复核分类，再改 `brief`，最后同步测试与 README。验证：

- `hnflow-stack brief` 在含 blocked task 的临时仓库显示 `(design, topic @hash)`；
- `python -m pytest tests/test_brief.py tests/test_core_content.py tests/test_review_policy.py -q`；
- `grep -n 'blocked_on: design' capability-groups/core/skills/task-loop/SKILL.md capability-groups/core/references/task-loop-advanced.md`；
- `grep -n 'FAIL(design)' capability-groups/core/skills/task-loop/SKILL.md capability-groups/core/agents/hephaestus.md`；
- `hnflow-stack validate` 与 `hnflow-stack guard --all`。

## 5. 未决问题

无。若实现时发现 `git log` 查询让 `brief` 明显变慢，可把 `designs[].commit` 降级为只在 `blocked` 条目上查询；这不改变“设计变更以仓库指针传递”的契约。

## 6. 下一步与恢复入口

M27/T0044 已实现（实现提交见本任务）：

- `task-loop` §2 与 `task-loop-advanced.md` 已有 `## 设计变更请求` 模板、`blocked` 规则与 `FAIL(design)` 分类；Hephaestus、Metis 与 `review-policy` §4.4 已同步。
- `brief` 输出 `blocked` 与活动设计短提交，`--json` 提供 `blocked[].reason/design`、`designs[].commit`。
- 测试 `tests/test_brief.py` 覆盖 blocked/design/hash 与截断；提示词测试覆盖 `FAIL(design)`、模板与恢复关键词。
- 当前实现以 `brief.py`、`task-loop` §2/§5 与 `task-loop-advanced.md` 为准；本文件保留触发条件、取舍与双会话路由。
