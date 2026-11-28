---
id: T0040
title: Zeus 会话自动归属工作区
status: review
kind: feature
adr: [ADR-0022, ADR-0024]
depends_on: [T0036]
user_surface: true
updated: 2026-11-28
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "点 Zeus 创建或复用的 resident 会话自动归属 cwd 对应 workspace；零工作区可直接对话；有最近 resident 会话只打开并补齐归属，其 cwd 失效或未加载时新建；无默认模型/无 sessionId 的非法 cwd 可读报错；带 sessionId 的失效 cwd 仅作提示；不写种子、不归档；连点共享一次创建"
scope:
  - plugins/dsh/lib/resident/segments.js
  - plugins/dsh/lib/resident/service.js
  - plugins/dsh/lib/resident/routes.js
  - plugins/dsh/index.js
  - plugins/dsh/client.js
  - plugins/dsh/README.md
  - plugins/dsh/test/resident-segments.test.js
  - plugins/dsh/test/client.test.js
  - plugins/dsh/test/resident.test.js
---

## 做什么

设计 `docs/designs/zeus-session-bootstrap.md`：`segments.bootstrap` 复用最近 resident 会话，
否则用默认模型新建；cwd 依次取请求绝对目录、旧会话 cwd、`residentDir`、`defaultCwd`。
`service.bootstrapSession` 与 `POST /api/resident/session` 暴露；客户端 Zeus 入口改成
POST 后 `openSession`，不再依赖工作区，也不再调用 `startSession`。
会话必须归属 cwd 对应 workspace：bootstrap 内 `workspaceRegistry.resolveByPath(cwd)`，
缺失则 `create(cwd)`，随后 `attachSession`；复用分支同样补齐归属，否则空白会话仍要求选择工作区。

## 做完是什么样

- 零工作区、点 Zeus：创建 resident 会话、归属 workspace 并打开，不出现工作区选择器。
- 有最近 resident 会话：只 `openSession`，不发 POST；若该会话尚未归属 workspace，bootstrap 补齐。
- 请求 cwd 非绝对/不存在 → `cwd-invalid`；无默认模型 → `model-unavailable`；宿主无 workspace 注册表 → `workspace-unavailable`。
- 并发展开共享同一 Promise；入口请求中禁用，失败恢复可重试。
- 新建的会话带 `meta.cwd` 与 resident preset，并调用 `attachSession`。
- 测试覆盖上述路径与路由映射。

## 验收

`cd plugins/dsh; node test/run.mjs` 全绿；手动删空工作区后点 Zeus 能进入可对话会话。

## 偏差

- 设计 `docs/designs/zeus-session-bootstrap.md` 原文写“不 `attachSession`”。用户实测点开 Zeus 后仍要求选择工作区（m06519），因此改为：bootstrap 确保 cwd 对应 workspace 存在并 `attachSession`；客户端在打开前刷新 workspace 行。设计需由 Metis 回填这一修正。
- 复用会话的 cwd 不存在时不再用 residentDir 冒充原 cwd（会使 attach 必然失败），而是明确新建会话；宿主重启后旧会话不 live 时，客户端把会话行的 cwd 一并发给路由，服务端只做归属补齐，不静默换成新会话。
- 带 `sessionId` 时 `cwd` 是“提示”而非“请求”：该目录失效会被忽略并走新建；只有不带 `sessionId` 的非法 `cwd` 才返回 400 `cwd-invalid`。

## 评审卡

- 结论：可 review；`node test/run.mjs` 295 tests / 294 pass / 1 skip；`code_review: skip`、`change_kind: feature`。- 看这三处：`lib/resident/segments.js` 的 `ensureWorkspace`/`runBootstrap`（新会话与复用都 attach；非 live 会话按 cwd 补齐）；`index.js` 传入 `workspaceRegistry`；`client.js` 的 `residentWorkspaceMember`/`refreshResidentWorkspace`/`openZeus`（未归属时带 cwd POST 再打开）。
- 复现：删空工作区后点 Zeus；重启后点旧 resident 会话；删掉会话 cwd 目录后点 Zeus（应新建或给可读错误，不得 500）。
- 没碰：未改 docs（设计偏差待回填）；未跑真机 UI；未改记忆/派发/审批。
- 建议：验收时重点看“重启后旧会话未归属”和“零工作区新建”两条路径。
