---
id: T0005
title: 能力组版本管理移除
status: done
plan_rev: 3
depends_on: []
adr: ADR-0005
verify: ".\.venv\Scripts\python.exe pytest-sandbox.py tests -q；cd plugins/dsh && node test/run.mjs；hnflow-stack resolve --json --mode capabilities"
done_means: 目录与 group.json 不再有版本；stack.json 不再钉 core；旧形态仓库仍能解析；解析输出与文档一致
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

去掉能力组版本这层没有消费者的机制：目录名、`group.json`、`stack.json` 三处不再需要同步；run 复现继续由定义快照承担；工具版本保留。

## 步骤

1. `src/hnflow_stack/loader.py`：去掉根组必填 `version`、`name/version must match the directory`、子组版本一致性校验；`_select_version` 保留双形态过渡（`<base>/group.json` 优先，旧 `<base>/<version>/group.json` 仍可加载）；`_discover_repo_groups` 两种布局都可发现。
2. `model.py`/`groups.py`/`project.py`/`cli.py`/`resolve.py`/`repo.py`：`stack.json` 不再写 `core` 段，`groups` 只写 `name`；`parse_ref` 忽略 `@version`；core 固定按名加载，不再有"回退到最新 core"告警；`groups_document`/`_group_summary` 的 `version` 保留为恒空字段（插件零改动）。
3. 工具版本不动（`tools/<name>/<version>/tool.json`、`tool:<guid>@v<version>`）。
4. 仓库内 20 个 `group.json` 删 `version`；`capability-groups/**` 目录扁平化；本仓库 `.hnflow/stack.json` 重写为 `{"schema_version":2,"agents":[],"groups":[]}`。
5. 测试：`tests/conftest.py` 与全部 test_*.py 改为无版本语义；新增/改写「旧 stack 的 core 段被忽略」「项目组的 `@version` 被忽略」用例。
6. 文档与 core 内容：`ARCHITECTURE.md` §3/§4/§5、`docs/specs/resolve-api.md`、`README.md`、`plugins/dsh/README.md`、`rules/group-authoring.md`、`agents/hephaestus.md`、`commands/group-new.md`/`group-validate.md`、`skills/custom-*`/`flow-*`、`references/hnflow-v2.md`、`domain/photoshop` 两处路径。
7. 流程库死代码清理（Q3）拆到 T0010：它牵动 `AssetStore`/`Resolver`/`WorkspaceStore`/插件左栏，规模与风险都超出本任务。

## 进展日志

- 2026-11-25：目录扁平化（core + 11 领域组）；`loader`/`model`/`repo`/`project`/`groups`/`resolve`/`cli` 改完；20 个 `group.json` 去版本；`stack.json` 重写。
- 2026-11-25：`resolve.py` 删除 core 回退块，改为按名加载；`project.py` 的 `lock.json` 不再写 `core`。
- 2026-11-25：`plugins/dsh/lib/service.js` 两处默认栈与项目 `group.json` 去版本。
- 2026-11-25：pytest 在 DSH 沙箱下无法创建 `0o700` 目录（`PermissionError: [WinError 5]`），新增仓库根 `pytest-sandbox.py`（`os.mkdir`/`os.makedirs` 强制 `0o777`，并注入 `--basetemp=pytest-basetemp -p no:cacheprovider`）。用法见该文件头部。
- 2026-11-25：文档与 core 制作内容全面去版本；`version` 在解析输出里保留为恒空字段，已在 `resolve-api.md` 注明。
- 2026-11-25：旧形态兼容靠 `loader._select_version` 与 `_discover_repo_groups`，`group.json` 里遗留的 `version` 字段被忽略而不是报错。
- 2026-11-25：13 个被 PowerShell 写回 CRLF 的源文件归一为 LF（`.gitattributes` 是 `eol=lf`）；顺手清掉沙箱实验遗留的 `y1/`、`y2/`，`git add -A` 后无 CRLF 警告。

## 阻塞

无（Q1–Q4 已拍板，Q3 拆到 T0010）。

## 验收记录

```
$ .\.venv\Scripts\python.exe pytest-sandbox.py tests -q
104 passed in 3.30s

$ cd plugins/dsh && node test/run.mjs
# tests 188
# pass 187
# fail 0
# skipped 1

$ hnflow-stack resolve --json --mode capabilities
{"schema_version":2,"active":true,"mode":"capabilities",...,"core":{"name":"core","version":"",...}

$ hnflow-stack validate
ok
groups: 1
rules: 4
```
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 3）
