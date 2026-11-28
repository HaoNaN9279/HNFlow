---
topic: mermaid-diagrams
title: 会话内 mermaid 图渲染与使用策略
status: decided
updated: 2026-11-28
related: [ADR-0020, ADR-0016]
---

# 会话内 mermaid 图渲染与使用策略

## 1. 目标与非目标

目标：

- AI 回复中围栏标记为 `mermaid` 的代码块在 DSH 会话内直接显示为 SVG 图，消息结束后出现，流式期间仍显示源码。
- 大图可在图内平移、缩放查看，只读，不进入编辑。
- 模型在合适回答里更常用图：流程、时序、状态、架构、对比、≥3 步操作。
- 离线可用，不改 DSH 源码，不给 `plugins/dsh` 增加构建步骤。
- 渲染失败、加载失败、语法错误时降级为源码块，不阻塞消息，不抛到会话外。

非目标：

- 图编辑、标注、导出、全屏；不做触摸双指缩放。
- 覆盖 chat 以外的 markdown（transcript 预览、导出、设置页说明等）。
- 支持 mermaid 以外的图语言。
- 服务端渲染、预渲染缓存、跨会话共享。
- 改 DSH 上游或要求上游内置 mermaid。

## 2. 约束与已定决策

- DSH 安装版 0.2.2-rc.5 不内置 mermaid；chat 只注册 math、diff、patch 三个 fence 层，未知语言回落 `FenceCodeBlock`。
- 扩展点是 `conversation.chat.markdown.fence` slot（hoc、session scope、按 fence language 键控）。`ChatView.tsx` 的 `renderCode` 以 `entryKey: fence.lang` 找层；层不渲染 `children` 即替换内容，无匹配层原样渲染 `FenceCodeBlock`。
- 渲染层放 `plugins/dsh`，与现有客户端插件同包发布，不新建独立插件。
- mermaid 用 `mermaid@11.12.2` 的 `dist/mermaid.min.js`（UMD，2.63 MB），vendor 进包，`require.async` 懒加载；不用 CDN，不引 npm 运行时依赖。
- 触发策略分两层：`capability-groups/core/rules/global.md` 一行常驻规则决定“何时画”，`capability-groups/core/skills/mermaid-diagrams/SKILL.md` 按需加载决定“怎么画”。
- 交互：消息流式期间显示源码块；结束后渲染图；“图”与“源码”是两个互斥状态按钮；图状态支持左键拖拽平移、滚轮缩放、双击复位；源码状态可选中复制；不提供编辑。
- 失败降级：任何异常保留源码块，附一行短错误；不在图位置留空白。
- 安全：`securityLevel: 'strict'`、`startOnLoad: false`、`maxTextSize: 20000`、`maxEdges: 500`；剥掉 `%%{init ...}%%`；不加载外部资源。
- 项目 `code_review: skip`；本次两个任务都是 `user_surface: true`、`change_kind: feature`，由人验收。

## 3. 方案与取舍

选“渲染层 + skill + 规则”，否决以下方案：

- **只加 skill**：DSH 不渲染 mermaid，模型画了也只是代码块，用户看不到图。skill 只能提高源码出现率，解决不了显示，否决。
- **只加渲染层**：能显示，但模型不知道何时画、语法不稳，图出现率低且错误多。渲染层不能决定模型行为，否决。
- **独立客户端插件**：多一次安装与版本同步，插件市场与 `dsh-hnflow` 分发面重复；现有插件的 client 半已能注册 slot，没必要。否决。
- **把 mermaid 作为 npm dependency 打进 `client.js`**：2.63 MB 进首屏，且仓库无构建步骤，手写 190 KB 的 `client.js` 再塞 UMD 不可维护。改为独立 chunk 懒加载。
- **CDN 加载 mermaid**：离线不可用，CSP 与可用性都不可控；ADR-0007 已定重资产 vendor、不依赖 CDN。否决。
- **流式期间实时渲染**：`streaming` 是整条消息的流式态，不是单 fence；每来一段重渲染会闪烁、反复创建 DOM，性能与体验都差。改为 settle 后渲染。
- **不保留源码入口**：用户无法复制、修改、审查图；渲染失败时也没有退路。保留图/源码切换。
- **引入 pan/zoom 库**：为一次查看交互多一个依赖与体积；原生 pointer/wheel 足够，且能精确控制“只读、不改图”。否决。
- **图与源码并排显示**：占宽、长图更差，移动端不可用；两个互斥状态更清楚。否决。
- **用点击节点/拖节点做编辑**：超出“只读查看”，与 mermaid strict 冲突；不做。

