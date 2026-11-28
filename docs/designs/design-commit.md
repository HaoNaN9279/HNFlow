---
topic: design-commit
title: 设计文档提交通道
status: implemented
updated: 2026-11-28
related: [ADR-0016, ADR-0019, ADR-0021]
---

# 设计文档提交通道

## 1. 目标与非目标

目标：

- Metis 在草案定稿后能直接提交设计真相层，不必让 Hephaestus 建一个 docs task 代提交。
- 提交门把“设计文档提交”识别为独立类型：只允许设计文档，代码仍必须走任务契约。
- 设计提交只是本地检查点，跨会话可恢复；不改变 `done` 由人定的规则。

非目标：

- 不给 Metis 通用 git 权限，不允许它提交代码、`.tasks/` 或 `AGENTS.md`。
- 不改变 ADR-0016 的五态设计生命周期，也不改变 ADR-0019 的任务提交门。
- 不用 `--no-verify` 裸提交；设计提交仍要先过 guard。
- 不把设计提交当成验收，不写 history，不自动把任务转 `done`。

## 2. 约束与已定决策

- `docs/designs/<topic>.md` 是未定稿设计的唯一落点；活动草案必须被 `plan.md` 链接（ADR-0016）。
- `guard` 已校验任务 `kind`/`scope`、暂存路径、`plan.md` revision、`history.md` 追加与提交信息（ADR-0019）。
- `hnflow-stack commit` 已统一“先 guard、再 `git commit --no-verify`”，用于绕过 DSH 沙箱下会失败的 sh hook（T0030）；设计提交也应走它，而不是裸 git。
- Metis 的写权仍只到 `docs/`；[`设计定稿提交`](../../capability-groups/core/agents/metis.md:23) 已经表达了“定稿后自动提交”的意图，但当时的 `docs:` 信息不在 guard 的白名单里。
- `done` 仍由人定；设计文档没有 `verify`，不应为它建任务契约。
- 同一时刻只有一个 `doing`；设计提交与开发任务可以并存，但一轮只写一类内容。

## 3. 方案与取舍

- **方案 A：维持现状，让 Hephaestus 建 docs task 代提交**：能过门，但任务台账被簿记任务污染；Hephaestus 不能写 docs，却要提交别人写的文档，设计和开发的边界变模糊。被否。
- **方案 B：给 Metis 裸 git / `--no-verify` 权限**：直接绕过 guard，代码和文档都可能被一起提交；等于把提交门作废。被否。
- **方案 C：设计文档专用 `docs:` 通道**：不需要活动 task，只允许设计真相层路径，仍由 guard 校验；采用。
- **方案 D：放宽 `small:`**：`small:` 限 ≤3 文件且不能碰真相文档，设计定稿通常同时改 design、ADR、plan、log，套不进去。被否。

选择 `docs:` 而不是新造 `design:` 前缀，是因为 Metis 既有提交信息已经是 `docs: <topic> 设计定稿`，沿用可减少一次迁移；`docs:` 在本设计里只代表“设计真相层”，不是任意文档。

## 4. 当前设计

### 4.1 提交语法

```text
docs: <topic> 设计草案
docs: <topic> 设计定稿
docs: <topic> <其他说明>
```

- `topic` 必须是小写 kebab（`[a-z0-9][a-z0-9-]*`），并与暂存区某份 `docs/designs/**/<topic>.md` 的 frontmatter `topic` 一致。
- 提交信息不要求 `T####`，也不要求 `small:`；`docs:` 是独立形状。
- 建议用 `设计草案` / `设计定稿` 结尾，便于人读；guard 只强制 `docs: <topic>` 前缀与 topic 对应。

### 4.2 路径白名单

`docs:` 提交的暂存区必须全部落在下表，且至少包含一份 `docs/designs/*.md`：

| 允许 | 说明 |
| --- | --- |
| `docs/designs/**` | 设计草案/定稿 |
| `docs/decisions/**` | 本次 ADR、log 索引 |
| `docs/specs/**` | 设计定稿时同步的现状契约 |
| `docs/plans/plan.md` | 设计入口与 revision |
| `ARCHITECTURE.md` | 架构现状同步 |

禁止：代码、`tests/`、`.tasks/`、`AGENTS.md`、`docs/plans/history.md`、`capability-groups/`、`plugins/`、`tools/`。

`docs/plans/history.md` 只由归档写；`AGENTS.md` 是人写文件，Metis 只能起草。设计提交不能夹带这两类。

### 4.3 校验顺序

`guard --staged -m "docs: <topic> ..."` 或 `hnflow-stack commit` 按以下顺序：

