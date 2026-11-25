# ADR-0008：临时内容统一放 `.hnflow/tmp/` 并由工具清理

- 状态：已采纳
- 日期：2026-11-25
- 决策者：用户（拍板）+ 会话 Agent（提案）
- 影响范围：`project-protocol` 规则、`.gitignore`、`pytest-sandbox.py`、`hnflow-stack tmp`
  子命令、`hnflow` 工具的 `tmp_status`/`tmp_clean` 动作、`task-loop` 技能、`ARCHITECTURE.md`

## 背景

开发过程会持续产生临时内容：一次性脚本、数据抽样、合并/改写的中间稿、测试的
basetemp。仓库此前没有约定落点，结果是

- 5 个一次性脚本（`tmp_measure.py`、`tmp_measure2.py`、`tmp_merge.py`、`tmp_patch.py`、
  `tmp_patch2.py`）随 `d81e2c8` 一起提交，成为仓库噪音；
- `.gitignore` 里散落 `temp/`、`testtmp/`、`.tmp/`、`.pytest-tmp/`、`pytest-basetemp/`
  五条互不相干的忽略条目，靠逐个打补丁；
- 能挡提交，不能挡磁盘增长：没有清理动作，也没有人在任务收尾时负责删。

## 决策

1. **唯一落点**：`<repo>/.hnflow/tmp/`，按任务 id 或用途分子目录（`T0012/`、`pytest/`、
   `adhoc/`）。不建 `tmp/`、`temp/`、`.tmp/` 等其他名字。
2. **语义**：临时内容可随时整目录删除，删除不影响任何验收结论。验收需要的产物写进
   任务契约、`docs/` 或工具包，不写 tmp。
3. **不进真相层**：`ARCHITECTURE.md`、`docs/specs/`、ADR、任务契约里不出现 tmp 路径。
4. **保留策略：全清，不留天数底**。任务收尾删除自己的子目录；`tmp clean` 默认删除
   全部条目（先 dry-run 打印，`--yes` 才动手）。
5. **两个入口，同一语义**：命令行 `hnflow-stack tmp status|clean`（shell/人/脚本），
   插件工具 `hnflow` 的 `tmp_status`/`tmp_clean` 动作（会话内 Agent）。JS 侧自己实现
   文件操作，不依赖 Python CLI 在 PATH 上。
6. **安全**：只操作解析后仍在 `.hnflow/tmp` 真实路径内的条目，拒绝符号链接与 junction，
   被占用的条目跳过并报告，不中断。
7. **顺带收敛**：`.gitignore` 用一条 `.hnflow/tmp/` 替换五条散落条目；`pytest-sandbox.py`
   的 basetemp 改到 `.hnflow/tmp/pytest`；删除已提交的 5 个 `tmp_*.py`。
8. **与运行产物分开**：工作流 run 的定义快照、收件箱、节点产物在 `$DSH_HOME/hnflow/state`，
   那是有归属的数据，不可随手删；tmp 是仓库内的草稿区。

## 后果

- 仓库根不再允许出现临时脚本；提交前 `git status` 必须是干净的。
- 临时内容被删除是常态，跨任务排障要看任务契约与 run 记录，不能指望 tmp 里还有现场。
- 两处实现（Python CLI 与插件 JS）要保持同一语义；测试各覆盖一份，路径安全规则两边都测。
- `task-loop` 的收尾多一步：删本次的 `.hnflow/tmp/<任务>/`。

## 被否掉的替代

- **用系统临时目录**（`$env:TEMP`）：跨会话、跨工具不可见；DSH Windows 沙箱对 `0o700`
  目录还有 ACL 问题，统一清理更难。
- **仓库根 `tmp/`**：根目录已有多个临时名字，再加一个不解决问题，且更像可提交内容。
- **全放 `$DSH_HOME/hnflow/tmp`**：多项目草稿混放，清理容易误伤，也与运行产物混淆。
- **只靠 `.gitignore`**：挡得住提交，挡不住磁盘增长，也没人负责删。
- **按天数保留（如 7 天）**：用户选择不留底；需要保留的东西本来就不该进 tmp。
- **pre-commit 钩子强制**：插件无法保证用户仓库装了钩子，Agent 的提交路径也不止一条。
