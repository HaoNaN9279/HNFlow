# 项目登记表

`projects.local.json` 位于 HNFlow 仓库根，只在本机使用，被 `.gitignore` 忽略。它记录曾激活过
HNFlow 的项目，供能力组或架构调整时反查；它不是项目激活状态的真相。

## 文件

```json
{
  "schema_version": 1,
  "projects": [
    {
      "path": "D:/work/proj",
      "name": "proj",
      "hnflow_repo": "D:/workspace/HNFlow",
      "first_seen": "2026-11-26T13:54:05Z",
      "last_seen": "2026-11-26T13:54:05Z"
    }
  ]
}
```

- `path`、`hnflow_repo` 是绝对路径，统一 `/` 分隔；`name` 是项目目录名。
- 时间是 UTC RFC 3339、秒级、`Z` 结尾。
- 按 `path` 去重（Windows 不区分大小写）；更新时保留 `first_seen`，更新其余字段。
- 写入按 `path` 排序，使用临时文件 + 原子替换；文件损坏或 `schema_version != 1` 时不覆盖。
- 写入方：`plugins/dsh/capability/lib/projects.js`（DSH 激活）与 `hnflow-stack init` /
  `hnflow-stack activate`（CLI）；读取方：`hnflow-stack projects` 与 Agent。

## 写入时机

- DSH：预设选中、会话事件或 Agent 创建后，`resolve` 返回可用计划时写一次；每个会话最多一次。
- CLI：`init` 或 `activate` 成功后写一次。
- 写入失败只告警，命令与激活仍成功。

## 命令

```sh
hnflow-stack projects [--json]
```

- 默认输出表格，按 `last_seen` 倒序；路径不存在标 `(missing)`，没有 `.hnflow/stack.json` 标
  `(no stack)`。
- `--json` 输出 `{"schema_version":1,"repo":"...","file":"...","projects":[...]}`；每条附加
  派生字段 `exists` 与 `has_stack`，不写回文件。
- 只读：不创建、不修改、不清理登记表。
- 文件缺失时输出空列表；文件损坏时写 `stderr` 并以 `1` 退出。
