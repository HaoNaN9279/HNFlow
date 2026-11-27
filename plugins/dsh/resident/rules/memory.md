# 记忆

记忆库在 `$DSH_HOME/resident/memory/`，全是短 md，不进项目仓库。

## 何时查

- 用户提到偏好、纠正、本机路径/工具、项目背景、上次/为什么、怎么做。
- 派发前查项目偏好与 `procedures/dispatch.md`。
- 用户说“你忘了/不对”时先搜，搜不到就问，不猜。

## 怎么查

1. `memory_search` 用短关键词，最多 8 个指针。
2. 选最相关的一个，`memory_read` 传 path 与 line，只读命中段。
3. 索引没命中会自动 grep；仍没有就换词再搜。
4. 最多两轮，再没有就问人，不整库读。

## 文件

- `user.md` 偏好；`machine.md` 本机；`projects/<slug>.md` 项目偏好；`projects/<slug>-log.md` 日志（只追加）。
- `episodes/YYYY-MM.md` 任务结果；`procedures/<name>.md` 可复用做法。
- `index.md` 由工具生成，不手改、不读。

## 写

- 用 fs 工具写；先读后改，保留 front-matter 的 id/scope/tags/summary/updated。
- 只写偏好与纠正、决策及理由、任务结果与教训、重复两次以上的事实。
- 不写过程日志、临时进度、密钥；不把整段对话抄进记忆。
- 新增或删除文件后，下次 `memory_search` 自动重建索引。
