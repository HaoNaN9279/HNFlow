# ADR-0020 会话内 mermaid 图渲染

- 状态：已接受 ｜ 日期：2026-11-28 ｜ 决策者：HaoNaN ｜ 影响：`plugins/dsh/client.js`、`plugins/dsh/client.mermaid.js`、`plugins/dsh/package.json`、`capability-groups/core/rules/global.md`、`capability-groups/core/skills/mermaid-diagrams/`

## 问题

DSH 0.2.2-rc.5 不渲染 mermaid：`conversation.chat.markdown.fence` 只注册 math、diff、patch，AI 画出的 mermaid 代码块一律按普通代码块显示。只加 skill 能提高源码出现率，但用户仍看不到图；只加渲染层，模型又不知道何时画、怎么画才不报错。需要同时解决“显示”和“触发”。

## 决策

1. 在 `plugins/dsh` 注册 key 为 `mermaid` 的 `conversation.chat.markdown.fence` 层；流式期间返回源码块，settle 后渲染 SVG，失败回落源码并附一行错误。
2. mermaid 固定 `11.12.2` 的 UMD 构建，vendor 进包，用 `require.async('./client.mermaid.js')` 懒加载；不用 CDN，不引 npm 运行时依赖，不加构建步骤。
3. `capability-groups/core/rules/global.md` 加一行常驻触发规则；`capability-groups/core/skills/mermaid-diagrams/SKILL.md` 管图型选择、语法约束、节点上限与自查，正文按需加载。
4. 图内保留“查看源码”切换；初始化用 `securityLevel: 'strict'`、`startOnLoad: false`、`maxTextSize: 20000`、`maxEdges: 500`，剥 `%%{init}%%`，不加载外部资源。
5. 不 fork DSH、不改上游；上游若未来内置 mermaid，删除本层与 chunk，保留 skill/规则。

## 代价与被否

首屏不变，首次出图多一次 2.63 MB chunk 加载；包体增大，升级 mermaid 需手工替换并核对许可。被否：只加 skill（图不可见）、只加渲染层（触发与语法不稳）、独立插件（分发面重复）、把库打进 `client.js`（首屏过重）、CDN（离线不可用）、流式实时渲染（闪烁与重排）、不保留源码入口（无法复制与排错）。
