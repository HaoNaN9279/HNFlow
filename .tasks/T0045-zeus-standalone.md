---
id: T0045
title: Zeus 独立会话与标题
status: review
kind: feature
scope:
  - plugins/dsh/lib/resident/segments.js
  - plugins/dsh/index.js
  - plugins/dsh/client.js
  - plugins/dsh/README.md
  - plugins/dsh/test/resident-segments.test.js
  - plugins/dsh/test/client.test.js
  - plugins/dsh/test/resident.test.js
verify: "cd plugins/dsh; node test/run.mjs"
done_means: resident 会话不再归属任何 workspace，打开时解绑旧归属，标题固定为 Zeus；普通 New Session 不受影响；测试覆盖解绑、标题与无 workspace 路径。
user_surface: true
change_kind: feature
updated: 2026-11-28
adr: [ADR-0029]
---

## 做什么

按 `docs/designs/zeus-standalone-session.md` §4 落 M28：创建/复用的 resident 会话从所有 workspace 解绑，标题固定 `Zeus`；客户端 Zeus 入口不再依赖 workspace 归属，直接 POST 后打开。

## 做完是什么样

`segments.js` 删除 attach，新增 `detachFromWorkspaces`、`pinZeusTitle`，live 复用与新建都执行；非 live 复用只解绑。`index.js` 注入 `sessionTitle`；`client.js` 删除 workspace 判断，`openZeus` 带 catalog cwd 后 POST 再打开；README 与测试同步。

## 验收

跑 verify；真机点 Zeus 打开后工作区树无该会话、标题为 Zeus、可直接对话；普通 New Session 仍要求工作区。

## 评审卡

- 结论：可 review；294 tests / 293 pass / 1 skip。
- 偏差：非 live 复用只解绑不 pin；客户端传 catalog cwd 供重启复用，设计 §4.1/§4.2 待 Metis 回填。
- 看三处：`segments.js` 的 detach/pin、`client.js` 的 openZeus、测试的 detach/rename 断言。
- 复现：`cd plugins/dsh; node test/run.mjs`。
- 没碰：DSH 存储、通用侧栏、preset id。
- 建议：真机验工作区树与标题。
- code_review: skip；user_surface: true；change_kind: feature。
