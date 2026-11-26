# ADR-0006 MCP 移出 core，砍掉与宿主重叠的两个 server

- 状态：已采纳（core 不声明 MCP 一条由 ADR-0013 部分取代）
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：`capability-groups/core/`、`capability-groups/domain/`、`plugins/dsh/`（L2 薄网关）

## 背景

core 挂了 4 个 MCP server（`codegraph-mcp`、`context7-mcp`、`grep-app-mcp`、`parallel-search-mcp`）与 2 个工具包。每个已注册的工具都把 `description` + `inputSchema` 带进每次请求；一个 HNFlow 会话即使只做文档编辑，也要付这 4 个 server 的固定开销。

三条已确认的事实决定了方向：

1. **会话级按需挂载已经存在**：`plugins/dsh/capability/lib/mcp.js` 的 `syncMcpServers` 按会话作用域 `ctx.plugin` 挂载、按签名变化 `dispose`；`normalizeMcpEntry` 已支持 `enabled: false` 声明即禁用。所以「按需」的问题不在机制，而在 core 让每个会话都声明了它们。
2. **会话内「用到才挂」净收益大概率为负**：工具集一变动，KV 前缀从第一个变化的 schema token 起失效（`@deepseek-ai/dsh-mcp-client` README:191-195）；还需要「先列可用、再调用」的两步协议；mcp-manager 的换实例路径还有 *A rebuild has a tool gap*。
3. **`context7-mcp` 与 `parallel-search-mcp` 与 preset 自带的 `web_search` / `web_fetch` 重叠**，属于同一能力的两套入口。

## 决策

1. **4 个 MCP 从 core 移出**，落到两个领域组：`code-intel`（`codegraph-mcp`、`grep-app-mcp`）与 `web-research`（`context7-mcp`、`parallel-search-mcp`），按工作区激活。
2. **砍掉 `context7-mcp` 与 `parallel-search-mcp`**（原 Q7「砍掉」）：它们的典型用途（查文档、搜网页）由宿主 `web_search` / `web_fetch` 覆盖；保留 `web-research` 组的定义，但默认不激活、不含这两个 server。
3. **做 L2 薄网关**（原 Q7「是」）：HNFlow 侧常驻两个工具 `mcp_tools`（列出某个 server 的工具）与 `mcp_call`（调用），面向低频 server。网关不常驻挂载 server，用时才连。
4. **不用 `dsh-mcp-manager` 做按需开关**：它是 global plane，看不见 HNFlow 按 agent scope 挂的实例，同名还会撞 `serverName`。

## 后果

- 新建工作区默认不挂任何 MCP；做代码调查时才激活 `code-intel`，做文档查证时用宿主自带搜索。
- 固定开销可复述：`▤` 预览的「MCP」一段从「4 个 server 的工具 schema」变为 0；L2 网关只占 2 个工具定义。
- 代价：低频 server 的调用多一次来回（先 `mcp_tools` 再 `mcp_call`）；网关自身的 schema 与错误处理要写。
- 被否掉的替代：
  - 保留 core 常驻、靠 `enabled: false` 逐个关：用户仍要理解 4 个 server 是什么，且默认开销不变。
  - 会话内懒加载所有 server：KV 前缀失效 + 两步协议 + rebuild gap，净收益为负。
  - 全量改用 `dsh-mcp-manager`：plane 不匹配，且看不见 agent scope 实例。
