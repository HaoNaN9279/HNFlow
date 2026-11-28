---
name: group-authoring
description: 制作或修改 HNFlow 能力组时使用：组骨架与标识、规则/Agent/命令/技能/工具/MCP 六类内容的写法、校验与交付。
license: MIT
---

# 能力组制作

能力组 = 仓库里的一组可复用内容。做之前先回答两个问题：**加在哪一层**、**加的是哪类内容**。

## 1. 加在哪一层

| 目标 | 位置 |
| --- | --- |
| 任何项目都要用 | `capability-groups/core/` |
| 某一领域共用（如 Unity、Excel） | `capability-groups/domain/<name>/` |
| 只在某个项目里用 | `<project>/.hnflow/groups/<name>/`（通常由人放进去，不进仓库；任务契约 scope 明确包含时实现者可直接写） |

层级最多 8 层；子组是父组目录下的子目录，也要有 `group.json`。祖先内容对子组天然可见，所以**祖先只写通用内容**：不引用子组名称、路径、工具或接口，删掉子组后祖先仍自洽。

## 2. 加的是哪类内容

| 内容 | 目录 | 细节 |
| --- | --- | --- |
| 组骨架（`group.json`、目录、子组、扩展） | `<group>/group.json` | `references/group.md` |
| 规则（常驻或按需的行为约束） | `rules/*.md` | `references/rule.md` |
| Agent 人设（`primary`/`subagent`/`all`） | `agents/<Name>.md` | `references/agent.md` |
| 斜杠命令（提示词模板） | `commands/<name>.md` | `references/command.md` |
| 技能（按需加载的知识包） | `skills/<name>/SKILL.md` | `references/skill.md` |
| 工具包（本地工具、MCP、静态资产） | 仓库根 `tools/<name>/<version>/` | `references/tool.md`、`references/mcp.md` |
| 工作流 | `<group>/flows/*.flow.json` | 用 `flow-authoring` 技能 |

组内不建 `tools/`、`mcp/`、`pyproject.toml`，也不放工具源码：工具一律在仓库根 `tools/`，由 `group.json` 的 `tools` 字段引用。

## 3. frontmatter 速查

```yaml
# rules/<name>.md
name: <kebab-case>          # 必填，不要求等于文件名
description: 一句话          # 必填
scope: global | paths       # 可选，默认 global
paths: ["src/**"]           # scope=paths 时必填
on_demand: true             # 可选，默认 false；true 只注入索引行
priority: 30                # 可选，整数升序
overrides: [<祖先规则名>]    # 可选，压制祖先同名规则

# agents/<Name>.md
description: 一句话
name: <PascalCase>          # 必须等于文件名
mode: primary | subagent | all
model: fast | standard | strong | vision   # 可选，只写层 id

# commands/<name>.md
name: <kebab-case>
description: 一句话
model: standard             # 可选

# skills/<name>/SKILL.md
name: <kebab-case>          # 必须等于目录名
description: 一句话          # 1–1024 字，写“什么时候用”
```

`group.json` 必填 `guid`（32 位小写十六进制，创建后不变）、`name`（必须等于目录名）、`description`；可选 `permissions`（`fs`/`net`/`exec`/`secrets`）、`extends`（只写组名）、`tools`（`tool:<guid>@v<version>`）、`tool_permissions`。

## 4. 校验与交付

```bash
hnflow-stack validate
hnflow-stack resolve --json --mode capabilities
```

- `validate` 报结构错误；`resolve` 带 `warnings` 时逐条看是不是目标组引起的。
- 组内容就地修改，`guid` 保持不变；历史由 git 与运行快照承担（ADR-0005）。
- 交付报告：改了哪些文件、`validate` 输出、需要人做的一步（激活组或重启会话）。

新建组用 `/group-new`；只校验不写文件用 `hnflow-stack validate`。