选当前方案的理由：改动集中在两个文件（`client.js` 注册层、`client.mermaid.js` chunk），不碰 DSH 源码、不引构建、离线可用；规则与 skill 分开，避免把语法细节塞进常驻提示词。

## 4. 当前设计

### 4.1 渲染层：`plugins/dsh/client.js`

在 `apply` 内注册 key 为 `mermaid` 的 fence 层：

```js
ctx.slots.inject('conversation.chat.markdown.fence', () =>
  ctx.slots.register({
    name: 'conversation.chat.markdown.fence',
    key: 'mermaid',
    id: 'dsh-hnflow/fence/mermaid',
  }, MermaidFenceLayer)
)
```

若 apply 时 `conversation.chat.markdown.fence` 尚未声明，`ctx.slots.inject` 会等待；仍拿不到就把 `@deepseek-ai/dsh-client-ui-chat` 加入 `dsh.client.inject`，不改 `external`。

`MermaidFenceLayer` 接收 `{ lang, code, streaming, meta }` 与 `children`：

- `lang !== 'mermaid'` 不会进本层（slot 已按键筛选）；仍防御性返回 `children`。
- `streaming === true`：返回 `children`，即原始代码块。
- 已 settle：
  1. 清洗代码，命中缓存直接出 SVG。
  2. 未命中则显示 `children` 与轻量“渲染中”提示，同时异步 `require.async('./client.mermaid.js')`；加载完成后串行渲染。`require.async` 不存在时直接降级，不抛错。
  3. 渲染成功替换为图；失败恢复 `children` 并在下方显示一行错误摘要。
- 失败或加载失败：停在 `源码` 状态，`图` 按钮禁用并保留错误摘要；不在每次重渲染时自动重试。
- 用模块级 `let renderChain = Promise.resolve()` 串行化 `mermaid.render`；每次渲染用唯一 id（`dsh-mermaid-<n>`），结束后移除临时节点；单次失败不打断队列（`catch` 后继续）。
- 缓存 `Map<主题 + 代码, svg>`，上限 50 条，超出删最早一条；只缓存成功结果。
- 组件卸载后不再 setState；chunk 加载结果全局缓存，重进会话不重复加载。
- 图/源码是同一位置的两个互斥状态按钮（segmented control）：`图`、`源码`，各自 `aria-pressed`，同时只有一个为真；点当前状态不改变。源码状态渲染 `children`；图状态渲染 viewport。
- 图状态 viewport：`max-height: 70vh; overflow: hidden; position: relative; cursor: grab; user-select: none`；按钮绝对定位右上角，不参与 transform；按在按钮上不启动拖拽。
- SVG 插入前把 `width`/`height` 设为 viewBox 的自然尺寸，并清掉 mermaid 生成的 `max-width` 内联样式；避免 CSS 先缩放一次、transform 再缩一次。
- SVG 就绪后测自然尺寸 `sw/sh` 与容器宽高 `cw/ch`：`fit = min(1, cw/sw, ch/sh)`；初始 `scale = fit` 居中；`minScale = min(0.25, fit)`，`maxScale = 5`。
- 滚轮：viewport 上原生 `wheel` 监听 `{ passive: false }`，`preventDefault` 阻止页面滚动；`next = clamp(scale * exp(-deltaY * 0.0015), minScale, 5)`；以指针位置为锚点换算 `tx/ty`，保证指针下的点不动。
- 拖拽：`pointerdown` 只认 `button === 0`，`setPointerCapture`；`pointermove` 更新 `tx/ty`；`pointerup`/`pointercancel` 释放；光标 `grab`/`grabbing`。
- 平移边界：缩放后内容小于视口时居中锁定；大于视口时至少保留 48px 在视口内，避免整图拖丢。
- 双击 viewport 复位到 fit；不加第三个按钮。拖拽只改 `transform`，图内不做任何节点、连线或文本编辑。
- 只用 `transform: translate(tx, ty) scale(s)`，`transform-origin: 0 0`；不改布局属性。
- 图/源码切换保留当前缩放，组件卸载丢弃；源码状态没有拖拽与滚轮拦截，正常选中复制。
- 主题：读 `document.documentElement` 的深色标记或计算背景明度，选 `dark` / `default`；SVG 背景透明，尺寸交给 viewport。
- 可访问性：内层图形容器 `role="img"` 与 `aria-label="mermaid 图"`；viewport 用 `role="group"` 包住图形与按钮；两个按钮是原生 `button`，用 `aria-pressed` 表达互斥状态。

