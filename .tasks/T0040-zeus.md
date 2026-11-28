---
id: T0040
title: Zeus 零工作区会话自举
status: review
kind: feature
adr: [ADR-0022, ADR-0024]
depends_on: [T0036]
user_surface: true
updated: 2026-11-28
verify: "cd plugins/dsh; node test/run.mjs"
done_means: "零工作区点 Zeus 可创建并打开 resident 会话；有最近 resident 会话则只打开；无默认模型/非法 cwd 可读报错；不 attachSession、不写种子、不归档；连点共享一次创建"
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
POST 后 `openSession`，不再依赖工作区，也不再调用 `startSession`。不归档、不 attach、不注入种子。

## 做完是什么样

- 零工作区、点 Zeus：创建 resident 会话并打开，不出现工作区选择器。
- 有最近 resident 会话：只 `openSession`，不发 POST。
- 请求 cwd 非绝对/不存在 → `cwd-invalid`；无默认模型 → `model-unavailable`。
- 并发展开共享同一 Promise；入口请求中禁用，失败恢复可重试。
- 新建的会话带 `meta.cwd` 与 resident preset，未调用 `attachSession`。
- 测试覆盖上述路径与路由映射。

## 验收

`cd plugins/dsh; node test/run.mjs` 全绿；手动删空工作区后点 Zeus 能进入可对话会话。

## 评审卡

- 结论：可 review；`node test/run.mjs` 287 tests / 286 pass / 1 skip；`code_review: skip`、`change_kind: feature`。
- 看这三处：`lib/resident/segments.js:219` cwd 选择与 `:250` 复用/创建；`client.js` 的 `openResidentSession`/`openZeus`（先刷新目录，未知 id 再刷新重试一次）；`resident/routes.js:170` session 路由。
- 复现：删空工作区后点 Zeus；或 `POST /api/resident/session` 带不存在 cwd，应返回 400 `cwd-invalid`。
- 没碰：未跑真机 UI；新建的零工作区会话不会出现在工作区列表（设计边界）；未改记忆/派发/审批。
- 建议：验收时确认零工作区创建后可直接对话，并检查宿主无默认模型时的提示。
