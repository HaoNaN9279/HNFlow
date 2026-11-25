---
id: T0006
title: MCP 归位领域组
status: done
plan_rev: 9
depends_on: []
adr: [ADR-0006]
verify: "hnflow-stack validate；resolve --json --mode capabilities 的 mcp 为空、core tools 为 3；激活 code-intel 后 mcp 出现；cd plugins/dsh && node test/run.mjs；.venv\\Scripts\\python.exe pytest-sandbox.py tests -q"
done_means: core 不再声明任何 MCP；服务器只在被激活的领域组里出现；模型面只有 `mcp_tools`/`mcp_call` 两个入口，不产生 `mcp__*` 工具
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

把 MCP 从 core 移到领域组，让工具 schema 只在需要它的工作区付费；同时给模型一个不挂载工具的按需入口，
避免「为了用一次搜索而常驻四个 server」的固定成本（ADR-0006）。

## 步骤

1. 新建 `capability-groups/domain/code-intel/`：`codegraph-mcp`（fs）、`grep-app-mcp`（net），附一条 `rules/code-intel.md` 说明取用顺序。
2. `capability-groups/core/group.json` 只留 `markitdown`、`hnflow-forge`、`to-html`（T0007 引入），删掉 4 个 MCP 引用与它们的 `tool_permissions`。
3. `context7-mcp` 与 `parallel-search-mcp` 不再被任何组引用（与宿主 `web_search`/`web_fetch` 重叠）；`tools/` 包保留，不删源码。
4. 新增 `plugins/dsh/lib/mcp-gateway.js`（按需连接：`withServer`、`planServers`、`findServer`、`listServerTools`、`callServerTool`、`resultText`，连接来自 `ctx.capability.planFor(cwd).mcp`）与 `plugins/dsh/lib/mcp-tools.js`（`mcp_tools`、`mcp_call` 两个工具）。
5. `plugins/dsh/index.js` 注册两个工具（`tools: 4` 面包屑），并加本地 `loadHarnessModule`（经 Loader `internal.import` 解析 `@modelcontextprotocol/client`）。
6. 同步文档与技能：`ARCHITECTURE.md` §8 边界、`plugins/dsh/README.md` 工具段、`plugins/dsh/skills/hnflow-controls/SKILL.md` 新增「按需使用 MCP server」节并删掉「修改仓库组版本」一行。

## 进展日志

- 2026-11-25：`code-intel` 组与规则落盘；core 的 `tools` 收缩到 3 项；`validate` → `ok / groups: 1 / rules: 2`，`resolve` → `core tools 3`、`mcp []`、`warnings []`。
- 2026-11-25：网关两个工具实现并注册；新增 `test/mcp-gateway.test.js`（9 个用例：归一化、禁用项、连接/关闭、参数校验、空计划、未知 server）。
- 2026-11-25：`test/plugin.test.js` 的工具断言从 2 项改为 4 项（`hnflow`、`hnflow_author`、`mcp_tools`、`mcp_call`）。
- 2026-11-25：`hnflow-controls/SKILL.md` 增加网关节；`README`/`ARCHITECTURE`/`plan.md` revision 9 同步。

## 阻塞

（无）

## 验收记录

- `hnflow-stack validate` → `ok / groups: 1 / rules: 2`。
- `hnflow-stack --repo . --project . resolve --json --mode capabilities` → `core tools 3`、`mcp []`、`warnings []`。
- `cd plugins/dsh && node test/run.mjs` → `# tests 197 / # pass 196 / # fail 0 / # skipped 1`。
- 未在真实 DSH 会话里跑 `mcp_tools`（本地没有可用的 MCP server 进程）；网关的连接路径按宿主 `dsh-mcp-client` 的 `probe.ts`/`transport.ts` 写法实现，单测用假 SDK 覆盖连接与关闭。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 9）