清洗与拒绝规则（顺序执行）：

1. 去掉整行的 `%%{ ... }%%`（含 `init`、`theme` 等指令）。
2. 超过 20,000 字符直接降级，提示“图过大”。
3. 含 `image`/`img` 图元（其 URL 会联网）时降级，避免运行期加载外部资源。
4. 含 `click` 指令时降级；`securityLevel: 'strict'` 已禁交互，这里再显式拒绝。

### 4.2 渲染 chunk：`plugins/dsh/client.mermaid.js`

- 内容 = mermaid 11.12.2 UMD 原文外包一层注册；不改库源码。
- 注册形态：

```js
window.__ModuleLoader__.load({
  id: 'dsh-hnflow',
  chunk: 'client.mermaid.js',
  factory: () => {
    const module = { exports: {} }
    const exports = module.exports
    /* mermaid.min.js 原文，UMD 写入 module.exports */
    return module.exports
  },
})
```

- `factory` 返回 mermaid 命名空间；`client.js` 取 `mermaid.initialize(...)` 与 `mermaid.render(id, code)`。
- `initialize` 只做一次：`startOnLoad: false`、`securityLevel: 'strict'`、`maxTextSize: 20000`、`maxEdges: 500`、`theme` 按当前主题。
- chunk 文件名必须匹配 `^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$`，否则 `require.async` 直接抛错。

### 4.3 打包与许可

- `plugins/dsh/package.json`：
  - `files` 增加 `client.mermaid.js` 与 `vendor/mermaid.LICENSE`。
  - `dsh.client` 不改；`external` 保持空。
- `vendor/mermaid.LICENSE` 放 mermaid 11.12.2 的 MIT 许可原文；`client.mermaid.js` 头部加一行来源与版本注释。
- 仓库不新增构建脚本；升级 mermaid 时手工替换 chunk 并更新版本注释。

### 4.4 core skill：`capability-groups/core/skills/mermaid-diagrams/SKILL.md`

- frontmatter 仅 `name: mermaid-diagrams` 与 `description`；description 带触发词“流程、时序、状态、架构、对比、多步骤”，说明含图型选择、语法约束与自查。
- 正文结构：
  1. 先判断值不值：有分支、交互、状态迁移、层级或 ≥3 步才画；短答、单步、纯列表不画。
  2. 图型选择表：`flowchart` 流程/分支，`sequenceDiagram` 调用时序，`stateDiagram-v2` 状态机，`classDiagram` 类型关系，`erDiagram` 数据关系，`gantt` 排期；一图只表达一个主题。
  3. 硬限制：≤12 节点、≤20 边；节点标签 ≤16 个汉字；子图 ≤2 层；ID 用 ASCII；含标点的标签加引号。
  4. 禁用：`%%{init}%%`、HTML 标签、`click`、外部图片、自定义 `style`/`classDef`。
  5. 自查：fence 标记必须是 `mermaid`；首行是图型；括号/引号成对；箭头方向与图型匹配；渲染失败就退回列表，不猜语法。
  6. 两个短例：一个 `flowchart TD`、一个 `sequenceDiagram`。
- 正文控制在 2–3 KB；不复制 DSH 渲染细节，只写模型侧约束。

### 4.5 core 规则：`capability-groups/core/rules/global.md`

“表达”节加一行：

> 回答涉及流程、时序、状态、架构、对比或 ≥3 步操作时，优先用围栏标记为 `mermaid` 的图；短答、单步操作、纯列表不画；图不超过 12 个节点，细节见 `capability-core-mermaid-diagrams` 技能。

这一行常驻，负责触发；skill 负责语法与边界。预计常驻规则从 5937B 增至约 6180B，技能索引从 497 字增至约 580 字；实现后按 plan §3 的方法重测并更新基线。

