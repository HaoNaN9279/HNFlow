---
id: T0016
title: 移除 code-intel，grep.app 收进 core
status: done
verify: 'hnflow-stack --repo . --project . validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs'
done_means: code-intel 组与 codegraph 工具包删除；grep.app 在 core 可列出 searchGitHub；core 新增 grep-app 技能；git-master/agents 删除；三套测试全绿
adr: [ADR-0013]
depends_on: [T0006]
updated: 2026-11-26
---

## 做什么

- 删除 `capability-groups/domain/code-intel/`（`group.json`、`rules/code-intel.md`）与 `tools/codegraph-mcp/`。
- 把 `grep_app_official` 的 tool 引用加入 `capability-groups/core/group.json`，并授予 `net`。
- 新增 `capability-groups/core/skills/grep-app/SKILL.md`：何时用、`mcp_tools`/`mcp_call` 调法、反例。
- 删除 `capability-groups/core/skills/git-master/agents/openai.yaml`（及空目录）。
- 同步 `tests/test_core_content.py` 的技能集合；ADR-0013、log 索引、plan revision 17。

## 做完是什么样

- `capability-groups/domain/code-intel/` 与 `tools/codegraph-mcp/` 不存在。
- core 解析出的 MCP 含 `capability:core_grep_app_official`，`mcp_tools` 可列出 `searchGitHub`。
- core 技能数为 8，`grep-app` 在索引中；`git-master` 下没有 `agents/`。

## 验收

**结论**：code-intel 退场，grep.app 收进 core；git-master/agents 删除；三套测试全绿。
**看这三处**：`capability-groups/core/skills/grep-app/SKILL.md:14`、`capability-groups/core/group.json:11`、`docs/decisions/ADR-0013-code-intel-convergence.md:1`
**复现**：`hnflow-stack --repo . --project . validate` → ok/groups:1/rules:2；`pytest-sandbox.py tests -q` → 109 passed, 3 skipped；`node test/run.mjs` → 203 pass, 0 fail
**没碰**：`plugins/dsh/lib/`、`tools/grep-app-mcp/`、`docs/specs/`
**建议**：接受后提交 `T0016:` 并归档。

**验收**：2026-11-26 人验收：接受。
