---
id: T0010
title: 流程库死代码清理
status: done
plan_rev: 7
depends_on: []
adr: ADR-0005
verify: "cd plugins/dsh && node test/run.mjs；.\\pytest-sandbox.py tests -q；hnflow-stack validate"
done_means: 插件里不再有流程库/refs/revision 快照层（AssetStore、Resolver、WorkspaceStore、promote/publish/rollback/listLibrary 全无）；run 只靠定义快照复现；两套测试全绿
reviewed_by: "HaoNaN"
reviewed_at: "2026-11-25"
updated: 2026-11-25
---

## 目标

`promote` / `publish` / `rollback` / `listLibrary` 是流程库残留：工具动作表里本来就不暴露，但 `service.js`、`lib/resolve.js`、`lib/assets.js`、`lib/workspace.js`、`lib/diff.js`、`lib/flow/publish.js` 仍在维护「资产库 + refs + revision 快照」这一整套。清掉它，把「流程即能力组文件」做实。

## 步骤

1. 摸清运行路径：`resolveGroupFlow`（能力组计划）是唯一活着的解析入口，`flowOf` 优先用 run 的 `definition` 快照；库层只服务旧 run 与已不导出的库函数。
2. `service.js`：删 `promote`/`publish`/`previewPublish`/`rollback`/`listLibrary`/`libraryAssets`/`addRef`/`removeRef`/`renameRef`/`pinRef`/`history` 与辅助 `resolveKey`/`rejectLocal`/`refForKey`/`storesFor`；`flowOf` 没有快照时抛 `definition-missing`。
3. 删除 `lib/resolve.js`（`Resolver`/`createStores`）、`lib/workspace.js`（refs/overrides）、`lib/diff.js`（只服务 publish 预览）。
4. `lib/assets.js` 收缩成 `lib/files.js`：只留 `definitionProblems`/`normalizeFolder`/`withFlowIdentity`/`writeJson`/`readJsonOrNull`；`AssetStore`/`AssetError` 删除。
5. `lib/flow/publish.js` 收缩成 `lib/flow/lockfile.js`：只留 `contentHash`/`buildLockfile`/`lockfileProblems`；`publishFlow` 删除。
6. `lib/paths.js` 删 `libraryRoot`/`refsPath`/`overridesDir`/`overridePath`/`revisionsDir` 与四个常量；`config.js`、`index.js` 删 `libraryRoot`；`HnflowError` 移进 `lib/errors.js`。
7. `catalogueEntry` 去掉 revision/override/drift 字段；测试与 `seedWorkspace` 去掉 `libraryRoot` 与 `library` 目录；补一条「流程文件删掉后 run 仍能推进」的用例。

## 进展日志

- 2026-11-25 调查：`lib/assets.js` 416 行、`resolve.js` 282、`workspace.js` 238、`diff.js` 101、`flow/publish.js` 161；`service.js` 里 11 个库函数与 4 个辅助函数，公开面（`return {...}`）一个都没有导出，`client.js` 也没有库调用——纯死代码。
- 2026-11-25 删除：5 个文件下线（`assets.js`/`resolve.js`/`workspace.js`/`diff.js`/`flow/publish.js`），新增 `files.js`/`errors.js`/`flow/lockfile.js`；`service.js` 2464 行（原 2771），`git diff --stat` = `21 files changed, 47 insertions(+), 1602 deletions(-)`。
- 2026-11-25 测试：`node test/run.mjs` 189 个用例 188 通过 1 跳过；新增用例「a run keeps its own definition after the flow file disappears」覆盖快照复现；Python 104 通过。

## 阻塞

无。

## 验收记录

```
$ cd plugins/dsh && node test/run.mjs
# tests 189
# pass 188
# fail 0
# skipped 1

$ .\.venv\Scripts\python.exe pytest-sandbox.py tests -q
104 passed in 3.05s

$ hnflow-stack validate
ok
groups: 1
rules: 5
```

`plugins/dsh/lib/` 现有模块中没有 `assets.js`、`resolve.js`、`workspace.js`、`diff.js`、`flow/publish.js`；`grep -r "AssetStore\|createStores\|publishFlow\|libraryRoot" plugins/dsh` 无命中（`capability/lib/resolve.js` 是另一套能力组解析，保留）。
- 2026-11-25 人验收：接受，依据：交付记录（评审卡成形前，plan revision 7）
