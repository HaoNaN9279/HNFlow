---
id: T0011
title: 规则文件命名去掉两位序号
status: done
plan_rev: 11
depends_on: []
adr: [ADR-0005]
verify: ".\.venv\Scripts\python.exe pytest-sandbox.py tests -q；cd plugins/dsh && node test/run.mjs；hnflow-stack validate"
done_means: 仓库里没有带两位序号的规则文件，也没有指向旧文件名的引用；规则仍按 priority 正确排序
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

规则文件的加载顺序由 frontmatter 的 `priority` 决定，文件名不再承担排序职责。
去掉 `00-global.md`、`02-caveman-full.md`、`30-project-protocol.md`、`00-game-dev.md`
这类两位序号前缀，文件名与规则的 `name` 一致。

## 步骤

1. `capability-groups/core/rules/00-global.md` → `global.md`（`priority: 10`）。
2. `capability-groups/core/rules/30-project-protocol.md` → `project-protocol.md`（`priority: 30`）。
3. `capability-groups/domain/game-dev/rules/00-game-dev.md` → `game-dev.md`（`priority: 10`）。
4. 修所有引用：`core/references/project-truth.md`、`docs/plans/plan.md`、`docs/specs/resolve-api.md`、
   `plugins/dsh/README.md`、`AGENTS.md`、`ARCHITECTURE.md`、`README.md`、`tests/*`、
   `.tasks/T0002`、`.tasks/T0004`。
5. 跑 `validate`、`resolve`、Python 与插件两套测试。

## 进展日志

- 2026-11-25：三个规则文件用 `git mv` 改名；`group-authoring/references/rule.md:89` 本来就写着
  「不加数字前缀；需要固定先后时调 `priority`」，改名后文档与仓库终于一致。
- 2026-11-25：引用同步完成，`tests/conftest.py`、`test_core_content.py`、`test_groups.py`、
  `test_hierarchy.py`、`test_preview.py` 的路径断言改指新文件名。

## 阻塞

无。

## 验收记录

```
$ hnflow-stack validate
ok / groups: 1 / rules: 2

$ hnflow-stack resolve --json --mode capabilities
rules: global(10), project-protocol(30)   # 顺序即 priority
paths: rules/global.md, rules/project-protocol.md
```

`.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → 104 passed in 3.06s；
`node test/run.mjs` → 197 tests, 196 pass, 0 fail, 1 skip。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 11）