1. 提交信息匹配 `docs: <topic>`，topic 合法。
2. 暂存区至少有一份存在的 `docs/designs/**/*.md`。
3. 所有暂存路径都在 §4.2 白名单；出现代码或 `.tasks/` 直接失败。
4. topic 与某份暂存设计文件的 frontmatter `topic` 一致。
5. 暂存 `plan.md` 时，revision 必须大于 HEAD 中的 revision。
6. 设计文件通过现有设计 schema 校验（五字段、六节、活动草案被 plan 链接）。

不校验是否存在活动 task；`docs:` 提交天然可以在“进行中：无”时发生。

### 4.4 两个 hook 的分工

- **`pre-commit`（没有提交信息）**：如果暂存区是纯设计形状（全部在白名单且含设计文件），先放行，交给 `commit-msg` 做完整校验；否则按现有任务路径校验，代码夹带会被拒。
- **`commit-msg`（有提交信息）**：`docs:` 消息走 §4.3 的 1–6 项；不是 `docs:` 的消息按原任务规则校验。
- **`hnflow-stack commit`**：内部先用完整 message 调 `check_staged`，通过后再 `git commit --no-verify`；因此 wrapper 下不会重复跑 hook，但 guard 已经在前面跑过。

`guard --all` 不受影响：它继续检查任务/设计/plan/history 的结构，不校验提交信息。

### 4.5 命令与职责

- Metis 暂存自己的文档后运行：

  ```sh
  hnflow-stack commit -m "docs: <topic> 设计定稿"
  ```

- 需要先看检查结果时：`hnflow-stack guard --staged -m "docs: <topic> 设计定稿"`。
- 不裸 `git commit`，不手写 `--no-verify`，不 push。
- 设计提交后报告 hash 与文件清单；没有可提交内容就跳过，失败照实报告。
- 代码提交仍必须由 M/L 任务契约提供 `kind`/`scope`；设计通道不能替代任务。

### 4.6 代码与 AI 的分工

- 代码负责：识别 `docs:` 形状、校验白名单/topic/plan revision/设计 schema、执行提交。
- AI 负责：判断哪些设计文档已定稿、写正文/ADR、选择 topic、决定提交时机。
- 人负责：确认设计方向与最终验收；设计提交本身不代替任何验收。

### 4.7 失败情形

| 情形 | 结果 |
| --- | --- |
| `docs:` 夹带代码 | 拒绝；提示开任务 |
| 只有 `plan.md`/`log.md` 没有设计文件 | 拒绝；提示补设计文档或改用任务 |
| `docs:` 的 topic 与设计文件不匹配 | 拒绝；提示正确 topic |
| `plan.md` revision 未递增 | 拒绝 |
| 设计文件缺字段/六节 | 拒绝；沿用现有设计 schema 错误 |
| 使用 `T####:` 提交设计文档 | 按任务规则，通常因无活动任务/路径不在 scope 被拒；提示改用 `docs:` |

### 4.8 落地与测试

- 改 `src/hnflow_stack/guard.py`：增加 `docs:` 消息解析、设计形状与白名单；扩展 `pre-commit` 的 defer 逻辑；`commit-msg` 复用同一校验。
- 改 `docs/specs/commit-guard.md`：补 `docs:` 契约、白名单与失败表。
- 改 `AGENTS.md`、`project-protocol.md`、`project-truth.md` §9：写明“代码走任务，设计文档走 `docs:`”。
- 改 `capability-groups/core/agents/metis.md`：把 `git add` + `git commit` 改为 `hnflow-stack commit`。
- 测试：`tests/test_guard.py` 加 `docs:` 放行/拒绝、plan revision、topic 匹配；`tests/test_commit.py` 加 wrapper 的 `docs:` 成功与代码夹带失败。
- 新增 `ADR-0021`；更新 `log.md` 索引与本草案的实现任务。

## 5. 未决问题

无。

实现时若发现 `docs:` 与任务提交的边界冲突，以“代码/任务走任务门，设计真相层走 `docs:`”为准；两者都不允许夹带对方路径。

## 6. 下一步与恢复入口

1. 建 T0032（L 档，`kind: feature`，`adr: [ADR-0021]`，`depends_on: [T0030]`），实现 guard/commit/hook 与测试。
2. 同步提示词与 `docs/specs/commit-guard.md`；把本草案标 `implemented` 后由 spec/`ARCHITECTURE.md` 接管。
3. 用新通道提交本草案与 ADR，作为设计提交的首次实跑；再提交 T0032 的代码。
4. 新会话恢复：`AGENTS.md` → `plan.md` 前 40 行 → 本草案 §5/§6 → `grep -l '^status: doing' .tasks/*.md`。
