# ADR-0013 code-intel 收敛：删 codegraph，grep.app 进 core

- 状态：已接受 ｜ 日期：2026-11-26 ｜ 决策者：HaoNaN ｜ 影响：`capability-groups/core/`、`capability-groups/domain/code-intel/`、`tools/codegraph-mcp/`

## 背景

`codegraph` 本地 server 依赖 PATH 上的 `codegraph` 命令；本机没有该命令、没有安装包，也没有随宿主分发，`codegraph serve --mcp` 起不来。远程 `grep_app_official` 仍可用（`tools/list` 返回 `searchGitHub`）。`code-intel` 只剩一个 server，按组激活不划算。

## 决策

1. 删除 `capability-groups/domain/code-intel/` 与 `tools/codegraph-mcp/`。
2. `grep_app_official` 的 tool 定义挂到 core 组；core 新增 `skills/grep-app/`，教何时用、怎么经 `mcp_tools`/`mcp_call` 调用。
3. 删除 `core/skills/git-master/agents/openai.yaml`：DSH 只发现 `skills/*/SKILL.md`，该文件无引用。
4. 部分取代 ADR-0006：core 可声明低频、单工具的远程 MCP；不恢复多 server 常驻。

## 后果

- 代价：core 每次会话多挂 1 个远程 server、1 个工具 schema；连接失败只降级。被否：保留 `code-intel`；装回 codegraph；只写 skill 不注册 MCP。
