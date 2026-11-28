# ADR-0027 M26 上下文预算与复核触发

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`AGENTS.md`、`capability-groups/core/rules/project-protocol.md`、`capability-groups/core/skills/task-loop/SKILL.md`、`capability-groups/core/references/task-loop-advanced.md`、`src/hnflow_stack/brief.py`、`src/hnflow_stack/cli.py`、`docs/designs/review-policy.md`、`tests/**`

## 问题

每个新会话都重复加载两套协议（`AGENTS.md` 与 `project-protocol.md`），并习惯性读 `ARCHITECTURE.md` 前 60 行、`plan.md` 前 40 行；`task-loop` 55 行里有一部分只影响 L 档或 auto_done。批量复核又按 3 条自动触发，固定开销仍偏高。需要把“启动上下文”和“复核批次”一起收紧，同时保留独立复核与人工验收。

## 决策

1. `AGENTS.md` 只留项目特有事实；通用读序、任务分档、提交门统一由 `project-protocol.md` 与 `task-loop` 提供。
2. 新增 `hnflow-stack brief [--json]`：只读 plan、契约、活动设计、history 与 git，输出 ≤20 行固定顺序状态；不写文件、不注入 system prompt。
3. 开工先跑 `brief`，只读当前任务、当前设计 §5/§6 与要改的文件；`ARCHITECTURE.md` 仅在改架构时读，`plan.md` 只读「现在」节。
4. `task-loop` 主文件保留默认路径；L 档、auto_done、diff/下游依赖与 `.tasks` YAML 模板移到 `references/task-loop-advanced.md`，主文件只留指针。
5. 批量复核只在用户要求或里程碑收尾时触发；不再按 3 条 M 任务自动开批。3 条只作为 `brief` 里的队列提示。
6. 批次共享设计 §5/§6 一次；verify 只给命令/退出码/失败行/统计；reviewer 用 `git diff <range> -- <files>` 自读 diff；每 task 证据 ≤3 条、≤120 字。
7. 规则、技能、schema 顺序保持稳定；规则变更集中到里程碑；时间戳、当前任务状态不写入常驻前缀。

## 代价与被否

- 批次反馈更晚：只在用户要求或里程碑收尾复核，返工可能延后；用 `user_surface` 与人工验收兜底。
- `brief` 增加一个 CLI 与测试；状态摘录若字段不足，需要改代码而不是改提示词。
- 被否：把状态注入 system prompt（缓存失效）；删除 `task-loop` 低频细节（L/auto_done 失去标准）；保留 3 条自动触发（固定开销仍高）。
