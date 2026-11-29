# ADR-0035 Zeus 入口每次点击新建会话

- 状态：已接受 ｜ 日期：2026-11-29 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/client.js`、`lib/resident/session.js`、`routes.js`、`service.js`、`plugins/dsh/test/**`、`plugins/dsh/README.md`、M34
- 落点：`docs/designs/zeus-session-per-click.md`
- 关联：ADR-0030（Zeus 普通会话）、ADR-0031（Zeus 作为统一入口）

## 决策

左侧 Zeus 入口每次点击都新建一个 `resident` 会话：`POST /api/resident/session` 带 `forceNew: true`，Host 跳过 `findSession` 直接 `createSession`，随后 attach 到 DSHWorkspace、pin、标题固定 `Zeus`。卡片的“打开 Zeus”仍打开最近一条，不新建。

preset 显示名保持 `Zeus`，内部 id 仍是 `resident`；不改 session meta，不迁移旧会话，不删除旧会话。

## 代价与被否

- 代价：连续点击会留下多条同名 `Zeus` 会话；旧会话不再由入口自动打开；新会话不延续旧 transcript，上下文连续性由记忆承担。
- 被否：客户端直接 `agents.create`（无 host 注册表，绕开 attach/pin/title）；每次删除旧会话（破坏历史）；改 preset id 为 `zeus`（无 UI 收益，增加迁移）；新增 `/session/new` 路由（`forceNew` 足够）。

## 与旧决策关系

ADR-0030 的“入口只维护一个活跃会话”被本文修正；工作区归属、attach/pin、取消分段、目录与记忆规则仍按 ADR-0030。
