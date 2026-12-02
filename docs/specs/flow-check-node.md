# Flow check 节点

DSH 插件把确定性命令检查注册成额外节点 kind `check`（ADR-0040）。命令只来自项目登记表 `.hnflow/checks.json`；flow 里只写 id。

## 登记表

`.hnflow/checks.json`，位于项目根：

```jsonc
{
  "version": 1,
  "concurrency": 2,
  "failFast": false,
  "checks": {
    "lint": {
      "argv": ["node", "test/run.mjs"],
      "cwd": "plugins/dsh",
      "timeoutMs": 120000,
      "env": { "CI": "1" },
      "group": "unit"
    }
  }
}
```

- `version` 必须为 `1`；`checks` 不能为空。
- id 匹配 `^[a-z][a-z0-9]*(?:-[a-z0-9]+){0,4}$`。
- entry 只接受 `argv`、`cwd`、`timeoutMs`、`env`、`group`、`cacheable`、`inputs`、`cacheVersion` 八个字段；`argv` 必填、非空字符串数组、不含 NUL。
- `cacheable` 缺省 `false`；为 `true` 时必须声明非空 `inputs`（相对 glob，不能逃逸项目根），否则报 `check-registry-invalid`。
- `cacheVersion` 缺省 `1`，用于手动让缓存失效。
- 顶层 `cache` 可选：`{ enabled: false, dir: ".hnflow/cache/checks", maxEntries: 500, maxBytes: 209715200, toolchainDigest: "" }`；`dir` 必须在项目根内，`maxEntries`/`maxBytes` 为非负整数。
- `cwd` 相对项目根，解析（`realpath`）后必须仍在项目根内且可访问。
- `timeoutMs` 取 1–600000，缺省 120000。
- `env` 只能使用白名单键：`PATH`、`PATHEXT`、`SystemRoot`、`SYSTEMROOT`、`COMSPEC`、`TEMP`、`TMP`、`HOME`、`USERPROFILE`、`LANG`、`LC_ALL`。
- `concurrency` 取 1–8，缺省 1；同一项目内所有 check 节点共享这个并发上限。
- `failFast` 为布尔，缺省 `false`；为 `true` 时同批首个失败会中止该节点剩余的 check。
- `group` 缺省 `default`；同一 group 的 check 串行，不同 group 可并行。

登记表缺失、损坏、为空分别报 `check-registry-missing`、`check-registry-invalid`、`check-registry-empty`。

## 节点

```jsonc
{ "id": "verify", "type": "check", "checks": ["lint", "typecheck"] }
```

- 用 `checks` 数组引用登记 id；旧的单数 `check: "<id>"` 仍可读，但两者不能同时出现。
- 只引用登记 id。节点内出现 `argv`、`command`、`cmd`、`shell`、`cwd`、`timeout`、`timeoutMs`、`env`、`workingDir`、`output` 任一字段报 `check-command-inline`。
- 缺 id 报 `check-id-missing`；`checks` 不是非空 id 数组、或同时写了 `check` 与 `checks` 报 `check-id-invalid`；id 不在登记表报 `check-unknown`。
- 固定输出：`{ accepted: true, results: [{ check, accepted, exitCode, startedAt, finishedAt, durationMs, skipped?, cache?, inputsChanged? }], receipts: [...], receipt: {...} }`。
- `results` 按 `checks` 数组顺序返回，不按完成顺序；`failFast` 中止项带 `skipped: true`、没有 `exitCode`。
- 非零退出报 `check-failed`，超时报 `check-timeout`，执行中树变化报 `check-inputs-changed`；节点失败即阻断，不跳过、不静默通过。
- 产物类型 `check`，来源记 `plugin`。

receipt 字段：`check`、`argv`、`cwd`、`exitCode`、`signal`、`startedAt`、`finishedAt`、`durationMs`、`stdoutHash`、`stderrHash`（`sha256:<hex>`，覆盖文本与字节数）、`stdoutBytes`、`stderrBytes`、`stdoutTruncated`、`stderrTruncated`。

## 并行语义

- 节点内多个 check 按 `checks` 顺序调度；执行完成顺序不保证，输出顺序固定。
- 同一 group 串行，不同 group 并行；并行度受登记表 `concurrency` 限制。
- 多个 check 节点并存时共享同一项目的并发上限，不按 id 复用结果。
- `failFast: true` 时首个失败（含超时）中止同批运行中的命令并杀掉其进程树，未开始的标记 `skipped`。

## 缓存

默认关闭（`cache.enabled: false`），行为与无缓存一致；开启后只有 `cacheable: true` 的 check 参与。

- key：`sha256("check-cache-v1" | id | argv | cwd | env 白名单 | timeoutMs | cacheVersion | inputsDigest | repoFingerprint | toolchainDigest)`，不含时间、run id、branch。
- `repoFingerprint`：`git rev-parse HEAD` + `git diff --binary --no-ext-diff HEAD --` + 未跟踪非忽略文件内容哈希 + `.hnflow/checks.json` 内容；非 git 仓库或 git 失败时缓存不可用。
- `inputsDigest`：声明的 `inputs` glob 匹配文件的内容哈希，覆盖 git 忽略但检查会读的文件。
- 执行前后各算一次 key；不一致时不写缓存：`cacheable` 返回 `check-inputs-changed`，非缓存 check 只记 `results[].inputsChanged: true`。
- 只缓存成功结果。命中不重新 spawn：receipt 标 `cached: true`、`sourceRunId`、`sourceFinishedAt`、`inputsDigest`、`repoFingerprint`；`results[].cache = { hit: true, key, sourceRunId }`。
- 同一 key 的并发调用 single-flight；等待者结束后重算 key，仍 miss 才自己执行。
- 条目写在 `cache.dir`，tmp + rename，损坏 JSON 丢弃；超 `maxEntries`/`maxBytes` 按 mtime LRU 清理；目录不可写时降级为 miss。`.hnflow/cache/` 由 `.gitignore` 忽略。

## 执行边界

- `argv` 直接交给 `spawn`，`shell: false`，不经 shell 解释。
- 子进程 `cwd` 锁定在项目根内。
- 单命令超时或 `failFast` 中止时先杀进程树（win32 `taskkill /T /F`，POSIX 进程组）；宿主拒绝 tree kill 时退回杀直接子进程，脚本派生的孙进程可能残留。
- 环境只透传白名单，其余变量不带入。
- stdout/stderr 各截断 1 MB，receipt 记录字节数与截断标记。
- 命令来自项目登记表，执行权限等同项目代码；这不是 OS 级沙箱，登记表随项目评审与提交。

## 校验入口

- `hnflow_author validate`：definition 含 `check` 节点时按项目 `cwd` 载入登记表，校验 id 与登记表状态，返回上述错误码。
- `hnflow_author schema`：`notes.nodeTypes` 含 `check`（插件已注册时）。
- 执行：flow run 到 `check` 节点，成功产出 artifact 并把 receipt 交给下游与复核。
