# ADR-0039 设计阻塞契约的窄通道提交

- 状态：已接受 ｜ 日期：2026-12-02 ｜ 决策者：HaoNaN ｜ 影响：`src/hnflow_stack/guard.py`、`tests/test_guard.py`、`docs/specs/commit-guard.md`、`capability-groups/core/rules/project-protocol.md`、`capability-groups/core/skills/task-loop/SKILL.md`
- 落点：`docs/designs/agent-session-model.md` §4.12；`docs/specs/commit-guard.md` 由 T0066 实现后更新
- 关联：ADR-0019（提交门）、ADR-0028（设计变更回流）、ADR-0038（主 Agent 会话模型）

## 背景

设计回馈要求开发把失败假设、证据、影响和可选方案写进 `.tasks/T####.md` 的 `## 设计变更请求`，并把 task 转 `blocked`、`blocked_on: design`。现有提交门只允许 `doing`/`review` 任务覆盖 `.tasks/`，也不接受 `blocked` 任务的提交信息，导致这份契约无法进入仓库；用户只能手写 `git commit --no-verify` 或把正文复制到聊天，前者绕过门禁，后者丢失可追溯状态。

## 决策

新增一条只允许“设计阻塞契约”落盘的窄通道。仅当以下条件全部满足时放行：

1. task 存在，`status: blocked` 且 frontmatter `blocked_on: design`；
2. 正文包含 `## 设计变更请求`；
3. 暂存路径恰好只有该 task 自己的 `.tasks/T####*.md`；
4. 提交信息为 `T####: 设计变更请求`。

任一条件不满足继续按原规则拒绝。带代码、docs、plan、history 或其他任务文件一律拒绝；不放宽 `blocked` 的代码提交，也不新增任务状态。

错误语义：

- `blocked design request may only commit its contract`：窄通道条件成立但暂存了其他路径；
- `blocked task is not a design request`：`blocked` 但缺 `blocked_on: design`；
- `design request section is missing`：缺正文段；
- 其他 `blocked` 提交仍报原有“task is not active”。

`blocked_on` 是可选任务字段，当前只接受 `design`；它不改变任务状态机，设计裁决后任务仍改回 `doing`/`review`。

## 代价与被否

- 代价：`guard.py` 多一条特殊分支和一字段校验；测试需覆盖窄通道与反例；提交门语义更细。
- 被否：
  - 允许所有 `blocked` 任务提交代码：代码未审、设计未决，等于绕过冻结；
  - 把 `blocked` 当活动任务：会让旧代码提交重新可用；
  - 用 `docs:` 通道提交契约：该通道只允许 `docs/`，且无法表达 `.tasks/` 状态；
  - 让开发手写 `git commit --no-verify`：绕过门禁，不可追溯。
