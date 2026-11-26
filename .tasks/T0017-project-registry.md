---
id: T0017
title: 项目登记表与反查命令
status: done
adr: [ADR-0014]
depends_on: [T0016]
verify: 'hnflow-stack --repo . --project . validate; .\.venv\Scripts\python.exe pytest-sandbox.py tests -q; cd plugins/dsh && node test/run.mjs'
done_means: DSH 激活与 init/activate 都会 upsert 仓库根 projects.local.json；hnflow-stack projects [--json] 可读；AGENTS 有查询规则；validate 与两套测试全绿
updated: 2026-11-26
---

## 做什么

1. 在 HNFlow 仓库根新增 `projects.local.json`（加入 `.gitignore`），记录 `path`、`name`、
   `hnflow_repo`、`first_seen`、`last_seen`；按路径去重、原子写、损坏不覆盖。
2. 插件在 HNFlow 会话激活且计划可用后 upsert；`hnflow-stack init` / `activate` 成功后也 upsert。
   写失败只告警，不阻断激活。
3. 新增 `hnflow-stack projects [--json]`：默认表格按 `last_seen` 倒序并标 `missing` /
   `no stack`；JSON 附 `exists`、`has_stack`。
4. `AGENTS.md` 增加“项目登记表”查询规则；同步 spec、ADR-0014、plan、README、ARCHITECTURE。

## 做完是什么样

- 用 DSH 打开一个项目后，仓库根出现一条该项目记录；再次激活只更新 `last_seen`。
- `hnflow-stack projects --json` 能列出全部记录、仓库与文件路径；路径失联有标记。
- 改能力组或架构前，Agent 能按 AGENTS 规则先查登记表再逐个检查 `.hnflow`。
- 文件被 git 忽略，`git status` 不出现；登记表损坏时激活仍成功，只打印 warning。

## 验收

**结论**：项目登记表落地：DSH 激活与 init/activate 都 upsert 仓库根 gitignored 文件；
`hnflow-stack projects [--json]` 只读反查；AGENTS 查询规则已写入；三套检查全绿。

**看这三处**：`src/hnflow_stack/projects.py:70`（去重/保留 first_seen/原子写）、
`plugins/dsh/capability/index.js:926`（会话计划可用后写一次）、`src/hnflow_stack/cli.py:388`
（projects 命令）。

**复现**：`hnflow-stack --repo . --project . validate` → ok/groups:1/rules:2；
`.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → 120 passed/3 skipped；
`cd plugins/dsh && node test/run.mjs` → 210 pass/0 fail/1 skip。

**没碰**：`plugins/dsh/lib/`、`capability-groups/`、`docs/specs/resolve-api.md`。

**建议**：接受后提交 `T0017:` 并归档。

**验收**：2026-11-26 人验收：接受。

