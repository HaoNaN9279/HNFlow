# 提交门契约

`hnflow-stack guard` 在项目根检查任务契约、设计草案、计划/历史与 git 暂存区。规则只存在于
HNFlow CLI；项目里的 `.githooks` 只是定位 CLI 的薄壳（ADR-0019）。设计阻塞契约的窄通道见
ADR-0039。

## 任务契约字段

活动任务（`status` 为 `doing`/`review`/`blocked`）必须有：

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | string | `T####`，且与文件名前缀一致 |
| `title` | string | 非空 |
| `status` | enum | `todo`/`doing`/`review`/`blocked`/`done` |
| `updated` | string | `YYYY-MM-DD` |
| `verify` | string | 非空 |
| `done_means` | string | 非空 |
| `kind` | enum | `feature`/`fix`/`docs`/`refactor`/`bookkeeping`/`archive` |
| `scope` | list | 非空；仓库相对路径或 glob |

可选字段：`also`、`adr`、`depends_on`、`code_review`、`user_surface`、`change_kind`、
`auto_done`、`acceptance`、`blocked_on`。未知字段报错。`kind` 与 `change_kind` 同时存在时必须一致；
`auto_done` 只接受 `refactor`；`code_review` 只接受 `skip`/`diff`；`user_surface` 只接受
`true`/`false`；`blocked_on` 只接受 `design`；`adr`/`depends_on`/`scope`/`also` 必须是 YAML 列表。

`done` 契约不可改；唯一例外是迁移时只新增一行 `kind: <kind>`，其他增删改都拒绝。

## 路径匹配

`scope`/`also` 的 glob 支持 `*`（不跨 `/`）、`?`（单字符）、`**`（跨目录，`**/` 可匹配零层）。
匹配对象是暂存区的仓库相对 POSIX 路径；裸目录名按前缀匹配。

## `guard`

```sh
hnflow-stack [--project <root>] guard [--staged|--all] [--message <file>] [--json]
```

- 无 `--staged` 时等价 `--all`：检查 `.tasks/T*.md`、`docs/designs/**/*.md`、
  `docs/plans/plan.md`、`docs/plans/history.md`。
- `--staged`：在 `--all` 基础上检查 `git diff --cached --name-only` 的路径与提交信息。
- `--message <file>`：读该文件的提交信息；不传则只看路径。
- 退出码：`0` 全部通过，`1` 有 issue；`--json` 输出 `{ok, checked, issues[]}`。

检查项：

1. 任务 schema（上表）、设计草案 schema（五字段、六节顺序、活动草案必须被 plan 链接）。
2. 暂存路径必须落在某活动任务的 `scope`/`also` 内；消息指定 `T####` 时只按该任务算。
   `docs:` 提交不走任务 scope，改为白名单（见下节）。
3. `done` 契约不可改（`kind` 单行迁移除外）。
4. `plan.md` 只允许在活动任务、归档提交或 `docs:` 设计中改动，且 `revision` 必须大于 `HEAD`。
5. `history.md` 只允许在 `kind: archive` 活动任务或归档提交中改动，且只能追加 `| T` 行。
6. 提交信息以 `T####:`、`small:` 或 `docs: <topic>` 开头；`small:` 最多 3 个文件且不能碰
   真相文档（`AGENTS.md`、`ARCHITECTURE.md`、`docs/`、core 的 agents/references/rules）。
7. 设计阻塞的窄通道（ADR-0039）：`status: blocked` 且 `blocked_on: design`、正文含
   `## 设计变更请求` 的任务，只允许提交它自己的 `.tasks/T####*.md`，提交信息为
   `T####: 设计变更请求`；其他路径报 `blocked design request may only commit its contract`，
   缺 `blocked_on: design` 报 `blocked task is not a design request`，缺正文段报
   `design request section is missing`，信息不符报 `blocked design request must use the message ...`。
   pre-commit 无信息时按形状放行，交给 commit-msg 复核。

## hook

```sh
hnflow-stack [--project <root>] hooks install [--force] [--json]
hnflow-stack [--project <root>] hooks status [--json]
```