### 4.6 任务拆分与影响面

两个实现任务加一个收尾文档任务，顺序执行：

1. **渲染层**：`plugins/dsh/**`（`client.js`、新增 `client.mermaid.js`、`package.json`、`README.md`、`vendor/mermaid.LICENSE`、`test/**`）。`user_surface: true`，`change_kind: feature`。验收看：流式源码 → settle 出图、明暗主题、错误降级、图/源码互斥切换、缩放/平移/复位、离线可用、非 mermaid fence 不受影响。
2. **skill 与规则**：`capability-groups/core/**`。`user_surface: true`，`change_kind: feature`。验收看：技能能被 `skill` 工具加载、description 出现在索引、global 规则行生效、`plugins/dsh` 测试不回归。
3. **收尾文档**：`docs/specs/chat-mermaid.md`、`ARCHITECTURE.md`、`docs/plans/plan.md`（基线）。`kind: docs`，`user_surface: false`。验收看：spec 能被 slot key/chunk 名/初始化参数证伪，ARCHITECTURE 有一行入口，plan 基线已按实测更新。

先渲染层后 skill/规则：先让图可见，再用规则提高出现率；顺序反过来会让模型先画出一堆看不到的源码块。

### 4.7 验证

- `plugins/dsh`：`node test/run.mjs`；新增测试至少覆盖 fence 层注册（key/id）与 `files` 包含 chunk。
- 手工：发一条含 mermaid 的回复，观察流式源码、settle 后 SVG；切明暗主题；故意写错语法；超长代码；同一条消息多图；图/源码互斥切换；大图滚轮缩放（指针锚点、上下限、页面不滚动）、左键拖拽平移、48px 边界、双击复位；切源码再切回保留视图；源码可选中复制；断网重载；非 mermaid 代码块不回归。
- core：`grep -c 'mermaid' capability-groups/core/skills/mermaid-diagrams/SKILL.md`、检查 frontmatter 两字段；用 `skill` 工具加载一次。
- 提交前：`hnflow-stack guard --staged`，提交用 `hnflow-stack commit`。

## 5. 未决问题

无待拍板项。以下为实现期验证项，由开发任务在实现中定，失败则按括号内回退：

- mermaid 11.12.2 UMD 在 `__ModuleLoader__` factory 内是否能稳定拿到 `module.exports`（回退：把 UMD 包成显式 `window.mermaid` 读取，再删除全局）。
- `require.async` 的相对路径在 `client.js` 内是否按包根解析（回退：用 `require.async('./client.mermaid.js')` 的等价绝对 spec，仍失败则改为插件启动时预加载）。
- 主题检测方式（回退：跟随 `prefers-color-scheme`）。
- 渲染并发下的 mermaid 全局状态（回退：全局队列 + 单例渲染，已设计）。
- 消息在隐藏 tab 或折叠区挂载时容器宽高为 0，fit 失效（回退：`ResizeObserver` 等首次可见后拟合；用户已手动缩放则不覆盖）。
- mermaid 输出自带 `width="100%"` 与 `max-width` 内联样式，直接 transform 会二次缩放（回退：已设计插入前按 viewBox 归一化；不行则用 `viewBox` 计算尺寸并覆盖 style）。
- DSH 后续版本若原生支持 mermaid：删除本层与 chunk，保留 skill/规则，避免双层渲染。

## 6. 下一步与恢复入口

1. 按 §4.6 建三个契约（两个 M、一个 docs）；契约里写 `user_surface`、`change_kind` 与上述 `scope`。
2. 先做渲染层，按 §4.7 自测并提交 `T####: 实现（待验收）`；人验收后再做 skill/规则。
3. 两项都验收后做收尾文档：新增 `docs/specs/chat-mermaid.md`（slot key、chunk 命名、初始化参数、图/源码互斥与缩放/平移/复位、降级行为），在 `ARCHITECTURE.md` 的客户端扩展处补一行，重测 plan §3 基线，把本草案改 `implemented` 并只留结论与链接。
4. 新会话恢复：读本文件 §4 与 §5，再读 `.tasks/` 中对应契约；决策见 `docs/decisions/ADR-0020-mermaid-diagrams.md`。
