# Flow check 节点

DSH 插件把确定性命令检查注册成额外节点 kind `check`（ADR-0040）。命令只来自项目登记表 `.hnflow/checks.json`；flow 里只写 id。

## 登记表

`.hnflow/checks.json`，位于项目根：

```jsonc
{
  "version": 1,
  "checks": {
    "lint": {
      "argv": ["node", "test/run.mjs"],
      "cwd": "plugins/dsh",
      "timeoutMs": 120000,
      "env": { "CI": "1" }
    }
  }
}
```

- `version` 必须为 `1`；`checks` 不能为空。
- id 匹配 `^[a-z][a-z0-9]*(?:-[a-z0-9]+){0,4}$`。
- entry 只接受 `argv`、`cwd`、`timeoutMs`、`env` 四个字段；`argv` 必填、非空字符串数组、不含 NUL。
- `cwd` 相对项目根，解析（`realpath`）后必须仍在项目根内且可访问。
- `timeoutMs` 取 1–600000，缺省 120000。
- `env` 只能使用白名单键：`PATH`、`PATHEXT`、`SystemRoot`、`SYSTEMROOT`、`COMSPEC`、`TEMP`、`TMP`、`HOME`、`USERPROFILE`、`LANG`、`LC_ALL`。

登记表缺失、损坏、为空分别报 `check-registry-missing`、`check-registry-invalid`、`check-registry-empty`。

## 节点

```jsonc
{ "id": "lint", "type": "check", "check": "lint" }
```

- 只引用登记 id。节点内出现 `argv`、`command`、`cmd`、`shell`、`cwd`、`timeout`、`timeoutMs`、`env`、`workingDir`、`output` 任一字段报 `check-command-inline`。
- 缺 `check` 报 `check-id-missing`；id 不在登记表报 `check-unknown`。
- 固定输出：`{ accepted: true, results: [{ check, accepted: true, exitCode: 0 }], receipt: {...} }`。
- 非零退出报 `check-failed`，超时报 `check-timeout`；节点失败即阻断，不跳过、不静默通过。
- 产物类型 `check`，来源记 `plugin`。

receipt 字段：`check`、`argv`、`cwd`、`exitCode`、`signal`、`startedAt`、`finishedAt`、`durationMs`、`stdoutHash`、`stderrHash`（`sha256:<hex>`，覆盖文本与字节数）、`stdoutBytes`、`stderrBytes`、`stdoutTruncated`、`stderrTruncated`。

## 执行边界

- `argv` 直接交给 `spawn`，`shell: false`，不经 shell 解释。
- 子进程 `cwd` 锁定在项目根内。
- 单命令超时后强制结束子进程。
- 环境只透传白名单，其余变量不带入。
- stdout/stderr 各截断 1 MB，receipt 记录字节数与截断标记。
- 命令来自项目登记表，执行权限等同项目代码；这不是 OS 级沙箱，登记表随项目评审与提交。

## 校验入口

- `hnflow_author validate`：definition 含 `check` 节点时按项目 `cwd` 载入登记表，校验 id 与登记表状态，返回上述错误码。
- `hnflow_author schema`：`notes.nodeTypes` 含 `check`（插件已注册时）。
- 执行：flow run 到 `check` 节点，成功产出 artifact 并把 receipt 交给下游与复核。