`install` 写 `.githooks/pre-commit`、`.githooks/commit-msg` 和 `.hnflow/hooks.json`，并设置
`git config core.hooksPath .githooks`。`.hnflow/hooks.json` 是本地安装状态，已被 gitignore。已存在其他 `core.hooksPath` 或 `.git/hooks` 下同名自定义
hook 时拒绝，`--force` 才覆盖。薄壳依次尝试 `$HNFLOW_STACK`、PATH 中的 `hnflow-stack`、能
import `hnflow_stack` 的 `python`；都找不到时报错退出。`pre-commit` 对纯 `docs:` 形状先
放行，`commit-msg` 再校验 topic 与白名单。

`status` 返回 `{root, hooks_path, version, installed, problems}`；任一 shim 缺失、不是 HNFlow
shim 或 `core.hooksPath` 不是 `.githooks` 都算未安装。退出码 `0` 已安装，`1` 未安装。

## `commit`

```sh
hnflow-stack [--project <root>] commit [-m <message>] [--amend] [--no-edit]
```

先跑 `guard --staged`，通过后执行 `git commit --no-verify`；`--amend` 时执行
`git commit --amend --no-verify`。`--amend` 不带 `-m` 时读取 HEAD 的提交信息并加 `--no-edit`；
`--amend -m` 改写信息；`--no-edit` 只能与 `--amend` 同用。它只绕过项目的 sh hook，不绕过
guard；普通提交没有暂存文件会直接报错。

## `docs:` 设计文档提交

`docs: <topic> ...` 是设计文档专用通道，不需要活动任务；它只做本地检查点，不改 `done`、
不写 history、不替代人验收。

- 允许路径：`docs/designs/**`、`docs/decisions/**`、`docs/specs/**`、`docs/plans/plan.md`、
  `ARCHITECTURE.md`。
- 暂存区至少有一份存在的 `docs/designs/**/*.md`（不含 README）；`<topic>` 必须与其中一份的文件名和 frontmatter `topic` 一致。
- 暂存含 `plan.md` 时 `revision` 必须大于 `HEAD`；设计草案 schema 仍按 ADR-0016 校验。
- `pre-commit` 没有提交信息时，纯设计形状先放行，交给 `commit-msg` 按 `docs:` 信息校验；
  混入代码、`tests/`、`.tasks/`、`AGENTS.md`、`history.md`、能力组或插件一律拒绝。
- 用 `hnflow-stack commit -m "docs: <topic> 设计定稿"`，不要裸 `git commit`。

## `doctor`

```sh
hnflow-stack [--project <root>] doctor [--json]
```

合并 `hooks status` 与 `guard --all`，输出 `{root, hooks, guard_ok, issues, ok}`；两者都通过
才 `ok`，否则退出码 `1`。

## `archive`

```sh
hnflow-stack [--project <root>] archive T#### [--accepted-by <label>] [--commit <hash>] [--json]
```

要求契约 `status: done`。在 `docs/plans/history.md` 表头后插入一行
`| T#### | 标题 | done_means | 提交 | 验收 |`，`plan.md` 的 `revision` 加一并在最后表格追加
一行，删除契约。`--commit` 缺省时取 `git log --grep '^T####:' -1` 的短 hash；`--accepted-by`
缺省为 `git config user.name` 加当天日期。不自动 commit。

## `task new`

```sh
hnflow-stack [--project <root>] task new --title <title> --kind <kind> \
  [--id T####] [--scope <glob>]... [--also <path>]... [--adr ADR-NNNN]... \
  [--depends-on T####]... [--status doing|todo|review|blocked] [--slug <slug>]
```

自动生成下一个 `T####`（或使用 `--id`），写入 `.tasks/T####-<slug>.md`，`scope` 至少一项；
`kind: feature` 时默认 `user_surface: true`；正文三段带「（进 review 前写评审卡）」占位。
不覆盖已存在文件。

## 边界

hook 是防误改，不是安全边界；手写 `git commit --no-verify` 可以绕过，绕过视为流程违规；工作流提交/amend 用 `hnflow-stack commit`。`guard`
不检查代码风格、测试是否真的覆盖，也不替代人验收。
