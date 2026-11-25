---
id: T0007
title: to-html 静态资产搬出 core
status: done
plan_rev: 6
depends_on: []
adr: [ADR-0007]
verify: "hnflow-stack validate；hnflow-stack tool list | findstr to-html；node test/run.mjs；pytest-sandbox"
done_means: core 目录里不再有 MB 级静态资产；技能仍能生成自包含页面；工具包被 core 引用
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

`capability-groups/core/skills/to-html/` 里的 5 个静态资产（`echarts.min.js`、`math.min.js`、
`alasql.min.js`、`pico.min.css`、`example-demo.html`，约 2.3MB）搬出 core，改由工具包
`tools/to-html/0.1.0/` 提供，core 只保留技能正文并用 `tool:` 引用资产包（ADR-0007）。

## 步骤

1. 新建 `tools/to-html/0.1.0/assets/`，`git mv` 五个资产进去。
2. 写 `tool.json`：`provider: "assets"`、`run: null`、`mcp: null`、`permissions: ["fs"]`。
3. `capability-groups/core/group.json` 的 `tools` 与 `tool_permissions` 增加该工具。
4. `skills/to-html/SKILL.md` 的资产路径改指 `tools/to-html/0.1.0/assets/`，并说明仓库根取自
   `resolve --json` 的 `repository`。
5. `tools/README.md` 的 provider 列表新增 `assets` 并写明不可执行。

## 进展日志

- 2026-11-25：五个资产 `git mv` 到 `tools/to-html/0.1.0/assets/`；`tool.json` 用
  `provider: "assets"`（无入口，只提供文件），guid `b737332bb0a728e1401cc116ff5107c8`。
- `core/group.json` 增加 `tool:b737…@v0.1.0`，`tool_permissions` 给 `["fs"]`。
- `SKILL.md` 三处路径与"禁止直接引用"条款改指资产包；`tools/README.md` 增加 `assets` 说明。
- `validate` 输出 `ok / groups: 1 / rules: 5`；`tool list` 显示 `to-html@0.1.0 [assets]`；
  `resolve --json` 无 warning。

## 阻塞

（无）

## 验收记录

```text
$ hnflow-stack --repo . --project . validate
ok
groups: 1
rules: 5

$ hnflow-stack --repo . --project . tool list | findstr to-html
tool:b737332bb0a728e1401cc116ff5107c8@v0.1.0  to-html@0.1.0  [assets]  to-html 技能的离线资产包：…

$ cd plugins/dsh && node test/run.mjs
# tests 188 / # pass 187 / # fail 0 / # skipped 1

$ .\.venv\Scripts\python.exe pytest-sandbox.py tests -q
104 passed
```
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 6）
