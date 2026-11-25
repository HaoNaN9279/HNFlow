# ADR-0005 移除能力组版本管理

- 状态：已采纳
- 日期：2026-11-25
- 决策者：HaoNaN
- 影响范围：`src/hnflow_stack/`、`capability-groups/` 目录形态、`stack.json`、`plugins/dsh/lib/service.js` 的流程库死代码、`tests/`

## 背景

能力组版本机制要求三处手工同步：目录名 `<version>/`、`group.json` 的 `version`、`stack.json` 的 `core.version` 或 `groups[].version`。同步失败的唯一后果是 `resolve` 里一条 warning（`src/hnflow_stack/resolve.py:120-150`）。

同时，这套机制没有消费者：

- 插件侧不读组版本（`plugins/dsh/lib/` 无任何 `version` 字段的读取）。
- 运行的复现靠 `definition` 快照 + `contentHash` + `lockfile`（`plugins/dsh/lib/service.js:1521-1532`、`plugins/dsh/lib/flow/publish.js:139-160`），与组版本无关。
- 项目本地组（`.hnflow/groups/<name>/`）本来就没有版本层（`src/hnflow_stack/loader.py:145-146`）。

而内容改动多为改几个字、增删一两句——每次都要判断「该不该升版本、升哪一位」，成本落在写内容的人身上，收益为零。历史本来就有 git。

## 决策

1. **目录不带版本**：`capability-groups/core/<version>/` → `capability-groups/core/`，`capability-groups/domain/<name>/<version>/` → `capability-groups/domain/<name>/`。
2. **`group.json` 删除 `version` 字段**（原 Q1：删除最彻底，不做「可选标签」）。子组的 `version` 一并取消，不再有「根版本传递」。
3. **`stack.json` 删除 `core` 段**（原 Q2）。core 由解析器默认决定（`default_core()`）；`groups[]` 只写名字，不写版本。
4. **loader 双形态过渡**（原 Q4）：目录带版本与不带版本都能加载；带版本的路径被忽略版本语义，按「组根」处理，使旧仓库、旧分支、旧文档里的路径不会立刻失效。
5. **工具版本保留**：`tools/<name>/<version>/tool.json` 与被 `tool:<guid>@v<version>` 钉住的引用不动——工具是外部资产，有独立发布节奏；这次只动内容。
6. **清除流程库死代码**（原 Q3）：`promote` / `publish` / `rollback` / `listLibrary`（`plugins/dsh/lib/service.js:1885/1996/2092/1987`）工具面已不暴露（`plugins/dsh/test/author.test.js:106`），一并删除；`lockfile` 保留。
7. **不引入替代版本号**：不加 revision 自增、不加 git tag 约定、不加日期号。需要「哪一版内容跑出了这个结果」时，从 run 的 `definition` 快照取。

## 后果

- 解析器侧约 15 个文件机械改动：`loader.py`（版本选择与校验）、`model.py`（`GroupRef.version`、`stack.json` 序列化）、`groups.py`（`_wanted_versions`）、`project.py`（`name@version` 解析）、`cli.py`（`init --core`、`info --group-version`、`activate group@version`）、`resolve.py`（版本回退告警）、`repo.py`（默认 core）。
- 测试是主要工作量：`tests/conftest.py:38-71` 造的是 `core/0.1.0/` 树，`test_cli.py`、`test_core_content.py:32`、`test_flows.py`、`test_groups.py`、`test_hierarchy.py` 都断言版本。
- 用户可见变化：`hnflow-stack init --core core@0.1.0` 简化为 `--core core`；`activate <group>@<version>` 只接受组名；`resolve` 不再产生版本相关 warning。
- 被否掉的替代：
  - 只在重大不兼容时新建版本目录：仍然要判断「算不算不兼容」，判断成本照旧，只是频率低一些。
  - `group.json` 保留 `version` 作人类可读标签：多一个必填字段要维护，且会诱导「版本有意义」的误读。
  - 用 git tag / 日期 / 提交号当版本：把版本语义挪到仓库，跨仓库复制内容时立刻失效。
- 代价：失去「同一份内容并存两个版本、按项目选择」的能力。需要并存时用项目本地组（`.hnflow/groups/<name>/`）按名遮蔽（`src/hnflow_stack/loader.py:68-73`）。
