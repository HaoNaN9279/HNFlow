---
id: T0012
title: 统一临时目录与清理动作
status: done
plan_rev: 12
depends_on: []
adr: [ADR-0008]
verify: ".\.venv\Scripts\python.exe pytest-sandbox.py tests -q；cd plugins/dsh && node test/run.mjs；hnflow-stack tmp status --json"
done_means: 临时内容只有一个落点 .hnflow/tmp/；规则、ignore、CLI 与插件动作都能清；仓库根不再有 tmp_*.py
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

按 ADR-0008 给开发过程的临时内容一个唯一落点与一条清理路径：统一写 `.hnflow/tmp/`，
任务收尾全清，不保留天数底；命令行与插件工具都能查、能清；验收需要的东西不许放进去。

## 步骤

1. 规则：`capability-groups/core/rules/project-protocol.md` 加第 7 条（临时内容只写
   `.hnflow/tmp/<任务>/`，任务收尾删除，验收产物不进 tmp，提交前 `git status` 干净）。
2. 技能：`capability-groups/core/skills/task-loop/SKILL.md` 收尾清单加一条删除本次临时目录。
3. `.gitignore`：用 `.hnflow/tmp/` 替换 `temp/`、`testtmp/`、`.tmp/`、`.pytest-tmp/`、
   `pytest-basetemp/` 五条散落条目。
4. `pytest-sandbox.py`：basetemp 从仓库根改到 `.hnflow/tmp/pytest`，父目录不存在先建。
5. Python：`src/hnflow_stack/tmpdir.py`（`scratch_root`/`scan`/`clean`，路径越界与符号链接拦截）
   + `cli.py` 增加 `tmp status|clean`（`--json`、`clean --yes`，默认只说将删什么）。
6. 插件：`plugins/dsh/lib/tmpdir.js` + `hnflow` 工具动作 `tmp_status`/`tmp_clean`
   （`tmp_clean` 需要 `yes: true` 才真删）。
7. 删除已提交的 5 个 `tmp_*.py`（`tmp_measure.py`、`tmp_measure2.py`、`tmp_merge.py`、
   `tmp_patch.py`、`tmp_patch2.py`）。
8. 文档同步：`plugins/dsh/README.md`（临时目录与两个动作）、`ARCHITECTURE.md`（项目拥有的
   文件加 `.hnflow/tmp/`）、`AGENTS.md`（一句话）、`docs/plans/plan.md` revision 12。

## 进展日志

- 2026-11-25：确认问题——5 个一次性脚本随 `d81e2c8` 提交进仓库；`.gitignore` 里六条
  互不相干的临时忽略；没有任何清理动作。
- 2026-11-25：用户拍板 `.hnflow/tmp/`、范围含 CLI 与插件动作、任务收尾全清、
  已提交脚本本次删除。
- 2026-11-25：ADR-0008 落盘；规则第 7 条、`task-loop` 收尾第 2 条、`.gitignore` 收敛、
  `pytest-sandbox.py` basetemp 改道、`src/hnflow_stack/tmpdir.py` + `cli.py`、
  `plugins/dsh/lib/tmpdir.js` + `tmp_status`/`tmp_clean`、两个测试文件、
  `hnflow-controls` 技能同步；5 个 `tmp_*.py` 用 `git rm` 删除。
- 2026-11-25：清理规则生效后第一件事——把测试刚生成的 `.hnflow/tmp/pytest`
  （1186 个文件、155401 B）删掉。

## 阻塞

无。

## 验收记录

- `hnflow-stack validate` → `ok / groups: 1 / rules: 2`。
- `hnflow-stack tmp status`（测试跑完、未清理时）→ `- pytest: 1186 file(s), 155401 B`；
  `hnflow-stack tmp clean`（dry-run）→ `would delete: 1 entr(y/ies), 1186 file(s), 155401 B`；
  `tmp clean --yes` → `deleted: 1 entr(y/ies), 1186 file(s), 155401 B`，随后 `status` → `empty`。
- 临时工程实测：`--project <tmp>` 下 `status` 报 `T0001: 1 file(s), 5 B` 与 `loose.txt`，
  `clean` 默认只列、带 `--yes` 删空，`status --json` 回 `entries: []`。
- `.\.venv\Scripts\python.exe pytest-sandbox.py tests -q` → `109 passed, 3 skipped in 2.27s`。
  3 个 skip 是 Windows 上无法创建符号链接的链接安全用例；同一逻辑由 JS 侧的 junction 用例覆盖。
- `cd plugins/dsh && node test/run.mjs` → `# tests 204 / # pass 203 / # fail 0 / # skipped 1`。
- `git ls-files "tmp_*.py"` → 空；`git diff --cached --shortstat` → `24 files changed,
  772 insertions(+), 170 deletions(-)`。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 12）
